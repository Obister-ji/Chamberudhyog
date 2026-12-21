// Chamber platform — HTTP server and JSON API.
// Zero dependencies: Node's http + built-in SQLite. Run: npm start
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, hashPassword, verifyPassword, uniqueSlug, getSettings, setSetting } = require('./db');

const PORT = Number(process.env.PORT) || 4300;
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const SESSION_DAYS = 30;
const LISTING_TYPES = ['hiring', 'seeking', 'space', 'requirement', 'service'];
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
function readBody(req, limit = 8 * 1024 * 1024) {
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

// ---------------- sessions ----------------
function currentUser(req) {
  const token = parseCookies(req).sid;
  if (!token) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ? AND u.status = 'active'`).get(token, nowIso());
  return row || null;
}
function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_DAYS * 86400000);
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, exp.toISOString());
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
}
function publicUser(u) {
  if (!u) return null;
  const biz = db.prepare('SELECT id, name, slug, status, logo FROM businesses WHERE user_id = ?').get(u.id);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, whatsapp: u.whatsapp, role: u.role,
    headline: u.headline, city: u.city, bio: u.bio, avatar: u.avatar, created_at: u.created_at, business: biz || null,
  };
}

// simple login throttle: 10 attempts / 10 minutes per IP
const attempts = new Map();
function throttle(req) {
  const ip = req.socket.remoteAddress || 'x';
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
route('GET', '/api/settings', () => {
  const s = getSettings();
  return { chamber_name: s.chamber_name, tagline: s.tagline, city: s.city, phone: s.phone, whatsapp: s.whatsapp,
    email: s.email, address: s.address, about: s.about, categories: s.categories };
});
route('GET', '/api/stats', () => ({
  members: db.prepare("SELECT COUNT(*) c FROM businesses WHERE status='approved'").get().c,
  events: db.prepare("SELECT COUNT(*) c FROM events WHERE status='published'").get().c,
  openings: db.prepare("SELECT COUNT(*) c FROM listings WHERE status='approved'").get().c,
  categories: db.prepare("SELECT COUNT(DISTINCT category) c FROM businesses WHERE status='approved'").get().c,
}));

// ---------------- auth ----------------
route('GET', '/api/me', ({ user }) => ({ user: publicUser(user) }));
route('POST', '/api/auth/register', ({ body, res, req }) => {
  throttle(req);
  const name = need(body.name, 'Name', 100);
  const email = need(body.email, 'Email', 150).toLowerCase();
  if (!emailOk(email)) fail(400, 'Please enter a valid email address');
  const phone = need(body.phone, 'Mobile number', 20);
  const password = String(body.password || '');
  if (password.length < 6) fail(400, 'Password must be at least 6 characters');
  const role = body.account_type === 'individual' ? 'individual' : 'member';
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) fail(409, 'An account with this email already exists. Please log in.');
  const r = db.prepare('INSERT INTO users (name, email, phone, whatsapp, password_hash, role, city) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(name, email, phone, phone, hashPassword(password), role, str(body.city, 80));
  startSession(res, Number(r.lastInsertRowid));
  return { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)) };
});
route('POST', '/api/auth/login', ({ body, res, req }) => {
  throttle(req);
  const id = str(body.email, 150).toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email = ? OR (phone != \'\' AND phone = ?)').get(id, id);
  if (!u || !verifyPassword(String(body.password || ''), u.password_hash)) fail(401, 'Email/mobile or password is incorrect');
  if (u.status !== 'active') fail(403, 'This account has been suspended. Please contact the chamber office.');
  startSession(res, u.id);
  return { user: publicUser(u) };
});
route('POST', '/api/auth/logout', ({ req, res }) => {
  const t = parseCookies(req).sid;
  if (t) db.prepare('DELETE FROM sessions WHERE token = ?').run(t);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  return { ok: true };
});
route('PUT', '/api/me', ({ user, body }) => {
  const name = need(body.name, 'Name', 100);
  db.prepare('UPDATE users SET name=?, phone=?, whatsapp=?, headline=?, city=?, bio=?, avatar=? WHERE id=?')
    .run(name, str(body.phone, 20), str(body.whatsapp, 20), str(body.headline, 120), str(body.city, 80), str(body.bio, 2000), uploadPath(body.avatar), user.id);
  return { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) };
}, 'user');
route('PUT', '/api/me/password', ({ user, body }) => {
  if (!verifyPassword(String(body.current || ''), user.password_hash)) fail(400, 'Current password is incorrect');
  const pw = String(body.password || '');
  if (pw.length < 6) fail(400, 'New password must be at least 6 characters');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(pw), user.id);
  return { ok: true };
}, 'user');

// ---------------- uploads ----------------
const MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
route('POST', '/api/upload', ({ body }) => {
  const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
  if (!m) fail(400, 'Please choose a JPG, PNG or WEBP image');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 4 * 1024 * 1024) fail(413, 'Image must be smaller than 4 MB');
  const sig = buf.subarray(0, 12).toString('hex');
  const okSig = sig.startsWith('89504e47') || sig.startsWith('ffd8ff') || sig.startsWith('47494638') || (sig.startsWith('52494646') && buf.subarray(8, 12).toString() === 'WEBP');
  if (!okSig) fail(400, 'This file does not look like an image');
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${MIME[m[1]]}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return { url: `/uploads/${name}` };
}, 'user');

// ---------------- businesses (directory) ----------------
const BIZ_CARD = 'b.id, b.name, b.slug, b.category, b.tagline, b.city, b.logo, b.featured, b.established, b.phone, b.whatsapp, b.email, b.products, b.address, b.website, u.name AS owner_name';
route('GET', '/api/businesses', ({ query }) => {
  const where = ["b.status = 'approved'"]; const args = [];
  const q = str(query.q, 100);
  if (q) { where.push('(b.name LIKE ? OR b.category LIKE ? OR b.products LIKE ? OR b.about LIKE ? OR b.city LIKE ? OR b.tagline LIKE ?)'); for (let i = 0; i < 6; i++) args.push(`%${q}%`); }
  if (query.category) { where.push('b.category = ?'); args.push(str(query.category, 100)); }
  if (query.city) { where.push('b.city = ?'); args.push(str(query.city, 80)); }
  if (query.featured) where.push('b.featured = 1');
  const limit = Math.min(int(query.limit, 200), 200);
  const items = db.prepare(`SELECT ${BIZ_CARD} FROM businesses b JOIN users u ON u.id = b.user_id WHERE ${where.join(' AND ')} ORDER BY ${query.sort === 'new' ? 'b.created_at DESC' : 'b.featured DESC, b.name COLLATE NOCASE'} LIMIT ${limit}`).all(...args);
  const cities = db.prepare("SELECT DISTINCT city FROM businesses WHERE status='approved' AND city != '' ORDER BY city").all().map((r) => r.city);
  const categories = db.prepare("SELECT category, COUNT(*) n FROM businesses WHERE status='approved' GROUP BY category ORDER BY n DESC").all();
  return { items, cities, categories };
});
route('GET', '/api/businesses/:slug', ({ params, user }) => {
  const b = db.prepare('SELECT b.*, u.name AS owner_name, u.headline AS owner_headline FROM businesses b JOIN users u ON u.id = b.user_id WHERE b.slug = ?').get(params.slug);
  if (!b) fail(404, 'Business not found');
  const canSee = b.status === 'approved' || (user && (user.id === b.user_id || user.role === 'admin'));
  if (!canSee) fail(404, 'Business not found');
  b.photos = safeJson(b.photos, []);
  b.listings = db.prepare("SELECT id, type, title, location, price, created_at FROM listings WHERE user_id = ? AND status = 'approved' ORDER BY created_at DESC").all(b.user_id);
  return { business: b };
});
function safeJson(s, d) { try { return JSON.parse(s); } catch { return d; } }

// Digital business card: downloadable contact (vCard) that opens in any phone's Contacts app.
route('GET', '/api/businesses/:slug/vcard', ({ params, user, res }) => {
  const b = db.prepare('SELECT b.*, u.name AS owner_name FROM businesses b JOIN users u ON u.id = b.user_id WHERE b.slug = ?').get(params.slug);
  if (!b || !(b.status === 'approved' || (user && (user.id === b.user_id || user.role === 'admin')))) fail(404, 'Business not found');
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

route('GET', '/api/my/business', ({ user }) => {
  const b = db.prepare('SELECT * FROM businesses WHERE user_id = ?').get(user.id);
  if (b) b.photos = safeJson(b.photos, []);
  return { business: b || null };
}, 'user');
route('PUT', '/api/my/business', ({ user, body }) => {
  const settings = getSettings();
  const name = need(body.name, 'Business name', 120);
  const category = need(body.category, 'Category', 100);
  if (!settings.categories.includes(category)) fail(400, 'Please choose a category from the list');
  const photos = Array.isArray(body.photos) ? body.photos.map(uploadPath).filter(Boolean).slice(0, 6) : [];
  const fields = {
    name, category, tagline: str(body.tagline, 140), about: str(body.about, 3000), products: str(body.products, 1000),
    city: str(body.city, 80), address: str(body.address, 300), phone: str(body.phone, 20), whatsapp: str(body.whatsapp, 20),
    email: str(body.email, 150), website: website(body.website), established: str(body.established, 10),
    employees: str(body.employees, 40), logo: uploadPath(body.logo), photos: JSON.stringify(photos),
  };
  if (fields.email && !emailOk(fields.email)) fail(400, 'Business email is not valid');
  const existing = db.prepare('SELECT * FROM businesses WHERE user_id = ?').get(user.id);
  if (existing) {
    const slug = existing.name === name ? existing.slug : uniqueSlug(name, existing.id);
    const status = existing.status === 'rejected' ? 'pending' : existing.status;
    db.prepare(`UPDATE businesses SET name=?, slug=?, category=?, tagline=?, about=?, products=?, city=?, address=?, phone=?, whatsapp=?, email=?, website=?, established=?, employees=?, logo=?, photos=?, status=? WHERE id=?`)
      .run(fields.name, slug, fields.category, fields.tagline, fields.about, fields.products, fields.city, fields.address, fields.phone, fields.whatsapp, fields.email, fields.website, fields.established, fields.employees, fields.logo, fields.photos, status, existing.id);
  } else {
    const status = user.role === 'admin' ? 'approved' : 'pending';
    db.prepare(`INSERT INTO businesses (user_id, name, slug, category, tagline, about, products, city, address, phone, whatsapp, email, website, established, employees, logo, photos, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(user.id, fields.name, uniqueSlug(name), fields.category, fields.tagline, fields.about, fields.products, fields.city, fields.address, fields.phone, fields.whatsapp, fields.email, fields.website, fields.established, fields.employees, fields.logo, fields.photos, status);
    if (user.role === 'individual') db.prepare("UPDATE users SET role = 'member' WHERE id = ?").run(user.id);
  }
  const b = db.prepare('SELECT * FROM businesses WHERE user_id = ?').get(user.id);
  b.photos = safeJson(b.photos, []);
  return { business: b };
}, 'user');

