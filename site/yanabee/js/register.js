// register.html: team registration form (competition.txt c-form) + parent consent copies (c-consent).
// A draft in localStorage, a printable form, consent copies, copyable text, a WhatsApp link to the organisers' number.
// That form is for paper and sends nothing. Online (migration 0037): «اطلب دخول فريقك» sends the leader's short request
// (yb_entry_ask); «تابع طلبك» shows the admin's answer and then the team's link, who has written and the final send
// (yb_track_request, yb_entry_drop, yb_entry_send); ?join=CODE shows only the member's own form (yb_join_look / _write).
(() => {
  const WA = '905305175431'; // c-ad-how «للتسجيل والاستفسار: 05305175431» in international form without + (Turkey, 90)
  const KEY = 'yanabee-reg-draft';
  const MIN = 5, MAX = 7;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const form = $('[data-reg]');
  if (!form) return;
  const body = $('[data-members]', form);
  const count = $('[data-member-count]', form);
  const addBtn = $('[data-add-member]', form);
  const errBox = $('[data-errors]', form);
  const saved = $('[data-saved]', form);
  const done = $('[data-done]');
  const F = n => form.elements[n];
  const trashIcon = ($('[data-clear] svg') || {}).outerHTML || '×';
  const YBX = window.YB;
  const ONLINE = !!(YBX && YBX.configured);
  const SENT_KEY = 'yanabee-reg-sent';

  /* ---------------- member rows ---------------- */
  const row = (m = {}) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td></td>'
      + '<td><input type="text" data-m="n" autocomplete="off" aria-label="الاسم الثلاثي"></td>'
      + '<td><input type="number" data-m="a" min="1" inputmode="numeric" aria-label="العمر"></td>'
      + '<td><input type="tel" data-m="c" autocomplete="off" aria-label="رقم التواصل / ولي الأمر"></td>'
      + '<td><button type="button" class="mdel" aria-label="احذف هذا العضو">' + trashIcon + '</button></td>';
    $('[data-m="n"]', tr).value = m.n || '';
    $('[data-m="a"]', tr).value = m.a || '';
    $('[data-m="c"]', tr).value = m.c || '';
    return tr;
  };
  const rows = () => $$('tr', body);
  const members = () => rows().map(tr => ({ n: $('[data-m="n"]', tr).value.trim(), a: $('[data-m="a"]', tr).value.trim(), c: $('[data-m="c"]', tr).value.trim() }));
  const named = () => members().filter(m => m.n);

  const renumber = () => {
    const rs = rows();
    rs.forEach((tr, i) => {
      tr.cells[0].textContent = i + 1;
      tr.classList.toggle('is-leader', i === 0);
      const del = $('.mdel', tr);
      del.disabled = rs.length <= MIN || i === 0;
      $('[data-m="n"]', tr).readOnly = i === 0;
      if (i === 0) $('[data-m="n"]', tr).title = 'اسم القائد يُكتب في خانة «اسم قائد الفريق»';
    });
    addBtn.disabled = rs.length >= MAX;
    const n = named().length;
    count.textContent = `${n} من ${rs.length} أعضاء مكتوبة أسماؤهم · المطلوب من ${MIN} إلى ${MAX} شاملًا القائد`;
    count.classList.toggle('bad', n < MIN || n > MAX);
  };

  // The members' names feed every nominee list; a chosen name stays chosen while it exists.
  const fillSelects = () => {
    const names = named().map(m => m.n);
    $$('select[data-member-select]', form).forEach(sel => {
      // data-want holds a choice restored from the draft (or whose name is being edited) until the name exists.
      const want = sel.dataset.want || sel.value;
      const first = sel.options[0].cloneNode(true);
      sel.replaceChildren(first, ...names.map(n => new Option(n, n)));
      sel.value = names.includes(want) ? want : '';
      if (sel.value) delete sel.dataset.want; else if (want) sel.dataset.want = want;
    });
  };

  const syncLeader = () => {
    const first = rows()[0];
    if (first) $('[data-m="n"]', first).value = F('leader').value.trim();
  };

  const refresh = () => { syncLeader(); renumber(); fillSelects(); };

  addBtn.addEventListener('click', () => {
    if (rows().length >= MAX) return;
    const tr = row();
    body.append(tr);
    refresh();
    $('[data-m="n"]', tr).focus();
    save();
  });
  body.addEventListener('click', e => {
    const del = e.target.closest('.mdel');
    if (!del || del.disabled) return;
    del.closest('tr').remove();
    refresh();
    save();
  });

  /* ---------------- draft (this browser only) ---------------- */
  let timer = 0;
  const snapshot = () => {
    const f = {};
    [...form.elements].forEach(el => {
      if (!el.name) return;
      f[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return { f, m: members() };
  };
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(snapshot()));
        const t = new Date();
        saved.textContent = `حُفظت المسودة على هذا الجهاز ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      } catch (e) { saved.textContent = 'لا يمكن حفظ المسودة في هذا المتصفح؛ أكمل الاستمارة واطبعها الآن.'; }
    }, 400);
  };
  const load = () => {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { d = null; }
    const ms = d && Array.isArray(d.m) && d.m.length ? d.m.slice(0, MAX) : [];
    while (ms.length < MIN) ms.push({});
    body.replaceChildren(...ms.map(row));
    if (d && d.f) {
      Object.entries(d.f).forEach(([k, v]) => {
        const el = F(k);
        if (!el || el instanceof RadioNodeList) return;
        if (el.type === 'checkbox') el.checked = !!v;
        else if (el.tagName === 'SELECT') el.dataset.want = v || '';
        else el.value = v;
      });
      saved.textContent = 'استُعيدت مسودتك المحفوظة على هذا الجهاز.';
    }
    refresh();
  };

  form.addEventListener('input', e => {
    if (e.target.name === 'leader' || e.target.dataset.m === 'n') refresh();
    if (e.target.getAttribute('aria-invalid')) e.target.removeAttribute('aria-invalid');
    save();
  });
  form.addEventListener('change', e => {
    if (e.target.matches('select[data-member-select]')) delete e.target.dataset.want;
    save();
  });

  $('[data-clear]', form).addEventListener('click', () => {
    if (!confirm('مسح كل ما كتبته في الاستمارة من هذا الجهاز؟')) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ }
    form.reset();
    $$('select[data-member-select]', form).forEach(s => { delete s.dataset.want; });
    body.replaceChildren(...Array.from({ length: MIN }, () => row()));
    refresh();
    errBox.hidden = true;
    done.hidden = true;
    saved.textContent = 'مُسحت البيانات.';
  });

  /* ---------------- checks ---------------- */
  const digits = s => s.replace(/[^\d٠-٩۰-۹]/g, '');
  const validate = () => {
    const errs = [];
    const bad = (el, msg) => { if (el) el.setAttribute('aria-invalid', 'true'); errs.push({ el, msg }); };
    $$('[aria-invalid]', form).forEach(el => el.removeAttribute('aria-invalid'));
    if (!F('team').value.trim()) bad(F('team'), 'اكتب اسم الفريق.');
    if (!F('leader').value.trim()) bad(F('leader'), 'اكتب اسم قائد الفريق.');
    if (digits(F('phone').value).length < 7) bad(F('phone'), 'اكتب رقم تواصل صحيحًا للقائد.');
    const em = F('email').value.trim();
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) bad(F('email'), 'البريد الإلكتروني غير صحيح، أو اتركه فارغًا.');
    const rs = rows();
    const ms = members();
    const n = ms.filter(m => m.n).length;
    if (n < MIN || n > MAX) bad($('[data-m="n"]', rs.find((tr, i) => !ms[i].n) || rs[0]), `عدد الأعضاء ${n}؛ المطلوب من ${MIN} إلى ${MAX} شاملًا القائد.`);
    ms.forEach((m, i) => {
      if (!m.n) return;
      const tr = rs[i];
      if (!m.a) bad($('[data-m="a"]', tr), `اكتب عمر العضو ${i + 1} (${m.n}).`);
      else if (!(+m.a > 0 && +m.a < 100)) bad($('[data-m="a"]', tr), `عمر العضو ${i + 1} (${m.n}) يبدو غير صحيح.`);
      if (digits(m.c).length < 7) bad($('[data-m="c"]', tr), `اكتب رقم تواصل العضو ${i + 1} (${m.n}) أو رقم ولي أمره.`);
    });
    const seen = new Set();
    ms.forEach((m, i) => { if (m.n && seen.has(m.n)) bad($('[data-m="n"]', rs[i]), `الاسم «${m.n}» مكرر في الجدول.`); seen.add(m.n); });
    ['rec1', 'rec2', 'chess'].forEach(k => { if (!F(k).value) bad(F(k), `اختر ${F(k).closest('.f').querySelector('.f-l').textContent.replace('*', '').trim()}.`); });
    if (F('rec1').value && F('rec1').value === F('rec2').value) bad(F('rec2'), 'المرشح الأول والمرشح الثاني للتسميع يجب أن يكونا عضوين مختلفين.');
    $$('input[type=checkbox][required]', form).forEach(c => { if (!c.checked) bad(c, 'وافق على التعهد: ' + c.closest('.chk').textContent.trim()); });
    return errs;
  };

  const minors = () => named().filter(m => !m.a || +m.a < 18);
  const summary = () => {
    const ms = named();
    return `فريق «${F('team').value.trim()}» بقيادة ${F('leader').value.trim()}، ${ms.length} أعضاء. `
      + `يحتاج ${minors().length} منهم إلى موافقة ولي الأمر. اطبع الاستمارة والموافقات وسلّمها لمسؤول التسجيل مع الرسوم.`;
  };

  form.addEventListener('submit', e => {
    e.preventDefault();
    const errs = validate();
    if (errs.length) {
      errBox.replaceChildren();
      const h = document.createElement('b');
      h.textContent = `راجع ${errs.length === 1 ? 'ملاحظة واحدة' : errs.length + ' ملاحظات'} قبل الطباعة:`;
      const ul = document.createElement('ul');
      errs.forEach(x => { const li = document.createElement('li'); li.textContent = x.msg; ul.append(li); });
      errBox.append(h, ul);
      errBox.hidden = false;
      done.hidden = true;
      const first = errs.find(x => x.el);
      if (first) { first.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); first.el.focus({ preventScroll: true }); }
      return;
    }
    errBox.hidden = true;
    $('[data-done-sum]', done).textContent = summary();
    const wa = $('[data-wa]', done);
    if (WA) { wa.href = `https://wa.me/${WA}?text=${encodeURIComponent(text())}`; wa.hidden = false; $('[data-wa-note]', done).hidden = true; }
    done.hidden = false;
    done.scrollIntoView({ block: 'center', behavior: 'smooth' });
    done.focus({ preventScroll: true });
    save();
  });

  /* ---------------- outputs: text, form print, consent print ---------------- */
  const label = n => { const el = F(n); const l = el && el.closest('.f'); return l ? l.querySelector('.f-l').textContent.replace('*', '').trim() : n; };
  const text = () => {
    const lines = ['طلب تسجيل فريق · المسابقة الأولى (سورة الصف) · مشروع ينابيع', ''];
    ['team', 'leader', 'phone', 'email', 'area'].forEach(n => { if (F(n).value.trim()) lines.push(`${label(n)} ${F(n).value.trim()}`); });
    lines.push('', 'الأعضاء:');
    named().forEach((m, i) => lines.push(`${i + 1}. ${m.n} · ${m.a || '—'} سنة · ${m.c || '—'}${i === 0 ? ' (القائد)' : ''}`));
    lines.push('');
    ['rec1', 'rec2', 'chess', 'coord'].forEach(n => { if (F(n).value) lines.push(`${label(n)} ${F(n).value}`); });
    if (F('idea').value.trim()) lines.push(`${label('idea')} ${F('idea').value.trim()}`);
    lines.push('', 'وافق القائد على تعهد الفريق.');
    return lines.join('\n');
  };

  const printOnly = window.__yanabeePrintOnly || (cls => {
    document.body.classList.add(cls);
    const off = () => { document.body.classList.remove(cls); removeEventListener('afterprint', off); };
    addEventListener('afterprint', off);
    window.print();
  });

  $('[data-print-form]', done).addEventListener('click', () => printOnly('print-form'));

  const tpl = $('[data-consent-tpl]');
  const area = $('[data-consent-print]');
  const consentCopies = list => {
    area.replaceChildren(...list.map(m => {
      const c = tpl.cloneNode(true);
      c.removeAttribute('data-consent-tpl');
      c.classList.remove('rv');
      c.classList.add('in');
      const put = (k, v) => { const i = $(`i[data-k="${k}"]`, c); if (i && v) i.textContent = v; };
      put(0, m.n);
      put(2, m.team);
      put(5, m.c);
      return c;
    }));
  };
  $('[data-print-consent]', done).addEventListener('click', () => {
    const team = F('team').value.trim();
    const list = minors().map(m => ({ ...m, team }));
    consentCopies(list.length ? list : [{ team }]);
    printOnly('print-consent');
  });
  const blank = $('[data-print-blank]');
  if (blank) blank.addEventListener('click', () => { consentCopies([{}]); printOnly('print-consent'); });

  $('[data-copy]', done).addEventListener('click', async e => {
    const b = e.currentTarget;
    const span = $('span', b);
    const old = span.textContent;
    const t = text();
    let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (err) {
      const ta = document.createElement('textarea');
      ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (err2) { ok = false; }
      ta.remove();
    }
    span.textContent = ok ? 'نُسخ النص' : 'تعذّر النسخ';
    setTimeout(() => { span.textContent = old; }, 2200);
  });

  /* ---------------- online: the short request ---------------- */
  const readSent = () => { try { const v = JSON.parse(localStorage.getItem(SENT_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const writeSent = list => { try { localStorage.setItem(SENT_KEY, JSON.stringify(list.slice(0, 5))); } catch (e) { /* storage blocked */ } };
  const fmtRef = ref => (window.YBChecklist ? YBChecklist.fmtRef(ref) : ref);
  const waSent = (team, ref) => `https://wa.me/${WA}?text=${encodeURIComponent(`السلام عليكم، طلبنا دخول ${teamName(team)} في مسابقة ينابيع. رقم الطلب: ${fmtRef(ref)}`)}`;
  const teamName = n => (/^فريق\s/.test(n) ? `«${n}»` : `فريق «${n}»`);
  const offline = r => r.error === 'network' || r.error === 'timeout';
  const elx = (tag, attrs, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (v === null || v === undefined || v === false) return; if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v); });
    kids.forEach(k => { if (k !== null && k !== undefined) n.append(k); });
    return n;
  };
  // a button that copies text and says so for two seconds
  const copyBtn = (text, label, did, attrs) => {
    const b = elx('button', { type: 'button', class: 'btn btn-ghost btn-sm', ...attrs }, elx('span', { text: label }));
    b.addEventListener('click', async () => {
      let okc = false;
      try { await navigator.clipboard.writeText(text); okc = true; } catch (e) { okc = false; }
      b.firstChild.textContent = okc ? did : 'تعذّر النسخ';
      setTimeout(() => { b.firstChild.textContent = label; }, 2200);
    });
    return b;
  };
  // the site's one install button (js/pwa.js shows it only where the browser can install)
  const installBtn = () => elx('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-pwa-install': true, hidden: true }, elx('span', { text: 'ثبّت التطبيق على هاتفك' }));
  const showInstall = () => { if (window.YBPWA && YBPWA.refresh) YBPWA.refresh(); };
  const say = (box, text, el) => { box.textContent = text; box.hidden = !text; if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } };
  const busy = async (btn, text, fn) => {
    const l = $('span', btn), old = l.textContent;
    btn.disabled = true; l.textContent = text;
    try { return await fn(); } finally { btn.disabled = false; l.textContent = old; }
  };

  const ask = $('[data-ask]');
  const sentBox = $('[data-sent]');
  const showSent = (team, ref, phone, again) => {
    const more = elx('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-ask-more': true }, elx('span', { text: 'اطلب لفريق آخر' }));
    more.addEventListener('click', () => { sentBox.hidden = true; ask.reset(); ask.hidden = false; ask.elements.team.focus(); });
    sentBox.replaceChildren(
      elx('h3', { text: again ? 'وصل طلبكم من قبل: هذا رقمه' : 'وصل طلبكم، والآن ننتظر موافقة الإدارة' }),
      elx('div', { class: 'sent-ref' }, elx('span', { text: 'رقم الطلب' }), elx('b', { 'data-ref': true, text: fmtRef(ref) }), copyBtn(fmtRef(ref), 'انسخ الرقم', 'نُسخ الرقم', { 'data-copy-ref': true })),
      elx('p', { class: 'f-hint', text: 'احتفظ بالرقم. تجد جواب الإدارة في «تابع طلبك» على هذه الصفحة، وحين توافق يظهر هناك رابط فريقك.' }),
      elx('div', { class: 'btns' },
        elx('a', { class: 'btn btn-ghost btn-sm', href: waSent(team, ref), target: '_blank', rel: 'noopener', 'data-wa-sent': true }, elx('span', { text: 'أبلغ الإدارة عبر واتساب' })), installBtn(), more));
    ask.hidden = true;
    sentBox.hidden = false;
    showInstall();
    sentBox.focus({ preventScroll: true });
    sentBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  if (ask) {
    ask.hidden = !ONLINE;
    $('[data-ask-off]').hidden = ONLINE;
    ask.addEventListener('input', e => { e.target.removeAttribute('aria-invalid'); $('[data-ask-err]', ask).hidden = true; });
    ask.addEventListener('submit', async e => {
      e.preventDefault();
      const A = ask.elements, err = $('[data-ask-err]', ask), v = n => A[n].value.trim(), age = +digits(v('age'));
      $$('[aria-invalid]', ask).forEach(el => el.removeAttribute('aria-invalid'));
      const bad = v('team').length < 2 ? ['team', 'اكتب اسم الفريق.'] : v('leader').length < 2 ? ['leader', 'اكتب اسم قائد الفريق.']
        : !(age >= 4 && age <= 100) ? ['age', 'اكتب عمر القائد.'] : digits(v('phone')).length < 7 ? ['phone', 'اكتب رقم تواصل صحيحًا للقائد.']
        : !A.pledges.checked ? ['pledges', 'اقرأ تعهد الفريق ووافق عليه.'] : null;
      if (bad) return say(err, bad[1], A[bad[0]]);
      say(err, '');
      const p = { team: v('team'), leader: v('leader'), age, phone: v('phone'), area: v('area') || null, pledges: true };
      const r = await busy($('button[type=submit]', ask), 'جارٍ الإرسال…', () => YBX.rpc('yb_entry_ask', { p }));
      if (!r.ok || !r.data || !r.data.ref) return say(err, offline(r) ? 'لم يُرسل الطلب: تحقق من الاتصال ثم أرسله مرة أخرى.' : YBX.errorText(r));
      writeSent([{ ref: r.data.ref, team: p.team, phone: p.phone, at: new Date().toISOString() }, ...readSent().filter(x => x.ref !== r.data.ref)]);
      showSent(p.team, r.data.ref, p.phone, !!r.data.duplicate);
      runTrack(r.data.ref, p.phone);
      paintMine();
    });
  }

  /* ---------------- after the admin agrees: the team's link, who has written, the final send ---------------- */
  const entryCard = e => {
    const no = e.status === 'declined';
    return elx('div', { class: 'ent' + (no ? ' is-no' : ''), 'data-entry': e.status },
      elx('b', { text: teamName(e.team) }),
      elx('p', { text: no ? 'لم توافق الإدارة على دخول الفريق.' : 'الطلب عند إدارة المسابقة، ولم تُجب بعد. حين توافق يظهر هنا رابط فريقك.' }),
      no && e.note ? elx('q', { text: e.note }) : null,
      no ? elx('p', { class: 'f-hint', text: 'يمكنك إرسال طلب جديد بعد معالجة الملاحظة، أو مراسلة الإدارة.' }) : null);
  };
  const NOM = [['reciter', 'المرشح الأول للتسميع'], ['reserve', 'المرشح الثاني للتسميع'], ['chess', 'لاعب الشطرنج'], ['coord', 'منسق المبادرات (اختياري)']];
  const fillPanel = (fill, ref, phone) => {
    const ms = fill.members || [], n = ms.length, link = new URL('register.html?join=' + encodeURIComponent(fill.code), location.href).href;
    const err = elx('p', { class: 'ferr', role: 'alert', hidden: true, 'data-fill-err': true });
    const again = () => runTrack(ref, phone);
    const list = elx('ol', { class: 'fill-l' }, ...ms.map(m => {
      const li = elx('li', { 'data-member': m.id }, elx('span', { text: m.name }), m.leader ? elx('small', { text: 'القائد' }) : m.minor ? elx('small', { text: 'يحتاج إلى موافقة ولي أمره' }) : null);
      if (!m.leader) {
        const b = elx('button', { type: 'button', class: 'fill-x', 'aria-label': `احذف ${m.name}`, title: 'احذف' }, elx('span', { text: '×' }));
        b.addEventListener('click', async () => {
          if (!confirm(`حذف «${m.name}» من الفريق؟ يستطيع كتابة بياناته من جديد من رابط الفريق.`)) return;
          const r = await YBX.rpc('yb_entry_drop', { ref, phone, member_id: m.id });
          if (!r.ok) return say(err, YBX.errorText(r));
          again();
        });
        li.append(b);
      }
      return li;
    }));
    const box = elx('div', { class: 'fill', 'data-fill': true },
      elx('h3', { text: 'وافقت الإدارة. فريقك في المسابقة' }),
      elx('p', { text: 'أرسل هذا الرابط إلى أعضاء فريقك، ويكتب كل واحد بياناته بنفسه.' }),
      elx('div', { class: 'fill-link' }, elx('code', { dir: 'ltr', text: link, 'data-join-link': true })),
      elx('div', { class: 'btns' },
        elx('a', { class: 'btn btn-primary btn-sm', target: '_blank', rel: 'noopener', 'data-share': true,
          href: `https://wa.me/?text=${encodeURIComponent(`انضم إلى فريقنا في مسابقة ينابيع واكتب بياناتك من هنا:\n${link}`)}` }, elx('span', { text: 'أرسله عبر واتساب' })),
        copyBtn(link, 'انسخ الرابط', 'نُسخ الرابط', { 'data-copy-link': true })),
      elx('h4', { text: `كتب بياناته: ${n} من ${MIN} إلى ${MAX}` }), list);
    if (n < MIN) box.append(elx('p', { class: 'f-hint', 'data-fill-need': true, text: `يكتمل الفريق حين يكتب ${MIN - n === 1 ? 'عضو واحد' : MIN - n === 2 ? 'عضوان' : MIN - n + ' أعضاء'} بعد.` }));
    else {
      const f = elx('form', { class: 'fill-send', novalidate: true, 'data-fill-send': true }, elx('h4', { text: 'من يمثّل الفريق؟' }),
        elx('div', { class: 'fgrid' }, ...NOM.map(([k, l]) => {
          const sel = elx('select', { name: k }, new Option('— اختر —', ''), ...ms.map(m => new Option(m.name, m.id, false, (m.roles || []).includes(k))));
          return elx('label', { class: 'f' }, elx('span', { class: 'f-l', text: l }), sel);
        })),
        elx('p', { class: 'f-hint', text: 'بعد الإرسال تُقفل القائمة، وتراجع الإدارة الموافقات والرسوم ثم تعتمد الفريق.' }),
        elx('button', { type: 'submit', class: 'btn btn-primary' }, elx('span', { text: 'اكتمل الفريق: أرسله للاعتماد' })));
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const v = k => f.elements[k].value || null;
        if (!v('reciter') || !v('reserve') || !v('chess')) return say(err, 'اختر المرشحَين للتسميع ولاعب الشطرنج.');
        if (v('reciter') === v('reserve')) return say(err, 'اختر عضوين مختلفين للتسميع.');
        const r = await busy($('button', f), 'جارٍ الإرسال…', () => YBX.rpc('yb_entry_send', { ref, phone, reciter: v('reciter'), reserve: v('reserve'), chess: v('chess'), coord: v('coord') }));
        if (!r.ok) return say(err, offline(r) ? 'لم يُرسل: تحقق من الاتصال ثم أعد المحاولة.' : YBX.errorText(r));
        again();
      });
      box.append(f);
    }
    box.append(err);
    return box;
  };

  /* ---------------- «تابع طلبك» ---------------- */
  const tBox = $('[data-track]');
  const tForm = $('[data-track-form]');
  const tOut = $('[data-track-out]');
  const tErr = $('[data-track-err]');
  const mine = $('[data-track-mine]');
  async function runTrack(ref, phone, scroll) {
    if (!tForm) return;
    tForm.elements.ref.value = fmtRef(String(ref).replace(/[^A-Za-z0-9]/g, '').toUpperCase().replace(/^YN(?=.{8}$)/, ''));
    tForm.elements.tphone.value = phone;
    if (scroll) tBox.scrollIntoView({ block: 'start', behavior: 'smooth' });
    tErr.hidden = true;
    tOut.replaceChildren(elx('p', { class: 'f-hint', text: 'جارٍ البحث عن الطلب…' }));
    const r = await YBX.rpc('yb_track_request', { ref: String(ref), phone: String(phone) });
    if (!r.ok || !r.data || !(r.data.team || r.data.entry)) {
      tOut.replaceChildren();
      tErr.textContent = r.error === 'not_found'
        ? 'لم نجد طلبًا بهذا الرقم وهذا الهاتف. اكتبهما كما ظهرا عند الإرسال.'
        : YBX.errorText(r);
      tErr.hidden = false;
      return;
    }
    if (r.data.entry) { tOut.replaceChildren(entryCard(r.data.entry)); return; }
    const c = r.data.team;
    tOut.replaceChildren(...(r.data.fill ? [fillPanel(r.data.fill, String(ref), String(phone))] : []), YBChecklist.render(c, { claim: true, claimHref: `account.html?claim=${encodeURIComponent(c.ref || ref)}` }));
  }
  function paintMine() {
    if (!mine) return;
    const list = readSent();
    mine.hidden = !list.length;
    mine.replaceChildren(...(list.length ? [elx('small', { text: 'طلبات أُرسلت من هذا الجهاز:' })].concat(list.map(x => {
      const b = elx('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-mine': x.ref }, elx('span', { text: `${x.team} · ${fmtRef(x.ref)}` }));
      b.addEventListener('click', () => runTrack(x.ref, x.phone));
      return b;
    })) : []));
  }
  if (tBox) {
    if (!ONLINE) {
      tForm.hidden = true;
      $('[data-track-off]').hidden = false;
    } else {
      paintMine();
      tForm.addEventListener('submit', e => {
        e.preventDefault();
        const ref = tForm.elements.ref.value.trim(), ph = tForm.elements.tphone.value.trim();
        if (!ref || digits(ph).length < 7) { tErr.textContent = 'اكتب رقم الطلب ورقم هاتف القائد.'; tErr.hidden = false; return; }
        runTrack(ref, ph);
      });
      const qref = new URLSearchParams(location.search).get('ref');
      if (qref) tForm.elements.ref.value = qref.slice(0, 16);
    }
  }

  /* ---------------- the paper form is folded: open it for a draft, a link to it, or a site without a backend ---------------- */
  const paper = $('[data-paper]');
  const unfold = () => { if (location.hash === '#c-form' || $('#c-form ' + (/^#[\w-]+$/.test(location.hash) ? location.hash : '#none'))) { paper.open = true; $('#c-form').scrollIntoView(); } };
  let drafted = false;
  try { drafted = !!localStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  if (drafted || !ONLINE) paper.open = true;
  unfold();
  window.addEventListener('hashchange', unfold);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('a[href="#c-form"]')) paper.open = true; }, true);

  /* ---------------- ?join=CODE: one member writes their own details ---------------- */
  const code = (new URLSearchParams(location.search).get('join') || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12).toUpperCase();
  const jBox = $('[data-join]');
  if (jBox && code) {
    [...jBox.parentElement.children].forEach(el => { if (el !== jBox && !el.matches('.print-area')) el.hidden = true; });
    jBox.hidden = false;
    document.documentElement.classList.add('is-join');
    const jf = $('[data-join-form]', jBox), J = jf.elements, sub = $('[data-join-s]', jBox), ttl = $('[data-join-t]', jBox), num = $('[data-join-n]', jBox), okBox = $('[data-join-ok]', jBox), err = $('[data-join-err]', jBox);
    let team = '';
    const count = n => { num.textContent = `كتب بياناته ${n} من ${MAX}`; };
    const minor = () => { const a = +digits(J.age.value); return a >= 4 && a < 18; };
    const paint = () => { $('[data-minor]', jf).hidden = !minor(); $('[data-phone-l]', jf).textContent = minor() ? 'رقم هاتف ولي أمرك' : 'رقم هاتفك'; };
    J.age.addEventListener('input', paint);
    jf.addEventListener('input', e => { e.target.removeAttribute('aria-invalid'); err.hidden = true; });
    const look = async () => {
      if (!ONLINE) { sub.textContent = 'هذه الصفحة غير متاحة في هذه النسخة من الموقع.'; return; }
      const r = await YBX.rpc('yb_join_look', { code });
      if (!r.ok) {
        sub.textContent = r.error === 'team_not_found' ? 'هذا الرابط غير صحيح. اطلب من قائد فريقك أن يرسله من جديد.' : YBX.errorText(r);
        if (offline(r)) { const b = elx('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-join-retry': true }, elx('span', { text: 'أعد المحاولة' })); b.addEventListener('click', () => { b.remove(); look(); }); sub.after(b); }
        return;
      }
      const d = r.data;
      team = d.team;
      ttl.textContent = `أهلًا بك في ${teamName(team)}`;
      count(d.members);
      sub.textContent = d.state === 'open' ? 'اكتب بياناتك لتنضم إلى فريقك.' : d.state === 'full' ? 'اكتمل عدد أعضاء هذا الفريق. راجع قائد فريقك.' : 'أُرسلت قائمة هذا الفريق ولم تعد تقبل أعضاء جددًا. راجع قائد فريقك.';
      jf.hidden = d.state !== 'open';
    };
    jf.addEventListener('submit', async e => {
      e.preventDefault();
      const v = n => J[n].value.trim(), age = +digits(v('age'));
      $$('[aria-invalid]', jf).forEach(el => el.removeAttribute('aria-invalid'));
      const bad = !/\S+\s+\S+/.test(v('name')) ? ['name', 'اكتب اسمك الثلاثي.'] : !(age >= 4 && age <= 100) ? ['age', 'اكتب عمرك.']
        : minor() && v('guardian').length < 2 ? ['guardian', 'اكتب اسم ولي أمرك.'] : digits(v('phone')).length < 7 ? ['phone', minor() ? 'اكتب رقم هاتف ولي أمرك.' : 'اكتب رقم هاتفك.'] : null;
      if (bad) return say(err, bad[1], J[bad[0]]);
      say(err, '');
      const p = { name: v('name'), age, phone: v('phone'), guardian: minor() ? v('guardian') : null };
      const r = await busy($('button[type=submit]', jf), 'جارٍ الحفظ…', () => YBX.rpc('yb_join_write', { code, p }));
      if (!r.ok) return say(err, r.error === 'duplicate_member' ? 'هذا الاسم مكتوب في الفريق من قبل. إن كنت كتبته أنت فقد وصل.' : offline(r) ? 'لم تُحفظ البيانات: تحقق من الاتصال ثم أعد المحاولة.' : YBX.errorText(r));
      const d = r.data, kid = !!d.minor;
      count(d.members);
      const print = elx('button', { type: 'button', class: 'btn btn-primary btn-sm', 'data-join-print': true }, elx('span', { text: 'اطبع ورقة الموافقة' }));
      print.addEventListener('click', () => { consentCopies([{ n: p.name, team, c: p.phone }]); printOnly('print-consent'); });
      const other = elx('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-join-more': true }, elx('span', { text: 'اكتب بيانات عضو آخر' }));
      other.addEventListener('click', () => { jf.reset(); paint(); okBox.hidden = true; jf.hidden = false; J.name.focus(); });
      okBox.replaceChildren(
        elx('h2', { text: `وصلت بياناتك يا ${p.name.split(/\s+/)[0]}` }),
        elx('p', { text: kid ? 'بقيت خطوة واحدة: يوقّع ولي أمرك ورقة الموافقة، وتسلّمها لقائد فريقك.' : 'انتهيت. قائد فريقك يكمل الباقي.' }),
        elx('div', { class: 'btns' }, kid ? print : null, d.members < MAX ? other : null,
          d.linked ? null : elx('a', { class: 'btn btn-ghost btn-sm', href: 'account.html#signup' }, elx('span', { text: 'أنشئ حسابك' })), installBtn()));
      jf.hidden = true;
      sub.textContent = '';
      okBox.hidden = false;
      showInstall();
      okBox.focus();
    });
    look();
  }

  load();
})();
