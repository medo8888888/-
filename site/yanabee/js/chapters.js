// Long pages as a list of chapters (markup: docpage.chapters). Loaded right after the page's content, not deferred,
// so the page never flashes at its full length first.
//   section[data-ch] > … header (h2) + .ch-panel    the title becomes a button; one chapter is open at a time
//   [data-ch-all]                                   the whole page open, and back
// A link, the search, find-in-page or the assistant pointing into a closed chapter opens it. Printing prints everything.
(() => {
  'use strict';
  const secs = Array.from(document.querySelectorAll('section[data-ch]'));
  if (!secs.length) return;
  const root = document.documentElement, bar = document.querySelector('[data-ch-bar]'), all = document.querySelector('[data-ch-all]');
  const panel = s => s.querySelector('.ch-panel'), knob = s => s.querySelector('.ch-btn');
  let every = false;
  const set = (s, open) => {
    s.classList.toggle('is-open', open);
    knob(s).setAttribute('aria-expanded', String(open));
    if (open) panel(s).removeAttribute('hidden');
    else panel(s).setAttribute('hidden', 'until-found');   // the browser's own find can still reach the text
  };
  secs.forEach(s => {
    const h = s.querySelector('header h2'), b = document.createElement('button');
    b.type = 'button'; b.className = 'ch-btn';
    b.setAttribute('aria-controls', panel(s).id);
    while (h.firstChild) b.append(h.firstChild);
    h.append(b);
    b.addEventListener('click', () => {
      const y = b.getBoundingClientRect().top, was = s.classList.contains('is-open');
      if (!every && !was) secs.forEach(x => { if (x !== s && x.classList.contains('is-open')) set(x, false); });
      set(s, !was);
      window.scrollBy({ top: b.getBoundingClientRect().top - y, behavior: 'instant' });   // the title stays under the finger
    });
    panel(s).addEventListener('beforematch', () => set(s, true));
    set(s, false);
  });
  // open the chapter an element lives in; true when it had to be opened
  const reveal = el => {
    const s = el && el.closest('section[data-ch]');
    if (!s || s.classList.contains('is-open')) return false;
    if (!every) secs.forEach(x => set(x, x === s)); else set(s, true);
    return true;
  };
  const byHash = h => { try { return h.length > 1 ? document.getElementById(decodeURIComponent(h.slice(1))) : null; } catch (e) { return null; } };
  const go = () => { const el = byHash(location.hash); if (reveal(el)) requestAnimationFrame(() => el.scrollIntoView()); };
  window.addEventListener('hashchange', go);
  // before any other script scrolls to its target
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href*="#"],[data-goto]');
    if (!a) return;
    if (a.dataset.goto) reveal(document.getElementById(a.dataset.goto));
    else if (a.pathname === location.pathname && a.hash) reveal(byHash(a.hash));
  }, true);
  if (all) all.addEventListener('click', () => {
    every = !every;
    secs.forEach(s => set(s, every));
    root.classList.toggle('ch-every', every);
    all.setAttribute('aria-pressed', String(every));
    all.querySelector('span').textContent = every ? 'أغلق الفصول' : 'افتح الصفحة كاملة';
  });
  if (bar) bar.hidden = false;
  root.classList.add('has-ch');
  go();
})();