// ---------------- events ----------------
function eventRow(e, user) {
  e.rsvp_count = db.prepare('SELECT COUNT(*) + COALESCE(SUM(guests),0) c FROM rsvps WHERE event_id = ?').get(e.id).c;
  e.my_rsvp = user ? (db.prepare('SELECT guests FROM rsvps WHERE event_id = ? AND user_id = ?').get(e.id, user.id) || null) : null;
  return e;
}
route('GET', '/api/events', ({ query, user }) => {
  const past = query.when === 'past';
  const now = nowIso();
  const rows = past
    ? db.prepare("SELECT * FROM events WHERE status != 'draft' AND COALESCE(end_at, start_at) < ? ORDER BY start_at DESC LIMIT 50").all(now)
    : db.prepare("SELECT * FROM events WHERE status != 'draft' AND COALESCE(end_at, start_at) >= ? ORDER BY start_at ASC LIMIT 50").all(now);
  return { items: rows.map((e) => eventRow(e, user)) };
});
route('GET', '/api/events/:id', ({ params, user }) => {
  const e = db.prepare('SELECT * FROM events WHERE id = ?').get(int(params.id));
  if (!e || (e.status === 'draft' && user?.role !== 'admin')) fail(404, 'Event not found');
  return { event: eventRow(e, user) };
});
route('POST', '/api/events/:id/rsvp', ({ params, user, body }) => {
  const e = db.prepare("SELECT * FROM events WHERE id = ? AND status = 'published'").get(int(params.id));
  if (!e) fail(404, 'Event not found or registrations closed');
  if (new Date(e.end_at || e.start_at) < new Date()) fail(400, 'This event is already over');
  const guests = Math.max(0, Math.min(5, int(body.guests)));
  const existing = db.prepare('SELECT guests FROM rsvps WHERE event_id = ? AND user_id = ?').get(e.id, user.id);
  if (e.capacity > 0) {
    const taken = db.prepare('SELECT COUNT(*) + COALESCE(SUM(guests),0) c FROM rsvps WHERE event_id = ?').get(e.id).c - (existing ? 1 + existing.guests : 0);
    if (taken + 1 + guests > e.capacity) fail(400, 'Sorry, this event is full');
  }
  db.prepare('INSERT INTO rsvps (event_id, user_id, guests) VALUES (?, ?, ?) ON CONFLICT(event_id, user_id) DO UPDATE SET guests = excluded.guests').run(e.id, user.id, guests);
  return { event: eventRow(e, user) };
}, 'user');
route('DELETE', '/api/events/:id/rsvp', ({ params, user }) => {
  db.prepare('DELETE FROM rsvps WHERE event_id = ? AND user_id = ?').run(int(params.id), user.id);
  const e = db.prepare('SELECT * FROM events WHERE id = ?').get(int(params.id));
  if (!e) fail(404, 'Event not found');
  return { event: eventRow(e, user) };
}, 'user');
route('GET', '/api/my/rsvps', ({ user }) => ({
  items: db.prepare('SELECT e.id, e.title, e.start_at, e.venue, r.guests FROM rsvps r JOIN events e ON e.id = r.event_id WHERE r.user_id = ? ORDER BY e.start_at DESC').all(user.id),
}), 'user');

