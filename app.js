// Chamber platform — JSON API on MongoDB.
// handle(req, res) serves /api/* and /uploads/*. It is used by server.js (local / any Node host)
// and by api/index.js (Vercel serverless function).
const crypto = require('crypto');
const { getDb, nextId, hashPassword, verifyPassword, uniqueSlug, getSettings, setSetting } = require('./db');

const SESSION_DAYS = 30;
const LISTING_TYPES = ['hiring', 'seeking', 'space', 'requirement', 'service'];
const ON_VERCEL = !!process.env.VERCEL;
const nowIso = () => new Date().toISOString();

// ---------------- small utilities ----------------
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

function str(v, max = 500) { return v == null ? '' : String(v).trim().slice(0, max); }
function need(v, label, max) { const s = str(v, max); if (!s) fail(400, `${label} is required`); return s; }
function int(v, def = 0) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : def; }
function uploadPath(v) { const s = str(v, 200); return /^\/uploads\/[\w.-]+$/.test(s) ? s : ''; }
function website(v) {
  let s = str(v, 200); if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; }
}
function emailOk(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function isoDate(v, label) {
  const d = new Date(v); if (!v || isNaN(d)) fail(400, `${label} is not a valid date`); return d.toISOString();
}
// case-insensitive "contains" match, with the search text escaped
function rx(q) { return new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
function arr(v) { if (Array.isArray(v)) return v; try { const a = JSON.parse(v); return Array.isArray(a) ? a : []; } catch { return []; } }
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
function readBody(req, limit = 4 * 1024 * 1024) {
  // some hosts (Vercel) may already have read and parsed the body
  if (req.body !== undefined && req.readableEnded) {
    if (typeof req.body === 'object' && req.body !== null && !Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
    try { return Promise.resolve(req.body ? JSON.parse(String(req.body)) : {}); } catch { return Promise.reject(new HttpError(400, 'Invalid JSON')); }
  }
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Upload too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// ---------------- data access ----------------
let D = null; // the connected database, set on every request
const col = (n) => D.collection(n);
const proj = (p) => ({ _id: 0, ...(p || {}) });
const one = (n, filter, p) => col(n).findOne(filter, { projection: proj(p) });
const many = (n, filter, opts = {}) => col(n).find(filter, { ...opts, projection: proj(opts.projection) }).toArray();
const count = (n, filter = {}) => col(n).countDocuments(filter);
const NOCASE = { locale: 'en', strength: 2 };
const byId = (rows, key = 'id') => new Map(rows.map((r) => [r[key], r]));
const ids = (rows, key) => [...new Set(rows.map((r) => r[key]).filter((v) => v != null))];

// ---------------- sessions ----------------
async function currentUser(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const s = await one('sessions', { token, expires: { $gt: new Date() } });
  if (!s) return null;
  return one('users', { id: s.user_id, status: 'active' });
}
async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await col('sessions').insertOne({ token, user_id: userId, expires: new Date(Date.now() + SESSION_DAYS * 86400000) });
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${ON_VERCEL ? '; Secure' : ''}`);
}
async function publicUser(u) {
  if (!u) return null;
  const biz = await one('businesses', { user_id: u.id }, { id: 1, name: 1, slug: 1, status: 1, logo: 1 });
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, whatsapp: u.whatsapp, role: u.role,
    headline: u.headline, city: u.city, bio: u.bio, avatar: u.avatar, created_at: u.created_at, business: biz || null,
  };
}

// simple throttle: 10 attempts / 10 minutes per IP (per server instance)
const attempts = new Map();
function clientIp(req) {
  if (ON_VERCEL) { const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim(); if (f) return f; }
  return req.socket?.remoteAddress || 'x';
}
function throttle(req) {
  const ip = clientIp(req);
  const now = Date.now();
  const a = attempts.get(ip) || { n: 0, t: now };
  if (now - a.t > 600000) { a.n = 0; a.t = now; }
  a.n++; attempts.set(ip, a);
  if (a.n > 10) fail(429, 'Too many attempts. Please wait a few minutes and try again.');
}

// ---------------- router ----------------
const routes = [];
function route(method, pattern, handler, auth = null) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, auth });
}

// ---------------- public: settings & stats ----------------
route('GET', '/api/settings', async () => {
  const s = await getSettings(D);
  return { chamber_name: s.chamber_name, tagline: s.tagline, city: s.city, phone: s.phone, whatsapp: s.whatsapp,
    email: s.email, address: s.address, about: s.about, categories: s.categories };
});
route('GET', '/api/stats', async () => ({
  members: await count('businesses', { status: 'approved' }),
  events: await count('events', { status: 'published' }),
  openings: await count('listings', { status: 'approved' }),
  categories: (await col('businesses').distinct('category', { status: 'approved' })).length,
}));

// ---------------- auth ----------------
route('GET', '/api/me', async ({ user }) => ({ user: await publicUser(user) }));
route('POST', '/api/auth/register', async ({ body, res, req }) => {
  throttle(req);
  const name = need(body.name, 'Name', 100);
  const email = need(body.email, 'Email', 150).toLowerCase();
  if (!emailOk(email)) fail(400, 'Please enter a valid email address');
  const phone = need(body.phone, 'Mobile number', 20);
  const password = String(body.password || '');
  if (password.length < 6) fail(400, 'Password must be at least 6 characters');
  const role = body.account_type === 'individual' ? 'individual' : 'member';
  const taken = 'An account with this email already exists. Please log in.';
  if (await one('users', { email }, { id: 1 })) fail(409, taken);
  const u = { id: await nextId(D, 'users'), name, email, phone, whatsapp: phone, password_hash: hashPassword(password), role,
    status: 'active', headline: '', city: str(body.city, 80), bio: '', avatar: '', created_at: nowIso() };
  try { await col('users').insertOne(u); } catch (e) { if (e.code === 11000) fail(409, taken); throw e; }
  await startSession(res, u.id);
  return { user: await publicUser(u) };
});
route('POST', '/api/auth/login', async ({ body, res, req }) => {
  throttle(req);
  const id = str(body.email, 150).toLowerCase();
  const u = id ? await one('users', { $or: [{ email: id }, { phone: id }] }) : null;
  if (!u || !verifyPassword(String(body.password || ''), u.password_hash)) fail(401, 'Email/mobile or password is incorrect');
  if (u.status !== 'active') fail(403, 'This account has been suspended. Please contact the chamber office.');
  await startSession(res, u.id);
  return { user: await publicUser(u) };
});
route('POST', '/api/auth/logout', async ({ req, res }) => {
  const t = parseCookies(req).sid;
  if (t) await col('sessions').deleteOne({ token: t });
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  return { ok: true };
});
route('PUT', '/api/me', async ({ user, body }) => {
  const name = need(body.name, 'Name', 100);
  await col('users').updateOne({ id: user.id }, { $set: { name, phone: str(body.phone, 20), whatsapp: str(body.whatsapp, 20),
    headline: str(body.headline, 120), city: str(body.city, 80), bio: str(body.bio, 2000), avatar: uploadPath(body.avatar) } });
  return { user: await publicUser(await one('users', { id: user.id })) };
}, 'user');
route('PUT', '/api/me/password', async ({ user, body }) => {
  if (!verifyPassword(String(body.current || ''), user.password_hash)) fail(400, 'Current password is incorrect');
  const pw = String(body.password || '');
  if (pw.length < 6) fail(400, 'New password must be at least 6 characters');
  await col('users').updateOne({ id: user.id }, { $set: { password_hash: hashPassword(pw) } });
  return { ok: true };
}, 'user');

// ---------------- uploads (stored in MongoDB, so they work on hosts without a disk) ----------------
const MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
route('POST', '/api/upload', async ({ body, user }) => {
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
  if (!m) fail(400, 'Please choose a JPG, PNG or WEBP image');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) fail(413, 'Image must be smaller than 3 MB');
  const sig = buf.subarray(0, 12).toString('hex');
  const okSig = sig.startsWith('89504e47') || sig.startsWith('ffd8ff') || sig.startsWith('47494638') || (sig.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP');
  if (!okSig) fail(400, 'This file does not look like an image');
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${MIME[m[1]]}`;
  await col('uploads').insertOne({ name, type: m[1], size: buf.length, data: buf, user_id: user.id, created_at: nowIso() });
  return { url: `/uploads/${name}` };
}, 'user');
async function serveUpload(res, name) {
  const f = /^[\w.-]+$/.test(name) ? await col('uploads').findOne({ name }) : null;
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  const data = Buffer.from(f.data.buffer);
  res.writeHead(200, { 'Content-Type': f.type, 'Content-Length': data.length,
    'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  res.end(data);
}

// ---------------- businesses (directory) ----------------
const BIZ_CARD = { id: 1, name: 1, slug: 1, category: 1, tagline: 1, city: 1, logo: 1, featured: 1, established: 1, phone: 1,
  whatsapp: 1, email: 1, products: 1, address: 1, website: 1, user_id: 1 };
async function withOwners(rows, fields = { name: 'owner_name' }) {
  const users = byId(await many('users', { id: { $in: ids(rows, 'user_id') } }, { projection: { id: 1, ...Object.fromEntries(Object.keys(fields).map((k) => [k, 1])) } }));
  return rows.map((r) => { const u = users.get(r.user_id) || {}; for (const [k, as] of Object.entries(fields)) r[as] = u[k] ?? null; return r; });
}
route('GET', '/api/businesses', async ({ query }) => {
  const f = { status: 'approved' };
  const q = str(query.q, 100);
  if (q) { const r = rx(q); f.$or = ['name', 'category', 'products', 'about', 'city', 'tagline'].map((k) => ({ [k]: r })); }
  if (query.category) f.category = str(query.category, 100);
  if (query.city) f.city = str(query.city, 80);
  if (query.featured) f.featured = 1;
  const limit = Math.max(1, Math.min(int(query.limit, 200), 200));
  const rows = await col('businesses').find(f, { projection: proj(BIZ_CARD), collation: NOCASE,
    sort: query.sort === 'new' ? { created_at: -1 } : { featured: -1, name: 1 }, limit }).toArray();
  const items = (await withOwners(rows)).map(({ user_id, ...b }) => b);
  const cities = (await col('businesses').distinct('city', { status: 'approved', city: { $ne: '' } })).sort();
  const categories = (await col('businesses').aggregate([{ $match: { status: 'approved' } },
    { $group: { _id: '$category', n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }]).toArray()).map((r) => ({ category: r._id, n: r.n }));
  return { items, cities, categories };
});
const canSeeBiz = (b, user) => b && (b.status === 'approved' || (user && (user.id === b.user_id || user.role === 'admin')));
route('GET', '/api/businesses/:slug', async ({ params, user }) => {
  const b = await one('businesses', { slug: params.slug });
  if (!canSeeBiz(b, user)) fail(404, 'Business not found');
  await withOwners([b], { name: 'owner_name', headline: 'owner_headline' });
  b.photos = arr(b.photos);
  b.listings = await many('listings', { user_id: b.user_id, status: 'approved' },
    { projection: { id: 1, type: 1, title: 1, location: 1, price: 1, created_at: 1 }, sort: { created_at: -1 } });
  return { business: b };
});

// Digital business card: downloadable contact (vCard) that opens in any phone's Contacts app.
route('GET', '/api/businesses/:slug/vcard', async ({ params, user, res }) => {
  const b = await one('businesses', { slug: params.slug });
  if (!canSeeBiz(b, user)) fail(404, 'Business not found');
  await withOwners([b]);
  const e = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const parts = String(b.owner_name || '').trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : '';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(last)};${e(parts.join(' '))};;;`, `FN:${e(b.owner_name || b.name)}`, `ORG:${e(b.name)}`, `TITLE:${e(b.category)}`];
  if (b.phone) lines.push(`TEL;TYPE=WORK,VOICE:${e(b.phone)}`);
  if (b.whatsapp && b.whatsapp !== b.phone) lines.push(`TEL;TYPE=CELL:${e(b.whatsapp)}`);
  if (b.email) lines.push(`EMAIL;TYPE=WORK:${e(b.email)}`);
  if (b.website) lines.push(`URL:${e(b.website)}`);
  if (b.address || b.city) lines.push(`ADR;TYPE=WORK:;;${e(b.address)};${e(b.city)};;;India`);
  if (b.tagline) lines.push(`NOTE:${e(b.tagline)}`);
  lines.push('END:VCARD');
  res.writeHead(200, { 'Content-Type': 'text/vcard; charset=utf-8', 'Content-Disposition': `attachment; filename="${b.slug}.vcf"`, 'Cache-Control': 'no-store' });
  res.end(lines.join('\r\n') + '\r\n');
  return undefined;
});

route('GET', '/api/my/business', async ({ user }) => {
  const b = await one('businesses', { user_id: user.id });
  if (b) b.photos = arr(b.photos);
  return { business: b || null };
}, 'user');
route('PUT', '/api/my/business', async ({ user, body }) => {
  const settings = await getSettings(D);
  const name = need(body.name, 'Business name', 120);
  const category = need(body.category, 'Category', 100);
  if (!settings.categories.includes(category)) fail(400, 'Please choose a category from the list');
  const photos = Array.isArray(body.photos) ? body.photos.map(uploadPath).filter(Boolean).slice(0, 6) : [];
  const fields = {
    name, category, tagline: str(body.tagline, 140), about: str(body.about, 3000), products: str(body.products, 1000),
    city: str(body.city, 80), address: str(body.address, 300), phone: str(body.phone, 20), whatsapp: str(body.whatsapp, 20),
    email: str(body.email, 150), website: website(body.website), established: str(body.established, 10),
    employees: str(body.employees, 40), logo: uploadPath(body.logo), photos,
  };
  if (fields.email && !emailOk(fields.email)) fail(400, 'Business email is not valid');
  const existing = await one('businesses', { user_id: user.id });
  if (existing) {
    const slug = existing.name === name ? existing.slug : await uniqueSlug(D, name, existing.id);
    const status = existing.status === 'rejected' ? 'pending' : existing.status;
    await col('businesses').updateOne({ id: existing.id }, { $set: { ...fields, slug, status } });
  } else {
    const status = user.role === 'admin' ? 'approved' : 'pending';
    await col('businesses').insertOne({ id: await nextId(D, 'businesses'), user_id: user.id, ...fields,
      slug: await uniqueSlug(D, name), status, featured: 0, created_at: nowIso() });
    if (user.role === 'individual') await col('users').updateOne({ id: user.id }, { $set: { role: 'member' } });
  }
  const b = await one('businesses', { user_id: user.id });
  b.photos = arr(b.photos);
  return { business: b };
}, 'user');

// ---------------- events ----------------
async function rsvpTotals(eventIds) {
  const rows = await col('rsvps').aggregate([{ $match: { event_id: { $in: eventIds } } },
    { $group: { _id: '$event_id', c: { $sum: { $add: [1, '$guests'] } } } }]).toArray();
  return new Map(rows.map((r) => [r._id, r.c]));
}
async function eventRows(events, user) {
  const list = events.map((e) => e.id);
  const totals = await rsvpTotals(list);
  const mine = user ? byId(await many('rsvps', { event_id: { $in: list }, user_id: user.id }, { projection: { event_id: 1, guests: 1 } }), 'event_id') : new Map();
  return events.map((e) => {
    e.rsvp_count = totals.get(e.id) || 0;
    const r = mine.get(e.id); e.my_rsvp = r ? { guests: r.guests } : null;
    return e;
  });
}
const eventRow = async (e, user) => (await eventRows([e], user))[0];
// "ends" = end_at if set, else start_at
const endsBefore = (t) => ({ $or: [{ end_at: { $type: 'string', $lt: t } }, { end_at: null, start_at: { $lt: t } }] });
const endsFrom = (t) => ({ $or: [{ end_at: { $type: 'string', $gte: t } }, { end_at: null, start_at: { $gte: t } }] });
route('GET', '/api/events', async ({ query, user }) => {
  const past = query.when === 'past';
  const now = nowIso();
  const rows = await many('events', { status: { $ne: 'draft' }, ...(past ? endsBefore(now) : endsFrom(now)) },
    { sort: { start_at: past ? -1 : 1 }, limit: 50 });
  return { items: await eventRows(rows, user) };
});
route('GET', '/api/events/:id', async ({ params, user }) => {
  const e = await one('events', { id: int(params.id) });
  if (!e || (e.status === 'draft' && user?.role !== 'admin')) fail(404, 'Event not found');
  return { event: await eventRow(e, user) };
});
route('POST', '/api/events/:id/rsvp', async ({ params, user, body }) => {
  const e = await one('events', { id: int(params.id), status: 'published' });
  if (!e) fail(404, 'Event not found or registrations closed');
  if (new Date(e.end_at || e.start_at) < new Date()) fail(400, 'This event is already over');
  const guests = Math.max(0, Math.min(5, int(body.guests)));
  const existing = await one('rsvps', { event_id: e.id, user_id: user.id });
  if (e.capacity > 0) {
    const taken = ((await rsvpTotals([e.id])).get(e.id) || 0) - (existing ? 1 + existing.guests : 0);
    if (taken + 1 + guests > e.capacity) fail(400, 'Sorry, this event is full');
  }
  await col('rsvps').updateOne({ event_id: e.id, user_id: user.id },
    { $set: { guests }, $setOnInsert: { created_at: nowIso() } }, { upsert: true });
  return { event: await eventRow(e, user) };
}, 'user');
route('DELETE', '/api/events/:id/rsvp', async ({ params, user }) => {
  await col('rsvps').deleteOne({ event_id: int(params.id), user_id: user.id });
  const e = await one('events', { id: int(params.id) });
  if (!e) fail(404, 'Event not found');
  return { event: await eventRow(e, user) };
}, 'user');
route('GET', '/api/my/rsvps', async ({ user }) => {
  const rs = await many('rsvps', { user_id: user.id });
  const evs = byId(await many('events', { id: { $in: ids(rs, 'event_id') } }, { projection: { id: 1, title: 1, start_at: 1, venue: 1 } }));
  const items = rs.filter((r) => evs.has(r.event_id)).map((r) => ({ ...evs.get(r.event_id), guests: r.guests }))
    .sort((a, b) => String(b.start_at).localeCompare(String(a.start_at)));
  return { items };
}, 'user');

// ---------------- listings (opportunities board) ----------------
async function decorateListings(rows) {
  const uids = ids(rows, 'user_id');
  const users = byId(await many('users', { id: { $in: uids } }, { projection: { id: 1, name: 1, headline: 1, city: 1 } }));
  const bizs = byId(await many('businesses', { user_id: { $in: uids }, status: 'approved' }, { projection: { user_id: 1, name: 1, slug: 1, logo: 1 } }), 'user_id');
  return rows.filter((l) => users.has(l.user_id)).map((l) => {
    const u = users.get(l.user_id); const b = bizs.get(l.user_id);
    return { ...l, poster_name: u.name, poster_headline: u.headline, poster_city: u.city,
      business_name: b ? b.name : null, business_slug: b ? b.slug : null, business_logo: b ? b.logo : null };
  });
}
const listingById = async (id) => (await decorateListings(await many('listings', { id })))[0];
route('GET', '/api/listings', async ({ query }) => {
  const f = { status: 'approved' };
  if (LISTING_TYPES.includes(query.type)) f.type = query.type;
  const q = str(query.q, 100);
  if (q) {
    const r = rx(q);
    const bizUsers = await col('businesses').distinct('user_id', { status: 'approved', name: r });
    f.$or = [{ title: r }, { description: r }, { location: r }, { user_id: { $in: bizUsers } }];
  }
  const limit = Math.max(1, Math.min(int(query.limit, 100), 200));
  const items = await decorateListings(await many('listings', f, { sort: { created_at: -1 }, limit }));
  const counts = {};
  (await col('listings').aggregate([{ $match: { status: 'approved' } }, { $group: { _id: '$type', n: { $sum: 1 } } }]).toArray())
    .forEach((r) => { counts[r._id] = r.n; });
  return { items, counts };
});
route('GET', '/api/listings/:id', async ({ params, user }) => {
  const l = await listingById(int(params.id));
  if (!l) fail(404, 'Post not found');
  const mine = user && (user.id === l.user_id || user.role === 'admin');
  if (l.status !== 'approved' && !mine) fail(404, 'Post not found');
  // contact numbers only for logged-in users — keeps scrapers out
  if (user) {
    const poster = await one('users', { id: l.user_id }, { phone: 1, whatsapp: 1 });
    l.contact_phone = poster.phone; l.contact_whatsapp = poster.whatsapp || poster.phone;
  }
  return { listing: l };
});
function listingFields(body) {
  const type = str(body.type, 20);
  if (!LISTING_TYPES.includes(type)) fail(400, 'Please choose what kind of post this is');
  return { type, title: need(body.title, 'Title', 140), description: need(body.description, 'Details', 4000),
    location: str(body.location, 120), price: str(body.price, 80) };
}
const ownListing = async (user, id) => {
  const l = await one('listings', { id });
  if (!l || (l.user_id !== user.id && user.role !== 'admin')) fail(404, 'Post not found');
  return l;
};
route('POST', '/api/listings', async ({ user, body }) => {
  const f = listingFields(body);
  const status = user.role === 'admin' || (await getSettings(D)).moderation !== 'on' ? 'approved' : 'pending';
  const id = await nextId(D, 'listings');
  await col('listings').insertOne({ id, user_id: user.id, ...f, status, created_at: nowIso() });
  return { listing: await listingById(id) };
}, 'user');
route('PUT', '/api/listings/:id', async ({ user, params, body }) => {
  const l = await ownListing(user, int(params.id));
  const f = listingFields(body);
  let status = l.status;
  if (status !== 'closed' && user.role !== 'admin' && (await getSettings(D)).moderation === 'on') status = 'pending';
  if (status === 'rejected') status = 'pending';
  await col('listings').updateOne({ id: l.id }, { $set: { ...f, status } });
  return { listing: await listingById(l.id) };
}, 'user');
route('POST', '/api/listings/:id/close', async ({ user, params, body }) => {
  const l = await ownListing(user, int(params.id));
  const reopen = body.reopen === true;
  const status = reopen ? ((await getSettings(D)).moderation === 'on' && user.role !== 'admin' ? 'pending' : 'approved') : 'closed';
  await col('listings').updateOne({ id: l.id }, { $set: { status } });
  return { ok: true, status };
}, 'user');
async function deleteListings(filter) {
  const gone = await col('listings').distinct('id', filter);
  if (!gone.length) return;
  await col('listings').deleteMany({ id: { $in: gone } });
  await col('threads').updateMany({ listing_id: { $in: gone } }, { $set: { listing_id: null } });
}
route('DELETE', '/api/listings/:id', async ({ user, params }) => {
  const l = await ownListing(user, int(params.id));
  await deleteListings({ id: l.id });
  return { ok: true };
}, 'user');
route('GET', '/api/my/listings', async ({ user }) => ({
  items: await many('listings', { user_id: user.id }, { sort: { created_at: -1 } }),
}), 'user');

// ---------------- messages ----------------
async function addMessage(threadId, senderId, body) {
  const t = nowIso();
  await col('messages').insertOne({ id: await nextId(D, 'messages'), thread_id: threadId, sender_id: senderId, body, is_read: 0, created_at: t });
  await col('threads').updateOne({ id: threadId }, { $set: { updated_at: t } });
}
route('POST', '/api/threads', async ({ user, body }) => {
  let toId = int(body.to_user_id); let listingId = null; let subject = str(body.subject, 140);
  if (body.listing_id) {
    const l = await one('listings', { id: int(body.listing_id), status: 'approved' });
    if (!l) fail(404, 'This post is no longer open');
    toId = l.user_id; listingId = l.id; subject = subject || l.title;
  } else if (body.business_slug) {
    const b = await one('businesses', { slug: str(body.business_slug, 80), status: 'approved' });
    if (!b) fail(404, 'Business not found');
    toId = b.user_id; subject = subject || `Enquiry for ${b.name}`;
  }
  const to = await one('users', { id: toId, status: 'active' }, { id: 1 });
  if (!to) fail(404, 'Recipient not found');
  if (to.id === user.id) fail(400, 'You cannot message yourself');
  const text = need(body.body, 'Message', 4000);
  let t = await one('threads', { $or: [{ a_id: user.id, b_id: to.id }, { a_id: to.id, b_id: user.id }], listing_id: listingId, subject });
  if (!t) {
    t = { id: await nextId(D, 'threads'), a_id: user.id, b_id: to.id, subject, listing_id: listingId, created_at: nowIso(), updated_at: nowIso() };
    await col('threads').insertOne({ ...t });
  }
  await addMessage(t.id, user.id, text);
  return { thread_id: t.id };
}, 'user');
route('GET', '/api/threads', async ({ user }) => {
  const threads = await many('threads', { $or: [{ a_id: user.id }, { b_id: user.id }] }, { sort: { updated_at: -1 } });
  const tids = threads.map((t) => t.id);
  const otherOf = (t) => (t.a_id === user.id ? t.b_id : t.a_id);
  const users = byId(await many('users', { id: { $in: [...new Set(threads.map(otherOf))] } }, { projection: { id: 1, name: 1, headline: 1, avatar: 1 } }));
  const last = new Map((await col('messages').aggregate([{ $match: { thread_id: { $in: tids } } }, { $sort: { id: -1 } },
    { $group: { _id: '$thread_id', body: { $first: '$body' } } }]).toArray()).map((r) => [r._id, r.body]));
  const unread = new Map((await col('messages').aggregate([{ $match: { thread_id: { $in: tids }, sender_id: { $ne: user.id }, is_read: 0 } },
    { $group: { _id: '$thread_id', n: { $sum: 1 } } }]).toArray()).map((r) => [r._id, r.n]));
  const items = threads.filter((t) => users.has(otherOf(t))).map((t) => {
    const u = users.get(otherOf(t));
    return { ...t, other_id: u.id, other_name: u.name, other_headline: u.headline, other_avatar: u.avatar,
      last_body: last.get(t.id) ?? null, unread: unread.get(t.id) || 0 };
  });
  return { items };
}, 'user');
async function threadFor(user, id) {
  const t = await one('threads', { id, $or: [{ a_id: user.id }, { b_id: user.id }] });
  if (!t) fail(404, 'Conversation not found');
  return t;
}
route('GET', '/api/threads/:id', async ({ user, params }) => {
  const t = await threadFor(user, int(params.id));
  const otherId = t.a_id === user.id ? t.b_id : t.a_id;
  const other = await one('users', { id: otherId }, { id: 1, name: 1, headline: 1, phone: 1, whatsapp: 1, avatar: 1 });
  const biz = await one('businesses', { user_id: otherId, status: 'approved' }, { name: 1, slug: 1 });
  await col('messages').updateMany({ thread_id: t.id, sender_id: { $ne: user.id } }, { $set: { is_read: 1 } });
  const messages = await many('messages', { thread_id: t.id }, { projection: { id: 1, sender_id: 1, body: 1, created_at: 1 }, sort: { id: 1 } });
  return { thread: t, other: { ...other, business: biz || null }, messages };
}, 'user');
route('POST', '/api/threads/:id/messages', async ({ user, params, body }) => {
  const t = await threadFor(user, int(params.id));
  await addMessage(t.id, user.id, need(body.body, 'Message', 4000));
  return { ok: true };
}, 'user');
route('GET', '/api/unread', async ({ user }) => {
  const tids = await col('threads').distinct('id', { $or: [{ a_id: user.id }, { b_id: user.id }] });
  return { count: await count('messages', { thread_id: { $in: tids }, sender_id: { $ne: user.id }, is_read: 0 }) };
}, 'user');

// ---------------- notices & contact ----------------
route('GET', '/api/notices', async () => ({ items: await many('notices', {}, { sort: { pinned: -1, created_at: -1 } }) }));
route('POST', '/api/contact', async ({ body, req }) => {
  throttle(req);
  const name = need(body.name, 'Name', 100);
  const message = need(body.message, 'Message', 3000);
  const email = str(body.email, 150); const phone = str(body.phone, 20);
  if (!email && !phone) fail(400, 'Please give a phone number or email so we can reply');
  if (email && !emailOk(email)) fail(400, 'Email is not valid');
  await col('enquiries').insertOne({ id: await nextId(D, 'enquiries'), name, email, phone, message, handled: 0, created_at: nowIso() });
  return { ok: true };
});

// ---------------- admin ----------------
route('GET', '/api/admin/overview', async () => {
  const now = nowIso();
  const [users, members, pb, pl, ol, ue, ne, m30, recent] = await Promise.all([
    count('users'), count('businesses', { status: 'approved' }), count('businesses', { status: 'pending' }),
    count('listings', { status: 'pending' }), count('listings', { status: 'approved' }),
    count('events', { status: 'published', ...endsFrom(now) }), count('enquiries', { handled: 0 }),
    count('messages', { created_at: { $gte: new Date(Date.now() - 30 * 86400000).toISOString() } }),
    many('users', {}, { projection: { id: 1, name: 1, email: 1, role: 1, created_at: 1 }, sort: { created_at: -1 }, limit: 6 }),
  ]);
  return {
    counts: { users, members, pending_businesses: pb, pending_listings: pl, open_listings: ol, upcoming_events: ue, new_enquiries: ne, messages_30d: m30 },
    recent_users: recent,
  };
}, 'admin');
route('GET', '/api/admin/users', async ({ query }) => {
  const q = str(query.q, 100);
  let f = {};
  if (q) {
    const r = rx(q);
    const bizUsers = await col('businesses').distinct('user_id', { name: r });
    f = { $or: [{ name: r }, { email: r }, { phone: r }, { id: { $in: bizUsers } }] };
  }
  const rows = await many('users', f, { projection: { id: 1, name: 1, email: 1, phone: 1, role: 1, status: 1, created_at: 1 }, sort: { created_at: -1 } });
  const bizs = byId(await many('businesses', { user_id: { $in: ids(rows, 'id') } }, { projection: { user_id: 1, name: 1 } }), 'user_id');
  return { items: rows.map((u) => ({ ...u, business_name: bizs.get(u.id)?.name ?? null })) };
}, 'admin');
route('PUT', '/api/admin/users/:id', async ({ user, params, body }) => {
  const id = int(params.id);
  const u = await one('users', { id });
  if (!u) fail(404, 'User not found');
  const role = ['admin', 'member', 'individual'].includes(body.role) ? body.role : u.role;
  const status = ['active', 'suspended'].includes(body.status) ? body.status : u.status;
  if (id === user.id && (role !== 'admin' || status !== 'active')) fail(400, 'You cannot remove your own admin access');
  if (body.password && String(body.password).length < 6) fail(400, 'Password must be at least 6 characters');
  const set = { role, status };
  if (body.password) set.password_hash = hashPassword(String(body.password));
  await col('users').updateOne({ id }, { $set: set });
  if (status === 'suspended') await col('sessions').deleteMany({ user_id: id });
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/users/:id', async ({ user, params }) => {
  const id = int(params.id);
  if (id === user.id) fail(400, 'You cannot delete your own account');
  // remove everything that belongs to this person
  const tids = await col('threads').distinct('id', { $or: [{ a_id: id }, { b_id: id }] });
  await Promise.all([
    col('users').deleteOne({ id }), col('sessions').deleteMany({ user_id: id }), col('businesses').deleteMany({ user_id: id }),
    col('rsvps').deleteMany({ user_id: id }), deleteListings({ user_id: id }),
    col('threads').deleteMany({ id: { $in: tids } }), col('messages').deleteMany({ $or: [{ thread_id: { $in: tids } }, { sender_id: id }] }),
  ]);
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/businesses', async ({ query }) => {
  const st = ['pending', 'approved', 'rejected'].includes(query.status) ? query.status : null;
  const rows = await many('businesses', st ? { status: st } : {}, { projection: { id: 1, name: 1, slug: 1, category: 1, city: 1,
    status: 1, featured: 1, logo: 1, created_at: 1, user_id: 1 }, sort: { created_at: -1 } });
  const items = (await withOwners(rows, { name: 'owner_name', email: 'owner_email', phone: 'owner_phone' })).map(({ user_id, ...b }) => b);
  return { items };
}, 'admin');
route('PUT', '/api/admin/businesses/:id', async ({ params, body }) => {
  const b = await one('businesses', { id: int(params.id) });
  if (!b) fail(404, 'Business not found');
  const status = ['pending', 'approved', 'rejected'].includes(body.status) ? body.status : b.status;
  const featured = body.featured == null ? b.featured : (body.featured ? 1 : 0);
  await col('businesses').updateOne({ id: b.id }, { $set: { status, featured } });
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/businesses/:id', async ({ params }) => {
  await col('businesses').deleteOne({ id: int(params.id) });
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/listings', async ({ query }) => {
  const st = ['pending', 'approved', 'rejected', 'closed'].includes(query.status) ? query.status : null;
  return { items: await decorateListings(await many('listings', st ? { status: st } : {}, { sort: { created_at: -1 } })) };
}, 'admin');
route('PUT', '/api/admin/listings/:id', async ({ params, body }) => {
  const st = ['pending', 'approved', 'rejected', 'closed'].includes(body.status) ? body.status : null;
  if (!st) fail(400, 'Invalid status');
  const r = await col('listings').updateOne({ id: int(params.id) }, { $set: { status: st } });
  if (!r.matchedCount) fail(404, 'Post not found');
  return { ok: true };
}, 'admin');

route('DELETE', '/api/admin/listings/:id', async ({ params }) => {
  await deleteListings({ id: int(params.id) });
  return { ok: true };
}, 'admin');

function eventFields(body) {
  const status = ['published', 'draft', 'cancelled'].includes(body.status) ? body.status : 'published';
  const start = isoDate(body.start_at, 'Start time');
  const end = body.end_at ? isoDate(body.end_at, 'End time') : null;
  if (end && end < start) fail(400, 'End time must be after start time');
  return { title: need(body.title, 'Title', 160), category: str(body.category, 60) || 'Meeting', description: str(body.description, 6000),
    venue: str(body.venue, 200), start_at: start, end_at: end, cover: uploadPath(body.cover), capacity: Math.max(0, int(body.capacity)),
    fee: str(body.fee, 80), status };
}
route('GET', '/api/admin/events', async () => {
  const rows = await many('events', {}, { sort: { start_at: -1 } });
  const totals = await rsvpTotals(rows.map((e) => e.id));
  return { items: rows.map((e) => ({ ...e, rsvp_count: totals.get(e.id) || 0 })) };
}, 'admin');
route('POST', '/api/admin/events', async ({ body }) => {
  const f = eventFields(body);
  const id = await nextId(D, 'events');
  await col('events').insertOne({ id, ...f, created_at: nowIso() });
  return { id };
}, 'admin');
route('PUT', '/api/admin/events/:id', async ({ params, body }) => {
  const r = await col('events').updateOne({ id: int(params.id) }, { $set: eventFields(body) });
  if (!r.matchedCount) fail(404, 'Event not found');
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/events/:id', async ({ params }) => {
  await col('events').deleteOne({ id: int(params.id) });
  await col('rsvps').deleteMany({ event_id: int(params.id) });
  return { ok: true };
}, 'admin');
async function rsvpRows(id) {
  const rs = await many('rsvps', { event_id: id }, { sort: { created_at: 1 } });
  const users = byId(await many('users', { id: { $in: ids(rs, 'user_id') } }, { projection: { id: 1, name: 1, email: 1, phone: 1 } }));
  const bizs = byId(await many('businesses', { user_id: { $in: ids(rs, 'user_id') } }, { projection: { user_id: 1, name: 1 } }), 'user_id');
  return rs.filter((r) => users.has(r.user_id)).map((r) => {
    const u = users.get(r.user_id);
    return { name: u.name, email: u.email, phone: u.phone, business: bizs.get(r.user_id)?.name ?? null, guests: r.guests, created_at: r.created_at };
  });
}
route('GET', '/api/admin/events/:id/rsvps', async ({ params }) => ({ items: await rsvpRows(int(params.id)) }), 'admin');
route('GET', '/api/admin/events/:id/rsvps.csv', async ({ params, res }) => {
  const rows = await rsvpRows(int(params.id));
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = ['Name,Business,Phone,Email,Extra guests,Registered on', ...rows.map((r) => [r.name, r.business, r.phone, r.email, r.guests, r.created_at].map(cell).join(','))].join('\r\n');
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="event-${int(params.id)}-registrations.csv"` });
  res.end('\ufeff' + csv);
  return undefined;
}, 'admin');

route('POST', '/api/admin/notices', async ({ body }) => {
  const id = await nextId(D, 'notices');
  await col('notices').insertOne({ id, title: need(body.title, 'Title', 200), body: str(body.body, 6000), pinned: body.pinned ? 1 : 0, created_at: nowIso() });
  return { id };
}, 'admin');
route('PUT', '/api/admin/notices/:id', async ({ params, body }) => {
  const r = await col('notices').updateOne({ id: int(params.id) }, { $set: { title: need(body.title, 'Title', 200), body: str(body.body, 6000), pinned: body.pinned ? 1 : 0 } });
  if (!r.matchedCount) fail(404, 'Notice not found');
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/notices/:id', async ({ params }) => {
  await col('notices').deleteOne({ id: int(params.id) });
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/enquiries', async () => ({ items: await many('enquiries', {}, { sort: { handled: 1, created_at: -1 } }) }), 'admin');
route('PUT', '/api/admin/enquiries/:id', async ({ params, body }) => {
  await col('enquiries').updateOne({ id: int(params.id) }, { $set: { handled: body.handled ? 1 : 0 } });
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/enquiries/:id', async ({ params }) => {
  await col('enquiries').deleteOne({ id: int(params.id) });
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/settings', () => getSettings(D), 'admin');
route('PUT', '/api/admin/settings', async ({ body }) => {
  for (const k of ['chamber_name', 'tagline', 'city', 'phone', 'whatsapp', 'email', 'address', 'about']) {
    if (body[k] != null) await setSetting(D, k, str(body[k], k === 'about' ? 4000 : 300));
  }
  if (!str((await getSettings(D)).chamber_name)) await setSetting(D, 'chamber_name', 'Chamber of Small & Micro Industries, Bundelkhand');
  if (body.moderation != null) await setSetting(D, 'moderation', body.moderation === 'on' ? 'on' : 'off');
  if (Array.isArray(body.categories)) {
    const cats = [...new Set(body.categories.map((c) => str(c, 80)).filter(Boolean))].slice(0, 60);
    if (!cats.length) fail(400, 'Keep at least one category');
    await setSetting(D, 'categories', JSON.stringify(cats));
  }
  return getSettings(D);
}, 'admin');

// ---------------- main handler ----------------
// Returns false when the path is not an API or upload path (the caller serves static files).
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const up = /^\/(?:api\/)?uploads\/([^/]+)$/.exec(pathname);
  if (!up && !pathname.startsWith('/api/')) return false;
  if (pathname === '/api/health') return health(res);
  try {
    D = await getDb();
    if (up) {
      if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Method not allowed');
      await serveUpload(res, decodeURIComponent(up[1]));
      return true;
    }
    // CSRF guard: state-changing API calls must be JSON (forms from other sites can't send that cross-origin without CORS)
    if (req.method !== 'GET' && !(req.headers['content-type'] || '').includes('application/json')) fail(415, 'Expected JSON');
    const r = routes.find((rt) => rt.method === req.method && rt.re.test(pathname));
    if (!r) fail(404, 'Not found');
    const m = r.re.exec(pathname);
    const params = {}; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const user = await currentUser(req);
    if (r.auth && !user) fail(401, 'Please log in to continue');
    if (r.auth === 'admin' && user.role !== 'admin') fail(403, 'Admins only');
    const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
    const query = Object.fromEntries(url.searchParams);
    const out = await r.handler({ req, res, params, query, body, user });
    if (out !== undefined && !res.headersSent) send(res, 200, out);
  } catch (e) {
    const known = e instanceof HttpError || e.dbError;
    if (!known) console.error(e);
    const msg = known ? e.message : (/Mongo|ECONN|getaddrinfo|querySrv|auth/i.test(`${e.name} ${e.message}`)
      ? 'Could not reach the database. Please try again in a minute.' : 'Something went wrong. Please try again.');
    if (!res.headersSent) send(res, e.status || 500, { error: msg });
  }
  return true;
}

// Health check: says whether the database answers and, if not, the likely reason. Never shows the address or password.
async function health(res) {
  const uri = process.env.MONGODB_URI || '';
  const out = { ok: false, uri_set: !!uri, uri_looks_valid: /^mongodb(\+srv)?:\/\/[^\s"'<>]+$/.test(uri), db_name: process.env.MONGODB_DB || 'chamber' };
  const t0 = Date.now();
  try {
    const db = await getDb(); await db.command({ ping: 1 });
    out.ok = true;
  } catch (e) {
    const m = `${e.name} ${e.message} ${e.codeName || ''}`;
    out.reason = !uri ? 'MONGODB_URI is not set on this host'
      : !out.uri_looks_valid ? 'MONGODB_URI has quotes, spaces or a <placeholder> in it'
      : /bad auth|Authentication failed|AuthenticationFailed/i.test(m) ? 'wrong database username or password'
      : /querySrv|ENOTFOUND|getaddrinfo/i.test(m) ? 'cluster address not found (check the host part of MONGODB_URI)'
      : /whitelist|allowlist|IP that isn|Server selection timed out|ReplicaSetNoPrimary|timed out|ECONNREFUSED|ETIMEDOUT|SSL|TLS|socket/i.test(m) ? 'cannot reach the cluster: allow 0.0.0.0/0 in Atlas Network Access'
      : 'other: ' + e.name;
    // short error text without any address, user name or password
    out.detail = String(e.message || '').replace(/mongodb(\+srv)?:\/\/\S+/g, '[uri]').replace(/[\w.-]+\.mongodb\.net(:\d+)?/g, '[host]').slice(0, 220);
  }
  out.ms = Date.now() - t0;
  send(res, out.ok ? 200 : 503, out);
  return true;
}

module.exports = { handle };
