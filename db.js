// Database layer: MongoDB connection, indexes, helpers and first-run seed data.
// Set MONGODB_URI (for example a free MongoDB Atlas cluster) in .env or in your host's settings.
// Every record keeps a numeric `id` (from the `counters` collection) so links like #/events/3 stay short.
const { MongoClient } = require('mongodb');
const crypto = require('crypto');

class DbError extends Error { constructor(msg) { super(msg); this.status = 503; this.dbError = true; } }

let ready = null; // one shared connection per process (and per warm serverless instance)
let lastFail = null; // after a failed connect, answer fast for a little while instead of waiting again

function getDb() {
  if (lastFail && Date.now() - lastFail.at < 20000) return Promise.reject(lastFail.err);
  if (!ready) {
    ready = connect().then((db) => { lastFail = null; return db; })
      .catch((e) => { ready = null; lastFail = { at: Date.now(), err: e }; throw e; });
  }
  return ready;
}

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new DbError('Database is not configured. Set MONGODB_URI.');
  const client = new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000 });
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || 'chamber');
  await ensureIndexes(db);
  await seed(db);
  return db;
}

const INDEX_VERSION = 1; // bump when the index list below changes
async function ensureIndexes(db) {
  // one quick read on most starts; the full index list only runs once per version
  if (await db.collection('meta').findOne({ _id: 'indexes', v: INDEX_VERSION })) return;
  const idx = (name, spec, opts = {}) => db.collection(name).createIndex(spec, opts);
  await Promise.all([
    idx('users', { id: 1 }, { unique: true }),
    idx('users', { email: 1 }, { unique: true }),
    idx('users', { phone: 1 }),
    idx('sessions', { token: 1 }, { unique: true }),
    idx('sessions', { expires: 1 }, { expireAfterSeconds: 0 }), // MongoDB removes expired sessions by itself
    idx('sessions', { user_id: 1 }),
    idx('businesses', { id: 1 }, { unique: true }),
    idx('businesses', { slug: 1 }, { unique: true }),
    idx('businesses', { user_id: 1 }, { unique: true }),
    idx('businesses', { status: 1, featured: -1 }),
    idx('events', { id: 1 }, { unique: true }),
    idx('events', { start_at: 1 }),
    idx('rsvps', { event_id: 1, user_id: 1 }, { unique: true }),
    idx('rsvps', { user_id: 1 }),
    idx('listings', { id: 1 }, { unique: true }),
    idx('listings', { status: 1, type: 1, created_at: -1 }),
    idx('listings', { user_id: 1 }),
    idx('threads', { id: 1 }, { unique: true }),
    idx('threads', { a_id: 1 }),
    idx('threads', { b_id: 1 }),
    idx('messages', { id: 1 }, { unique: true }),
    idx('messages', { thread_id: 1, id: 1 }),
    idx('notices', { id: 1 }, { unique: true }),
    idx('enquiries', { id: 1 }, { unique: true }),
    idx('uploads', { name: 1 }, { unique: true }),
  ]);
  await db.collection('meta').updateOne({ _id: 'indexes' }, { $set: { v: INDEX_VERSION, at: new Date() } }, { upsert: true });
}