// ---------------- listings (opportunities board) ----------------
const LISTING_SELECT = `SELECT l.*, u.name AS poster_name, u.headline AS poster_headline, u.city AS poster_city,
  b.name AS business_name, b.slug AS business_slug, b.logo AS business_logo
  FROM listings l JOIN users u ON u.id = l.user_id LEFT JOIN businesses b ON b.user_id = l.user_id AND b.status = 'approved'`;
route('GET', '/api/listings', ({ query }) => {
  const where = ["l.status = 'approved'"]; const args = [];
  if (LISTING_TYPES.includes(query.type)) { where.push('l.type = ?'); args.push(query.type); }
  const q = str(query.q, 100);
  if (q) { where.push('(l.title LIKE ? OR l.description LIKE ? OR l.location LIKE ? OR b.name LIKE ?)'); for (let i = 0; i < 4; i++) args.push(`%${q}%`); }
  const limit = Math.min(int(query.limit, 100), 200);
  const items = db.prepare(`${LISTING_SELECT} WHERE ${where.join(' AND ')} ORDER BY l.created_at DESC LIMIT ${limit}`).all(...args);
  const counts = {};
  db.prepare("SELECT type, COUNT(*) n FROM listings WHERE status = 'approved' GROUP BY type").all().forEach((r) => { counts[r.type] = r.n; });
  return { items, counts };
});
route('GET', '/api/listings/:id', ({ params, user }) => {
  const l = db.prepare(`${LISTING_SELECT} WHERE l.id = ?`).get(int(params.id));
  if (!l) fail(404, 'Post not found');
  const mine = user && (user.id === l.user_id || user.role === 'admin');
  if (l.status !== 'approved' && !mine) fail(404, 'Post not found');
  const poster = db.prepare('SELECT phone, whatsapp FROM users WHERE id = ?').get(l.user_id);
  // contact numbers only for logged-in users — keeps scrapers out
  if (user) { l.contact_phone = poster.phone; l.contact_whatsapp = poster.whatsapp || poster.phone; }
  return { listing: l };
});
function listingFields(body) {
  const type = str(body.type, 20);
  if (!LISTING_TYPES.includes(type)) fail(400, 'Please choose what kind of post this is');
  return { type, title: need(body.title, 'Title', 140), description: need(body.description, 'Details', 4000),
    location: str(body.location, 120), price: str(body.price, 80) };
}
route('POST', '/api/listings', ({ user, body }) => {
  const f = listingFields(body);
  const status = user.role === 'admin' || getSettings().moderation !== 'on' ? 'approved' : 'pending';
  const r = db.prepare('INSERT INTO listings (user_id, type, title, description, location, price, status) VALUES (?,?,?,?,?,?,?)')
    .run(user.id, f.type, f.title, f.description, f.location, f.price, status);
  return { listing: db.prepare(`${LISTING_SELECT} WHERE l.id = ?`).get(r.lastInsertRowid) };
}, 'user');
route('PUT', '/api/listings/:id', ({ user, params, body }) => {
  const l = db.prepare('SELECT * FROM listings WHERE id = ?').get(int(params.id));
  if (!l || (l.user_id !== user.id && user.role !== 'admin')) fail(404, 'Post not found');
  const f = listingFields(body);
  let status = l.status;
  if (status !== 'closed' && user.role !== 'admin' && getSettings().moderation === 'on') status = 'pending';
  if (status === 'rejected') status = 'pending';
  db.prepare('UPDATE listings SET type=?, title=?, description=?, location=?, price=?, status=? WHERE id=?')
    .run(f.type, f.title, f.description, f.location, f.price, status, l.id);
  return { listing: db.prepare(`${LISTING_SELECT} WHERE l.id = ?`).get(l.id) };
}, 'user');
route('POST', '/api/listings/:id/close', ({ user, params, body }) => {
  const l = db.prepare('SELECT * FROM listings WHERE id = ?').get(int(params.id));
  if (!l || (l.user_id !== user.id && user.role !== 'admin')) fail(404, 'Post not found');
  const reopen = body.reopen === true;
  const status = reopen ? (getSettings().moderation === 'on' && user.role !== 'admin' ? 'pending' : 'approved') : 'closed';
  db.prepare('UPDATE listings SET status = ? WHERE id = ?').run(status, l.id);
  return { ok: true, status };
}, 'user');
route('DELETE', '/api/listings/:id', ({ user, params }) => {
  const l = db.prepare('SELECT * FROM listings WHERE id = ?').get(int(params.id));
  if (!l || (l.user_id !== user.id && user.role !== 'admin')) fail(404, 'Post not found');
  db.prepare('DELETE FROM listings WHERE id = ?').run(l.id);
  return { ok: true };
}, 'user');
route('GET', '/api/my/listings', ({ user }) => ({
  items: db.prepare('SELECT * FROM listings WHERE user_id = ? ORDER BY created_at DESC').all(user.id),
}), 'user');

