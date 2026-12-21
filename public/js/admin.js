// Admin panel: approvals, members, posts, events, notices, enquiries, users, settings.
(function () {
  const { esc, icon } = App;
  const pill = (s) => `<span class="pill ${esc(s)}">${esc(s)}</span>`;

  const NAV = [
    ['overview', 'grid', 'Overview'], ['approvals', 'checkc', 'Approvals'], ['businesses', 'building', 'Member businesses'],
    ['posts', 'list', 'Opportunity posts'], ['events', 'calendar', 'Events'], ['notices', 'bell', 'Notices'],
    ['enquiries', 'inbox', 'Enquiries'], ['users', 'users', 'Users'], ['settings', 'settings', 'Settings'],
  ];
  let counts = {};
  const shell = (tab, body) => `<div class="wrap"><div class="shell">
    <nav class="shell-nav" aria-label="Admin">
      <div class="who"><div class="logo" style="--s:44px;background:var(--brand)">${icon('shield').replace('<svg', '<svg width="22" height="22"')}</div><div><b>Admin panel</b><span class="muted small">${esc(App.settings.chamber_name)}</span></div></div>
      ${NAV.map(([k, ic, l]) => {
        const n = k === 'approvals' ? (counts.pending_businesses || 0) + (counts.pending_listings || 0) : k === 'enquiries' ? counts.new_enquiries : 0;
        return `<a href="#/admin/${k}" class="${tab === k ? 'on' : ''}">${icon(ic)} ${l}${n ? `<span class="badge">${n}</span>` : ''}</a>`;
      }).join('')}
      <div class="sep"></div>
      <a href="#/dashboard">${icon('user')} My Dashboard</a>
    </nav>
    <section class="shell-main fade-in">${body}</section>
  </div></div>`;

  App.route('admin', () => { location.replace('#/admin/overview'); return ''; });
  App.route('admin/:tab', async ({ params, query }) => {
    if (!App.requireLogin()) return '';
    if (App.user.role !== 'admin') { const e = new Error('This area is only for chamber administrators.'); e.status = 403; throw e; }
    const fn = TABS[params.tab];
    if (!fn) { location.replace('#/admin/overview'); return ''; }
    const ov = await App.get('/api/admin/overview');
    counts = ov.counts;
    const body = await fn(query, ov);
    return shell(params.tab, body);
  });

  // generic helpers for row actions: <button data-act="put|del" data-url=".." data-body='{"status":"approved"}' data-confirm="..">
  const bindActions = (app, okMsg = 'Updated') => {
    app.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.confirm && !(await App.confirm(b.dataset.confirm, { ok: b.textContent.trim(), danger: b.dataset.act === 'del' }))) return;
      b.disabled = true;
      try {
        if (b.dataset.act === 'del') await App.del(b.dataset.url);
        else await App.put(b.dataset.url, JSON.parse(b.dataset.body || '{}'));
        App.toast(b.dataset.msg || okMsg); App.render();
      } catch (e) { App.toast(e.message, 'err'); b.disabled = false; }
    }));
  };
  const act = (kind, url, label, { body, confirm, cls = 'ghost', msg } = {}) =>
    `<button class="btn ${cls} sm" data-act="${kind}" data-url="${esc(url)}"${body ? ` data-body='${esc(JSON.stringify(body))}'` : ''}${confirm ? ` data-confirm="${esc(confirm)}"` : ''}${msg ? ` data-msg="${esc(msg)}"` : ''}>${label}</button>`;
  const filterTabs = (base, current, opts) => `<div class="tabs" style="margin:1.25rem 0">${opts.map(([v, l]) => `<button onclick="location.hash='${base}${v ? `?status=${v}` : ''}'" class="${(current || '') === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;

  const TABS = {};

  // ----- overview -----
  TABS.overview = (q, ov) => {
    const c = ov.counts;
    const tile = (href, n, label, alert) => `<a class="card hover stat ${alert && n ? 'alert' : ''}" href="${href}"><b>${n}</b><span>${label}</span></a>`;
    return `<h2>Overview</h2><p class="sub">Everything that needs your attention, at a glance.</p>
      ${c.pending_businesses + c.pending_listings ? `<div class="banner warn">${icon('alert')}<span class="grow"><b>${c.pending_businesses + c.pending_listings}</b> item(s) are waiting for your approval.</span><a class="btn sm" href="#/admin/approvals">Review now</a></div>` : `<div class="banner ok">${icon('checkc')}<span>All caught up — nothing waiting for approval.</span></div>`}
      <div class="grid g4">
        ${tile('#/admin/approvals', c.pending_businesses, 'businesses to approve', true)}
        ${tile('#/admin/approvals', c.pending_listings, 'posts to approve', true)}
        ${tile('#/admin/enquiries', c.new_enquiries, 'new enquiries', true)}
        ${tile('#/admin/events', c.upcoming_events, 'upcoming events')}
        ${tile('#/admin/businesses?status=approved', c.members, 'listed members')}
        ${tile('#/admin/users', c.users, 'registered users')}
        ${tile('#/admin/posts?status=approved', c.open_listings, 'live posts')}
        ${tile('#/admin/overview', c.messages_30d, 'messages exchanged (30 days)')}
      </div>
      <h3 style="margin-top:2.5rem">Newest sign-ups</h3>
      <div class="card table-wrap" style="margin-top:1rem"><table class="data"><thead><tr><th>Name</th><th>Type</th><th>Joined</th></tr></thead><tbody>
        ${ov.recent_users.map((u) => `<tr><td><b>${esc(u.name)}</b><div class="muted small">${esc(u.email)}</div></td><td>${pill(u.role)}</td><td class="muted small">${App.ago(u.created_at)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:1.5rem"><a class="btn" href="#/admin/events?new=1">${icon('plus')} New event</a><a class="btn ghost" href="#/admin/notices?new=1">${icon('plus')} New notice</a></div>`;
  };

  // ----- approvals (one queue) -----
  TABS.approvals = async () => {
    const [b, l] = await Promise.all([App.get('/api/admin/businesses?status=pending'), App.get('/api/admin/listings?status=pending')]);
    App.then(bindActions);
    return `<h2>Approvals</h2><p class="sub">New business profiles and posts appear on the website only after you approve them.</p>
      <h3>Business profiles <span class="muted">(${b.items.length})</span></h3>
      <div class="stack" style="margin:1rem 0 2.5rem">${b.items.map((x) => `
        <div class="card pad row" style="flex-wrap:wrap">
          ${App.logo(x.name, x.logo, 52)}
          <div class="grow" style="min-width:200px"><b style="font-size:1.05rem">${esc(x.name)}</b><div class="muted small">${esc(x.category)} · ${esc(x.city)} · by ${esc(x.owner_name)} (${esc(x.owner_phone || x.owner_email)}) · ${App.ago(x.created_at)}</div></div>
          <div class="actions"><a class="btn ghost sm" href="#/members/${esc(x.slug)}" target="_blank">${icon('eye')} View</a>
            ${act('put', `/api/admin/businesses/${x.id}`, `${icon('check')} Approve`, { body: { status: 'approved' }, cls: 'green', msg: 'Business approved' })}
            ${act('put', `/api/admin/businesses/${x.id}`, 'Reject', { body: { status: 'rejected' }, cls: 'danger', confirm: `Reject ${x.name}? The owner can edit and resubmit.`, msg: 'Business rejected' })}</div>
        </div>`).join('') || `<div class="card">${App.empty('No business profiles waiting')}</div>`}</div>
      <h3>Opportunity posts <span class="muted">(${l.items.length})</span></h3>
      <div class="stack" style="margin-top:1rem">${l.items.map((x) => `
        <div class="card pad">
          <div class="row between" style="align-items:flex-start"><div style="min-width:0;flex:1">${App.typeTag(x.type)}<h3 style="font-family:var(--sans);font-size:1.1rem;margin:.5rem 0 .2rem">${esc(x.title)}</h3>
            <div class="muted small">by ${esc(x.business_name || x.poster_name)} · ${esc(x.location)} · ${App.ago(x.created_at)}${x.price ? ` · ${esc(x.price)}` : ''}</div></div>
          <div class="actions">${act('put', `/api/admin/listings/${x.id}`, `${icon('check')} Approve`, { body: { status: 'approved' }, cls: 'green', msg: 'Post approved' })}
            ${act('put', `/api/admin/listings/${x.id}`, 'Reject', { body: { status: 'rejected' }, cls: 'danger', confirm: 'Reject this post?', msg: 'Post rejected' })}</div></div>
          <p class="prose small" style="margin:.85rem 0 0;max-height:7.5em;overflow:hidden">${esc(x.description)}</p>
        </div>`).join('') || `<div class="card">${App.empty('No posts waiting')}</div>`}</div>`;
  };

  // ----- businesses -----
  TABS.businesses = async (q) => {
    const { items } = await App.get(`/api/admin/businesses${q.status ? `?status=${q.status}` : ''}`);
    App.then(bindActions);
    return `<h2>Member businesses</h2><p class="sub">Approve, feature on the home page, or remove business profiles.</p>
      ${filterTabs('#/admin/businesses', q.status, [['', 'All'], ['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected']])}
      <div class="card table-wrap"><table class="data"><thead><tr><th>Business</th><th>Owner</th><th>Status</th><th></th></tr></thead><tbody>
      ${items.map((x) => `<tr>
        <td><div class="cell-main">${App.logo(x.name, x.logo, 40)}<div><a href="#/members/${esc(x.slug)}"><b>${esc(x.name)}</b></a><span class="muted small">${esc(x.category)} · ${esc(x.city)}</span></div></div></td>
        <td>${esc(x.owner_name)}<div class="muted small">${esc(x.owner_phone || '')}</div></td>
        <td>${pill(x.status)} ${x.featured ? '<span class="pill admin">featured</span>' : ''}</td>
        <td><div class="actions">
          ${x.status !== 'approved' ? act('put', `/api/admin/businesses/${x.id}`, 'Approve', { body: { status: 'approved' }, cls: 'green', msg: 'Approved' }) : ''}
          ${x.status === 'approved' ? act('put', `/api/admin/businesses/${x.id}`, x.featured ? 'Unfeature' : `${icon('star')} Feature`, { body: { featured: !x.featured }, msg: x.featured ? 'Removed from featured' : 'Featured on home page' }) : ''}
          ${x.status !== 'rejected' ? act('put', `/api/admin/businesses/${x.id}`, x.status === 'approved' ? 'Hide' : 'Reject', { body: { status: 'rejected' }, confirm: `Hide ${x.name} from the directory?` }) : ''}
          ${act('del', `/api/admin/businesses/${x.id}`, 'Delete', { cls: 'danger', confirm: `Delete the profile of ${x.name}? The user account stays.`, msg: 'Deleted' })}
        </div></td></tr>`).join('') || `<tr><td colspan="4">${App.empty('No businesses')}</td></tr>`}
      </tbody></table></div>`;
  };

  // ----- posts -----
  TABS.posts = async (q) => {
    const { items } = await App.get(`/api/admin/listings${q.status ? `?status=${q.status}` : ''}`);
    App.then(bindActions);
    return `<h2>Opportunity posts</h2><p class="sub">Jobs, space for rent, requirements and services posted by users.</p>
      ${filterTabs('#/admin/posts', q.status, [['', 'All'], ['pending', 'Pending'], ['approved', 'Live'], ['closed', 'Closed'], ['rejected', 'Rejected']])}
      <div class="card table-wrap"><table class="data"><thead><tr><th>Post</th><th>Posted by</th><th>Status</th><th></th></tr></thead><tbody>
      ${items.map((x) => `<tr>
        <td><div style="margin-bottom:.3rem">${App.typeTag(x.type)}</div><a href="#/board/${x.id}"><b>${esc(x.title)}</b></a><div class="muted small">${App.ago(x.created_at)}</div></td>
        <td>${esc(x.business_name || x.poster_name)}</td><td>${pill(x.status)}</td>
        <td><div class="actions">
          ${x.status !== 'approved' ? act('put', `/api/admin/listings/${x.id}`, 'Approve', { body: { status: 'approved' }, cls: 'green', msg: 'Approved' }) : ''}
          ${x.status === 'approved' ? act('put', `/api/admin/listings/${x.id}`, 'Close', { body: { status: 'closed' }, msg: 'Closed' }) : ''}
          ${x.status === 'pending' ? act('put', `/api/admin/listings/${x.id}`, 'Reject', { body: { status: 'rejected' }, msg: 'Rejected' }) : ''}
          ${act('del', `/api/admin/listings/${x.id}`, 'Delete', { cls: 'danger', confirm: 'Delete this post permanently?', msg: 'Deleted' })}
        </div></td></tr>`).join('') || `<tr><td colspan="4">${App.empty('No posts')}</td></tr>`}
      </tbody></table></div>`;
  };

  // ----- events -----
  const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const eventForm = (e) => {
    let cover = e ? e.cover : '';
    const m = App.modal({
      title: e ? 'Edit event' : 'New event',
      body: `<form id="ef" class="stack">
        <div class="field"><label for="e-title">Title *</label><input id="e-title" name="title" required maxlength="160" value="${esc(e?.title || '')}"></div>
        <div class="form-grid">
          <div class="field"><label for="e-cat">Type</label><select id="e-cat" name="category">${App.EVENT_CATEGORIES.map((c) => `<option ${e?.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div class="field"><label for="e-status">Status</label><select id="e-status" name="status">${['published', 'draft', 'cancelled'].map((s) => `<option value="${s}" ${(e?.status || 'published') === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
          <div class="field"><label for="e-start">Starts *</label><input id="e-start" name="start_at" type="datetime-local" required value="${toLocal(e?.start_at)}"></div>
          <div class="field"><label for="e-end">Ends</label><input id="e-end" name="end_at" type="datetime-local" value="${toLocal(e?.end_at)}"></div>
          <div class="field full"><label for="e-venue">Venue</label><input id="e-venue" name="venue" maxlength="200" value="${esc(e?.venue || '')}"></div>
          <div class="field"><label for="e-cap">Seats (0 = no limit)</label><input id="e-cap" name="capacity" type="number" min="0" value="${e?.capacity || 0}"></div>
          <div class="field"><label for="e-fee">Fee</label><input id="e-fee" name="fee" maxlength="80" value="${esc(e?.fee || '')}" placeholder="e.g. Free for members"></div>
        </div>
        <div class="field"><label for="e-desc">Description</label><textarea id="e-desc" name="description" maxlength="6000">${esc(e?.description || '')}</textarea></div>
        <div class="field"><span class="label-text">Cover photo (optional)</span>
          <div class="uploader"><div id="cov" class="thumb" style="width:160px;height:80px"></div>
          <span class="btn ghost sm file-btn">${icon('image')} Choose photo<input type="file" id="cov-file" accept="image/png,image/jpeg,image/webp"></span>
          <button type="button" class="btn danger sm" id="cov-rm">Remove</button></div></div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" type="submit">${e ? 'Save event' : 'Create event'}</button></div>
      </form>`,
    });
    const f = m.querySelector('#ef');
    const draw = () => {
      m.querySelector('#cov').innerHTML = cover ? `<img src="${esc(cover)}" alt="">` : `<div style="width:100%;height:100%;background:${App.grad(f.category.value)}"></div>`;
      m.querySelector('#cov-rm').classList.toggle('hidden', !cover);
    };
    draw(); f.category.addEventListener('change', draw);
    m.querySelector('#cov-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; if (!file) return;
      try { cover = await App.uploadImage(file); draw(); } catch (x) { App.toast(x.message, 'err'); }
    });
    m.querySelector('#cov-rm').addEventListener('click', () => { cover = ''; draw(); });
    App.onSubmit(f, async (d) => {
      const body = { ...d, cover, start_at: new Date(d.start_at).toISOString(), end_at: d.end_at ? new Date(d.end_at).toISOString() : '' };
      if (e) await App.put(`/api/admin/events/${e.id}`, body); else await App.post('/api/admin/events', body);
      m.close(); App.toast(e ? 'Event saved' : 'Event created');
      if (location.hash.includes('new=1')) location.hash = '#/admin/events'; else App.render();
    });
  };
  const rsvpModal = async (e) => {
    const { items } = await App.get(`/api/admin/events/${e.id}/rsvps`);
    const total = items.reduce((a, r) => a + 1 + r.guests, 0);
    App.modal({
      title: `Registrations — ${e.title}`,
      body: items.length ? `<p class="muted">${items.length} registrations · ${total} people in total</p>
        <div class="table-wrap" style="border:1px solid var(--line)"><table class="data"><thead><tr><th>Name</th><th>Phone</th><th>Guests</th></tr></thead><tbody>
        ${items.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="muted small">${esc(r.business || '')}</div></td><td><a href="${App.tel(r.phone)}">${esc(r.phone)}</a></td><td>+${r.guests}</td></tr>`).join('')}
        </tbody></table></div>` : App.empty('No registrations yet'),
      foot: items.length ? `<a class="btn" href="/api/admin/events/${e.id}/rsvps.csv">${icon('download')} Download Excel (CSV)</a>` : '',
    });
  };
  TABS.events = async (q) => {
    const { items } = await App.get('/api/admin/events');
    App.then((app) => {
      bindActions(app);
      app.querySelector('#new-ev').addEventListener('click', () => eventForm(null));
      app.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => eventForm(items.find((x) => x.id === +b.dataset.edit))));
      app.querySelectorAll('[data-rsvp]').forEach((b) => b.addEventListener('click', () => rsvpModal(items.find((x) => x.id === +b.dataset.rsvp)).catch((x) => App.toast(x.message, 'err'))));
      if (q.new) eventForm(null);
    });
    const now = new Date();
    return `<div class="row between"><div><h2>Events</h2><p class="sub" style="margin:0">Create meets, workshops and expos. Members register from the website.</p></div>
        <button class="btn" id="new-ev">${icon('plus')} New event</button></div>
      <div class="card table-wrap" style="margin-top:1.5rem"><table class="data"><thead><tr><th>Event</th><th>When</th><th>Registered</th><th>Status</th><th></th></tr></thead><tbody>
      ${items.map((e) => `<tr style="${new Date(e.end_at || e.start_at) < now ? 'opacity:.65' : ''}">
        <td><a href="#/events/${e.id}"><b>${esc(e.title)}</b></a><div class="muted small">${esc(e.category)} · ${esc(e.venue)}</div></td>
        <td class="small">${App.fmtDate(e.start_at)}<div class="muted">${App.fmtTime(e.start_at)}</div></td>
        <td><button class="link-btn" data-rsvp="${e.id}">${e.rsvp_count}${e.capacity ? ` / ${e.capacity}` : ''}</button></td>
        <td>${pill(e.status)}</td>
        <td><div class="actions"><button class="btn ghost sm" data-rsvp="${e.id}">${icon('users')} List</button><button class="btn ghost sm" data-edit="${e.id}">Edit</button>
          ${act('del', `/api/admin/events/${e.id}`, 'Delete', { cls: 'danger', confirm: `Delete "${e.title}" and all its registrations?`, msg: 'Event deleted' })}</div></td></tr>`).join('') || `<tr><td colspan="5">${App.empty('No events yet')}</td></tr>`}
      </tbody></table></div>`;
  };

  // ----- notices -----
  const noticeForm = (n) => {
    const m = App.modal({
      title: n ? 'Edit notice' : 'New notice',
      body: `<form id="nf" class="stack">
        <div class="field"><label for="n-title">Title *</label><input id="n-title" name="title" required maxlength="200" value="${esc(n?.title || '')}"></div>
        <div class="field"><label for="n-body">Text</label><textarea id="n-body" name="body" maxlength="6000" style="min-height:180px">${esc(n?.body || '')}</textarea></div>
        <label class="check"><input type="checkbox" name="pinned" ${n?.pinned ? 'checked' : ''}> Pin to the top (important)</label>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" type="submit">${n ? 'Save' : 'Publish notice'}</button></div>
      </form>`,
    });
    App.onSubmit(m.querySelector('#nf'), async (d) => {
      if (n) await App.put(`/api/admin/notices/${n.id}`, d); else await App.post('/api/admin/notices', d);
      m.close(); App.toast(n ? 'Notice saved' : 'Notice published');
      if (location.hash.includes('new=1')) location.hash = '#/admin/notices'; else App.render();
    });
  };
  TABS.notices = async (q) => {
    const { items } = await App.get('/api/notices');
    App.then((app) => {
      bindActions(app);
      app.querySelector('#new-n').addEventListener('click', () => noticeForm(null));
      app.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => noticeForm(items.find((x) => x.id === +b.dataset.edit))));
      if (q.new) noticeForm(null);
    });
    return `<div class="row between"><div><h2>Notices</h2><p class="sub" style="margin:0">Circulars shown on the notice board and home page.</p></div><button class="btn" id="new-n">${icon('plus')} New notice</button></div>
      <div class="stack" style="margin-top:1.5rem">${items.map((n) => `<div class="card notice ${n.pinned ? 'pinned' : ''}">
        <div class="row between" style="align-items:flex-start"><div style="flex:1;min-width:0"><span class="muted small">${App.fmtDate(n.created_at)}</span> ${n.pinned ? '<span class="pill pending">Pinned</span>' : ''}<h3 style="margin-top:.3rem">${esc(n.title)}</h3><p class="muted small" style="margin:0;max-height:3.2em;overflow:hidden">${esc(n.body)}</p></div>
        <div class="actions"><button class="btn ghost sm" data-edit="${n.id}">Edit</button>${act('del', `/api/admin/notices/${n.id}`, 'Delete', { cls: 'danger', confirm: 'Delete this notice?', msg: 'Notice deleted' })}</div></div></div>`).join('') || `<div class="card">${App.empty('No notices')}</div>`}</div>`;
  };

  // ----- enquiries -----
  TABS.enquiries = async () => {
    const { items } = await App.get('/api/admin/enquiries');
    App.then(bindActions);
    return `<h2>Enquiries</h2><p class="sub">Messages sent through the “Contact” form on the About page.</p>
      <div class="stack">${items.map((x) => `<div class="card pad" style="${x.handled ? 'opacity:.6' : ''}">
        <div class="row between" style="align-items:flex-start"><div><b style="font-size:1.05rem">${esc(x.name)}</b> ${x.handled ? '<span class="pill closed">handled</span>' : '<span class="pill pending">new</span>'}
          <div class="muted small">${x.phone ? `<a href="${App.tel(x.phone)}">${esc(x.phone)}</a>` : ''}${x.phone && x.email ? ' · ' : ''}${x.email ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''} · ${App.ago(x.created_at)}</div></div>
          <div class="actions">${x.phone ? `<a class="btn wa sm" href="${App.wa(x.phone)}" target="_blank" rel="noopener">${icon('wa')} WhatsApp</a>` : ''}
            ${act('put', `/api/admin/enquiries/${x.id}`, x.handled ? 'Mark as new' : `${icon('check')} Mark handled`, { body: { handled: !x.handled } })}
            ${act('del', `/api/admin/enquiries/${x.id}`, 'Delete', { cls: 'danger', confirm: 'Delete this enquiry?', msg: 'Deleted' })}</div></div>
        <p class="prose" style="margin:.85rem 0 0">${esc(x.message)}</p></div>`).join('') || `<div class="card">${App.empty('No enquiries')}</div>`}</div>`;
  };

  // ----- users -----
  TABS.users = async (q) => {
    const { items } = await App.get(`/api/admin/users${q.q ? `?q=${encodeURIComponent(q.q)}` : ''}`);
    App.then((app) => {
      bindActions(app);
      app.querySelector('#us').addEventListener('submit', (e) => { e.preventDefault(); const v = e.target.q.value.trim(); location.hash = `#/admin/users${v ? `?q=${encodeURIComponent(v)}` : ''}`; });
      app.querySelectorAll('select[data-role]').forEach((s) => s.addEventListener('change', async () => {
        try { await App.put(`/api/admin/users/${s.dataset.role}`, { role: s.value }); App.toast('Role updated'); } catch (e) { App.toast(e.message, 'err'); App.render(); }
      }));
      app.querySelectorAll('[data-pw]').forEach((b) => b.addEventListener('click', () => {
        const m = App.modal({ title: `Reset password — ${b.dataset.name}`, size: 'sm', body: `<form id="rp" class="stack">
          <p class="muted small" style="margin:0">Set a new password and tell the member over phone. They can change it later from “My profile”.</p>
          <div class="field"><label for="rp-pw">New password</label><input id="rp-pw" name="password" required minlength="6"></div>
          <div class="form-error hidden"></div>
          <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn" type="submit">Set password</button></div></form>` });
        App.onSubmit(m.querySelector('#rp'), async (d) => { await App.put(`/api/admin/users/${b.dataset.pw}`, { password: d.password }); m.close(); App.toast('Password reset'); });
      }));
    });
    return `<h2>Users</h2><p class="sub">Everyone who has an account. Suspend misuse, make someone an admin, or reset a forgotten password.</p>
      <form id="us" class="searchbar" style="margin-bottom:1.25rem;max-width:560px"><input type="search" name="q" value="${esc(q.q || '')}" placeholder="Search name, email, phone or business"><button class="btn" type="submit">Search</button></form>
      <div class="card table-wrap"><table class="data"><thead><tr><th>User</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>
      ${items.map((u) => `<tr>
        <td><b>${esc(u.name)}</b><div class="muted small">${esc(u.email)} · ${esc(u.phone)}${u.business_name ? ` · ${esc(u.business_name)}` : ''}</div></td>
        <td><select data-role="${u.id}" style="min-height:40px;padding:.3rem 2.2rem .3rem .7rem;font-size:.88rem;width:auto" ${u.id === App.user.id ? 'disabled' : ''}>
          ${['member', 'individual', 'admin'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
        <td>${pill(u.status)}</td>
        <td><div class="actions">${u.id === App.user.id ? '<span class="muted small">you</span>' : `
          <button class="btn ghost sm" data-pw="${u.id}" data-name="${esc(u.name)}">Reset password</button>
          ${act('put', `/api/admin/users/${u.id}`, u.status === 'active' ? 'Suspend' : 'Activate', { body: { status: u.status === 'active' ? 'suspended' : 'active' }, confirm: u.status === 'active' ? `Suspend ${u.name}? They will be logged out and cannot log in.` : '', msg: u.status === 'active' ? 'User suspended' : 'User activated' })}
          ${act('del', `/api/admin/users/${u.id}`, 'Delete', { cls: 'danger', confirm: `Permanently delete ${u.name} with their business profile, posts and messages?`, msg: 'User deleted' })}`}
        </div></td></tr>`).join('') || `<tr><td colspan="4">${App.empty('No users found')}</td></tr>`}
      </tbody></table></div>`;
  };

  // ----- settings -----
  TABS.settings = async () => {
    const s = await App.get('/api/admin/settings');
    App.then((app) => {
      App.onSubmit(app.querySelector('#sf'), async (d) => {
        d.categories = String(d.categories).split('\n').map((x) => x.trim()).filter(Boolean);
        d.moderation = d.moderation ? 'on' : 'off';
        await App.put('/api/admin/settings', d);
        App.settings = await App.get('/api/settings'); App.renderStatic(); App.toast('Settings saved'); App.render();
      });
    });
    return `<h2>Settings</h2><p class="sub">Chamber details shown across the website.</p>
      <form id="sf" class="stack">
        <div class="card pad"><h3>Chamber details</h3><div class="form-grid" style="margin-top:1rem">
          <div class="field"><label for="s-name">Chamber name</label><input id="s-name" name="chamber_name" required value="${esc(s.chamber_name)}"></div>
          <div class="field"><label for="s-city">City</label><input id="s-city" name="city" value="${esc(s.city)}"></div>
          <div class="field full"><label for="s-tag">Tagline</label><input id="s-tag" name="tagline" value="${esc(s.tagline)}"></div>
          <div class="field"><label for="s-phone">Office phone</label><input id="s-phone" name="phone" value="${esc(s.phone)}"></div>
          <div class="field"><label for="s-wa">Office WhatsApp (help button)</label><input id="s-wa" name="whatsapp" value="${esc(s.whatsapp)}"></div>
          <div class="field"><label for="s-email">Office email</label><input id="s-email" name="email" value="${esc(s.email)}"></div>
          <div class="field"><label for="s-addr">Address</label><input id="s-addr" name="address" value="${esc(s.address)}"></div>
          <div class="field full"><label for="s-about">About the chamber</label><textarea id="s-about" name="about">${esc(s.about)}</textarea></div>
        </div></div>
        <div class="card pad"><h3>Moderation</h3>
          <label class="check" style="margin-top:.75rem"><input type="checkbox" name="moderation" ${s.moderation === 'on' ? 'checked' : ''}> New and edited opportunity posts need admin approval before going live</label>
          <p class="muted small" style="margin:.5rem 0 0">New business profiles always need approval.</p></div>
        <div class="card pad"><h3>Business categories</h3>
          <div class="field" style="margin-top:.75rem"><label for="s-cats">One category per line</label><textarea id="s-cats" name="categories" style="min-height:260px">${esc(s.categories.join('\n'))}</textarea></div></div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn lg" type="submit">${icon('check')} Save settings</button></div>
      </form>`;
  };
})();