// ---------- helpers ----------
async function nextId(db, name) {
  const r = await db.collection('counters').findOneAndUpdate(
    { _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return r.seq;
}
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
async function uniqueSlug(db, name, exceptId = 0) {
  const base = slugify(name);
  let slug = base, n = 2;
  while (await db.collection('businesses').findOne({ slug, id: { $ne: exceptId } }, { projection: { _id: 1 } })) slug = `${base}-${n++}`;
  return slug;
}

const DEFAULT_SETTINGS = {
  chamber_name: 'Chamber of Small & Micro Industries, Bundelkhand',
  tagline: 'Where the industries of our city meet, hire and grow together.',
  city: 'Jhansi',
  phone: '+91 510 000 0000',
  whatsapp: '+91 90000 00000',
  email: 'office@udyogchamber.in',
  address: 'Chamber Bhawan, Civil Lines, Jhansi, Uttar Pradesh',
  about: 'The Chamber of Small & Micro Industries, Bundelkhand (CSMI) is an association of small and micro manufacturers, traders and professionals of the region. We bring members together through regular meets, workshops and expos, represent industry to the administration, and help members find people, space and partners.',
  moderation: 'on',
  categories: JSON.stringify([
    'Agro & Food Processing', 'Steel & Metal', 'Textiles & Garments', 'Plastics & Pipes',
    'Minerals & Refractories', 'Packaging', 'Logistics & Warehousing', 'Construction & Real Estate',
    'Chemicals & Pharma', 'Electricals & Electronics', 'Trading & Distribution', 'Professional Services',
    'Hotels & Hospitality', 'Other',
  ]),
};
async function getSettings(db) {
  const rows = await db.collection('settings').find({}).toArray();
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r._id] = r.value;
  try { s.categories = JSON.parse(s.categories); } catch { s.categories = []; }
  return s;
}
async function setSetting(db, key, value) {
  await db.collection('settings').updateOne({ _id: key }, { $set: { value: String(value) } }, { upsert: true });
}

// ---------- seed (runs once, on an empty database) ----------
async function seed(db) {
  if (await db.collection('users').estimatedDocumentCount() > 0) return;
  // claim the seed so two server instances starting together don't both insert it
  try { await db.collection('meta').insertOne({ _id: 'seeded', at: new Date() }); } catch (e) { if (e.code === 11000) return; throw e; }
  console.log('Seeding demo data…');
  const now = Date.now();
  const day = 86400000;
  const iso = (offsetDays, hour = 18, min = 0) => {
    const d = new Date(now + offsetDays * day); d.setHours(hour, min, 0, 0); return d.toISOString();
  };
  const ago = (days) => new Date(now - days * day).toISOString();
  const id = (name) => nextId(db, name);

  const users = []; const businesses = [];
  const user = async (name, email, phone, whatsapp, pw, role, headline, city, bio, created_at) => {
    const u = { id: await id('users'), name, email, phone, whatsapp, password_hash: pw, role, status: 'active',
      headline, city, bio, avatar: '', created_at };
    users.push(u); return u.id;
  };
  const biz = async (user_id, name, category, tagline, about, products, city, address, phone, whatsapp, email, established, employees, status, featured, created_at) => {
    let slug = slugify(name); let n = 2; while (businesses.some((b) => b.slug === slug)) slug = `${slugify(name)}-${n++}`;
    businesses.push({ id: await id('businesses'), user_id, name, slug, category, tagline, about, products, city, address,
      phone, whatsapp, email, website: '', established, employees, logo: '', photos: [], status, featured, created_at });
  };

  const adminPw = hashPassword('admin123');
  const memberPw = hashPassword('member123');
  await user('Chamber Office', 'admin@chamber.local', '+91 510 000 0000', '', adminPw, 'admin', 'Secretariat', 'Jhansi', '', ago(400));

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
  for (const [i, m] of members.entries()) {
    const [name, email, bname, cat, tagline, about, products, city, address, phone, est, emp, featured] = m;
    const uid = await user(name, email, phone, phone, memberPw, 'member', `Owner, ${bname}`, city, '', ago(300 - i * 20));
    await biz(uid, bname, cat, tagline, about, products, city, address, phone, phone, email, String(est), emp, 'approved', featured, ago(300 - i * 20));
    bizIds[email] = uid;
  }
  // one business awaiting approval, to demonstrate the admin queue
  const pu = await user('Deepak Rathore', 'deepak@example.com', '9415000011', '9415000011', memberPw, 'member', 'Owner, Rathore Electricals', 'Jhansi', '', ago(2));
  await biz(pu, 'Rathore Electricals', 'Electricals & Electronics', 'Panels, wiring and motor rewinding', 'Electrical contractors for factories and cold storages. Control panels, wiring and motor rewinding.', 'Control panels, Industrial wiring, Motor rewinding', 'Jhansi', 'Nandanpura, Jhansi', '9415000011', '9415000011', 'deepak@example.com', '2015', '15', 'pending', 0, ago(2));

  const r1 = await user('Rakesh Verma', 'rakesh@example.com', '9415000021', '9415000021', memberPw, 'individual', 'Store keeper · 12 years experience', 'Jhansi', 'Handled stores and inventory for two rice mills and a pipe factory. Comfortable with Tally and Excel.', ago(30));
  const r2 = await user('Aman Kushwaha', 'aman@example.com', '9415000022', '9415000022', memberPw, 'individual', 'Diploma in Mechanical Engineering', 'Babina', 'Fresher with 6 months apprenticeship in a fabrication unit. Willing to work in shifts.', ago(10));

  const listings = [];
  const listing = async (user_id, type, title, description, location, price, status, created_at) => {
    const l = { id: await id('listings'), user_id, type, title, description, location, price, status, created_at };
    listings.push(l); return l.id;
  };
  const firstListing = await listing(bizIds['ramesh@example.com'], 'hiring', 'Accountant required (Tally & GST)', 'We need an experienced accountant for our rice mill. Must know Tally Prime, GST returns and bank reconciliation. Minimum 3 years experience.', 'Bijauli, Jhansi', '₹18,000 – 25,000 / month', 'approved', ago(3));
  await listing(bizIds['vinod@example.com'], 'hiring', 'Machine operators — 4 positions', 'Operators for HDPE pipe extrusion lines. ITI preferred. Training will be given. Shift duty, PF and ESI provided.', 'Babina Road, Jhansi', '₹14,000 – 17,000 / month', 'approved', ago(5));
  await listing(bizIds['harish@example.com'], 'space', '5,000 sq ft dry warehouse for rent', 'Covered dry warehouse with loading dock, 24-hour security and power backup. Suitable for FMCG and agri inputs. Available from 1 January.', 'Kanpur Road, Jhansi', '₹45,000 / month', 'approved', ago(4));
  await listing(bizIds['neeraj@example.com'], 'space', 'Furnished office, 800 sq ft', 'First-floor office with 3 cabins, a reception and a meeting room. Ideal for a CA, lawyer or sales office.', 'Elite Chauraha, Jhansi', '₹22,000 / month', 'approved', ago(8));
  await listing(r1, 'seeking', 'Store keeper with 12 years experience', 'Looking for a store keeper / inventory in-charge role in a manufacturing unit. Know Tally, Excel and stock audits. Can join in 15 days.', 'Jhansi', 'Expected ₹20,000 / month', 'approved', ago(6));
  await listing(r2, 'seeking', 'Mechanical diploma holder seeking job', 'Fresher with fabrication apprenticeship. Can read drawings, operate lathe and welding machines. Ready for shift work.', 'Babina / Jhansi', 'Open', 'approved', ago(2));
  await listing(bizIds['vinod@example.com'], 'requirement', 'Need 20 tonnes HDPE granules every month', 'Regular monthly requirement of PE-100 grade HDPE granules. Looking for dealers who can deliver to Jhansi with credit terms.', 'Jhansi', 'Market rate', 'approved', ago(7));
  await listing(bizIds['manoj@example.com'], 'service', 'Daily trucks: Jhansi – Kanpur – Delhi', 'Full and part loads available daily. GPS-tracked trucks, insurance available. Special rates for chamber members.', 'Transport Nagar, Jhansi', 'Ask for rate', 'approved', ago(1));
  await listing(bizIds['rajeev@example.com'], 'requirement', 'Looking for printed corrugated box supplier', 'Need 5-ply printed boxes, about 10,000 per month, for packing besan and dal. Please share rates and samples.', 'Datia', '', 'pending', ago(1));

  const events = [];
  const event = async (title, category, description, venue, start_at, end_at, capacity, fee, created_at) => {
    const e = { id: await id('events'), title, category, description, venue, start_at, end_at, cover: '', capacity, fee, status: 'published', created_at };
    events.push(e); return e.id;
  };
  const e1 = await event("Monthly Members' Meet — December", 'Members Meet', 'Our monthly get-together. Short updates from the committee, introduction of new members, and an open floor for members to share requirements and opportunities. Followed by dinner.', 'Hotel Sita, Civil Lines, Jhansi', iso(6, 18, 30), iso(6, 21, 30), 150, 'Free for members', ago(10));
  await event('GST & E-Invoicing Workshop for MSMEs', 'Workshop', 'A practical session on the latest GST changes, e-invoicing and e-way bills, with live examples. Bring your accountant along. Question-answer session at the end.', 'Chamber Bhawan Hall, Civil Lines', iso(20, 11, 0), iso(20, 14, 0), 80, '₹300 per person', ago(5));
  await event('Bundelkhand Industrial Expo 2027', 'Expo', 'A three-day exhibition of products and services from industries of the region. Stalls available for members at a special rate. Buyers from Kanpur, Gwalior and Bhopal are invited.', 'Government Inter College Ground, Jhansi', iso(45, 10, 0), iso(47, 19, 0), 0, 'Entry free · Stalls ₹15,000', ago(2));
  await event('Diwali Milan Samaroh', 'Celebration', 'Annual Diwali get-together of members and their families with cultural programmes and dinner.', 'Chamber Bhawan Lawn', iso(-25, 19, 0), iso(-25, 22, 0), 300, '', ago(60));
  await event('Export Opportunities Seminar', 'Seminar', 'Session on export procedures, IEC registration, and finding buyers abroad for agro and handloom products.', 'Chamber Bhawan Hall', iso(-60, 11, 0), iso(-60, 13, 30), 100, 'Free', ago(90));
  const rsvps = [2, 3, 4, 5, 6].map((uid) => ({ event_id: e1, user_id: uid, guests: uid % 2, created_at: ago(1) }));

  const notices = [];
  const notice = async (title, body, pinned, created_at) => notices.push({ id: await id('notices'), title, body, pinned, created_at });
  await notice('Membership renewal for 2027 is open', 'Members are requested to renew their annual membership before 31 January 2027. You can pay at the chamber office or by bank transfer. Please bring your GST certificate if details have changed.', 1, ago(2));
  await notice('Please update your business profile', 'Buyers and job seekers now search the online members directory. Please add your products, phone and WhatsApp number from “My Dashboard” so that people can reach you directly.', 0, ago(9));
  await notice('Chamber office closed on 25 December', 'The chamber office will remain closed on 25 December. For urgent matters, please call the office number.', 0, ago(12));

  // a sample conversation
  const tid = await id('threads');
  const thread = { id: tid, a_id: r1, b_id: bizIds['ramesh@example.com'], subject: 'Accountant required (Tally & GST)', listing_id: firstListing, created_at: ago(1), updated_at: ago(1) };
  const message = { id: await id('messages'), thread_id: tid, sender_id: r1, body: 'Namaste sir, I saw your post for an accountant. I have worked with Tally for 8 years. Can I come to meet you this week?', is_read: 0, created_at: ago(1) };
  const enquiry = { id: await id('enquiries'), name: 'Sanjay Pathak', email: 'sanjay@example.com', phone: '9876500000', message: 'I want to become a member. What is the fee and which documents are needed?', handled: 0, created_at: ago(1) };

  await db.collection('users').insertMany(users);
  await db.collection('businesses').insertMany(businesses);
  await db.collection('listings').insertMany(listings);
  await db.collection('events').insertMany(events);
  await db.collection('rsvps').insertMany(rsvps);
  await db.collection('notices').insertMany(notices);
  await db.collection('threads').insertOne(thread);
  await db.collection('messages').insertOne(message);
  await db.collection('enquiries').insertOne(enquiry);
}

module.exports = { getDb, DbError, nextId, hashPassword, verifyPassword, slugify, uniqueSlug, getSettings, setSetting };