// ---------------- messages ----------------
route('POST', '/api/threads', ({ user, body }) => {
  let toId = int(body.to_user_id); let listingId = null; let subject = str(body.subject, 140);
  if (body.listing_id) {
    const l = db.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").get(int(body.listing_id));
    if (!l) fail(404, 'This post is no longer open');
    toId = l.user_id; listingId = l.id; subject = subject || l.title;
  } else if (body.business_slug) {
    const b = db.prepare("SELECT * FROM businesses WHERE slug = ? AND status = 'approved'").get(str(body.business_slug, 80));
    if (!b) fail(404, 'Business not found');
    toId = b.user_id; subject = subject || `Enquiry for ${b.name}`;
  }
  const to = db.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'").get(toId);
  if (!to) fail(404, 'Recipient not found');
  if (to.id === user.id) fail(400, 'You cannot message yourself');
  const text = need(body.body, 'Message', 4000);
  let t = db.prepare(`SELECT * FROM threads WHERE ((a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?)) AND listing_id IS ? AND subject = ?`)
    .get(user.id, to.id, to.id, user.id, listingId, subject);
  if (!t) {
    const r = db.prepare('INSERT INTO threads (a_id, b_id, subject, listing_id) VALUES (?, ?, ?, ?)').run(user.id, to.id, subject, listingId);
    t = { id: Number(r.lastInsertRowid) };
  }
  db.prepare('INSERT INTO messages (thread_id, sender_id, body) VALUES (?, ?, ?)').run(t.id, user.id, text);
  db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(nowIso(), t.id);
  return { thread_id: t.id };
}, 'user');
route('GET', '/api/threads', ({ user }) => {
  const rows = db.prepare(`SELECT t.*, u.id AS other_id, u.name AS other_name, u.headline AS other_headline, u.avatar AS other_avatar,
      (SELECT body FROM messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_body,
      (SELECT COUNT(*) FROM messages m WHERE m.thread_id = t.id AND m.sender_id != ? AND m.is_read = 0) AS unread
    FROM threads t JOIN users u ON u.id = CASE WHEN t.a_id = ? THEN t.b_id ELSE t.a_id END
    WHERE t.a_id = ? OR t.b_id = ? ORDER BY t.updated_at DESC`).all(user.id, user.id, user.id, user.id);
  return { items: rows };
}, 'user');
function threadFor(user, id) {
  const t = db.prepare('SELECT * FROM threads WHERE id = ? AND (a_id = ? OR b_id = ?)').get(id, user.id, user.id);
  if (!t) fail(404, 'Conversation not found');
  return t;
}
route('GET', '/api/threads/:id', ({ user, params }) => {
  const t = threadFor(user, int(params.id));
  const otherId = t.a_id === user.id ? t.b_id : t.a_id;
  const other = db.prepare('SELECT id, name, headline, phone, whatsapp, avatar FROM users WHERE id = ?').get(otherId);
  const biz = db.prepare("SELECT name, slug FROM businesses WHERE user_id = ? AND status = 'approved'").get(otherId);
  db.prepare('UPDATE messages SET is_read = 1 WHERE thread_id = ? AND sender_id != ?').run(t.id, user.id);
  const messages = db.prepare('SELECT id, sender_id, body, created_at FROM messages WHERE thread_id = ? ORDER BY id').all(t.id);
  return { thread: t, other: { ...other, business: biz || null }, messages };
}, 'user');
route('POST', '/api/threads/:id/messages', ({ user, params, body }) => {
  const t = threadFor(user, int(params.id));
  const text = need(body.body, 'Message', 4000);
  db.prepare('INSERT INTO messages (thread_id, sender_id, body) VALUES (?, ?, ?)').run(t.id, user.id, text);
  db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(nowIso(), t.id);
  return { ok: true };
}, 'user');
route('GET', '/api/unread', ({ user }) => ({
  count: db.prepare(`SELECT COUNT(*) c FROM messages m JOIN threads t ON t.id = m.thread_id
    WHERE (t.a_id = ? OR t.b_id = ?) AND m.sender_id != ? AND m.is_read = 0`).get(user.id, user.id, user.id).c,
}), 'user');

