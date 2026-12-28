// The weeks of a programme as a path to walk (strong.html, leaders.html; markup: docpage.journey). Classic script.
//   [data-journey]            one stop per week, one panel at a time; arrow keys, «السابق» / «التالي»
//   yb:programme (event)      detail { running, starts_on } from yb_prog_public (0036): opens on this week while the round runs
//   [data-prog-status]        one live line per programme (home): open until a date, or running
//   details.jr-staff          a link to anything inside a folded paper opens it; printing opens them all
// Without this file every panel shows, one under the other. Nothing is saved or sent.
(() => {
  'use strict';
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const DAY = 864e5;

  $$('[data-journey]').forEach(box => {
    const total = Number(box.dataset.journey);
    const stops = $$('[data-jr-stop]', box), panels = $$('[data-jr-panel]', box);
    const prev = box.querySelector('[data-jr-prev]'), next = box.querySelector('[data-jr-next]'), now = box.querySelector('[data-jr-now]');
    let at = 1;
    const go = (n, focus) => {
      at = Math.min(total, Math.max(1, n));
      stops.forEach(s => {
        const k = Number(s.dataset.jrStop);
        s.classList.toggle('is-past', k < at);
        if (k === at) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
        s.tabIndex = k === at ? 0 : -1;
        if (k === at && focus) s.focus();
      });
      panels.forEach(p => { p.hidden = Number(p.dataset.jrPanel) !== at; });
      prev.disabled = at === 1; next.disabled = at === total;
    };
    box.classList.add('is-live');
    stops.forEach(s => {
      s.addEventListener('click', () => go(Number(s.dataset.jrStop)));
      s.addEventListener('keydown', e => {
        const d = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[e.key];   // right to left: left is forward
        if (d) { e.preventDefault(); go(at + (document.documentElement.dir === 'ltr' && /Left|Right/.test(e.key) ? -d : d), true); }
        if (e.key === 'Home') { e.preventDefault(); go(1, true); }
        if (e.key === 'End') { e.preventDefault(); go(total, true); }
      });
    });
    prev.addEventListener('click', () => go(at - 1));
    next.addEventListener('click', () => go(at + 1));
    go(1);
    // while a round runs, the page opens on this week
    window.addEventListener('yb:programme', e => {
      const d = e.detail || {};
      if (!d.running || !/^\d{4}-\d{2}-\d{2}$/.test(d.starts_on || '')) return;
      const [y, m, day] = d.starts_on.split('-').map(Number), t = new Date();
      const w = Math.floor(Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(y, m - 1, day)) / DAY) / 7) + 1;
      if (w < 1 || w > total) return;
      now.textContent = `الدفعة الحالية الآن في الأسبوع ${w}`; now.hidden = false;
      stops.forEach(s => s.classList.toggle('is-now', Number(s.dataset.jrStop) === w));
      go(w);
    });
  });

  // a link (from the page, the search or the assistant) to something inside a folded paper opens the paper first
  const reveal = () => {
    let el = null;
    try { el = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { return; }
    if (!el) return;
    let opened = false;
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) if (!d.open) { d.open = true; opened = true; }
    if (opened) requestAnimationFrame(() => el.scrollIntoView());
  };
  window.addEventListener('hashchange', reveal);
  reveal();
  let closed = [];
  window.addEventListener('beforeprint', () => { closed = $$('details.jr-staff:not([open])'); closed.forEach(d => { d.open = true; }); });
  window.addEventListener('afterprint', () => { closed.forEach(d => { d.open = false; }); closed = []; });

  // the live line: [data-prog-status="strong|leaders"] on the home page, and the path of leaders.html (strong.html asks in js/strong.js)
  const day = d => { const [y, m, n] = d.split('-').map(Number); return new Date(y, m - 1, n).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' }); };
  const ask = async () => {
    const YB = window.YB, lines = $$('[data-prog-status]'), lead = document.getElementById('l-path');
    if (!(lines.length || lead) || !YB || !YB.configured || !YB.rpc) return;
    let d = null;
    try { const r = await YB.rpc('yb_prog_public', {}); d = r && r.ok && r.data; } catch (e) { /* the page stands without it */ }
    if (!d) return;
    if (lead && d.leaders) window.dispatchEvent(new CustomEvent('yb:programme', { detail: d.leaders }));
    lines.forEach(p => {
      const k = p.dataset.progStatus, x = d[k];
      if (!x) return;
      const w = x.running ? 'الأسابيع جارية الآن.' : x.status === 'open' ? (k === 'strong' ? 'التسجيل مفتوح' : 'باب الترشيح مفتوح') + (x.apply_until ? ` حتى ${day(x.apply_until)}.` : '.') : '';
      p.textContent = w; p.hidden = !w;
    });
  };
  if (document.readyState === 'complete') ask(); else window.addEventListener('load', ask);
})();
