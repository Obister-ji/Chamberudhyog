// Public pages: home, directory, profiles, events, opportunities, notices, about, auth.
(function () {
  const { t, esc, icon } = App;

  // ---------- shared fragments ----------
  const dateBox = (d) => {
    const x = new Date(d);
    return `<div class="datebox"><div class="m">${x.toLocaleDateString(App.lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short' })}</div><div class="d">${x.getDate()}</div><div class="w">${x.toLocaleDateString(App.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short' })}</div></div>`;
  };
  const eventCover = (e, cls = 'event-cover') => e.cover
    ? `<div class="${cls}"><img src="${esc(e.cover)}" alt="" loading="lazy">${cls === 'event-cover' ? `<span class="cat">${esc(e.category)}</span>` : ''}</div>`
    : `<div class="${cls} gen" style="--g:${App.grad(e.category)}">${cls === 'event-cover' ? `<span class="cat">${esc(e.category)}</span>` : ''}</div>`;
  const eventCard = (e) => `
    <a class="card hover event-card" href="#/events/${e.id}">
      ${eventCover(e)}
      <div class="event-body">${dateBox(e.start_at)}
        <div style="min-width:0">
          <h3>${esc(e.title)}</h3>
          <div class="line">${icon('clock')} ${App.fmtTime(e.start_at)}${e.end_at ? ` – ${App.fmtTime(e.end_at)}` : ''}</div>
          ${e.venue ? `<div class="line">${icon('pin')} ${esc(e.venue)}</div>` : ''}
          ${e.status === 'cancelled' ? '<span class="pill cancelled" style="margin-top:.5rem">Cancelled</span>' : e.my_rsvp ? `<span class="ribbon" style="margin-top:.6rem">${icon('check')} ${t('registered')}</span>` : ''}
        </div>
      </div>
    </a>`;
  const listingCard = (l) => `
    <a class="card hover listing" href="#/board/${l.id}">
      <div style="min-width:0">
        ${App.typeTag(l.type)}
        <h3>${esc(l.title)}</h3>
        <div class="by">${App.logo(l.business_name || l.poster_name, l.business_logo, 26, !l.business_name)}
          <strong>${esc(l.business_name || l.poster_name)}</strong>
          ${l.location ? `<span>· ${esc(l.location)}</span>` : ''}<span>· ${App.ago(l.created_at)}</span></div>
      </div>
      <div class="price">${l.price ? `${esc(l.price)}<small>${esc(t((App.TYPES[l.type] || {}).price || ''))}</small>` : ''}</div>
    </a>`;
  App.frag = { eventCard, listingCard, dateBox, eventCover };

  // ---------- HOME ----------
  // Deliberately simple: what this platform is, why it exists, who it is for.
  // Everything else (members, events, posts, notices) lives on its own page.
  App.route('', () => {
    const s = App.settings;
    const hi = App.lang === 'hi';
    const L = (en, hin) => (hi ? hin : en);
    const city = esc(s.city);

    // Chapter II: three verbs, each one a door into the site
    const steps = [
      ['#/members', 'I', L('Be found', 'पहचान बनाइए'),
        L('Every member gets a profile and a digital business card. Anyone can scan it, save it and call you.', 'हर सदस्य को प्रोफ़ाइल और डिजिटल बिज़नेस कार्ड मिलता है। कोई भी स्कैन करे, सेव करे और सीधे फ़ोन करे।'),
        L('See the members', 'सदस्य देखें'), 'members', L('businesses listed', 'व्यापार जुड़े')],
      ['#/board', 'II', L('Find what you need', 'ज़रूरत पूरी कीजिए'),
        L('Staff, space for rent, suppliers and buyers. Posted by members, seen the same day. Job seekers can write to companies directly.', 'कर्मचारी, किराये की जगह, सप्लायर और खरीदार। सदस्य पोस्ट करते हैं, उसी दिन दिखता है। काम ढूंढने वाले सीधे कंपनी से बात कर सकते हैं।'),
        L('Open opportunities', 'अवसर देखें'), 'openings', L('open right now', 'अभी खुले')],
      ['#/events', 'III', L('Meet in person', 'आमने-सामने मिलिए'),
        L("Monthly meets, workshops and expos. The faces behind the names, in one room.", 'मासिक बैठकें, कार्यशालाएँ और प्रदर्शनियाँ। नामों के पीछे के चेहरे, एक ही कमरे में।'),
        L('Upcoming events', 'आने वाले कार्यक्रम'), 'events', L('chamber events', 'चैंबर कार्यक्रम')],
    ];
    const chap = (no, label) => `<span class="st-eye"><i>${no}</i>${label}</span>`;

    App.then(async (app) => {
      // hero fills exactly the first screen: measure what the header bars take
      const fit = () => {
        const m = app.querySelector('.masthead'); if (!m) { window.removeEventListener('resize', fit); return; }
        document.documentElement.style.setProperty('--hdr', `${Math.round(app.getBoundingClientRect().top + window.scrollY)}px`);
      };
      fit(); window.addEventListener('resize', fit);

      // contact form — works before any data loads
      const form = app.querySelector('#h-contact');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(form); const btn = form.querySelector('button[type=submit]');
        const biz = String(f.get('business') || '').trim();
        const body = { name: f.get('name'), phone: f.get('phone'), email: f.get('email'),
          message: `${biz ? `[${biz}] ` : ''}${f.get('message') || ''}`.trim() };
        btn.disabled = true;
        try {
          await App.post('/api/contact', body);
          form.innerHTML = `<div class="bl-done">${icon('check')}<h3>${L('Thank you. We will call you.', 'धन्यवाद। हम आपको फ़ोन करेंगे।')}</h3><p>${L('The chamber office usually replies within one working day.', 'चैंबर कार्यालय आमतौर पर एक कार्यदिवस में जवाब देता है।')}</p></div>`;
        } catch (err) { App.toast(err.message, 'err'); btn.disabled = false; }
      });

      const settle = (p) => p.then((v) => v, () => null);
      const [stats, events, fresh] = await Promise.all([
        settle(App.get('/api/stats')), settle(App.get('/api/events')), settle(App.get('/api/businesses?sort=new&limit=12')),
      ]);
      if (!document.body.contains(app.querySelector('#h-proof'))) return; // user navigated away

      // numbers (count up once visible)
      const nums = app.querySelectorAll('[data-stat]');
      nums.forEach((el) => { el.dataset.to = stats ? stats[el.dataset.stat] || 0 : 0; });
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const run = (el) => {
        const to = +el.dataset.to; if (still || to < 2) { el.textContent = to; return; }
        const t0 = performance.now(); const d = 1100;
        const step = (tm) => { const k = Math.min(1, (tm - t0) / d); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      };
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { run(x.target); io.unobserve(x.target); } }), { threshold: 0.4 });
        nums.forEach((el) => io.observe(el));
      } else nums.forEach(run);

      // member names strip under the hero (like a "trusted by" row)
      const bz = fresh ? fresh.items : [];
      const strip = app.querySelector('#h-strip');
      if (bz.length) {
        const row = (hid) => `<div class="ms-row"${hid ? ' aria-hidden="true"' : ''}>${bz.map((b) => `<a href="#/members/${b.slug}"${hid ? ' tabindex="-1"' : ''}>${esc(b.name)}</a>`).join('')}</div>`;
        strip.querySelector('.ms-track').innerHTML = row(false) + row(true);
        strip.style.setProperty('--ms', `${Math.max(28, bz.length * 4)}s`);
      } else strip.remove();

      // next event, inside step III
      const nx = events && events.items[0];
      const ne = app.querySelector('#h-next');
      if (nx) ne.innerHTML = `<a href="#/events/${nx.id}"><b>${L('Next', 'अगला')}:</b> ${esc(nx.title)} · ${App.fmtShort(nx.start_at)}</a>`; else ne.remove();

      // proof: newest members as real hanging business cards
      const w = app.querySelector('#h-cards');
      const cols = w.clientWidth >= 1000 ? 3 : w.clientWidth >= 620 ? 2 : 1;
      const pick = bz.slice(0, cols);
      if (pick.length) {
        w.innerHTML = App.frag.wireRow(pick.map((b, c) => App.frag.bizCard(b, { idx: c, col: c, cols })), cols);
        App.bindCards(w);
      } else w.innerHTML = `<p class="muted center">${L('The first members are being approved.', 'पहले सदस्यों को मंज़ूरी दी जा रही है।')}</p>`;
    });

    return `
    <section class="masthead">
      <div class="masthead-grid wrap">
        <span class="mh-eye">${L('Chamber of Small & Micro Industries · Bundelkhand', 'लघु एवं सूक्ष्म उद्योग संघ · बुंदेलखंड')}</span>
        <h1>${hi ? `${city} के उद्योग,<br>एक ही कमरे में।` : `The industries of ${city},<br>in one room.`}</h1>
      </div>
      <div class="wrap masthead-mid">
        <p class="lead">${L('Factories, traders and workers of the city — finding each other, trading with each other, growing together.', 'शहर के कारखाने, व्यापारी और कामगार — एक-दूसरे को ढूंढें, साथ व्यापार करें, साथ बढ़ें।')}</p>
        <div class="row intro-cta">
          ${App.user
            ? `<a class="btn lg" href="#/dashboard">${t('My Dashboard')} ${icon('arrow')}</a><a class="btn ghost lg" href="#/board">${t('Opportunities')}</a>`
            : `<a class="btn lg" href="#/join">${t('Join the chamber')} ${icon('arrow')}</a><a class="btn ghost lg" href="#/members">${L('See the members', 'सदस्य देखें')}</a>`}
        </div>
      </div>
      <img class="masthead-art" src="/img/skyline.svg" alt="" aria-hidden="true">
    </section>

    <div class="mstrip" id="h-strip">
      <span class="ms-k">${L('Members of the chamber', 'चैंबर के सदस्य')}</span>
      <div class="ms-view"><div class="ms-track"></div></div>
    </div>

    <section class="story st-why">
      <div class="wrap narrow-st">
        ${chap('01', L('Why the chamber exists', 'चैंबर क्यों है'))}
        <p class="st-big">${L('A factory needs a supplier. The supplier is two streets away. <span>Neither knows the other exists.</span>', 'एक कारखाने को सप्लायर चाहिए। सप्लायर दो गली दूर है। <span>दोनों एक-दूसरे को जानते ही नहीं।</span>')}</p>
        <p class="st-sub">${L(`For years the industry of ${city} has worked side by side, but apart. The chamber puts every business, every opening and every meeting in one place, so the city can do business with itself first.`, `सालों से ${city} के उद्योग साथ-साथ, पर अलग-अलग काम करते रहे। चैंबर हर व्यापार, हर अवसर और हर बैठक को एक जगह लाता है — ताकि शहर पहले अपने आप से व्यापार करे।`)}</p>
      </div>
    </section>

    <section class="story st-how">
      <div class="wrap">
        <header class="st-head">
          ${chap('02', L('How it works', 'कैसे काम करता है'))}
          <h2>${L('Three things the chamber does for you.', 'चैंबर आपके लिए तीन काम करता है।')}</h2>
        </header>
        <ol class="steps">
          ${steps.map(([href, no, title, text, cta, key, unit], i) => `
          <li class="step">
            <span class="sp-no">${no}</span>
            <h3>${title}</h3>
            <p>${text}</p>
            <div class="sp-stat"><b data-stat="${key}">0</b><span>${unit}</span></div>
            ${i === 2 ? '<div class="sp-next" id="h-next"></div>' : ''}
            <a class="sp-go" href="${href}">${cta} ${icon('arrow')}</a>
          </li>`).join('')}
        </ol>
      </div>
    </section>

    <section class="story st-proof" id="h-proof">
      <div class="wrap">
        <header class="st-head center">
          ${chap('03', L('Already here', 'पहले से यहाँ'))}
          <h2>${L('Your neighbours have already joined.', 'आपके पड़ोसी पहले से जुड़ चुके हैं।')}</h2>
          <p class="st-note">${L('Every member gets a card like these. Tap one to turn it over and scan the code.', 'हर सदस्य को ऐसा ही कार्ड मिलता है। पलटने के लिए छुएँ और कोड स्कैन करें।')}</p>
        </header>
        <div id="h-cards" class="st-cards"><div class="sk" style="height:300px"></div></div>
        <p class="center"><a class="btn ghost lg" href="#/members">${L('Meet all the members', 'सभी सदस्यों से मिलें')} ${icon('arrow')}</a></p>
      </div>
    </section>

    <section class="story st-belong" id="contact">
      <div class="wrap bl-grid">
        <div class="bl-l">
          ${chap('04', L('Get in touch', 'संपर्क करें'))}
          <h2>${L('Your industry<br>belongs here.', 'आपका उद्योग<br>यहाँ होना चाहिए।')}</h2>
          <p>${L('Tell us a little about your business. Someone from the chamber office will call you, answer your questions and help you join.', 'अपने व्यापार के बारे में थोड़ा बताइए। चैंबर कार्यालय से कोई आपको फ़ोन करेगा, सवालों के जवाब देगा और जुड़ने में मदद करेगा।')}</p>
          <ul class="bl-office">
            ${s.phone ? `<li>${icon('phone')}<a href="${App.tel(s.phone)}">${esc(s.phone)}</a></li>` : ''}
            ${s.email ? `<li>${icon('mail')}<a href="mailto:${esc(s.email)}">${esc(s.email)}</a></li>` : ''}
            ${s.address ? `<li>${icon('pin')}<span>${esc(s.address)}</span></li>` : ''}
          </ul>
          ${App.user ? '' : `<p class="bl-or">${L('Ready already?', 'पहले से तैयार हैं?')} <a href="#/join">${L('Join online in five minutes', 'पाँच मिनट में ऑनलाइन जुड़ें')} ${icon('arrow')}</a></p>`}
        </div>
        <form class="bl-form" id="h-contact" novalidate>
          <div class="bl-row">
            <div class="field"><label for="bl-name">${L('Your name', 'आपका नाम')}</label><input id="bl-name" name="name" type="text" required maxlength="100" autocomplete="name" value="${App.user ? esc(App.user.name) : ''}"></div>
            <div class="field"><label for="bl-phone">${L('Phone', 'फ़ोन')}</label><input id="bl-phone" name="phone" type="tel" maxlength="20" autocomplete="tel" inputmode="tel" value="${App.user && App.user.phone ? esc(App.user.phone) : ''}"></div>
          </div>
          <div class="field"><label for="bl-biz">${L('Business or industry', 'व्यापार या उद्योग')}</label><input id="bl-biz" name="business" type="text" maxlength="120" placeholder="${L('e.g. Rice mill, Bijauli', 'जैसे: राइस मिल, बिजौली')}"></div>
          <div class="field"><label for="bl-email">${L('Email (optional)', 'ईमेल (वैकल्पिक)')}</label><input id="bl-email" name="email" type="email" maxlength="150" autocomplete="email" value="${App.user && App.user.email ? esc(App.user.email) : ''}"></div>
          <div class="field"><label for="bl-msg">${L('How can we help?', 'हम कैसे मदद करें?')}</label><textarea id="bl-msg" name="message" rows="4" required maxlength="2800" placeholder="${L('I want to become a member / I am looking for…', 'मैं सदस्य बनना चाहता हूँ / मुझे चाहिए…')}"></textarea></div>
          <button class="btn lg" type="submit">${L('Send to the chamber office', 'चैंबर कार्यालय को भेजें')} ${icon('arrow')}</button>
        </form>
      </div>
    </section>`;
  });
  // ---------- DIGITAL BUSINESS CARD (shared: members wall, profile page, dashboard) ----------
  const PASTELS = [['#f6cfe6', '#8a3a7a'], ['#f6d58f', '#8a5a10'], ['#d9d3f1', '#8a241c'], ['#cdeadf', '#1f6b53'], ['#cfe0f5', '#24508a'], ['#f8d6c4', '#9a4a25']];
  const pastel = (s) => { let h = 7; for (const c of String(s)) h = (h * 33 + c.charCodeAt(0)) >>> 0; return PASTELS[h % PASTELS.length]; };
  const TILT = [-2.4, 1.6, -1.2, 2.2];
  const DROP = [6, 52, 24, 64];
  const profileUrl = (b) => `${location.origin}/#/members/${b.slug}`;

  // b needs: name, slug, category, city, logo, tagline, phone, whatsapp, email, address, website, owner_name, established, featured
  const bizCard = (b, { idx = null, col = 0, cols = 1 } = {}) => {
    const hi = App.lang === 'hi';
    const [bg, fg] = pastel(b.name);
    const drop = cols === 1 ? 6 : DROP[col % 4];
    const rot = cols === 1 ? -1.5 : TILT[col % 4];
    const tt = (col + 0.5) / cols;
    const py = (3 + 8 * tt * (1 - tt)) * 4.8; // pin height on the sagging wire
    const n = idx == null ? 0 : idx;
    const num = idx == null ? '' : String(idx + 1).padStart(2, '0');
    let qr = ''; try { qr = QR.svg(profileUrl(b), { quiet: 1 }); } catch { /* link too long for the tiny encoder */ }
    const viewLabel = hi ? 'प्रोफ़ाइल देखें' : 'View profile';
    const row = (ic, html) => `<li>${icon(ic)}<span>${html}</span></li>`;
    const web = String(b.website || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
    return `
    <div class="hang" style="--rot:${rot}deg;--ct:${56 + drop}px;--py:${py.toFixed(1)}px;--dur:${(4.6 + (n % 5) * 0.7).toFixed(1)}s;--dly:-${((n * 0.9) % 6).toFixed(1)}s;--in:${Math.min(col * 90 + Math.floor(n / cols) * 40, 700)}ms">
      <span class="pin" style="top:${py.toFixed(1)}px"></span>
      <div class="swing">
        <span class="hline"></span><span class="clip"></span>
        <div class="pcard" tabindex="0" role="group" aria-roledescription="${hi ? 'पलटने वाला कार्ड' : 'flip card'}" aria-label="${esc(b.name)}">
          <div class="pc-inner">
            <div class="pc-face pc-front">
              <div class="pc-top"><span>${esc(b.category)}</span><span>${num ? '#' + num : ''}</span></div>
              <div class="pc-photo" style="background:${b.logo ? '#eee' : bg};color:${fg}">${b.logo ? `<img src="${esc(b.logo)}" alt="" loading="lazy">` : `<span>${esc(App.initials(b.name))}</span>`}${b.featured ? `<i class="pc-star" title="Featured">${icon('star')}</i>` : ''}</div>
              <h3>${esc(b.name)}</h3>
              <div class="pc-role">${esc(b.owner_name || b.city || '')}</div>
              <div class="pc-foot"><span>${viewLabel}</span><a class="pc-go" href="#/members/${esc(b.slug)}" aria-label="${viewLabel}: ${esc(b.name)}">${icon('arrow')}</a></div>
            </div>
            <div class="pc-face pc-back" inert aria-hidden="true">
              <div class="pc-top"><span>${hi ? 'बिज़नेस कार्ड' : 'BUSINESS CARD'}${num ? ' / ' + num : ''}</span><span>↺</span></div>
              <div class="pb-head">${App.logo(b.name, b.logo, 40)}<div><b>${esc(b.name)}</b><span>${esc(b.category)}</span></div></div>
              <div class="pb-person"><b>${esc(b.owner_name || '')}</b>${b.established ? `<span>${hi ? 'स्थापना' : 'Est.'} ${esc(b.established)}</span>` : ''}</div>
              ${b.tagline ? `<p class="pb-tag">${esc(b.tagline)}</p>` : ''}
              <ul class="pb-contact">
                ${b.phone ? row('phone', `<a href="${App.tel(b.phone)}">${esc(b.phone)}</a>`) : ''}
                ${b.email ? row('mail', `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>`) : ''}
                ${b.address || b.city ? row('pin', esc(b.address || b.city)) : ''}
                ${web ? row('globe', `<a href="${esc(b.website)}" target="_blank" rel="noopener nofollow">${esc(web)}</a>`) : ''}
              </ul>
              <div class="pb-foot">
                <div class="pb-btns">
                  ${b.whatsapp ? `<a class="wa" href="${App.wa(b.whatsapp)}" target="_blank" rel="noopener" aria-label="${esc(t('WhatsApp'))} ${esc(b.name)}" title="${esc(t('WhatsApp'))}">${icon('wa')}</a>` : ''}
                  <a href="/api/businesses/${esc(b.slug)}/vcard" download aria-label="${hi ? 'संपर्क सेव करें' : 'Save contact'}" title="${hi ? 'संपर्क सेव करें' : 'Save contact'}">${icon('download')}</a>
                  <a class="go" href="#/members/${esc(b.slug)}" aria-label="${viewLabel}: ${esc(b.name)}" title="${viewLabel}">${icon('arrow')}</a>
                </div>
                ${qr ? `<div class="pb-qr">${qr}<small>${hi ? 'स्कैन करें' : 'SCAN'}</small></div>` : ''}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>`;
  };
  // one string of cards on a sagging wire
  const wireRow = (cards, cols) => `<div class="wire" style="--cols:${cols}">
    <svg class="wire-line" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 3 Q50 7 100 3" fill="none" vector-effect="non-scaling-stroke"/></svg>${cards.join('')}</div>`;

  // flip / shimmer / keyboard behaviour for every card inside `root`
  const bindCards = (root) => {
    const setFlip = (card, on) => {
      card.classList.toggle('flipped', on);
      const f = card.querySelector('.pc-front'); const bk = card.querySelector('.pc-back');
      f.inert = on; f.setAttribute('aria-hidden', on); bk.inert = !on; bk.setAttribute('aria-hidden', !on);
    };
    root.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return;
      const card = e.target.closest('.pcard'); if (!card) return;
      const on = !card.classList.contains('flipped');
      if (on) root.querySelectorAll('.pcard.flipped').forEach((c) => setFlip(c, false));
      setFlip(card, on);
    });
    root.addEventListener('keydown', (e) => {
      const card = e.target.closest && e.target.closest('.pcard');
      if (!card || e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); }
      if (e.key === 'Escape') setFlip(card, false);
    });
    root.addEventListener('mousemove', (e) => {
      const card = e.target.closest && e.target.closest('.pcard'); if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--sx', `${Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100))}%`);
    });
  };
  App.share = async (url, title) => {
    try { if (navigator.share) { await navigator.share({ title, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); App.toast(App.lang === 'hi' ? 'लिंक कॉपी हो गया' : 'Link copied'); }
    catch { try { window.prompt(App.lang === 'hi' ? 'लिंक कॉपी करें:' : 'Copy this link:', url); } catch { App.toast(url); } }
  };
  App.frag.bizCard = bizCard; App.frag.wireRow = wireRow; App.bindCards = bindCards; App.profileUrl = profileUrl;

  // ---------- MEMBERS DIRECTORY (wall of hanging business cards) ----------
  App.route('members', async ({ query }) => {
    const meta = await App.get('/api/businesses?limit=1');
    const hi = App.lang === 'hi';
    const state = { q: query.q || '', category: query.category || '', city: query.city || '' };
    const total = meta.categories.reduce((a, c) => a + c.n, 0);

    App.then((app) => {
      const stage = app.querySelector('#stage'); const countEl = app.querySelector('#pcount'); const labelEl = app.querySelector('#plabel');
      const getCols = () => { const w = app.clientWidth || innerWidth; return w >= 1100 ? 4 : w >= 780 ? 3 : w >= 520 ? 2 : 1; };
      let items = []; let cols = getCols(); let seq = 0; let timer;

      const draw = () => {
        cols = getCols();
        if (!items.length) { stage.innerHTML = `<div class="wrap">${App.empty(hi ? 'कोई व्यापार नहीं मिला' : 'No businesses found', hi ? 'कोई दूसरा शब्द आज़माएँ या फ़िल्टर हटाएँ।' : 'Try another word, or clear the filters.', `<button class="btn ghost" id="mclear2">${hi ? 'फ़िल्टर हटाएँ' : 'Clear filters'}</button>`)}</div>`; const c2 = stage.querySelector('#mclear2'); if (c2) c2.addEventListener('click', reset); return; }
        let html = '';
        for (let i = 0; i < items.length; i += cols) {
          html += `<div class="wrap">${wireRow(items.slice(i, i + cols).map((b, c) => bizCard(b, { idx: i + c, col: c, cols })), cols)}</div>`;
        }
        stage.innerHTML = html;
      };
      const load = async () => {
        const my = ++seq;
        const qs = new URLSearchParams(); Object.entries(state).forEach(([k, v]) => { if (v) qs.set(k, v); });
        stage.classList.add('busy');
        let data; try { data = await App.get('/api/businesses?' + qs); } catch (e) { App.toast(e.message, 'err'); stage.classList.remove('busy'); return; }
        if (my !== seq) return;
        stage.classList.remove('busy');
        items = data.items; draw();
        const filtered = !!(state.q || state.category || state.city);
        countEl.textContent = items.length;
        labelEl.textContent = filtered ? (hi ? 'मेल खाते व्यापार' : items.length === 1 ? 'MATCHING BUSINESS' : 'MATCHING BUSINESSES') : (hi ? 'व्यापार, एक चैंबर' : 'BUSINESSES, ONE CHAMBER');
        app.querySelectorAll('.mchip').forEach((c) => c.classList.toggle('on', c.dataset.cat === state.category));
        app.querySelector('#mclear').classList.toggle('hidden', !filtered);
        history.replaceState(null, '', `#/members${qs.toString() ? '?' + qs : ''}`);
      };
      const reset = () => { state.q = ''; state.category = ''; state.city = ''; app.querySelector('#mq').value = ''; app.querySelector('#mcity').value = ''; load(); };

      bindCards(stage);
      app.querySelector('#mq').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value.trim(); load(); }, 250); });
      app.querySelector('#msearch').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(timer); state.q = app.querySelector('#mq').value.trim(); load(); });
      app.querySelector('#mcity').addEventListener('change', (e) => { state.city = e.target.value; load(); });
      app.querySelector('#mchips').addEventListener('click', (e) => { const c = e.target.closest('.mchip'); if (!c) return; state.category = c.dataset.cat; load(); });
      app.querySelector('#mclear').addEventListener('click', reset);
      let rt; const onResize = () => {
        if (!document.body.contains(stage)) { window.removeEventListener('resize', onResize); return; }
        clearTimeout(rt); rt = setTimeout(() => { if (getCols() !== cols && items.length) draw(); }, 150);
      };
      window.addEventListener('resize', onResize);
      load();
    });

    return `
    <div class="people">
      <section class="wrap ph">
        <div>
          <span class="ph-eye">${hi ? 'सदस्य · उद्योग और व्यापार' : 'MEMBERS · THE BUSINESSES'}</span>
          <h1>${hi ? 'उन उद्योगों से मिलिए' : 'Meet the businesses'}<br><em>${hi ? 'जो शहर को चलाते हैं।' : 'behind the city.'}</em></h1>
        </div>
        <div class="ph-r">
          <p>${hi ? 'हर सदस्य का अपना डिजिटल बिज़नेस कार्ड — पलटें, QR स्कैन करें, संपर्क सेव करें।' : 'Every member has a digital business card — flip it, scan the QR, save the contact.'}</p>
          <span class="ph-count"><i></i><b id="pcount">${total}</b> <span id="plabel">${hi ? 'व्यापार, एक चैंबर' : 'BUSINESSES, ONE CHAMBER'}</span></span>
        </div>
      </section>
      <div class="pbar"><div class="wrap">
        <form id="msearch" class="mfind" role="search">
          <label class="msearch">${icon('search')}<input id="mq" type="search" value="${esc(state.q)}" placeholder="${esc(t('Search businesses, products or services'))}" aria-label="${esc(t('Search'))}" autocomplete="off"></label>
          <label class="mselect"><span class="sr">${t('City')}</span><select id="mcity"><option value="">${t('All cities')}</option>${meta.cities.map((c) => `<option ${c === state.city ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
          <button id="mclear" class="link-btn hidden" type="button">${hi ? 'फ़िल्टर हटाएँ' : 'Clear filters'}</button>
        </form>
        <div class="mchips" id="mchips" role="group" aria-label="${esc(t('Category'))}">
          <button type="button" class="mchip ${state.category ? '' : 'on'}" data-cat="">${t('All')} <span>${total}</span></button>
          ${meta.categories.map((c) => `<button type="button" class="mchip ${state.category === c.category ? 'on' : ''}" data-cat="${esc(c.category)}">${esc(c.category)} <span>${c.n}</span></button>`).join('')}
        </div>
      </div></div>
      <div id="stage" class="stage" aria-live="polite"></div>
      <div class="wrap pfoot"><span>${hi ? 'व्यापारों से ही शहर बनता है।' : 'THE BUSINESSES MAKE THE CITY.'}</span><span class="pfoot-hint"><span class="hover-only">${hi ? 'चमक देखने के लिए ऊपर लाएँ · ' : 'HOVER TO SHIMMER · '}</span>${hi ? 'पलटने के लिए क्लिक / टैप करें' : 'CLICK / TAP TO FLIP'}</span></div>
    </div>`;
  });

  // ---------- BUSINESS PROFILE ----------
  App.route('members/:slug', async ({ params }) => {
    const { business: b } = await App.get(`/api/businesses/${encodeURIComponent(params.slug)}`);
    const products = String(b.products || '').split(',').map((x) => x.trim()).filter(Boolean);
    const mine = App.user && App.user.id === b.user_id;
    App.then((app) => {
      app.querySelectorAll('.gallery img').forEach((img) => img.addEventListener('click', () => {
        App.modal({ title: b.name, body: `<div class="lightbox"><img src="${esc(img.src)}" alt=""></div>` });
      }));
      const m = app.querySelector('#msg-btn');
      if (m) m.addEventListener('click', () => App.messageModal({ business_slug: b.slug, to: b.name }));
      const bs = app.querySelector('#bc-stage'); if (bs) bindCards(bs);
      const sh = app.querySelector('#bc-share'); if (sh) sh.addEventListener('click', () => App.share(profileUrl(b), b.name));
    });
    const hi = App.lang === 'hi';
    return `
    <section class="profile-hero"><div class="wrap">
      ${App.logo(b.name, b.logo, 120)}
      <div class="grow" style="min-width:260px">
        <a href="#/members" style="color:#cfdbea;font-size:.9rem">← ${t('Members directory')}</a>
        <h1 style="margin-top:.4rem">${esc(b.name)}</h1>
        ${b.tagline ? `<p class="tl">${esc(b.tagline)}</p>` : ''}
        <div class="chips"><span class="chip">${esc(b.category)}</span>${b.city ? `<span class="chip">${icon('pin')} ${esc(b.city)}</span>` : ''}${b.established ? `<span class="chip">${t('Established')} ${esc(b.established)}</span>` : ''}</div>
      </div>
    </div></section>
    ${b.status !== 'approved' ? `<div class="wrap" style="margin-top:1.5rem"><div class="banner warn">${icon('alert')}<span>${hi ? 'यह प्रोफ़ाइल अभी एडमिन की मंज़ूरी का इंतज़ार कर रही है। मंज़ूरी के बाद सभी को दिखेगी।' : 'This profile is waiting for approval by the chamber office. It will be visible to everyone once approved.'}</span></div></div>` : ''}
    <div class="wrap section tight"><div class="two-col">
      <div class="stack">
        <div class="card pad contact-bar">
          ${b.phone ? `<a class="btn lg" href="${App.tel(b.phone)}">${icon('phone')} ${t('Call')}</a>` : ''}
          ${b.whatsapp ? `<a class="btn wa lg" href="${App.wa(b.whatsapp, `Namaste, I found ${b.name} on the ${App.settings.chamber_name} website.`)}" target="_blank" rel="noopener">${icon('wa')} ${t('WhatsApp')}</a>` : ''}
          ${mine ? `<a class="btn ghost lg" href="#/dashboard/business">${icon('settings')} ${hi ? 'प्रोफ़ाइल बदलें' : 'Edit my profile'}</a>` : `<button class="btn ghost lg" id="msg-btn">${icon('chat')} ${t('Send message')}</button>`}
        </div>
        ${b.about ? `<div class="card pad"><h3>${t('About the business')}</h3><div class="prose">${esc(b.about)}</div></div>` : ''}
        ${products.length ? `<div class="card pad"><h3>${t('Products & services')}</h3><div class="chips">${products.map((p) => `<span class="chip" style="font-size:.92rem;padding:.45rem .9rem">${esc(p)}</span>`).join('')}</div></div>` : ''}
        ${b.photos && b.photos.length ? `<div class="card pad"><h3>${t('Photos')}</h3><div class="gallery">${b.photos.map((p) => `<img src="${esc(p)}" alt="" loading="lazy">`).join('')}</div></div>` : ''}
        ${b.listings.length ? `<div><h3 style="margin:1rem 0">${t('Open posts by this business')}</h3><div class="stack">${b.listings.map((l) => listingCard({ ...l, business_name: b.name, business_logo: b.logo })).join('')}</div></div>` : ''}
      </div>
      <aside class="stack bc-side">
        <div class="bc-box">
          <div id="bc-stage" class="bc-stage">${wireRow([bizCard(b)], 1)}</div>
          <p class="bc-hint">${hi ? 'कार्ड पलटने के लिए क्लिक करें · QR स्कैन करें' : 'Click the card to flip · scan the QR'}</p>
          <div class="bc-actions">
            <a class="btn" href="/api/businesses/${esc(b.slug)}/vcard" download>${icon('download')} ${hi ? 'संपर्क सेव करें' : 'Save contact'}</a>
            <button class="btn ghost" id="bc-share" type="button">${hi ? 'लिंक शेयर करें' : 'Share link'}</button>
          </div>
        </div>
      <div class="card pad">
        <h3>${t('Contact details')}</h3>
        <div class="info-list">
          <div>${icon('user')}<div><small>${hi ? 'संपर्क व्यक्ति' : 'Contact person'}</small><span>${esc(b.owner_name)}</span></div></div>
          ${b.phone ? `<div>${icon('phone')}<div><small>${t('Phone')}</small><a href="${App.tel(b.phone)}">${esc(b.phone)}</a></div></div>` : ''}
          ${b.email ? `<div>${icon('mail')}<div><small>${t('Email')}</small><a href="mailto:${esc(b.email)}">${esc(b.email)}</a></div></div>` : ''}
          ${b.website ? `<div>${icon('globe')}<div><small>${t('Website')}</small><a href="${esc(b.website)}" target="_blank" rel="noopener nofollow">${esc(b.website.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></div></div>` : ''}
          ${b.address ? `<div>${icon('pin')}<div><small>${t('Address')}</small><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.address)}" target="_blank" rel="noopener">${esc(b.address)}</a></div></div>` : ''}
          ${b.employees ? `<div>${icon('users')}<div><small>${t('Team size')}</small><span>${esc(b.employees)}</span></div></div>` : ''}
          <div>${icon('shield')}<div><small>${t('Member since')}</small><span>${App.fmtDate(b.created_at)}</span></div></div>
        </div>
      </div>
      </aside>
    </div></div>`;
  });

  // message composer used from profiles and listings
  App.messageModal = ({ business_slug, listing_id, to, subject = '' }) => {
    if (!App.requireLogin()) return;
    const hi = App.lang === 'hi';
    const m = App.modal({
      title: `${t('Send message')} — ${to}`,
      body: `<form id="mm" class="stack">
        <div class="field"><label for="mm-body">${t('Write a message')}</label>
          <textarea id="mm-body" name="body" required placeholder="${hi ? 'नमस्ते, मैं…' : 'Namaste, I would like to know…'}"></textarea>
          <span class="hint">${hi ? 'जवाब आपके “संदेश” में आएगा।' : 'Their reply will appear in your Messages.'}</span></div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-close>${t('Cancel')}</button><button class="btn" type="submit">${icon('chat')} ${t('Send message')}</button></div>
      </form>`,
    });
    App.onSubmit(m.querySelector('#mm'), async (d) => {
      const r = await App.post('/api/threads', { business_slug, listing_id, subject, body: d.body });
      m.close();
      App.toast(hi ? 'संदेश भेज दिया गया' : 'Message sent');
      location.hash = `#/messages/${r.thread_id}`;
    });
  };

  // ---------- EVENTS ----------
  // ---------- editorial page head (events, board, notices) ----------
  const edHead = (eyebrow, title, lead, side = '') => `
    <header class="ed-head"><div class="wrap ed-head-in">
      <div class="ed-head-l">
        <span class="mh-eye">${eyebrow}</span>
        <h1>${title}</h1>
        ${lead ? `<p>${lead}</p>` : ''}
      </div>
      ${side ? `<div class="ed-head-r">${side}</div>` : ''}
    </div></header>`;
  const loc = () => (App.lang === 'hi' ? 'hi-IN' : 'en-IN');

  App.route('events', async ({ query }) => {
    const past = query.when === 'past';
    const { items } = await App.get(`/api/events${past ? '?when=past' : ''}`);
    const hi = App.lang === 'hi';
    const L = (en, h) => (hi ? h : en);
    const d = (x, o) => new Date(x).toLocaleDateString(loc(), o);
    const seats = (e) => (e.capacity ? Math.max(0, e.capacity - (e.rsvp_count || 0)) : null);
    const status = (e) => (e.status === 'cancelled' ? `<span class="pill cancelled">${L('Cancelled', 'रद्द')}</span>` : e.my_rsvp ? `<span class="ribbon">${icon('check')} ${t('registered')}</span>` : '');

    const feat = !past && items[0];
    const rest = feat ? items.slice(1) : items;
    const featured = feat ? `
      <a class="ev-feat" href="#/events/${feat.id}">
        <div class="ev-feat-date">
          <span>${d(feat.start_at, { month: 'long' })}</span>
          <b>${new Date(feat.start_at).getDate()}</b>
          <span>${d(feat.start_at, { weekday: 'long' })}</span>
        </div>
        <div class="ev-feat-body">
          <span class="ev-k">${L('Next in the chamber', 'चैंबर में अगला')} · ${esc(feat.category)}</span>
          <h2>${esc(feat.title)}</h2>
          ${feat.description ? `<p class="ev-desc">${esc(String(feat.description).slice(0, 180))}${String(feat.description).length > 180 ? '…' : ''}</p>` : ''}
          <ul class="ev-meta">
            <li>${icon('clock')} ${App.fmtTime(feat.start_at)}${feat.end_at ? ` – ${App.fmtTime(feat.end_at)}` : ''}</li>
            ${feat.venue ? `<li>${icon('pin')} ${esc(feat.venue)}</li>` : ''}
            ${feat.fee ? `<li>${icon('rupee')} ${esc(feat.fee)}</li>` : ''}
          </ul>
          <div class="ev-feat-foot">
            <span class="ev-going"><b>${feat.rsvp_count || 0}</b> ${L('going', 'आ रहे हैं')}${seats(feat) != null ? ` · <b>${seats(feat)}</b> ${L('seats left', 'सीटें बाकी')}` : ''}</span>
            ${status(feat) || `<span class="btn">${L('Reserve a seat', 'सीट बुक करें')} ${icon('arrow')}</span>`}
          </div>
        </div>
        <div class="ev-feat-art${feat.cover ? '' : ' gen'}" style="--g:${App.grad(feat.category)}">${feat.cover ? `<img src="${esc(feat.cover)}" alt="" loading="lazy">` : ''}<span class="ev-art-k">${esc(feat.category)}</span></div>
      </a>` : '';

    // the rest, grouped by month like a printed programme
    const groups = [];
    rest.forEach((e) => { const k = d(e.start_at, { month: 'long', year: 'numeric' }); const g = groups.find((x) => x.k === k); if (g) g.items.push(e); else groups.push({ k, items: [e] }); });
    const row = (e) => `
      <a class="ev-row${e.status === 'cancelled' ? ' off' : ''}" href="#/events/${e.id}">
        <span class="ev-d"><b>${new Date(e.start_at).getDate()}</b><small>${d(e.start_at, { weekday: 'short' })}</small></span>
        <span class="ev-cat">${esc(e.category)}</span>
        <span class="ev-t"><strong>${esc(e.title)}</strong><small>${App.fmtTime(e.start_at)}${e.venue ? ` · ${esc(e.venue)}` : ''}</small></span>
        <span class="ev-s">${status(e) || (past ? `${e.rsvp_count || 0} ${L('attended', 'शामिल')}` : `${e.rsvp_count || 0} ${L('going', 'आ रहे')}`)}</span>
        <span class="ev-go">${icon('arrow')}</span>
      </a>`;
    const list = groups.map((g) => `<section class="ev-month"><h3>${esc(g.k)}</h3>${g.items.map(row).join('')}</section>`).join('');

    const tabs = `<nav class="ed-tabs" aria-label="${L('Show', 'दिखाएँ')}">
      <a href="#/events" class="${!past ? 'on' : ''}">${t('Upcoming')}</a>
      <a href="#/events?when=past" class="${past ? 'on' : ''}">${t('Past events')}</a></nav>`;

    return `
    ${edHead(L('Events', 'कार्यक्रम'), L('Where the chamber<br>meets in person.', 'जहाँ चैंबर<br>आमने-सामने मिलता है।'),
      L("Monthly members' meets, workshops and expos. Reserve a seat in one click.", 'मासिक बैठकें, कार्यशालाएँ और प्रदर्शनियाँ। एक क्लिक में सीट बुक करें।'), tabs)}
    <div class="wrap ed-body">
      ${items.length ? `${featured}${rest.length ? `<div class="ev-list">${feat ? `<h2 class="ed-sub">${L('Also coming up', 'आगे और भी')}</h2>` : ''}${list}</div>` : ''}`
        : App.empty(past ? L('No past events', 'कोई पिछला कार्यक्रम नहीं') : L('No upcoming events right now', 'अभी कोई आगामी कार्यक्रम नहीं'), L('New events are announced on this page and on the notice board.', 'नए कार्यक्रम इसी पेज और सूचना बोर्ड पर घोषित होते हैं।'))}
    </div>`;
  });

  App.route('events/:id', async ({ params }) => {
    const { event: e } = await App.get(`/api/events/${params.id}`);
    const hi = App.lang === 'hi';
    const over = new Date(e.end_at || e.start_at) < new Date();
    const left = e.capacity > 0 ? Math.max(0, e.capacity - e.rsvp_count) : null;
    const gcal = (() => {
      const f = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const end = e.end_at || new Date(new Date(e.start_at).getTime() + 7200000).toISOString();
      return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${f(e.start_at)}/${f(end)}&location=${encodeURIComponent(e.venue || '')}&details=${encodeURIComponent((e.description || '').slice(0, 500))}`;
    })();
    let box;
    if (e.status === 'cancelled') box = `<div class="banner bad">${icon('alert')}<span>${hi ? 'यह कार्यक्रम रद्द कर दिया गया है।' : 'This event has been cancelled.'}</span></div>`;
    else if (over) box = `<p class="muted">${hi ? 'यह कार्यक्रम समाप्त हो चुका है।' : 'This event is over.'}</p>`;
    else if (!App.user) box = `<a class="btn lg block" href="#/login" onclick="sessionStorage.setItem('after_login', location.hash)">${t('Log in to register')}</a>
      <p class="small muted center" style="margin:.75rem 0 0">${hi ? 'खाता नहीं है?' : 'No account?'} <a href="#/join" onclick="sessionStorage.setItem('after_login', location.hash)">${t('Join')}</a></p>`;
    else if (e.my_rsvp) box = `<div class="ribbon" style="width:100%;justify-content:center;padding:.8rem">${icon('checkc')} ${t('You are registered')}${e.my_rsvp.guests ? ` (+${e.my_rsvp.guests})` : ''}</div>
      <a class="btn ghost block" style="margin-top:.75rem" href="${gcal}" target="_blank" rel="noopener">${icon('calendar')} ${t('Add to Google Calendar')}</a>
      <button class="link-btn" id="cancel-rsvp" style="margin-top:1rem;color:var(--red);display:block;margin-inline:auto">${t('Cancel registration')}</button>`;
    else if (left === 0) box = `<div class="banner warn">${icon('alert')}<span>${hi ? 'सभी सीटें भर चुकी हैं।' : 'All seats are taken.'}</span></div>`;
    else box = `<form id="rsvp" class="stack">
        <div class="field"><label for="guests">${t('Extra guests')}</label>
          <select id="guests" name="guests">${[0, 1, 2, 3, 4, 5].map((n) => `<option value="${n}">${n === 0 ? (hi ? 'केवल मैं' : 'Only me') : `+${n} ${hi ? 'मेहमान' : n === 1 ? 'guest' : 'guests'}`}</option>`).join('')}</select></div>
        <button class="btn lg block" type="submit">${icon('check')} ${t('Register')}</button>
      </form>`;
    App.then((app) => {
      const f = app.querySelector('#rsvp');
      if (f) App.onSubmit(f, async (d) => { await App.post(`/api/events/${e.id}/rsvp`, { guests: Number(d.guests) }); App.toast(hi ? 'रजिस्ट्रेशन हो गया!' : 'You are registered!'); App.render(); });
      const c = app.querySelector('#cancel-rsvp');
      if (c) c.addEventListener('click', async () => {
        if (!(await App.confirm(hi ? 'क्या आप रजिस्ट्रेशन रद्द करना चाहते हैं?' : 'Cancel your registration for this event?', { ok: t('Cancel registration'), danger: true }))) return;
        await App.del(`/api/events/${e.id}/rsvp`); App.toast(hi ? 'रजिस्ट्रेशन रद्द' : 'Registration cancelled'); App.render();
      });
    });
    return `
    <div class="wrap" style="padding-top:2rem">
      <a href="#/events" class="small">← ${t('Events')}</a>
      <div style="margin-top:1rem">${e.cover ? `<div class="event-hero"><img src="${esc(e.cover)}" alt=""></div>` : `<div class="event-hero gen" style="--g:${App.grad(e.category)}"><span class="chip" style="position:relative;background:rgba(0,0,0,.25);color:#fff;border:0">${esc(e.category)}</span></div>`}</div>
    </div>
    <div class="wrap section tight"><div class="two-col">
      <div>
        <span class="eyebrow">${esc(e.category)}</span>
        <h1 style="font-size:clamp(1.8rem,3.4vw,2.6rem)">${esc(e.title)}</h1>
        <div class="card pad" style="margin:1.5rem 0"><div class="info-list">
          <div>${icon('calendar')}<div><small>${t('Date & time')}</small><span>${App.fmtDateTime(e.start_at)}${e.end_at ? ` — ${new Date(e.end_at).toDateString() === new Date(e.start_at).toDateString() ? App.fmtTime(e.end_at) : App.fmtDateTime(e.end_at)}` : ''}</span></div></div>
          ${e.venue ? `<div>${icon('pin')}<div><small>${t('Venue')}</small><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.venue)}" target="_blank" rel="noopener">${esc(e.venue)}</a></div></div>` : ''}
          ${e.fee ? `<div>${icon('rupee')}<div><small>${t('Fee')}</small><span>${esc(e.fee)}</span></div></div>` : ''}
        </div></div>
        <div class="prose">${esc(e.description)}</div>
      </div>
      <aside class="card pad" style="position:sticky;top:100px">
        <h3>${over ? (hi ? 'कार्यक्रम' : 'Event') : t('Register')}</h3>
        <p class="muted small">${e.rsvp_count} ${hi ? 'लोग आ रहे हैं' : 'people attending'}${left !== null && !over ? ` · ${left} ${t('Seats left').toLowerCase()}` : ''}</p>
        ${box}
      </aside>
    </div></div>`;
  });

  // ---------- OPPORTUNITIES BOARD ----------
  App.route('board', async ({ query }) => {
    const qs = new URLSearchParams();
    if (query.type) qs.set('type', query.type);
    if (query.q) qs.set('q', query.q);
    const { items, counts } = await App.get('/api/listings?' + qs);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const hi = App.lang === 'hi';
    const L = (en, h) => (hi ? h : en);
    const link = (type) => { const n = {}; if (type) n.type = type; if (query.q) n.q = query.q; const s = new URLSearchParams(n).toString(); return `#/board${s ? '?' + s : ''}`; };
    App.then((app) => {
      app.querySelector('#board-search').addEventListener('submit', (e) => {
        e.preventDefault(); const n = {}; if (query.type) n.type = query.type; const q = e.target.q.value.trim(); if (q) n.q = q;
        const s = new URLSearchParams(n).toString(); location.hash = `#/board${s ? '?' + s : ''}`;
      });
    });
    const newHref = `#/board/new${query.type ? `?type=${query.type}` : ''}`;
    const cur = App.TYPES[query.type];

    const ad = (l) => {
      const m = App.TYPES[l.type] || App.TYPES.service;
      const who = l.business_name || l.poster_name;
      const desc = String(l.description || '').replace(/\s+/g, ' ').trim();
      return `
      <a class="cl-ad t-${esc(l.type)}" href="#/board/${l.id}">
        <span class="cl-type">${icon(m.icon)}<span>${esc(t(m.label))}</span></span>
        <span class="cl-main">
          <strong>${esc(l.title)}</strong>
          ${desc ? `<span class="cl-desc">${esc(desc.slice(0, 140))}${desc.length > 140 ? '…' : ''}</span>` : ''}
          <span class="cl-by">${App.logo(who, l.business_logo, 22, !l.business_name)}<span>${esc(who)}${l.location ? ` · ${esc(l.location)}` : ''} · ${App.ago(l.created_at)}</span></span>
        </span>
        <span class="cl-price">${l.price ? `<b>${esc(l.price)}</b><small>${esc(t(m.price || ''))}</small>` : ''}</span>
        <span class="cl-go">${icon('arrow')}</span>
      </a>`;
    };

    return `
    ${edHead(L('Opportunities', 'अवसर'), L('Wanted, offered,<br>for rent.', 'चाहिए, उपलब्ध,<br>किराये पर।'),
      L('Jobs, people looking for work, space, buying needs and services — posted by members, answered directly.', 'नौकरियाँ, काम की तलाश, जगह, खरीद की ज़रूरतें और सेवाएँ — सदस्य पोस्ट करते हैं, सीधे जवाब मिलता है।'),
      `<a class="btn lg" href="${newHref}">${icon('plus')} ${t('Post an opportunity')}</a>`)}
    <div class="wrap ed-body">
      <div class="cl-bar">
        <nav class="ed-tabs cl-tabs" aria-label="${L('Sections', 'श्रेणियाँ')}">
          <a href="${link('')}" class="${!query.type ? 'on' : ''}">${t('All')}<sup>${total}</sup></a>
          ${Object.entries(App.TYPES).map(([k, m]) => `<a href="${link(k)}" class="${query.type === k ? 'on' : ''}">${t(m.label)}<sup>${counts[k] || 0}</sup></a>`).join('')}
        </nav>
        <form class="cl-search" id="board-search" role="search">
          ${icon('search')}
          <input type="search" name="q" value="${esc(query.q || '')}" placeholder="${L('Search: accountant, godown, HDPE…', 'खोजें: अकाउंटेंट, गोदाम, HDPE…')}" aria-label="${esc(t('Search'))}">
        </form>
      </div>
      ${query.q ? `<p class="cl-note">${items.length} ${L('results for', 'परिणाम:')} “${esc(query.q)}” · <a href="${link(query.type || '').replace(/[?&]q=[^&]*/, '')}">${L('clear', 'हटाएँ')}</a></p>` : ''}
      ${items.length ? `<div class="cl-list">${items.map(ad).join('')}</div>`
        : App.empty(L('Nothing here yet', 'अभी कुछ नहीं'), cur ? L(`No “${cur.label}” posts right now.`, 'इस श्रेणी में अभी कोई पोस्ट नहीं।') : L('Be the first to post.', 'पहली पोस्ट आप डालें।'), `<a class="btn" href="${newHref}">${icon('plus')} ${t('Post an opportunity')}</a>`)}
    </div>`;
  });

  App.route('board/new', ({ query }) => App.listingForm(null, query.type));
  App.route('board/:id/edit', async ({ params }) => {
    if (!App.requireLogin()) return '';
    const { listing } = await App.get(`/api/listings/${params.id}`);
    return App.listingForm(listing);
  });
  App.listingForm = (l, presetType) => {
    if (!App.requireLogin()) return '';
    const hi = App.lang === 'hi';
    const type = (l && l.type) || (App.TYPES[presetType] ? presetType : '');
    App.then((app) => {
      const form = app.querySelector('#lf');
      const sync = () => {
        const v = form.querySelector('input[name=type]:checked');
        const m = App.TYPES[v ? v.value : 'service'];
        form.querySelector('#price-label').textContent = t(m.price);
        form.querySelector('#lf-title').placeholder = m.ph;
      };
      form.querySelectorAll('input[name=type]').forEach((r) => r.addEventListener('change', sync)); sync();
      App.onSubmit(form, async (d) => {
        if (!d.type) throw new Error(hi ? 'कृपया पोस्ट का प्रकार चुनें' : 'Please choose what kind of post this is');
        const r = l ? await App.put(`/api/listings/${l.id}`, d) : await App.post('/api/listings', d);
        App.toast(r.listing.status === 'pending' ? (hi ? 'पोस्ट भेजी गई — एडमिन की मंज़ूरी के बाद दिखेगी' : 'Submitted — it will appear after the chamber office approves it') : (hi ? 'पोस्ट प्रकाशित' : 'Your post is live'));
        location.hash = `#/board/${r.listing.id}`;
      });
    });
    return `
    <div class="wrap section" style="max-width:860px">
      <a href="#/board" class="small">← ${t('Opportunities')}</a>
      <h1 style="margin-top:.75rem">${l ? (hi ? 'पोस्ट बदलें' : 'Edit your post') : t('Post an opportunity')}</h1>
      <p class="muted">${hi ? 'सरल भाषा में लिखें। आपका नाम और फ़ोन नंबर पोस्ट के साथ दिखेगा ताकि लोग आपसे संपर्क कर सकें।' : 'Write in simple words. Your name and phone number are shown with the post so people can reach you.'}</p>
      <form id="lf" class="card pad stack" style="margin-top:1.5rem">
        <div><span class="label-text">1. ${t('What do you want to post?')}</span>
          <div class="options" style="margin-top:.6rem">
            ${Object.entries(App.TYPES).map(([k, m]) => `<label class="option"><input type="radio" name="type" value="${k}" ${type === k ? 'checked' : ''}><div class="ic">${icon(m.icon)}</div><div><strong>${t(m.label)}</strong><span class="d">${esc(m.desc)}</span></div></label>`).join('')}
          </div></div>
        <div class="field"><label for="lf-title">2. ${t('Title')}</label><input id="lf-title" name="title" required maxlength="140" value="${esc(l ? l.title : '')}"></div>
        <div class="field"><label for="lf-desc">3. ${t('Details')}</label><textarea id="lf-desc" name="description" required maxlength="4000" placeholder="${hi ? 'अनुभव, समय, सुविधाएँ, मात्रा आदि लिखें' : 'Experience needed, timings, facilities, quantity, etc.'}">${esc(l ? l.description : '')}</textarea></div>
        <div class="form-grid">
          <div class="field"><label for="lf-loc">${t('Location')}</label><input id="lf-loc" name="location" maxlength="120" value="${esc(l ? l.location : App.user?.city || App.settings.city)}"></div>
          <div class="field"><label for="lf-price" id="price-label">Price</label><input id="lf-price" name="price" maxlength="80" value="${esc(l ? l.price : '')}" placeholder="${hi ? 'जैसे ₹20,000 / माह' : 'e.g. ₹20,000 / month'}"></div>
        </div>
        <div class="form-error hidden"></div>
        <div class="row" style="justify-content:flex-end"><a class="btn ghost" href="${l ? `#/board/${l.id}` : '#/board'}">${t('Cancel')}</a><button class="btn lg" type="submit">${l ? t('Save changes') : t('Post')}</button></div>
      </form>
    </div>`;
  };

  App.route('board/:id', async ({ params }) => {
    const { listing: l } = await App.get(`/api/listings/${params.id}`);
    const hi = App.lang === 'hi';
    const mine = App.user && (App.user.id === l.user_id);
    const isAdmin = App.user && App.user.role === 'admin';
    const who = l.business_name || l.poster_name;
    App.then((app) => {
      const m = app.querySelector('#msg-btn');
      if (m) m.addEventListener('click', () => App.messageModal({ listing_id: l.id, to: who }));
      const c = app.querySelector('#close-btn');
      if (c) c.addEventListener('click', async () => {
        const reopen = l.status === 'closed';
        if (!reopen && !(await App.confirm(hi ? 'पोस्ट बंद करें? यह बोर्ड से हट जाएगी।' : 'Close this post? It will be removed from the board.', { ok: t('Close post') }))) return;
        await App.post(`/api/listings/${l.id}/close`, { reopen }); App.toast(reopen ? (hi ? 'पोस्ट फिर से खोली गई' : 'Post reopened') : (hi ? 'पोस्ट बंद' : 'Post closed')); App.render();
      });
      const d = app.querySelector('#del-btn');
      if (d) d.addEventListener('click', async () => {
        if (!(await App.confirm(hi ? 'यह पोस्ट हमेशा के लिए हटाएँ?' : 'Delete this post permanently?', { ok: t('Delete'), danger: true }))) return;
        await App.del(`/api/listings/${l.id}`); App.toast(hi ? 'पोस्ट हटाई गई' : 'Post deleted'); location.hash = '#/dashboard/posts';
      });
    });
    const statusBanner = l.status === 'pending' ? `<div class="banner warn">${icon('alert')}<span>${hi ? 'यह पोस्ट एडमिन की मंज़ूरी का इंतज़ार कर रही है।' : 'This post is waiting for approval by the chamber office.'}</span></div>`
      : l.status === 'closed' ? `<div class="banner info">${icon('alert')}<span>${hi ? 'यह पोस्ट बंद है।' : 'This post is closed.'}</span></div>`
      : l.status === 'rejected' ? `<div class="banner bad">${icon('alert')}<span>${hi ? 'यह पोस्ट अस्वीकार की गई। बदलाव करके फिर से भेजें।' : 'This post was not approved. Edit it and submit again.'}</span></div>` : '';
    return `
    <div class="wrap section tight">
      <a href="#/board" class="small">← ${t('Opportunities')}</a>
      <div class="two-col" style="margin-top:1rem">
        <div>
          ${statusBanner}
          <div class="card pad">
            ${App.typeTag(l.type)}
            <h1 style="font-size:clamp(1.6rem,3vw,2.2rem);margin:.8rem 0 .6rem">${esc(l.title)}</h1>
            <div class="row muted small" style="margin-bottom:1.25rem">
              ${l.location ? `<span class="row" style="gap:.3rem">${icon('pin').replace('<svg', '<svg width="16" height="16"')} ${esc(l.location)}</span>` : ''}
              <span class="row" style="gap:.3rem">${icon('clock').replace('<svg', '<svg width="16" height="16"')} ${App.ago(l.created_at)}</span>
            </div>
            ${l.price ? `<div class="card" style="padding:1rem 1.25rem;background:var(--surface-2);box-shadow:none;margin-bottom:1.25rem"><small class="muted">${t(App.TYPES[l.type].price)}</small><div style="font-size:1.25rem;font-weight:650">${esc(l.price)}</div></div>` : ''}
            <div class="prose">${esc(l.description)}</div>
          </div>
        </div>
        <aside class="card pad" style="position:sticky;top:100px">
          <small class="muted" style="text-transform:uppercase;letter-spacing:.06em;font-size:.75rem">${t('Posted by')}</small>
          <div class="row" style="margin:.6rem 0 1.25rem;flex-wrap:nowrap">${App.logo(who, l.business_logo, 52, !l.business_name)}
            <div style="min-width:0"><b style="display:block;line-height:1.3">${esc(who)}</b><span class="muted small">${esc(l.business_name ? l.poster_name : l.poster_headline || '')}</span></div></div>
          ${l.business_slug ? `<a class="small" href="#/members/${esc(l.business_slug)}">${hi ? 'व्यापार प्रोफ़ाइल देखें' : 'View business profile'} →</a>` : ''}
          <div class="stack" style="margin-top:1.25rem">
            ${mine || isAdmin ? `
              <a class="btn block" href="#/board/${l.id}/edit">${icon('settings')} ${t('Edit')}</a>
              ${l.status === 'approved' || l.status === 'closed' ? `<button class="btn ghost block" id="close-btn">${l.status === 'closed' ? t('Reopen') : t('Close post')}</button>` : ''}
              <button class="btn danger block" id="del-btn">${t('Delete')}</button>`
            : App.user ? `
              ${l.contact_phone ? `<a class="btn lg block" href="${App.tel(l.contact_phone)}">${icon('phone')} ${t('Call')} ${esc(l.contact_phone)}</a>` : ''}
              ${l.contact_whatsapp ? `<a class="btn wa lg block" href="${App.wa(l.contact_whatsapp, `Namaste, I saw your post "${l.title}" on the ${App.settings.chamber_name} website.`)}" target="_blank" rel="noopener">${icon('wa')} ${t('WhatsApp')}</a>` : ''}
              <button class="btn ghost lg block" id="msg-btn">${icon('chat')} ${t('Send message')}</button>`
            : `<a class="btn lg block" href="#/login" onclick="sessionStorage.setItem('after_login', location.hash)">${t('Log in to see phone number')}</a>
               <p class="small muted center" style="margin:0">${hi ? 'खाता नहीं है?' : 'No account?'} <a href="#/join" onclick="sessionStorage.setItem('after_login', location.hash)">${t('Join')}</a> — ${hi ? 'मुफ़्त' : 'it’s free'}</p>`}
          </div>
        </aside>
      </div>
    </div>`;
  });

  // ---------- NOTICES ----------
  App.route('notices', async () => {
    const { items } = await App.get('/api/notices');
    const hi = App.lang === 'hi';
    const L = (en, h) => (hi ? h : en);
    const n = items.length;
    return `
    ${edHead(L('Notice board', 'सूचना बोर्ड'), L('From the<br>chamber office.', 'चैंबर कार्यालय<br>की ओर से।'),
      L('Circulars, deadlines and announcements. Pinned notices stay on top until the office removes them.', 'परिपत्र, अंतिम तिथियाँ और घोषणाएँ। पिन की गई सूचनाएँ ऊपर रहती हैं।'))}
    <div class="wrap ed-body nt-wrap">
      ${items.map((x, i) => `
      <article class="nt${x.pinned ? ' pinned' : ''}">
        <div class="nt-side">
          <span class="nt-no">${L('No.', 'क्र.')} ${String(n - i).padStart(2, '0')}</span>
          <time datetime="${esc(x.created_at)}">${App.fmtDate(x.created_at)}</time>
          ${x.pinned ? `<span class="nt-pin">${L('Pinned', 'पिन')}</span>` : ''}
        </div>
        <div class="nt-main">
          <h2>${esc(x.title)}</h2>
          <div class="nt-body">${esc(x.body)}</div>
        </div>
      </article>`).join('') || App.empty(L('No notices', 'कोई सूचना नहीं'))}
    </div>`;
  });

  // ---------- ABOUT / CONTACT ----------
  App.route('about', async () => {
    const s = App.settings;
    const stats = await App.get('/api/stats').catch(() => ({}));
    const hi = App.lang === 'hi';
    const L = (en, h) => (hi ? h : en);
    const city = esc(s.city);
    App.then((app) => {
      const f = app.querySelector('#ab-form');
      App.onSubmit(f, async (d) => {
        await App.post('/api/contact', d);
        f.innerHTML = `<div class="bl-done">${icon('check')}<h3>${L('Thank you. We will call you.', 'धन्यवाद। हम आपको फ़ोन करेंगे।')}</h3><p>${L('The chamber office usually replies within one working day.', 'चैंबर कार्यालय आमतौर पर एक कार्यदिवस में जवाब देता है।')}</p></div>`;
      });
    });

    const does = [
      [L('Represent', 'प्रतिनिधित्व'), L("We take members' issues to the administration — power, roads, permits, taxes — with one voice instead of many.", 'सदस्यों की बात — बिजली, सड़क, अनुमति, टैक्स — प्रशासन तक एक आवाज़ में पहुँचाते हैं।'), null],
      [L('Connect', 'जोड़ना'), L('Every member has a profile and a digital card, so buyers, suppliers and job seekers reach the right firm directly.', 'हर सदस्य की प्रोफ़ाइल और डिजिटल कार्ड है, ताकि खरीदार, सप्लायर और कामगार सीधे सही फ़र्म तक पहुँचें।'), ['#/members', L('Members', 'सदस्य')]],
      [L('Gather', 'मिलना'), L("Monthly members' meets, workshops on GST and finance, and expos where the city shows what it makes.", 'मासिक बैठकें, GST और वित्त पर कार्यशालाएँ, और प्रदर्शनियाँ जहाँ शहर अपना काम दिखाता है।'), ['#/events', L('Events', 'कार्यक्रम')]],
      [L('Open doors', 'अवसर खोलना'), L('Jobs, space for rent, buying needs and services — posted by members and answered the same day.', 'नौकरी, किराये की जगह, खरीद की ज़रूरतें और सेवाएँ — सदस्य पोस्ट करते हैं, उसी दिन जवाब।'), ['#/board', L('Opportunities', 'अवसर')]],
    ];
    const steps = [
      [L('Apply online', 'ऑनलाइन आवेदन'), L('Fill a short form with your firm’s name, phone and city. It takes about five minutes.', 'फ़र्म का नाम, फ़ोन और शहर भरें। लगभग पाँच मिनट लगते हैं।')],
      [L('The office checks', 'कार्यालय जाँचता है'), L('Someone from the chamber verifies the details, usually within one working day.', 'चैंबर से कोई जानकारी की पुष्टि करता है, आमतौर पर एक कार्यदिवस में।')],
      [L('You go live', 'आप जुड़ गए'), L('Your profile and digital business card appear in the members directory, ready to share.', 'आपकी प्रोफ़ाइल और डिजिटल कार्ड सदस्य सूची में दिखने लगते हैं, शेयर के लिए तैयार।')],
    ];
    const cats = (s.categories || []).filter((c) => c !== 'Other');
    const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address || '')}`;
    const num = (v, label) => `<div><b>${v == null ? '—' : v}</b><span>${label}</span></div>`;

    return `
    <section class="ab-bp">
      <div class="wrap ab-bp-in">
        <div class="ab-bp-text">
          <span class="ab-bp-eye">${L('Sheet 01 · About the chamber', 'शीट 01 · चैंबर के बारे में')}</span>
          <h1>${L('Built by the industry,<br><em>for the industry.</em>', 'उद्योग ने बनाया,<br><em>उद्योग के लिए।</em>')}</h1>
          <p class="lead">${esc(s.tagline)}</p>
          <dl class="ab-bp-spec">
            <div><dt>${L('Foundation', 'नींव')}</dt><dd>${L('Its members', 'इसके सदस्य')}</dd></div>
            <div><dt>${L('Built for', 'किसके लिए')}</dt><dd>${L('Every trade of the city', 'शहर का हर व्यापार')}</dd></div>
            <div><dt>${L('Doors', 'दरवाज़े')}</dt><dd>${L('Open to all', 'सबके लिए खुले')}</dd></div>
          </dl>
        </div>
        <figure class="ab-bp-fig"><img src="/img/blueprint.svg" alt="${L('Line drawing of the chamber building', 'चैंबर भवन का रेखाचित्र')}"></figure>
      </div>
      <div class="wrap"><div class="ab-bp-block" aria-hidden="true">
        <div><small>${L('Project', 'परियोजना')}</small><b>${esc(s.chamber_name)}</b></div>
        <div><small>${L('Location', 'स्थान')}</small><b>${city}</b></div>
        <div><small>${L('Drawn by', 'बनाया')}</small><b>${L('Its members', 'सदस्यों ने')}</b></div>
        <div><small>${L('Scale', 'पैमाना')}</small><b>${L('One city', 'एक शहर')}</b></div>
        <div><small>${L('Sheet', 'शीट')}</small><b>01 / 05</b></div>
      </div></div>
    </section>

    <section class="story ab-who">
      <div class="wrap ab-who-grid">
        <div>
          <span class="st-eye"><i>01</i>${L('Who we are', 'हम कौन हैं')}</span>
          <p class="ab-quote">${L(`An association of the people who make, move and sell things in ${city}.`, `${city} में बनाने, ढोने और बेचने वालों का संगठन।`)}</p>
        </div>
        <div class="ab-prose">
          <p>${esc(s.about)}</p>
          <p>${L('Membership is open to every manufacturer, trader and professional of the region — a one-person workshop is as welcome as a large mill.', 'सदस्यता क्षेत्र के हर निर्माता, व्यापारी और पेशेवर के लिए खुली है — छोटी वर्कशॉप का भी उतना ही स्वागत है जितना बड़ी मिल का।')}</p>
        </div>
      </div>
      <div class="wrap ab-nums" aria-label="${L('The chamber in numbers', 'आँकड़ों में चैंबर')}">
        ${num(stats.members, L('member businesses', 'सदस्य व्यापार'))}
        ${num(stats.categories, L('industries', 'उद्योग क्षेत्र'))}
        ${num(stats.openings, L('open opportunities', 'खुले अवसर'))}
        ${num(stats.events, L('chamber events', 'चैंबर कार्यक्रम'))}
      </div>
    </section>

    <section class="story ab-does">
      <div class="wrap">
        <header class="st-head">
          <span class="st-eye"><i>02</i>${L('What we do', 'हम क्या करते हैं')}</span>
          <h2>${L('Four jobs, done for every member.', 'हर सदस्य के लिए चार काम।')}</h2>
        </header>
        <ol class="ab-does-grid">
          ${does.map(([h, p, link], i) => `
          <li>
            <span class="sp-no">${['I', 'II', 'III', 'IV'][i]}</span>
            <h3>${h}</h3>
            <p>${p}</p>
            ${link ? `<a class="sp-go" href="${link[0]}">${link[1]} ${icon('arrow')}</a>` : ''}
          </li>`).join('')}
        </ol>
      </div>
    </section>

    ${cats.length ? `
    <section class="story ab-inds">
      <div class="wrap">
        <header class="st-head">
          <span class="st-eye"><i>03</i>${L('Industries in the chamber', 'चैंबर के उद्योग')}</span>
          <h2>${L('From rice mills to refractories.', 'राइस मिल से रिफ़्रैक्टरी तक।')}</h2>
        </header>
        <p class="ab-index">${cats.map((c) => `<a href="#/members?category=${encodeURIComponent(c)}">${esc(c)}</a>`).join(' <i>·</i> ')}</p>
      </div>
    </section>` : ''}

    <section class="story ab-join">
      <div class="wrap">
        <header class="st-head">
          <span class="st-eye"><i>${cats.length ? '04' : '03'}</i>${L('Becoming a member', 'सदस्य कैसे बनें')}</span>
          <h2>${L('Three steps, one working day.', 'तीन कदम, एक कार्यदिवस।')}</h2>
        </header>
        <ol class="ab-steps">
          ${steps.map(([h, p], i) => `<li><span class="ab-step-n">${String(i + 1).padStart(2, '0')}</span><h3>${h}</h3><p>${p}</p></li>`).join('')}
        </ol>
        ${App.user ? '' : `<div class="ab-join-cta"><a class="btn lg" href="#/join">${t('Join the chamber')} ${icon('arrow')}</a><span>${L('Free to apply. Questions? Call', 'आवेदन निःशुल्क। सवाल? फ़ोन करें')} <a href="${App.tel(s.phone)}">${esc(s.phone)}</a></span></div>`}
      </div>
    </section>

    <section class="story st-belong ab-office">
      <div class="wrap bl-grid">
        <div class="bl-l">
          <span class="st-eye"><i>${cats.length ? '05' : '04'}</i>${L('Visit the office', 'कार्यालय आइए')}</span>
          <h2>${L('Come by,<br>or call us.', 'आइए,<br>या फ़ोन कीजिए।')}</h2>
          ${s.address ? `<p class="ab-addr">${esc(s.address)}</p><p class="ab-mapline"><a class="ab-map" href="${maps}" target="_blank" rel="noopener">${icon('pin')} ${L('Open in Google Maps', 'Google Maps में खोलें')}</a></p>` : ''}
          <ul class="bl-office">
            ${s.phone ? `<li>${icon('phone')}<a href="${App.tel(s.phone)}">${esc(s.phone)}</a></li>` : ''}
            ${s.whatsapp ? `<li>${icon('wa')}<a href="${App.wa(s.whatsapp)}" target="_blank" rel="noopener">${esc(s.whatsapp)} <small>(WhatsApp)</small></a></li>` : ''}
            ${s.email ? `<li>${icon('mail')}<a href="mailto:${esc(s.email)}">${esc(s.email)}</a></li>` : ''}
          </ul>
        </div>
        <form class="bl-form" id="ab-form">
          <h3 class="ab-form-h">${t('Send us a message')}</h3>
          <div class="bl-row">
            <div class="field"><label for="c-name">${t('Your name')}</label><input id="c-name" name="name" type="text" required autocomplete="name" value="${esc(App.user?.name || '')}"></div>
            <div class="field"><label for="c-phone">${t('Mobile number')}</label><input id="c-phone" name="phone" type="tel" autocomplete="tel" value="${esc(App.user?.phone || '')}"></div>
          </div>
          <div class="field"><label for="c-email">${L('Email (optional)', 'ईमेल (वैकल्पिक)')}</label><input id="c-email" name="email" type="email" autocomplete="email" value="${esc(App.user?.email || '')}"></div>
          <div class="field"><label for="c-msg">${L('Message', 'संदेश')}</label><textarea id="c-msg" name="message" rows="4" required></textarea></div>
          <div class="form-error hidden"></div>
          <button class="btn lg" type="submit">${t('Send message')} ${icon('arrow')}</button>
        </form>
      </div>
    </section>`;
  });

  // ---------- AUTH ----------
  const afterLogin = () => {
    const h = sessionStorage.getItem('after_login'); sessionStorage.removeItem('after_login');
    location.hash = h && !/login|join/.test(h) ? h : '#/dashboard';
  };
  App.route('login', () => {
    if (App.user) { setTimeout(() => { location.hash = '#/dashboard'; }); return ''; }
    const hi = App.lang === 'hi';
    App.then((app) => {
      const f = app.querySelector('#login');
      App.onSubmit(f, async (d) => { const r = await App.post('/api/auth/login', d); App.setUser(r.user); App.toast(`${hi ? 'स्वागत है' : 'Welcome'}, ${r.user.name}`); afterLogin(); });
      app.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => {
        const [e, p] = b.dataset.demo.split('|'); f.email.value = e; f.password.value = p; f.requestSubmit();
      }));
    });
    return `<div class="auth"><div class="card fade-in">
      <h1>${t('Welcome back')}</h1>
      <p class="muted">${hi ? 'अपने खाते में लॉग इन करें।' : 'Log in to your chamber account.'}</p>
      <form id="login" class="stack" style="margin-top:1.5rem">
        <div class="field"><label for="l-email">${t('Email or mobile number')}</label><input id="l-email" name="email" required autocomplete="username"></div>
        <div class="field"><label for="l-pw">${t('Password')}</label><input id="l-pw" name="password" type="password" required autocomplete="current-password"></div>
        <div class="form-error hidden"></div>
        <button class="btn lg block" type="submit">${t('Log in')}</button>
      </form>
      <p class="center" style="margin:1.25rem 0">${hi ? 'नया खाता?' : 'New here?'} <a href="#/join"><b>${t('Join the chamber')}</b></a></p>
      <p class="small muted center" style="margin:0 0 1.25rem">${hi ? 'पासवर्ड भूल गए? चैंबर कार्यालय को कॉल करें:' : 'Forgot password? Call the chamber office:'} <a href="${App.tel(App.settings.phone)}">${esc(App.settings.phone)}</a></p>
      <div class="demo-box"><b>Demo accounts:</b><br>
        <button class="link-btn" type="button" data-demo="admin@chamber.local|admin123">Admin</button>
        <button class="link-btn" type="button" data-demo="ramesh@example.com|member123">Business member</button>
        <button class="link-btn" type="button" data-demo="rakesh@example.com|member123">Job seeker</button></div>
    </div></div>`;
  });

  App.route('join', () => {
    if (App.user) { setTimeout(() => { location.hash = '#/dashboard'; }); return ''; }
    const hi = App.lang === 'hi';
    App.then((app) => {
      const f = app.querySelector('#join');
      App.onSubmit(f, async (d) => {
        const r = await App.post('/api/auth/register', d); App.setUser(r.user);
        App.toast(hi ? 'खाता बन गया!' : 'Your account is ready!');
        if (r.user.role === 'member' && !sessionStorage.getItem('after_login')) location.hash = '#/dashboard/business'; else afterLogin();
      });
    });
    const L = (en, h) => (hi ? h : en);
    const s = App.settings;
    const perks = [
      L('A profile and digital business card for your firm', 'आपकी फ़र्म के लिए प्रोफ़ाइल और डिजिटल बिज़नेस कार्ड'),
      L('Post jobs, space for rent and requirements', 'नौकरी, किराये की जगह और ज़रूरतें पोस्ट करें'),
      L('Invitations to every chamber meet and expo', 'हर चैंबर बैठक और प्रदर्शनी का निमंत्रण'),
    ];
    return `<section class="jn fade-in">
      <aside class="jn-side">
        <span class="st-eye"><i>${L('Membership', 'सदस्यता')}</i></span>
        <h1>${L('Your industry<br>belongs here.', 'आपका उद्योग<br>यहाँ होना चाहिए।')}</h1>
        <ul class="jn-perks">${perks.map((x) => `<li>${icon('check')}<span>${x}</span></li>`).join('')}</ul>
        <p class="jn-help">${L('Need help filling this in? Call the office', 'भरने में मदद चाहिए? कार्यालय को फ़ोन करें')}<br><a href="${App.tel(s.phone)}">${icon('phone')} ${esc(s.phone)}</a></p>
      </aside>
      <div class="jn-main">
        <form id="join">
          <fieldset class="jn-step">
            <legend><b>1</b>${t('I am joining as')}</legend>
            <div class="jn-choice">
              <label><input type="radio" name="account_type" value="member" checked><span class="jc">${icon('building')}<strong>${t('A business / industry')}</strong><small>${L('List your firm, hire, rent out space', 'फ़र्म जोड़ें, भर्ती करें, जगह किराये दें')}</small></span></label>
              <label><input type="radio" name="account_type" value="individual"><span class="jc">${icon('user')}<strong>${t('An individual')}</strong><small>${L('Find work, contact businesses', 'काम खोजें, व्यापारों से संपर्क करें')}</small></span></label>
            </div>
          </fieldset>
          <fieldset class="jn-step">
            <legend><b>2</b>${L('Your details', 'आपकी जानकारी')}</legend>
            <div class="form-grid">
              <div class="field full"><label for="j-name">${t('Your name')}</label><input id="j-name" name="name" type="text" required autocomplete="name"></div>
              <div class="field"><label for="j-phone">${t('Mobile number')}</label><input id="j-phone" name="phone" type="tel" required autocomplete="tel" inputmode="tel" placeholder="98xxxxxxxx"></div>
              <div class="field"><label for="j-city">${t('City')}</label><input id="j-city" name="city" type="text" autocomplete="address-level2" value="${esc(s.city)}"></div>
              <div class="field full"><label for="j-email">${t('Email')}</label><input id="j-email" name="email" type="email" required autocomplete="email"></div>
            </div>
          </fieldset>
          <fieldset class="jn-step">
            <legend><b>3</b>${L('Choose a password', 'पासवर्ड चुनें')}</legend>
            <div class="field"><label for="j-pw" class="sr-only">${t('Password')}</label><input id="j-pw" name="password" type="password" required minlength="6" autocomplete="new-password" placeholder="${L('At least 6 characters', 'कम से कम 6 अक्षर')}"></div>
          </fieldset>
          <div class="form-error hidden"></div>
          <button class="btn lg block" type="submit">${t('Create account')} ${icon('arrow')}</button>
          <p class="jn-login">${t('Already a member? Log in').replace(/(Log in|लॉग इन करें)$/, '')}<a href="#/login">${L('Log in', 'लॉग इन करें')}</a></p>
        </form>
      </div>
    </section>`;
  });
})();