// ---------------- notices & contact ----------------
route('GET', '/api/notices', () => ({ items: db.prepare('SELECT * FROM notices ORDER BY pinned DESC, created_at DESC').all() }));
route('POST', '/api/contact', ({ body, req }) => {
  throttle(req);
  const name = need(body.name, 'Name', 100);
  const message = need(body.message, 'Message', 3000);
  const email = str(body.email, 150); const phone = str(body.phone, 20);
  if (!email && !phone) fail(400, 'Please give a phone number or email so we can reply');
  if (email && !emailOk(email)) fail(400, 'Email is not valid');
  db.prepare('INSERT INTO enquiries (name, email, phone, message) VALUES (?, ?, ?, ?)').run(name, email, phone, message);
  return { ok: true };
});

// ---------------- admin ----------------
route('GET', '/api/admin/overview', () => {
  const c = (sql, ...a) => db.prepare(sql).get(...a).c;
  return {
    counts: {
      users: c('SELECT COUNT(*) c FROM users'),
      members: c("SELECT COUNT(*) c FROM businesses WHERE status='approved'"),
      pending_businesses: c("SELECT COUNT(*) c FROM businesses WHERE status='pending'"),
      pending_listings: c("SELECT COUNT(*) c FROM listings WHERE status='pending'"),
      open_listings: c("SELECT COUNT(*) c FROM listings WHERE status='approved'"),
      upcoming_events: c("SELECT COUNT(*) c FROM events WHERE status='published' AND COALESCE(end_at,start_at) >= ?", nowIso()),
      new_enquiries: c('SELECT COUNT(*) c FROM enquiries WHERE handled = 0'),
      messages_30d: c("SELECT COUNT(*) c FROM messages WHERE created_at >= ?", new Date(Date.now() - 30 * 86400000).toISOString()),
    },
    recent_users: db.prepare('SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC LIMIT 6').all(),
  };
}, 'admin');
route('GET', '/api/admin/users', ({ query }) => {
  const q = str(query.q, 100);
  const rows = q
    ? db.prepare(`SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.created_at, b.name AS business_name FROM users u LEFT JOIN businesses b ON b.user_id = u.id WHERE u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR b.name LIKE ? ORDER BY u.created_at DESC`).all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
    : db.prepare('SELECT u.id, u.name, u.email, u.phone, u.role, u.status, u.created_at, b.name AS business_name FROM users u LEFT JOIN businesses b ON b.user_id = u.id ORDER BY u.created_at DESC').all();
  return { items: rows };
}, 'admin');
route('PUT', '/api/admin/users/:id', ({ user, params, body }) => {
  const id = int(params.id);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) fail(404, 'User not found');
  const role = ['admin', 'member', 'individual'].includes(body.role) ? body.role : u.role;
  const status = ['active', 'suspended'].includes(body.status) ? body.status : u.status;
  if (id === user.id && (role !== 'admin' || status !== 'active')) fail(400, 'You cannot remove your own admin access');
  db.prepare('UPDATE users SET role = ?, status = ? WHERE id = ?').run(role, status, id);
  if (status === 'suspended') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  if (body.password) {
    if (String(body.password).length < 6) fail(400, 'Password must be at least 6 characters');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(body.password)), id);
  }
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/users/:id', ({ user, params }) => {
  const id = int(params.id);
  if (id === user.id) fail(400, 'You cannot delete your own account');
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/businesses', ({ query }) => {
  const st = ['pending', 'approved', 'rejected'].includes(query.status) ? query.status : null;
  const sql = `SELECT b.id, b.name, b.slug, b.category, b.city, b.status, b.featured, b.logo, b.created_at, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone
    FROM businesses b JOIN users u ON u.id = b.user_id ${st ? 'WHERE b.status = ?' : ''} ORDER BY b.created_at DESC`;
  return { items: st ? db.prepare(sql).all(st) : db.prepare(sql).all() };
}, 'admin');
route('PUT', '/api/admin/businesses/:id', ({ params, body }) => {
  const b = db.prepare('SELECT * FROM businesses WHERE id = ?').get(int(params.id));
  if (!b) fail(404, 'Business not found');
  const status = ['pending', 'approved', 'rejected'].includes(body.status) ? body.status : b.status;
  const featured = body.featured == null ? b.featured : (body.featured ? 1 : 0);
  db.prepare('UPDATE businesses SET status = ?, featured = ? WHERE id = ?').run(status, featured, b.id);
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/businesses/:id', ({ params }) => {
  db.prepare('DELETE FROM businesses WHERE id = ?').run(int(params.id));
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/listings', ({ query }) => {
  const st = ['pending', 'approved', 'rejected', 'closed'].includes(query.status) ? query.status : null;
  return { items: st ? db.prepare(`${LISTING_SELECT} WHERE l.status = ? ORDER BY l.created_at DESC`).all(st) : db.prepare(`${LISTING_SELECT} ORDER BY l.created_at DESC`).all() };
}, 'admin');
route('PUT', '/api/admin/listings/:id', ({ params, body }) => {
  const st = ['pending', 'approved', 'rejected', 'closed'].includes(body.status) ? body.status : null;
  if (!st) fail(400, 'Invalid status');
  const r = db.prepare('UPDATE listings SET status = ? WHERE id = ?').run(st, int(params.id));
  if (!r.changes) fail(404, 'Post not found');
  return { ok: true };
}, 'admin');

