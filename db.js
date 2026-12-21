// Database layer: schema, helpers and first-run seed data.
// Uses Node's built-in SQLite (node:sqlite) — no npm install needed.
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = process.env.CHAMBER_DB || path.join(DATA_DIR, 'chamber.db');
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',        -- admin | member | individual
  status TEXT NOT NULL DEFAULT 'active',      -- active | suspended
  headline TEXT DEFAULT '',
  city TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  avatar TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS businesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  tagline TEXT DEFAULT '',
  about TEXT DEFAULT '',
  products TEXT DEFAULT '',
  city TEXT DEFAULT '',
  address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  whatsapp TEXT DEFAULT '',
  email TEXT DEFAULT '',
  website TEXT DEFAULT '',
  established TEXT DEFAULT '',
  employees TEXT DEFAULT '',
  logo TEXT DEFAULT '',
  photos TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',     -- pending | approved | rejected
  featured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT DEFAULT 'Meeting',
  description TEXT DEFAULT '',
  venue TEXT DEFAULT '',
  start_at TEXT NOT NULL,
  end_at TEXT,
  cover TEXT DEFAULT '',
  capacity INTEGER DEFAULT 0,
  fee TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published',   -- published | draft | cancelled
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS rsvps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guests INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(event_id, user_id)
);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                         -- hiring | seeking | space | requirement | service
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT DEFAULT '',
  price TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',     -- pending | approved | rejected | closed
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  b_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT DEFAULT '',
  listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS enquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  message TEXT NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status, type);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id);
