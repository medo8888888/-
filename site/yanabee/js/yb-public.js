// Public strips from migration 0027, for visitors without an account:
//   [data-yb-teams]   «صفحات الفرق المشاركة»: the approved teams with their own pages (tournament page)
//   [data-yb-places]  «أماكن المسابقة»: the places with a map link (tournament page)
//   [data-yb-library] «المكتبة»: the books and links the admin made public (home page)
//   [data-yb-seasons] «المواسم السابقة»: the public archive of every closed season (tournament page, migration 0033)
//   [data-yb-mosques] «مساجد المنطقة»: the active mosques by neighbourhood, with filters (mosques.html, migration 0032)
//   [data-yb-ads]     a paid ad spot (home and tournament pages, migration 0028); data-yb-ads="side" is the side spot
//                     (migration 0030): a column in the margin on very wide screens, a small card in the page otherwise
// Classic script, after js/yb-api.js. A strip stays hidden when the site is not connected, when the read fails,
// or when there is nothing to show. Text goes in with textContent; only https links that pass the same rules
// as the server are drawn as links.
(() => {
  'use strict';
  const YB = window.YB;
  if (!YB || !YB.configured || !YB.rpc) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const SAFE = /^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$/;
  const MAP = /^https:\/\/(www\.google\.com\/maps|maps\.google\.com|goo\.gl|maps\.app\.goo\.gl|maps\.apple\.com|(www\.|ul\.)?waze\.com|(www\.)?openstreetmap\.org|osm\.org)[/?#]/i;
  const NAME = { instagram: 'إنستغرام', youtube: 'يوتيوب', x: 'إكس', tiktok: 'تيك توك', facebook: 'فيسبوك', snapchat: 'سناب شات', website: 'الموقع' };
  const KIND = { pitch: 'ملعب', mosque: 'مسجد', hall: 'قاعة', school: 'مدرسة', other: 'مكان' };
  const link = (href, text, cls) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc'; return a; };
  const call = async (fn) => { try { const r = await YB.rpc(fn, {}); return r && r.ok && Array.isArray(r.data) ? r.data : null; } catch (e) { return null; } };

  async function teams(box) {
    const rows = await call('yb_team_links_public');
    const ok = l => NAME[l.kind] && SAFE.test(l.url || '');
    const withLinks = (rows || []).filter(t => (t.links || []).some(ok));
    if (!withLinks.length) return;
    box.querySelector('[data-yb-teams-list]').replaceChildren(...withLinks.map(t => {
      const li = el('li', 'ybt-i');
      li.append(el('h3', 'ybt-n', t.name));
      const ul = el('ul', 'ybt-l');
      t.links.filter(ok).forEach(l => { const x = el('li'); x.append(link(l.url, NAME[l.kind], 'ybt-a')); ul.append(x); });
      li.append(ul);
      return li;
    }));
    box.hidden = false;
  }
  async function places(box) {
    const rows = (await call('yb_places_list') || []).filter(p => p.active !== false);
    if (!rows.length) return;
    box.querySelector('[data-yb-places-list]').replaceChildren(...rows.map(p => {
      const li = el('li', 'ybt-i');
      li.append(el('h3', 'ybt-n', p.name), el('p', 'ybt-k', KIND[p.kind] || 'مكان'));
      if (p.address) li.append(el('p', 'ybt-ad', p.address));
      if (p.map_url && SAFE.test(p.map_url) && MAP.test(p.map_url)) li.append(link(p.map_url, 'افتح في الخرائط', 'ybt-a ybt-map'));
      return li;
    }));
    box.hidden = false;
  }
  // «مساجد المنطقة» (mosques.html, migration 0032): the active mosques, grouped by neighbourhood, with a filter by what
  // happens there and by neighbourhood. Until the admin adds one, the page keeps its notice and the contact number.
  const TAG = { register: 'نقطة تسجيل واستفسار', leaders: 'لقاء القادة الأسبوعي', halaqa: 'حلقة تحفيظ', board: 'لوحة إعلانات المسابقة', partner: 'شريك في المسابقة' };
  async function mosques(box) {
    const rows = (await call('yb_places_list') || []).filter(p => p.active !== false && p.kind === 'mosque');
    if (!rows.length) return;
    const OTHER = 'أحياء أخرى';
    const areaOf = p => (typeof p.area === 'string' && p.area.trim()) || OTHER;
    const areas = [...new Set(rows.map(areaOf))].sort((a, b) => (a === OTHER) - (b === OTHER) || a.localeCompare(b, 'ar'));
    const tools = document.querySelector('[data-mq-tools]'), sel = document.querySelector('[data-mq-area]');
    const count = document.querySelector('[data-mq-count]'), empty = document.querySelector('[data-mq-empty]');
    const st = { tag: '', area: '' };
    const card = p => {
      const li = el('li', 'ybt-i mq-c');
      li.dataset.mosque = p.id;
      li.append(el('h4', 'ybt-n', p.name));
      if (p.address) li.append(el('p', 'ybt-ad', p.address));
      const tags = (Array.isArray(p.tags) ? p.tags : []).filter(t => TAG[t]);
      if (tags.length) { const ul = el('ul', 'mq-tags'); tags.forEach(t => { const x = el('li', 'mq-tag', TAG[t]); x.dataset.tag = t; ul.append(x); }); li.append(ul); }
      if (p.note) li.append(el('p', 'ybt-k', p.note));
      if (p.map_url && SAFE.test(p.map_url) && MAP.test(p.map_url)) li.append(link(p.map_url, 'افتح في الخرائط', 'ybt-a ybt-map'));
      return li;
    };
    function paint() {
      const shown = rows.filter(p => (!st.tag || (p.tags || []).includes(st.tag)) && (!st.area || areaOf(p) === st.area));
      const groups = areas.filter(a => shown.some(p => areaOf(p) === a)).map(a => {
        const g = el('section', 'mq-g');
        g.append(el('h3', 'mq-gh', a));
        const ul = el('ul', 'ybt-g');
        shown.filter(p => areaOf(p) === a).sort((x, y) => x.name.localeCompare(y.name, 'ar')).forEach(p => ul.append(card(p)));
        g.append(ul);
        return g;
      });
      box.replaceChildren(...groups);
      if (!shown.length) box.append(el('p', 'mq-none', 'لا مسجد بهذا الاختيار. جرّب «الكل» أو حيًّا آخر.'));
      if (count) count.textContent = `${shown.length} ${shown.length === 1 ? 'مسجد' : shown.length === 2 ? 'مسجدان' : shown.length <= 10 ? 'مساجد' : 'مسجدًا'}${st.area ? ' في ' + st.area : ''}`;
    }
    if (sel) {
      areas.forEach(a => { const o = el('option', '', a); o.value = a; sel.append(o); });
      sel.addEventListener('change', () => { st.area = sel.value; paint(); });
    }
    document.querySelectorAll('[data-mq-tag]').forEach(b => {
      const k = b.dataset.mqTag;
      if (k && !rows.some(p => (p.tags || []).includes(k))) { b.hidden = true; return; }
      b.addEventListener('click', () => {
        st.tag = k;
        document.querySelectorAll('[data-mq-tag]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        paint();
      });
    });
    if (tools) tools.hidden = false;
    if (empty) empty.hidden = true;
    paint();
  }
  async function library(box) {
    const rows = await call('yb_library_list');
    const items = (rows || []).filter(x => x.audience === 'all' && (x.kind === 'book' ? !!x.path : SAFE.test(x.url || '')));
    if (!items.length) return;
    const books = items.filter(x => x.kind === 'book').map(x => x.path);
    let urls = {};
    if (books.length && YB.signedUrls) { try { const s = await YB.signedUrls('yanabee-library', books, 3600); if (s && s.ok) urls = s.data || {}; } catch (e) { urls = {}; } }
    const list = items.map(x => {
      const href = x.kind === 'book' ? urls[x.path] : x.url;
      if (!href) return null;
      const li = el('li', 'ybt-i');
      li.append(link(href, x.title, 'ybt-a ybl-t'), el('p', 'ybt-k', x.kind === 'book' ? 'كتاب' : 'رابط'));
      if (x.note) li.append(el('p', 'ybt-ad', x.note));
      return li;
    }).filter(Boolean);
    if (!list.length) return;
    box.querySelector('[data-yb-library-list]').replaceChildren(...list);
    box.hidden = false;
  }
  // a paid ad (migration 0028): one approved ad for this place and this hour, clearly labelled «إعلان»;
  // an ad meant once a day is remembered on this device only
  // hidden for this visit only (the × on an ad)
  const hiddenAds = () => { try { return JSON.parse(sessionStorage.getItem('yanabee-ad-hide') || '[]') || []; } catch (e) { return []; } };
  const hideAd = id => { try { const h = hiddenAds(); if (!h.includes(id)) h.push(id); sessionStorage.setItem('yanabee-ad-hide', JSON.stringify(h.slice(-50))); } catch (e) { /* storage blocked */ } };
  // a video: muted, looping, playing only while on screen; with motion turned off, the picture (or the paused video)
  function video(src, poster) {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce && poster) { const im = el('img', 'ybad-img'); im.src = poster; im.alt = ''; return im; }
    const v = el('video', 'ybad-img ybad-vid');
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    if (poster) v.poster = poster;
    if (reduce) v.controls = true; else v.setAttribute('aria-hidden', 'true');
    v.src = src;
    if (!reduce && window.IntersectionObserver) {
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!v.isConnected) { io.disconnect(); return; }
        if (e.isIntersecting && e.intersectionRatio >= 0.5) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
      }), { threshold: [0, 0.5] });
      io.observe(v);
    }
    return v;
  }
  // no ad booked for this spot: one quiet line that invites one (home and tournament; never the side spot)
  function invite(box) {
    const card = el('div', 'ybad-inv'), a = el('a', 'ybt-a', 'أعلن هنا');
    a.href = 'account.html';
    card.append(el('span', null, 'مساحة لإعلان محل أو جهة تخدم أسر المسابقة.'), a);
    box.querySelector('[data-yb-ads-box]').replaceChildren(card);
    box.hidden = false;
  }
  async function ads(box) {
    const gone = hiddenAds();
    let all = null;
    try { const r = await YB.rpc('yb_ads_live', { place: box.dataset.ybAds }); if (r && r.ok && Array.isArray(r.data)) all = r.data; } catch (e) { /* offline: stay hidden */ }
    if (!all) return;
    if (!all.length) { if (box.dataset.ybAds !== 'side') invite(box); return; }
    const rows = all.filter(x => !gone.includes(x.id));
    if (!rows.length) return;
    const today = (() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem('yanabee-ads-seen') || '{}') || {}; } catch (e) { seen = {}; }
    const a = rows.find(x => x.repeat_mode !== 'once' || seen[x.id] !== today);
    if (!a) return;
    if (a.repeat_mode === 'once') { seen[a.id] = today; try { localStorage.setItem('yanabee-ads-seen', JSON.stringify(seen)); } catch (e) { /* storage blocked */ } }
    const card = el('div', 'ybad-c' + (box.dataset.ybAds === 'side' ? ' ybad-side-c' : ''));
    card.dataset.ad = a.id;
    const tag = el('span', 'ybad-tag', 'إعلان');
    const x = el('button', 'ybad-x', '×');
    x.type = 'button'; x.setAttribute('aria-label', 'أخفِ هذا الإعلان');
    x.addEventListener('click', () => { hideAd(a.id); box.hidden = true; });
    const txt = el('div', 'ybad-t');
    txt.append(el('small', 'ybad-adv', a.advertiser), el('b', 'ybad-title', a.title));
    if (a.body) txt.append(el('p', 'ybad-b', a.body));
    if (a.link && SAFE.test(a.link)) { const l = link(a.link, 'زيارة', 'ybt-a ybad-l'); l.rel = 'sponsored noopener noreferrer'; txt.append(l); }
    card.append(tag, x, txt);
    const files = [a.image, a.video].filter(Boolean);
    if (files.length && YB.signedUrls) {
      try {
        const s = await YB.signedUrls('yanabee-ads', files, 3600);
        const pic = a.image && s && s.ok && s.data && s.data[a.image], clip = a.video && s && s.ok && s.data && s.data[a.video];
        if (clip) card.insertBefore(video(clip, pic), txt);
        else if (pic) { const im = el('img', 'ybad-img'); im.src = pic; im.alt = ''; card.insertBefore(im, txt); }
      } catch (e) { /* the ad shows without its picture */ }
    }
    box.querySelector('[data-yb-ads-box]').replaceChildren(card);
    box.hidden = false;
  }
  // «المواسم السابقة» (migration 0033): every closed season, newest first: its teams, the final standings when the
  // results were published, and the totals. No child's name is ever in the archive.
  const PROG = { quran: 'القرآن الكريم وبناء القيم', scouts: 'الكشافة والخدمة العامة', sports: 'الفرق الرياضية', science: 'العلوم والتكنولوجيا',
    green: 'الصحة والبيئة', media: 'الوعي والإعلام', care: 'التكافل والمساعدات' };
  const AR_MONTH = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const arDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${+m[3]} ${AR_MONTH[+m[2] - 1]} ${m[1]}` : ''; };
  async function seasons(box) {
    let data = null;
    try { const r = await YB.rpc('yb_seasons_public', {}); data = r && r.ok ? r.data : null; } catch (e) { data = null; }
    const past = data && Array.isArray(data.past) ? data.past : [];
    if (!past.length) return;
    const n = v => Number(v) || 0;
    box.querySelector('[data-yb-seasons-list]').replaceChildren(...past.map(s => {
      const a = s.archive || {}, t = a.totals || {}, st = Array.isArray(a.standings) ? a.standings : [];
      const card = el('article', 'ybt-i ybs-c');
      card.dataset.season = s.code;
      card.append(el('h3', 'ybt-n', s.title));
      const when = [arDay(s.starts_on), arDay(s.ends_on)].filter(Boolean).join(' – ');
      card.append(el('p', 'ybt-k', [PROG[s.programme], when].filter(Boolean).join(' · ')));
      if (st.length && st[0].team) {
        const champ = el('p', 'ybs-champ');
        champ.append(el('span', '', 'البطل: '), el('b', '', st[0].team));
        card.append(champ);
      }
      const facts = [[n(t.teams), 'فريقًا'], [n(t.participants), 'مشاركًا'], [n(t.ayahs), 'آية حُفظت'], [n(t.deed_days), 'يوم تطبيق'],
        [n(t.matches), 'مباراة'], [n(t.projects), 'مشروعًا']].filter(([v]) => v > 0);
      if (facts.length) {
        const ul = el('ul', 'ybs-n');
        facts.forEach(([v, label]) => { const li = el('li'); li.append(el('b', '', String(v)), el('span', '', label)); ul.append(li); });
        card.append(ul);
      }
      if (st.length) {
        const d = el('details', 'ybs-d');
        d.append(el('summary', '', 'الترتيب النهائي'));
        const ol = el('ol', 'ybs-o');
        st.forEach(x => { const li = el('li'); li.append(el('span', '', x.team), el('b', '', String(n(x.total)))); ol.append(li); });
        d.append(ol);
        card.append(d);
      } else if ((a.teams || []).length) {
        card.append(el('p', 'ybt-ad', 'الفرق: ' + a.teams.map(x => x.name).join('، ')));
      }
      return card;
    }));
    box.hidden = false;
  }
  function run() {
    const ss = document.querySelector('[data-yb-seasons]');
    if (ss) seasons(ss);
    const t = document.querySelector('[data-yb-teams]'), p = document.querySelector('[data-yb-places]'), l = document.querySelector('[data-yb-library]');
    if (t) teams(t);
    if (p) places(p);
    if (l) library(l);
    const mq = document.querySelector('[data-yb-mosques]');
    if (mq) mosques(mq);
    document.querySelectorAll('[data-yb-ads]').forEach(ads);
  }
  if (document.readyState === 'complete') run(); else addEventListener('load', run);
})();