function eventFields(body) {
  const status = ['published', 'draft', 'cancelled'].includes(body.status) ? body.status : 'published';
  const start = isoDate(body.start_at, 'Start time');
  const end = body.end_at ? isoDate(body.end_at, 'End time') : null;
  if (end && end < start) fail(400, 'End time must be after start time');
  return [need(body.title, 'Title', 160), str(body.category, 60) || 'Meeting', str(body.description, 6000), str(body.venue, 200),
    start, end, uploadPath(body.cover), Math.max(0, int(body.capacity)), str(body.fee, 80), status];
}
route('GET', '/api/admin/events', () => ({
  items: db.prepare('SELECT e.*, (SELECT COUNT(*) + COALESCE(SUM(guests),0) FROM rsvps r WHERE r.event_id = e.id) AS rsvp_count FROM events e ORDER BY e.start_at DESC').all(),
}), 'admin');
route('POST', '/api/admin/events', ({ body }) => {
  const r = db.prepare('INSERT INTO events (title, category, description, venue, start_at, end_at, cover, capacity, fee, status) VALUES (?,?,?,?,?,?,?,?,?,?)').run(...eventFields(body));
  return { id: Number(r.lastInsertRowid) };
}, 'admin');
route('PUT', '/api/admin/events/:id', ({ params, body }) => {
  const r = db.prepare('UPDATE events SET title=?, category=?, description=?, venue=?, start_at=?, end_at=?, cover=?, capacity=?, fee=?, status=? WHERE id=?').run(...eventFields(body), int(params.id));
  if (!r.changes) fail(404, 'Event not found');
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/events/:id', ({ params }) => {
  db.prepare('DELETE FROM events WHERE id = ?').run(int(params.id));
  return { ok: true };
}, 'admin');
const rsvpRows = (id) => db.prepare(`SELECT u.name, u.email, u.phone, b.name AS business, r.guests, r.created_at
  FROM rsvps r JOIN users u ON u.id = r.user_id LEFT JOIN businesses b ON b.user_id = u.id WHERE r.event_id = ? ORDER BY r.created_at`).all(id);