`);

// ---------- helpers ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '')
    .trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'business';
}
function uniqueSlug(name, exceptId = 0) {
  const base = slugify(name);
  let slug = base, n = 2;
  const q = db.prepare('SELECT id FROM businesses WHERE slug = ? AND id != ?');
  while (q.get(slug, exceptId)) slug = `${base}-${n++}`;
  return slug;
}

const DEFAULT_SETTINGS = {
  chamber_name: 'Udyog Chamber',
  tagline: 'Where the industries of our city meet, hire and grow together.',
  city: 'Jhansi',
  phone: '+91 510 000 0000',
  whatsapp: '+91 90000 00000',
  email: 'office@udyogchamber.in',
  address: 'Chamber Bhawan, Civil Lines, Jhansi, Uttar Pradesh',
  about: 'Udyog Chamber is an association of manufacturers, traders and professionals of the region. We bring members together through regular meets, workshops and expos, represent industry to the administration, and help members find people, space and partners.',
  moderation: 'on',
  categories: JSON.stringify([
    'Agro & Food Processing', 'Steel & Metal', 'Textiles & Garments', 'Plastics & Pipes',
    'Minerals & Refractories', 'Packaging', 'Logistics & Warehousing', 'Construction & Real Estate',
    'Chemicals & Pharma', 'Electricals & Electronics', 'Trading & Distribution', 'Professional Services',
    'Hotels & Hospitality', 'Other',
  ]),
};
function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  try { s.categories = JSON.parse(s.categories); } catch { s.categories = []; }
  return s;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}

// ---------- seed ----------
function seed() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return;
  console.log('Seeding demo data…');
  const now = Date.now();
  const day = 86400000;
  const iso = (offsetDays, hour = 18, min = 0) => {
    const d = new Date(now + offsetDays * day); d.setHours(hour, min, 0, 0); return d.toISOString();
  };
  const ago = (days) => new Date(now - days * day).toISOString();

  db.exec('BEGIN');
  try {
    const insUser = db.prepare(`INSERT INTO users (name, email, phone, whatsapp, password_hash, role, headline, city, bio, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const adminPw = hashPassword('admin123');
    const memberPw = hashPassword('member123');
    insUser.run('Chamber Office', 'admin@chamber.local', '+91 510 000 0000', '', adminPw, 'admin', 'Secretariat', 'Jhansi', '', ago(400));

    const insBiz = db.prepare(`INSERT INTO businesses (user_id, name, slug, category, tagline, about, products, city, address, phone, whatsapp, email, website, established, employees, status, featured, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

    const members = [
      ['Ramesh Agarwal', 'ramesh@example.com', 'Shree Balaji Rice Mills', 'Agro & Food Processing', 'Quality rice milling since 1986', 'A family-run rice mill processing paddy from across Bundelkhand. We supply non-basmati and parboiled rice to wholesalers in UP and MP.', 'Parboiled rice, IR-64 rice, Rice bran, Broken rice', 'Jhansi', 'Bijauli Industrial Area, Jhansi', '9415000001', 1986, '60–80', 1],
      ['Suresh Chandra Jain', 'suresh@example.com', 'Bundel Steel Fabricators', 'Steel & Metal', 'Structural fabrication for industry', 'Heavy and light structural fabrication — industrial sheds, trusses, storage racks and custom machine frames.', 'Industrial sheds, PEB structures, MS racks, Gates & grills', 'Jhansi', 'Gwalior Road, Jhansi', '9415000002', 1994, '40', 1],
      ['Kamla Devi Gupta', 'kamla@example.com', 'Laxmi Textiles & Handloom', 'Textiles & Garments', 'Handloom sarees and furnishing fabric', 'Working with over 120 weavers of Ranipur and Mauranipur, we make handloom sarees, dress material and home furnishing fabric.', 'Handloom sarees, Terry cot fabric, Bed sheets, Curtain fabric', 'Mauranipur', 'Main Bazaar, Mauranipur', '9415000003', 1979, '25 + 120 weavers', 1],
      ['Harish Yadav', 'harish@example.com', 'Raj Cold Storage', 'Logistics & Warehousing', 'Cold storage and dry warehousing', 'Cold storage for potatoes, seeds and fruits, plus dry warehouse space for FMCG distributors.', 'Cold storage, Dry warehouse, Loading & unloading', 'Jhansi', 'Kanpur Road, Jhansi', '9415000004', 2003, '30', 0],
      ['Vinod Kumar Saxena', 'vinod@example.com', 'Pragati Pipes Pvt. Ltd.', 'Plastics & Pipes', 'HDPE and PVC pipes for agriculture', 'ISI-marked HDPE and PVC pipes for irrigation, borewell and water supply projects.', 'HDPE pipes, PVC pipes, Sprinkler systems, Fittings', 'Jhansi', 'Industrial Area, Babina Road', '9415000005', 2008, '75', 1],
      ['Anil Tiwari', 'anil@example.com', 'Vindhya Minerals', 'Minerals & Refractories', 'Pyrophyllite and diaspore processing', 'Mining and processing of pyrophyllite and diaspore for ceramics, refractories and fillers.', 'Pyrophyllite powder, Diaspore lumps, Filler grade minerals', 'Lalitpur', 'Lalitpur Industrial Estate', '9415000006', 1998, '50', 0],
      ['Manoj Singh', 'manoj@example.com', 'Om Sai Transport Co.', 'Logistics & Warehousing', 'Full and part truck loads, daily', 'Daily truck services from Jhansi to Kanpur, Delhi, Gwalior, Bhopal and Agra. Own fleet of 40 trucks.', 'FTL, PTL, Container transport, Parcel service', 'Jhansi', 'Transport Nagar, Jhansi', '9415000007', 2001, '90', 0],
      ['Pooja Mishra', 'pooja@example.com', 'Narmada Packaging', 'Packaging', 'Corrugated boxes made to order', 'Three-ply, five-ply and seven-ply corrugated boxes for food, pharma and engineering goods. Printing in-house.', 'Corrugated boxes, Printed cartons, Partitions, Pallets', 'Jhansi', 'Sipri Bazar, Jhansi', '9415000008', 2012, '35', 0],
      ['Rajeev Khare', 'rajeev@example.com', 'Kesari Agro Foods', 'Agro & Food Processing', 'Pulses, besan and spices', 'Processing of pulses, besan and ground spices under the Kesari brand, sold across Bundelkhand.', 'Arhar dal, Chana dal, Besan, Haldi & mirch powder', 'Datia', 'Industrial Area, Datia', '9415000009', 1991, '45', 0],
      ['CA Neeraj Sharma', 'neeraj@example.com', 'Sharma & Associates', 'Professional Services', 'Chartered Accountants', 'Audit, GST, income tax and company law services for MSMEs. Help with bank loans and project reports.', 'Audit, GST returns, Income tax, Project reports, Company registration', 'Jhansi', 'Elite Chauraha, Jhansi', '9415000010', 2005, '12', 0],
    ];
    const bizIds = {};
    members.forEach((m, i) => {
      const [name, email, biz, cat, tagline, about, products, city, address, phone, est, emp, featured] = m;
      const u = insUser.run(name, email, phone, phone, memberPw, 'member', `Owner, ${biz}`, city, '', ago(300 - i * 20));
      const uid = Number(u.lastInsertRowid);
      insBiz.run(uid, biz, uniqueSlug(biz), cat, tagline, about, products, city, address, phone, phone, email, '', String(est), emp, 'approved', featured, ago(300 - i * 20));
      bizIds[email] = uid;
    });
    // one business awaiting approval, to demonstrate the admin queue
    const pu = insUser.run('Deepak Rathore', 'deepak@example.com', '9415000011', '9415000011', memberPw, 'member', 'Owner, Rathore Electricals', 'Jhansi', '', ago(2));
    insBiz.run(Number(pu.lastInsertRowid), 'Rathore Electricals', uniqueSlug('Rathore Electricals'), 'Electricals & Electronics', 'Panels, wiring and motor rewinding', 'Electrical contractors for factories and cold storages. Control panels, wiring and motor rewinding.', 'Control panels, Industrial wiring, Motor rewinding', 'Jhansi', 'Nandanpura, Jhansi', '9415000011', '9415000011', 'deepak@example.com', '', '2015', '15', 'pending', 0, ago(2));

    const r1 = insUser.run('Rakesh Verma', 'rakesh@example.com', '9415000021', '9415000021', memberPw, 'individual', 'Store keeper · 12 years experience', 'Jhansi', 'Handled stores and inventory for two rice mills and a pipe factory. Comfortable with Tally and Excel.', ago(30));
    const r2 = insUser.run('Aman Kushwaha', 'aman@example.com', '9415000022', '9415000022', memberPw, 'individual', 'Diploma in Mechanical Engineering', 'Babina', 'Fresher with 6 months apprenticeship in a fabrication unit. Willing to work in shifts.', ago(10));

    const insListing = db.prepare(`INSERT INTO listings (user_id, type, title, description, location, price, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    insListing.run(bizIds['ramesh@example.com'], 'hiring', 'Accountant required (Tally & GST)', 'We need an experienced accountant for our rice mill. Must know Tally Prime, GST returns and bank reconciliation. Minimum 3 years experience.', 'Bijauli, Jhansi', '₹18,000 – 25,000 / month', 'approved', ago(3));
    insListing.run(bizIds['vinod@example.com'], 'hiring', 'Machine operators — 4 positions', 'Operators for HDPE pipe extrusion lines. ITI preferred. Training will be given. Shift duty, PF and ESI provided.', 'Babina Road, Jhansi', '₹14,000 – 17,000 / month', 'approved', ago(5));
    insListing.run(bizIds['harish@example.com'], 'space', '5,000 sq ft dry warehouse for rent', 'Covered dry warehouse with loading dock, 24-hour security and power backup. Suitable for FMCG and agri inputs. Available from 1 January.', 'Kanpur Road, Jhansi', '₹45,000 / month', 'approved', ago(4));
    insListing.run(bizIds['neeraj@example.com'], 'space', 'Furnished office, 800 sq ft', 'First-floor office with 3 cabins, a reception and a meeting room. Ideal for a CA, lawyer or sales office.', 'Elite Chauraha, Jhansi', '₹22,000 / month', 'approved', ago(8));
    insListing.run(Number(r1.lastInsertRowid), 'seeking', 'Store keeper with 12 years experience', 'Looking for a store keeper / inventory in-charge role in a manufacturing unit. Know Tally, Excel and stock audits. Can join in 15 days.', 'Jhansi', 'Expected ₹20,000 / month', 'approved', ago(6));
    insListing.run(Number(r2.lastInsertRowid), 'seeking', 'Mechanical diploma holder seeking job', 'Fresher with fabrication apprenticeship. Can read drawings, operate lathe and welding machines. Ready for shift work.', 'Babina / Jhansi', 'Open', 'approved', ago(2));
    insListing.run(bizIds['vinod@example.com'], 'requirement', 'Need 20 tonnes HDPE granules every month', 'Regular monthly requirement of PE-100 grade HDPE granules. Looking for dealers who can deliver to Jhansi with credit terms.', 'Jhansi', 'Market rate', 'approved', ago(7));
    insListing.run(bizIds['manoj@example.com'], 'service', 'Daily trucks: Jhansi – Kanpur – Delhi', 'Full and part loads available daily. GPS-tracked trucks, insurance available. Special rates for chamber members.', 'Transport Nagar, Jhansi', 'Ask for rate', 'approved', ago(1));
    insListing.run(bizIds['rajeev@example.com'], 'requirement', 'Looking for printed corrugated box supplier', 'Need 5-ply printed boxes, about 10,000 per month, for packing besan and dal. Please share rates and samples.', 'Datia', '', 'pending', ago(1));

    const insEvent = db.prepare(`INSERT INTO events (title, category, description, venue, start_at, end_at, capacity, fee, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`);
    const e1 = insEvent.run("Monthly Members' Meet — December", 'Members Meet', 'Our monthly get-together. Short updates from the committee, introduction of new members, and an open floor for members to share requirements and opportunities. Followed by dinner.', 'Hotel Sita, Civil Lines, Jhansi', iso(6, 18, 30), iso(6, 21, 30), 150, 'Free for members', ago(10));
    insEvent.run('GST & E-Invoicing Workshop for MSMEs', 'Workshop', 'A practical session on the latest GST changes, e-invoicing and e-way bills, with live examples. Bring your accountant along. Question-answer session at the end.', 'Chamber Bhawan Hall, Civil Lines', iso(20, 11, 0), iso(20, 14, 0), 80, '₹300 per person', ago(5));
    insEvent.run('Bundelkhand Industrial Expo 2027', 'Expo', 'A three-day exhibition of products and services from industries of the region. Stalls available for members at a special rate. Buyers from Kanpur, Gwalior and Bhopal are invited.', 'Government Inter College Ground, Jhansi', iso(45, 10, 0), iso(47, 19, 0), 0, 'Entry free · Stalls ₹15,000', ago(2));
    insEvent.run('Diwali Milan Samaroh', 'Celebration', 'Annual Diwali get-together of members and their families with cultural programmes and dinner.', 'Chamber Bhawan Lawn', iso(-25, 19, 0), iso(-25, 22, 0), 300, '', ago(60));
    insEvent.run('Export Opportunities Seminar', 'Seminar', 'Session on export procedures, IEC registration, and finding buyers abroad for agro and handloom products.', 'Chamber Bhawan Hall', iso(-60, 11, 0), iso(-60, 13, 30), 100, 'Free', ago(90));
    const insRsvp = db.prepare('INSERT INTO rsvps (event_id, user_id, guests) VALUES (?, ?, ?)');
    [2, 3, 4, 5, 6].forEach((uid) => insRsvp.run(Number(e1.lastInsertRowid), uid, uid % 2));

    const insNotice = db.prepare('INSERT INTO notices (title, body, pinned, created_at) VALUES (?, ?, ?, ?)');
    insNotice.run('Membership renewal for 2027 is open', 'Members are requested to renew their annual membership before 31 January 2027. You can pay at the chamber office or by bank transfer. Please bring your GST certificate if details have changed.', 1, ago(2));
    insNotice.run('Please update your business profile', 'Buyers and job seekers now search the online members directory. Please add your products, phone and WhatsApp number from “My Dashboard” so that people can reach you directly.', 0, ago(9));
    insNotice.run('Chamber office closed on 25 December', 'The chamber office will remain closed on 25 December. For urgent matters, please call the office number.', 0, ago(12));

    // a sample conversation
    const t = db.prepare('INSERT INTO threads (a_id, b_id, subject, listing_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(Number(r1.lastInsertRowid), bizIds['ramesh@example.com'], 'Accountant required (Tally & GST)', 1, ago(1), ago(1));
    db.prepare('INSERT INTO messages (thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)')
      .run(Number(t.lastInsertRowid), Number(r1.lastInsertRowid), 'Namaste sir, I saw your post for an accountant. I have worked with Tally for 8 years. Can I come to meet you this week?', ago(1));

    db.prepare('INSERT INTO enquiries (name, email, phone, message, created_at) VALUES (?, ?, ?, ?, ?)')
      .run('Sanjay Pathak', 'sanjay@example.com', '9876500000', 'I want to become a member. What is the fee and which documents are needed?', ago(1));
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
seed();

module.exports = { db, hashPassword, verifyPassword, slugify, uniqueSlug, getSettings, setSetting };
