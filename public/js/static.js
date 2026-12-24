// Static (no-backend) mode.
// backend: false → always demo. backend: 'auto' → demo only when the API (database) does not answer.
// Pages read a read-only snapshot (/demo-data.json); anything that would save
// (login, join, posting, registering, contact form, admin) is turned off.
(function () {
  const cfg = window.CHAMBER_CONFIG || {};
  if (cfg.backend === true) return;
  const realStart = App.start;

  function install() {
  App.STATIC = true;

  const L = (en, hi) => (App.lang === 'hi' ? hi : en);
  const OFF = () => L(
    'This is the demo version of the website. Login, saving and forms are turned off.',
    'यह वेबसाइट का डेमो संस्करण है। लॉगिन, सेव और फ़ॉर्म बंद हैं।'
  );

  const SHORT = () => L('Demo version · login and forms are turned off', 'डेमो संस्करण · लॉगिन और फ़ॉर्म बंद हैं');

  let dataP = null;
  const load = () => (dataP = dataP || fetch(cfg.dataUrl || '/demo-data.json').then((r) => {
    if (!r.ok) throw new Error('Demo data missing');
    return r.json();
  }).then(shiftDates));

  // keep the demo "alive": move every date forward by the time since the snapshot
  function shiftDates(d) {
    const DAY = 864e5; const delta = Math.max(0, Math.round((Date.now() - new Date(d.snapshot_at).getTime()) / DAY)) * DAY; // whole days keep event times intact
    const mv = (o, keys) => keys.forEach((k) => { if (o && o[k]) o[k] = new Date(new Date(o[k]).getTime() + delta).toISOString(); });
    d.events.forEach((e) => mv(e, ['start_at', 'end_at', 'created_at']));
    d.listings.forEach((l) => mv(l, ['created_at']));
    d.notices.forEach((n) => mv(n, ['created_at']));
    d.businesses.forEach((b) => { mv(b, ['created_at']); mv(b._card, ['created_at']); (b.listings || []).forEach((l) => mv(l, ['created_at'])); });
    return d;
  }

  const fail = (status, msg) => { const e = new Error(msg); e.status = status; throw e; };
  const has = (q, ...vals) => { const s = String(q || '').toLowerCase(); return vals.some((v) => String(v || '').toLowerCase().includes(s)); };

  async function get(path, qs) {
    const d = await load();
    const seg = path.replace(/^\/api\//, '').split('/');
    const now = Date.now();
    switch (seg[0]) {
      case 'settings': return d.settings;
      case 'stats': return d.stats;
      case 'me': return { user: null };
      case 'unread': return { count: 0 };
      case 'notices': return { items: d.notices };
      case 'businesses': {
        if (seg[1]) {
          const b = d.businesses.find((x) => x.slug === decodeURIComponent(seg[1]));
          if (!b) fail(404, 'Business not found');
          const { _card, ...full } = b; return { business: full };
        }
        let items = d.businesses.map((b) => b._card);
        const q = qs.get('q');
        if (q) items = items.filter((b) => { const f = d.businesses.find((x) => x.slug === b.slug); return has(q, b.name, b.category, b.products, f.about, b.city, b.tagline); });
        if (qs.get('category')) items = items.filter((b) => b.category === qs.get('category'));
        if (qs.get('city')) items = items.filter((b) => b.city === qs.get('city'));
        if (qs.get('featured')) items = items.filter((b) => b.featured);
        items = qs.get('sort') === 'new'
          ? items.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || b.id - a.id)
          : items.slice().sort((a, b) => (b.featured - a.featured) || a.name.localeCompare(b.name));
        items = items.slice(0, Math.min(+qs.get('limit') || 200, 200));
        const all = d.businesses;
        const cities = [...new Set(all.map((b) => b.city).filter(Boolean))].sort();
        const cnt = {}; all.forEach((b) => { cnt[b.category] = (cnt[b.category] || 0) + 1; });
        const categories = Object.entries(cnt).map(([category, n]) => ({ category, n })).sort((a, b) => b.n - a.n);
        return { items, cities, categories };
      }
      case 'events': {
        if (seg[1]) {
          const e = d.events.find((x) => String(x.id) === seg[1]);
          if (!e) fail(404, 'Event not found'); return { event: e };
        }
        const end = (e) => new Date(e.end_at || e.start_at).getTime();
        const past = qs.get('when') === 'past';
        const items = d.events.filter((e) => (past ? end(e) < now : end(e) >= now))
          .sort((a, b) => (past ? -1 : 1) * (new Date(a.start_at) - new Date(b.start_at)));
        return { items };
      }
      case 'listings': {
        if (seg[1]) {
          const l = d.listings.find((x) => String(x.id) === seg[1]);
          if (!l) fail(404, 'Post not found'); return { listing: l };
        }
        let items = d.listings.slice();
        if (qs.get('type')) items = items.filter((l) => l.type === qs.get('type'));
        if (qs.get('q')) items = items.filter((l) => has(qs.get('q'), l.title, l.description, l.location, l.business_name));
        items = items.slice(0, Math.min(+qs.get('limit') || 100, 200));
        const counts = {}; d.listings.forEach((l) => { counts[l.type] = (counts[l.type] || 0) + 1; });
        return { items, counts };
      }
      default: fail(403, OFF());
    }
  }

  App.api = async (method, url) => {
    const u = new URL(url, location.origin);
    if (method !== 'GET') fail(403, OFF());
    return get(u.pathname, u.searchParams);
  };

  // "Save contact" links point at /api/…/vcard — build the vCard in the browser instead
  document.addEventListener('click', async (ev) => {
    const a = ev.target.closest && ev.target.closest('a[href*="/vcard"]');
    if (!a) return;
    const m = a.getAttribute('href').match(/\/api\/businesses\/([^/]+)\/vcard/);
    if (!m) return;
    ev.preventDefault();
    const d = await load();
    const b = d.businesses.find((x) => x.slug === decodeURIComponent(m[1])); if (!b) return;
    const e = (v) => String(v || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
    const parts = String(b.owner_name || '').trim().split(/\s+/); const last = parts.length > 1 ? parts.pop() : '';
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${e(last)};${e(parts.join(' '))};;;`, `FN:${e(b.owner_name || b.name)}`, `ORG:${e(b.name)}`, `TITLE:${e(b.category)}`];
    if (b.phone) lines.push(`TEL;TYPE=WORK,VOICE:${e(b.phone)}`);
    if (b.whatsapp && b.whatsapp !== b.phone) lines.push(`TEL;TYPE=CELL:${e(b.whatsapp)}`);
    if (b.email) lines.push(`EMAIL;TYPE=WORK:${e(b.email)}`);
    if (b.website) lines.push(`URL:${e(b.website)}`);
    if (b.address || b.city) lines.push(`ADR;TYPE=WORK:;;${e(b.address)};${e(b.city)};;;India`);
    if (b.tagline) lines.push(`NOTE:${e(b.tagline)}`);
    lines.push('END:VCARD');
    const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/vcard' }));
    const dl = document.createElement('a'); dl.href = url; dl.download = `${b.slug}.vcf`; document.body.appendChild(dl); dl.click(); dl.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  // small banner so nobody is surprised that forms do not save
  const banner = () => {
    if (document.getElementById('demo-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'demo-bar';
    bar.setAttribute('role', 'note');
    bar.style.cssText = 'background:#b83227;color:#fff;text-align:center;font-size:.8rem;padding:.35rem 1rem;line-height:1.4';
    bar.textContent = SHORT();
    document.body.prepend(bar);
  };
  const start = realStart;
  App.start = async () => {
    banner();
    document.getElementById('lang-seg')?.addEventListener('click', () => setTimeout(() => { document.getElementById('demo-bar').textContent = SHORT(); }));
    return start();
  };
  }

  if (cfg.backend === false) { install(); return; }
  // backend: 'auto' — use the live API when it answers, otherwise fall back to the demo snapshot
  App.start = async () => {
    let live = false;
    try {
      // don't keep visitors on a blank page: if the API is slow to answer, show the demo
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch('/api/settings', { cache: 'no-store', credentials: 'same-origin', signal: ctl.signal });
      clearTimeout(timer);
      live = r.ok && (r.headers.get('content-type') || '').includes('json');
    } catch { /* offline or no API */ }
    if (live) return realStart();
    install();
    return App.start();
  };
})();
