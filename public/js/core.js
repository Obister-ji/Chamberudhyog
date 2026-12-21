// Core: state, API client, helpers, icons, router, layout chrome.
(function () {
  const App = (window.App = {
    user: null, settings: null, unread: 0, routes: [],
    lang: localStorage.getItem('lang') || 'en',
    scale: parseFloat(localStorage.getItem('scale') || '1'),
  });

  // ---------- text ----------
  App.t = (s) => (App.lang === 'hi' && window.HI[s]) || s;
  const t = App.t;
  App.esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const esc = App.esc;

  // ---------- API ----------
  App.api = async (method, url, body) => {
    const opt = { method, headers: {}, credentials: 'same-origin' };
    if (body !== undefined || method !== 'GET') { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body || {}); }
    let res;
    try { res = await fetch(url, opt); } catch { throw new Error('Could not reach the server. Please check your internet connection.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Something went wrong'); e.status = res.status; throw e; }
    return data;
  };
  App.get = (u) => App.api('GET', u);
  App.post = (u, b) => App.api('POST', u, b);
  App.put = (u, b) => App.api('PUT', u, b);
  App.del = (u) => App.api('DELETE', u);

  // ---------- formatting ----------
  const loc = () => (App.lang === 'hi' ? 'hi-IN' : 'en-IN');
  App.fmtDate = (d) => new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'long', year: 'numeric' });
  App.fmtShort = (d) => new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
  App.fmtTime = (d) => new Date(d).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' });
  App.fmtDateTime = (d) => `${new Date(d).toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${App.fmtTime(d)}`;
  App.ago = (d) => {
    const s = (Date.now() - new Date(d)) / 1000;
    const hi = App.lang === 'hi';
    if (s < 60) return hi ? 'अभी' : 'just now';
    if (s < 3600) return hi ? `${Math.floor(s / 60)} मिनट पहले` : `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return hi ? `${Math.floor(s / 3600)} घंटे पहले` : `${Math.floor(s / 3600)} hr ago`;
    const days = Math.floor(s / 86400);
    if (days === 1) return hi ? 'कल' : 'yesterday';
    if (days < 30) return hi ? `${days} दिन पहले` : `${days} days ago`;
    return App.fmtDate(d);
  };
  App.digits = (p) => String(p || '').replace(/\D/g, '');
  App.tel = (p) => `tel:${String(p || '').replace(/[^\d+]/g, '')}`;
  App.wa = (p, text) => {
    let d = App.digits(p); if (d.length === 10) d = '91' + d; if (d.startsWith('0')) d = '91' + d.slice(1);
    return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
  };
  App.initials = (name) => String(name || '?').replace(/[^\p{L}\s&]/gu, ' ').split(/\s+/).filter((w) => w && w !== '&').slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const PALETTE = ['#1d3557', '#2f5d50', '#7a4b2a', '#5a3d7a', '#8b3a3a', '#24597a', '#5f6b2d', '#6b4e16', '#3d4f7a', '#2f6b6b'];
  App.color = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
  App.logo = (name, img, size = 56, round = false) => img
    ? `<div class="logo${round ? ' round' : ''}" style="--s:${size}px"><img src="${esc(img)}" alt="" loading="lazy"></div>`
    : `<div class="logo${round ? ' round' : ''}" style="--s:${size}px;background:${App.color(name)}" aria-hidden="true">${esc(App.initials(name))}</div>`;
  const GRADS = {
    'Members Meet': 'linear-gradient(135deg,#1d3557,#3a5f8c)', Workshop: 'linear-gradient(135deg,#2f5d50,#4f8a76)',
    Expo: 'linear-gradient(135deg,#7a4b2a,#b07d2b)', Seminar: 'linear-gradient(135deg,#24597a,#4a8db3)',
    Celebration: 'linear-gradient(135deg,#8b3a3a,#c0703b)', Meeting: 'linear-gradient(135deg,#3d4f7a,#6274a3)',
  };
  App.grad = (cat) => GRADS[cat] || GRADS.Meeting;
  App.EVENT_CATEGORIES = ['Members Meet', 'Workshop', 'Seminar', 'Expo', 'Celebration', 'Meeting'];

  App.TYPES = {
    hiring: { label: 'Hiring', icon: 'briefcase', price: 'Salary', ph: 'e.g. Accountant required (Tally & GST)', desc: 'You need staff for your unit' },
    seeking: { label: 'Looking for work', icon: 'user', price: 'Expected salary', ph: 'e.g. Supervisor with 10 years experience', desc: 'You are looking for a job' },
    space: { label: 'Space for rent', icon: 'key', price: 'Rent', ph: 'e.g. 3,000 sq ft godown for rent', desc: 'Warehouse, shop, office or land' },
    requirement: { label: 'Buying / Requirement', icon: 'cart', price: 'Budget / quantity', ph: 'e.g. Need 10 tonnes of MS sheets monthly', desc: 'You want to buy something' },
    service: { label: 'Services offered', icon: 'tool', price: 'Rate', ph: 'e.g. Daily trucks to Kanpur and Delhi', desc: 'Offer your service to members' },
  };
  App.typeTag = (type) => { const m = App.TYPES[type] || App.TYPES.service; return `<span class="tag ${esc(type)}">${App.icon(m.icon)} ${esc(t(m.label))}</span>`; };

  // ---------- icons (stroke, 24x24) ----------
  const P = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10A15 15 0 0 1 12 2z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
    tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8z"/>',
    arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkc: '<path d="M22 11.1V12a10 10 0 1 1-5.9-9.1"/><path d="M22 4 12 14l-3-3"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    wa: '<path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/>',
    rupee: '<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3c6.7 0 6.7-10 0-10"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  };
  App.icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
  const icon = App.icon;

  // ---------- UI helpers ----------
  App.toast = (msg, kind = 'ok') => {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `${icon(kind === 'err' ? 'alert' : 'checkc')}<span>${esc(msg)}</span>`;
    document.getElementById('toasts').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, kind === 'err' ? 4500 : 2800);
    setTimeout(() => el.remove(), kind === 'err' ? 4900 : 3200);
  };
  App.modal = ({ title, body, foot = '', size = '' }) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3><button class="x" data-close aria-label="Close">×</button></div>
      <div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
    const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
    const f = back.querySelector('input:not([type=hidden]), textarea, select'); if (f) setTimeout(() => f.focus(), 30);
    back.close = close;
    return back;
  };
  App.confirm = (message, { ok = 'Yes, continue', danger = false } = {}) => new Promise((resolve) => {
    const m = App.modal({ title: App.lang === 'hi' ? 'कृपया पुष्टि करें' : 'Please confirm', size: 'sm', body: `<p style="margin:0">${esc(message)}</p>`,
      foot: `<button class="btn ghost" data-close>${t('Cancel')}</button><button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(ok)}</button>` });
    let done = false;
    m.querySelector('[data-ok]').onclick = () => { done = true; m.close(); resolve(true); };
    const obs = new MutationObserver(() => { if (!document.body.contains(m)) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
  App.formData = (form) => {
    const o = {};
    new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
    form.querySelectorAll('input[type=checkbox][name]').forEach((c) => { o[c.name] = c.checked; });
    return o;
  };
  // Wraps a form submit: disables the button, shows errors inline.
  App.onSubmit = (form, fn) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]');
      const err = form.querySelector('.form-error');
      if (err) err.classList.add('hidden');
      const label = btn && btn.innerHTML;
      if (btn) { btn.disabled = true; btn.innerHTML = App.lang === 'hi' ? 'कृपया रुकें…' : 'Please wait…'; }
      try { await fn(App.formData(form)); }
      catch (x) {
        if (err) { err.textContent = x.message; err.classList.remove('hidden'); err.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        else App.toast(x.message, 'err');
      } finally { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = label; } }
    });
  };
  // Resize large photos in the browser, then upload.
  App.uploadImage = (file, maxSide = 1600) => new Promise((resolve, reject) => {
    if (!file || !/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) return reject(new Error('Please choose a JPG, PNG or WEBP photo'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This image could not be opened'));
      img.onload = async () => {
        let data = reader.result;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        if (file.type !== 'image/gif' && (scale < 1 || file.size > 900000)) {
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
          const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          data = c.toDataURL('image/jpeg', 0.86);
        }
        try { resolve((await App.post('/api/upload', { data })).url); } catch (e) { reject(e); }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  App.empty = (title, text = '', action = '') => `<div class="empty">${icon('inbox')}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
  App.loader = () => '<div class="loader" role="status" aria-label="Loading"></div>';
  App.requireLogin = () => {
    if (App.user) return true;
    sessionStorage.setItem('after_login', location.hash);
    location.hash = '#/login';
    return false;
  };

  // ---------- router ----------
  App.route = (pattern, render) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    App.routes.push({ re, keys, render, pattern });
  };
  App.parseHash = () => {
    const h = location.hash.replace(/^#\/?/, '');
    const [p, qs] = h.split('?');
    return { path: p.replace(/\/$/, ''), query: Object.fromEntries(new URLSearchParams(qs || '')) };
  };
  App.go = (h) => { if (location.hash === h) App.render(); else location.hash = h; };
  let renderId = 0;
  App.render = async () => {
    const id = ++renderId;
    const { path, query } = App.parseHash();
    const app = document.getElementById('app');
    let match = null; const params = {};
    for (const r of App.routes) {
      const m = r.re.exec(path);
      if (m) { match = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; }
    }
    document.getElementById('nav').classList.remove('open');
    App.renderChrome(path);
    if (!match) { app.innerHTML = `<div class="wrap section">${App.empty('Page not found', 'The page you are looking for does not exist.', `<a class="btn" href="#/">${t('Home')}</a>`)}</div>`; return; }
    app.innerHTML = App.loader();
    try {
      const html = await match.render({ params, query, app });
      if (id !== renderId) return; // a newer navigation started
      if (typeof html === 'string') { app.innerHTML = `<div class="fade-in">${html}</div>`; }
      if (match.after) match.after({ params, query, app });
      if (App._after) { const fn = App._after; App._after = null; fn(app); }
    } catch (e) {
      if (id !== renderId) return;
      if (e.status === 401) { App.requireLogin(); return; }
      app.innerHTML = `<div class="wrap section">${App.empty(e.status === 404 ? 'Not found' : 'Something went wrong', e.message, `<a class="btn" href="#/">${t('Home')}</a>`)}</div>`;
    }
  };
  // Pages call App.then(fn) to bind events after their HTML is on the page.
  App.then = (fn) => { App._after = fn; };

  // ---------- layout chrome ----------
  App.renderChrome = (path = App.parseHash().path) => {
    const s = App.settings || {};
    const top = path.split('/')[0];
    const links = [['', 'Home'], ['members', 'Members'], ['events', 'Events'], ['board', 'Opportunities'], ['notices', 'Notices'], ['about', 'About']];
    document.getElementById('nav').innerHTML = links.map(([h, l]) => `<a href="#/${h}" class="${top === h ? 'on' : ''}">${t(l)}</a>`).join('');
    const acc = document.getElementById('account');
    if (App.user) {
      acc.innerHTML = `
        <a class="btn ghost sm hide-sm" href="#/messages">${icon('chat')} ${t('Messages')}${App.unread ? `<span class="badge">${App.unread}</span>` : ''}</a>
        ${App.user.role === 'admin' ? `<a class="btn ghost sm hide-sm" href="#/admin">${icon('shield')} ${t('Admin')}</a>` : ''}
        <a class="btn sm" href="#/dashboard">${icon('user')} <span class="hide-sm">${t('My Dashboard')}</span></a>`;
    } else {
      acc.innerHTML = `<a class="btn ghost sm hide-sm" href="#/login">${t('Log in')}</a><a class="btn sm" href="#/join">${t('Join')}</a>`;
    }
    // mobile menu gets the account links too
    if (App.user) {
      document.getElementById('nav').insertAdjacentHTML('beforeend', `<a href="#/messages" class="mobile-only">${t('Messages')}${App.unread ? ` (${App.unread})` : ''}</a>${App.user.role === 'admin' ? `<a href="#/admin" class="mobile-only">${t('Admin panel')}</a>` : ''}`);
    } else {
      document.getElementById('nav').insertAdjacentHTML('beforeend', `<a href="#/login" class="mobile-only">${t('Log in')}</a><a href="#/join" class="mobile-only nav-join">${t('Join the chamber')}</a>`);
    }
    document.getElementById('menu-btn').textContent = t('Menu');
    document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
    document.querySelectorAll('#size-seg button').forEach((b) => b.classList.toggle('on', parseFloat(b.dataset.scale) === App.scale));
    document.querySelectorAll('#lang-seg button').forEach((b) => b.classList.toggle('on', b.dataset.lang === App.lang));
    document.documentElement.lang = App.lang;
  };
  App.renderStatic = () => {
    const s = App.settings;
    const name = s.chamber_name;
    document.title = name;
    document.getElementById('brand-name').textContent = name;
    document.getElementById('brand-mark').innerHTML = esc(App.initials(name).slice(0, 1));
    document.getElementById('brand-sub').textContent = `${s.city} · Est. Chamber of Industries`;
    document.getElementById('brand-sub').textContent = s.city ? `${s.city} · ${App.lang === 'hi' ? 'उद्योग संगठन' : 'Chamber of Industries'}` : '';
    document.getElementById('utility-contact').innerHTML = `${icon('phone').replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"')}<a href="${App.tel(s.phone)}">${esc(s.phone)}</a> &nbsp;·&nbsp; <a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`;
    const fab = document.getElementById('help-fab');
    if (s.whatsapp) { fab.href = App.wa(s.whatsapp, 'Namaste, I need help with the chamber website.'); fab.innerHTML = `${icon('wa')}<span>${t('Need help? Chat with the office')}</span>`; fab.classList.remove('hidden'); }
    const typeLinks = Object.keys(App.TYPES).map((k) => `<li><a href="#/board?type=${k}">${esc(t(App.TYPES[k].label))}</a></li>`).join('');
    document.getElementById('footer').innerHTML = `
      <img class="fscene" src="/img/footer-scene.svg" alt="" aria-hidden="true">
      <div class="fgrid wrap">
        <div class="fbrand">
          <a class="fname" href="#/"><span class="fmark">${esc(App.initials(name).slice(0, 1))}</span>${esc(name)}</a>
          <p>${esc(s.tagline)}</p>
          <div class="fsoc">
            ${s.phone ? `<a href="${App.tel(s.phone)}" aria-label="${esc(t('Call'))}">${icon('phone')}</a>` : ''}
            ${s.whatsapp ? `<a href="${App.wa(s.whatsapp)}" target="_blank" rel="noopener" aria-label="WhatsApp">${icon('wa')}</a>` : ''}
            ${s.email ? `<a href="mailto:${esc(s.email)}" aria-label="${esc(t('Email'))}">${icon('mail')}</a>` : ''}
          </div>
        </div>
        <div><h4>${t('Navigation')}</h4><ul>
          <li><a href="#/members">${t('Members directory')}</a></li><li><a href="#/events">${t('Events')}</a></li>
          <li><a href="#/board">${t('Opportunities')}</a></li><li><a href="#/notices">${t('Notices')}</a></li>
          <li><a href="#/about">${t('About')}</a></li></ul></div>
        <div><h4>${t('Opportunities')}</h4><ul>${typeLinks}</ul></div>
        <div><h4>${t('Office')}</h4><ul>
          ${s.address ? `<li>${esc(s.address)}</li>` : ''}<li><a href="${App.tel(s.phone)}">${esc(s.phone)}</a></li>
          <li><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></li>
          <li><a href="#/about">${t('Send us a message')} →</a></li>
          <li><a href="${App.user ? '#/dashboard' : '#/join'}">${App.user ? t('My Dashboard') : t('Become a member')}</a></li></ul></div>
      </div>
      <div class="fbase wrap"><span>© ${new Date().getFullYear()} ${esc(name)}</span><span>${esc(s.city)}</span></div>`;
  };

  App.refreshUnread = async () => {
    if (!App.user) return;
    try { const { count } = await App.get('/api/unread'); if (count !== App.unread) { App.unread = count; App.renderChrome(); } } catch { /* ignore */ }
  };
  App.setUser = (u) => { App.user = u; App.unread = 0; App.renderChrome(); App.refreshUnread(); };

  App.start = async () => {
    document.documentElement.style.setProperty('--scale', App.scale);
    document.getElementById('size-seg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      App.scale = parseFloat(b.dataset.scale); localStorage.setItem('scale', App.scale);
      document.documentElement.style.setProperty('--scale', App.scale); App.renderChrome();
    });
    document.getElementById('lang-seg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      App.lang = b.dataset.lang; localStorage.setItem('lang', App.lang); App.renderStatic(); App.render();
    });
    document.getElementById('menu-btn').addEventListener('click', () => {
      const n = document.getElementById('nav'); n.classList.toggle('open');
      document.getElementById('menu-btn').setAttribute('aria-expanded', n.classList.contains('open'));
    });
    const [s, me] = await Promise.all([App.get('/api/settings'), App.get('/api/me')]);
    App.settings = s; App.user = me.user;
    App.renderStatic();
    window.addEventListener('hashchange', () => { App.render(); window.scrollTo(0, 0); });
    await App.render();
    App.refreshUnread();
    setInterval(App.refreshUnread, 30000);
  };
})();
