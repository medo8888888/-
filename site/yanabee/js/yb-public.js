// Public strips from migration 0027, for visitors without an account:
//   [data-yb-teams]   «صفحات الفرق المشاركة»: the approved teams with their own pages (tournament page)
//   [data-yb-places]  «أماكن المسابقة»: the places with a map link (tournament page)
//   [data-yb-library] «المكتبة»: the books and links the admin made public (home page)
//   [data-yb-ads]     a paid ad spot (home and tournament pages, migration 0028)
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
  async function ads(box) {
    const rows = (await (async () => { try { const r = await YB.rpc('yb_ads_live', { place: box.dataset.ybAds }); return r && r.ok && Array.isArray(r.data) ? r.data : null; } catch (e) { return null; } })()) || [];
    if (!rows.length) return;
    const today = (() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem('yanabee-ads-seen') || '{}') || {}; } catch (e) { seen = {}; }
    const a = rows.find(x => x.repeat_mode !== 'once' || seen[x.id] !== today);
    if (!a) return;
    if (a.repeat_mode === 'once') { seen[a.id] = today; try { localStorage.setItem('yanabee-ads-seen', JSON.stringify(seen)); } catch (e) { /* storage blocked */ } }
    const card = el('div', 'ybad-c');
    card.dataset.ad = a.id;
    const tag = el('span', 'ybad-tag', 'إعلان');
    const txt = el('div', 'ybad-t');
    txt.append(el('small', 'ybad-adv', a.advertiser), el('b', 'ybad-title', a.title));
    if (a.body) txt.append(el('p', 'ybad-b', a.body));
    if (a.link && SAFE.test(a.link)) { const l = link(a.link, 'زيارة', 'ybt-a ybad-l'); l.rel = 'sponsored noopener noreferrer'; txt.append(l); }
    card.append(tag, txt);
    if (a.image && YB.signedUrls) {
      try {
        const s = await YB.signedUrls('yanabee-ads', [a.image], 3600);
        const u = s && s.ok && s.data && s.data[a.image];
        if (u) { const im = el('img', 'ybad-img'); im.src = u; im.alt = ''; card.insertBefore(im, txt); }
      } catch (e) { /* the ad shows without its picture */ }
    }
    box.querySelector('[data-yb-ads-box]').replaceChildren(card);
    box.hidden = false;
  }
  function run() {
    const t = document.querySelector('[data-yb-teams]'), p = document.querySelector('[data-yb-places]'), l = document.querySelector('[data-yb-library]');
    if (t) teams(t);
    if (p) places(p);
    if (l) library(l);
    document.querySelectorAll('[data-yb-ads]').forEach(ads);
  }
  if (document.readyState === 'complete') run(); else addEventListener('load', run);
})();
