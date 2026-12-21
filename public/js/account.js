// Logged-in area: dashboard (business profile, posts, events, account) and messages.
(function () {
  const { t, esc, icon } = App;

  const STATUS = { pending: 'Pending approval', approved: 'Approved', rejected: 'Rejected', closed: 'Closed' };
  const pill = (s) => `<span class="pill ${esc(s)}">${esc(t(STATUS[s] || s))}</span>`;
  App.pill = pill;

  const shell = (tab, body) => {
    const u = App.user;
    const isBiz = u.role !== 'individual';
    const items = [
      ['overview', 'grid', 'Overview'],
      ['business', 'building', isBiz ? 'Business profile' : (App.lang === 'hi' ? 'व्यापार जोड़ें' : 'Add a business')],
      ['posts', 'list', 'My posts'],
      ['events', 'calendar', 'My events'],
      ['account', 'user', 'My profile'],
    ];
    return `<div class="wrap"><div class="shell">
      <nav class="shell-nav" aria-label="Dashboard">
        <div class="who">${App.logo(u.name, u.avatar, 44, true)}<div><b>${esc(u.name)}</b><span class="muted small">${esc(u.role === 'admin' ? 'Admin' : u.role === 'individual' ? (App.lang === 'hi' ? 'व्यक्तिगत' : 'Individual') : (App.lang === 'hi' ? 'सदस्य' : 'Member'))}</span></div></div>
        ${items.map(([k, ic, l]) => `<a href="#/dashboard/${k}" class="${tab === k ? 'on' : ''}">${icon(ic)} ${t(l)}</a>`).join('')}
        <a href="#/messages">${icon('chat')} ${t('Messages')}${App.unread ? `<span class="badge">${App.unread}</span>` : ''}</a>
        ${u.role === 'admin' ? `<a href="#/admin">${icon('shield')} ${t('Admin panel')}</a>` : ''}
        <div class="sep"></div>
        <button id="logout">${icon('logout')} ${t('Log out')}</button>
      </nav>
      <section class="shell-main fade-in">${body}</section>
    </div></div>`;
  };
  const bindShell = (app) => {
    app.querySelector('#logout').addEventListener('click', async () => {
      await App.post('/api/auth/logout'); App.setUser(null); App.toast(App.lang === 'hi' ? 'आप लॉग आउट हो गए' : 'You have logged out'); location.hash = '#/';
    });
  };

  App.route('dashboard', () => { location.replace('#/dashboard/overview'); return ''; });
  App.route('dashboard/:tab', async ({ params }) => {
    if (!App.requireLogin()) return '';
    const tab = params.tab;
    const fn = TABS[tab];
    if (!fn) { location.replace('#/dashboard/overview'); return ''; }
    const body = await fn();
    const inner = App._after; App._after = null;
    App.then((app) => { bindShell(app); if (inner) inner(app); });
    return shell(tab, body);
  });

  const TABS = {};
  // ----- overview -----
  TABS.overview = async () => {
    const [biz, posts, rsvps, threads] = await Promise.all([
      App.get('/api/my/business'), App.get('/api/my/listings'), App.get('/api/my/rsvps'), App.get('/api/threads'),
    ]);
    const hi = App.lang === 'hi';
    const b = biz.business;
    const upcoming = rsvps.items.filter((r) => new Date(r.start_at) > new Date());
    const unread = threads.items.reduce((a, x) => a + x.unread, 0);
    let banner = '';
    if (App.user.role !== 'individual') {
      if (!b) banner = `<div class="banner info">${icon('building')}<span class="grow">${hi ? 'अपने व्यापार की प्रोफ़ाइल बनाएं ताकि लोग आपको सदस्य सूची में ढूंढ सकें।' : 'Create your business profile so people can find you in the members directory.'}</span><a class="btn sm" href="#/dashboard/business">${hi ? 'प्रोफ़ाइल बनाएं' : 'Create profile'}</a></div>`;
      else if (b.status === 'pending') banner = `<div class="banner warn">${icon('clock')}<span>${hi ? 'आपकी व्यापार प्रोफ़ाइल एडमिन की मंज़ूरी का इंतज़ार कर रही है।' : 'Your business profile is waiting for approval by the chamber office. You will appear in the directory once approved.'}</span></div>`;
      else if (b.status === 'rejected') banner = `<div class="banner bad">${icon('alert')}<span class="grow">${hi ? 'आपकी प्रोफ़ाइल मंज़ूर नहीं हुई। जानकारी सुधारकर फिर से सेव करें।' : 'Your profile was not approved. Please correct the details and save again, or call the office.'}</span><a class="btn sm" href="#/dashboard/business">${t('Edit')}</a></div>`;
    }
    return `
      <h2>${hi ? 'नमस्ते' : 'Namaste'}, ${esc(App.user.name.split(' ')[0])}</h2>
      <p class="sub">${hi ? 'यहाँ से अपनी प्रोफ़ाइल, पोस्ट, कार्यक्रम और संदेश संभालें।' : 'Manage your profile, posts, events and messages from here.'}</p>
      ${banner}
      <div class="grid g4" style="margin-bottom:2rem">
        <a class="card hover stat ${unread ? 'alert' : ''}" href="#/messages"><b>${unread}</b><span>${hi ? 'नए संदेश' : 'unread messages'}</span></a>
        <a class="card hover stat" href="#/dashboard/posts"><b>${posts.items.filter((p) => p.status === 'approved').length}</b><span>${hi ? 'सक्रिय पोस्ट' : 'live posts'}</span></a>
        <a class="card hover stat" href="#/dashboard/events"><b>${upcoming.length}</b><span>${hi ? 'आने वाले कार्यक्रम' : 'upcoming events'}</span></a>
        <a class="card hover stat" href="${b ? `#/members/${esc(b.slug)}` : '#/dashboard/business'}"><b style="font-size:1.25rem;padding:.55rem 0">${b ? pill(b.status) : '—'}</b><span>${t('Business profile')}</span></a>
      </div>
      <h3>${hi ? 'जल्दी से करें' : 'Quick actions'}</h3>
      <div class="actions-grid" style="margin-top:1rem">
        ${[['#/board/new?type=hiring', 'briefcase', 'Hire staff'], ['#/board/new?type=space', 'key', 'Space for rent'], ['#/board/new?type=requirement', 'cart', 'Post a requirement'],
           ['#/board/new?type=seeking', 'user', 'Looking for work'], ['#/members', 'building', 'Find a business'], ['#/events', 'calendar', 'Upcoming events']]
          .map(([h, ic, l]) => `<a class="card hover action" href="${h}"><div class="ic" style="background:var(--brand-soft);color:var(--brand)">${icon(ic)}</div><div><strong>${t(l)}</strong></div><div class="go">${icon('arrow')}</div></a>`).join('')}
      </div>
      ${threads.items.length ? `<h3 style="margin-top:2.5rem">${hi ? 'हाल के संदेश' : 'Recent messages'}</h3>
        <div class="card" style="margin-top:1rem">${threads.items.slice(0, 4).map((x) => `
          <a href="#/messages/${x.id}" class="row" style="padding:1rem 1.25rem;border-bottom:1px solid var(--line);color:inherit;flex-wrap:nowrap">
            ${App.logo(x.other_name, x.other_avatar, 40, true)}<div style="min-width:0;flex:1"><b>${esc(x.other_name)}</b> ${x.unread ? `<span class="badge">${x.unread}</span>` : ''}<div class="muted small" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(x.last_body || '')}</div></div>
            <span class="muted small">${App.ago(x.updated_at)}</span></a>`).join('')}</div>` : ''}`;
  };

  // ----- business profile editor -----
  TABS.business = async () => {
    const { business: b } = await App.get('/api/my/business');
    const s = App.settings;
    const hi = App.lang === 'hi';
    const v = (k) => esc(b ? b[k] || '' : '');
    let logo = b ? b.logo : '';
    let photos = b ? [...b.photos] : [];
    App.then((app) => {
      const bs = app.querySelector('#bc-stage'); if (bs) App.bindCards(bs);
      const sh = app.querySelector('#bc-share'); if (sh) sh.addEventListener('click', () => App.share(App.profileUrl(b), b.name));
      const form = app.querySelector('#bf');
      const drawLogo = () => { app.querySelector('#logo-prev').innerHTML = App.logo(form.name.value || 'Business', logo, 96); app.querySelector('#logo-rm').classList.toggle('hidden', !logo); };
      const drawPhotos = () => {
        app.querySelector('#photos').innerHTML = photos.map((p, i) => `<div class="thumb"><img src="${esc(p)}" alt=""><button type="button" data-rm="${i}" aria-label="Remove photo">×</button></div>`).join('');
        app.querySelector('#photo-add').classList.toggle('hidden', photos.length >= 6);
      };
      drawLogo(); drawPhotos();
      form.name.addEventListener('input', () => { if (!logo) drawLogo(); });
      app.querySelector('#logo-file').addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { App.toast(hi ? 'अपलोड हो रहा है…' : 'Uploading…'); logo = await App.uploadImage(f, 600); drawLogo(); } catch (x) { App.toast(x.message, 'err'); }
        e.target.value = '';
      });
      app.querySelector('#logo-rm').addEventListener('click', () => { logo = ''; drawLogo(); });
      app.querySelector('#photo-file').addEventListener('change', async (e) => {
        const files = [...e.target.files].slice(0, 6 - photos.length);
        for (const f of files) { try { photos.push(await App.uploadImage(f)); drawPhotos(); } catch (x) { App.toast(x.message, 'err'); } }
        e.target.value = '';
      });
      app.querySelector('#photos').addEventListener('click', (e) => { const b2 = e.target.closest('[data-rm]'); if (b2) { photos.splice(+b2.dataset.rm, 1); drawPhotos(); } });
      App.onSubmit(form, async (d) => {
        const r = await App.put('/api/my/business', { ...d, logo, photos });
        App.user = (await App.get('/api/me')).user;
        App.toast(r.business.status === 'pending' ? (hi ? 'सेव हो गया — मंज़ूरी के बाद दिखेगा' : 'Saved — it will appear in the directory after approval') : (hi ? 'प्रोफ़ाइल सेव हो गई' : 'Profile saved'));
        App.render();
      });
    });
    return `
      <div class="row between"><div><h2>${t('Business profile')}</h2><p class="sub" style="margin:0">${hi ? 'यह जानकारी सदस्य सूची में सबको दिखेगी।' : 'This is what people see in the members directory. Keep it short and clear.'}</p></div>
        ${b ? `<div class="row">${pill(b.status)}<a class="btn ghost sm" href="#/members/${esc(b.slug)}">${icon('eye')} ${hi ? 'देखें' : 'View page'}</a></div>` : ''}</div>
      ${b && b.status === 'pending' ? `<div class="banner warn" style="margin-top:1.25rem">${icon('clock')}<span>${hi ? 'मंज़ूरी बाकी है।' : 'Waiting for approval by the chamber office.'}</span></div>` : ''}
      ${b ? `<div class="card pad bc-dash" style="margin-top:1.5rem">
        <div class="bc-dash-grid">
          <div id="bc-stage" class="bc-stage">${App.frag.wireRow([App.frag.bizCard({ ...b, owner_name: App.user.name })], 1)}</div>
          <div>
            <span class="eyebrow">${hi ? 'आपका डिजिटल कार्ड' : 'Your digital business card'}</span>
            <h3>${hi ? 'हर मुलाक़ात में अपना कार्ड दें' : 'Hand out your card — digitally'}</h3>
            <p class="muted">${hi ? 'कार्ड पलटकर QR दिखाएँ। स्कैन करने वाले को आपकी प्रोफ़ाइल मिलेगी, और वो आपका नंबर सीधे अपने फ़ोन में सेव कर सकता है।' : 'Flip the card and show the QR. Whoever scans it lands on your profile and can save your number straight into their phone.'}</p>
            ${b.status !== 'approved' ? `<p class="small muted">${hi ? 'मंज़ूरी के बाद ही QR दूसरों को आपकी प्रोफ़ाइल दिखाएगा।' : 'The QR will show your profile to others once the office approves it.'}</p>` : ''}
            <div class="row" style="margin-top:1rem">
              <a class="btn" href="/api/businesses/${esc(b.slug)}/vcard" download>${icon('download')} ${hi ? 'संपर्क सेव करें (.vcf)' : 'Save contact (.vcf)'}</a>
              <button class="btn ghost" id="bc-share" type="button">${hi ? 'लिंक शेयर करें' : 'Share link'}</button>
            </div>
            <p class="small muted" style="margin:1rem 0 0">${hi ? 'कार्ड पर जो दिखता है वो नीचे की जानकारी से बनता है — बदलकर सेव करें, कार्ड अपने आप बदल जाएगा।' : 'The card is built from the details below — edit and save, and the card updates.'}</p>
          </div>
        </div>
      </div>` : ''}
      <form id="bf" class="stack" style="margin-top:1.5rem">
        <div class="card pad">
          <h3>${hi ? 'लोगो' : 'Logo'}</h3>
          <div class="uploader"><div id="logo-prev"></div>
            <div class="row"><span class="btn ghost file-btn">${icon('image')} ${hi ? 'लोगो चुनें' : 'Choose logo'}<input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp"></span>
            <button type="button" class="btn danger sm hidden" id="logo-rm">${hi ? 'हटाएँ' : 'Remove'}</button></div>
            <span class="hint muted small" style="flex-basis:100%">${hi ? 'लोगो न हो तो आपके नाम के अक्षर दिखेंगे।' : 'No logo? We show your initials in a neat badge instead.'}</span>
          </div>
        </div>
        <div class="card pad"><h3>${hi ? 'मूल जानकारी' : 'Basic details'}</h3>
          <div class="form-grid" style="margin-top:1rem">
            <div class="field full"><label for="b-name">${hi ? 'व्यापार का नाम' : 'Business name'} *</label><input id="b-name" name="name" required maxlength="120" value="${v('name')}"></div>
            <div class="field"><label for="b-cat">${t('Category')} *</label><select id="b-cat" name="category" required><option value="">${hi ? 'चुनें…' : 'Choose…'}</option>${s.categories.map((c) => `<option ${b && b.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
            <div class="field"><label for="b-city">${t('City')}</label><input id="b-city" name="city" maxlength="80" value="${b ? v('city') : esc(App.user.city || s.city)}"></div>
            <div class="field full"><label for="b-tag">${hi ? 'एक लाइन में परिचय' : 'One-line introduction'}</label><input id="b-tag" name="tagline" maxlength="140" value="${v('tagline')}" placeholder="${hi ? 'जैसे: 1990 से गुणवत्ता वाले पाइप' : 'e.g. Quality HDPE pipes since 1990'}"></div>
            <div class="field full"><label for="b-about">${t('About the business')}</label><textarea id="b-about" name="about" maxlength="3000">${v('about')}</textarea></div>
            <div class="field full"><label for="b-prod">${t('Products & services')}</label><input id="b-prod" name="products" maxlength="1000" value="${v('products')}"><span class="hint">${hi ? 'कॉमा (,) से अलग करें' : 'Separate with commas — e.g. HDPE pipes, PVC pipes, Fittings'}</span></div>
            <div class="field"><label for="b-est">${hi ? 'स्थापना वर्ष' : 'Year established'}</label><input id="b-est" name="established" maxlength="10" inputmode="numeric" value="${v('established')}"></div>
            <div class="field"><label for="b-emp">${t('Team size')}</label><input id="b-emp" name="employees" maxlength="40" value="${v('employees')}" placeholder="e.g. 25"></div>
          </div></div>
        <div class="card pad"><h3>${t('Contact details')}</h3>
          <div class="form-grid" style="margin-top:1rem">
            <div class="field"><label for="b-phone">${t('Phone')}</label><input id="b-phone" name="phone" type="tel" maxlength="20" value="${b ? v('phone') : esc(App.user.phone)}"></div>
            <div class="field"><label for="b-wa">${t('WhatsApp')}</label><input id="b-wa" name="whatsapp" type="tel" maxlength="20" value="${b ? v('whatsapp') : esc(App.user.whatsapp || App.user.phone)}"></div>
            <div class="field"><label for="b-email">${t('Email')}</label><input id="b-email" name="email" type="email" maxlength="150" value="${b ? v('email') : esc(App.user.email)}"></div>
            <div class="field"><label for="b-web">${t('Website')}</label><input id="b-web" name="website" maxlength="200" value="${v('website')}" placeholder="www.example.com"></div>
            <div class="field full"><label for="b-addr">${t('Address')}</label><input id="b-addr" name="address" maxlength="300" value="${v('address')}"></div>
          </div></div>
        <div class="card pad"><h3>${t('Photos')}</h3><p class="muted small">${hi ? 'अपनी फ़ैक्टरी, उत्पाद या दुकान की 6 तक फ़ोटो डालें।' : 'Add up to 6 photos of your factory, products or shop.'}</p>
          <div class="thumbs" id="photos"></div>
          <span class="btn ghost file-btn" id="photo-add" style="margin-top:.75rem">${icon('plus')} ${hi ? 'फ़ोटो जोड़ें' : 'Add photos'}<input type="file" id="photo-file" accept="image/png,image/jpeg,image/webp" multiple></span>
        </div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn lg" type="submit">${icon('check')} ${b ? t('Save changes') : (hi ? 'प्रोफ़ाइल बनाएं' : 'Create profile')}</button></div>
      </form>`;
  };

  // ----- my posts -----
  TABS.posts = async () => {
    const { items } = await App.get('/api/my/listings');
    const hi = App.lang === 'hi';
    return `
      <div class="row between"><div><h2>${t('My posts')}</h2><p class="sub" style="margin:0">${hi ? 'आपकी नौकरी, जगह, ज़रूरत और सेवा की पोस्ट।' : 'Your jobs, space, requirement and service posts.'}</p></div>
        <a class="btn" href="#/board/new">${icon('plus')} ${t('Post an opportunity')}</a></div>
      <div style="margin-top:1.5rem">
      ${items.length ? `<div class="card table-wrap"><table class="data"><thead><tr><th>${t('Title')}</th><th>${hi ? 'स्थिति' : 'Status'}</th><th>${hi ? 'तारीख' : 'Posted'}</th><th></th></tr></thead><tbody>
        ${items.map((l) => `<tr><td><div style="margin-bottom:.3rem">${App.typeTag(l.type)}</div><a href="#/board/${l.id}"><b>${esc(l.title)}</b></a></td><td>${pill(l.status)}</td><td class="muted small">${App.fmtDate(l.created_at)}</td>
          <td><div class="actions"><a class="btn ghost sm" href="#/board/${l.id}">${hi ? 'खोलें' : 'Open'}</a><a class="btn ghost sm" href="#/board/${l.id}/edit">${t('Edit')}</a></div></td></tr>`).join('')}
        </tbody></table></div>` : `<div class="card">${App.empty(hi ? 'अभी कोई पोस्ट नहीं' : 'You have not posted anything yet', hi ? 'नौकरी, जगह या ज़रूरत पोस्ट करें।' : 'Post a job, space for rent or a buying requirement.', `<a class="btn" href="#/board/new">${icon('plus')} ${t('Post an opportunity')}</a>`)}</div>`}
      </div>`;
  };

  // ----- my events -----
  TABS.events = async () => {
    const { items } = await App.get('/api/my/rsvps');
    const hi = App.lang === 'hi';
    const now = new Date();
    const up = items.filter((e) => new Date(e.start_at) >= now).reverse();
    const past = items.filter((e) => new Date(e.start_at) < now);
    const row = (e) => `<a class="card hover" href="#/events/${e.id}" style="padding:1rem 1.15rem;display:flex;gap:1rem;align-items:center">${App.frag.dateBox(e.start_at)}<div><b style="display:block">${esc(e.title)}</b><span class="muted small">${App.fmtTime(e.start_at)} · ${esc(e.venue)}${e.guests ? ` · +${e.guests} ${hi ? 'मेहमान' : 'guests'}` : ''}</span></div></a>`;
    return `
      <h2>${t('My events')}</h2><p class="sub">${hi ? 'जिन कार्यक्रमों के लिए आपने रजिस्टर किया है।' : 'Events you have registered for.'}</p>
      <h3>${t('Upcoming')}</h3>
      <div class="stack" style="margin:1rem 0 2rem">${up.map(row).join('') || `<div class="card">${App.empty(hi ? 'कोई आगामी रजिस्ट्रेशन नहीं' : 'No upcoming registrations', '', `<a class="btn" href="#/events">${t('Upcoming events')}</a>`)}</div>`}</div>
      ${past.length ? `<h3>${t('Past events')}</h3><div class="stack" style="margin-top:1rem;opacity:.8">${past.map(row).join('')}</div>` : ''}`;
  };

  // ----- account -----
  TABS.account = async () => {
    const u = App.user;
    const hi = App.lang === 'hi';
    let avatar = u.avatar || '';
    App.then((app) => {
      const draw = () => { app.querySelector('#av-prev').innerHTML = App.logo(u.name, avatar, 80, true); };
      draw();
      app.querySelector('#av-file').addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { avatar = await App.uploadImage(f, 500); draw(); } catch (x) { App.toast(x.message, 'err'); }
        e.target.value = '';
      });
      App.onSubmit(app.querySelector('#pf'), async (d) => { const r = await App.put('/api/me', { ...d, avatar }); App.user = r.user; App.toast(hi ? 'सेव हो गया' : 'Saved'); App.render(); });
      const pw = app.querySelector('#pw');
      App.onSubmit(pw, async (d) => {
        if (d.password !== d.confirm) throw new Error(hi ? 'दोनों पासवर्ड एक जैसे नहीं हैं' : 'The two new passwords do not match');
        await App.put('/api/me/password', d); pw.reset(); App.toast(hi ? 'पासवर्ड बदल गया' : 'Password changed');
      });
    });
    return `
      <h2>${t('My profile')}</h2><p class="sub">${hi ? 'आपकी व्यक्तिगत जानकारी। नौकरी चाहने वालों के लिए यह जानकारी उनकी पोस्ट के साथ दिखती है।' : 'Your personal details. If you are looking for work, your headline is shown with your posts.'}</p>
      <form id="pf" class="card pad stack">
        <div class="uploader"><div id="av-prev"></div><span class="btn ghost file-btn">${icon('image')} ${hi ? 'फ़ोटो बदलें' : 'Change photo'}<input type="file" id="av-file" accept="image/png,image/jpeg,image/webp"></span></div>
        <div class="form-grid">
          <div class="field"><label for="p-name">${t('Your name')}</label><input id="p-name" name="name" required maxlength="100" value="${esc(u.name)}"></div>
          <div class="field"><label for="p-email">${t('Email')}</label><input id="p-email" value="${esc(u.email)}" disabled></div>
          <div class="field"><label for="p-phone">${t('Mobile number')}</label><input id="p-phone" name="phone" type="tel" maxlength="20" value="${esc(u.phone)}"></div>
          <div class="field"><label for="p-wa">${t('WhatsApp')}</label><input id="p-wa" name="whatsapp" type="tel" maxlength="20" value="${esc(u.whatsapp)}"></div>
          <div class="field"><label for="p-head">${hi ? 'परिचय (एक लाइन)' : 'Headline'}</label><input id="p-head" name="headline" maxlength="120" value="${esc(u.headline)}" placeholder="${hi ? 'जैसे: अकाउंटेंट · 8 साल का अनुभव' : 'e.g. Accountant · 8 years experience'}"></div>
          <div class="field"><label for="p-city">${t('City')}</label><input id="p-city" name="city" maxlength="80" value="${esc(u.city)}"></div>
          <div class="field full"><label for="p-bio">${hi ? 'अपने बारे में' : 'About you'}</label><textarea id="p-bio" name="bio" maxlength="2000">${esc(u.bio)}</textarea></div>
        </div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn" type="submit">${t('Save changes')}</button></div>
      </form>
      <form id="pw" class="card pad stack" style="margin-top:1.5rem"><h3 style="margin:0">${t('Change password')}</h3>
        <div class="form-grid">
          <div class="field full"><label for="pw-cur">${hi ? 'मौजूदा पासवर्ड' : 'Current password'}</label><input id="pw-cur" name="current" type="password" required autocomplete="current-password"></div>
          <div class="field"><label for="pw-new">${hi ? 'नया पासवर्ड' : 'New password'}</label><input id="pw-new" name="password" type="password" required minlength="6" autocomplete="new-password"></div>
          <div class="field"><label for="pw-c">${hi ? 'नया पासवर्ड दोबारा' : 'Repeat new password'}</label><input id="pw-c" name="confirm" type="password" required minlength="6" autocomplete="new-password"></div>
        </div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn" type="submit">${t('Change password')}</button></div>
      </form>`;
  };

  // ---------- MESSAGES ----------
  const inbox = async (threadId) => {
    if (!App.requireLogin()) return '';
    const hi = App.lang === 'hi';
    const { items } = await App.get('/api/threads');
    let convo = '';
    let data = null;
    if (threadId) {
      data = await App.get(`/api/threads/${threadId}`);
      App.refreshUnread();
      const o = data.other;
      convo = `
        <div class="convo-head">
          <a class="btn ghost sm" href="#/messages" aria-label="${t('Back')}">${icon('back')}</a>
          ${App.logo(o.business ? o.business.name : o.name, o.avatar, 44, !o.business)}
          <div class="grow" style="min-width:0"><b style="display:block">${esc(o.name)}</b><span class="muted small">${o.business ? `<a href="#/members/${esc(o.business.slug)}">${esc(o.business.name)}</a>` : esc(o.headline || '')}${data.thread.subject ? ` · ${data.thread.listing_id ? `<a href="#/board/${data.thread.listing_id}">${esc(data.thread.subject)}</a>` : esc(data.thread.subject)}` : ''}</span></div>
          <div class="row">${o.phone ? `<a class="btn ghost sm" href="${App.tel(o.phone)}">${icon('phone')} ${t('Call')}</a>` : ''}${o.whatsapp || o.phone ? `<a class="btn wa sm" href="${App.wa(o.whatsapp || o.phone)}" target="_blank" rel="noopener">${icon('wa')} ${t('WhatsApp')}</a>` : ''}</div>
        </div>
        <div class="convo-body" id="cb">${data.messages.map((m) => `<div class="bubble ${m.sender_id === App.user.id ? 'me' : ''}">${esc(m.body)}<time>${App.fmtShort(m.created_at)}, ${App.fmtTime(m.created_at)}</time></div>`).join('')}</div>
        <form class="composer" id="cf"><label class="sr" for="cf-body">${t('Write a message')}</label><textarea id="cf-body" name="body" required placeholder="${esc(t('Write a message'))}…"></textarea><button class="btn" type="submit">${icon('arrow')} <span>${hi ? 'भेजें' : 'Send'}</span></button></form>`;
      App.then((app) => {
        const cb = app.querySelector('#cb'); cb.scrollTop = cb.scrollHeight;
        const f = app.querySelector('#cf');
        f.body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) f.requestSubmit(); });
        App.onSubmit(f, async (d) => { await App.post(`/api/threads/${threadId}/messages`, { body: d.body }); App.render(); });
        f.body.focus();
      });
    }
    const list = items.map((x) => `
      <a class="item ${String(x.id) === String(threadId) ? 'on' : ''} ${x.unread ? 'unread' : ''}" href="#/messages/${x.id}">
        ${App.logo(x.other_name, x.other_avatar, 44, true)}
        <div class="t"><div class="row between" style="flex-wrap:nowrap;gap:.5rem"><b>${esc(x.other_name)}</b><span class="muted" style="font-size:.75rem;white-space:nowrap">${App.ago(x.updated_at)}</span></div>
          ${x.subject ? `<div class="s">${esc(x.subject)}</div>` : ''}<div class="p">${esc(x.last_body || '')}</div></div>
        ${x.unread ? `<span class="badge">${x.unread}</span>` : ''}
      </a>`).join('');
    return `<div class="wrap section tight">
      <div class="row between" style="margin-bottom:1.25rem"><div><h1 style="font-size:2rem;margin:0">${t('Messages')}</h1><p class="muted" style="margin:0">${hi ? 'सदस्यों और नौकरी चाहने वालों से बातचीत।' : 'Your conversations with members and job seekers.'}</p></div></div>
      <div class="card inbox ${threadId ? 'has-convo' : ''}">
        <div class="list">${list || App.empty(t('No messages yet'), hi ? 'किसी सदस्य की प्रोफ़ाइल या पोस्ट से “संदेश भेजें” दबाएँ।' : 'Press “Send message” on any member profile or post to start a conversation.')}</div>
        <div class="convo">${convo || `<div class="empty" style="margin:auto">${icon('chat')}<h3>${hi ? 'बातचीत चुनें' : 'Choose a conversation'}</h3></div>`}</div>
      </div></div>`;
  };
  App.route('messages', () => inbox(null));
  App.route('messages/:id', ({ params }) => inbox(params.id));
})();