route('GET', '/api/admin/events/:id/rsvps', ({ params }) => ({ items: rsvpRows(int(params.id)) }), 'admin');
route('GET', '/api/admin/events/:id/rsvps.csv', ({ params, res }) => {
  const rows = rsvpRows(int(params.id));
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = ['Name,Business,Phone,Email,Extra guests,Registered on', ...rows.map((r) => [r.name, r.business, r.phone, r.email, r.guests, r.created_at].map(cell).join(','))].join('\r\n');
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="event-${int(params.id)}-registrations.csv"` });
  res.end('\ufeff' + csv);
  return undefined;
}, 'admin');

route('POST', '/api/admin/notices', ({ body }) => {
  const r = db.prepare('INSERT INTO notices (title, body, pinned) VALUES (?, ?, ?)').run(need(body.title, 'Title', 200), str(body.body, 6000), body.pinned ? 1 : 0);
  return { id: Number(r.lastInsertRowid) };
}, 'admin');
route('PUT', '/api/admin/notices/:id', ({ params, body }) => {
  const r = db.prepare('UPDATE notices SET title = ?, body = ?, pinned = ? WHERE id = ?').run(need(body.title, 'Title', 200), str(body.body, 6000), body.pinned ? 1 : 0, int(params.id));
  if (!r.changes) fail(404, 'Notice not found');
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/notices/:id', ({ params }) => {
  db.prepare('DELETE FROM notices WHERE id = ?').run(int(params.id));
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/enquiries', () => ({ items: db.prepare('SELECT * FROM enquiries ORDER BY handled, created_at DESC').all() }), 'admin');
route('PUT', '/api/admin/enquiries/:id', ({ params, body }) => {
  db.prepare('UPDATE enquiries SET handled = ? WHERE id = ?').run(body.handled ? 1 : 0, int(params.id));
  return { ok: true };
}, 'admin');
route('DELETE', '/api/admin/enquiries/:id', ({ params }) => {
  db.prepare('DELETE FROM enquiries WHERE id = ?').run(int(params.id));
  return { ok: true };
}, 'admin');

route('GET', '/api/admin/settings', () => getSettings(), 'admin');
route('PUT', '/api/admin/settings', ({ body }) => {
  for (const k of ['chamber_name', 'tagline', 'city', 'phone', 'whatsapp', 'email', 'address', 'about']) {
    if (body[k] != null) setSetting(k, str(body[k], k === 'about' ? 4000 : 300));
  }
  if (!str(getSettings().chamber_name)) setSetting('chamber_name', 'Udyog Chamber');
  if (body.moderation != null) setSetting('moderation', body.moderation === 'on' ? 'on' : 'off');
  if (Array.isArray(body.categories)) {
    const cats = [...new Set(body.categories.map((c) => str(c, 80)).filter(Boolean))].slice(0, 60);
    if (!cats.length) fail(400, 'Keep at least one category');
    setSetting('categories', JSON.stringify(cats));
  }
  return getSettings();
}, 'admin');

// ---------------- static files ----------------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };
function serveStatic(req, res, pathname) {
  let base = PUBLIC_DIR; let rel = pathname;
  if (pathname.startsWith('/uploads/')) { base = UPLOAD_DIR; rel = pathname.slice('/uploads'.length); }
  const file = path.normalize(path.join(base, decodeURIComponent(rel)));
  if (!file.startsWith(base)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (base === UPLOAD_DIR || path.extname(pathname)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      return serveStatic(req, res, '/index.html'); // SPA fallback
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': base === UPLOAD_DIR ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  });
}

// ---------------- main handler ----------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return serveStatic(req, res, pathname === '/' ? '/index.html' : pathname);
  }
  try {
    // CSRF guard: state-changing API calls must be JSON (forms from other sites can't send that cross-origin without CORS)
    if (req.method !== 'GET' && !(req.headers['content-type'] || '').includes('application/json')) fail(415, 'Expected JSON');
    const r = routes.find((rt) => rt.method === req.method && rt.re.test(pathname));
    if (!r) fail(404, 'Not found');
    const m = r.re.exec(pathname);
    const params = {}; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const user = currentUser(req);
    if (r.auth && !user) fail(401, 'Please log in to continue');
    if (r.auth === 'admin' && user.role !== 'admin') fail(403, 'Admins only');
    const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
    const query = Object.fromEntries(url.searchParams);
    const out = await r.handler({ req, res, params, query, body, user });
    if (out !== undefined && !res.headersSent) send(res, 200, out);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e instanceof HttpError ? e.message : 'Something went wrong. Please try again.' });
  }
});

// tidy expired sessions daily
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(nowIso()), 86400000).unref();

server.listen(PORT, () => console.log(`Chamber running at http://localhost:${PORT}`));
