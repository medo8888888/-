// faq.html: search the questions and open the one a link points to (faq.html#q-fee).
// Arabic is compared without diacritics, and alef / ya / ta marbuta forms count as the same letter.
(function () {
  'use strict';
  var input = document.getElementById('faq-q');
  var none = document.getElementById('faq-none');
  var folds = Array.prototype.slice.call(document.querySelectorAll('.faq-list > details.fold'));
  if (!folds.length) return;

  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[ً-ْٰـ]/g, '')     // tashkeel and tatweel
      .replace(/[آأإ]/g, 'ا')      // alef forms -> alef
      .replace(/ى/g, 'ي')                     // alef maqsura -> ya
      .replace(/ة/g, 'ه')                     // ta marbuta -> ha
      .replace(/[^\w؀-ۿ$]+/g, ' ').trim();
  }
  var text = folds.map(function (d) { return norm(d.textContent); });
  var opened = new WeakSet();   // folds the search opened, to close them again when the search is cleared

  function apply() {
    // «الرسوم» also finds «رسوم»: a leading «ال» (and «وال» / «بال») is dropped from longer words
    var words = norm(input && input.value).split(' ').filter(Boolean)
      .map(function (w) { return w.length > 4 ? w.replace(/^[وب]?ال/, '') : w; });
    var shown = 0;
    folds.forEach(function (d, i) {
      var hit = words.every(function (w) { return text[i].indexOf(w) !== -1; });
      d.hidden = !hit;
      if (hit) shown++;
      if (words.length && hit && !d.open) { d.open = true; opened.add(d); }
      if (!words.length && opened.has(d)) { d.open = false; opened.delete(d); }
    });
    document.querySelectorAll('section.dp-sec').forEach(function (s) {
      var list = s.querySelector('.faq-list');
      if (list) s.hidden = !list.querySelector('details.fold:not([hidden])');
    });
    if (none) none.hidden = !words.length || shown > 0;
  }
  if (input) {
    input.addEventListener('input', apply);
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { input.value = ''; apply(); } });
  }

  function openHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    var el = document.getElementById(id);
    var d = el && (el.matches('details.fold') ? el : el.closest('details.fold'));
    if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); }
  }
  addEventListener('hashchange', openHash);
  openHash();
})();
