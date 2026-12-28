// strong.html — برنامج «المؤمن القوي» (tools/yanabee/page_strong.py). Classic script after js/comp.js and js/yb-api.js.
//   [data-copy="letter|ad"]  copies the letter / the ad as written in the PDF, with the blanks filled from the site
//                            (owner, 10 Dec 2026: "Use site's contact"): [رابط الاستمارة] -> this site's sign-up page,
//                            [التاريخ] -> the closing date the admin sets (yb_prog_public, migration 0034) or «يُعلن قريبًا»,
//                            [الرقم] / [البريد] -> «حسابي» on this site, [الاسم الكامل] -> «إدارة مشروع ينابيع».
//                            [اسم الجمعية / المؤسسة] stays for whoever sends the letter to fill.
//   [data-strong-status]     «التسجيل مفتوح …» / «التسجيل مغلق …» from yb_prog_public; stays hidden when the site is
//                            not connected, the read fails, or the admin has not opened a round.
//   [data-strong-try]        the card to try: four 0-5 marks drawn as a shape. Nothing is saved or sent.
//   [data-strong-impact]     the graduation projects finished so far, in three numbers (yb_prog_public.impact, 0036).
//   [data-print-strong]      prints the blank strength card only (comp.js __yanabeePrintOnly + strong.css @media print).
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const SIGNUP = new URL('account.html#strong', location.href).href;
  const SITE = new URL('./', location.href).href;
  const ACCOUNT = '«حسابي» في موقع ينابيع: ' + SITE;
  let deadline = null;   // 'YYYY-MM-DD' from the admin's open round

  const fmtDate = d => {
    try { return new Date(d + 'T12:00:00').toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return d; }
  };
  const fill = text => text
    .split('[رابط الاستمارة]').join(SIGNUP)
    .split('[التاريخ]').join(deadline ? fmtDate(deadline) : 'يُعلن قريبًا')
    .split('[الرقم]').join(ACCOUNT)
    .split('[البريد]').join(ACCOUNT)
    .split('[الاسم الكامل]').join('إدارة مشروع ينابيع');

  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* fall back */ }
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  $$('[data-copy-box]').forEach(box => {
    const b = $('[data-copy]', box), out = $('[data-copy-ok]', box), src = $('[data-copy-src]', box);
    if (!b || !src) return;
    b.addEventListener('click', async () => {
      const text = fill($$('p', src).map(p => p.textContent.trim()).join('\n\n'));
      const ok = await copyText(text);
      if (out) {
        out.textContent = ok ? 'نُسخ النص ✓' : 'لم يُنسخ؛ حدّد النص وانسخه يدويًا';
        clearTimeout(out._t); out._t = setTimeout(() => { out.textContent = ''; }, 4000);
      }
    });
  });

  $$('[data-print-strong]').forEach(b => b.addEventListener('click', () => {
    const d = b.closest('details'); if (d) d.open = true;
    if (window.__yanabeePrintOnly) window.__yanabeePrintOnly('print-strong'); else window.print();
  }));

  // the shape of the week: up the body, right the mind, down training and volunteering, left conduct
  $$('[data-strong-try]').forEach(box => {
    const ins = $$('[data-yt]', box), shape = $('[data-yt-shape]', box), sum = $('[data-yt-sum]', box), tip = $('[data-yt-tip]', box);
    const names = ins.map(i => $(`label[for="${i.id}"]`, box).textContent);
    const draw = () => {
      const v = ins.map(i => Number(i.value)), r = v.map(n => 6 + n / 5 * 84);
      shape.setAttribute('d', `M0 ${-r[0]}L${r[1]} 0 0 ${r[2]} ${-r[3]} 0Z`);
      ins.forEach((i, k) => { i.parentElement.querySelector('output').textContent = v[k]; });
      const total = v.reduce((a, b) => a + b, 0), low = Math.min(...v);
      sum.textContent = total;
      tip.textContent = total === 20 ? 'أسبوع مكتمل. ثبّته في الأسبوع القادم.' : `ابدأ الأسبوع القادم من: ${names[v.indexOf(low)]}.`;
    };
    ins.forEach(i => i.addEventListener('input', draw));
    draw();
  });

  async function status() {
    const box = $('[data-strong-status]');
    const YB = window.YB;
    if (!box || !YB || !YB.configured || !YB.rpc) return;
    let r = null;
    try { r = await YB.rpc('yb_prog_public', {}); } catch (e) { return; }
    const im = r && r.ok && r.data && r.data.impact, ib = $('[data-strong-impact]');
    if (im && im.projects && ib) {
      ib.textContent = `أثر مشاريع التخرج حتى الآن: ${im.projects} مشروع منجز، وصل إلى ${im.people} شخص، في ${im.hours} ساعة تطوع.`;
      ib.hidden = false;
    }
    const p = r && r.ok && r.data && r.data.strong;
    if (p) window.dispatchEvent(new CustomEvent('yb:programme', { detail: p }));
    if (!p || !p.status) return;
    const t = $('[data-strong-status-t]', box);
    if (p.status === 'open') {
      deadline = p.apply_until || null;
      t.textContent = 'التسجيل مفتوح' + (deadline ? ' — آخر موعد: ' + fmtDate(deadline) : '');
      box.classList.remove('closed');
    } else {
      t.textContent = 'التسجيل مغلق الآن' + (p.starts_on ? ' — يبدأ البرنامج: ' + fmtDate(p.starts_on) : '');
      box.classList.add('closed');
    }
    box.hidden = false;
  }
  status();
})();
