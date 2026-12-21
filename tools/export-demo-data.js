// Builds public/demo-data.json — a read-only snapshot used when the site runs
// without a backend (static hosting such as Vercel / GitHub Pages).
// Usage: start the full server (npm start), then: node tools/export-demo-data.js
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:4300';
const get = async (u) => { const r = await fetch(BASE + u); if (!r.ok) throw new Error(`${u} → ${r.status}`); return r.json(); };

(async () => {
  const settings = await get('/api/settings');
  const stats = await get('/api/stats');
  const list = await get('/api/businesses?limit=200');
  const businesses = [];
  for (const b of list.items) businesses.push({ ...(await get(`/api/businesses/${encodeURIComponent(b.slug)}`)).business, _card: b });
  const up = await get('/api/events'); const past = await get('/api/events?when=past');
  const events = [...up.items, ...past.items].map((e) => ({ ...e, my_rsvp: null }));
  const listings = (await get('/api/listings?limit=200')).items;
  const notices = (await get('/api/notices')).items;
  const out = { snapshot_at: new Date().toISOString(), settings, stats, businesses, events, listings, notices };
  const file = path.join(__dirname, '..', 'public', 'demo-data.json');
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(`wrote ${file}: ${businesses.length} businesses, ${events.length} events, ${listings.length} posts, ${notices.length} notices`);
})().catch((e) => { console.error(e.message); process.exit(1); });
