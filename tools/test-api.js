// Dry run of every API route against a throw-away in-memory MongoDB. Never touches your real database.
// Run: node tools/test-api.js
const fs = require('fs');
const path = require('path');
const http = require('http');
const { MongoMemoryServer } = require('mongodb-memory-server');

const results = []; let group = '';
const hit = new Set();
const check = (label, cond, extra) => {
  results.push({ group, label, ok: !!cond });
  if (!cond) console.log('  FAIL', group, '·', label, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300));
};

(async () => {
  const mem = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mem.getUri(); process.env.MONGODB_DB = 'chamber_test';
  process.env.VERCEL = '1'; // trust x-forwarded-for, so the rate limit can be tested per "visitor"
  const { handle } = require('../app');
  const { getDb } = require('../db');
  const srv = http.createServer(async (req, res) => { if (!(await handle(req, res))) { res.writeHead(404); res.end(); } });
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}`;

  const routes = [...fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').matchAll(/^route\('(\w+)', '([^']+)'/gm)]
    .map((m) => ({ key: `${m[1]} ${m[2]}`, m: m[1], re: new RegExp('^' + m[2].replace(/\./g, '\\.').replace(/:\w+/g, '[^/]+') + '$') }));

  const jar = {}; let ip = 0;
  async function call(who, method, url, body, opts = {}) {
    const h = { 'Content-Type': 'application/json', 'X-Forwarded-For': opts.ip || `10.0.${++ip % 250}.1` };
    if (jar[who]) h.Cookie = jar[who];
    const r = await fetch(base + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
    const p = url.split('?')[0]; const rt = routes.find((x) => x.m === method && x.re.test(p)); if (rt) hit.add(rt.key);
    const ct = r.headers.get('content-type') || '';
    return { s: r.status, d: ct.includes('json') ? await r.json() : await r.text(), h: r.headers, cookie: sc };
  }
  let r;

  group = 'Basics';
  r = await call('x', 'GET', '/api/health'); check('Health check says database is connected', r.d.ok === true, r.d);
  r = await call('x', 'GET', '/api/settings'); check('Chamber settings and 14 categories', r.s === 200 && r.d.categories.length === 14, r.d);
  r = await call('x', 'GET', '/api/stats'); check('Home page counts', r.d.members === 10 && r.d.events === 5 && r.d.openings === 8, r.d);
  r = await call('x', 'GET', '/api/nope'); check('Unknown address gives 404', r.s === 404);

  group = 'Members directory';
  r = await call('x', 'GET', '/api/businesses'); check('List of approved businesses', r.d.items.length === 10 && r.d.items[0].owner_name, r.d.items?.length);
  r = await call('x', 'GET', '/api/businesses?q=RICE'); check('Search by word', r.d.items.length === 1);
  r = await call('x', 'GET', '/api/businesses?q=(a+'); check('Search with symbols does not crash', r.s === 200);
  r = await call('x', 'GET', '/api/businesses?category=Logistics%20%26%20Warehousing'); check('Filter by category', r.d.items.length === 2);
  r = await call('x', 'GET', '/api/businesses?city=Datia'); check('Filter by city', r.d.items.length >= 1 && r.d.items.every((b) => b.city === 'Datia'));
  r = await call('x', 'GET', '/api/businesses?sort=new&limit=3'); check('Newest first, limited', r.d.items.length === 3);
  r = await call('x', 'GET', '/api/businesses/shree-balaji-rice-mills'); check('Business profile with its posts', r.d.business.owner_name === 'Ramesh Agarwal' && r.d.business.listings.length === 1, r.d);
  r = await call('x', 'GET', '/api/businesses/rathore-electricals'); check('Unapproved business is hidden', r.s === 404);
  r = await call('x', 'GET', '/api/businesses/shree-balaji-rice-mills/vcard'); check('Save contact (vCard) download', r.s === 200 && r.d.includes('BEGIN:VCARD') && r.d.includes('TEL'));

  group = 'Accounts';
  r = await call('x', 'GET', '/api/me'); check('Visitor is not logged in', r.d.user === null);
  r = await call('m', 'POST', '/api/auth/register', { name: 'Test Owner', email: 'Test@Example.com', phone: '9000000001', password: 'secret1' });
  check('Join (register) creates account and logs in', r.s === 200 && r.d.user.email === 'test@example.com', r.d);
  check('Login cookie is HttpOnly and Secure', /HttpOnly/.test(r.cookie) && /Secure/.test(r.cookie), r.cookie);
  r = await call('z', 'POST', '/api/auth/register', { name: 'Dup', email: 'test@example.com', phone: '1', password: 'secret1' }); check('Same email cannot join twice', r.s === 409);
  r = await call('z', 'POST', '/api/auth/register', { name: 'S', email: 's@example.com', phone: '1', password: '123' }); check('Short password refused', r.s === 400);
  r = await call('s', 'POST', '/api/auth/register', { name: 'Seeker', email: 'seek@example.com', phone: '9000000002', password: 'secret1', account_type: 'individual' }); check('Join as job seeker', r.d.user?.role === 'individual', r.d);
  r = await call('m', 'GET', '/api/me'); check('Stays logged in', r.d.user?.name === 'Test Owner');
  r = await call('m', 'PUT', '/api/me', { name: 'Test Owner 2', phone: '9000000001', headline: 'Boss' }); check('Edit my profile', r.d.user?.headline === 'Boss', r.d);
  r = await call('r', 'POST', '/api/auth/login', { email: 'ramesh@example.com', password: 'member123' }); check('Login with email', r.s === 200, r.d);
  r = await call('r2', 'POST', '/api/auth/login', { email: '9415000001', password: 'member123' }); check('Login with mobile number', r.s === 200, r.d);
  r = await call('z', 'POST', '/api/auth/login', { email: 'ramesh@example.com', password: 'wrong' }); check('Wrong password refused', r.s === 401);
  r = await call('m', 'PUT', '/api/me/password', { current: 'nope', password: 'secret2' }); check('Password change needs current password', r.s === 400);
  r = await call('m', 'PUT', '/api/me/password', { current: 'secret1', password: 'secret2' }); check('Change password', r.d.ok, r.d);
  r = await call('m2', 'POST', '/api/auth/login', { email: 'test@example.com', password: 'secret2' }); check('New password works', r.s === 200);
  r = await call('m2', 'POST', '/api/auth/logout', {}); r = await call('m2', 'GET', '/api/me'); check('Logout', r.d.user === null);
  let last; for (let i = 0; i < 11; i++) last = await call('z', 'POST', '/api/auth/login', { email: 'a@b.co', password: 'x' }, { ip: '9.9.9.9' });
  check('Too many login attempts are blocked', last.s === 429, last.s);

  group = 'Photos and business profile';
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  r = await call('m', 'POST', '/api/upload', { data: png }); check('Upload a photo', r.s === 200, r.d); const logo = r.d.url;
  const img = await fetch(base + logo); check('Uploaded photo can be viewed', img.status === 200 && img.headers.get('content-type') === 'image/png');
  r = await call('m', 'POST', '/api/upload', { data: 'data:image/png;base64,aGVsbG8gd29ybGQ=' }); check('Fake image file refused', r.s === 400);
  r = await call('x', 'POST', '/api/upload', { data: png }); check('Visitor cannot upload', r.s === 401);
  r = await call('m', 'PUT', '/api/my/business', { name: 'Test Works', category: 'Packaging', logo, photos: [logo], website: 'example.com' });
  check('Create business profile (waits for approval)', r.d.business?.status === 'pending' && r.d.business.website === 'https://example.com/', r.d);
  r = await call('m', 'PUT', '/api/my/business', { name: 'Test Works', category: 'Packaging', tagline: 'Edited', logo }); check('Edit business profile', r.d.business?.tagline === 'Edited');
  r = await call('m', 'PUT', '/api/my/business', { name: 'Bad', category: 'Nope' }); check('Unknown category refused', r.s === 400);
  r = await call('m', 'GET', '/api/my/business'); check('See my business profile', r.d.business?.slug === 'test-works');

  group = 'Events';
  r = await call('x', 'GET', '/api/events'); check('Upcoming events', r.d.items.length === 3 && r.d.items[0].rsvp_count === 7, r.d.items?.length);
  r = await call('x', 'GET', '/api/events?when=past'); check('Past events', r.d.items.length === 2);
  r = await call('x', 'GET', '/api/events/1'); check('Event page', r.d.event?.id === 1);
  r = await call('x', 'POST', '/api/events/1/rsvp', {}); check('Visitor must log in to register', r.s === 401);
  r = await call('m', 'POST', '/api/events/1/rsvp', { guests: 2 }); check('Register for event with guests', r.d.event?.rsvp_count === 10, r.d);
  r = await call('m', 'GET', '/api/my/rsvps'); check('My registrations', r.d.items.length === 1);
  r = await call('m', 'DELETE', '/api/events/1/rsvp'); check('Cancel registration', r.d.event?.rsvp_count === 7 && !r.d.event.my_rsvp, r.d);
  r = await call('m', 'POST', '/api/events/4/rsvp', {}); check('Cannot register for a past event', r.s === 400);
  r = await call('m', 'POST', '/api/events/1/rsvp', { guests: 1 });

  group = 'Opportunities board';
  r = await call('x', 'GET', '/api/listings'); check('All live posts with counts', r.d.items.length === 8 && r.d.counts.hiring === 2, r.d.counts);
  r = await call('x', 'GET', '/api/listings?type=space'); check('Filter by type', r.d.items.length === 2);
  r = await call('x', 'GET', '/api/listings?q=pragati'); check('Search posts by business name', r.d.items.length === 2);
  r = await call('x', 'GET', '/api/listings/1'); check('Visitor does not see contact number', r.s === 200 && !r.d.listing.contact_phone);
  r = await call('r', 'GET', '/api/listings/1'); check('Logged-in user sees contact number', !!r.d.listing?.contact_phone);
  r = await call('m', 'POST', '/api/listings', { type: 'hiring', title: 'Need welder', description: 'Two welders' }); check('New post goes to approval', r.d.listing?.status === 'pending', r.d); const L = r.d.listing.id;
  r = await call('x', 'GET', `/api/listings/${L}`); check('Unapproved post is hidden', r.s === 404);
  r = await call('m', 'PUT', `/api/listings/${L}`, { type: 'hiring', title: 'Need 3 welders', description: 'x' }); check('Edit my post', r.d.listing?.title === 'Need 3 welders');
  r = await call('s', 'PUT', `/api/listings/${L}`, { type: 'hiring', title: 'hack', description: 'x' }); check('Cannot edit someone else’s post', r.s === 404);
  r = await call('m', 'POST', `/api/listings/${L}/close`, {}); check('Close my post', r.d.status === 'closed');
  r = await call('m', 'POST', `/api/listings/${L}/close`, { reopen: true }); check('Reopen my post', r.d.status === 'pending');
  r = await call('m', 'GET', '/api/my/listings'); check('My posts', r.d.items.length === 1);
  r = await call('m', 'POST', '/api/listings', { type: 'service', title: 'Temp', description: 'x' }); const L2 = r.d.listing.id;
  r = await call('m', 'DELETE', `/api/listings/${L2}`); check('Delete my post', r.d.ok);

  group = 'Messages';
  r = await call('m', 'POST', '/api/threads', { business_slug: 'shree-balaji-rice-mills', body: 'Hello' }); check('Send message to a business', !!r.d.thread_id, r.d); const T = r.d.thread_id;
  r = await call('m', 'POST', '/api/threads', { listing_id: 3, body: 'Is it free?' }); check('Reply to a post', !!r.d.thread_id);
  r = await call('r', 'GET', '/api/unread'); check('Unread message count', r.d.count === 2, r.d);
  r = await call('r', 'GET', '/api/threads'); check('Inbox', r.d.items.length === 2 && r.d.items.some((t) => t.other_name === 'Test Owner 2'));
  r = await call('r', 'GET', `/api/threads/${T}`); check('Open a conversation', r.d.messages?.length === 1);
  r = await call('r', 'GET', '/api/unread'); check('Opening marks it read', r.d.count === 1, r.d);
  r = await call('r', 'POST', `/api/threads/${T}/messages`, { body: 'Namaste' }); check('Reply in conversation', r.d.ok);
  r = await call('s', 'GET', `/api/threads/${T}`); check('Others cannot read my conversation', r.s === 404);
  r = await call('r', 'POST', '/api/threads', { business_slug: 'shree-balaji-rice-mills', body: 'me' }); check('Cannot message yourself', r.s === 400);

  group = 'Notices and contact';
  r = await call('x', 'GET', '/api/notices'); check('Notices, pinned first', r.d.items.length === 3 && r.d.items[0].pinned === 1);
  r = await call('x', 'POST', '/api/contact', { name: 'Visitor', phone: '99', message: 'Hi' }); check('Contact form', r.d.ok, r.d);
  r = await call('x', 'POST', '/api/contact', { name: 'Visitor', message: 'Hi' }); check('Contact form needs phone or email', r.s === 400);

  group = 'Admin · overview and users';
  r = await call('m', 'GET', '/api/admin/overview'); check('Members cannot open admin', r.s === 403);
  r = await call('a', 'POST', '/api/auth/login', { email: 'admin@chamber.local', password: 'admin123' }); check('Admin login', r.d.user?.role === 'admin', r.d);
  r = await call('a', 'GET', '/api/admin/overview'); check('Dashboard counts', r.d.counts.pending_businesses === 2 && r.d.counts.new_enquiries === 2, r.d.counts);
  r = await call('a', 'GET', '/api/admin/users'); check('List users', r.d.items.length === 16, r.d.items?.length);
  r = await call('a', 'GET', '/api/admin/users?q=narmada'); check('Search users by business name', r.d.items.length === 1);
  const uid = (await call('m', 'GET', '/api/me')).d.user.id;
  const sid = (await call('s', 'GET', '/api/me')).d.user.id;
  r = await call('a', 'PUT', `/api/admin/users/${sid}`, { password: 'reset123' }); check('Reset a user’s password', r.d.ok);
  r = await call('z', 'POST', '/api/auth/login', { email: 'seek@example.com', password: 'reset123' }); check('Reset password works', r.s === 200);
  r = await call('a', 'PUT', '/api/admin/users/1', { role: 'member' }); check('Admin cannot remove own access', r.s === 400);

  group = 'Admin · approvals';
  r = await call('a', 'GET', '/api/admin/businesses?status=pending'); check('Businesses waiting for approval', r.d.items.length === 2);
  const B = r.d.items.find((b) => b.slug === 'test-works').id;
  const B2 = r.d.items.find((b) => b.slug !== 'test-works').id;
  r = await call('a', 'PUT', `/api/admin/businesses/${B}`, { status: 'approved', featured: true }); check('Approve and feature a business', r.d.ok);
  r = await call('x', 'GET', '/api/businesses/test-works'); check('Approved business appears publicly', r.d.business?.featured === 1);
  r = await call('a', 'PUT', `/api/admin/businesses/${B2}`, { status: 'rejected' }); check('Reject a business', r.d.ok);
  r = await call('a', 'DELETE', `/api/admin/businesses/${B2}`); check('Delete a business', r.d.ok);
  r = await call('a', 'GET', '/api/admin/listings?status=pending'); check('Posts waiting for approval', r.d.items.length === 2, r.d.items?.length);
  r = await call('a', 'PUT', `/api/admin/listings/${L}`, { status: 'approved' }); check('Approve a post', r.d.ok);
  r = await call('x', 'GET', `/api/listings/${L}`); check('Approved post appears publicly', r.s === 200);

  r = await call('m', 'DELETE', `/api/admin/listings/${L}`); check('Members cannot use admin delete', r.s === 403);
  r = await call('a', 'DELETE', `/api/admin/listings/${L}`); const gone = await call('a', 'GET', `/api/listings/${L}`); check('Delete a post (admin)', r.d.ok && gone.s === 404, r.d);

  group = 'Admin · events';
  const soon = new Date(Date.now() + 864e5).toISOString();
  r = await call('a', 'POST', '/api/admin/events', { title: 'Test Event', start_at: soon, capacity: 2 }); check('Create event', !!r.d.id, r.d); const E = r.d.id;
  r = await call('m', 'POST', `/api/events/${E}/rsvp`, { guests: 2 }); check('Full event refuses more people', r.s === 400);
  r = await call('a', 'PUT', `/api/admin/events/${E}`, { title: 'Test Event 2', start_at: soon, status: 'draft' }); check('Edit event', r.d.ok);
  r = await call('x', 'GET', `/api/events/${E}`); check('Draft event is hidden', r.s === 404);
  r = await call('a', 'GET', '/api/admin/events'); check('All events with registration counts', r.d.items.length === 6);
  r = await call('a', 'GET', '/api/admin/events/1/rsvps'); check('Who registered', r.d.items.length === 6, r.d.items?.length);
  r = await call('a', 'GET', '/api/admin/events/1/rsvps.csv'); check('Download registrations (CSV)', r.s === 200 && r.d.includes('Name,Business'));
  r = await call('a', 'DELETE', `/api/admin/events/${E}`); check('Delete event', r.d.ok);

  group = 'Admin · notices, enquiries, settings';
  r = await call('a', 'POST', '/api/admin/notices', { title: 'N', body: 'b', pinned: true }); check('Post a notice', !!r.d.id); const N = r.d.id;
  r = await call('a', 'PUT', `/api/admin/notices/${N}`, { title: 'N2' }); check('Edit a notice', r.d.ok);
  r = await call('a', 'DELETE', `/api/admin/notices/${N}`); check('Delete a notice', r.d.ok);
  r = await call('a', 'GET', '/api/admin/enquiries'); check('Read enquiries', r.d.items.length === 2); const Q = r.d.items[0].id;
  r = await call('a', 'PUT', `/api/admin/enquiries/${Q}`, { handled: true }); check('Mark enquiry handled', r.d.ok);
  r = await call('a', 'DELETE', `/api/admin/enquiries/${Q}`); check('Delete enquiry', r.d.ok);
  r = await call('a', 'GET', '/api/admin/settings'); check('Read settings', r.d.moderation === 'on');
  r = await call('a', 'PUT', '/api/admin/settings', { tagline: 'New tag', moderation: 'off', categories: ['Packaging', 'Other'] }); check('Save settings and categories', r.d.tagline === 'New tag' && r.d.categories.length === 2, r.d);
  r = await call('m', 'POST', '/api/listings', { type: 'service', title: 'Boxes', description: 'We make boxes' }); check('With approval off, posts go live at once', r.d.listing?.status === 'approved');

  group = 'Admin · suspend and delete';
  r = await call('a', 'PUT', `/api/admin/users/${uid}`, { status: 'suspended' }); check('Suspend a user', r.d.ok);
  r = await call('m', 'GET', '/api/me'); check('Suspended user is logged out', r.d.user === null);
  r = await call('z', 'POST', '/api/auth/login', { email: 'test@example.com', password: 'secret2' }); check('Suspended user cannot log in', r.s === 403);
  r = await call('a', 'DELETE', `/api/admin/users/${uid}`); check('Delete a user', r.d.ok);
  r = await call('x', 'GET', '/api/businesses/test-works'); check('Their business goes with them', r.s === 404);
  r = await call('a', 'GET', '/api/admin/events/1/rsvps'); check('Their registrations go too', r.d.items.length === 5, r.d.items?.length);

  group = 'Safety';
  const form = await fetch(base + '/api/contact', { method: 'POST', body: 'name=x' }); check('Forms from other websites are refused', form.status === 415);
  const users = await (await getDb()).collection('users').find().toArray();
  check('Passwords are stored encrypted', users.every((u) => /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(u.password_hash)));

  const missed = routes.filter((x) => !hit.has(x.key)).map((x) => x.key);
  const failed = results.filter((x) => !x.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed. Routes exercised: ${routes.length - missed.length}/${routes.length}${missed.length ? ' · missed: ' + missed.join(', ') : ''}`);
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(results));
  srv.close(); await (await getDb()).dropDatabase(); await mem.stop();
  process.exit(failed || missed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
