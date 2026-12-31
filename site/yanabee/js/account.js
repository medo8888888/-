// account.html — حسابي: sign-up, login, password reset and one screen per role (admin, team leader, member, parent).
// Data layer = window.YB (js/yb-api.js, Supabase). Classic script (IIFE, no libraries). Contract: docs/YANABEE_APP.md.
// Privacy: a child's name is drawn only on the leader's, the member's own team's, the linked parent's and the admin's screens.
// Nothing here logs, puts a name or a token in a URL, or stores a token/password (yb-api.js keeps the session). The only
// storage written is the registration draft 'yanabee-reg-draft' (this device only, the same one js/register.js reads).
// Every piece of user data is put in the page with textContent, never as HTML.
(() => {
  'use strict';
  const YB = window.YB;
  const root = document.querySelector('[data-account-root]');
  if (!root) return;
  const live = document.querySelector('[data-live]');

  let DATA = { icons: {}, words: {} };
  try { DATA = JSON.parse(document.getElementById('acct-data').textContent) || DATA; } catch (e) { /* the page still works without the icons */ }
  const W = DATA.words || {};

  /* ------------------------------------------------------------------ constants (chrome) */
  const MIN = 5, MAX = 7, EXPECTED = 12, DRAFT_KEY = 'yanabee-reg-draft', POLL_MS = 20000;
  // the owner's words for the registration states (requirements table: متابعة التسجيل)
  const STATUS = { draft: 'مسودة', submitted: 'قيد المراجعة', returned: 'مطلوب تعديل', approved: 'معتمد', rejected: 'مرفوض' };
  const ROLE = { admin: 'الإدارة', officer: 'مسؤول مسابقة', leader: 'قائد الفريق', member: 'عضو', parent: 'ولي أمر' };
  const COMPS = { registration: 'التسجيل ومراجعة الفرق', football: 'دوري كرة القدم', chess: 'بطولة الشطرنج', projects: 'المشاريع والمبادرات',
    hifz: 'الحفظ', fahm: 'الفهم', workshops: 'الورش' };
  const INBOX_MS = 30000;   // and at once when a phone alert reaches this browser, or when the person comes back to the page
  const offEv = e => !!e && (e.status === 'cancelled' || e.status === 'postponed');   // no time to count down to (0025: postponed)
  const SESSION_ERRS = { jwt_expired: 1, not_authenticated: 1, session_expired: 1, refresh_token_not_found: 1 };
  const FOOT = { not_drawn: 'لم تُجرَ القرعة بعد', group: 'في دور المجموعات', tie: 'تساوٍ على صدارة المجموعة، ينتظر قرار اللجنة',
    qualified: 'متأهل إلى الدور النهائي', final: 'في الدور النهائي', first: 'المركز الأول', second: 'المركز الثاني', third: 'المركز الثالث', out: 'خرج من المنافسة' };
  const CHESS = { none: 'لم يبدأ بعد', r1: 'في الدور الأول', r2: 'في الدور الثاني', rr: 'في الدور الثالث', final: 'في المباراة النهائية',
    first: 'المركز الأول', second: 'المركز الثاني', third: 'المركز الثالث', out: 'خرج من المنافسة' };
  const CHESS_ROUND = { r1: 'الدور الأول', r2: 'الدور الثاني', rr: 'الدور الثالث', final: 'المباراة النهائية' };
  const STAGE = { group: 'دور المجموعات', final: 'الدور النهائي' };

  /* ------------------------------------------------------------------ tiny DOM helpers */
  let uidN = 0;
  const uid = p => `${p}-${++uidN}`;
  const PROPS = { value: 1, checked: 1, disabled: 1, hidden: 1, required: 1, selected: 1, readOnly: 1, tabIndex: 1, open: 1 };
  // replaceChildren that skips null / false / undefined (the browser would print them as text)
  const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  function h(tag, a, ...kids) {
    const e = document.createElement(tag);
    if (a) {
      for (const k in a) {
        const v = a[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
        else if (PROPS[k]) e[k] = v;
        else e.setAttribute(k, v === true ? '' : String(v));
      }
    }
    kids.flat(Infinity).forEach(c => { if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function icon(name) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('class', 'i');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.9');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('data-i', name);
    // the paths are produced by the page builder from core.ICONS (not user data); they are parsed as SVG, never as page HTML
    try {
      const doc = new DOMParser().parseFromString('<svg xmlns="' + SVGNS + '">' + (DATA.icons[name] || '') + '</svg>', 'image/svg+xml');
      Array.from(doc.documentElement.childNodes).forEach(n => s.append(document.importNode(n, true)));
    } catch (e) { /* no icon is not an error */ }
    return s;
  }
  const btn = (label, ic, cls, onclick, extra) => h('button', Object.assign({ type: 'button', class: 'btn ' + (cls || 'btn-ghost') + ' btn-sm', onclick }, extra || {}),
    ic ? icon(ic) : null, h('span', { text: label }));
  const say = msg => { if (!live) return; live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };
  const digits = s => String(s || '').replace(/[^\d٠-٩۰-۹]/g, '');
  const telHref = s => 'tel:' + String(s || '').replace(/[^+\d]/g, '');
  const num = s => { const n = parseInt(String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)), 10); return Number.isFinite(n) ? n : null; };
  const nameKey = s => String(s || '').trim().replace(/\s+/g, ' ');
  const lower = s => String(s || '').toLowerCase();
  const isMinor = age => age === null || age === undefined || age < 18;
  const fmtDate = iso => { try { return new Date(iso).toLocaleDateString('ar', { year: 'numeric', month: 'long', day: 'numeric' }); } catch (e) { return ''; } };
  const chip = (text, tone) => h('span', { class: 'a-chip ' + (tone || ''), text });
  const statusChip = s => chip(STATUS[s] || s, { draft: 'muted', submitted: 'brand', returned: 'sun', approved: 'ok', rejected: 'bad' }[s]);
  // مسودة ← قيد المراجعة ← مطلوب تعديل / معتمد / مرفوض
  function timeline(st) {
    const last = st === 'returned' || st === 'rejected' ? st : 'approved';
    const steps = [['draft', STATUS.draft], ['submitted', STATUS.submitted], [last, STATUS[last]]];
    const at = { draft: 0, submitted: 1, returned: 2, approved: 2, rejected: 2 }[st];
    return h('ol', { class: 'a-steps', 'aria-label': 'مراحل التسجيل' }, steps.map(([k, label], i) => h('li', {
      class: (i < at ? 'done' : i === at ? 'now s-' + k : ''), 'aria-current': i === at ? 'step' : null, text: label })));
  }

  /* ------------------------------------------------------------------ data helpers */
  async function read(table, opts) {
    try { return { ok: true, data: await YB.q(table, opts) }; } catch (e) { return { ok: false, error: e }; }
  }
  const wrote = r => !!(r && r.ok && (!Array.isArray(r.data) || r.data.length > 0));
  function errMsg(r, over) {
    const k = r && r.error;
    if (over && k && over[k]) return over[k];
    if (r && r.ok === true) return 'لم يُنفَّذ الإجراء. حدّث الصفحة وتحقق من حالة الفريق.';
    return YB.errorText(r);
  }
  function sessionLost(r) {
    const k = r && r.error;
    if (k && SESSION_ERRS[k] && YB.session()) { S.expired = true; leaveDevice(); YB.signOut(); return true; }
    return false;
  }
  // Signing out (by hand, when idle, or when the session is lost): this device stops receiving the account's phone
  // alerts, and the registration draft the account wrote (children's names, ages, guardians' phones) is forgotten.
  // Unsubscribing in the browser is enough: the push service then answers 410 and yb-push forgets the address.
  async function leaveDevice() {
    try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if (d && d.by === 'account') localStorage.removeItem(DRAFT_KEY); } catch (e) { /* storage blocked */ }
    try {
      const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
      const reg = !sw ? null : typeof sw.getRegistration === 'function' ? await sw.getRegistration()
        : await Promise.race([sw.ready, new Promise(res => setTimeout(() => res(null), 1500))]);
      const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        if (YB.session()) await Promise.race([YB.rpc('yb_push_unsubscribe', { endpoint: sub.endpoint }), new Promise(res => setTimeout(res, 2500))]).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
    } catch (e) { /* best effort */ }
  }

  /* ------------------------------------------------------------------ app state */
  const S = { seq: 0, uid: null, role: null, expired: false, manualOut: false, recoveryDone: false, stopPoll: null, stopInbox: null, rendered: null, modeSet: null, confirmedShown: false };
  const clearData = () => { A.teams = []; A.members = []; A.profiles = []; A.state = undefined; A.evm = null; A.res = null; A.proj = null; A.ann = null; A.chat = null; A.tcd = null; L.tchat = null; A.judge = null; O.res = null; O.proj = null; A.today = null; O.evm = null; O.chat = null; O.tiles = null; A.home = null; A.todayH = null; A.fxTab = null; L.chat = null; L.team = null; L.members = []; L.style = null; A.stats = null; A.alb = null; A.lib = null; A.pld = null; A.tld = null; L.links = null; A.ads = null; };

  function mount(node, focus) {
    put(root, node);
    root.setAttribute('aria-busy', 'false');
    if (focus) {
      const f = node.querySelector('[data-focus]');
      if (f) f.focus({ preventScroll: true });
    }
  }
  function skeleton() { return h('div', { class: 'a-skel', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')); }
  function errorBlock(msg, retry) {
    return h('div', { class: 'a-card a-error', role: 'alert' }, icon('alert'), h('p', { text: msg }),
      retry ? btn('أعد المحاولة', 'repeat', 'btn-primary', retry) : null);
  }
  function banner(text, tone) {
    return h('div', { class: 'a-banner ' + (tone || ''), role: tone === 'bad' ? 'alert' : 'status' }, icon(tone === 'bad' ? 'alert' : 'check'), h('span', { text }));
  }

  /* ------------------------------------------------------------------ form pieces */
  function showErr(form, msg, focusEl) {
    let box = form.querySelector('.a-err');
    if (!box) { box = h('div', { class: 'a-err', role: 'alert' }); form.insertBefore(box, form.querySelector('.a-actions') || null); }
    box.textContent = msg || '';
    box.hidden = !msg;
    form.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
    if (msg && focusEl) { focusEl.setAttribute('aria-invalid', 'true'); focusEl.focus(); }
    if (msg) say(msg);
  }
  function field(o) {
    const id = uid('f'), hid = o.hint ? uid('h') : '';
    const attrs = { id, name: o.name, type: o.type || 'text', autocomplete: o.auto || 'off', required: !!o.required, 'aria-describedby': hid || null,
      maxlength: o.max || null, minlength: o.min || null, inputmode: o.mode || null, placeholder: o.placeholder || null,
      dir: o.dir || null, autocapitalize: o.cap || null, spellcheck: o.spell === false ? 'false' : null, value: o.value === undefined ? '' : o.value };
    if (o.type === 'number') { attrs.min = o.nmin; attrs.max = o.nmax; }
    const input = h('input', attrs);
    let control = input;
    if (o.type === 'password') {
      const tog = h('button', { type: 'button', class: 'a-pw-toggle', 'aria-pressed': 'false', 'aria-controls': id, 'aria-label': 'إظهار كلمة المرور' }, icon('eye'));
      tog.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        tog.setAttribute('aria-pressed', String(show));
        tog.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
      });
      control = h('span', { class: 'a-pw' }, input, tog);
    }
    const wrap = h('div', { class: 'a-f' + (o.cls ? ' ' + o.cls : '') },
      h('label', { for: id, class: 'a-l' }, o.label, o.required ? h('i', { class: 'req', 'aria-hidden': 'true', text: '*' }) : null),
      control, o.hint ? h('small', { id: hid, class: 'a-hint', text: o.hint }) : null);
    wrap.input = input;
    return wrap;
  }
  const submitBtn = (label, ic) => h('button', { type: 'submit', class: 'btn btn-primary' }, ic ? icon(ic) : null, h('span', { text: label }));
  function bind(form, handler) {
    let busy = false;
    form.noValidate = true;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      form.setAttribute('aria-busy', 'true');
      form.querySelectorAll('button[type=submit]').forEach(b => { b.disabled = true; });
      try { await handler(); } catch (err) { showErr(form, YB.errorText(err)); } finally {
        busy = false;
        form.removeAttribute('aria-busy');
        form.querySelectorAll('button[type=submit]').forEach(b => { b.disabled = false; });
      }
    });
  }
  // a destructive button needs a second press within 5 seconds
  function armed(button, armedLabel, run) {
    const span = button.querySelector('span');
    const label = span.textContent;
    let timer = 0;
    const reset = () => { clearTimeout(timer); delete button.dataset.armed; span.textContent = label; };
    button.addEventListener('click', () => {
      if (button.dataset.armed) { reset(); run(); return; }
      button.dataset.armed = '1';
      span.textContent = armedLabel;
      say(armedLabel);
      timer = setTimeout(reset, 5000);
    });
    return button;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;opacity:0' });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  /* ------------------------------------------------------------------ demo (وضع تجريبي) + why sign up */
  // window.YBDemo (js/yb-demo.js) starts a tab-only demo with fake data and four fake users; account.js only asks it to start, switch or exit.
  const DEMO = window.YBDemo || null;
  const WHY = [
    ['users', 'قائد فريق', 'سجّل فريقك وأعضاءه في مكان واحد، واحصل على رمز انضمام تعطيه لأعضائك وأولياء أمورهم، وتابع حالة الاعتماد ثم المباريات والنتائج.'],
    ['user', 'عضو في فريق', 'انضم بالرمز الذي يعطيه لك قائد فريقك، وشاهد فريقك ومبارياتك ونتائجك وحالة موافقة ولي أمرك.'],
    ['hand-heart', 'ولي أمر', 'تابع فريق ابنك أو ابنتك، واطّلع على حالة الموافقة وجدول المباريات والنتائج.']];
  function whyCard() {
    const id = uid('why');
    return h('section', { class: 'a-card a-why', 'aria-labelledby': id },
      h('h3', { id, text: 'ليش تنشئ حسابًا؟' }),
      h('p', { class: 'a-lead', text: 'لكل دور شاشته الخاصة، وتتغيّر بحسب من تكون:' }),
      h('ul', { class: 'a-why-list' }, WHY.map(w => h('li', {}, h('span', { class: 'a-ico-s' }, icon(w[0])), h('div', {}, h('b', { text: w[1] }), h('p', { text: w[2] }))))),
      h('p', { class: 'a-why-pub' }, icon('chart'), h('span', {}, 'لا تحتاج حسابًا لمتابعة الترتيب العام. ', h('a', { href: 'tournament.html', text: 'افتح لوحة البطولة' }), '.')));
  }
  function demoCard() {
    if (!DEMO || !DEMO.canEnter()) return null;
    const id = uid('demo');
    const msg = h('p', { class: 'a-err', hidden: true, 'data-demo-err': '' });
    const go = key => () => { if (!DEMO.enter(key)) { msg.textContent = 'تعذّر بدء التجربة: يمنع المتصفح حفظ البيانات المؤقتة في هذه الصفحة.'; msg.hidden = false; say(msg.textContent); } };
    return h('section', { class: 'a-card a-demo', 'aria-labelledby': id },
      h('h3', { id, text: 'جرّبها قبل أن تسجّل' }),
      h('p', { class: 'a-lead', text: 'ادخل تجربة بحسابات وهمية وتنقّل بين الشاشات كما تشاء. البيانات وهمية وتُحفظ في هذا المتصفح فقط.' }),
      h('div', { class: 'a-demo-btns' },
        h('button', { type: 'button', class: 'a-demo-btn is-main', 'data-demo': 'leader', onclick: go('leader') }, icon('users'), h('b', { text: 'جرّب كقائد فريق' }), h('small', { text: 'لديك فريق مسودة فيه 5 أعضاء وهميين' })),
        h('button', { type: 'button', class: 'a-demo-btn', 'data-demo': 'member', onclick: go('member') }, icon('user'), h('b', { text: 'جرّب كعضو' }), h('small', { text: 'عضو منضمّ إلى فريق وهمي' })),
        h('button', { type: 'button', class: 'a-demo-btn', 'data-demo': 'parent', onclick: go('parent') }, icon('hand-heart'), h('b', { text: 'جرّب كولي أمر' }), h('small', { text: 'ولي أمر مرتبط بعضو في الفريق' }))),
      msg);
  }

  /* ------------------------------------------------------------------ unconfigured / fatal */
  function viewUnconfigured() {
    const problem = YB && YB.configProblem === 'service_key';
    if (DEMO) {   // no dead end: the honest line, why sign up, and the demo
      mount(h('div', { class: 'a-hub' },
        problem ? h('div', { class: 'a-banner bad', role: 'alert' }, icon('alert'), h('span', { text: 'تحذير: وُضع في ملف إعداد الموقع مفتاح سرّي يمنح صلاحيات الإدارة الكاملة، فعُطّل الاتصال حمايةً للبيانات. على مالك الموقع استبداله بالمفتاح العلني وإعادة نشر الموقع، وتغيير المفتاح السري لأنه ظهر علنًا.' })) : null,
        h('div', { class: 'a-card a-notice' }, icon('lock'), h('div', {},
          h('h2', { text: 'الحسابات غير مفعّلة بعد على هذا الموقع', tabindex: '-1', 'data-focus': '' }),
          h('p', { text: 'لم يربط مالك الموقع قاعدة البيانات بعد، فيفتح التسجيل الحقيقي بعد ربطها. باقي صفحات الموقع تعمل كما هي.' }),
          h('p', { class: 'a-notice-l' }, h('a', { href: 'register.html', text: 'استمارة التسجيل' }), ' · ', h('a', { href: 'index.html', text: 'الرئيسية' })))),
        demoCard(), whyCard()));
      return;
    }
    mount(h('div', { class: 'a-card a-center' },
      h('span', { class: 'a-ico' }, icon('lock')),
      h('h2', { text: 'الحسابات غير مفعّلة بعد على هذا الموقع', tabindex: '-1', 'data-focus': '' }),
      h('p', { text: 'لم يربط مالك الموقع قاعدة البيانات بعد، لذلك لا يمكن إنشاء حساب أو تسجيل الدخول الآن. باقي صفحات الموقع تعمل كما هي.' }),
      problem ? h('div', { class: 'a-banner bad', role: 'alert' }, icon('alert'), h('span', { text: 'تحذير: وُضع في ملف إعداد الموقع مفتاح سرّي يمنح صلاحيات الإدارة الكاملة، فعُطّل الاتصال حمايةً للبيانات. على مالك الموقع استبداله بالمفتاح العلني وإعادة نشر الموقع، وتغيير المفتاح السري لأنه ظهر علنًا.' })) : null,
      h('div', { class: 'btns center' },
        h('a', { class: 'btn btn-primary', href: 'tournament.html' }, icon('chart'), h('span', { text: 'لوحة البطولة' })),
        h('a', { class: 'btn btn-ghost', href: 'register.html' }, icon('file-text'), h('span', { text: 'استمارة التسجيل' })),
        h('a', { class: 'btn btn-ghost', href: 'index.html' }, icon('arrow-left'), h('span', { text: 'الرئيسية' })))));
  }

  /* ------------------------------------------------------------------ signed out */
  const roleCards = [
    ['leader', 'قائد فريق', 'users', 'تسجّل فريقك وتضيف أعضاءه وتحصل على رمز الانضمام.'],
    ['member', 'عضو في فريق', 'user', 'تنضم إلى فريقك برمز يعطيه لك القائد.'],
    ['parent', 'ولي أمر', 'hand-heart', 'تتابع ابنك أو ابنتك المشارك برمز الفريق.']];

  /* --- security: passwords that are easy to guess, the privacy notice's version, sign-out when idle */
  const COMMON_PW = ['12345678', '123456789', '1234567890', '87654321', '12341234', '11223344', '00000000', '11111111', 'password', 'password1',
    'passw0rd', 'qwertyui', 'qwerty123', 'asdfghjk', 'abcd1234', 'abc12345', 'iloveyou', 'admin123', 'welcome1', 'yanabee', 'yanabee1', 'ينابيع'];
  function weakPw(pw, email) {
    const p = String(pw || ''), low = p.toLowerCase(), user = String(email || '').split('@')[0].toLowerCase();
    if (p.length < 8) return YB.errorText('weak_password');
    const digits = '01234567890', rev = '09876543210';
    if (COMMON_PW.some(c => low === c || low.startsWith(c) && low.length <= c.length + 2) || /^(.)\1+$/.test(p) || (/^\d+$/.test(p) && (digits.includes(p) || rev.includes(p)))
      || (user.length >= 4 && low.includes(user))) return 'كلمة المرور سهلة التخمين. اختر كلمة أطول تمزج حروفًا وأرقامًا، ولا تكون اسمك أو بريدك أو أرقامًا متتالية.';
    return '';
  }
  // A password found in public data breaches is refused (YB.passwordLeaked: only 5 characters of its SHA-1 leave the
  // device). If the check cannot answer, the password is not blocked; the rules above still apply.
  // every rule for a new password: '' when it may be used, else the message to show
  async function pwProblem(pw, email) {
    const weak = weakPw(pw, email);
    if (weak) return weak;
    const r = YB.passwordLeaked ? await YB.passwordLeaked(pw) : null;
    return r && r.leaked ? 'كلمة المرور هذه ظهرت في تسريبات بيانات منشورة على الإنترنت، فقد يجرّبها من يحاول اختراق الحسابات. اختر كلمة أخرى لم تستعملها في مواقع أخرى.' : '';
  }
  // the date of privacy.html (content/yanabee/privacy.txt @updated): a new date asks every account to read it again
  const NOTICE_V = '2026-12-28';
  // signs the person out after `minutes` without using the page; a warning two minutes before
  function idleGuard(minutes, why) {
    if (S.idle) S.idle.stop();
    if (!minutes) return;
    let last = Date.now(), warned = false;
    const text = h('span', {});
    const bar = h('div', { class: 'a-idle', role: 'alert', hidden: true, 'data-idle': '' }, icon('clock'), text,
      h('button', { type: 'button', class: 'btn btn-primary btn-sm', 'data-fk': 'idle-stay', onclick: () => poke() }, icon('check'), h('span', { text: 'ما زلت هنا' })));
    document.body.append(bar);
    const poke = () => { last = Date.now(); if (warned) { warned = false; bar.hidden = true; } };
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    evs.forEach(e => document.addEventListener(e, poke, { capture: true, passive: true }));
    const stop = () => { clearInterval(t); evs.forEach(e => document.removeEventListener(e, poke, { capture: true })); bar.remove(); S.idle = null; };
    const t = setInterval(() => {
      const idle = Date.now() - last, lim = minutes * 60000;
      if (idle >= lim) { stop(); S.outMsg = `خرجت تلقائيًا بعد ${minutes} دقيقة دون استخدام، ${why}. ادخل من جديد.`; leaveDevice().finally(() => YB.signOut()); return; }
      if (idle >= lim - 120000 && !warned) { warned = true; text.textContent = `لم تستخدم حسابك منذ مدة. ستخرج تلقائيًا بعد دقيقتين ${why}.`; bar.hidden = false; say(text.textContent); }
    }, 5000);
    S.idle = { stop, minutes };
  }

  function viewSignedOut(opts) {
    opts = opts || {};
    if (S.idle) S.idle.stop();
    const hashMode = () => (location.hash === '#signup' ? 'signup' : location.hash === '#reset' ? 'reset' : 'login');
    let mode = opts.mode || hashMode();
    const tabs = [], panels = {};
    const tabLogin = h('button', { type: 'button', role: 'tab', id: 'tab-login', 'aria-controls': 'panel-login', class: 'a-tab' }, icon('lock'), h('span', { text: 'دخول' }));
    const tabSign = h('button', { type: 'button', role: 'tab', id: 'tab-signup', 'aria-controls': 'panel-signup', class: 'a-tab' }, icon('user-check'), h('span', { text: 'حساب جديد' }));
    tabs.push(tabLogin, tabSign);
    const tablist = h('div', { role: 'tablist', 'aria-label': 'الدخول أو حساب جديد', class: 'a-tabs' }, tabLogin, tabSign);

    /* ---- login */
    const lEmail = field({ label: 'البريد الإلكتروني', name: 'email', type: 'email', auto: 'username', required: true, dir: 'ltr', spell: false, cap: 'none', mode: 'email' });
    const lPass = field({ label: 'كلمة المرور', name: 'password', type: 'password', auto: 'current-password', required: true, dir: 'ltr' });
    const forgot = h('button', { type: 'button', class: 'a-link', text: 'نسيت كلمة المرور؟', onclick: () => go('reset', true) });
    const sharedId = uid('f'), sharedCb = h('input', { type: 'checkbox', id: sharedId, name: 'shared', 'data-fk': 'login-shared' });
    const shared = h('label', { class: 'a-check a-shared', for: sharedId }, sharedCb, h('span', {}, h('b', { text: 'جهاز مشترك' }),
      h('small', { text: 'حاسوب المدرسة أو المكتبة أو هاتف غيرك: لا يُحفظ دخولك بعد إغلاق المتصفح، وتخرج تلقائيًا بعد 15 دقيقة دون استخدام.' })));
    const outMsg = S.outMsg ? h('div', { class: 'a-banner warn', role: 'status', 'data-idle-out': '' }, icon('clock'), h('span', { text: S.outMsg })) : null;
    S.outMsg = '';
    const loginForm = h('form', { class: 'a-form', 'aria-label': 'تسجيل الدخول' }, outMsg, lEmail, lPass, shared,
      h('div', { class: 'a-actions' }, submitBtn('دخول', 'check'), forgot));
    bind(loginForm, async () => {
      const email = lEmail.input.value.trim(), pass = lPass.input.value;
      if (!email) return showErr(loginForm, 'اكتب بريدك الإلكتروني.', lEmail.input);
      if (!pass) return showErr(loginForm, 'اكتب كلمة المرور.', lPass.input);
      showErr(loginForm, '');
      const r = await YB.signIn(email, pass, { shared: sharedCb.checked });
      if (!r.ok) return showErr(loginForm, errMsg(r), r.error === 'invalid_credentials' ? lPass.input : null);
      lPass.input.value = ''; // the auth event (YB.onAuth) draws the role screen
    });

    /* ---- reset */
    const rEmail = field({ label: 'البريد الإلكتروني المسجّل', name: 'email', type: 'email', auto: 'email', required: true, dir: 'ltr', spell: false, cap: 'none', mode: 'email' });
    const resetDone = h('div', { class: 'a-banner ok', role: 'status', hidden: true }, icon('check'),
      h('span', { text: 'إن كان هذا البريد مسجّلًا لدينا فسيصله رابط لإعادة تعيين كلمة المرور خلال دقائق. تحقق من البريد المزعج أيضًا.' }));
    const resetForm = h('form', { class: 'a-form', 'aria-label': 'إعادة تعيين كلمة المرور', hidden: true },
      h('p', { class: 'a-lead', text: 'اكتب بريدك وسنرسل لك رابطًا لاختيار كلمة مرور جديدة.' }), rEmail,
      h('div', { class: 'a-actions' }, submitBtn('أرسل الرابط', 'send'), h('button', { type: 'button', class: 'a-link', text: 'العودة إلى الدخول', onclick: () => go('login', true) })));
    bind(resetForm, async () => {
      const email = rEmail.input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr(resetForm, YB.errorText('invalid_email'), rEmail.input);
      showErr(resetForm, '');
      const r = await YB.resetPassword(email);
      // the answer never says whether the e-mail exists: only transport/limit problems are reported
      if (!r.ok && ['network', 'timeout', 'over_request_rate_limit', 'over_email_send_rate_limit', 'server_error', 'not_configured'].includes(r.error)) return showErr(resetForm, errMsg(r));
      resetForm.hidden = true;
      resetDone.hidden = false;
      say(resetDone.textContent);
    });

    const loginPanel = h('div', { role: 'tabpanel', id: 'panel-login', 'aria-labelledby': 'tab-login', class: 'a-panel' },
      h('h2', { class: 'a-h', text: 'مرحبًا بعودتك', tabindex: '-1', 'data-focus': '' }), loginForm, resetForm, resetDone);

    /* ---- sign up */
    const sName = field({ label: 'الاسم الكامل', name: 'name', auto: 'name', required: true, max: 80, hint: 'اكتبه كما تريد أن يظهر لقائد فريقك.' });
    const sEmail = field({ label: 'البريد الإلكتروني', name: 'email', type: 'email', auto: 'email', required: true, dir: 'ltr', spell: false, cap: 'none', mode: 'email' });
    const sPass = field({ label: 'كلمة المرور', name: 'password', type: 'password', auto: 'new-password', required: true, min: 8, dir: 'ltr', hint: '8 أحرف على الأقل.' });
    const legend = uid('lg');
    const radios = roleCards.map(([val, title, ic, desc]) => {
      const input = h('input', { type: 'radio', name: 'role', value: val, required: true });
      return h('label', { class: 'a-role' }, input, h('span', { class: 'a-role-b' }, h('span', { class: 'a-role-i' }, icon(ic)), h('b', { text: title }), h('small', { text: desc })));
    });
    const roleSet = h('fieldset', { class: 'a-roles', 'aria-describedby': legend }, h('legend', { class: 'a-l', id: legend, text: 'نوع الحساب' }), h('div', { class: 'a-role-grid' }, radios));
    const notice = h('p', { class: 'a-privacy' }, icon('shield'), h('span', {},
      W.consentNote ? W.consentNote + ' ' : '', 'تبقى هذه الموافقة الورقية مطلوبة مع الحساب: ', h('a', { href: 'register.html#c-consent', text: W.consentTitle || 'موافقة ولي الأمر' }),
      '. وما يظهر للعموم هو أسماء الفرق المعتمدة فقط. ', h('a', { href: 'privacy.html', 'data-fk': 'su-privacy', text: 'كيف نحفظ بياناتكم ومن يراها' }), '.'));
    const signForm = h('form', { class: 'a-form', 'aria-label': 'إنشاء حساب جديد' }, sName, sEmail, sPass, roleSet, notice,
      h('div', { class: 'a-actions' }, submitBtn('إنشاء الحساب', 'user-check')));
    const signDone = h('div', { class: 'a-done', role: 'status', hidden: true });
    bind(signForm, async () => {
      const name = nameKey(sName.input.value), email = sEmail.input.value.trim(), pass = sPass.input.value;
      const role = (signForm.querySelector('input[name=role]:checked') || {}).value;
      if (name.length < 2) return showErr(signForm, 'اكتب اسمك الكامل (حرفان على الأقل).', sName.input);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr(signForm, YB.errorText('invalid_email'), sEmail.input);
      if (weakPw(pass, email)) return showErr(signForm, weakPw(pass, email), sPass.input);
      if (!role) return showErr(signForm, 'اختر نوع الحساب: قائد فريق أو عضو أو ولي أمر.', radios[0].querySelector('input'));
      const leaked = await pwProblem(pass, email);
      if (leaked) return showErr(signForm, leaked, sPass.input);
      showErr(signForm, '');
      const r = await YB.signUp({ email, password: pass, fullName: name, role });
      if (!r.ok) return showErr(signForm, errMsg(r), r.error === 'user_already_exists' ? sEmail.input : null);
      sPass.input.value = '';
      if (r.needsConfirm) {
        signForm.hidden = true;
        put(signDone, icon('check'), h('div', {}, h('b', { text: 'تم إنشاء حسابك' }),
          h('p', { text: 'أرسلنا رسالة تأكيد إلى بريدك. افتحها ثم عد إلى هنا وسجّل الدخول. تحقق من البريد المزعج إن لم تصل.' }),
          h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: () => go('login', true) }, icon('lock'), h('span', { text: 'الذهاب إلى الدخول' }))));
        signDone.hidden = false;
        say('تم إنشاء حسابك. افتح رسالة التأكيد في بريدك ثم سجّل الدخول.');
      }
    });
    const signPanel = h('div', { role: 'tabpanel', id: 'panel-signup', 'aria-labelledby': 'tab-signup', class: 'a-panel', hidden: true },
      h('h2', { class: 'a-h', text: 'حساب جديد', tabindex: '-1', 'data-focus': '' }), signForm, signDone);
    panels.login = loginPanel;
    panels.signup = signPanel;

    function show(m, focus) {
      mode = m;
      const signup = m === 'signup';
      tabLogin.setAttribute('aria-selected', String(!signup));
      tabSign.setAttribute('aria-selected', String(signup));
      tabLogin.tabIndex = signup ? -1 : 0;
      tabSign.tabIndex = signup ? 0 : -1;
      loginPanel.hidden = signup;
      signPanel.hidden = !signup;
      loginForm.hidden = m === 'reset';
      resetForm.hidden = m !== 'reset' || !resetDone.hidden;
      if (m !== 'reset') { resetDone.hidden = true; }
      if (focus) {
        const target = signup ? sName.input : m === 'reset' ? rEmail.input : lEmail.input;
        target.focus({ preventScroll: true });
      }
    }
    let wantFocus = false;
    function go(m, focus) {
      wantFocus = !!focus;
      const want = '#' + m;
      if (location.hash !== want) location.hash = m; // hashchange does the rest
      else { show(m, wantFocus); wantFocus = false; }
    }
    tabLogin.addEventListener('click', () => go('login', false));
    tabSign.addEventListener('click', () => go('signup', false));
    tabs.forEach((tab, i) => tab.addEventListener('keydown', e => {
      let j = null;
      if (e.key === 'ArrowLeft') j = (i + 1) % tabs.length;
      else if (e.key === 'ArrowRight') j = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = tabs.length - 1;
      if (j !== null) { e.preventDefault(); tabs[j].focus(); go(j === 0 ? 'login' : 'signup', false); }
    }));
    S.modeSet = m => { show(m, wantFocus); wantFocus = false; };

    const top = [];
    if (opts.notice) top.push(banner(opts.notice, opts.tone || 'ok'));
    if (YB.linkError) {
      top.push(banner(YB.linkError === 'other_account' ? 'هذا الرابط لحساب آخر، فلم نغيّر حسابك المفتوح. اخرج أولًا ثم افتح الرابط إن كان لك.' : YB.linkError === 'otp_expired' ? YB.errorText('otp_expired') : 'الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا من «نسيت كلمة المرور».', 'bad'));
      YB.linkError = null; // shown once
    }
    mount(h('div', { class: 'a-auth a-auth-2' }, top, h('div', { class: 'a-card a-forms' }, tablist, loginPanel, signPanel), demoCard(), whyCard()));
    show(mode, false);
    if (opts.focus) show(mode, true);
    say(opts.notice || '');
  }

  /* ------------------------------------------------------------------ recovery link: choose a new password */
  function viewRecovery() {
    const p1 = field({ label: 'كلمة المرور الجديدة', name: 'password', type: 'password', auto: 'new-password', required: true, min: 8, dir: 'ltr', hint: '8 أحرف على الأقل.' });
    const p2 = field({ label: 'أعد كتابة كلمة المرور', name: 'confirm', type: 'password', auto: 'new-password', required: true, dir: 'ltr' });
    const form = h('form', { class: 'a-form', 'aria-label': 'كلمة مرور جديدة' }, p1, p2, h('div', { class: 'a-actions' }, submitBtn('حفظ كلمة المرور', 'check')));
    bind(form, async () => {
      const mail = ((YB.session() || {}).user || {}).email;
      if (weakPw(p1.input.value, mail)) return showErr(form, weakPw(p1.input.value, mail), p1.input);
      if (p1.input.value !== p2.input.value) return showErr(form, 'كلمتا المرور غير متطابقتين.', p2.input);
      const bad = await pwProblem(p1.input.value, mail);
      if (bad) return showErr(form, bad, p1.input);
      showErr(form, '');
      const r = await YB.updatePassword(p1.input.value);
      if (!r.ok) { if (sessionLost(r)) return; return showErr(form, errMsg(r), p1.input); }
      p1.input.value = ''; p2.input.value = '';
      S.recoveryDone = true;
      S.flash = 'تم تغيير كلمة المرور.';
      route({ focus: true });
    });
    mount(h('div', { class: 'a-auth' }, h('div', { class: 'a-card' }, h('h2', { class: 'a-h', text: 'اختر كلمة مرور جديدة', tabindex: '-1', 'data-focus': '' }),
      h('p', { class: 'a-lead', text: 'جاء بك رابط إعادة التعيين. اكتب كلمة المرور الجديدة لحسابك.' }), form)), true);
  }

  /* ------------------------------------------------------------------ signed-in frame */
  function shell(profile) {
    const initial = (profile.full_name || profile.email || '?').trim().charAt(0) || '?';
    const pwWrap = h('div', { class: 'a-card a-pwbox', hidden: true });
    const p1 = field({ label: 'كلمة المرور الجديدة', name: 'password', type: 'password', auto: 'new-password', required: true, min: 8, dir: 'ltr', hint: '8 أحرف على الأقل.' });
    const p2 = field({ label: 'أعد كتابتها', name: 'confirm', type: 'password', auto: 'new-password', required: true, dir: 'ltr' });
    const pwForm = h('form', { class: 'a-form', 'aria-label': 'تغيير كلمة المرور' }, p1, p2,
      h('div', { class: 'a-actions' }, submitBtn('حفظ', 'check'), h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => toggle(false) })));
    pwWrap.append(h('h3', { text: 'تغيير كلمة المرور' }), pwForm);
    bind(pwForm, async () => {
      if (weakPw(p1.input.value, profile.email)) return showErr(pwForm, weakPw(p1.input.value, profile.email), p1.input);
      if (p1.input.value !== p2.input.value) return showErr(pwForm, 'كلمتا المرور غير متطابقتين.', p2.input);
      const bad = await pwProblem(p1.input.value, profile.email);
      if (bad) return showErr(pwForm, bad, p1.input);
      showErr(pwForm, '');
      const r = await YB.updatePassword(p1.input.value);
      if (!r.ok) { if (sessionLost(r)) return; return showErr(pwForm, errMsg(r), p1.input); }
      p1.input.value = ''; p2.input.value = '';
      toggle(false);
      put(flash, banner('تم تغيير كلمة المرور.', 'ok'));
      say('تم تغيير كلمة المرور.');
    });
    const flash = h('div', { class: 'a-flash' });
    const pwBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-expanded': 'false', onclick: () => toggle(pwWrap.hidden) }, icon('lock'), h('span', { text: 'تغيير كلمة المرور' }));
    function toggle(open) {
      pwWrap.hidden = !open;
      pwBtn.setAttribute('aria-expanded', String(open));
      if (open) { p1.input.focus(); if (!pwBtn.offsetParent) pwWrap.scrollIntoView({ block: 'start' }); }
      else backTo(pwBtn);
    }
    // on a phone the header buttons live in «المزيد»: focus goes back there
    const backTo = b => { if (b.offsetParent || !dockRef) b.focus(); else dockRef.more.focus(); };
    let dockRef = null;
    const outBtn = btn(DEMO && DEMO.active ? 'خروج من التجربة' : 'خروج', 'x', 'btn-ghost', async () => {
      outBtn.disabled = true;
      if (DEMO && DEMO.active) { DEMO.exit(); return; }
      S.manualOut = true;
      await leaveDevice();
      await YB.signOut();
    });
    const body = h('div', { class: 'a-body' });
    const inbox = inboxBox();
    const roleName = ROLE[profile.role] || 'عضو';
    S.me = profile;
    const avatar = h('span', { class: 'a-avatar', 'aria-hidden': 'true', text: initial });
    const paintAvatar = () => {
      const p = S.prefs && S.prefs.avatar_path;
      if (!p) { put(avatar, initial); return; }
      photoUrls([p], AV_BUCKET).then(u => { if (u[p]) put(avatar, h('img', { src: u[p], alt: '' })); });
    };
    paintAvatar();
    const cust = settingsPanel(profile, paintAvatar);
    const priv = privacyPanel();
    const privBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-expanded': 'false', 'aria-controls': 'privacy', 'data-fk': 'priv-open',
      onclick: () => { if (priv.hidden) { priv.open(); privBtn.setAttribute('aria-expanded', 'true'); } else priv.close(); } }, icon('shield'), h('span', { text: 'الخصوصية' }));
    priv.onclose = () => { privBtn.setAttribute('aria-expanded', 'false'); backTo(privBtn); };
    const custBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-expanded': 'false', 'data-fk': 'cust-open',
      onclick: () => { if (cust.hidden) { cust.open(); custBtn.setAttribute('aria-expanded', 'true'); } else cust.close(); } }, icon('sparkles'), h('span', { text: 'تخصيص' }));
    cust.onclose = () => { custBtn.setAttribute('aria-expanded', 'false'); backTo(custBtn); };
    const head = h('header', { class: 'a-head a-card' },
      avatar,
      h('div', { class: 'a-who' },
        h('h2', { text: profile.full_name || 'حسابي', tabindex: '-1', 'data-focus': '' }),
        h('div', { class: 'a-who-m' }, h('span', { class: 'a-badge r-' + profile.role, text: roleName }), h('small', { class: 'a-mail', dir: 'ltr', text: profile.email || '' }),
          h('small', { class: 'a-today', text: (() => { try { return new Date().toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return ''; } })() }))),
      h('div', { class: 'a-head-b' }, inbox.bell, custBtn, privBtn, pwBtn, outBtn));
    const nav = h('nav', { class: 'a-side-nav', 'aria-label': 'أقسام حسابي' });
    const adSide = adSideSlots();
    const side = h('aside', { class: 'a-side' },
      h('a', { class: 'a-brand', href: 'index.html', 'aria-label': 'ينابيع: الموقع العام' }, h('b', { text: 'ينابيع' }), h('small', { text: 'لوحتي' })),
      nav, adSide.rail,
      h('a', { class: 'a-side-out', href: 'index.html' }, icon('arrow-left'), h('span', { text: 'الموقع العام' })));
    const notice = h('section', { class: 'a-card a-notice-ack', hidden: true, 'aria-labelledby': 'nack-h', 'data-notice-ack': '' });
    YB.rpc('yb_notice_state', { version: NOTICE_V }).then(r => {
      if (!r.ok || !r.data || r.data.at) return;   // read already, or an older backend
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      put(notice, h('h3', { id: 'nack-h' }, icon('shield'), h('span', { text: 'إشعار الخصوصية' })),
        h('p', { class: 'a-lead' }, 'قبل المتابعة، اقرأ كيف نحفظ بياناتك وبيانات الأبناء، ومن يراها، وما حقوقك: ', h('a', { href: 'privacy.html', 'data-fk': 'nack-read', text: 'الخصوصية وحماية البيانات' }), '.'), msg,
        h('div', { class: 'a-actions' }, btn('قرأته وأوافق', 'check', 'btn-primary', e => {
          const b = e.currentTarget; b.disabled = true;
          YB.rpc('yb_notice_ack', { version: NOTICE_V }).then(x => {
            b.disabled = false;
            if (!x.ok) { msg.textContent = errMsg(x); msg.hidden = false; say(msg.textContent); return; }
            notice.hidden = true; say('شكرًا. حُفظ أنك قرأت إشعار الخصوصية.');
          });
        }, { 'data-fk': 'nack-ok' })));
      notice.hidden = false;
    });
    const main = h('div', { class: 'a-main' }, head, inbox.pop, inbox.panel, notice, cust, priv, pwWrap, flash, body);
    idleGuard(YB.isShared && YB.isShared() ? 15 : profile.role === 'admin' ? 60 : 0, YB.isShared && YB.isShared() ? 'لأن هذا جهاز مشترك' : 'لحماية بيانات المشاركين');
    if (location.hash === '#privacy') requestAnimationFrame(() => { if (priv.hidden) privBtn.click(); });   // from the notice's «الخصوصية وبياناتي»
    dockRef = phoneDock({
      nav, bell: inbox.bell, panel: inbox.panel,
      who: () => h('div', { class: 'a-more-who' }, avatar.cloneNode(true), h('div', {}, h('b', { text: profile.full_name || 'حسابي' }), h('span', { class: 'a-badge r-' + profile.role, text: roleName }))),
      cust: () => { if (cust.hidden) custBtn.click(); requestAnimationFrame(() => cust.scrollIntoView({ block: 'start' })); },
      pw: () => toggle(true),
      priv: () => { if (priv.hidden) privBtn.click(); else priv.scrollIntoView({ block: 'start' }); },
      out: () => outBtn.click(), outLabel: DEMO && DEMO.active ? 'خروج من التجربة' : 'تسجيل الخروج'
    });
    const el = h('div', { class: 'a-app dash a-role-' + profile.role }, side, main, dockRef.el);
    inbox.start();
    if (S.flash) { flash.append(banner(S.flash, 'ok')); say(S.flash); S.flash = ''; }
    S.sh = { el, body, flash, nav, adInline: adSide.inline };
    document.documentElement.classList.add('is-dash');
    return S.sh;
  }


  /* ------------------------------------------------------------------ phone: the bottom bar and «المزيد» (900px and less) */
  // On a phone the side menu and the header buttons leave. A bottom bar takes their place, like the apps people know:
  // three main sections, the notifications and «المزيد». «المزيد» is a sheet with every section (or every admin tab)
  // and the account actions (customize, password, install the app, the public site, sign out). The bar only mirrors
  // the side menu, so whatever the menu shows (a section hidden in «تخصيص», a new tab) the bar follows.
  const DOCK_PRI = ['home', 'journey', 'teams', 'feed', 'stats', 'team', 'review', 'matches', 'link', 'judge', 'projects', 'results', 'dates', 'room'];
  const DOCK_SHORT = { home: 'الرئيسية', journey: 'رحلتي', feed: 'الأخبار', team: 'الفريق', matches: 'المباريات', teams: 'الفرق', stats: 'الإحصاءات', review: 'الطلبات', link: 'ربط ابن',
    judge: 'التحكيم', projects: 'المشاريع', results: 'النتائج', dates: 'المواعيد', room: 'الغرفة', players: 'اللاعبون' };
  const smooth = () => (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  function phoneDock(o) {
    if (S.dockMo) { S.dockMo.forEach(m => m.disconnect()); S.dockMo = null; }
    const bar = h('nav', { class: 'a-dock', 'aria-label': 'التنقل السريع في لوحتي' });
    const badge = h('b', { class: 'a-dock-n', hidden: true });
    const bellB = h('button', { type: 'button', class: 'a-dock-b', 'data-dock': 'bell', 'aria-expanded': 'false', hidden: true, onclick: bellGo }, icon('bell'), h('span', { text: 'التنبيهات' }), badge);
    const moreB = h('button', { type: 'button', class: 'a-dock-b', 'data-dock': 'more', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => openMore() }, icon('grid'), h('span', { text: 'المزيد' }));
    let sig = '', btns = {}, sheet = null;
    FX.dockPill(bar);
    function sources() {
      const links = Array.from(o.nav.querySelectorAll('[data-nav]')).filter(a => !a.closest('[hidden]'));
      if (links.length) return links.map(a => ({ key: a.dataset.nav, label: a.textContent.trim(), ic: a.querySelector('svg'), el: a, on: a.classList.contains('on'), tab: false }));
      return Array.from(o.nav.querySelectorAll('[role=tab]')).map(t => ({ key: t.id.replace(/^at-/, ''), label: t.textContent.trim(), ic: t.querySelector('svg'), el: t, on: t.getAttribute('aria-selected') === 'true', tab: true }));
    }
    const glyph = s => (s.ic ? s.ic.cloneNode(true) : icon('chart'));
    function go(key) {
      const s = sources().find(x => x.key === key);
      if (!s) return;
      s.el.click();
      if (s.tab) { window.scrollTo({ top: 0, behavior: smooth() }); const t = root.querySelector('#at-' + key); if (t) t.focus({ preventScroll: true }); }
    }
    function bellGo() {
      o.bell.click();
      const open = !o.panel.hidden;
      bellB.setAttribute('aria-expanded', String(open));
      if (open) requestAnimationFrame(() => o.panel.scrollIntoView({ block: 'start', behavior: smooth() }));
    }
    function render() {
      const srcs = sources();
      const main = DOCK_PRI.map(k => srcs.find(s => s.key === k)).filter(Boolean).slice(0, 3);
      const s2 = main.map(s => s.key).join();
      if (s2 !== sig) {
        sig = s2; btns = {};
        put(bar, ...main.map(s => (btns[s.key] = h('button', { type: 'button', class: 'a-dock-b', 'data-dock': s.key, onclick: () => go(s.key) }, glyph(s), h('span', { text: DOCK_SHORT[s.key] || s.label })))), bellB, moreB);
      }
      const cur = srcs.find(s => s.on);
      Object.keys(btns).forEach(k => {
        const on = !!cur && cur.key === k;
        btns[k].classList.toggle('on', on);
        if (on) btns[k].setAttribute('aria-current', 'page'); else btns[k].removeAttribute('aria-current');
      });
      moreB.classList.toggle('on', !!cur && !btns[cur.key]);
      bellB.hidden = o.bell.hidden;
      const n = o.bell.querySelector('.a-bell-n');
      badge.textContent = n ? n.textContent : '';
      badge.hidden = !n || n.hidden;
      bellB.setAttribute('aria-label', badge.hidden ? 'التنبيهات' : `التنبيهات: ${badge.textContent} غير مقروء`);
      bellB.setAttribute('aria-expanded', String(!o.panel.hidden));
    }
    let queued = false;
    const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); }); };
    if (window.MutationObserver) {
      const a = new MutationObserver(later), b = new MutationObserver(later), c = new MutationObserver(later);
      a.observe(o.nav, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'hidden'] });
      b.observe(o.bell, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
      c.observe(o.panel, { attributes: true, attributeFilter: ['hidden'] });
      S.dockMo = [a, b, c];
    }
    render();

    function closeMore(back) {
      if (!sheet) return;
      sheet.remove(); sheet = null;
      document.documentElement.classList.remove('a-lock');
      moreB.setAttribute('aria-expanded', 'false');
      if (back !== false) moreB.focus();
    }
    function openMore() {
      if (sheet) { closeMore(); return; }
      const srcs = sources();
      const act = (ic, label, fk, run) => h('button', { type: 'button', class: 'a-more-a', 'data-fk': fk, onclick: () => { closeMore(false); run(); } }, icon(ic), h('span', { text: label }));
      const pwa = window.YBPWA && ['prompt', 'ios'].includes(window.YBPWA.state());
      const close = h('button', { type: 'button', class: 'a-more-x', 'aria-label': 'إغلاق', onclick: () => closeMore() }, icon('x'));
      const panel = h('div', { class: 'a-more-p', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'a-more-h', tabindex: '-1', 'data-more': '' },
        h('div', { class: 'a-more-head' }, o.who(), close),
        h('h3', { class: 'a-more-t', id: 'a-more-h', text: 'أقسام لوحتي' }),
        h('div', { class: 'a-more-grid' }, srcs.map(s => h('button', { type: 'button', class: 'a-more-s' + (s.on ? ' on' : ''), 'data-fk': 'more-' + s.key, 'aria-current': s.on ? 'page' : null,
          onclick: () => { closeMore(false); go(s.key); } }, glyph(s), h('span', { text: s.label })))),
        h('h3', { class: 'a-more-t', text: 'حسابي' }),
        h('div', { class: 'a-more-list' },
          act('sparkles', 'تخصيص لوحتي', 'more-cust', o.cust),
          act('lock', 'تغيير كلمة المرور', 'more-pw', o.pw),
          o.priv ? act('shield', 'الخصوصية وبياناتي', 'more-priv', o.priv) : null,
          pwa ? act('download', 'ثبّت ينابيع على هاتفك', 'more-install', () => window.YBPWA.install(moreB)) : null,
          h('a', { class: 'a-more-a', href: 'index.html' }, icon('home'), h('span', { text: 'الموقع العام' })),
          act('x', o.outLabel, 'more-out', o.out)));
      sheet = h('div', { class: 'a-more' }, h('div', { class: 'a-more-bg', onclick: () => closeMore() }), panel);
      sheet.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); closeMore(); return; }
        if (e.key !== 'Tab') return;
        const f = Array.from(panel.querySelectorAll('button,a[href]'));
        if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === panel)) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      });
      document.body.append(sheet);
      document.documentElement.classList.add('a-lock');
      moreB.setAttribute('aria-expanded', 'true');
      panel.focus();
    }
    return { el: bar, more: moreB, close: closeMore };
  }

  /* ------------------------------------------------------------------ «خطوتك التالية»: one clear thing to do now */
  // At the top of «نظرة عامة»: where the person stands (a short progress line for a leader) and the single most useful
  // next action, with a button that takes them straight to the card where it is done. Built only from what the screen
  // already read (no extra request). spec: { steps?: [[label, done]], icon, title, text, note?, action?: [label, run] , done? }
  function nextCard(spec) {
    const box = h('section', { class: 'a-card a-next' + (spec.done ? ' is-done' : ''), 'aria-labelledby': 'a-next-h', 'data-next': '' });
    const steps = spec.steps || [];
    const doneN = steps.filter(s => s[1]).length;
    put(box,
      h('div', { class: 'a-next-top' }, h('h3', { id: 'a-next-h', text: spec.done ? 'كل شيء في مكانه' : 'خطوتك التالية' }),
        steps.length ? h('span', { class: 'a-next-n', text: `${doneN} من ${steps.length}` }) : null),
      steps.length ? h('ol', { class: 'a-next-steps', 'aria-label': 'مراحل التسجيل' }, steps.map((s, i) => {
        const now = !s[1] && steps.slice(0, i).every(x => x[1]);
        return h('li', { class: s[1] ? 'ok' : now ? 'now' : '', 'aria-current': now ? 'step' : null },
          h('span', { class: 'a-next-dot', 'aria-hidden': 'true' }, s[1] ? icon('check') : String(i + 1)), h('span', { text: s[0] }), h('span', { class: 'a-sr', text: s[1] ? ' (تمّ)' : now ? ' (الآن)' : '' }));
      })) : null,
      h('div', { class: 'a-next-do' },
        h('span', { class: 'a-next-ic', 'aria-hidden': 'true' }, icon(spec.icon || 'flag')),
        h('div', { class: 'a-next-t' }, h('b', { text: spec.title }), spec.text ? h('p', { text: spec.text }) : null,
          spec.note ? h('p', { class: 'a-note' }, h('b', { text: 'ملاحظة الإدارة: ' }), spec.note) : null),
        spec.action ? h('button', { type: 'button', class: 'btn btn-primary btn-sm a-next-go', 'data-fk': 'next-go', onclick: spec.action[1] }, h('span', { text: spec.action[0] }), icon('arrow-left')) : null,
        spec.link ? h('a', { class: 'btn btn-ghost btn-sm a-next-go', href: spec.link[1] }, h('span', { text: spec.link[0] }), icon('arrow-left')) : null));
    return box;
  }
  // scroll to a card and put the keyboard on it (its heading, or a given control)
  function goCard(node, focusSel) {
    if (!node) return;
    const sec = node.closest('.a-sec');
    if (sec && sec.hidden) return;
    node.scrollIntoView({ block: 'start', behavior: smooth() });
    const f = (focusSel && node.querySelector(focusSel)) || node.querySelector('h3,h2');
    if (f) { if (!f.matches('button,a,input,select,textarea')) f.tabIndex = -1; f.focus({ preventScroll: true }); }
  }
  const goSec = key => { const s = document.getElementById('sec-' + key); if (s) goCard(s, '.a-sec-h'); };
  function leaderNext() {
    const t = L.team, n = L.members.length;
    const minors = L.members.filter(m => isMinor(m.age)), got = minors.filter(m => m.consent_status === 'received').length;
    const okN = n >= MIN && n <= MAX, consents = !minors.length || got >= minors.length;
    const sent = t.status === 'submitted' || t.status === 'approved';
    const steps = [['الأعضاء', okN], ['الإرسال', sent], ['موافقات الأهل', consents], ['الاعتماد', t.status === 'approved']];
    const toRoster = ['افتح قائمة الفريق', () => goCard(L.boxes.roster)];
    const toSubmit = [t.status === 'returned' ? 'إلى زر إعادة الإرسال' : 'إلى زر الإرسال', () => goCard(L.boxes.top, '[data-fk=submit]')];
    if (t.status === 'rejected') return { steps, icon: 'alert', title: 'لم تعتمد الإدارة الفريق', text: 'تواصل مع الإدارة لمعرفة السبب وإعادة فتح الطلب.', note: t.admin_note || null };
    if ((t.status === 'draft' || t.status === 'returned') && n < MIN) return { steps, icon: 'users', title: `أضف ${MIN - n} ${MIN - n === 1 ? 'عضوًا' : 'أعضاء'} إلى فريقك`, text: `الفريق من ${MIN} إلى ${MAX} شاملًا القائد. لديك الآن ${n}.`, note: t.status === 'returned' ? t.admin_note : null, action: toRoster };
    if ((t.status === 'draft' || t.status === 'returned') && n > MAX) return { steps, icon: 'users', title: `احذف ${n - MAX} من القائمة`, text: `الحد الأقصى ${MAX} شاملًا القائد.`, action: toRoster };
    if (t.status === 'returned') return { steps, icon: 'repeat', title: 'عدّل ما طلبته الإدارة ثم أعد الإرسال', text: 'بعد التعديل اضغط «أعد إرسال الفريق للمراجعة».', note: t.admin_note || null, action: toSubmit };
    if (t.status === 'draft') return { steps, icon: 'send', title: 'أرسل الفريق للاعتماد', text: 'القائمة مكتملة. أرسلها لتراجعها الإدارة، ويمكنك سحب الإرسال للتعديل.', action: toSubmit };
    if (!consents) return { steps, icon: 'user-check', title: `اجمع موافقات الأهل: ${got} من ${minors.length}`, text: 'نموذج ورقي موقّع لكل عضو دون 18 سنة. سجّل استلام كل نموذج في قائمة الفريق.', action: toRoster, link: ['اطبع النموذج', 'register.html#c-consent'] };
    if (t.status === 'submitted') return { steps, icon: 'clock', title: 'طلبك قيد المراجعة', text: 'ستصلك رسالة هنا عند الاعتماد. تابع الرسوم والخطوات في «خطوات اعتماد فريقك».', action: ['عرض الخطوات', () => goCard(L.boxes.check.hidden ? L.boxes.top : L.boxes.check)] };
    return { steps, done: true, icon: 'trophy', title: 'فريقك معتمد ومكتمل', text: 'تابع المباريات والمواعيد، وأرسل مشاريع فريقك في «المشاريع والمبادرات».', action: ['المباريات والمواعيد', () => goSec('matches')] };
  }
  function paintNext() {
    if (!L.boxes.next || !L.team) return;
    const fresh = nextCard(leaderNext());
    L.boxes.next.replaceWith(fresh);
    L.boxes.next = fresh;
  }
  function memberNext(row, me) {
    const got = me && me.consent_status === 'received';
    if (me && !got) return { icon: 'user-check', title: 'موافقة ولي أمرك لم تصل بعد', text: 'اطلب من ولي أمرك توقيع نموذج الموافقة وتسليمه لقائد فريقك.', link: ['نموذج الموافقة', 'register.html#c-consent'] };
    if (row.status !== 'approved') return { icon: 'clock', title: 'فريقك ينتظر الاعتماد', text: 'يكمل قائد فريقك التسجيل، وتظهر هنا المباريات بعد الاعتماد والقرعة.' };
    return { done: true, icon: 'trophy', title: 'أنت جاهز للمسابقة', text: 'تابع مبارياتك ومواعيدك، وأخبار الفرق في «الأخبار».', action: ['المباريات والمواعيد', () => goSec('matches')] };
  }
  function parentNext(kids) {
    if (!kids.length) return { icon: 'user-check', title: 'اربط ابنك أو ابنتك', text: 'اطلب رمز الفريق من القائد، واكتب اسم الطفل كما في القائمة. بعدها تتابع فريقه ومبارياته هنا.', action: ['اربط الآن', () => goSec('link')] };
    const wait = kids.filter(k => k.consent_status !== 'received');
    if (wait.length) return { icon: 'user-check', title: `سلّم نموذج الموافقة لقائد الفريق (${wait.map(k => k.full_name.split(' ')[0]).join('، ')})`, text: 'نموذج ورقي موقّع. تتغيّر الحالة هنا بعد أن يسجّل القائد استلامه.', link: ['اطبع النموذج', 'register.html#c-consent'] };
    return { done: true, icon: 'trophy', title: 'الموافقات مكتملة', text: 'تابع مباريات الفريق ومواعيده ومشاريعه، وأخبار الفرق في «الأخبار».', action: ['المباريات والمشاريع', () => goSec('matches')] };
  }

  /* ------------------------------------------------------------------ players looking for a team (migration 0012, SPEC 4.12) */
  // A member opts in («أبحث عن فريق»); a minor shows a code that a parent enters to approve. Leaders whose team the admin
  // has seen get «لاعبون يبحثون عن فريق»: first name, age group, area, positions and achievements, with filters and a
  // «الأنسب» order that says why. An invite needs the player's yes (and the parent's for a minor) before joining.
  const AGE_G = { u10: 'أقل من 10 سنوات', u13: 'من 10 إلى 12', u16: 'من 13 إلى 15', u18: 'من 16 إلى 17', adult: '18 فأكثر' };
  const POS = { goal: 'حارس مرمى', defense: 'دفاع', midfield: 'وسط', attack: 'هجوم', chess: 'شطرنج', reciter: 'تسميع القرآن' };
  const INV_ST = { pending: 'بانتظار الرد', accepted: 'قُبلت', declined: 'اعتُذر عنها', cancelled: 'سُحبت' };
  const rpcFail = (r) => { const d = r && r.ok ? r.data : null; return !r || !r.ok ? r : d && d.ok === false ? { error: d.error } : null; };
  function inviteRow(i, who, fk, reload, show) {
    const mine = i.status === 'pending' && (who === 'player' ? !i.player_ok : !i.guardian_ok);
    const wait = i.status !== 'pending' ? '' : who === 'player' && i.player_ok ? 'وافقت، وتنتظر الدعوة موافقة ولي أمرك.' : who === 'guardian' && i.guardian_ok ? 'وافقت، وتنتظر الدعوة موافقة ابنك.' : '';
    const answer = async yes => {
      const r = await YB.rpc('yb_invite_answer', { id: i.id, accept: yes });
      const bad = rpcFail(r);
      if (bad) { if (sessionLost(bad)) return; return show(errMsg(bad)); }
      show('');
      await reload();
      say(!yes ? 'أُرسل اعتذارك.' : r.data.status === 'accepted' ? `تمّ الانضمام إلى ${r.data.team_name}.` : 'سُجّلت موافقتك.');
    };
    return h('li', { class: 'a-inv', 'data-invite': i.id },
      h('div', { class: 'a-team-top' }, h('div', {}, h('b', { text: i.team_name }), h('small', { class: 'a-hint', text: [i.team_area, i.leader ? 'القائد: ' + i.leader : ''].filter(Boolean).join(' · ') })),
        chip(INV_ST[i.status] || i.status, i.status === 'accepted' ? 'ok' : i.status === 'pending' ? 'brand' : 'muted')),
      wait ? h('p', { class: 'a-hint', text: wait }) : null,
      mine ? h('div', { class: 'a-actions' }, btn('أقبل', 'check', 'btn-primary', () => answer(true), { 'data-fk': `${fk}-yes-${i.id}` }),
        btn('أعتذر', 'x', 'btn-ghost', () => answer(false), { 'data-fk': `${fk}-no-${i.id}` })) : null);
  }
  // the member: opt in, the code for a parent, the invites
  function seekCard(fk) {
    const box = h('section', { class: 'a-card a-seek', hidden: true, 'aria-labelledby': fk + '-h', 'data-seek': '' });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const show = t => { msg.textContent = t || ''; msg.hidden = !t; if (t) say(t); };
    let D = null, editing = false;
    async function load() {
      const r = await YB.rpc('yb_seek_me', {});
      if (!r.ok || !r.data || !r.data.can_seek) { box.hidden = true; return; }
      D = r.data; paint();
    }
    function form() {
      const s = D.seeker || {};
      const age = selectField('فئتك العمرية', 'age_group', Object.assign({ '': 'اختر فئتك' }, AGE_G), s.age_group || '');
      const area = field({ label: 'حيّك أو منطقتك (اختياري)', name: 'area', max: 60, value: s.area || '', hint: 'بلا أرقام هواتف ولا بريد.' });
      const pos = h('fieldset', { class: 'a-checks' }, h('legend', { class: 'a-l', text: 'ماذا تحب أن تلعب؟ (اختياري)' }),
        Object.keys(POS).map(k => { const id = uid('f'); return h('label', { class: 'a-check', for: id }, h('input', { type: 'checkbox', id, value: k, checked: (s.positions || []).includes(k) }), h('span', { text: POS[k] })); }));
      const f = h('form', { class: 'a-form', 'aria-label': 'أبحث عن فريق' }, age, area, pos,
        h('p', { class: 'a-privacy' }, icon('lock'), h('span', { text: 'يرى قادة الفرق التي راجعتها الإدارة اسمك الأول وفئتك وحيّك وإنجازاتك فقط، لا اسمك الكامل ولا بريدك ولا هاتفك. إن كان عمرك أقل من 18 فلا تظهر قبل موافقة ولي أمرك.' })),
        h('div', { class: 'a-actions' }, submitBtn(D.seeker ? 'احفظ' : 'أضفني إلى الباحثين عن فريق', 'check'),
          D.seeker ? h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { editing = false; paint(); } }) : null));
      bind(f, async () => {
        if (!age.input.value) return showErr(f, 'اختر فئتك العمرية.', age.input);
        const r = await YB.rpc('yb_seek_save', { p: { age_group: age.input.value, area: area.input.value.trim(), positions: [...pos.querySelectorAll('input:checked')].map(x => x.value) } });
        const bad = rpcFail(r);
        if (bad) { if (sessionLost(bad)) return; return showErr(f, errMsg(bad), bad.error === 'contact_not_allowed' ? area.input : age.input); }
        D = r.data; editing = false; paint();
        say(D.seeker && D.seeker.listed ? 'أُضفت إلى قائمة الباحثين عن فريق.' : D.seeker && D.seeker.adult_waiting ? 'حُفظ طلبك. تؤكد الإدارة أنك 18 فأكثر، ثم تظهر لقادة الفرق.' : 'حُفظ طلبك. أعطِ الرمز لولي أمرك ليوافق.');
      });
      return f;
    }
    function paint() {
      const s = D.seeker;
      if (D.in_team && !s && !D.transfers_open) { box.hidden = true; return; }
      const nodes = [h('h3', { id: fk + '-h' }, icon('users'), h('span', { text: 'أبحث عن فريق' }))];
      if (!s || editing) {
        if (!s) nodes.push(h('p', { class: 'a-lead', text: D.in_team ? 'الانتقالات مفتوحة الآن: يمكنك أن تظهر لقادة الفرق الأخرى.' : 'لم تجد فريقًا بعد؟ سجّل نفسك ليجدك قادة الفرق ويدعوك.' }));
        nodes.push(form());
      } else {
        const st = !s.active ? chip('متوقف', 'muted') : s.listed ? chip('ظاهر لقادة الفرق', 'ok') : s.adult_waiting ? chip('بانتظار تأكيد الإدارة', 'sun') : !s.guardian_ok ? chip('بانتظار موافقة ولي الأمر', 'sun') : chip('غير ظاهر الآن', 'muted');
        nodes.push(h('div', { class: 'a-team-top' }, h('div', {}, h('b', { text: AGE_G[s.age_group] || s.age_group }), s.area ? h('small', { class: 'a-hint', text: s.area }) : null), st));
        if ((s.positions || []).length) nodes.push(h('div', { class: 'a-chips' }, s.positions.map(k => chip(POS[k] || k, 'role'))));
        if (s.adult_waiting && s.active) nodes.push(h('p', { class: 'a-hint', 'data-seek-adult': '', text: 'اخترت «18 فأكثر»، فتتأكد الإدارة من ذلك قبل أن تظهر لقادة الفرق. يصلك تنبيه حين تؤكد.' }));
        if (s.guardian_code) nodes.push(h('p', { class: 'a-lead', text: 'أعطِ هذا الرمز لولي أمرك، فيكتبه في حسابه في «موافقة على بحث ابنك عن فريق»:' }),
          h('p', { class: 'a-code', dir: 'ltr', 'data-seek-code': '', text: s.guardian_code }));
        if (D.in_team && !D.transfers_open) nodes.push(h('p', { class: 'a-hint', text: 'أنت في فريق الآن، فلا تظهر للفرق الأخرى إلا إذا فتحت الإدارة الانتقالات.' }));
        nodes.push(h('div', { class: 'a-actions' }, btn('عدّل', 'user', 'btn-ghost', () => { editing = true; paint(); }, { 'data-fk': fk + '-edit' }),
          armed(btn('أوقف البحث', 'x', 'btn-ghost', null, { 'data-fk': fk + '-stop' }), 'اضغط مرة أخرى لإيقاف البحث', async () => {
            const r = await YB.rpc('yb_seek_stop', {});
            if (!r.ok) { if (sessionLost(r)) return; return show(errMsg(r)); }
            await load(); say('أوقفت البحث، ولم تعد في القائمة.');
          })));
      }
      if ((D.invites || []).length) nodes.push(h('h4', { text: 'الدعوات' }), h('ul', { class: 'a-inv-l' }, D.invites.map(i => inviteRow(i, 'player', fk, load, show))));
      nodes.push(msg);
      put(box, ...nodes);
      box.hidden = false;
    }
    load();
    return box;
  }
  // the parent: approve with the child's code, answer invites, withdraw the approval
  function guardianSeekCard(fk) {
    const box = h('section', { class: 'a-card a-seek', 'aria-labelledby': fk + '-h', 'data-gseek': '' });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const show = t => { msg.textContent = t || ''; msg.hidden = !t; if (t) say(t); };
    let kids = [];
    async function load() { const r = await YB.rpc('yb_guardian_seekers', {}); kids = r.ok && Array.isArray(r.data) ? r.data : []; paint(); }
    function paint() {
      const code = field({ label: 'الرمز الذي يظهر في حساب ابنك أو ابنتك', name: 'code', max: 12, dir: 'ltr', cap: 'characters', spell: false, required: true });
      const f = h('form', { class: 'a-form a-form-inline', 'aria-label': 'موافقة ولي الأمر على البحث عن فريق' }, code, h('div', { class: 'a-actions' }, submitBtn('أوافق', 'check')));
      bind(f, async () => {
        const r = await YB.rpc('yb_seek_guardian', { code: code.input.value });
        const bad = rpcFail(r);
        if (bad) { if (sessionLost(bad)) return; return showErr(f, errMsg(bad), code.input); }
        code.input.value = '';
        await load(); say(`وافقت؛ أصبح ${r.data.first_name || 'ابنك'} في قائمة الباحثين عن فريق.`);
      });
      put(box, h('h3', { id: fk + '-h' }, icon('user-check'), h('span', { text: 'موافقة على بحث ابنك عن فريق' })),
        h('p', { class: 'a-lead', text: 'إن سجّل ابنك أو ابنتك في «أبحث عن فريق» ظهر له رمز. اكتبه هنا لتوافق؛ عندها يرى قادة الفرق اسمه الأول وفئته وحيّه فقط، وكل دعوة تحتاج موافقتك أيضًا.' }),
        f, kids.length ? h('ul', { class: 'a-inv-l' }, kids.map(k => h('li', { class: 'a-gkid', 'data-gkid': k.seeker },
          h('div', { class: 'a-team-top' }, h('div', {}, h('b', { text: k.first_name || '—' }), h('small', { class: 'a-hint', text: AGE_G[k.age_group] || '' })),
            chip(k.active ? 'في قائمة الباحثين' : 'متوقف', k.active ? 'ok' : 'muted')),
          (k.invites || []).length ? h('ul', { class: 'a-inv-l' }, k.invites.map(i => inviteRow(i, 'guardian', fk, load, show))) : h('p', { class: 'a-hint', text: 'لا دعوات بعد.' }),
          k.active ? h('div', { class: 'a-actions' }, armed(btn('اسحب موافقتي', 'x', 'btn-ghost', null, { 'data-fk': `${fk}-rv-${k.seeker}` }), 'اضغط مرة أخرى لسحب الموافقة', async () => {
            const r = await YB.rpc('yb_seek_guardian_revoke', { seeker: k.seeker });
            if (!r.ok) { if (sessionLost(r)) return; return show(errMsg(r)); }
            await load(); say('سحبت موافقتك، ولم يعد ابنك في القائمة.');
          })) : null))) : null, msg);
    }
    load();
    return box;
  }
  // the leader: the recommended players
  function poolCard(fk) {
    const box = h('section', { class: 'a-card a-pool', hidden: true, 'aria-labelledby': fk + '-h', 'data-pool': '' });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const show = t => { msg.textContent = t || ''; msg.hidden = !t; if (t) say(t); };
    const F = { age: '', pos: '', goals: 0, wins: 0, spirit: false, sort: 'best' };
    let D = null;
    const list = h('ul', { class: 'a-pool-l', 'aria-live': 'polite' });
    const countEl = h('p', { class: 'a-hint', role: 'status' });
    // «الأنسب»: a simple weighted score, always shown with its reasons
    function fit(p) {
      const why = []; let s = 0;
      if (p.goals) { s += p.goals * 2; why.push(`سجّل ${p.goals === 1 ? 'هدفًا' : p.goals === 2 ? 'هدفين' : p.goals + ' أهداف'}`); }
      if (p.wins) { s += p.wins * 3; why.push(`فاز مع فريقه ${p.wins === 1 ? 'مرة' : p.wins === 2 ? 'مرتين' : p.wins + ' مرات'}`); }
      if (p.spirit) { s += p.spirit * 4; why.push('نال «روح الفريق»' + (p.spirit > 1 ? ` ${p.spirit} مرات` : '')); }
      if (F.pos && (p.positions || []).includes(F.pos)) { s += 5; why.push('يلعب ' + POS[F.pos]); }
      if (!p.on_team) { s += 1; why.push('بلا فريق الآن'); }
      return { s, why };
    }
    async function load() {
      const r = await YB.rpc('yb_seek_pool', {});
      if (!r.ok || !r.data || r.data.ok === false) { box.hidden = true; return; }
      D = r.data; paint();
    }
    async function act(fn, args, done) {
      const r = await YB.rpc(fn, args);
      const bad = rpcFail(r);
      if (bad) { if (sessionLost(bad)) return; return show(errMsg(bad)); }
      show(''); await load(); say(done);
    }
    function paintList() {
      const rows = D.players.filter(p => (!F.age || p.age_group === F.age) && (!F.pos || (p.positions || []).includes(F.pos)) && p.goals >= F.goals && p.wins >= F.wins && (!F.spirit || p.spirit > 0))
        .map(p => Object.assign({ fit: fit(p) }, p));
      if (F.sort === 'best') rows.sort((a, b) => b.fit.s - a.fit.s);
      countEl.textContent = `${rows.length} من ${D.players.length} لاعبًا`;
      put(list, ...(rows.length ? rows.map(p => h('li', { class: 'a-pl', 'data-player': p.id },
        h('div', { class: 'a-team-top' }, h('div', {}, h('b', { text: p.first_name || '—' }), h('small', { class: 'a-hint', text: [AGE_G[p.age_group], p.area].filter(Boolean).join(' · ') })),
          p.on_team ? chip('في فريق (انتقالات)', 'sun') : null),
        (p.positions || []).length ? h('div', { class: 'a-chips' }, p.positions.map(k => chip(POS[k] || k, 'role'))) : null,
        h('p', { class: 'a-pl-ach' }, h('span', { text: `أهداف ${p.goals}` }), h('span', { text: `فوز ${p.wins}` }), h('span', { text: `روح الفريق ${p.spirit}` })),
        p.fit.why.length ? h('p', { class: 'a-hint', text: 'لماذا يناسبك: ' + p.fit.why.join('، ') + '.' }) : null,
        h('div', { class: 'a-actions' },
          p.invited ? [chip('دُعي، بانتظار الرد', 'brand'), armed(btn('اسحب الدعوة', 'x', 'btn-ghost', null, { 'data-fk': `${fk}-cx-${p.id}` }), 'اضغط مرة أخرى للسحب',
            () => act('yb_invite_cancel', { id: p.invite_id }, 'سُحبت الدعوة.'))]
            : D.can_invite ? btn('ادعُه إلى فريقك', 'send', 'btn-primary', () => act('yb_invite_send', { seeker: p.id }, `أُرسلت الدعوة إلى ${p.first_name}.`), { 'data-fk': `${fk}-inv-${p.id}` }) : null)))
        : [h('li', { class: 'a-empty', text: D.players.length ? 'لا لاعبين يطابقون هذه الاختيارات.' : 'لا يوجد لاعبون يبحثون عن فريق الآن.' })]));
    }
    function paint() {
      const sel = (label, key, opts) => { const w = selectField(label, fk + '-' + key, opts, F[key]); w.input.addEventListener('change', () => { F[key] = w.input.value; paintList(); }); return w; };
      const num = (label, key) => { const w = field({ label, name: fk + '-' + key, type: 'number', mode: 'numeric', value: String(F[key]) }); w.input.min = '0'; w.input.addEventListener('input', () => { F[key] = Math.max(0, +w.input.value || 0); paintList(); }); return w; };
      const sp = uid('f');
      const spirit = h('label', { class: 'a-check', for: sp }, h('input', { type: 'checkbox', id: sp, checked: F.spirit, onchange: e => { F.spirit = e.target.checked; paintList(); } }), h('span', { text: 'نال «روح الفريق»' }));
      const note = D.team_status === 'approved' ? 'اعتُمد فريقك، فقائمته مقفلة: يمكنك الاطلاع فقط.' : !D.can_invite ? 'فريقك مكتمل (7 بالقائد).' : `في فريقك ${D.room === 1 ? 'مكان واحد' : D.room === 2 ? 'مكانان' : D.room + ' أماكن'}.`;
      put(box, h('h3', { id: fk + '-h' }, icon('users'), h('span', { text: 'لاعبون يبحثون عن فريق' })),
        h('p', { class: 'a-lead', text: 'لاعبون سجّلوا أنهم يبحثون عن فريق (والقاصرون بموافقة أوليائهم). ترى الاسم الأول والفئة والحي والإنجازات فقط. ' + note }),
        h('div', { class: 'a-pool-f', role: 'group', 'aria-label': 'تصفية اللاعبين' },
          sel('الفئة العمرية', 'age', Object.assign({ '': 'كل الفئات' }, AGE_G)), sel('المركز', 'pos', Object.assign({ '': 'أي مركز' }, POS)),
          num('أهداف على الأقل', 'goals'), num('مرات فوز على الأقل', 'wins'), spirit, sel('الترتيب', 'sort', { best: 'الأنسب أولًا', new: 'الأحدث أولًا' })),
        countEl, list, msg);
      paintList();
      box.hidden = false;
    }
    load();
    return box;
  }
  // the admin: transfers and the counts
  function transfersCard() {
    const box = h('section', { class: 'a-card', 'data-transfers': '', hidden: true });
    async function load() {
      const r = await YB.rpc('yb_seek_stats', {});
      if (!r.ok || !r.data) { box.hidden = true; return; }
      const d = r.data, id = uid('f');
      const sw = h('input', { type: 'checkbox', id, role: 'switch', checked: !!d.transfers_open, 'data-fk': 'transfers',
        onchange: async e => {
          e.target.disabled = true;
          const w = await YB.rpc('yb_set_transfers', { allow: e.target.checked });
          if (!w.ok) { if (sessionLost(w)) return; e.target.checked = !e.target.checked; }
          await load(); say(e.target.checked ? 'فُتحت الانتقالات.' : 'أُغلقت الانتقالات.');
        } });
      put(box, h('h3', {}, icon('users'), h('span', { text: 'الباحثون عن فريق والانتقالات' })),
        h('p', { class: 'a-hint', text: `${d.listed} ظاهرون للقادة · ${d.waiting_guardian} بانتظار موافقة ولي الأمر · ${d.invites_open} دعوات مفتوحة · ${d.joined} انضموا عبر دعوة` }),
        h('label', { class: 'a-check', for: id }, sw, h('span', { text: 'فتح الانتقالات: يظهر لاعبو الفرق الأخرى الذين سجّلوا أنهم يبحثون عن فريق' })));
      box.hidden = false;
    }
    load();
    return box;
  }

  /* ------------------------------------------------------------------ match day: «يوم المباراة» and «مباريات اليوم» */
  // On a day the team plays (a board match dated today), the overview opens with the match: the opponent, the time and
  // the place, a countdown, then the live score with the minute (yb_match_live, read every 20 seconds while the tab is
  // open), then the result. Nothing new on the server: the published board, the dates and the live table already exist.
  const MDAY_MS = 20000;
  const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function untilText(date, time) {
    if (!time) return '';
    const t = new Date(`${date}T${time}:00`);
    if (isNaN(t)) return '';
    const mins = Math.round((t - Date.now()) / 60000);
    if (mins <= 0) return mins > -120 ? 'حان موعدها' : '';
    const hh = Math.floor(mins / 60), mm = mins % 60;
    return 'تبدأ بعد ' + (hh ? `${hh} ${hh === 1 ? 'ساعة' : hh === 2 ? 'ساعتين' : 'ساعات'}` + (mm ? ` و${mm} دقيقة` : '') : `${mm} دقيقة`);
  }
  const liveMinute = x => (x && x.started_at ? Math.max(1, Math.floor((Date.now() - new Date(x.started_at).getTime()) / 60000) + 1) : null);
  // the match-day timers stop together when the screen changes
  // one set of timers per card (a screen drawn again replaces its own), all stopped when the screen changes
  function mdayStops(key, ...fns) {
    S.mdays = S.mdays || {};
    if (S.mdays[key]) S.mdays[key]();
    S.mdays[key] = () => fns.forEach(f => { try { f(); } catch (e) { /* already stopped */ } });
  }
  function matchDayCard(teamId, teamName, who) {
    const box = h('section', { class: 'a-card a-mday', hidden: true, 'aria-labelledby': 'a-mday-h', 'data-matchday': '' });
    const D = { m: null, opp: '', place: '', live: null, ours: null, day: localDay(new Date()) };
    async function load() {
      const r = await teamOnBoard(teamId, teamName);
      const m = r && r.v.matches.find(x => x.date === D.day);
      if (!m) { box.hidden = true; return; }
      D.m = m; D.ours = r.v.id; D.opp = nameOf(r.st, m.opponent);
      const [lv, ev] = await Promise.all([read('yb_match_live', { select: 'comp,match_key,a,b,sa,sb,status,started_at,updated_at,approved_at', filter: { match_key: 'eq.' + m.key } }),
        D.place ? Promise.resolve(null) : read('yb_events', { select: EV_SELECT, order: 'starts_at.asc' })]);
      D.live = lv && lv.ok && Array.isArray(lv.data) ? lv.data.find(x => x.comp === 'football') || null : D.live;
      if (ev && ev.ok && Array.isArray(ev.data)) {
        const e = ev.data.find(x => x.kind === 'match' && localDay(new Date(x.starts_at)) === D.day && ((x.team_ids || []).includes(teamId) || !(x.team_ids || []).length));
        if (e) { D.place = e.place || ''; if (!D.m.time) D.m.time = fmtHour(e.starts_at); }
      }
      paint();
    }
    function score() {
      const x = D.live;
      if (x && x.status !== 'approved') return x.a === D.ours ? [x.sa, x.sb] : [x.sb, x.sa];
      if (D.m.played && D.m.result) return [D.m.result.gf, D.m.result.ga];
      if (x) return x.a === D.ours ? [x.sa, x.sb] : [x.sb, x.sa];
      return null;
    }
    function paint() {
      if (!D.m) return;
      const x = D.live, sc = score();
      const phase = D.m.played || (x && x.status === 'approved') ? 'done' : x && x.status === 'live' ? 'live' : x && (x.status === 'final' || x.status === 'returned') ? 'wait' : 'before';
      const title = who === 'parent' ? 'اليوم مباراة فريق ابنك' : 'اليوم مباراتكم';
      const when = [D.m.time ? 'الساعة ' + D.m.time : '', D.place, `${STAGE[D.m.stage] || ''} · الجولة ${D.m.round}`].filter(Boolean).join(' · ');
      const nodes = [h('div', { class: 'a-mday-top' }, h('span', { class: 'a-mday-tag' }, icon('trophy'), h('span', { text: 'يوم المباراة' })),
        phase === 'live' ? h('span', { class: 'a-mday-live' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: `جارية الآن · الدقيقة ${liveMinute(x) || 1}` })) : null),
        h('h3', { id: 'a-mday-h', text: phase === 'before' ? title : phase === 'done' ? 'انتهت مباراة اليوم' : 'مباراة اليوم' })];
      const teams = h('div', { class: 'a-mday-vs' }, h('b', { class: 'a-mday-t', text: teamName }),
        sc ? h('b', { class: 'a-mday-s', dir: 'ltr', 'aria-label': `النتيجة ${sc[0]} مقابل ${sc[1]}`, text: `${sc[1]} – ${sc[0]}` }) : h('span', { class: 'a-mday-x', text: 'ضد' }),
        h('b', { class: 'a-mday-t', text: D.opp }));
      nodes.push(teams, h('p', { class: 'a-hint a-mday-when', text: when }));
      if (phase === 'before') {
        const u = untilText(D.day, D.m.time);
        if (u) nodes.push(h('p', { class: 'a-mday-count', role: 'timer', 'aria-live': 'off', text: u }));
        if (who === 'leader') nodes.push(h('ul', { class: 'a-mday-tips' },
          h('li', { text: 'احضروا قبل الموعد بعشرين دقيقة على الأقل.' }),
          h('li', { text: 'تأكّد من حضور اللاعبين وسجّله في «المباريات والمواعيد».' }),
          h('li', { text: 'التأخر أو الغياب يُحسب وفق لائحة الدوري.' })));
      } else if (phase === 'wait') nodes.push(h('p', { class: 'a-lead', text: 'انتهت المباراة، والنتيجة بانتظار اعتماد الإدارة. لا تدخل الترتيب قبل اعتمادها.' }));
      else if (phase === 'done' && sc) {
        const o = sc[0] > sc[1] ? 'فوز، مبارك!' : sc[0] < sc[1] ? 'خسارة، والجولة القادمة فرصة جديدة.' : 'تعادل.';
        nodes.push(h('p', { class: 'a-lead', text: o }));
      }
      nodes.push(h('div', { class: 'a-actions' },
        who === 'leader' && phase === 'before' ? btn('الحضور والمواعيد', 'calendar', 'btn-primary', () => goSec('matches'), { 'data-fk': 'mday-go' }) : null,
        h('a', { class: 'btn btn-ghost btn-sm', href: 'tournament.html' }, icon('trophy'), h('span', { text: 'لوحة البطولة' })),
        h('a', { class: 'btn btn-ghost btn-sm', href: 'tournament.html?screen=1', target: '_blank', rel: 'noopener' }, icon('eye'), h('span', { text: 'شاشة العرض' }))));
      box.className = 'a-card a-mday is-' + phase;
      put(box, ...nodes);
      box.hidden = false;
    }
    box.start = () => {
      const stop = YB.poll ? YB.poll(load, MDAY_MS) : (load(), null);
      const tick = setInterval(() => { if (D.m && !box.hidden) paint(); }, 30000);
      mdayStops('team', () => stop && stop(), () => clearInterval(tick));
    };
    return box;
  }
  // «مباريات اليوم» for the officer and the admin: every board match dated today, with its live state
  function todayCard() {
    const box = h('section', { class: 'a-card a-today', hidden: true, 'aria-labelledby': 'a-today-h', 'data-today': '' });
    const day = localDay(new Date());
    async function load() {
      const g = await boardOnce();
      const st = g && g.state;
      let fb = null;
      try { fb = st && window.YTour ? window.YTour.football(st) : null; } catch (e) { fb = null; }
      const list = [];
      if (fb && fb.drawn) {
        const take = (stage, gname, rounds) => (rounds || []).forEach(r => r.matches.forEach(m => {
          const d = (m.res && m.res.date) || (m.sched && m.sched.date) || '';
          if (d === day) list.push({ key: m.key, a: m.a, b: m.b, time: (m.res && m.res.time) || (m.sched && m.sched.time) || '', label: `${STAGE[stage]}${gname ? ' · المجموعة ' + gname : ''} · الجولة ${r.round}`, res: m.res, sa: m.sa, sb: m.sb });
        }));
        fb.groups.forEach(x => take('group', x.name, x.rounds));
        if (fb.final) take('final', '', fb.final.rounds);
      }
      if (!list.length) { box.hidden = true; return; }
      const lv = await read('yb_match_live', { select: 'comp,match_key,a,b,sa,sb,status,started_at' });
      const rows = lv.ok && Array.isArray(lv.data) ? lv.data.filter(x => x.comp === 'football') : [];
      list.sort((p, q) => String(p.time).localeCompare(String(q.time)));
      put(box, h('div', { class: 'a-mday-top' }, h('h3', { id: 'a-today-h' }, icon('trophy'), h('span', { text: `مباريات اليوم (${list.length})` })),
        h('a', { class: 'btn btn-ghost btn-sm', href: 'tournament.html?screen=1', target: '_blank', rel: 'noopener' }, icon('eye'), h('span', { text: 'شاشة العرض' }))),
        h('ul', { class: 'a-today-l' }, list.map(m => {
          const x = rows.find(r => r.match_key === m.key);
          const s = m.res ? `${m.sa} – ${m.sb}` : x ? (x.a === m.a ? `${x.sa} – ${x.sb}` : `${x.sb} – ${x.sa}`) : '';
          const state = m.res ? chip('معتمدة', 'ok') : !x ? chip('لم تبدأ', 'muted') : chip(RES_W[x.status] + (x.status === 'live' ? ` · د ${liveMinute(x)}` : ''), x.status === 'live' ? 'brand' : x.status === 'returned' ? 'sun' : 'muted');
          return h('li', { class: 'a-today-i', 'data-today-key': m.key },
            h('span', { class: 'a-today-time', text: m.time || '—' }),
            h('span', { class: 'a-today-t' }, h('b', { text: `${nameOf(st, m.a)} ضد ${nameOf(st, m.b)}` }), h('small', { class: 'a-hint', text: m.label })),
            s ? h('b', { class: 'a-today-s', dir: 'ltr', text: s.split(' – ').reverse().join(' – ') }) : null, state);
        })));
      box.hidden = false;
    }
    box.start = () => { const stop = YB.poll ? YB.poll(load, MDAY_MS) : (load(), null); mdayStops('today', () => stop && stop()); };
    return box;
  }

  /* ------------------------------------------------------------------ the dashboard (signed in) */
  // Signed in, the page becomes an app: the site's banner goes, a side menu jumps between the role's sections and marks the
  // one in view, and «نظرة عامة» opens with summary tiles. Every section stays on the page (nothing is locked behind a
  // tab), so the screen also reads top to bottom on a phone, where the menu becomes a sliding bar.
  function dashLayout(groups) {
    const sh = S.sh;
    if (!sh) return;
    S.lastGroups = groups.filter(Boolean);
    const hidden = (S.prefs && S.prefs.hidden_sections) || [];
    const order = (S.prefs && S.prefs.section_order) || [];
    const rank = g => g.key === 'home' ? -1 : (order.includes(g.key) ? order.indexOf(g.key) : 1000);
    const secs = groups.filter(g => g && g.nodes.some(Boolean) && (g.key === 'home' || !hidden.includes(g.key)))
      .map((g, i) => [g, i]).sort((a, b) => (rank(a[0]) - rank(b[0])) || (a[1] - b[1])).map(x => x[0]);
    const nodes = secs.map(g => h('section', { class: 'a-sec', id: 'sec-' + g.key, 'aria-labelledby': 'sec-h-' + g.key, 'data-sec': g.key },
      h('h2', { class: 'a-sec-h', id: 'sec-h-' + g.key, tabIndex: -1 }, icon(g.icon), h('span', { text: g.label })),
      h('div', { class: 'a-grid' + (g.one ? ' one' : '') }, g.nodes.filter(Boolean), g.key === 'home' && sh.adInline ? sh.adInline : null)));
    const mark = k => sh.nav.querySelectorAll('[data-nav]').forEach(a => {
      const on = a.dataset.nav === k;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    const go = k => {
      const s = document.getElementById('sec-' + k);
      if (!s) return;
      const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      s.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      s.querySelector('.a-sec-h').focus({ preventScroll: true });
      mark(k);
    };
    put(sh.nav, h('ul', { class: 'a-nav' }, secs.map((g, i) => h('li', { 'data-nav-li': g.key },
      h('a', { href: '#sec-' + g.key, class: 'a-nav-l' + (i ? '' : ' on'), 'aria-current': i ? null : 'true', 'data-nav': g.key,
        onclick: e => { e.preventDefault(); go(g.key); } }, icon(g.icon), h('span', { text: g.label }))))));
    put(sh.body, ...nodes);
    // the entrance plays once per screen, not after every save
    if (S.fxSeq !== S.seq) { S.fxSeq = S.seq; FX.reveal(sh.body.querySelectorAll('.a-sec-h, .a-grid > *')); }
    if (S.dashObs) { S.dashObs.disconnect(); S.dashObs = null; }
    if (S.dashMo) { S.dashMo.disconnect(); S.dashMo = null; }
    // a section whose cards are all hidden (nothing to show yet) leaves the page and the menu until one appears
    const sync = () => nodes.forEach(s => {
      const empty = !Array.from(s.querySelector('.a-grid').children).some(c => !c.hidden);
      if (s.hidden !== empty) s.hidden = empty;
      const li = sh.nav.querySelector(`[data-nav-li="${s.dataset.sec}"]`);
      if (li && li.hidden !== empty) li.hidden = empty;
    });
    sync();
    if (window.MutationObserver) {
      S.dashMo = new MutationObserver(sync);
      nodes.forEach(s => S.dashMo.observe(s.querySelector('.a-grid'), { attributes: true, attributeFilter: ['hidden'], childList: true, subtree: true }));
    }
    if (window.IntersectionObserver) {
      S.dashObs = new IntersectionObserver(es => {
        const v = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (v) mark(v.target.dataset.sec);
      }, { rootMargin: '-96px 0px -55% 0px' });
      nodes.forEach(s => S.dashObs.observe(s));
    }
  }
  // a summary tile; value undefined = loading (filled later with .set)
  const NO_RING = ['ترتيب المجموعة'];
  function tile(label, ic, value, sub, tone) {
    const v = h('b', { class: 'a-kpi-v' });
    const s = h('small', { class: 'a-kpi-s', text: sub || '' });
    const rg = h('span', { class: 'a-kpi-r', 'aria-hidden': 'true', hidden: true });
    const el = h('div', { class: 'a-kpi' + (tone ? ' t-' + tone : ''), role: 'group', 'aria-label': label, 'data-kpi': label },
      h('span', { class: 'a-kpi-i', 'aria-hidden': 'true' }, icon(ic)), h('span', { class: 'a-kpi-l', text: label }), v, s, rg);
    // the number counts up; "x من y" also draws a small ring
    const show = t => {
      FX.countUp(v, t);
      const m = NO_RING.includes(label) ? null : /^(\d+(?:\.\d+)?) من (\d+)$/.exec(t);
      if (m && Number(m[2]) > 0) { if (!rg.firstChild) rg.append(FX.ring(0)); rg.firstChild.set(Number(m[1]) / Number(m[2]) * 100); rg.hidden = false; } else rg.hidden = true;
    };
    show(value === undefined ? '…' : value === null ? '—' : String(value));
    el.set = (val, sb, tn) => {
      show(val === null || val === undefined ? '—' : String(val));
      s.textContent = sb || '';
      el.className = 'a-kpi' + (tn ? ' t-' + tn : '');
    };
    return el;
  }
  const kpis = (...t) => h('div', { class: 'a-kpis', 'data-kpis': '' }, t.filter(Boolean));
  // the published board, read once per screen
  function boardOnce() {
    if (!S.boardP) S.boardP = Promise.resolve().then(() => YB.getState()).catch(() => null);
    return S.boardP;
  }
  async function teamOnBoard(teamId, teamName) {
    const g = await boardOnce();
    const st = g && g.state;
    if (!st || !window.YTour) return null;
    const t = (st.teams || []).find(x => x.id === teamId) || (st.teams || []).find(x => x.name === teamName);
    if (!t) return null;
    try { return { st, v: window.YTour.teamView(st, t.id) }; } catch (e) { return null; }
  }
  function fillMatchTiles(tNext, tPos, teamId, teamName) {
    teamOnBoard(teamId, teamName).then(r => {
      if (!r || r.v.group === null) { tNext.set('—', 'تظهر بعد القرعة'); if (tPos) tPos.set('—', 'تظهر بعد القرعة'); return; }
      const n = r.v.next;
      tNext.set(n ? 'ضد ' + nameOf(r.st, n.opponent) : '—', n ? ([n.date, n.time].filter(Boolean).join(' · ') || `${STAGE[n.stage] || ''} · الجولة ${n.round}`) : 'لا مباريات متبقية', n ? 'brand' : '');
      if (tPos) {
        const size = ((r.st.groups || [])[r.v.group] || []).length || 4;
        tPos.set(r.v.position ? `${r.v.position} من ${size}` : '—', `المجموعة ${r.v.groupName || ''} · ${FOOT[r.v.status] || ''}`, r.v.position === 1 ? 'ok' : '');
      }
    });
  }
  function resultTile(t) {
    YB.rpc('yb_my_scores', {}).then(r => {
      const d = r.ok && r.data;
      const mine = d && d.published && Array.isArray(d.teams) ? d.teams[0] : null;
      if (mine) t.set(`${fmtPts(mine.total)} من 100`, `المركز ${mine.rank}`, 'ok'); else t.set('—', 'بعد إعلان النتائج');
    });
    return t;
  }
  function leaderTiles(t) {
    const ms = L.members, minors = ms.filter(m => isMinor(m.age)), got = minors.filter(m => m.consent_status === 'received').length;
    const tNext = tile('المباراة القادمة', 'calendar'), tPos = tile('ترتيب المجموعة', 'trophy');
    const tSubs = tile('المشاريع المقبولة', 'image'), tChat = tile('رسائل جديدة', 'bell');
    fillMatchTiles(tNext, tPos, t.team_id, t.team_name);
    // projects open after approval (as in the projects card): no read before that
    if (t.status !== 'approved') tSubs.set('—', 'بعد اعتماد الفريق');
    else subsOf(t.team_id).then(rows => {
      tSubs.set(rows ? rows.filter(x => x.status === 'accepted').length : '—', rows ? `من ${rows.length} أُرسلت` : '');
    });
    YB.rpc('yb_chat_unread', {}).then(r => { const n = r.ok && typeof r.data === 'number' ? r.data : null; tChat.set(n, 'في غرفة القادة', n ? 'ok' : ''); });
    return kpis(
      tile('حالة الفريق', 'flag', STATUS[t.status] || t.status, t.status === 'approved' ? 'مشارك في المسابقة' : 'قبل الاعتماد', t.status === 'approved' ? 'ok' : t.status === 'returned' ? 'sun' : ''),
      tile('الأعضاء', 'users', `${ms.length} من ${MAX}`, ms.length < MIN ? `الحد الأدنى ${MIN}` : 'العدد مكتمل', ms.length < MIN ? 'sun' : ''),
      tile('موافقات الأهل', 'user-check', minors.length ? `${got} من ${minors.length}` : '—', minors.length && got < minors.length ? 'تنقص موافقات' : 'مكتملة', minors.length && got < minors.length ? 'sun' : 'ok'),
      tNext, tPos, tSubs, resultTile(tile('نتيجة الفريق', 'award')), tChat);
  }
  function memberTiles(row) {
    const tNext = tile('المباراة القادمة', 'calendar'), tPos = tile('ترتيب المجموعة', 'trophy');
    fillMatchTiles(tNext, tPos, row.team_id, row.team_name);
    return kpis(tile('الفريق', 'flag', STATUS[row.status] || row.status, row.team_name, row.status === 'approved' ? 'ok' : ''), tNext, tPos, resultTile(tile('نتيجة الفريق', 'award')));
  }
  function parentTiles(kids) {
    const got = kids.filter(k => k.consent_status === 'received').length;
    const first = kids[0];
    const tNext = tile('المباراة القادمة', 'calendar'), tPos = tile('ترتيب المجموعة', 'trophy');
    if (first) fillMatchTiles(tNext, tPos, first.team_id, first.team_name); else { tNext.set('—', 'اربط ابنك أولًا'); tPos.set('—', ''); }
    return kpis(tile('الأبناء المرتبطون', 'users', kids.length, kids.length ? kids.map(k => k.full_name.split(' ')[0]).join('، ') : 'لا أحد بعد'),
      tile('الموافقات', 'user-check', kids.length ? `${got} من ${kids.length}` : '—', kids.length && got < kids.length ? 'تنتظر موافقتك' : '', kids.length && got < kids.length ? 'sun' : 'ok'),
      tNext, tPos, resultTile(tile('نتيجة الفريق', 'award')));
  }
  function officerTiles() {
    const ts = [tile('مسابقاتك', 'flag', O.comps.length, O.comps.map(k => COMPS[k] || k).join('، ') || 'لم تُسند بعد')];
    if (O.comps.includes('registration')) { const w = O.teams.filter(t => t.status === 'submitted').length; ts.push(tile('طلبات بانتظارك', 'users', w, 'تسجيل الفرق', w ? 'sun' : 'ok')); }
    if (O.comps.some(k => k === 'football' || k === 'chess')) {
      const t = tile('نتائج للاعتماد', 'flag');
      YB.rpc('yb_results_queue', {}).then(r => { const rows = r.ok && Array.isArray(r.data) ? r.data : null; t.set(rows ? rows.filter(x => x.status === 'live').length : '—', 'مباريات جارية الآن'); });
      ts.push(t);
    }
    if (O.comps.includes('projects')) {
      const t = tile('مشاريع للمراجعة', 'image');
      YB.rpc('yb_submissions_queue', {}).then(r => { const rows = r.ok && Array.isArray(r.data) ? r.data : null; const n = rows ? rows.filter(x => x.status === 'submitted').length : null; t.set(n, 'بانتظار قرارك', n ? 'sun' : ''); });
      ts.push(t);
    }
    const tChat = tile('رسائل جديدة', 'bell');
    YB.rpc('yb_chat_unread', {}).then(r => { const n = r.ok && typeof r.data === 'number' ? r.data : null; tChat.set(n, 'في غرفة القادة', n ? 'ok' : ''); });
    ts.push(tChat);
    return kpis(...ts);
  }

  /* ------------------------------------------------------------------ DASHBOARD 2 (owner request, Nov 2026): motion, the welcome
     card, the team's mark and leadership, badges, the team's run, the competition pulse and the admin's home */
  // Motion comes from js/dash-fx.js; without it (or with reduced motion on the device) everything simply shows.
  const FX = window.YBFx || { reduce: () => true, reveal() {}, countUp(el, t) { el.textContent = t; }, ring: () => { const s = h('span'); s.set = () => {}; return s; },
    confetti: () => false, pulse() {}, dockPill() {}, countdown: () => () => {} };
  const LOGO_BUCKET = 'yanabee-logos', DASH_KEY = 'yanabee-dash';
  // what this device has already celebrated (badges seen, the approval): decoration only, never data
  const dashStore = {
    get() { try { const v = JSON.parse(localStorage.getItem(DASH_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
    set(v) { try { localStorage.setItem(DASH_KEY, JSON.stringify(v)); } catch (e) { /* private mode: nothing is remembered */ } }
  };
  const niceDay = d => { try { const x = new Date(`${d}T00:00:00`); return isNaN(x) ? String(d || '') : x.toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return String(d || ''); } };
  const firstName = n => String(n || '').trim().split(/\s+/)[0] || '';

  /* --- the team's mark: its logo when it has one, else its badge on its color (yb_team_style; logo_path from 0014) */
  function teamStyles(fresh) {
    if (fresh) S.stylesP = null;
    if (!S.stylesP) S.stylesP = (async () => {
      let r = await read('yb_team_style', { select: 'team_id,color,badge,logo_path' });
      S.has14 = r.ok;   // the logo column and the assistant's title arrived together (migration 0014)
      if (!r.ok) r = await read('yb_team_style', { select: 'team_id,color,badge' });
      const map = {};
      (r.ok && Array.isArray(r.data) ? r.data : []).forEach(x => { map[x.team_id] = x; });
      return map;
    })();
    return S.stylesP;
  }
  function teamMark(teamId, cls) {
    const el = h('span', { class: 'a-tm' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true', 'data-tm': teamId || '' }, h('span', { class: 'a-tm-e', text: BADGES.star[1] }));
    if (teamId) teamStyles().then(async map => {
      const st = map[teamId] || {};
      el.style.setProperty('--tc', (PALETTE[st.color] || PALETTE.teal)[1]);
      put(el, h('span', { class: 'a-tm-e', text: (BADGES[st.badge] || BADGES.star)[1] }));
      if (!st.logo_path) return;
      const u = await photoUrls([st.logo_path], LOGO_BUCKET);
      if (u[st.logo_path]) { put(el, h('img', { src: u[st.logo_path], alt: '' })); el.classList.add('has-logo'); }
    });
    return el;
  }
  const refreshMarks = teamId => root.querySelectorAll('[data-tm]').forEach(n => { if (n.dataset.tm === teamId) n.replaceWith(teamMark(teamId, n.className.replace(/\ba-tm\b|\bhas-logo\b/g, '').trim())); });
  function subsOf(teamId) {
    S.subsP = S.subsP || {};
    if (!S.subsP[teamId]) S.subsP[teamId] = read('yb_submissions', { select: 'id,status', filter: { team_id: 'eq.' + teamId } }).then(r => (r.ok && Array.isArray(r.data) ? r.data : null));
    return S.subsP[teamId];
  }
  function celebrateOnce(key, msg) {
    const st = dashStore.get(), c = st.c || {};
    if (c[key]) return false;
    c[key] = 1; st.c = c; dashStore.set(st);
    FX.confetti();
    if (msg) say(msg);
    return true;
  }

  /* --- the welcome card: a greeting, the team's mark, a live countdown to the next match and shortcuts */
  // o: { name, sub, teamId?, teamName?, actions: [[label, icon, run, key]] }
  function heroCard(o) {
    const hr = new Date().getHours();
    const greet = hr >= 4 && hr < 12 ? 'صباح الخير' : 'مساء الخير';
    const first = firstName(o.name);
    const cd = h('div', { class: 'a-hero2-cd', hidden: true, 'data-hero-next': '' });
    const el = h('section', { class: 'a-hero2', 'aria-labelledby': 'hero-h', 'data-hero': '' },
      h('div', { class: 'a-hero2-bg', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
      h('div', { class: 'a-hero2-top' }, o.teamId ? teamMark(o.teamId, 'lg') : h('span', { class: 'a-tm lg plain', 'aria-hidden': 'true' }, icon('sparkles')),
        h('div', { class: 'a-hero2-t' }, h('h3', { id: 'hero-h', text: first ? `${greet} يا ${first}` : greet }), o.sub ? h('p', { text: o.sub }) : null)),
      cd,
      o.actions && o.actions.length ? h('div', { class: 'a-hero2-qa', role: 'group', 'aria-label': 'اختصارات' },
        o.actions.filter(Boolean).map(a => h('button', { type: 'button', class: 'a-qa', 'data-fk': 'qa-' + a[3], onclick: a[2] }, icon(a[1]), h('span', { text: a[0] })))) : null);
    if (o.teamId) teamStyles().then(map => { const st = map[o.teamId]; el.style.setProperty('--tc', (PALETTE[st && st.color] || PALETTE.teal)[1]); });
    el.start = () => {
      if (!o.teamId) return;
      teamOnBoard(o.teamId, o.teamName).then(r => {
        const n = r && r.v.next;
        if (!n) return;
        const when = n.date ? new Date(`${n.date}T${n.time || '00:00'}:00`) : null;
        const head = h('span', { class: 'a-hero2-cd-l' }, 'المباراة القادمة ضد ', h('b', { text: nameOf(r.st, n.opponent) }));
        const dateTxt = [n.date ? niceDay(n.date) : '', n.time].filter(Boolean).join(' · ');
        if (when && !isNaN(when) && when.getTime() > Date.now()) {
          const cells = h('div', { class: 'a-cd', role: 'timer', 'aria-label': 'الوقت المتبقي للمباراة القادمة' });
          put(cd, head, cells, dateTxt ? h('small', { text: dateTxt }) : null);
          mdayStops('hero', FX.countdown(cells, when, () => { put(cd, head, h('small', { text: 'حان موعدها' })); }));
        } else put(cd, head, h('small', { text: dateTxt || 'يُعلن الموعد قريبًا' }));
        cd.hidden = false;
      });
    };
    return el;
  }

  /* --- «قيادة الفريق»: who leads the team (yb_team_staff, 0014). The leader picks the assistant: a title, no extra permission */
  // o: { members?: () => [{id, full_name, is_leader, roles}], after?: async msg => {} } for the leader's picker
  function staffCard(teamId, o) {
    const el = h('section', { class: 'a-card a-staff', 'aria-labelledby': 'staff-h', 'data-staff': '', hidden: true });
    async function load() {
      const r = await YB.rpc('yb_team_staff', { team_id: teamId });
      const d = r.ok && r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : null;
      if (!d) { el.hidden = true; return; }
      const row = (key, title, name, ic, empty) => h('li', { class: 'a-staff-r', 'data-staff-row': key }, h('span', { class: 'a-staff-i ' + key, 'aria-hidden': 'true' }, icon(ic)),
        h('div', {}, h('small', { text: title }), h('b', { class: name ? '' : 'none', text: name || empty })));
      const nodes = [h('h3', { id: 'staff-h' }, icon('shield'), h('span', { text: 'قيادة الفريق' })),
        h('ul', { class: 'a-staff-l' }, row('ld', 'قائد الفريق', d.leader, 'flag', '—'), row('as', 'مساعد القائد', d.assistant, 'user-check', 'لم يُحدَّد بعد'),
          d.coord ? row('co', 'مسؤول التنسيق والتوثيق', d.coord, 'calendar', '') : null)];
      const ms = d.can_edit && o && o.members ? o.members().filter(m => !m.is_leader) : null;
      if (ms) {
        const id = uid('f'), cur = ms.find(m => Array.isArray(m.roles) && m.roles.includes('assistant'));
        const sel = h('select', { id, 'data-fk': 'staff-sel' }, h('option', { value: '', text: '— لا أحد —' }), ms.map(m => h('option', { value: m.id, selected: !!cur && cur.id === m.id, text: m.full_name })));
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const save = btn('احفظ المساعد', 'check', 'btn-primary', async () => {
          save.disabled = true;
          const x = await YB.rpc('yb_set_assistant', { team_id: teamId, member_id: sel.value || null });
          save.disabled = false;
          const bad = rpcFail(x);
          if (bad) { if (sessionLost(bad)) return; msg.textContent = errMsg(bad); msg.hidden = false; say(msg.textContent); return; }
          if (o.after) await o.after(sel.value ? 'حُفظ مساعد القائد.' : 'أُزيل مساعد القائد.');
          await load();
          const f = el.querySelector('[data-fk="staff-sel"]'); if (f) f.focus({ preventScroll: true });
        }, { 'data-fk': 'staff-save' });
        nodes.push(ms.length ? h('div', { class: 'a-staff-ed' }, h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: 'اختر مساعد القائد من أعضاء الفريق' }), sel), save, msg,
          h('small', { class: 'a-hint', text: 'لقب داخل الفريق يراه أعضاء فريقك وأولياء أمورهم وإدارة المسابقة. لا يمنح صلاحيات إضافية.' }))
          : h('p', { class: 'a-hint', text: 'أضف أعضاء الفريق أولًا، ثم اختر منهم مساعدًا لك.' }));
      }
      put(el, ...nodes);
      el.hidden = false;
    }
    el.start = load;
    return el;
  }

  /* --- «إنجازات الفريق»: badges earned by the TEAM (never by a child), from what the screen already reads */
  // each: [key, mark, title, how, test(ctx) -> [have, need] | null when it cannot be known on this screen]
  const BADGE_DEFS = [
    ['roster', '👥', 'فريق مكتمل', `اجمع ${MIN} أعضاء على الأقل`, c => (c.members === null ? null : [Math.min(c.members, MIN), MIN])],
    ['consents', '📝', 'موافقات مكتملة', 'استلم موافقات كل أولياء الأمور', c => (c.minors === null || !c.minors ? null : [c.got, c.minors])],
    ['approved', '✅', 'فريق معتمد', 'اعتماد الإدارة لتسجيل الفريق', c => [c.status === 'approved' ? 1 : 0, 1]],
    ['kickoff', '⚽', 'صافرة البداية', 'العبوا مباراتكم الأولى', c => [Math.min(c.played, 1), 1]],
    ['win1', '🥇', 'أول فوز', 'افوزوا بمباراة', c => [Math.min(c.wins, 1), 1]],
    ['win3', '🔥', 'ثلاثة انتصارات', 'افوزوا بثلاث مباريات', c => [Math.min(c.wins, 3), 3]],
    ['clean', '🧤', 'شباك نظيفة', 'أنهوا مباراة دون أن يُسجَّل عليكم هدف', c => [c.clean ? 1 : 0, 1]],
    ['goals10', '🎯', 'عشرة أهداف', 'سجّلوا عشرة أهداف في المسابقة', c => [Math.min(c.gf, 10), 10]],
    ['top', '👑', 'صدارة المجموعة', 'تصدّروا مجموعتكم', c => [c.top ? 1 : 0, 1]],
    ['final', '🚀', 'إلى الدور النهائي', 'تأهّلوا من دور المجموعات', c => [c.through ? 1 : 0, 1]],
    ['podium', '🏆', 'منصة التتويج', 'أحد المراكز الثلاثة الأولى', c => [c.podium ? 1 : 0, 1]],
    ['proj1', '💡', 'أول مشروع مقبول', 'قدّموا مشروعًا أو مبادرة وتُقبل', c => (c.accepted === null ? null : [Math.min(c.accepted, 1), 1])],
    ['proj3', '🌱', 'ثلاثة مشاريع مقبولة', 'ثلاثة أعمال مقبولة', c => (c.accepted === null ? null : [Math.min(c.accepted, 3), 3])]];
  // o: { teamId, teamName, status, roster?: () => ({ members, minors, got }) }
  function badgesCard(o) {
    const el = h('section', { class: 'a-card a-bdgs', 'aria-labelledby': 'bdg-h', 'data-badges': '', hidden: true });
    async function paint() {
      const [r, subs] = await Promise.all([teamOnBoard(o.teamId, o.teamName), (el.status || o.status) === 'approved' ? subsOf(o.teamId) : Promise.resolve([])]);
      const v = r && r.v, played = v ? v.matches.filter(m => m.played) : [];
      const ro = o.roster ? o.roster() : { members: null, minors: null, got: null };
      const status = el.status || o.status;
      const ctx = { members: ro.members, minors: ro.minors, got: ro.got, status,
        played: played.length, wins: played.filter(m => m.result.outcome === 'W').length, clean: played.some(m => m.result.ga === 0 && !m.result.adm),
        gf: v && v.row ? v.row.gf : 0, top: !!(v && v.position === 1 && played.length), through: !!(v && ['qualified', 'final', 'first', 'second', 'third'].includes(v.status)),
        podium: !!(v && v.podium), accepted: subs ? subs.filter(x => x.status === 'accepted').length : null };
      const list = BADGE_DEFS.map(b => { const p = b[4](ctx); return p ? { key: b[0], mark: b[1], title: b[2], how: b[3], have: p[0], need: p[1], on: p[0] >= p[1] } : null; }).filter(Boolean);
      const got = list.filter(b => b.on);
      const st = dashStore.get(), seen = (st.b || {})[o.teamId];
      const fresh = seen ? got.filter(b => !seen.includes(b.key)) : [];
      st.b = Object.assign({}, st.b, { [o.teamId]: got.map(b => b.key) });
      dashStore.set(st);
      const rg = FX.ring(list.length ? got.length / list.length * 100 : 0);
      put(el,
        h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'bdg-h' }, icon('award'), h('span', { text: 'إنجازات الفريق' })),
          h('span', { class: 'a-bdgs-n' }, rg, h('b', { text: `${got.length} من ${list.length}` }))),
        fresh.length ? h('p', { class: 'a-bdgs-new', role: 'status' }, `إنجاز جديد: ${fresh.map(b => b.title).join('، ')}`) : null,
        h('ul', { class: 'a-bdgs-l' }, list.map(b => h('li', { class: 'a-bdg' + (b.on ? ' on' : '') + (fresh.includes(b) ? ' new' : ''), 'data-badge': b.key },
          h('span', { class: 'a-bdg-m', 'aria-hidden': 'true', text: b.mark }),
          h('b', { text: b.title }),
          b.on ? h('small', { class: 'a-bdg-ok' }, icon('check'), h('span', { text: 'تحقّق' }))
            : h('small', { class: 'a-bdg-how', text: b.how + (b.need > 1 ? ` (${b.have} من ${b.need})` : '') }),
          !b.on && b.need > 1 ? h('span', { class: 'a-bdg-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(b.have / b.need * 100)}%` })) : null))));
      el.hidden = false;
      if (fresh.length) { FX.confetti(); say(`إنجاز جديد لفريقك: ${fresh.map(b => b.title).join('، ')}`); }
    }
    el.start = paint;
    el.refresh = paint;
    return el;
  }

  /* --- «مشوار الفريق»: played, points, goals, the last results and the group table with the team's row lit */
  function runCard(teamId, teamName) {
    const el = h('section', { class: 'a-card a-run', 'aria-labelledby': 'run-h', 'data-run': '', hidden: true });
    el.start = async () => {
      const r = await teamOnBoard(teamId, teamName);
      if (!r || r.v.group === null || !r.v.row) { el.hidden = true; return; }
      const row = r.v.row, played = r.v.matches.filter(m => m.played);
      let fb = null;
      try { fb = window.YTour.football(r.st); } catch (e) { fb = null; }
      const table = fb && fb.groups[r.v.group] ? fb.groups[r.v.group].table : [];
      const stat = (label, val, cls) => { const b = h('b', {}); FX.countUp(b, String(val)); return h('li', { class: cls || '' }, b, h('small', { text: label })); };
      const WDL = [['w', 'فوز', row.w], ['d', 'تعادل', row.d], ['l', 'خسارة', row.l]];
      const LET = { W: ['ف', 'w', 'فوز'], D: ['ت', 'd', 'تعادل'], L: ['خ', 'l', 'خسارة'] };
      const maxPts = Math.max(1, ...table.map(x => x.pts));
      put(el,
        h('div', { class: 'a-run-top' }, h('h3', { id: 'run-h' }, icon('chart'), h('span', { text: 'مشوار الفريق' })), chip(`المجموعة ${r.v.groupName || ''}`, 'brand')),
        h('ul', { class: 'a-run-nums', 'aria-label': 'أرقام الفريق' }, stat('لعب', row.p), stat('نقاط', row.pts, 'pts'), stat('له', row.gf), stat('عليه', row.ga)),
        row.p ? h('div', { class: 'a-run-wdl' },
          h('div', { class: 'a-run-bar', 'aria-hidden': 'true' }, WDL.filter(x => x[2]).map(x => h('i', { class: x[0], style: `flex-grow:${x[2]}` }))),
          h('ul', { class: 'a-run-leg' }, WDL.map(x => h('li', {}, h('i', { class: x[0], 'aria-hidden': 'true' }), h('span', { text: `${x[1]} ${x[2]}` })))))
          : h('p', { class: 'a-hint', text: 'لم يلعب الفريق مباراة بعد. تظهر هنا النتائج أولًا بأول.' }),
        played.length ? h('div', { class: 'a-run-form' }, h('small', { text: 'آخر النتائج' }),
          h('ol', { class: 'a-run-chips' }, played.slice(-5).map(m => h('li', { class: LET[m.result.outcome][1], title: `ضد ${nameOf(r.st, m.opponent)}: ${m.result.gf} – ${m.result.ga}` },
            h('span', { 'aria-hidden': 'true', text: LET[m.result.outcome][0] }), h('span', { class: 'a-sr', text: `${LET[m.result.outcome][2]} ضد ${nameOf(r.st, m.opponent)} ${m.result.gf} – ${m.result.ga}` }))))) : null,
        table.length ? h('table', { class: 'a-run-tb' }, h('caption', { class: 'a-sr', text: `ترتيب المجموعة ${r.v.groupName || ''}` }),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: '#' }), h('th', { scope: 'col', text: 'الفريق' }), h('th', { scope: 'col', text: 'لعب' }), h('th', { scope: 'col', text: 'نقاط' }))),
          h('tbody', {}, table.map(x => h('tr', { class: x.id === r.v.id ? 'me' : '', 'aria-current': x.id === r.v.id ? 'true' : null },
            h('td', { text: String(x.rank) }), h('th', { scope: 'row' }, h('span', { text: nameOf(r.st, x.id) }), h('i', { class: 'a-run-pb', 'aria-hidden': 'true', style: `width:${Math.round(x.pts / maxPts * 100)}%` })),
            h('td', { text: String(x.p) }), h('td', {}, h('b', { text: String(x.pts) })))))) : null);
      el.hidden = false;
    };
    return el;
  }

  /* --- «نبض المسابقة»: how far the season is, and a moving strip of the latest results and the next matches (public board) */
  const PHASE = { draw: 'قبل القرعة', groups: 'دور المجموعات', final: 'الدور النهائي', done: 'انتهت المباريات' };
  function pulseCard() {
    const el = h('section', { class: 'a-card a-pulse', 'aria-labelledby': 'pulse-h', 'data-pulse': '', hidden: true });
    el.start = async () => {
      const g = await boardOnce();
      const st = g && g.state;
      let fb = null, ov = null;
      try { if (st && window.YTour) { fb = window.YTour.football(st); ov = window.YTour.overview(st); } } catch (e) { fb = null; }
      if (!fb || !fb.drawn || !ov) { el.hidden = true; return; }
      const all = [];
      const take = rounds => (rounds || []).forEach(rd => rd.matches.forEach(m => all.push({ a: m.a, b: m.b, sa: m.sa, sb: m.sb, done: !!m.res,
        date: (m.res && m.res.date) || (m.sched && m.sched.date) || '', time: (m.res && m.res.time) || (m.sched && m.sched.time) || '' })));
      fb.groups.forEach(x => take(x.rounds));
      if (fb.final) take(fb.final.rounds);
      const key = m => `${m.date || '9999'} ${m.time || ''}`;
      const done = all.filter(m => m.done).sort((x, y) => key(y).localeCompare(key(x))).slice(0, 6);
      const next = all.filter(m => !m.done && m.a && m.b).sort((x, y) => key(x).localeCompare(key(y))).slice(0, 5);
      const item = m => h('li', { class: m.done ? 'r' : 'n' }, h('span', { class: 'a-tick-k', text: m.done ? 'نتيجة' : 'قادمة' }),
        h('b', { text: nameOf(st, m.a) }), m.done ? h('span', { class: 'a-tick-s', dir: 'ltr', text: `${m.sa} – ${m.sb}` }) : h('span', { class: 'a-tick-x', text: '×' }), h('b', { text: nameOf(st, m.b) }),
        !m.done && (m.date || m.time) ? h('small', { text: [m.date ? niceDay(m.date) : '', m.time].filter(Boolean).join(' · ') }) : null);
      const items = done.concat(next);
      const f = ov.football, pct = f.total ? Math.round(f.played / f.total * 100) : 0;
      const num = h('b', {});
      FX.countUp(num, `${f.played} من ${f.total}`);
      put(el,
        h('div', { class: 'a-pulse-top' },
          h('span', { class: 'a-pulse-r' }, FX.ring(pct, `لُعب ${pct}% من مباريات كرة القدم`), h('b', { 'aria-hidden': 'true', text: pct + '%' })),
          h('div', {}, h('h3', { id: 'pulse-h' }, icon('trophy'), h('span', { text: 'نبض المسابقة' })),
            h('p', { class: 'a-pulse-p' }, num, h('span', { text: ' مباراة لُعبت · ' + (PHASE[f.phase] || '') })),
            ov.chess && ov.chess.total ? h('p', { class: 'a-pulse-c' }, h('span', { text: `الشطرنج: ${ov.chess.played} من ${ov.chess.total}` }),
              h('span', { class: 'a-pulse-cb', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(ov.chess.played / ov.chess.total * 100)}%` }))) : null),
          h('a', { class: 'btn btn-ghost btn-sm', href: 'tournament.html' }, h('span', { text: 'لوحة البطولة' }), icon('arrow-left'))),
        items.length ? h('div', { class: 'a-tick', role: 'region', 'aria-label': 'آخر النتائج والمباريات القادمة', tabIndex: 0, style: `--dur:${Math.max(18, items.length * 5)}s` },
          h('div', { class: 'a-tick-t' }, h('ul', { class: 'a-tick-l' }, items.map(item)), h('ul', { class: 'a-tick-l', 'aria-hidden': 'true' }, items.map(item)))) : null);
      el.hidden = false;
    };
    return el;
  }

  /* --- the admin's home: what waits for a decision, the key numbers, the teams and who leads them */
  const TEAM_TONE = { draft: 'muted', submitted: 'brand', returned: 'sun', approved: 'ok', rejected: 'bad' };
  const assistantOf = teamId => A.members.find(m => m.team_id === teamId && Array.isArray(m.roles) && m.roles.includes('assistant')) || null;
  function drawAdminHome(panel) {
    const me = A.profiles.find(p => p.id === A.me) || S.me || {};
    const go = (tab, fk, pre) => () => { if (pre) pre(); A.tab = tab; drawAdmin(fk || 'tab-' + tab); window.scrollTo({ top: 0, behavior: smooth() }); };
    const hero = heroCard({ name: me.full_name, sub: 'إدارة المسابقة', actions: [
      ['راجع الفرق', 'users', go('teams'), 'teams'], ['الخطة والمؤشرات', 'route', go('plan'), 'plan'], ['أدوات الإدارة', 'grid', go('tools'), 'tools'], ['أدخل نتيجة', 'flag', go('results'), 'results'], ['اكتب إعلانًا', 'megaphone', go('comms'), 'comms'], ['تصدير Excel', 'download', go('export'), 'export']] });
    // «بانتظار قرارك»
    const wait = h('section', { class: 'a-card a-wait', 'aria-labelledby': 'wait-h', 'data-wait': '' });
    const W8 = [
      { k: 'entries', label: 'فرق تطلب الدخول', ic: 'user-check', go: go('teams') },
      { k: 'teams', label: 'فرق تنتظر الاعتماد', ic: 'users', go: go('teams', 'count-submitted', () => { A.filter = 'submitted'; }) },
      { k: 'results', label: 'نتائج مباريات تنتظر اعتمادك', ic: 'flag', go: go('results') },
      { k: 'projects', label: 'مشاريع تنتظر المراجعة', ic: 'image', go: go('projects') },
      { k: 'posts', label: 'أخبار تنتظر موافقتك', ic: 'megaphone', go: go('feed') },
      { k: 'reports', label: 'بلاغات عن تعليقات', ic: 'alert', go: go('feed') }];
    if (!A.home) A.home = { n: {} };
    A.home.n.entries = (A.entries || []).length;
    A.home.n.teams = A.teams.filter(t => t.status === 'submitted').length;
    const paintWait = () => {
      const n = A.home.n, loading = W8.some(w => n[w.k] === undefined), open = W8.filter(w => n[w.k] > 0), total = open.reduce((s, w) => s + n[w.k], 0);
      put(wait, h('div', { class: 'a-wait-top' }, h('h3', { id: 'wait-h' }, icon('bell'), h('span', { text: 'بانتظار قرارك' })), total ? h('b', { class: 'a-wait-n', text: String(total) }) : null),
        open.length ? h('ul', { class: 'a-wait-l' }, open.map(w => h('li', { 'data-wait-row': w.k }, h('span', { class: 'a-wait-i', 'aria-hidden': 'true' }, icon(w.ic)), h('b', { class: 'a-wait-c', text: String(n[w.k]) }),
          h('span', { class: 'a-wait-t', text: w.label }), h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-fk': 'wait-' + w.k, onclick: w.go }, h('span', { text: 'افتح' }), icon('arrow-left')))))
          : h('p', { class: 'a-wait-0' }, icon('check'), h('span', { text: loading ? 'جارٍ التحقق…' : 'لا شيء ينتظر قرارك الآن.' })));
    };
    paintWait();
    if (!A.home.at || Date.now() - A.home.at > 15000) {
      A.home.at = Date.now();
      const set = (k, v) => { A.home.n[k] = v; if (A.tab === 'home' && wait.isConnected) paintWait(); };
      YB.rpc('yb_results_queue', {}).then(r => set('results', r.ok && Array.isArray(r.data) ? r.data.filter(x => x.status === 'final').length : 0));
      YB.rpc('yb_submissions_queue', {}).then(r => set('projects', r.ok && Array.isArray(r.data) ? r.data.filter(x => x.status === 'submitted').length : 0));
      YB.rpc('yb_feed', { before: null, lim: 1 }).then(r => { const d = r.ok && r.data ? r.data : {}; set('posts', Array.isArray(d.queue) ? d.queue.length : 0); set('reports', typeof d.reports === 'number' ? d.reports : 0); });
    }
    // the key numbers
    const minors = A.members.filter(m => isMinor(m.age)), got = minors.filter(m => m.consent_status === 'received').length;
    const appr = A.teams.filter(t => t.status === 'approved').length, paid = A.teams.filter(t => t.fee_status === 'paid' || t.fee_status === 'waived').length;
    const tPlay = tile('مباريات لُعبت', 'trophy');
    boardOnce().then(g => {
      let ov = null;
      try { ov = g && g.state && window.YTour ? window.YTour.overview(g.state) : null; } catch (e) { ov = null; }
      if (ov && ov.drawn) tPlay.set(`${ov.football.played} من ${ov.football.total}`, PHASE[ov.football.phase] || ''); else tPlay.set('—', 'بعد القرعة');
    });
    const nums = kpis(
      tile('فرق معتمدة', 'flag', `${appr} من ${EXPECTED}`, `${A.teams.length} مسجّلة`, appr ? 'ok' : ''),
      tile('الأعضاء', 'users', A.members.length, 'في كل الفرق'),
      tile('موافقات الأهل', 'user-check', minors.length ? `${got} من ${minors.length}` : '—', minors.length && got < minors.length ? 'تنقص موافقات' : 'مكتملة', minors.length && got < minors.length ? 'sun' : 'ok'),
      tile('الرسوم', 'file-text', A.teams.length ? `${paid} من ${A.teams.length}` : '—', 'سُدّدت أو أُعفيت'),
      tile('الحسابات', 'user', A.profiles.length, 'قادة وأعضاء وأولياء أمور'),
      tPlay);
    // the teams by status: one bar, and a legend that filters the teams tab
    const by = Object.keys(STATUS).map(k => [k, A.teams.filter(t => t.status === k).length]);
    const mix = h('section', { class: 'a-card a-mix', 'aria-labelledby': 'mix-h', 'data-mix': '' }, h('h3', { id: 'mix-h' }, icon('chart'), h('span', { text: 'حالة الفرق' })),
      A.teams.length ? h('div', { class: 'a-mix-bar', 'aria-hidden': 'true' }, by.filter(x => x[1]).map(x => h('i', { class: 's-' + x[0], style: `flex-grow:${x[1]}` }))) : null,
      h('ul', { class: 'a-mix-leg' }, by.map(x => h('li', {}, h('button', { type: 'button', class: 'a-mix-b', 'data-fk': 'mix-' + x[0], onclick: go('teams', 'count-' + x[0], () => { A.filter = x[0]; }) },
        h('i', { class: 's-' + x[0], 'aria-hidden': 'true' }), h('span', { text: STATUS[x[0]] }), h('b', { text: String(x[1]) }))))));
    // the teams and who leads them
    const wall = h('section', { class: 'a-card a-wall', 'aria-labelledby': 'wall-h', 'data-wall': '' }, h('h3', { id: 'wall-h' }, icon('users'), h('span', { text: 'الفرق وقادتها' })),
      A.teams.length ? h('ul', { class: 'a-wall-l' }, A.teams.slice().sort((a, b) => (a.status === 'approved' ? 0 : 1) - (b.status === 'approved' ? 0 : 1) || a.name.localeCompare(b.name, 'ar')).map(t => {
        const as = assistantOf(t.id);
        return h('li', {}, h('button', { type: 'button', class: 'a-tw', 'data-fk': 'tw-' + t.id, 'data-wall-team': t.id,
          onclick: () => { A.open[t.id] = true; A.filter = 'all'; A.q = ''; A.tab = 'teams'; drawAdmin('th-' + t.id); const c = root.querySelector(`[data-team="${CSS.escape(t.id)}"]`); if (c) c.scrollIntoView({ block: 'start', behavior: smooth() }); } },
          teamMark(t.id), h('span', { class: 'a-tw-t' }, h('b', { text: t.name }), h('small', { text: `القائد: ${leaderName(t)}` }), h('small', { class: as ? '' : 'none', text: `المساعد: ${as ? as.full_name : 'لم يُحدَّد'}` })),
          h('span', { class: 'a-tw-m' }, chip(STATUS[t.status] || t.status, TEAM_TONE[t.status]), h('small', { text: `${membersOf(t.id).length} من ${MAX}` }))));
      })) : h('p', { class: 'a-empty', text: 'لم يُسجَّل أي فريق بعد.' }));
    const pulse = pulseCard(), cal = calCard({ all: true }), fbd = footballDeskCard();
    const hfd = hifzDeskCard({ teams: A.teams.filter(t => t.status === 'approved').map(t => ({ id: t.id, name: t.name })), canSchedule: () => { A.tab = 'schedule'; drawAdmin('tab-schedule'); window.scrollTo({ top: 0, behavior: smooth() }); },
      roles: A.members.reduce((m, x) => { const r = m[x.team_id] || (m[x.team_id] = {}); if (Array.isArray(x.roles) && x.roles.includes('reciter')) r.reciter = x.full_name; if (Array.isArray(x.roles) && x.roles.includes('reserve')) r.reserve = x.full_name; return m; }, {}) });
    const chd = chessDeskCard(A.members.reduce((m, x) => { if (Array.isArray(x.roles) && x.roles.includes('chess')) m[x.team_id] = x.full_name; return m; }, {}));
    if (!A.todayH) { A.todayH = todayCard(); A.todayH.start(); }
    panel.append(h('div', { class: 'a-home', 'data-admin-home': '' }, hero, adminFindCard(), appealsDesk(true), privacyDesk(true), wait, followCard(5), nums, activityCard(), mix, cal, A.todayH, pulse, fbd, chd, hfd, logCard(), wall));
    pulse.start(); cal.start(); fbd.start(); chd.start(); hfd.start();
  }
  // inside an open team card (admin): the assistant's title and the logo
  function adminIdentity(t) {
    const ms = membersOf(t.id).filter(m => !m.is_leader), cur = assistantOf(t.id), id = uid('f');
    const sel = h('select', { id, 'data-fk': 'as-' + t.id }, h('option', { value: '', text: '— لا أحد —' }), ms.map(m => h('option', { value: m.id, selected: !!cur && cur.id === m.id, text: m.full_name })));
    const save = btn('احفظ', 'check', 'btn-ghost', async () => {
      save.disabled = true;
      const r = await YB.rpc('yb_set_assistant', { team_id: t.id, member_id: sel.value || null });
      const bad = rpcFail(r);
      if (bad) { save.disabled = false; if (!sessionLost(bad)) say(errMsg(bad)); return; }
      await refreshAdmin(sel.value ? 'حُفظ مساعد القائد.' : 'أُزيل مساعد القائد.', 'as-' + t.id);
    }, { 'data-fk': 'as-save-' + t.id });
    const logoX = h('span', { hidden: true });
    const bar = h('div', { class: 'a-idbar', 'data-idbar': t.id, hidden: true }, h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: 'مساعد القائد' }), sel), save, logoX);
    teamStyles().then(map => {
      bar.hidden = !S.has14;   // an older backend: no title to set yet
      if (!(map[t.id] && map[t.id].logo_path)) return;
      const path = map[t.id].logo_path;
      const b = btn('أزل شعار الفريق', 'trash', 'btn-ghost', null, { 'data-fk': 'logo-x-' + t.id });
      armed(b, 'اضغط مرة أخرى للتأكيد', async () => {
        const r = await YB.rpc('yb_set_team_logo', { team_id: t.id, path: null });
        const bad = rpcFail(r);
        if (bad) { if (!sessionLost(bad)) say(errMsg(bad)); return; }
        YB.removeFiles(LOGO_BUCKET, [path]);
        await teamStyles(true);
        await refreshAdmin('أُزيل شعار الفريق.', 'th-' + t.id);
      });
      logoX.append(b); logoX.hidden = false;
    });
    return bar;
  }

  /* ------------------------------------------------------------------ «رحلتي»: the member's own journey through the competition */
  // Built from the owner's documents (competition.txt: dates, axes, scoring, prizes and honors; method.txt: the five
  // fields of practice, the weekly promise, the three phases). Words come from those documents. What a member ticks
  // or writes here (ayahs, deeds, the weekly promise) stays on this device, under the person's own id; nothing is sent.
  const SEASON = { reg: '2026-11-01', start: '2026-11-15', end: '2027-01-25', gala: '2027-01-31' };
  const PHASES = [[1, 5, 'التحضير والتأسيس', 'تشكيل الفرق وتحديد قادتها، ورش تمهيدية، وغرس مفهوم المبادرة.'],
    [6, 9, 'تطبيق القيم الأساسية', 'التعاون، الأمانة والصدق، الاحترام وبر الوالدين، النظافة والمسؤولية؛ تنفيذ مشاريع صغيرة.'],
    [10, 12, 'القيادة والترسيخ', 'تنفيذ المبادرة الميدانية الثالثة، عرض إنجازات الفرق، تقييم بعدي وتكريم.']];
  const AXES = [['hifz', 'الحفظ', 10, 'اختيار عضوين (عضو أساسي وعضو احتياطي) من كل فريق للتسميع المباشر لسورة الصف.'],
    ['fahm', 'الفهم والتفسير', 15, 'أسئلة في معاني السورة لجميع أعضاء الفريق، مع شرح إلكتروني مسبق.'],
    ['tatbiq', 'التطبيق السلوكي والمجتمعي', 45, 'تطبيق قيم السورة في الأسرة والسكن والحي والمدرسة أو الجامعة: مشاركة أعضاء الفريق وتوزيع الأدوار 10، التنفيذ الفعلي للمشروع 30، توثيق النتائج والأثر 5.'],
    ['football', 'كرة القدم', 20, 'دوري كرة قدم خماسية يجمع أعضاء الفرق المشاركة.'],
    ['chess', 'الشطرنج', 10, 'بطولة فردية يُرشَّح لها عضو واحد من كل فريق.']];
  const FIELDS = [['home', 'البيت والأسرة', ['بر الوالدين', 'حسن التعامل مع الإخوة', 'المشاركة في الأعمال المنزلية', 'الصدق والأمانة']],
    ['hood', 'المجمع السكني والحي', ['المحافظة على النظافة والمرافق المشتركة', 'حسن الجوار', 'المشاركة المجتمعية']],
    ['kin', 'الأقارب والأرحام', ['صلة الرحم', 'بطاقات الشكر', 'التهادي', 'التسامح']],
    ['school', 'المدرسة', ['صيانة الممتلكات', 'الالتزام بالأنظمة', 'الاحترام والتعاون بين الطلاب والمعلمين']],
    ['friends', 'الأصدقاء والأقران', ['الصحبة الإيجابية', 'التناصح', 'الصدق', 'الوفاء بالوعود']]];
  const HONORS = [['route', 'رحلة المتميزين', 'للمشاركين الأكثر تميزًا في الحضور والالتزام والمشاركة الفعالة.'],
    ['award', 'أوسمة التميز الفردي', 'للمتميزين في الحفظ والفهم وتطبيق القيم، والتعاون، والمبادرة.'],
    ['flag', 'جائزة القائد المتميز', 'لقادة الفرق في إدارة فرقهم، وتحفيز أعضائها، وتحقيق الانضباط والتعاون.'],
    ['sparkles', 'فرص تدريبية مستقبلية', 'للمتميزين في برامج إعداد القادة والمبادرات المجتمعية القادمة.']];
  const AYAHS = 14;
  const dayOf = s => new Date(`${s}T00:00:00`);
  const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const daysTo = s => Math.round((dayOf(s) - today0()) / 86400000);
  const daysWord = n => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يومًا`);
  const arDate = s => { try { return dayOf(s).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return s; } };
  // the person's own notes on this device
  const mine = {
    get() { const st = dashStore.get(); return ((st.j || {})[S.uid || '-']) || {}; },
    set(patch) { const st = dashStore.get(); st.j = st.j || {}; st.j[S.uid || '-'] = Object.assign({}, st.j[S.uid || '-'], patch); dashStore.set(st); try { document.dispatchEvent(new Event('yb-journey')); } catch (e) { /* older browsers */ } }
  };
  const DEVICE_NOTE = 'يُحفظ على هذا الجهاز فقط، ولا يُرسل لأحد.';

  /* --- the journey on the account (migration 0015). When the backend has the journey functions, the promise, the
     ayahs, the deed days, the team pact and the leader's week are saved to the account, and the people who follow the
     member can see them: the team's leader and the linked parent (and the competition's staff); the other members
     see counts only. On an older backend everything stays on the device exactly as before. */
  const NOTE15 = { pledge: 'يُحفظ في حسابك. يراه قائد فريقك ووليّ أمرك ومشرفو المسابقة، ولا يراه بقية الأعضاء.',
    hifz: 'يُحفظ في حسابك. يرى قائد فريقك ووليّ أمرك عدد الآيات التي علّمتها.',
    deed: 'يُحفظ في حسابك أنك طبّقت اليوم، لا نوع الفعل. يرى قائد فريقك ووليّ أمرك عدد الأيام.',
    pact: 'يُحفظ في حساب الفريق، ويراه أعضاء الفريق وأولياء أمورهم.',
    lw: 'تُحفظ في حساب الفريق، ويرى مشرفو المسابقة عدد ما أُنجز.' };
  const note15 = k => (S.has15 ? NOTE15[k] : DEVICE_NOTE);
  const no15 = r => !!r && (r.status === 404 || r.code === 'PGRST202' || r.code === '42883');
  const PACT_KEYS = ['sidq', 'amana', 'taawun', 'ihtiram', 'nazafa'], WHO_KEYS = ['all', 'leader', 'assistant', 'coord'];
  const J_ERR = { contact_not_allowed: 'لا تُكتب أرقام الهواتف أو عناوين البريد هنا. احذفها ثم احفظ.', no_team: 'تحتاج فريقًا ليُحفظ وعدك في حسابك.',
    invalid_data: 'تحقق مما كتبته ثم حاول مرة أخرى.', not_found: 'لا وعد مكتوب لهذا الأسبوع بعد.', too_soon: 'أُرسل تذكير اليوم. يمكنك التذكير مرة واحدة في اليوم.', team_not_found: 'اختر فريقًا معتمدًا.', member_not_found: 'هذا العضو ليس في الفريق المختار.',
    already_given: 'مُنح هذا الوسام نفسه خلال الأيام الستة الماضية.', too_many: 'بلغت المهام 30. احذف مهمة قديمة أولًا.' };
  const AP_ERR = Object.assign({}, J_ERR, { too_late: 'انتهت مهلة التظلم: تنص اللائحة على تقديمه خلال 24 ساعة من نهاية المباراة.', too_many: 'لفريقك ثلاثة تظلمات مفتوحة. انتظر البتّ في أحدها.',
    already_decided: 'بُتّ في هذا التظلم من قبل.', invalid_data: 'تحقق من المباراة ووقت نهايتها ووصف الواقعة (10 أحرف على الأقل).' });
  const J = {
    subs: [],   // repaint hooks of the cards on screen
    load() {
      if (S.journeyP) return S.journeyP;
      const wk = weekKey();
      return (S.journeyP = YB.rpc('yb_journey_me', { week: wk }).then(r => {
        if (!r.ok || !r.data || typeof r.data !== 'object') { if (no15(r) || S.has15 === undefined) S.has15 = false; return null; }
        S.has15 = true;
        const d = r.data, loc = mine.get(), first = !loc.synced, patch = { synced: 1, kept: Number(d.kept) || 0 };
        const pl = Object.assign({}, loc.pledges || {});
        if (d.pledge) pl[wk] = { field: d.pledge.field, text: d.pledge.body, done: !!d.pledge.done, note: d.pledge.parent_note || '', cheer: !!d.pledge.cheered };
        else if (pl[wk] && d.team_id) {
          if (first) { const mineP = pl[wk]; J.send('yb_pledge_save', { week: wk, field: mineP.field, body: mineP.text }).then(ok => { if (ok && mineP.done) J.send('yb_pledge_done', { week: wk, done: true }); }); }   // written before the account kept it
          else delete pl[wk];
        }
        patch.pledges = pl;
        const sv = (Array.isArray(d.hifz) ? d.hifz : []).map(Number);
        if (!sv.length && first && (loc.hifz || []).length) J.send('yb_hifz_set', { ayahs: loc.hifz }); else patch.hifz = sv;
        const dd = Object.assign({}, loc.deeds || {}), have = new Set(Array.isArray(d.deed_days) ? d.deed_days : []);
        for (let i = 0; i < 7; i++) {   // the device remembers which deed; the account only that the day was kept
          const k = localDay(new Date(today0().getTime() - i * 86400000));
          if (have.has(k)) { if (!(dd[k] || []).length) dd[k] = ['account']; }
          else if ((dd[k] || []).length) { if (first) { if (i <= 1) J.send('yb_deed_mark', { day: k, done: true }); } else delete dd[k]; }
        }
        patch.deeds = dd;
        mine.set(patch);
        const again = () => J.subs.forEach(f => { try { f(); } catch (e) { /* a card that left the screen */ } });
        again();
        YB.rpc('yb_my_pledges', { lim: 12 }).then(x => { S.pastP = x.ok && Array.isArray(x.data) ? x.data.filter(q => q.week !== wk) : []; again(); });   // 0016; absent on an older backend
        return d;
      }));
    },
    send(fn, args) {
      if (!S.has15) return Promise.resolve(false);
      return YB.rpc(fn, args).then(r => { if (!r.ok && !J.warned) { J.warned = 1; say('تعذّر الحفظ في حسابك الآن. بقي ما سجّلته على هذا الجهاز.'); } return !!r.ok; });
    },
    // a card repaints when the account answers, unless the person is typing in it
    watch(el, paint) { J.subs.push(() => { const a = document.activeElement; if (a && el.contains(a) && /^(TEXTAREA|SELECT|INPUT)$/.test(a.tagName)) return; paint(); }); J.load(); }
  };
  // the team's shared numbers this week (counts only, the pact and the leader's ticks), read once per screen
  function teamBoard(teamId, fresh) {
    S.tbP = S.tbP || {};
    if (fresh) delete S.tbP[teamId];
    return S.tbP[teamId] || (S.tbP[teamId] = YB.rpc('yb_team_board', { team_id: teamId, week: weekKey() }).then(r => {
      if (!r.ok || !r.data) { if (no15(r) || S.has15 === undefined) S.has15 = false; return null; }
      S.has15 = true;
      return r.data;
    }));
  }
  const meter = (label, n, of, key) => {
    n = Number(n) || 0; of = Number(of) || 0;
    const bar = h('i', {});
    bar.style.setProperty('--mw', (of > 0 ? Math.min(100, Math.round(n / of * 100)) : 0) + '%');
    return h('div', { class: 'a-meter', 'data-meter': key || '' }, h('span', {}, h('span', { text: label }), h('b', { text: of ? `${n} من ${of}` : String(n) })), of ? h('i', { 'aria-hidden': 'true' }, bar) : null);
  };
  const fieldName = k => (FIELDS.find(f => f[0] === k) || FIELDS[0])[1];
  const pledgeQuote = pl => h('blockquote', { class: 'a-plg-q' + (pl.done ? ' done' : '') }, h('small', { text: fieldName(pl.field) }), h('p', { text: pl.body }));

  // «فريقي هذا الأسبوع»: what the whole team did since Saturday, in counts — never a name and never a promise's text
  function teamBoardCard(teamId) {
    const el = h('section', { class: 'a-card a-tb', 'aria-labelledby': 'tb-h', 'data-team-board': '', hidden: true });
    teamBoard(teamId).then(b => {
      if (!b) return;
      const joined = Number(b.joined) || 0, pc = b.pact, lt = Array.isArray(b.lead_tasks) ? b.lead_tasks.length : 0;
      el.hidden = false;
      put(el, h('h3', { id: 'tb-h' }, icon('users'), h('span', { text: 'فريقي هذا الأسبوع' })),
        h('p', { class: 'a-lead', text: 'أرقام الفريق كله منذ السبت، بلا أسماء. كل وعد يُكتب ويُوفى به يرفع الفريق.' }),
        h('div', { class: 'a-tb-g' }, meter('كتبوا وعدهم', b.pledged, joined, 'pledged'), meter('وفّوا بوعدهم', b.kept, joined, 'kept'),
          meter('طبّقوا فعلًا هذا الأسبوع', b.active, joined, 'active'), meter('آيات عُلّمت في الفريق', b.hifz_sum, joined * AYAHS, 'hifz')),
        pc ? h('div', { class: 'a-tb-pact', 'data-team-pact': '' }, h('b', { text: 'ميثاق الفريق: ' + (PACT_VALUES[PACT_KEYS.indexOf(pc.value)] || '') }), h('p', { text: pc.how }),
          h('small', { class: 'a-hint', text: 'المسؤول: ' + (PACT_WHO[WHO_KEYS.indexOf(pc.who)] || PACT_WHO[0]) + (pc.when ? ` · ${pc.when}` : '') }))
          : h('p', { class: 'a-hint', 'data-team-pact': '', text: 'لم يكتب الفريق ميثاقه بعد. اقترحوا قيمة في اللقاء الأسبوعي.' }),
        h('small', { class: 'a-hint', 'data-team-lead': '', text: `مهام القائد هذا الأسبوع: ${lt} من ${LEAD_TASKS.length}` }));
      FX.reveal(el);
    });
    return el;
  }

  // «الوفاء بالوعود بين الفرق هذا الأسبوع» (0016): every approved team by the share of its members who kept their promise.
  // Team names and counts only. Encouragement, not part of the competition's 100 points; the card says so.
  function raceCard(teamId) {
    const el = h('section', { class: 'a-card a-race', 'aria-labelledby': 'race-h', 'data-race': '', hidden: true });
    YB.rpc('yb_week_race', { week: weekKey() }).then(r => {
      if (!r.ok || !Array.isArray(r.data) || !r.data.length) return;
      const share = (t, k) => (Number(t.joined) > 0 ? (Number(t[k]) || 0) / Number(t.joined) : -1);
      const rows = r.data.slice().sort((a, b) => share(b, 'kept') - share(a, 'kept') || share(b, 'pledged') - share(a, 'pledged') || share(b, 'hifz_sum') - share(a, 'hifz_sum') || String(a.team_name).localeCompare(String(b.team_name), 'ar'));
      const any = rows.some(t => Number(t.pledged) > 0);
      el.hidden = false;
      put(el, h('h3', { id: 'race-h' }, icon('flag'), h('span', { text: 'الوفاء بالوعود بين الفرق هذا الأسبوع' })),
        h('p', { class: 'a-lead', text: any ? 'كم عضوًا في كل فريق كتب وعده ووفّى به منذ السبت. أسماء الفرق وأعداد فقط.' : 'لم يكتب أي فريق وعوده هذا الأسبوع بعد.' }),
        h('ol', { class: 'a-race-l' }, rows.map(t => {
          const j = Number(t.joined) || 0, mineT = t.team_id === teamId;
          return h('li', { 'data-race-team': t.team_id, class: mineT ? 'me' : '', 'aria-current': mineT ? 'true' : null },
            h('div', { class: 'a-race-n' }, teamMark(t.team_id, 'sm'), h('b', { text: t.team_name }), mineT ? chip('فريقك', 'ok') : null),
            j ? h('div', { class: 'a-race-m' }, meter('وفّوا بوعدهم', t.kept, j, 'kept'), h('small', { class: 'a-hint', text: `كتبوا وعدهم: ${t.pledged} من ${j} · آيات عُلّمت: ${t.hifz_sum}` }))
              : h('small', { class: 'a-hint', text: 'لم يدخل أعضاؤه بحساباتهم بعد.' }));
        })),
        h('small', { class: 'a-hint', 'data-race-note': '', text: 'للتشجيع فقط: ليست من نقاط المسابقة المئة، ولا تدخل في الترتيب النهائي.' }));
      refreshMarks(el);
      FX.reveal(el);
    });
    return el;
  }

  // «متابعة الأعضاء»: the leader follows the week (leaders.txt: متابعة الإنجاز الأسبوعي للأعضاء). Each member's promise,
  // whether it was kept, the ayahs ticked, the days of practice, and the parent's word when there is one.
  function membersFollowCard(teamId) {
    const el = h('section', { class: 'a-card a-mf', 'aria-labelledby': 'mf-h', 'data-members-follow': '', hidden: true });
    function load(focus, quietly) {
      YB.rpc('yb_team_journey', { team_id: teamId, week: weekKey() }).then(r => {
        if (!r.ok || !r.data) { if (focus) say(errMsg(r)); return; }
        S.has15 = true;
        const kids = (Array.isArray(r.data.members) ? r.data.members : []).filter(m => !m.is_leader);
        const joined = kids.filter(m => m.joined), pledged = kids.filter(m => m.pledge), kept = pledged.filter(m => m.pledge.done), quiet = joined.filter(m => !m.pledge);
        const lead = r.data.can_lead === true;   // 0016: the leader may cheer and remind
        const act = (fn, args, fk, done) => YB.rpc(fn, args).then(x => { if (!x.ok) { say(errMsg(x, J_ERR)); return; } say(done(x.data || {})); load(fk, true); });
        el.hidden = false;
        el.counts = { members: kids.length, joined: joined.length, pledged: pledged.length, kept: kept.length };
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'mf-h' }, icon('users'), h('span', { text: 'متابعة الأعضاء هذا الأسبوع' })),
          btn('حدّث', 'repeat', 'btn-ghost', () => load('mf-refresh'), { 'data-fk': 'mf-refresh' })),
          h('p', { class: 'a-lead', text: 'ما سجّله كل عضو في حسابه منذ السبت. راجعه معهم في اللقاء الأسبوعي، والتشجيع أولًا.' }),
          h('div', { class: 'a-chips', 'data-mf-sum': '' }, chip(`كتبوا وعدهم: ${pledged.length} من ${kids.length}`), chip(`وفّوا به: ${kept.length}`, kept.length ? 'ok' : ''),
            quiet.length ? chip(`بلا وعد بعد: ${quiet.length}`, 'warn') : null, kids.length - joined.length ? chip(`لم يدخلوا بحسابهم: ${kids.length - joined.length}`) : null),
          kids.length ? h('ul', { class: 'a-mf-l' }, kids.map(m => h('li', { 'data-mf': m.member_id, class: m.pledge ? (m.pledge.done ? 'kept' : 'open') : 'none' },
            h('div', { class: 'a-mf-h' }, h('b', { text: m.name }), !m.joined ? chip('لم يدخل بحسابه بعد') : m.pledge ? chip(m.pledge.done ? 'وفّى بوعده' : 'لم يوفِّ بعد', m.pledge.done ? 'ok' : 'warn') : chip('لم يكتب وعده بعد', 'warn')),
            m.pledge ? pledgeQuote(m.pledge) : null,
            m.pledge && lead ? (m.pledge.cheered ? h('p', { class: 'a-mf-note cheer', 'data-mf-cheered': '' }, icon('star'), h('span', { text: 'شجّعته على هذا الوعد.' }))
              : h('div', { class: 'a-actions' }, btn('شجّعه على وعده', 'star', 'btn-ghost', () => act('yb_pledge_cheer', { member_id: m.member_id, week: weekKey() }, 'mf-refresh', () => `وصل تشجيعك إلى ${firstName(m.name)}.`), { 'data-fk': 'mf-cheer-' + m.member_id, 'aria-label': `شجّع ${m.name} على وعده` }))) : null,
            m.pledge && m.pledge.parent_note ? h('p', { class: 'a-mf-note', 'data-mf-note': '' }, icon('hand-heart'), h('span', { text: 'كلمة وليّ الأمر: ' + m.pledge.parent_note })) : null,
            m.joined ? h('div', { class: 'a-mf-m' }, meter('آيات سورة الصف', m.hifz, AYAHS, 'hifz'), meter('أيام التطبيق هذا الأسبوع', m.deed_days, 7, 'deeds'), meter('وعود وفّى بها', m.kept, 0, 'kept')) : null)))
            : h('p', { class: 'a-empty', text: 'لا أعضاء في القائمة بعد.' }),
          lead && quiet.length ? h('div', { class: 'a-actions a-mf-nudge' }, r.data.nudged_today
            ? h('p', { class: 'a-hint', 'data-mf-nudged': '', role: 'status', text: 'أُرسل تذكير اليوم لمن لم يكتب وعده. يمكنك التذكير مرة واحدة في اليوم.' })
            : btn(`ذكّر من لم يكتب وعده (${quiet.length})`, 'bell', 'btn-primary', () => act('yb_pledge_nudge', { team_id: teamId, week: weekKey() }, 'mf-refresh', d => `أُرسل التذكير إلى ${d.sent || 0} من الأعضاء في إشعاراتهم.`), { 'data-fk': 'mf-nudge' })) : null,
          h('small', { class: 'a-hint', text: 'يرى كل عضو أرقام الفريق فقط، لا وعود زملائه.' }));
        if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); if (!quietly) say('حُدّثت المتابعة.'); } else FX.reveal(el);
      });
    }
    load();
    return el;
  }

  // the parent's view of their own child's week, with a word of encouragement the child and the leader read
  function childJourneyCard() {
    const el = h('section', { class: 'a-card a-cj', 'aria-labelledby': 'cj-h', 'data-child-journey': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_child_journey', { week: weekKey() }).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        S.has15 = true;
        if (!r.data.length) return;
        el.hidden = false;
        put(el, h('h3', { id: 'cj-h' }, icon('route'), h('span', { text: r.data.length > 1 ? 'رحلة أبنائي هذا الأسبوع' : 'رحلة ابني هذا الأسبوع' })),
          h('p', { class: 'a-lead', text: 'ما سجّله في حسابه منذ السبت. كلمة تشجيع منك تظهر له ولقائد فريقه.' }),
          r.data.map((c, i) => {
            const box = h('div', { class: 'a-cj-c', 'data-cj': c.member_id }, h('div', { class: 'a-mf-h' }, h('b', { text: c.name }),
              !c.joined ? chip('لم يدخل بحسابه بعد') : c.pledge ? chip(c.pledge.done ? 'وفّى بوعده' : 'لم يوفِّ بعد', c.pledge.done ? 'ok' : 'warn') : chip('لم يكتب وعده بعد', 'warn')));
            if (!c.joined) { box.append(h('p', { class: 'a-hint', text: 'حين يدخل بحسابه وينضم لفريقه برمز الفريق، يظهر هنا وعده وحفظه.' })); return box; }
            if (c.pledge) box.append(pledgeQuote(c.pledge));
            if (c.pledge && c.pledge.cheered) box.append(h('p', { class: 'a-mf-note cheer', 'data-cj-cheered': '' }, icon('star'), h('span', { text: 'شجّعه قائد فريقه على هذا الوعد.' })));
            box.append(h('div', { class: 'a-mf-m' }, meter('آيات سورة الصف', c.hifz, AYAHS, 'hifz'), meter('أيام التطبيق هذا الأسبوع', c.deed_days, 7, 'deeds'), meter('وعود وفّى بها', c.kept, 0, 'kept')));
            if (c.pledge) {
              const id = uid('f'), ta = h('textarea', { id, rows: 2, maxLength: 200, 'data-fk': 'cj-note-' + i, placeholder: 'مثال: رأيتك تساعد أخاك اليوم، بارك الله فيك' });
              ta.value = c.pledge.parent_note || '';
              const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
              const b = btn(c.pledge.parent_note ? 'حدّث كلمتي' : 'أرسل كلمتي', 'check', 'btn-primary', () => {
                b.disabled = true;
                YB.rpc('yb_pledge_note', { member_id: c.member_id, week: weekKey(), note: ta.value.replace(/\s+/g, ' ').trim() }).then(x => {
                  b.disabled = false;
                  if (!x.ok) { msg.textContent = errMsg(x, J_ERR); msg.hidden = false; say(msg.textContent); ta.focus(); return; }
                  say(ta.value.trim() ? 'وصلت كلمتك. يقرؤها ابنك وقائد فريقه.' : 'أُزيلت كلمتك.');
                  load('cj-save-' + i);
                });
              }, { 'data-fk': 'cj-save-' + i });
              box.append(h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: 'كلمة تشجيع على وعده (اختياري)' }), ta), msg, h('div', { class: 'a-actions' }, b));
            } else box.append(h('p', { class: 'a-hint', text: 'ذكّره أن يكتب وعد هذا الأسبوع في «رحلتي»: وعد واحد يقدر عليه.' }));
            return box;
          }),
          h('small', { class: 'a-hint', text: 'ترى هذا لأنك وليّ أمره. لا يراه أولياء الأمور الآخرون.' }));
        if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); } else FX.reveal(el);
      });
    }
    load();
    return el;
  }

  // «نشاط الفرق هذا الأسبوع» (the admin and the officers): counts per approved team, the quiet ones named
  function activityCard() {
    const el = h('section', { class: 'a-card a-act', 'aria-labelledby': 'act-h', 'data-activity': '', hidden: true });
    YB.rpc('yb_activity_board', { week: weekKey() }).then(r => {
      if (!r.ok || !Array.isArray(r.data)) return;
      S.has15 = true;
      const live = t => (Number(t.pledged) || 0) + (Number(t.active) || 0) + (Number(t.lead_tasks) || 0);
      const rows = r.data.slice().sort((a, b) => live(b) - live(a) || String(a.team_name).localeCompare(String(b.team_name), 'ar'));
      const quiet = rows.filter(t => !live(t));
      el.hidden = false;
      put(el, h('h3', { id: 'act-h' }, icon('chart'), h('span', { text: 'نشاط الفرق هذا الأسبوع' })),
        h('p', { class: 'a-lead', text: 'ما سجّله الأعضاء والقادة في حساباتهم منذ السبت. أعداد فقط، بلا أسماء الأعضاء.' }),
        rows.length ? h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-tbl a-act-t' },
          h('thead', {}, h('tr', {}, ['الفريق', 'دخلوا بحسابهم', 'كتبوا وعدًا', 'وفّوا به', 'آيات عُلّمت', 'طبّقوا فعلًا', 'مهام القائد', 'الميثاق'].map(c => h('th', { scope: 'col', text: c })))),
          h('tbody', {}, rows.map(t => h('tr', { 'data-activity-team': t.team_id, class: live(t) ? '' : 'quiet' },
            h('th', { scope: 'row' }, h('span', { class: 'a-act-n' }, teamMark(t.team_id, 'sm'), h('span', { text: t.team_name }))),
            h('td', { text: `${t.joined} من ${t.members}` }), h('td', { text: String(t.pledged) }), h('td', { text: String(t.kept) }), h('td', { text: String(t.hifz_sum) }),
            h('td', { text: String(t.active) }), h('td', { text: `${t.lead_tasks} من ${LEAD_TASKS.length}` }), h('td', { text: t.pact ? 'مكتوب' : 'لم يُكتب' }))))))
          : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد.' }),
        quiet.length ? h('p', { class: 'a-act-q', 'data-activity-quiet': '' }, icon('bell'), h('span', { text: `بلا نشاط هذا الأسبوع (${quiet.length}): ${quiet.map(t => t.team_name).join('، ')}. ذكّر قادتها في غرفة القادة.` })) : null);
      refreshMarks(el);
      FX.reveal(el);
    });
    return el;
  }

  // «سجل النشاط» (the admin only): who did what, newest first, from the audit log — the action and the actor, no details
  const LOG_ACT = { team_create: 'أنشأ فريقًا', team_status: 'غيّر حالة فريق', team_delete: 'حذف فريقًا', team_claim: 'استلم فريقًا', team_fee: 'حدّث رسم الاشتراك', team_waitlist: 'نقل فريقًا إلى الانتظار',
    team_seated: 'أدخل فريقًا من الانتظار', team_transfer: 'نقل قيادة فريق', team_assistant: 'سمّى مساعد القائد', member_add: 'أضاف عضوًا', member_remove: 'حذف عضوًا', member_link: 'انضم عضو بحسابه',
    member_unlink: 'فُكّ ربط حساب عضو', consent: 'حدّث موافقة وليّ أمر', child_link: 'ربط ابنًا أو ابنة', child_unlink: 'فكّ ربط ابن', role_change: 'غيّر دور حساب', state_publish: 'نشر جدول المباريات',
    results_publish: 'نشر النتائج', judge_set: 'عيّن محكّمًا', judge_removed: 'أزال محكّمًا', submission_review: 'راجع مشروعًا', submission_feature: 'اختار مشروعًا للعرض', post_delete: 'حذف خبرًا',
    comment_mute: 'أوقف تعليقات عضو', chat_mute: 'كتم عضوًا في غرفة القادة', chat_unmute: 'رفع الكتم في غرفة القادة', chat_purge: 'حذف رسائل من غرفة القادة', push_on: 'فعّل تنبيهات الهاتف', push_off: 'أوقف تنبيهات الهاتف',
    invite_send: 'دعا لاعبًا إلى فريقه', invite_accept: 'قبل دعوة فريق', invite_decline: 'اعتذر عن دعوة', invite_cancel: 'ألغى دعوة', seek_save: 'سجّل أنه يبحث عن فريق', seek_stop: 'أوقف البحث عن فريق',
    seek_guardian: 'وافق وليّ أمر على البحث عن فريق', seek_guardian_revoke: 'سحب وليّ أمر موافقته', attendance: 'سجّل الحضور', members_comment: 'كتب ملاحظة على القائمة', award_give: 'منح وسامًا تشجيعيًا', award_remove: 'سحب وسامًا',
    team_logo_set: 'غيّر شعار فريق', team_logo_removed: 'أزال شعار فريق', appeal_file: 'قدّم تظلمًا', appeal_decide: 'بتّ في تظلم', incident_add: 'سجّل واقعة إصابة أو طارئ', incident_decide: 'قرّر في واقعة' };
  function logCard() {
    const el = h('section', { class: 'a-card a-logc', 'aria-labelledby': 'log-h', 'data-log': '', hidden: true });
    let all = false;
    function load(focus) {
      YB.rpc('yb_activity_log', { lim: 60 }).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const rows = r.data, show = all ? rows : rows.slice(0, 10);
        const when = at => { try { return new Date(at).toLocaleString('ar-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'log-h' }, icon('clock'), h('span', { text: 'سجل النشاط' })), btn('حدّث', 'repeat', 'btn-ghost', () => load('log-refresh'), { 'data-fk': 'log-refresh' })),
          h('p', { class: 'a-lead', text: 'من فعل ماذا، الأحدث أولًا. يراه المشرف العام فقط.' }),
          rows.length ? h('ol', { class: 'a-log' }, show.map(x => h('li', { 'data-log-row': x.action },
            h('time', { datetime: x.at, text: when(x.at) }), h('b', { text: x.actor || 'النظام' }), x.role ? chip(ROLE[x.role] || x.role) : null, h('span', { text: LOG_ACT[x.action] || 'إجراء في النظام' }))))
            : h('p', { class: 'a-empty', text: 'لا شيء في السجل بعد.' }),
          rows.length > 10 ? h('div', { class: 'a-actions' }, btn(all ? 'اعرض الأحدث فقط' : `اعرض الكل (${rows.length})`, 'chevron-down', 'btn-ghost', () => { all = !all; load('log-more'); }, { 'data-fk': 'log-more', 'aria-expanded': String(all) })) : null);
        if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); } else FX.reveal(el);
      });
    }
    load();
    return el;
  }

  /* --- tools for the admin (migration 0017): the value of the week, encouragement awards, tasks for the leaders.
     The admin adds them in «أدوات الإدارة»; the teams see them on their own screens. Hidden on an older backend. */
  const AWARD = { hifz: 'التميز في الحفظ', fahm: 'التميز في الفهم', tatbiq: 'التميز في تطبيق القيم', taawun: 'التميز في التعاون', mubadara: 'التميز في المبادرة', iltizam: 'الحضور والالتزام', leader: 'القائد المتميز' };
  const shortDay = at => { try { return new Date(at).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' }); } catch (e) { return ''; } };
  // «قيمة هذا الأسبوع»: what the admin chose for the week, for everyone
  function themeCard() {
    const el = h('section', { class: 'a-card a-theme', 'aria-labelledby': 'theme-h', 'data-theme': '', hidden: true });
    YB.rpc('yb_theme_get', { week: weekKey() }).then(r => {
      if (!r.ok || !r.data || !r.data.title) return;
      el.hidden = false;
      put(el, h('small', { class: 'a-theme-k', text: 'قيمة هذا الأسبوع' }), h('h3', { id: 'theme-h' }, icon('sparkles'), h('span', { 'data-theme-title': '', text: r.data.title })),
        r.data.body ? h('p', { class: 'a-lead', 'data-theme-body': '', text: r.data.body }) : null,
        h('small', { class: 'a-hint', text: 'اجعل وعدك هذا الأسبوع من هذه القيمة إن استطعت.' }));
      FX.reveal(el);
    });
    return el;
  }
  // «أوسمة الفريق»: encouragement from the admin during the season (not the final prizes)
  function awardsCard(teamId) {
    const el = h('section', { class: 'a-card a-aw', 'aria-labelledby': 'aw-h', 'data-awards': '', hidden: true });
    YB.rpc('yb_team_awards', { team_id: teamId }).then(r => {
      if (!r.ok || !Array.isArray(r.data) || !r.data.length) return;
      el.hidden = false;
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'aw-h' }, icon('award'), h('span', { text: 'أوسمة الفريق' })), h('span', { class: 'a-chip ok', 'data-awards-n': '', text: `${r.data.length}` })),
        h('p', { class: 'a-lead', text: 'أوسمة تشجيعية من إدارة المسابقة خلال الموسم. ليست الجوائز الختامية.' }),
        h('ul', { class: 'a-aw-l' }, r.data.map(a => h('li', { 'data-award': a.kind, class: a.mine ? 'mine' : '' }, h('span', { class: 'a-aw-i', 'aria-hidden': 'true' }, icon(a.kind === 'leader' ? 'flag' : 'award')),
          h('div', {}, h('b', { text: 'وسام ' + (AWARD[a.kind] || '') }), h('small', { text: (a.kind === 'leader' ? 'لقائد الفريق' : a.member ? `لـ ${a.member}` : 'للفريق كله') + ' · ' + shortDay(a.at) }), a.note ? h('p', { text: a.note }) : null),
          a.mine ? chip('وسامك', 'ok') : null))));
      FX.reveal(el);
      if (celebrateOnce('aw-' + r.data[0].id, `وسام جديد للفريق: ${AWARD[r.data[0].kind] || ''}`)) FX.confetti({ count: 40 });
    });
    return el;
  }
  // «مهام من الإدارة»: the admin's tasks for the leaders; the leader ticks each for the team
  function adminTasksCard(teamId) {
    const el = h('section', { class: 'a-card a-atk', 'aria-labelledby': 'atk-h', 'data-admin-tasks': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_tasks_mine', { team_id: teamId }).then(r => {
        if (!r.ok || !Array.isArray(r.data) || !r.data.length) { el.hidden = true; return; }
        const left = r.data.filter(t => !t.done).length, td = localDay(new Date());
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'atk-h' }, icon('megaphone'), h('span', { text: 'مهام من الإدارة' })), chip(left ? `بقي ${left}` : 'أُنجزت كلها', left ? 'warn' : 'ok')),
          h('p', { class: 'a-lead', text: 'مهام يطلبها مشرف المسابقة من كل قادة الفرق. علّم ما أنجزه فريقك.' }),
          h('ul', { class: 'a-ck' }, r.data.map(t => {
            const id = uid('f'), cb = h('input', { type: 'checkbox', id, checked: !!t.done, 'data-fk': 'at-' + t.id });
            cb.addEventListener('change', () => { cb.disabled = true; YB.rpc('yb_task_tick', { task_id: t.id, team_id: teamId, done: cb.checked }).then(x => { if (!x.ok) say(errMsg(x, J_ERR)); else say(cb.checked ? 'عُلّمت المهمة منجزة. يراها المشرف.' : 'أُزيلت العلامة.'); load('at-' + t.id); }); });
            return h('li', {}, h('label', { class: 'a-check', for: id }, cb, h('span', {}, h('b', { text: t.title }),
              t.due ? h('small', { text: (!t.done && t.due < td ? 'فات موعدها: ' : 'الموعد: ') + arDate(t.due) }) : null)));
          })));
        if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); } else FX.reveal(el);
      });
    }
    load();
    return el;
  }
  // the admin's tab «أدوات الإدارة»
  function drawAdminTools(panel) {
    const wrap = h('div', { class: 'a-tools', 'data-admin-tools': '' });
    panel.append(wrap);
    const approved = A.teams.filter(t => t.status === 'approved');
    const field = (label, node, id) => h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: label }), node);
    const fail = (msg, r, at) => { msg.textContent = errMsg(r, J_ERR); msg.hidden = false; say(msg.textContent); if (at) at.focus(); };
    const focusOn = (el, fk) => { const f = el.querySelector(`[data-fk="${fk}"]`); if (f) f.focus({ preventScroll: true }); };
    const sat = dayOf(weekKey()), nextSat = localDay(new Date(sat.getTime() + 7 * 86400000 + 3600000));

    /* 1. the value of the week */
    const th = h('section', { class: 'a-card a-adm', 'aria-labelledby': 'tth-h', 'data-tool-theme': '' });
    let thWeek = weekKey();
    function drawTheme(focus) {
      YB.rpc('yb_theme_list', {}).then(r => {
        if (!r.ok) { put(wrap, h('div', { class: 'a-home' }, h('section', { class: 'a-card', 'data-tools-off': '' }, h('h3', {}, icon('grid'), h('span', { text: 'أدوات الإدارة' })),
          h('p', { class: 'a-lead', text: no15(r) ? 'هذه الأدوات تنتظر تحديث قاعدة البيانات (0017). بعد تطبيقه تظهر هنا: قيمة الأسبوع، الأوسمة، ومهام القادة.' : errMsg(r) })))); return; }
        const rows = Array.isArray(r.data) ? r.data : [], cur = rows.find(x => x.week === thWeek) || null;
        const ids = [uid('f'), uid('f'), uid('f')];
        const wk = h('select', { id: ids[0], 'data-fk': 'th-week' }, [[weekKey(), 'هذا الأسبوع'], [nextSat, 'الأسبوع القادم']].map(o => h('option', { value: o[0], selected: o[0] === thWeek, text: `${o[1]} (يبدأ ${arDate(o[0])})` })));
        wk.addEventListener('change', () => { thWeek = wk.value; drawTheme('th-week'); });
        const ti = h('input', { id: ids[1], type: 'text', maxLength: 60, 'data-fk': 'th-title', placeholder: 'مثال: الصدق في القول والعمل', value: cur ? cur.title : '' });
        const bd = h('textarea', { id: ids[2], rows: 3, maxLength: 300, 'data-fk': 'th-body', placeholder: 'سطران يشرحان ما المطلوب من الأعضاء هذا الأسبوع' });
        bd.value = cur && cur.body ? cur.body : '';
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const send = (title, okMsg) => YB.rpc('yb_theme_set', { week: thWeek, title, body: bd.value }).then(x => { if (!x.ok) return fail(msg, x, ti); say(okMsg); drawTheme('th-save'); });
        put(th, h('h3', { id: 'tth-h' }, icon('sparkles'), h('span', { text: 'قيمة الأسبوع' })),
          h('p', { class: 'a-lead', text: 'اكتب قيمة يعمل عليها الجميع هذا الأسبوع. تظهر للأعضاء والقادة وأولياء الأمور، ويصلهم إشعار واحد عند نشرها.' }),
          field('الأسبوع', wk, ids[0]), field('القيمة (عنوان قصير)', ti, ids[1]), field('شرح قصير (اختياري)', bd, ids[2]), msg,
          h('div', { class: 'a-actions' }, btn(cur ? 'حدّث القيمة' : 'انشر القيمة', 'check', 'btn-primary', () => { if (ti.value.trim().length < 3) { msg.textContent = 'اكتب عنوان القيمة (3 أحرف على الأقل).'; msg.hidden = false; say(msg.textContent); ti.focus(); return; } send(ti.value, cur ? 'حُدّثت قيمة الأسبوع.' : 'نُشرت قيمة الأسبوع.'); }, { 'data-fk': 'th-save' }),
            cur ? btn('احذفها', 'x', 'btn-ghost', () => send('', 'حُذفت قيمة ذلك الأسبوع.'), { 'data-fk': 'th-del' }) : null),
          rows.length ? h('ul', { class: 'a-tool-l', 'data-theme-list': '' }, rows.slice(0, 6).map(x => h('li', {}, h('small', { text: 'أسبوع ' + arDate(x.week) }), h('b', { text: x.title })))) : null);
        if (focus) focusOn(th, focus);
      });
    }

    /* 2. awards */
    const aw = h('section', { class: 'a-card a-adm', 'aria-labelledby': 'taw-h', 'data-tool-awards': '' });
    let awTeam = approved[0] ? approved[0].id : '', awKind = 'taawun';
    function drawAwards(focus) {
      YB.rpc('yb_awards_all', {}).then(r => {
        if (!r.ok) return;
        const rows = Array.isArray(r.data) ? r.data : [], ids = [uid('f'), uid('f'), uid('f'), uid('f')];
        const tm = h('select', { id: ids[0], 'data-fk': 'aw-team' }, approved.map(t => h('option', { value: t.id, selected: t.id === awTeam, text: t.name })));
        const kd = h('select', { id: ids[1], 'data-fk': 'aw-kind' }, Object.keys(AWARD).map(k => h('option', { value: k, selected: k === awKind, text: AWARD[k] })));
        const mb = h('select', { id: ids[2], 'data-fk': 'aw-member' });
        const people = () => put(mb, [h('option', { value: '', text: 'الفريق كله' })].concat(A.members.filter(m => m.team_id === awTeam && !m.is_leader).map(m => h('option', { value: m.id, text: m.full_name }))));
        const mbF = field('لمن؟', mb, ids[2]), ldH = h('p', { class: 'a-hint', 'data-aw-leader': '', text: 'هذا الوسام لقائد الفريق.' });
        const sync = () => { mbF.hidden = awKind === 'leader'; ldH.hidden = awKind !== 'leader'; };   // the form changes in place: nothing typed is lost
        tm.addEventListener('change', () => { awTeam = tm.value; people(); });
        kd.addEventListener('change', () => { awKind = kd.value; sync(); });
        people(); sync();
        const nt = h('input', { id: ids[3], type: 'text', maxLength: 120, 'data-fk': 'aw-note', placeholder: 'مثال: ساعدوا فريقًا آخر في التحضير' });
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        put(aw, h('h3', { id: 'taw-h' }, icon('award'), h('span', { text: 'الأوسمة التشجيعية' })),
          h('p', { class: 'a-lead', text: 'امنح فريقًا معتمدًا، أو عضوًا منه، وسامًا من مجالات التميز المعلنة. يراه أهل الفريق فقط ويصلهم إشعار. ليست الجوائز الختامية.' }),
          approved.length ? h('div', {}, field('الفريق', tm, ids[0]), field('الوسام', kd, ids[1]), mbF, ldH, field('السبب (اختياري، يراه الفريق)', nt, ids[3]), msg,
            h('div', { class: 'a-actions' }, btn('امنح الوسام', 'award', 'btn-primary', () => YB.rpc('yb_award_give', { team_id: awTeam, kind: awKind, member_id: awKind === 'leader' ? null : (mb.value || null), note: nt.value || null }).then(x => { if (!x.ok) return fail(msg, x, kd); say('مُنح الوسام، ووصل إشعار لأهل الفريق.'); FX.confetti({ count: 24 }); drawAwards('aw-give'); }), { 'data-fk': 'aw-give' })))
            : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد. تُمنح الأوسمة للفرق المعتمدة.' }),
          rows.length ? h('ul', { class: 'a-tool-l', 'data-award-list': '' }, rows.slice(0, 12).map(x => h('li', { 'data-award-row': x.id }, h('small', { text: `${x.team_name} · ${shortDay(x.at)}` }),
            h('b', { text: 'وسام ' + (AWARD[x.kind] || '') + (x.member ? ` — ${x.member}` : x.kind === 'leader' ? ' — قائد الفريق' : ' — الفريق كله') }), x.note ? h('span', { text: x.note }) : null,
            btn('اسحبه', 'x', 'btn-ghost', () => YB.rpc('yb_award_remove', { id: x.id }).then(y => { if (!y.ok) return fail(msg, y); say('سُحب الوسام.'); drawAwards('aw-give'); }), { 'data-fk': 'aw-x-' + x.id, 'aria-label': `اسحب وسام ${AWARD[x.kind] || ''} من ${x.team_name}` })))) : null);
        if (focus) focusOn(aw, focus);
      });
    }

    /* 3. tasks for the leaders */
    const tk = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'ttk-h', 'data-tool-tasks': '' });
    function drawTasks(focus) {
      YB.rpc('yb_tasks_admin', {}).then(r => {
        if (!r.ok) return;
        const rows = Array.isArray(r.data) ? r.data : [], ids = [uid('f'), uid('f')];
        const ti = h('input', { id: ids[0], type: 'text', maxLength: 120, 'data-fk': 'tk-title', placeholder: 'مثال: سلّموا موافقات أولياء الأمور' });
        const du = h('input', { id: ids[1], type: 'date', 'data-fk': 'tk-due', min: localDay(new Date()) });
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        put(tk, h('h3', { id: 'ttk-h' }, icon('megaphone'), h('span', { text: 'مهام لقادة الفرق' })),
          h('p', { class: 'a-lead', text: 'أضف مهمة يراها كل قائد فريق معتمد في «قيادتي» ويصله إشعار بها. يعلّمها القائد عند إنجازها، وترى هنا من أنجز ومن بقي.' }),
          h('div', { class: 'a-tool-row' }, field('المهمة', ti, ids[0]), field('الموعد (اختياري)', du, ids[1])), msg,
          h('div', { class: 'a-actions' }, btn('أضف المهمة', 'plus-square', 'btn-primary', () => { if (ti.value.trim().length < 5) { msg.textContent = 'اكتب المهمة بجملة واضحة (5 أحرف على الأقل).'; msg.hidden = false; say(msg.textContent); ti.focus(); return; }
            YB.rpc('yb_task_add', { title: ti.value, due: du.value || null }).then(x => { if (!x.ok) return fail(msg, x, ti); say('أُضيفت المهمة، ووصل إشعار للقادة.'); drawTasks('tk-title'); }); }, { 'data-fk': 'tk-add' })),
          rows.length ? h('ul', { class: 'a-tool-l a-tool-tasks', 'data-task-list': '' }, rows.map(x => h('li', { 'data-task-row': x.id }, h('b', { text: x.title }), x.due ? h('small', { text: 'الموعد: ' + arDate(x.due) }) : null,
            meter('أنجزتها الفرق', (x.done || []).length, x.teams, 'done'),
            (x.waiting || []).length ? h('small', { class: 'a-hint', 'data-task-waiting': '', text: 'بقي: ' + x.waiting.join('، ') }) : h('small', { class: 'a-hint', text: 'أنجزتها كل الفرق.' }),
            btn('احذف المهمة', 'trash', 'btn-ghost', () => YB.rpc('yb_task_remove', { id: x.id }).then(y => { if (!y.ok) return fail(msg, y); say('حُذفت المهمة.'); drawTasks('tk-title'); }), { 'data-fk': 'tk-x-' + x.id, 'aria-label': `احذف المهمة: ${x.title}` }))))
            : h('p', { class: 'a-empty', text: 'لا مهام بعد.' }));
        if (focus) focusOn(tk, focus);
      });
    }
    // three groups instead of one long page: what the admin does every week, around the matches, and with the leaders
    const groups = [['week', 'هذا الأسبوع', [th, aw, weekReportCard()]], ['matches', 'المباريات', [qualifiedDesk(), appealsDesk(false), matchStaffDesk(), incidentsDesk()]], ['leaders', 'القادة', [tk, leadReviewDesk(), leadMeetDesk(), teamLinksDesk()]], ['impact', 'الأثر', [impactReportCard(), feedbackDesk(), attendBoardCard(), surveyDesk()]], ['privacy', 'الخصوصية', [linkRequestsCard('alr', true), adultsDesk(), privacyDesk(false), photoConsentDesk()]],
      ['closing', 'الختام', [honoursDesk(), ceremonyCard(), certCard(true), teamReportCard(null, A.teams.filter(t => t.status === 'approved' && !t.waitlist).map(t => ({ id: t.id, name: t.name }))), seasonDesk()]],
      ['progs', 'البرامج', [strongDesk(), leadersDesk()]]];
    const boxes = groups.map(g => h('div', { class: 'a-home', 'data-tools-group': g[0], hidden: g[0] !== (A.toolsGroup || 'week') }, g[2]));
    const tabs = groups.map(g => h('button', { type: 'button', class: 'a-deed-c', 'aria-pressed': String(g[0] === (A.toolsGroup || 'week')), 'data-fk': 'tg-' + g[0], onclick: () => {
      A.toolsGroup = g[0];
      boxes.forEach(b => { b.hidden = b.getAttribute('data-tools-group') !== g[0]; });
      tabs.forEach(t => t.setAttribute('aria-pressed', String(t.getAttribute('data-fk') === 'tg-' + g[0])));
      FX.reveal(boxes.find(b => !b.hidden).children);
    } }, g[1]));
    wrap.append(h('div', { class: 'a-deed-f a-tools-g', role: 'group', 'aria-label': 'أقسام أدوات الإدارة', 'data-tools-groups': '' }, tabs), ...boxes);
    drawTheme(); drawAwards(); drawTasks();
  }

  // «إنجازاتي»: the member's own milestones, from what they already recorded (promises, ayahs, days of practice, the
  // words they received). Personal encouragement only: no points, no comparison with other members.
  function myMilestonesCard() {
    const el = h('section', { class: 'a-card a-bdgs a-mym', 'aria-labelledby': 'mym-h', 'data-my-milestones': '' });
    function paint() {
      const st = mine.get(), wk = weekKey(), all = st.pledges || {}, cur = all[wk] || null;
      const past = S.has15 && Array.isArray(S.pastP) ? S.pastP : Object.keys(all).filter(k => k !== wk).sort().reverse().map(k => ({ week: k, done: !!all[k].done }));
      const kept = S.has15 ? Number(st.kept) || 0 : Object.keys(all).filter(k => all[k].done).length;
      const wrote = !!cur || past.length > 0, ay = (st.hifz || []).length;
      const days = Array.from({ length: 7 }, (_, i) => localDay(new Date(today0().getTime() - i * 86400000))).filter(k => ((st.deeds || {})[k] || []).length).length;
      let streak = cur && cur.done ? 1 : 0;   // weeks in a row with a kept promise, ending at this week or the last one
      for (let i = 0, w = dayOf(wk); i < past.length; i++) { w = new Date(w.getTime() - 7 * 86400000 + 3600000); if (past[i].week === localDay(w) && past[i].done) streak++; else break; w = dayOf(localDay(w)); }
      const list = [['first', '✍️', 'أول وعد', 'اكتب وعدك الأول', wrote ? 1 : 0, 1], ['kept1', '🤝', 'وعد صادق', 'وفِّ بوعد واحد', kept, 1], ['kept3', '🌟', 'ثلاثة وعود', 'وفِّ بثلاثة وعود', kept, 3],
        ['streak', '🔥', 'أسبوعان متتاليان', 'وفِّ بوعدك أسبوعين متتاليين', streak, 2], ['half', '📖', 'نصف السورة', 'علّم 7 آيات من سورة الصف', ay, 7], ['surah', '🏅', 'السورة كاملة', 'علّم آيات السورة الأربع عشرة', ay, AYAHS],
        ['deeds3', '🌱', 'ثلاثة أيام عمل', 'طبّق في 3 من آخر 7 أيام', days, 3], ['deeds7', '☀️', 'أسبوع كامل', 'طبّق كل يوم مدة أسبوع', days, 7],
        ['word', '💬', 'كلمة طيبة', 'تصلك كلمة من وليّ أمرك أو تشجيع من قائدك', cur && (cur.note || cur.cheer) ? 1 : 0, 1]]
        .map(b => ({ key: b[0], mark: b[1], title: b[2], how: b[3], have: Math.min(b[4], b[5]), need: b[5], on: b[4] >= b[5] }));
      // nothing is announced until the account has answered, and what is already earned on the first visit is the baseline
      const got = list.filter(b => b.on), settled = S.has15 === false || (S.has15 === true && Array.isArray(S.pastP)), seen = (dashStore.get().m || {})[S.uid || '-'] || null;
      const fresh = settled && seen ? got.filter(b => !seen.includes(b.key)) : [];
      if (settled && (!seen || fresh.length)) { const d = dashStore.get(); d.m = d.m || {}; d.m[S.uid || '-'] = got.map(b => b.key); dashStore.set(d); }
      const rg = FX.ring(got.length / list.length * 100);
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'mym-h' }, icon('award'), h('span', { text: 'إنجازاتي' })), h('span', { class: 'a-bdgs-n' }, rg, h('b', { 'data-mym-n': '', text: `${got.length} من ${list.length}` }))),
        h('p', { class: 'a-lead', text: 'محطاتك من وعودك وحفظك وأيام تطبيقك. لا تدخل في نقاط الفريق.' }),
        streak >= 2 ? h('p', { class: 'a-plg-ok', 'data-mym-streak': '', role: 'status' }, icon('check'), h('span', { text: `وفّيت بوعدك ${streak === 2 ? 'أسبوعين متتاليين' : `${streak} أسابيع متتالية`}. استمر.` })) : null,
        fresh.length ? h('p', { class: 'a-bdgs-new', role: 'status' }, `إنجاز جديد: ${fresh.map(b => b.title).join('، ')}`) : null,
        h('ul', { class: 'a-bdgs-l' }, list.map(b => h('li', { class: 'a-bdg' + (b.on ? ' on' : '') + (fresh.includes(b) ? ' new' : ''), 'data-mym': b.key },
          h('span', { class: 'a-bdg-m', 'aria-hidden': 'true', text: b.mark }), h('b', { text: b.title }),
          b.on ? h('small', { class: 'a-bdg-ok' }, icon('check'), h('span', { text: 'تحقّق' })) : h('small', { class: 'a-bdg-how', text: b.how + (b.need > 1 ? ` (${b.have} من ${b.need})` : '') })))));
      if (fresh.length) { FX.confetti({ count: 30 }); say(`إنجاز جديد: ${fresh.map(b => b.title).join('، ')}`); }
    }
    paint();
    J.watch(el, paint);
    const onChange = () => { if (!el.isConnected) { document.removeEventListener('yb-journey', onChange); return; } setTimeout(paint, 0); };   // repaint when the member ticks or writes something
    document.addEventListener('yb-journey', onChange);
    return el;
  }

  // «تقرير الأسبوع» (the admin): the week in a few lines to copy into a message. Team names and counts only.
  function weekReportCard() {
    const out = h('textarea', { class: 'a-sum-t', rows: 9, readOnly: true, 'aria-label': 'تقرير الأسبوع', 'data-week-report': '' });
    const msg = h('small', { class: 'a-hint', role: 'status' });
    const sum = (rows, k) => rows.reduce((n, t) => n + (Number(t[k]) || 0), 0);
    const build = () => Promise.all([YB.rpc('yb_activity_board', { week: weekKey() }), YB.rpc('yb_theme_get', { week: weekKey() }), YB.rpc('yb_awards_all', {}), YB.rpc('yb_tasks_admin', {})]).then(([ab, th, aw, tk]) => {
      const rows = ab.ok && Array.isArray(ab.data) ? ab.data : null, wk = dayOf(weekKey()).getTime();
      const lines = [`تقرير الأسبوع — يبدأ السبت ${arDate(weekKey())}`];
      if (th.ok && th.data && th.data.title) lines.push(`قيمة الأسبوع: ${th.data.title}`);
      lines.push(`الفرق: ${A.teams.filter(t => t.status === 'approved').length} معتمدة، ${A.teams.filter(t => t.status === 'submitted').length} قيد المراجعة`);
      if (rows) {
        const quiet = rows.filter(t => !(Number(t.pledged) + Number(t.active) + Number(t.lead_tasks)));
        lines.push(`الأعضاء الذين دخلوا بحساباتهم: ${sum(rows, 'joined')} من ${sum(rows, 'members')}`, `الوعود هذا الأسبوع: كُتب ${sum(rows, 'pledged')}، ووُفّي بـ ${sum(rows, 'kept')}`,
          `آيات عُلّمت في كل الفرق: ${sum(rows, 'hifz_sum')}`, `أعضاء طبّقوا فعلًا هذا الأسبوع: ${sum(rows, 'active')}`, `فرق كتبت ميثاقها: ${rows.filter(t => t.pact).length} من ${rows.length}`,
          quiet.length ? `فرق بلا نشاط هذا الأسبوع (${quiet.length}): ${quiet.map(t => t.team_name).join('، ')}` : 'كل الفرق المعتمدة نشطت هذا الأسبوع.');
      }
      if (aw.ok && Array.isArray(aw.data)) { const w = aw.data.filter(x => new Date(x.at).getTime() >= wk); lines.push(w.length ? `أوسمة مُنحت هذا الأسبوع (${w.length}): ${w.map(x => `${AWARD[x.kind] || ''} (${x.team_name})`).join('، ')}` : 'لم تُمنح أوسمة هذا الأسبوع.'); }
      if (tk.ok && Array.isArray(tk.data)) tk.data.forEach(x => lines.push(`مهمة القادة «${x.title}»: أنجزها ${(x.done || []).length} من ${x.teams}`));
      out.value = lines.join('\n');
    });
    const el = h('section', { class: 'a-card a-adm a-tool-w a-sum', 'aria-labelledby': 'wr-h', 'data-tool-report': '' }, h('h3', { id: 'wr-h' }, icon('file-text'), h('span', { text: 'تقرير الأسبوع' })),
      h('p', { class: 'a-lead', text: 'ملخص الأسبوع في سطور، بأسماء الفرق والأعداد فقط. حدّثه ثم انسخه إلى رسالة أو اجتماع.' }), out,
      h('div', { class: 'a-actions' }, btn('حدّث التقرير', 'repeat', 'btn-ghost', () => build().then(() => { msg.textContent = 'حُدّث التقرير.'; say(msg.textContent); }), { 'data-fk': 'wr-build' }),
        btn('انسخ', 'check', 'btn-primary', async () => { await build(); msg.textContent = (await copyText(out.value)) ? 'نُسخ التقرير.' : 'تعذّر النسخ. حدّد النص وانسخه يدويًا.'; say(msg.textContent); }, { 'data-fk': 'wr-copy' })), msg);
    build();
    return el;
  }

  /* --- appeals (migration 0018; the regulations, lg7 and lg8): the team's leader files within 24 hours of the end of
     the match; the admin decides within 48 hours with a written reason. Hidden on an older backend. */
  const AP_COMP = { football: 'كرة القدم', chess: 'الشطرنج', other: 'غير ذلك' };
  const AP_STATUS = { open: ['قيد النظر', 'warn'], accepted: ['قُبل', 'ok'], rejected: ['رُفض', 'bad'] };
  const apItem = (a, extra) => h('li', { 'data-appeal': a.id, class: a.status }, h('div', { class: 'a-mf-h' }, h('b', { text: (a.team_name ? `${a.team_name} · ` : '') + a.match }), chip(AP_STATUS[a.status][0], AP_STATUS[a.status][1])),
    h('small', { class: 'a-hint', text: `${AP_COMP[a.comp] || ''} · انتهت المباراة ${fmtWhen(a.ended_at)} · قُدّم ${fmtWhen(a.created_at)}` }),
    h('p', { text: a.incident }), a.evidence ? h('p', { class: 'a-hint', text: 'الأدلة المتاحة: ' + a.evidence }) : null,
    a.status === 'open' ? h('p', { class: 'a-hint', 'data-appeal-due': '', text: (new Date(a.due_at) < new Date() ? 'تجاوز مهلة البتّ (48 ساعة): كان موعده ' : 'يُبتّ فيه قبل ') + fmtWhen(a.due_at) })
      : h('p', { class: 'a-mf-note' + (a.status === 'accepted' ? ' cheer' : ''), 'data-appeal-decision': '' }, icon('scale'), h('span', { text: 'قرار اللجنة: ' + (a.decision || '') })), extra || null);
  // the leader: «تظلّم على مباراة»
  function appealCard(teamId) {
    const el = h('section', { class: 'a-card a-adm a-apl', 'aria-labelledby': 'apl-h', 'data-appeals': '', hidden: true });
    let open = false;
    function load(focus) {
      YB.rpc('yb_appeals_mine', { team_id: teamId }).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const ids = [uid('f'), uid('f'), uid('f'), uid('f'), uid('f')], now = new Date(), pad = n => String(n).padStart(2, '0');
        const cp = h('select', { id: ids[0], 'data-fk': 'apl-comp' }, Object.keys(AP_COMP).map(k => h('option', { value: k, text: AP_COMP[k] })));
        const mt = h('input', { id: ids[1], type: 'text', maxLength: 120, 'data-fk': 'apl-match', placeholder: 'مثال: مباراتنا ضد فريق الأمل، المجموعة أ' });
        const en = h('input', { id: ids[2], type: 'datetime-local', 'data-fk': 'apl-ended', value: `${localDay(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}` });
        const inc = h('textarea', { id: ids[3], rows: 3, maxLength: 600, 'data-fk': 'apl-incident', placeholder: 'ما الذي حدث؟ اكتب الواقعة كما جرت.' });
        const ev = h('input', { id: ids[4], type: 'text', maxLength: 300, 'data-fk': 'apl-evidence', placeholder: 'مثال: تسجيل مصوّر عند مشرف الفريق' });
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const f = (label, node, id) => h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: label }), node);
        const form = h('div', { class: 'a-apl-f', hidden: !open }, matchPicker('apl-pick', teamId, (e, end) => { mt.value = e.title; en.value = toLocalInput(end); if (AP_COMP[e.competition]) cp.value = e.competition; }), f('المسابقة', cp, ids[0]), f('أي مباراة؟', mt, ids[1]), f('متى انتهت المباراة؟', en, ids[2]), f('الواقعة', inc, ids[3]), f('الأدلة المتاحة (اختياري)', ev, ids[4]), msg,
          h('div', { class: 'a-actions' }, btn('أرسل التظلم', 'send', 'btn-primary', e => {
            const b = e.currentTarget, when = en.value ? new Date(en.value) : null;
            if (mt.value.trim().length < 3 || inc.value.trim().length < 10 || !when || isNaN(when)) { msg.textContent = AP_ERR.invalid_data; msg.hidden = false; say(msg.textContent); (mt.value.trim().length < 3 ? mt : inc).focus(); return; }
            b.disabled = true;
            YB.rpc('yb_appeal_file', { team_id: teamId, comp: cp.value, match_label: mt.value, ended_at: when.toISOString(), incident: inc.value, evidence: ev.value || null }).then(x => {
              b.disabled = false;
              if (!x.ok) { msg.textContent = errMsg(x, AP_ERR); msg.hidden = false; say(msg.textContent); return; }
              open = false; say('أُرسل التظلم إلى إدارة المسابقة. يُبتّ فيه خلال 48 ساعة.'); load('apl-open');
            });
          }, { 'data-fk': 'apl-send' })));
        el.hidden = false;
        put(el, h('h3', { id: 'apl-h' }, icon('scale'), h('span', { text: 'تظلّم على مباراة' })),
          h('ul', { class: 'a-apl-r' }, ['يقدّم مسؤول الفريق تظلمًا مكتوبًا خلال 24 ساعة من نهاية المباراة.', 'يحدد التظلم المباراة والواقعة والأدلة المتاحة.', 'يُبتّ في التظلم خلال 48 ساعة من قبل لجنة التحكيم وإدارة المسابقة.', 'قرارات الحكم في وقائع اللعب نهائية، ويُمنع الاعتراض غير اللائق.'].map(t => h('li', { text: t }))),
          h('div', { class: 'a-actions' }, btn(open ? 'أغلق النموذج' : 'قدّم تظلمًا', 'file-text', open ? 'btn-ghost' : 'btn-primary', () => { open = !open; load('apl-open'); }, { 'data-fk': 'apl-open', 'aria-expanded': String(open) })), form,
          r.data.length ? h('ul', { class: 'a-tool-l a-apl-l' }, r.data.map(a => apItem(a))) : h('p', { class: 'a-hint', text: 'لم يقدّم فريقك أي تظلم.' }));
        if (focus) { const t = el.querySelector(`[data-fk="${focus}"]`); if (t) t.focus({ preventScroll: true }); }
      });
    }
    load();
    return el;
  }
  // the admin: «التظلمات» (open ones first; a decision needs a written reason)
  function appealsDesk(onlyOpen) {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-apl', 'aria-labelledby': 'apd-h', 'data-appeals-desk': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_appeals_admin', {}).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const openN = r.data.filter(a => a.status === 'open').length;
        if (onlyOpen && !openN) { el.hidden = true; return; }
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'apd-h' }, icon('scale'), h('span', { text: 'التظلمات' })), chip(openN ? `بانتظار البتّ: ${openN}` : 'لا تظلمات مفتوحة', openN ? 'warn' : 'ok')),
          h('p', { class: 'a-lead', text: 'تنص اللائحة على البتّ خلال 48 ساعة، وعلى الفصل بين التحكيم والنظر في التظلمات. اكتب سبب القرار: يقرؤه قائد الفريق. إن استدعى القرار تعديل نتيجة فعدّلها من «النتائج».' }),
          r.data.length ? h('ul', { class: 'a-tool-l a-apl-l' }, r.data.filter(a => !onlyOpen || a.status === 'open').map(a => {
            if (a.status !== 'open') return apItem(a);
            const id = uid('f'), ta = h('textarea', { id, rows: 2, maxLength: 400, 'data-fk': 'apd-why-' + a.id, placeholder: 'سبب القرار، بجملة أو جملتين' });
            const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
            const go = accept => { if (ta.value.trim().length < 5) { msg.textContent = 'اكتب سبب القرار أولًا.'; msg.hidden = false; say(msg.textContent); ta.focus(); return; }
              YB.rpc('yb_appeal_decide', { id: a.id, accept, decision: ta.value }).then(x => { if (!x.ok) { msg.textContent = errMsg(x, AP_ERR); msg.hidden = false; say(msg.textContent); return; } say(accept ? 'قُبل التظلم، ووصل القرار لقائد الفريق.' : 'رُفض التظلم، ووصل القرار لقائد الفريق.'); load('apd-refresh'); }); };
            return apItem(a, h('div', { class: 'a-apl-d' }, h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: 'سبب القرار' }), ta), msg,
              h('div', { class: 'a-actions' }, btn('اقبل التظلم', 'check', 'btn-primary', () => go(true), { 'data-fk': 'apd-yes-' + a.id }), btn('ارفض التظلم', 'x', 'btn-ghost', () => go(false), { 'data-fk': 'apd-no-' + a.id }))));
          })) : h('p', { class: 'a-empty', text: 'لم يُقدَّم أي تظلم.' }),
          h('div', { class: 'a-actions' }, btn('حدّث', 'repeat', 'btn-ghost', () => load('apd-refresh'), { 'data-fk': 'apd-refresh' })));
        if (focus) { const t = el.querySelector(`[data-fk="${focus}"]`); if (t) t.focus({ preventScroll: true }); }
      });
    }
    load();
    return el;
  }

  /* --- around a match and around the leaders (migration 0019): the referee and the adult in charge of safety (lg3,
     lg5, lg8), the record of injuries and emergencies (lg5), the leader's notebook and the weekly leadership review
     (leaders.txt). Hidden on an older backend. */
  const MC_ERR = Object.assign({}, J_ERR, { head_no_return: 'تنص اللائحة: عند الاشتباه في إصابة الرأس أو الارتجاج لا يعود اللاعب للمباراة. أزل علامة «عاد للعب».', invalid_data: 'تحقق مما كتبته ثم حاول مرة أخرى.' });
  const fField = (label, node, id) => h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: label }), node);
  const focusIn = (el, fk) => { const t = el.querySelector(`[data-fk="${fk}"]`); if (t) t.focus({ preventScroll: true }); };
  // «اختر من المباريات»: fills the match's name and a likely end time from the schedule, so nothing is mistyped
  const toLocalInput = d => `${localDay(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  function matchPicker(fk, teamId, onPick) {
    const id = uid('f'), sel = h('select', { id, 'data-fk': fk }, h('option', { value: '', text: 'اكتبها بنفسي' }));
    const box = h('div', { class: 'a-f', hidden: true, 'data-match-pick': '' }, h('label', { for: id, class: 'a-l', text: 'اختر من مباريات الجدول الأخيرة' }), sel);
    eventsOnce().then(evs => {
      const now = Date.now(), rows = (evs || []).filter(e => e.kind === 'match' && !offEv(e) && (!teamId || (Array.isArray(e.team_ids) && e.team_ids.includes(teamId)))
        && new Date(e.starts_at).getTime() < now && new Date(e.starts_at).getTime() > now - 36 * 3600e3).slice(-8).reverse();
      if (!rows.length) return;
      rows.forEach(e => sel.append(h('option', { value: e.id, text: `${e.title} · ${fmtWhen(e.starts_at)}` })));
      sel.addEventListener('change', () => { const e = rows.find(x => x.id === sel.value); if (e) onPick(e, new Date(Math.min(now, new Date(e.starts_at).getTime() + 3600e3))); });
      box.hidden = false;
    });
    return box;
  }
  const staffOnce = () => (S.staffP || (S.staffP = YB.rpc('yb_event_staff_list', {}).then(r => (r.ok && Array.isArray(r.data) ? r.data : null))));
  // a team's people: who referees the next match, and who looks after safety
  function matchStaffCard(teamId) {
    const el = h('section', { class: 'a-card a-msf', 'aria-labelledby': 'msf-h', 'data-match-staff': '', hidden: true });
    Promise.all([eventsOnce(), staffOnce()]).then(([evs, st]) => {
      if (!evs || !st) return;
      const next = evs.filter(e => !offEv(e) && Array.isArray(e.team_ids) && e.team_ids.includes(teamId) && new Date(e.starts_at) > new Date(Date.now() - 3 * 3600e3)).find(e => st.some(x => x.event_id === e.id && (x.referee || x.safety)));
      if (!next) return;
      const x = st.find(q => q.event_id === next.id);
      el.hidden = false;
      put(el, h('h3', { id: 'msf-h' }, icon('shield'), h('span', { text: 'طاقم مباراتك القادمة' })), h('p', { class: 'a-lead', text: `${next.title} · ${fmtWhen(next.starts_at)}` }),
        h('dl', { class: 'a-pact-d' }, [['حكم المباراة', x.referee || 'لم يُحدَّد بعد'], ['المكلّف بالسلامة', x.safety || 'لم يُحدَّد بعد'], ['حقيبة الإسعافات الأولية', x.first_aid ? 'مؤكَّدة' : 'لم تُؤكَّد بعد']].map(r => h('div', {}, h('dt', { text: r[0] }), h('dd', { text: r[1] })))),
        h('small', { class: 'a-hint', text: 'قرارات الحكم في وقائع اللعب نهائية. لقائد الفريق أن يستفسر باحترام وفي وقت مناسب دون تعطيل اللعب.' }));
      FX.reveal(el);
    });
    return el;
  }
  // staff: name the referee and the safety adult of each coming match
  function matchStaffDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'msd-h', 'data-staff-desk': '', hidden: true });
    function load(focus) {
      S.staffP = null;
      Promise.all([eventsOnce(), staffOnce()]).then(([evs, st]) => {
        if (!evs || !st) return;
        const rows = evs.filter(e => e.kind === 'match' && !offEv(e) && new Date(e.starts_at) > new Date(Date.now() - 6 * 3600e3)).slice(0, 12);
        el.hidden = false;
        put(el, h('h3', { id: 'msd-h' }, icon('shield'), h('span', { text: 'حكّام المباريات والسلامة' })),
          h('p', { class: 'a-lead', text: 'تنص اللائحة على حكم لكل مباراة، وعلى حقيبة إسعافات أولية وشخص بالغ مكلّف بالسلامة. يرى أهل الفريقين الاسمين قبل المباراة.' }),
          rows.length ? h('ul', { class: 'a-tool-l' }, rows.map(e => {
            const x = st.find(q => q.event_id === e.id) || {}, ids = [uid('f'), uid('f'), uid('f')];
            const rf = h('input', { id: ids[0], type: 'text', maxLength: 60, value: x.referee || '', 'data-fk': 'ms-ref-' + e.id }), sf = h('input', { id: ids[1], type: 'text', maxLength: 60, value: x.safety || '', 'data-fk': 'ms-safe-' + e.id });
            const fa = h('input', { id: ids[2], type: 'checkbox', checked: !!x.first_aid, 'data-fk': 'ms-aid-' + e.id });
            return h('li', { 'data-staff-row': e.id, class: x.referee ? 'ok' : '' }, h('div', { class: 'a-mf-h' }, h('b', { text: e.title }), chip(x.referee ? 'له حكم' : 'بلا حكم بعد', x.referee ? 'ok' : 'warn')), h('small', { text: fmtWhen(e.starts_at) }),
              h('div', { class: 'a-tool-row' }, fField('حكم المباراة', rf, ids[0]), fField('المكلّف بالسلامة (بالغ)', sf, ids[1])), h('label', { class: 'a-check', for: ids[2] }, fa, h('span', { text: 'حقيبة الإسعافات الأولية جاهزة' })),
              h('div', { class: 'a-actions' }, btn('احفظ', 'check', 'btn-primary', () => YB.rpc('yb_event_staff_set', { event_id: e.id, referee: rf.value || null, safety: sf.value || null, first_aid: fa.checked }).then(r => { if (!r.ok) { say(errMsg(r, MC_ERR)); return; } say('حُفظ طاقم المباراة.'); load('ms-save-' + e.id); }), { 'data-fk': 'ms-save-' + e.id, 'aria-label': `احفظ طاقم مباراة ${e.title}` })));
          })) : h('p', { class: 'a-empty', text: 'لا مباريات قادمة في الجدول. أضف مواعيد المباريات من «الجدول» أولًا.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // staff: the record of injuries and emergencies; the admin decides whether a match continues or is replayed
  const IN_KIND = { injury: 'إصابة', head: 'إصابة رأس أو اشتباه ارتجاج', emergency: 'طارئ' };
  const IN_DEC = { pending: ['بانتظار قرار اللجنة', 'warn'], none: ['لا إجراء', 'ok'], continue: ['تُستكمل المباراة', 'ok'], replay: ['تُعاد المباراة', 'ok'] };
  function incidentsDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'ind-h', 'data-incidents': '', hidden: true });
    let open = false;
    function load(focus) {
      YB.rpc('yb_incidents_list', {}).then(r => {
        if (!r.ok || !r.data || !Array.isArray(r.data.rows)) return;
        const can = r.data.can_decide === true, ids = [uid('f'), uid('f'), uid('f'), uid('f'), uid('f'), uid('f'), uid('f')], now = new Date(), pad = n => String(n).padStart(2, '0');
        const teams = (A.teams && A.teams.length ? A.teams : (O.pub || [])).filter(t => !t.status || t.status === 'approved');
        const kd = h('select', { id: ids[0], 'data-fk': 'in-kind' }, Object.keys(IN_KIND).map(k => h('option', { value: k, text: IN_KIND[k] })));
        const mt = h('input', { id: ids[1], type: 'text', maxLength: 120, 'data-fk': 'in-match', placeholder: 'مثال: النور ضد الأمل' });
        const tm = h('select', { id: ids[2], 'data-fk': 'in-team' }, [h('option', { value: '', text: 'لا فريق بعينه' })].concat(teams.map(t => h('option', { value: t.id, text: t.name }))));
        const wn = h('input', { id: ids[3], type: 'datetime-local', 'data-fk': 'in-when', value: `${localDay(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}` });
        const sm = h('textarea', { id: ids[4], rows: 3, maxLength: 500, 'data-fk': 'in-summary', placeholder: 'ما الذي حدث؟ لا تكتب اسم الطفل: اكتب «لاعب من الفريق» أو رقم قميصه.' });
        const ac = h('input', { id: ids[5], type: 'text', maxLength: 300, 'data-fk': 'in-action', placeholder: 'مثال: إسعاف أولي، وأُبلغ وليّ الأمر' });
        const bk = h('input', { id: ids[6], type: 'checkbox', 'data-fk': 'in-returned' });
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const form = h('div', { class: 'a-apl-f', hidden: !open }, matchPicker('in-pick', null, e => { mt.value = e.title; }), fField('نوع الواقعة', kd, ids[0]), fField('المباراة', mt, ids[1]), fField('الفريق', tm, ids[2]), fField('وقت الواقعة', wn, ids[3]), fField('الواقعة', sm, ids[4]), fField('ما الذي اتُّخذ؟ (اختياري)', ac, ids[5]),
          h('label', { class: 'a-check', for: ids[6] }, bk, h('span', { text: 'عاد اللاعب للعب' })), msg,
          h('div', { class: 'a-actions' }, btn('سجّل الواقعة', 'check', 'btn-primary', () => {
            const when = wn.value ? new Date(wn.value) : null;
            if (mt.value.trim().length < 3 || sm.value.trim().length < 10 || !when || isNaN(when)) { msg.textContent = 'اكتب المباراة ووصف الواقعة (10 أحرف على الأقل).'; msg.hidden = false; say(msg.textContent); (mt.value.trim().length < 3 ? mt : sm).focus(); return; }
            YB.rpc('yb_incident_add', { match_label: mt.value, kind: kd.value, happened_at: when.toISOString(), summary: sm.value, team_id: tm.value || null, action: ac.value || null, returned: bk.checked }).then(x => {
              if (!x.ok) { msg.textContent = errMsg(x, MC_ERR); msg.hidden = false; say(msg.textContent); return; }
              open = false; say('سُجّلت الواقعة.'); load('in-open');
            });
          }, { 'data-fk': 'in-send' })));
        const pend = r.data.rows.filter(i => i.decision === 'pending').length;
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'ind-h' }, icon('alert'), h('span', { text: 'سجل الإصابات والطوارئ' })), r.data.rows.length ? chip(pend ? `بانتظار القرار: ${pend}` : 'لا شيء معلّق', pend ? 'warn' : 'ok') : null),
          h('p', { class: 'a-lead', text: 'توثّق اللائحة كل إصابة تستدعي التدخل أو طارئ يوقف المباراة، ثم تقرر اللجنة الاستكمال أو الإعادة. عند الاشتباه في إصابة الرأس لا يعود اللاعب للمباراة.' }),
          h('div', { class: 'a-actions' }, btn(open ? 'أغلق النموذج' : 'سجّل واقعة', 'file-text', open ? 'btn-ghost' : 'btn-primary', () => { open = !open; load('in-open'); }, { 'data-fk': 'in-open', 'aria-expanded': String(open) })), form,
          r.data.rows.length ? h('ul', { class: 'a-tool-l a-apl-l' }, r.data.rows.map(i => {
            const nid = uid('f'), nt = h('input', { id: nid, type: 'text', maxLength: 300, 'data-fk': 'in-note-' + i.id, placeholder: 'ملاحظة القرار (اختياري)' });
            const dec = d => YB.rpc('yb_incident_decide', { id: i.id, decision: d, note: nt.value || null }).then(x => { if (!x.ok) { say(errMsg(x, MC_ERR)); return; } say('سُجّل قرار اللجنة.'); load('in-open'); });
            return h('li', { 'data-incident': i.id, class: i.decision }, h('div', { class: 'a-mf-h' }, h('b', { text: `${IN_KIND[i.kind] || ''} · ${i.match}` }), chip(IN_DEC[i.decision][0], IN_DEC[i.decision][1])),
              h('small', { class: 'a-hint', text: `${i.team_name ? i.team_name + ' · ' : ''}${fmtWhen(i.happened_at)} · ${i.returned ? 'عاد اللاعب للعب' : 'لم يعد للعب'}` }), h('p', { text: i.summary }),
              i.action ? h('p', { class: 'a-hint', text: 'ما اتُّخذ: ' + i.action }) : null, i.decision_note ? h('p', { class: 'a-mf-note', 'data-incident-note': '' }, icon('scale'), h('span', { text: 'قرار اللجنة: ' + i.decision_note })) : null,
              can && i.decision === 'pending' ? h('div', { class: 'a-apl-d' }, fField('ملاحظة القرار', nt, nid), h('div', { class: 'a-actions' }, btn('لا إجراء', 'check', 'btn-ghost', () => dec('none'), { 'data-fk': 'in-none-' + i.id }),
                btn('تُستكمل المباراة', 'repeat', 'btn-ghost', () => dec('continue'), { 'data-fk': 'in-cont-' + i.id }), btn('تُعاد المباراة', 'calendar', 'btn-primary', () => dec('replay'), { 'data-fk': 'in-replay-' + i.id }))) : null);
          })) : h('p', { class: 'a-hint', text: 'لا وقائع مسجّلة. نسأل الله السلامة للجميع.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the leader: «دفتر القيادة والأثر», one page a week, with the supervisor's note and the weekly review
  const NB_FIELDS = [['task', 'المهمة الأسبوعية', 'ما المطلوب تنفيذه؟'], ['role_done', 'الدور المنفَّذ', 'ماذا فعلت؟'], ['skill', 'المهارة المكتسبة', 'ماذا تعلمت؟'], ['challenge', 'التحدي', 'ما الصعوبة؟'], ['next_step', 'التحسين القادم', 'ما الخطوة التالية؟']];
  const NB_CRIT = ['الالتزام والانضباط', 'السلوك الإيجابي وتحمل المسؤولية', 'التواصل والعمل الجماعي', 'إدارة الأنشطة والتطبيق'];
  const reviewBox = pg => (pg && pg.scores ? h('div', { class: 'a-nb-rev', 'data-nb-review': '' }, h('b', { text: `تقييم المشرف: ${pg.total} من 100` }),
    h('div', { class: 'a-tb-g' }, NB_CRIT.map((c, i) => meter(c, pg.scores[i], 25, 'c' + (i + 1)))), pg.sup_note ? h('p', { class: 'a-mf-note cheer' }, icon('message'), h('span', { text: 'ملاحظة المشرف: ' + pg.sup_note })) : null) : null);
  function notebookCard(teamId) {
    const el = h('section', { class: 'a-card a-adm a-nb', 'aria-labelledby': 'nb-h', 'data-notebook': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_notebook_mine', { team_id: teamId }).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const wk = weekKey(), cur = r.data.find(x => x.week === wk) || null, past = r.data.filter(x => x.week !== wk);
        const ins = NB_FIELDS.map(f => { const id = uid('f'), i = h('input', { id, type: 'text', maxLength: 200, 'data-fk': 'nb-' + f[0], placeholder: f[2], value: cur ? cur[f[0]] || '' : '' }); return [f, i, id]; });
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        el.hidden = false;
        put(el, h('h3', { id: 'nb-h' }, icon('file-text'), h('span', { text: 'دفتر القيادة والأثر' })),
          h('p', { class: 'a-lead', text: 'صفحة كل أسبوع عن تجربتك أنت في القيادة. يقرؤها مشرف المبادرة ويكتب ملاحظته في لقاء التقييم الأسبوعي. لا تكتب أسماء زملائك.' }),
          ins.map(([f, i, id]) => fField(f[1], i, id)), msg,
          h('div', { class: 'a-actions' }, btn(cur && cur.written ? 'حدّث صفحة هذا الأسبوع' : 'احفظ صفحة هذا الأسبوع', 'check', 'btn-primary', () => {
            if (ins[0][1].value.trim().length < 3) { msg.textContent = 'اكتب المهمة الأسبوعية أولًا.'; msg.hidden = false; say(msg.textContent); ins[0][1].focus(); return; }
            const a = { team_id: teamId, week: wk }; ins.forEach(([f, i]) => { a[f[0]] = i.value; });
            YB.rpc('yb_notebook_save', a).then(x => { if (!x.ok) { msg.textContent = errMsg(x, MC_ERR); msg.hidden = false; say(msg.textContent); return; } say('حُفظت صفحة هذا الأسبوع. يقرؤها المشرف.'); load('nb-save'); });
          }, { 'data-fk': 'nb-save' })),
          reviewBox(cur) || h('p', { class: 'a-hint', 'data-nb-wait': '', text: 'لم يكتب المشرف تقييم هذا الأسبوع بعد. المعايير الأربعة لكل منها 25: ' + NB_CRIT.join('، ') + '.' }),
          past.length ? h('details', { class: 'a-plg-past', 'data-nb-past': '' }, h('summary', { 'data-fk': 'nb-past', text: `صفحات سابقة (${past.length})` }), h('ol', {}, past.map(pg => h('li', {}, h('small', { text: 'أسبوع ' + arDate(pg.week) + (pg.total !== null && pg.total !== undefined ? ` · ${pg.total} من 100` : '') }),
            h('span', { text: pg.task || 'لم تُكتب الصفحة' }), pg.next_step ? h('small', { text: 'التحسين القادم: ' + pg.next_step }) : null, pg.sup_note ? h('small', { text: 'ملاحظة المشرف: ' + pg.sup_note }) : null)))) : null);
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the supervisor (the admin): «لقاء التقييم القيادي الأسبوعي»
  function leadReviewDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'lrd-h', 'data-lead-review': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_notebook_admin', { week: weekKey() }).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const done = r.data.filter(t => t.page && t.page.scores).length;
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'lrd-h' }, icon('flag'), h('span', { text: 'لقاء التقييم القيادي الأسبوعي' })), r.data.length ? chip(`قُيّم ${done} من ${r.data.length}`, done === r.data.length ? 'ok' : 'warn') : null),
          h('p', { class: 'a-lead', text: 'اقرأ صفحة كل قائد لهذا الأسبوع، ثم قيّم المعايير الأربعة (كل معيار من 25) واكتب ملاحظة قصيرة. يقرأ القائد التقييم والملاحظة في دفتره.' }),
          r.data.length ? h('ul', { class: 'a-tool-l a-apl-l' }, r.data.map(t => {
            const pg = t.page, nid = uid('f'), nt = h('input', { id: nid, type: 'text', maxLength: 300, value: (pg && pg.sup_note) || '', 'data-fk': 'lr-note-' + t.team_id, placeholder: 'توجيه وتقييم مختصر' });
            const sc = NB_CRIT.map((c, i) => { const id = uid('f'), inp = h('input', { id, type: 'number', min: 0, max: 25, step: 1, inputMode: 'numeric', value: pg && pg.scores ? pg.scores[i] : '', 'data-fk': `lr-c${i + 1}-${t.team_id}` }); return [c, inp, id]; });
            const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
            return h('li', { 'data-review-team': t.team_id, class: pg && pg.scores ? 'ok' : '' }, h('div', { class: 'a-mf-h' }, h('b', { text: `${t.team_name} · ${t.leader || ''}` }), chip(pg && pg.scores ? `${pg.total} من 100` : pg && pg.written ? 'كتب صفحته' : 'لم يكتب صفحته', pg && pg.scores ? 'ok' : pg && pg.written ? '' : 'warn')),
              pg && pg.written ? h('dl', { class: 'a-pact-d', 'data-review-page': '' }, NB_FIELDS.filter(f => pg[f[0]]).map(f => h('div', {}, h('dt', { text: f[1] }), h('dd', { text: pg[f[0]] })))) : null,
              h('div', { class: 'a-nb-sc' }, sc.map(([c, inp, id]) => fField(c + ' (من 25)', inp, id))), fField('ملاحظة المشرف', nt, nid), msg,
              h('div', { class: 'a-actions' }, btn(pg && pg.scores ? 'حدّث التقييم' : 'احفظ التقييم', 'check', 'btn-primary', () => {
                const v = sc.map(([, inp]) => (inp.value === '' ? NaN : Number(inp.value)));
                if (v.some(n => !Number.isInteger(n) || n < 0 || n > 25)) { msg.textContent = 'اكتب المعايير الأربعة، كل منها عدد من 0 إلى 25.'; msg.hidden = false; say(msg.textContent); sc[Math.max(0, v.findIndex(n => !Number.isInteger(n) || n < 0 || n > 25))][1].focus(); return; }
                YB.rpc('yb_notebook_review', { team_id: t.team_id, week: weekKey(), note: nt.value || null, c1: v[0], c2: v[1], c3: v[2], c4: v[3] }).then(x => { if (!x.ok) { msg.textContent = errMsg(x, MC_ERR); msg.hidden = false; say(msg.textContent); return; } say(`حُفظ تقييم ${t.team_name}: ${v[0] + v[1] + v[2] + v[3]} من 100.`); load('lr-save-' + t.team_id); });
              }, { 'data-fk': 'lr-save-' + t.team_id, 'aria-label': `احفظ تقييم قائد ${t.team_name}` })));
          })) : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }

  // «ابدأ من هنا»: the first steps for a member who has just joined; it retires when they are done, or when dismissed
  function startCard() {
    const el = h('section', { class: 'a-card a-start', 'aria-labelledby': 'start-h', 'data-start': '', hidden: true });
    function paint() {
      const st = mine.get(), wk = weekKey(), off = ((dashStore.get().s || {})[S.uid || '-']);
      const steps = [['انضممت إلى فريقك', true], ['اكتب وعد هذا الأسبوع: وعد واحد تقدر عليه', !!((st.pledges || {})[wk])], ['علّم أول آية حفظتها من سورة الصف', (st.hifz || []).length > 0], ['سجّل أول فعل طبّقته اليوم', Object.keys(st.deeds || {}).some(k => (st.deeds[k] || []).length)]];
      const left = steps.filter(x => !x[1]).length;
      if (off || !left) { el.hidden = true; return; }
      el.hidden = false;
      put(el, h('h3', { id: 'start-h' }, icon('route'), h('span', { text: 'ابدأ من هنا' })), h('p', { class: 'a-lead', text: `بقي ${left === 1 ? 'خطوة واحدة' : left === 2 ? 'خطوتان' : `${left} خطوات`} لتبدأ رحلتك. كلها في «رحلتي».` }),
        h('ol', { class: 'a-start-l' }, steps.map((x, i) => h('li', { class: x[1] ? 'done' : '', 'data-start-step': String(i + 1) }, h('span', { class: 'a-start-n', 'aria-hidden': 'true' }, x[1] ? icon('check') : String(i + 1)), h('span', { text: x[0] }), h('span', { class: 'a-sr', text: x[1] ? ' (تمّت)' : ' (لم تتم بعد)' })))),
        h('div', { class: 'a-actions' }, btn('افتح «رحلتي»', 'route', 'btn-primary', () => goSec('journey'), { 'data-fk': 'start-go' }),
          h('button', { type: 'button', class: 'a-link', 'data-fk': 'start-hide', text: 'أخفِ هذه البطاقة', onclick: () => { const d = dashStore.get(); d.s = d.s || {}; d.s[S.uid || '-'] = 1; dashStore.set(d); el.hidden = true; say('أُخفيت بطاقة البداية.'); try { document.dispatchEvent(new Event('yb-journey')); } catch (e) { /* old browser */ } } })));
    }
    paint();
    J.watch(el, paint);
    const onChange = () => { if (!el.isConnected) { document.removeEventListener('yb-journey', onChange); return; } setTimeout(paint, 0); };
    document.addEventListener('yb-journey', onChange);
    return el;
  }

  /* --- what the documents measure (migration 0020): attendance at the team's weekly meeting and at the leaders'
     meeting (method.txt m-kpis: 80 %; leaders.txt: 90 %), the parents' survey at the end (85 % satisfied), the impact
     report, and the judge's oath. Every card stays hidden on an older backend. */
  const IM_ERR = Object.assign({}, J_ERR, { team_not_approved: 'يُسجَّل الحضور بعد اعتماد الفريق.', survey_closed: 'الاستبيان مغلق الآن.', invalid_data: 'تحقق مما اخترته ثم حاول مرة أخرى.' });
  const pctOf = (n, of) => (Number(of) > 0 ? Math.round(Number(n) / Number(of) * 100) : 0);
  const lastWeekKey = () => localDay(new Date(dayOf(weekKey()).getTime() - 7 * 86400000 + 12 * 3600000));
  const weekTabs = (cur, fk, pick) => h('div', { class: 'a-deed-f', role: 'group', 'aria-label': 'الأسبوع' }, [[weekKey(), 'هذا الأسبوع', 'now'], [lastWeekKey(), 'الأسبوع الماضي', 'prev']].map(w =>
    h('button', { type: 'button', class: 'a-deed-c', 'aria-pressed': String(w[0] === cur), 'data-fk': `${fk}-${w[2]}`, onclick: () => pick(w[0], `${fk}-${w[2]}`) }, `${w[1]} · ${shortDay(dayOf(w[0]))}`)));
  // a sheet of names to tick. rows: [id, title, sub, checked]
  function tickSheet(rows, fk) {
    const boxes = rows.map(r => { const id = uid('f'); return [r, h('input', { type: 'checkbox', id, value: r[0], checked: !!r[3], 'data-fk': `${fk}-${r[0]}` }), id]; });
    const count = h('b', { 'data-tick-count': '' });
    const sync = () => { count.textContent = `${boxes.filter(b => b[1].checked).length} من ${boxes.length}`; };
    boxes.forEach(b => b[1].addEventListener('change', sync)); sync();
    const el = h('div', {}, h('ul', { class: 'a-att-l' }, boxes.map(([r, cb, id]) => h('li', {}, h('label', { class: 'a-check', for: id }, cb, h('span', {}, h('b', { text: r[1] }), r[2] ? h('small', { text: r[2] }) : null))))),
      h('p', { class: 'a-hint' }, h('span', { text: 'الحاضرون: ' }), count));
    return { el, picked: () => boxes.filter(b => b[1].checked).map(b => b[0][0]), all: on => { boxes.forEach(b => { b[1].checked = on; }); sync(); } };
  }
  // the leader: «حضور لقاء الأسبوع»
  function attendanceCard(teamId) {
    const el = h('section', { class: 'a-card a-adm a-att', 'aria-labelledby': 'att-h', 'data-attendance': '', hidden: true });
    let wk = weekKey();
    function load(focus) {
      YB.rpc('yb_attend_get', { team_id: teamId, week: wk }).then(r => {
        if (!r.ok || !r.data || !Array.isArray(r.data.members)) return;
        const d = r.data, rate = pctOf(d.present, d.expected), msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const sheet = tickSheet(d.members.map(m => [m.member_id, m.name, d.meetings ? `حضر ${m.came} من ${d.meetings}` : '', m.present]), 'att');
        const fail = t => { msg.textContent = t; msg.hidden = false; say(t); };
        el.hidden = false;
        el.rate = d.meetings ? { present: d.present, expected: d.expected, last: (d.history || [])[0] || null } : null;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'att-h' }, icon('user-check'), h('span', { text: 'حضور لقاء الأسبوع' })), d.meetings ? chip(`حضور الفريق ${rate}%`, rate >= 80 ? 'ok' : 'warn') : null),
          h('p', { class: 'a-lead', text: 'علّم من حضر لقاء فريقك ثم احفظ. المستهدف حضور 80% فأكثر من اللقاءات. يرى كل عضو عدد لقاءاته هو، ويرى وليّ الأمر حضور ابنه، وترى الإدارة نسبة الفريق فقط.' }),
          weekTabs(wk, 'att-w', (w, fk) => { wk = w; load(fk); }), sheet.el, msg,
          h('div', { class: 'a-actions' }, btn(d.saved ? 'حدّث الحضور' : 'احفظ الحضور', 'check', 'btn-primary', e => {
            const ids = sheet.picked(), b = e.currentTarget;
            if (!ids.length && !d.saved) return fail('علّم من حضر أولًا ثم احفظ.');
            b.disabled = true;
            YB.rpc('yb_attend_save', { team_id: teamId, week: wk, present_ids: ids }).then(x => {
              b.disabled = false;
              if (!x.ok) return fail(errMsg(x, IM_ERR));
              say(x.data && x.data.cleared ? 'حُذف تسجيل هذا الأسبوع: لم يُعقد لقاء.' : `حُفظ الحضور: ${ids.length} من ${d.members.length}.`);
              load('att-save');
            });
          }, { 'data-fk': 'att-save' }), btn('علّم الجميع', 'users', 'btn-ghost', () => sheet.all(true), { 'data-fk': 'att-all' })),
          d.meetings ? meter('حضور الفريق في اللقاءات المسجّلة', d.present, d.expected, 'att-team') : h('p', { class: 'a-hint', 'data-att-none': '', text: 'لم يُسجَّل أي لقاء بعد.' }),
          d.lead && d.lead.held ? meter('حضورك لقاء القادة مع مسؤولي المبادرة', d.lead.came, d.lead.held, 'att-lead') : null,
          (d.history || []).length > 1 ? h('details', { class: 'a-plg-past', 'data-att-past': '' }, h('summary', { 'data-fk': 'att-past', text: `اللقاءات المسجّلة (${d.history.length})` }),
            h('ol', {}, d.history.map(x => h('li', {}, h('small', { text: 'أسبوع ' + arDate(x.week) }), h('span', { text: `حضر ${x.present} من ${x.expected}` }))))) : null);
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the member's own count, and a parent's children
  function attendMineCard() {
    const el = h('section', { class: 'a-card a-attm', 'aria-labelledby': 'attm-h', 'data-attend-mine': '', hidden: true });
    YB.rpc('yb_attend_mine', {}).then(r => {
      if (!r.ok || !r.data) return;
      const rows = [];
      if (r.data.me && r.data.me.held) rows.push(meter('حضرتَ من لقاءات فريقك', r.data.me.came, r.data.me.held, 'attm-me'));
      (r.data.children || []).filter(c => c.held).forEach(c => rows.push(meter(`حضور ${c.name}`, c.came, c.held, 'attm-' + c.member_id)));
      if (!rows.length) return;
      el.hidden = false;
      put(el, h('h3', { id: 'attm-h' }, icon('user-check'), h('span', { text: 'حضور لقاءات الفريق' })),
        h('p', { class: 'a-lead', text: 'يسجّله قائد الفريق بعد كل لقاء أسبوعي. المستهدف حضور 80% فأكثر من اللقاءات.' }), rows);
      FX.reveal(el);
    });
    return el;
  }
  // the member's home: «أسبوعي في سطور» (the promise, the days of practice, the ayahs, the meetings), once the first steps are done
  function myWeekCard(hide) {
    const el = h('section', { class: 'a-card a-myw', 'aria-labelledby': 'myw-h', 'data-my-week': '', hidden: true });
    let att = null;
    function paint() {
      if (hide && hide()) { el.hidden = true; return; }
      const loc = mine.get(), wk = weekKey(), pl = (loc.pledges || {})[wk] || null, sat = dayOf(wk).getTime();
      let days = 0;
      for (let i = 0; i < 7; i++) if (((loc.deeds || {})[localDay(new Date(sat + i * 86400000 + 12 * 3600000))] || []).length) days++;
      const n = (loc.hifz || []).length;
      const rows = [['pledge', 'hand-heart', 'وعد الأسبوع', pl ? (pl.done ? 'وفّيت بوعدك. بارك الله فيك.' : 'كتبته، وبقي الوفاء به.') : 'لم تكتبه بعد.', pl ? (pl.done ? 'ok' : '') : 'warn'],
        ['deeds', 'check', 'أيام طبّقت فيها', `${days} من 7 هذا الأسبوع`, days >= 4 ? 'ok' : ''],
        ['hifz', 'star', 'آيات علّمتها من سورة الصف', String(n), n ? 'ok' : ''],
        att ? ['attend', 'user-check', 'لقاءات الفريق', `حضرت ${att.came} من ${att.held}`, pctOf(att.came, att.held) >= 80 ? 'ok' : ''] : null].filter(Boolean);
      el.hidden = false;
      put(el, h('h3', { id: 'myw-h' }, icon('route'), h('span', { text: 'أسبوعي في سطور' })),
        h('ul', { class: 'a-myw-l' }, rows.map(x => h('li', { 'data-myw': x[0], class: x[4] }, h('span', { class: 'a-myw-i', 'aria-hidden': 'true' }, icon(x[1])), h('div', {}, h('b', { text: x[2] }), h('small', { text: x[3] }))))),
        h('div', { class: 'a-actions' }, btn(pl ? 'افتح «رحلتي»' : 'اكتب وعد الأسبوع', 'route', pl ? 'btn-ghost' : 'btn-primary', () => goSec('journey'), { 'data-fk': 'myw-go' })));
    }
    paint();
    J.watch(el, paint);
    const onChange = () => { if (!el.isConnected) { document.removeEventListener('yb-journey', onChange); return; } setTimeout(paint, 0); };
    document.addEventListener('yb-journey', onChange);
    YB.rpc('yb_attend_mine', {}).then(r => { if (r.ok && r.data && r.data.me && r.data.me.held) { att = r.data.me; paint(); } });
    return el;
  }
  // the leader: «رسالة الأسبوع للفريق», ready to paste in the team's group. Counts only; the leader may edit before copying.
  function teamMessageCard(o) {
    const out = h('textarea', { class: 'a-sum-t', rows: 8, 'aria-label': 'رسالة الأسبوع للفريق', 'data-team-msg': '' });
    const msg = h('small', { class: 'a-hint', role: 'status' });
    const build = () => Promise.all([YB.rpc('yb_theme_get', { week: weekKey() }), eventsOnce(), YB.rpc('yb_tasks_mine', { team_id: o.teamId })]).then(([th, evs, tk]) => {
      const now = Date.now(), f = o.follow(), a = o.att();
      const next = (evs || []).filter(e => !offEv(e) && new Date(e.starts_at).getTime() > now && ((e.team_ids || []).includes(o.teamId) || !(e.team_ids || []).length)).slice(0, 2);
      const lines = [`${teamWord(o.team())} — أسبوع ${arDate(weekKey())}`];
      if (th.ok && th.data && th.data.title) lines.push(`قيمة هذا الأسبوع: ${th.data.title}${th.data.body ? ' — ' + th.data.body : ''}`);
      next.forEach((e, i) => lines.push(`${i ? 'ثم' : 'موعدنا القادم'}: ${e.title} · ${fmtWhen(e.starts_at)}${e.place ? ' · ' + e.place : ''}`));
      if (f && f.members) lines.push(f.pledged < f.members ? `وعد الأسبوع: كتبه ${f.pledged} من ${f.members}. من لم يكتب وعده فليكتبه اليوم في «رحلتي».` : 'وعد الأسبوع: كتبه الجميع. بقي الوفاء به.');
      if (a && a.last) lines.push(`حضور لقائنا الأخير: ${a.last.present} من ${a.last.expected}. نلتقي كلنا في اللقاء القادم.`);
      if (tk.ok && Array.isArray(tk.data)) tk.data.filter(t => !t.done).slice(0, 3).forEach(t => lines.push(`مطلوب من فريقنا: ${t.title}${t.due ? ' (قبل ' + arDate(t.due) + ')' : ''}`));
      lines.push('ادخلوا حساباتكم في موقع ينابيع وسجّلوا حفظكم وتطبيقكم.');
      out.value = lines.join('\n');
    });
    const el = h('section', { class: 'a-card a-sum', 'aria-labelledby': 'tm-h', 'data-team-message': '' }, h('h3', { id: 'tm-h' }, icon('message'), h('span', { text: 'رسالة الأسبوع للفريق' })),
      h('p', { class: 'a-lead', text: 'رسالة لمجموعة الفريق: قيمة الأسبوع، والموعد القادم، وما بقي. أعداد فقط بلا أسماء. عدّلها ثم انسخها.' }), out,
      h('div', { class: 'a-actions' }, btn('حدّث الرسالة', 'repeat', 'btn-ghost', () => build().then(() => { msg.textContent = 'حُدّثت الرسالة.'; say(msg.textContent); }), { 'data-fk': 'tm-build' }),
        btn('انسخ', 'check', 'btn-primary', async () => { msg.textContent = (await copyText(out.value)) ? 'نُسخت الرسالة.' : 'تعذّر النسخ. حدّد النص وانسخه يدويًا.'; say(msg.textContent); }, { 'data-fk': 'tm-copy' })), msg);
    el.start = build;
    build();
    return el;
  }
  // the parent: «استبيان أولياء الأمور», when the admin opens it
  const SV_Q = [['q1', 'لاحظتُ تحسّنًا في سلوك ابني وقيمه منذ بدء المسابقة.'], ['q2', 'صار ابني أكثر انضباطًا وتعاونًا مع من حوله.'], ['q3', 'أنا راضٍ عن المسابقة بوجه عام.']];
  const SV_SCALE = ['لا أوافق أبدًا', 'لا أوافق', 'محايد', 'أوافق', 'أوافق تمامًا'];
  function surveyCard() {
    const el = h('section', { class: 'a-card a-adm a-sv', 'aria-labelledby': 'sv-h', 'data-survey': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_survey_mine', {}).then(r => {
        if (!r.ok || !r.data || !r.data.eligible || (!r.data.open && !r.data.answer)) { el.hidden = true; return; }
        const d = r.data, a = d.answer || {}, name = uid('sv'), msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const qs = SV_Q.map(q => {
          const ins = SV_SCALE.map((s, i) => { const id = uid('f'); return [h('input', { type: 'radio', id, name: name + q[0], value: i + 1, checked: a[q[0]] === i + 1, disabled: !d.open, 'data-fk': `sv-${q[0]}-${i + 1}` }), id, s]; });
          return [q, ins, h('fieldset', { class: 'a-sv-q', 'data-sv-q': q[0] }, h('legend', { text: q[1] }), h('div', { class: 'a-sv-s' }, ins.map(([inp, id, s]) => h('label', { class: 'a-check', for: id }, inp, h('span', { text: s }))))) ];
        });
        const nid = uid('f'), note = h('textarea', { id: nid, rows: 2, maxLength: 300, disabled: !d.open, 'data-fk': 'sv-note', placeholder: 'اختياري: ما الذي تغيّر؟ وما الذي نحسّنه؟' });
        note.value = a.note || '';
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'sv-h' }, icon('message'), h('span', { text: 'استبيان أولياء الأمور' })), chip(d.answer ? 'وصل رأيك' : 'بانتظار رأيك', d.answer ? 'ok' : 'warn')),
          h('p', { class: 'a-lead', text: 'ثلاثة أسئلة قصيرة عن أثر المسابقة على ابنك. تقرأ الإدارة النتائج مجموعةً، ولا يظهر اسمك بجانب إجابتك.' }),
          qs.map(x => x[2]), fField('كلمة تضيفها', note, nid), msg,
          d.open ? h('div', { class: 'a-actions' }, btn(d.answer ? 'حدّث رأيي' : 'أرسل رأيي', 'send', 'btn-primary', e => {
            const b = e.currentTarget, v = qs.map(x => { const on = x[1].find(i => i[0].checked); return on ? Number(on[0].value) : null; }), miss = v.findIndex(n => !n);
            if (miss >= 0) { msg.textContent = 'أجب عن الأسئلة الثلاثة أولًا.'; msg.hidden = false; say(msg.textContent); qs[miss][1][0][0].focus(); return; }
            b.disabled = true;
            YB.rpc('yb_survey_save', { q1: v[0], q2: v[1], q3: v[2], note: note.value || null }).then(x => {
              b.disabled = false;
              if (!x.ok) { msg.textContent = errMsg(x, IM_ERR); msg.hidden = false; say(msg.textContent); return; }
              say('وصل رأيك. جزاك الله خيرًا.'); load('sv-send');
            });
          }, { 'data-fk': 'sv-send' })) : h('p', { class: 'a-hint', 'data-sv-closed': '', text: 'أُغلق الاستبيان. شكرًا لمشاركتك.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the admin, «الأثر»: the leaders' weekly meeting
  function leadMeetDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-att', 'aria-labelledby': 'lm-h', 'data-lead-meet': '', hidden: true });
    let wk = weekKey();
    function load(focus) {
      YB.rpc('yb_lead_meet_get', { week: wk }).then(r => {
        if (!r.ok || !r.data || !Array.isArray(r.data.teams)) return;
        const d = r.data, msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const sheet = tickSheet(d.teams.map(t => [t.team_id, t.leader || '—', `${t.team_name}${t.held ? ` · حضر ${t.came} من ${t.held}` : ''}`, t.present]), 'lm');
        const fail = t => { msg.textContent = t; msg.hidden = false; say(t); };
        el.hidden = false;
        put(el, h('h3', { id: 'lm-h' }, icon('flag'), h('span', { text: 'حضور لقاء القادة الأسبوعي' })),
          h('p', { class: 'a-lead', text: 'تنص اللائحة على لقاء حضوري أسبوعي يجمع قادة الفرق بمسؤولي المبادرة، والمستهدف للقائد حضور 90%. علّم القادة الذين حضروا ثم احفظ. يرى كل قائد عدد لقاءاته.' }),
          weekTabs(wk, 'lm-w', (w, fk) => { wk = w; load(fk); }),
          d.teams.length ? sheet.el : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد.' }), msg,
          d.teams.length ? h('div', { class: 'a-actions' }, btn(d.saved ? 'حدّث الحضور' : 'احفظ الحضور', 'check', 'btn-primary', e => {
            const ids = sheet.picked(), b = e.currentTarget;
            if (!ids.length && !d.saved) return fail('علّم من حضر أولًا ثم احفظ.');
            b.disabled = true;
            YB.rpc('yb_lead_meet_save', { week: wk, team_ids: ids }).then(x => {
              b.disabled = false;
              if (!x.ok) return fail(errMsg(x, IM_ERR));
              say(x.data && x.data.cleared ? 'حُذف تسجيل هذا الأسبوع: لم يُعقد لقاء القادة.' : `حُفظ حضور القادة: ${ids.length} من ${d.teams.length}.`);
              load('lm-save');
            });
          }, { 'data-fk': 'lm-save' }), btn('علّم الجميع', 'users', 'btn-ghost', () => sheet.all(true), { 'data-fk': 'lm-all' })) : null);
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // every approved team's attendance: the members at the weekly meeting, the leader at the leaders' meeting, the team at its matches
  function attendBoardCard() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'ab-h', 'data-attend-board': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_attend_board', {}).then(r => {
        if (!r.ok || !r.data || !Array.isArray(r.data.teams)) return;
        const ts = r.data.teams, sum = k => ts.reduce((n, t) => n + (Number(t[k]) || 0), 0), rate = pctOf(sum('present'), sum('expected'));
        const fresh = [weekKey(), lastWeekKey()], quiet = ts.filter(t => !fresh.includes(t.last_week));
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'ab-h' }, icon('chart'), h('span', { text: 'حضور الفرق' })), sum('expected') ? chip(`الحضور العام ${rate}%`, rate >= 80 ? 'ok' : 'warn') : chip('لا لقاءات مسجّلة', 'muted')),
          h('p', { class: 'a-lead', text: 'يسجّل كل قائد حضور لقاء فريقه. المستهدف 80% فأكثر من اللقاءات. تظهر هنا النسب فقط، بلا أسماء الأعضاء.' }),
          ts.length ? h('ul', { class: 'a-tool-l a-apl-l' }, ts.map(t => h('li', { 'data-att-team': t.team_id, class: t.meetings && pctOf(t.present, t.expected) >= 80 ? 'ok' : '' }, h('div', { class: 'a-mf-h' }, h('b', { text: t.team_name }),
            t.meetings ? chip(`${pctOf(t.present, t.expected)}%`, pctOf(t.present, t.expected) >= 80 ? 'ok' : 'warn') : chip('لم يسجّل', 'muted')),
            t.meetings ? meter(`حضور الأعضاء في ${t.meetings === 1 ? 'لقاء واحد' : t.meetings === 2 ? 'لقاءين' : t.meetings + ' لقاءات'}`, t.present, t.expected, 'ab-' + t.team_id) : null,
            h('small', { class: 'a-hint', text: [t.last_week ? 'آخر لقاء مسجّل: أسبوع ' + arDate(t.last_week) : 'لم يسجّل قائد الفريق أي لقاء', t.lead_held ? `القائد حضر ${t.lead_came} من ${t.lead_held} في لقاء القادة` : null,
              t.match_marked ? `الفريق حضر ${t.match_present} من ${t.match_marked} من مواعيده` : null].filter(Boolean).join(' · ') })))) : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد.' }),
          quiet.length && ts.length ? h('p', { class: 'a-hint', 'data-att-quiet': '', text: `لم تسجّل حضورًا منذ أسبوعين (${quiet.length}): ${quiet.map(t => t.team_name).join('، ')}` }) : null,
          h('div', { class: 'a-actions' }, btn('حدّث', 'repeat', 'btn-ghost', () => load('ab-refresh'), { 'data-fk': 'ab-refresh' })));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the parents' survey: open it, close it, read the numbers and the lines (never who wrote them)
  function surveyDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'svd-h', 'data-survey-desk': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_survey_board', {}).then(r => {
        if (!r.ok || !r.data) return;
        const d = r.data, msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'svd-h' }, icon('message'), h('span', { text: 'استبيان أولياء الأمور' })), chip(d.open ? 'مفتوح' : 'مغلق', d.open ? 'ok' : 'muted')),
          h('p', { class: 'a-lead', text: 'ثلاثة أسئلة من 1 إلى 5 يجيب عنها وليّ الأمر المرتبط بابنه. المستهدف: رضا 85% فأكثر، واستجابة 80% فأكثر. افتحه في نهاية المسابقة؛ يصل إشعار لكل وليّ أمر عند فتحه.' }),
          meter('أجابوا من أولياء الأمور المرتبطين', d.answers, d.parents, 'svd-answers'),
          d.answers ? meter('راضون (4 أو 5 في السؤال الأخير)', d.satisfied, d.answers, 'svd-sat') : null,
          d.avg ? h('ul', { class: 'a-tool-l', 'data-svd-avg': '' }, SV_Q.map((q, i) => h('li', {}, h('span', { text: q[1] }), h('b', { text: `${d.avg[i]} من 5` })))) : null,
          (d.notes || []).length ? h('details', { class: 'a-plg-past', 'data-svd-notes': '' }, h('summary', { 'data-fk': 'svd-notes', text: `ما كتبه أولياء الأمور (${d.notes.length})، بلا أسماء` }), h('ol', {}, d.notes.map(n => h('li', {}, h('span', { text: n }))))) : null, msg,
          h('div', { class: 'a-actions' }, btn(d.open ? 'أغلق الاستبيان' : 'افتح الاستبيان وأبلغ أولياء الأمور', d.open ? 'lock' : 'megaphone', d.open ? 'btn-ghost' : 'btn-primary', e => {
            const b = e.currentTarget; b.disabled = true;
            YB.rpc('yb_survey_open', { open: !d.open }).then(x => { b.disabled = false; if (!x.ok) { msg.textContent = errMsg(x, IM_ERR); msg.hidden = false; say(msg.textContent); return; } say(d.open ? 'أُغلق الاستبيان. تبقى الإجابات محفوظة.' : 'فُتح الاستبيان، ووصل إشعار لأولياء الأمور.'); load('svd-toggle'); });
          }, { 'data-fk': 'svd-toggle' })));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // feedback rounds (0032): after each stage the admin asks everybody, or one role, for stars and two short lines
  const FB_AUD = { all: 'الجميع', parent: 'أولياء الأمور', leader: 'القادة', member: 'الأعضاء' };
  const FB_STARS = ['ضعيف', 'مقبول', 'جيد', 'جيد جدًا', 'ممتاز'];
  const FB_ERR = { too_many_open: 'يوجد 3 جولات مفتوحة. أغلق واحدة أولًا.', round_closed: 'أُغلقت هذه الجولة.', not_found: 'لم تعد هذه الجولة متاحة. حدّث الصفحة.',
    invalid_data: 'اختر عدد النجوم، واكتب عنوانًا من 3 أحرف على الأقل.' };
  // everybody: the open rounds for my role
  function feedbackCard() {
    const el = h('section', { class: 'a-card a-fb', 'aria-labelledby': 'fb-h', 'data-feedback': '', hidden: true });
    function round(f) {
      const a = f.answer || {}, name = uid('fb'), msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const stars = FB_STARS.map((s, i) => { const id = uid('f'); return [h('input', { type: 'radio', id, name, value: i + 1, checked: a.rating === i + 1, 'data-fk': `fb-${f.id}-${i + 1}` }), id, s]; });
      const gid = uid('f'), bid = uid('f');
      const good = h('textarea', { id: gid, rows: 2, maxLength: 400, 'data-fk': 'fb-good-' + f.id, placeholder: 'اختياري' });
      const better = h('textarea', { id: bid, rows: 2, maxLength: 400, 'data-fk': 'fb-better-' + f.id, placeholder: 'اختياري' });
      good.value = a.good || ''; better.value = a.better || '';
      return h('div', { class: 'a-fb-r', 'data-fb-round': f.id },
        h('div', { class: 'a-bdgs-top' }, h('b', { text: f.title }), chip(f.answer ? 'وصل رأيك' : 'بانتظار رأيك', f.answer ? 'ok' : 'warn')),
        h('fieldset', { class: 'a-sv-q a-fb-stars' }, h('legend', { text: 'كيف كانت هذه المرحلة؟' }),
          h('div', { class: 'a-sv-s' }, stars.map(([inp, id, s], i) => h('label', { class: 'a-check', for: id }, inp, h('span', { text: `${'★'.repeat(i + 1)} ${s}` }))))),
        fField('ما الذي أعجبك؟', good, gid), fField('ما الذي نحسّنه؟', better, bid), msg,
        h('div', { class: 'a-actions' }, btn(f.answer ? 'حدّث رأيي' : 'أرسل رأيي', 'send', 'btn-primary', e => {
          const on = stars.find(s => s[0].checked), b = e.currentTarget;
          if (!on) { msg.textContent = 'اختر عدد النجوم أولًا.'; msg.hidden = false; say(msg.textContent); stars[0][0].focus(); return; }
          b.disabled = true;
          YB.rpc('yb_feedback_save', { round_id: f.id, rating: Number(on[0].value), good: good.value || null, better: better.value || null }).then(x => {
            b.disabled = false;
            if (!x.ok) { if (sessionLost(x)) return; msg.textContent = errMsg(x, FB_ERR); msg.hidden = false; say(msg.textContent); return; }
            say('وصل رأيك. شكرًا لك.'); load('fb-send-' + f.id);
          });
        }, { 'data-fk': 'fb-send-' + f.id })));
    }
    function load(focus) {
      YB.rpc('yb_feedback_mine', {}).then(r => {
        const list = r && r.ok && Array.isArray(r.data) ? r.data : [];
        if (!list.length) { el.hidden = true; put(el); return; }
        el.hidden = false;
        put(el, h('h3', { id: 'fb-h' }, icon('message'), h('span', { text: 'رأيك يهمّنا' })),
          h('p', { class: 'a-lead', text: 'سؤال سريع بعد كل مرحلة. تقرأ الإدارة الإجابات مجموعةً، ولا يظهر اسمك بجانب رأيك. يمكنك تعديل رأيك ما دامت الجولة مفتوحة.' }),
          list.map(round));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the admin: open a round, read the numbers and the comments (never who wrote them), close it
  function feedbackDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-fbd', 'aria-labelledby': 'fbd-h', 'data-feedback-desk': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_feedback_board', {}).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const rounds = r.data, open = rounds.filter(f => f.open).length, msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const fail = t => { msg.textContent = t; msg.hidden = false; say(t); };
        const tid = uid('f'), aid = uid('f');
        const title = h('input', { id: tid, class: 'a-input', maxLength: 80, 'data-fk': 'fbd-title', placeholder: 'مثل: بعد مباريات المجموعات' });
        const aud = h('select', { id: aid, class: 'a-select', 'data-fk': 'fbd-aud' }, Object.keys(FB_AUD).map(k => h('option', { value: k, text: FB_AUD[k] })));
        const pct = f => (Number(f.eligible) ? Math.round(Number(f.answers) * 100 / Number(f.eligible)) : 0);
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'fbd-h' }, icon('message'), h('span', { text: 'جولات الرأي' })), chip(open ? `${open} مفتوحة` : 'لا جولة مفتوحة', open ? 'ok' : 'muted')),
          h('p', { class: 'a-lead', text: 'بعد كل مرحلة اسأل المشاركين: نجوم من 1 إلى 5، وما أعجبهم، وما نحسّنه. يصل إشعار لمن تسألهم. ترى النتائج بلا أسماء، وتقارن الجولات ببعضها.' }),
          h('form', { class: 'a-form a-fbd-f', 'aria-label': 'جولة رأي جديدة', onsubmit: e => {
            e.preventDefault();
            const t = title.value.replace(/\s+/g, ' ').trim();
            if (t.length < 3) { fail('اكتب عنوان الجولة (3 أحرف على الأقل).'); title.focus(); return; }
            const b = e.currentTarget.querySelector('button[type=submit]'); if (b) b.disabled = true;
            YB.rpc('yb_feedback_open', { title: t, audience: aud.value }).then(x => {
              if (b) b.disabled = false;
              if (!x.ok) { if (!sessionLost(x)) fail(errMsg(x, FB_ERR)); return; }
              say(`فُتحت الجولة، ووصل إشعار إلى ${FB_AUD[aud.value]}.`); load('fbd-title');
            });
          } }, fField('عنوان الجولة', title, tid), fField('لمن؟', aud, aid), submitBtn('افتح الجولة وأبلغهم', 'megaphone')), msg,
          rounds.length ? h('ul', { class: 'a-tool-l a-fbd-l' }, rounds.map(f => h('li', { 'data-fbd-round': f.id, class: f.open ? 'ok' : '' },
            h('div', { class: 'a-mf-h' }, h('b', { text: f.title }), chip(FB_AUD[f.audience] || f.audience, 'muted'), chip(f.open ? 'مفتوحة' : 'مغلقة', f.open ? 'ok' : 'muted'),
              f.avg != null ? chip(`${f.avg} من 5`, Number(f.avg) >= 4 ? 'ok' : Number(f.avg) >= 3 ? 'warn' : 'bad') : null),
            meter('أجابوا', Number(f.answers), Number(f.eligible), 'fbd-ans-' + f.id),
            Number(f.answers) ? h('ul', { class: 'a-fbd-sp', 'aria-label': 'توزيع النجوم' }, (f.spread || []).map((n, i) => h('li', {},
              h('span', { text: '★'.repeat(i + 1) }), h('i', { style: `--w:${Number(f.answers) ? Math.round(Number(n) * 100 / Number(f.answers)) : 0}%`, 'aria-hidden': 'true' }), h('b', { text: String(n) })))) : null,
            (f.good || []).length ? h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': 'fbd-good-' + f.id, text: `ما أعجبهم (${f.good.length})` }), h('ol', {}, f.good.map(t => h('li', {}, h('span', { text: t }))))) : null,
            (f.better || []).length ? h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': 'fbd-better-' + f.id, text: `ما نحسّنه (${f.better.length})` }), h('ol', {}, f.better.map(t => h('li', {}, h('span', { text: t }))))) : null,
            h('small', { class: 'a-hint', text: `فُتحت ${arDate(String(f.opened_at).slice(0, 10))}${f.closed_at ? ' · أُغلقت ' + arDate(String(f.closed_at).slice(0, 10)) : ''} · نسبة الاستجابة ${pct(f)}%` }),
            h('div', { class: 'a-actions' }, btn(f.open ? 'أغلق الجولة' : 'أعد فتحها', f.open ? 'lock' : 'repeat', 'btn-ghost', e => {
              const b = e.currentTarget; b.disabled = true;
              YB.rpc('yb_feedback_close', { id: f.id, close: !!f.open }).then(x => {
                b.disabled = false;
                if (!x.ok) { if (!sessionLost(x)) fail(errMsg(x, FB_ERR)); return; }
                say(f.open ? 'أُغلقت الجولة. تبقى الإجابات محفوظة.' : 'أُعيد فتح الجولة.'); load('fbd-close-' + f.id);
              });
            }, { 'data-fk': 'fbd-close-' + f.id }))))) : h('p', { class: 'a-empty', text: 'لا جولات بعد. افتح أول جولة بعد انتهاء مرحلة.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // seasons (0033): the seven programmes of the platform; the admin closes a season, clears its files, starts the next
  const PROG = { quran: 'القرآن الكريم وبناء القيم', scouts: 'الكشافة والخدمة العامة', sports: 'الفرق الرياضية', science: 'العلوم والتكنولوجيا',
    green: 'الصحة والبيئة', media: 'الوعي والإعلام', care: 'التكافل والمساعدات' };
  const SEASON_ERR = { confirm_mismatch: 'الرمز الذي كتبته لا يطابق رمز الموسم.', no_season: 'لا يوجد موسم جارٍ.', season_open: 'أرشف الموسم الجاري أولًا.',
    duplicate: 'هذا الرمز مستعمل لموسم سابق. اختر رمزًا آخر.', export_first: 'نزّل نسخة Excel من «تصدير» أولًا، ثم علّم المربع.',
    files_left: 'ما زالت هناك ملفات من الموسم السابق. احذفها أولًا (الخطوة 1).', invalid_data: 'تحقق من الرمز (حروف إنجليزية صغيرة وأرقام وشرطة) والعنوان والتاريخين.' };
  const ROLE_SEASON = { leader: 'قائد فريق', member: 'عضو', parent: 'ولي أمر' };
  // the admin, «الختام»: the season card
  function seasonDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-season', 'aria-labelledby': 'sd-h', 'data-season-desk': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_season_admin', {}).then(r => {
        if (!r.ok || !r.data) return;
        const d = r.data, cur = d.current, msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const fail = (x, at) => { if (x && sessionLost(x)) return; msg.textContent = errMsg(x, SEASON_ERR); msg.hidden = false; say(msg.textContent); if (at) at.focus(); };
        const dates = s => [s.starts_on ? arDate(s.starts_on) : null, s.ends_on ? arDate(s.ends_on) : null].filter(Boolean).join(' – ');
        const head = h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'sd-h' }, icon('calendar'), h('span', { text: 'المواسم' })),
          chip(cur ? 'موسم جارٍ' : 'بين موسمين', cur ? 'ok' : 'warn'));
        el.hidden = false;
        if (cur) {
          const cid = uid('f'), code = h('input', { id: cid, class: 'a-input', dir: 'ltr', autocomplete: 'off', 'data-fk': 'sd-confirm', placeholder: cur.code });
          // the season's details
          const tid = uid('f'), pid = uid('f'), s1id = uid('f'), s2id = uid('f');
          const title = h('input', { id: tid, class: 'a-input', maxLength: 100, value: cur.title, 'data-fk': 'sd-title' });
          const prog = h('select', { id: pid, class: 'a-select', 'data-fk': 'sd-prog' }, Object.keys(PROG).map(k => h('option', { value: k, selected: cur.programme === k, text: PROG[k] })));
          const s1 = h('input', { id: s1id, type: 'date', class: 'a-input', value: cur.starts_on || '', 'data-fk': 'sd-s1' });
          const s2 = h('input', { id: s2id, type: 'date', class: 'a-input', value: cur.ends_on || '', 'data-fk': 'sd-s2' });
          put(el, head,
            h('p', { class: 'a-lead', text: `«${cur.title}» · ${PROG[cur.programme] || ''}${dates(cur) ? ' · ' + dates(cur) : ''}. رمز الموسم: ${cur.code}` }),
            h('ul', { class: 'a-tool-l', 'data-sd-numbers': '' },
              h('li', {}, h('span', { text: 'الفرق المعتمدة' }), h('b', { text: String(d.approved) })),
              h('li', {}, h('span', { text: 'المشاركون' }), h('b', { text: String(d.participants) })),
              h('li', {}, h('span', { text: 'حسابات سيُحفظ لها سجلّ الموسم' }), h('b', { text: String(d.accounts) })),
              h('li', {}, h('span', { text: 'ملفات الموسم (صور المشاريع والأخبار والشعارات والألبومات)' }), h('b', { text: String(d.files) }))),
            h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': 'sd-edit-open', text: 'تعديل بيانات الموسم' }),
              h('form', { class: 'a-form', 'aria-label': 'تعديل بيانات الموسم', onsubmit: e => {
                e.preventDefault();
                YB.rpc('yb_season_edit', { p: { title: title.value, programme: prog.value, starts_on: s1.value || null, ends_on: s2.value || null } }).then(x => {
                  if (!x.ok) return fail(x, title);
                  say('حُفظت بيانات الموسم.'); load('sd-edit-open');
                });
              } }, fField('عنوان الموسم', title, tid), fField('المجال', prog, pid), fField('يبدأ', s1, s1id), fField('ينتهي', s2, s2id), submitBtn('احفظ', 'check'))),
            h('details', { class: 'a-plg-past a-sd-close' }, h('summary', { 'data-fk': 'sd-close-open', text: 'أرشفة الموسم في نهايته' }),
              h('p', { class: 'a-lead', text: 'بعد الحفل وإعلان النتائج: يُحفظ أرشيف عام للموسم (أسماء الفرق والترتيب والتكريمات لكل فريق والأرقام الإجمالية، بلا أسماء الأطفال)، ويُحفظ لكل حساب شارك سطر في «مواسمي». بيانات الموسم تبقى كما هي حتى تبدأ الموسم القادم.' }),
              d.published ? null : h('p', { class: 'a-hint', 'data-sd-unpublished': '', text: 'لم تُنشر النتائج النهائية بعد: لن يُحفظ ترتيب الفرق في الأرشيف. انشرها من «التحكيم» أولًا إن أردت حفظه.' }),
              fField(`للتأكيد اكتب رمز الموسم: ${cur.code}`, code, cid), msg,
              h('div', { class: 'a-actions' }, btn('أرشف الموسم', 'lock', 'btn-primary', e => {
                if (code.value.trim() !== cur.code) return fail({ error: 'confirm_mismatch' }, code);
                const b = e.currentTarget; b.disabled = true;
                YB.rpc('yb_season_close', { confirm: code.value.trim() }).then(x => {
                  b.disabled = false;
                  if (!x.ok) return fail(x, code);
                  say(`أُرشف الموسم، وحُفظ سجلّ ${x.data && x.data.history != null ? x.data.history : ''} حساب.`); load('sd-files');
                });
              }, { 'data-fk': 'sd-close' }))));
        } else {
          // between seasons: step 1 the files, step 2 the next season
          const last = d.last, files = Number(d.files) || 0, prog = uid('f');
          const fd = { code: uid('f'), title: uid('f'), s1: uid('f'), s2: uid('f'), conf: uid('f'), exp: uid('f') };
          const code = h('input', { id: fd.code, class: 'a-input', dir: 'ltr', autocomplete: 'off', maxLength: 31, placeholder: 'q2027-jumua', 'data-fk': 'sd-new-code' });
          const title = h('input', { id: fd.title, class: 'a-input', maxLength: 100, placeholder: 'المسابقة الثانية: سورة …', 'data-fk': 'sd-new-title' });
          const pr = h('select', { id: prog, class: 'a-select', 'data-fk': 'sd-new-prog' }, Object.keys(PROG).map(k => h('option', { value: k, text: PROG[k] })));
          const s1 = h('input', { id: fd.s1, type: 'date', class: 'a-input', 'data-fk': 'sd-new-s1' }), s2 = h('input', { id: fd.s2, type: 'date', class: 'a-input', 'data-fk': 'sd-new-s2' });
          const conf = h('input', { id: fd.conf, class: 'a-input', dir: 'ltr', autocomplete: 'off', 'data-fk': 'sd-new-confirm' });
          const exp = h('input', { type: 'checkbox', id: fd.exp, 'data-fk': 'sd-new-exported' });
          put(el, head,
            last ? h('p', { class: 'a-lead', text: `آخر موسم: «${last.title}»، أُرشف ${arDate(String(last.closed_at).slice(0, 10))}. تبقى بياناته ظاهرة حتى تبدأ الموسم القادم.` }) : null,
            h('h4', { text: '1. احذف ملفات الموسم' }),
            h('p', { class: 'a-hint', 'data-sd-files': String(files), text: files ? `${files} ملفًا: صور المشاريع والأخبار وشعارات الفرق والألبومات. صور الحسابات الشخصية والمكتبة والإعلانات لا تُحذف.` : 'لا ملفات من الموسم السابق.' }),
            files ? h('div', { class: 'a-actions' }, btn('احذف ملفات الموسم', 'trash', 'btn-ghost', e => {
              const b = e.currentTarget; b.disabled = true;
              YB.rpc('yb_season_files', {}).then(async x => {
                if (!x.ok || !Array.isArray(x.data)) { b.disabled = false; return fail(x); }
                const by = {};
                x.data.forEach(f => { (by[f.bucket] = by[f.bucket] || []).push(f.path); });
                for (const bk of Object.keys(by)) {
                  for (let i = 0; i < by[bk].length; i += 100) {
                    const y = await YB.removeFiles(bk, by[bk].slice(i, i + 100));
                    if (!y || !y.ok) { b.disabled = false; return fail(y); }
                  }
                }
                say('حُذفت ملفات الموسم.'); load('sd-new-code');
              });
            }, { 'data-fk': 'sd-purge' })) : null,
            h('h4', { text: '2. ابدأ الموسم القادم' }),
            h('p', { class: 'a-hint', text: 'يُمسح من الموسم السابق: الفرق وأعضاؤها والنتائج والمواعيد والحفظ والأخبار وغرف الفرق وغرفة القادة والتحكيم. تبقى: الحسابات والإعدادات والأماكن والمكتبة والإعلانات وجولات الرأي وسجلّ «مواسمي» والأرشيف.' }),
            h('form', { class: 'a-form a-sd-new', 'aria-label': 'موسم جديد', onsubmit: e => {
              e.preventDefault();
              const c = code.value.trim().toLowerCase();
              if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(c)) return fail({ error: 'invalid_data' }, code);
              if (conf.value.trim().toLowerCase() !== c) return fail({ error: 'confirm_mismatch' }, conf);
              if (!exp.checked) return fail({ error: 'export_first' }, exp);
              const b = e.currentTarget.querySelector('button[type=submit]'); if (b) b.disabled = true;
              YB.rpc('yb_season_start', { p: { code: c, title: title.value, programme: pr.value, starts_on: s1.value || null, ends_on: s2.value || null, confirm: conf.value.trim().toLowerCase(), exported: true } }).then(x => {
                if (b) b.disabled = false;
                if (!x.ok) return fail(x, code);
                say('بدأ الموسم الجديد. تُحدَّث الصفحة.');
                setTimeout(() => location.reload(), 900);
              });
            } }, fField('رمز الموسم (بالإنجليزية، مثل q2027-jumua)', code, fd.code), fField('عنوان الموسم', title, fd.title), fField('المجال', pr, prog),
              fField('يبدأ', s1, fd.s1), fField('ينتهي', s2, fd.s2), fField('للتأكيد اكتب رمز الموسم الجديد مرة أخرى', conf, fd.conf),
              h('label', { class: 'a-check', for: fd.exp }, exp, h('span', { text: 'نزّلت نسخة Excel من «تصدير» لبيانات الموسم السابق' })), msg,
              submitBtn('ابدأ الموسم الجديد', 'flag')));
        }
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // everybody: «مواسمي», one line per season the account took part in (hidden until there is one)
  function mySeasonsCard() {
    const el = h('section', { class: 'a-card a-myseasons', 'aria-labelledby': 'ms-h', 'data-my-seasons': '', hidden: true });
    YB.rpc('yb_my_seasons', {}).then(r => {
      const list = r && r.ok && Array.isArray(r.data) ? r.data : [];
      if (!list.length) return;
      put(el, h('h3', { id: 'ms-h' }, icon('award'), h('span', { text: 'مواسمي' })),
        h('ul', { class: 'a-tool-l a-ms-l' }, list.map(s => h('li', { 'data-my-season': s.code },
          h('div', { class: 'a-mf-h' }, h('b', { text: s.season }), chip(ROLE_SEASON[s.role] || s.role, 'muted'), s.rank ? chip(`المركز ${s.rank}`, s.rank <= 3 ? 'ok' : 'muted') : null),
          s.team_name ? h('p', { class: 'a-ev-m', text: s.team_name }) : null,
          s.role === 'parent' && (s.children || []).length ? h('p', { class: 'a-hint', text: s.children.map(c => `${c.first_name} (${c.team_name})`).join('، ') }) : null,
          s.role === 'member' ? h('p', { class: 'a-hint', text: [`${s.ayahs} آية`, `${s.deed_days} يوم تطبيق`, `${s.pledges_kept} وعد وُفّي`, (s.honours || []).length ? `${s.honours.length} تكريم` : null].filter(Boolean).join(' · ') }) : null,
          s.role === 'leader' && (s.honours || []).length ? h('p', { class: 'a-hint', text: 'نلت تكريم القائد المتميز.' }) : null))));
      el.hidden = false;
    });
    return el;
  }
  /* --- the two programmes of the owner's files (migration 0034, 10 Dec 2026): «المؤمن القوي» (strong.html: the sign-up
     form of section 06, the interview out of 20 of section 07, groups of 8-10 with a mentor, the strength card and the
     pledge of section 04) and phase two «إعداد القادة» (leaders.html: the team leaders nominate on four criteria of 25%,
     the administration reviews, the weekly leadership evaluation, attendance, the final result at 75% with the practical
     test and the safety rules, the certificate and the medal). Every card stays hidden on a backend without 0034. */
  const PR_ROUND = { open: 'التسجيل مفتوح', closed: 'التسجيل مغلق — المقابلات والمراجعة', running: 'البرنامج جارٍ', done: 'انتهت الدفعة' };
  const SA_ST = { submitted: 'وصل طلبك — بانتظار المقابلة', accepted: 'مقبول في البرنامج', waitlist: 'قائمة الانتظار / قبول مشروط', declined: 'نعتذر هذه المرة', withdrawn: 'انسحبت من البرنامج' };
  const SA_ADM = { submitted: 'جديد', accepted: 'مقبول', waitlist: 'انتظار', declined: 'اعتذار', withdrawn: 'انسحب' };
  const SA_TONE = { submitted: 'brand', accepted: 'ok', waitlist: 'sun', declined: 'bad', withdrawn: 'muted' };
  const ST_AXIS = { physical: 'البدني والرياضي', cultural: 'الثقافي والتوعوي', skills: 'التدريبي والقيادي', volunteer: 'التطوعي والمجتمعي' };
  const ST_SPORT = { none: 'لا أمارس الرياضة حاليًا', sometimes: 'أمارسها أحيانًا', regular: 'أمارسها بانتظام' };
  const ST_CARD = [['s1', 'البدني'], ['s2', 'الثقافي'], ['s3', 'التدريب والتطوع'], ['s4', 'السلوك والانضباط']];
  const ST_IV = [['i1', 'الدافعية والحماس'], ['i2', 'الجدية والالتزام'], ['i3', 'روح الفريق والمرونة'], ['i4', 'المبادرة والتطوع']];
  const ST_SUGGEST = { accepted: 'قبول مباشر', waitlist: 'قائمة انتظار / قبول مشروط', declined: 'يُعتذر منه بلطف' };
  const ST_PLEDGE = 'أتعهد بأن أكون صادقاً مع نفسي وفريقي، وأن أسعى لتطوير بدني وعقلي ومهاراتي لخدمة ديني ومجتمعي بروح إيجابية منضبطة.';
  const ST_HADITH = '«المؤمن القوي خير وأحب إلى الله من المؤمن الضعيف»';
  const LD_NOM = [['c1', 'الالتزام والانضباط'], ['c2', 'تطبيق القيم والسلوك الإيجابي'], ['c3', 'التعاون والعمل الجماعي'], ['c4', 'المبادرة وتحمل المسؤولية']];
  const LD_WEEK = [['c1', 'الالتزام والانضباط'], ['c2', 'السلوك الإيجابي وتحمل المسؤولية'], ['c3', 'التواصل والعمل الجماعي'], ['c4', 'إدارة الأنشطة والتطبيق']];
  const LD_ST = { nominated: 'مرشّح — بانتظار مراجعة الإدارة', accepted: 'مقبول في البرنامج', declined: 'لم يُقبل الترشيح', withdrawn: 'سُحب الترشيح' };
  const LD_TONE = { nominated: 'brand', accepted: 'ok', declined: 'bad', withdrawn: 'muted' };
  const LD_MOTTO = 'من التميز في التطبيق إلى القيادة وصناعة الأثر';
  const PROG_ERR = { applications_closed: 'باب التسجيل مغلق الآن.', already_decided: 'بُتّ في طلبك، فلا يُعدَّل بعد الآن.', name_three: 'اكتب الاسم الثلاثي (ثلاث كلمات على الأقل).',
    age_range: 'البرنامج للأعمار من 17 إلى 22 عامًا.', bad_phone: 'اكتب رقم الهاتف أرقامًا فقط (ويمكن أن يبدأ بـ +).', guardian_phone: 'رقم ولي الأمر مطلوب لطلاب الثانوي.',
    pledge_needed: 'إقرار الالتزام مطلوب للتسجيل.', invalid_data: 'أكمل الحقول المطلوبة واكتبها بوضوح.', not_accepted: 'هذا للمقبولين في البرنامج فقط.', no_round: 'لا دفعة جارية الآن.',
    not_running: 'تُكتب البطاقات والتقييمات بعد بدء الأسابيع.', bad_step: 'لا يمكن الانتقال إلى هذه المرحلة مباشرة.', round_running: 'أنهِ الدفعة أولًا، ثم احذفها.',
    confirm_mismatch: 'العنوان الذي كتبته لا يطابق عنوان الدفعة.', group_full: 'المجموعة ممتلئة: 10 مشاركين على الأكثر.', no_account: 'لا يوجد حساب بهذا البريد. اطلب منه إنشاء حساب في الموقع أولًا.',
    duplicate: 'موجود من قبل في هذه الدفعة.', participant_first: 'يوقّع المشارك الميثاق أولًا، ثم الموجّه.', no_evals: 'اكتب تقييمًا أسبوعيًا واحدًا على الأقل قبل النتيجة.',
    not_found: 'لم يعد موجودًا. حدّث الصفحة.', iv_all: 'اختر درجة لكل معيار من المعايير الأربعة.', card_all: 'اختر درجة لكل محور من المحاور الأربعة.',
    no_group: 'تُكتب خطة المشروع بعد توزيع المجموعات.', project_locked: 'الخطة عند موجّهك الآن، أو أُغلق المشروع.', project_incomplete: 'أكمل الحاجة والفكرة والخطوات قبل الإرسال. يمكنك حفظها مسودة.',
    note_needed: 'اكتب للفريق ما الذي يحتاج إلى تعديل.', no_result: 'يكتب الفريق نتيجة المشروع أولًا.', aim_short: 'اكتب خطوتك في جملة قصيرة.',
    pick_member: 'اختر العضو الذي ترشّحه.', score_25: 'كل معيار من 0 إلى 25.' };
  const latin = s => String(s == null ? '' : s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const PHONE_RE = /^\+?[0-9][0-9 -]{5,18}[0-9]$/;
  const studyOf = f => (f.level === 'school' ? `الصف ${f.grade || ''} — ${f.school || ''}` : `${f.major || ''} — ${f.school || ''}`);
  const scoreSel = (max, val, attrs) => h('select', Object.assign({ class: 'a-select a-sc' }, attrs || {}), h('option', { value: '', text: '—' }),
    Array.from({ length: max + 1 }, (_, i) => h('option', { value: String(i), selected: val !== null && val !== undefined && val !== '' && Number(val) === i, text: String(i) })));
  const infoList = rows => h('ul', { class: 'a-tool-l a-pg-info' }, rows.filter(z => z[1] !== null && z[1] !== undefined && z[1] !== '')
    .map(([k, v, ltr]) => h('li', {}, h('span', { text: k }), h('b', { dir: ltr ? 'ltr' : null, text: String(v) }))));
  // strong.html links to account.html#strong; the wish survives signing in or up (the sign-in tabs rewrite the hash)
  // (kept in memory: signing in does not reload the page, and nothing new is written to the browser's storage)
  let wantStrongNow = location.hash === '#strong';
  const wantStrong = () => wantStrongNow || location.hash === '#strong';
  const wantDone = () => { wantStrongNow = false; };
  // «برامج ينابيع» and the mentor's card read the same answer: one request per screen
  let progMemo = null;
  const progMine = fresh => { if (fresh || !progMemo || Date.now() - progMemo.at > 1500) progMemo = { at: Date.now(), p: YB.rpc('yb_strong_mine', {}) }; return progMemo.p; };
  const progFail = msg => (x, at) => { if (x && sessionLost(x)) return; msg.textContent = errMsg(x, PROG_ERR); msg.hidden = false; say(msg.textContent); if (at) at.focus(); };
  const liveMsg = () => h('p', { class: 'a-live-msg', role: 'alert', hidden: true });

  // the strength card of section 04: 12 weeks x four axes of 0-5, the totals out of 60 and 240, the mentor's notes
  // strong.txt: «لقاءان أسبوعياً» for 12 weeks = 24 meetings (0035); meetings 2w-1 and 2w belong to week w
  const ST_MEETS = 24;
  const meetName = m => `الأسبوع ${Math.ceil(m / 2)} — اللقاء ${m % 2 ? 'الأول' : 'الثاني'}`;
  // the three monthly stages of section 03 and «التقييم الشهري» (weeks 4, 8, 12): the card out of 80, discipline out of 20, meetings out of 8
  const ST_MONTH = ['الشهر الأول: التأسيس', 'الشهر الثاني: التمكين', 'الشهر الثالث: الإنتاج والتتويج'];
  const strongMonths = card => [1, 2, 3].map(mo => {
    const ws = ((card && card.weeks) || []).filter(w => Math.ceil(w.week / 4) === mo);
    return { mo, weeks: ws.length, total: ws.reduce((n, w) => n + w.total, 0), s4: ws.reduce((n, w) => n + w.s4, 0),
      att: ((card && card.attended) || []).filter(m => Math.ceil(m / 8) === mo).length };
  });
  function strongCardTable(card, rating) {
    const att = (card && card.attended) || [];
    return h('div', { 'data-strong-cardbox': '' }, strongWeekTable(card, rating),
      h('p', { 'data-strong-att': String(att.length), text: `الحضور: ${att.length} من ${ST_MEETS} لقاءً (لقاءان أسبوعياً لمدة 12 أسبوعاً).` }),
      h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-tbl a-st-card', 'data-strong-months': '', 'aria-label': 'التقييم الشهري' },
        h('thead', {}, h('tr', {}, ['التقييم الشهري', 'بطاقة القوة (من 80)', 'السلوك والانضباط (من 20)', 'الحضور (من 8 لقاءات)'].map(t => h('th', { scope: 'col', text: t })))),
        h('tbody', {}, strongMonths(card).map(m => h('tr', { 'data-month': String(m.mo), class: m.weeks || m.att ? null : 'a-st-empty' }, h('th', { scope: 'row', text: ST_MONTH[m.mo - 1] }),
          h('td', { text: m.weeks ? String(m.total) : '—' }), h('td', { text: m.weeks ? String(m.s4) : '—' }), h('td', { text: String(m.att) })))))));
  }
  function strongWeekTable(card, rating) {
    const by = {};
    ((card && card.weeks) || []).forEach(w => { by[w.week] = w; });
    const s = (card && card.sums) || { s1: 0, s2: 0, s3: 0, s4: 0, total: 0 };
    return h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-tbl a-st-card', 'data-strong-card': '', 'aria-label': 'بطاقة القوة: الدرجات الأسبوعية' },
      h('thead', {}, h('tr', {}, ['الأسبوع', ...ST_CARD.map(c => `${c[1]} (5ن)`), 'المجموع (20)', 'ملاحظات الموجّه'].map(t => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, Array.from({ length: 12 }, (_, i) => {
        const w = by[i + 1];
        return h('tr', { 'data-week': String(i + 1), class: w ? null : 'a-st-empty' }, h('th', { scope: 'row', text: String(i + 1) }),
          ST_CARD.map(c => h('td', { text: w ? String(w[c[0]]) : '—' })), h('td', {}, w ? h('b', { text: String(w.total) }) : '—'), h('td', { text: (w && w.note) || '' }));
      })),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row', text: 'الإجمالي' }), ST_CARD.map(c => h('td', { text: `${s[c[0]]} / 60` })),
        h('td', {}, h('b', { 'data-strong-total': String(s.total), text: `${s.total} / 240` })), h('td', { text: 'التقدير العام: ' + (rating || '') })))));
  }
  // the card on paper (A4), with the participant's details and both signatures
  function strongSheet(o) {
    const signed = at => (at ? '✓ ' + arDate(String(at).slice(0, 10)) : '........................');
    return h('div', {}, h('h1', { text: 'بطاقة المتابعة الفردية للمشاركين (بطاقة القوة)' }),
      h('p', { text: 'مشروع ينابيع التربوي والتنموي — برنامج «المؤمن القوي» للشباب' + (o.title ? ' — ' + o.title : '') }),
      h('p', { text: `اسم المشارك: ${o.name || ''}` }), h('p', { text: `المرحلة الدراسية / التخصص: ${o.study || ''}` }),
      h('p', { text: `المجموعة / الفريق: ${o.group || ''}` }), h('p', { text: `اسم الموجّه (Mentor): ${o.mentor || ''}` }),
      strongCardTable(o.card, o.rating),
      h('p', { text: 'ميثاق والتزام المشارك: ' + ST_PLEDGE }),
      h('p', { class: 'a-print-sign', text: `توقيع المشارك: ${signed(o.p_at)}` }), h('p', { class: 'a-print-sign', text: `توقيع الموجّه التربوي: ${signed(o.m_at)}` }));
  }
  // week 12: «الحفل الختامي والتخريج وتوزيع الشهادات»
  const strongCert = (name, title, card) => certNode({ kind: 'strong', title: 'شهادة إتمام', pre: 'تشهد إدارة مشروع ينابيع بإتمام', name,
    line: `برنامج «المؤمن القوي» للشباب (12 أسبوعاً): قوة البدن، وقوة الفكر، وقوة المهارة، وقوة العطاء${title ? ' — ' + title : ''}${card && card.sums && card.sums.weeks ? `، بمجموع ${card.sums.total} من 240 نقطة في بطاقة القوة` : ''}.`, ayah: ST_HADITH });
  // the monthly evaluation: «تكريم الأكثر انضباطاً»
  const strongHonour = (name, title, mo) => certNode({ kind: 'strong', title: 'شهادة تقدير', pre: 'تُكرّم إدارة مشروع ينابيع', name,
    line: `تقديرًا للانضباط والالتزام بالحضور في ${ST_MONTH[mo - 1]} من برنامج «المؤمن القوي» للشباب${title ? ' — ' + title : ''}.`, ayah: ST_HADITH });
  // leaders.txt week 16: «شهادات القائد المساعد المعترف به» و«أوسمة التميز القيادي»; «تُمنح شهادة إتمام من مشروع ينابيع»
  const leadCerts = (c, title) => [certNode({ kind: 'lead', title: 'شهادة القائد المساعد المعترف به', pre: 'تشهد إدارة مشروع ينابيع باجتياز', name: c.full_name,
    line: `برنامج المرحلة الثانية «إعداد القادة والمساعدين المتميزين» (16 أسبوعًا)${title ? ' — ' + title : ''}، بنسبة ${pts(c.score)}%، مع اجتياز التطبيق العملي والالتزام بضوابط السلامة. شهادة إتمام من مشروع ينابيع.`, ayah: LD_MOTTO }),
  c.medal ? certNode({ kind: 'medal', title: 'وسام التميز القيادي', pre: 'تمنح إدارة مشروع ينابيع وسام التميز القيادي إلى', name: c.full_name,
    line: 'تقديرًا للتميّز في برنامج «إعداد القادة»، والجاهزية لاستلام فريق جديد في المبادرات القادمة.', ayah: LD_MOTTO }) : null].filter(Boolean);
  // the weekly leadership evaluation (leaders.txt «لقاء التقييم القيادي الأسبوعي»)
  const leadEvalTable = ev => h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-tbl a-st-card', 'data-lead-evals': '', 'aria-label': 'لقاء التقييم القيادي الأسبوعي' },
    h('thead', {}, h('tr', {}, ['الأسبوع', ...LD_WEEK.map(c => `${c[1]} (25)`), 'المجموع (100)', 'ملاحظة المشرف'].map(t => h('th', { scope: 'col', text: t })))),
    h('tbody', {}, ev.map(e => h('tr', { 'data-week': String(e.week) }, h('th', { scope: 'row', text: String(e.week) }), LD_WEEK.map(c => h('td', { text: String(e[c[0]]) })),
      h('td', {}, h('b', { text: String(e.total) })), h('td', { text: e.note || '' }))))));
  // a week picker (1..n) and four score inputs that follow the saved week
  function weekScores(n, saved, crit, max, fkp) {
    let next = 1;
    while (next < n && saved[next]) next += 1;
    const wid = uid('f'), wk = h('select', { id: wid, class: 'a-select', 'data-fk': fkp + '-week' },
      Array.from({ length: n }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === next, text: `الأسبوع ${i + 1}${saved[i + 1] ? ' ✓' : ''}` })));
    const ids = crit.map(() => uid('f'));
    const ins = crit.map((c, i) => (max === 5 ? scoreSel(5, saved[next] ? saved[next][c[0]] : '', { id: ids[i], 'data-fk': `${fkp}-${c[0]}` })
      : h('input', { id: ids[i], inputmode: 'numeric', maxLength: 2, autocomplete: 'off', 'data-fk': `${fkp}-${c[0]}`, value: saved[next] ? String(saved[next][c[0]]) : '' })));
    const nid = uid('f'), note = h('input', { id: nid, maxLength: 300, 'data-fk': fkp + '-note', value: (saved[next] && saved[next].note) || '' });
    wk.addEventListener('change', () => { const w = saved[Number(wk.value)]; ins.forEach((x, i) => { x.value = w ? String(w[crit[i][0]]) : ''; }); note.value = (w && w.note) || ''; });
    return { wk, wid, ins, ids, note, nid };
  }

  // ---- 0036: the life of the two programmes between the forms
  // the week a running round is in: from its start date, else the week after the last one written
  const weekNow = (round, n, last) => {
    if (!round || round.status !== 'running') return 0;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(round.starts_on || ''), t = new Date();
    const w = m ? Math.floor(Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(+m[1], +m[2] - 1, +m[3])) / 864e5) / 7) + 1 : last + 1;
    return Math.min(n, Math.max(1, w));
  };
  const planList = (heads, cells) => h('ul', { class: 'a-wk-l' }, cells.map((c, i) => (c ? h('li', {}, h('small', { text: heads[i] }), h('span', { text: c })) : null)));
  // «أسبوعك»: what the plan holds this week, my one step for it, and how the four strengths grow
  function strongWeekBox(a, round, reload, fail) {
    const card = a.card || {}, wks = card.weeks || [], w = weekNow(round, 12, Math.max(0, ...wks.map(x => x.week)));
    if (!w) return null;
    const aims = card.aims, mine = (aims || []).find(x => x.week === w), n = wks.length;
    let step = null;
    if (aims) {
      const id = uid('f'), inp = h('input', { id, maxLength: 160, value: mine ? mine.aim : '', 'data-fk': 'wk-aim', placeholder: 'مثال: أجري عشر دقائق بعد الفجر' });
      const save = (done, word) => {
        const v = nameKey(inp.value);
        if (v.length < 3) return fail({ error: 'aim_short' }, inp);
        YB.rpc('yb_strong_aim_save', { week: w, aim: v, done }).then(x => { if (!x.ok) return fail(x, inp); say(word); reload(done ? 'wk-done' : 'wk-aim'); });
      };
      const past = aims.filter(x => x.week !== w);
      step = [h('form', { class: 'a-form', 'aria-label': 'خطوتي هذا الأسبوع', onsubmit: e => { e.preventDefault(); save(!!(mine && mine.done), 'حُفظت خطوتك.'); } },
        fField('خطوتي هذا الأسبوع بين اللقاءين', inp, id),
        h('div', { class: 'a-actions' }, submitBtn(mine ? 'عدّل خطوتي' : 'هذه خطوتي', 'flag'),
          mine ? btn(mine.done ? 'أنجزتها' : 'علّمها منجزة', 'check', mine.done ? 'btn-primary' : 'btn-ghost', () => save(!mine.done, mine.done ? 'أُلغيت العلامة.' : 'أحسنت! خطوة تمّت.'), { 'aria-pressed': String(!!mine.done), 'data-fk': 'wk-done' }) : null)),
      past.length ? h('details', { class: 'a-plg-past' }, h('summary', { text: `خطواتي السابقة: أنجزت ${past.filter(x => x.done).length} من ${past.length}` }),
        h('ul', { class: 'a-tool-l' }, past.map(x => h('li', {}, h('span', { text: `الأسبوع ${x.week}: ${x.aim}` }), chip(x.done ? 'تمّت' : 'لم تتم', x.done ? 'ok' : 'muted'))))) : null];
    }
    return h('div', { class: 'a-week', 'data-pg-week': String(w) },
      h('div', { class: 'a-wk-h' }, h('h5', { text: `أسبوعك: ${w} من 12` }), h('span', { class: 'a-hint', text: ST_MONTH[Math.ceil(w / 4) - 1] })),
      h('div', { class: 'a-wk-dots', 'aria-hidden': 'true' }, Array.from({ length: 12 }, (_, i) => h('i', { class: i + 1 === w ? 'on' : i + 1 < w ? 'past' : null }))),
      planList(W.strongHead || [], (W.strongWeeks || [])[w - 1] || []), step,
      n ? h('ul', { class: 'a-wk-bars', 'aria-label': 'قوتي حتى الآن' }, ST_CARD.map(c => { const v = card.sums[c[0]], pc = Math.round(v / (n * 5) * 100);
        return h('li', {}, h('span', { text: c[1] }), h('i', { style: `--v:${pc}%`, 'aria-hidden': 'true' }), h('b', { text: `${v} / ${n * 5}` })); })) : null);
  }
  // the graduation project «يصممه وينفذه كل فريق»: one plan a group, then its result
  const PJ_ST = { draft: 'مسودة', submitted: 'عند الموجّه', returned: 'يحتاج إلى تعديل', approved: 'معتمد: نفّذوه', done: 'مكتمل' };
  const PJ_TONE = { draft: 'muted', submitted: 'brand', returned: 'warn', approved: 'ok', done: 'ok' };
  const projInfo = p => infoList([['الحاجة', p.need], ['الفكرة', p.idea], ['الخطوات وتوزيع الأدوار', p.plan], ['المكان', p.place], ['موعد التنفيذ', p.on_date && arDate(p.on_date)],
    ['النتيجة والأثر', p.result], ['عدد المستفيدين', p.people], ['ساعات التطوع', p.hours]]);
  function strongProjectBox() {
    const el = h('div', { class: 'a-pj', 'data-pg-project': '', hidden: true });
    const load = focus => YB.rpc('yb_strong_project_mine', {}).then(r => {
      if (!r.ok || !r.data) { el.hidden = true; return; }
      const p = r.data.project || { status: 'draft' }, live = r.data.can_edit, msg = liveMsg(), fail = progFail(msg), isNew = !r.data.project;
      const F = (k, label, max, rows) => { const id = uid('f'); return { k, id, label, el: h(rows ? 'textarea' : 'input', { id, class: rows ? 'a-note-in' : null, rows: rows || null, maxLength: max, 'data-fk': 'pj-' + k, value: p[k] === null || p[k] === undefined ? '' : String(p[k]) }) }; };
      const send = (body, word, at) => YB.rpc('yb_strong_project_save', { p: body }).then(x => { if (!x.ok) return fail(x, at); say(word); load('pj-h'); });
      let form = null;
      if (live && (p.status === 'draft' || p.status === 'returned')) {
        const fs = [F('title', 'اسم المشروع', 80), F('need', 'ما الحاجة التي لاحظتموها في مجتمعكم؟', 300, 2), F('idea', 'ما فكرتكم؟', 300, 2),
          F('plan', 'الخطوات، ومن يفعل ماذا؟', 600, 4), F('place', 'أين؟', 80), F('on_date', 'متى؟', 10)];
        fs[5].el.type = 'date';
        const body = sub => Object.assign({ submit: sub }, Object.fromEntries(fs.map(f => [f.k, f.el.value.trim()])));
        const inner = h('form', { class: 'a-form', 'aria-label': 'خطة مشروع التخرج', onsubmit: e => { e.preventDefault(); send(body(true), 'وصلت الخطة إلى موجّهكم.', fs[0].el); } },
          fs.map(f => fField(f.label, f.el, f.id)), h('div', { class: 'a-actions' }, submitBtn('أرسل إلى الموجّه', 'send'),
            btn('احفظ مسودة', 'check', 'btn-ghost', () => send(body(false), 'حُفظت المسودة. يراها فريقك كله.', fs[0].el), { 'data-fk': 'pj-draft' })));
        form = isNew ? h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': 'pj-open', text: 'اكتبوا فكرة مشروعكم' }), inner) : inner;
      } else if (live && p.status === 'approved') {
        const fs = [F('result', 'ماذا أنجزتم؟ وما الأثر؟', 600, 4), F('people', 'كم شخصًا استفاد؟', 6), F('hours', 'كم ساعة تطوعتم جميعًا؟', 5)];
        form = h('form', { class: 'a-form', 'aria-label': 'نتيجة المشروع', onsubmit: e => { e.preventDefault();
          send({ result: fs[0].el.value.trim(), people: latin(fs[1].el.value).trim(), hours: latin(fs[2].el.value).trim() }, 'وصلت النتيجة إلى موجّهكم.', fs[0].el); } },
        fs.map(f => fField(f.label, f.el, f.id)), h('div', { class: 'a-actions' }, submitBtn('أرسل النتيجة', 'send')));
      }
      if (!live && isNew) { el.hidden = true; return; }
      put(el, h('div', { class: 'a-wk-h' }, h('h5', { tabindex: '-1', 'data-fk': 'pj-h', text: 'مشروع التخرج التطوعي' }), isNew ? null : chip(PJ_ST[p.status], PJ_TONE[p.status])),
        h('p', { class: 'a-hint', text: 'مشروع واحد يصممه فريقكم وينفذه. يكتبه أي عضو، ويراه الفريق كله. تُعتمد الخطط في الأسبوع 8، ويُنفَّذ المشروع في الأسبوع 11، ويُعرض على الضيوف في حفل التخرج.' }),
        msg, isNew ? null : h('p', { class: 'a-pj-t' }, h('b', { text: p.title || '' })), p.note ? h('p', { class: 'a-pj-note', 'data-pj-note': '', text: 'من الموجّه: ' + p.note }) : null,
        !isNew && !(live && ['draft', 'returned'].includes(p.status)) ? projInfo(p) : null, form);
      el.dataset.pgProject = isNew ? 'new' : p.status;
      el.hidden = false;
      if (focus) focusIn(el, focus);
    });
    load();
    return el;
  }
  // the mentor (own groups) and the admin (all): read the plans, approve or return them, close them after the result
  function strongProjectsReview(admin) {
    const el = h('div', { class: 'a-prog-s', 'data-pj-review': admin ? 'admin' : 'mentor', hidden: true });
    const load = focus => YB.rpc('yb_strong_projects_list', {}).then(r => {
      const list = (r.ok && Array.isArray(r.data) ? r.data : []).filter(g => admin || g.mine);
      if (!list.length) { el.hidden = true; return; }
      const msg = liveMsg(), fail = progFail(msg);
      put(el, h('h4', { text: 'مشاريع التخرج' }), msg, list.map(g => {
        const p = g.project;
        if (!p || p.status === 'draft') return h('p', { class: 'a-hint', text: `${g.group}: ${p ? 'يكتب الفريق خطته (مسودة).' : 'لم يبدأ الفريق خطته بعد.'}` });
        const id = uid('f'), note = h('input', { id, maxLength: 300, 'data-fk': 'pj-note-' + g.group_id });
        const go = (st, word) => () => YB.rpc('yb_strong_project_decide', { group_id: g.group_id, status: st, note: note.value }).then(x => { if (!x.ok) return fail(x, note); say(word); load('pj-sum-' + g.group_id); });
        const acts = p.status === 'submitted' ? [btn('اعتمد الخطة', 'check', 'btn-primary', go('approved', 'اعتُمدت الخطة، ووصل الخبر إلى الفريق.'), { 'data-fk': 'pj-ok-' + g.group_id })]
          : p.status === 'approved' && p.result ? [btn('أغلق المشروع مكتملًا', 'award', 'btn-primary', go('done', 'اكتمل المشروع. بارك الله في الفريق.'), { 'data-fk': 'pj-done-' + g.group_id })] : [];
        return h('details', { class: 'a-plg-past', 'data-pj': g.group_id, open: p.status === 'submitted' || (p.status === 'approved' && !!p.result) },
          h('summary', { 'data-fk': 'pj-sum-' + g.group_id }, h('span', { text: `${p.title} — ${g.group}` }), ' ', chip(PJ_ST[p.status], PJ_TONE[p.status])), projInfo(p),
          p.note ? h('p', { class: 'a-hint', text: 'آخر ملاحظة: ' + p.note }) : null,
          ['submitted', 'approved'].includes(p.status) ? [fField('ملاحظة للفريق', note, id), h('div', { class: 'a-actions' }, acts,
            btn('أعدها للتعديل', 'repeat', 'btn-ghost', go('returned', 'أُعيدت الخطة إلى الفريق مع ملاحظتك.'), { 'data-fk': 'pj-back-' + g.group_id }))] : null);
      }));
      el.hidden = false;
      if (focus) focusIn(el, focus);
    });
    load();
    return el;
  }
  // phase two: «دفتر القيادة والأثر» and the practical applications (leaders.txt: «4 تطبيقات على الأقل»)
  // the application of a week in the plan's words (weeks 2 and 3 share a title: week 3 is told by its output)
  const applyName = k => ((W.leadWeeks || [])[k - 1] || ['', ''])[k === 3 ? 1 : 0];
  const LD_APPLY = [3, 4, 8, 12, 15], LP = ['task', 'role_done', 'skill', 'challenge', 'next_step'];
  const leadPages = pages => h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-tbl a-st-card', 'data-lead-pages': '', 'aria-label': 'دفتر القيادة والأثر' },
    h('thead', {}, h('tr', {}, ['الأسبوع', ...(W.leadFields || []).map(f => f[0])].map(t => h('th', { scope: 'col', text: t })))),
    h('tbody', {}, pages.map(g => h('tr', { 'data-week': String(g.week) }, h('th', { scope: 'row', text: String(g.week) }), LP.map(k => h('td', { text: g[k] || '' }))))))); 
  function leadWeekBox(lm, reload, fail) {
    if (!lm.pages) return null;
    const pages = lm.pages, w = weekNow(lm.round, 16, Math.max(0, ...pages.map(x => x.week))), did = lm.applied || [], plan = W.leadWeeks || [];
    const apps = h('div', { 'data-pg-applied': String(did.length) }, h('h5', { text: `التطبيقات العملية: ${did.length} (المطلوب 4 على الأقل)` }),
      h('ul', { class: 'a-tool-l' }, LD_APPLY.map(k => h('li', {}, h('span', { text: `الأسبوع ${k}: ${applyName(k)}` }), chip(did.includes(k) ? 'تمّ' : 'لاحقًا', did.includes(k) ? 'ok' : 'muted')))));
    if (!w) return pages.length ? [h('h5', { text: 'دفتر القيادة والأثر' }), leadPages(pages), apps] : null;
    const by = {}, wid = uid('f');
    pages.forEach(g => { by[g.week] = g; });
    const wk = h('select', { id: wid, class: 'a-select', 'data-fk': 'lp-week' }, plan.map((_, i) => h('option', { value: String(i + 1), selected: i + 1 === w, text: `الأسبوع ${i + 1}${by[i + 1] ? ' ✓' : ''}` })));
    const fs = LP.map((k, i) => { const id = uid('f'); return { k, id, label: `${W.leadFields[i][0]}: ${W.leadFields[i][1]}`, el: h('textarea', { id, class: 'a-note-in', rows: 2, maxLength: 200, 'data-fk': 'lp-' + k }) }; });
    const fill = () => { const g = by[wk.value]; fs.forEach(f => { f.el.value = g ? g[f.k] || '' : ''; }); };
    wk.addEventListener('change', fill);
    fill();
    return [h('div', { class: 'a-week', 'data-pg-lweek': String(w) }, h('div', { class: 'a-wk-h' }, h('h5', { text: `أسبوعك: ${w} من 16` })),
      h('div', { class: 'a-wk-dots', 'aria-hidden': 'true' }, plan.map((_, i) => h('i', { class: i + 1 === w ? 'on' : i + 1 < w ? 'past' : null }))), planList(['العمل', 'المخرج'], plan[w - 1] || [])),
    h('h5', { text: 'دفتر القيادة والأثر' }),
    h('form', { class: 'a-form', 'aria-label': 'دفتر القيادة والأثر', 'data-lead-page': '', onsubmit: e => {
      e.preventDefault();
      if (fs[0].el.value.trim().length < 3) return fail({ error: 'invalid_data' }, fs[0].el);
      YB.rpc('yb_lead_page_save', Object.assign({ week: Number(wk.value) }, Object.fromEntries(fs.map(f => [f.k, f.el.value.trim()])))).then(x => {
        if (!x.ok) return fail(x, fs[0].el); say(`حُفظت صفحة الأسبوع ${wk.value}.`); reload('lp-week'); });
    } }, fField('صفحة الأسبوع', wk, wid), fs.map(f => fField(f.label, f.el, f.id)),
    h('p', { class: 'a-hint', text: 'لا تكتب أسماء زملائك ولا معلومات عنهم. يقرأ دفترك المشرف وحده.' }), h('div', { class: 'a-actions' }, submitBtn('احفظ الصفحة', 'check'))),
    pages.length ? leadPages(pages) : null, apps];
  }

  // section 06: the sign-up form, its five parts in the file's order. f: the saved form when editing.
  function strongForm(f, done) {
    f = f || {};
    const I = {}, id = k => (I[k] = I[k] || uid('f'));
    const inp = (k, attrs) => h('input', Object.assign({ id: id(k), 'data-fk': 'sf-' + k, value: f[k] === null || f[k] === undefined ? '' : String(f[k]) }, attrs));
    const sel = (k, map, cur) => h('select', { id: id(k), class: 'a-select', 'data-fk': 'sf-' + k }, Object.keys(map).map(v => h('option', { value: v, selected: v === cur, text: map[v] })));
    const area = (k, max) => h('textarea', { id: id(k), class: 'a-note-in', rows: 2, maxLength: max, 'data-fk': 'sf-' + k, value: f[k] || '' });
    const name = inp('full_name', { maxLength: 80, autocomplete: 'name' }), age = inp('age', { inputmode: 'numeric', maxLength: 2, autocomplete: 'off' });
    const wa = inp('whatsapp', { type: 'tel', dir: 'ltr', maxLength: 20, autocomplete: 'tel', placeholder: '+961 70 000 000' }), place = inp('area', { maxLength: 60 });
    const level = sel('level', { school: 'طالب ثانوي', university: 'طالب جامعي' }, f.level || 'school');
    const grade = sel('grade', { 11: 'الصف 11', 12: 'الصف 12' }, String(f.grade || '12')), major = inp('major', { maxLength: 60 }), school = inp('school', { maxLength: 80 });
    const gp = inp('guardian_phone', { type: 'tel', dir: 'ltr', maxLength: 20 });
    const sport = sel('sport_level', ST_SPORT, f.sport_level || 'sometimes'), games = inp('games', { maxLength: 120 }), health = area('health_note', 300);
    const axis = sel('axis_pref', ST_AXIS, f.axis_pref || 'physical'), vol = area('volunteering', 300), skill = inp('skill_goal', { maxLength: 200 });
    const pledge = h('input', { type: 'checkbox', id: id('pledge'), 'data-fk': 'sf-pledge', checked: !!f.pledge });
    const gW = fField('الصف الدراسي', grade, id('grade')), mW = fField('التخصص الجامعي', major, id('major'));
    const gpHint = h('small', { class: 'a-hint', 'data-sf-gp-hint': '' });
    const gpW = h('div', { class: 'a-f' }, h('label', { for: id('guardian_phone'), class: 'a-l', text: 'رقم ولي الأمر' }), gp, gpHint);
    const sync = () => { const sc = level.value === 'school'; gW.hidden = !sc; mW.hidden = sc; gpHint.textContent = sc ? 'مطلوب لطلاب الثانوي.' : 'اختياري لطلاب الجامعات.'; };
    level.addEventListener('change', sync);
    sync();
    const form = h('form', { class: 'a-form a-sf', 'aria-label': 'استمارة التسجيل في «المؤمن القوي»', 'data-strong-form': '' },
      h('h5', { text: '1. البيانات الشخصية' }), fField('الاسم الثلاثي', name, id('full_name')), fField('العمر (17–22)', age, id('age')),
      fField('رقم الواتساب', wa, id('whatsapp')), fField('المنطقة السكنية', place, id('area')),
      h('h5', { text: '2. الوضع الدراسي' }), fField('المرحلة', level, id('level')), gW, mW, fField('اسم المدرسة أو الجامعة', school, id('school')), gpW,
      h('h5', { text: '3. الجانب البدني والصحي' }), fField('مستوى ممارسة الرياضة', sport, id('sport_level')), fField('الألعاب المفضلة', games, id('games')),
      h('div', { class: 'a-f' }, h('label', { for: id('health_note'), class: 'a-l', text: 'أي ملاحظات صحية لمراعاتها من قِبل المدرب' }), health,
        h('small', { class: 'a-hint', text: 'يراها موجّه مجموعتك والإدارة فقط. اتركها فارغة إن لم يكن هناك شيء.' })),
      h('h5', { text: '4. أسئلة الفرز والميول' }), fField('أكثر المحاور جذباً', axis, id('axis_pref')), fField('الخبرات التطوعية السابقة', vol, id('volunteering')),
      fField('المهارة التي تطمح لاكتسابها خلال 3 أشهر', skill, id('skill_goal')),
      h('h5', { text: '5. إقرار الالتزام' }), h('label', { class: 'a-check', for: id('pledge') }, pledge, h('span', { text: 'أتعهد بحضور لقاءين أسبوعياً لمدة 12 أسبوعاً والالتزام بروح الفريق.' })),
      h('p', { class: 'a-hint', text: 'تقرأ استمارتك لجنة الفرز في إدارة المشروع، ثم موجّه مجموعتك إن قُبلت. لا يراها أحد غيرهم، وتُحذف مع حسابك.' }),
      h('div', { class: 'a-actions' }, submitBtn(f.full_name ? 'احفظ التعديل' : 'أرسل التسجيل', 'send')));
    bind(form, async () => {
      const p = { full_name: nameKey(name.value), age: num(latin(age.value)), whatsapp: latin(wa.value).trim(), area: nameKey(place.value), level: level.value,
        grade: level.value === 'school' ? grade.value : '', major: level.value === 'university' ? nameKey(major.value) : '', school: nameKey(school.value),
        guardian_phone: latin(gp.value).trim(), sport_level: sport.value, games: nameKey(games.value), health_note: health.value.trim(), axis_pref: axis.value,
        volunteering: vol.value.trim(), skill_goal: nameKey(skill.value), pledge: pledge.checked };
      const bad = (k, el) => showErr(form, PROG_ERR[k], el);
      if (p.full_name.split(' ').length < 3) return bad('name_three', name);
      if (p.age === null || p.age < 17 || p.age > 22) return bad('age_range', age);
      if (!PHONE_RE.test(p.whatsapp)) return bad('bad_phone', wa);
      if (p.area.length < 2) return bad('invalid_data', place);
      if (p.level === 'university' && p.major.length < 2) return bad('invalid_data', major);
      if (p.school.length < 2) return bad('invalid_data', school);
      if (p.level === 'school' && !p.guardian_phone) return bad('guardian_phone', gp);
      if (p.guardian_phone && !PHONE_RE.test(p.guardian_phone)) return bad('bad_phone', gp);
      if (p.skill_goal.length < 3) return bad('invalid_data', skill);
      if (!p.pledge) return bad('pledge_needed', pledge);
      const x = await YB.rpc('yb_strong_apply', { p });
      if (!x.ok) {
        if (sessionLost(x)) return;
        return showErr(form, errMsg(x, PROG_ERR), { name_three: name, age_range: age, bad_phone: wa, guardian_phone: gp, pledge_needed: pledge }[x.error] || name);
      }
      showErr(form, '');
      done(!!(x.data && x.data.edited));
    });
    return form;
  }

  // everybody: «برامج ينابيع»: my «المؤمن القوي» application and card, my «إعداد القادة» candidacy, the certificates.
  // Hidden while there is nothing for this account (no open round, no application, no candidacy).
  function programmesCard(opts) {
    const noApply = !!(opts && opts.noApply);   // a parent's home: the young person signs up from their own account
    const el = h('section', { class: 'a-card a-prog', 'aria-labelledby': 'pg-h', 'data-programmes': '', hidden: true });
    let formOpen = false, cardOpen = null, projEl = null;
    function load(focus, fresh) {
      Promise.all([progMine(fresh), YB.rpc('yb_lead_mine', {})]).then(([s, l]) => {
        if (!s.ok && !l.ok) { el.hidden = true; return; }   // a backend without 0034
        const sm = s.ok && s.data ? s.data : null, lm = l.ok && l.data ? l.data : null, want = wantStrong();
        const msg = liveMsg(), fail = progFail(msg);
        const parts = [];
        if (sm) {
          const r = sm.round, a = sm.app, sec = [];
          if (a) {
            const f = a.form || {}, ar = a.round || {}, live = ar.status !== 'done';
            sec.push(h('div', { class: 'a-mf-h' }, chip(SA_ST[a.status] || a.status, SA_TONE[a.status]), h('span', { class: 'a-hint', text: ar.title || '' })));
            if (a.status === 'submitted') sec.push(h('p', { class: 'a-hint', text: 'تتواصل معك لجنة الفرز لمقابلة سريعة (5 – 7 دقائق) على رقم الواتساب الذي كتبته.' }));
            if (a.status === 'waitlist') sec.push(h('p', { class: 'a-hint', text: 'أنت في قائمة الانتظار أو القبول المشروط. نخبرك في حسابك حين يتغيّر شيء.' }));
            if (a.status === 'declined') sec.push(h('p', { class: 'a-hint', text: 'شكرًا لتسجيلك. نعتذر هذه المرة بكل محبة، ونرحّب بك في الدفعة القادمة.' }));
            if (a.status === 'accepted') {
              sec.push(h('p', { 'data-pg-group': '', text: a.group ? `مجموعتك: ${a.group.name}${a.group.mentor ? ' — موجّهك التربوي: ' + a.group.mentor : ''}` : 'تُعلن مجموعتك وموجّهك قريبًا.' }),
                h('h5', { text: 'ميثاق والتزام المشارك' }), h('blockquote', { class: 'a-st-pledge', text: ST_PLEDGE }),
                h('p', { class: 'a-hint', 'data-pg-signed': a.pledge_signed_at ? (a.mentor_signed_at ? 'both' : 'me') : 'none',
                  text: a.pledge_signed_at ? `وقّعت الميثاق في ${arDate(String(a.pledge_signed_at).slice(0, 10))}${a.mentor_signed_at ? '، ووقّعه موجّهك.' : '، وبقي توقيع موجّهك.'}` : 'وقّع الميثاق ليبدأ التزامك مع فريقك.' }),
                !a.pledge_signed_at && live ? h('div', { class: 'a-actions' }, btn('وقّع الميثاق', 'check', 'btn-primary', e => {
                  const b = e.currentTarget; b.disabled = true;
                  YB.rpc('yb_strong_pledge_sign', {}).then(x => { b.disabled = false; if (!x.ok) return fail(x); say('وُقّع الميثاق. بالتوفيق!'); load('pg-print', true); });
                }, { 'data-fk': 'pg-sign' })) : null,
                strongWeekBox(a, ar, f2 => load(f2, true), fail), a.group ? (projEl = projEl || strongProjectBox()) : null,
                // the week and the project come first; the 12-week table is one tap away, and open once the round is over
                h('details', { class: 'a-plg-past', 'data-strong-fold': '', open: cardOpen === null ? !live : cardOpen, ontoggle: e => { cardOpen = e.target.open; } },
                  h('summary', { 'data-fk': 'pg-card', text: `بطاقة القوة كاملة: ${(a.card && a.card.sums && a.card.sums.total) || 0} / 240` }), strongCardTable(a.card, a.rating)),
                h('div', { class: 'a-actions' }, btn('اطبع البطاقة', 'printer', 'btn-ghost', () => printSheets([strongSheet({ title: ar.title, name: f.full_name, study: studyOf(f),
                  group: a.group && a.group.name, mentor: a.group && a.group.mentor, card: a.card, rating: a.rating, p_at: a.pledge_signed_at, m_at: a.mentor_signed_at })], 'strong'), { 'data-fk': 'pg-print' }),
                  !live ? btn('اطبع شهادة الإتمام', 'award', 'btn-primary', () => printSheets([strongCert(f.full_name, ar.title, a.card)], 'certs'), { 'data-fk': 'pg-cert' }) : null));
            }
            if (a.status === 'submitted' && r && r.taking && r.id === ar.id) {
              sec.push(h('details', { class: 'a-plg-past', open: formOpen, ontoggle: e => { formOpen = e.target.open; } }, h('summary', { 'data-fk': 'pg-edit', text: 'عدّل طلبك' }),
                strongForm(f, () => { formOpen = false; say('حُفظ التعديل.'); load('pg-edit', true); })));
            }
            if (live && ['submitted', 'waitlist', 'accepted'].includes(a.status)) {
              sec.push(h('div', { class: 'a-actions' }, armed(btn('انسحب من البرنامج', 'x', 'btn-ghost', null, { 'data-fk': 'pg-withdraw' }), 'اضغط مرة أخرى للانسحاب', () =>
                YB.rpc('yb_strong_withdraw', {}).then(x => { if (!x.ok) return fail(x); say('سُجّل انسحابك. نتمنى لك التوفيق.'); load('pg-strong-h', true); }))));
            }
          } else if (r && r.taking && !(noApply && !want)) {
            const open = formOpen || want;
            const box = h('div', { hidden: !open }, strongForm(null, () => { formOpen = false; say('وصل تسجيلك. تتواصل معك لجنة الفرز قريبًا.'); load('pg-strong-h', true); }));
            sec.push(h('p', { class: 'a-lead', text: `«${r.title}»: برنامج الشباب المتكامل (12 أسبوعاً) لطلاب الثانوي (11–12) والجامعات (17–22 عاماً) — لقاءان أسبوعياً — المقاعد محدودة.${r.apply_until ? ' آخر موعد: ' + arDate(r.apply_until) + '.' : ''}` }),
              h('p', { class: 'a-hint' }, h('a', { href: 'strong.html', text: 'اقرأ عن البرنامج' }), ' — سجّل من حسابك أنت، لا من حساب ولي الأمر.'),
              open ? null : h('div', { class: 'a-actions' }, btn('سجّل الآن', 'send', 'btn-primary', e => { formOpen = true; box.hidden = false; e.currentTarget.parentNode.remove(); focusIn(box, 'sf-full_name'); }, { 'data-fk': 'pg-apply' })),
              box);
          } else if (want) {
            sec.push(h('p', { class: 'a-hint', 'data-pg-closed': '', text: r ? `التسجيل في «${r.title}» مغلق الآن.` : 'لا دفعة مفتوحة للتسجيل في «المؤمن القوي» الآن. تابع صفحة البرنامج.' }));
          }
          if (sec.length) parts.push(h('div', { class: 'a-prog-s', 'data-pg-strong': a ? a.status : (r && r.taking ? 'apply' : 'none') },
            h('h4', { tabindex: '-1', 'data-fk': 'pg-strong-h' }, icon('star'), h('span', { text: 'المؤمن القوي' }), r ? chip(PR_ROUND[r.status], r.status === 'open' ? 'ok' : 'muted') : null), sec));
        }
        if (lm) {
          const rd = lm.round || {}, ev = lm.evals || [], att = (lm.attended || []).length, n = lm.nomination || {};
          const sec = [h('div', { class: 'a-mf-h' }, chip(LD_ST[lm.status] || lm.status, LD_TONE[lm.status]), h('span', { class: 'a-hint', text: rd.title || '' }))];
          if (lm.status === 'nominated') sec.push(h('p', { class: 'a-hint', text: `رشّحك ${n.by || 'مشرفك'} لبرنامج «إعداد القادة»: المرحلة الثانية من مشروع ينابيع (16 أسبوعًا). تراجع إدارة المشروع الترشيحات، ونخبرك بالقرار هنا.` }));
          if (lm.status === 'accepted') {
            sec.push(leadWeekBox(lm, f2 => load(f2), fail));
            sec.push(h('p', { 'data-pg-att': String(att), text: `حضرت ${att} من 16 لقاءً (المستهدف 90%)${lm.avg !== null && lm.avg !== undefined ? ` · متوسط تقييمك الأسبوعي ${pts(lm.avg)} من 100` : ''}.` }),
              ev.length ? leadEvalTable(ev) : h('p', { class: 'a-hint', text: 'يكتب المشرف تقييمك في لقاء التقييم القيادي الأسبوعي.' }),
              h('p', { class: 'a-hint', text: 'المستوى المقترح للاجتياز: 75% على الأقل، مع اجتياز التطبيق العملي (قيادة نشاط 30 – 60 دقيقة) والالتزام بضوابط السلامة.' }));
          }
          if (lm.result) {
            sec.push(h('p', { 'data-pg-result': lm.result }, chip(lm.result === 'pass' ? 'اجتزت البرنامج' : 'لم تكتمل شروط الاجتياز بعد', lm.result === 'pass' ? 'ok' : 'warn'),
              ` النتيجة ${pts(lm.score)}% · التطبيق العملي: ${lm.practical_ok ? 'اجتاز' : 'لم يجتز'} · ضوابط السلامة: ${lm.safety_ok ? 'ملتزم' : 'لم يلتزم'} `, lm.medal ? chip('وسام التميز القيادي', 'ok') : null));
            if (lm.result === 'pass') sec.push(h('div', { class: 'a-actions' }, btn(lm.medal ? 'اطبع الشهادة والوسام' : 'اطبع الشهادة', 'award', 'btn-primary', () => printSheets(leadCerts(lm, rd.title), 'certs'), { 'data-fk': 'pg-lead-cert' })));
          }
          parts.push(h('div', { class: 'a-prog-s', 'data-pg-lead': lm.status }, h('h4', {}, icon('user-check'), h('span', { text: 'إعداد القادة — المرحلة الثانية' })), sec));
        }
        if (!parts.length) { el.hidden = true; return; }
        put(el, h('h3', { id: 'pg-h' }, icon('award'), h('span', { text: 'برامج ينابيع' })), msg, parts);
        el.hidden = false;
        if (focus) focusIn(el, focus);
        if (want && sm) {
          wantDone();
          requestAnimationFrame(() => { try { el.scrollIntoView({ block: 'start' }); } catch (e) { /* old browser */ } focusIn(el, sm.app ? 'pg-strong-h' : 'sf-full_name'); });
        }
      });
    }
    load();
    return el;
  }

  // the mentor's week: one strength card per participant (four axes 0-5 and a note), the general rating, the signature
  function strongCardEditor(a, done, fail) {
    const saved = {};
    ((a.card && a.card.weeks) || []).forEach(w => { saved[w.week] = w; });
    const W = weekScores(12, saved, ST_CARD, 5, 'sc-' + a.id);
    return h('form', { class: 'a-form a-sc-f', 'aria-label': 'درجات الأسبوع في بطاقة القوة', onsubmit: e => {
      e.preventDefault();
      const empty = W.ins.find(s => s.value === '');
      if (empty) return fail({ error: 'card_all' }, empty);
      YB.rpc('yb_strong_card_save', { app_id: a.id, week: Number(W.wk.value), s1: +W.ins[0].value, s2: +W.ins[1].value, s3: +W.ins[2].value, s4: +W.ins[3].value, note: W.note.value }).then(x => {
        if (!x.ok) return fail(x, W.wk);
        say(`حُفظ الأسبوع ${W.wk.value}: ${x.data && x.data.total} من 20.`); done(`sc-${a.id}-week`);
      });
    } }, h('div', { class: 'a-sa-g' }, fField('الأسبوع', W.wk, W.wid), ST_CARD.map((c, i) => fField(`${c[1]} (5ن)`, W.ins[i], W.ids[i]))),
    fField('ملاحظات الموجّه', W.note, W.nid), h('div', { class: 'a-actions' }, submitBtn('احفظ الأسبوع', 'check')));
  }
  // «التعهد بحضور لقاءين أسبوعياً»: one participant's 24 meetings, marked by the group's mentor or the admin while the weeks run (0035)
  const attOf = a => (a.card && a.card.attended) || [];
  const strongAttSet = (app, m, on, fail, done) => YB.rpc('yb_strong_attend_set', { app_id: app, meeting: m, present: on }).then(x => {
    if (!x.ok) return fail(x);
    say(`${on ? 'سُجّل' : 'أُلغي'} الحضور: ${meetName(m)}.`); done();
  });
  function strongAttGrid(a, fkp, reload, fail) {
    const att = attOf(a);
    return h('div', { 'data-sa-att': a.id }, h('h5', { text: `حضور اللقاءين الأسبوعيين: ${att.length} من ${ST_MEETS} لقاءً` }),
      h('div', { class: 'a-att', role: 'group', 'aria-label': 'حضور لقاءات البرنامج' }, Array.from({ length: ST_MEETS }, (_, i) => {
        const m = i + 1, on = att.includes(m), fk = `${fkp}-att-${a.id}-${m}`;
        return btn(String(m), on ? 'check' : null, on ? 'btn-primary' : 'btn-ghost', () => strongAttSet(a.id, m, !on, fail, () => reload(fk)),
          { 'aria-pressed': String(on), 'aria-label': `حضور ${meetName(m)}`, title: meetName(m), 'data-fk': fk });
      })));
  }
  function strongMentorCard() {
    const el = h('section', { class: 'a-card a-prog a-tool-w', 'aria-labelledby': 'smc-h', 'data-strong-mentor': '', hidden: true });
    const openSet = new Set(), regMeet = new Map();
    let review = null;
    function load(focus, fresh) {
      progMine(fresh).then(r => {
        if (!r.ok || !r.data || !r.data.mentor) { el.hidden = true; return; }
        YB.rpc('yb_strong_mentor', {}).then(m => {
          const gs = m.ok && Array.isArray(m.data) ? m.data : [];
          if (!gs.length) { el.hidden = true; return; }
          const msg = liveMsg(), fail = progFail(msg);
          const again = f => load(f, true);
          const row = (g, p) => {
            const rid = uid('f'), rating = h('input', { id: rid, maxLength: 120, value: p.rating || '', 'data-fk': 'sm-rating-' + p.id });
            const sums = (p.card && p.card.sums) || { total: 0 };
            return h('details', { class: 'a-plg-past', 'data-mmember': p.id, open: openSet.has(p.id), ontoggle: e => { if (e.target.open) openSet.add(p.id); else openSet.delete(p.id); } },
              h('summary', { 'data-fk': 'sm-open-' + p.id }, h('span', { text: p.full_name }), ' ', chip(`${sums.total} / 240`, 'muted'), chip(`الحضور ${attOf(p).length} / ${ST_MEETS}`, 'muted'), p.mentor_signed_at ? chip('الميثاق موقّع', 'ok') : null),
              infoList([['العمر', p.age], ['الدراسة', studyOf(p)], ['واتساب', p.whatsapp, 1], ['رقم ولي الأمر', p.guardian_phone, 1], ['ملاحظات صحية', p.health_note]]),
              p.card && (p.card.aims || []).length ? h('p', { class: 'a-hint', 'data-sm-aim': '', text: (x => `خطوته في الأسبوع ${x.week}: ${x.aim}${x.done ? ' ✓' : ''}`)(p.card.aims[p.card.aims.length - 1]) }) : null,
              strongCardTable(p.card, p.rating),
              g.round_status === 'running' ? strongCardEditor(p, again, fail) : null,
              h('p', { class: 'a-hint', text: p.pledge_signed_at ? (p.mentor_signed_at ? 'وقّع المشارك والموجّه ميثاق الالتزام.' : 'وقّع المشارك ميثاق الالتزام، وبقي توقيعك.') : 'لم يوقّع المشارك ميثاق الالتزام بعد.' }),
              h('div', { class: 'a-actions' }, p.pledge_signed_at && !p.mentor_signed_at ? btn('وقّع بصفتك الموجّه', 'check', 'btn-primary', () =>
                YB.rpc('yb_strong_mentor_sign', { app_id: p.id }).then(x => { if (!x.ok) return fail(x); say('وُقّع الميثاق.'); again('sm-open-' + p.id); }), { 'data-fk': 'sm-sign-' + p.id }) : null,
              btn('اطبع البطاقة', 'printer', 'btn-ghost', () => printSheets([strongSheet({ title: g.round, name: p.full_name, study: studyOf(p), group: g.name, mentor: (S.me && S.me.full_name) || '',
                card: p.card, rating: p.rating, p_at: p.pledge_signed_at, m_at: p.mentor_signed_at })], 'strong'), { 'data-fk': 'sm-print-' + p.id })),
              h('form', { class: 'a-form', 'aria-label': 'التقدير العام', onsubmit: e => {
                e.preventDefault();
                YB.rpc('yb_strong_rating', { app_id: p.id, rating: rating.value }).then(x => { if (!x.ok) return fail(x, rating); say('حُفظ التقدير العام.'); again('sm-rating-' + p.id); });
              } }, fField('التقدير العام', rating, rid), h('div', { class: 'a-actions' }, submitBtn('احفظ التقدير', 'check'))));
          };
          // the group register: pick the meeting, then mark who came (strong.txt week 3: «رصد الحضور المبكر ومعالجة أي غياب»)
          const register = g => {
            if (g.round_status !== 'running' || !g.members.length) return null;
            const m = regMeet.get(g.id) || Math.max(1, ...g.members.flatMap(attOf));
            const sid = uid('f'), sel = h('select', { id: sid, class: 'a-select', 'data-fk': 'sm-meet-' + g.id, onchange: e => { regMeet.set(g.id, Number(e.target.value)); load('sm-meet-' + g.id); } },
              Array.from({ length: ST_MEETS }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === m, text: meetName(i + 1) })));
            const here = g.members.filter(p => attOf(p).includes(m)).length;
            return h('div', { 'data-sm-register': g.id }, h('h5', { text: 'سجلّ الحضور' }), fField('اللقاء', sel, sid),
              h('p', { class: 'a-hint', 'data-sm-here': String(here), text: `حضر ${here} من ${g.members.length}. اضغط اسم المشارك لتسجيل حضوره أو إلغائه، وتابع الغائب برسالة أو اتصال.` }),
              h('div', { class: 'a-att', role: 'group', 'aria-label': `حضور ${meetName(m)}` }, g.members.map(p => {
                const on = attOf(p).includes(m), fk = `sm-reg-${g.id}-${p.id}`;
                return btn(p.full_name, on ? 'check' : null, on ? 'btn-primary' : 'btn-ghost', () => { regMeet.set(g.id, m); strongAttSet(p.id, m, !on, fail, () => again(fk)); },
                  { 'aria-pressed': String(on), 'data-fk': fk });
              })));
          };
          put(el, h('h3', { id: 'smc-h' }, icon('users'), h('span', { text: 'مجموعتي في «المؤمن القوي»' })),
            h('p', { class: 'a-lead', text: 'أنت الموجّه التربوي (Mentor). تُمنح الدرجات أسبوعياً من 0 إلى 5 في كل محور (المجموع الأسبوعي 20 نقطة، والإجمالي 240 نقطة)، ويُسجَّل حضور اللقاءين الأسبوعيين (24 لقاءً). أرقام الهواتف والملاحظات الصحية لك وللإدارة فقط.' }), msg,
            gs.map(g => h('div', { class: 'a-prog-s', 'data-mgroup': g.id }, h('h4', {}, h('span', { text: g.name }), ' ', chip(PR_ROUND[g.round_status] || '', g.round_status === 'running' ? 'ok' : 'muted'), chip(`${g.members.length} / 10`, 'muted')),
              g.round_status !== 'running' ? h('p', { class: 'a-hint', text: 'تُكتب بطاقات القوة ويُسجَّل الحضور حين تبدأ الأسابيع الاثنا عشر.' }) : register(g),
              g.members.length ? g.members.map(p => row(g, p)) : h('p', { class: 'a-hint', text: 'لا مشاركين في مجموعتك بعد.' }))), (review = review || strongProjectsReview(false)));
          el.hidden = false;
          if (focus) focusIn(el, focus);
        });
      });
    }
    load();
    return el;
  }

  // four nomination scores of 0-25 with a running total (leaders.txt «اختيار المشاركين»)
  function nomScores(fkp) {
    const ids = LD_NOM.map(() => uid('f')), sc = LD_NOM.map((c, i) => h('input', { id: ids[i], inputmode: 'numeric', maxLength: 2, autocomplete: 'off', 'data-fk': `${fkp}-${c[0]}` }));
    const tot = h('b', { 'data-ln-total': '', text: '0 / 100' });
    sc.forEach(x => x.addEventListener('input', () => { tot.textContent = `${sc.reduce((n, y) => n + (num(latin(y.value)) || 0), 0)} / 100`; }));
    const read = () => sc.map(x => num(latin(x.value)));
    return { sc, read, nodes: [h('div', { class: 'a-sa-g' }, LD_NOM.map((c, i) => fField(`${c[1]} (25%)`, sc[i], ids[i]))), h('p', { class: 'a-hint' }, 'المجموع: ', tot)] };
  }
  const badScore = v => v.findIndex(n => n === null || n < 0 || n > 25);

  // the team leader: «رشّح لإعداد القادة»
  function leadNominateCard() {
    const el = h('section', { class: 'a-card a-prog', 'aria-labelledby': 'lnc-h', 'data-lead-nominate': '', hidden: true });
    function load(focus) {
      YB.rpc('yb_lead_noms_mine', {}).then(r => {
        if (!r.ok || !r.data) { el.hidden = true; return; }
        const d = r.data, rd = d.round, mine = d.mine || [];
        if (!rd || (!rd.taking && !mine.length)) { el.hidden = true; return; }
        const msg = liveMsg(), fail = progFail(msg);
        const taken = new Set(mine.filter(c => c.status !== 'withdrawn').map(c => c.full_name + '|' + c.team_name));
        const free = (d.members || []).filter(m => !taken.has(m.full_name + '|' + m.team));
        const sid = uid('f'), who = h('select', { id: sid, class: 'a-select', 'data-fk': 'ln-who' }, h('option', { value: '', text: '— اختر عضوًا —' }),
          free.map(m => h('option', { value: m.id, text: `${m.full_name} (${m.team})` })));
        const N = nomScores('ln');
        const rid = uid('f'), why = h('textarea', { id: rid, class: 'a-note-in', rows: 2, maxLength: 400, 'data-fk': 'ln-reason', placeholder: 'مثال: ملتزم بالحضور، يبادر بمساعدة زملائه، ويطبّق قيم الأسبوع.' });
        const form = rd.taking && free.length ? h('form', { class: 'a-form a-ln-f', 'aria-label': 'رشّح عضوًا لإعداد القادة', onsubmit: e => {
          e.preventDefault();
          if (!who.value) return fail({ error: 'pick_member' }, who);
          const v = N.read(), bad = badScore(v);
          if (bad >= 0) return fail({ error: 'score_25' }, N.sc[bad]);
          YB.rpc('yb_lead_nominate', { p: { member_id: who.value, c1: v[0], c2: v[1], c3: v[2], c4: v[3], reason: why.value } }).then(x => {
            if (!x.ok) return fail(x, who);
            say('وصل الترشيح إلى إدارة المشروع.'); load('ln-who');
          });
        } }, fField('العضو المرشّح', who, sid), N.nodes, fField('لماذا ترشّحه؟', why, rid), h('div', { class: 'a-actions' }, submitBtn('رشّح', 'send'))) : null;
        put(el, h('h3', { id: 'lnc-h' }, icon('user-check'), h('span', { text: 'رشّح لإعداد القادة' })),
          h('p', { class: 'a-lead', text: `«${rd.title}»: المرحلة الثانية من مشروع ينابيع، 16 أسبوعًا لقادة الفرق والأعضاء الأكثر تميزًا في الالتزام، تطبيق القيم، المبادرة، والتعاون. يرشح المشرفون المشاركين المتميزين من المرحلة الأولى، وتراجع إدارة المشروع الترشيحات.${rd.apply_until ? ' آخر موعد: ' + arDate(rd.apply_until) + '.' : ''}` }),
          msg, form, !rd.taking ? h('p', { class: 'a-hint', text: 'أُغلق باب الترشيح. تتابع الإدارة المرشّحين.' }) : null,
          mine.length ? [h('h4', { text: 'ترشيحاتي' }), h('ul', { class: 'a-tool-l' }, mine.map(c => h('li', { 'data-lnom': c.id }, h('span', { text: `${c.full_name} (${c.team_name}) — ${c.total} / 100` }),
            chip(LD_ST[c.status] || c.status, LD_TONE[c.status]), c.status === 'nominated' && rd.taking ? armed(btn('اسحب', 'x', 'btn-ghost', null, { 'data-fk': 'ln-del-' + c.id }), 'اضغط مرة أخرى للسحب', () =>
              YB.rpc('yb_lead_remove', { id: c.id }).then(x => { if (!x.ok) return fail(x); say('سُحب الترشيح.'); load('ln-who'); })) : null)))] : null,
          h('p', { class: 'a-hint' }, h('a', { href: 'leaders.html', text: 'خطة المرحلة الثانية كاملة' })));
        el.hidden = false;
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }

  // the admin: one programme round (new, edit, the steps open -> closed -> running -> done)
  function progRoundBox(kind, r, reload, fail) {
    const k = kind === 'strong' ? 'st' : 'ld', ids = { t: uid('f'), a: uid('f'), s: uid('f') };
    const title = h('input', { id: ids.t, maxLength: 100, value: r ? r.title : (kind === 'strong' ? 'المؤمن القوي — الدفعة الأولى' : 'إعداد القادة — الدفعة الأولى'), 'data-fk': `pr-${k}-title` });
    const until = h('input', { id: ids.a, type: 'date', value: (r && r.apply_until) || '', 'data-fk': `pr-${k}-until` });
    const starts = h('input', { id: ids.s, type: 'date', value: (r && r.starts_on) || '', 'data-fk': `pr-${k}-starts` });
    const form = h('form', { class: 'a-form', 'aria-label': r ? 'بيانات الدفعة' : 'دفعة جديدة', onsubmit: e => {
      e.preventDefault();
      YB.rpc('yb_prog_round_save', { p: { kind, title: title.value, apply_until: until.value || null, starts_on: starts.value || null } }).then(x => {
        if (!x.ok) return fail(x, title);
        say(r ? 'حُفظت بيانات الدفعة.' : (kind === 'strong' ? 'فُتح التسجيل في الدفعة الجديدة.' : 'فُتح باب الترشيح.')); reload(r ? `pr-${k}-edit` : `pr-${k}-closed`);
      });
    } }, fField('عنوان الدفعة', title, ids.t), fField(kind === 'strong' ? 'آخر موعد للتسجيل' : 'آخر موعد للترشيح', until, ids.a), fField('يبدأ البرنامج', starts, ids.s),
    h('div', { class: 'a-actions' }, submitBtn(r ? 'احفظ' : (kind === 'strong' ? 'افتح التسجيل' : 'افتح باب الترشيح'), r ? 'check' : 'flag')));
    if (!r) return h('div', { 'data-pr-new': kind }, h('h4', { text: 'دفعة جديدة' }), form);
    const step = (st, label, ic, primary) => {
      const b = btn(label, ic, primary ? 'btn-primary' : 'btn-ghost', null, { 'data-fk': `pr-${k}-${st}` });
      const run = () => YB.rpc('yb_prog_round_status', { kind, status: st }).then(x => { if (!x.ok) return fail(x); say(PR_ROUND[st] + '.'); reload(`pr-${k}-edit`); });
      if (st === 'done') return armed(b, 'اضغط مرة أخرى لإنهاء الدفعة', run);
      b.addEventListener('click', run);
      return b;
    };
    const steps = { open: [step('closed', kind === 'strong' ? 'أغلق التسجيل وابدأ المقابلات' : 'أغلق باب الترشيح وابدأ المراجعة', 'lock', true)],
      closed: [step('running', kind === 'strong' ? 'ابدأ الأسابيع الاثني عشر' : 'ابدأ الأسابيع الستة عشر', 'flag', true), step('open', kind === 'strong' ? 'أعد فتح التسجيل' : 'أعد فتح الترشيح', 'repeat')],
      running: [step('done', 'أنهِ الدفعة', 'award')] }[r.status] || [];
    return h('div', { 'data-pr-round': kind, 'data-pr-status': r.status },
      h('p', { class: 'a-lead', text: `«${r.title}» · ${PR_ROUND[r.status]}${r.apply_until ? ' · آخر موعد: ' + arDate(r.apply_until) : ''}${r.starts_on ? ' · يبدأ: ' + arDate(r.starts_on) : ''}` }),
      h('div', { class: 'a-actions' }, steps),
      h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': `pr-${k}-edit`, text: 'تعديل بيانات الدفعة' }), form),
      kind === 'strong' ? h('p', { class: 'a-hint' }, 'نص الإعلان وخطاب الشراكة جاهزان للنسخ في ', h('a', { href: 'strong.html#y-recruit', text: 'صفحة البرنامج' }), '، ويوجّهان المتقدّمين إلى التسجيل من حساباتهم.') : null);
  }
  // the admin: finished rounds stay for the record until deleted (the title typed to confirm)
  function progDoneBox(kind, list, reload, fail) {
    if (!list || !list.length) return null;
    const k = kind === 'strong' ? 'st' : 'ld';
    return h('details', { class: 'a-plg-past', 'data-pr-done': kind }, h('summary', { 'data-fk': `pr-${k}-past`, text: `الدفعات المنتهية (${list.length})` }),
      list.map(x => {
        const cid = uid('f'), conf = h('input', { id: cid, autocomplete: 'off', 'data-fk': `pr-${k}-del-in-${x.id}`, placeholder: x.title });
        const ready = (x.ready || []).map(c => `${c.full_name} (${c.team_name})${c.medal ? ' — وسام التميز القيادي' : ''}`);
        return h('div', { class: 'a-prog-s', 'data-pr-past': x.id }, h('p', {}, h('b', { text: x.title }), ` — انتهت ${x.done_at ? arDate(String(x.done_at).slice(0, 10)) : ''}`,
          kind === 'strong' ? ` · ${x.apps || 0} طلبًا` : ` · اجتاز ${x.passed || 0}`),
        kind === 'leaders' ? [h('h5', { text: 'قائمة بالجاهزين للمشاركة في فرق ومبادرات مستقبلية تحت الإشراف' }),
          ready.length ? h('ul', { class: 'a-tool-l', 'data-pr-ready': x.id }, ready.map(t => h('li', { text: t }))) : h('p', { class: 'a-hint', text: 'لم يجتز أحد في هذه الدفعة.' }),
          ready.length ? h('div', { class: 'a-actions' }, btn('انسخ القائمة', 'check', 'btn-ghost', async () => say((await copyText(`${x.title}\n` + ready.map(t => '- ' + t).join('\n'))) ? 'نُسخت القائمة.' : 'تعذّر النسخ.'), { 'data-fk': `pr-ld-copy-${x.id}` })) : null] : null,
        fField(`لحذف الدفعة وكل ما فيها نهائيًا اكتب عنوانها: ${x.title}`, conf, cid),
        h('div', { class: 'a-actions' }, armed(btn('احذف الدفعة', 'trash', 'btn-ghost', null, { 'data-fk': `pr-${k}-del-${x.id}` }), 'اضغط مرة أخرى للحذف النهائي', () =>
          YB.rpc('yb_prog_round_delete', { id: x.id, confirm: conf.value }).then(y => { if (!y.ok) return fail(y, conf); say('حُذفت الدفعة.'); reload(`pr-${k}-past`); }))));
      }));
  }

  // the admin: «المؤمن القوي» (rounds, applications and interviews, decisions, groups and mentors, cards, certificates)
  function strongDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-prog', 'aria-labelledby': 'sdk-h', 'data-strong-desk': '', hidden: true });
    const openSet = new Set();
    let filter = 'all', month = 1, review = null;
    function load(focus) {
      YB.rpc('yb_strong_admin', {}).then(r => {
        if (!r.ok || !r.data) return;
        const d = r.data, cur = d.round, apps = d.apps || [], groups = d.groups || [];
        const msg = liveMsg(), fail = progFail(msg);
        const count = s => apps.filter(a => a.status === s).length;
        let body = null;
        if (cur) {
          // groups and mentors
          const gid = { n: uid('f'), m: uid('f') };
          const gName = h('input', { id: gid.n, maxLength: 40, 'data-fk': 'sg-name', placeholder: 'مثال: مجموعة الفجر' });
          const gMail = h('input', { id: gid.m, type: 'email', dir: 'ltr', autocomplete: 'off', 'data-fk': 'sg-mail', placeholder: 'mentor@example.com' });
          let editId = null;
          const gForm = h('form', { class: 'a-form', 'aria-label': 'مجموعة', onsubmit: e => {
            e.preventDefault();
            YB.rpc('yb_strong_group_save', { p: { id: editId, name: gName.value, mentor_email: gMail.value.trim() } }).then(x => {
              if (!x.ok) return fail(x, x.error === 'no_account' ? gMail : gName);
              say('حُفظت المجموعة.'); load('sg-name');
            });
          } }, fField('اسم المجموعة', gName, gid.n), fField('بريد حساب الموجّه التربوي (Mentor)', gMail, gid.m), h('div', { class: 'a-actions' }, submitBtn('احفظ المجموعة', 'check')));
          const groupsBox = h('div', { class: 'a-prog-s', 'data-sdk-groups': '' }, h('h4', { text: 'المجموعات والموجّهون' }),
            h('p', { class: 'a-hint', text: 'مجموعات صغيرة (8–10 شباب) تحت إشراف موجّه تربوي. يحتاج الموجّه حسابًا في الموقع؛ يرى مجموعته ويكتب بطاقة القوة الأسبوعية من حسابه.' }),
            groups.length ? h('ul', { class: 'a-tool-l' }, groups.map(g => h('li', { 'data-sgroup': g.id }, h('span', { text: `${g.name} — ${g.mentor || 'بلا موجّه بعد'}` }), h('b', { text: `${g.members} / 10` }),
              btn('عدّل', null, 'btn-ghost', () => { editId = g.id; gName.value = g.name; gMail.value = g.mentor_email || ''; gName.focus(); }, { 'data-fk': 'sg-edit-' + g.id, 'aria-label': `عدّل ${g.name}` }),
              armed(btn('احذف', 'trash', 'btn-ghost', null, { 'data-fk': 'sg-del-' + g.id, 'aria-label': `احذف ${g.name}` }), 'اضغط مرة أخرى للحذف', () =>
                YB.rpc('yb_strong_group_remove', { id: g.id }).then(x => { if (!x.ok) return fail(x); say('حُذفت المجموعة، وبقي أعضاؤها بلا مجموعة.'); load('sg-name'); }))))) : h('p', { class: 'a-hint', text: 'لا مجموعات بعد.' }),
            gForm);
          // the applications
          const appRow = a => {
            const f = a.form || {}, live = a.status !== 'withdrawn';
            const ivIds = ST_IV.map(() => uid('f')), ivs = ST_IV.map((c, i) => scoreSel(5, a[c[0]], { id: ivIds[i], 'data-fk': `sa-${c[0]}-${a.id}` }));
            const nid = uid('f'), note = h('textarea', { id: nid, class: 'a-note-in', rows: 2, maxLength: 500, 'data-fk': 'sa-note-' + a.id, value: a.interview_note || '' });
            const sum = h('b', { 'data-sa-total': a.id, text: a.iv_total === null || a.iv_total === undefined ? '—' : `${a.iv_total} / 20` });
            const sug = h('span', { text: a.suggested ? ' — ' + ST_SUGGEST[a.suggested] : '' });
            ivs.forEach(s => s.addEventListener('change', () => {
              if (ivs.some(x => x.value === '')) return;
              const t = ivs.reduce((n, x) => n + Number(x.value), 0);
              sum.textContent = `${t} / 20`; sug.textContent = ' — ' + ST_SUGGEST[t >= 15 ? 'accepted' : t >= 11 ? 'waitlist' : 'declined'];
            }));
            const ivForm = h('form', { class: 'a-form a-sa-iv', 'aria-label': 'درجات المقابلة', onsubmit: e => {
              e.preventDefault();
              const empty = ivs.find(s => s.value === '');
              if (empty) return fail({ error: 'iv_all' }, empty);
              YB.rpc('yb_strong_interview', { app_id: a.id, i1: +ivs[0].value, i2: +ivs[1].value, i3: +ivs[2].value, i4: +ivs[3].value, note: note.value }).then(x => {
                if (!x.ok) return fail(x);
                say(`حُفظت المقابلة: ${x.data.total} من 20 — ${ST_SUGGEST[x.data.suggested]}.`); load('sa-open-' + a.id);
              });
            } }, h('h5', { text: 'المقابلة (من 20 درجة)' }), h('div', { class: 'a-sa-g' }, ST_IV.map((c, i) => fField(`${i + 1}. ${c[1]} (5 درجات)`, ivs[i], ivIds[i]))),
            fField('ملاحظات لجنة الفرز', note, nid), h('p', { class: 'a-hint' }, 'المجموع: ', sum, sug), h('div', { class: 'a-actions' }, submitBtn('احفظ المقابلة', 'check')));
            const decide = st => YB.rpc('yb_strong_decide', { app_id: a.id, status: st }).then(x => {
              if (!x.ok) return fail(x);
              say(st === 'submitted' ? 'أُعيد الطلب إلى المراجعة.' : `القرار: ${SA_ADM[st]}. وصل الخبر إلى حساب المتقدّم.`); load('sa-open-' + a.id);
            });
            const decBtns = live ? h('div', { class: 'a-actions', 'data-sa-decide': a.id }, [['accepted', 'اقبل', 'check'], ['waitlist', 'قائمة الانتظار', 'clock'], ['declined', 'اعتذر بلطف', 'x'], ['submitted', 'أعد إلى المراجعة', 'repeat']]
              .filter(z => z[0] !== a.status).map(z => btn(z[1], z[2], z[0] === a.suggested ? 'btn-primary' : 'btn-ghost', () => decide(z[0]), { 'data-fk': `sa-${z[0]}-${a.id}` }))) : null;
            const gsid = uid('f');
            const gsel = a.status === 'accepted' ? h('select', { id: gsid, class: 'a-select', 'data-fk': 'sa-group-' + a.id, onchange: e => {
              const v = e.target.value;
              YB.rpc('yb_strong_assign', { app_id: a.id, group_id: v || null }).then(x => { if (!x.ok) { fail(x); return load('sa-group-' + a.id); } say(v ? 'أُضيف إلى المجموعة.' : 'أُخرج من المجموعة.'); load('sa-group-' + a.id); });
            } }, h('option', { value: '', text: '— بلا مجموعة —' }), groups.map(g => h('option', { value: g.id, selected: g.id === a.group_id, text: `${g.name} (${g.members}/10)` }))) : null;
            return h('details', { class: 'a-plg-past a-sa', 'data-sapp': a.id, 'data-status': a.status, open: openSet.has(a.id), ontoggle: e => { if (e.target.open) openSet.add(a.id); else openSet.delete(a.id); } },
              h('summary', { 'data-fk': 'sa-open-' + a.id }, h('span', { text: `${f.full_name} · ${f.age}` }), ' ', chip(SA_ADM[a.status] || a.status, SA_TONE[a.status]),
                a.iv_total !== null && a.iv_total !== undefined ? chip(`${a.iv_total} / 20`, 'muted') : null),
              infoList([['واتساب', f.whatsapp, 1], ['المنطقة', f.area], ['الدراسة', studyOf(f)], ['رقم ولي الأمر', f.guardian_phone, 1], ['الرياضة', ST_SPORT[f.sport_level]],
                ['الألعاب المفضلة', f.games], ['ملاحظات صحية', f.health_note], ['أكثر المحاور جذباً', ST_AXIS[f.axis_pref]], ['الخبرات التطوعية', f.volunteering],
                ['المهارة المطلوبة', f.skill_goal], ['البريد', a.email, 1]]),
              live ? ivForm : null, decBtns, gsel ? fField('المجموعة', gsel, gsid) : null,
              a.status === 'accepted' ? [h('p', { class: 'a-hint', text: a.pledge_signed_at ? (a.mentor_signed_at ? 'وقّع المشارك والموجّه الميثاق.' : 'وقّع المشارك الميثاق، وبقي توقيع الموجّه.') : 'لم يوقّع المشارك الميثاق بعد.' }),
                strongCardTable(a.card, a.rating), cur.status === 'running' ? [strongAttGrid(a, 'sa', load, fail), strongCardEditor(a, f2 => load(f2), fail)] : null] : null);
          };
          const list = apps.filter(a => filter === 'all' || a.status === filter);
          const accepted = apps.filter(a => a.status === 'accepted');
          // attendance so far: the meetings up to the latest one marked for anyone
          const meets = Math.max(0, ...accepted.flatMap(attOf));
          const attPct = accepted.length && meets ? Math.round(accepted.reduce((n, a) => n + attOf(a).length, 0) / (accepted.length * meets) * 100) : null;
          // strong.txt weeks 4 and 8 (and the close of week 12): «التقييم الشهري ... وتكريم الأكثر انضباطاً»
          let monthBox = null;
          if (accepted.length && cur.status === 'running') {
            const msid = uid('f'), msel = h('select', { id: msid, class: 'a-select', 'data-fk': 'sm-month', onchange: e => { month = Number(e.target.value); load('sm-month'); } },
              ST_MONTH.map((t, i) => h('option', { value: String(i + 1), selected: i + 1 === month, text: t })));
            const top = accepted.map(a => ({ a, m: strongMonths(a.card)[month - 1] })).filter(r => r.m.att || r.m.weeks)
              .sort((x, y) => y.m.att - x.m.att || y.m.s4 - x.m.s4 || y.m.total - x.m.total).slice(0, 5);
            monthBox = h('div', { class: 'a-prog-s', 'data-sdk-month': '' }, h('h4', { text: 'التقييم الشهري وتكريم الأكثر انضباطاً' }),
              h('p', { class: 'a-hint', text: 'يُرتَّب المقبولون بحضور لقاءات الشهر (8 لقاءات)، ثم بمحور «السلوك والانضباط»، ثم بمجموع بطاقة القوة في الشهر. الترتيب اقتراح، والتكريم قرار الفريق.' }),
              fField('الشهر', msel, msid),
              top.length ? h('ul', { class: 'a-tool-l', 'data-sdk-top': '' }, top.map((r, i) => h('li', { 'data-sdk-rank': r.a.id }, h('span', { text: `${i + 1}. ${r.a.form.full_name}` }),
                h('b', { text: `الحضور ${r.m.att} / 8 · الانضباط ${r.m.weeks ? r.m.s4 : '—'} / 20 · البطاقة ${r.m.weeks ? r.m.total : '—'} / 80` })))) :
                h('p', { class: 'a-hint', text: 'لا حضور ولا درجات مسجّلة في هذا الشهر بعد.' }),
              top.length ? h('div', { class: 'a-actions' }, btn(`اطبع شهادات التقدير للأوائل (${Math.min(3, top.length)})`, 'award', 'btn-ghost',
                () => printSheets(top.slice(0, 3).map(r => strongHonour(r.a.form.full_name, cur.title, month)), 'certs'), { 'data-fk': 'sm-honour' })) : null);
          }
          const fsel = h('select', { class: 'a-select', 'aria-label': 'اعرض الطلبات', 'data-fk': 'sa-filter', onchange: e => { filter = e.target.value; load('sa-filter'); } },
            [['all', `الكل (${apps.length})`], ...Object.keys(SA_ADM).map(s => [s, `${SA_ADM[s]} (${count(s)})`])].map(([v, t]) => h('option', { value: v, selected: v === filter, text: t })));
          body = [
            h('ul', { class: 'a-tool-l', 'data-sdk-numbers': '' }, [['الطلبات', apps.length], ['بانتظار المقابلة أو القرار', count('submitted')], ['المقبولون', accepted.length],
              ['قائمة الانتظار', count('waitlist')], ['المجموعات', groups.length], ['المقبولون بلا مجموعة', accepted.filter(a => !a.group_id).length],
              ...(cur.status === 'running' ? [['نسبة الحضور حتى الآن', attPct === null ? '—' : `${attPct}% (${meets} من ${ST_MEETS} لقاءً)`]] : [])]
              .map(([t, v]) => h('li', {}, h('span', { text: t }), h('b', { text: String(v) })))),
            groupsBox, groups.length ? (review = review || strongProjectsReview(true)) : null, monthBox,
            h('div', { class: 'a-prog-s', 'data-sdk-apps': '' }, h('h4', { text: 'الطلبات والمقابلات' }),
              h('p', { class: 'a-hint', text: 'دليل المقابلات السريعة (5 – 7 دقائق). قرار القبول (من 20 درجة): 20–15: قبول مباشر | 14–11: قائمة انتظار / قبول مشروط | أقل من 11: يُعتذر منه بلطف. الاقتراح لا يُلزم اللجنة.' }),
              h('p', {}, h('a', { href: 'strong.html#y-interview', text: 'أسئلة المقابلة وما تراقبه لجنة الفرز' })),
              fsel, list.length ? list.map(appRow) : h('p', { class: 'a-hint', text: 'لا طلبات هنا.' }),
              accepted.length && cur.status === 'running' ? h('div', { class: 'a-actions' }, btn(`اطبع شهادات الإتمام (${accepted.length})`, 'award', 'btn-ghost',
                () => printSheets(accepted.map(a => strongCert(a.form.full_name, cur.title, a.card)), 'certs'), { 'data-fk': 'sa-certs' })) : null)];
        }
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'sdk-h' }, icon('star'), h('span', { text: 'المؤمن القوي' })), chip(cur ? PR_ROUND[cur.status] : 'لا دفعة جارية', cur ? (cur.status === 'running' ? 'ok' : 'brand') : 'muted')),
          h('p', { class: 'a-lead', text: 'برنامج الشباب (17–22 عامًا، 12 أسبوعًا): افتح التسجيل وانشر الإعلان، ثم قيّم المقابلات من 20، وقرّر، ووزّع المقبولين على مجموعات من 8–10 لكل موجّه. الموجّه يكتب بطاقة القوة الأسبوعية.' }),
          msg, progRoundBox('strong', cur, load, fail), body, progDoneBox('strong', d.done, load, fail));
        el.hidden = false;
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }

  // the admin: «إعداد القادة» (rounds, nominations and review, the weekly evaluation, attendance, the final result)
  function leadersDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-prog', 'aria-labelledby': 'ldk-h', 'data-leaders-desk': '', hidden: true });
    const openSet = new Set();
    function load(focus) {
      YB.rpc('yb_lead_admin', {}).then(r => {
        if (!r.ok || !r.data) return;
        const d = r.data, cur = d.round, cs = d.cands || [];
        const msg = liveMsg(), fail = progFail(msg);
        let body = null;
        if (cur) {
          const running = cur.status === 'running';
          const acc = cs.filter(c => c.status === 'accepted'), passed = cs.filter(c => c.result === 'pass');
          const weeks = Math.max(0, ...acc.map(c => Math.max(0, ...(c.attended || []), ...(c.evals || []).map(e => e.week))));
          const attPct = acc.length && weeks ? Math.round(acc.reduce((n, c) => n + (c.attended || []).length, 0) / (acc.length * weeks) * 100) : null;
          // the admin nominates by name (an outstanding member, a graduate of «المؤمن القوي»)
          const nid = { n: uid('f'), t: uid('f'), m: uid('f'), r: uid('f') };
          const nName = h('input', { id: nid.n, maxLength: 80, 'data-fk': 'la-name' }), nTeam = h('input', { id: nid.t, maxLength: 60, 'data-fk': 'la-team' });
          const nMail = h('input', { id: nid.m, type: 'email', dir: 'ltr', autocomplete: 'off', 'data-fk': 'la-mail' });
          const N = nomScores('la');
          const why = h('textarea', { id: nid.r, class: 'a-note-in', rows: 2, maxLength: 400, 'data-fk': 'la-reason' });
          const nomForm = cur.taking ? h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': 'la-open', text: 'رشّح بالاسم' }),
            h('form', { class: 'a-form', 'aria-label': 'ترشيح بالاسم', onsubmit: e => {
              e.preventDefault();
              const v = N.read(), bad = badScore(v);
              if (bad >= 0) return fail({ error: 'score_25' }, N.sc[bad]);
              YB.rpc('yb_lead_nominate', { p: { full_name: nName.value, team_name: nTeam.value, email: nMail.value.trim(), c1: v[0], c2: v[1], c3: v[2], c4: v[3], reason: why.value } }).then(x => {
                if (!x.ok) return fail(x, x.error === 'no_account' ? nMail : nName);
                say('أُضيف المرشّح.'); load('la-open');
              });
            } }, fField('الاسم', nName, nid.n), fField('الفريق أو البرنامج (مثل: المؤمن القوي)', nTeam, nid.t), fField('بريد حسابه إن كان له حساب (ليتابع من حسابه)', nMail, nid.m),
            N.nodes, fField('سبب الترشيح', why, nid.r), h('div', { class: 'a-actions' }, submitBtn('رشّح', 'send')))) : null;
          const candRow = c => {
            const n = c.nomination || {}, att = c.attended || [], ev = c.evals || [];
            const rnid = uid('f'), rnote = h('input', { id: rnid, maxLength: 300, value: c.review_note || '', 'data-fk': 'lc-rnote-' + c.id });
            const review = [fField('ملاحظة المراجعة (اختيارية)', rnote, rnid), h('div', { class: 'a-actions', 'data-lc-review': c.id },
              [['accepted', 'اقبل في البرنامج', 'check'], ['declined', 'لا يُقبل', 'x'], ['nominated', 'أعد للمراجعة', 'repeat']].filter(z => z[0] !== c.status).map(z =>
                btn(z[1], z[2], z[0] === 'accepted' ? 'btn-primary' : 'btn-ghost', () => YB.rpc('yb_lead_review', { id: c.id, status: z[0], note: rnote.value }).then(x => {
                  if (!x.ok) return fail(x); say(`${LD_ST[z[0]]}.`); load('lc-open-' + c.id);
                }), { 'data-fk': `lc-${z[0]}-${c.id}` })))];
            let evalBox = null, attBox = null, applyBox = null, finalBox = null;
            if (running && c.status === 'accepted') {
              const saved = {};
              ev.forEach(e => { saved[e.week] = e; });
              const W = weekScores(16, saved, LD_WEEK, 25, 'le-' + c.id);
              evalBox = h('form', { class: 'a-form', 'aria-label': 'لقاء التقييم القيادي الأسبوعي', onsubmit: e => {
                e.preventDefault();
                const v = W.ins.map(x => num(latin(x.value))), bad = badScore(v);
                if (bad >= 0) return fail({ error: 'score_25' }, W.ins[bad]);
                YB.rpc('yb_lead_eval_save', { id: c.id, week: Number(W.wk.value), c1: v[0], c2: v[1], c3: v[2], c4: v[3], note: W.note.value }).then(x => {
                  if (!x.ok) return fail(x, W.wk);
                  say(`حُفظ تقييم الأسبوع ${W.wk.value}. المتوسط ${pts(x.data && x.data.avg)} من 100.`); load(`le-${c.id}-week`);
                });
              } }, h('h5', { text: 'لقاء التقييم القيادي الأسبوعي' }), h('div', { class: 'a-sa-g' }, fField('الأسبوع', W.wk, W.wid), LD_WEEK.map((q, i) => fField(`${q[1]} (25%)`, W.ins[i], W.ids[i]))),
              fField('ملاحظة المشرف', W.note, W.nid), h('div', { class: 'a-actions' }, submitBtn('احفظ التقييم', 'check')));
              attBox = h('div', { 'data-lc-att': c.id }, h('h5', { text: `الحضور: ${att.length} من 16 لقاءً (المستهدف 90%)` }),
                h('div', { class: 'a-att', role: 'group', 'aria-label': 'حضور اللقاءات التدريبية' }, Array.from({ length: 16 }, (_, i) => {
                  const on = att.includes(i + 1);
                  return btn(String(i + 1), on ? 'check' : null, on ? 'btn-primary' : 'btn-ghost', () => YB.rpc('yb_lead_attend_set', { id: c.id, week: i + 1, present: !on }).then(x => {
                    if (!x.ok) return fail(x); say(`${on ? 'أُلغي' : 'سُجّل'} حضور اللقاء ${i + 1}.`); load(`la-att-${c.id}-${i + 1}`);
                  }), { 'aria-pressed': String(on), 'aria-label': `حضور اللقاء ${i + 1}`, 'data-fk': `la-att-${c.id}-${i + 1}` });
                })));
              if (c.applied) applyBox = h('div', { 'data-lc-apply': c.id }, h('h5', { text: `التطبيقات العملية: ${c.applied.length} (المطلوب 4 على الأقل)` }),
                h('div', { class: 'a-att', role: 'group', 'aria-label': 'التطبيقات العملية' }, LD_APPLY.map(k => { const on = c.applied.includes(k), fk = `la-app-${c.id}-${k}`;
                  return btn(`${k}: ${applyName(k)}`, on ? 'check' : null, on ? 'btn-primary' : 'btn-ghost', () => YB.rpc('yb_lead_apply_set', { id: c.id, week: k, done: !on }).then(x => {
                    if (!x.ok) return fail(x); say(on ? `أُلغي تطبيق الأسبوع ${k}.` : `سُجّل تطبيق الأسبوع ${k}.`); load(fk); }), { 'aria-pressed': String(on), 'data-fk': fk }); })));
              const fid = { p: uid('f'), s: uid('f'), n: uid('f'), m: uid('f') };
              const pOk = h('input', { type: 'checkbox', id: fid.p, checked: !!c.practical_ok, 'data-fk': 'lf-prac-' + c.id }), sOk = h('input', { type: 'checkbox', id: fid.s, checked: !!c.safety_ok, 'data-fk': 'lf-safe-' + c.id });
              const pNote = h('input', { id: fid.n, maxLength: 300, value: c.practical_note || '', 'data-fk': 'lf-note-' + c.id, placeholder: 'مثال: قاد نشاطًا 40 دقيقة بانضباط' });
              const medal = h('input', { type: 'checkbox', id: fid.m, checked: !!c.medal, 'data-fk': 'lf-medal-' + c.id });
              finalBox = h('form', { class: 'a-form', 'aria-label': 'التقييم النهائي', onsubmit: e => {
                e.preventDefault();
                YB.rpc('yb_lead_final', { id: c.id, practical_ok: pOk.checked, safety_ok: sOk.checked, practical_note: pNote.value, medal: medal.checked }).then(x => {
                  if (!x.ok) return fail(x);
                  say(`النتيجة: ${pts(x.data.score)}% — ${x.data.result === 'pass' ? 'اجتاز' : 'لم يجتز بعد'}.`); load('lc-open-' + c.id);
                });
              } }, h('h5', { text: 'التقييم النهائي والتكريم' }), h('p', { class: 'a-hint', text: 'المستوى المقترح للاجتياز: 75% على الأقل، مع اجتياز التطبيق العملي والالتزام بضوابط السلامة.' }),
              h('label', { class: 'a-check', for: fid.p }, pOk, h('span', { text: 'اجتاز الاختبار التطبيقي (قيادة نشاط 30 – 60 دقيقة)' })), fField('ملاحظة على التطبيق العملي', pNote, fid.n),
              h('label', { class: 'a-check', for: fid.s }, sOk, h('span', { text: 'ملتزم بضوابط السلامة' })),
              h('label', { class: 'a-check', for: fid.m }, medal, h('span', { text: 'يستحق وسام التميز القيادي (يُمنح لمن اجتاز فقط)' })), h('div', { class: 'a-actions' }, submitBtn('احسب النتيجة', 'award')));
            }
            return h('details', { class: 'a-plg-past a-sa', 'data-lcand': c.id, 'data-status': c.status, open: openSet.has(c.id), ontoggle: e => { if (e.target.open) openSet.add(c.id); else openSet.delete(c.id); } },
              h('summary', { 'data-fk': 'lc-open-' + c.id }, h('span', { text: `${c.full_name} (${c.team_name})` }), ' ', chip(LD_ST[c.status] || c.status, LD_TONE[c.status]), chip(`الترشيح ${n.total} / 100`, 'muted'),
                c.avg !== null && c.avg !== undefined ? chip(`المتوسط ${pts(c.avg)}`, 'muted') : null, c.result ? chip(c.result === 'pass' ? 'اجتاز' : 'لم يجتز', c.result === 'pass' ? 'ok' : 'warn') : null),
              infoList([...LD_NOM.map(q => [q[1], `${n[q[0]]} / 25`]), ['سبب الترشيح', n.reason], ['رشّحه', n.by], ['البريد', c.email, 1], ['له حساب', c.has_account ? 'نعم: يتابع من حسابه' : 'لا']]),
              review, (c.pages || []).length ? [h('h5', { text: 'دفتر القيادة والأثر' }), leadPages(c.pages)] : null, ev.length ? leadEvalTable(ev) : null, evalBox, attBox, applyBox, finalBox,
              c.result === 'pass' ? h('div', { class: 'a-actions' }, btn(c.medal ? 'اطبع الشهادة والوسام' : 'اطبع الشهادة', 'award', 'btn-ghost', () => printSheets(leadCerts(c, cur.title), 'certs'), { 'data-fk': 'lc-cert-' + c.id })) : null,
              h('div', { class: 'a-actions' }, armed(btn('احذف الترشيح', 'trash', 'btn-ghost', null, { 'data-fk': 'lc-del-' + c.id }), 'اضغط مرة أخرى للحذف', () =>
                YB.rpc('yb_lead_remove', { id: c.id }).then(x => { if (!x.ok) return fail(x); say('حُذف الترشيح.'); load('ld-numbers'); }))));
          };
          body = [h('ul', { class: 'a-tool-l', 'data-ldk-numbers': '', tabindex: '-1', 'data-fk': 'ld-numbers' }, [['المرشحون للبرنامج', `${cs.filter(c => c.status !== 'withdrawn' && c.status !== 'declined').length} (المستهدف 12 – 15)`],
            ['المقبولون في البرنامج', acc.length], ['المؤهلون في نهاية البرنامج', `${passed.length} (المستهدف 8 – 10)`], ['نسبة الحضور', attPct === null ? '—' : `${attPct}% (المستهدف 90 %)`]]
            .map(([t, v]) => h('li', {}, h('span', { text: t }), h('b', { text: String(v) })))),
          nomForm,
          h('div', { class: 'a-prog-s', 'data-ldk-cands': '' }, h('h4', { text: 'المرشحون' }), cs.length ? cs.map(candRow) : h('p', { class: 'a-hint', text: 'لا ترشيحات بعد. يرشّح قادة الفرق أعضاءهم من حساباتهم.' }),
            passed.length ? h('div', { class: 'a-actions' }, btn(`اطبع الشهادات (${passed.length})`, 'award', 'btn-ghost', () => printSheets(passed.flatMap(c => leadCerts(c, cur.title)), 'certs'), { 'data-fk': 'ld-certs' })) : null)];
        }
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'ldk-h' }, icon('user-check'), h('span', { text: 'إعداد القادة — المرحلة الثانية' })), chip(cur ? PR_ROUND[cur.status] : 'لا دفعة جارية', cur ? (cur.status === 'running' ? 'ok' : 'brand') : 'muted')),
          h('p', { class: 'a-lead', text: 'اختيار المتميزين ← تدريبهم ← إشراكهم في التطبيق العملي ← تقييم جاهزيتهم وتوظيف قدراتهم في مشاريع ينابيع القادمة.' }),
          msg, progRoundBox('leaders', cur, load, fail), body, progDoneBox('leaders', d.done, load, fail));
        el.hidden = false;
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }

  // «تقرير الأثر» (competition.txt: 25 - 30 January): the method's indicators against their targets, in lines to copy
  // for partners and sponsors. Totals only: no team is named, no child is named.
  function impactReportCard() {
    const out = h('textarea', { class: 'a-sum-t', rows: 14, 'aria-label': 'تقرير الأثر', 'data-impact-report': '' });
    const msg = h('small', { class: 'a-hint', role: 'status' });
    const kp = h('div', { 'data-impact-kpis': '' });
    const build = () => Promise.all([YB.rpc('yb_attend_board', {}), YB.rpc('yb_survey_board', {}), YB.rpc('yb_activity_board', { week: weekKey() }), adminSubs(), YB.rpc('yb_awards_all', {})]).then(([ab, sv, act, subs, aw]) => {
      const ok = A.teams.filter(t => t.status === 'approved'), people = ok.reduce((n, t) => n + membersOf(t.id).length, 0);
      const ts = ab.ok && ab.data && Array.isArray(ab.data.teams) ? ab.data.teams : null, sum = (rows, k) => rows.reduce((n, t) => n + (Number(t[k]) || 0), 0);
      const acc = id => (subs || []).filter(x => x.team_id === id && x.status === 'accepted').length;
      const rows = [];   // [indicator, target text, value text, state: ok | low | none]
      const add = (name, target, has, value, hit) => rows.push([name, target, has ? value : 'لا بيانات بعد', has ? (hit ? 'ok' : 'low') : 'none']);
      if (ts) {
        const rec = ts.filter(t => t.meetings), pr = sum(ts, 'present'), ex = sum(ts, 'expected'), lh = sum(ts, 'lead_held'), lc = sum(ts, 'lead_came');
        add('نسبة الحضور', '80% فأكثر من اللقاءات', ex > 0, `${pctOf(pr, ex)}% (${sum(ts, 'meetings')} لقاء مسجّل في ${rec.length} من ${ts.length} فريقًا)`, pctOf(pr, ex) >= 80);
        add('استمرارية المشاركة', '85% فأكثر من المسجلين', rec.length > 0, `${pctOf(sum(rec, 'recent'), sum(rec, 'members'))}% حضروا أحد آخر لقاءين`, pctOf(sum(rec, 'recent'), sum(rec, 'members')) >= 85);
        add('حضور القادة لقاءهم الأسبوعي', '90%', lh > 0, `${pctOf(lc, lh)}% (${ab.data.lead_meets} لقاء)`, pctOf(lc, lh) >= 90);
      }
      const three = ok.filter(t => acc(t.id) >= 3).length;
      add('المبادرات الميدانية', '3 مبادرات مكتملة لكل فريق', ok.length > 0, `${three} من ${ok.length} فريقًا أكملت ثلاثًا (المقبول كله: ${ok.reduce((n, t) => n + acc(t.id), 0)})`, ok.length > 0 && three === ok.length);
      if (sv.ok && sv.data) {
        add('رضا أولياء الأمور', '85% فأكثر', sv.data.answers > 0, `${pctOf(sv.data.satisfied, sv.data.answers)}% راضون`, pctOf(sv.data.satisfied, sv.data.answers) >= 85);
        add('استجابة أولياء الأمور', '80% فأكثر', sv.data.parents > 0 && sv.data.answers > 0, `${pctOf(sv.data.answers, sv.data.parents)}% (أجاب ${sv.data.answers} من ${sv.data.parents})`, pctOf(sv.data.answers, sv.data.parents) >= 80);
      }
      const word = { ok: 'تحقق', low: 'دون المستهدف', none: '' };
      const lines = [`تقرير الأثر — مسابقة ينابيع (حتى ${new Date().toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })})`, '',
        'المشاركة', `- الفرق المعتمدة: ${ok.length} من ${EXPECTED} مستهدفة`, `- المشاركون: ${people} (المستهدف 60 – 84)`, '', 'مؤشرات الأثر'];
      rows.forEach(x => lines.push(`- ${x[0]}: ${x[2]} — المستهدف ${x[1]}${word[x[3]] ? ' — ' + word[x[3]] : ''}`));
      lines.push('- إتقان الحفظ والفهم: يُؤخذ من نتائج لجنة التحكيم بعد إعلانها (المستهدف 80% من المشاركين)');
      const ar = act.ok && Array.isArray(act.data) ? act.data : null;
      if (ar) lines.push('', 'القيم والعمل', `- آيات علّمها الأعضاء في حساباتهم: ${sum(ar, 'hifz_sum')}`, `- وعود هذا الأسبوع: كُتب ${sum(ar, 'pledged')} ووُفّي بـ ${sum(ar, 'kept')}`, `- فرق كتبت ميثاقها: ${ar.filter(t => t.pact).length} من ${ar.length}`);
      if (aw.ok && Array.isArray(aw.data)) lines.push(`${ar ? '' : '\nالقيم والعمل\n'}- أوسمة تشجيعية مُنحت: ${aw.data.length}`);
      if (sv.ok && sv.data && (sv.data.notes || []).length) lines.push('', 'مما كتبه أولياء الأمور (بلا أسماء)', ...sv.data.notes.slice(0, 5).map(n => `- «${n}»`));
      lines.push('', 'الدروس المستفادة', '- (يكتبها فريق الإدارة)');
      out.value = lines.join('\n');
      put(kp, h('table', { class: 'a-tg-t' }, h('thead', {}, h('tr', {}, ['المؤشر', 'المستهدف', 'المتحقق', ''].map(x => h('th', { scope: 'col', text: x })))),
        h('tbody', {}, rows.map(x => h('tr', { 'data-kpi': x[3] }, h('th', { scope: 'row', text: x[0] }), h('td', { text: x[1] }), h('td', {}, h('b', { text: x[2] })), h('td', {}, x[3] === 'none' ? null : chip(word[x[3]], x[3] === 'ok' ? 'ok' : 'warn')))))));
    });
    const el = h('section', { class: 'a-card a-adm a-tool-w a-sum', 'aria-labelledby': 'ir-h', 'data-tool-impact': '' }, h('h3', { id: 'ir-h' }, icon('landmark'), h('span', { text: 'تقرير الأثر' })),
      h('p', { class: 'a-lead', text: 'مؤشرات الأثر مقابل مستهدفاتها، من بيانات الموقع. أرقام مجموعة بلا أسماء فرق أو أطفال، للشركاء والداعمين. أضف «الدروس المستفادة» بعد النسخ.' }), kp, out,
      h('div', { class: 'a-actions' }, btn('حدّث التقرير', 'repeat', 'btn-ghost', () => build().then(() => { msg.textContent = 'حُدّث التقرير.'; say(msg.textContent); }), { 'data-fk': 'ir-build' }),
        btn('انسخ', 'check', 'btn-primary', async () => { await build(); msg.textContent = (await copyText(out.value)) ? 'نُسخ التقرير.' : 'تعذّر النسخ. حدّد النص وانسخه يدويًا.'; say(msg.textContent); }, { 'data-fk': 'ir-copy' })), msg);
    build();
    return el;
  }
  /* --- the closing (migration 0023; owner, 20 Nov 2026: certificates and honours, the closing-ceremony show, the weekly
     parent summary). Every card stays hidden on an older backend (the function is missing). Certificates and reports are
     printed from this page (no new window): A4, «حفظ بصيغة PDF» gives a file. */
  const HON_AXIS = { hifz: 'الحفظ', fahm: 'الفهم', tatbiq: 'تطبيق القيم', taawun: 'التعاون', mubadara: 'المبادرة' };
  const honTitle = (k, ax) => (k === 'trip' ? 'رحلة المتميزين' : k === 'leader' ? 'جائزة القائد المتميز' : `وسام التميز في ${HON_AXIS[ax] || ''}`);
  const HO_ERR = Object.assign({}, J_ERR, { already_given: 'مُنح هذا التكريم لهذا الشخص من قبل.', member_not_found: 'اختر عضوًا من الفريق نفسه.', team_not_found: 'الفريق ليس من الفرق المشاركة.',
    no_leader: 'لا قائد مسجّلًا لهذا الفريق.', invalid_data: 'اكتب سبب التكريم بجملة واضحة (3 أحرف على الأقل، 200 على الأكثر).', nothing_to_announce: 'امنح تكريمًا واحدًا على الأقل قبل الإعلان.', not_found: 'لم يعد هذا التكريم موجودًا.' });
  const PLACE_AR = ['', 'المركز الأول', 'المركز الثاني', 'المركز الثالث'], MEDAL = ['', '🥇', '🥈', '🥉'];
  // the competition's own verse (competition.txt, the announcement): printed on every certificate
  const CERT_AYAH = '﴿كَبُرَ مَقْتًا عِندَ اللَّهِ أَن تَقُولُوا مَا لَا تَفْعَلُونَ﴾';
  const COMP_NAME = 'المسابقة الأولى لمشروع ينابيع: حفظ، فهم، تطبيق — سورة الصف';
  const todayAr = () => new Date().toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  const pts = n => { const x = Number(n) || 0; return Number.isInteger(x) ? String(x) : x.toFixed(1); };
  function printSheets(nodes, kind) {
    const old = document.querySelector('.a-print-sheet');
    if (old) old.remove();
    const sheet = h('div', { class: 'a-print-sheet a-ps-' + kind, 'data-print-sheet': kind }, nodes);
    document.body.append(sheet);
    document.documentElement.classList.add('yb-print-sheet');
    const off = () => { document.documentElement.classList.remove('yb-print-sheet'); sheet.remove(); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
  }
  // one certificate (A4 landscape): o = { kind, title, pre, name, line, ayah (optional: the quote under the line) }
  function certNode(o) {
    return h('section', { class: 'a-cert', 'data-cert': o.kind },
      h('div', { class: 'a-cert-in' },
        h('p', { class: 'a-cert-org', text: 'مشروع ينابيع' }),
        h('h2', { class: 'a-cert-t', text: o.title }),
        h('p', { class: 'a-cert-pre', text: o.pre }),
        h('p', { class: 'a-cert-name', text: o.name }),
        h('p', { class: 'a-cert-line', text: o.line }),
        h('p', { class: 'a-cert-ayah', text: o.ayah || CERT_AYAH }),
        h('div', { class: 'a-cert-sign' }, h('span', { text: 'إدارة مشروع ينابيع' }), h('span', { text: 'الجهة الشريكة' })),
        h('p', { class: 'a-cert-date', text: 'حُرّرت في ' + todayAr() })));
  }
  const certPart = p => certNode({ kind: 'part', title: 'شهادة مشاركة', pre: 'تشهد إدارة مشروع ينابيع بمشاركة', name: p.name,
    line: p.is_leader ? `في قيادة ${teamWord(p.team_name)} في ${COMP_NAME}، تقديرًا لتحويل القول إلى عمل.` : `ضمن ${teamWord(p.team_name)} في ${COMP_NAME}، تقديرًا للالتزام والعمل الجماعي.` });
  const certPlace = t => certNode({ kind: 'place', title: 'شهادة تقدير', pre: 'تشهد إدارة مشروع ينابيع بحصول', name: teamWord(t.team_name),
    line: `على ${PLACE_AR[t.rank]} في ${COMP_NAME}، بمجموع ${pts(t.total)} من 100 نقطة.` });
  const certHonour = x => certNode({ kind: 'honour', title: 'شهادة تكريم', pre: 'تشهد إدارة مشروع ينابيع بمنح', name: x.name || '',
    line: `${honTitle(x.kind, x.axis)}${x.kind === 'leader' ? ' في قيادة ' : '، ضمن '}${teamWord(x.team_name)}، في ${COMP_NAME}.` });

  // the honours desk tells the certificates and the ceremony card when an honour is given, taken back or announced
  const honoursChanged = () => document.dispatchEvent(new CustomEvent('yb-honours'));
  const onHonours = (el, fn) => { const f = () => { if (!el.isConnected) { document.removeEventListener('yb-honours', f); return; } fn(); }; document.addEventListener('yb-honours', f); };
  // «الشهادات» (the admin) / «شهاداتي» (everyone else): whatever yb_cert_list allows the person to print
  function certCard(admin) {
    const el = h('section', { class: 'a-card a-crt' + (admin ? ' a-adm a-tool-w' : ''), 'aria-labelledby': 'crt-h', 'data-certs': '', hidden: true });
    if (admin) onHonours(el, () => load());
    const load = () => YB.rpc('yb_cert_list', {}).then(r => {
      if (!r.ok || !r.data || !Array.isArray(r.data.people)) return;
      const d = r.data;
      const part = d.people.map(p => ({ key: 'p-' + p.member_id, label: p.name, sub: teamWord(p.team_name) + (p.is_leader ? ' · القائد' : ''), node: () => certPart(p) }));
      const places = (d.teams || []).filter(t => t.rank >= 1 && t.rank <= 3 && Number(t.total) > 0).map(t => ({ key: 't-' + t.team_id, label: `${MEDAL[t.rank]} ${teamWord(t.team_name)}`, sub: `${PLACE_AR[t.rank]} · ${pts(t.total)} نقطة`, node: () => certPlace(t) }));
      const hons = (d.honours || []).map((x, i) => ({ key: 'h-' + i, label: x.name || '', sub: `${honTitle(x.kind, x.axis)} · ${teamWord(x.team_name)}`, node: () => certHonour(x) }));
      if (!part.length && !places.length && !hons.length) return;
      el.hidden = false;
      const group = (title, items, key, fold) => {
        if (!items.length) return null;
        const list = h('ul', { class: 'a-tool-l a-crt-l' }, items.map(i => h('li', { 'data-cert-row': i.key }, h('div', {}, h('b', { text: i.label }), h('small', { class: 'a-hint', text: i.sub })),
          btn('اطبع', 'printer', 'btn-ghost', () => printSheets([i.node()], 'certs'), { 'data-fk': 'crt-' + i.key, 'aria-label': `اطبع الشهادة: ${i.label}` }))));
        return h('div', { class: 'a-crt-g', 'data-cert-group': key }, h('div', { class: 'a-mf-h' }, h('b', { text: `${title} (${items.length})` }),
          items.length > 1 ? btn('اطبع الكل', 'printer', 'btn-primary', () => printSheets(items.map(i => i.node()), 'certs'), { 'data-fk': 'crt-all-' + key }) : null),
          fold ? h('details', { class: 'a-plg-past' }, h('summary', { 'data-fk': 'crt-open-' + key, text: 'اعرض الأسماء' }), list) : list);
      };
      put(el, h('h3', { id: 'crt-h' }, icon('award'), h('span', { text: admin ? 'الشهادات' : 'شهاداتي' })),
        h('p', { class: 'a-lead', text: admin ? 'شهادة مشاركة لكل عضو، وشهادات المراكز الثلاثة الأولى، وشهادات التكريم. تُطبع على ورق A4 بالعرض؛ اختر «حفظ بصيغة PDF» في نافذة الطباعة لتحصل على ملف.'
          : 'اطبعها أو احفظها ملف PDF من نافذة الطباعة. تصلح للتعليق في البيت أو المدرسة.' }),
        group('شهادات المشاركة', part, 'part', admin && part.length > 6), group('شهادات المراكز', places, 'place'), group('شهادات التكريم', hons, 'honour'),
        !admin && !d.published ? h('p', { class: 'a-hint', 'data-cert-wait': 'place', text: 'تظهر شهادة المركز بعد أن تعلن الإدارة النتائج.' }) : null,
        !admin && !d.announced ? h('p', { class: 'a-hint', 'data-cert-wait': 'honour', text: 'تظهر شهادات التكريم بعد أن تعلنها الإدارة.' }) : null);
    });
    load();
    return el;
  }

  // «التكريمات» (the admin): the five medals, the trip and the outstanding leader, from the numbers the site holds
  const HON_KINDS = [['trip', 'رحلة المتميزين'], ['hifz', 'وسام الحفظ'], ['fahm', 'وسام الفهم'], ['tatbiq', 'وسام تطبيق القيم'], ['taawun', 'وسام التعاون'], ['mubadara', 'وسام المبادرة'], ['leader', 'القائد المتميز']];
  function honoursDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'hod-h', 'data-honours-desk': '', hidden: true });
    let pick = 'trip', open = null;
    const facts = {
      trip: m => [m.held ? `حضر ${m.came} من ${m.held} لقاءات` : 'لا لقاءات مسجّلة', m.pledges ? `وفّى بـ ${m.kept} من ${m.pledges} وعود` : null, m.deed_days ? `${m.deed_days} يوم تطبيق` : null],
      hifz: m => [`${m.hifz} من ${AYAHS} آية`, m.kept ? `وفّى بـ ${m.kept} وعود` : null],
      fahm: m => [`أوسمة الفهم في الموسم: ${(m.awards || {}).fahm || 0}`, `${m.hifz} من ${AYAHS} آية`],
      tatbiq: m => [`${m.deed_days} يوم تطبيق`, `وفّى بـ ${m.kept} من ${m.pledges} وعود`, (m.awards || {}).tatbiq ? `أوسمة التطبيق: ${m.awards.tatbiq}` : null],
      taawun: m => [`أوسمة التعاون في الموسم: ${(m.awards || {}).taawun || 0}`, m.held ? `حضر ${m.came} من ${m.held} لقاءات` : null],
      mubadara: m => [`أوسمة المبادرة في الموسم: ${(m.awards || {}).mubadara || 0}`, m.kept ? `وفّى بـ ${m.kept} وعود` : null],
      leader: l => [l.expected ? `حضور الفريق ${pctOf(l.present, l.expected)}%` : 'لا حضور مسجّل', l.notes ? `${l.notes} صفحة في دفتر القائد` : null, l.review != null ? `تقييم المشرف ${l.review}` : null,
        l.lead_held ? `حضر ${l.lead_came} من ${l.lead_held} لقاءات القادة` : null, l.projects ? `${l.projects} مشروع مقبول` : null]
    };
    const score = {
      trip: m => pctOf(m.came, m.held) * 100 + m.kept * 10 + m.deed_days, hifz: m => m.hifz * 100 + m.kept, fahm: m => ((m.awards || {}).fahm || 0) * 100 + m.hifz,
      tatbiq: m => m.deed_days * 10 + m.kept * 20 + ((m.awards || {}).tatbiq || 0) * 50, taawun: m => ((m.awards || {}).taawun || 0) * 100 + pctOf(m.came, m.held),
      mubadara: m => ((m.awards || {}).mubadara || 0) * 100 + m.kept,
      leader: l => pctOf(l.present, l.expected) + l.notes * 5 + (Number(l.review) || 0) + l.projects * 10 + l.leader_awards * 20 + pctOf(l.lead_came, l.lead_held) / 2
    };
    const NOTE = { fahm: 'لا يسجّل الموقع الفهم لكل عضو؛ الترتيب من أوسمة الفهم التشجيعية ثم الحفظ. القرار لكم بعد رأي لجنة التحكيم.',
      trip: 'الترتيب من الحضور ثم الوفاء بالوعود ثم أيام التطبيق، كما في اللائحة: «الأكثر تميزًا في الحضور والالتزام والمشاركة الفعالة».' };
    function load(focus) {
      Promise.all([YB.rpc('yb_honours_board', {}), YB.rpc('yb_honours_suggest', {})]).then(([b, s]) => {
        if (!b.ok || !b.data || !s.ok || !s.data) return;
        const given = b.data.honours || [], msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const fail = x => { msg.textContent = errMsg(x, HO_ERR); msg.hidden = false; say(msg.textContent); };
        const isLeader = pick === 'leader', axis = isLeader || pick === 'trip' ? null : pick, kind = isLeader ? 'leader' : pick === 'trip' ? 'trip' : 'medal';
        const pool = (isLeader ? s.data.leaders : s.data.members) || [];
        const ranked = pool.map(x => ({ x, s: score[pick](x) })).sort((a, b2) => b2.s - a.s || String(a.x.name).localeCompare(String(b2.x.name), 'ar')).slice(0, 8);
        const has = x => given.some(g => g.kind === kind && (g.axis || null) === axis && (isLeader ? g.team_id === x.team_id : g.member_id === x.member_id));
        const rowKey = x => isLeader ? 'l-' + x.team_id : 'm-' + x.member_id;
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'hod-h' }, icon('trophy'), h('span', { text: 'التكريمات' })), chip(b.data.announced ? 'مُعلنة' : 'غير مُعلنة بعد', b.data.announced ? 'ok' : 'muted')),
          h('p', { class: 'a-lead', text: 'جوائز التميز والقيادة في اللائحة: رحلة المتميزين، وأوسمة التميز الفردي، وجائزة القائد المتميز. تقترح القائمة من بيانات الموسم، والقرار لكم مع سبب يُكتب. تبقى سرية حتى تعلنها.' }),
          h('div', { class: 'a-deed-f', role: 'group', 'aria-label': 'نوع التكريم', 'data-hon-kinds': '' }, HON_KINDS.map(k => h('button', { type: 'button', class: 'a-deed-c', 'aria-pressed': String(k[0] === pick), 'data-fk': 'hon-k-' + k[0],
            onclick: () => { pick = k[0]; open = null; load('hon-k-' + k[0]); } }, k[1]))),
          NOTE[pick] ? h('p', { class: 'a-hint', text: NOTE[pick] }) : null,
          ranked.length ? h('ol', { class: 'a-tool-l a-hon-sug', 'data-hon-suggest': pick }, ranked.map(({ x }) => {
            const k = rowKey(x), done = has(x);
            const form = open === k ? (() => {
              const ta = h('textarea', { rows: 2, maxLength: 200, 'data-fk': 'hon-reason', 'aria-label': 'سبب التكريم' });
              ta.value = facts[pick](x).filter(Boolean).join('، ').slice(0, 200);
              return h('div', { class: 'a-hon-form' }, h('p', { class: 'a-l', text: 'سبب التكريم (تراه الإدارة فقط)' }), ta,
                h('div', { class: 'a-actions' }, btn('أكّد التكريم', 'check', 'btn-primary', ev => { const bt = ev.currentTarget; bt.disabled = true;
                  YB.rpc('yb_honour_give', { kind, team_id: x.team_id, member_id: isLeader ? null : x.member_id, axis, reason: ta.value }).then(y => { bt.disabled = false;
                    if (!y.ok || !y.data || !y.data.ok) return fail(y.ok ? y.data : y);
                    open = null; say(`مُنح «${honTitle(kind, axis)}» لـ ${x.name}.`); load('hon-k-' + pick); honoursChanged(); }); }, { 'data-fk': 'hon-confirm' }),
                  btn('إلغاء', 'x', 'btn-ghost', () => { open = null; load('hon-give-' + k); }, { 'data-fk': 'hon-cancel' })));
            })() : null;
            return h('li', { 'data-hon-row': k, class: done ? 'ok' : '' }, h('div', { class: 'a-mf-h' }, h('div', {}, h('b', { text: x.name }), h('small', { class: 'a-hint', text: teamWord(x.team_name) })),
              done ? chip('مُنح', 'ok') : btn('امنح', 'award', 'btn-ghost', () => { open = k; load('hon-reason'); }, { 'data-fk': 'hon-give-' + k, 'aria-label': `امنح ${honTitle(kind, axis)} لـ ${x.name}` })),
              h('small', { class: 'a-hint', text: facts[pick](x).filter(Boolean).join(' · ') }), form);
          })) : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد.' }), msg,
          h('h4', { class: 'a-hon-h4', text: `الممنوحة (${given.length})` }),
          given.length ? h('ul', { class: 'a-tool-l', 'data-hon-given': '' }, given.map(g => h('li', { 'data-hon-id': g.id }, h('div', { class: 'a-mf-h' }, h('div', {}, h('b', { text: `${honTitle(g.kind, g.axis)}: ${g.name || ''}` }),
            h('small', { class: 'a-hint', text: `${teamWord(g.team_name)} · ${g.reason}` })),
            btn('اسحبه', 'trash', 'btn-ghost', () => YB.rpc('yb_honour_remove', { id: g.id }).then(y => { if (!y.ok || !y.data || !y.data.ok) return fail(y.ok ? y.data : y); say('سُحب التكريم.'); load('hon-k-' + pick); honoursChanged(); }),
              { 'data-fk': 'hon-x-' + g.id, 'aria-label': `اسحب ${honTitle(g.kind, g.axis)} من ${g.name || ''}` })))))
            : h('p', { class: 'a-empty', text: 'لم يُمنح تكريم بعد.' }),
          h('div', { class: 'a-actions' }, btn(b.data.announced ? 'أخفِ التكريمات' : 'أعلن التكريمات (يصل إشعار للجميع)', b.data.announced ? 'lock' : 'megaphone', b.data.announced ? 'btn-ghost' : 'btn-primary', ev => {
            const bt = ev.currentTarget; bt.disabled = true;
            YB.rpc('yb_honours_announce', { announce: !b.data.announced }).then(y => { bt.disabled = false; if (!y.ok || !y.data || !y.data.ok) return fail(y.ok ? y.data : y);
              say(b.data.announced ? 'أُخفيت التكريمات.' : 'أُعلنت التكريمات، ووصل إشعار للجميع.'); load('hon-announce'); honoursChanged(); });
          }, { 'data-fk': 'hon-announce' })),
          h('p', { class: 'a-hint', text: 'إن أردتموها مفاجأة الحفل فأعلنوها بعده: عرض الحفل يقرؤها قبل الإعلان.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }

  // the team's people, once announced: «تكريمات فريقي», their own marked
  function myHonoursCard() {
    const el = h('section', { class: 'a-card a-myh', 'aria-labelledby': 'myh-h', 'data-my-honours': '', hidden: true });
    YB.rpc('yb_my_honours', {}).then(r => {
      if (!r.ok || !r.data || !r.data.announced || !(r.data.honours || []).length) return;
      el.hidden = false;
      put(el, h('h3', { id: 'myh-h' }, icon('trophy'), h('span', { text: 'تكريمات فريقي' })),
        h('ul', { class: 'a-hon-l' }, r.data.honours.map(x => h('li', { class: x.mine ? 'mine' : '', 'data-my-honour': x.kind + (x.axis ? '-' + x.axis : '') },
          h('span', { class: 'a-hon-i', 'aria-hidden': 'true' }, icon(x.kind === 'leader' ? 'flag' : x.kind === 'trip' ? 'route' : 'award')),
          h('div', {}, h('b', { text: honTitle(x.kind, x.axis) }), h('small', { text: `${x.name || ''} · ${teamWord(x.team_name)}` })), x.mine ? chip('لك', 'ok') : null))),
        h('p', { class: 'a-hint', text: 'تجد شهادة التكريم في «شهاداتي».' }));
      FX.reveal(el);
    });
    return el;
  }

  // «عرض حفل الختام» (the admin): a full screen for the hall. Only the admin's own data; nothing here is public.
  function ceremonyCard() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'cer-h', 'data-ceremony-card': '', hidden: true });
    onHonours(el, () => load());
    const load = () => Promise.all([YB.rpc('yb_ceremony', {}), YB.rpc('yb_public_projects', {})]).then(([r, pj]) => {
      if (!r.ok || !r.data) return;
      const d = r.data, rows = pj.ok && Array.isArray(pj.data) ? pj.data.slice(0, 6) : [];
      const first = h('input', { type: 'checkbox', checked: true, 'data-fk': 'cer-first', id: 'cer-first' });
      el.hidden = false;
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'cer-h' }, icon('sparkles'), h('span', { text: 'عرض حفل الختام' })),
        chip(d.published ? 'النتائج مُعلنة' : 'النتائج غير مُعلنة بعد', d.published ? 'ok' : 'warn')),
        h('p', { class: 'a-lead', text: 'عرض بملء الشاشة للحفل: أرقام الموسم، ثم الترتيب من الأخير إلى الأول، ثم التكريمات وأعمال الفرق. التنقل بالنقر أو الأسهم أو المسافة، والخروج بـ Esc. يكشف ما لم يُعلن بعد، فلا تعرضه قبل الحفل.' }),
        h('ul', { class: 'a-tool-l' }, h('li', {}, h('span', { text: 'الفرق' }), h('b', { text: String(d.teams.length) })), h('li', {}, h('span', { text: 'التكريمات' }), h('b', { text: String(d.honours.length) })),
          h('li', {}, h('span', { text: 'أعمال معروضة (بموافقة أولياء الأمور على التصوير)' }), h('b', { text: String(rows.length) }))),
        h('label', { class: 'a-check', for: 'cer-first' }, first, h('span', { text: 'الاسم الأول فقط على الشاشة' })),
        h('div', { class: 'a-actions' }, btn('ابدأ العرض', 'sparkles', 'btn-primary', async ev => {
          const b = ev.currentTarget;
          b.disabled = true;
          const fresh = await YB.rpc('yb_ceremony', {});   // what was given since this card was drawn
          b.disabled = false;
          const dd = fresh.ok && fresh.data ? fresh.data : d;
          let urls = {};
          const paths = [].concat(...rows.map(x => (Array.isArray(x.photos) ? x.photos.slice(0, 1) : [])));
          if (paths.length && YB.signedUrls) { try { const s = await YB.signedUrls('yanabee-submissions', paths, 3600); if (s && s.ok) urls = s.data || {}; } catch (e) { urls = {}; } }
          ceremonyShow(dd, rows, urls, first.checked, b);
        }, { 'data-fk': 'cer-start' })));
    });
    load();
    return el;
  }
  function ceremonyShow(d, projects, urls, firstOnly, back) {
    const nm = s => (firstOnly ? firstName(s) : String(s || ''));
    const n = d.numbers || {}, slides = [];
    slides.push(['title', h('div', { class: 'a-cer-s' }, h('p', { class: 'a-cer-k', text: 'مشروع ينابيع' }), h('h2', { text: 'حفل ختام المسابقة الأولى' }), h('p', { class: 'a-cer-sub', text: 'حفظ، فهم، تطبيق — سورة الصف' }), h('p', { class: 'a-cer-ayah', text: CERT_AYAH }))]);
    const tiles = [['الفرق', n.teams], ['المشاركون', n.members], ['حضور اللقاءات', n.expected ? pctOf(n.present, n.expected) + '%' : null], ['وعود وُفّي بها', n.kept], ['آيات حفظها المشاركون', n.ayahs],
      ['أيام تطبيق', n.deed_days], ['مشاريع ومبادرات', n.projects], ['مستفيدون', n.beneficiaries]].filter(x => x[1] !== null && x[1] !== undefined && Number(String(x[1]).replace('%', '')) > 0);
    if (tiles.length) slides.push(['numbers', h('div', { class: 'a-cer-s a-cer-num' }, h('h2', { text: 'موسمنا بالأرقام' }), h('ul', { class: 'a-cer-n' }, tiles.map(x => h('li', {}, h('b', { text: String(x[1]) }), h('span', { text: x[0] })))))]);
    (d.teams || []).forEach(t => slides.push(['team', h('div', { class: 'a-cer-s a-cer-team' + (t.rank <= 3 ? ' top r' + t.rank : '') }, h('p', { class: 'a-cer-k', text: t.rank <= 3 ? `${MEDAL[t.rank]} ${PLACE_AR[t.rank]}` : `المركز ${t.rank}` }),
      h('h2', { text: teamWord(t.team_name) }), h('p', { class: 'a-cer-pts', text: `${pts(t.total)} من 100 نقطة` }))]));
    (d.honours || []).forEach(x => slides.push(['honour', h('div', { class: 'a-cer-s a-cer-hon' }, h('p', { class: 'a-cer-k', text: honTitle(x.kind, x.axis) }), h('h2', { text: nm(x.name) }), h('p', { class: 'a-cer-sub', text: teamWord(x.team_name) }))]));
    projects.forEach(x => { const ph = (Array.isArray(x.photos) ? x.photos : []).map(p => urls[p]).filter(Boolean)[0];
      slides.push(['project', h('div', { class: 'a-cer-s a-cer-pj' }, ph ? h('img', { src: ph, alt: `صورة من عمل ${teamWord(x.team_name)}: ${x.title}` }) : null, h('p', { class: 'a-cer-k', text: teamWord(x.team_name) }), h('h2', { text: x.title }), x.summary ? h('p', { class: 'a-cer-sub', text: x.summary }) : null)]); });
    slides.push(['end', h('div', { class: 'a-cer-s' }, h('h2', { text: 'شكرًا لكل الفرق والقادة وأولياء الأمور' }), h('p', { class: 'a-cer-sub', text: 'والشكر لكل من جعل القول عملًا' }))]);
    let i = 0;
    const stage = h('div', { class: 'a-cer-stage', 'aria-live': 'polite' }), count = h('span', { class: 'a-cer-c', 'data-cer-count': '' });
    const go = s => { const j = Math.max(0, Math.min(slides.length - 1, i + s)); if (j !== i) { i = j; show(); } };
    const prev = btn('السابق', null, 'btn-ghost', () => go(-1), { 'data-fk': 'cer-prev' });
    const next = btn('التالي', 'arrow-left', 'btn-primary', () => go(1), { 'data-fk': 'cer-next' });
    const show = () => { put(stage, slides[i][1]); stage.setAttribute('data-cer-slide', slides[i][0]); count.textContent = `${i + 1} / ${slides.length}`; prev.disabled = i === 0; next.disabled = i === slides.length - 1; };
    const ov = h('div', { class: 'a-cer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'عرض حفل الختام', 'data-ceremony': '', tabindex: '-1' }, stage,
      h('div', { class: 'a-cer-bar' }, prev, count, next, btn('خروج', 'x', 'btn-ghost', () => close(), { 'data-fk': 'cer-close' })));
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowLeft' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); go(-1); }
    };
    function close() {
      document.removeEventListener('keydown', key, true);
      try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* not fullscreen */ }
      ov.remove(); document.documentElement.classList.remove('a-cer-on');
      if (back && back.isConnected) back.focus();
    }
    stage.addEventListener('click', () => go(1));
    document.addEventListener('keydown', key, true);
    document.body.append(ov);
    document.documentElement.classList.add('a-cer-on');
    show();
    try { if (ov.requestFullscreen) ov.requestFullscreen().catch(() => {}); } catch (e) { /* the overlay already covers the page */ }
    ov.focus();
  }

  // «أسبوع ابني» (the parent): one card per linked child for a chosen week, and a picture to share with the family
  /* 0026: who is who. A parent's link waits for the team leader; an adult player waits for the admin. */
  // the parent: requests still waiting for the leader
  function linkWaitCard() {
    const el = h('section', { class: 'a-card a-lwait', 'data-link-wait': '', hidden: true, 'aria-labelledby': 'lw-h' });
    YB.rpc('yb_link_requests_mine', {}).then(r => {
      const rows = r.ok && Array.isArray(r.data) ? r.data : [];
      if (!rows.length) return;   // nothing waiting, or an older backend
      put(el, h('h3', { id: 'lw-h' }, icon('clock'), h('span', { text: 'بانتظار تأكيد القائد' })),
        h('p', { class: 'a-lead', text: 'يؤكد قائد الفريق أنك ولي أمر الطفل قبل أن تظهر بياناته هنا، حمايةً للأطفال. يصلك تنبيه حين يؤكد.' }),
        h('ul', { class: 'a-lw-l' }, rows.map(x => h('li', {}, h('b', { text: x.child_name }), h('small', { class: 'a-hint', text: ` · ${/^فريق\s/.test(x.team_name) ? '' : 'فريق '}${x.team_name} · منذ ${fmtDate(x.at)}` })))));
      el.hidden = false;
    });
    return el;
  }
  // the leader (their team) and the admin (every team, or a team with no leader account yet): confirm the parents
  function linkRequestsCard(fk, admin) {
    const el = h('section', { class: 'a-card a-lreq', 'data-link-requests': '', hidden: true, 'aria-labelledby': fk + '-h' });
    async function load(msg) {
      const r = await YB.rpc('yb_link_requests_team', {});
      const rows = r.ok && Array.isArray(r.data) ? r.data : [];
      if (!rows.length) { el.hidden = true; if (msg) say(msg); return; }
      put(el, h('h3', { id: fk + '-h' }, icon('user-check'), h('span', { text: 'طلبات أولياء الأمور' }), chip(String(rows.length), 'sun')),
        h('p', { class: 'a-lead', text: 'أكّد أن صاحب الطلب ولي أمر الطفل فعلًا (اتصل به أو اسأل الطفل) قبل الموافقة: الموافقة تتيح له رؤية بيانات الطفل ومتابعته.' }),
        h('ul', { class: 'a-lreq-l' }, rows.map(x => h('li', { class: 'a-lreq-i', 'data-lreq': x.id },
          h('div', {}, h('b', { text: `${x.parent_name || 'ولي أمر'} يطلب متابعة ${x.child_name}` }),
            h('small', { class: 'a-hint', text: [admin ? `فريق ${x.team_name}` : '', fmtDate(x.at), x.other_children ? `مرتبط بـ ${x.other_children} ${x.other_children === 1 ? 'طفل آخر' : 'أطفال آخرين'}` : ''].filter(Boolean).join(' · ') })),
          h('div', { class: 'a-actions' },
            btn('نعم، هو ولي أمره', 'check', 'btn-primary', () => answer(x, true), { 'data-fk': `${fk}-ok-${x.id}` }),
            armed(btn('لا أعرفه', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': `${fk}-no-${x.id}` }), 'اضغط مرة أخرى للرفض', () => answer(x, false)))))));
      el.hidden = false;
      if (msg) say(msg);
    }
    async function answer(x, accept) {
      const r = await YB.rpc('yb_link_answer', { id: x.id, accept });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
      await load(accept ? `أُكّد: صار ${x.parent_name || 'ولي الأمر'} يتابع ${x.child_name}، ووصله تنبيه.` : `رُفض الطلب، ووصل صاحبه تنبيه بذلك.`);
    }
    load();
    return el;
  }
  // the admin: members who said "18 or older" in the player pool
  function adultsDesk() {
    const el = h('section', { class: 'a-card a-adults', 'data-adults': '', hidden: true, 'aria-labelledby': 'ad-h' });
    async function load(msg) {
      const r = await YB.rpc('yb_seek_adults', {});
      const rows = r.ok && Array.isArray(r.data) ? r.data : [];
      if (!rows.length) { el.hidden = true; if (msg) say(msg); return; }
      put(el, h('h3', { id: 'ad-h' }, icon('users'), h('span', { text: 'لاعبون قالوا «18 فأكثر»' }), chip(String(rows.length), 'sun')),
        h('p', { class: 'a-lead', text: 'لا يظهر اللاعب البالغ لقادة الفرق حتى تتأكد من عمره، فلا يتجاوز طفلٌ موافقة وليّ أمره.' }),
        h('ul', { class: 'a-lreq-l' }, rows.map(x => h('li', { class: 'a-lreq-i', 'data-adult': x.user_id },
          h('div', {}, h('b', { text: x.full_name }), h('small', { class: 'a-hint', text: [x.area, fmtDate(x.at)].filter(Boolean).join(' · ') })),
          h('div', { class: 'a-actions' },
            btn('تأكدت: 18 فأكثر', 'check', 'btn-primary', () => answer(x, true), { 'data-fk': `ad-ok-${x.user_id}` }),
            armed(btn('ليس بالغًا', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': `ad-no-${x.user_id}` }), 'اضغط مرة أخرى', () => answer(x, false)))))));
      el.hidden = false;
      if (msg) say(msg);
    }
    async function answer(x, ok) {
      const r = await YB.rpc('yb_seek_adult_confirm', { target: x.user_id, ok });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
      await load(ok ? `ظهر ${x.full_name} لقادة الفرق.` : `أُوقف طلب ${x.full_name}، ووصله تنبيه ليطلب موافقة وليّ أمره.`);
    }
    load();
    return el;
  }
  function parentWeekCard() {
    const el = h('section', { class: 'a-card a-pwk', 'aria-labelledby': 'pwk-h', 'data-parent-week': '', hidden: true });
    let wk = weekKey();
    const weeks = Array.from({ length: 8 }, (_, k) => localDay(new Date(dayOf(weekKey()).getTime() - k * 7 * 86400000 + 12 * 3600000)));
    const wordFor = k => (k === 0 ? 'هذا الأسبوع' : k === 1 ? 'الأسبوع الماضي' : 'أسبوع ' + arDate(weeks[k]));
    const rowsOf = c => [
      ['meet', 'user-check', 'لقاء الفريق', c.meeting === null || c.meeting === undefined ? 'لم يُسجَّل لقاء هذا الأسبوع' : c.meeting ? 'حاضر ✓' : 'غائب', c.meeting ? 'ok' : c.meeting === false ? 'warn' : ''],
      ['pledge', 'hand-heart', 'وعد الأسبوع', c.pledge ? `«${c.pledge.body}» — ${c.pledge.done ? 'وفّى به ✓' : 'لم يُعلَّم الوفاء بعد'}` : c.joined ? 'لم يُكتب وعد هذا الأسبوع' : 'لم ينضم بحساب بعد', c.pledge && c.pledge.done ? 'ok' : ''],
      ['deeds', 'check', 'أيام التطبيق', `${c.deed_days} من 7`, c.deed_days >= 4 ? 'ok' : ''],
      ['hifz', 'star', 'آيات سورة الصف', `${c.hifz} من ${AYAHS}`, c.hifz >= AYAHS ? 'ok' : ''],
      ['attend', 'calendar', 'حضور الموسم', c.held ? `${c.came} من ${c.held} لقاءات` : 'لا لقاءات بعد', c.held && pctOf(c.came, c.held) >= 80 ? 'ok' : ''],
      (c.awards || []).length ? ['award', 'award', 'هذا الأسبوع', c.awards.map(k => 'وسام ' + (AWARD[k] || '')).join('، '), 'ok'] : null].filter(Boolean);
    function load(focus) {
      YB.rpc('yb_parent_week', { week: wk }).then(r => {
        if (!r.ok || !r.data || !r.data.ok || !(r.data.children || []).length) return;
        const sel = h('select', { id: 'pwk-week', 'data-fk': 'pwk-week', onchange: e => { wk = e.target.value; load('pwk-week'); } }, weeks.map((w, k) => h('option', { value: w, selected: w === wk, text: wordFor(k) })));
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'pwk-h' }, icon('calendar'), h('span', { text: 'أسبوع ابني في ينابيع' })), h('label', { class: 'a-pwk-w', for: 'pwk-week' }, h('span', { class: 'sr-only', text: 'الأسبوع' }), sel)),
          r.data.theme ? h('p', { class: 'a-pwk-theme', 'data-pwk-theme': '' }, h('b', { text: 'قيمة الأسبوع: ' + r.data.theme.title }), r.data.theme.body ? h('span', { text: ' — ' + r.data.theme.body }) : null) : null,
          r.data.children.map(c => h('div', { class: 'a-pwk-c', 'data-pwk-child': c.member_id }, h('div', { class: 'a-mf-h' }, h('div', {}, h('b', { text: c.name }), h('small', { class: 'a-hint', text: teamWord(c.team_name) })),
            c.pledge && c.pledge.cheered ? chip('شجّعه القائد', 'ok') : null),
            h('ul', { class: 'a-myw-l' }, rowsOf(c).map(x => h('li', { 'data-pwk': x[0], class: x[4] }, h('span', { class: 'a-myw-i', 'aria-hidden': 'true' }, icon(x[1])), h('div', {}, h('b', { text: x[2] }), h('small', { text: x[3] }))))),
            c.pledge && c.pledge.parent_note ? h('p', { class: 'a-hint', text: `كلمتك له: «${c.pledge.parent_note}»` }) : null,
            h('div', { class: 'a-actions' }, btn('صورة للعائلة', 'download', 'btn-ghost', ev => weekImage(c, r.data, ev.currentTarget), { 'data-fk': 'pwk-img-' + c.member_id, 'aria-label': `صورة أسبوع ${firstName(c.name)} للمشاركة` })))),
          h('p', { class: 'a-hint', text: 'الصورة تحمل الاسم الأول فقط، وتُصنع على جهازك. شاركها مع العائلة كما تحب؛ لا تُرسل إلى أي مكان من تلقاء نفسها.' }));
        if (focus) focusIn(el, focus);
      });
    }
    // a 1080 x 1350 picture drawn on this device (fonts from the site; nothing leaves the device until the parent shares it)
    async function weekImage(c, d, b) {
      b.disabled = true;
      try {
        const F = "'IBM Plex Sans Arabic', 'Readex Pro', sans-serif";
        try { await Promise.all(['700 64px', '500 40px'].map(s => document.fonts.load(`${s} 'IBM Plex Sans Arabic'`, 'ينابيع'))); } catch (e) { /* the system font draws it */ }
        const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
        const x = cv.getContext('2d');
        const g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, '#0a7680'); g.addColorStop(1, '#073b4c');
        x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
        x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.arc(980, 120, 260, 0, Math.PI * 2); x.fill();
        x.direction = 'rtl'; x.textAlign = 'right'; x.fillStyle = '#fff';
        x.font = `500 38px ${F}`; x.fillText('مشروع ينابيع · ' + (d.week === weekKey() ? 'هذا الأسبوع' : 'أسبوع ' + arDate(d.week)), 1000, 130);
        x.font = `700 72px ${F}`; x.fillText(`أسبوع ${firstName(c.name)}`, 1000, 230);
        x.font = `500 40px ${F}`; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText(teamWord(c.team_name), 1000, 295);
        let y = 390;
        const lines = rowsOf(c).filter(r0 => r0[0] !== 'pledge').concat(c.pledge ? [['pledge', '', 'وعد الأسبوع', c.pledge.done ? 'وفّى بوعده ✓' : 'كتب وعده', c.pledge.done ? 'ok' : '']] : []);
        const step = lines.length > 5 ? 128 : 140;   // six rows still leave room for the value of the week
        lines.forEach(r0 => {
          x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); if (x.roundRect) x.roundRect(80, y - 62, 920, 112, 28); else x.rect(80, y - 62, 920, 112); x.fill();
          x.fillStyle = '#fff'; x.font = `700 42px ${F}`; x.textAlign = 'right'; x.fillText(r0[2], 960, y);
          x.textAlign = 'left'; x.font = `500 38px ${F}`; x.fillStyle = r0[4] === 'ok' ? '#b9f6c5' : '#fff';
          x.fillText(String(r0[3]).slice(0, 34), 120, y); y += step;
        });
        x.textAlign = 'right';
        if (d.theme && d.theme.title) { x.fillStyle = '#fff'; x.font = `700 44px ${F}`; x.fillText('قيمة الأسبوع: ' + d.theme.title, 1000, Math.min(y + 20, 1215)); }
        x.font = `500 32px ${F}`; x.fillStyle = 'rgba(255,255,255,.75)'; x.textAlign = 'center'; x.fillText('حفظ، فهم، تطبيق — سورة الصف', 540, 1290);
        const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
        if (!blob) throw new Error('no_image');
        const name = `yanabee-week-${d.week}.png`;   // no name in the file name
        const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: `أسبوع ${firstName(c.name)} في ينابيع` }); say('جاهزة للمشاركة.'); return; } catch (e) { if (e && e.name === 'AbortError') return; }
        }
        const url = URL.createObjectURL(blob), a = h('a', { href: url, download: name, hidden: true });
        document.body.append(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
        say('حُفظت الصورة في جهازك.');
      } catch (e) { say('تعذّر إنشاء الصورة على هذا الجهاز.'); } finally { b.disabled = false; }
    }
    load();
    return el;
  }

  // «تقرير الفريق للجهة الشريكة» (the leader for their team, the admin for any): one printed page, counts only
  function teamReportCard(teamId, teams) {
    const el = h('section', { class: 'a-card a-trep' + (teamId ? '' : ' a-adm a-tool-w'), 'aria-labelledby': 'trep-h', 'data-team-report': '', hidden: true });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const sel = teamId ? null : h('select', { id: 'trep-team', 'data-fk': 'trep-team' }, (teams || []).map(t => h('option', { value: t.id, text: t.name })));
    const PL = { family: 'الأسرة', neighborhood: 'السكن والحي', school: 'المدرسة أو الجامعة' };
    function report(d) {
      const rows = [['الأعضاء', `${d.members} (${d.joined} منهم بحسابات في الموقع)`], ['اللقاءات الأسبوعية المسجّلة', String(d.meetings)],
        ['نسبة الحضور', d.expected ? `${pctOf(d.present, d.expected)}% (المستهدف 80%)` : 'لا بيانات'], ['وعود أسبوعية', `كُتب ${d.pledges}، وُفّي بـ ${d.kept}`],
        ['آيات سورة الصف التي علّمها الأعضاء (مجموع)', String(d.ayahs)], ['أيام تطبيق القيم المسجّلة', String(d.deed_days)], ['أوسمة تشجيعية من الإدارة', String(d.awards)],
        d.honours != null ? ['تكريمات نهائية', String(d.honours)] : null, ['صفحات دفتر القائد', String(d.notes)],
        d.pact ? ['قيمة ميثاق الفريق', PACT_VALUES[PACT_KEYS.indexOf(d.pact)] || d.pact] : null,
        d.rank != null ? ['المركز', `${d.rank} من ${d.teams} — ${pts(d.total)} من 100 نقطة`] : null].filter(Boolean);
      return h('div', { class: 'a-rep', 'data-report': '' }, h('h1', { text: `تقرير ${teamWord(d.team_name)} — مشروع ينابيع` }),
        h('p', { text: `${COMP_NAME}${d.area ? ' · ' + d.area : ''} · حتى ${todayAr()}` }),
        h('table', {}, h('tbody', {}, rows.map(x => h('tr', {}, h('th', { scope: 'row', text: x[0] }), h('td', { text: x[1] }))))),
        h('h2', { text: `المشاريع والمبادرات المقبولة (${d.projects.length})` }),
        d.projects.length ? h('table', {}, h('thead', {}, h('tr', {}, ['العمل', 'المجال', 'التاريخ', 'المستفيدون'].map(x => h('th', { scope: 'col', text: x })))),
          h('tbody', {}, d.projects.map(p => h('tr', {}, h('td', { text: p.title }), h('td', { text: PL[p.place] || '' }), h('td', { text: p.done_on ? arDate(p.done_on) : '' }), h('td', { text: p.beneficiaries != null ? String(p.beneficiaries) : '' })))))
          : h('p', { text: 'لا أعمال مقبولة بعد.' }),
        h('p', { class: 'a-rep-note', text: 'أرقام مجموعة من موقع ينابيع، بلا أسماء الأطفال.' }),
        h('p', { class: 'a-print-sign', text: 'قائد الفريق: ......................    المشرف: ......................    الجهة الشريكة: ......................' }));
    }
    const go = ev => {
      const id = teamId || (sel && sel.value);
      if (!id) return;
      const b = ev.currentTarget; b.disabled = true; msg.hidden = true;
      YB.rpc('yb_team_report', { team_id: id }).then(r => {
        b.disabled = false;
        if (!r.ok || !r.data || !r.data.ok) { msg.textContent = r.ok ? 'الفريق غير معتمد في المسابقة بعد.' : errMsg(r); msg.hidden = false; say(msg.textContent); return; }
        printSheets([report(r.data)], 'report');
      });
    };
    put(el, h('h3', { id: 'trep-h' }, icon('file-text'), h('span', { text: 'تقرير الفريق للجهة الشريكة' })),
      h('p', { class: 'a-lead', text: 'صفحة واحدة للمدرسة أو الجمعية: الحضور والوعود والحفظ والتطبيق والأعمال المقبولة. أرقام فقط، بلا أسماء الأعضاء.' }),
      sel ? h('div', { class: 'a-f' }, h('label', { class: 'a-l', for: 'trep-team', text: 'الفريق' }), sel) : null, msg,
      h('div', { class: 'a-actions' }, btn('اطبع التقرير', 'printer', 'btn-primary', go, { 'data-fk': 'trep-print' })));
    // shown when the backend has 0023 (yb_cert_list answers) and there is a team to report on
    if (teamId || (teams || []).length) YB.rpc('yb_cert_list', {}).then(r => { if (r.ok) el.hidden = false; });
    return el;
  }

  // the judge's oath: given once before the first score. The account keeps it; on an older backend this device does.
  // Wording approved by the owner on 17 Nov 2026 ("just do it"); a new wording only needs this string changed.
  const OATH = 'أقسم بالله العظيم أن أحكّم بالعدل والأمانة، وأن أقول الحق في كل درجة أكتبها، فلا أحابي فريقًا ولا أظلم فريقًا، وأن أكتب سبب كل درجة بصدق، وألا أحكّم فريقًا لي فيه ابن أو قريب، وأن أحفظ سرّ الدرجات حتى تعلن الإدارة النتائج.';
  const OATH_MEANS = ['الدرجة لما رأيته وسمعته فقط، لا لاسم الفريق ولا لمن يقوده.', 'سبب كل درجة يقرؤه الفريق بعد إعلان النتائج، دون اسمك.', 'لا يطّلع أحد على الدرجات قبل أن تعلنها الإدارة.'];

  /* --- privacy (migration 0021): photo consent, a copy of one's data, requests to delete or correct it. The panel
     opens from the header («الخصوصية») or from account.html#privacy; on an older backend it shows the notice only. */
  const PV_ERR = Object.assign({}, J_ERR, { too_many_open: 'لديك طلبان مفتوحان. انتظر رد الإدارة عليهما أولًا.', invalid_data: 'اكتب ما تطلبه بجملة واضحة (5 أحرف على الأقل).', already_decided: 'رُدّ على هذا الطلب من قبل.' });
  const PV_KIND = { delete: 'حذف بياناتي', correct: 'تصحيح بيان', other: 'طلب آخر عن بياناتي' };
  const PV_STATUS = { open: ['قيد المراجعة', 'warn'], done: ['نُفّذ', 'ok'], declined: ['لم يُنفّذ', 'bad'] };
  const PC_WORD = { yes: ['وافق على التصوير والنشر', 'ok'], no: ['لم يوافق على التصوير', 'bad'], pending: ['لم تُعطَ بعد', 'warn'] };
  function downloadJson(obj, name) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
    const a = h('a', { href: url, download: name, hidden: true });
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function privacyPanel() {
    const el = h('section', { class: 'a-card a-priv', hidden: true, id: 'privacy', 'aria-labelledby': 'priv-h', 'data-privacy': '' });
    let open = false;
    const close = () => { el.hidden = true; if (el.onclose) el.onclose(); };
    async function load(focus) {
      const [pc, mine] = await Promise.all([YB.rpc('yb_photo_consent_mine', {}), YB.rpc('yb_privacy_mine', {})]);
      const has = pc.ok && Array.isArray(pc.data), msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const fail = (t, at) => { msg.textContent = t; msg.hidden = false; say(t); if (at) at.focus(); };
      const photo = has && pc.data.length ? h('div', { class: 'a-priv-b', 'data-photo-consent': '' }, h('h4', { text: 'موافقة التصوير والنشر' }),
        h('p', { class: 'a-hint', text: 'منفصلة عن موافقة المشاركة. لا تظهر صور مشاريع الفريق للزوار إلا بعد موافقة أولياء أمور كل القاصرين فيه، وتختفي فور سحب أي موافقة.' }),
        h('ul', { class: 'a-tool-l' }, pc.data.map(r => h('li', { 'data-pc': r.member_id },
          h('div', { class: 'a-mf-h' }, h('b', { text: r.who === 'self' ? `أنا (${r.team})` : `${r.name} (${r.team})` }), chip(PC_WORD[r.photo_consent][0], PC_WORD[r.photo_consent][1])),
          r.can_set ? h('div', { class: 'a-actions' }, ['yes', 'no'].map(v => btn(v === 'yes' ? 'أوافق على التصوير والنشر' : 'لا أوافق', v === 'yes' ? 'check' : 'x', r.photo_consent === v ? 'btn-primary' : 'btn-ghost', () => {
            YB.rpc('yb_photo_consent_set', { member_id: r.member_id, value: v }).then(x => {
              if (!x.ok) return fail(errMsg(x, PV_ERR));
              say(v === 'yes' ? 'حُفظت موافقتك على التصوير والنشر.' : 'حُفظ رفضك للتصوير والنشر. لن تظهر صور الفريق للزوار.');
              load(`pc-${v}-${r.member_id}`);
            });
          }, { 'data-fk': `pc-${v}-${r.member_id}`, 'aria-pressed': String(r.photo_consent === v) }))) : h('small', { class: 'a-hint', text: 'يعطيها وليّ أمرك من حسابه، أو على الاستمارة الورقية لدى إدارة المسابقة.' }))))) : null;
      let reqBox = null;
      if (mine.ok && Array.isArray(mine.data)) {
        const ids = [uid('f'), uid('f')];
        const kind = h('select', { id: ids[0], 'data-fk': 'pv-kind' }, Object.keys(PV_KIND).map(k => h('option', { value: k, text: PV_KIND[k] })));
        const note = h('textarea', { id: ids[1], rows: 2, maxLength: 500, 'data-fk': 'pv-note', placeholder: 'مثال: اسم ابني مكتوب خطأ، والصحيح ...' });
        reqBox = h('div', { class: 'a-priv-b', 'data-privacy-req': '' }, h('h4', { text: 'طلب حذف أو تصحيح' }),
          h('p', { class: 'a-hint', text: 'يصل الطلب إلى إدارة المسابقة، وترد عليه كتابةً خلال 30 يومًا على الأكثر. حذف بيانات مشارك قد يعني خروجه من المسابقة.' }),
          fField('نوع الطلب', kind, ids[0]), fField('التفاصيل', note, ids[1]),
          h('div', { class: 'a-actions' }, btn('أرسل الطلب', 'send', 'btn-primary', e => {
            const b = e.currentTarget;
            if (kind.value !== 'delete' && note.value.trim().length < 5) return fail(PV_ERR.invalid_data, note);
            b.disabled = true;
            YB.rpc('yb_privacy_request', { kind: kind.value, note: note.value || null }).then(x => {
              b.disabled = false;
              if (!x.ok) return fail(errMsg(x, PV_ERR));
              say('وصل طلبك إلى إدارة المسابقة.'); load('pv-send');
            });
          }, { 'data-fk': 'pv-send' })),
          mine.data.length ? h('ul', { class: 'a-tool-l a-apl-l', 'data-privacy-mine': '' }, mine.data.map(q => h('li', { 'data-pv': q.id }, h('div', { class: 'a-mf-h' }, h('b', { text: PV_KIND[q.kind] }), chip(PV_STATUS[q.status][0], PV_STATUS[q.status][1])),
            h('small', { class: 'a-hint', text: 'أُرسل ' + fmtWhen(q.created_at) }), q.note ? h('p', { text: q.note }) : null,
            q.reply ? h('p', { class: 'a-mf-note', 'data-pv-reply': '' }, icon('message'), h('span', { text: 'رد الإدارة: ' + q.reply })) : null))) : null);
      }
      const copy = mine.ok ? h('div', { class: 'a-priv-b' }, h('h4', { text: 'نسخة من بياناتي' }),
        h('p', { class: 'a-hint', text: 'ملف فيه كل ما يحفظه الموقع عنك: الحساب والفريق والوعود والآيات والحضور والمنشورات والطلبات.' }),
        h('div', { class: 'a-actions' }, btn('نزّل نسخة من بياناتي', 'download', 'btn-ghost', () => {
          YB.rpc('yb_my_data', {}).then(x => {
            if (!x.ok || !x.data) return fail(errMsg(x, PV_ERR));
            downloadJson(x.data, `yanabee-my-data-${localDay(new Date())}.json`);
            say('نُزّلت نسخة من بياناتك.');
          });
        }, { 'data-fk': 'pv-copy' }))) : null;
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'priv-h' }, icon('lock'), h('span', { text: 'الخصوصية وبياناتي' })),
          h('button', { type: 'button', class: 'a-link', 'data-fk': 'priv-close', text: 'أغلق', onclick: close })),
        h('p', { class: 'a-lead' }, 'ما يجمعه الموقع، ومن يراه، ومدة حفظه، وحقوقك: ', h('a', { href: 'privacy.html', text: 'الخصوصية وحماية البيانات' }), '.'),
        photo, copy, reqBox, msg);
      if (focus) focusIn(el, focus);
    }
    el.open = () => { el.hidden = false; open = true; load('priv-close').then(() => el.scrollIntoView({ block: 'start' })); };
    el.close = close;
    return el;
  }
  // the admin: «طلبات الخصوصية» (open ones first; an answer is written)
  function privacyDesk(onlyOpen) {
    const el = h('section', { class: 'a-card a-adm a-tool-w a-apl', 'aria-labelledby': 'pvd-h', 'data-privacy-desk': '', hidden: true });
    function load(focus) {
      Promise.all([YB.rpc('yb_privacy_admin', {}), onlyOpen ? Promise.resolve(null) : YB.rpc('yb_notice_board', { version: NOTICE_V })]).then(([r, nb]) => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const openN = r.data.filter(q => q.status === 'open').length;
        if (onlyOpen && !openN) { el.hidden = true; return; }
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'pvd-h' }, icon('lock'), h('span', { text: 'طلبات الخصوصية' })), chip(openN ? `بانتظار الرد: ${openN}` : 'لا طلبات مفتوحة', openN ? 'warn' : 'ok')),
          h('p', { class: 'a-lead', text: 'طلبات حذف البيانات أو تصحيحها. نفّذ الطلب أولًا (عدّل البيان، أو احذف العضو من فريقه)، ثم اكتب الرد: يقرؤه صاحب الطلب. المهلة 30 يومًا. الحسابات مشتركة مع تطبيق آخر، فلا يُحذف الحساب نفسه من هنا.' }),
          nb && nb.ok && nb.data ? meter('قرأ إشعار الخصوصية الحالي ووافق عليه', nb.data.acked, nb.data.accounts, 'notice-acked') : null,
          r.data.length ? h('ul', { class: 'a-tool-l a-apl-l' }, r.data.filter(q => !onlyOpen || q.status === 'open').map(q => {
            const id = uid('f'), why = h('input', { id, type: 'text', maxLength: 500, 'data-fk': 'pvd-why-' + q.id, placeholder: 'مثال: صُحّح الاسم في كشف الفريق.' });
            const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
            const decide = done => {
              if (why.value.trim().length < 5) { msg.textContent = 'اكتب الرد أولًا: يقرؤه صاحب الطلب.'; msg.hidden = false; say(msg.textContent); why.focus(); return; }
              YB.rpc('yb_privacy_close', { id: q.id, done, reply: why.value }).then(x => { if (!x.ok) { msg.textContent = errMsg(x, PV_ERR); msg.hidden = false; say(msg.textContent); return; } say('أُرسل الرد إلى صاحب الطلب.'); load('pvd-refresh'); });
            };
            const due = new Date(new Date(q.created_at).getTime() + 30 * 86400e3);
            return h('li', { 'data-pvd': q.id, class: q.status }, h('div', { class: 'a-mf-h' }, h('b', { text: `${PV_KIND[q.kind]} · ${q.full_name || '—'}` }), chip(PV_STATUS[q.status][0], PV_STATUS[q.status][1])),
              h('small', { class: 'a-hint', dir: 'auto', text: `${q.email || ''} · أُرسل ${fmtWhen(q.created_at)}` }), q.note ? h('p', { text: q.note }) : null,
              q.status === 'open' ? [h('p', { class: 'a-hint', text: (due < new Date() ? 'تجاوز مهلة الرد: كانت ' : 'يُرد عليه قبل ') + fmtWhen(due.toISOString()) }), fField('الرد', why, id), msg,
                h('div', { class: 'a-actions' }, btn('نُفّذ', 'check', 'btn-primary', () => decide(true), { 'data-fk': 'pvd-yes-' + q.id }), btn('لن يُنفّذ', 'x', 'btn-ghost', () => decide(false), { 'data-fk': 'pvd-no-' + q.id }))]
                : h('p', { class: 'a-mf-note' }, icon('message'), h('span', { text: 'الرد: ' + (q.reply || '') })));
          })) : h('p', { class: 'a-hint', text: 'لا طلبات بعد.' }),
          onlyOpen ? null : h('div', { class: 'a-actions' }, btn('حدّث', 'repeat', 'btn-ghost', () => load('pvd-refresh'), { 'data-fk': 'pvd-refresh' })));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }
  // the admin: photo consent per team; record a paper form
  function photoConsentDesk() {
    const el = h('section', { class: 'a-card a-adm a-tool-w', 'aria-labelledby': 'pcd-h', 'data-photo-desk': '', hidden: true });
    let openTeam = null;
    function load(focus) {
      YB.rpc('yb_photo_consent_board', {}).then(r => {
        if (!r.ok || !Array.isArray(r.data)) return;
        const okN = r.data.filter(t => t.public_ok).length;
        el.hidden = false;
        put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'pcd-h' }, icon('image'), h('span', { text: 'موافقات التصوير والنشر' })), chip(`صور ${okN} من ${r.data.length} فرق تظهر للزوار`, okN === r.data.length ? 'ok' : 'warn')),
          h('p', { class: 'a-lead', text: 'لا تظهر صور مشاريع الفريق في الصفحة الرئيسية إلا بعد موافقة أولياء أمور كل القاصرين فيه. يعطيها وليّ الأمر من حسابه؛ سجّل هنا الاستمارات الورقية. العمر غير المعروف يُعامل معاملة القاصر.' }),
          r.data.length ? h('ul', { class: 'a-tool-l a-apl-l' }, r.data.map(t => {
            const d = h('details', { 'data-pc-team': t.team_id, open: openTeam === t.team_id });
            d.addEventListener('toggle', () => { if (d.open) openTeam = t.team_id; });
            d.append(h('summary', { 'data-fk': 'pct-' + t.team_id }, h('b', { text: t.team_name }), ' ', chip(t.public_ok ? 'الصور تظهر للزوار' : t.no ? `رفض ${t.no}` : `تنقص ${t.missing}`, t.public_ok ? 'ok' : 'warn')),
              h('ul', { class: 'a-tool-l' }, (t.rows || []).map(m => h('li', { 'data-pc-row': m.member_id }, h('div', { class: 'a-mf-h' }, h('span', { text: m.name + (m.age === null || m.age === undefined ? ' (العمر غير معروف)' : m.age < 18 ? '' : ' (بالغ)') }), chip(PC_WORD[m.photo_consent][0], PC_WORD[m.photo_consent][1])),
                h('div', { class: 'a-actions' }, [['yes', 'وافق (ورقيًا)'], ['no', 'رفض'], ['pending', 'امسح']].map(([v, label]) => btn(label, v === 'yes' ? 'check' : v === 'no' ? 'x' : 'repeat', 'btn-ghost', () => {
                  YB.rpc('yb_photo_consent_set', { member_id: m.member_id, value: v }).then(x => { if (!x.ok) { say(errMsg(x, PV_ERR)); return; } say(`حُفظ: ${m.name}.`); openTeam = t.team_id; load(`pc-${v}-${m.member_id}`); });
                }, { 'data-fk': `pc-${v}-${m.member_id}`, 'aria-pressed': String(m.photo_consent === v) })))))));
            return h('li', {}, d);
          })) : h('p', { class: 'a-empty', text: 'لا فرق بعد.' }));
        if (focus) focusIn(el, focus);
      });
    }
    load();
    return el;
  }

  // «مسار المسابقة»: the four dates, where today falls, and the phase of the 12-week plan
  function journeyCard() {
    const toStart = daysTo(SEASON.start), toEnd = daysTo(SEASON.end), toGala = daysTo(SEASON.gala);
    const week = toStart > 0 ? 0 : Math.min(12, Math.floor(-toStart / 7) + 1);
    const span = (dayOf(SEASON.end) - dayOf(SEASON.start)) / 86400000;
    const pct = toStart > 0 ? 0 : Math.max(0, Math.min(100, Math.round((span - Math.max(0, toEnd)) / span * 100)));
    const now = toStart > 0 ? `تنطلق المسابقة بعد ${daysWord(toStart)}` : toEnd >= 0 ? `الأسبوع ${week} · بقي ${daysWord(toEnd)} على الختام`
      : toGala >= 0 ? `انتهت المنافسات · حفل الجوائز ${toGala ? 'بعد ' + daysWord(toGala) : 'اليوم'}` : 'اكتملت المسابقة الأولى';
    const MS = [['reg', 'بداية التسجيل'], ['start', 'انطلاق المسابقة'], ['end', 'ختام المسابقة'], ['gala', 'حفل توزيع الجوائز']];
    const nextI = MS.findIndex(m => daysTo(SEASON[m[0]]) >= 0);
    const ph = PHASES.find(p => week >= p[0] && week <= p[1]) || null;
    const fill = h('i', { style: `width:${pct}%` });
    const num = h('b', {});
    FX.countUp(num, `${pct}%`);
    return h('section', { class: 'a-card a-jr', 'aria-labelledby': 'jr-h', 'data-journey': '' },
      h('div', { class: 'a-jr-top' }, h('h3', { id: 'jr-h' }, icon('route'), h('span', { text: 'مسار المسابقة' })), h('span', { class: 'a-jr-pct' }, num)),
      h('p', { class: 'a-jr-now', 'data-journey-now': '', text: now }),
      h('div', { class: 'a-jr-bar', role: 'img', 'aria-label': `مضى ${pct}% من مدة المسابقة` }, fill),
      h('ol', { class: 'a-jr-ms' }, MS.map((m, i) => h('li', { class: i < nextI || nextI < 0 ? 'ok' : i === nextI ? 'now' : '', 'aria-current': i === nextI ? 'step' : null },
        h('span', { class: 'a-jr-dot', 'aria-hidden': 'true' }, i < nextI || nextI < 0 ? icon('check') : null), h('b', { text: m[1] }), h('small', { text: arDate(SEASON[m[0]]) })))),
      h('div', { class: 'a-jr-ph' }, h('small', { text: 'مراحل البرنامج (12 أسبوعًا)' }),
        h('ol', { class: 'a-jr-phl' }, PHASES.map(p => h('li', { class: ph === p ? 'now' : week > p[1] ? 'ok' : '', 'aria-current': ph === p ? 'step' : null },
          h('b', { text: p[2] }), h('small', { text: `الأسابيع ${p[0]} – ${p[1]}` })))),
        ph ? h('p', { class: 'a-hint', text: `الآن: ${ph[3]}` }) : null));
  }

  // «كيف نجمع 100 نقطة؟»: the five axes and their points; the team's own points appear once the results are announced
  function pointsCard() {
    const got = {};
    const total = h('p', { class: 'a-pts-total', hidden: true, 'data-points-total': '' });
    const rows = AXES.map(a => {
      got[a[0]] = h('span', { class: 'a-pts-got', hidden: true });
      return h('li', { class: 'a-pts-r x-' + a[0], 'data-axis': a[0] }, h('details', {},
        h('summary', {}, h('i', { class: 'a-pts-d', 'aria-hidden': 'true' }), h('b', { text: a[1] }), got[a[0]], h('span', { class: 'a-pts-n', text: `${a[2]} نقطة` })),
        h('p', { text: a[3] })));
    });
    const el = h('section', { class: 'a-card a-pts', 'aria-labelledby': 'pts-h', 'data-points': '' },
      h('h3', { id: 'pts-h' }, icon('scale'), h('span', { text: 'كيف يجمع الفريق 100 نقطة؟' })),
      h('div', { class: 'a-pts-bar', 'aria-hidden': 'true' }, AXES.map(a => h('i', { class: 'x-' + a[0], style: `flex-grow:${a[2]}` }, h('span', { text: String(a[2]) })))),
      h('ul', { class: 'a-pts-l' }, rows), total,
      h('p', { class: 'a-hint', text: 'اضغط على أي محور لتعرف المطلوب فيه. أكبر المحاور هو التطبيق: الفعل لا القول.' }));
    el.start = () => YB.rpc('yb_my_scores', {}).then(r => {
      const d = r.ok && r.data, t = d && d.published && Array.isArray(d.teams) ? d.teams[0] : null;
      if (!t) return;
      AXES.forEach(a => { if (t[a[0]] !== null && t[a[0]] !== undefined) { got[a[0]].textContent = `نال فريقك ${fmtPts(t[a[0]])}`; got[a[0]].hidden = false; } });
      total.textContent = `مجموع فريقك: ${fmtPts(t.total)} من 100 · المركز ${t.rank}`;
      total.hidden = false;
    });
    return el;
  }

  // «فكرة اليوم»: one small deed from the five fields of practice; a tick for the days it was done
  function deedCard() {
    const flat = [];
    FIELDS.forEach(f => f[2].forEach((d, i) => flat.push({ key: `${f[0]}-${i}`, field: f[0], fname: f[1], text: d })));
    const dayKey = d => localDay(d);
    const base = Math.floor(today0().getTime() / 86400000);
    let off = 0, only = '';
    const el = h('section', { class: 'a-card a-deed', 'aria-labelledby': 'deed-h', 'data-deed': '' });
    function paint(focus) {
      const pool = only ? flat.filter(x => x.field === only) : flat;
      const cur = pool[(base + off) % pool.length];
      const log = mine.get().deeds || {}, tk = dayKey(new Date());
      const did = (log[tk] || []).includes(cur.key);
      const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(today0().getTime() - (6 - i) * 86400000); return { d, on: (log[dayKey(d)] || []).length > 0 }; });
      const n = days.filter(x => x.on).length;
      put(el, h('h3', { id: 'deed-h' }, icon('hand-heart'), h('span', { text: 'فكرة اليوم: الفعل لا القول' })),
        h('div', { class: 'a-deed-f', role: 'group', 'aria-label': 'مجال التطبيق' }, [['', 'الكل']].concat(FIELDS.map(f => [f[0], f[1]])).map(f =>
          h('button', { type: 'button', class: 'a-deed-c', 'aria-pressed': String(only === f[0]), 'data-fk': 'deed-f-' + (f[0] || 'all'), onclick: () => { only = f[0]; off = 0; paint('deed-f-' + (f[0] || 'all')); } }, f[1]))),
        h('div', { class: 'a-deed-b' + (did ? ' did' : ''), 'aria-live': 'polite' }, h('small', { text: cur.fname }), h('b', { 'data-deed-text': '', text: cur.text })),
        h('div', { class: 'a-actions' },
          btn(did ? 'طبّقتها اليوم' : 'طبّقتها اليوم؟ علّمها', 'check', did ? 'btn-ghost' : 'btn-primary', () => {
            const l = mine.get().deeds || {}, a = l[tk] || [];
            l[tk] = did ? a.filter(k => k !== cur.key) : a.concat(cur.key);
            Object.keys(l).sort().slice(0, -60).forEach(k => delete l[k]);   // keep two months
            mine.set({ deeds: l });
            J.send('yb_deed_mark', { day: tk, done: l[tk].length > 0 });
            if (!did) { say('سُجّل فعل اليوم.'); FX.pulse(el.querySelector('.a-deed-w'), 'fx-tick'); }
            paint('deed-done');
          }, { 'data-fk': 'deed-done', 'aria-pressed': String(did) }),
          btn('فكرة أخرى', 'repeat', 'btn-ghost', () => { off++; paint('deed-next'); }, { 'data-fk': 'deed-next' })),
        h('div', { class: 'a-deed-w' }, h('ol', { class: 'a-deed-days', 'aria-label': 'آخر سبعة أيام' }, days.map(x => h('li', { class: x.on ? 'on' : '' },
          h('span', { 'aria-hidden': 'true', text: x.d.toLocaleDateString('ar', { weekday: 'narrow' }) }), h('span', { class: 'a-sr', text: `${x.d.toLocaleDateString('ar', { weekday: 'long' })}: ${x.on ? 'طبّقت' : 'لا شيء'}` })))),
          h('span', { 'data-deed-count': '', text: `طبّقت في ${n} من آخر 7 أيام` })),
        h('small', { class: 'a-hint', 'data-note': '', text: note15('deed') }));
      if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    paint();
    J.watch(el, () => paint());
    return el;
  }

  // «وعدي هذا الأسبوع» (ميثاق الوعد والالتزام للعضو): one promise the member can keep within the week
  function pledgeCard() {
    const sat = (() => { const d = today0(); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return localDay(d); })();   // the week starts on Saturday
    const el = h('section', { class: 'a-card a-plg', 'aria-labelledby': 'plg-h', 'data-pledge': '' });
    let saveB = null, openPast = false;
    const past = () => {   // «وعودي السابقة»: the weeks before this one, from the account
      const rows = S.has15 && Array.isArray(S.pastP) ? S.pastP : [];
      if (!rows.length) return null;
      const dt = h('details', { class: 'a-plg-past', 'data-pledge-past': '', open: openPast }, h('summary', { 'data-fk': 'plg-past', text: `وعودي السابقة (${rows.length})` }),
        h('ol', {}, rows.map(q => h('li', { class: q.done ? 'done' : '' }, h('small', { text: `أسبوع ${arDate(q.week)} · ${fieldName(q.field)}` }), h('span', { text: q.body }), chip(q.done ? 'وفّيت به' : 'لم يكتمل', q.done ? 'ok' : '')))));
      dt.addEventListener('toggle', () => { openPast = dt.open; });
      return dt;
    };
    function paint(edit, focus) {
      const all = mine.get().pledges || {}, cur = all[sat] || null;
      const kept = S.has15 ? Number(mine.get().kept) || 0 : Object.keys(all).filter(k => all[k].done).length;
      const head = h('div', { class: 'a-plg-top' }, h('h3', { id: 'plg-h' }, icon('star'), h('span', { text: 'وعدي هذا الأسبوع' })), kept ? h('span', { class: 'a-chip ok', 'data-pledge-kept': '', text: `وعود وفّيت بها: ${kept}` }) : null);
      if (!cur || edit) {
        const idF = uid('f'), idT = uid('f');
        const sel = h('select', { id: idF, 'data-fk': 'plg-field' }, FIELDS.map(f => h('option', { value: f[0], selected: !!cur && cur.field === f[0], text: f[1] })));
        const ta = h('textarea', { id: idT, rows: 2, maxLength: 140, 'data-fk': 'plg-text', placeholder: 'مثال: أرتّب غرفتي كل يوم قبل النوم' });
        ta.value = cur ? cur.text : '';
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        put(el, head, h('p', { class: 'a-lead', text: 'اكتب وعدًا واحدًا تقدر أن تنفذه خلال هذا الأسبوع، وتابعه مع قائد فريقك في اللقاء الأسبوعي.' }),
          h('div', { class: 'a-f' }, h('label', { for: idF, class: 'a-l', text: 'في أي مجال؟' }), sel),
          h('div', { class: 'a-f' }, h('label', { for: idT, class: 'a-l', text: 'أعد هذا الأسبوع أن…' }), ta), msg,
          h('div', { class: 'a-actions' }, (saveB = btn('احفظ وعدي', 'check', 'btn-primary', () => {
            const t = ta.value.replace(/\s+/g, ' ').trim().slice(0, 140);
            if (t.length < 5) { msg.textContent = 'اكتب وعدك بجملة قصيرة واضحة.'; msg.hidden = false; say(msg.textContent); ta.focus(); return; }
            const fin = () => {
              const same = !!cur && S.has15 && cur.text === t && cur.field === sel.value;   // the account keeps "kept" when nothing changed
              all[sat] = { field: sel.value, text: t, done: same ? !!cur.done : false, note: (cur && cur.note) || '' };
              Object.keys(all).sort().slice(0, -16).forEach(k => delete all[k]);
              mine.set({ pledges: all });
              say(S.has15 ? 'حُفظ وعدك في حسابك. يراه قائد فريقك ووليّ أمرك.' : 'حُفظ وعدك لهذا الأسبوع.');
              paint(false, 'plg-done');
            };
            if (!S.has15) { fin(); return; }
            saveB.disabled = true;
            YB.rpc('yb_pledge_save', { week: sat, field: sel.value, body: t }).then(r => {
              saveB.disabled = false;
              if (!r.ok) { msg.textContent = errMsg(r, J_ERR); msg.hidden = false; say(msg.textContent); ta.focus(); return; }
              fin();
            });
          }, { 'data-fk': 'plg-save' })), cur ? h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => paint(false, 'plg-edit') }) : null),
          past(), h('small', { class: 'a-hint', 'data-note': '', text: note15('pledge') }));
        if (focus || edit) ta.focus();
        return;
      }
      const fname = (FIELDS.find(f => f[0] === cur.field) || FIELDS[0])[1];
      put(el, head, h('blockquote', { class: 'a-plg-q' + (cur.done ? ' done' : '') }, h('small', { text: fname }), h('p', { 'data-pledge-text': '', text: cur.text })),
        cur.done ? h('p', { class: 'a-plg-ok', role: 'status' }, icon('check'), h('span', { text: 'وفّيت بوعدك هذا الأسبوع. الكلمة أمانة يصدّقها العمل.' })) : null,
        cur.cheer ? h('p', { class: 'a-mf-note cheer', 'data-pledge-cheer': '' }, icon('star'), h('span', { text: 'شجّعك قائد فريقك على هذا الوعد.' })) : null,
        cur.note ? h('p', { class: 'a-mf-note', 'data-pledge-note': '' }, icon('hand-heart'), h('span', { text: 'كلمة من وليّ أمرك: ' + cur.note })) : null,
        h('div', { class: 'a-actions' },
          cur.done ? null : btn('وفّيت بوعدي', 'check', 'btn-primary', () => {
            all[sat].done = true; mine.set({ pledges: all, kept: (Number(mine.get().kept) || 0) + 1 });
            J.send('yb_pledge_done', { week: sat, done: true });
            FX.confetti({ count: 36 }); say('وفّيت بوعدك هذا الأسبوع.');
            paint(false, 'plg-edit');
          }, { 'data-fk': 'plg-done' }),
          btn(cur.done ? 'اكتب وعدًا جديدًا' : 'عدّل الوعد', 'repeat', 'btn-ghost', () => paint(true), { 'data-fk': 'plg-edit' })),
        past(), h('small', { class: 'a-hint', 'data-note': '', text: note15('pledge') }));
      if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    paint();
    J.watch(el, () => paint());
    return el;
  }

  // «حفظي لسورة الصف»: the member ticks the ayahs they have memorised (their own tracker; the recitation is judged in person)
  function surahCard() {
    const el = h('section', { class: 'a-card a-hifz', 'aria-labelledby': 'hifz-h', 'data-hifz': '' });
    function paint(focus) {
      const done = (mine.get().hifz || []).filter(n => n >= 1 && n <= AYAHS);
      const rg = FX.ring(done.length / AYAHS * 100);
      put(el, h('div', { class: 'a-hifz-top' }, h('h3', { id: 'hifz-h' }, icon('star'), h('span', { text: 'حفظي لسورة الصف' })),
        h('span', { class: 'a-bdgs-n' }, rg, h('b', { 'data-hifz-n': '', text: `${done.length} من ${AYAHS}` }))),
        h('p', { class: 'a-lead', text: 'علّم كل آية حفظتها. الفهم لجميع أعضاء الفريق، والتسميع المباشر يقدّمه المرشحان عن الفريق.' }),
        done.length < AYAHS ? h('p', { class: 'a-hint', 'data-hifz-pace': '', text: `المنهجية: مقدار يسير من 1 إلى 3 آيات يوميًا لضمان الإتقان. بآيتين في اليوم تُتمّ الباقي في ${daysWord(Math.ceil((AYAHS - done.length) / 2))}.` }) : null,
        h('div', { class: 'a-hifz-g', role: 'group', 'aria-label': 'آيات سورة الصف' }, Array.from({ length: AYAHS }, (_, i) => {
          const n = i + 1, on = done.includes(n);
          return h('button', { type: 'button', class: 'a-hifz-a' + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': `الآية ${n}`, 'data-fk': 'ayah-' + n, onclick: () => {
            const next = on ? done.filter(x => x !== n) : done.concat(n).sort((a, b) => a - b);
            mine.set({ hifz: next });
            J.send('yb_hifz_set', { ayahs: next });
            if (!on && next.length === AYAHS) { FX.confetti(); say('ما شاء الله! علّمت آيات السورة كلها. راجعها مع قائد فريقك.'); } else say(on ? `أُزيلت علامة الآية ${n}` : `عُلّمت الآية ${n}`);
            paint('ayah-' + n);
          } }, String(n));
        })),
        done.length === AYAHS ? h('p', { class: 'a-plg-ok', role: 'status' }, icon('check'), h('span', { text: 'علّمت آيات السورة كلها. راجعها مع قائد فريقك قبل التسميع.' })) : null,
        h('div', { class: 'a-actions' }, h('a', { class: 'btn btn-ghost btn-sm', href: 'learn.html' }, icon('sparkles'), h('span', { text: 'تعلّم والعب' })),
          h('a', { class: 'btn btn-ghost btn-sm', href: 'quran.html' }, icon('file-text'), h('span', { text: 'حفظ، فهم، تطبيق' }))),
        h('small', { class: 'a-hint', 'data-note': '', text: note15('hifz') }));
      if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    paint();
    J.watch(el, () => paint());
    return el;
  }

  // «الجوائز والأوسمة»: what is announced for the teams and for each participant
  function honorsCard() {
    return h('section', { class: 'a-card a-hon', 'aria-labelledby': 'hon-h', 'data-honors': '' }, h('h3', { id: 'hon-h' }, icon('trophy'), h('span', { text: 'الجوائز والأوسمة' })),
      h('ol', { class: 'a-hon-p', 'aria-label': 'جوائز الفرق' }, [['المركز الأول', '700 $', 'p1'], ['المركز الثاني', '500 $', 'p2'], ['المركز الثالث', '300 $', 'p3']].map(p =>
        h('li', { class: p[2] }, h('span', { 'aria-hidden': 'true', text: { p1: '🥇', p2: '🥈', p3: '🥉' }[p[2]] }), h('small', { text: p[0] }), h('b', { dir: 'ltr', text: p[1] })))),
      h('p', { class: 'a-lead', text: 'التميز في ينابيع لا يُقاس بالفوز فقط، بل بالالتزام وحسن الخلق والمبادرة والعمل الجماعي:' }),
      h('ul', { class: 'a-hon-l' }, HONORS.map(x => h('li', {}, h('span', { class: 'a-hon-i', 'aria-hidden': 'true' }, icon(x[0])), h('div', {}, h('b', { text: x[1] }), h('small', { text: x[2] }))))),
      h('p', { class: 'a-hon-q', text: 'في ينابيع، كل مشارك يستطيع أن يكون متميزًا، وكل قيمة تتحول إلى عمل تستحق التقدير.' }));
  }

  // «أدواتي»: the pages of the site a participant comes back to
  function toolsCard(leader) {
    const T = [['learn.html', 'تعلّم والعب', 'sparkles'], ['quran.html', 'حفظ، فهم، تطبيق', 'star'], ['competition.html', 'لائحة المسابقة', 'file-text'], ['tournament.html', 'لوحة البطولة', 'trophy'],
      ['method.html', 'منهجية التطبيق', 'route'], leader ? ['leaders.html', 'إعداد القادة', 'award'] : null].filter(Boolean);
    return h('section', { class: 'a-card a-tools', 'aria-labelledby': 'tools-h', 'data-tools': '' }, h('h3', { id: 'tools-h' }, icon('grid'), h('span', { text: 'أدواتي' })),
      h('ul', { class: 'a-tools-l' }, T.map(t => h('li', {}, h('a', { class: 'a-tool', href: t[0] }, h('span', { class: 'a-tool-i', 'aria-hidden': 'true' }, icon(t[2])), h('span', { text: t[1] }))))));
  }

  /* ------------------------------------------------------------------ «قيادتي» (the team leader) and «الخطة والمؤشرات» (the admin), from the documents */
  // Leader (method.txt m-roles, m-meeting, m-workshop; competition.txt f-pledge, c-rubric, m-kpis): the week's duties, the
  // 90-minute meeting with a timer, the team's pact, the three initiatives, the workshop's eight activities and a
  // summary to hand to the supervisor. Ticks and the pact stay on the leader's device; no member's name is written.
  const weekKey = () => { const d = today0(); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); return localDay(d); };   // weeks start on Saturday
  const LEAD_TASKS = [['meet', 'حضّر لقاء فريقك الأسبوعي (90 دقيقة)'], ['cards', 'اجمع المهام والبطاقات السلوكية من الأعضاء'], ['follow', 'تابع الإنجاز الأسبوعي للأعضاء'],
    ['summary', 'ارفع ملخص الأسبوع للمشرف'], ['leaders', 'احضر لقاء قادة الفرق مع مسؤولي المبادرة']];
  const MEETING = [[10, 'الاستقبال والمراجعة', 'الترحيب ومراجعة المهمة السابقة'], [25, 'التسميع والتلاوة', 'تصحيح التلاوة وتسميع المقرر'], [20, 'الفهم والاستنباط', 'شرح المعاني واستخراج القيمة التربوية'],
    [20, 'النشاط العملي', 'لعبة أو تطبيق تفاعلي للقيمة'], [10, 'المهمة السلوكية', 'تحديد مهمة منزلية وتوزيع بطاقة المتابعة'], [5, 'التغذية الراجعة', 'تقييم مختصر وختام وتحفيز']];
  const WORKSHOP = [['مواقف في المصداقية', 'مواقف من الحياة اليومية، ونقاش الفرق بين القول والفعل.'], ['صندوق المفقودات', 'صندوق داخل المدرسة أو النادي، بموافقة الإدارة، وشخص مسؤول عنه.'],
    ['ميثاق الوعد والالتزام للفريق', 'يختار الفريق قيمة ويحدد طريقة التطبيق ومن المسؤول ومتى تُنفَّذ.'], ['ميثاق الوعد والالتزام للعضو', 'كل مشارك يكتب وعدًا يقدر أن ينفذه خلال أسبوع، ويُتابَع فيه.'],
    ['أمانة النقل', 'كيف نتأكد من الأخبار قبل نشرها.'], ['الكلمة الطيبة وأثرها', 'كلمات طيبة وتشجيع مع الأهل والأصحاب خلال الأسبوع، ثم نقاش التجربة.'],
    ['مسرحية التوافق السلوكي', 'في ختام النشاط، ويشارك فيها الطلاب.'], ['معرض الأفعال الميدانية', 'عرض ما نفذته الفرق، مع مراعاة موافقات التصوير.']];
  const PACT_VALUES = ['الصدق', 'الأمانة', 'التعاون', 'الاحترام وبر الوالدين', 'النظافة والمسؤولية'];
  const PACT_WHO = ['كل أعضاء الفريق', 'قائد الفريق', 'مساعد القائد', 'مسؤول التنسيق والتوثيق'];
  const checklist = (key, items, fk) => {   // a ticked list kept on the device under key; returns { el, done() }
    const ul = h('ul', { class: 'a-ck' });
    const state = () => mine.get()[key] || {};
    const paint = () => put(ul, items.map(it => {
      const id = uid('f'), on = !!state()[it[0]];
      const cb = h('input', { type: 'checkbox', id, checked: on, 'data-fk': `${fk}-${it[0]}` });
      cb.addEventListener('change', () => { const s = state(); if (cb.checked) s[it[0]] = 1; else delete s[it[0]]; mine.set({ [key]: s }); if (ul.onchange2) ul.onchange2(); });
      return h('li', {}, h('label', { class: 'a-check', for: id }, cb, h('span', {}, h('b', { text: it[1] }), it[2] ? h('small', { text: it[2] }) : null)));
    }));
    paint();
    return { el: ul, done: () => items.filter(it => state()[it[0]]).length, paint, keys: () => items.map(it => it[0]).filter(k => state()[k]) };
  };
  function leadWeekCard(teamId) {
    const key = 'lw-' + weekKey();
    const n = h('b', {}), rg = FX.ring(0);
    let hint = null;
    const ck = checklist(key, LEAD_TASKS, 'lw');
    const sync = () => { n.textContent = `${ck.done()} من ${LEAD_TASKS.length}`; rg.set(ck.done() / LEAD_TASKS.length * 100); };
    ck.el.onchange2 = () => { sync(); if (teamId) J.send('yb_lead_week_set', { team_id: teamId, week: weekKey(), tasks: ck.keys() }); if (ck.done() === LEAD_TASKS.length) { FX.confetti({ count: 30 }); say('أنجزت مهام القائد لهذا الأسبوع.'); } };
    sync();
    const el = h('section', { class: 'a-card a-lw', 'aria-labelledby': 'lw-h', 'data-lead-week': '' },
      h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'lw-h' }, icon('check'), h('span', { text: 'مهامي هذا الأسبوع' })), h('span', { class: 'a-bdgs-n', 'data-lead-week-n': '' }, rg, n)),
      ck.el, (hint = h('small', { class: 'a-hint', 'data-note': '', text: 'تبدأ قائمة جديدة كل سبت. ' + DEVICE_NOTE })));
    el.done = () => ck.done();
    if (teamId) teamBoard(teamId).then(b => {
      if (!b) return;
      const sv = Array.isArray(b.lead_tasks) ? b.lead_tasks : [];
      if (sv.length || !ck.done()) mine.set({ [key]: sv.reduce((m, k) => { m[k] = 1; return m; }, {}) });
      else J.send('yb_lead_week_set', { team_id: teamId, week: weekKey(), tasks: ck.keys() });   // ticked before the account kept them
      hint.textContent = 'تبدأ قائمة جديدة كل سبت. ' + note15('lw');
      ck.paint(); sync();
    });
    return el;
  }
  // the weekly meeting: the six parts of the 90 minutes, and a timer that walks through them
  function meetingCard() {
    const el = h('section', { class: 'a-card a-meet', 'aria-labelledby': 'meet-h', 'data-meeting': '' });
    const total = MEETING.reduce((s, m) => s + m[0], 0) * 60;
    let timer = 0;
    const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const stopT = () => { if (timer) { clearInterval(timer); timer = 0; } };
    function paint(focus) {
      const t0 = mine.get().meet || 0, on = t0 && (Date.now() - t0) / 1000 < total;
      stopT();
      const list = h('ol', { class: 'a-meet-l' }, MEETING.map((m, i) => h('li', { 'data-meet-part': String(i) }, h('span', { class: 'a-meet-m', text: `${m[0]} د` }), h('div', {}, h('b', { text: m[1] }), h('small', { text: m[2] })))));
      const now = h('div', { class: 'a-meet-now', hidden: !on, 'data-meet-now': '' });
      const bar = h('i', {});
      const tick = () => {
        const el2 = Math.floor((Date.now() - (mine.get().meet || 0)) / 1000);
        if (el2 >= total) { mine.set({ meet: 0 }); say('انتهى وقت اللقاء.'); paint(); return; }
        let acc = 0, idx = 0;
        for (; idx < MEETING.length; idx++) { if (el2 < acc + MEETING[idx][0] * 60) break; acc += MEETING[idx][0] * 60; }
        const left = acc + MEETING[idx][0] * 60 - el2;
        if (now.dataset.i !== String(idx)) { if (now.dataset.i !== undefined) say(`الآن: ${MEETING[idx][1]}`); now.dataset.i = String(idx); }
        put(now, h('small', { text: `الفقرة ${idx + 1} من ${MEETING.length}` }), h('b', { text: MEETING[idx][1] }), h('span', { class: 'a-meet-t', role: 'timer', dir: 'ltr', text: fmt(left) }),
          h('small', { text: idx + 1 < MEETING.length ? `التالي: ${MEETING[idx + 1][1]}` : 'آخر فقرة' }));
        bar.style.width = `${Math.round(el2 / total * 100)}%`;
        list.querySelectorAll('li').forEach((li, i) => { li.className = i < idx ? 'ok' : i === idx ? 'now' : ''; });
      };
      const skip = () => {   // jump to the start of the next part
        const el2 = (Date.now() - mine.get().meet) / 1000;
        let acc = 0;
        for (const m of MEETING) { acc += m[0] * 60; if (el2 < acc) break; }
        mine.set({ meet: Date.now() - acc * 1000 });
        tick();
      };
      put(el, h('h3', { id: 'meet-h' }, icon('clock'), h('span', { text: 'لقاء الفريق الأسبوعي (90 دقيقة)' })), now,
        on ? h('div', { class: 'a-jr-bar a-meet-bar', 'aria-hidden': 'true' }, bar) : null, list,
        h('div', { class: 'a-actions' },
          on ? btn('الفقرة التالية', 'arrow-left', 'btn-primary', skip, { 'data-fk': 'meet-next' }) : btn('ابدأ اللقاء', 'clock', 'btn-primary', () => { mine.set({ meet: Date.now() }); say('بدأ اللقاء: ' + MEETING[0][1]); paint('meet-next'); }, { 'data-fk': 'meet-start' }),
          on ? btn('أنهِ اللقاء', 'x', 'btn-ghost', () => { mine.set({ meet: 0 }); say('أُنهي اللقاء.'); paint('meet-start'); }, { 'data-fk': 'meet-stop' }) : null));
      if (on) { tick(); timer = setInterval(tick, 1000); mdayStops('meet', stopT); }
      if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    paint();
    return el;
  }
  // «ميثاق الفريق»: one value, how, who (a role, never a name) and when
  function pactCard(teamId) {
    const el = h('section', { class: 'a-card a-pact', 'aria-labelledby': 'pact-h', 'data-pact': '' });
    const args = p => ({ team_id: teamId, value: PACT_KEYS[Math.max(0, PACT_VALUES.indexOf(p.value))], how: p.how, who: WHO_KEYS[Math.max(0, PACT_WHO.indexOf(p.who))], when_text: p.when || null });
    let editing = false, saveB = null;
    function paint(edit, focus) {
      const cur = mine.get().pact || null;
      editing = !cur || !!edit;
      const head = h('h3', { id: 'pact-h' }, icon('hand-heart'), h('span', { text: 'ميثاق الفريق' }));
      if (!cur || edit) {
        const ids = [uid('f'), uid('f'), uid('f'), uid('f')];
        const val = h('select', { id: ids[0], 'data-fk': 'pact-value' }, PACT_VALUES.map(v => h('option', { value: v, selected: !!cur && cur.value === v, text: v })));
        const how = h('textarea', { id: ids[1], rows: 2, maxLength: 160, 'data-fk': 'pact-how', placeholder: 'مثال: ننظّف ساحة الحي معًا مرة كل أسبوع' });
        how.value = cur ? cur.how : '';
        const who = h('select', { id: ids[2], 'data-fk': 'pact-who' }, PACT_WHO.map(v => h('option', { value: v, selected: !!cur && cur.who === v, text: v })));
        const when = h('input', { id: ids[3], type: 'text', maxLength: 60, 'data-fk': 'pact-when', placeholder: 'مثال: كل جمعة بعد العصر', value: cur ? cur.when : '' });
        const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
        const f = (id, label, node) => h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: label }), node);
        put(el, head, h('p', { class: 'a-lead', text: 'يختار الفريق قيمة واحدة، ويحدد طريقة تطبيقها، ومن المسؤول، ومتى تُنفَّذ.' }),
          f(ids[0], 'القيمة', val), f(ids[1], 'كيف نطبقها؟', how), f(ids[2], 'من المسؤول؟ (دور، لا اسم)', who), f(ids[3], 'متى؟', when), msg,
          h('div', { class: 'a-actions' }, (saveB = btn('احفظ الميثاق', 'check', 'btn-primary', () => {
            const t = how.value.replace(/\s+/g, ' ').trim();
            if (t.length < 5) { msg.textContent = 'اكتب طريقة التطبيق بجملة قصيرة واضحة.'; msg.hidden = false; say(msg.textContent); how.focus(); return; }
            const next = { value: val.value, how: t.slice(0, 160), who: who.value, when: when.value.replace(/\s+/g, ' ').trim().slice(0, 60) };
            const fin = () => { mine.set({ pact: next }); say(S.has15 && teamId ? 'حُفظ ميثاق الفريق. يراه أعضاء الفريق الآن.' : 'حُفظ ميثاق الفريق.'); paint(false, 'pact-edit'); };
            if (!S.has15 || !teamId) { fin(); return; }
            saveB.disabled = true;
            YB.rpc('yb_pact_save', args(next)).then(r => {
              saveB.disabled = false;
              if (!r.ok) { msg.textContent = errMsg(r, J_ERR); msg.hidden = false; say(msg.textContent); how.focus(); return; }
              if (S.tbP) delete S.tbP[teamId];
              fin();
            });
          }, { 'data-fk': 'pact-save' })), cur ? h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => paint(false, 'pact-edit') }) : null),
          h('small', { class: 'a-hint', 'data-note': '', text: teamId ? note15('pact') : DEVICE_NOTE }));
        if (focus || edit) how.focus();
        return;
      }
      put(el, head, h('dl', { class: 'a-pact-d' }, [['القيمة', cur.value], ['كيف نطبقها؟', cur.how], ['من المسؤول؟', cur.who], ['متى؟', cur.when || '—']].map(r => h('div', {}, h('dt', { text: r[0] }), h('dd', { text: r[1] })))),
        h('div', { class: 'a-actions' }, btn('عدّل الميثاق', 'repeat', 'btn-ghost', () => paint(true), { 'data-fk': 'pact-edit' })), h('small', { class: 'a-hint', 'data-note': '', text: teamId ? note15('pact') : DEVICE_NOTE }));
      if (focus) { const f2 = el.querySelector(`[data-fk="${focus}"]`); if (f2) f2.focus({ preventScroll: true }); }
    }
    paint();
    if (teamId) teamBoard(teamId).then(b => {
      if (!b) return;
      const loc = mine.get().pact, a = document.activeElement;
      if (b.pact) mine.set({ pact: { value: PACT_VALUES[PACT_KEYS.indexOf(b.pact.value)] || PACT_VALUES[0], how: b.pact.how, who: PACT_WHO[WHO_KEYS.indexOf(b.pact.who)] || PACT_WHO[0], when: b.pact.when || '' } });
      else if (loc) J.send('yb_pact_save', args(loc));   // written before the account kept it
      if (!(editing && a && el.contains(a))) paint();
    });
    return el;
  }
  // «مبادرات الفريق»: three completed field initiatives a team (m-kpis), and how the 45 points are judged
  function initiativesCard(t) {
    const el = h('section', { class: 'a-card a-init', 'aria-labelledby': 'init-h', 'data-initiatives': '' });
    const paint = rows => {
      const acc = rows ? rows.filter(x => x.status === 'accepted').length : 0, sent = rows ? rows.length : 0;
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'init-h' }, icon('image'), h('span', { text: 'مبادرات الفريق' })), h('span', { class: 'a-bdgs-n' }, FX.ring(Math.min(acc, 3) / 3 * 100), h('b', { 'data-init-n': '', text: `${Math.min(acc, 3)} من 3` }))),
        h('p', { class: 'a-lead', text: t.status === 'approved' ? `المستهدف ثلاث مبادرات عملية مكتملة لكل فريق، ومشروع تطبيقي واحد موثّق على الأقل. أرسلتم ${sent}، وقُبل ${acc}.` : 'تُفتح المشاريع والمبادرات بعد اعتماد الفريق. المستهدف ثلاث مبادرات عملية مكتملة لكل فريق.' }),
        h('ul', { class: 'a-init-r', 'aria-label': 'تقييم محور التطبيق (45 نقطة)' }, [['مشاركة أعضاء الفريق وتوزيع الأدوار', 10], ['التنفيذ الفعلي للمشروع', 30], ['توثيق النتائج والأثر', 5]].map(r => h('li', {}, h('span', { text: r[0] }), h('b', { text: `${r[1]} نقطة` })))),
        t.status === 'approved' ? h('div', { class: 'a-actions' }, btn('افتح المشاريع والمبادرات', 'arrow-left', 'btn-ghost', () => goSec('projects'), { 'data-fk': 'init-go' })) : null);
    };
    paint(null);
    el.accepted = 0;
    el.start = () => { if (t.status === 'approved') subsOf(t.team_id).then(rows => { el.accepted = rows ? rows.filter(x => x.status === 'accepted').length : 0; paint(rows); }); };
    return el;
  }
  function workshopCard() {
    const ck = checklist('ws', WORKSHOP.map((w, i) => ['w' + i, w[0], w[1]]), 'ws');
    const n = h('b', {});
    const sync = () => { n.textContent = `${ck.done()} من ${WORKSHOP.length}`; };
    ck.el.onchange2 = sync; sync();
    return h('section', { class: 'a-card a-ws', 'aria-labelledby': 'ws-h', 'data-workshop': '' },
      h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'ws-h' }, icon('sparkles'), h('span', { text: 'ورشة «الفعل لا القول»' })), h('span', { class: 'a-bdgs-n', 'data-workshop-n': '' }, n)),
      h('p', { class: 'a-lead', text: 'ثمانية أنشطة لتطبيق قيم الصدق والأمانة. علّم ما نفّذه فريقك.' }), ck.el, h('small', { class: 'a-hint', text: DEVICE_NOTE }));
  }
  // «ملخص الأسبوع للمشرف»: numbers only, no member's name
  function leadSummaryCard(o) {
    const out = h('textarea', { class: 'a-sum-t', rows: 7, readOnly: true, 'aria-label': 'ملخص الأسبوع', 'data-lead-summary': '' });
    const msg = h('small', { class: 'a-hint', role: 'status' });
    const build = () => {
      const d = o();
      const pact = mine.get().pact;
      out.value = [`ملخص فريق ${d.team} — ${new Date().toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        `حالة الفريق: ${d.status}`, `الأعضاء: ${d.members} من ${MAX}`, `موافقات أولياء الأمور: ${d.minors ? `${d.got} من ${d.minors}` : 'لا قاصرين'}`,
        `المبادرات المقبولة: ${d.accepted} من 3`, `مهام القائد هذا الأسبوع: ${d.tasks} من ${LEAD_TASKS.length}`,
        d.follow ? `وعود الأعضاء هذا الأسبوع: كتبها ${d.follow.pledged} من ${d.follow.members}، ووفّى بها ${d.follow.kept}` : null,
        pact ? `ميثاق الفريق: ${pact.value}، ${pact.how} (${pact.who}${pact.when ? '، ' + pact.when : ''})` : 'ميثاق الفريق: لم يُكتب بعد'].filter(Boolean).join('\n');
    };
    const el = h('section', { class: 'a-card a-sum', 'aria-labelledby': 'sum-h', 'data-lead-sum': '' }, h('h3', { id: 'sum-h' }, icon('file-text'), h('span', { text: 'ملخص الأسبوع للمشرف' })),
      h('p', { class: 'a-lead', text: 'أرقام فريقك في سطور، بلا أسماء الأعضاء. حدّثه ثم انسخه وأرسله للمشرف.' }), out,
      h('div', { class: 'a-actions' }, btn('حدّث الملخص', 'repeat', 'btn-ghost', () => { build(); msg.textContent = 'حُدّث الملخص.'; say(msg.textContent); }, { 'data-fk': 'sum-build' }),
        btn('انسخ', 'check', 'btn-primary', async () => { build(); msg.textContent = (await copyText(out.value)) ? 'نُسخ الملخص.' : 'تعذّر النسخ. حدّد النص وانسخه يدويًا.'; say(msg.textContent); }, { 'data-fk': 'sum-copy' })), msg);
    el.start = build;
    return el;
  }

  /* --- the admin: the operating plan, targets against what is achieved, teams that need a follow-up, the urgent decisions */
  const OPS_STEPS = [[null, '2026-10-31', 'قبل 1 نوفمبر', 'اعتماد مدير المسابقة واللجان، والتحقق من الموافقات والفئات العمرية والمقرات والميزانية ومصدر الجوائز؛ ثم فتح التسجيل بعد استكمال المتطلبات.'],
    ['2026-11-01', '2026-11-14', '1 – 14 نوفمبر', 'تسجيل الفرق (5–7 أعضاء شاملة القائد)، تعريف القادة باللائحة، وتقديم الشرح الإلكتروني لسورة الصف.'],
    ['2026-11-15', '2026-11-30', '15 – 30 نوفمبر', 'التقييمات الأولية للحفظ والفهم، وإطلاق مهام تطبيق القيم في الأسرة والحي والمدرسة، وجدولة مباريات كرة القدم والشطرنج.'],
    ['2026-12-01', '2026-12-31', '1 – 31 ديسمبر', 'استمرار المنافسات، وجمع أدلة التطبيقات المجتمعية وفق ضوابط الخصوصية، ومراجعة نتائج التحكيم أسبوعيًا.'],
    ['2027-01-01', '2027-01-14', '1 – 15 يناير', 'استكمال المسابقات والأنشطة، ومتابعة الفرق الأقل مشاركة، ومراجعة الاعتراضات والسجلات المالية.'],
    ['2027-01-15', '2027-01-24', '15 – 24 يناير', 'اختبارات ومنافسات ختامية، والتحقق من نتائج جميع المحاور وإعلان النتائج بعد مراجعة لجنة التحكيم.'],
    ['2027-01-25', '2027-01-31', '25 – 31 يناير', 'إعداد تقرير الأثر والدروس المستفادة، وتجهيز الحفل وتوزيع الجوائز في 31 يناير 2027.']];
  const DECISIONS = [['d1', 'تحديد المواقع والملاعب الآمنة وقاعة الشطرنج', 'مسؤول الأنشطة · قبل نشر الجدول'], ['d2', 'اعتماد الفرق والأعمار والرسوم والجوائز والتمويل', 'إدارة ينابيع · قبل الإعلان'],
    ['d3', 'اعتماد شرح السورة والاختبارات والتوثيق السلوكي', 'المسؤول العلمي · قبل التنفيذ'], ['d4', 'تجهيز الورش والمشاريع التطبيقية', 'مسؤول البرامج · قبل بدء الأنشطة'],
    ['d5', 'اعتماد لوائح التحكيم والتقييم والتظلمات', 'لجنة المسابقة · قبل المنافسات'], ['d6', 'اعتماد رابط التسجيل ورقم التواصل', 'مسؤول التسجيل · بعد استكمال الموافقات'],
    ['d7', 'تجهيز نماذج المتابعة والتقييم', 'مسؤول المتابعة · قبل الانطلاق']];
  const adminSubs = () => { A.home = A.home || { n: {} }; if (!A.home.subsP) A.home.subsP = YB.rpc('yb_submissions_queue', {}).then(r => (r.ok && Array.isArray(r.data) ? r.data : [])); return A.home.subsP; };
  // what each team still lacks (never a member's name)
  function teamIssues(t, subs) {
    const ms = membersOf(t.id), minors = ms.filter(m => isMinor(m.age)), miss = minors.filter(m => m.consent_status !== 'received').length, out = [];
    if (ms.length < MIN) out.push(`ينقصه ${MIN - ms.length} ${MIN - ms.length === 1 ? 'عضو' : 'أعضاء'}`);
    if (ms.length > MAX) out.push('زاد عن 7 أعضاء');
    if (miss) out.push(`تنقص ${miss} ${miss === 1 ? 'موافقة' : 'موافقات'}`);
    if ((t.status === 'approved' || t.status === 'submitted') && (t.fee_status || 'unpaid') === 'unpaid') out.push('الرسوم لم تُسدَّد');
    if (t.status === 'submitted') { const d = Math.floor((Date.now() - new Date(t.updated_at || t.created_at).getTime()) / 86400000); if (d >= 3) out.push(`ينتظر الاعتماد منذ ${daysWord(d)}`); }
    if (t.status === 'approved' && subs && !subs.some(x => x.team_id === t.id && x.status === 'accepted')) out.push('لا مشروع مقبول بعد');
    if (t.status === 'returned') out.push('أُعيد للتعديل ولم يُرسل');
    return out;
  }
  function followCard(limit) {
    const el = h('section', { class: 'a-card a-fol', 'aria-labelledby': 'fol-h', 'data-follow': '' });
    const open = t => () => { A.open[t.id] = true; A.filter = 'all'; A.q = ''; A.tab = 'teams'; drawAdmin('th-' + t.id); const c = root.querySelector(`[data-team="${CSS.escape(t.id)}"]`); if (c) c.scrollIntoView({ block: 'start', behavior: smooth() }); };
    const paint = subs => {
      const rows = A.teams.filter(t => t.status !== 'rejected').map(t => ({ t, is: teamIssues(t, subs) })).filter(x => x.is.length).sort((a, b) => b.is.length - a.is.length);
      const show = limit ? rows.slice(0, limit) : rows;
      put(el, h('div', { class: 'a-wait-top' }, h('h3', { id: 'fol-h' }, icon('alert'), h('span', { text: 'فرق تحتاج متابعة' })), rows.length ? h('b', { class: 'a-wait-n', 'data-follow-n': '', text: String(rows.length) }) : null),
        rows.length ? h('ul', { class: 'a-fol-l' }, show.map(x => h('li', { 'data-follow-team': x.t.id }, teamMark(x.t.id, 'sm'), h('div', { class: 'a-fol-t' }, h('b', { text: x.t.name }), h('span', { class: 'a-fol-c' }, x.is.map(i => chip(i, 'sun')))),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-fk': 'fol-' + x.t.id, onclick: open(x.t) }, h('span', { text: 'افتح' }), icon('arrow-left')))))
          : h('p', { class: 'a-wait-0' }, icon('check'), h('span', { text: A.teams.length ? 'كل الفرق مكتملة البيانات.' : 'لم يُسجَّل أي فريق بعد.' })),
        limit && rows.length > limit ? h('div', { class: 'a-actions' }, btn(`كل الفرق (${rows.length})`, 'arrow-left', 'btn-ghost', () => { A.tab = 'plan'; drawAdmin('tab-plan'); window.scrollTo({ top: 0, behavior: smooth() }); }, { 'data-fk': 'fol-all' })) : null);
    };
    paint(null);
    adminSubs().then(s => { if (el.isConnected) paint(s); });
    return el;
  }
  function drawAdminPlan(panel) {
    // 1. the operating plan, with today's step
    const td = localDay(new Date());
    const cur = OPS_STEPS.findIndex(s => (!s[0] || td >= s[0]) && td <= s[1]);
    const plan = h('section', { class: 'a-card a-ops', 'aria-labelledby': 'ops-h', 'data-ops': '' }, h('h3', { id: 'ops-h' }, icon('route'), h('span', { text: 'خطة تشغيل المسابقة' })),
      h('ol', { class: 'a-ops-l' }, OPS_STEPS.map((s, i) => h('li', { class: cur < 0 ? (td > s[1] ? 'ok' : '') : i < cur ? 'ok' : i === cur ? 'now' : '', 'aria-current': i === cur ? 'step' : null },
        h('span', { class: 'a-ops-d', 'aria-hidden': 'true' }, (cur < 0 ? td > s[1] : i < cur) ? icon('check') : String(i + 1)), h('div', {}, h('b', { text: s[2] + (i === cur ? ' · الآن' : '') }), h('p', { text: s[3] }))))));
    // 2. targets against what is achieved (the two-weekly report)
    const tg = h('section', { class: 'a-card a-tg', 'aria-labelledby': 'tg-h', 'data-targets': '' });
    const paintTg = (subs, ov) => {
      const ok = A.teams.filter(t => t.status === 'approved'), formed = ok.filter(t => { const n = membersOf(t.id).length; return n >= MIN && n <= MAX; });
      const people = ok.reduce((s, t) => s + membersOf(t.id).length, 0);
      const acc = id => (subs || []).filter(x => x.team_id === id && x.status === 'accepted').length;
      const minors = A.members.filter(m => isMinor(m.age)), got = minors.filter(m => m.consent_status === 'received').length;
      const paid = ok.filter(t => t.fee_status === 'paid' || t.fee_status === 'waived').length;
      const R = [['الفرق المشاركة (استمارة مكتملة ومعتمدة)', `${EXPECTED} فريقًا`, formed.length, EXPECTED],
        ['الأعضاء المشاركون', '60 – 84 مشاركًا', people, 60],
        ['مشروع تطبيقي موثّق لكل فريق', 'مشروع واحد على الأقل', ok.filter(t => acc(t.id) >= 1).length, ok.length],
        ['ثلاث مبادرات مكتملة لكل فريق', '3 مبادرات', ok.filter(t => acc(t.id) >= 3).length, ok.length],
        ['موافقات أولياء الأمور للقاصرين', 'كل القاصرين', got, minors.length],
        ['رسوم الاشتراك (10 $ للفريق)', 'كل الفرق المعتمدة', paid, ok.length],
        ['مباريات كرة القدم', ov ? `${ov.football.total} مباراة` : 'بعد القرعة', ov ? ov.football.played : 0, ov ? ov.football.total : 0]];
      const pct = r => (r[3] ? Math.min(100, Math.round(r[2] / r[3] * 100)) : 0);
      const text = () => [`تقرير المتابعة — ${new Date().toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}`].concat(R.map(r => `${r[0]}: ${r[2]} من ${r[3] || '—'} (${pct(r)}%) · المستهدف: ${r[1]}`),
        [`فرق تحتاج متابعة: ${A.teams.filter(t => t.status !== 'rejected' && teamIssues(t, subs).length).length}`]).join('\n');
      const msg = h('small', { class: 'a-hint', role: 'status' });
      put(tg, h('h3', { id: 'tg-h' }, icon('chart'), h('span', { text: 'المستهدف والمتحقق' })),
        h('p', { class: 'a-lead', text: 'تقرير مختصر كل أسبوعين: المستهدف، والمتحقق، ونسبة الإنجاز.' }),
        h('table', { class: 'a-tg-t' }, h('thead', {}, h('tr', {}, ['المؤشر', 'المستهدف', 'المتحقق', 'الإنجاز'].map(x => h('th', { scope: 'col', text: x })))),
          h('tbody', {}, R.map(r => h('tr', {}, h('th', { scope: 'row', text: r[0] }), h('td', { text: r[1] }), h('td', {}, h('b', { text: `${r[2]}${r[3] ? ' من ' + r[3] : ''}` })),
            h('td', {}, h('span', { class: 'a-tg-b', 'aria-hidden': 'true' }, h('i', { class: pct(r) >= 100 ? 'full' : '', style: `width:${pct(r)}%` })), h('span', { text: `${pct(r)}%` })))))),
        h('div', { class: 'a-actions' }, btn('انسخ التقرير', 'check', 'btn-primary', async () => { msg.textContent = (await copyText(text())) ? 'نُسخ التقرير.' : 'تعذّر النسخ.'; say(msg.textContent); }, { 'data-fk': 'tg-copy' }),
          btn('اطبع', 'printer', 'btn-ghost', () => window.print(), { 'data-fk': 'tg-print' })), msg);
      tg.report = text;
    };
    paintTg(null, null);
    Promise.all([adminSubs(), boardOnce()]).then(([subs, g]) => {
      let ov = null;
      try { ov = g && g.state && window.YTour ? window.YTour.overview(g.state) : null; } catch (e) { ov = null; }
      if (tg.isConnected) paintTg(subs, ov && ov.drawn ? ov : null);
    });
    // 3. the urgent decisions (ticks on this device)
    const ck = checklist('dec', DECISIONS, 'dec');
    const dn = h('b', {});
    const syncD = () => { dn.textContent = `${ck.done()} من ${DECISIONS.length}`; };
    ck.el.onchange2 = syncD; syncD();
    const dec = h('section', { class: 'a-card a-dec', 'aria-labelledby': 'dec-h', 'data-decisions': '' },
      h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'dec-h' }, icon('scale'), h('span', { text: 'القرارات العاجلة لإدارة المسابقة' })), h('span', { class: 'a-bdgs-n', 'data-decisions-n': '' }, dn)),
      ck.el, h('small', { class: 'a-hint', text: DEVICE_NOTE }));
    panel.append(h('div', { class: 'a-home', 'data-admin-plan': '' }, plan, tg, followCard(0), dec));
  }

  /* ------------------------------------------------------------------ more widgets: the next opponent, the month calendar, the admin's search */
  const FORM = { W: ['ف', 'w', 'فوز'], D: ['ت', 'd', 'تعادل'], L: ['خ', 'l', 'خسارة'] };
  // «الخصم القادم»: who the team meets next, side by side with us (the public board)
  function oppCard(teamId, teamName) {
    const el = h('section', { class: 'a-card a-opp', 'aria-labelledby': 'opp-h', 'data-opp': '', hidden: true });
    el.start = async () => {
      const r = await teamOnBoard(teamId, teamName);
      if (!r || r.v.group === null || !r.v.row) { el.hidden = true; return; }
      const head = h('h3', { id: 'opp-h' }, icon('flag'), h('span', { text: 'الخصم القادم' }));
      const n = r.v.next;
      if (!n) { put(el, head, h('p', { class: 'a-empty', text: 'لا مباريات متبقية لفريقك.' })); el.hidden = false; return; }
      let ov = null;
      try { ov = window.YTour.teamView(r.st, n.opponent); } catch (e) { ov = null; }
      const us = r.v.row, them = (ov && ov.row) || { p: 0, pts: 0, gf: 0, ga: 0 };
      const row = (label, a, b) => h('tr', {}, h('td', {}, h('b', { text: String(a) })), h('th', { scope: 'row', text: label }), h('td', {}, h('b', { text: String(b) })));
      const form = ov ? ov.matches.filter(m => m.played).slice(-5) : [];
      put(el, head, h('p', { class: 'a-opp-n' }, h('b', { 'data-opp-name': '', text: nameOf(r.st, n.opponent) }), h('small', { text: [n.date ? niceDay(n.date) : '', n.time].filter(Boolean).join(' · ') || 'يُعلن الموعد قريبًا' })),
        h('table', { class: 'a-opp-t' }, h('caption', { class: 'a-sr', text: 'مقارنة بين فريقنا والخصم' }),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'نحن' }), h('td', {}), h('th', { scope: 'col', text: 'هم' }))),
          h('tbody', {}, row('المركز', r.v.position || '—', (ov && ov.position) || '—'), row('لعب', us.p, them.p), row('النقاط', us.pts, them.pts), row('له', us.gf, them.gf), row('عليه', us.ga, them.ga))),
        form.length ? h('div', { class: 'a-run-form' }, h('small', { text: 'آخر نتائجهم' }), h('ol', { class: 'a-run-chips' }, form.map(m => h('li', { class: FORM[m.result.outcome][1] },
          h('span', { 'aria-hidden': 'true', text: FORM[m.result.outcome][0] }), h('span', { class: 'a-sr', text: `${FORM[m.result.outcome][2]} ${m.result.gf} – ${m.result.ga}` }))))) : h('p', { class: 'a-hint', text: 'لم يلعبوا مباراة بعد.' }));
      el.hidden = false;
    };
    return el;
  }
  // «تقويم المواعيد»: the month, with the meetings, the matches and the competition's dates; a day opens its list
  function eventsOnce() { if (!S.eventsP) S.eventsP = read('yb_events', { select: EV_SELECT, order: 'starts_at.asc' }).then(r => (r.ok && Array.isArray(r.data) ? r.data : null)); return S.eventsP; }
  // o: { teamId, teamName, teamStatus } for a team's own dates, or { all: true } for the admin
  function calCard(o) {
    const el = h('section', { class: 'a-card a-cal', 'aria-labelledby': 'cal-h', 'data-cal': '' });
    const t = new Date();
    let y = t.getFullYear(), mo = t.getMonth(), sel = localDay(t), items = [];
    const two = n => String(n).padStart(2, '0');
    async function load() {
      const [evs, g] = await Promise.all([eventsOnce(), boardOnce()]);
      const out = [];
      (evs || []).forEach(ev => {
        const ids = ev.team_ids || [];
        if (!(o.all || ids.includes(o.teamId) || (!ids.length && o.teamStatus === 'approved'))) return;
        const d = new Date(ev.starts_at);
        if (!isNaN(d)) out.push({ day: localDay(d), time: `${two(d.getHours())}:${two(d.getMinutes())}`, title: ev.title, sub: ev.place || '', kind: offEv(ev) ? 'x' : ev.kind === 'match' ? 'mt' : 'ev' });
      });
      const st = g && g.state;
      try {
        if (st && window.YTour && o.teamId) {
          const tv = (st.teams || []).find(x => x.id === o.teamId) || (st.teams || []).find(x => x.name === o.teamName);
          if (tv) window.YTour.teamView(st, tv.id).matches.forEach(m => { if (m.date && !out.some(x => x.day === m.date && x.kind === 'mt')) out.push({ day: m.date, time: m.time || '', title: `مباراة ضد ${nameOf(st, m.opponent)}`, sub: m.played ? `النتيجة ${m.result.gf} – ${m.result.ga}` : '', kind: 'mt' }); });
        } else if (st && window.YTour && o.all) {
          const fb = window.YTour.football(st);
          const take = rounds => (rounds || []).forEach(rd => rd.matches.forEach(m => { const d = (m.res && m.res.date) || (m.sched && m.sched.date) || ''; if (d && m.a && m.b && !out.some(x => x.day === d && x.kind === 'mt' && x.title.includes(nameOf(st, m.a)))) out.push({ day: d, time: (m.res && m.res.time) || (m.sched && m.sched.time) || '', title: `${nameOf(st, m.a)} × ${nameOf(st, m.b)}`, sub: m.res ? `${m.sa} – ${m.sb}` : '', kind: 'mt' }); }));
          if (fb.drawn) { fb.groups.forEach(x => take(x.rounds)); if (fb.final) take(fb.final.rounds); }
        }
      } catch (e) { /* no board yet */ }
      [['start', 'انطلاق المسابقة'], ['end', 'ختام المسابقة'], ['gala', 'حفل توزيع الجوائز']].forEach(m => out.push({ day: SEASON[m[0]], time: '', title: m[1], sub: '', kind: 'ms' }));
      items = out.sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time));
      paint();
    }
    function paint(focus) {
      const first = new Date(y, mo, 1), days = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() + 1) % 7, today = localDay(new Date());
      const key = d => `${y}-${two(mo + 1)}-${two(d)}`;
      const of = k => items.filter(x => x.day === k);
      const cells = Array.from({ length: lead }, () => h('span', { class: 'a-cal-e', 'aria-hidden': 'true' })).concat(Array.from({ length: days }, (_, i) => {
        const k = key(i + 1), its = of(k);
        const label = new Date(y, mo, i + 1).toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }) + (its.length ? `: ${its.length === 1 ? 'موعد واحد' : its.length === 2 ? 'موعدان' : its.length + ' مواعيد'}` : '');
        return h('button', { type: 'button', class: 'a-cal-d' + (k === today ? ' today' : '') + (k === sel ? ' sel' : '') + (its.length ? ' has' : ''), 'aria-pressed': String(k === sel), 'aria-label': label, 'data-day': k, 'data-fk': 'cal-' + k,
          onclick: () => { sel = k; paint('cal-' + k); } }, h('span', { text: String(i + 1) }), its.length ? h('i', { class: 'k-' + its[0].kind, 'aria-hidden': 'true' }) : null);
      }));
      const list = of(sel);
      const next = items.find(x => x.day >= today && x.kind !== 'x');
      const go = (dy, dm, fk) => () => { const d = new Date(y + dy, mo + dm, 1); y = d.getFullYear(); mo = d.getMonth(); paint(fk); };
      const KIND = { ev: 'موعد', mt: 'مباراة', ms: 'المسابقة', x: 'أُلغي' };
      put(el, h('div', { class: 'a-cal-top' }, h('h3', { id: 'cal-h' }, icon('calendar'), h('span', { text: 'تقويم المواعيد' })),
        h('div', { class: 'a-cal-nav' }, h('button', { type: 'button', class: 'a-cal-b', 'aria-label': 'الشهر السابق', 'data-fk': 'cal-prev', onclick: go(0, -1, 'cal-prev') }, '‹'),
          h('b', { 'data-cal-month': '', 'aria-live': 'polite', text: first.toLocaleDateString('ar-u-nu-latn', { month: 'long', year: 'numeric' }) }),
          h('button', { type: 'button', class: 'a-cal-b', 'aria-label': 'الشهر التالي', 'data-fk': 'cal-next', onclick: go(0, 1, 'cal-next') }, '›'))),
        h('div', { class: 'a-cal-w', 'aria-hidden': 'true' }, ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'].map(d => h('span', { text: d }))),
        h('div', { class: 'a-cal-g', role: 'group', 'aria-label': 'أيام الشهر' }, cells),
        h('div', { class: 'a-cal-l', 'data-cal-list': '' }, h('small', { text: (() => { try { return dayOf(sel).toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return sel; } })() }),
          list.length ? h('ul', {}, list.map(x => h('li', { class: 'k-' + x.kind }, h('span', { class: 'a-cal-k', text: KIND[x.kind] }), h('div', {}, h('b', { text: x.title }), h('small', { text: [x.time, x.sub].filter(Boolean).join(' · ') }))))) : h('p', { class: 'a-hint', text: 'لا مواعيد في هذا اليوم.' }),
          !list.length && next ? h('button', { type: 'button', class: 'a-link', 'data-fk': 'cal-jump', onclick: () => { const d = dayOf(next.day); y = d.getFullYear(); mo = d.getMonth(); sel = next.day; paint('cal-' + next.day); } }, `أقرب موعد: ${next.title}`) : null));
      if (focus) { const f = el.querySelector(`[data-fk="${focus}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    paint();
    el.start = load;
    return el;
  }
  // the admin's search: teams, members and accounts in one box
  function adminFindCard() {
    const out = h('ul', { class: 'a-find-l', 'data-find-list': '' });
    const st = h('small', { class: 'a-hint', role: 'status' });
    const openTeam = t => () => { A.open[t.id] = true; A.filter = 'all'; A.q = ''; A.tab = 'teams'; drawAdmin('th-' + t.id); const c = root.querySelector(`[data-team="${CSS.escape(t.id)}"]`); if (c) c.scrollIntoView({ block: 'start', behavior: smooth() }); };
    const inp = h('input', { type: 'search', class: 'a-search', placeholder: 'ابحث عن فريق أو عضو أو حساب أو حي…', 'aria-label': 'ابحث في الفرق والأعضاء والحسابات', 'data-fk': 'find', autocomplete: 'off' });
    let res = [];
    const run = () => {
      const q = lower(inp.value.trim());
      res = [];
      if (q.length >= 2) {
        A.teams.forEach(t => { if (lower(t.name).includes(q) || lower(t.area || '').includes(q) || lower(leaderName(t)).includes(q)) res.push({ kind: 'فريق', title: t.name, sub: [t.area, `القائد: ${leaderName(t)}`, STATUS[t.status]].filter(Boolean).join(' · '), go: openTeam(t) }); });
        A.members.forEach(m => { const t = A.teams.find(x => x.id === m.team_id); if (t && !m.is_leader && lower(m.full_name).includes(q)) res.push({ kind: 'عضو', title: m.full_name, sub: `فريق ${t.name}`, go: openTeam(t) }); });
        A.profiles.forEach(p => { if (lower(p.full_name || '').includes(q) || lower(p.email || '').includes(q)) res.push({ kind: 'حساب', title: p.full_name || p.email, sub: [ROLE[p.role] || '', p.email].filter(Boolean).join(' · '), go: () => { A.pq = inp.value.trim(); A.tab = 'people'; drawAdmin('tab-people'); } }); });
      }
      put(out, res.slice(0, 8).map((r, i) => h('li', {}, h('button', { type: 'button', class: 'a-find-b', 'data-fk': 'find-' + i, onclick: r.go }, h('span', { class: 'a-chip brand', text: r.kind }), h('span', { class: 'a-find-t' }, h('b', { text: r.title }), h('small', { text: r.sub })), icon('arrow-left')))));
      st.textContent = q.length < 2 ? '' : res.length ? `${res.length} ${res.length === 1 ? 'نتيجة' : 'نتائج'}${res.length > 8 ? '، تظهر أول 8' : ''}` : 'لا نتائج.';
    };
    inp.addEventListener('input', run);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && res.length) { e.preventDefault(); res[0].go(); } });
    return h('section', { class: 'a-card a-find', 'aria-labelledby': 'find-h', 'data-find': '' }, h('h3', { id: 'find-h', class: 'a-sr', text: 'بحث' }), h('span', { class: 'a-search-w' }, icon('search'), inp), st, out);
  }

  /* ------------------------------------------------------------------ per person: the chess path of a team, and the desks of the chess,
     football and memorisation officers (competition.txt fm-chess, lg12, lg2, lg6; the public board) */
  const CH_ROUND = { r1: 'الدور الأول', r2: 'الدور الثاني', rr: 'التصفية الأخيرة', final: 'النهائي' };
  const CH_STAGE = { r1: 'في الدور الأول', r2: 'صعد إلى الدور الثاني', rr: 'في التصفية الأخيرة (3 لاعبين)', final: 'في المباراة النهائية', third: 'المركز الثالث', first: 'بطل الشطرنج', second: 'وصيف الشطرنج', out: 'خرج من البطولة' };
  // «مسار الشطرنج»: where the team's one player stands in the cup. o: { player?: () => name | '' } for the leader
  function chessCard(teamId, teamName, o) {
    const el = h('section', { class: 'a-card a-chs', 'aria-labelledby': 'chs-h', 'data-chess': '', hidden: true });
    el.start = async () => {
      const r = await teamOnBoard(teamId, teamName);
      const c = r && r.v.chess;
      if (!c || c.stage === 'none') { el.hidden = true; return; }
      const order = ['r1', 'r2', 'rr', 'final'];
      const reach = { r1: 0, r2: 1, rr: 2, final: 3, third: 2, first: 3, second: 3 }[c.stage === 'out' ? c.outAt : c.stage] || 0;
      const who = o && o.player ? o.player() : null;
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'chs-h' }, h('span', { class: 'a-chs-i', 'aria-hidden': 'true', text: '♟️' }), h('span', { text: 'مسار الشطرنج' })),
        chip(CH_STAGE[c.stage] || '', c.stage === 'out' ? 'muted' : c.podium ? 'ok' : 'brand')),
        who !== null ? h('p', { class: 'a-lead', 'data-chess-player': '', text: who ? `يمثّل فريقكم: ${who}` : 'لم تحدّد لاعب الشطرنج بعد. اختره من «المرشحون والأدوار».' }) : h('p', { class: 'a-lead', text: 'لاعب واحد يمثّل الفريق، بنظام الكأس وخروج المهزوم.' }),
        h('ol', { class: 'a-chs-p', 'aria-label': 'مراحل بطولة الشطرنج' }, order.map((k, i) => h('li', { class: i < reach ? 'ok' : i === reach ? (c.stage === 'out' ? 'out' : 'now') : '', 'aria-current': i === reach && c.stage !== 'out' ? 'step' : null },
          h('span', { class: 'a-jr-dot', 'aria-hidden': 'true' }, i < reach ? icon('check') : null), h('b', { text: CH_ROUND[k] })))),
        c.matches.length ? h('ul', { class: 'a-chs-m' }, c.matches.map(m => h('li', { class: m.won === true ? 'w' : m.won === false ? 'l' : '' }, h('small', { text: CH_ROUND[m.round] }),
          h('b', { text: `ضد ${nameOf(r.st, m.opponent)}` }), chip(m.won === true ? 'فوز' : m.won === false ? 'خسارة' : 'لم تُلعب بعد', m.won === true ? 'ok' : m.won === false ? 'bad' : 'muted')))) : null);
      el.hidden = false;
    };
    return el;
  }
  // the chess officer's (and the admin's) view of the whole cup
  function chessDeskCard(names) {
    const el = h('section', { class: 'a-card a-chd', 'aria-labelledby': 'chd-h', 'data-chess-desk': '', hidden: true });
    el.start = async () => {
      const g = await boardOnce(), st = g && g.state;
      let ch = null;
      try { ch = st && window.YTour ? window.YTour.chess(st) : null; } catch (e) { ch = null; }
      const head = h('h3', { id: 'chd-h' }, h('span', { class: 'a-chs-i', 'aria-hidden': 'true', text: '♟️' }), h('span', { text: 'بطولة الشطرنج' }));
      const rules = h('details', { class: 'a-desk-r' }, h('summary', { text: 'نظام البطولة' }), h('ul', {}, ['نظام الكأس وخروج المهزوم: 12 لاعبًا بواقع لاعب من كل فريق.', 'يصعد 6 لاعبين من الدور الأول، ثم 3 من الدور الثاني.', 'في التصفية الأخيرة يلعب كل لاعب من الثلاثة مباراتين.', 'يصعد الأول والثاني إلى المباراة النهائية، وتوزع الجوائز على الثلاثة.'].map(x => h('li', { text: x }))));
      if (!ch || !ch.r1.matches.length) { put(el, head, h('p', { class: 'a-empty', text: 'لم تُجرَ قرعة الشطرنج بعد. تُسحب من «لوحة البطولة».' }), rules); el.hidden = false; return; }
      const nm = id => { const p = names && names[id]; return nameOf(st, id) + (p ? ` (${p})` : ''); };
      const stage = (key, label, played, total, pairs) => h('li', { class: 'a-chd-s' + (played >= total ? ' ok' : ''), 'data-chess-stage': key },
        h('div', { class: 'a-chd-h' }, h('b', { text: label }), h('span', { class: 'a-chd-n', text: `${played} من ${total}` })),
        h('span', { class: 'a-bdg-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(played / total * 100)}%` })),
        pairs.length ? h('ul', { class: 'a-chd-p' }, pairs.map(p => h('li', {}, h('span', { class: p.w === p.a ? 'w' : '', text: nm(p.a) }), h('small', { text: '×' }), h('span', { class: p.w === p.b ? 'w' : '', text: nm(p.b) }), p.w ? null : chip('لم تُلعب', 'muted')))) : h('small', { class: 'a-hint', text: 'تبدأ بعد اكتمال الدور السابق.' }));
      const left = ch.total - ch.played;
      put(el, h('div', { class: 'a-bdgs-top' }, head, h('span', { class: 'a-bdgs-n' }, FX.ring(ch.total ? ch.played / ch.total * 100 : 0), h('b', { 'data-chess-played': '', text: `${ch.played} من ${ch.total}` }))),
        ch.podium ? h('p', { class: 'a-plg-ok', role: 'status' }, icon('check'), h('span', { text: `الأول: ${nm(ch.podium[0])} · الثاني: ${nm(ch.podium[1])} · الثالث: ${nm(ch.podium[2])}` })) : h('p', { class: 'a-lead', text: left ? `بقيت ${left === 1 ? 'مباراة واحدة' : left === 2 ? 'مباراتان' : left + ' مباريات'}.` : '' }),
        h('ol', { class: 'a-chd-l' }, stage('r1', CH_ROUND.r1, ch.r1.played, ch.r1.total, ch.r1.matches), stage('r2', CH_ROUND.r2, ch.r2.played, ch.r2.total, ch.r2.matches),
          stage('rr', CH_ROUND.rr, ch.rr.played, ch.rr.total, ch.rr.matches), stage('final', CH_ROUND.final, ch.final && ch.final.w ? 1 : 0, 1, ch.final ? [ch.final] : [])), rules);
      el.hidden = false;
    };
    return el;
  }
  // the football officer's (and the admin's) view of the league
  function footballDeskCard() {
    const el = h('section', { class: 'a-card a-fbd', 'aria-labelledby': 'fbd-h', 'data-football-desk': '', hidden: true });
    el.start = async () => {
      const g = await boardOnce(), st = g && g.state;
      let fb = null;
      try { fb = st && window.YTour ? window.YTour.football(st) : null; } catch (e) { fb = null; }
      const head = h('h3', { id: 'fbd-h' }, h('span', { class: 'a-chs-i', 'aria-hidden': 'true', text: '⚽' }), h('span', { text: 'دوري كرة القدم' }));
      const rules = h('details', { class: 'a-desk-r' }, h('summary', { text: 'قواعد سريعة من اللائحة' }), h('ul', {}, ['الحضور قبل موعد المباراة بعشرين دقيقة.', 'تأخر أكثر من 10 دقائق: خسارة 0 – 2. غياب دون عذر: خسارة 0 – 3 وإنذار أول.',
        'الفوز 3 نقاط، التعادل نقطة، الخسارة صفر.', 'عند التساوي: فارق الأهداف، ثم الأهداف المسجلة، ثم المواجهات المباشرة، ثم الأقل بطاقات، ثم قرعة علنية.'].map(x => h('li', { text: x }))));
      if (!fb || !fb.drawn) { put(el, head, h('p', { class: 'a-empty', text: 'لم تُجرَ القرعة بعد. تُسحب المجموعات من «لوحة البطولة».' }), rules); el.hidden = false; return; }
      let undated = 0;
      const count = rounds => (rounds || []).forEach(rd => rd.matches.forEach(m => { if (!m.res && !(m.sched && m.sched.date) && m.a && m.b) undated++; }));
      fb.groups.forEach(x => count(x.rounds));
      if (fb.final) count(fb.final.rounds);
      put(el, h('div', { class: 'a-bdgs-top' }, head, h('span', { class: 'a-bdgs-n' }, FX.ring(fb.total ? fb.played / fb.total * 100 : 0), h('b', { 'data-football-played': '', text: `${fb.played} من ${fb.total}` }))),
        undated ? h('p', { class: 'a-fbd-w', 'data-football-undated': '' }, icon('alert'), h('span', { text: `${undated === 1 ? 'مباراة واحدة' : undated === 2 ? 'مباراتان' : undated + ' مباريات'} بلا موعد. حدّد المواعيد من «لوحة البطولة».` })) : null,
        h('ul', { class: 'a-fbd-g' }, fb.groups.map(G => h('li', { 'data-football-group': G.name }, h('div', { class: 'a-chd-h' }, h('b', { text: `المجموعة ${G.name}` }), h('span', { class: 'a-chd-n', text: `${G.played} من ${G.total}` })),
          h('span', { class: 'a-bdg-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(G.played / G.total * 100)}%` })),
          h('small', { text: G.table.length ? `المتصدر: ${nameOf(st, G.table[0].id)} (${G.table[0].pts} ${G.table[0].pts >= 3 && G.table[0].pts <= 10 ? 'نقاط' : 'نقطة'})` : '' }))).concat(
          h('li', { 'data-football-group': 'final' }, h('div', { class: 'a-chd-h' }, h('b', { text: 'الدور النهائي' }), h('span', { class: 'a-chd-n', text: fb.final ? `${fb.final.played} من ${fb.final.total}` : 'بعد المجموعات' })),
            h('span', { class: 'a-bdg-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${fb.final ? Math.round(fb.final.played / fb.final.total * 100) : 0}%` })),
            h('small', { text: fb.podium ? `الأول: ${nameOf(st, fb.podium[0])} · الثاني: ${nameOf(st, fb.podium[1])} · الثالث: ${nameOf(st, fb.podium[2])}` : 'ثلاثة فرق، كل فريق يلعب مباراتين.' })))),
        rules, h('div', { class: 'a-actions' }, h('a', { class: 'btn btn-ghost btn-sm', href: 'tournament.html' }, h('span', { text: 'لوحة البطولة' }), icon('arrow-left'))));
      el.hidden = false;
    };
    return el;
  }

  /* ------------------------------------------------------------------ memorisation (الحفظ): the officer's desk, the printed record, the team's card */
  // competition.txt c-axes: two members a team (a main one and a reserve) recite Surat as-Saff in person, on one unified
  // record with the level and the notes; 10 points. quran.txt a1, a2: a little each day, and sound recitation.
  const nextHifz = (evs, teamId) => (evs || []).filter(e => e.competition === 'hifz' && !offEv(e) && !isPast(e) && ((e.team_ids || []).includes(teamId) || !(e.team_ids || []).length))[0] || null;
  // o: { teams: [{id, name}], roles: { [teamId]: { reciter, reserve } }, canSchedule: fn | null }
  function hifzDeskCard(o) {
    const el = h('section', { class: 'a-card a-hfd', 'aria-labelledby': 'hfd-h', 'data-hifz-desk': '' });
    const rows = () => o.teams.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(t => ({ t, r: o.roles[t.id] || {} }));
    function printSheet() {
      const old = document.querySelector('.a-print-sheet');
      if (old) old.remove();
      const sheet = h('div', { class: 'a-print-sheet', 'data-hifz-sheet': '' }, h('h1', { text: 'محضر التسميع الموحد — سورة الصف' }),
        h('p', { text: `مشروع ينابيع · المسابقة الأولى · ${new Date().toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}` }),
        h('table', {}, h('thead', {}, h('tr', {}, ['م', 'الفريق', 'المرشح الأساسي', 'المرشح الاحتياطي', 'المستوى', 'الملاحظات', 'الدرجة من 10'].map(x => h('th', { text: x })))),
          h('tbody', {}, rows().map((x, i) => h('tr', {}, h('td', { text: String(i + 1) }), h('td', { text: x.t.name }), h('td', { text: x.r.reciter || '' }), h('td', { text: x.r.reserve || '' }), h('td', {}), h('td', {}), h('td', {}))))),
        h('p', { class: 'a-print-sign', text: 'اسم المحكّم: ........................................    التوقيع: ........................    التاريخ: ....................' }));
      document.body.append(sheet);
      document.documentElement.classList.add('yb-print-sheet');
      const off = () => { document.documentElement.classList.remove('yb-print-sheet'); sheet.remove(); window.removeEventListener('afterprint', off); };
      window.addEventListener('afterprint', off);
      window.print();
    }
    async function paint() {
      const evs = await eventsOnce();
      const list = rows(), named = list.filter(x => x.r.reciter).length, dated = list.filter(x => nextHifz(evs, x.t.id)).length;
      put(el, h('div', { class: 'a-bdgs-top' }, h('h3', { id: 'hfd-h' }, h('span', { class: 'a-chs-i', 'aria-hidden': 'true', text: '📖' }), h('span', { text: 'الحفظ والتسميع: سورة الصف' })),
        h('span', { class: 'a-bdgs-n' }, FX.ring(list.length ? named / list.length * 100 : 0), h('b', { 'data-hifz-named': '', text: `${named} من ${list.length}` }))),
        h('p', { class: 'a-lead', text: list.length ? `رشّح ${named} من ${list.length} ${list.length >= 3 && list.length <= 10 ? 'فرق' : 'فريقًا'} مرشحه الأساسي، وحُدّد موعد التسميع لـ ${dated}.` : 'لا فرق معتمدة بعد.' }),
        list.length ? h('ul', { class: 'a-hfd-l' }, list.map(x => { const ev = nextHifz(evs, x.t.id); return h('li', { 'data-hifz-team': x.t.id }, teamMark(x.t.id, 'sm'),
          h('div', { class: 'a-hfd-t' }, h('b', { text: x.t.name }),
            x.r.reciter ? h('small', { text: `الأساسي: ${x.r.reciter}` + (x.r.reserve ? ` · الاحتياطي: ${x.r.reserve}` : ' · بلا احتياطي') }) : h('small', { class: 'none', text: 'لم يُرشَّح أحد بعد' })),
          ev ? chip(fmtWhen(ev.starts_at), 'ok') : chip('بلا موعد', 'sun')); })) : null,
        h('details', { class: 'a-desk-r' }, h('summary', { text: 'المطلوب في محور الحفظ' }), h('ul', {}, ['اختيار عضوين (عضو أساسي وعضو احتياطي) من كل فريق للتسميع المباشر لسورة الصف.', 'محضر تسميع موحد يوضح المستوى والملاحظات.', 'الحفظ 10 نقاط من 100.',
          'التقييمات الأولية للحفظ والفهم: 15 – 30 نوفمبر.', 'ضبط النطق ومراعاة أحكام التلاوة المقررة.'].map(x => h('li', { text: x })))),
        h('div', { class: 'a-actions' }, list.length ? btn('اطبع محضر التسميع', 'printer', 'btn-primary', printSheet, { 'data-fk': 'hifz-print' }) : null,
          o.canSchedule ? btn('حدّد موعد تسميع', 'calendar', 'btn-ghost', o.canSchedule, { 'data-fk': 'hifz-date' }) : null));
    }
    el.start = paint;
    return el;
  }
  // the team's own card: who recites (the leader only sees names), the next session, what is asked
  function hifzTeamCard(teamId, o) {
    const el = h('section', { class: 'a-card a-hft', 'aria-labelledby': 'hft-h', 'data-hifz-team-card': '', hidden: true });
    el.start = async () => {
      const evs = await eventsOnce();
      if (evs === null) { el.hidden = true; return; }
      const ev = nextHifz(evs, teamId), names = o && o.names ? o.names() : null;
      put(el, h('h3', { id: 'hft-h' }, h('span', { class: 'a-chs-i', 'aria-hidden': 'true', text: '📖' }), h('span', { text: 'تسميع الفريق' })),
        names ? h('ul', { class: 'a-staff-l' }, [['المرشح الأساسي', names.reciter], ['المرشح الاحتياطي', names.reserve]].map(r => h('li', { class: 'a-staff-r' }, h('div', {}, h('small', { text: r[0] }), h('b', { class: r[1] ? '' : 'none', text: r[1] || 'لم يُحدَّد بعد' })))))
          : h('p', { class: 'a-lead', text: 'يقدّم التسميع المباشر مرشحان عن الفريق (أساسي واحتياطي)، وأسئلة الفهم لجميع الأعضاء.' }),
        h('p', { class: 'a-hft-d', 'data-hifz-next': '' }, icon('calendar'), h('span', { text: ev ? `موعد التسميع: ${fmtWhen(ev.starts_at)}${ev.place ? ' · ' + ev.place : ''}` : 'لم يُحدَّد موعد التسميع بعد.' })),
        h('small', { class: 'a-hint', text: 'الحفظ 10 نقاط والفهم 15 نقطة من 100.' }));
      el.hidden = false;
    };
    return el;
  }

  /* ------------------------------------------------------------------ notifications (in-app inbox) */
  // rows carry a kind + data (ids, the team name, status words); the Arabic sentence is made here
  function noteText(n) {
    const d = (n && n.data) || {};
    const team = !d.team_name ? 'الفريق' : /^فريق\s/.test(String(d.team_name)) ? String(d.team_name) : `فريق ${d.team_name}`;
    if (n.kind === 'team_status') return `تغيّرت حالة ${team}: ${STATUS[d.to] || d.to || ''}.`;
    if (n.kind === 'team_submitted') return `أرسل ${team} طلب التسجيل، وهو بانتظار المراجعة.`;
    if (n.kind === 'entry_asked') return `${team} يطلب دخول المسابقة. افتح «الفرق» لتوافق أو تعتذر.`;
    if (n.kind === 'entry_accepted') return `وافقت الإدارة على دخول ${team}. أرسل رابط الفريق إلى الأعضاء ليكتب كل واحد بياناته.`;
    if (n.kind === 'entry_declined') return `لم توافق الإدارة على دخول ${team}${d.note ? ': ' + d.note : '.'}`;
    if (n.kind === 'member_wrote') return `كتب ${d.first_name || 'عضو جديد'} بياناته في ${team} (${d.members || ''} من 7).`;
    if (n.kind === 'team_approved') return `اعتُمد ${team} في المسابقة.`;
    if (n.kind === 'team_fee') return d.fee === 'waived' ? `أعفت الإدارة ${team} من رسوم الاشتراك.` : `سُجّل سداد رسوم ${team}.`;
    if (n.kind === 'team_seated') return `خلا مكان في المسابقة، فانتقل ${team} من قائمة الاحتياط إلى الفرق المشاركة.`;
    if (n.kind === 'result_pending') return `نتيجة بانتظار اعتمادك: ${d.a_name || ''} ${d.sa ?? ''} – ${d.sb ?? ''} ${d.b_name || ''}`.replace(/\s+/g, ' ').trim();
    if (n.kind === 'result_approved') return `اعتُمدت نتيجة مباراة لفريقك (${d.comp === 'chess' ? 'الشطرنج' : `${d.sa} – ${d.sb}`}) وظهرت في لوحة البطولة.`;
    if (n.kind === 'result_returned') return `أعادت الإدارة نتيجة مباراة للمراجعة: ${d.note || ''}`;
    if (n.kind === 'judge_assigned') return `اختارتك الإدارة حكمًا في: ${(Array.isArray(d.axes) ? d.axes : []).map(a => ({ hifz: 'الحفظ', fahm: 'الفهم', tatbiq: 'التطبيق' })[a] || a).join('، ')}. افتح «التحكيم» في حسابك.`;
    if (n.kind === 'results_published') return 'أُعلنت النتائج النهائية للمسابقة. افتح حسابك لترى نتيجة فريقك وأسباب الدرجات.';
    if (n.kind === 'announcement') return `إعلان جديد: ${d.title || ''}`;
    if (n.kind === 'team_chat') return `رسائل جديدة في غرفة ${team}.`;
    if (n.kind === 'team_chat_report') return `بلاغ جديد عن رسالة في غرفة ${team}. افتح الغرفة للمراجعة.`;
    if (n.kind === 'chat_report') return 'بلاغ جديد عن رسالة في غرفة القادة. افتح «التواصل» للمراجعة.';
    if (n.kind === 'chat_muted') return `أوقفت الإدارة ${d.where === 'comments' ? 'تعليقاتك ومشاركتك في الغرفة' : 'مشاركتك في غرف المحادثة'} ${d.hours ? (d.hours === 24 ? 'يومًا واحدًا' : d.hours === 168 ? 'أسبوعًا' : `${d.hours} ساعة`) : 'حتى إشعار آخر'}، ويمكنك القراءة.`;
    if (n.kind === 'post_pending') return `خبر جديد من ${d.team_name ? 'فريق «' + d.team_name + '»' : 'قائد فريق'} ينتظر موافقتك: «${d.snippet || ''}». افتح «الأخبار».`;
    if (n.kind === 'post_reviewed') return d.action === 'publish' ? `نُشر خبرك «${d.snippet || ''}» وصار يراه الجميع.`
      : d.action === 'reject' ? `أعاد المشرف خبرك «${d.snippet || ''}» للتعديل${d.note ? ': ' + d.note : '.'}` : `أخفى المشرف خبرك «${d.snippet || ''}».`;
    if (n.kind === 'comment_new') return `علّق ${d.by || 'أحدهم'} على خبرك «${d.snippet || ''}».`;
    if (n.kind === 'comment_report') return 'بلاغ جديد عن تعليق في الأخبار. افتح «الأخبار» ثم «بلاغات التعليقات».';
    if (n.kind === 'team_leader_new') return `صرت قائد ${/^فريق\s/.test(d.team_name || '') ? '' : 'فريق '}«${d.team_name || ''}». تجد الفريق كاملًا في حسابك.`;
    if (n.kind === 'team_leader_left') return `سلّمت الإدارة قيادة «${d.team_name || ''}» لشخص آخر${d.stays ? '، وبقيت عضوًا في الفريق' : ''}.`;
    if (n.kind === 'submission_new') return `أرسل ${team} عملًا للمراجعة: «${d.title || ''}».`;
    if (n.kind === 'submission_reviewed') return d.status === 'accepted' ? `قُبل عمل فريقك «${d.title || ''}» في المشاريع والمبادرات.`
      : d.status === 'returned' ? `أُعيد عمل «${d.title || ''}» للتعديل: ${d.note || ''}` : `لم يُقبل عمل «${d.title || ''}»${d.note ? ': ' + d.note : '.'}`;
    if (n.kind === 'submission_featured') return d.show ? `صار عمل فريقك «${d.title || ''}» معروضًا في الصفحة الرئيسية للموقع.` : `أُخفي عمل فريقك «${d.title || ''}» من الصفحة الرئيسية.`;
    if (n.kind === 'event_new') return `موعد جديد: ${d.title || ''} — ${fmtWhen(d.starts_at)}${d.place ? ' · ' + d.place : ''}`;
    if (n.kind === 'event_changed') return `تغيّر موعد: ${d.title || ''} — ${fmtWhen(d.starts_at)}${d.place ? ' · ' + d.place : ''}`;
    if (n.kind === 'event_cancelled') return `أُلغي موعد: ${d.title || ''}`;
    if (n.kind === 'event_postponed') return `أُجّل موعد: ${d.title || ''}. يصلك تنبيه حين يُحدَّد الموعد الجديد.`;
    if (n.kind === 'team_disqualified') return `أخرجت إدارة المسابقة ${team} من المسابقة. للاستفسار تواصل مع إدارة المسابقة.`;
    if (n.kind === 'team_out') return `خرج ${team} من المسابقة بقرار من الإدارة، وأُلغيت مبارياته القادمة. تابع «المباريات والمواعيد».`;
    if (n.kind === 'judge_team_out') return `خرج ${team} من المسابقة: لا تحكّمه بعد الآن، ودرجاته لا تُحسب. تابع تحكيم بقية الفرق في «التحكيم».`;
    if (n.kind === 'team_qualified') return `مبارك! تأهّل ${team} إلى الدور النهائي.`;
    if (n.kind === 'link_request') return `${d.parent_name || 'ولي أمر'} يطلب متابعة ${d.child_name || 'أحد أعضاء فريقك'}. أكّد أنه ولي أمره من «نظرة عامة».`;
    if (n.kind === 'link_confirmed') return `أكّد قائد ${team} أنك ولي الأمر، فصرت تتابع ابنك أو ابنتك من حسابك.`;
    if (n.kind === 'link_declined') return `لم يؤكّد قائد ${team} طلب المتابعة. إن كنت ولي الأمر فتواصل معه مباشرة.`;
    if (n.kind === 'seek_adult') return `${d.first_name || 'لاعب'} قال إنه 18 فأكثر في «أبحث عن فريق». تأكّد من ذلك في «أدوات الإدارة» ← الخصوصية.`;
    if (n.kind === 'team_links') return `غيّر قائد ${d.team || 'فريق'} روابط الفريق. راجعها في صفحة البطولة، وامسح أي رابط غير مناسب من «أدوات الإدارة».`;
    if (n.kind === 'album_pending') return `ألبوم بانتظار مراجعتك: «${d.title || ''}»${d.team ? ' من ' + d.team : ''}.`;
    if (n.kind === 'album_new') return `ألبوم صور جديد: «${d.title || ''}»${d.team ? ' · ' + d.team : ''}. تجده في «الألبومات».`;
    if (n.kind === 'album_returned') return `أعادت الإدارة ألبوم «${d.title || ''}»: ${d.note || ''}`.trim();
    if (n.kind === 'album_published') return `نُشر ألبوم «${d.title || ''}» بعد مراجعة الإدارة.`;
    if (n.kind === 'ad_new') return `طلب إعلان جديد من ${d.advertiser || 'جهة'}: ${d.price ?? ''} ${d.currency || ''}. سجّل الدفع حين يصلك، ثم وافق.`.replace(/\s+/g, ' ');
    if (n.kind === 'ad_paid') return `تسلّمت الإدارة مبلغ إعلانك «${d.title || ''}»، وهو بانتظار الموافقة.`;
    if (n.kind === 'ad_approved') return `اعتُمد إعلانك «${d.title || ''}»، ويظهر في أيامه وساعاته.`;
    if (n.kind === 'ad_rejected') return `لم يُقبل إعلانك «${d.title || ''}»: ${d.note || ''}`.trim();
    if (n.kind === 'ad_stopped') return `أوقفت الإدارة إعلانك «${d.title || ''}».${d.note ? ' ' + d.note : ''}`;
    if (n.kind === 'seek_adult_ok') return 'أكّدت الإدارة أنك 18 فأكثر، فصرت ظاهرًا لقادة الفرق.';
    if (n.kind === 'seek_adult_no') return 'لم تؤكّد الإدارة أنك 18 فأكثر، فتوقّف ظهورك للقادة. اختر فئتك العمرية واطلب موافقة وليّ أمرك.';
    if (n.kind === 'qualified_announced') return `أعلنت الإدارة الفرق المتأهلة إلى الدور النهائي: ${(Array.isArray(d.names) ? d.names : []).join('، ')}.`;
    if (n.kind === 'invite_new') return `دعاك ${team} للانضمام إليه. افتح «أبحث عن فريق» لتقبل أو تعتذر.`;
    if (n.kind === 'invite_waiting') return `دعوة ${team} تنتظر ردّك لتكتمل.`;
    if (n.kind === 'invite_answer') return d.accepted ? `قبل ${d.first_name || 'لاعب'} دعوتك وانضم إلى ${team}.` : `اعتذر ${d.first_name || 'لاعب'} عن دعوة ${team}.`;
    if (n.kind === 'seek_approved') return 'وافق ولي أمرك، وأصبحت في قائمة الباحثين عن فريق.';
    if (n.kind === 'pledge_note') return 'كتب لك وليّ أمرك كلمة على وعدك هذا الأسبوع. افتح «رحلتي» لتقرأها.';
    if (n.kind === 'pledge_cheer') return 'شجّعك قائد فريقك على وعدك هذا الأسبوع.';
    if (n.kind === 'pledge_kept') return `وفّى ${d.first_name || 'ابنك'} بوعده هذا الأسبوع. كلمة تشجيع منك تسعده.`;
    if (n.kind === 'pledge_nudge') return `يذكّرك قائد ${team}: اكتب وعد هذا الأسبوع في «رحلتي».`;
    if (n.kind === 'week_theme') return `قيمة هذا الأسبوع: ${d.title || ''}. افتح «رحلتي» لتقرأها.`;
    if (n.kind === 'award') return `نال ${team} وسام «${AWARD[d.kind] || 'التميز'}» من إدارة المسابقة.`;
    if (n.kind === 'admin_task') return `مهمة جديدة من الإدارة لقادة الفرق: ${d.title || ''}`;
    if (n.kind === 'incident_new') return 'سُجّلت واقعة جديدة في سجل الإصابات والطوارئ. افتح «أدوات الإدارة».';
    if (n.kind === 'survey_open') return 'فتحت الإدارة استبيان أولياء الأمور: ثلاثة أسئلة قصيرة عن أثر المسابقة على ابنك. تجده في حسابك.';
    if (n.kind === 'season_closed') return `انتهى «${d.title || 'الموسم'}» وأُرشف. تجد ما حققته فيه في «مواسمي». جزاكم الله خيرًا.`;
    if (n.kind === 'feedback_open') return `رأيك يهمّنا: «${d.title || 'جولة رأي جديدة'}». سؤال سريع في «نظرة عامة»، ولا يظهر اسمك بجانب رأيك.`;
    if (n.kind === 'privacy_request') return `طلب جديد عن البيانات الشخصية (${({ delete: 'حذف', correct: 'تصحيح', other: 'آخر' })[d.kind] || ''}). افتح «أدوات الإدارة» ← «الخصوصية»؛ المهلة 30 يومًا.`;
    if (n.kind === 'honours_announced') return 'أعلنت إدارة المسابقة التكريمات النهائية. افتح حسابك لترى تكريمات فريقك وشهاداتك.';
    if (n.kind === 'honour') return `تكريم جديد في ${team}: ${honTitle(d.kind, d.axis)}. تجد الشهادة في «شهاداتي».`;
    if (n.kind === 'privacy_done') return 'ردّت إدارة المسابقة على طلبك بشأن بياناتك. افتح «الخصوصية» في أعلى حسابك.';
    if (n.kind === 'lead_review') return `كتب المشرف تقييمك القيادي لهذا الأسبوع: ${d.total ?? ''} من 100. افتح «دفتر القيادة والأثر».`;
    if (n.kind === 'appeal_new') return `تظلّم جديد من ${team} بانتظار البتّ. افتح «أدوات الإدارة».`;
    if (n.kind === 'strong_decision') return ({ accepted: `مبارك! قُبلت في «${d.title || 'المؤمن القوي'}». وقّع ميثاق الالتزام في «برامج ينابيع» في حسابك.`,
      waitlist: `أنت في قائمة الانتظار لـ«${d.title || 'المؤمن القوي'}». نخبرك حين يتغيّر شيء.`,
      declined: 'شكرًا لتسجيلك في «المؤمن القوي». نعتذر هذه المرة بكل محبة، ونرحّب بك في الدفعة القادمة.' })[d.status] || 'تغيّرت حالة طلبك في «المؤمن القوي».';
    if (n.kind === 'strong_group') return `صرت في «${d.group || ''}» في برنامج «المؤمن القوي». تجد موجّهك وبطاقة قوتك في «برامج ينابيع».`;
    if (n.kind === 'strong_mentor') return `صرت موجّه «${d.group || ''}» في «${d.title || 'المؤمن القوي'}». تجد مجموعتك وبطاقات القوة في «برامج ينابيع».`;
    if (n.kind === 'strong_project_new') return d.result ? `كتبت «${d.group || ''}» نتيجة مشروعها «${d.title || ''}». راجعها في «برامج ينابيع».` : `أرسلت «${d.group || ''}» خطة مشروعها «${d.title || ''}». راجعها في «برامج ينابيع».`;
    if (n.kind === 'strong_project') return ({ approved: `اعتُمدت خطة مشروعكم «${d.title || ''}». حان وقت التنفيذ!`, returned: `كتب الموجّه ملاحظة على مشروعكم «${d.title || ''}». افتح «برامج ينابيع».`,
      done: `اكتمل مشروعكم «${d.title || ''}». بارك الله في عطائكم.` })[d.status] || 'تغيّرت حالة مشروعكم.';
    if (n.kind === 'lead_nominated') return `رُشّحت لـ«${d.title || 'إعداد القادة'}»: المرحلة الثانية، تأهيل قادة الفرق والمتميزين. تابع ترشيحك في «برامج ينابيع».`;
    if (n.kind === 'lead_cand_review') return d.status === 'accepted' ? 'قُبل ترشيحك لبرنامج «إعداد القادة». تابع تقييماتك وحضورك في «برامج ينابيع».' : 'لم يُقبل ترشيحك لبرنامج «إعداد القادة» هذه المرة.';
    if (n.kind === 'lead_result') return d.result === 'pass' ? 'مبارك! اجتزت برنامج «إعداد القادة». شهادتك في «برامج ينابيع».' : 'انتهى تقييمك في «إعداد القادة». افتح «برامج ينابيع» لترى نتيجتك.';
    if (n.kind === 'appeal_decided') return `بُتّ في تظلّم ${team}: ${d.accepted ? 'قُبل' : 'رُفض'}. اقرأ سبب القرار في «المباريات والمواعيد».`;
    return 'إشعار جديد.';
  }
  function inboxBox() {
    const count = h('b', { class: 'a-bell-n', hidden: true });
    const bell = h('button', { type: 'button', class: 'btn btn-ghost btn-sm a-bell', hidden: true, 'aria-expanded': 'false', 'data-fk': 'bell',
      onclick: () => open(panel.hidden) }, icon('bell'), h('span', { text: 'الإشعارات' }), count);
    const list = h('ul', { class: 'a-inbox-l' });
    const panel = h('section', { class: 'a-card a-inbox', hidden: true, 'aria-label': 'الإشعارات' },
      h('div', { class: 'a-inbox-h' }, h('h3', {}, icon('bell'), h('span', { text: 'الإشعارات' })),
        h('button', { type: 'button', class: 'a-link', text: 'إغلاق', onclick: () => open(false) })), list);
    let rows = [];
    // the pop-up (0025): the big changes show at the top of the account as they arrive, once each (this tab remembers)
    const pop = h('div', { class: 'a-pop-wrap', 'data-pop': '', role: 'status', 'aria-live': 'polite' });
    const POP_KINDS = new Set(['link_request', 'link_confirmed', 'link_declined', 'seek_adult_ok', 'seek_adult_no', 'team_disqualified', 'team_out', 'judge_team_out', 'team_qualified', 'qualified_announced', 'event_postponed', 'event_cancelled',
      'event_changed', 'team_status', 'team_approved', 'team_seated', 'results_published', 'honours_announced', 'appeal_decided', 'judge_assigned', 'announcement', 'result_returned']);
    const POP_TONE = { link_confirmed: 'ok', seek_adult_ok: 'ok', link_declined: 'bad', seek_adult_no: 'bad', team_disqualified: 'bad', team_out: 'bad', judge_team_out: 'bad', event_cancelled: 'bad', event_postponed: 'sun', event_changed: 'sun',
      team_qualified: 'ok', qualified_announced: 'ok', team_approved: 'ok', team_seated: 'ok', results_published: 'ok', honours_announced: 'ok' };
    const POP_ICON = { bad: 'alert', sun: 'clock', ok: 'trophy' };
    // shown once per page; when the page opens, only what arrived in the last 30 minutes (the rest waits in «الإشعارات»)
    function popUp(list) {
      const me = (YB.session() && YB.session().user && YB.session().user.id) || '';
      if (S.popUid !== me) { S.popUid = me; S.popSeen = null; }   // another account on this page starts afresh
      const first = !S.popSeen, seen = S.popSeen || (S.popSeen = new Set());
      const fresh = list.filter(n => !n.read_at && POP_KINDS.has(n.kind) && !seen.has(n.id) && Date.now() - Date.parse(n.created_at) < (first ? 30 * 6e4 : 3 * 864e5));
      list.forEach(n => seen.add(n.id));
      if (!fresh.length) return;
      // the weightiest change shows first (being out or qualified matters more than one date)
      const RANK = ['team_disqualified', 'team_qualified', 'judge_team_out', 'team_seated', 'team_approved', 'team_status', 'results_published', 'honours_announced', 'qualified_announced', 'team_out'];
      const rank = k => { const i = RANK.indexOf(k); return i < 0 ? RANK.length : i; };
      fresh.sort((x, y) => rank(x.kind) - rank(y.kind) || Date.parse(y.created_at) - Date.parse(x.created_at));
      const n = fresh[0], tone = POP_TONE[n.kind] || 'brand';
      const close = () => { put(pop); };
      put(pop, h('div', { class: 'a-pop t-' + tone, 'data-pop-kind': n.kind },
        h('span', { class: 'a-pop-i' }, icon(POP_ICON[tone] || 'bell')),
        h('div', { class: 'a-pop-t' }, h('b', { text: noteText(n) }),
          n.data && n.data.note ? h('p', { text: String(n.data.note) }) : null,
          fresh.length > 1 ? h('small', { text: fresh.length === 2 ? 'وإشعار آخر ينتظرك في «الإشعارات».' : `و${fresh.length - 1} إشعارات أخرى تنتظرك في «الإشعارات».` }) : null),
        h('div', { class: 'a-pop-a' },
          btn('افتح الإشعارات', 'bell', 'btn-ghost', () => { close(); open(true); }, { 'data-fk': 'pop-open' }),
          btn('إغلاق', 'x', 'btn-ghost', close, { 'data-fk': 'pop-close', 'aria-label': 'إغلاق التنبيه' }))));
      FX.pulse(pop.firstChild, tone === 'ok' ? 'fx-pop' : 'fx-ringing');
      if (n.kind === 'team_qualified') FX.confetti();
    }
    function paint() {
      const unread = rows.filter(n => !n.read_at).length;
      count.textContent = String(unread);
      count.hidden = !unread;
      if (unread > (paint.seen || 0)) FX.pulse(bell, 'fx-ringing');
      paint.seen = unread;
      bell.setAttribute('aria-label', unread ? `الإشعارات: ${unread} غير مقروء` : 'الإشعارات');
      put(list, ...(rows.length ? rows.map(n => h('li', { class: 'a-inbox-i' + (n.read_at ? '' : ' new') },
        h('p', { text: noteText(n) }),
        n.data && n.data.note ? h('p', { class: 'a-note' }, h('b', { text: 'الملاحظة: ' }), String(n.data.note)) : null,
        h('small', { class: 'a-hint', text: fmtDate(n.created_at) }))) : [h('li', { class: 'a-empty', text: 'لا توجد إشعارات بعد.' })]));
    }
    async function load() {
      const r = await read('yb_notifications', { select: 'id,kind,data,read_at,created_at', order: 'created_at.desc', limit: 30 });
      if (!r.ok) return; // no inbox on this backend yet: the bell stays hidden
      rows = Array.isArray(r.data) ? r.data : [];
      bell.hidden = false;
      paint();
      popUp(rows);
    }
    async function open(on) {
      panel.hidden = !on;
      bell.setAttribute('aria-expanded', String(on));
      if (!on) { bell.focus({ preventScroll: true }); return; }
      const h3 = panel.querySelector('h3');
      if (h3) { h3.tabIndex = -1; h3.focus({ preventScroll: true }); }
      if (rows.some(n => !n.read_at)) {
        const r = await YB.rpc('yb_mark_read', {});
        if (r.ok) { const now = new Date().toISOString(); rows.forEach(n => { if (!n.read_at) n.read_at = now; }); setTimeout(paint, 1500); }
      }
    }
    function start() {
      if (S.stopInbox) { S.stopInbox(); S.stopInbox = null; }
      S.stopInbox = YB.poll ? YB.poll(load, INBOX_MS) : null;
      if (!S.stopInbox) load();
      // a phone alert that reaches this browser while the page is open: show it now, not at the next check
      S.inboxNow = load;
      if (!S.swNote && 'serviceWorker' in navigator && navigator.serviceWorker.addEventListener) {
        S.swNote = true;
        navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'yb-note' && S.inboxNow) S.inboxNow(); });
      }
    }
    return { bell, panel, pop, start };
  }


  /* ------------------------------------------------------------------ unified schedule: dates + attendance (SPEC 4.10.3, 4.11) */
  const KINDS = { match: 'مباراة', round: 'جولة', workshop: 'ورشة', recitation: 'موعد تسميع', other: 'موعد' };
  const EV_SELECT = 'id,competition,kind,title,starts_at,place,team_ids,category,status,note';
  const pad2 = n => String(n).padStart(2, '0');
  const localParts = iso => { const d = new Date(iso); return isNaN(d) ? { date: '', time: '' } : { date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` }; };
  function fmtWhen(iso) { try { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  const evChip = st => st === 'cancelled' ? chip('أُلغي', 'bad') : st === 'postponed' ? chip('أُجّل', 'sun') : st === 'changed' ? chip('تغيّر الموعد', 'sun') : null;
  const isPast = e => new Date(e.starts_at).getTime() < Date.now() - 3 * 36e5;
  function lg2Box() {
    if (!Array.isArray(W.lg2Rows) || !W.lg2Rows.length) return null;
    return h('details', { class: 'a-rules' }, h('summary', { text: W.lg2Title || 'التأخر والغياب والانسحاب' }),
      h('table', { class: 'a-ptable' }, h('tbody', {}, W.lg2Rows.map(r => h('tr', {}, h('th', { scope: 'row', text: r[0] }), h('td', { text: r[1] }))))),
      h('p', { class: 'a-hint', text: 'تسجيل الحضور هنا لا يطبّق أي عقوبة تلقائيًا: القرار للجنة المسابقة وفق اللائحة.' }));
  }

  // admin / officer: create, edit and cancel the dates of the given competitions, and mark who came
  function eventManager(comps, teamsFn, fk) {
    const M = { events: [], att: [], editing: null, open: null, loaded: false, err: '' };
    const el = h('section', { class: 'a-card a-evm', 'aria-labelledby': 'evm-h-' + fk });
    const teams = () => (teamsFn() || []).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar'));
    const tname = id => { const t = (teamsFn() || []).find(x => x.id === id); return t ? t.name : 'فريق'; };
    async function load() {
      const filter = comps.length === 1 ? { competition: 'eq.' + comps[0] } : { competition: 'in.(' + comps.join(',') + ')' };
      const [e, a] = await Promise.all([read('yb_events', { select: EV_SELECT, filter, order: 'starts_at.asc' }),
        read('yb_attendance', { select: 'event_id,team_id,rsvp,presence,late_minutes' }), placesLoad()]);
      if (!e.ok) { M.err = YB.errorText(e.error); M.loaded = true; return; }
      M.err = ''; M.events = e.data || []; M.att = a.ok ? (a.data || []) : []; M.loaded = true;
    }
    async function refresh(msg, focusKey) { await load(); paint(focusKey); if (msg) say(msg); }
    function form(ev) {
      const p = ev ? localParts(ev.starts_at) : { date: '', time: '16:00' };
      const id = uid('evf');
      const comp = h('select', { id: id + 'c', class: 'a-select', name: 'competition' }, comps.map(c => h('option', { value: c, selected: ev ? ev.competition === c : false, text: COMPS[c] || c })));
      const kind = h('select', { id: id + 'k', class: 'a-select', name: 'kind' }, Object.keys(KINDS).map(k => h('option', { value: k, selected: ev ? ev.kind === k : k === 'match', text: KINDS[k] })));
      const title = field({ label: 'العنوان', name: 'title', required: true, max: 80, value: ev ? ev.title : '', hint: 'مثل: الجولة الأولى، ورشة القيادة، تسميع الآيات 1–9. لا تكتب اسم طفل.' });
      const date = field({ label: 'التاريخ', name: 'date', type: 'date', required: true, value: p.date, dir: 'ltr' });
      const time = field({ label: 'الساعة', name: 'time', type: 'time', required: true, value: p.time, dir: 'ltr' });
      const place = field({ label: 'المكان', name: 'place', max: 80, value: ev && ev.place ? ev.place : '' });
      // a place from the list (0027): its name goes into the date, and everyone gets the map link
      const plist = (PL.list || []).filter(x => x.active !== false);
      const psel = plist.length ? h('select', { id: id + 'p', class: 'a-select', 'data-fk': 'ev-place' }, h('option', { value: '', text: 'مكان آخر (اكتبه في الحقل)' }),
        plist.map(x => h('option', { value: x.id, selected: !!(ev && ev.place === x.name), text: x.name }))) : null;
      if (psel) psel.addEventListener('change', () => { const x = plist.find(y => y.id === psel.value); if (x) place.input.value = x.name; });
      const pselBox = psel ? h('label', { class: 'a-f', for: id + 'p' }, h('span', { class: 'a-l', text: 'اختر من أماكن المسابقة' }), psel) : null;
      const cat = field({ label: 'الفئة (اختيارية)', name: 'category', max: 40, value: ev && ev.category ? ev.category : '', hint: 'مثل: المجموعة أ، الفئة العمرية، الدور الأول.' });
      const note = field({ label: 'ملاحظة (اختيارية)', name: 'note', max: 300, value: ev && ev.note ? ev.note : '' });
      const chosen = new Set(ev ? ev.team_ids || [] : []);
      const tlist = teams();
      const tbox = h('fieldset', { class: 'a-comps a-evteams' }, h('legend', { text: 'الفرق المعنية' }),
        tlist.length ? tlist.map(t => h('label', { class: 'a-check' }, h('input', { type: 'checkbox', value: t.id, checked: chosen.has(t.id) }), h('span', { text: t.name })))
          : h('small', { class: 'a-hint', text: 'لا توجد فرق معتمدة بعد.' }),
        h('small', { class: 'a-hint', text: 'إن لم تختر فريقًا يشمل الموعد كل الفرق المعتمدة.' }));
      const f = h('form', { class: 'a-form a-evform', 'aria-label': ev ? 'تعديل الموعد' : 'إضافة موعد' },
        h('div', { class: 'a-grid2' },
          comps.length > 1 ? h('label', { class: 'a-f', for: id + 'c' }, h('span', { class: 'a-l', text: 'المسابقة' }), comp) : null,
          h('label', { class: 'a-f', for: id + 'k' }, h('span', { class: 'a-l', text: 'النوع' }), kind)),
        title, h('div', { class: 'a-grid2' }, date, time), pselBox, place, cat, tbox, note,
        h('div', { class: 'a-actions' }, submitBtn(ev ? 'حفظ التعديل' : 'أضف الموعد', 'check'),
          h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { M.editing = null; paint(); } })));
      bind(f, async () => {
        const t = title.input.value.trim();
        if (t.length < 2 || t.length > 80) return showErr(f, 'العنوان من حرفين إلى 80 حرفًا.', title.input);
        if (!date.input.value || !time.input.value) return showErr(f, 'اختر التاريخ والساعة.', date.input);
        const at = new Date(date.input.value + 'T' + time.input.value);
        if (isNaN(at)) return showErr(f, 'التاريخ أو الساعة غير صحيحين.', date.input);
        const row = { competition: comps.length > 1 ? comp.value : comps[0], kind: kind.value, title: t, starts_at: at.toISOString(),
          place: place.input.value.trim() || null, category: cat.input.value.trim() || null, note: note.input.value.trim() || null,
          team_ids: [...tbox.querySelectorAll('input:checked')].map(x => x.value) };
        if (PL.list) { const x = psel && plist.find(y => y.id === psel.value); row.place_id = x && row.place === x.name ? x.id : null; }
        showErr(f, '');
        const r = ev ? await YB.update('yb_events', { id: 'eq.' + ev.id }, row, { returning: true }) : await YB.insert('yb_events', row, { returning: true });
        if (!wrote(r)) { if (sessionLost(r)) return; return showErr(f, errMsg(r), title.input); }
        M.editing = null;
        await refresh(ev ? 'حُفظ الموعد، ووصل تنبيه للفرق المعنية إن تغيّر الوقت أو المكان.' : 'أُضيف الموعد، ووصل تنبيه للفرق المعنية.', 'evadd-' + fk);
      });
      return f;
    }
    function attendance(ev) {
      const ids = (ev.team_ids || []).length ? ev.team_ids : teams().map(t => t.id);
      const rows = ids.map(tid => {
        const a = M.att.find(x => x.event_id === ev.id && x.team_id === tid) || {};
        const sel = h('select', { class: 'a-select', 'aria-label': 'حضور ' + tname(tid), 'data-fk': `pr-${ev.id}-${tid}` },
          [['', '—'], ['present', 'حضر'], ['absent', 'غاب']].map(o => h('option', { value: o[0], selected: (a.presence || '') === o[0], text: o[1] })));
        const late = h('input', { type: 'number', min: 0, max: 600, class: 'a-late', inputmode: 'numeric', 'aria-label': 'دقائق التأخر لـ ' + tname(tid), value: a.late_minutes === null || a.late_minutes === undefined ? '' : String(a.late_minutes), disabled: a.presence !== 'present' });
        sel.addEventListener('change', () => { late.disabled = sel.value !== 'present'; if (late.disabled) late.value = ''; });
        const save = btn('حفظ', 'check', 'btn-ghost', async () => {
          if (save.dataset.busy) return;
          save.dataset.busy = '1';
          const lm = late.value === '' ? null : num(late.value);
          const r = await YB.rpc('yb_mark_attendance', { event_id: ev.id, team_id: tid, presence: sel.value || null, late_minutes: sel.value === 'present' ? lm : null });
          delete save.dataset.busy;
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await refresh(`سُجّل حضور ${tname(tid)}.`, `pr-${ev.id}-${tid}`);
        }, { 'data-fk': `prs-${ev.id}-${tid}` });
        const rsvp = a.rsvp === 'yes' ? chip('أكّد الحضور', 'ok') : a.rsvp === 'no' ? chip('اعتذر', 'bad') : chip('لم يرد', 'muted');
        return h('li', { class: 'a-attrow', 'data-team': tid }, h('b', { text: tname(tid) }), rsvp, sel, h('label', { class: 'a-latew' }, h('span', { text: 'دقائق التأخر' }), late), save);
      });
      return h('div', { class: 'a-att' }, h('h4', { text: 'حضور الفرق' }), h('ul', { class: 'a-attlist' }, rows), lg2Box());
    }
    function evItem(ev) {
      const open = M.open === ev.id;
      const acts = [btn('تعديل', 'user', 'btn-ghost', () => { M.editing = ev.id; paint(); const f = el.querySelector('.a-evform input'); if (f) f.focus(); }, { 'data-fk': 'eve-' + ev.id }),
        btn(open ? 'إخفاء الحضور' : 'حضور الفرق', 'user-check', 'btn-ghost', () => { M.open = open ? null : ev.id; paint('eva-' + ev.id); }, { 'data-fk': 'eva-' + ev.id, 'aria-expanded': String(open) })];
      if (ev.status !== 'cancelled' && ev.status !== 'postponed') acts.push(armed(btn('أجّل الموعد', 'clock', 'btn-ghost', () => {}, { 'data-fk': 'evp-' + ev.id }), 'اضغط مرة أخرى لتأكيد التأجيل', async () => {
        const r = await YB.update('yb_events', { id: 'eq.' + ev.id }, { status: 'postponed' }, { returning: true });
        if (!wrote(r)) { if (!sessionLost(r)) say(errMsg(r)); return; }
        await refresh('أُجّل الموعد، ووصل تنبيه للفرق المعنية. عدّل الوقت حين يُعرف الموعد الجديد، فيصلهم تنبيه آخر.', 'eva-' + ev.id);
      }));
      if (ev.status !== 'cancelled') acts.push(armed(btn('ألغِ الموعد', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': 'evc-' + ev.id }), 'اضغط مرة أخرى لتأكيد الإلغاء', async () => {
        const r = await YB.update('yb_events', { id: 'eq.' + ev.id }, { status: 'cancelled' }, { returning: true });
        if (!wrote(r)) { if (!sessionLost(r)) say(errMsg(r)); return; }
        await refresh('أُلغي الموعد، ووصل تنبيه للفرق المعنية.', 'eva-' + ev.id);
      }));
      const teamsTxt = (ev.team_ids || []).length ? ev.team_ids.map(tname).join(' · ') : 'كل الفرق المعتمدة';
      return h('li', { class: 'a-ev' + (ev.status === 'cancelled' ? ' is-cancelled' : ''), 'data-event': ev.id },
        h('div', { class: 'a-ev-h' }, h('b', { text: ev.title }), evChip(ev.status)),
        h('p', { class: 'a-ev-m', text: [fmtWhen(ev.starts_at), ev.place].filter(Boolean).join(' · ') }), evMap(ev),
        h('p', { class: 'a-ev-m', text: [KINDS[ev.kind], COMPS[ev.competition], ev.category, teamsTxt].filter(Boolean).join(' · ') }),
        ev.note ? h('p', { class: 'a-hint', text: ev.note }) : null,
        M.editing === ev.id ? form(ev) : h('div', { class: 'a-actions' }, acts),
        open ? attendance(ev) : null);
    }
    function paint(focusKey) {
      const head = h('h3', { id: 'evm-h-' + fk }, icon('calendar'), h('span', { text: 'المواعيد: ' + comps.map(c => COMPS[c] || c).join('، ') }));
      if (!M.loaded) { put(el, head, skeleton()); return; }
      if (M.err) { put(el, head, errorBlock(M.err, () => refresh())); return; }
      const up = M.events.filter(e => !isPast(e)), past = M.events.filter(isPast);
      put(el, head,
        h('p', { class: 'a-lead', text: 'يصل تنبيه للفرق المعنية عند إضافة موعد أو تغيير وقته أو مكانه أو إلغائه. يظهر الموعد للجميع في «الجدول» بلوحة البطولة.' }),
        M.editing === 'new' ? form(null) : h('div', { class: 'a-actions' }, btn('أضف موعدًا', 'calendar', 'btn-primary', () => { M.editing = 'new'; paint(); const f = el.querySelector('.a-evform input'); if (f) f.focus(); }, { 'data-fk': 'evadd-' + fk })),
        up.length ? h('ul', { class: 'a-evlist' }, up.map(evItem)) : h('p', { class: 'a-empty', text: 'لا توجد مواعيد قادمة.' }),
        past.length ? h('details', { class: 'a-past' }, h('summary', { text: `مواعيد مضت (${past.length})` }), h('ul', { class: 'a-evlist' }, past.slice().reverse().map(evItem))) : null);
      if (focusKey) { const f2 = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (f2) f2.focus({ preventScroll: true }); }
    }
    paint();
    load().then(() => paint());
    return { el, refresh };
  }

  // leader / member / parent: the team's coming dates; the leader confirms or declines attendance
  function teamDates(teamId, teamStatus, canRsvp) {
    const el = h('section', { class: 'a-card a-dates', 'aria-label': 'المواعيد القادمة' });
    async function paint(msg, focusKey) {
      const [e, a] = await Promise.all([read('yb_events', { select: EV_SELECT, order: 'starts_at.asc' }),
        canRsvp ? read('yb_attendance', { select: 'event_id,team_id,rsvp', filter: { team_id: 'eq.' + teamId } }) : Promise.resolve({ ok: true, data: [] }), placesLoad()]);
      if (!e.ok) { el.hidden = true; return; } // no schedule on this backend yet
      el.hidden = false;
      const mine = (e.data || []).filter(ev => !isPast(ev) && ((ev.team_ids || []).indexOf(teamId) >= 0 || ((ev.team_ids || []).length === 0 && teamStatus === 'approved')));
      const att = a.ok ? (a.data || []) : [];
      const rows = mine.map(ev => {
        const my = att.find(x => x.event_id === ev.id) || {};
        const acts = [];
        if (canRsvp && ev.status !== 'cancelled') {
          const answer = async v => {
            const r = await YB.rpc('yb_rsvp', { event_id: ev.id, team_id: teamId, answer: v });
            if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
            paint(v === 'yes' ? 'سُجّل أن الفريق سيحضر.' : 'سُجّل اعتذار الفريق.', `rsvp-${v}-${ev.id}`);
          };
          acts.push(h('div', { class: 'a-rsvp', role: 'group', 'aria-label': 'هل سيحضر الفريق؟' },
            btn('سنحضر', 'check', my.rsvp === 'yes' ? 'btn-primary' : 'btn-ghost', () => answer('yes'), { 'aria-pressed': String(my.rsvp === 'yes'), 'data-fk': 'rsvp-yes-' + ev.id }),
            btn('نعتذر', 'x', my.rsvp === 'no' ? 'btn-primary' : 'btn-ghost', () => answer('no'), { 'aria-pressed': String(my.rsvp === 'no'), 'data-fk': 'rsvp-no-' + ev.id })));
        }
        return h('li', { class: 'a-ev' + (ev.status === 'cancelled' ? ' is-cancelled' : ''), 'data-event': ev.id },
          h('div', { class: 'a-ev-h' }, h('b', { text: ev.title }), evChip(ev.status)),
          h('p', { class: 'a-ev-m', text: [fmtWhen(ev.starts_at), ev.place].filter(Boolean).join(' · ') }), evMap(ev),
          h('p', { class: 'a-ev-m', text: [KINDS[ev.kind], COMPS[ev.competition], ev.category].filter(Boolean).join(' · ') }),
          ev.note ? h('p', { class: 'a-hint', text: ev.note }) : null, acts);
      });
      put(el, ...[h('h3', {}, icon('calendar'), h('span', { text: 'المواعيد القادمة' })),
        canRsvp && rows.length ? h('p', { class: 'a-lead', text: 'أكّد حضور فريقك قبل كل موعد. يصلك تنبيه هنا عند أي تغيير.' }) : null,
        rows.length ? h('ul', { class: 'a-evlist' }, rows) : h('p', { class: 'a-empty', text: 'لا توجد مواعيد قادمة لفريقك الآن.' }),
        h('p', { class: 'a-hint' }, h('a', { href: 'tournament.html#schedule', text: 'الجدول الكامل في لوحة البطولة' }))].filter(Boolean));
      if (focusKey) { const f = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (f) f.focus({ preventScroll: true }); }
      if (msg) say(msg);
    }
    el.hidden = true;
    paint();
    return el;
  }

  /* ------------------------------------------------------------------ schedule / results (tournament state) */
  function nameOf(state, id) { const t = (state.teams || []).find(x => x.id === id); return t ? t.name : '—'; }
  function scheduleBox(team) {
    const body = h('div', { class: 'a-sched-b' }, skeleton());
    const box = h('section', { class: 'a-card a-sched', 'aria-label': 'الجدول والنتائج: ' + team.name }, h('h3', {}, icon('calendar'), h('span', { text: team.name ? 'الجدول والنتائج · ' + team.name : 'الجدول والنتائج' })), body);
    let last = '';
    return {
      node: box,
      update(row) {
        const old = body.querySelector('.a-sched-err');
        if (old) old.remove();
        const key = row === null ? 'none' : (row && row.updated_at) || 'x';
        if (key === last && last !== '') return;
        last = key;
        put(body, drawSchedule(row, team));
      },
      fail() { if (!body.querySelector('.a-sched-err')) body.append(h('p', { class: 'a-sched-err a-hint', text: 'تعذّر تحديث الجدول الآن، وسنعيد المحاولة تلقائيًا.' })); }
    };
  }
  function drawSchedule(row, team) {
    const empty = msg => h('p', { class: 'a-empty', text: msg });
    if (!row || !row.state) return empty('لم تُنشر بيانات البطولة بعد. سيظهر هنا جدول فريقك ونتائجه عند نشرها.');
    if (!window.YTour) return empty('تعذّر عرض الجدول على هذه الصفحة. افتح لوحة البطولة لمتابعة النتائج.');
    const st = row.state;
    const t = (st.teams || []).find(x => x.id === team.id) || (st.teams || []).find(x => x.name === team.name);
    if (!t) return empty('فريقك غير مُدرج في لوحة البطولة بعد.');
    let v;
    try { v = window.YTour.teamView(st, t.id); } catch (e) { return empty('تعذّر قراءة بيانات البطولة الآن.'); }
    const out = h('div', { class: 'a-sched-in' });
    // football
    const fb = h('div', { class: 'a-sport' }, h('h4', { text: W.football || 'كرة القدم' }), h('p', { class: 'a-state', text: FOOT[v.status] || '' }));
    if (v.group !== null && v.row) {
      const r = v.row;
      fb.append(h('p', { class: 'a-sub', text: `المجموعة ${v.groupName} · المركز ${v.position}` }),
        h('ul', { class: 'a-stats', 'aria-label': 'ترتيب الفريق' }, [['النقاط', r.pts], ['لعب', r.p], ['فوز', r.w], ['تعادل', r.d], ['خسارة', r.l], ['له', r.gf], ['عليه', r.ga], ['الفارق', r.gd]]
          .map(([k, val]) => h('li', {}, h('b', { text: String(val) }), h('span', { text: k })))));
    }
    if (v.matches.length) {
      fb.append(h('ul', { class: 'a-matches' }, v.matches.map(m => {
        let res = 'لم تُلعب بعد';
        let tone = '';
        if (m.played && m.result) {
          res = `${m.result.gf} – ${m.result.ga} · ${{ W: 'فوز', L: 'خسارة', D: 'تعادل' }[m.result.outcome]}`;
          tone = { W: 'ok', L: 'bad', D: 'sun' }[m.result.outcome];
        }
        return h('li', { class: 'a-match' },
          h('span', { class: 'a-m-t', text: `${STAGE[m.stage] || ''} · الجولة ${m.round}` }),
          h('b', { class: 'a-m-o', text: 'ضد ' + nameOf(st, m.opponent) }),
          h('span', { class: 'a-m-r ' + tone, text: res }),
          m.date || m.time ? h('span', { class: 'a-m-d', text: [m.date, m.time].filter(Boolean).join(' · ') }) : null,
          m.result && m.result.adm ? chip('نتيجة إدارية', 'sun') : null);
      })));
    } else if (v.group === null) fb.append(h('p', { class: 'a-hint', text: 'تظهر المباريات بعد القرعة.' }));
    out.append(fb);
    // chess (no player names, ever)
    const cv = v.chess || { stage: 'none', matches: [] };
    const ch = h('div', { class: 'a-sport' }, h('h4', { text: W.chess || 'الشطرنج' }), h('p', { class: 'a-state', text: CHESS[cv.stage] || '' }));
    if (cv.matches.length) {
      ch.append(h('ul', { class: 'a-matches' }, cv.matches.map(m => h('li', { class: 'a-match' },
        h('span', { class: 'a-m-t', text: CHESS_ROUND[m.round] || '' }),
        h('b', { class: 'a-m-o', text: 'ضد ' + nameOf(st, m.opponent) }),
        h('span', { class: 'a-m-r ' + (m.won === true ? 'ok' : m.won === false ? 'bad' : ''), text: m.won === true ? 'فاز فريقك' : m.won === false ? 'فاز الخصم' : 'لم تُلعب بعد' })))));
    }
    out.append(ch);
    return out;
  }
  function startSchedule(boxes) {
    stopPoll();
    if (!boxes.length) return;
    S.stopPoll = YB.poll(async () => {
      let row;
      try { row = await YB.getState(); } catch (e) { boxes.forEach(b => b.fail()); return; }
      boxes.forEach(b => b.update(row || null));
    }, POLL_MS);
  }
  function stopPoll() { if (S.stopPoll) { S.stopPoll(); S.stopPoll = null; } }

  /* ------------------------------------------------------------------ ADMIN */
  const A = { teams: [], members: [], profiles: [], officers: [], state: undefined, tab: 'home', filter: 'all', q: '', open: {}, notes: {}, pq: '', roleDraft: {}, body: null, me: null };

  async function loadAdmin() {
    const [t, m, p] = await Promise.all([
      read('teams', { select: 'id,name,area,status,admin_note,leader_id,created_at,updated_at,fee_status,fee_receipt,ref_code,waitlist,waitlist_at', order: 'created_at.desc' }),
      read('team_members', { select: 'id,team_id,full_name,age,guardian_name,guardian_phone,is_leader,user_id,consent_status,consent_at,created_at,roles', order: 'created_at.asc' }),
      read('profiles', { select: 'id,email,full_name,role,phone,created_at', order: 'created_at.desc' })]);
    for (const r of [t, m, p]) if (!r.ok) return r;
    A.teams = t.data || []; A.members = m.data || []; A.profiles = p.data || [];
    const o = await read('yb_officers', { select: 'user_id,competition' });
    A.officers = o.ok && Array.isArray(o.data) ? o.data : [];
    const e = await YB.rpc('yb_entry_list', {});
    A.entries = e.ok && Array.isArray(e.data) ? e.data : [];
    return { ok: true };
  }
  const membersOf = id => A.members.filter(m => m.team_id === id).sort((a, b) => (b.is_leader ? 1 : 0) - (a.is_leader ? 1 : 0));
  const leaderName = t => { const m = membersOf(t.id).find(x => x.is_leader); const p = A.profiles.find(x => x.id === t.leader_id); return (p && p.full_name) || (m && m.full_name) || '—'; };

  async function viewAdmin(profile, seq) {
    const sh = shell(profile);
    sh.body.append(skeleton());
    A.me = profile.id;
    mount(sh.el, S.focusNext);
    const r = await loadAdmin();
    if (seq !== S.seq) return;
    if (!r.ok) {
      if (sessionLost(r.error)) return;
      put(sh.body, errorBlock(YB.errorText(r.error), () => { put(sh.body, skeleton()); route(); }));
      return;
    }
    A.body = sh.body;
    drawAdmin();
  }

  function counters() {
    const c = { draft: 0, submitted: 0, returned: 0, approved: 0, rejected: 0 };
    A.teams.forEach(t => { if (c[t.status] !== undefined) c[t.status]++; });
    const tiles = [['all', 'كل الفرق', A.teams.length]].concat(Object.keys(STATUS).map(k => [k, STATUS[k], c[k]]));
    return h('ul', { class: 'a-counters', 'aria-label': 'عدد الفرق حسب الحالة' }, tiles.map(([k, label, n]) => h('li', {},
      h('button', { type: 'button', class: 'a-count s-' + k, 'aria-pressed': String(A.filter === k), 'data-fk': 'count-' + k, onclick: () => { A.filter = k; A.tab = 'teams'; drawAdmin('count-' + k); } },
        h('b', { text: String(n) }), h('span', { text: label })))));
  }
  function adminTabs() {
    const defs = [['home', 'الرئيسية', 'home'], ['plan', 'الخطة والمؤشرات', 'route'], ['tools', 'أدوات الإدارة', 'grid'], ['teams', 'الفرق', 'users'], ['stats', 'الإحصاءات', 'chart'], ['feed', 'الأخبار', 'megaphone'], ['albums', 'الألبومات', 'image'], ['library', 'المكتبة', 'book-open'], ['ads', 'الإعلانات', 'megaphone'], ['people', 'الأشخاص', 'user'], ['schedule', 'الجدول', 'calendar'], ['results', 'النتائج', 'flag'], ['projects', 'المشاريع', 'image'], ['comms', 'التواصل', 'bell'], ['judging', 'التحكيم', 'scale'], ['tour', 'لوحة البطولة', 'trophy'], ['export', 'تصدير', 'file-text']];
    const list = h('div', { role: 'tablist', 'aria-label': 'أقسام الإدارة', class: 'a-tabs a-tabs-4 a-tabs-5 a-tabs-6 a-tabs-7 a-tabs-8 a-tabs-9 a-tabs-11' });
    const els = defs.map(([k, label, ic], i) => {
      const on = A.tab === k;
      const b = h('button', { type: 'button', role: 'tab', id: 'at-' + k, 'aria-controls': 'ap-' + k, 'aria-selected': String(on), tabIndex: on ? 0 : -1, class: 'a-tab', 'data-fk': 'tab-' + k,
        onclick: () => { A.tab = k; drawAdmin('tab-' + k); },
        onkeydown: e => {
          let j = null;
          if (e.key === 'ArrowLeft') j = (i + 1) % defs.length; else if (e.key === 'ArrowRight') j = (i - 1 + defs.length) % defs.length;
          else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = defs.length - 1;
          if (j !== null) { e.preventDefault(); A.tab = defs[j][0]; drawAdmin('tab-' + defs[j][0]); }
        } }, icon(ic), h('span', { text: label }));
      return b;
    });
    list.append(...els);
    return list;
  }
  function drawAdmin(focusKey) {
    const keep = focusKey || (document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.fk : '');
    const panel = h('div', { role: 'tabpanel', id: 'ap-' + A.tab, 'aria-labelledby': 'at-' + A.tab, class: 'a-panel' });
    if (A.tab === 'home') drawAdminHome(panel);
    else if (A.tab === 'plan') drawAdminPlan(panel);
    else if (A.tab === 'tools') drawAdminTools(panel);
    else if (A.tab === 'teams') drawAdminTeams(panel);
    else if (A.tab === 'stats') drawAdminStats(panel);
    else if (A.tab === 'feed') { if (!S.feed) { S.feed = feedDesk('feed'); S.feed.start(); } panel.append(S.feed.el); }
    else if (A.tab === 'albums') {
      if (!A.alb) { A.alb = albumsDesk('aalb', { admin: true, canCreate: true, teams: () => A.teams.filter(t => t.status === 'approved' && !t.waitlist).map(t => ({ id: t.id, name: t.name })) }); A.alb.start(); }
      panel.append(A.alb.el);
    }
    else if (A.tab === 'library') { if (!A.lib) { A.lib = libraryDesk('alib', true); A.lib.start(); } panel.append(A.lib.el); }
    else if (A.tab === 'ads') { if (!A.ads) { A.ads = adsDesk(); A.ads.start(); } panel.append(A.ads.el); }
    else if (A.tab === 'people') drawAdminPeople(panel);
    else if (A.tab === 'tour') drawAdminTour(panel);
    else if (A.tab === 'results') {
      if (!A.res) { A.res = resultsDesk(['football', 'chess'], true, 'ares'); A.res.start(); }
      if (!A.today) { A.today = todayCard(); A.today.start(); }
      panel.append(A.today, A.res.el);
    }
    else if (A.tab === 'judging') {
      if (!A.judge) { A.judge = judgingAdmin('ajdg'); A.judge.start(); }
      panel.append(A.judge.el);
    }
    else if (A.tab === 'comms') {
      if (!A.ann) { A.ann = announceDesk('aann'); A.ann.start(); }
      if (!A.chat) { A.chat = chatRoom(true, 'achat'); A.chat.start(); }
      if (!A.tcd) { A.tcd = teamRoomsDesk(); A.tcd.start(); }
      panel.append(A.ann.el, A.tcd.el, A.chat.el);
    }
    else if (A.tab === 'projects') {
      if (!A.proj) { A.proj = projectsDesk(true, 'aprj'); A.proj.start(); }
      panel.append(A.proj.el);
    }
    else if (A.tab === 'schedule') {
      if (!A.evm) A.evm = eventManager(Object.keys(COMPS), () => A.teams.map(t => ({ id: t.id, name: t.name })), 'adm');
      if (!A.pld) A.pld = placesDesk();
      panel.append(A.pld, A.evm.el);
    }
    else drawAdminExport(panel);
    if (S.sh) put(S.sh.nav, adminTabs());
    put(A.body, A.tab === 'home' || A.tab === 'plan' || A.tab === 'tools' ? null : counters(), ...(S.sh ? [] : [adminTabs()]), panel);
    if (A.fxTab !== A.tab) { A.fxTab = A.tab; FX.reveal(A.tab === 'home' || A.tab === 'plan' || A.tab === 'tools' ? panel.querySelectorAll('.a-home:not([hidden]) > *') : panel.children); }
    if (keep) { const f = root.querySelector(`[data-fk="${CSS.escape(keep)}"]`); if (f) f.focus({ preventScroll: true }); }
  }

  /* --- teams */
  function drawAdminTeams(panel) {
    const list = h('div', { class: 'a-list', 'aria-live': 'polite' });
    const fill = () => {
      const q = lower(A.q.trim());
      const rows = A.teams.filter(t => (A.filter === 'all' || t.status === A.filter)
        && (!q || lower(t.name).includes(q) || lower(t.area).includes(q) || lower(leaderName(t)).includes(q)));
      put(list, ...(rows.length ? rows.map(adminTeamCard) : [h('p', { class: 'a-empty', text: A.teams.length ? 'لا توجد فرق تطابق البحث.' : 'لم يُسجَّل أي فريق بعد.' })]));
    };
    const search = h('input', { type: 'search', class: 'a-search', placeholder: 'ابحث باسم الفريق أو القائد أو الحي', 'aria-label': 'ابحث باسم الفريق أو القائد أو الحي', value: A.q, autocomplete: 'off', 'data-fk': 'search',
      oninput: e => { A.q = e.target.value; fill(); } });
    if ((A.entries || []).length) panel.append(entriesCard());
    panel.append(h('div', { class: 'a-toolbar' }, h('span', { class: 'a-search-w' }, icon('search'), search),
      btn('تحديث', 'repeat', 'btn-ghost', () => refreshAdmin('تم تحديث القائمة.'), { 'data-fk': 'refresh' })), list);
    fill();
  }
  const teamLabel = n => (/^فريق\s/.test(String(n)) ? `«${n}»` : `فريق «${n}»`);
  // «فرق تطلب الدخول» (migration 0037): no team exists until the admin agrees here
  function entriesCard() {
    const row = e => {
      const err = h('p', { class: 'a-err', role: 'alert', hidden: true });
      const note = h('textarea', { rows: 2, maxlength: 500, 'aria-label': `سبب الاعتذار لفريق ${e.team}`, placeholder: 'السبب، ويصل إلى القائد (اختياري)' });
      const send = async (accept, b) => {
        b.disabled = true;
        const r = await YB.rpc('yb_entry_decide', { id: e.id, accept, note: accept ? null : note.value.trim() || null });
        b.disabled = false;
        if (!r.ok) { if (!sessionLost(r)) { err.textContent = errMsg(r); err.hidden = false; say(err.textContent); } return; }
        await refreshAdmin(!accept ? `اعتذرت ل${teamLabel(e.team)}.` : r.data && r.data.waitlist ? `دخل ${teamLabel(e.team)} قائمة الاحتياط، لأن الأماكن الـ12 اكتملت.` : `دخل ${teamLabel(e.team)} المسابقة، وصار رابطه عند القائد.`, 'tab-teams');
      };
      const yes = btn('وافق: يدخل الفريق', 'check', 'btn-primary', () => send(true, yes), { 'data-fk': 'entry-yes-' + e.id });
      const noBox = h('div', { class: 'a-entry-no', hidden: true }, note);
      const no = btn('اعتذر', 'x', 'btn-ghost', () => { if (noBox.hidden) { noBox.hidden = false; no.querySelector('span').textContent = 'أرسل الاعتذار'; note.focus(); } else send(false, no); }, { 'data-fk': 'entry-no-' + e.id });
      return h('li', { class: 'a-entry', 'data-entry': e.id }, h('b', { text: e.team }),
        h('p', { class: 'a-hint' }, `القائد: ${e.leader}، ${e.age} سنة · ${e.area || 'لم يُذكر الحي'} · `, h('a', { href: 'tel:' + String(e.phone).replace(/[^\d+]/g, ''), dir: 'ltr', text: e.phone })),
        noBox, h('div', { class: 'a-actions' }, yes, no), err);
    };
    return h('section', { class: 'a-card a-entries', 'aria-labelledby': 'entries-h', 'data-entries': '' },
      h('h3', { id: 'entries-h' }, icon('user-check'), h('span', { text: `فرق تطلب الدخول (${A.entries.length})` })),
      h('p', { class: 'a-lead', text: 'بعد موافقتك يدخل الفريق ويصل رابطه إلى القائد، ثم يكتب كل عضو بياناته بنفسه.' }),
      h('ul', { class: 'a-entry-l' }, A.entries.map(row)));
  }
  async function refreshAdmin(msg, fk) {
    const r = await loadAdmin();
    if (!r.ok) { if (!sessionLost(r.error)) say(YB.errorText(r.error)); return false; }
    drawAdmin(fk);
    if (msg) say(msg);
    return true;
  }
  function adminTeamCard(t) {
    const ms = membersOf(t.id);
    const minors = ms.filter(m => isMinor(m.age));
    const pending = minors.filter(m => m.consent_status !== 'received').length;
    const open = !!A.open[t.id];
    const bodyId = 'tb-' + t.id;
    const head = h('button', { type: 'button', class: 'a-team-h', 'aria-expanded': String(open), 'aria-controls': bodyId, 'data-fk': 'th-' + t.id,
      onclick: () => { A.open[t.id] = !A.open[t.id]; drawAdmin('th-' + t.id); } },
      h('span', { class: 'a-team-tw' }, teamMark(t.id, 'sm'), h('span', { class: 'a-team-t' }, h('b', { text: t.name }), h('small', { text: [t.area, `القائد: ${leaderName(t)}`, (a => (a ? `المساعد: ${a.full_name}` : ''))(assistantOf(t.id))].filter(Boolean).join(' · ') }))),
      h('span', { class: 'a-team-m' }, statusChip(t.status), h('small', { text: `${ms.length} من ${MAX} أعضاء · موافقات مستلمة ${minors.length - pending} من ${minors.length}` })),
      icon('chevron-down'));
    const card = h('article', { class: 'a-team' + (open ? ' open' : ''), 'data-team': t.id }, head);
    const body = h('div', { class: 'a-team-b', id: bodyId, hidden: !open });
    if (open) {
      if (t.admin_note) body.append(h('p', { class: 'a-note', 'aria-label': 'ملاحظة الإدارة' }, h('b', { text: 'ملاحظة الإدارة: ' }), t.admin_note));
      const warn = [];
      if (ms.length < MIN || ms.length > MAX) warn.push(`عدد الأعضاء ${ms.length}؛ المطلوب من ${MIN} إلى ${MAX} شاملًا القائد.`);
      if (pending) warn.push(`موافقات أولياء الأمور المستلمة ${minors.length - pending} من ${minors.length}.`);
      if (warn.length) body.append(h('ul', { class: 'a-warn' }, warn.map(w => h('li', {}, icon('alert'), h('span', { text: w })))));
      body.append(h('ul', { class: 'a-roster' }, ms.map(m => adminMember(m, t))));
      body.append(adminIdentity(t));
      if (t.status === 'approved') {   // «متابعة الأعضاء» as the leader sees it, read only (0015); stays hidden on an older backend
        const box = h('div', { class: 'a-adm-follow', 'data-admin-follow': t.id, hidden: true });
        body.append(h('div', { class: 'a-actions' }, btn('تابع أعضاء الفريق هذا الأسبوع', 'users', 'btn-ghost', e => { const b = e.currentTarget; box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden && !box.firstChild) box.append(membersFollowCard(t.id)); },
          { 'data-fk': 'af-' + t.id, 'aria-expanded': 'false' })), box);
      }
      body.append(regBar({ id: t.id, name: t.name, fee_status: t.fee_status, fee_receipt: t.fee_receipt, ref_code: t.ref_code, claimed: !!t.leader_id,
        waitlist: t.waitlist, wait_pos: waitPos(t), canMove: true },
        (msg, fk) => refreshAdmin(msg, fk)));
      body.append(decisionBar(t));
      if (t.status === 'approved' && !t.waitlist) body.append(dqBox(t));
    }
    card.append(body);
    return card;
  }
  // 0025: the admin takes a team out of the competition, with a reason its people read
  const DQ_ERR = { reason_required: 'اكتب سبب الاستبعاد (5 أحرف على الأقل).', not_in_play: 'هذا الفريق ليس في المسابقة الآن.',
    contact_not_allowed: 'لا تُكتب أرقام الهواتف أو عناوين البريد في السبب.' };
  // The board after a disqualification. The rules (lg2) count a withdrawal before a match as a 0–2 loss; the team's
  // matches not yet played are recorded that way (the opponent wins), and its chess pairs still open go to the other
  // side. Published with the board's own conflict check (another manager saving at the same moment wins; we retry once).
  async function boardForfeit(teamId, teamName) {
    const T = window.YTour;
    if (!T) return { ok: false, n: 0 };
    for (let attempt = 0; attempt < 2; attempt++) {
      let row;
      try { row = await YB.getState(); } catch (e) { return { ok: false, n: 0 }; }
      let st = row && row.state;
      const bt = st && Array.isArray(st.teams) ? (st.teams.find(x => x.id === teamId) || st.teams.find(x => x.name === teamName)) : null;
      if (!bt) return { ok: true, n: 0 };   // not on the board (no board yet, or never added)
      const id = bt.id;
      let n = 0;
      try {
        const fb = T.football(st);
        const matches = [...(fb.groups || []).flatMap(g => g.rounds || []), ...((fb.final && fb.final.rounds) || [])].flatMap(r => r.matches || []);
        matches.filter(m => !m.res && (m.a === id || m.b === id)).forEach(m => { st = T.adminResult(st, m.a, m.b, 'withdraw', id, { note: 'استبعاد الفريق من المسابقة' }); n++; });
        ['r1', 'r2'].forEach(stage => ((st.chess && st.chess[stage]) || []).forEach((pr, i) => {
          if (pr && !pr.w && pr.a && pr.b && (pr.a === id || pr.b === id)) { st = T.setChessWinner(st, stage, i, pr.a === id ? pr.b : pr.a); n++; }
        }));
      } catch (e) { return { ok: false, n: 0 }; }
      if (!n) return { ok: true, n: 0 };
      st = T.stamp(st, new Date().toISOString());
      (st.teams || []).forEach(x => { delete x.chess; });   // player labels are never published
      let r;
      try { r = await YB.publishState(st, row.updated_at); } catch (e) { r = { ok: false }; }
      if (r && r.ok) { S.boardP = null; return { ok: true, n }; }
      if (!(r && r.conflict)) return { ok: false, n: 0 };
    }
    return { ok: false, n: 0 };
  }
  function dqBox(t) {
    const reason = h('textarea', { rows: 2, maxlength: 300, 'data-fk': 'dqr-' + t.id });
    const go = armed(btn('أخرج الفريق من المسابقة', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': 'dq-' + t.id }), 'اضغط مرة أخرى لتأكيد الاستبعاد', async () => {
      const r = await YB.rpc('yb_team_disqualify', { team_id: t.id, reason: reason.value });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r, DQ_ERR)); return; }
      if (!r.data || !r.data.ok) { say(errMsg({ error: r.data && r.data.error }, DQ_ERR)); reason.focus(); return; }
      const nEv = r.data.events_cancelled || 0;
      const bf = await boardForfeit(t.id, t.name);
      const board = !bf.ok ? ' تعذّر تحديث لوحة البطولة الآن: افتحها وسجّل مبارياته المتبقية خسارةً 0–2.'
        : bf.n ? ` وسُجّلت ${bf.n === 1 ? 'مباراته المتبقية' : bf.n + ' من مبارياته المتبقية'} في لوحة البطولة خسارةً 0–2 (كالانسحاب قبل المباراة).` : '';
      await refreshAdmin(`أُخرج «${t.name}» من المسابقة، ووصل الخبر لأعضائه وأولياء أمورهم وللحكام ولقادة الفرق${nEv ? `، وأُلغي ${nEv === 1 ? 'موعد قادم' : nEv + ' مواعيد قادمة'} له` : ''}. يأخذ مكانه أول فريق في الاحتياط إن وُجد.${board}`, 'th-' + t.id);
    });
    return h('details', { class: 'a-dq', 'data-dq': t.id },
      h('summary', { text: 'استبعاد الفريق من المسابقة' }),
      h('p', { class: 'a-hint', text: 'يخرج الفريق فورًا: يختفي من الجداول والتحكيم، وتُلغى مواعيده القادمة، ولا تُحسب درجاته، وتُسجَّل مبارياته المتبقية في لوحة البطولة خسارةً 0–2. يصل الخبر بالسبب لأعضائه وأولياء أمورهم، ويُبلَّغ الحكام وقادة الفرق.' }),
      h('label', { class: 'a-field' }, h('span', { text: 'السبب (يقرؤه أعضاء الفريق وأولياء أمورهم)' }), reason),
      h('div', { class: 'a-actions' }, go));
  }
  // 0025: when the group stage ends the admin confirms who qualified; the board's group winners are ticked already
  function qualifiedDesk() {
    const el = h('section', { class: 'a-card a-qual', 'data-qualified': '', hidden: true, 'aria-labelledby': 'qd-h' });
    async function load(msg) {
      const q = await YB.rpc('yb_qualified_list', {});
      if (!q.ok) return;   // an older backend: the card stays hidden
      const done = new Set((Array.isArray(q.data) ? q.data : []).map(x => x.team_id));
      let firsts = [];
      try { const g = await YB.getState(); const fb = g && g.state && window.YTour ? window.YTour.football(g.state) : null; firsts = ((fb && fb.qualified) || []).filter(Boolean); } catch (e) { firsts = []; }
      const teams = A.teams.filter(t => t.status === 'approved' && !t.waitlist);
      const boxes = teams.filter(t => !done.has(t.id)).map(t => {
        const c = h('input', { type: 'checkbox', value: t.id, 'data-fk': 'qd-' + t.id });
        c.checked = firsts.includes(t.id);
        return h('label', { class: 'a-check' }, c, h('span', { text: t.name }), firsts.includes(t.id) ? chip('أول مجموعته', 'ok') : null);
      });
      const go = btn('أعلن المتأهلين', 'trophy', 'btn-primary', async () => {
        const ids = boxes.map(b => b.querySelector('input')).filter(c => c.checked).map(c => c.value);
        if (!ids.length) { say('اختر فريقًا واحدًا على الأقل.'); return; }
        const r = await YB.rpc('yb_announce_qualified', { team_ids: ids });
        if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
        if (!r.data || !r.data.ok) { say(errMsg({ error: r.data && r.data.error })); return; }
        await load(r.data.announced ? `أُعلن ${r.data.announced === 1 ? 'فريق متأهل' : r.data.announced + ' فرق متأهلة'}: وصل لكل فريق متأهل خبر تأهله، ولبقية الفرق خبر بمن تأهل.` : 'هؤلاء أُعلنوا من قبل.');
      }, { 'data-fk': 'qd-go' });
      put(el, h('h3', { id: 'qd-h' }, icon('trophy'), h('span', { text: 'المتأهلون إلى الدور النهائي' })),
        h('p', { class: 'a-lead', text: firsts.length ? 'علّمت لوحة البطولة أوائل المجموعات. راجعهم ثم أعلن: يظهر الخبر لكل فريق متأهل فورًا وعلى هاتفه.' : 'حين تكتمل مباريات المجموعات تعلّم لوحة البطولة أوائلها هنا. ويمكنك الاختيار بنفسك.' }),
        done.size ? h('p', { class: 'a-chips', 'data-qd-done': '' }, h('b', { text: 'أُعلن: ' }), ...teams.filter(t => done.has(t.id)).map(t => chip(t.name, 'ok'))) : null,
        boxes.length ? h('div', { class: 'a-qual-l' }, boxes) : h('p', { class: 'a-empty', text: 'أُعلنت كل الفرق.' }),
        boxes.length ? h('div', { class: 'a-actions' }, go) : null);
      el.hidden = false;
      if (msg) say(msg);
    }
    load();
    return el;
  }
  function adminMember(m, t) {
    const sw = consentSwitch(m, async received => {
      const r = await YB.rpc('mark_consent', { member_id: m.id, received });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return false; }
      await refreshAdmin(received ? 'سُجّلت موافقة ولي الأمر.' : 'أُلغي تسجيل الموافقة.');
      return true;
    }, 'sw-' + m.id);
    return h('li', { class: 'a-mem' },
      h('div', { class: 'a-mem-h' }, h('b', { text: m.full_name }), m.is_leader ? chip('قائد', 'brand') : null, Array.isArray(m.roles) && m.roles.includes('assistant') ? chip('مساعد القائد', 'brand') : null, roleChips(m), isMinor(m.age) ? chip('قاصر', 'muted') : null, m.user_id ? chip('حساب مرتبط', 'ok') : null),
      h('dl', { class: 'a-dl' },
        h('div', {}, h('dt', { text: W.age || 'العمر' }), h('dd', { text: m.age === null || m.age === undefined ? '—' : String(m.age) })),
        h('div', {}, h('dt', { text: W.guardianName || 'اسم ولي الأمر' }), h('dd', { text: m.guardian_name || '—' })),
        h('div', {}, h('dt', { text: W.guardianPhone || 'رقم الهاتف' }), h('dd', {}, m.guardian_phone ? h('a', { href: telHref(m.guardian_phone), dir: 'ltr', text: m.guardian_phone }) : '—'))),
      sw);
  }
  function consentSwitch(m, onChange, fk) {
    const cb = h('input', { type: 'checkbox', role: 'switch', checked: m.consent_status === 'received', 'data-fk': fk });
    cb.addEventListener('change', async () => {
      const want = cb.checked;
      cb.disabled = true;
      const ok = await onChange(want);
      cb.disabled = false;
      if (ok === false) cb.checked = !want;
      const again = document.querySelector(`[data-fk="${CSS.escape(fk)}"]`);
      if (again) again.focus({ preventScroll: true });
    });
    return h('label', { class: 'a-sw' }, cb, h('span', { class: 'a-sw-t', text: 'استُلمت موافقة ولي الأمر' }));
  }
  /* fee + online registration (migration 0005): t = {id, name, fee_status, fee_receipt, ref_code, claimed};
     after(message, focusKey) reloads the list it sits in */
  const FEE = { unpaid: 'لم تُسدَّد الرسوم', paid: 'سُدّدت الرسوم', waived: 'معفى من الرسوم' };
  const feeChip = f => chip(FEE[f || 'unpaid'], (f || 'unpaid') === 'unpaid' ? 'sun' : 'ok');
  // member roles (c-form f-nom, migration 0006)
  const ROLE_W = { reciter: 'المرشح الأساسي للتسميع', reserve: 'المرشح الاحتياطي للتسميع', chess: 'لاعب الشطرنج', coord: 'مسؤول التنسيق والتوثيق' };
  const ROLE_ORDER = ['reciter', 'reserve', 'chess', 'coord'];
  const roleChips = m => (Array.isArray(m.roles) ? ROLE_ORDER.filter(k => m.roles.includes(k)).map(k => chip(ROLE_W[k], 'role')) : []);
  // place on the reserve list, in the order the teams joined it (as yb_wait_pos)
  const waitPos = t => {
    if (t.waitlist !== true) return null;
    const line = A.teams.filter(x => x.waitlist === true && x.status !== 'rejected')
      .sort((a, b) => String(a.waitlist_at || '').localeCompare(String(b.waitlist_at || '')) || String(a.created_at).localeCompare(String(b.created_at)));
    return line.findIndex(x => x.id === t.id) + 1 || null;
  };
  const fmtRef = r => (window.YBChecklist ? YBChecklist.fmtRef(r) : String(r || ''));
  function regBar(t, after) {
    const idS = uid('fee'), idR = uid('rc');
    const sel = h('select', { id: idS, 'data-fk': 'fee-' + t.id }, ['unpaid', 'paid', 'waived'].map(k => h('option', { value: k, selected: (t.fee_status || 'unpaid') === k, text: FEE[k] })));
    const rc = h('input', { id: idR, class: 'a-in', maxlength: 40, value: t.fee_receipt || '', placeholder: 'رقم الإيصال (اختياري)', autocomplete: 'off', 'data-fk': 'frc-' + t.id });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const save = btn('احفظ حالة الرسوم', 'check', 'btn-ghost', async () => {
      if (save.disabled) return;
      save.disabled = true;
      const r = await YB.rpc('yb_set_fee', { team_id: t.id, status: sel.value, receipt: rc.value.trim() || null });
      save.disabled = false;
      if (!r.ok) { if (sessionLost(r)) return; msg.textContent = errMsg(r); msg.hidden = false; say(msg.textContent); return; }
      await after(sel.value === 'unpaid' ? `سُجّل أن رسوم ${t.name} لم تُسدَّد.` : `${FEE[sel.value]}: ${t.name}.`, 'fee-' + t.id);
    }, { 'data-fk': 'fsave-' + t.id });
    const out = h('div', { class: 'a-regd', hidden: true });
    const more = btn('تفاصيل الاستمارة', 'file-text', 'btn-ghost', async () => {
      if (!out.hidden) { out.hidden = true; more.setAttribute('aria-expanded', 'false'); return; }
      const r = await YB.rpc('yb_registration_detail', { team_id: t.id });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
      const d = r.data || {};
      const row = (k, v) => h('div', {}, h('dt', { text: k }), h('dd', {}, v || '—'));
      put(out, h('dl', { class: 'a-dl' },
        row('هاتف القائد', d.phone ? h('a', { href: telHref(d.phone), dir: 'ltr', text: d.phone }) : null),
        row('البريد الإلكتروني', d.email ? h('span', { dir: 'ltr', text: d.email }) : null),
        row('المرشح الأساسي للتسميع', d.reciter1), row('المرشح الاحتياطي للتسميع', d.reciter2),
        row('المرشح لبطولة الشطرنج', d.chess), row('مسؤول التنسيق والتوثيق', d.coordinator), row('فكرة النشاط المجتمعي', d.idea)));
      out.hidden = false; more.setAttribute('aria-expanded', 'true');
    }, { 'aria-expanded': 'false', 'data-fk': 'rd-' + t.id });
    return h('div', { class: 'a-reg', 'data-reg-bar': t.id },
      h('div', { class: 'a-chips-row' }, feeChip(t.fee_status),
        t.ref_code ? chip('سُجّل عبر الاستمارة · ' + fmtRef(t.ref_code), 'brand') : null,
        t.ref_code && !t.claimed ? chip('لم يُربط بحساب قائد بعد', 'muted') : null,
        t.waitlist === true ? chip(`قائمة الاحتياط${t.wait_pos ? ' · رقم ' + t.wait_pos : ''}`, 'sun') : null,
        t.waitlist === false ? chip('له مكان بين الفرق الـ12', 'ok') : null),
      t.canMove && (t.waitlist === true || t.waitlist === false) ? h('div', { class: 'a-actions' },
        btn(t.waitlist ? 'امنحه مكانًا الآن' : 'انقله إلى قائمة الاحتياط', 'repeat', 'btn-ghost', async () => {
          const r = await YB.rpc('yb_set_waitlist', { team_id: t.id, waiting: !t.waitlist });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await after(t.waitlist ? `حصل ${t.name} على مكان.` : `نُقل ${t.name} إلى قائمة الاحتياط، وانتقل أول فريق في القائمة إلى مكانه.`, 'wl-' + t.id);
        }, { 'data-fk': 'wl-' + t.id })) : null,
      h('label', { for: idS, class: 'a-l', text: 'رسوم الاشتراك' }),
      h('div', { class: 'a-fee-row' }, sel, h('label', { for: idR, class: 'sr-only', text: 'رقم الإيصال' }), rc, save), msg,
      t.ref_code ? h('div', { class: 'a-regw' }, more, out) : null);
  }
  function decisionBar(t) {
    const idn = uid('note');
    const note = h('textarea', { id: idn, class: 'a-note-in', rows: 2, maxlength: 500, placeholder: 'تظهر لقائد الفريق مع القرار', value: A.notes[t.id] || '', oninput: e => { A.notes[t.id] = e.target.value; } });
    const st = t.status;
    const act = async (fn, okMsg) => {
      if (bar.dataset.busy) return; // one decision at a time
      bar.dataset.busy = '1';
      const r = await fn();
      if (!(r.ok && (!Array.isArray(r.data) || r.data.length))) { delete bar.dataset.busy; if (!sessionLost(r)) say(errMsg(r)); return; }
      delete A.notes[t.id];
      await refreshAdmin(okMsg, 'th-' + t.id);
    };
    const noteVal = () => (note.value.trim() || null);
    const review = (decision, okMsg) => act(() => YB.rpc('yb_review_team', { team_id: t.id, decision, note: noteVal() }), okMsg);
    const needNote = h('p', { class: 'a-live-msg', role: 'alert', hidden: true, text: 'اكتب في الملاحظة ما المطلوب تعديله، ثم اضغط «إرجاع للتعديل».' });
    const approve = btn('اعتماد', 'check', 'btn-primary', () => review('approve', `اعتُمد فريق ${t.name}.`), { 'data-fk': 'ap-' + t.id });
    const giveBack = btn('إرجاع للتعديل', 'repeat', 'btn-ghost', () => {
      if (!noteVal()) { needNote.hidden = false; say(needNote.textContent); note.focus(); return; }
      needNote.hidden = true;
      review('return', `أُرجع فريق ${t.name} لقائده للتعديل.`);
    }, { 'data-fk': 'rt-' + t.id });
    const reject = armed(btn('رفض', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': 'rj-' + t.id }), 'اضغط مرة أخرى لتأكيد الرفض', () => review('reject', `رُفض فريق ${t.name}.`));
    const reopen = btn('إعادة فتح', 'repeat', 'btn-ghost', () => act(() => YB.update('teams', { id: 'eq.' + t.id }, { status: 'draft' }, { returning: true }), `أُعيد فتح فريق ${t.name} للتعديل.`), { 'data-fk': 'ro-' + t.id });
    approve.disabled = !(st === 'submitted' || st === 'returned' || st === 'rejected');
    giveBack.disabled = !(st === 'submitted' || st === 'approved');
    reject.disabled = !(st === 'submitted' || st === 'returned' || st === 'approved');
    reopen.disabled = st === 'draft';
    const bar = h('div', { class: 'a-decide' },
      h('label', { for: idn, class: 'a-l', text: 'ملاحظة للقائد (مطلوبة عند الإرجاع للتعديل)' }), note, needNote,
      h('div', { class: 'a-actions' }, approve, giveBack, reject, reopen),
      st === 'draft' ? h('small', { class: 'a-hint', text: 'ما زال الفريق مسودة: لم يرسله قائده للاعتماد بعد.' }) : null);
    return bar;
  }

  /* --- people */
  function drawAdminPeople(panel) {
    const roles = { admin: 0, officer: 0, leader: 0, member: 0, parent: 0 };
    A.profiles.forEach(p => { if (roles[p.role] !== undefined) roles[p.role]++; });
    const list = h('div', { class: 'a-list', 'aria-live': 'polite' });
    const fill = () => {
      const q = lower(A.pq.trim());
      const rows = A.profiles.filter(p => !q || lower(p.full_name).includes(q) || lower(p.email).includes(q));
      put(list, ...(rows.length ? rows.map(personRow) : [h('p', { class: 'a-empty', text: 'لا توجد حسابات تطابق البحث.' })]));
    };
    const search = h('input', { type: 'search', class: 'a-search', placeholder: 'ابحث بالاسم أو البريد', 'aria-label': 'ابحث بالاسم أو البريد', value: A.pq, autocomplete: 'off', oninput: e => { A.pq = e.target.value; fill(); } });
    panel.append(transfersCard());
    panel.append(
      h('ul', { class: 'a-rolecount', 'aria-label': 'عدد الحسابات حسب الدور' }, Object.keys(roles).map(k => h('li', {}, h('b', { text: String(roles[k]) }), h('span', { text: ROLE[k] })))),
      h('div', { class: 'a-toolbar' }, h('span', { class: 'a-search-w' }, icon('search'), search)), list);
    fill();
  }
  function personRow(p) {
    const row = h('article', { class: 'a-person' },
      h('div', { class: 'a-person-i' }, h('b', { text: p.full_name || '(بلا اسم)' }), h('small', { dir: 'ltr', text: p.email || '' })),
      h('span', { class: 'a-badge r-' + p.role, text: ROLE[p.role] || p.role }));
    if (p.id === A.me) row.append(chip('أنت', 'brand'));
    else if (p.role !== 'admin') {
      const sid = uid('role');
      const sel = h('select', { id: sid, class: 'a-select', 'aria-label': 'دور ' + (p.full_name || p.email) }, ['officer', 'leader', 'member', 'parent'].map(k => h('option', { value: k, selected: p.role === k, text: ROLE[k] })));
      const led = p.role === 'leader' ? A.teams.find(t => t.leader_id === p.id) : null;
      const tbox = led ? transferBox(p, led) : null;
      const rmsg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const save = btn('حفظ الدور', 'check', 'btn-ghost', async () => {
        if (save.dataset.busy) return;
        save.dataset.busy = '1';
        rmsg.hidden = true;
        const r = await YB.rpc('set_user_role', { target: p.id, new_role: sel.value });
        if (!r.ok) {
          delete save.dataset.busy;
          if (sessionLost(r)) return;
          rmsg.textContent = errMsg(r); rmsg.hidden = false; say(rmsg.textContent);
          if (r.error === 'leads_team' && tbox) { tbox.open(); if (trBtn) trBtn.setAttribute('aria-expanded', 'true'); }
          return;
        }
        await refreshAdmin('تم تغيير الدور.', 'rs-' + p.id);
      }, { disabled: true, 'data-fk': 'rs-' + p.id });
      sel.addEventListener('change', () => { save.disabled = sel.value === p.role; });
      const trBtn = tbox ? h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-expanded': 'false', 'data-fk': 'tr-open-' + p.id,
        onclick: e => { if (tbox.hidden) tbox.open(); else tbox.hidden = true; e.currentTarget.setAttribute('aria-expanded', String(!tbox.hidden)); } },
        icon('repeat'), h('span', { text: 'سلّم الفريق' })) : null;
      row.append(h('div', { class: 'a-person-a' }, sel, save, trBtn), rmsg);
      if (tbox) row.append(tbox);
      if (p.role === 'officer') row.append(officerComps(p));
    }
    return row;
  }
  // which competitions an officer runs (admin only; yb_set_officer)
  function officerComps(p) {
    const mine = A.officers.filter(o => o.user_id === p.id).map(o => o.competition);
    const boxes = Object.keys(COMPS).map(k => {
      const cb = h('input', { type: 'checkbox', checked: mine.includes(k), 'data-fk': 'oc-' + p.id + '-' + k });
      cb.addEventListener('change', async () => {
        cb.disabled = true;
        const r = await YB.rpc('yb_set_officer', { target: p.id, competition: k, assign: cb.checked });
        if (!r.ok) { cb.checked = !cb.checked; cb.disabled = false; if (!sessionLost(r)) say(errMsg(r)); return; }
        await refreshAdmin(cb.checked ? `أُسندت «${COMPS[k]}» إلى ${p.full_name || p.email}.` : `أُلغي إسناد «${COMPS[k]}».`, 'oc-' + p.id + '-' + k);
      });
      return h('label', { class: 'a-check' }, cb, h('span', { text: COMPS[k] }));
    });
    return h('fieldset', { class: 'a-comps' }, h('legend', { text: 'المسابقات التي يديرها' }), ...boxes,
      mine.length ? null : h('small', { class: 'a-hint', text: 'لم تُسند إليه مسابقة بعد.' }));
  }

  /* --- tournament */
  function drawAdminTour(panel) {
    const approved = A.teams.filter(t => t.status === 'approved');
    const pct = Math.min(100, Math.round(approved.length / EXPECTED * 100));
    const stateLine = h('p', { class: 'a-hint', text: 'جارٍ قراءة حالة البطولة…' });
    panel.append(h('div', { class: 'a-card' },
      h('h3', {}, icon('trophy'), h('span', { text: 'لوحة البطولة' })),
      h('p', { class: 'a-big' }, h('b', { text: String(approved.length) }), ` من ${EXPECTED} فريقًا معتمدًا`),
      h('div', { class: 'a-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(EXPECTED), 'aria-valuenow': String(approved.length), 'aria-label': 'الفرق المعتمدة' }, h('i', { style: `width:${pct}%` })),
      approved.length ? h('ul', { class: 'a-names' }, approved.map(t => h('li', { text: t.name }))) : h('p', { class: 'a-empty', text: 'لا يوجد فريق معتمد بعد.' }),
      stateLine,
      h('div', { class: 'btns' }, h('a', { class: 'btn btn-primary', href: 'tournament.html' }, icon('chart'), h('span', { text: 'افتح لوحة البطولة' })))));
    const show = st => {
      if (!st || !st.state) { stateLine.textContent = 'لم تُنشر بيانات البطولة بعد.'; return; }
      const n = Array.isArray(st.state.teams) ? st.state.teams.length : 0;
      stateLine.textContent = `في لوحة البطولة ${n} فريقًا` + (st.updated_at ? ` · آخر نشر ${fmtDate(st.updated_at)}` : '') + '.';
    };
    if (A.state !== undefined) show(A.state); // the last answer first, then a fresh read every time the tab opens
    YB.getState().then(st => { A.state = st || null; show(A.state); }, () => { if (A.state === undefined) stateLine.textContent = 'تعذّرت قراءة حالة البطولة الآن.'; });
  }

  /* --- export */
  function exportRows() {
    const rows = [];
    A.teams.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar')).forEach(t => {
      membersOf(t.id).forEach((m, i) => rows.push([t.name, t.area || '', STATUS[t.status] || t.status, leaderName(t), i + 1, m.full_name, m.age === null || m.age === undefined ? '' : m.age,
        m.guardian_name || '', m.guardian_phone || '', m.is_leader ? 'نعم' : 'لا', m.consent_status === 'received' ? 'استُلمت' : 'لم تُستلم', m.user_id ? 'نعم' : 'لا']));
    });
    return rows;
  }
  const EXPORT_HEAD = () => [W.teamName || 'اسم الفريق', W.area || 'الحي / المنطقة', 'حالة الفريق', W.leaderName || 'اسم قائد الفريق', 'م', W.memberName || 'الاسم الثلاثي', W.age || 'العمر',
    W.guardianName || 'اسم ولي الأمر', W.guardianPhone || 'رقم الهاتف', 'قائد الفريق', 'موافقة ولي الأمر', 'حساب مرتبط'];
  function csvCell(v) {
    let s = String(v === null || v === undefined ? '' : v);
    if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-]?[\d\s()-]+$/.test(s))) s = "'" + s; // no spreadsheet formulas from user text
    return '"' + s.replace(/"/g, '""') + '"';
  }
  const toCsv = rows => '﻿' + [EXPORT_HEAD()].concat(rows).map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  function stamp() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }
  /* --- the Excel workbook (js/xlsx-lite.js, SPEC 4.10.8): built here, from what the admin can already read */
  const fmtDay = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fmtHour = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const numOr = v => (v === null || v === undefined || v === '' || isNaN(+v) ? '' : +v);
  // the football sheets from the published board: every match (with its result) and every table
  function boardSheets(g) {
    const st = g && g.state;
    const out = { results: [['الدور', 'المجموعة', 'الجولة', 'الفريق الأول', 'أهداف الأول', 'أهداف الثاني', 'الفريق الثاني', 'التاريخ', 'الوقت', 'الحالة']],
      table: [['الدور', 'المجموعة', 'المركز', 'الفريق', 'لعب', 'فاز', 'تعادل', 'خسر', 'له', 'عليه', 'الفارق', 'النقاط']] };
    if (!st || !window.YTour) return out;
    let fb;
    try { fb = window.YTour.football(st); } catch (e) { return out; }
    const nm = id => nameOf(st, id);
    const put2 = (stage, gname, rounds, rows) => {
      (rounds || []).forEach(r => r.matches.forEach(m => out.results.push([stage, gname, r.round, nm(m.a), m.res ? numOr(m.sa) : '', m.res ? numOr(m.sb) : '', nm(m.b),
        (m.sched && m.sched.date) || (m.res && m.res.date) || '', (m.sched && m.sched.time) || (m.res && m.res.time) || '', m.res ? 'انتهت' : 'لم تُلعب'])));
      (rows || []).forEach(x => out.table.push([stage, gname, x.rank || '', nm(x.id), x.p, x.w, x.d, x.l, x.gf, x.ga, x.gd, x.pts]));
    };
    (fb.groups || []).forEach(g2 => put2(STAGE.group, g2.name, g2.rounds, g2.table));
    if (fb.final) put2(STAGE.final, '—', fb.final.rounds, fb.final.table);
    return out;
  }
  async function adminWorkbook(withPeople) {
    const [ev, sub, jb, g] = await Promise.all([
      read('yb_events', { select: EV_SELECT, order: 'starts_at.asc' }),
      YB.rpc('yb_submissions_queue', {}), YB.rpc('yb_results_board', {}), Promise.resolve().then(() => YB.getState()).catch(() => null)]);
    const teamName = id => (A.teams.find(t => t.id === id) || {}).name || '';
    const sheets = [];
    sheets.push({ name: 'الفرق', rows: [['اسم الفريق', 'الحي / المنطقة', 'الحالة', 'قائد الفريق', 'عدد الأعضاء', 'القاصرون', 'الموافقات المستلمة', 'الرسوم', 'رقم الطلب', 'قائمة الاحتياط', 'تاريخ التسجيل', 'ملاحظة المراجعة']]
      .concat(A.teams.slice().sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(t => {
        const ms = membersOf(t.id), minors = ms.filter(m => isMinor(m.age));
        return [t.name, t.area || '', STATUS[t.status] || t.status, leaderName(t), ms.length, minors.length, minors.filter(m => m.consent_status === 'received').length,
          FEE[t.fee_status] || '', t.ref_code || '', t.waitlist ? 'نعم' : '', fmtDay(t.created_at), t.admin_note || ''];
      })) });
    if (withPeople) sheets.push({ name: 'الأعضاء', rows: [EXPORT_HEAD()].concat(exportRows()) });
    const evs = ev.ok && Array.isArray(ev.data) ? ev.data : [];
    sheets.push({ name: 'الجدول', rows: [['التاريخ', 'الوقت', 'النوع', 'العنوان', 'المسابقة', 'المكان', 'الفرق', 'الحالة', 'ملاحظة']]
      .concat(evs.map(e => [fmtDay(e.starts_at), fmtHour(e.starts_at), KINDS[e.kind] || e.kind || '', e.title || '', COMPS[e.competition] || e.competition || '', e.place || '',
        (e.team_ids || []).map(teamName).filter(Boolean).join('، '), e.status === 'cancelled' ? 'أُلغي' : e.status === 'postponed' ? 'أُجّل' : e.status === 'changed' ? 'تغيّر الموعد' : '', e.note || ''])) });
    const b = boardSheets(g);
    sheets.push({ name: 'النتائج', rows: b.results }, { name: 'الترتيب', rows: b.table });
    const board = jb.ok && jb.data && typeof jb.data === 'object' ? jb.data : null;
    sheets.push({ name: 'الدرجات', rows: [['المركز', 'الفريق', AXIS.hifz, AXIS.fahm, AXIS.tatbiq, AXIS.football, AXIS.chess, 'المجموع من 100']]
      .concat(((board && board.teams) || []).map(t => [t.rank || '', t.team_name, numOr(t.hifz), numOr(t.fahm), numOr(t.tatbiq), numOr(t.football), numOr(t.chess), numOr(t.total)])) });
    if (withPeople) sheets.push({ name: 'تفاصيل الدرجات', rows: [['الفريق', 'المعيار', 'الحكم', 'الدرجة', 'سبب الدرجة', 'آخر تعديل']]
      .concat(((board && board.scores) || []).map(s => [teamName(s.team_id), s.criterion || '', s.judge || '', numOr(s.points), s.reason || '', fmtDay(s.at)]))
      .concat(((board && board.admin) || []).map(s => [teamName(s.team_id), AXIS[s.axis] || s.axis, 'الإدارة', numOr(s.points), s.reason || '', ''])) });
    const subs = sub.ok && Array.isArray(sub.data) ? sub.data : [];
    sheets.push({ name: 'التسليمات', rows: [['الفريق', 'النوع', 'العنوان', 'المكان', 'تاريخ التنفيذ', 'الحالة', 'عدد المشاركين', 'المستفيدون', 'عدد الصور', 'في الصفحة الرئيسية', 'الملخص', 'النتائج', 'ملاحظة المراجعة']]
      .concat(subs.map(s => [s.team_name || '', SUB_KIND[s.kind] || s.kind || '', s.title || '', SUB_PLACE[s.place] || s.place || '', s.done_on || '', SUB_ST[s.status] || s.status || '',
        numOr(s.members_n), numOr(s.beneficiaries), (s.photos || []).length, s.featured ? 'نعم' : '', s.summary || '', s.results || '', s.review_note || ''])) });
    return sheets;
  }
  // a leader's own team: the team, its members (the leader already sees them), and its dates
  async function leaderWorkbook() {
    const t = L.team;
    const ev = await read('yb_events', { select: EV_SELECT, order: 'starts_at.asc' });
    // the team's own dates and those for every team (an empty list), as on «مواعيد فريقك»
    const evs = (ev.ok && Array.isArray(ev.data) ? ev.data : []).filter(e => (e.team_ids || []).indexOf(t.team_id) >= 0 || ((e.team_ids || []).length === 0 && t.status === 'approved'));
    return [
      { name: 'الفريق', rows: [['اسم الفريق', 'الحي / المنطقة', 'الحالة', 'عدد الأعضاء'], [t.team_name, t.area || '', STATUS[t.status] || t.status, L.members.length]] },
      { name: 'الأعضاء', rows: [['م', W.memberName || 'الاسم الثلاثي', W.age || 'العمر', W.guardianName || 'اسم ولي الأمر', W.guardianPhone || 'رقم الهاتف', 'قائد الفريق', 'موافقة ولي الأمر', 'الأدوار', 'حساب مرتبط']]
        .concat(L.members.map((m, i) => [i + 1, m.full_name, numOr(m.age), m.guardian_name || '', m.guardian_phone || '', m.is_leader ? 'نعم' : '', m.consent_status === 'received' ? 'استُلمت' : 'لم تُستلم',
          (m.roles || []).map(r => ROLE_W[r] || r).join('، '), m.user_id ? 'نعم' : ''])) },
      { name: 'المواعيد', rows: [['التاريخ', 'الوقت', 'النوع', 'العنوان', 'المكان', 'الحالة']]
        .concat(evs.map(e => [fmtDay(e.starts_at), fmtHour(e.starts_at), KINDS[e.kind] || e.kind || '', e.title || '', e.place || '', e.status === 'cancelled' ? 'أُلغي' : e.status === 'postponed' ? 'أُجّل' : e.status === 'changed' ? 'تغيّر الموعد' : ''])) }];
  }
  async function saveWorkbook(button, make, file, status) {
    if (!window.YBXlsx) { status.textContent = 'تعذّر تجهيز ملف Excel في هذا المتصفح. استعمل ملف CSV.'; return; }
    button.disabled = true;
    status.textContent = 'يُجهَّز الملف…';
    try {
      const sheets = await make();
      YBXlsx.download(file, YBXlsx.workbook(sheets, { title: 'مشروع ينابيع' }));
      status.textContent = `بدأ تنزيل الملف (${sheets.length} أوراق: ${sheets.map(s => s.name).join('، ')}).`;
      say(status.textContent);
    } catch (e) {
      status.textContent = 'تعذّر تجهيز الملف الآن. حاول مرة أخرى.';
    } finally { button.disabled = false; }
  }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: name, hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function drawAdminExport(panel) {
    const rows = exportRows();
    const printArea = h('div', { class: 'a-print', 'aria-hidden': 'true' });
    const buildPrint = () => {
      put(printArea, h('h2', { text: 'مشروع ينابيع · كشف الفرق والأعضاء' }), h('p', { text: stamp() }),
        h('table', { class: 'a-ptable' }, h('thead', {}, h('tr', {}, EXPORT_HEAD().map(x => h('th', { scope: 'col', text: x })))),
          h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', { text: String(c) })))))));
    };
    const xStatus = h('p', { class: 'a-hint', role: 'status', 'aria-live': 'polite', 'data-xlsx-status': '' });
    const full = btn('نزّل ملف Excel الكامل', 'file-text', 'btn-primary', () => saveWorkbook(full, () => adminWorkbook(true), `yanabee-${stamp()}.xlsx`, xStatus), { 'data-fk': 'xlsx' });
    const share = btn('نسخة للمشاركة بلا بيانات الأعضاء', 'users', 'btn-ghost', () => saveWorkbook(share, () => adminWorkbook(false), `yanabee-share-${stamp()}.xlsx`, xStatus), { 'data-fk': 'xlsx-share' });
    panel.append(h('div', { class: 'a-card', 'data-xlsx': '' },
      h('h3', {}, icon('file-text'), h('span', { text: 'ملف Excel للموسم' })),
      h('p', { text: 'ملف واحد بأوراق منفصلة: الفرق، الأعضاء، الجدول، النتائج، الترتيب، الدرجات، تفاصيل الدرجات، التسليمات. يُجهَّز على جهازك ولا يُرسل إلى أي مكان.' }),
      h('p', { class: 'a-privacy' }, icon('lock'), h('span', { text: 'الملف الكامل فيه أسماء قاصرين وبيانات أولياء أمورهم وأسماء الحكّام. للمشاركة مع اللجنة استعمل النسخة التي بلا بيانات الأعضاء.' })),
      h('div', { class: 'a-actions' }, full, share), xStatus));
    panel.append(h('div', { class: 'a-card' },
      h('h3', {}, icon('file-text'), h('span', { text: 'تصدير الفرق والأعضاء' })),
      h('p', { text: `${A.teams.length} فريقًا · ${rows.length} عضوًا. الملف مناسب لفتحه في Excel ولطباعة كشف الاستمارات.` }),
      h('p', { class: 'a-privacy' }, icon('lock'), h('span', { text: 'الملف يحتوي أسماء قاصرين وبيانات أولياء أمورهم؛ احفظه في مكان آمن ولا تشاركه علنًا.' })),
      h('div', { class: 'a-actions' },
        btn('نزّل ملف CSV', 'file-text', 'btn-primary', () => { download(`yanabee-teams-${stamp()}.csv`, toCsv(rows), 'text/csv;charset=utf-8'); say('بدأ تنزيل الملف.'); }, { 'data-fk': 'csv' }),
        btn('اطبع الكشف', 'printer', 'btn-ghost', () => {
          buildPrint();
          document.body.classList.add('acct-printing');
          const off = () => { document.body.classList.remove('acct-printing'); window.removeEventListener('afterprint', off); };
          window.addEventListener('afterprint', off);
          window.print();
        }, { 'data-fk': 'print' }))), printArea);
  }


  /* ------------------------------------------------------------------ OFFICER (مسؤول المسابقة) */
  // Sees only what the server gives an officer: the competitions assigned to them and, for 'registration', the review
  // queue (team names, counts, roster names and consent ticks: no ages, no guardian data).
  const O = { comps: [], teams: [], pub: [], evm: null, open: {}, roster: {}, notes: {}, body: null };
  async function loadOfficer() {
    const c = await YB.rpc('yb_my_competitions', {});
    if (!c.ok) return c;
    O.comps = (Array.isArray(c.data) ? c.data : []).map(x => (typeof x === 'string' ? x : x && (x.yb_my_competitions || x.competition))).filter(Boolean);
    O.teams = [];
    const pt = await read('public_teams', { select: 'id,name' });
    O.pub = pt.ok ? (pt.data || []) : [];
    if (O.comps.includes('registration')) {
      const q = await YB.rpc('yb_review_list', {});
      if (!q.ok) return q;
      O.teams = Array.isArray(q.data) ? q.data : [];
    }
    O.roles = null;
    if (O.comps.some(k => ['registration', 'hifz', 'fahm', 'chess'].includes(k))) {   // the nominees this officer may see (migration 0006)
      const rl = await YB.rpc('yb_role_list', {});
      O.roles = rl.ok && Array.isArray(rl.data) ? rl.data : null;
    }
    return { ok: true };
  }
  async function viewOfficer(profile, seq) {
    const sh = shell(profile);
    sh.body.append(skeleton());
    mount(sh.el, S.focusNext);
    const r = await loadOfficer();
    if (seq !== S.seq) return;
    if (!r.ok) {
      if (sessionLost(r)) return;
      put(sh.body, errorBlock(errMsg(r), () => { put(sh.body, skeleton()); route(); }));
      return;
    }
    O.body = sh.body;
    drawOfficer();
  }
  function drawOfficer(focusKey) {
    const comps = h('section', { class: 'a-card' }, h('h3', {}, icon('flag'), h('span', { text: 'مسابقاتك' })),
      O.comps.length ? h('ul', { class: 'a-chips' }, O.comps.map(k => h('li', {}, chip(COMPS[k] || k, 'brand'))))
        : h('p', { class: 'a-lead', text: 'لم تُسند إليك مسابقة بعد. يسندها المشرف العام من قسم «الأشخاص».' }));
    if (!O.chat) { O.chat = chatRoom(false, 'ochat'); O.chat.start(); }
    const games = O.comps.filter(k => k === 'football' || k === 'chess');
    if (games.length && !O.res) { O.res = resultsDesk(games, false, 'ores'); O.res.start(); }
    if (O.comps.includes('projects') && !O.proj) { O.proj = projectsDesk(false, 'oprj'); O.proj.start(); }
    const others = O.comps.filter(k => k !== 'registration');
    if (others.length && !O.evm) O.evm = eventManager(others, () => O.pub, 'off');
    if (!O.tiles) O.tiles = officerTiles();
    dashLayout([
      { key: 'home', label: 'نظرة عامة', icon: 'chart', nodes: [(O.hero = heroCard({ name: S.me && S.me.full_name, sub: 'مسؤول المسابقة: ' + (O.comps.map(k => COMPS[k] || k).join('، ') || 'لم تُسند مسابقة بعد'), actions: [
        O.comps.includes('registration') ? ['طلبات التسجيل', 'users', () => goSec('review'), 'review'] : null, games.length ? ['النتائج', 'flag', () => goSec('results'), 'results'] : null,
        O.comps.includes('projects') ? ['المشاريع', 'image', () => goSec('projects'), 'projects'] : null, ['غرفة القادة', 'bell', () => goSec('room'), 'room']] })),
        O.comps.includes('football') ? (O.today = todayCard()) : null, feedbackCard(), O.tiles,
        (O.fbd = O.comps.includes('football') ? footballDeskCard() : null), (O.chd = O.comps.includes('chess') ? chessDeskCard((O.roles || []).reduce((m, r) => { if ((r.roles || []).includes('chess')) m[r.team_id] = r.full_name; return m; }, {})) : null),
        (O.hfd = O.comps.some(k => k === 'hifz' || k === 'fahm') ? hifzDeskCard({ teams: O.pub, canSchedule: () => goSec('dates'), roles: (O.roles || []).reduce((m, r) => { const x = m[r.team_id] || (m[r.team_id] = {}); if ((r.roles || []).includes('reciter')) x.reciter = r.full_name; if ((r.roles || []).includes('reserve')) x.reserve = r.full_name; return m; }, {}) }) : null),
        O.comps.includes('football') ? matchStaffDesk() : null, O.comps.includes('football') ? incidentsDesk() : null, activityCard(), comps, (O.pulse = pulseCard()), announceFeed(), adSlotCard()] },
      feedGroup(),
      albumsGroup({}), libraryGroup(), adsGroup(),
      { key: 'review', label: 'طلبات التسجيل', icon: 'users', one: true, nodes: [O.comps.includes('registration') ? reviewQueue() : null, O.roles ? roleListCard() : null] },
      { key: 'results', label: 'النتائج', icon: 'flag', one: true, nodes: [games.length ? O.res.el : null] },
      { key: 'projects', label: 'المشاريع', icon: 'image', one: true, nodes: [O.proj ? O.proj.el : null] },
      { key: 'dates', label: 'المواعيد', icon: 'calendar', one: true, nodes: [O.evm ? O.evm.el : null, placesCard()] },
      { key: 'room', label: 'غرفة القادة', icon: 'bell', one: true, nodes: [O.chat.el] }]);
    if (O.today) O.today.start();
    O.pulse.start(); if (O.fbd) O.fbd.start(); if (O.chd) O.chd.start(); if (O.hfd) O.hfd.start();
    if (focusKey) { const f = O.body.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (f) f.focus({ preventScroll: true }); }
  }
  function reviewQueue() {
    const waiting = O.teams.filter(t => t.status === 'submitted').length;
    return h('section', { class: 'a-card', 'aria-labelledby': 'o-q-h' },
      h('h3', { id: 'o-q-h' }, icon('users'), h('span', { text: 'مراجعة طلبات التسجيل' })),
      h('p', { class: 'a-lead', text: waiting ? `${waiting} من الطلبات قيد المراجعة.` : 'لا توجد طلبات قيد المراجعة الآن.' }),
      O.teams.length ? h('div', { class: 'a-list' }, O.teams.map(officerTeam)) : h('p', { class: 'a-empty', text: 'لا توجد فرق بعد.' }));
  }
  function officerTeam(t) {
    const open = !!O.open[t.team_id];
    const toggle = h('button', { type: 'button', class: 'a-team-h', 'aria-expanded': String(open), 'data-fk': 'ot-' + t.team_id,
      onclick: async () => {
        O.open[t.team_id] = !open;
        if (!open && !O.roster[t.team_id]) {
          const r = await YB.rpc('yb_review_roster', { team_id: t.team_id });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); O.open[t.team_id] = false; return; }
          O.roster[t.team_id] = Array.isArray(r.data) ? r.data : [];
        }
        drawOfficer('ot-' + t.team_id);
      } },
      h('span', { class: 'a-team-n' }, h('b', { text: t.team_name }), t.area ? h('small', { text: t.area }) : null),
      h('span', { class: 'a-team-m' }, statusChip(t.status), h('small', { text: `${t.members} من ${MAX} أعضاء · موافقات مستلمة ${t.consents} من ${t.members}` })));
    const card = h('article', { class: 'a-team' + (open ? ' open' : '') }, toggle);
    if (open) {
      const ro = O.roster[t.team_id] || [];
      card.append(h('ul', { class: 'a-roster a-roster-ro' }, ro.map(m => h('li', { class: 'a-mem' },
        h('div', { class: 'a-mem-h' }, h('b', { text: m.full_name }), m.is_leader ? chip('قائد', 'brand') : null,
          chip(m.consent_status === 'received' ? 'استُلمت الموافقة' : 'لم تُستلم الموافقة', m.consent_status === 'received' ? 'ok' : 'muted'))))));
      if (t.admin_note) card.append(h('p', { class: 'a-note' }, h('b', { text: 'آخر ملاحظة: ' }), t.admin_note));
      card.append(regBar({ id: t.team_id, name: t.team_name, fee_status: t.fee_status, fee_receipt: t.fee_receipt, ref_code: t.ref_code, claimed: t.claimed,
        waitlist: t.waitlist, wait_pos: t.wait_pos, canMove: false },
        async (msg, fk) => { const l = await loadOfficer(); if (!l.ok) { if (!sessionLost(l)) say(errMsg(l)); return; } drawOfficer(fk); say(msg); }));
      card.append(officerDecision(t));
    }
    return card;
  }
  function officerDecision(t) {
    if (t.status !== 'submitted') return h('p', { class: 'a-hint', text: 'يراجع مسؤول التسجيل الطلبات التي حالتها «قيد المراجعة» فقط.' });
    const idn = uid('onote');
    const note = h('textarea', { id: idn, class: 'a-note-in', rows: 2, maxlength: 500, placeholder: 'تظهر لقائد الفريق مع القرار', value: O.notes[t.team_id] || '', oninput: e => { O.notes[t.team_id] = e.target.value; } });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const bar = h('div', { class: 'a-decide' });
    const go = async (decision, okMsg) => {
      const nv = note.value.trim() || null;
      if (decision === 'return' && !nv) { msg.textContent = 'اكتب في الملاحظة ما المطلوب تعديله.'; msg.hidden = false; say(msg.textContent); note.focus(); return; }
      if (bar.dataset.busy) return;
      bar.dataset.busy = '1';
      const r = await YB.rpc('yb_review_team', { team_id: t.team_id, decision, note: nv });
      if (!r.ok) { delete bar.dataset.busy; if (sessionLost(r)) return; msg.textContent = errMsg(r); msg.hidden = false; say(msg.textContent); return; }
      delete O.notes[t.team_id]; delete O.roster[t.team_id];
      const l = await loadOfficer();
      if (!l.ok) { if (!sessionLost(l)) say(errMsg(l)); return; }
      drawOfficer('ot-' + t.team_id);
      say(okMsg);
    };
    bar.append(h('label', { for: idn, class: 'a-l', text: 'ملاحظة للقائد (مطلوبة عند الإرجاع للتعديل)' }), note, msg,
      h('div', { class: 'a-actions' },
        btn('اعتماد', 'check', 'btn-primary', () => go('approve', `اعتُمد فريق ${t.team_name}.`), { 'data-fk': 'oap-' + t.team_id }),
        btn('إرجاع للتعديل', 'repeat', 'btn-ghost', () => go('return', `أُرجع فريق ${t.team_name} لقائده للتعديل.`), { 'data-fk': 'ort-' + t.team_id }),
        armed(btn('رفض', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': 'orj-' + t.team_id }), 'اضغط مرة أخرى لتأكيد الرفض', () => go('reject', `رُفض فريق ${t.team_name}.`))));
    return bar;
  }

  /* ------------------------------------------------------------------ RESULTS (migration 0007)
     The officer enters the live score, cards, scorers and «روح الفريق», then finishes the match; the admin approves it
     (the board is published with the result in the same step) or sends it back with a note. Only approved results
     reach the board and its standings. comps: the games this desk handles; admin: shows the approval queue. */
  const RES_W = { live: 'جارية الآن', final: 'بانتظار الاعتماد', returned: 'أعادتها الإدارة', approved: 'معتمدة' };
  const resChip = s => chip(RES_W[s] || 'لم تبدأ', { live: 'bad', final: 'sun', returned: 'sun', approved: 'ok' }[s] || 'muted');
  function resultsDesk(comps, admin, fk) {
    const YT = window.YTour;   // the tournament engine (js/tournament-engine.js)
    const R = { st: null, at: null, rows: [], open: null, roster: {}, marks: [], busy: false, err: '' };
    const el = h('section', { class: 'a-card a-res', 'data-results': '', 'aria-labelledby': fk + '-res-h' });
    const nmOf = id => { const t = R.st && (R.st.teams || []).find(x => x.id === id); return t ? t.name : '—'; };
    const rowOf = (comp, key) => R.rows.find(x => x.comp === comp && x.match_key === key);
    const minOf = x => { const t = Date.parse((x && x.started_at) || ''); return isNaN(t) ? null : Math.max(0, Math.floor((Date.now() - t) / 60000)); };
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    async function load() {
      let g = null;
      try { g = await YB.getState(); } catch (e) { g = null; }
      R.st = g && g.state ? YT.normalize(g.state) : null;
      R.at = g ? g.updated_at : null;
      const q = await YB.rpc('yb_results_queue', {});
      R.rows = q.ok && Array.isArray(q.data) ? q.data : [];
      R.err = q.ok ? '' : errMsg(q);
    }
    async function loadMarks() {
      R.marks = [];
      if (!R.open) return;
      const [comp, key] = [R.open.slice(0, R.open.indexOf('/')), R.open.slice(R.open.indexOf('/') + 1)];
      if (!rowOf(comp, key)) return;
      const r = await YB.rpc('yb_match_marks_of', { comp, match_key: key });
      R.marks = r.ok && Array.isArray(r.data) ? r.data : [];
    }
    async function loadRoster(team) {
      if (R.roster[team]) return;
      const r = await YB.rpc('yb_match_roster', { comp: 'football', team_id: team });
      R.roster[team] = r.ok && Array.isArray(r.data) ? r.data : [];
    }
    async function refresh(msg, focus) {
      await load();
      await loadMarks();
      paint();
      if (msg) say(msg);
      if (focus) focusFk(focus);
    }
    function fbMatches() {
      if (!R.st) return [];
      let fb;
      try { fb = YT.football(R.st); } catch (e) { return []; }
      const out = [];
      (fb.groups || []).forEach(g => g.rounds.forEach(rd => rd.matches.forEach(m => { if (m.a && m.b) out.push({ m, label: `المجموعة ${g.name} · الجولة ${rd.round}` }); })));
      if (fb.final) fb.final.rounds.forEach(rd => rd.matches.forEach(m => { if (m.a && m.b) out.push({ m, label: `التصفيات · الجولة ${rd.round}` }); }));
      return out;
    }
    function chMatches() {
      if (!R.st) return [];
      let ch;
      try { ch = YT.chess(R.st); } catch (e) { return []; }
      const out = [];
      ['r1', 'r2'].forEach((st, si) => ((ch[st] && ch[st].matches) || []).forEach((m, i) => { if (m.a && m.b) out.push({ key: `w:${st}:${i}`, a: m.a, b: m.b, w: m.w, label: `الجولة ${si + 1}` }); }));
      ((ch.rr && ch.rr.matches) || []).forEach(m => { if (m.a && m.b) out.push({ key: 'rr:' + YT.pairKey(m.a, m.b), a: m.a, b: m.b, w: m.w, label: 'دوري الثلاثة' }); });
      if (ch.final && ch.final.a && ch.final.b) out.push({ key: 'final', a: ch.final.a, b: ch.final.b, w: ch.final.w, label: 'النهائي' });
      return out;
    }
    const scoreOf = (x, a) => (x.a === a ? [x.sa, x.sb] : [x.sb, x.sa]);
    function scoreText(x) {
      return x.comp === 'chess' ? `${nmOf(x.a)} ضد ${nmOf(x.b)} · الفائز: ${nmOf(x.sa > x.sb ? x.a : x.b)}` : `${nmOf(x.a)} ${x.sa} – ${x.sb} ${nmOf(x.b)}`;
    }

    /* the admin's queue */
    function queueBox() {
      const wait = R.rows.filter(x => x.status === 'final');
      return h('div', { class: 'a-res-q', 'data-res-queue': '' }, h('h4', { text: `بانتظار اعتمادك (${wait.length})` }),
        wait.length ? h('ul', { class: 'a-res-l' }, wait.map(qItem)) : h('p', { class: 'a-hint', text: 'لا نتائج تنتظر الاعتماد.' }));
    }
    function qItem(x) {
      const id = x.comp + '-' + x.match_key;
      const note = h('textarea', { class: 'a-note-in', rows: 2, maxlength: 300, placeholder: 'ملاحظة عند الإعادة للمسؤول', 'aria-label': 'ملاحظة الإعادة' });
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      return h('li', { class: 'a-res-i', 'data-res': x.match_key },
        h('div', { class: 'a-res-h' }, chip(x.comp === 'chess' ? 'الشطرنج' : 'كرة القدم', 'brand'), h('b', { text: scoreText(x) })),
        x.comp === 'football' ? h('small', { class: 'a-hint', text: `البطاقات: ${x.ca} / ${x.cb} (الحمراء ${x.ra} / ${x.rb}) · أهداف بأسماء أصحابها: ${x.goals} · «روح الفريق»: ${x.spirit}` }) : null,
        x.note ? h('p', { class: 'a-note' }, h('b', { text: 'ملاحظة المسؤول: ' }), x.note) : null,
        note, msg,
        h('div', { class: 'a-actions' },
          btn('اعتمد وانشر في اللوحة', 'check', 'btn-primary', () => approve(x, msg), { 'data-fk': 'rap-' + id }),
          btn('أعدها للمسؤول', 'repeat', 'btn-ghost', async () => {
            const nv = note.value.trim();
            if (!nv) { msg.textContent = 'اكتب في الملاحظة ما المطلوب مراجعته.'; msg.hidden = false; say(msg.textContent); note.focus(); return; }
            const r = await YB.rpc('yb_result_return', { comp: x.comp, match_key: x.match_key, note: nv });
            if (!r.ok) { if (!sessionLost(r)) { msg.textContent = errMsg(r); msg.hidden = false; } return; }
            await refresh('أُعيدت النتيجة إلى المسؤول.');
          }, { 'data-fk': 'rrt-' + id })));
    }
    async function approve(x, msg) {
      if (R.busy) return;
      R.busy = true;
      const fail = t => { R.busy = false; msg.textContent = t; msg.hidden = false; say(t); };
      let g;
      try { g = await YB.getState(); } catch (e) { return fail(YB.errorText(e)); }
      if (!g || !g.state) return fail('لم تُنشر لوحة البطولة بعد.');
      let S;
      try {
        S = YT.normalize(g.state);
        if (x.comp === 'football') S = YT.setResult(S, { a: x.a, b: x.b, sa: x.sa, sb: x.sb, ca: x.ca, cb: x.cb, ra: x.ra, rb: x.rb });
        else {
          const w = x.sa > x.sb ? x.a : x.b;
          if (x.match_key === 'final') S = YT.setChessFinal(S, w);
          else if (x.match_key.indexOf('rr:') === 0) S = YT.setChessRR(S, x.a, x.b, w);
          else { const p = x.match_key.split(':'); S = YT.setChessWinner(S, p[1], +p[2], w); }
        }
      } catch (e) { return fail('تعذّر تطبيق النتيجة على لوحة البطولة (تغيّرت المباراة أو ترتيبها). راجع اللوحة ثم أعد المحاولة.'); }
      const st = YT.stamp(S, new Date().toISOString());
      (st.teams || []).forEach(t => { delete t.chess; });   // player labels are never published
      const r = await YB.rpc('yb_result_approve', { comp: x.comp, match_key: x.match_key, state: st, prev: g.updated_at });
      R.busy = false;
      if (!r.ok) { if (!sessionLost(r)) fail(errMsg(r)); return; }
      if (r.data && r.data.conflict) return fail('تغيّرت لوحة البطولة للتو. اضغط «اعتمد» مرة أخرى.');
      await refresh('اعتُمدت النتيجة ونُشرت في لوحة البطولة.');
    }

    /* football: live entry */
    function fbBox() {
      const open = fbMatches().filter(o => !o.m.res);
      return h('div', { class: 'a-res-fb', 'data-res-fb': '' }, h('h4', { text: 'مباريات كرة القدم' }),
        open.length ? h('ul', { class: 'a-list a-res-l' }, open.map(fbItem))
          : h('p', { class: 'a-hint', text: 'لا مباريات مفتوحة: تظهر هنا المباريات التي تحدد طرفاها ولم تُعتمد نتيجتها.' }));
    }
    function fbItem(o) {
      const m = o.m, key = YT.pairKey(m.a, m.b), x = rowOf('football', key);
      const isOpen = R.open === 'football/' + key;
      const s = x ? scoreOf(x, m.a) : null;
      const head = h('button', { type: 'button', class: 'a-team-h', 'aria-expanded': String(isOpen), 'data-fk': 'rfx-' + key,
        onclick: async () => {
          R.open = isOpen ? null : 'football/' + key;
          if (!isOpen) { await Promise.all([loadRoster(m.a), loadRoster(m.b)]); await loadMarks(); }
          paint(); focusFk('rfx-' + key);
        } },
        h('span', { class: 'a-team-t' }, h('b', { text: `${nmOf(m.a)} ضد ${nmOf(m.b)}` }), h('small', { text: o.label })),
        h('span', { class: 'a-team-m' }, resChip(x && x.status), s ? h('small', { dir: 'rtl', text: `${s[0]} – ${s[1]}` }) : null), icon('chevron-down'));
      return h('article', { class: 'a-team' + (isOpen ? ' open' : ''), 'data-fx': key }, head, isOpen ? livePanel(m, key, x) : null);
    }
    function livePanel(m, key, x) {
      const v = x ? { sa: x.sa, sb: x.sb, ca: x.ca, cb: x.cb, ra: x.ra, rb: x.rb } : { sa: 0, sb: 0, ca: 0, cb: 0, ra: 0, rb: 0 };
      if (x && x.a !== m.a) { [v.sa, v.sb, v.ca, v.cb, v.ra, v.rb] = [v.sb, v.sa, v.cb, v.ca, v.rb, v.ra]; }
      const noteIn = h('textarea', { class: 'a-note-in', rows: 2, maxlength: 200, placeholder: 'ملاحظة للإدارة (اختيارية)', 'aria-label': 'ملاحظة للإدارة', value: (x && x.note) || '' });
      const save = async (patch, status, extra, focus) => {
        if (R.busy) return false;
        R.busy = true;
        const n = Object.assign({}, v, patch);
        const r = await YB.rpc('yb_live_set', Object.assign({ comp: 'football', match_key: key, a: m.a, b: m.b, sa: n.sa, sb: n.sb, ca: n.ca, cb: n.cb, ra: n.ra, rb: n.rb,
          status: status || 'live', note: noteIn.value.trim() || null, start: false, a_name: nmOf(m.a), b_name: nmOf(m.b) }, extra || {}));
        R.busy = false;
        if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return false; }
        await refresh(null, focus);
        return true;
      };
      if (!x) {
        return h('div', { class: 'a-lv' }, h('p', { class: 'a-lead', text: 'عند صافرة البداية اضغط «ابدأ المباراة»: يظهر للجميع أنها جارية مع عدّاد الدقائق.' }),
          h('div', { class: 'a-actions' }, btn('ابدأ المباراة', 'flag', 'btn-primary', () => save({}, 'live', { start: true }, 'rsc-a-' + key), { 'data-fk': 'rstart-' + key })));
      }
      if (x.status === 'approved') return h('div', { class: 'a-lv' }, h('p', { class: 'a-hint', text: 'اعتمدت الإدارة هذه النتيجة. يعدّلها المشرف العام من لوحة البطولة، ويُسجَّل كل تعديل.' }));
      const waiting = x.status === 'final';
      const min = minOf(x);
      const side = (t, sk, ck, rk, tag) => {
        const sel = h('select', { 'aria-label': 'صاحب الهدف من ' + nmOf(t), 'data-fk': 'rsel-' + tag + '-' + key },
          h('option', { value: '', text: 'هدف بلا اسم' }), (R.roster[t] || []).map(p => h('option', { value: p.member_id, text: p.full_name })));
        const spSel = h('select', { 'aria-label': '«روح الفريق» من ' + nmOf(t), 'data-fk': 'rsp-' + tag + '-' + key },
          h('option', { value: '', text: 'اختر لاعبًا' }), (R.roster[t] || []).map(p => h('option', { value: p.member_id, text: p.full_name })));
        const step = (k, d, max, label, fkk) => btn(label, null, 'btn-ghost a-step', () => {
          const nv = Math.max(0, Math.min(max, v[k] + d));
          if (k === ck && nv < v[rk]) return;   // cards include the reds
          if (k === rk && nv > v[ck]) return;
          if (nv !== v[k]) save({ [k]: nv }, 'live', null, fkk);
        }, { 'data-fk': fkk, disabled: waiting });
        const goal = btn('هدف', 'check', 'btn-primary', async () => {
          if (R.busy) return;
          // the goal is recorded first (with its scorer when one is picked), then the score goes up by one
          const r = await YB.rpc('yb_mark_add', { comp: 'football', match_key: key, team_id: t, kind: 'goal', member_id: sel.value || null, minute: minOf(x) });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await save({ [sk]: Math.min(99, v[sk] + 1) }, 'live', null, 'rgoal-' + tag + '-' + key);
          say(`هدف لـ ${nmOf(t)}.`);
        }, { 'data-fk': 'rgoal-' + tag + '-' + key, disabled: waiting });
        const spirit = btn('امنح «روح الفريق»', 'hand-heart', 'btn-ghost', async () => {
          if (!spSel.value) { say('اختر لاعبًا أولًا.'); spSel.focus(); return; }
          const r = await YB.rpc('yb_mark_add', { comp: 'football', match_key: key, team_id: t, kind: 'spirit', member_id: spSel.value, minute: null });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await refresh(`مُنحت «روح الفريق» في ${nmOf(t)}.`, 'rspb-' + tag + '-' + key);
        }, { 'data-fk': 'rspb-' + tag + '-' + key });
        return h('div', { class: 'a-live-side', 'data-side': tag },
          h('b', { class: 'a-live-t', text: nmOf(t) }),
          h('div', { class: 'a-live-score' }, step(sk, -1, 99, '−', 'rsc-' + tag + '-' + key), h('output', { class: 'a-live-n', text: String(v[sk]), 'aria-label': 'أهداف ' + nmOf(t) }), step(sk, 1, 99, '+', 'rsc+' + tag + '-' + key)),
          h('div', { class: 'a-live-goal' }, sel, goal),
          h('div', { class: 'a-live-cards' }, h('span', { text: `البطاقات ${v[ck]}` }), step(ck, -1, 30, '−', 'rca-' + tag + '-' + key), step(ck, 1, 30, '+', 'rca+' + tag + '-' + key),
            h('span', { text: `منها حمراء ${v[rk]}` }), step(rk, -1, 30, '−', 'rre-' + tag + '-' + key), step(rk, 1, 30, '+', 'rre+' + tag + '-' + key)),
          h('div', { class: 'a-live-goal' }, spSel, spirit));
      };
      const marks = R.marks.filter(k => k.kind === 'goal' || k.kind === 'spirit');
      const mList = marks.length ? h('ul', { class: 'a-roles a-live-marks' }, marks.map(k => h('li', {},
        chip(k.kind === 'goal' ? 'هدف' : '«روح الفريق»', k.kind === 'goal' ? 'ok' : 'role'),
        h('b', { text: (k.full_name || 'بلا اسم') }), h('small', { text: `${nmOf(k.team_id)}${k.minute !== null && k.minute !== undefined ? ' · الدقيقة ' + k.minute : ''}` }),
        btn('حذف', 'x', 'btn-ghost btn-danger', async () => {
          const r = await YB.rpc('yb_mark_del', { id: k.id });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await refresh('حُذف.');
        }, { 'aria-label': 'حذف ' + (k.kind === 'goal' ? 'الهدف' : '«روح الفريق»') })))) : null;
      return h('div', { class: 'a-lv', 'data-live-panel': key },
        h('div', { class: 'a-chips-row' }, resChip(x.status), min !== null && x.status === 'live' ? chip(`الدقيقة ${min}`, 'muted') : null),
        x.return_note ? h('p', { class: 'a-note' }, h('b', { text: 'ملاحظة الإدارة: ' }), x.return_note) : null,
        waiting ? h('p', { class: 'a-hint', text: 'أُرسلت النتيجة للاعتماد. تظهر للجميع «بانتظار الاعتماد» ولا تدخل الترتيب حتى تُعتمد.' }) : null,
        h('div', { class: 'a-live-grid' }, side(m.a, 'sa', 'ca', 'ra', 'a'), side(m.b, 'sb', 'cb', 'rb', 'b')),
        mList, noteIn,
        h('div', { class: 'a-actions' },
          waiting ? btn('عدّل النتيجة', 'repeat', 'btn-ghost', () => save({}, 'live', null, 'rfin-' + key), { 'data-fk': 'rfin-' + key })
            : btn('أنهِ المباراة وأرسلها للاعتماد', 'send', 'btn-primary', async () => { if (await save({}, 'final', null, 'rfx-' + key)) say('أُرسلت النتيجة للاعتماد.'); }, { 'data-fk': 'rfin-' + key })));
    }

    /* chess: report the winner */
    function chBox() {
      const ms = chMatches().filter(c => !c.w);
      return h('div', { class: 'a-res-ch', 'data-res-ch': '' }, h('h4', { text: 'مباريات الشطرنج' }),
        ms.length ? h('ul', { class: 'a-res-l' }, ms.map(c => {
          const x = rowOf('chess', c.key);
          const can = !x || x.status === 'returned' || x.status === 'live';
          return h('li', { class: 'a-res-i', 'data-ch': c.key },
            h('div', { class: 'a-res-h' }, h('b', { text: `${nmOf(c.a)} ضد ${nmOf(c.b)}` }), h('small', { class: 'a-hint', text: c.label }), resChip(x && x.status)),
            x && x.return_note ? h('p', { class: 'a-note' }, h('b', { text: 'ملاحظة الإدارة: ' }), x.return_note) : null,
            can ? h('div', { class: 'a-actions' }, [c.a, c.b].map((t, i) => btn('فاز ' + nmOf(t), 'trophy', 'btn-ghost', async () => {
              const r = await YB.rpc('yb_live_set', { comp: 'chess', match_key: c.key, a: c.a, b: c.b, sa: i === 0 ? 1 : 0, sb: i === 0 ? 0 : 1, status: 'final', a_name: nmOf(c.a), b_name: nmOf(c.b) });
              if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
              await refresh(`سُجّل فوز ${nmOf(t)} وأُرسل للاعتماد.`);
            }, { 'data-fk': 'rch-' + c.key + '-' + i })))
              : h('p', { class: 'a-hint', text: 'أُرسلت للاعتماد.' }));
        })) : h('p', { class: 'a-hint', text: 'لا مباريات شطرنج مفتوحة.' }));
    }

    function paint() {
      const kids = [h('h3', { id: fk + '-res-h' }, icon('flag'), h('span', { text: admin ? 'النتائج: الإدخال المباشر والاعتماد' : 'إدخال النتائج المباشرة' })),
        h('p', { class: 'a-lead', text: 'النتيجة الجارية تظهر للجميع فورًا بعلامة «جارية الآن»، ولا تدخل الترتيب إلا بعد اعتماد الإدارة.' })];
      if (R.err) kids.push(h('p', { class: 'a-live-msg', role: 'alert', text: R.err }));
      if (!R.st) {
        kids.push(h('p', { class: 'a-empty', text: 'لم تُنشر لوحة البطولة بعد. تظهر المباريات هنا بعد القرعة والنشر.' }));
        if (admin && R.rows.some(x => x.status === 'final')) kids.push(queueBox());
      } else {
        if (admin) kids.push(queueBox());
        if (comps.includes('football')) kids.push(fbBox());
        if (comps.includes('chess')) kids.push(chBox());
      }
      kids.push(h('div', { class: 'a-actions' }, btn('تحديث', 'repeat', 'btn-ghost', () => refresh('تم التحديث.', fk + '-res-refresh'), { 'data-fk': fk + '-res-refresh' }),
        h('a', { class: 'btn btn-ghost btn-sm', href: 'tournament.html?screen=1', target: '_blank', rel: 'noopener' }, h('span', { text: 'شاشة العرض' }))));
      put(el, ...kids);
    }
    return { el, start: async () => { put(el, skeleton()); await load(); paint(); } };
  }

  /* ------------------------------------------------------------------ ANNOUNCEMENTS AND THE LEADERS ROOM (migration 0009) */
  // Announcements: the admin writes; every signed-in role reads its own feed (RLS picks the rows); «all» ones are also public.
  // The leaders room: leaders, officers and the admin only; members and parents never see it (student chat stays off until
  // the owner decides). The server refuses phone numbers and e-mails, one message per 3 seconds; anyone reports; the admin
  // hides, mutes and purges. The room polls every 10 seconds only while it is open.
  const AUD = { all: 'الجميع', leaders: 'قادة الفرق', members: 'الأعضاء', parents: 'أولياء الأمور' };
  const CHAT_ROLE = { leader: 'قائد', officer: 'مسؤول', admin: 'الإدارة' };
  const CHAT_MS = 10000;
  const ANN_COLS = 'id,title,body,audience,published,created_at,updated_at,published_at';
  const hm = iso => { try { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('ar-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
  const muteText = hrs => (hrs === null || hrs === undefined ? 'حتى إشعار آخر' : hrs === 24 ? 'يومًا واحدًا' : hrs === 168 ? 'أسبوعًا' : `${hrs} ساعة`);

  // every role: the announcements meant for it (hidden when there are none)
  function announceFeed() {
    const el = h('section', { class: 'a-card a-ann', hidden: true, 'data-ann-feed': '', 'aria-labelledby': 'ann-feed-h' });
    (async () => {
      const r = await read('yb_announcements', { select: ANN_COLS, filter: { published: 'eq.true' }, order: 'created_at.desc', limit: 10 });
      const rows = r.ok && Array.isArray(r.data) ? r.data : [];
      if (!rows.length) return;
      put(el, h('h3', { id: 'ann-feed-h' }, icon('bell'), h('span', { text: 'الإعلانات' })),
        h('ul', { class: 'a-ann-l' }, rows.map(a => h('li', { class: 'a-ann-i' },
          h('div', { class: 'a-ann-top' }, h('b', { text: a.title }), a.audience !== 'all' ? chip(`إلى ${AUD[a.audience] || a.audience}`, 'brand') : null),
          h('p', { class: 'a-pj-txt', text: a.body }),
          h('small', { class: 'a-hint', text: fmtDate(a.published_at || a.created_at) })))));
      el.hidden = false;
    })();
    return el;
  }

  // the admin: write, publish, unpublish, delete
  function announceDesk(fk) {
    const D = { rows: [], editing: null, err: '' };
    const el = h('section', { class: 'a-card a-ann', 'data-ann-desk': '', 'aria-labelledby': fk + '-h' });
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    async function load() {
      const r = await read('yb_announcements', { select: ANN_COLS, order: 'created_at.desc', limit: 50 });
      D.rows = r.ok && Array.isArray(r.data) ? r.data : [];
      D.err = r.ok ? '' : YB.errorText(r.error);
    }
    async function refresh(msg, focus) { await load(); paint(); if (msg) say(msg); if (focus) focusFk(focus); }
    // resolves true, or an error sentence
    async function save(a, published) {
      const r = await YB.rpc('yb_announce_save', { id: a.id || null, title: a.title, body: a.body, audience: a.audience, published });
      if (!r.ok) { if (sessionLost(r)) return ''; return errMsg(r); }
      return true;
    }
    function form(a) {
      const title = field({ label: 'عنوان الإعلان', name: 'atitle', required: true, max: 80, value: a.title || '' });
      title.input.dataset.fk = 'atitle';
      const body = areaField('نص الإعلان', 'abody', a.body, 600, true, 'حتى 600 حرف. يصل إلى صندوق إشعارات الفئة المختارة عند نشره أول مرة.');
      const aud = selectField('إلى من؟', 'aud', AUD, a.audience || 'all');
      const pub = h('button', { type: 'submit', class: 'btn btn-primary', 'data-fk': 'apub' }, icon('send'), h('span', { text: a.published ? 'احفظ التعديل' : 'انشر الآن' }));
      const f = h('form', { class: 'a-form', 'aria-label': a.id ? 'تعديل الإعلان' : 'إعلان جديد' }, title, body, aud,
        h('p', { class: 'a-note', text: 'لا تذكر أسماء الأطفال أو أرقام الهواتف في الإعلانات. إعلانات «الجميع» تظهر لكل زوار الموقع.' }),
        h('div', { class: 'a-actions' }, pub,
          a.published ? null : btn('احفظ مسودة', 'file-text', 'btn-ghost', () => go(false), { 'data-fk': 'adraft' }),
          btn('إلغاء', 'x', 'btn-ghost', () => { D.editing = null; paint(); focusFk(fk + '-new'); }, { 'data-fk': 'acancel' })));
      async function go(published) {
        const tv = nameKey(title.input.value), bv = String(body.input.value || '').trim();
        if (tv.length < 2) return showErr(f, 'اكتب عنوانًا للإعلان.', title.input);
        if (bv.length < 2) return showErr(f, 'اكتب نص الإعلان.', body.input);
        showErr(f, '');
        const out = await save({ id: a.id, title: tv, body: bv, audience: aud.input.value }, published);
        if (out !== true) { if (out) showErr(f, out, title.input); return; }
        D.editing = null;
        await refresh(published ? 'نُشر الإعلان.' : 'حُفظت المسودة.', fk + '-new');
      }
      bind(f, () => go(true));
      return f;
    }
    function item(a) {
      const del = armed(btn('احذفه', 'trash', 'btn-ghost', null, { 'data-fk': 'adel-' + a.id }), 'اضغط مرة أخرى للحذف', async () => {
        const r = await YB.rpc('yb_announce_delete', { id: a.id });
        if (!r.ok) { if (sessionLost(r)) return; say(errMsg(r)); return; }
        await refresh('حُذف الإعلان.', fk + '-new');
      });
      return h('li', { class: 'a-ann-i', 'data-ann': a.id },
        h('div', { class: 'a-ann-top' }, h('b', { text: a.title }), a.published ? chip('منشور', 'ok') : chip('مسودة', 'muted'), chip(`إلى ${AUD[a.audience] || a.audience}`, 'brand')),
        h('p', { class: 'a-pj-txt', text: a.body }),
        h('small', { class: 'a-hint', text: fmtDate(a.published_at || a.created_at) }),
        h('div', { class: 'a-actions' },
          btn('عدّله', 'file-text', 'btn-ghost', () => { D.editing = Object.assign({}, a); paint(); focusFk('atitle'); }, { 'data-fk': 'aed-' + a.id }),
          btn(a.published ? 'أوقف نشره' : 'انشره', a.published ? 'eye' : 'send', 'btn-ghost', async () => {
            const out = await save(a, !a.published);
            if (out !== true) { if (out) say(out); return; }
            await refresh(a.published ? 'أُوقف نشر الإعلان.' : 'نُشر الإعلان.', 'atog-' + a.id);
          }, { 'data-fk': 'atog-' + a.id }), del));
    }
    function paint() {
      put(el, h('h3', { id: fk + '-h' }, icon('bell'), h('span', { text: 'الإعلانات' })),
        h('p', { class: 'a-lead', text: 'إعلان «الجميع» يظهر في الصفحة الرئيسية ولوحة البطولة، وإعلان القادة أو الأعضاء أو الأهل يظهر في حساباتهم فقط.' }),
        D.err ? h('p', { class: 'a-live-msg', role: 'alert', text: D.err }) : null,
        D.editing ? form(D.editing) : h('div', { class: 'a-actions' }, btn('إعلان جديد', 'send', 'btn-primary', () => { D.editing = { audience: 'all' }; paint(); focusFk('atitle'); }, { 'data-fk': fk + '-new' })),
        D.rows.length ? h('ul', { class: 'a-ann-l' }, D.rows.map(item)) : h('p', { class: 'a-empty', text: 'لا إعلانات بعد.' }));
    }
    return { el, start: async () => { put(el, skeleton()); await load(); paint(); } };
  }

  // the leaders room: leaders, officers and the admin (admin = moderation tools)
  function chatRoom(admin, fk) {
    const C = { rows: [], open: false, unread: 0, err: '', stop: null, mutes: [] };
    const el = h('section', { class: 'a-card a-chat', 'data-chat': '', 'aria-labelledby': fk + '-h' });
    const listEl = h('ol', { class: 'a-chat-l', 'aria-live': 'polite', 'aria-label': 'رسائل غرفة القادة', tabIndex: 0 });
    const msgEl = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const taId = uid('f');
    const ta = h('textarea', { id: taId, class: 'a-note-in', rows: 2, maxlength: 500, 'data-fk': fk + '-ta', placeholder: 'اكتب رسالتك للقادة…' });
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    const showMsg = t => { msgEl.textContent = t || ''; msgEl.hidden = !t; if (t) say(t); };
    async function loadUnread() {
      const r = await YB.rpc('yb_chat_unread', {});
      C.unread = r.ok && typeof r.data === 'number' ? r.data : 0;
    }
    async function loadList() {
      const r = await YB.rpc('yb_chat_list', {});
      if (!r.ok) { if (sessionLost(r)) return; showMsg(errMsg(r)); return; }
      const atEnd = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 40;
      C.rows = Array.isArray(r.data) ? r.data : [];
      paintList();
      if (atEnd || !listEl.dataset.ready) listEl.scrollTop = listEl.scrollHeight;
      listEl.dataset.ready = '1';
      const last = C.rows.length ? C.rows[C.rows.length - 1].id : 0;
      if (C.unread) { C.unread = 0; paintHead(); }
      if (last && last !== C.seen) { C.seen = last; YB.rpc('yb_chat_seen', { last_id: last }); }
    }
    async function loadMutes() {
      if (!admin) return;
      const r = await YB.rpc('yb_chat_mutes_list', {});
      C.mutes = r.ok && Array.isArray(r.data) ? r.data : [];
    }
    function stopPolling() { if (C.stop) { C.stop(); C.stop = null; } if (S.stopChat === stopPolling) S.stopChat = null; }
    function openRoom(on) {
      C.open = on;
      stopPolling();
      paint();
      if (on) {
        if (S.stopChat) S.stopChat();
        C.stop = YB.poll ? YB.poll(async () => { await loadList(); if (admin) { await loadMutes(); paintMutes(); } }, CHAT_MS) : null;
        if (!C.stop) loadList();
        S.stopChat = stopPolling;
        focusFk(fk + '-ta');
      } else focusFk(fk + '-open');
    }
    async function act(rpcName, args, done) {
      const r = await YB.rpc(rpcName, args);
      if (!r.ok) { if (sessionLost(r)) return false; showMsg(errMsg(r)); return false; }
      showMsg('');
      if (done) say(done);
      await loadList();
      return true;
    }
    function msgItem(m) {
      const acts = [];
      if (!m.mine && !m.hidden) {
        if (m.reported) acts.push(chip('بلّغتَ عنها', 'muted'));
        else acts.push(armed(btn('بلّغ', 'flag', 'btn-ghost', null, { 'data-fk': 'crep-' + m.id }), 'اضغط مرة أخرى للتبليغ',
          () => act('yb_chat_report', { message_id: m.id, reason: null }, 'وصل البلاغ إلى الإدارة.')));
      }
      if (admin) {
        if (m.reports) acts.push(chip(`${m.reports} بلاغ`, 'bad'));
        acts.push(btn(m.hidden ? 'أظهرها' : 'أخفها', m.hidden ? 'eye' : 'x', 'btn-ghost',
          () => act('yb_chat_hide', { message_id: m.id, hide: !m.hidden }, m.hidden ? 'أُظهرت الرسالة.' : 'أُخفيت الرسالة.'), { 'data-fk': 'chide-' + m.id }));
        if (m.reports && !m.hidden) acts.push(btn('أغلق البلاغ', 'check', 'btn-ghost',
          () => act('yb_chat_resolve', { message_id: m.id }, 'أُغلق البلاغ.'), { 'data-fk': 'cres-' + m.id }));
        if (!m.mine && m.author_role !== 'admin') {
          if (m.author_muted) acts.push(chip('موقوف', 'sun'));
          else {
            const sel = h('select', { class: 'a-select a-chat-mute', 'aria-label': `مدة إيقاف ${m.author_name}`, 'data-fk': 'cmsel-' + m.id },
              [['24', 'يومًا'], ['168', 'أسبوعًا'], ['', 'حتى إشعار آخر']].map(([v, t]) => h('option', { value: v, text: t })));
            acts.push(sel, btn('أوقف مشاركته', 'lock', 'btn-ghost', async () => {
              const hrs = sel.value === '' ? null : Number(sel.value);
              if (await act('yb_chat_mute', { message_id: m.id, hours: hrs, reason: null }, `أُوقفت مشاركة ${m.author_name} ${muteText(hrs)}.`)) { await loadMutes(); paintMutes(); }
            }, { 'data-fk': 'cmute-' + m.id }));
          }
        }
      }
      return h('li', { class: 'a-chat-i' + (m.mine ? ' mine' : '') + (m.hidden ? ' hid' : ''), 'data-msg': m.id },
        h('div', { class: 'a-chat-top' }, h('b', { text: m.mine ? 'أنت' : m.author_name }), chip(CHAT_ROLE[m.author_role] || '', m.author_role === 'admin' ? 'ok' : 'brand'),
          h('small', { class: 'a-hint', text: hm(m.created_at) })),
        m.hidden && !admin ? h('p', { class: 'a-hint', text: 'أخفت الإدارة هذه الرسالة.' })
          : h('p', { class: 'a-chat-b', text: m.body || '' }),
        m.hidden && admin ? h('small', { class: 'a-hint', text: 'مخفية عن الغرفة' }) : null,
        acts.length ? h('div', { class: 'a-chat-acts' }, acts) : null);
    }
    function paintList() {
      put(listEl, ...(C.rows.length ? C.rows.map(msgItem) : [h('li', { class: 'a-empty', text: 'لا رسائل بعد. ابدأ بالسلام.' })]));
    }
    const mutesBox = h('div', { class: 'a-chat-mutes', hidden: true });
    function paintMutes() {
      if (!admin) return;
      put(mutesBox, h('h4', { class: 'a-sub', text: 'الموقوفون عن المشاركة' }),
        C.mutes.length ? h('ul', { class: 'a-roles' }, C.mutes.map(x => h('li', {}, h('b', { text: x.full_name || '—' }),
          chip(x.until ? `حتى ${hm(x.until)}` : 'حتى إشعار آخر', 'sun'),
          btn('أعد مشاركته', 'repeat', 'btn-ghost', async () => {
            if (await act('yb_chat_unmute', { target: x.user_id }, `أُعيدت مشاركة ${x.full_name}.`)) { await loadMutes(); paintMutes(); }
          }, { 'data-fk': 'cun-' + x.user_id })))) : h('p', { class: 'a-hint', text: 'لا أحد موقوف الآن.' }),
        h('div', { class: 'a-actions' }, armed(btn('احذف الرسائل الأقدم من 180 يومًا', 'trash', 'btn-ghost', null, { 'data-fk': fk + '-purge' }), 'اضغط مرة أخرى للحذف', async () => {
          const r = await YB.rpc('yb_chat_purge', {});
          if (!r.ok) { if (sessionLost(r)) return; showMsg(errMsg(r)); return; }
          say(`حُذفت ${Number(r.data) || 0} من الرسائل القديمة.`);
          await loadList();
        })));
      mutesBox.hidden = false;
    }
    const head = h('div', { class: 'a-chat-h' });
    function paintHead() {
      put(head, h('h3', { id: fk + '-h' }, icon('users'), h('span', { text: 'غرفة القادة' })),
        C.unread && !C.open ? chip(`${C.unread} ${C.unread === 1 ? 'رسالة جديدة' : 'رسائل جديدة'}`, 'ok') : null,
        btn(C.open ? 'أغلق الغرفة' : 'افتح الغرفة', C.open ? 'x' : 'arrow-left', C.open ? 'btn-ghost' : 'btn-primary', () => openRoom(!C.open),
          { 'data-fk': fk + '-open', 'aria-expanded': String(C.open) }));
    }
    const sendForm = h('form', { class: 'a-form a-chat-f', 'aria-label': 'رسالة جديدة' },
      h('label', { for: taId, class: 'a-l', text: 'رسالتك' }), ta,
      h('small', { class: 'a-hint', text: 'لا تكتب أرقام هواتف أو بريدًا إلكترونيًا أو أسماء أطفال. الغرفة تحت إشراف الإدارة، ولكل من فيها أن يبلّغ عن أي رسالة.' }),
      h('div', { class: 'a-actions' }, submitBtn('أرسل', 'send')));
    bind(sendForm, async () => {
      const b = String(ta.value || '').trim();
      if (!b) return showErr(sendForm, 'اكتب رسالة أولًا.', ta);
      showErr(sendForm, '');
      const r = await YB.rpc('yb_chat_post', { body: b });
      if (!r.ok) { if (sessionLost(r)) return; return showErr(sendForm, errMsg(r), ta); }
      ta.value = '';
      await loadList();
      listEl.scrollTop = listEl.scrollHeight;
      ta.focus();
    });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); sendForm.requestSubmit(); } });
    function paint() {
      paintHead();
      const kids = [head, h('p', { class: 'a-lead', text: 'للقادة ومسؤولي المسابقات والإدارة فقط؛ لا يراها الأعضاء ولا أولياء الأمور.' })];
      if (C.open) kids.push(listEl, msgEl, sendForm, admin ? mutesBox : null);
      put(el, ...kids.filter(Boolean));
    }
    return { el, start: async () => { paint(); await loadUnread(); paintHead(); if (admin) { await loadMutes(); paintMutes(); } } };
  }

  /* ------------------------------------------------------------------ THE TEAM'S ROOM (migration 0039) */
  // One supervised room per team: text, pictures (drawn again, no EXIF), our own stickers and voice notes up to a minute.
  // The leader, the members and the admin write; linked parents read; a member writes once a guardian's consent is recorded.
  // Everyone may report; the leader hides; the admin also shows again, mutes and switches kinds off. Files sit in a private bucket.
  // It polls only while it is open, and redraws only the messages that changed (so a voice note keeps playing).
  const TC_BUCKET = 'yanabee-chat', TC_MS = 6000, TC_VOICE_MAX = 60;
  const TC_ROLE = { leader: 'القائد', admin: 'الإدارة' };
  const TC_ERR = { contact_not_allowed: 'لا تُكتب أرقام الهواتف ولا البريد في غرفة الفريق. احذفها ثم أرسل.', too_fast: 'أرسلت رسالة قبل لحظة. انتظر ثانيتين ثم أرسل.',
    too_many: 'أرسلت رسائل كثيرة اليوم. أكمل غدًا إن شاء الله.', chat_muted: 'أوقفت الإدارة مشاركتك مؤقتًا؛ يمكنك القراءة فقط.', chat_closed: 'أغلقت الإدارة الكتابة في غرف الفرق الآن؛ يمكنك القراءة.',
    consent_needed: 'تكتب هنا بعد تسجيل موافقة ولي أمرك. يمكنك القراءة الآن.', kind_off: 'أوقفت الإدارة هذا النوع من الرسائل الآن.', chat_read_only: 'ولي الأمر يقرأ الغرفة ليطمئن، ولا يكتب فيها.',
    photo_missing: 'لم يكتمل رفع الملف. أعد المحاولة.', bad_photo: 'لم يكتمل رفع الملف. أعد المحاولة.' };
  const STICKERS = Array.isArray(window.YB_STICKERS) ? window.YB_STICKERS : [];
  function stickerArt(s) {
    const box = h('span', { class: 'a-stk-art', 'aria-hidden': 'true' });
    try {
      const doc = new DOMParser().parseFromString('<svg xmlns="' + SVGNS + '" viewBox="0 0 96 96">' + s.svg + '</svg>', 'image/svg+xml');
      box.append(document.importNode(doc.documentElement, true));
    } catch (e) { /* the words are enough */ }
    return box;
  }
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function voiceType() {
    if (!window.MediaRecorder || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return '';
    // AAC first: every phone plays it. Then what the browser has.
    return ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } }) || '';
  }

  function teamChat(o) {
    const fk = o.fk, team = o.teamId;
    const title = /^فريق\s/.test(o.teamName || '') ? o.teamName : `فريق ${o.teamName || ''}`;
    const C = { open: false, unread: 0, info: null, rows: new Map(), nodes: new Map(), stop: null, more: false, photo: null, rec: null, voice: null, busy: false, stickers: false };
    const el = h('section', { class: 'a-card a-chat a-tc', 'data-tchat': team, 'aria-labelledby': fk + '-h' });
    const head = h('div', { class: 'a-chat-h' });
    const listEl = h('ol', { class: 'a-chat-l a-tc-l', 'aria-live': 'polite', 'aria-label': `رسائل غرفة ${title}`, tabIndex: 0 });
    const olderBox = h('div', { class: 'a-tc-older' });
    const msgEl = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const foot = h('div', { class: 'a-tc-foot' });
    const taId = uid('f'), picId = uid('f');
    const ta = h('textarea', { id: taId, class: 'a-note-in', rows: 1, maxlength: 500, 'data-fk': fk + '-ta', placeholder: 'اكتب لفريقك…' });
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    const showMsg = t => { msgEl.textContent = t || ''; msgEl.hidden = !t; if (t) say(t); };
    const atEnd = () => listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 60;
    const toEnd = () => { listEl.scrollTop = listEl.scrollHeight; };

    /* ---- reading */
    async function load(before) {
      const r = await YB.rpc('yb_team_chat', before ? { team_id: team, before } : { team_id: team });
      if (!r.ok || !r.data) { if (!sessionLost(r)) showMsg(errMsg(r, TC_ERR)); return; }
      const rows = r.data.messages || [], stick = atEnd() || !listEl.dataset.ready, first = !listEl.dataset.ready, h0 = listEl.scrollHeight;
      if (before || first) C.more = rows.length === 60;
      rows.forEach(m => C.rows.set(m.id, m));
      const was = C.info; C.info = r.data;
      paintList();
      if (before) listEl.scrollTop += listEl.scrollHeight - h0; else if (stick) toEnd();
      listEl.dataset.ready = '1';
      if (!was || was.block !== C.info.block || was.images !== C.info.images || was.voice !== C.info.voice) paintFoot();
      const last = rows.length && !before ? rows[rows.length - 1].id : 0;
      if (last && last !== C.seen) { C.seen = last; YB.rpc('yb_team_chat_seen', { team_id: team, last_id: last }); }
    }
    function paintList() {
      const ids = Array.from(C.rows.keys()).sort((a, b) => a - b);
      ids.forEach((id, i) => {
        const m = C.rows.get(id), prev = C.rows.get(ids[i - 1]), sig = JSON.stringify(m), old = C.nodes.get(id);
        if (!old || old.sig !== sig) {
          const n = item(m);
          if (old) old.n.replaceWith(n); else { const next = ids.slice(i + 1).map(x => C.nodes.get(x)).find(Boolean); listEl.insertBefore(n, next ? next.n : null); }
          C.nodes.set(id, { n, sig });
        }
        // the name once for messages that follow each other
        C.nodes.get(id).n.classList.toggle('cont', !!prev && prev.author_name === m.author_name && prev.mine === m.mine && Date.parse(m.created_at) - Date.parse(prev.created_at) < 300000);
      });
      const none = listEl.querySelector('.a-empty');
      if (!ids.length && !none) listEl.append(h('li', { class: 'a-empty', text: 'لا رسائل بعد. ابدأ بالسلام.' }));
      if (ids.length && none) none.remove();
      put(olderBox, C.more ? btn('رسائل أقدم', 'chevron-up', 'btn-ghost', () => load(ids[0]), { 'data-fk': fk + '-older' }) : null);
    }
    async function act(name, args, done) {
      const r = await YB.rpc(name, args);
      if (!r.ok) { if (!sessionLost(r)) showMsg(errMsg(r, TC_ERR)); return false; }
      showMsg('');
      if (done) say(done);
      if (args.message_id && C.rows.has(args.message_id)) {   // an older message is not in the next poll: show what changed now
        const m = Object.assign({}, C.rows.get(args.message_id));
        if (name === 'yb_team_chat_report') m.reported = true;
        if (name === 'yb_team_chat_resolve') m.reports = 0;
        if (name === 'yb_team_chat_mute') m.author_muted = true;
        if (name === 'yb_team_chat_hide') { m.hidden = args.hide; m.by_author = m.mine; if (C.info.role === 'admin') m.reports = 0; else { m.body = null; m.path = null; m.sticker = null; } }
        C.rows.set(m.id, m); paintList();
      }
      await load();
      return true;
    }
    function content(m) {
      if (m.hidden && !m.body && !m.path && !m.sticker) return h('p', { class: 'a-hint', text: m.by_author ? 'سُحبت هذه الرسالة.' : 'أُخفيت هذه الرسالة.' });
      const txt = m.body ? h('p', { class: 'a-chat-b', text: m.body }) : null;
      if (m.kind === 'sticker') {
        const s = STICKERS.find(x => x.k === m.sticker);
        return h('div', { class: 'a-stk', 'data-sticker': m.sticker }, s ? stickerArt(s) : null, h('b', { text: s ? s.t : 'ملصق' }));
      }
      if (m.kind === 'image') {
        const b = h('button', { type: 'button', class: 'a-tc-img', 'aria-expanded': 'false', 'aria-label': `صورة من ${m.mine ? 'إرسالك' : m.author_name}. اضغط لتكبيرها`,
          onclick: () => { const on = b.classList.toggle('big'); b.setAttribute('aria-expanded', String(on)); } }, icon('image'));
        photoUrls([m.path], TC_BUCKET).then(u => {
          if (!u[m.path]) return;
          const end = atEnd();
          put(b, h('img', { src: u[m.path], alt: '', decoding: 'async', onload: () => { if (end) toEnd(); } }));
        });
        return [b, txt];
      }
      if (m.kind === 'voice') {
        const box = h('div', { class: 'a-tc-voice' });
        box.append(btn(`رسالة صوتية ${clock(m.secs || 0)}`, 'mic', 'btn-ghost', async () => {
          const u = (await photoUrls([m.path], TC_BUCKET))[m.path];
          if (!u) return showMsg('تعذّر فتح الرسالة الصوتية الآن. أعد المحاولة.');
          const a = h('audio', { controls: true, src: u, 'aria-label': `رسالة صوتية، ${m.secs} ثانية` });
          put(box, a, h('small', { class: 'a-hint', text: clock(m.secs || 0) }));
          const p = a.play(); if (p && p.catch) p.catch(() => {});
        }, { 'data-fk': 'tcv-' + m.id }));
        return box;
      }
      return txt;
    }
    function item(m) {
      const acts = [], role = C.info ? C.info.role : '', admin = role === 'admin';
      if (!m.mine && !m.hidden && !admin) acts.push(m.reported ? chip('بلّغتَ عنها', 'muted')
        : armed(btn('بلّغ الإدارة', 'flag', 'btn-ghost', null, { 'data-fk': 'tcrep-' + m.id }), 'اضغط مرة أخرى للتبليغ', () => act('yb_team_chat_report', { message_id: m.id }, 'وصل البلاغ. شكرًا لحرصك.')));
      if (!m.hidden && !admin && m.mine) acts.push(armed(btn('اسحب رسالتي', 'trash', 'btn-ghost', null, { 'data-fk': 'tcown-' + m.id }), 'اضغط مرة أخرى للسحب', () => act('yb_team_chat_hide', { message_id: m.id, hide: true }, 'سُحبت الرسالة.')));
      if (!m.hidden && !m.mine && role === 'leader' && m.author_role !== 'admin') acts.push(armed(btn('أخفها عن الفريق', 'x', 'btn-ghost', null, { 'data-fk': 'tchide-' + m.id }), 'اضغط مرة أخرى للإخفاء', () => act('yb_team_chat_hide', { message_id: m.id, hide: true }, 'أُخفيت الرسالة.')));
      if (admin) {
        acts.push(btn(m.hidden ? 'أظهرها' : 'أخفها', m.hidden ? 'eye' : 'x', 'btn-ghost', () => act('yb_team_chat_hide', { message_id: m.id, hide: !m.hidden }, m.hidden ? 'أُظهرت الرسالة.' : 'أُخفيت الرسالة.'), { 'data-fk': 'tchide-' + m.id }));
        if (m.reports) acts.push(btn('أغلق البلاغ', 'check', 'btn-ghost', () => act('yb_team_chat_resolve', { message_id: m.id }, 'أُغلق البلاغ.'), { 'data-fk': 'tcres-' + m.id }));
        if (m.author_role !== 'admin') {
          if (m.author_muted) acts.push(chip('موقوف', 'sun'));
          else {
            const sel = h('select', { class: 'a-select a-chat-mute', 'aria-label': `مدة إيقاف ${m.author_name}`, 'data-fk': 'tcmsel-' + m.id }, [['24', 'يومًا'], ['168', 'أسبوعًا'], ['', 'حتى إشعار آخر']].map(([v, t]) => h('option', { value: v, text: t })));
            acts.push(sel, btn('أوقف مشاركته', 'lock', 'btn-ghost', () => { const hrs = sel.value === '' ? null : Number(sel.value); act('yb_team_chat_mute', { message_id: m.id, hours: hrs }, `أُوقفت مشاركة ${m.author_name} ${muteText(hrs)}.`); }, { 'data-fk': 'tcmute-' + m.id }));
          }
        }
      }
      return h('li', { class: 'a-chat-i' + (m.mine ? ' mine' : '') + (m.hidden ? ' hid' : '') + (m.kind === 'sticker' ? ' stk' : ''), 'data-msg': m.id, 'data-kind': m.kind },
        h('div', { class: 'a-chat-top' }, h('b', { text: m.mine ? 'أنت' : m.author_name }), TC_ROLE[m.author_role] ? chip(TC_ROLE[m.author_role], m.author_role === 'admin' ? 'ok' : 'brand') : null),
        content(m),
        m.hidden && admin ? h('small', { class: 'a-hint', text: m.by_author ? 'سحبها كاتبها' : 'مخفية عن الغرفة' }) : null,
        h('div', { class: 'a-tc-meta' }, h('small', { class: 'a-hint', text: hm(m.created_at) }), m.reports ? chip(`${m.reports} بلاغ`, 'bad') : null,
          acts.length ? h('details', { class: 'a-tc-more' }, h('summary', { 'aria-label': 'خيارات الرسالة', 'data-fk': 'tcm-' + m.id, text: '⋯' }), h('div', { class: 'a-chat-acts' }, acts)) : null));
    }

    /* ---- writing */
    // sends one message; false when it did not go
    async function post(args) {
      const r = await YB.rpc('yb_team_chat_post', Object.assign({ team_id: team }, args));
      if (!r.ok) { if (!sessionLost(r)) showMsg(errMsg(r, TC_ERR)); return false; }
      showMsg('');
      await load(); toEnd();
      return true;
    }
    async function sendFile(blob, ext, type, args) {
      const path = `${team}/${S.uid}/${newId()}.${ext}`;
      const u = await YB.upload(TC_BUCKET, path, blob, type);
      if (!u.ok) { if (!sessionLost(u)) showMsg(errMsg(u, TC_ERR)); return false; }
      if (await post(Object.assign({ path }, args))) return true;
      YB.removeFiles(TC_BUCKET, [path]);
      return false;
    }
    async function once(run) {   // one send at a time
      if (C.busy) return;
      C.busy = true; foot.setAttribute('aria-busy', 'true');
      foot.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try { await run(); } catch (e) { showMsg(errMsg(e, TC_ERR)); }
      C.busy = false; foot.removeAttribute('aria-busy');
      if (C.open) paintFoot();
    }
    const dropPhoto = () => { if (C.photo) URL.revokeObjectURL(C.photo.url); C.photo = null; };
    const dropVoice = () => { if (C.voice) URL.revokeObjectURL(C.voice.url); C.voice = null; };
    function stopRec(keep) {
      const R = C.rec; if (!R) return;
      C.rec = null; clearInterval(R.timer); R.keep = keep;
      if (R.mr.state !== 'inactive') R.mr.stop();
      R.stream.getTracks().forEach(t => t.stop());
    }
    async function startRec() {
      const type = voiceType();
      if (!type) return showMsg('هذا المتصفح لا يسجّل الصوت. جرّب متصفحًا أحدث.');
      showMsg('');
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) {
        return showMsg('لم نصل إلى الميكروفون. اسمح للموقع باستعماله من إعدادات المتصفح ثم أعد المحاولة.');
      }
      if (!C.open) { stream.getTracks().forEach(t => t.stop()); return; }
      const parts = [], R = { stream, t0: Date.now(), mr: new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32000 }) };
      R.mr.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
      R.mr.onstop = () => {
        const secs = Math.min(TC_VOICE_MAX, Math.round((Date.now() - R.t0) / 1000));
        if (!R.keep || !C.open) return;
        if (secs < 1 || !parts.length) { showMsg('التسجيل قصير جدًا. اضغط «صوت» وتكلّم ثم «أوقف».'); return paintFoot(); }
        const bare = type.split(';')[0], blob = new Blob(parts, { type: bare });
        C.voice = { blob, secs, type: bare, ext: bare === 'audio/mp4' ? 'm4a' : 'webm', url: URL.createObjectURL(blob) };
        paintFoot(); focusFk(fk + '-vsend');
      };
      R.mr.start();
      C.rec = R;
      paintFoot(); focusFk(fk + '-vstop');
      R.timer = setInterval(() => {
        const s = (Date.now() - R.t0) / 1000, t = foot.querySelector('[data-rec]');
        if (t) t.textContent = `${clock(s)} من ${clock(TC_VOICE_MAX)}`;
        if (s >= TC_VOICE_MAX) stopRec(true);
      }, 250);
    }
    const pick = h('input', { id: picId, type: 'file', accept: 'image/*', class: 'a-tc-file', 'aria-label': 'اختر صورة', tabIndex: -1, 'data-fk': fk + '-file' });
    pick.addEventListener('change', async () => {
      const file = pick.files && pick.files[0]; pick.value = '';
      if (!file) return;
      try { const blob = await shrinkPhoto(file, 1280); dropPhoto(); C.photo = { blob, url: URL.createObjectURL(blob) }; showMsg(''); } catch (e) { showMsg(YB.errorText(e)); }
      paintFoot(); focusFk(fk + '-ta');
    });
    const form = h('form', { class: 'a-tc-f', 'aria-label': 'رسالة إلى الفريق' });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const b = String(ta.value || '').trim();
      if (!b && !C.photo) { showMsg('اكتب رسالة أولًا.'); return ta.focus(); }
      once(async () => {
        const ok = C.photo ? await sendFile(C.photo.blob, 'jpg', 'image/jpeg', { kind: 'image', body: b || null }) : await post({ kind: 'text', body: b });
        if (ok) { ta.value = ''; dropPhoto(); }
      }).then(() => ta.focus());
    });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } });
    function paintFoot() {
      const i = C.info;
      if (!i) return put(foot);
      if (i.block) { stopRec(false); dropVoice(); dropPhoto(); return put(foot, h('p', { class: 'a-note', 'data-tc-block': i.block, text: TC_ERR[i.block] || YB.errorText(i.block) })); }
      if (C.rec) return put(foot, h('div', { class: 'a-tc-rec', role: 'group', 'aria-label': 'تسجيل صوتي' }, h('span', { class: 'a-tc-dot', 'aria-hidden': 'true' }), h('b', { text: 'نسجّل الآن' }), h('span', { 'data-rec': '', text: `0:00 من ${clock(TC_VOICE_MAX)}` }),
        btn('أوقف', 'check', 'btn-primary', () => stopRec(true), { 'data-fk': fk + '-vstop' }), btn('إلغاء', 'x', 'btn-ghost', () => { stopRec(false); paintFoot(); }, { 'data-fk': fk + '-vcancel' })));
      if (C.voice) return put(foot, h('div', { class: 'a-tc-rec', role: 'group', 'aria-label': 'رسالتك الصوتية' }, h('audio', { controls: true, src: C.voice.url, 'aria-label': 'استمع قبل الإرسال' }), h('span', { text: clock(C.voice.secs) }),
        btn('أرسل الصوت', 'send', 'btn-primary', () => once(async () => { const v = C.voice; if (await sendFile(v.blob, v.ext, v.type, { kind: 'voice', secs: v.secs })) dropVoice(); }), { 'data-fk': fk + '-vsend' }),
        btn('احذفه', 'trash', 'btn-ghost', () => { dropVoice(); paintFoot(); }, { 'data-fk': fk + '-vdrop' })));
      put(form,
        C.photo ? h('div', { class: 'a-tc-pre' }, h('img', { src: C.photo.url, alt: 'الصورة التي سترسلها' }), h('span', { class: 'a-hint', text: 'اكتب معها كلمة إن أحببت.' }), btn('احذف الصورة', 'x', 'btn-ghost', () => { dropPhoto(); paintFoot(); }, { 'data-fk': fk + '-pdrop' })) : null,
        h('label', { for: taId, class: 'sr-only', text: 'رسالتك إلى الفريق' }),
        h('div', { class: 'a-tc-row' }, ta, h('button', { type: 'submit', class: 'btn btn-primary btn-sm', 'data-fk': fk + '-send' }, icon('send'), h('span', { text: 'أرسل' }))),
        h('div', { class: 'a-tc-tools' },
          i.images ? btn('صورة', 'image', 'btn-ghost', () => pick.click(), { 'data-fk': fk + '-pic' }) : null, i.images ? pick : null,
          STICKERS.length ? btn('ملصق', 'star', 'btn-ghost', () => { C.stickers = !C.stickers; paintFoot(); focusFk(fk + '-stk'); }, { 'data-fk': fk + '-stk', 'aria-expanded': String(C.stickers) }) : null,
          i.voice && voiceType() ? btn('صوت', 'mic', 'btn-ghost', startRec, { 'data-fk': fk + '-mic' }) : null),
        C.stickers ? h('ul', { class: 'a-stk-grid', 'aria-label': 'الملصقات' }, STICKERS.map(s => h('li', {}, h('button', { type: 'button', class: 'a-stk', 'data-fk': `${fk}-s-${s.k}`,
          onclick: () => once(async () => { if (await post({ kind: 'sticker', sticker: s.k })) C.stickers = false; }) }, stickerArt(s), h('b', { text: s.t }))))) : null);
      put(foot, form, h('small', { class: 'a-hint', text: 'لا ترسل أرقام هواتف، ولا صورة أحد إلا بإذنه. القائد وأولياء الأمور والإدارة يرون هذه الغرفة.' }));
    }

    /* ---- the card */
    function halt() {
      if (C.stop) { C.stop(); C.stop = null; }
      stopRec(false); dropVoice(); dropPhoto();
      if (S.stopTeam === halt) S.stopTeam = null;
    }
    function openRoom(on) {
      if (on && S.stopTeam) S.stopTeam();
      if (!on) halt();
      C.open = on;
      if (on) { C.unread = 0; S.stopTeam = () => { S.stopTeam = null; C.open = false; halt(); paint(); }; }
      else S.stopTeam = null;
      paint();
      if (on) { C.stop = YB.poll(() => load(), TC_MS); listEl.focus({ preventScroll: true }); } else focusFk(fk + '-open');
    }
    function paint() {
      put(head, h('h3', { id: fk + '-h' }, icon('message'), h('span', { text: `غرفة ${title}` })),
        C.unread && !C.open ? chip(`${C.unread} ${C.unread === 1 ? 'رسالة جديدة' : 'رسائل جديدة'}`, 'ok') : null,
        btn(C.open ? 'أغلق الغرفة' : 'افتح الغرفة', C.open ? 'x' : 'arrow-left', C.open ? 'btn-ghost' : 'btn-primary', () => openRoom(!C.open), { 'data-fk': fk + '-open', 'aria-expanded': String(C.open) }));
      put(el, head, C.open ? null : h('p', { class: 'a-lead', text: o.lead || 'مكان الفريق للكلام والصور والملصقات والرسائل الصوتية.' }), ...(C.open ? [olderBox, listEl, msgEl, foot] : []));
      if (C.open) paintFoot();
    }
    el.hidden = true;
    return { el, team, open: () => openRoom(true), close: halt, start: async () => {
      const r = await YB.rpc('yb_team_chat_unread', { team_id: team });
      if (!r.ok) return;   // the rooms are not on the server yet: no card, no menu entry
      C.unread = Number(r.data) || 0;
      paint(); el.hidden = false;
    } };
  }
  const chatGroup = rooms => ({ key: 'tchat', label: 'غرفة الفريق', icon: 'message', one: true, nodes: rooms.map(r => r.el) });

  // the admin: the switches, every team's room, the cleaning
  function teamRoomsDesk() {
    const D = { data: null, room: null, id: null };
    const el = h('section', { class: 'a-card a-tcd', 'data-tchat-desk': '', hidden: true, 'aria-labelledby': 'tcd-h' });
    const holder = h('div', { class: 'a-tcd-room' });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const fail = r => { if (sessionLost(r)) return; msg.textContent = errMsg(r, TC_ERR); msg.hidden = false; };
    async function load(p) {
      const r = await YB.rpc('yb_team_chat_desk', p ? { p } : {});
      if (!r.ok) { if (D.data) fail(r); return false; }
      msg.hidden = true; D.data = r.data; return true;
    }
    async function openRoom(x) {
      if (D.room) D.room.close();
      D.id = x.team_id;
      D.room = teamChat({ teamId: x.team_id, teamName: x.team, fk: 'atc' });
      put(holder, D.room.el);
      paint();
      await D.room.start(); D.room.open();
      holder.scrollIntoView({ block: 'nearest' });
    }
    function sw(key, label, hint) {
      const id = uid('f'), cb = h('input', { type: 'checkbox', id, checked: !!D.data[key], 'data-fk': 'tcd-' + key });
      cb.addEventListener('change', async () => { cb.disabled = true; if (await load({ [key]: cb.checked })) say('حُفظ.'); paint(); const f = el.querySelector(`[data-fk="tcd-${key}"]`); if (f) f.focus({ preventScroll: true }); });
      return h('label', { class: 'a-tcd-sw', for: id }, cb, h('span', {}, h('b', { text: label }), h('small', { class: 'a-hint', text: hint })));
    }
    function paint() {
      const d = D.data, rooms = (d.rooms || []).slice().sort((a, b) => (b.reports - a.reports) || String(b.last_at || '').localeCompare(String(a.last_at || '')));
      put(el, h('h3', { id: 'tcd-h' }, icon('message'), h('span', { text: 'غرف الفرق' })),
        h('p', { class: 'a-lead', text: 'غرفة لكل فريق: القائد والأعضاء يكتبون، وأولياء الأمور يقرؤون، وأنت ترى كل شيء. لا محادثات خاصة بين شخصين.' }), msg,
        h('div', { class: 'a-tcd-sws' }, sw('open', 'الكتابة مفتوحة', 'أغلقها فيبقى الكلام السابق للقراءة.'), sw('images', 'الصور', 'إرسال الصور في الغرف.'), sw('voice', 'الرسائل الصوتية', 'حتى دقيقة لكل رسالة.')),
        rooms.length ? h('ul', { class: 'a-tcd-l' }, rooms.map(x => h('li', { 'data-room': x.team_id }, h('div', {}, h('b', { text: x.team }), h('small', { class: 'a-hint', text: x.messages ? `${x.messages} رسالة · آخرها ${hm(x.last_at)}` : 'لا رسائل بعد' })),
          x.reports ? chip(`${x.reports} بلاغ`, 'bad') : null, btn(D.id === x.team_id ? 'مفتوحة أدناه' : 'افتح', 'eye', 'btn-ghost', () => openRoom(x), { 'data-fk': 'tcd-o-' + x.team_id })))) : h('p', { class: 'a-empty', text: 'لا فرق بعد.' }),
        holder,
        h('div', { class: 'a-actions' }, armed(btn('احذف ما مضى عليه 180 يومًا', 'trash', 'btn-ghost', null, { 'data-fk': 'tcd-purge' }), 'اضغط مرة أخرى للحذف', async () => {
          const f = await YB.rpc('yb_team_chat_old_files', {});
          if (!f.ok) return fail(f);
          const paths = Array.isArray(f.data) ? f.data : [];
          for (let i = 0; i < paths.length; i += 100) { const x = await YB.removeFiles(TC_BUCKET, paths.slice(i, i + 100)); if (!x.ok) return fail(x); }
          const r = await YB.rpc('yb_team_chat_purge', {});
          if (!r.ok) return fail(r);
          await load(); paint();
          say(`حُذفت ${Number(r.data) || 0} رسالة و${paths.length} ملفًا.`);
        })));
    }
    return { el, start: async () => { if (await load()) { paint(); el.hidden = false; } } };
  }

  /* ------------------------------------------------------------------ PROJECTS AND INITIATIVES (migration 0008) */
  // f-apply: each team applies the values of the surah in the family, the neighbourhood or the school, and documents it.
  // The leader sends a short card (c-card cd1 / cd5) with up to 6 photos; the projects officer accepts it, returns it with a note,
  // or does not accept it. Photos sit in a PRIVATE bucket and are shown through short signed links to the team and the
  // projects staff only. Every photo is drawn again on a canvas before upload: smaller, JPEG, without its EXIF block
  // (no camera location, no device name).
  const SUB_BUCKET = 'yanabee-submissions', SUB_MAX = 12, PHOTO_MAX = 6, PHOTO_EDGE = 1600;
  const SUB_ST = { submitted: 'بانتظار المراجعة', returned: 'مطلوب تعديل', accepted: 'مقبول', rejected: 'غير مقبول' };
  const SUB_TONE = { submitted: 'brand', returned: 'sun', accepted: 'ok', rejected: 'bad' };
  const SUB_KIND = { project: 'مشروع', activity: 'مبادرة أو نشاط' };
  const SUB_PLACE = { family: 'الأسرة', neighborhood: 'السكن والحي', school: 'المدرسة أو الجامعة' };
  const SUB_COLS = 'id,team_id,kind,title,value_text,place,done_on,summary,results,members_n,beneficiaries,photos,status,review_note,created_at,updated_at,featured';
  function newId() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* not a secure page: build one below */ }
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const x = Array.from(b, v => v.toString(16).padStart(2, '0')).join('');
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  }
  const isoDay = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const dayText = s => (s ? fmtDate(String(s).slice(0, 10) + 'T12:00:00') : '');

  async function shrinkPhoto(file, edge) {
    if (!file || !/^image\//.test(file.type || '')) throw { error: 'bad_file_type' };
    let src = null, w = 0, ht = 0, url = '';
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = src.width; ht = src.height; } catch (e) {
      url = URL.createObjectURL(file);
      src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; }).catch(() => null);
      if (src) { w = src.naturalWidth; ht = src.naturalHeight; }
    }
    if (!src || !w || !ht) { if (url) URL.revokeObjectURL(url); throw { error: 'bad_file_type' }; }
    const k = Math.min(1, (edge || PHOTO_EDGE) / Math.max(w, ht));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(ht * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, 0, 0, c.width, c.height);
    if (src.close) src.close();
    if (url) URL.revokeObjectURL(url);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
    if (!blob) throw { error: 'bad_file_type' };
    if (blob.size > 5 * 1024 * 1024) throw { error: 'file_too_large' };
    return blob;
  }

  // signed links live 15 minutes; they are asked again a little before that
  const PHOTO_URL = new Map();
  async function photoUrls(paths, bucket) {
    const b = bucket || SUB_BUCKET, now = Date.now(), out = {}, miss = [];
    paths.forEach(p => { const c = PHOTO_URL.get(b + ':' + p); if (c && c.until > now) out[p] = c.url; else miss.push(p); });
    if (miss.length && YB.signedUrls) {
      const r = await YB.signedUrls(b, miss, 900);
      if (r.ok && r.data) Object.keys(r.data).forEach(p => { PHOTO_URL.set(b + ':' + p, { url: r.data[p], until: now + 780000 }); out[p] = r.data[p]; });
    }
    return out;
  }
  // items: [{ path } | { url }]; onRemove(i) draws a remove button on each
  function photoStrip(items, onRemove, title, bucket) {
    const ul = h('ul', { class: 'a-photos', 'aria-label': title ? `صور «${title}»` : 'صور التوثيق' });
    items.forEach((it, i) => {
      const li = h('li', { class: 'a-photo' });
      if (it.url) li.append(h('img', { src: it.url, alt: `صورة ${i + 1} (لم تُرفع بعد)` }));
      else { li.dataset.path = it.path; li.append(h('span', { class: 'a-photo-ph', 'aria-hidden': 'true' }, icon('image'))); }
      if (onRemove) li.append(h('button', { type: 'button', class: 'a-photo-x', 'aria-label': `احذف الصورة ${i + 1}`, 'data-fk': 'sphx-' + i, onclick: () => onRemove(i) }, icon('x')));
      ul.append(li);
    });
    fillPhotos(ul, title, bucket);
    return ul;
  }
  async function fillPhotos(ul, title, bucket) {
    const lis = Array.from(ul.querySelectorAll('li[data-path]'));
    if (!lis.length) return;
    const urls = await photoUrls(lis.map(li => li.dataset.path), bucket);
    lis.forEach((li, i) => {
      const u = urls[li.dataset.path];
      const ph = li.querySelector('.a-photo-ph');
      if (!u || !ph) return;
      ph.replaceWith(h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `افتح الصورة ${i + 1}${title ? ` من «${title}»` : ''} بحجمها الكامل` },
        h('img', { src: u, alt: '', loading: 'lazy', decoding: 'async' })));
    });
  }
  function subItem(x, o) {
    o = o || {};
    const meta = [SUB_PLACE[x.place] || '', dayText(x.done_on), x.members_n !== null && x.members_n !== undefined ? `شارك ${x.members_n} من الأعضاء` : '',
      x.beneficiaries !== null && x.beneficiaries !== undefined ? `المستفيدون: ${x.beneficiaries}` : ''].filter(Boolean).join(' · ');
    return h('article', { class: 'a-pj', 'data-sub': x.id },
      h('div', { class: 'a-pj-top' }, h('div', {}, h('h4', { text: x.title }), h('small', { class: 'a-hint', text: [o.teamName, SUB_KIND[x.kind] || x.kind].filter(Boolean).join(' · ') })),
        h('div', { class: 'a-pj-chips' }, chip(SUB_ST[x.status] || x.status, SUB_TONE[x.status]),
          x.featured && x.status === 'accepted' ? h('span', { 'data-featured': '' }, chip('معروض في الصفحة الرئيسية', 'ok')) : null)),
      x.value_text ? h('p', { class: 'a-pj-txt' }, h('b', { text: 'القيمة المستهدفة: ' }), x.value_text) : null,
      meta ? h('p', { class: 'a-hint', text: meta }) : null,
      h('p', { class: 'a-pj-txt', text: x.summary }),
      x.results ? h('p', { class: 'a-pj-txt' }, h('b', { text: 'النتائج والدروس: ' }), x.results) : null,
      (x.photos || []).length ? photoStrip(x.photos.map(path => ({ path })), null, x.title) : null,
      x.review_note && x.status !== 'submitted' ? h('p', { class: 'a-pj-note', role: 'note' }, icon('alert'), h('span', { text: `ملاحظة المراجعة: ${x.review_note}` })) : null,
      o.actions && o.actions.length ? h('div', { class: 'a-actions' }, o.actions) : null,
      o.after || null);
  }
  function selectField(label, name, opts, value) {
    const id = uid('f');
    const s = h('select', { id, name, class: 'a-select' }, Object.keys(opts).map(k => h('option', { value: k, selected: k === value, text: opts[k] })));
    const wrap = h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: label }), s);
    wrap.input = s;
    return wrap;
  }
  function areaField(label, name, value, max, required, hint) {
    const id = uid('f'), hid = hint ? uid('h') : '';
    const ta = h('textarea', { id, name, class: 'a-note-in', rows: 4, maxlength: max, required: !!required, 'aria-describedby': hid || null });
    ta.value = value || '';
    const wrap = h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l' }, label, required ? h('i', { class: 'req', 'aria-hidden': 'true', text: '*' }) : null),
      ta, hint ? h('small', { id: hid, class: 'a-hint', text: hint }) : null);
    wrap.input = ta;
    return wrap;
  }

  // the team leader: send, fix and withdraw; team = { id, name, status }
  function leaderSubs(team, fk) {
    const T = { rows: [], editing: null, err: '' };
    const el = h('section', { class: 'a-card a-pjs', 'aria-labelledby': fk + '-h', 'data-subs': '' });
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    const head = () => [h('h3', { id: fk + '-h' }, icon('image'), h('span', { text: 'المشاريع والمبادرات' })), W.applyLine ? h('p', { class: 'a-lead', text: W.applyLine }) : null];
    async function load() {
      const r = await read('yb_submissions', { select: SUB_COLS, filter: { team_id: 'eq.' + team.id }, order: 'created_at.desc' });
      T.rows = r.ok && Array.isArray(r.data) ? r.data : [];
      T.err = r.ok ? '' : YB.errorText(r.error);
      if (!r.ok) sessionLost(r.error);
    }
    async function refresh(msg, focus) { await load(); paint(); if (msg) say(msg); if (focus) focusFk(focus); }
    function paint() {
      if (team.status !== 'approved') {
        put(el, ...head(), h('p', { class: 'a-empty', text: 'يُفتح توثيق المشاريع والمبادرات بعد اعتماد الفريق.' }));
        return;
      }
      const kids = head();
      if (T.err) kids.push(h('p', { class: 'a-live-msg', role: 'alert', text: T.err }));
      if (T.editing) kids.push(subForm(T.editing));
      else if (T.rows.length < SUB_MAX) kids.push(h('div', { class: 'a-actions' }, btn('أضف مشروعًا أو مبادرة', 'image', 'btn-primary', () => {
        T.editing = { id: newId(), isNew: true, photos: [], adds: [] }; paint(); focusFk('stitle');
      }, { 'data-fk': fk + '-add' })));
      else kids.push(h('p', { class: 'a-hint', text: 'بلغ الفريق الحد الأقصى: 12 مشروعًا ومبادرة.' }));
      kids.push(T.rows.length ? h('div', { class: 'a-list' }, T.rows.map(x => subItem(x, { actions: T.editing ? [] : actions(x) })))
        : h('p', { class: 'a-empty', text: 'لم يرسل الفريق مشروعًا أو مبادرة بعد. وثّقوا كل عمل بعد تنفيذه: ماذا فعلتم، وأين، ومن استفاد، وما الذي تعلّمتموه.' }));
      put(el, ...kids);
    }
    function actions(x) {
      if (x.status !== 'submitted' && x.status !== 'returned') return [];
      const del = armed(btn('اسحبه', 'trash', 'btn-ghost', null, { 'data-fk': 'sdel-' + x.id }), 'اضغط مرة أخرى للسحب', async () => {
        const r = await YB.rpc('yb_delete_submission', { id: x.id });
        if (!r.ok) { if (sessionLost(r)) return; say(errMsg(r)); return; }
        if ((x.photos || []).length) await YB.removeFiles(SUB_BUCKET, x.photos);
        await refresh('سُحب العمل وحُذفت صوره.', fk + '-add');
      });
      return [btn(x.status === 'returned' ? 'عدّله وأرسله من جديد' : 'عدّله', 'file-text', 'btn-ghost', () => {
        T.editing = Object.assign({}, x, { photos: (x.photos || []).slice(), adds: [] }); paint(); focusFk('stitle');
      }, { 'data-fk': 'sed-' + x.id }), del];
    }
    function subForm(ed) {
      const orig = ((T.rows.find(x => x.id === ed.id) || {}).photos || []).slice();
      const kind = selectField('نوع العمل', 'kind', SUB_KIND, ed.kind || 'project');
      const title = field({ label: 'عنوان العمل', name: 'stitle', required: true, max: 120, value: ed.title || '', hint: 'مثل: سقيا عمّال الحي، أو درس أسبوعي في المسجد.' });
      title.input.dataset.fk = 'stitle';
      const value = field({ label: 'القيمة المستهدفة من سورة الصف', name: 'svalue', max: 120, value: ed.value_text || '', hint: 'مثل: الصدق، التعاون، الوفاء بالعهد.' });
      const place = selectField('مكان التطبيق', 'place', SUB_PLACE, ed.place || 'neighborhood');
      const date = field({ label: 'تاريخ التنفيذ', name: 'sdate', type: 'date', value: ed.done_on ? String(ed.done_on).slice(0, 10) : '' });
      date.input.min = '2026-11-01'; date.input.max = isoDay(new Date());
      const summary = areaField('ماذا فعلتم؟', 'ssum', ed.summary, 2000, true, 'الفكرة والخطوات ومن شارك. لا تكتبوا أسماء الأطفال.');
      const results = areaField(W.lessons || 'النتائج والدروس المستفادة', 'sres', ed.results, 2000, false);
      const mem = field({ label: 'عدد أعضاء الفريق المشاركين', name: 'smem', type: 'number', nmin: 0, nmax: 7, mode: 'numeric', value: ed.members_n ?? '' });
      const ben = field({ label: 'عدد المستفيدين (تقريبًا)', name: 'sben', type: 'number', nmin: 0, nmax: 100000, mode: 'numeric', value: ed.beneficiaries ?? '' });
      const pickId = uid('f');
      const pick = h('input', { type: 'file', id: pickId, accept: 'image/jpeg,image/png,image/webp,image/*', multiple: true, class: 'a-file', 'data-fk': 'sfile' });
      const strip = h('div', { class: 'a-photos-w' });
      const count = h('small', { class: 'a-hint', 'aria-live': 'polite' });
      const ok = h('input', { type: 'checkbox', id: uid('f'), name: 'sok' });
      const okRow = h('label', { class: 'a-check', for: ok.id }, ok, h('span', { text: 'أؤكد أن الصور لا تُظهر وجوه الأطفال، أو أن ظهورهم فيها بموافقة أولياء أمورهم.' }));
      const progress = h('p', { class: 'a-hint', 'aria-live': 'polite' });
      const n = () => ed.photos.length + ed.adds.length;
      function paintStrip() {
        const items = ed.photos.map(path => ({ path })).concat(ed.adds.map(a => ({ url: a.url })));
        put(strip, items.length ? photoStrip(items, i => {
          if (i < ed.photos.length) ed.photos.splice(i, 1);
          else { const a = ed.adds.splice(i - ed.photos.length, 1)[0]; if (a && a.url) URL.revokeObjectURL(a.url); }
          paintStrip(); say('حُذفت الصورة من القائمة.'); pick.focus();
        }) : h('p', { class: 'a-hint', text: 'لم تُضف صور بعد.' }));
        count.textContent = `${n()} من ${PHOTO_MAX} صور`;
        pick.disabled = n() >= PHOTO_MAX;
        okRow.hidden = !n();
      }
      pick.addEventListener('change', () => {
        const files = Array.from(pick.files || []);
        const room = PHOTO_MAX - n();
        files.slice(0, room).forEach(f => ed.adds.push({ file: f, url: URL.createObjectURL(f) }));
        if (files.length > room) say(`أُضيفت ${room} فقط؛ ست صور على الأكثر.`);
        pick.value = '';
        paintStrip();
      });
      const cancel = btn('إلغاء', 'x', 'btn-ghost', async () => {
        const orphan = ed.adds.filter(a => a.path).map(a => a.path);
        ed.adds.forEach(a => { if (a.url) URL.revokeObjectURL(a.url); });
        if (orphan.length) await YB.removeFiles(SUB_BUCKET, orphan);
        T.editing = null; paint(); focusFk(fk + '-add');
      }, { 'data-fk': 'scancel' });
      const form = h('form', { class: 'a-form a-pj-form', 'aria-label': ed.isNew ? 'مشروع أو مبادرة جديدة' : 'تعديل المشروع أو المبادرة' },
        h('div', { class: 'a-grid2' }, kind, place), title, value, h('div', { class: 'a-grid2' }, date, mem), ben, summary, results,
        h('div', { class: 'a-f' }, h('label', { for: pickId, class: 'a-l', text: 'صور التوثيق (حتى 6 صور)' }), pick, count,
          h('small', { class: 'a-hint', text: 'تُصغَّر كل صورة على جهازك قبل رفعها، ويُحذف منها موقع التصوير. لا يراها إلا فريقكم ومسؤول المشاريع.' })),
        strip, W.photoWarn ? h('p', { class: 'a-pj-note', role: 'note' }, icon('shield'), h('span', { text: W.photoWarn })) : null, okRow, progress,
        h('div', { class: 'a-actions' }, submitBtn(ed.status === 'returned' ? 'أرسله من جديد' : 'أرسل للمراجعة', 'send'), cancel));
      paintStrip();
      bind(form, async () => {
        const tv = nameKey(title.input.value), sv = String(summary.input.value || '').trim();
        if (tv.length < 3) return showErr(form, 'اكتب عنوانًا للعمل (3 أحرف على الأقل).', title.input);
        if (sv.length < 10) return showErr(form, 'صف ما فعلتم في سطر أو سطرين على الأقل.', summary.input);
        const mv = mem.input.value === '' ? null : num(mem.input.value), bv = ben.input.value === '' ? null : num(ben.input.value);
        if (mv !== null && (mv < 0 || mv > 7)) return showErr(form, 'عدد الأعضاء المشاركين من 0 إلى 7.', mem.input);
        if (bv !== null && (bv < 0 || bv > 100000)) return showErr(form, 'عدد المستفيدين غير صالح.', ben.input);
        const dv = date.input.value;
        if (dv && (dv < '2026-11-01' || dv > isoDay(new Date()))) return showErr(form, YB.errorText('bad_date'), date.input);
        if (n() && !ok.checked) return showErr(form, 'أكّد شرط الصور قبل الإرسال، أو احذف الصور.', ok);
        showErr(form, '');
        const todo = ed.adds.filter(a => !a.path);
        for (let i = 0; i < todo.length; i++) {
          progress.textContent = `جارٍ رفع الصورة ${i + 1} من ${todo.length}…`;
          let blob;
          try { blob = await shrinkPhoto(todo[i].file); } catch (e) { progress.textContent = ''; return showErr(form, YB.errorText(e), pick); }
          const path = `${team.id}/${ed.id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
          const u = await YB.upload(SUB_BUCKET, path, blob, 'image/jpeg');
          if (!u.ok) { progress.textContent = ''; if (sessionLost(u)) return; return showErr(form, errMsg(u), pick); }
          todo[i].path = path;
        }
        progress.textContent = '';
        const photos = ed.photos.concat(ed.adds.map(a => a.path));
        const r = await YB.rpc('yb_save_submission', { id: ed.id, team_id: team.id, p: {
          kind: kind.input.value, title: tv, value_text: nameKey(value.input.value), place: place.input.value, done_on: dv || null,
          summary: sv, results: String(results.input.value || '').trim(), members_n: mv, beneficiaries: bv, photos } });
        if (!r.ok) { if (sessionLost(r)) return; return showErr(form, errMsg(r), title.input); }
        const dropped = orig.filter(p => !photos.includes(p));
        if (dropped.length) await YB.removeFiles(SUB_BUCKET, dropped);
        ed.adds.forEach(a => { if (a.url) URL.revokeObjectURL(a.url); });
        T.editing = null;
        await refresh('أُرسل العمل إلى مسؤول المشاريع للمراجعة.', fk + '-add');
      });
      return form;
    }
    return { el, start: async () => { put(el, ...head(), skeleton()); if (team.status === 'approved') await load(); paint(); } };
  }

  // a member or a parent: the team's work, read only (only the team's own people can read it)
  function teamSubsView(teamId, teamName) {
    const el = h('section', { class: 'a-card a-pjs', hidden: true, 'data-subs-view': '' });
    (async () => {
      const r = await read('yb_submissions', { select: SUB_COLS, filter: { team_id: 'eq.' + teamId }, order: 'created_at.desc' });
      const rows = r.ok && Array.isArray(r.data) ? r.data : [];
      if (!rows.length) return;
      const acc = rows.filter(x => x.status === 'accepted').length;
      const tn = /^فريق\s/.test(teamName || '') ? teamName : 'فريق ' + (teamName || '');
      put(el, h('h3', {}, icon('image'), h('span', { text: `مشاريع ${tn} ومبادراته` })),
        h('p', { class: 'a-lead', text: `${rows.length} من الأعمال الموثقة${acc ? `، قُبل منها ${acc}` : ''}. يرسلها قائد الفريق، ولا يراها إلا الفريق ومسؤول المشاريع.` }),
        h('div', { class: 'a-list' }, rows.map(x => subItem(x))));
      el.hidden = false;
    })();
    return el;
  }

  // the projects officer and the admin: the review desk
  function projectsDesk(admin, fk) {
    const R = { rows: [], err: '', filter: 'submitted' };
    const el = h('section', { class: 'a-card a-pjs', 'data-projects': '', 'aria-labelledby': fk + '-h' });
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    async function load() {
      const r = await YB.rpc('yb_submissions_queue', {});
      R.rows = r.ok && Array.isArray(r.data) ? r.data : [];
      R.err = r.ok ? '' : errMsg(r);
      if (!r.ok) sessionLost(r);
    }
    async function refresh(msg, focus) { await load(); paint(); if (msg) say(msg); if (focus) focusFk(focus); }
    function review(x) {
      if (x.status !== 'submitted' && !admin) return null;
      const id = uid('f');
      const note = h('textarea', { id, class: 'a-note-in', rows: 2, maxlength: 500, 'data-fk': 'snote-' + x.id, placeholder: 'مثل: أضيفوا صورة للعمل نفسه، أو وضّحوا عدد المستفيدين.' });
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const go = async (decision, done) => {
        const nv = String(note.value || '').trim();
        if (decision === 'return' && !nv) { msg.textContent = 'اكتب ملاحظة توضّح للفريق المطلوب تعديله.'; msg.hidden = false; note.focus(); return; }
        const r = await YB.rpc('yb_review_submission', nv ? { id: x.id, decision, note: nv } : { id: x.id, decision });
        if (!r.ok) { if (sessionLost(r)) return; msg.textContent = errMsg(r); msg.hidden = false; return; }
        await refresh(done, fk + '-refresh');
      };
      const rej = armed(btn('لا يُقبل', 'x', 'btn-ghost', null, { 'data-fk': 'srej-' + x.id }), 'اضغط مرة أخرى للتأكيد', () => go('reject', `لم يُقبل عمل ${x.team_name}، وأُبلغ الفريق.`));
      return h('div', { class: 'a-pj-review' }, h('label', { for: id, class: 'a-l', text: 'ملاحظة للفريق (مطلوبة عند الإعادة)' }), note, msg,
        h('div', { class: 'a-actions' },
          btn('اقبله', 'check', 'btn-primary', () => go('accept', `قُبل عمل ${x.team_name}، وأُبلغ الفريق.`), { 'data-fk': 'sacc-' + x.id }),
          btn('أعده للتعديل', 'repeat', 'btn-ghost', () => go('return', `أُعيد عمل ${x.team_name} للتعديل مع ملاحظتك.`), { 'data-fk': 'sret-' + x.id }), rej));
    }
    // the admin picks accepted work for the home page (after checking the parents' consent for its photos)
    function feature(x) {
      if (!admin || x.status !== 'accepted') return null;
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const go = async show => {
        const r = await YB.rpc('yb_feature_submission', { id: x.id, show });
        if (!r.ok) { if (sessionLost(r)) return; msg.textContent = errMsg(r); msg.hidden = false; return; }
        await refresh(show ? `صار عمل ${x.team_name} معروضًا في الصفحة الرئيسية، وأُبلغ الفريق.` : `أُخفي عمل ${x.team_name} من الصفحة الرئيسية.`, 'sfeat-' + x.id);
      };
      const b = x.featured
        ? btn('أخفِه من الصفحة الرئيسية', 'eye', 'btn-ghost', () => go(false), { 'data-fk': 'sfeat-' + x.id })
        : armed(btn('اعرضه في الصفحة الرئيسية', 'eye', 'btn-ghost', null, { 'data-fk': 'sfeat-' + x.id }),
          'اضغط مرة أخرى للعرض', () => go(true));
      return h('div', { class: 'a-pj-feature' },
        h('p', { class: 'a-hint', text: (x.featured ? 'يراه زوار الموقع الآن (اسم الفريق والعمل فقط، بلا أسماء الأعضاء).' : 'يبقى خاصًا حتى تختار عرضه.')
          + ' تظهر صوره للزوار فقط بعد موافقة أولياء أمور كل القاصرين في الفريق على التصوير («أدوات الإدارة» ← «الخصوصية»).' }), msg, b);
    }
    function paint() {
      const waiting = R.rows.filter(x => x.status === 'submitted').length;
      const accepted = R.rows.filter(x => x.status === 'accepted');
      const shown = R.filter === 'all' ? R.rows : R.rows.filter(x => x.status === 'submitted');
      const tab = (k, label) => h('button', { type: 'button', class: 'btn btn-sm ' + (R.filter === k ? 'btn-primary' : 'btn-ghost'), 'aria-pressed': String(R.filter === k), 'data-fk': fk + '-f-' + k,
        onclick: () => { R.filter = k; paint(); focusFk(fk + '-f-' + k); } }, h('span', { text: label }));
      const teams = new Set(accepted.map(x => x.team_id)).size;
      put(el, h('h3', { id: fk + '-h' }, icon('image'), h('span', { text: 'مراجعة المشاريع والمبادرات' })),
        h('p', { class: 'a-lead', text: waiting ? `${waiting} من الأعمال بانتظار مراجعتك.` : 'لا أعمال بانتظار المراجعة الآن.' }),
        R.rows.length ? h('p', { class: 'a-hint', text: `كل الأعمال: ${R.rows.length} · المقبولة: ${accepted.length}${teams ? ` من ${teams} ${teams === 1 ? 'فريق' : 'فرق'}` : ''}` }) : null,
        R.err ? h('p', { class: 'a-live-msg', role: 'alert', text: R.err }) : null,
        h('div', { class: 'a-actions', role: 'group', 'aria-label': 'عرض' }, tab('submitted', `بانتظار المراجعة (${waiting})`), tab('all', 'كل الأعمال'),
          btn('تحديث', 'repeat', 'btn-ghost', () => refresh('تم التحديث.', fk + '-refresh'), { 'data-fk': fk + '-refresh' })),
        shown.length ? h('div', { class: 'a-list' }, shown.map(x => subItem(x, { teamName: x.team_name, after: [review(x), feature(x)].filter(Boolean) })))
          : h('p', { class: 'a-empty', text: R.rows.length ? 'لا شيء هنا. اختر «كل الأعمال» لرؤية ما رُوجع.' : 'لم ترسل الفرق مشاريع أو مبادرات بعد.' }),
        h('p', { class: 'a-hint', text: admin ? 'الصور خاصة: تُفتح بروابط مؤقتة للفريق صاحب العمل ولمسؤولي المشاريع فقط، إلا ما تختار عرضه في الصفحة الرئيسية. لا تعرض صورة فيها قاصر قبل التأكد من موافقة وليّ أمره.'
          : 'الصور خاصة: تُفتح بروابط مؤقتة لك وللفريق صاحب العمل فقط. لا تُنشر صورة فيها قاصر قبل التأكد من موافقة وليّ أمره. العرض في الصفحة الرئيسية يقرره المشرف العام.' }));
    }
    return { el, start: async () => { put(el, skeleton()); await load(); paint(); } };
  }

  /* ------------------------------------------------------------------ JUDGING AND FINAL RESULTS (migration 0010) */
  // c-score: hifz, fahm, tatbiq (c-rubric: roles, execution, documentation), football, chess = 100. Judges are parents or
  // the admin, chosen by the admin; they give points and write WHY for every score. Nothing is public until the admin
  // publishes; then the team's people read their breakdown with the reasons (never the judges' names). The server holds
  // every cap and rule; the numbers here only label the inputs.
  const RUB = Array.isArray(W.rubric) ? W.rubric : [];
  const capIn = (word, dflt) => { const m = String(W.scoreLine || '').match(new RegExp(word + '\\s+(\\d+)')); return m ? Number(m[1]) : dflt; };
  const AXIS = { hifz: 'الحفظ', fahm: 'الفهم', tatbiq: 'التطبيق', football: 'كرة القدم', chess: 'الشطرنج' };
  const AXIS_CAP = { hifz: capIn('الحفظ', 10), fahm: capIn('الفهم', 15), tatbiq: capIn('التطبيق', 45), football: capIn('كرة القدم', 20), chess: capIn('الشطرنج', 10) };
  const rubAt = (i, label, cap) => ({ label: (RUB[i] && RUB[i][0]) || label, cap: (RUB[i] && Number(RUB[i][1])) || cap });
  const CRIT = [
    { k: 'hifz', axis: 'hifz', label: 'الحفظ والتسميع', cap: AXIS_CAP.hifz },
    { k: 'fahm', axis: 'fahm', label: 'الفهم والتفسير', cap: AXIS_CAP.fahm },
    Object.assign({ k: 'roles', axis: 'tatbiq' }, rubAt(0, 'مشاركة أعضاء الفريق وتوزيع الأدوار', 10)),
    Object.assign({ k: 'execution', axis: 'tatbiq' }, rubAt(1, 'التنفيذ الفعلي للمشروع', 30)),
    Object.assign({ k: 'documentation', axis: 'tatbiq' }, rubAt(2, 'توثيق النتائج والأثر', 5))];
  const critOf = k => CRIT.find(c => c.k === k) || { k, label: AXIS[k] || k, cap: AXIS_CAP[k] };
  const fmtPts = v => (v === null || v === undefined || v === '' ? '—' : String(Math.round(Number(v) * 100) / 100));
  const teamWord = n => (/^فريق\s/.test(String(n || '')) ? String(n) : `فريق ${n || ''}`);
  const AXIS_ORDER = ['hifz', 'fahm', 'tatbiq', 'football', 'chess'];

  // a judge (a parent or the admin): every approved team, the criteria of their axes, points + the reason
  function judgeDesk(fk) {
    const J = { data: null, open: {} };
    const el = h('section', { class: 'a-card a-judge', hidden: true, 'data-judge': '', 'aria-labelledby': fk + '-h' });
    async function load() {
      const r = await YB.rpc('yb_my_judging', {});
      J.data = r.ok && r.data && typeof r.data === 'object' ? r.data : null;
      if (!r.ok) sessionLost(r);
      if (J.oath === undefined && J.data && Array.isArray(J.data.axes) && J.data.axes.length) {   // migration 0020; on an older backend there is no oath to give
        const o = await YB.rpc('yb_judge_oath_mine', {});
        J.oath = o.ok && o.data ? (o.data.sworn_at || null) : false;
      }
    }
    function oathCard() {
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      put(el, h('h3', { id: fk + '-h' }, icon('scale'), h('span', { text: 'قسم الحكم' })),
        h('p', { class: 'a-lead', text: 'قبل أن تكتب أول درجة، اقرأ القسم وأدِّه مرة واحدة. يُحفظ في حسابك أنك أدّيته ومتى، وتراه إدارة المسابقة بجانب اسمك.' }),
        h('blockquote', { class: 'a-oath', 'data-oath': '' }, h('p', { text: OATH })),
        h('ul', { class: 'a-apl-r' }, OATH_MEANS.map(x => h('li', { text: x }))), msg,
        h('div', { class: 'a-actions' }, btn('أُقسم على ذلك', 'scale', 'btn-primary', e => {
          const b = e.currentTarget; b.disabled = true;
          YB.rpc('yb_judge_oath_take', {}).then(x => {
            b.disabled = false;
            if (!x.ok) { if (sessionLost(x)) return; msg.textContent = errMsg(x); msg.hidden = false; say(msg.textContent); return; }
            J.oath = (x.data && x.data.sworn_at) || new Date().toISOString();
            say('أدّيت القسم. وفّقك الله للعدل.');
            paint(fk + '-next');
          });
        }, { 'data-fk': fk + '-oath' })));
      el.hidden = false;
    }
    function critRow(t, c) {
      const s = (t.scores || {})[c.k] || null;
      const lock = !!J.data.published;
      const pid = uid('f'), rid = uid('f');
      const pts = h('input', { id: pid, type: 'number', min: 0, max: c.cap, step: 0.5, inputmode: 'decimal', class: 'a-judge-pts', disabled: lock,
        value: s ? Number(s.points) : '', 'data-fk': `jp-${t.team_id}-${c.k}` });
      const why = h('textarea', { id: rid, class: 'a-note-in', rows: 2, maxlength: 500, disabled: lock, 'data-fk': `jr-${t.team_id}-${c.k}`,
        placeholder: 'لماذا هذه الدرجة؟ مثل: تلاوة صحيحة مع تردد في الآية الرابعة.' });
      why.value = s ? s.reason : '';
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const bad = (txt, f) => { msg.textContent = txt; msg.hidden = false; say(txt); if (f) f.focus(); };
      const save = btn(s ? 'احفظ التعديل' : 'احفظ الدرجة', 'check', 'btn-primary', async () => {
        const v = pts.value === '' ? null : Number(pts.value);
        const rs = String(why.value || '').trim();
        if (v === null || !Number.isFinite(v)) return bad('اكتب الدرجة أولًا.', pts);
        if (v < 0 || v > c.cap) return bad(`الدرجة من 0 إلى ${c.cap}.`, pts);
        if (rs.length < 3) return bad('اكتب سبب الدرجة: يقرؤه الفريق بعد إعلان النتائج.', why);
        const r = await YB.rpc('yb_judge_score', { team_id: t.team_id, criterion: c.k, points: v, reason: rs });
        if (!r.ok) { if (sessionLost(r)) return; return bad(errMsg(r)); }
        say(`حُفظت درجة «${c.label}» ل${teamWord(t.name)}.`);
        await load();
        paint(`jp-${t.team_id}-${c.k}`);
      }, { 'data-fk': `js-${t.team_id}-${c.k}` });
      return h('div', { class: 'a-judge-c' + (s ? ' done' : ''), 'data-crit': c.k },
        h('div', { class: 'a-judge-top' }, h('label', { for: pid, class: 'a-l', text: c.label }), chip(`من ${c.cap}`, 'muted'), s ? chip('مُقيَّم', 'ok') : null),
        h('div', { class: 'a-judge-in' }, pts, h('div', { class: 'a-f' }, h('label', { for: rid, class: 'a-hint', text: 'سبب الدرجة' }), why)),
        msg, lock ? null : h('div', { class: 'a-actions' }, save));
    }
    async function loadSubs(t, box) {
      if (!box || box.dataset.ready) return;
      box.dataset.ready = '1';
      const r = await read('yb_submissions', { select: SUB_COLS, filter: { team_id: 'eq.' + t.team_id, status: 'eq.accepted' }, order: 'created_at.desc' });
      const rows = r.ok && Array.isArray(r.data) ? r.data : [];
      put(box, h('h4', { class: 'a-sub', text: 'مشاريع الفريق ومبادراته المقبولة' }),
        rows.length ? h('div', { class: 'a-list' }, rows.map(x => subItem(x))) : h('p', { class: 'a-hint', text: 'لا مشاريع مقبولة لهذا الفريق بعد.' }));
    }
    function teamBox(t) {
      const mine = J.data.axes || [];
      const crits = CRIT.filter(c => mine.includes(c.axis));
      const done = crits.filter(c => (t.scores || {})[c.k]).length;
      const subsBox = mine.includes('tatbiq') && !t.conflict ? h('div', { class: 'a-judge-subs', 'data-jsubs': t.team_id }) : null;
      const d = h('details', { class: 'a-judge-t', open: !!J.open[t.team_id], 'data-jteam': t.team_id });
      d.addEventListener('toggle', () => { J.open[t.team_id] = d.open; if (d.open && subsBox) loadSubs(t, subsBox); });
      d.append(h('summary', { 'data-fk': 'jt-' + t.team_id }, h('b', { text: t.name }),
        t.conflict ? chip('لا تحكّمه', 'sun') : chip(`${done} من ${crits.length}`, done === crits.length ? 'ok' : 'brand')));
      if (t.conflict) d.append(h('p', { class: 'a-note', text: 'لديك ابن أو ابنة في هذا الفريق، أو أنت من أعضائه، فلا تحكّمه. يحكّمه حكم آخر.' }));
      else { crits.forEach(c => d.append(critRow(t, c))); if (subsBox) d.append(subsBox); }
      if (d.open && subsBox) loadSubs(t, subsBox);
      return d;
    }
    function paint(focus) {
      if (!J.data || !Array.isArray(J.data.axes) || !J.data.axes.length) { el.hidden = true; return; }
      if (J.oath === null && !J.data.published) return oathCard();
      const crits = CRIT.filter(c => J.data.axes.includes(c.axis)), mineT = (J.data.teams || []).filter(t => !t.conflict);
      const doneN = mineT.reduce((n, t) => n + crits.filter(c => (t.scores || {})[c.k]).length, 0), total = mineT.length * crits.length;
      const nextT = mineT.find(t => crits.some(c => !(t.scores || {})[c.k]));
      put(el, h('h3', { id: fk + '-h' }, icon('scale'), h('span', { text: 'التحكيم' })),
        h('p', { class: 'a-lead', text: `اختارتك الإدارة حكمًا في: ${J.data.axes.map(a => AXIS[a]).join('، ')}. اكتب سبب كل درجة؛ يقرؤه الفريق بعد إعلان النتائج دون اسمك.` }),
        J.data.published ? h('p', { class: 'a-note', text: 'أُعلنت النتائج، فالدرجات مقفلة الآن.' }) : null,
        (J.data.removed || []).length ? h('div', { class: 'a-note a-judge-out', 'data-judge-out': '' }, h('b', { text: 'فرق خرجت من المسابقة' }),
          h('ul', {}, J.data.removed.map(t => h('li', { text: `${t.name}: لا تحكّمه بعد الآن${t.my_scores ? `، ودرجاتك له (${t.my_scores}) لم تعد تُحسب` : ''}. تابع تحكيم بقية الفرق.` })))) : null,
        J.oath ? h('p', { class: 'a-hint', 'data-oath-done': '', text: `أدّيت قسم التحكيم يوم ${shortDay(J.oath)}: العدل والأمانة وقول الحق في كل درجة.` }) : null,
        total ? meter('ما قيّمته حتى الآن', doneN, total, 'judge-progress') : null,
        total && !J.data.published ? (nextT ? h('div', { class: 'a-actions' }, btn(`افتح الفريق التالي: ${nextT.name}`, 'arrow-left', 'btn-ghost', () => { J.open[nextT.team_id] = true; paint('jt-' + nextT.team_id); }, { 'data-fk': fk + '-next' }))
          : h('p', { class: 'a-note', 'data-judge-all': '', text: 'أتممت تقييم كل الفرق. راجع درجاتك وأسبابها قبل أن تعلن الإدارة النتائج.' })) : null,
        (J.data.teams || []).length ? h('div', { class: 'a-list' }, J.data.teams.map(teamBox)) : h('p', { class: 'a-empty', text: 'لا فرق معتمدة للتحكيم بعد.' }));
      el.hidden = false;
      if (focus) { const f = el.querySelector(`[data-fk="${CSS.escape(focus)}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    return { el, start: async () => { await load(); paint(); } };
  }

  // the admin: choose the judges, read every score with its judge and reason, football and chess points, publish
  function judgingAdmin(fk) {
    const G = { judges: [], board: null, err: '' };
    const el = h('div', { class: 'a-judging', 'data-judging-admin': '' });
    const msgEl = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const showMsg = t => { msgEl.textContent = t || ''; msgEl.hidden = !t; if (t) say(t); };
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    async function load() {
      const [a, b, c] = await Promise.all([YB.rpc('yb_judges_list', {}), YB.rpc('yb_results_board', {}), YB.rpc('yb_judge_oaths', {})]);
      G.judges = a.ok && Array.isArray(a.data) ? a.data : [];
      G.oaths = c.ok && Array.isArray(c.data) ? c.data.map(x => x.user_id) : null;   // null on an older backend
      G.board = b.ok && b.data && typeof b.data === 'object' ? b.data : null;
      G.err = !a.ok ? errMsg(a) : !b.ok ? errMsg(b) : '';
      if (!a.ok) sessionLost(a);
    }
    async function refresh(msg, focus) { await load(); paint(); if (msg) say(msg); if (focus) focusFk(focus); }
    const roleWord = r => (r === 'admin' ? 'الإدارة' : 'ولي أمر');
    function axisBoxes(sel, who) {
      return h('div', { class: 'a-axes', role: 'group', 'aria-label': `محاور ${who}` }, ['hifz', 'fahm', 'tatbiq'].map(a => {
        const id = uid('f');
        return h('label', { class: 'a-check', for: id }, h('input', { type: 'checkbox', id, value: a, checked: sel.includes(a) }), h('span', { text: AXIS[a] }));
      }));
    }
    const picked = box => Array.from(box.querySelectorAll('input:checked')).map(i => i.value);
    async function setAxes(id, axes, done, focus) {
      const r = await YB.rpc('yb_set_judge', { target: id, axes });
      if (!r.ok) { if (sessionLost(r)) return; return showMsg(errMsg(r)); }
      showMsg('');
      if (id === S.uid) desk = null;   // the admin's own judge desk follows the admin's own axes
      await refresh(done, focus);
    }
    // the admin judges from this same account: one press, no second account to create
    const selfCard = () => (G.judges.some(j => j.user_id === S.uid) ? null : h('section', { class: 'a-card', 'data-judge-self': '', 'aria-labelledby': fk + '-sh' },
      h('h3', { id: fk + '-sh' }, icon('scale'), h('span', { text: 'حكّم بحسابك هذا' })),
      h('p', { class: 'a-lead', text: 'لا تحتاج حسابًا آخر. بضغطة واحدة تصبح حكمًا في المحاور الثلاثة (الحفظ، الفهم، التطبيق)، وتظهر لوحة الحكم هنا لتُدخل النقاط وأسبابها لكل فريق معتمد. تغيّر محاورك أو تزيل نفسك من قائمة الحكّام أدناه متى شئت.' }),
      h('div', { class: 'a-actions' }, btn('اجعلني حكمًا', 'scale', 'btn-primary', () => setAxes(S.uid, ['hifz', 'fahm', 'tatbiq'], 'أصبحت حكمًا. لوحة الحكم أمامك الآن.'), { 'data-fk': fk + '-self' }))));
    function judgesCard() {
      const eligible = (A.profiles || []).filter(p => (p.role === 'parent' || p.role === 'admin') && !G.judges.some(j => j.user_id === p.id));
      const rows = G.judges.map(j => {
        const ax = axisBoxes(j.axes || [], j.full_name || '');
        return h('li', { class: 'a-judge-row', 'data-judge-row': j.user_id },
          h('div', { class: 'a-judge-top' }, h('b', { text: j.full_name || '—' }), chip(roleWord(j.role), 'muted'), chip(`${j.scored} درجة`, 'brand'),
            G.oaths ? h('span', { 'data-judge-oath': G.oaths.includes(j.user_id) ? 'yes' : 'no' }, chip(G.oaths.includes(j.user_id) ? 'أدّى القسم' : 'لم يؤدِّ القسم بعد', G.oaths.includes(j.user_id) ? 'ok' : 'warn')) : null),
          ax, h('div', { class: 'a-actions' },
            btn('احفظ المحاور', 'check', 'btn-ghost', () => {
              const a = picked(ax);
              if (!a.length) return showMsg('اختر محورًا واحدًا على الأقل، أو أزله من الحكّام.');
              setAxes(j.user_id, a, `حُفظت محاور ${j.full_name}.`, 'jax-' + j.user_id);
            }, { 'data-fk': 'jax-' + j.user_id }),
            armed(btn('أزله من الحكّام', 'x', 'btn-ghost', null, { 'data-fk': 'jrm-' + j.user_id }), 'اضغط مرة أخرى للإزالة',
              () => setAxes(j.user_id, [], `أُزيل ${j.full_name} من الحكّام. تبقى درجاته السابقة في السجل.`, fk + '-pick'))));
      });
      const sel = h('select', { class: 'a-select', 'aria-label': 'اختر الحساب', 'data-fk': fk + '-pick' },
        [h('option', { value: '', text: 'اختر ولي أمر أو مشرفًا…' }), ...eligible.map(p => h('option', { value: p.id, text: `${p.full_name || p.email || '—'} (${roleWord(p.role)})` }))]);
      const ax = axisBoxes(['hifz'], 'الحكم الجديد');
      const add = btn('اجعله حكمًا', 'scale', 'btn-primary', () => {
        if (!sel.value) return showMsg('اختر الحساب أولًا.');
        const a = picked(ax);
        if (!a.length) return showMsg('اختر محورًا واحدًا على الأقل.');
        setAxes(sel.value, a, `أصبح ${sel.selectedOptions[0].textContent} حكمًا، ووصله إشعار.`, fk + '-pick');
      }, { 'data-fk': fk + '-add' });
      return h('section', { class: 'a-card', 'aria-labelledby': fk + '-jh', 'data-judges': '' }, h('h3', { id: fk + '-jh' }, icon('users'), h('span', { text: 'الحكّام' })),
        h('p', { class: 'a-lead', text: 'تختار الإدارة الحكّام من أولياء الأمور أو المشرفين. ينشئ الحكم حسابًا بنوع «ولي أمر» أولًا، ثم تختاره هنا وتحدد محاوره. لا يحكّم أحد فريقًا فيه ابنه.' }),
        rows.length ? h('ul', { class: 'a-judge-l' }, rows) : h('p', { class: 'a-empty', text: 'لم تختر أي حكم بعد.' }),
        h('div', { class: 'a-judge-add' }, h('h4', { class: 'a-sub', text: 'أضف حكمًا' }),
          eligible.length ? [sel, ax, h('div', { class: 'a-actions' }, add)] : h('p', { class: 'a-hint', text: 'لا حسابات أولياء أمور متاحة. اطلب من الحكم أن ينشئ حسابًا بنوع «ولي أمر» أولًا.' })));
    }
    function axisForm(t, ax, pubd) {
      const cur = ((G.board && G.board.admin) || []).find(s => s.team_id === t.team_id && s.axis === ax);
      const pid = uid('f'), rid = uid('f');
      const pts = h('input', { id: pid, type: 'number', min: 0, max: AXIS_CAP[ax], step: 0.5, inputmode: 'decimal', class: 'a-judge-pts', disabled: pubd,
        value: cur ? Number(cur.points) : '', 'data-fk': `ap-${t.team_id}-${ax}` });
      const why = h('textarea', { id: rid, class: 'a-note-in', rows: 2, maxlength: 500, disabled: pubd, 'data-fk': `ar-${t.team_id}-${ax}`,
        placeholder: ax === 'football' ? 'مثل: المركز الأول في المجموعة ثم الثاني في الدور النهائي.' : 'مثل: وصل لاعب الفريق إلى المباراة النهائية.' });
      why.value = cur ? cur.reason : '';
      const save = btn('احفظ', 'check', 'btn-ghost', async () => {
        const v = pts.value === '' ? null : Number(pts.value), rs = String(why.value || '').trim();
        if (v === null || !Number.isFinite(v) || v < 0 || v > AXIS_CAP[ax]) { pts.focus(); return showMsg(`درجة ${AXIS[ax]} من 0 إلى ${AXIS_CAP[ax]}.`); }
        if (rs.length < 3) { why.focus(); return showMsg(`اكتب سبب درجة ${AXIS[ax]}.`); }
        const r = await YB.rpc('yb_admin_score', { team_id: t.team_id, axis: ax, points: v, reason: rs });
        if (!r.ok) { if (sessionLost(r)) return; return showMsg(errMsg(r)); }
        showMsg('');
        await refresh(`حُفظت درجة ${AXIS[ax]} ل${teamWord(t.team_name)}.`, `ap-${t.team_id}-${ax}`);
      }, { 'data-fk': `as-${t.team_id}-${ax}`, disabled: pubd });
      return h('div', { class: 'a-judge-c' + (cur ? ' done' : '') },
        h('div', { class: 'a-judge-top' }, h('label', { for: pid, class: 'a-l', text: AXIS[ax] }), chip(`من ${AXIS_CAP[ax]}`, 'muted')),
        h('div', { class: 'a-judge-in' }, pts, h('div', { class: 'a-f' }, h('label', { for: rid, class: 'a-hint', text: 'السبب' }), why)),
        pubd ? null : h('div', { class: 'a-actions' }, save));
    }
    function boardCard() {
      const B = G.board;
      if (!B) return null;
      const teams = B.teams || [], pubd = !!B.published;
      const missing = teams.filter(t => AXIS_ORDER.some(a => t[a] === null || t[a] === undefined)).length;
      const table = h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-ptable a-results' },
        h('thead', {}, h('tr', {}, ['المركز', 'الفريق', ...AXIS_ORDER.map(a => `${AXIS[a]} (${AXIS_CAP[a]})`), 'المجموع'].map(t => h('th', { scope: 'col', text: t })))),
        h('tbody', {}, teams.map(t => h('tr', {}, h('td', { text: String(t.rank) }), h('th', { scope: 'row', text: t.team_name }),
          AXIS_ORDER.map(a => h('td', { text: fmtPts(t[a]) })), h('td', {}, h('b', { text: fmtPts(t.total) })))))));
      const details = teams.map(t => {
        const sc = (B.scores || []).filter(s => s.team_id === t.team_id);
        return h('details', { class: 'a-judge-t', 'data-board-team': t.team_id }, h('summary', { 'data-fk': 'bt-' + t.team_id }, h('b', { text: t.team_name }), chip(`${fmtPts(t.total)} من 100`, 'brand')),
          sc.length ? h('ul', { class: 'a-reasons' }, sc.map(s => h('li', {},
            h('div', { class: 'a-judge-top' }, h('b', { text: critOf(s.criterion).label }), chip(`${fmtPts(s.points)} من ${critOf(s.criterion).cap}`, 'ok'), h('small', { class: 'a-hint', text: s.judge || '' })),
            h('p', { class: 'a-pj-txt', text: s.reason })))) : h('p', { class: 'a-hint', text: 'لم يقيّم أي حكم هذا الفريق بعد.' }),
          axisForm(t, 'football', pubd), axisForm(t, 'chess', pubd));
      });
      const pub = armed(btn(pubd ? 'أوقف إعلان النتائج' : 'أعلن النتائج للجميع', pubd ? 'eye' : 'send', pubd ? 'btn-ghost' : 'btn-primary', null, { 'data-fk': fk + '-pub' }),
        pubd ? 'اضغط مرة أخرى لإيقاف الإعلان' : 'اضغط مرة أخرى للإعلان', async () => {
          const r = await YB.rpc('yb_publish_results', { publish: !pubd });
          if (!r.ok) { if (sessionLost(r)) return; return showMsg(errMsg(r)); }
          await refresh(pubd ? 'أُوقف إعلان النتائج، وفُتح التعديل من جديد.' : 'أُعلنت النتائج للجميع ووصل إشعار لكل الحسابات.', fk + '-pub');
        });
      return h('section', { class: 'a-card', 'aria-labelledby': fk + '-bh', 'data-board': '' }, h('h3', { id: fk + '-bh' }, icon('trophy'), h('span', { text: 'الدرجات والنتائج' })),
        W.scoreLine ? h('p', { class: 'a-lead', text: W.scoreLine }) : null,
        h('p', { class: 'a-hint', text: 'درجة كل معيار هي متوسط درجات الحكّام فيه، والتطبيق مجموع معاييره الثلاثة. التساوي يظهر تساويًا كما هو.' }),
        teams.length ? table : h('p', { class: 'a-empty', text: 'لا فرق معتمدة بعد.' }),
        details.length ? h('div', { class: 'a-list' }, details) : null,
        h('div', { class: 'a-pub' }, pubd ? chip('النتائج معلنة الآن', 'ok') : chip('النتائج غير معلنة', 'muted'),
          !pubd && missing ? h('p', { class: 'a-note', text: `${missing} من الفرق تنقصها درجة محور واحد على الأقل. يمكنك الإعلان، لكن الناقص يُحسب صفرًا.` }) : null,
          h('div', { class: 'a-actions' }, pub)));
    }
    let desk = null;
    function paint() {
      if (!desk) { desk = judgeDesk(fk + '-me'); desk.start(); }
      put(el, ...[G.err ? h('p', { class: 'a-live-msg', role: 'alert', text: G.err }) : null, msgEl, selfCard(), desk.el, judgesCard(), boardCard()].filter(Boolean));
    }
    return { el, start: async () => { put(el, skeleton()); await load(); paint(); } };
  }

  // the team's people, after publication: the result and the reasons (no judges' names)
  function scoresCard() {
    const el = h('section', { class: 'a-card a-scores', hidden: true, 'data-scores': '' });
    (async () => {
      const r = await YB.rpc('yb_my_scores', {});
      const d = r.ok && r.data;
      if (!d || !d.published || !Array.isArray(d.teams) || !d.teams.length) return;
      const kids = [];
      d.teams.forEach((t, i) => {
        const why = c => (t.reasons || []).filter(x => x.criterion === c.k);
        const adm = ax => (t.admin || []).find(x => x.axis === ax);
        const rows = [...CRIT.map(c => ({ label: c.label, pts: t[c.k], cap: c.cap, reasons: why(c).map(x => x.reason) })),
          ...['football', 'chess'].map(ax => ({ label: AXIS[ax], pts: t[ax], cap: AXIS_CAP[ax], reasons: adm(ax) ? [adm(ax).reason] : [] }))];
        kids.push(h('h3', { id: 'sc-h-' + i }, icon('trophy'), h('span', { text: `نتيجة ${teamWord(t.team_name)}: ${fmtPts(t.total)} من 100 · المركز ${t.rank}` })),
          h('ul', { class: 'a-reasons' }, rows.map(x => h('li', {},
            h('div', { class: 'a-judge-top' }, h('b', { text: x.label }), chip(`${fmtPts(x.pts)} من ${x.cap}`, x.pts === null || x.pts === undefined ? 'muted' : 'ok')),
            x.reasons.length ? h('ul', { class: 'a-why' }, x.reasons.map(rs => h('li', { text: rs }))) : null))),
          h('p', { class: 'a-hint', text: 'الأسباب كما كتبها الحكّام، دون أسمائهم. للتظلم راجع إدارة المسابقة خلال المدة المعلنة.' }));
      });
      put(el, ...kids);
      el.hidden = false;
    })();
    return el;
  }

  /* ------------------------------------------------------------------ LEADER */
  const L = { team: null, members: [], rs: {}, editing: null, boxes: {}, sched: null, profile: null, adding: false, addForm: null, editTeam: false };
  const editable = () => L.team && (L.team.status === 'draft' || L.team.status === 'submitted' || L.team.status === 'returned');

  async function loadLeader() {
    const r = await YB.rpc('my_team');
    if (!r.ok) return { ok: false, error: r };
    const row = (Array.isArray(r.data) ? r.data : []).find(x => x.my_role === 'leader');
    if (!row) {
      L.team = null; L.members = []; L.entry = null;
      const q = await YB.rpc('yb_entry_mine', {});   // the request that waits for the admin (migration 0037)
      if (q.ok && q.data && q.data.status) L.entry = q.data;
      return { ok: true };
    }
    const m = await read('team_members', { select: 'id,team_id,full_name,age,guardian_name,guardian_phone,is_leader,user_id,consent_status,consent_at,roles', filter: { team_id: 'eq.' + row.team_id }, order: 'created_at.asc' });
    if (!m.ok) return { ok: false, error: m.error };
    L.team = row;
    L.members = (m.data || []).sort((a, b) => (b.is_leader ? 1 : 0) - (a.is_leader ? 1 : 0));
    L.rs = {};
    const rs = await YB.rpc('yb_my_team_roster_status', {}); // optional: who joined, linked guardians
    if (rs.ok && Array.isArray(rs.data)) rs.data.forEach(x => { L.rs[x.member_id] = x; });
    return { ok: true };
  }
  async function viewLeader(profile, seq) {
    const sh = shell(profile);
    sh.body.append(skeleton());
    L.profile = profile; L.editing = null; L.addForm = null; L.sched = null; L.editTeam = false;
    mount(sh.el, S.focusNext);
    const r = await loadLeader();
    if (seq !== S.seq) return;
    if (!r.ok) {
      if (sessionLost(r.error)) return;
      put(sh.body, errorBlock(YB.errorText(r.error), () => { put(sh.body, skeleton()); route(); }));
      return;
    }
    L.boxes = { body: sh.body };
    if (!L.team) return drawNoTeam(sh.body);
    drawLeader();
  }
  // after an action: whatever is true now (a team, a waiting request, or the form)
  async function reloadNoTeam(msg) {
    const l = await loadLeader();
    if (!l.ok) { if (!sessionLost(l.error)) say(YB.errorText(l.error)); return; }
    say(L.team ? 'وافقت الإدارة: فريقك في المسابقة.' : L.entry && L.entry.status === 'declined' ? 'أجابت الإدارة على طلبك.' : msg);
    if (L.team) drawLeader(true); else drawNoTeam(L.boxes.body);
  }
  function drawNoTeam(body) {
    const E = L.entry, me = S.me || {}, asked = !!E && E.status === 'asked';
    const name = field({ label: W.teamName || 'اسم الفريق', name: 'team', required: true, max: 60, value: E ? E.team : '', hint: 'يظهر اسم الفريق للعموم بعد اعتماده، فلا تكتب فيه اسم طفل.' });
    const lead = field({ label: 'اسمك الثلاثي', name: 'leader', required: true, max: 80, auto: 'name', value: me.full_name || '' });
    const age = field({ label: 'عمرك', name: 'age', type: 'number', required: true, mode: 'numeric' });
    const phone = field({ label: 'رقم هاتفك', name: 'phone', type: 'tel', required: true, max: 30, dir: 'ltr', auto: 'tel', value: me.phone || '' });
    const area = field({ label: W.area || 'الحي / المنطقة', name: 'area', max: 60, value: E && E.area ? E.area : '' });
    const pid = uid('f'), pledge = h('input', { type: 'checkbox', id: pid, name: 'pledges', required: true });
    const form = h('form', { class: 'a-form', 'aria-label': 'طلب دخول الفريق' }, name, lead, age, phone, area,
      h('p', { class: 'a-pledge' }, pledge, ' ', h('label', { for: pid, text: 'قرأت تعهد الفريق وأوافق عليه.' }), ' ', h('a', { href: 'register.html#entry', text: 'اقرأ التعهد' })),
      h('div', { class: 'a-actions' }, submitBtn('أرسل الطلب إلى الإدارة', 'send')));
    bind(form, async () => {
      const n = nameKey(name.input.value), a = nameKey(area.input.value), ld = nameKey(lead.input.value), ph = phone.input.value.trim(), ag = Number(latin(age.input.value));
      if (n.length < 2 || n.length > 60) return showErr(form, 'اسم الفريق من حرفين إلى 60 حرفًا.', name.input);
      if (ld.length < 2) return showErr(form, 'اكتب اسمك الثلاثي.', lead.input);
      if (!(ag >= 4 && ag <= 100)) return showErr(form, 'اكتب عمرك.', age.input);
      if (latin(ph).replace(/\D/g, '').length < 7) return showErr(form, 'اكتب رقم هاتف صحيحًا.', phone.input);
      if (!pledge.checked) return showErr(form, 'اقرأ تعهد الفريق ووافق عليه.', pledge);
      showErr(form, '');
      const r = await YB.rpc('yb_entry_ask', { p: { team: n, leader: ld, age: ag, phone: ph, area: a || null, pledges: true } });
      if (!r.ok) { if (sessionLost(r)) return; return showErr(form, errMsg(r), name.input); }
      await reloadNoTeam('وصل طلبك إلى الإدارة.');
    });
    // a team sent from the register page's form (migration 0005): request number + the leader's phone link it here
    const qref = (new URLSearchParams(location.search).get('claim') || '').slice(0, 16);
    const ref = field({ label: 'رقم الطلب', name: 'ref', required: true, max: 16, dir: 'ltr', placeholder: 'YN-XXXX-XXXX', value: qref ? fmtRef(qref.replace(/[^A-Za-z0-9]/g, '').toUpperCase().replace(/^YN(?=.{8}$)/, '')) : '' });
    const ph = field({ label: 'هاتف قائد الفريق كما كُتب في الطلب', name: 'cphone', type: 'tel', required: true, max: 30, dir: 'ltr', auto: 'tel' });
    const cform = h('form', { class: 'a-form', 'aria-label': 'ربط فريق سُجّل من الاستمارة' }, ref, ph, h('div', { class: 'a-actions' }, submitBtn('اربط الفريق بحسابي', 'link')));
    bind(cform, async () => {
      const rv = ref.input.value.trim(), pv = ph.input.value.trim();
      if (!rv) return showErr(cform, 'اكتب رقم الطلب كما ظهر بعد الإرسال.', ref.input);
      if (pv.replace(/\D/g, '').length < 7) return showErr(cform, 'اكتب رقم هاتف القائد كما كتبته في الطلب.', ph.input);
      showErr(cform, '');
      const r = await YB.rpc('yb_claim_team', { ref: rv, phone: pv });
      if (!r.ok) { if (sessionLost(r)) return; return showErr(cform, errMsg(r, { not_found: 'لم نجد طلبًا بهذا الرقم وهذا الهاتف. اكتبهما كما ظهرا عند الإرسال.' }), ref.input); }
      const l = await loadLeader();
      if (!l.ok) return showErr(cform, YB.errorText(l.error));
      say(`رُبط ${(r.data && r.data.team_name) || 'الفريق'} بحسابك.`);
      if (L.team) drawLeader(true);
    });
    const claimCard = h('section', { class: 'a-card', 'data-claim': '' }, h('h3', {}, icon('link'), h('span', { text: 'طلبت الدخول من صفحة التسجيل؟' })),
      h('p', { class: 'a-lead', text: 'بعد موافقة الإدارة اكتب رقم الطلب ورقم هاتف القائد، فيصبح الفريق تحت حسابك: تدير الأعضاء وتصلك التنبيهات.' }), cform);
    const createCard = h('section', { class: 'a-card' }, h('h3', {}, icon('users'), h('span', { text: 'اطلب دخول فريقك' })),
      h('p', { class: 'a-lead', text: 'حين توافق الإدارة يظهر رابط فريقك هنا، ويكتب كل عضو بياناته بنفسه.' }), form);
    const waitCard = !E ? null : h('section', { class: 'a-card a-entry-mine', 'data-entry-mine': E.status },
      h('h3', {}, icon(asked ? 'clock' : 'alert'), h('span', { text: asked ? `${teamLabel(E.team)} ينتظر موافقة الإدارة` : `لم توافق الإدارة على دخول «${E.team}»` })),
      h('p', { class: 'a-lead', text: asked ? 'لا يلزمك شيء الآن. يصلك إشعار حين تُجيب الإدارة، ثم يظهر رابط فريقك هنا.' : E.note || 'يمكنك مراسلة الإدارة، أو إرسال طلب جديد.' }),
      h('p', { class: 'a-hint' }, 'رقم الطلب ', h('b', { dir: 'ltr', text: fmtRef(E.ref) })),
      asked ? h('div', { class: 'a-actions' }, btn('هل وصل الجواب؟', 'repeat', 'btn-ghost', () => reloadNoTeam('لا جديد بعد.'), { 'data-fk': 'entry-check' })) : null);
    put(body, ...(asked ? [waitCard] : qref ? [claimCard, waitCard, createCard] : [waitCard, createCard, claimCard]), mySeasonsCard(), programmesCard(), strongMentorCard());
  }

  function drawLeader(focus) {
    const body = L.boxes.body;
    const t = L.team;
    L.boxes.top = h('section', { class: 'a-card a-teamcard' });
    L.boxes.roster = h('section', { class: 'a-card', 'aria-labelledby': 'l-roster-h' });
    L.boxes.code = h('section', { class: 'a-card a-codecard', 'aria-labelledby': 'l-code-h' });
    if (!L.sched) {
      L.sched = scheduleBox({ id: t.team_id, name: t.team_name });
    }
    L.printBox = h('section', { class: 'a-card' });
    L.dates = teamDates(t.team_id, t.status, true);
    L.boxes.check = h('section', { class: 'a-card a-checkcard', 'aria-labelledby': 'l-check-h', hidden: true });
    L.boxes.roles = h('section', { class: 'a-card', 'aria-labelledby': 'l-roles-h', 'data-roles': '' });
    L.boxes.marks = h('section', { class: 'a-card', 'aria-labelledby': 'l-marks-h', 'data-marks': '', hidden: true });
    L.subs = leaderSubs({ id: t.team_id, name: t.team_name, status: t.status }, 'lsub');
    if (!L.chat) { L.chat = chatRoom(false, 'lchat'); L.chat.start(); }
    if (!L.tchat || L.tchat.team !== t.team_id) { L.tchat = teamChat({ teamId: t.team_id, teamName: t.team_name, fk: 'tchat' }); L.tchat.start(); }
    L.hero = heroCard({ name: S.me && S.me.full_name, sub: `قائد ${/^فريق\s/.test(t.team_name) ? '' : 'فريق '}${t.team_name}`, teamId: t.team_id, teamName: t.team_name, actions: [
      ['الأعضاء', 'users', () => goCard(L.boxes.roster), 'roster'], ['رمز الانضمام', 'send', () => goCard(L.boxes.code), 'code'],
      ['قيادتي', 'flag', () => goSec('lead'), 'lead'], ['اكتب خبرًا', 'megaphone', () => goSec('feed'), 'feed'], ['المشاريع', 'image', () => goSec('projects'), 'projects']] });
    L.staff = staffCard(t.team_id, { members: () => L.members, after: msg => reloadLeader(msg) });
    L.run = runCard(t.team_id, t.team_name);
    L.chs = chessCard(t.team_id, t.team_name, { player: () => (L.members.find(m => Array.isArray(m.roles) && m.roles.includes('chess')) || {}).full_name || '' });
    L.hft = hifzTeamCard(t.team_id, { names: () => { const f = k => (L.members.find(m => Array.isArray(m.roles) && m.roles.includes(k)) || {}).full_name || ''; return { reciter: f('reciter'), reserve: f('reserve') }; } });
    L.opp = oppCard(t.team_id, t.team_name); L.cal = calCard({ teamId: t.team_id, teamName: t.team_name, teamStatus: t.status });
    L.badges = badgesCard({ teamId: t.team_id, teamName: t.team_name, status: t.status, roster: () => { const mn = L.members.filter(m => isMinor(m.age)); return { members: L.members.length, minors: mn.length, got: mn.filter(m => m.consent_status === 'received').length }; } });
    L.pulse = pulseCard();
    L.lw = leadWeekCard(t.team_id); L.mf = membersFollowCard(t.team_id); L.init = initiativesCard(t); L.att = attendanceCard(t.team_id);
    L.tmsg = teamMessageCard({ teamId: t.team_id, team: () => L.team.team_name, follow: () => L.mf.counts || null, att: () => L.att.rate || null });
    L.sum = leadSummaryCard(() => { const mn = L.members.filter(m => isMinor(m.age)); return { team: L.team.team_name, status: STATUS[L.team.status] || L.team.status, members: L.members.length, minors: mn.length,
      got: mn.filter(m => m.consent_status === 'received').length, accepted: L.init.accepted || 0, tasks: L.lw.done(), follow: L.mf.counts || null }; });
    dashLayout([
      { key: 'home', label: 'نظرة عامة', icon: 'chart', nodes: [L.hero, (L.boxes.mday = matchDayCard(t.team_id, t.team_name, 'leader')), (L.boxes.next = nextCard(leaderNext())), adSlotCard(), feedbackCard(), mySeasonsCard(), programmesCard(), strongMentorCard(), leadNominateCard(), linkRequestsCard('llr', false), leaderTiles(t), myHonoursCard(), L.boxes.top, L.boxes.check, L.staff, L.run, L.opp, matchStaffCard(t.team_id), L.chs, L.hft, awardsCard(t.team_id), L.badges, L.cal, scoresCard(), L.pulse, announceFeed()] },
      feedGroup(),
      albumsGroup({ canCreate: true, teamId: t.team_id }),
      { key: 'matches', label: 'المباريات والمواعيد', icon: 'trophy', one: true, nodes: [L.dates, L.sched.node, L.boxes.marks, placesCard(), appealCard(t.team_id)] },
      { key: 'team', label: 'الفريق', icon: 'users', nodes: [L.boxes.roster, L.boxes.roles, L.boxes.code, (L.style || (L.style = teamStyleCard(t), L.style.start(), L.style)).el, (L.links || (L.links = teamLinksCard(t), L.links.start(), L.links)).el, L.printBox] },
      { key: 'projects', label: 'المشاريع والمبادرات', icon: 'image', one: true, nodes: [L.subs.el] },
      { key: 'lead', label: 'قيادتي', icon: 'flag', nodes: [themeCard(), adminTasksCard(t.team_id), L.mf, L.att, L.tmsg, notebookCard(t.team_id), L.lw, pactCard(t.team_id), L.init, L.sum, raceCard(t.team_id), certCard(false), teamReportCard(t.team_id),
        h('details', { class: 'a-card a-fold', 'data-lead-more': '', open: !!mine.get().meet }, h('summary', { 'data-fk': 'lead-more', text: 'أدوات اللقاء والورشة (مؤقّت اللقاء الأسبوعي، وأنشطة «الفعل لا القول»)' }), h('div', { class: 'a-fold-b' }, meetingCard(), workshopCard()))] },
      { key: 'players', label: 'لاعبون يبحثون عن فريق', icon: 'users', one: true, nodes: [poolCard('pool')] },
      chatGroup([L.tchat]),
      { key: 'room', label: 'غرفة القادة', icon: 'bell', one: true, nodes: [L.chat.el] },
      { key: 'guide', label: 'المسابقة والنقاط', icon: 'route', nodes: [journeyCard(), (L.points = pointsCard()), honorsCard(), toolsCard(true)] },
      libraryGroup(), adsGroup()]);
    L.subs.start();
    L.boxes.mday.start();
    L.hero.start(); L.staff.start(); L.run.start(); L.badges.start(); L.pulse.start(); L.points.start(); L.init.start(); L.sum.start(); L.opp.start(); L.cal.start(); L.chs.start(); L.hft.start();
    if (t.status === 'approved') celebrateOnce('ap-' + t.team_id, 'مبارك! فريقك معتمد في المسابقة.');
    paintLeader();
    startSchedule([L.sched]);
    if (focus) { const f = L.boxes.top.querySelector('[data-focus]'); if (f) f.focus({ preventScroll: true }); }
  }
  function paintLeader() { paintNext(); paintTop(); paintCheck(); paintMarks(); paintRoster(); paintRoles(); paintCode(); paintPrint(); }
  // «هدّافو فريقنا» and «روح الفريق» (yb_my_marks, migration 0007): names only for the team's own people; approved
  // matches count, waiting ones are shown apart
  async function paintMarks() {
    const box = L.boxes.marks, team = L.team;
    if (!box || !team) return;
    const r = await YB.rpc('yb_my_marks', {});
    if (L.team !== team || L.boxes.marks !== box) return;
    const rows = r.ok && Array.isArray(r.data) ? r.data.filter(x => x.team_id === team.team_id) : [];
    if (!rows.length) { box.hidden = true; return; }
    const tally = (kind, approved) => {
      const m = new Map();
      rows.filter(x => x.kind === kind && (x.status === 'approved') === approved).forEach(x => { const n = x.full_name || 'بلا اسم'; m.set(n, (m.get(n) || 0) + 1); });
      return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ar'));
    };
    const goals = tally('goal', true), spirit = tally('spirit', true), waiting = rows.filter(x => x.status !== 'approved').length;
    const list = (pairs, unit) => h('ul', { class: 'a-roles' }, pairs.map(([n, c]) => h('li', {}, h('b', { text: n }), chip(`${c} ${unit}`, unit === 'هدف' ? 'ok' : 'role'))));
    put(box, h('h3', { id: 'l-marks-h' }, icon('trophy'), h('span', { text: 'هدّافو فريقنا و«روح الفريق»' })),
      goals.length ? list(goals, 'هدف') : h('p', { class: 'a-hint', text: 'لا أهداف معتمدة بأسماء أصحابها بعد.' }),
      spirit.length ? [h('h4', { class: 'a-sub', text: '«روح الفريق»' }), list(spirit, 'مرة')] : null,
      waiting ? h('p', { class: 'a-hint', text: `${waiting} من التسجيلات في مباريات لم تُعتمد نتيجتها بعد، وتُحتسب بعد الاعتماد.` }) : null,
      h('p', { class: 'a-hint', text: 'تظهر الأسماء لفريقكم فقط؛ يرى العموم عدد الأهداف دون أسماء.' }));
    box.hidden = false;
  }
  // who represents the team (c-form f-nom): the two reciters, the chess player, the coordinator (migration 0006)
  function paintRoles() {
    const box = L.boxes.roles;
    if (!box) return;
    const ms = L.members;
    const holder = k => ms.find(m => Array.isArray(m.roles) && m.roles.includes(k));
    const head = h('h3', { id: 'l-roles-h' }, icon('flag'), h('span', { text: 'المرشحون والأدوار' }));
    if (!editable()) {
      put(box, head, h('ul', { class: 'a-roles' }, ROLE_ORDER.map(k => { const m = holder(k); return h('li', {}, h('b', { text: ROLE_W[k] + ': ' }), m ? m.full_name : '—'); })),
        h('p', { class: 'a-hint', text: 'تُعدَّل الأدوار بعد الاعتماد عن طريق مسؤول التسجيل.' }));
      return;
    }
    const sels = {};
    const rows = ROLE_ORDER.map(k => {
      const id = uid('role'), cur = holder(k);
      sels[k] = h('select', { id, 'data-role': k }, h('option', { value: '', text: '— لم يُحدَّد —' }),
        ms.map(m => h('option', { value: m.id, selected: !!cur && cur.id === m.id, text: m.full_name })));
      return h('div', { class: 'a-f' }, h('label', { for: id, class: 'a-l', text: ROLE_W[k] }), sels[k]);
    });
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const save = btn('احفظ الأدوار', 'check', 'btn-primary', async () => {
      const v = k => sels[k].value || null;
      if (v('reciter') && v('reciter') === v('reserve')) { msg.textContent = 'المرشح الأساسي والاحتياطي للتسميع يجب أن يكونا عضوين مختلفين.'; msg.hidden = false; say(msg.textContent); return; }
      if (save.disabled) return;
      save.disabled = true;
      const r = await YB.rpc('yb_set_roles', { team_id: L.team.team_id, reciter: v('reciter'), reserve: v('reserve'), chess: v('chess'), coord: v('coord') });
      save.disabled = false;
      if (!r.ok) { if (sessionLost(r)) return; msg.textContent = errMsg(r); msg.hidden = false; say(msg.textContent); return; }
      await reloadLeader('حُفظت الأدوار.');
    }, { 'data-fk': 'roles-save' });
    put(box, head,
      h('p', { class: 'a-lead', text: 'اختر من أعضاء الفريق من يمثّله في تسميع سورة الصف وفي بطولة الشطرنج، ومن ينسّق ويوثّق. تراها إدارة المسابقة ومسؤولو المسابقات فقط.' }),
      h('div', { class: 'a-grid2' }, rows), msg, h('div', { class: 'a-actions' }, save));
  }
  // the officers' nominee lists (yb_role_list): grouped by team, approved teams first
  function roleListCard() {
    const by = new Map();
    O.roles.forEach(r => {
      if (!by.has(r.team_id)) by.set(r.team_id, { name: r.team_name, status: r.team_status, rows: [] });
      by.get(r.team_id).rows.push(r);
    });
    const line = r => h('li', {}, h('b', { text: r.full_name }), ' ', (r.roles || []).map(k => chip(ROLE_W[k] || k, 'role')));
    const card = g => h('article', { class: 'a-rolecard' },
      h('div', { class: 'a-team-top' }, h('b', { text: g.name }), statusChip(g.status)),
      h('ul', { class: 'a-roles' }, g.rows.map(line)));
    const body = by.size ? h('div', { class: 'a-list' }, [...by.values()].map(card))
      : h('p', { class: 'a-empty', text: 'لم يُحدَّد المرشحون في الفرق المشاركة بعد.' });
    return h('section', { class: 'a-card', 'data-role-list': '' }, h('h3', {}, icon('users'), h('span', { text: 'المرشحون من الفرق' })), body);
  }
  // the team checklist (fee, consents, approval, draw, next date) from yb_team_checklist (migration 0005)
  async function paintCheck() {
    const box = L.boxes.check, team = L.team;
    if (!box || !team || !window.YBChecklist) return;
    const r = await YB.rpc('yb_team_checklist', { team_id: team.team_id });
    if (L.team !== team || L.boxes.check !== box) return;
    if (!r.ok || !r.data || typeof r.data !== 'object') { box.hidden = true; return; }
    put(box, h('h3', { id: 'l-check-h' }, icon('check'), h('span', { text: 'خطوات اعتماد فريقك' })), YBChecklist.render(r.data));
    box.hidden = false;
  }

  function statusText(t) {
    return ({
      draft: 'الفريق مسودة. أضف أعضاءه ثم أرسله للاعتماد.',
      submitted: 'طلب الفريق قيد المراجعة. ستصلك رسالة هنا عند تغيّر الحالة، ويمكنك سحب الإرسال لتعديل الفريق.',
      returned: 'طلبت الإدارة تعديلات على الفريق. راجع الملاحظة أدناه، عدّل البيانات ثم أعد الإرسال.',
      approved: 'اعتُمد فريقك. أصبح اسمه ظاهرًا للعموم، ولا يمكن تعديل القائمة الآن.',
      rejected: 'لم تعتمد الإدارة الفريق. راجع الملاحظة أدناه وتواصل مع الإدارة لإعادة فتحه.'
    })[t.status] || '';
  }
  function paintTop() {
    const t = L.team, n = L.members.length;
    const box = L.boxes.top;
    const nodes = [h('div', { class: 'a-team-top' },
      h('div', { class: 'a-team-id' }, teamMark(t.team_id), h('div', {}, h('h3', { id: 'l-team-h', tabindex: '-1', 'data-focus': '', text: t.team_name }), t.area ? h('small', { class: 'a-hint', text: t.area }) : null)),
      statusChip(t.status)),
    timeline(t.status),
    h('p', { class: 'a-lead', text: statusText(t) })];
    if (t.admin_note) nodes.push(h('p', { class: 'a-note' }, h('b', { text: 'ملاحظة المراجعة: ' }), t.admin_note));
    if (L.editTeam && editable()) {
      const nm = field({ label: W.teamName || 'اسم الفريق', name: 'team', required: true, max: 60, value: t.team_name });
      const ar = field({ label: W.area || 'الحي / المنطقة', name: 'area', max: 60, value: t.area || '' });
      const form = h('form', { class: 'a-form', 'aria-label': 'تعديل بيانات الفريق' }, nm, ar,
        h('div', { class: 'a-actions' }, submitBtn('حفظ', 'check'), h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { L.editTeam = false; paintTop(); } })));
      bind(form, async () => {
        const a = nameKey(nm.input.value), b = nameKey(ar.input.value);
        if (a.length < 2 || a.length > 60) return showErr(form, 'اسم الفريق من حرفين إلى 60 حرفًا.', nm.input);
        const r = await YB.update('teams', { id: 'eq.' + t.team_id }, { name: a, area: b || null }, { returning: true });
        if (!wrote(r)) { if (sessionLost(r)) return; return showErr(form, errMsg(r, { duplicate: 'اسم الفريق مستخدم من قبل. اختر اسمًا آخر.' }), nm.input); }
        L.editTeam = false;
        await reloadLeader('حُفظت بيانات الفريق.');
      });
      nodes.push(form);
    } else {
      const acts = [];
      if (t.status === 'draft' || t.status === 'returned') {
        const ok = n >= MIN && n <= MAX;
        const submit = btn(t.status === 'returned' ? 'أعد إرسال الفريق للمراجعة' : 'أرسل الفريق للاعتماد', 'send', 'btn-primary', () => setStatus('submitted'), { 'data-fk': 'submit', disabled: !ok });
        acts.push(submit);
        if (!ok) acts.push(h('small', { class: 'a-hint', text: n < MIN ? `ينقصك ${MIN - n} للوصول إلى الحد الأدنى (${MIN}).` : `زاد العدد عن الحد الأقصى (${MAX}).` }));
      }
      if (t.status === 'submitted') acts.push(btn('اسحب الإرسال', 'repeat', 'btn-ghost', () => setStatus('draft'), { 'data-fk': 'withdraw' }));
      if (editable()) acts.push(btn('عدّل اسم الفريق والحي', 'user', 'btn-ghost', () => { L.editTeam = true; paintTop(); const f = L.boxes.top.querySelector('input'); if (f) f.focus(); }));
      if (acts.length) nodes.push(h('div', { class: 'a-actions' }, acts));
      nodes.push(h('div', { class: 'a-live-msg', role: 'alert', hidden: true, 'data-msg': 'top' }));
    }
    put(box, ...nodes);
  }
  const topMsg = msg => { const m = L.boxes.top && L.boxes.top.querySelector('[data-msg=top]'); if (m) { m.textContent = msg; m.hidden = !msg; } if (msg) say(msg); };
  async function setStatus(st) {
    const t = L.team;
    const r = await YB.update('teams', { id: 'eq.' + t.team_id }, { status: st }, { returning: true });
    if (!wrote(r)) {
      if (sessionLost(r)) return;
      if (r.error === 'members_count_invalid') { // the page was out of date: show the real roster, then the exact message
        const l = await loadLeader();
        if (l.ok && L.team) paintLeader();
        return topMsg(`عدد الأعضاء ${L.members.length}؛ المطلوب من ${MIN} إلى ${MAX} شاملًا القائد.`);
      }
      return topMsg(errMsg(r));
    }
    await reloadLeader(st === 'submitted' ? 'أُرسل الفريق، وطلبه الآن قيد المراجعة.' : 'سُحب الإرسال، والفريق الآن مسودة.');
  }
  async function reloadLeader(msg) {
    const r = await loadLeader();
    if (!r.ok) { if (!sessionLost(r.error)) say(YB.errorText(r.error)); return false; }
    if (!L.team) { drawNoTeam(L.boxes.body); return false; }
    paintLeader();
    if (L.badges) { L.badges.status = L.team.status; L.badges.refresh(); }
    if (msg) say(msg);
    return true;
  }

  /* --- roster */
  function countLine() {
    const n = L.members.length;
    const bad = n < MIN || n > MAX;
    const msg = n < MIN ? `العدد الحالي ${n}؛ ينقصك ${MIN - n} للوصول إلى الحد الأدنى.` : n > MAX ? `العدد الحالي ${n}؛ زاد عن الحد الأقصى.` : `العدد الحالي ${n}؛ مناسب للإرسال.`;
    return h('div', { class: 'a-count-line' }, h('output', { class: 'a-counter' + (bad ? ' bad' : ' ok'), 'aria-live': 'polite', 'data-counter': '', text: `${n} / ${MAX}` }), h('span', { text: msg }));
  }
  function paintRoster() {
    const box = L.boxes.roster;
    const ed = editable();
    const list = h('ul', { class: 'a-roster' }, L.members.map(m => L.editing === m.id ? memberEdit(m) : memberCard(m, ed)));
    put(box, 
      h('h3', { id: 'l-roster-h' }, icon('users'), h('span', { text: W.membersTitle || 'أعضاء الفريق' })),
      countLine(), W.countRule ? h('p', { class: 'a-hint', text: W.countRule }) : null, list);
    if (ed) {
      if (L.members.length >= MAX) box.append(h('p', { class: 'a-hint', text: `اكتمل الحد الأقصى (${MAX} أعضاء شاملًا القائد).` }));
      else { if (!L.addForm) L.addForm = addForm(); box.append(L.addForm); }
    }
  }
  function memberCard(m, ed) {
    const sw = ed ? consentSwitch(m, async received => {
      const r = await YB.rpc('mark_consent', { member_id: m.id, received });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return false; }
      await reloadLeader(received ? 'سُجّلت موافقة ولي الأمر.' : 'أُلغي تسجيل الموافقة.');
      return true;
    }, 'sw-' + m.id) : h('p', { class: 'a-consent-ro' }, chip(m.consent_status === 'received' ? 'استُلمت موافقة ولي الأمر' : 'لم تُستلم موافقة ولي الأمر', m.consent_status === 'received' ? 'ok' : 'muted'));
    const acts = [];
    if (ed) {
      acts.push(btn('تعديل', 'user', 'btn-ghost', () => { L.editing = m.id; paintRoster(); const f = L.boxes.roster.querySelector('.a-edit input'); if (f) f.focus(); }, { 'data-fk': 'ed-' + m.id, 'aria-label': 'تعديل ' + m.full_name }));
      if (!m.is_leader) acts.push(armed(btn('حذف', 'trash', 'btn-ghost btn-danger', () => {}, { 'data-fk': 'rm-' + m.id, 'aria-label': 'حذف ' + m.full_name }), 'اضغط مرة أخرى لتأكيد الحذف', async () => {
        const r = await YB.remove('team_members', { id: 'eq.' + m.id }, { returning: true });
        if (!wrote(r)) { if (!sessionLost(r)) say(errMsg(r)); return; }
        await reloadLeader('حُذف العضو من الفريق.');
      }));
      if (!m.is_leader && m.user_id) acts.push(armed(btn('فكّ ارتباط الحساب', 'x', 'btn-ghost', () => {}, { 'data-fk': 'ul-' + m.id, 'aria-label': 'فكّ ارتباط حساب ' + m.full_name }), 'اضغط مرة أخرى لفكّ الارتباط', async () => {
        const r = await YB.rpc('unlink_member', { member_id: m.id });
        if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
        await reloadLeader('فُكّ ارتباط الحساب بالعضو.');
      }));
    }
    return h('li', { class: 'a-mem', 'data-member': m.id },
      h('div', { class: 'a-mem-h' }, h('b', { text: m.full_name }), m.is_leader ? chip('قائد', 'brand') : (m.user_id ? chip('انضم بحسابه', 'ok') : chip('لم ينضم بعد', 'muted')), roleChips(m),
        !m.is_leader && L.rs[m.id] ? (L.rs[m.id].parents > 0 ? chip('ولي الأمر مرتبط بحسابه', 'ok') : chip('لم يرتبط ولي الأمر بعد', 'muted')) : null),
      h('dl', { class: 'a-dl' },
        h('div', {}, h('dt', { text: W.age || 'العمر' }), h('dd', { text: m.age === null || m.age === undefined ? '—' : String(m.age) })),
        h('div', {}, h('dt', { text: W.guardianName || 'اسم ولي الأمر' }), h('dd', { text: m.guardian_name || '—' })),
        h('div', {}, h('dt', { text: W.guardianPhone || 'رقم الهاتف' }), h('dd', {}, m.guardian_phone ? h('a', { href: telHref(m.guardian_phone), dir: 'ltr', text: m.guardian_phone }) : '—'))),
      sw, acts.length ? h('div', { class: 'a-actions' }, acts) : null);
  }
  function memberFields(m) {
    m = m || {};
    return {
      name: field({ label: W.memberName || 'الاسم الثلاثي', name: 'name', required: true, max: 80, value: m.full_name || '' }),
      age: field({ label: W.age || 'العمر', name: 'age', type: 'number', required: true, mode: 'numeric', nmin: 4, nmax: 100, value: m.age === null || m.age === undefined ? '' : String(m.age) }),
      gname: field({ label: W.guardianName || 'اسم ولي الأمر', name: 'gname', max: 80, value: m.guardian_name || '' }),
      gphone: field({ label: W.guardianPhone || 'رقم الهاتف', name: 'gphone', type: 'tel', auto: 'off', max: 30, mode: 'tel', dir: 'ltr', value: m.guardian_phone || '' })
    };
  }
  function readMember(f, form) {
    const name = nameKey(f.name.input.value), age = num(f.age.input.value), gname = nameKey(f.gname.input.value), gphone = f.gphone.input.value.trim();
    if (name.length < 2) return showErr(form, 'اكتب اسم العضو (حرفان على الأقل).', f.name.input), null;
    if (age === null || age < 4 || age > 100) return showErr(form, 'اكتب عمرًا صحيحًا بين 4 و100.', f.age.input), null;
    if (gphone && digits(gphone).length < 7) return showErr(form, 'رقم الهاتف قصير؛ اكتبه كاملًا أو اتركه فارغًا.', f.gphone.input), null;
    showErr(form, '');
    return { full_name: name, age, guardian_name: gname || null, guardian_phone: gphone || null };
  }
  function addForm() {
    const f = memberFields();
    const form = h('form', { class: 'a-form a-add', 'aria-label': 'إضافة عضو' }, h('h4', { text: 'أضف عضوًا' }),
      h('div', { class: 'a-grid2' }, f.name, f.age, f.gname, f.gphone),
      h('div', { class: 'a-actions' }, submitBtn('أضف العضو', 'user-check')));
    bind(form, async () => {
      const v = readMember(f, form);
      if (!v) return;
      if (L.members.some(m => lower(nameKey(m.full_name)) === lower(v.full_name))) return showErr(form, 'هذا الاسم مضاف مسبقًا في فريقك.', f.name.input);
      const r = await YB.insert('team_members', Object.assign({ team_id: L.team.team_id }, v), { returning: true });
      if (!wrote(r)) { if (sessionLost(r)) return; return showErr(form, errMsg(r, { duplicate: 'هذا الاسم مضاف مسبقًا في فريقك.', team_full: `اكتمل الحد الأقصى (${MAX} أعضاء شاملًا القائد).` }), f.name.input); }
      form.reset();
      await reloadLeader('أُضيف العضو.');
      const nf = L.boxes.roster.querySelector('.a-add input');
      if (nf) nf.focus({ preventScroll: true });
    });
    return form;
  }
  function memberEdit(m) {
    const f = memberFields(m);
    const form = h('form', { class: 'a-form a-edit', 'aria-label': 'تعديل بيانات ' + m.full_name }, h('div', { class: 'a-grid2' }, f.name, f.age, f.gname, f.gphone),
      h('div', { class: 'a-actions' }, submitBtn('حفظ', 'check'), h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { L.editing = null; paintRoster(); } })));
    bind(form, async () => {
      const v = readMember(f, form);
      if (!v) return;
      if (L.members.some(x => x.id !== m.id && lower(nameKey(x.full_name)) === lower(v.full_name))) return showErr(form, 'هذا الاسم مضاف مسبقًا في فريقك.', f.name.input);
      const r = await YB.update('team_members', { id: 'eq.' + m.id }, v, { returning: true });
      if (!wrote(r)) { if (sessionLost(r)) return; return showErr(form, errMsg(r, { duplicate: 'هذا الاسم مضاف مسبقًا في فريقك.' }), f.name.input); }
      L.editing = null;
      await reloadLeader('حُفظت بيانات العضو.');
    });
    return h('li', { class: 'a-mem' }, form);
  }

  /* --- join code */
  function paintCode() {
    const t = L.team;
    const code = t.join_code || '';
    const copy = btn('انسخ الرمز', 'file-text', 'btn-primary', async () => {
      const ok = await copyText(code);
      copy.querySelector('span').textContent = ok ? 'نُسخ الرمز' : 'تعذّر النسخ';
      say(ok ? 'نُسخ رمز الفريق.' : 'تعذّر نسخ الرمز؛ انسخه يدويًا.');
      setTimeout(() => { copy.querySelector('span').textContent = 'انسخ الرمز'; }, 2200);
    }, { 'data-fk': 'copy-code' });
    const link = new URL('register.html?join=' + encodeURIComponent(code), location.href).href, open = t.status === 'draft' || t.status === 'returned';
    const copyL = btn('انسخ الرابط', 'link', 'btn-ghost', async () => {
      const ok = await copyText(link);
      copyL.querySelector('span').textContent = ok ? 'نُسخ الرابط' : 'تعذّر النسخ';
      say(ok ? 'نُسخ رابط الفريق.' : 'تعذّر نسخ الرابط.');
      setTimeout(() => { copyL.querySelector('span').textContent = 'انسخ الرابط'; }, 2200);
    }, { 'data-fk': 'copy-link' });
    const share = h('a', { class: 'btn btn-primary btn-sm', target: '_blank', rel: 'noopener', 'data-share': '',
      href: `https://wa.me/?text=${encodeURIComponent(`انضم إلى فريقنا في مسابقة ينابيع واكتب بياناتك من هنا:\n${link}`)}` }, icon('send'), h('span', { text: 'أرسل الرابط عبر واتساب' }));
    const regen = armed(btn('رمز جديد', 'repeat', 'btn-ghost', () => {}, { 'data-fk': 'regen' }), 'اضغط مرة أخرى: سيتوقف الرمز القديم', async () => {
      const r = await YB.rpc('regenerate_join_code', { team_id: t.team_id });
      if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
      await reloadLeader('أُنشئ رمز جديد، وتوقف الرمز القديم.');
    });
    put(L.boxes.code, 
      open ? h('div', { class: 'a-invite', 'data-invite': '' }, h('h3', {}, icon('users'), h('span', { text: 'كل عضو يكتب بياناته' })),
        h('p', { class: 'a-lead', text: 'أرسل الرابط إلى أعضاء فريقك. يكتب كل واحد اسمه وعمره ورقمه، فيظهر في القائمة وحده.' }), h('div', { class: 'a-actions' }, share, copyL)) : null,
      h('h3', { id: 'l-code-h' }, icon('lock'), h('span', { text: 'رمز الانضمام' })),
      h('p', { class: 'a-code', dir: 'ltr', 'aria-label': 'رمز الفريق: ' + code.split('').join(' '), 'data-code': '', text: code }),
      h('p', { class: 'a-lead', text: 'لأعضاء الفريق وأولياء أمورهم فقط، ولا يُنشر علنًا. يدخله العضو مع اسمه كما في القائمة، وولي الأمر مع اسم ابنه.' }),
      h('div', { class: 'a-actions' }, copy, regen));
  }

  /* --- print the registration form pre-filled */
  function paintPrint() {
    const msg = h('p', { class: 'a-err', role: 'alert', hidden: true });
    const xStatus = h('p', { class: 'a-hint', role: 'status', 'aria-live': 'polite', 'data-xlsx-status': '' });
    const xbtn = btn('نزّل ملف Excel لفريقك', 'file-text', 'btn-ghost', () => saveWorkbook(xbtn, leaderWorkbook, `yanabee-team-${stamp()}.xlsx`, xStatus), { 'data-fk': 'xlsx-team' });
    put(L.printBox, 
      h('h3', {}, icon('printer'), h('span', { text: 'استمارة التسجيل جاهزة' })),
      h('p', { class: 'a-lead', text: 'نملأ لك استمارة التسجيل بما أدخلته هنا، فتراجعها وتطبعها مع موافقات أولياء الأمور. تُحفظ المسودة على هذا الجهاز فقط.' }),
      h('div', { class: 'a-actions' }, btn('اطبع الاستمارة جاهزة', 'printer', 'btn-primary', () => {
        if (!writeDraft()) { msg.textContent = 'تعذّر حفظ المسودة في هذا المتصفح، فلا يمكن تعبئة الاستمارة تلقائيًا.'; msg.hidden = false; say(msg.textContent); return; }
        location.href = 'register.html';
      }, { 'data-fk': 'print-form' }), xbtn), msg, xStatus);
  }
  function writeDraft() {
    const t = L.team, p = L.profile || {};
    const lead = L.members.find(m => m.is_leader) || L.members[0];
    if (!t || !lead) return false;
    let old = null;
    try { old = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { old = null; }
    const keep = old && old.f && old.f.team === t.team_name ? old.f : {};
    const phone = p.phone || lead.guardian_phone || '';
    const f = Object.assign({}, keep, { team: t.team_name, leader: lead.full_name, phone, email: p.email || '', area: t.area || '' });
    const m = [lead].concat(L.members.filter(x => x !== lead)).slice(0, MAX).map((x, i) => ({
      n: x.full_name, a: x.age === null || x.age === undefined ? '' : String(x.age), c: (i === 0 ? (x.guardian_phone || phone) : x.guardian_phone) || ''
    }));
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ f, m, by: 'account' })); return true; } catch (e) { return false; }
  }

  /* ------------------------------------------------------------------ MEMBER */
  const M = { rows: [], roster: [] };
  function joinForm(kind) {
    const isMember = kind === 'member';
    const code = field({ label: 'رمز الفريق', name: 'code', required: true, max: 12, dir: 'ltr', spell: false, cap: 'characters', cls: 'a-codefield', placeholder: 'مثال: K7M2QX', hint: 'يعطيه لك قائد الفريق.' });
    const nm = field({ label: isMember ? 'اسمك كما كتبه القائد' : 'اسم ابنك أو ابنتك كما كتبه القائد', name: 'name', required: true, max: 80, hint: isMember ? 'اكتب اسمك الثلاثي تمامًا كما هو في قائمة الفريق.' : 'اكتب الاسم الثلاثي تمامًا كما هو في قائمة الفريق.' });
    code.input.addEventListener('input', () => { const p = code.input.selectionStart; code.input.value = code.input.value.toUpperCase(); try { code.input.setSelectionRange(p, p); } catch (e) { /* ignore */ } });
    const form = h('form', { class: 'a-form', 'aria-label': isMember ? 'الانضمام إلى فريق' : 'ربط ابن أو ابنة' }, code, nm,
      h('div', { class: 'a-actions' }, submitBtn(isMember ? 'انضم إلى الفريق' : 'اربط الحساب', 'user-check')));
    const over = isMember
      ? { team_not_found: 'رمز الفريق غير صحيح. تأكد منه مع قائد فريقك.', name_not_in_roster: 'لم نجد هذا الاسم في قائمة الفريق. اكتبه تمامًا كما كتبه قائد الفريق (الاسم الثلاثي).', already_linked: 'هذا الاسم مرتبط بحساب آخر، أو أن حسابك مرتبط بفريق بالفعل. إن كان ذلك خطأً فاطلب من قائد الفريق فكّ الارتباط.' }
      : { team_not_found: 'رمز الفريق غير صحيح. تأكد منه مع قائد الفريق.', name_not_in_roster: 'لم نجد هذا الاسم في قائمة الفريق. اكتب اسم ابنك أو ابنتك تمامًا كما كتبه القائد.', already_linked: 'هذا الابن أو الابنة مرتبط بحسابك بالفعل.' };
    bind(form, async () => {
      const c = code.input.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase(), n = nameKey(nm.input.value);
      if (c.length < 4) return showErr(form, 'اكتب رمز الفريق كاملًا.', code.input);
      if (n.length < 2) return showErr(form, 'اكتب الاسم كما كتبه القائد.', nm.input);
      showErr(form, '');
      const r = await YB.rpc(isMember ? 'join_team' : 'link_child', isMember ? { code: c, member_name: n } : { code: c, child_name: n });
      if (!r.ok) { if (sessionLost(r)) return; return showErr(form, errMsg(r, over), ['name_not_in_roster', 'already_linked'].includes(r.error) ? nm.input : code.input); }
      code.input.value = ''; nm.input.value = '';
      S.flash = isMember ? 'تم ربط حسابك بالفريق.' : r.data && r.data.pending
        ? 'أُرسل طلبك إلى قائد الفريق ليؤكد أنك ولي أمر الطفل. يصلك تنبيه حين يؤكده، ثم تظهر بياناته هنا.' : 'تم ربط حسابك بالطفل.';
      route({ focus: true });
    });
    return form;
  }
  const consentBlock = status => {
    const got = status === 'received';
    return h('div', { class: 'a-consent' }, chip(got ? 'استُلمت موافقة ولي الأمر' : 'لم تُستلم موافقة ولي الأمر بعد', got ? 'ok' : 'sun'),
      h('p', { class: 'a-hint' }, got ? 'سجّلت الإدارة أو قائد الفريق استلام الموافقة الورقية.' : (W.consentNote ? W.consentNote + ' ' : '') + 'تتغيّر الحالة هنا بعد أن يستلم القائد أو الإدارة النسخة الورقية.',
        ' ', h('a', { href: 'register.html#c-consent', text: W.consentTitle || 'موافقة ولي الأمر' })));
  };
  async function viewMember(profile, seq) {
    const sh = shell(profile);
    sh.body.append(skeleton());
    mount(sh.el, S.focusNext);
    const r = await YB.rpc('my_team');
    if (seq !== S.seq) return;
    if (!r.ok) { if (sessionLost(r)) return; put(sh.body, errorBlock(YB.errorText(r), () => { put(sh.body, skeleton()); route(); })); return; }
    const row = (Array.isArray(r.data) ? r.data : []).find(x => x.my_role === 'member');
    if (!row) {
      put(sh.body, h('section', { class: 'a-card' }, h('h3', {}, icon('users'), h('span', { text: 'انضم إلى فريقك' })),
        h('p', { class: 'a-lead', text: 'اطلب من قائد فريقك رمز الفريق، ثم اكتبه هنا مع اسمك كما كتبه في قائمة الفريق.' }), joinForm('member')), seekCard('seek'), mySeasonsCard(), programmesCard(), strongMentorCard());
      return;
    }
    const ro = await read('my_roster', { select: 'member_id,team_id,full_name,is_leader,joined,is_me,consent_status', filter: { team_id: 'eq.' + row.team_id }, order: 'full_name.asc' });
    if (seq !== S.seq) return;
    const roster = ro.ok ? (ro.data || []) : [];
    const me = roster.find(x => x.is_me);
    const box = scheduleBox({ id: row.team_id, name: row.team_name });
    const mday = matchDayCard(row.team_id, row.team_name, 'member');
    const mHero = heroCard({ name: profile.full_name, sub: `عضو في ${/^فريق\s/.test(row.team_name) ? '' : 'فريق '}${row.team_name}`, teamId: row.team_id, teamName: row.team_name, actions: [
      ['رحلتي', 'route', () => goSec('journey'), 'journey'], ['مباريات فريقي', 'trophy', () => goSec('matches'), 'matches'], ['الأخبار', 'megaphone', () => goSec('feed'), 'feed'], ['أعضاء فريقي', 'users', () => goSec('team'), 'team']] });
    const mStaff = staffCard(row.team_id), mRun = runCard(row.team_id, row.team_name), mPulse = pulseCard(), mPoints = pointsCard(), mOpp = oppCard(row.team_id, row.team_name), mChs = chessCard(row.team_id, row.team_name), mHft = hifzTeamCard(row.team_id), mCal = calCard({ teamId: row.team_id, teamName: row.team_name, teamStatus: row.status });
    const mChat = teamChat({ teamId: row.team_id, teamName: row.team_name, fk: 'tchat' });
    const mBadges = badgesCard({ teamId: row.team_id, teamName: row.team_name, status: row.status, roster: () => ({ members: ro.ok ? roster.length : null, minors: null, got: null }) });
    const mv = [
      announceFeed(),
      scoresCard(),
      h('section', { class: 'a-card a-teamcard' }, h('div', { class: 'a-team-top' }, h('div', { class: 'a-team-id' }, teamMark(row.team_id), h('div', {}, h('h3', { text: row.team_name }), row.area ? h('small', { class: 'a-hint', text: row.area }) : null)), statusChip(row.status)),
        h('p', { class: 'a-lead', text: 'أنت عضو في هذا الفريق.' })),
      h('section', { class: 'a-card' }, h('h3', {}, icon('users'), h('span', { text: 'أعضاء الفريق' })),
        ro.ok ? h('ul', { class: 'a-names a-names-roster' }, roster.map(x => h('li', {}, h('span', { text: x.full_name }), x.is_leader ? chip('قائد', 'brand') : null, x.is_me ? chip('أنا', 'ok') : null)))
          : h('p', { class: 'a-empty', text: 'تعذّر تحميل أسماء الفريق الآن.' })),
      h('section', { class: 'a-card' }, h('h3', {}, icon('user-check'), h('span', { text: 'موافقة ولي الأمر' })),
        me ? consentBlock(me.consent_status) : h('p', { class: 'a-empty', text: 'لا تتوفر حالة الموافقة الآن.' })),
      teamDates(row.team_id, row.status, false),
      row.status === 'approved' ? teamSubsView(row.team_id, row.team_name) : null,
      box.node];
    dashLayout([
      { key: 'home', label: 'نظرة عامة', icon: 'chart', nodes: [mHero, mday, nextCard(memberNext(row, ro.ok ? me : null)), adSlotCard(), feedbackCard(), mySeasonsCard(), programmesCard(), strongMentorCard(), ...(() => { const sc = startCard(); return [sc, myWeekCard(() => !sc.hidden)]; })(), memberTiles(row), mv[2], mStaff, mRun, mOpp, matchStaffCard(row.team_id), mChs, mHft, awardsCard(row.team_id), mBadges, mCal, mv[1], mPulse, mv[0], mv[4]] },
      { key: 'journey', label: 'رحلتي', icon: 'route', nodes: [themeCard(), journeyCard(), pledgeCard(), deedCard(), surahCard(), myMilestonesCard(), myHonoursCard(), attendMineCard(), teamBoardCard(row.team_id), raceCard(row.team_id), mPoints, honorsCard(), certCard(false), toolsCard(false)] },
      chatGroup([mChat]),
      feedGroup(),
      albumsGroup({}),
      { key: 'matches', label: 'المباريات والمواعيد', icon: 'trophy', one: true, nodes: [mv[5], mv[7], placesCard()] },
      { key: 'team', label: 'الفريق', icon: 'users', nodes: [mv[3], teamLinksView(row.team_id), seekCard('seek')] },
      { key: 'projects', label: 'المشاريع والمبادرات', icon: 'image', one: true, nodes: [mv[6]] },
      libraryGroup()]);
    startSchedule([box]);
    mday.start();
    [mChat, mHero, mStaff, mRun, mBadges, mPulse, mPoints, mOpp, mChs, mHft, mCal].forEach(x => x.start());
  }

  /* ------------------------------------------------------------------ PARENT */
  async function viewParent(profile, seq) {
    const sh = shell(profile);
    sh.body.append(skeleton());
    mount(sh.el, S.focusNext);
    const r = await read('my_children', { select: 'member_id,full_name,consent_status,team_id,team_name,team_area,team_status', order: 'full_name.asc' });
    if (seq !== S.seq) return;
    if (!r.ok) { if (sessionLost(r.error)) return; put(sh.body, errorBlock(YB.errorText(r.error), () => { put(sh.body, skeleton()); route(); })); return; }
    const kids = r.data || [];
    const jd = judgeDesk('pjdg');
    jd.start();
    const mday = kids.length ? matchDayCard(kids[0].team_id, kids[0].team_name, 'parent') : null;
    const k0 = kids[0];
    const pHero = heroCard({ name: profile.full_name, sub: k0 ? `ولي أمر في ${/^فريق\s/.test(k0.team_name) ? '' : 'فريق '}${k0.team_name}` : 'اربط ابنك أو ابنتك لتتابع فريقه من هنا.', teamId: k0 && k0.team_id, teamName: k0 && k0.team_name, actions: [
      k0 ? ['موافقتي', 'user-check', () => goCard(root.querySelector('[data-child]')), 'consent'] : null, k0 ? ['المباريات', 'trophy', () => goSec('matches'), 'matches'] : null,
      ['الأخبار', 'megaphone', () => goSec('feed'), 'feed'], ['اربط ابنًا أو ابنة', 'users', () => goSec('link'), 'link']] });
    const pExtra = k0 ? [staffCard(k0.team_id), runCard(k0.team_id, k0.team_name), oppCard(k0.team_id, k0.team_name), chessCard(k0.team_id, k0.team_name), hifzTeamCard(k0.team_id), badgesCard({ teamId: k0.team_id, teamName: k0.team_name, status: k0.team_status }),
      calCard({ teamId: k0.team_id, teamName: k0.team_name, teamStatus: k0.team_status })] : [];
    const pPulse = pulseCard(), pPoints = pointsCard();
    const home = [pHero, linkWaitCard(), mday, nextCard(parentNext(kids)), adSlotCard(), parentTiles(kids), feedbackCard(), mySeasonsCard(), programmesCard({ noApply: true }), strongMentorCard(), kids.length ? themeCard() : null, kids.length ? surveyCard() : null, kids.length ? childJourneyCard() : null, kids.length ? parentWeekCard() : null, kids.length ? myHonoursCard() : null, kids.length ? attendMineCard() : null, kids.length ? matchStaffCard(kids[0].team_id) : null, kids.length ? awardsCard(kids[0].team_id) : null, kids.length ? raceCard(kids[0].team_id) : null, ...pExtra, scoresCard(), pPulse, announceFeed()];
    const nodes = home, games = [];
    const boxes = [];
    if (!kids.length) nodes.push(h('p', { class: 'a-empty a-card', text: 'لم تربط أي ابن أو ابنة بعد. اكتب رمز الفريق واسم الطفل أدناه.' }));
    kids.forEach(k => {
      nodes.push(h('section', { class: 'a-card a-child', 'data-child': k.member_id },
        h('div', { class: 'a-team-top' }, h('div', { class: 'a-team-id' }, teamMark(k.team_id), h('div', {}, h('h3', { text: k.full_name }), h('small', { class: 'a-hint', text: `فريق ${k.team_name}` + (k.team_area ? ` · ${k.team_area}` : '') }))), statusChip(k.team_status)),
        consentBlock(k.consent_status)));
    });
    const seen = {}, rooms = [];
    kids.forEach(k => {
      if (seen[k.team_id]) return;
      seen[k.team_id] = 1;
      rooms.push(teamChat({ teamId: k.team_id, teamName: k.team_name, fk: 'tchat' + rooms.length, lead: 'ترى هنا ما يكتبه الفريق لتطمئن. أنت تقرأ ولا تكتب، وتستطيع التبليغ عن أي رسالة.' }));
      const b = scheduleBox({ id: k.team_id, name: k.team_name });
      boxes.push(b);
      games.push(teamDates(k.team_id, k.team_status, false), k.team_status === 'approved' ? teamSubsView(k.team_id, k.team_name) : null, b.node, teamLinksView(k.team_id));
    });
    const link = h('section', { class: 'a-card' }, h('h3', {}, icon('user-check'), h('span', { text: kids.length ? 'اربط ابنًا أو ابنة آخر' : 'اربط ابنك أو ابنتك' })),
      h('p', { class: 'a-lead', text: 'اطلب من قائد الفريق رمز الفريق، واكتب اسم الطفل كما كتبه في القائمة.' }), joinForm('parent'));
    dashLayout([
      { key: 'home', label: 'نظرة عامة', icon: 'chart', nodes: home },
      rooms.length ? chatGroup(rooms) : null,
      feedGroup(),
      albumsGroup({}),
      { key: 'judge', label: 'التحكيم', icon: 'scale', one: true, nodes: [jd.el] },
      { key: 'matches', label: 'المباريات والمشاريع', icon: 'trophy', one: true, nodes: games.concat([placesCard()]) },
      { key: 'link', label: 'ربط ابن أو ابنة', icon: 'user-check', nodes: [link, guardianSeekCard('gseek')] },
      { key: 'guide', label: 'المسابقة والنقاط', icon: 'route', nodes: [journeyCard(), pPoints, honorsCard(), kids.length ? certCard(false) : null, toolsCard(false)] },
      libraryGroup(), adsGroup()]);
    startSchedule(boxes);
    rooms.forEach(r => r.start());
    if (mday) mday.start();
    [pHero, pPulse, pPoints, ...pExtra].forEach(x => x.start());
  }

  /* ------------------------------------------------------------------ SOCIAL (migration 0011): the news feed, customization,
     the leader handover and the admin's statistics. The admin publishes at once; a team leader's post waits for the admin
     (who also checks the parents' consent for any photo). Everyone signed in reacts; comments are for grown-ups unless the
     admin lets members comment. A child never shows a photo of themselves: initials in the team's color. */
  const FEED_BUCKET = 'yanabee-feed', AV_BUCKET = 'yanabee-avatars', FEED_PHOTOS = 4, FEED_MAX = 1500;
  const REACT = [['clap', '👏', 'تصفيق'], ['heart', '❤️', 'أحببته'], ['dua', '🤲', 'دعاء'], ['strong', '💪', 'قوة']];
  const PALETTE = { teal: ['فيروزي', '#0a7680'], blue: ['أزرق', '#1f63b8'], green: ['أخضر', '#1d7a37'], amber: ['عنبري', '#8a5a00'],
    orange: ['برتقالي', '#b3461a'], red: ['أحمر', '#b3302f'], purple: ['بنفسجي', '#5b3fb5'], pink: ['وردي', '#a8326a'] };
  const BADGES = { star: ['نجمة', '⭐'], moon: ['هلال', '🌙'], sun: ['شمس', '☀️'], leaf: ['ورقة', '🌿'], book: ['كتاب', '📖'],
    ball: ['كرة', '⚽'], chess: ['شطرنج', '♟️'], bolt: ['برق', '⚡'], heart: ['قلب', '💚'], shield: ['درع', '🛡️'] };
  // «تنبيهات على هذا الهاتف» (migration 0013): Web Push, chosen per phone. The same rows as «الإشعارات» (the groups
  // above apply), sent by the yb-push edge function. On iPhone the browser offers it only inside the installed app.
  const b64bytes = s => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
  function phonePushBox() {
    const box = h('div', { class: 'a-push', 'data-push': '' });
    const st = h('p', { class: 'a-hint', role: 'status', 'aria-live': 'polite', 'data-push-status': '' });
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise(res => setTimeout(() => res(null), 4000))]).catch(() => null);
    const title = () => h('b', { class: 'a-l', text: 'تنبيهات على هذا الهاتف' });
    const say2 = t => { st.textContent = t; if (t) say(t); };
    async function paint() {
      if (YB.isShared && YB.isShared()) { put(box, title(), h('p', { class: 'a-hint', 'data-push-shared': '', text: 'لا تُفعَّل التنبيهات على جهاز مشترك، كي لا تصل إشعاراتك إلى من يستعمله بعدك.' })); return; }
      if (!supported) {
        const ios = window.YBPWA && window.YBPWA.state() === 'ios';
        put(box, title(), h('p', { class: 'a-hint', text: ios ? 'على iPhone وiPad: ثبّت ينابيع على الشاشة الرئيسية أولًا (من «المزيد» ← «ثبّت ينابيع على هاتفك»)، ثم افتحه من هناك وفعّل التنبيهات.' : 'هذا المتصفح لا يدعم التنبيهات على الهاتف.' }),
          window.YBPWA && window.YBPWA.state() === 'ios' ? btn('كيف أثبّته؟', 'download', 'btn-ghost', () => window.YBPWA.install(), { 'data-fk': 'cpush-ios' }) : null);
        return;
      }
      const reg = await ready();
      const cur = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
      const m = await YB.rpc('yb_push_mine', { endpoint: cur ? cur.endpoint : null });
      const d = m.ok ? m.data : null;
      if (!d) { put(box, title(), h('p', { class: 'a-hint', text: 'تعذّرت معرفة حالة التنبيهات الآن.' })); return; }
      if (!d.ready) { put(box, title(), h('p', { class: 'a-hint', text: 'لم تُفعَّل تنبيهات الهاتف على الموقع بعد.' })); return; }
      if (!d.allowed) { put(box, title(), h('p', { class: 'a-hint', text: 'تحتاج موافقة ولي أمرك أولًا (النموذج الورقي لدى قائد فريقك، أو موافقته من حسابه).' })); return; }
      if (!reg) { put(box, title(), h('p', { class: 'a-hint', text: 'افتح الموقع من جديد (أو من التطبيق المثبّت) ثم فعّل التنبيهات.' })); return; }
      const id = uid('f');
      const on = !!(cur && d.this_phone);
      const cb = h('input', { type: 'checkbox', id, role: 'switch', checked: on, 'data-fk': 'cpush' });
      cb.addEventListener('change', async () => {
        cb.disabled = true;
        try {
          if (cb.checked) {
            const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
            if (perm !== 'granted') { cb.checked = false; say2(perm === 'denied' ? 'التنبيهات ممنوعة في إعدادات المتصفح لهذا الموقع. اسمح بها من الإعدادات ثم أعد المحاولة.' : 'لم تسمح بالتنبيهات.'); return; }
            const k = await YB.rpc('yb_push_key', {});
            if (!k.ok || !k.data) { cb.checked = false; say2('تعذّر تفعيل التنبيهات الآن.'); return; }
            const sub = cur || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64bytes(k.data) });
            const r = await YB.rpc('yb_push_subscribe', { sub: sub.toJSON() });
            const bad = rpcFail(r);
            if (bad) { cb.checked = false; if (!cur) sub.unsubscribe().catch(() => {}); if (sessionLost(bad)) return; say2(errMsg(bad)); return; }
            say2('ستصلك التنبيهات على هذا الهاتف حتى والموقع مغلق.');
          } else {
            if (cur) { await YB.rpc('yb_push_unsubscribe', { endpoint: cur.endpoint }); await cur.unsubscribe().catch(() => {}); }
            say2('أُوقفت التنبيهات على هذا الهاتف.');
          }
        } catch (e) { cb.checked = !cb.checked; say2('تعذّر تغيير التنبيهات على هذا الهاتف.'); }
        finally { cb.disabled = false; paint(); }
      });
      put(box, title(), h('label', { class: 'a-check', for: id }, cb, h('span', { text: on ? 'مفعّلة: تصلك حتى والموقع مغلق' : 'شغّلها لتصلك والموقع مغلق' })),
        d.phones > (on ? 1 : 0) ? h('p', { class: 'a-hint', text: `مفعّلة على ${d.phones} ${d.phones === 1 ? 'جهاز' : 'أجهزة'} لحسابك.` }) : null, st);
    }
    paint();
    return box;
  }
  const NOTE_GROUPS = [['matches', 'المباريات والنتائج والمواعيد'], ['projects', 'المشاريع والمبادرات'], ['announcements', 'الإعلانات'], ['feed', 'الأخبار والتعليقات على منشوراتي'], ['chat', 'غرفة الفريق']];
  const SIZES = { m: 'عادي', l: 'كبير', xl: 'أكبر' };
  const THEMES = { auto: 'مثل جهازي', light: 'فاتح', dark: 'داكن' };
  const POST_ERR = { too_fast: 'نشرت قبل لحظات. انتظر قليلًا ثم انشر.', too_many: 'لديك خمسة أخبار تنتظر موافقة المشرف. انتظر حتى يراجعها.',
    no_team: 'تحتاج فريقًا لتنشر أخباره.', too_many_photos: 'أربع صور على الأكثر في الخبر.', bad_photo: 'تعذّر ربط إحدى الصور. احذفها وأعد اختيارها.' };
  const CMT_ERR = { too_fast: 'علّقت قبل لحظات. انتظر ثواني قليلة.', chat_muted: 'أوقفت الإدارة تعليقاتك مؤقتًا؛ يمكنك القراءة فقط.',
    contact_not_allowed: 'لا تُكتب أرقام الهواتف ولا البريد في التعليقات، حفاظًا على الجميع.', not_found: 'هذا الخبر لم يعد متاحًا.' };

  function timeAgo(iso) {
    const t = Date.parse(iso || '');
    if (!Number.isFinite(t)) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'الآن';
    if (s < 3600) { const m = Math.round(s / 60); return m === 1 ? 'قبل دقيقة' : m === 2 ? 'قبل دقيقتين' : m <= 10 ? `قبل ${m} دقائق` : `قبل ${m} دقيقة`; }
    if (s < 86400) { const hh = Math.round(s / 3600); return hh === 1 ? 'قبل ساعة' : hh === 2 ? 'قبل ساعتين' : hh <= 10 ? `قبل ${hh} ساعات` : `قبل ${hh} ساعة`; }
    if (s < 172800) return 'أمس';
    try { return new Date(t).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' }); } catch (e) { return ''; }
  }
  // a round picture, or the first letter on the team's color (always for a child)
  function avatarEl(name, path, color, cls) {
    const c = (PALETTE[color] || PALETTE.teal)[1];
    const el = h('span', { class: 'a-av' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true', style: `--av:${c}`, text: (String(name || '?').trim().charAt(0) || '?') });
    if (path) photoUrls([path], AV_BUCKET).then(u => { if (u[path]) put(el, h('img', { src: u[path], alt: '', loading: 'lazy', decoding: 'async' })); });
    return el;
  }

  /* --- an own accent colour (0029): made dark enough for white text in the light theme, light enough in the dark one */
  const hexRgb = x => /^#[0-9a-f]{6}$/i.test(x || '') ? [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)) : null;
  const lumOf = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const contrastOf = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const mixRgb = (c, t, k) => c.map((v, i) => Math.round(v + (t[i] - v) * k));
  const rgbHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  function ownAccent(hex) {
    const c = hexRgb(hex);
    if (!c) return null;
    const W = [255, 255, 255], K = [0, 0, 0], DS = [0x17, 0x1e, 0x21], DI = [0x03, 0x17, 0x1c];
    let l = c, k = 0;
    while (contrastOf(l, W) < 4.6 && k < 1) { k += 0.05; l = mixRgb(c, K, k); }
    let d = c; k = 0;
    while ((contrastOf(d, DS) < 4.6 || contrastOf(d, DI) < 4.6) && k < 1) { k += 0.05; d = mixRgb(c, W, k); }
    return { light: rgbHex(l), light2: rgbHex(mixRgb(l, K, 0.22)), dark: rgbHex(d), dark2: rgbHex(mixRgb(d, W, 0.35)), adjusted: rgbHex(l) !== rgbHex(c) };
  }
  function paintOwnAccent(hex) {
    const a = ownAccent(hex);
    let st = document.getElementById('yb-own-acc');
    if (!a) { if (st) st.remove(); return null; }
    if (!st) { st = document.createElement('style'); st.id = 'yb-own-acc'; document.head.append(st); }
    st.textContent = `html.acc-own{--brand:${a.light};--brand-2:${a.light2};--accent:${a.light}}html.acc-own[data-theme=dark]{--brand:${a.dark};--brand-2:${a.dark2};--accent:${a.dark}}`;
    return a;
  }
  /* --- the language of the account pages (0029): English is a dictionary layer (js/i18n-en.js) over the Arabic page;
     going back to Arabic reloads the page so every text is the original again */
  function setLang(l) {
    const de = document.documentElement;
    if (l === 'en') {
      de.lang = 'en'; de.dir = 'ltr';
      if (window.YB_EN) { window.YB_EN.start(); return; }
      if (document.getElementById('yb-en-js')) return;
      const sc = document.createElement('script');
      sc.id = 'yb-en-js'; sc.src = 'js/i18n-en.js';
      sc.onload = () => { if (window.YB_EN && document.documentElement.lang === 'en') window.YB_EN.start(); };
      document.head.append(sc);
    } else if (de.lang === 'en') location.reload();
  }

  /* --- personal settings (yb_my_prefs / yb_save_prefs): theme, accent, text size, hidden sections, notifications, picture */
  async function loadPrefs() {
    let r;
    try { r = await YB.rpc('yb_my_prefs', {}); } catch (e) { r = null; }
    applyPrefs(r && r.ok && r.data && typeof r.data === 'object' ? r.data : null);
  }
  function applyPrefs(p) {
    S.prefs = p || { theme: 'auto', accent: 'teal', text_size: 'm', hidden_sections: [], notify_off: [], avatar_path: null, can_avatar: false,
      lang: 'ar', density: 'comfy', layout: 'grid', corners: 'square', accent_hex: null, section_order: [] };
    const de = document.documentElement;
    Object.keys(PALETTE).forEach(k => de.classList.toggle('acc-' + k, k === S.prefs.accent && k !== 'teal'));
    ['l', 'xl'].forEach(k => de.classList.toggle('ts-' + k, S.prefs.text_size === k));
    // 0029: density, layout, corners, an own colour, the language of the account pages
    const own = paintOwnAccent(S.prefs.accent_hex);
    [['dens-compact', S.prefs.density === 'compact'], ['lay-list', S.prefs.layout === 'list'], ['cor-round', S.prefs.corners === 'round'], ['acc-own', !!own]]
      .forEach(([c, on]) => de.classList.toggle(c, on));
    if (p) setLang(S.prefs.lang);
    if (p && S.prefs.theme && S.prefs.theme !== 'auto') {
      de.dataset.theme = S.prefs.theme;
      try { localStorage.setItem('yanabee-theme', S.prefs.theme); } catch (e) { /* storage blocked */ }
    } else if (p) {
      try { localStorage.removeItem('yanabee-theme'); } catch (e) { /* storage blocked */ }
      de.dataset.theme = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  }
  async function savePref(patch, done) {
    const r = await YB.rpc('yb_save_prefs', { p: patch });
    if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return false; say(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return false; }
    applyPrefs(r.data.prefs);
    if (done) say(done);
    return true;
  }
  function settingsPanel(profile, onAvatar) {
    const P = () => S.prefs || {};
    const el = h('section', { class: 'a-card a-cust', hidden: true, 'aria-labelledby': 'cust-h', 'data-settings': '' });
    const status = h('p', { class: 'a-hint', role: 'status', 'data-cust-status': '' });
    const saved = msg => { status.textContent = msg || 'حُفظ.'; };
    const radios = (name, legend, opts, current, onPick, cls) => h('fieldset', { class: 'a-cust-set ' + (cls || '') }, h('legend', { text: legend }),
      h('div', { class: 'a-cust-opts' }, Object.keys(opts).map(k => {
        const o = opts[k];
        const inp = h('input', { type: 'radio', name, value: k, checked: k === current, 'data-fk': name + '-' + k });
        inp.addEventListener('change', () => { if (inp.checked) onPick(k); });
        return h('label', { class: 'a-cust-opt' + (o.sw ? ' sw' : ''), style: o.sw ? `--sw:${o.sw}` : null }, inp,
          o.sw ? h('span', { class: 'a-swd', 'aria-hidden': 'true' }) : null, h('span', { class: o.sw ? 'a-sr' : '', text: o.label }));
      })));
    function paint() {
      const p = P();
      const theme = radios('cth', 'المظهر', Object.fromEntries(Object.keys(THEMES).map(k => [k, { label: THEMES[k] }])), p.theme || 'auto',
        async k => { if (await savePref({ theme: k })) saved('حُفظ المظهر.'); });
      const accent = radios('cac', 'لون لوحتي', Object.fromEntries(Object.keys(PALETTE).map(k => [k, { label: PALETTE[k][0], sw: PALETTE[k][1] }])), p.accent || 'teal',
        async k => { if (await savePref({ accent: k })) saved('حُفظ اللون.'); }, 'swatches');
      const size = radios('csz', 'حجم الخط', Object.fromEntries(Object.keys(SIZES).map(k => [k, { label: SIZES[k] }])), p.text_size || 'm',
        async k => { if (await savePref({ text_size: k })) saved('حُفظ حجم الخط.'); });
      // 0029
      const has29 = 'lang' in p;
      const lang = radios('cln', 'لغة حسابي', { ar: { label: 'العربية' }, en: { label: 'English' } }, p.lang || 'ar',
        async k => { if (await savePref({ lang: k })) saved(k === 'en' ? 'Saved. Your account pages are now in English.' : 'حُفظت اللغة.'); });
      const density = radios('cdn', 'المسافات', { comfy: { label: 'مريحة' }, compact: { label: 'متقاربة' } }, p.density || 'comfy',
        async k => { if (await savePref({ density: k })) saved('حُفظت المسافات.'); });
      const layout = radios('cly', 'عرض البطاقات', { grid: { label: 'شبكة' }, list: { label: 'عمود واحد' } }, p.layout || 'grid',
        async k => { if (await savePref({ layout: k })) saved('حُفظ عرض البطاقات.'); });
      const corners = radios('ccr', 'الزوايا', { square: { label: 'حادة' }, round: { label: 'دائرية' } }, p.corners || 'square',
        async k => { if (await savePref({ corners: k })) saved('حُفظ شكل الزوايا.'); });
      // the sections of this screen (the overview always stays)
      const secs = (S.lastGroups || []).filter(g => g && !['home', 'journey', 'guide', 'lead'].includes(g.key));
      const hidden = p.hidden_sections || [];
      const secBox = secs.length ? h('fieldset', { class: 'a-cust-set' }, h('legend', { text: 'أقسام لوحتي' }),
        h('p', { class: 'a-hint', text: 'أخفِ ما لا تحتاجه. تبقى «نظرة عامة» دائمًا.' }),
        h('div', { class: 'a-cust-checks' }, secs.map(g => {
          const cb = h('input', { type: 'checkbox', checked: !hidden.includes(g.key), 'data-fk': 'csec-' + g.key });
          cb.addEventListener('change', async () => {
            const now = new Set(P().hidden_sections || []);
            if (cb.checked) now.delete(g.key); else now.add(g.key);
            if (await savePref({ hidden_sections: Array.from(now) })) { saved(cb.checked ? `أُظهر «${g.label}».` : `أُخفي «${g.label}».`); if (S.lastGroups) dashLayout(S.lastGroups); }
            else cb.checked = !cb.checked;
          });
          return h('label', { class: 'a-check' }, cb, h('span', { text: g.label }));
        }))) : null;
      const off = p.notify_off || [];
      const notes = h('fieldset', { class: 'a-cust-set' }, h('legend', { text: 'التنبيهات' }),
        h('div', { class: 'a-cust-checks' }, NOTE_GROUPS.map(([k, label]) => {
          const cb = h('input', { type: 'checkbox', checked: !off.includes(k), 'data-fk': 'cnote-' + k });
          cb.addEventListener('change', async () => {
            const now = new Set(P().notify_off || []);
            if (cb.checked) now.delete(k); else now.add(k);
            if (await savePref({ notify_off: Array.from(now) })) saved(cb.checked ? `ستصلك تنبيهات «${label}».` : `لن تصلك تنبيهات «${label}».`);
            else cb.checked = !cb.checked;
          });
          return h('label', { class: 'a-check' }, cb, h('span', { text: label }));
        })),
        h('p', { class: 'a-hint', text: 'تصلك دائمًا التنبيهات المهمة: حالة الفريق، وموافقات الأهل، والتحكيم والنتائج، وقرارات الإدارة.' }), phonePushBox());
      put(el, h('div', { class: 'a-cust-h' }, h('h3', { id: 'cust-h' }, icon('sparkles'), h('span', { text: 'تخصيص حسابي' })),
          h('button', { type: 'button', class: 'a-link', text: 'إغلاق', onclick: () => el.close() })),
        // the 0029 choices show only once the database knows them (until then the server would ignore them)
        h('div', { class: 'a-cust-grid' }, h('div', {}, has29 ? lang : null, theme, accent, has29 ? ownBox() : null, size, has29 ? density : null, has29 ? layout : null, has29 ? corners : null),
          h('div', {}, pictureBox(), secBox, has29 ? orderBox(secs) : null, notes)), status);
    }
    // 0029: an own colour; the page shows the shade it will use when the chosen one is too light or too dark to read
    function ownBox() {
      const p = P();
      const cur = hexRgb(p.accent_hex) ? p.accent_hex : (PALETTE[p.accent] || PALETTE.teal)[1];
      const inp = h('input', { type: 'color', value: cur, 'data-fk': 'cown', 'aria-describedby': 'cown-h' });
      const hint = h('p', { class: 'a-hint', id: 'cown-h', 'data-cown-hint': '' });
      const tell = () => { const a = ownAccent(inp.value); hint.textContent = a && a.adjusted ? `يصعب قراءة هذا اللون، فسيُستعمل أغمق منه قليلًا (${a.light}).` : 'لون واضح يصلح للأزرار والروابط.'; };
      inp.addEventListener('input', tell);
      tell();
      return h('fieldset', { class: 'a-cust-set a-cust-own' }, h('legend', { text: 'لون من اختيارك' }),
        h('div', { class: 'a-cust-ownrow' }, inp,
          btn('استعمل هذا اللون', 'check', 'btn-ghost btn-sm', async () => { if (await savePref({ accent_hex: inp.value.toLowerCase() })) { saved('حُفظ لونك.'); paint(); focusIn('cown'); } }, { 'data-fk': 'cown-use' }),
          p.accent_hex ? btn('عُد إلى الألوان الجاهزة', 'x', 'a-link', async () => { if (await savePref({ accent_hex: null })) { saved('عاد اللون الجاهز.'); paint(); focusIn('cown'); } }, { 'data-fk': 'cown-clear' }) : null),
        hint);
    }
    // 0029: the order of the sections in the menu and on the page («نظرة عامة» stays first)
    function orderBox(secs) {
      if (!secs.length) return null;
      const order = P().section_order || [];
      const rank = g => order.includes(g.key) ? order.indexOf(g.key) : 1000;
      const list = secs.map((g, i) => [g, i]).sort((a, b) => (rank(a[0]) - rank(b[0])) || (a[1] - b[1])).map(x => x[0]);
      const move = async (i, d) => {
        const keys = list.map(g => g.key);
        const j = i + d;
        if (j < 0 || j >= keys.length) return;
        [keys[i], keys[j]] = [keys[j], keys[i]];
        if (await savePref({ section_order: keys })) {
          saved(`نُقل «${list[i].label}» ${d < 0 ? 'إلى أعلى' : 'إلى أسفل'}.`);
          if (S.lastGroups) dashLayout(S.lastGroups);
          paint(); focusIn(`cord-${d < 0 ? 'up' : 'dn'}-${list[i].key}`) || focusIn(`cord-${d < 0 ? 'dn' : 'up'}-${list[i].key}`);
        }
      };
      return h('fieldset', { class: 'a-cust-set' }, h('legend', { text: 'ترتيب الأقسام' }),
        h('p', { class: 'a-hint', text: 'تبقى «نظرة عامة» أولًا.' }),
        h('ol', { class: 'a-cust-order', 'data-cust-order': '' }, list.map((g, i) => h('li', { 'data-ord': g.key }, h('span', { text: g.label }),
          h('span', { class: 'a-cust-ob' },
            i > 0 ? h('button', { type: 'button', class: 'a-ibtn', 'aria-label': `انقل «${g.label}» إلى أعلى`, 'data-fk': 'cord-up-' + g.key, onclick: () => move(i, -1) }, icon('chevron-up')) : null,
            i < list.length - 1 ? h('button', { type: 'button', class: 'a-ibtn', 'aria-label': `انقل «${g.label}» إلى أسفل`, 'data-fk': 'cord-dn-' + g.key, onclick: () => move(i, 1) }, icon('chevron-down')) : null)))),
        order.length ? btn('الترتيب الأصلي', 'repeat', 'a-link', async () => { if (await savePref({ section_order: [] })) { saved('عاد الترتيب الأصلي.'); if (S.lastGroups) dashLayout(S.lastGroups); paint(); focusIn('cord-reset'); } }, { 'data-fk': 'cord-reset' }) : null);
    }
    const focusIn = fk => { const f = el.querySelector(`[data-fk="${fk}"]`); if (f) { f.focus({ preventScroll: true }); return true; } return false; };
    function pictureBox() {
      const p = P();
      if (!p.can_avatar) return h('div', { class: 'a-cust-set' }, h('b', { class: 'a-l', text: 'صورتك' }),
        h('div', { class: 'a-cust-pic' }, avatarEl(profile.full_name, null, 'teal', 'lg'),
          h('p', { class: 'a-hint', text: 'يظهر الحرف الأول من اسمك بلون فريقك. لا تُرفع صور الأعضاء، حفاظًا عليهم.' })));
      const pickId = uid('f');
      const pick = h('input', { id: pickId, type: 'file', accept: 'image/*', class: 'a-file-h', 'data-fk': 'cpic' });
      const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      pick.addEventListener('change', async () => {
        const f = pick.files && pick.files[0];
        pick.value = '';
        if (!f) return;
        msg.hidden = true;
        status.textContent = 'جارٍ رفع الصورة…';
        let blob;
        try { blob = await shrinkPhoto(f, 480); } catch (e) { status.textContent = ''; msg.textContent = YB.errorText(e); msg.hidden = false; return; }
        const path = `${S.uid}/${Date.now().toString(36)}.jpg`;
        const old = P().avatar_path;
        const u = await YB.upload(AV_BUCKET, path, blob, 'image/jpeg');
        if (!u.ok) { status.textContent = ''; if (sessionLost(u)) return; msg.textContent = errMsg(u); msg.hidden = false; return; }
        if (await savePref({ avatar: path })) {
          if (old && old !== path) YB.removeFiles(AV_BUCKET, [old]);
          saved('حُفظت صورتك.'); paint(); if (onAvatar) onAvatar();
        } else status.textContent = '';
      });
      const remove = p.avatar_path ? btn('أزل الصورة', 'trash', 'btn-ghost', async () => {
        const old = P().avatar_path;
        if (await savePref({ avatar: null })) { if (old) YB.removeFiles(AV_BUCKET, [old]); saved('أُزيلت صورتك.'); paint(); if (onAvatar) onAvatar(); }
      }, { 'data-fk': 'cpic-x' }) : null;
      return h('div', { class: 'a-cust-set' }, h('b', { class: 'a-l', text: 'صورتك' }),
        h('div', { class: 'a-cust-pic' }, avatarEl(profile.full_name, p.avatar_path, 'teal', 'lg'),
          h('div', {}, h('label', { for: pickId, class: 'btn btn-ghost btn-sm' }, icon('image'), h('span', { text: p.avatar_path ? 'غيّر الصورة' : 'اختر صورة' })), pick, remove,
            h('small', { class: 'a-hint', text: 'تُصغَّر على جهازك قبل الرفع. يراها من سجّل الدخول فقط.' }))), msg);
    }
    el.open = () => { paint(); el.hidden = false; const f = el.querySelector('input'); if (f) f.focus(); };
    el.close = () => { el.hidden = true; if (el.onclose) el.onclose(); };
    return el;
  }

  /* --- team identity (yb_team_style): the leader picks a color and a badge */
  function teamStyleCard(team) {
    const el = h('section', { class: 'a-card a-tstyle', 'aria-labelledby': 'tst-h', 'data-team-style': '' });
    const cur = { color: 'teal', badge: 'star', logo: null, canLogo: false };
    const tid = team.team_id || team.id;
    const preview = h('div', { class: 'a-tstyle-p', 'aria-live': 'polite' });
    const paintPreview = () => put(preview, h('span', { class: 'a-tbadge', style: `--tc:${PALETTE[cur.color][1]}` }, h('span', { 'aria-hidden': 'true', text: BADGES[cur.badge][1] }),
      h('b', { text: team.team_name || team.name || '' })), h('small', { class: 'a-hint', text: `${PALETTE[cur.color][0]} · ${BADGES[cur.badge][0]}` }));
    const group = (name, legend, opts, key) => h('fieldset', { class: 'a-cust-set' }, h('legend', { text: legend }), h('div', { class: 'a-cust-opts' + (key === 'color' ? ' swatches' : ' badges') },
      Object.keys(opts).map(k => {
        const inp = h('input', { type: 'radio', name, value: k, checked: cur[key] === k, 'data-fk': name + '-' + k });
        inp.addEventListener('change', () => { if (inp.checked) { cur[key] = k; paintPreview(); } });
        return h('label', { class: 'a-cust-opt' + (key === 'color' ? ' sw' : ' bd'), style: key === 'color' ? `--sw:${opts[k][1]}` : null }, inp,
          key === 'color' ? h('span', { class: 'a-swd', 'aria-hidden': 'true' }) : h('span', { class: 'a-bd', 'aria-hidden': 'true', text: opts[k][1] }), h('span', { class: 'a-sr', text: opts[k][0] }));
      })));
    const msg = h('p', { class: 'a-hint', role: 'status' });
    async function start() {
      let r = await read('yb_team_style', { select: 'color,badge,logo_path', filter: { team_id: 'eq.' + tid } });
      cur.canLogo = r.ok;   // the logo column arrived with migration 0014
      if (!r.ok) r = await read('yb_team_style', { select: 'color,badge', filter: { team_id: 'eq.' + tid } });
      const row = r.ok && Array.isArray(r.data) && r.data[0];
      cur.logo = (row && row.logo_path) || null;
      if (row && PALETTE[row.color]) cur.color = row.color;
      if (row && BADGES[row.badge]) cur.badge = row.badge;
      S.myColor = cur.color;
      paint();
    }
    function paint() {
      const name = 'ts';
      put(el, h('h3', { id: 'tst-h' }, icon('flag'), h('span', { text: 'هوية الفريق' })),
        h('p', { class: 'a-lead', text: 'اختر لون فريقك وشارته، وارفع شعاره إن وُجد. تظهر في بطاقة الفريق وأعلى لوحتك وعلى أخباره.' }), preview,
        group(name + 'c', 'اللون', PALETTE, 'color'), group(name + 'b', 'الشارة', BADGES, 'badge'), cur.canLogo ? logoSet() : null, msg,
        h('div', { class: 'a-actions' }, btn('احفظ هوية الفريق', 'check', 'btn-primary', async () => {
          const r = await YB.rpc('yb_set_team_style', { team_id: team.team_id || team.id, color: cur.color, badge: cur.badge });
          if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; msg.textContent = errMsg(r.ok ? { error: r.data && r.data.error } : r); return; }
          S.myColor = cur.color;
          await teamStyles(true); refreshMarks(tid);
          msg.textContent = 'حُفظت هوية الفريق.'; say(msg.textContent);
        }, { 'data-fk': 'tst-save' })));
      paintPreview();
    }
    // the team's logo (0014): a drawing or a symbol, shrunk on the device, seen by signed-in people only
    function logoSet() {
      const pickId = uid('f');
      const pick = h('input', { id: pickId, type: 'file', accept: 'image/*', class: 'a-file-h', 'data-fk': 'tlogo' });
      const lmsg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
      const lst = h('small', { class: 'a-hint', role: 'status' });
      const fail = r => { lst.textContent = ''; if (sessionLost(r)) return; lmsg.textContent = errMsg(r); lmsg.hidden = false; say(lmsg.textContent); };
      const done = async (text) => { await teamStyles(true); refreshMarks(tid); paint(); say(text); const f = el.querySelector('[data-fk="tlogo"]'); if (f) f.focus({ preventScroll: true }); };
      pick.addEventListener('change', async () => {
        const f = pick.files && pick.files[0];
        pick.value = '';
        if (!f) return;
        lmsg.hidden = true;
        lst.textContent = 'جارٍ رفع الشعار…';
        let blob;
        try { blob = await shrinkPhoto(f, 320); } catch (e) { return fail(e); }
        const path = `${tid}/${Date.now().toString(36)}.jpg`, old = cur.logo;
        const u = await YB.upload(LOGO_BUCKET, path, blob, 'image/jpeg');
        if (!u.ok) return fail(u);
        const bad = rpcFail(await YB.rpc('yb_set_team_logo', { team_id: tid, path }));
        if (bad) { YB.removeFiles(LOGO_BUCKET, [path]); return fail(bad); }
        if (old && old !== path) YB.removeFiles(LOGO_BUCKET, [old]);
        cur.logo = path;
        await done('حُفظ شعار الفريق.');
      });
      const remove = cur.logo ? btn('أزل الشعار', 'trash', 'btn-ghost', async () => {
        const old = cur.logo;
        const bad = rpcFail(await YB.rpc('yb_set_team_logo', { team_id: tid, path: null }));
        if (bad) return fail(bad);
        YB.removeFiles(LOGO_BUCKET, [old]);
        cur.logo = null;
        await done('أُزيل شعار الفريق.');
      }, { 'data-fk': 'tlogo-x' }) : null;
      return h('fieldset', { class: 'a-cust-set a-tlogo', 'data-team-logo': '' }, h('legend', { text: 'شعار الفريق' }),
        h('div', { class: 'a-cust-pic' }, teamMark(tid, 'lg'),
          h('div', {}, h('label', { for: pickId, class: 'btn btn-ghost btn-sm' }, icon('image'), h('span', { text: cur.logo ? 'غيّر الشعار' : 'ارفع شعارًا' })), pick, remove,
            h('small', { class: 'a-hint', text: 'رسمة أو رمز للفريق، لا صور أشخاص. يُصغَّر على جهازك قبل الرفع، ويراه من سجّل الدخول فقط، ويظهر مكان الشارة.' }), lst)), lmsg);
    }
    return { el, start };
  }

  /* --- the news feed */
  function feedDesk(fk) {
    const F = { posts: [], meta: null, more: false, err: '', open: new Set(), edit: null, reports: null, showReports: false };
    const el = h('section', { class: 'a-card a-feed', 'aria-labelledby': fk + '-h', 'data-feed': '' });
    const list = h('div', { class: 'a-feed-l', 'aria-live': 'polite' });
    const focusFk = k => { const f = el.querySelector(`[data-fk="${CSS.escape(k)}"]`); if (f) f.focus({ preventScroll: true }); };
    async function load(before) {
      const r = await YB.rpc('yb_feed', before ? { before, lim: 15 } : { lim: 15 });
      if (!r.ok || !r.data || typeof r.data !== 'object') { F.err = errMsg(r); if (r) sessionLost(r); return false; }
      F.err = '';
      const posts = Array.isArray(r.data.posts) ? r.data.posts : [];
      if (before) F.posts = F.posts.concat(posts.filter(x => !F.posts.some(y => y.id === x.id)));
      else { F.posts = posts; F.meta = r.data; }
      F.more = posts.length >= 15;
      return true;
    }
    async function refresh(msg, focus) { await load(); if (F.showReports) await loadReports(); paint(); if (msg) say(msg); if (focus) focusFk(focus); }
    async function loadReports() {
      const r = await YB.rpc('yb_feed_reports', {});
      F.reports = r.ok && Array.isArray(r.data) ? r.data : [];
    }
    const M = () => F.meta || {};
    function paint() {
      const m = M();
      const head = h('div', { class: 'a-feed-h' }, h('h3', { id: fk + '-h' }, icon('megaphone'), h('span', { text: 'الأخبار' })),
        btn('تحديث', 'repeat', 'btn-ghost', () => refresh('تم التحديث.', fk + '-refresh'), { 'data-fk': fk + '-refresh' }));
      const adminBar = m.admin ? adminTools() : null;
      const queue = m.admin && Array.isArray(m.queue) && m.queue.length ? h('div', { class: 'a-feed-q', 'data-feed-queue': '' },
        h('h4', {}, icon('clock'), h('span', { text: `بانتظار موافقتك (${m.queue.length})` })),
        h('p', { class: 'a-hint', text: 'أخبار القادة لا تظهر لأحد قبل أن تنشرها. تأكد أن أولياء أمور من يظهر في الصور موافقون.' }),
        m.queue.map(x => postCard(x, true))) : null;
      put(list, ...(F.posts.length ? F.posts.map(x => postCard(x, false)) : [h('p', { class: 'a-empty', text: m.can_post ? 'لا أخبار بعد. اكتب أول خبر!' : 'لا أخبار بعد. ستظهر هنا أخبار الإدارة والفرق.' })]));
      put(el, head, F.err ? h('p', { class: 'a-live-msg', role: 'alert', text: F.err }) : null, adminBar, queue,
        m.can_post ? composer() : null, list,
        F.more ? h('div', { class: 'a-actions center' }, btn('أخبار أقدم', 'chevron-down', 'btn-ghost', async () => {
          const last = F.posts.filter(x => !x.pinned).slice(-1)[0];
          if (!last) return;
          await load(last.at); paint(); focusFk(fk + '-more');
        }, { 'data-fk': fk + '-more' })) : null);
    }
    function adminTools() {
      const m = M();
      const cb = h('input', { type: 'checkbox', checked: !!m.members_comment, 'data-fk': fk + '-mc' });
      cb.addEventListener('change', async () => {
        cb.disabled = true;
        const r = await YB.rpc('yb_set_members_comment', { allow: cb.checked });
        cb.disabled = false;
        if (!r.ok) { cb.checked = !cb.checked; if (!sessionLost(r)) say(errMsg(r)); return; }
        await refresh(cb.checked ? 'صار بإمكان الأعضاء التعليق.' : 'أُوقفت تعليقات الأعضاء.', fk + '-mc');
      });
      const n = m.reports || 0;
      const repBtn = btn(n ? `بلاغات التعليقات (${n})` : 'بلاغات التعليقات', 'alert', n ? 'btn-primary' : 'btn-ghost', async () => {
        F.showReports = !F.showReports;
        if (F.showReports) await loadReports();
        paint(); focusFk(fk + '-reps');
      }, { 'data-fk': fk + '-reps', 'aria-expanded': String(F.showReports) });
      return h('div', { class: 'a-feed-admin' }, h('div', { class: 'a-feed-tools' },
        h('label', { class: 'a-check' }, cb, h('span', { text: 'السماح للأعضاء (الأطفال) بالتعليق' })), repBtn),
        F.showReports ? reportsList() : null);
    }
    function reportsList() {
      const rows = F.reports || [];
      if (!rows.length) return h('p', { class: 'a-empty', text: 'لا بلاغات مفتوحة.' });
      return h('ul', { class: 'a-feed-reps', 'data-feed-reports': '' }, rows.map(x => {
        const act = (action, done) => async () => {
          const r = await YB.rpc('yb_comment_moderate', { id: x.comment_id, action });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await refresh(done, fk + '-reps');
        };
        return h('li', { class: 'a-feed-rep' },
          h('p', {}, h('b', { text: x.author_name + ': ' }), h('span', { text: x.body })),
          h('small', { class: 'a-hint', text: `على خبر: «${x.post_snippet}» · بلاغات: ${x.reports}${(x.reasons || []).length ? ' · السبب: ' + x.reasons.join('، ') : ''}` }),
          h('div', { class: 'a-actions' },
            btn('أخفِ التعليق', 'eye', 'btn-primary', act('hide', 'أُخفي التعليق.'), { 'data-fk': 'crh-' + x.comment_id }),
            btn('أبقِه وأغلق البلاغ', 'check', 'btn-ghost', act('keep', 'أُغلق البلاغ.'), { 'data-fk': 'crk-' + x.comment_id }),
            armed(btn('أوقف كاتبه يومًا', 'lock', 'btn-ghost', null, { 'data-fk': 'crm-' + x.comment_id }), 'اضغط مرة أخرى للتأكيد', async () => {
              const r = await YB.rpc('yb_comment_mute', { id: x.comment_id, hours: 24, reason: 'بلاغ على تعليق' });
              if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
              await refresh('أُوقف الكاتب عن التعليق يومًا واحدًا.', fk + '-reps');
            })));
      }));
    }
    function composer() {
      const ed = F.edit || { id: null, body: '', photos: [], adds: [], mine: true };
      const isLeader = S.role === 'leader';
      const taId = uid('f'), pickId = uid('f');
      const ta = h('textarea', { id: taId, class: 'a-note-in a-feed-ta', rows: 3, maxlength: FEED_MAX, 'data-fk': fk + '-ta',
        placeholder: isLeader ? 'شارك خبرًا عن فريقك: تدريب، مبادرة، لحظة جميلة…' : 'اكتب خبرًا لكل المشاركين…' });
      ta.value = ed.body || '';
      const counter = h('small', { class: 'a-hint', 'aria-live': 'polite' });
      const count = () => { counter.textContent = `${String(ta.value).length} / ${FEED_MAX}`; };
      ta.addEventListener('input', count);
      const canPhoto = ed.mine !== false && !(DEMO && DEMO.active);   // the demo has no photo storage
      const pick = h('input', { id: pickId, type: 'file', accept: 'image/*', multiple: true, class: 'a-file-h', 'data-fk': fk + '-pick' });
      const strip = h('div', { class: 'a-feed-pre' });
      const ok = h('input', { type: 'checkbox', name: 'fok', 'data-fk': fk + '-ok' });
      const okRow = h('label', { class: 'a-check', hidden: true }, ok, h('span', { text: 'تأكدت أن أولياء أمور من يظهر في الصور موافقون على نشرها.' }));
      const total = () => ed.photos.length + ed.adds.length;
      function paintStrip() {
        put(strip, total() ? photoStrip(ed.photos.map(path => ({ path })).concat(ed.adds.map(a => ({ url: a.url }))), i => {
          if (i < ed.photos.length) ed.photos.splice(i, 1); else { const a = ed.adds.splice(i - ed.photos.length, 1)[0]; if (a && a.url) URL.revokeObjectURL(a.url); }
          paintStrip();
        }, 'الخبر', FEED_BUCKET) : null);
        okRow.hidden = !(isLeader && total());
        pick.disabled = total() >= FEED_PHOTOS;
      }
      pick.addEventListener('change', () => {
        Array.from(pick.files || []).forEach(f => { if (total() < FEED_PHOTOS && /^image\//.test(f.type || '')) ed.adds.push({ file: f, url: URL.createObjectURL(f) }); });
        pick.value = '';
        paintStrip();
      });
      const progress = h('p', { class: 'a-hint', role: 'status' });
      const form = h('form', { class: 'a-form a-feed-c', 'aria-label': ed.id ? 'تعديل الخبر' : 'خبر جديد', 'data-feed-form': '' },
        h('div', { class: 'a-feed-c-top' }, avatarEl(S.me && S.me.full_name, S.prefs && S.prefs.avatar_path, S.myColor),
          h('div', { class: 'a-f' }, h('label', { for: taId, class: 'a-l', text: ed.id ? 'عدّل الخبر' : (isLeader ? 'خبر من فريقك' : 'خبر جديد') }), ta, counter)),
        strip, okRow,
        isLeader ? h('p', { class: 'a-hint' }, icon('shield'), h('span', { text: ' يراجع المشرف خبرك قبل أن يراه الجميع.' })) : null,
        progress,
        h('div', { class: 'a-actions' },
          canPhoto ? h('label', { for: pickId, class: 'btn btn-ghost btn-sm' }, icon('image'), h('span', { text: 'صور (حتى 4)' })) : null, canPhoto ? pick : null,
          submitBtn(ed.id ? 'احفظ التعديل' : (isLeader ? 'أرسل للمراجعة' : 'انشر'), 'send'),
          ed.id ? h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { F.edit = null; paint(); focusFk(fk + '-ta'); } }) : null));
      count(); paintStrip();
      bind(form, async () => {
        const body = String(ta.value || '').trim();
        if (!body) return showErr(form, 'اكتب نص الخبر.', ta);
        if (isLeader && total() && !ok.checked) return showErr(form, 'أكّد موافقة الأهل على الصور، أو احذف الصور.', ok);
        showErr(form, '');
        const id = ed.id || newId();
        const added = [];
        for (let i = 0; i < ed.adds.length; i++) {
          progress.textContent = `جارٍ رفع الصورة ${i + 1} من ${ed.adds.length}…`;
          let blob;
          try { blob = await shrinkPhoto(ed.adds[i].file); } catch (e) { progress.textContent = ''; return showErr(form, YB.errorText(e), pick); }
          const path = `${S.uid}/${id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
          const u = await YB.upload(FEED_BUCKET, path, blob, 'image/jpeg');
          if (!u.ok) { progress.textContent = ''; if (sessionLost(u)) return; return showErr(form, errMsg(u), pick); }
          added.push(path);
        }
        progress.textContent = '';
        const photos = ed.photos.concat(added);
        const r = await YB.rpc('yb_post_save', { id, body, photos });
        if (!r.ok || !r.data || !r.data.ok) {
          if (r && sessionLost(r)) return;
          if (added.length) YB.removeFiles(FEED_BUCKET, added);
          return showErr(form, errMsg(r.ok ? { error: r.data && r.data.error } : r, POST_ERR), ta);
        }
        const dropped = (ed.orig || []).filter(p => !photos.includes(p));
        if (dropped.length) YB.removeFiles(FEED_BUCKET, dropped);
        ed.adds.forEach(a => { if (a.url) URL.revokeObjectURL(a.url); });
        F.edit = null;
        await refresh(r.data.status === 'pending' ? 'أُرسل الخبر إلى المشرف. سيظهر للجميع بعد موافقته.' : (ed.id ? 'حُفظ التعديل.' : 'نُشر الخبر.'), fk + '-ta');
      });
      return form;
    }
    function postCard(x, inQueue) {
      const m = M();
      const isOpen = F.open.has(x.id);
      const roleTxt = x.author_role === 'admin' ? 'الإدارة' : (ROLE[x.author_role] || '');
      const team = x.team_name ? h('span', { class: 'a-tbadge sm', style: `--tc:${(PALETTE[x.team_color] || PALETTE.teal)[1]}` },
        x.team_badge && BADGES[x.team_badge] ? h('span', { 'aria-hidden': 'true', text: BADGES[x.team_badge][1] }) : null, h('span', { text: x.team_name })) : null;
      const chips = [x.pinned ? chip('مثبّت', 'brand') : null,
        x.status === 'pending' ? chip('بانتظار موافقة المشرف', 'sun') : null,
        x.status === 'rejected' ? chip('أُعيد للتعديل', 'bad') : null,
        x.status === 'hidden' ? chip('مخفي عن الجميع', 'muted') : null].filter(Boolean);
      const long = String(x.body || '').length > 320;
      const body = h('p', { class: 'a-post-b' + (long ? ' clamp' : ''), text: x.body });
      const more = long ? h('button', { type: 'button', class: 'a-link', 'aria-expanded': 'false', text: 'اقرأ المزيد', onclick: e => {
        const open = body.classList.toggle('clamp') === false;
        e.currentTarget.textContent = open ? 'أقل' : 'اقرأ المزيد';
        e.currentTarget.setAttribute('aria-expanded', String(open));
      } }) : null;
      const photos = (x.photos || []).length ? postPhotos(x) : null;
      const note = x.review_note && (x.status === 'rejected' || x.mine || m.admin) ? h('p', { class: 'a-pj-note', role: 'note' }, icon('alert'), h('span', { text: `ملاحظة المشرف: ${x.review_note}` })) : null;
      const published = x.status === 'published';
      const reacts = published ? h('div', { class: 'a-post-r', role: 'group', 'aria-label': 'تفاعل' }, REACT.map(([k, emo, label]) => {
        const n = (x.reactions && x.reactions[k]) || 0, on = x.my_reaction === k;
        return h('button', { type: 'button', class: 'a-react' + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': `${label} (${n})`, 'data-fk': `rx-${k}-${x.id}`,
          onclick: async () => {
            const r = await YB.rpc('yb_react', { post_id: x.id, kind: on ? null : k });
            if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; say(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return; }
            x.reactions = r.data.reactions || {}; x.my_reaction = r.data.mine || null;
            paint(); focusFk(`rx-${k}-${x.id}`); say(on ? 'أُزيل تفاعلك.' : `تفاعلت: ${label}.`);
          } }, h('span', { 'aria-hidden': 'true', text: emo }), h('b', { text: n ? String(n) : '' }));
      })) : null;
      const acts = [];
      if (published) acts.push(h('button', { type: 'button', class: 'a-post-cbtn', 'aria-expanded': String(isOpen), 'data-fk': 'cm-' + x.id,
        onclick: () => { if (isOpen) F.open.delete(x.id); else F.open.add(x.id); paint(); focusFk('cm-' + x.id); } },
        icon('message'), h('span', { text: `التعليقات (${x.comments || 0})` })));
      if (inQueue) {
        const nid = uid('f');
        const nt = h('input', { id: nid, class: 'a-in', maxlength: 300, placeholder: 'مثل: احذفوا الصورة الثانية', 'data-fk': 'pqn-' + x.id });
        acts.push(btn('انشره', 'check', 'btn-primary', () => moderate(x, 'publish', null, 'نُشر الخبر، وأُبلغ القائد.'), { 'data-fk': 'pqp-' + x.id }),
          h('span', { class: 'a-feed-ret' }, h('label', { for: nid, class: 'a-sr', text: 'ملاحظة للقائد' }), nt,
            btn('أعده بملاحظة', 'repeat', 'btn-ghost', () => moderate(x, 'reject', nt.value, 'أُعيد الخبر للقائد مع ملاحظتك.'), { 'data-fk': 'pqr-' + x.id })));
      } else {
        if (x.mine && x.status !== 'hidden') acts.push(btn('عدّل', 'file-text', 'btn-ghost', () => {
          F.edit = { id: x.id, body: x.body, photos: [...(x.photos || [])], orig: [...(x.photos || [])], adds: [], mine: true };
          paint(); focusFk(fk + '-ta');
        }, { 'data-fk': 'pe-' + x.id }));
        else if (m.admin && x.status === 'published') acts.push(btn('عدّل', 'file-text', 'btn-ghost', () => {
          F.edit = { id: x.id, body: x.body, photos: [...(x.photos || [])], orig: [], adds: [], mine: false };
          paint(); focusFk(fk + '-ta');
        }, { 'data-fk': 'pe-' + x.id }));
        if (m.admin && x.status === 'published') acts.push(btn(x.pinned ? 'ألغِ التثبيت' : 'ثبّت في الأعلى', 'pin', 'btn-ghost', () => moderate(x, x.pinned ? 'unpin' : 'pin', null, x.pinned ? 'أُلغي التثبيت.' : 'ثُبّت الخبر في الأعلى.'), { 'data-fk': 'pp-' + x.id }),
          btn('أخفِه', 'eye', 'btn-ghost', () => moderate(x, 'hide', null, 'أُخفي الخبر عن الجميع.'), { 'data-fk': 'ph-' + x.id }));
        if (m.admin && x.status === 'hidden') acts.push(btn('أظهره', 'eye', 'btn-ghost', () => moderate(x, 'show', null, 'عاد الخبر إلى الصفحة.'), { 'data-fk': 'ph-' + x.id }));
        if (x.mine || m.admin) acts.push(armed(btn('احذف', 'trash', 'btn-ghost', null, { 'data-fk': 'pd-' + x.id }), 'اضغط مرة أخرى للحذف', async () => {
          if ((x.photos || []).length) await YB.removeFiles(FEED_BUCKET, x.photos);
          const r = await YB.rpc('yb_post_delete', { id: x.id });
          if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
          await refresh('حُذف الخبر.', fk + '-refresh');
        }));
      }
      return h('article', { class: 'a-post' + (x.pinned ? ' pinned' : '') + (x.status !== 'published' ? ' st-' + x.status : ''), 'data-post': x.id, 'aria-label': `خبر من ${x.author_name}` },
        h('header', { class: 'a-post-h' }, avatarEl(x.author_name, x.author_avatar, x.team_color),
          h('div', { class: 'a-post-who' }, h('b', { text: x.author_name || '—' }),
            h('small', {}, roleTxt ? h('span', { text: roleTxt }) : null, team, h('time', { datetime: x.at || x.published_at || x.created_at, text: timeAgo(x.at || x.published_at || x.created_at) }))),
          chips.length ? h('div', { class: 'a-post-chips' }, chips) : null),
        body, more, photos, note, reacts,
        acts.length ? h('div', { class: 'a-post-a' }, acts) : null,
        isOpen && published ? commentsBox(x) : null);
    }
    function postPhotos(x) {
      const ps = x.photos.slice(0, FEED_PHOTOS);
      const grid = h('div', { class: 'a-post-ph n' + ps.length });
      ps.forEach(p => grid.append(h('span', { class: 'a-post-pi', 'data-path': p }, h('span', { class: 'a-photo-ph', 'aria-hidden': 'true' }, icon('image')))));
      photoUrls(ps, FEED_BUCKET).then(u => grid.querySelectorAll('[data-path]').forEach((s, i) => {
        const url = u[s.dataset.path];
        if (url) put(s, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `افتح الصورة ${i + 1} بحجمها الكامل` }, h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' })));
      }));
      return grid;
    }
    async function moderate(x, action, note, done) {
      const r = await YB.rpc('yb_post_moderate', note && String(note).trim() ? { id: x.id, action, note: String(note).trim() } : { id: x.id, action });
      if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; say(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return; }
      await refresh(done, fk + '-refresh');
    }
    function commentsBox(x) {
      const m = M();
      const box = h('div', { class: 'a-cmts', 'data-comments': x.id }, h('p', { class: 'a-hint', text: 'جارٍ التحميل…' }));
      const paintC = rows => {
        const ul = h('ul', { class: 'a-cmt-l' }, rows.map(c => {
          const acts = [];
          if (c.mine) acts.push(armed(btn('احذف', 'trash', 'btn-ghost', null, { 'data-fk': 'cd-' + c.id }), 'اضغط للتأكيد', async () => {
            const r = await YB.rpc('yb_comment_delete', { id: c.id });
            if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
            x.comments = Math.max(0, (x.comments || 1) - 1); await reload('حُذف تعليقك.');
          }));
          else if (!m.admin && !c.hidden) acts.push(c.reported ? h('small', { class: 'a-hint', text: 'أبلغت عنه' }) :
            armed(btn('أبلغ', 'flag', 'btn-ghost', null, { 'data-fk': 'cr-' + c.id }), 'اضغط للتأكيد', async () => {
              const r = await YB.rpc('yb_comment_report', { id: c.id });
              if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; say(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return; }
              await reload('وصل بلاغك إلى المشرف. شكرًا لك.');
            }));
          if (m.admin && !c.mine) acts.push(btn(c.hidden ? 'أظهره' : 'أخفِه', 'eye', 'btn-ghost', async () => {
            const r = await YB.rpc('yb_comment_moderate', { id: c.id, action: c.hidden ? 'show' : 'hide' });
            if (!r.ok) { if (!sessionLost(r)) say(errMsg(r)); return; }
            await reload(c.hidden ? 'أُظهر التعليق.' : 'أُخفي التعليق.', 'ch-' + c.id);
          }, { 'data-fk': 'ch-' + c.id }), c.author_muted ? h('small', { class: 'a-hint', text: 'كاتبه موقوف' }) :
            armed(btn('أوقفه يومًا', 'lock', 'btn-ghost', null, { 'data-fk': 'cmu-' + c.id }), 'اضغط للتأكيد', async () => {
              const r = await YB.rpc('yb_comment_mute', { id: c.id, hours: 24 });
              if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; say(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return; }
              await reload('أُوقف الكاتب عن التعليق يومًا واحدًا.');
            }));
          return h('li', { class: 'a-cmt' + (c.hidden ? ' hid' : '') }, avatarEl(c.author_name, c.author_avatar, null, 'sm'),
            h('div', { class: 'a-cmt-b' }, h('p', {}, h('b', { text: c.author_name || '—' }), ' ',
              h('span', { text: c.hidden && !m.admin ? 'أخفى المشرف هذا التعليق.' : c.body }), c.hidden && m.admin ? chip('مخفي', 'muted') : null),
              h('small', { class: 'a-hint' }, h('time', { datetime: c.created_at, text: timeAgo(c.created_at) }), c.reports ? ` · بلاغات: ${c.reports}` : ''),
              acts.length ? h('div', { class: 'a-cmt-a' }, acts) : null));
        }));
        const form = m.can_comment ? commentForm() : (S.role === 'member' ? h('p', { class: 'a-hint', text: 'التعليق متاح للأعضاء حين تسمح به الإدارة. يمكنك التفاعل بالرموز.' }) : null);
        put(box, rows.length ? ul : h('p', { class: 'a-empty', text: 'لا تعليقات بعد.' }), form);
      };
      function commentForm() {
        const id = uid('f');
        const ta = h('textarea', { id, class: 'a-note-in', rows: 2, maxlength: 500, placeholder: 'اكتب تعليقًا لطيفًا…', 'data-fk': 'ct-' + x.id });
        const f = h('form', { class: 'a-form a-cmt-f', 'aria-label': 'تعليق جديد' }, h('label', { for: id, class: 'a-sr', text: 'تعليقك' }), ta,
          h('div', { class: 'a-actions' }, submitBtn('علّق', 'send')));
        bind(f, async () => {
          const b = String(ta.value || '').trim();
          if (!b) return showErr(f, 'اكتب تعليقك أولًا.', ta);
          const r = await YB.rpc('yb_comment_post', { post_id: x.id, body: b });
          if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; return showErr(f, errMsg(r.ok ? { error: r.data && r.data.error } : r, CMT_ERR), ta); }
          x.comments = (x.comments || 0) + 1;
          await reload('أُضيف تعليقك.', 'ct-' + x.id);
        });
        return f;
      }
      async function reload(msg, focus) {
        const r = await YB.rpc('yb_comments', { post_id: x.id });
        if (!r.ok) { put(box, h('p', { class: 'a-live-msg', role: 'alert', text: errMsg(r) })); return; }
        paintC(Array.isArray(r.data) ? r.data : []);
        const cbtn = el.querySelector(`[data-fk="cm-${CSS.escape(x.id)}"] span`);
        if (cbtn) cbtn.textContent = `التعليقات (${x.comments || 0})`;
        if (msg) say(msg);
        if (focus) focusFk(focus);
      }
      reload();
      return box;
    }
    return { el, start: async () => { put(el, skeleton()); await load(); paint(); } };
  }
  // the feed section of a dashboard (one feed per screen, kept across repaints)
  function feedGroup() {
    if (!S.feed) { S.feed = feedDesk('feed'); S.feed.start(); }
    return { key: 'feed', label: 'الأخبار', icon: 'megaphone', one: true, nodes: [S.feed.el] };
  }

  /* ------------------------------------------------------------------ 0027: a team's links, places, albums, the library */
  const LINK_KINDS = [['instagram', 'إنستغرام', 'https://www.instagram.com/…'], ['youtube', 'يوتيوب', 'https://www.youtube.com/@…'], ['x', 'إكس', 'https://x.com/…'],
    ['tiktok', 'تيك توك', 'https://www.tiktok.com/@…'], ['facebook', 'فيسبوك', 'https://www.facebook.com/…'], ['snapchat', 'سناب شات', 'https://www.snapchat.com/add/…'],
    ['website', 'موقع الفريق', 'https://…']];
  const LINK_NAME = Object.fromEntries(LINK_KINDS.map(k => [k[0], k[1]]));
  const LINK_HOSTS = { instagram: ['instagram.com', 'www.instagram.com'], youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
    x: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'], tiktok: ['tiktok.com', 'www.tiktok.com', 'vm.tiktok.com'],
    facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com'], snapchat: ['snapchat.com', 'www.snapchat.com'] };
  const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$/;
  const CHAT_HOST = /(^|\.)(wa\.me|t\.me|telegram\.me|telegram\.org|discord\.gg|whatsapp\.com)$/i;
  // the same rules as the server (yb_link_url_ok): https, a known host for the kind, no chat invites
  function linkOk(kind, u) {
    if (!SAFE_URL.test(u) || u.length < 12 || u.length > 200) return false;
    const host = u.slice(8).split(/[/?#]/)[0].toLowerCase(), rest = u.slice(8 + host.length);
    if (CHAT_HOST.test(host) || /^[0-9.]+$/.test(host) || !host.includes('.') || /\.\.|^\.|\.$/.test(host)) return false;
    if (kind === 'website') return true;
    return rest.length >= 2 && (LINK_HOSTS[kind] || []).includes(host);
  }
  // only links that still pass the rules are drawn as links
  const safeHref = u => (typeof u === 'string' && SAFE_URL.test(u) ? u : null);
  function linkChips(links) {
    const ok = (links || []).filter(l => LINK_NAME[l.kind] && safeHref(l.url));
    if (!ok.length) return null;
    return h('ul', { class: 'a-tlinks', 'aria-label': 'روابط الفريق' }, ok.map(l => h('li', {},
      h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow ugc', class: 'a-tlink k-' + l.kind, 'data-team-link': l.kind },
        icon(l.kind === 'website' ? 'share' : 'arrow-left'), h('span', { text: LINK_NAME[l.kind] })))));
  }
  // member / parent: the team's own pages (nothing shows when there are none)
  function teamLinksView(teamId) {
    const el = h('section', { class: 'a-card a-tlinks-c', hidden: true, 'data-team-links-view': teamId });
    Promise.resolve(YB.rpc('yb_team_links_get', { team_id: teamId })).then(r => {
      const chips = r && r.ok ? linkChips(r.data) : null;
      if (!chips) return;
      put(el, h('h3', {}, icon('share'), h('span', { text: 'صفحات الفريق' })), chips,
        h('p', { class: 'a-hint', text: 'روابط وضعها قائد الفريق، تفتح خارج الموقع.' }));
      el.hidden = false;
    }).catch(() => {});
    return el;
  }
  // the leader (or the admin) sets the team's links
  function teamLinksCard(team) {
    const tid = team.team_id || team.id;
    const el = h('section', { class: 'a-card a-tlinks-e', 'aria-labelledby': 'tle-h-' + tid, 'data-team-links': '' });
    const msg = h('p', { class: 'a-hint', role: 'status' });
    let cur = [];
    function paint() {
      const ins = LINK_KINDS.map(([k, label, ph]) => {
        const old = cur.find(l => l.kind === k);
        return [k, field({ label, name: 'tl-' + k, type: 'url', dir: 'ltr', max: 200, placeholder: ph, value: old ? old.url : '' })];
      });
      ins.forEach(([k, f]) => f.input.setAttribute('data-fk', 'tl-' + k));
      const f = h('form', { class: 'a-form a-tlform', 'aria-label': 'روابط الفريق' },
        h('div', { class: 'a-grid2' }, ins.map(x => x[1])), msg,
        h('div', { class: 'a-actions' }, submitBtn('احفظ الروابط', 'check')));
      bind(f, async () => {
        const links = {};
        for (const [k, fi] of ins) {
          const v = fi.input.value.trim(), had = cur.find(l => l.kind === k);
          if (!v) { if (had) links[k] = ''; continue; }
          if (!linkOk(k, v)) return showErr(f, `رابط «${LINK_NAME[k]}» غير مقبول: الصق رابط https لصفحة الفريق على ${LINK_NAME[k]}. روابط المجموعات (واتساب وتيليجرام) وأرقام الهواتف غير مسموحة.`, fi.input);
          if (!had || had.url !== v) links[k] = v;
        }
        showErr(f, '');
        if (!Object.keys(links).length) { msg.textContent = 'لا تغيير لحفظه.'; return; }
        const r = await YB.rpc('yb_team_links_set', { team_id: tid, links });
        if (!r.ok || !r.data || !r.data.ok) {
          if (r && sessionLost(r)) return;
          const k = r.data && r.data.kind;
          return showErr(f, r.data && r.data.error === 'bad_link' && LINK_NAME[k] ? `رابط «${LINK_NAME[k]}» غير مقبول.` : errMsg(r.ok ? { error: r.data && r.data.error } : r));
        }
        cur = r.data.links || [];
        paint();
        msg.textContent = 'حُفظت الروابط. تظهر في بطاقة الفريق، وفي صفحة البطولة بعد اعتماد الفريق.'; say(msg.textContent);
      });
      put(el, h('h3', { id: 'tle-h-' + tid }, icon('share'), h('span', { text: 'روابط الفريق' })),
        h('p', { class: 'a-lead', text: 'ضع صفحات فريقك على المنصات (إنستغرام، يوتيوب…) أو موقعه. لا تضع رقم هاتف ولا رابط مجموعة محادثة، ولا صورًا لأطفال لم يوافق أولياؤهم.' }),
        linkChips(cur), f);
    }
    async function start() {
      put(el, h('h3', { id: 'tle-h-' + tid }, icon('share'), h('span', { text: 'روابط الفريق' })), skeleton());
      const r = await YB.rpc('yb_team_links_get', { team_id: tid });
      if (!r.ok) { put(el); el.hidden = true; return; }   // this backend has no team links yet
      cur = Array.isArray(r.data) ? r.data : [];
      paint();
    }
    return { el, start };
  }

  // places (0027): read once, used by the date forms and next to every place name
  const PL = { list: null, p: null };
  const PLACE_KIND = { pitch: 'ملعب', mosque: 'مسجد', hall: 'قاعة', school: 'مدرسة', other: 'مكان' };
  // what happens at a place (0032), shown on the public «مساجد المنطقة» page
  const PLACE_TAG = { register: 'نقطة تسجيل واستفسار', leaders: 'لقاء القادة الأسبوعي', halaqa: 'حلقة تحفيظ', board: 'لوحة إعلانات المسابقة', partner: 'شريك في المسابقة' };
  const MAP_URL = /^https:\/\/(www\.google\.com\/maps|maps\.google\.com|goo\.gl|maps\.app\.goo\.gl|maps\.apple\.com|(www\.|ul\.)?waze\.com|(www\.)?openstreetmap\.org|osm\.org)[/?#]/i;
  const safeMap = u => (typeof u === 'string' && SAFE_URL.test(u) && MAP_URL.test(u) ? u : null);
  function placesLoad(force) {
    if (force || !PL.p) PL.p = Promise.resolve(YB.rpc('yb_places_list', {})).then(r => { PL.list = r && r.ok && Array.isArray(r.data) ? r.data : null; return PL.list; }).catch(() => { PL.list = null; return null; });
    return PL.p;
  }
  const placeByName = name => (PL.list || []).find(p => p.name === name) || null;
  function mapLink(name, fk) {
    const p = name ? placeByName(name) : null, u = p && safeMap(p.map_url);
    return u ? h('a', { class: 'a-map-l', href: u, target: '_blank', rel: 'noopener noreferrer', 'data-map': p.id, 'data-fk': fk || null },
      icon('map'), h('span', { text: 'افتح في الخرائط' }), h('span', { class: 'a-sr', text: ': ' + p.name })) : null;
  }
  const evMap = ev => { const a = ev && ev.place ? mapLink(ev.place) : null; return a ? h('p', { class: 'a-ev-map' }, a) : null; };
  // everybody: the competition's places
  function placesCard() {
    const el = h('section', { class: 'a-card a-places', hidden: true, 'aria-labelledby': 'pl-h', 'data-places': '' });
    placesLoad().then(list => {
      const act = (list || []).filter(p => p.active !== false);
      if (!act.length) return;
      put(el, h('h3', { id: 'pl-h' }, icon('pin'), h('span', { text: 'أماكن المسابقة' })),
        h('ul', { class: 'a-pl-l' }, act.map(p => h('li', { class: 'a-pl', 'data-place': p.id },
          h('div', { class: 'a-pl-h' }, h('b', { text: p.name }), chip(PLACE_KIND[p.kind] || 'مكان', 'muted')),
          p.address ? h('p', { class: 'a-ev-m', text: p.address }) : null, p.note ? h('p', { class: 'a-hint', text: p.note }) : null, mapLink(p.name, 'plm-' + p.id)))));
      el.hidden = false;
    });
    return el;
  }
  // the admin: add, edit and hide places
  function placesDesk() {
    const el = h('section', { class: 'a-card a-places-d', 'aria-labelledby': 'pld-h', 'data-places-desk': '' });
    const D = { editing: null };
    const head = () => [h('h3', { id: 'pld-h' }, icon('pin'), h('span', { text: 'أماكن المسابقة' })),
      h('p', { class: 'a-lead', text: 'أضف الملاعب والمساجد والقاعات مرة واحدة مع رابط الخريطة، ثم اختر المكان عند إضافة موعد. يظهر للجميع زر «افتح في الخرائط». المساجد تظهر أيضًا للزوار في صفحة «مساجد المنطقة» مرتبة حسب الحي.' })];
    function form(p) {
      const nm = field({ label: 'اسم المكان', name: 'pl-name', required: true, max: 60, value: p ? p.name : '' });
      const ad = field({ label: 'العنوان (اختياري)', name: 'pl-address', max: 160, value: p && p.address ? p.address : '' });
      const mu = field({ label: 'رابط الخريطة (اختياري)', name: 'pl-map', type: 'url', dir: 'ltr', max: 300, value: p && p.map_url ? p.map_url : '',
        hint: 'من خرائط Google («مشاركة» ثم «نسخ الرابط») أو Apple أو Waze أو OpenStreetMap.' });
      const nt = field({ label: 'ملاحظة (اختيارية)', name: 'pl-note', max: 200, value: p && p.note ? p.note : '', hint: 'مثل: المدخل من الباب الشرقي، مواقف السيارات خلف المسجد.' });
      const ar = field({ label: 'الحي (اختياري)', name: 'pl-area', max: 60, value: p && p.area ? p.area : '', hint: 'تُرتَّب المساجد في صفحة «مساجد المنطقة» حسب الحي.' });
      const kid = uid('plk');
      const kd = h('select', { id: kid, class: 'a-select', 'data-fk': 'pl-kind' }, Object.keys(PLACE_KIND).map(k => h('option', { value: k, selected: p ? p.kind === k : k === 'pitch', text: PLACE_KIND[k] })));
      [nm, ad, mu, nt, ar].forEach((x, i) => x.input.setAttribute('data-fk', ['pl-name', 'pl-address', 'pl-map', 'pl-note', 'pl-area'][i]));
      const had = (p && Array.isArray(p.tags)) ? p.tags : [];
      const tags = h('fieldset', { class: 'a-checks a-pl-tags' }, h('legend', { class: 'a-l', text: 'ماذا يوجد هنا؟ (اختياري)' }),
        Object.keys(PLACE_TAG).map(k => { const id = uid('plt'); return h('label', { class: 'a-check', for: id }, h('input', { type: 'checkbox', id, value: k, checked: had.includes(k), 'data-fk': 'pl-tag-' + k }), h('span', { text: PLACE_TAG[k] })); }));
      const f = h('form', { class: 'a-form a-plform', 'aria-label': p ? 'تعديل المكان' : 'إضافة مكان' }, nm,
        h('label', { class: 'a-f', for: kid }, h('span', { class: 'a-l', text: 'النوع' }), kd), ar, ad, mu, nt, tags,
        h('div', { class: 'a-actions' }, submitBtn(p ? 'احفظ المكان' : 'أضف المكان', 'check'), h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { D.editing = null; paint(); } })));
      bind(f, async () => {
        const name = nm.input.value.replace(/\s+/g, ' ').trim(), map = mu.input.value.trim();
        if (name.length < 2) return showErr(f, 'اكتب اسم المكان (حرفان على الأقل).', nm.input);
        if (map && !safeMap(map)) return showErr(f, 'رابط الخريطة غير مقبول: الصق رابط https من خرائط Google أو Apple أو Waze أو OpenStreetMap.', mu.input);
        const area = ar.input.value.replace(/\s+/g, ' ').trim();
        if (area.length === 1) return showErr(f, 'اكتب اسم الحي (حرفان على الأقل) أو اتركه فارغًا.', ar.input);
        const picked = [...tags.querySelectorAll('input:checked')].map(i => i.value);
        const r = await YB.rpc('yb_place_save', { p: { id: p ? p.id : null, name, address: ad.input.value.trim(), map_url: map, kind: kd.value, note: nt.input.value.trim(), area, tags: picked } });
        if (!r.ok || !r.data || !r.data.ok) {
          if (r && sessionLost(r)) return;
          const e = (r.data && r.data.error) || r.error;
          return showErr(f, e === 'duplicate' ? 'يوجد مكان بهذا الاسم.' : e === 'bad_link' ? 'رابط الخريطة غير مقبول.' : errMsg(r.ok ? { error: e } : r), nm.input);
        }
        D.editing = null;
        await placesLoad(true);
        paint('pl-add');
        say(p ? 'حُفظ المكان.' : 'أُضيف المكان.');
      });
      return f;
    }
    function paint(focusKey) {
      const list = PL.list;
      if (!list) { put(el); el.hidden = true; return; }
      el.hidden = false;
      put(el, ...head(),
        D.editing === 'new' ? form(null) : h('div', { class: 'a-actions' }, btn('أضف مكانًا', 'pin', 'btn-primary', () => { D.editing = 'new'; paint(); const i = el.querySelector('[data-fk="pl-name"]'); if (i) i.focus(); }, { 'data-fk': 'pl-add' })),
        list.length ? h('ul', { class: 'a-pl-l' }, list.map(p => h('li', { class: 'a-pl' + (p.active === false ? ' is-off' : ''), 'data-place': p.id },
          h('div', { class: 'a-pl-h' }, h('b', { text: p.name }), chip(PLACE_KIND[p.kind] || 'مكان', 'muted'), p.area ? chip(p.area, 'muted') : null, p.active === false ? chip('مخفي', 'bad') : null),
          p.address ? h('p', { class: 'a-ev-m', text: p.address }) : null,
          (p.tags || []).length ? h('p', { class: 'a-hint', text: p.tags.map(k => PLACE_TAG[k]).filter(Boolean).join(' · ') }) : null, mapLink(p.name),
          D.editing === p.id ? form(p) : h('div', { class: 'a-actions' },
            btn('تعديل', 'user', 'btn-ghost', () => { D.editing = p.id; paint(); const i = el.querySelector('[data-fk="pl-name"]'); if (i) i.focus(); }, { 'data-fk': 'ple-' + p.id }),
            btn(p.active === false ? 'أظهره' : 'أخفِه من القائمة', p.active === false ? 'eye' : 'x', 'btn-ghost', async () => {
              const r = await YB.rpc('yb_place_hide', { id: p.id, hide: p.active !== false });
              if (!r.ok || !r.data || !r.data.ok) { if (!sessionLost(r)) say(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return; }
              await placesLoad(true); paint('plh-' + p.id); say(p.active === false ? 'عاد المكان إلى القائمة.' : 'أُخفي المكان. تبقى المواعيد القديمة باسمه.');
            }, { 'data-fk': 'plh-' + p.id }))))) : h('p', { class: 'a-empty', text: 'لا أماكن بعد.' }));
      if (focusKey) { const x = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (x) x.focus({ preventScroll: true }); }
    }
    put(el, ...head(), skeleton());
    placesLoad().then(() => paint());
    return el;
  }

  /* --- albums (0027): like a phone's photo app, inside the competition */
  const ALB_BUCKET = 'yanabee-albums';
  const ALB_STATUS = { draft: ['مسودة', 'muted'], pending: ['بانتظار مراجعة الإدارة', 'sun'], published: ['منشور', 'ok'], hidden: ['أخفته الإدارة', 'bad'] };
  const ALB_ERR = { empty: 'أضف صورة واحدة على الأقل أولًا.', wrong_status: 'تغيّرت حالة الألبوم. حدّث القائمة.', too_many: 'بلغ الحد: 20 ألبومًا للفريق، و300 صورة للألبوم.',
    reason_required: 'اكتب سبب الإعادة (3 أحرف على الأقل).', duplicate: 'هذه الصورة موجودة في الألبوم.' };
  const albErr = r => { const e = (r && r.data && r.data.error) || (r && r.error); return ALB_ERR[e] || errMsg(r && r.ok ? { error: e } : r); };
  const albOk = r => !!(r && r.ok && r.data && r.data.ok);
  function albumsDesk(fk, opt) {
    const o = opt || {};
    const A = { list: null, err: '', open: null, photos: [], creating: false };
    const el = h('section', { class: 'a-card a-albums', 'aria-labelledby': fk + '-h', 'data-albums': '' });
    const live = h('p', { class: 'a-hint', role: 'status', 'data-alb-msg': '' });
    const tell = t => { live.textContent = t; say(t); };
    async function load() {
      const r = await YB.rpc('yb_albums_list', {});
      if (!r.ok) { A.err = 'x'; A.list = null; return false; }
      A.err = ''; A.list = Array.isArray(r.data) ? r.data : [];
      return true;
    }
    async function openAlbum(a, focusKey) {
      A.open = a;
      const r = await YB.rpc('yb_album_photos', { album_id: a.id });
      A.photos = r.ok && r.data && r.data.ok ? r.data.photos || [] : [];
      paint(focusKey || fk + '-back');
    }
    async function reopen(focusKey) {
      await load();
      const a = A.open && (A.list || []).find(x => x.id === A.open.id);
      if (a) await openAlbum(a, focusKey); else { A.open = null; paint(focusKey); }
    }
    const head = () => h('h3', { id: fk + '-h' }, icon('image'), h('span', { text: 'الألبومات' }));
    const teamWordOf = a => a.team ? 'فريق ' + String(a.team).replace(/^فريق\s+/, '') : 'المسابقة';
    function cover(a) {
      const box = h('span', { class: 'a-alb-cv', 'aria-hidden': 'true' }, icon('image'));
      if (a.cover) photoUrls([a.cover], ALB_BUCKET).then(u => { if (u[a.cover]) box.replaceChildren(h('img', { src: u[a.cover], alt: '', loading: 'lazy' })); });
      return box;
    }
    function newForm() {
      const ti = field({ label: 'اسم الألبوم', name: 'alb-title', required: true, max: 80, placeholder: 'مثال: تدريب الأسبوع الأول' });
      const nt = field({ label: 'وصف قصير (اختياري)', name: 'alb-note', max: 300 });
      ti.input.setAttribute('data-fk', fk + '-title');
      let sel = null, selWrap = null;
      if (o.admin) {
        const sid = uid('alt');
        sel = h('select', { id: sid, class: 'a-select', 'data-fk': fk + '-team' }, h('option', { value: '', text: 'ألبوم المسابقة (للجميع)' }),
          (o.teams ? o.teams() : []).map(t => h('option', { value: t.id, text: 'ألبوم ' + t.name })));
        selWrap = h('label', { class: 'a-f', for: sid }, h('span', { class: 'a-l', text: 'لمن الألبوم؟' }), sel);
      }
      const f = h('form', { class: 'a-form a-albform', 'aria-label': 'ألبوم جديد' }, ti, nt, selWrap,
        h('p', { class: 'a-hint', text: o.admin ? 'ألبوم فريق لا يراه أحد حتى يوافق كل أعضاء الفريق على نشر الصور.' : 'يصل الألبوم إلى الإدارة لتراجعه قبل أن يراه الآخرون، ولا يظهر إلا إذا وافق كل أعضاء الفريق على نشر الصور.' }),
        h('div', { class: 'a-actions' }, submitBtn('أنشئ الألبوم', 'check'), h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { A.creating = false; paint(fk + '-new'); } })));
      bind(f, async () => {
        const t = ti.input.value.replace(/\s+/g, ' ').trim();
        if (t.length < 2) return showErr(f, 'اكتب اسمًا للألبوم (حرفان على الأقل).', ti.input);
        const r = await YB.rpc('yb_album_save', { p: { title: t, note: nt.input.value.trim(), team_id: sel ? sel.value || null : (o.teamId || null) } });
        if (!albOk(r)) { if (sessionLost(r)) return; return showErr(f, albErr(r), ti.input); }
        A.creating = false;
        await load();
        await openAlbum(r.data.album, fk + '-add');
        tell('أُنشئ الألبوم. أضف صوره الآن.');
      });
      return f;
    }
    function listView() {
      const list = A.list || [];
      const pend = o.admin ? list.filter(a => a.status === 'pending') : [];
      const card = a => h('li', { class: 'a-alb', 'data-album': a.id },
        h('button', { type: 'button', class: 'a-alb-b', 'data-fk': fk + '-o-' + a.id, onclick: () => openAlbum(a) }, cover(a),
          h('span', { class: 'a-alb-t' }, h('b', { text: a.title }),
            h('small', { text: [teamWordOf(a), `${a.count || 0} صورة`].join(' · ') }),
            a.mine && ALB_STATUS[a.status] ? chip(ALB_STATUS[a.status][0], ALB_STATUS[a.status][1]) : null,
            a.mine && a.hidden_for_consent && a.status === 'published' ? h('small', { class: 'a-hint', 'data-alb-consent': '', text: 'لا يراه الآخرون حتى يوافق كل أعضاء الفريق على نشر الصور.' }) : null)));
      return [
        o.canCreate ? (A.creating ? newForm() : h('div', { class: 'a-actions' }, btn('ألبوم جديد', 'plus-square', 'btn-primary', () => { A.creating = true; paint(fk + '-title'); }, { 'data-fk': fk + '-new' }))) : null,
        pend.length ? h('div', { class: 'a-alb-q', 'data-alb-pending': '' }, h('h4', { text: `بانتظار مراجعتك (${pend.length})` }), h('ul', { class: 'a-alb-g' }, pend.map(card))) : null,
        list.length ? h('ul', { class: 'a-alb-g' }, list.filter(a => !pend.includes(a)).map(card))
          : h('p', { class: 'a-empty', text: o.canCreate ? 'لا ألبومات بعد. أنشئ أول ألبوم.' : 'لا ألبومات منشورة بعد.' })];
    }
    async function addFiles(files) {
      const a = A.open, list = Array.from(files || []).filter(f => /^image\//.test(f.type || '')).slice(0, 20);
      if (!a || !list.length) return;
      let done = 0, pending = false;
      for (let i = 0; i < list.length; i++) {
        tell(`جارٍ رفع الصورة ${i + 1} من ${list.length}…`);
        let blob;
        try { blob = await shrinkPhoto(list[i], 1600); } catch (e) { tell(YB.errorText(e)); continue; }
        const path = `${a.id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.jpg`;
        const u = await YB.upload(ALB_BUCKET, path, blob, 'image/jpeg');
        if (!u.ok) { if (sessionLost(u)) return; tell(errMsg(u)); break; }
        const r = await YB.rpc('yb_album_photo_add', { album_id: a.id, path, caption: null });
        if (!albOk(r)) { await YB.removeFiles(ALB_BUCKET, [path]); if (sessionLost(r)) return; tell(albErr(r)); break; }
        done++; if (r.data.pending) pending = true;
      }
      await reopen(fk + '-add');
      if (done) tell(`أُضيفت ${done} ${done === 1 ? 'صورة' : 'صور'}.` + (pending ? ' عاد الألبوم إلى الإدارة لتراجعه قبل أن يراه الآخرون.' : ''));
    }
    async function act(rpcName, args, okText, focusKey) {
      const r = await YB.rpc(rpcName, args);
      if (!albOk(r)) { if (sessionLost(r)) return false; tell(albErr(r)); return false; }
      await reopen(focusKey);
      tell(okText);
      return true;
    }
    function albumView() {
      const a = A.open, ed = !!a.mine, st = ALB_STATUS[a.status];
      const pick = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'a-file-h', id: fk + '-file', 'data-fk': fk + '-file' });
      pick.addEventListener('change', () => { const fs = Array.from(pick.files || []); pick.value = ''; addFiles(fs); });
      const acts = [];
      if (ed) {
        acts.push(btn('أضف صورًا', 'plus-square', 'btn-primary', () => pick.click(), { 'data-fk': fk + '-add' }), pick);
        if (!o.admin && a.status === 'draft') acts.push(btn('أرسل للمراجعة', 'send', 'btn-ghost', () => act('yb_album_submit', { album_id: a.id }, 'أُرسل الألبوم إلى الإدارة. يصلك تنبيه عند نشره.', fk + '-back'), { 'data-fk': fk + '-submit' }));
        if (o.admin && a.status !== 'published') acts.push(btn(a.status === 'hidden' ? 'أظهره من جديد' : 'انشر الألبوم', 'check', 'btn-primary', () => act('yb_album_moderate', { album_id: a.id, action: 'publish', note: null }, 'نُشر الألبوم.', fk + '-back'), { 'data-fk': fk + '-pub' }));
        if (o.admin && a.status !== 'hidden') acts.push(btn('أخفِه', 'x', 'btn-ghost', () => act('yb_album_moderate', { album_id: a.id, action: 'hide', note: null }, 'أُخفي الألبوم عن الجميع.', fk + '-back'), { 'data-fk': fk + '-hide' }));
        acts.push(armed(btn('احذف الألبوم', 'trash', 'btn-ghost btn-danger', () => {}, { 'data-fk': fk + '-del' }), 'اضغط مرة أخرى لحذف الألبوم وصوره', async () => {
          const paths = A.photos.map(p => p.path);
          if (paths.length) { const rm = await YB.removeFiles(ALB_BUCKET, paths); if (!rm.ok) { if (!sessionLost(rm)) tell(errMsg(rm)); return; } }
          const r = await YB.rpc('yb_album_delete', { album_id: a.id });
          if (!albOk(r)) { if (!sessionLost(r)) tell(albErr(r)); return; }
          A.open = null; await load(); paint(fk + '-new'); tell('حُذف الألبوم.');
        }));
      }
      let ret = null;
      if (o.admin && a.status === 'pending') {
        const rid = uid('alr');
        const why = h('input', { id: rid, type: 'text', maxLength: 300, class: 'a-in', 'data-fk': fk + '-why', placeholder: 'مثال: صورة فيها طفل لم يوافق وليّه' });
        ret = h('div', { class: 'a-alb-ret' }, h('label', { for: rid, class: 'a-l', text: 'أعده للقائد مع ملاحظة' }), why,
          btn('أعده', 'repeat', 'btn-ghost', () => act('yb_album_moderate', { album_id: a.id, action: 'return', note: why.value.trim() }, 'أُعيد الألبوم إلى القائد مع ملاحظتك.', fk + '-back'), { 'data-fk': fk + '-ret' }));
      }
      const grid = h('ul', { class: 'a-alb-ph', 'aria-label': `صور «${a.title}»` }, A.photos.map((p, i) => {
        const li = h('li', { class: 'a-alb-p', 'data-photo': p.id });
        const b = h('button', { type: 'button', class: 'a-alb-pb', 'data-path': p.path, 'data-fk': fk + '-p-' + i, 'aria-label': `افتح الصورة ${i + 1}${p.caption ? ': ' + p.caption : ''}`, onclick: () => lightbox(i, b) },
          h('span', { class: 'a-photo-ph', 'aria-hidden': 'true' }, icon('image')));
        li.append(b);
        if (ed) li.append(h('div', { class: 'a-alb-pa' },
          a.cover === p.path ? chip('الغلاف', 'brand') : h('button', { type: 'button', class: 'a-link', 'data-fk': fk + '-cv-' + i, text: 'اجعلها الغلاف', onclick: () => act('yb_album_cover', { album_id: a.id, photo_id: p.id }, 'تغيّر غلاف الألبوم.', fk + '-cv-' + i) }),
          armed(h('button', { type: 'button', class: 'a-photo-x', 'aria-label': `احذف الصورة ${i + 1}`, 'data-fk': fk + '-px-' + i }, icon('x'), h('span', { class: 'a-sr', text: 'احذف' })), 'اضغط مرة أخرى للحذف', async () => {
            const rm = await YB.removeFiles(ALB_BUCKET, [p.path]);
            if (!rm.ok) { if (!sessionLost(rm)) tell(errMsg(rm)); return; }
            await act('yb_album_photo_remove', { photo_id: p.id }, 'حُذفت الصورة.', fk + '-add');
          })));
        return li;
      }));
      photoUrls(A.photos.map(p => p.path), ALB_BUCKET).then(u => grid.querySelectorAll('[data-path]').forEach(b => {
        const src = u[b.dataset.path];
        if (src) b.replaceChildren(h('img', { src, alt: '', loading: 'lazy' }));
      }));
      return [h('div', { class: 'a-actions a-alb-top' }, btn('كل الألبومات', 'arrow-left', 'btn-ghost', () => { A.open = null; paint(fk + '-o-' + a.id); }, { 'data-fk': fk + '-back' })),
        h('div', { class: 'a-alb-head', 'data-album-open': a.id }, h('h4', { text: a.title }),
          h('p', { class: 'a-ev-m', text: [a.team ? teamWordOf(a) : 'ألبوم المسابقة', `${A.photos.length} صورة`].join(' · ') }),
          ed && st ? chip(st[0], st[1]) : null, a.note ? h('p', { class: 'a-hint', text: a.note }) : null,
          ed && a.review_note && a.status === 'draft' ? h('p', { class: 'a-alb-rn', 'data-alb-review': '', text: 'ملاحظة الإدارة: ' + a.review_note }) : null,
          ed && a.hidden_for_consent ? h('p', { class: 'a-hint', 'data-alb-consent': '', text: 'لا يرى الآخرون هذا الألبوم حتى يوافق كل أعضاء الفريق (أو أولياء أمورهم) على نشر الصور.' }) : null),
        acts.length ? h('div', { class: 'a-actions' }, acts) : null, ret,
        A.photos.length ? grid : h('p', { class: 'a-empty', text: ed ? 'لا صور بعد. اضغط «أضف صورًا» واختر من جهازك (حتى 20 صورة كل مرة).' : 'لا صور في هذا الألبوم.' })];
    }
    // the photo viewer: arrows, swipe, Escape; focus returns to the photo that opened it
    function lightbox(start, from) {
      let i = start;
      const img = h('img', { class: 'a-lb-img', alt: '' }), cap = h('p', { class: 'a-lb-cap' }), count = h('span', { class: 'a-lb-n' });
      const close = () => { document.removeEventListener('keydown', key, true); box.remove(); if (from && from.isConnected) from.focus({ preventScroll: true }); };
      const show = async () => {
        const p = A.photos[i];
        count.textContent = `${i + 1} من ${A.photos.length}`;
        cap.textContent = p.caption || '';
        img.alt = p.caption || `الصورة ${i + 1}`;
        const u = await photoUrls([p.path], ALB_BUCKET);
        if (A.photos[i] === p && u[p.path]) img.src = u[p.path];
      };
      const go = d => { if (A.photos.length < 2) return; i = (i + d + A.photos.length) % A.photos.length; show(); };
      const key = e => {
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); go(1); }      // right to left: the next photo is on the left
        else if (e.key === 'ArrowRight') { e.preventDefault(); go(-1); }
        else if (e.key === 'Tab') { const f = Array.from(box.querySelectorAll('button')); const k = f.indexOf(document.activeElement); e.preventDefault(); f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
      };
      const xb = h('button', { type: 'button', class: 'a-lb-x', 'aria-label': 'أغلق', 'data-fk': 'lb-x', onclick: () => close() }, icon('x'));
      const box = h('div', { class: 'a-lb', role: 'dialog', 'aria-modal': 'true', 'aria-label': `صور «${A.open ? A.open.title : ''}»`, 'data-lightbox': '' },
        h('div', { class: 'a-lb-bar' }, count, xb),
        h('figure', { class: 'a-lb-fig' }, img, cap),
        A.photos.length > 1 ? h('button', { type: 'button', class: 'a-lb-nav prev', 'aria-label': 'الصورة السابقة', 'data-fk': 'lb-prev', onclick: () => go(-1) }, h('span', { 'aria-hidden': 'true', dir: 'ltr', text: '›' })) : null,
        A.photos.length > 1 ? h('button', { type: 'button', class: 'a-lb-nav next', 'aria-label': 'الصورة التالية', 'data-fk': 'lb-next', onclick: () => go(1) }, h('span', { 'aria-hidden': 'true', dir: 'ltr', text: '‹' })) : null);
      let sx = null;
      box.addEventListener('pointerdown', e => { sx = e.clientX; });
      box.addEventListener('pointerup', e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) go(dx > 0 ? 1 : -1); });
      box.addEventListener('click', e => { if (e.target === box) close(); });
      document.addEventListener('keydown', key, true);
      document.body.append(box);
      show();
      xb.focus();
    }
    function paint(focusKey) {
      if (A.err) { put(el); el.hidden = true; return; }   // this backend has no albums yet
      if (A.list === null) { put(el, head(), skeleton()); return; }
      el.hidden = !o.canCreate && !(A.list || []).length;
      put(el, head(), A.open ? albumView() : [h('p', { class: 'a-lead', text: 'صور المسابقة والفرق. لا يراها إلا من له حساب، ولا تظهر صور فريق إلا إذا وافق كل أعضائه على نشر الصور.' }), ...listView()], live);
      if (focusKey) { const f = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    return { el, start: async () => { paint(); await load(); paint(); } };
  }
  // the admin: every approved team's links, with a way to clear one that is not right
  function teamLinksDesk() {
    const el = h('section', { class: 'a-card a-tlinks-d', hidden: true, 'aria-labelledby': 'tld-h', 'data-team-links-desk': '' });
    async function paint(focusKey) {
      const r = await YB.rpc('yb_team_links_public', {});
      if (!r.ok || !Array.isArray(r.data)) { el.hidden = true; return; }
      const rows = r.data.filter(t => (t.links || []).length);
      put(el, h('h3', { id: 'tld-h' }, icon('share'), h('span', { text: 'روابط الفرق' })),
        h('p', { class: 'a-lead', text: 'يضع كل قائد روابط فريقه، فتظهر في صفحة البطولة للجميع. يصلك تنبيه عند كل تغيير؛ امسح أي رابط غير مناسب.' }),
        rows.length ? h('ul', { class: 'a-tool-l' }, rows.map(t => h('li', { 'data-tld': t.team_id }, h('b', { text: t.name }),
          h('ul', { class: 'a-tlinks' }, t.links.filter(l => LINK_NAME[l.kind]).map(l => h('li', {},
            safeHref(l.url) ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow ugc', class: 'a-tlink', dir: 'ltr', text: l.url }) : h('span', { text: LINK_NAME[l.kind] }),
            armed(btn('امسح «' + LINK_NAME[l.kind] + '»', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': `tld-x-${t.team_id}-${l.kind}` }), 'اضغط مرة أخرى للمسح', async () => {
              const x = await YB.rpc('yb_team_links_set', { team_id: t.team_id, links: { [l.kind]: '' } });
              if (!x.ok || !x.data || !x.data.ok) { if (!sessionLost(x)) say(errMsg(x.ok ? { error: x.data && x.data.error } : x)); return; }
              await paint('tld-h'); say('مُسح الرابط.');
            }))))))) : h('p', { class: 'a-empty', text: 'لم يضع أي فريق معتمد روابط بعد.' }));
      el.hidden = false;
      if (focusKey) { const f = el.querySelector('#' + focusKey) || el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (f) { f.tabIndex = -1; f.focus({ preventScroll: true }); } }
    }
    paint();
    return el;
  }
  function albumsGroup(opt) {
    if (!S.albums) { S.albums = albumsDesk('alb', opt); S.albums.start(); }
    return { key: 'albums', label: 'الألبومات', icon: 'image', one: true, nodes: [S.albums.el] };
  }

  /* --- the library (0027): books and links from the admin */
  const LIB_BUCKET = 'yanabee-library';
  function libraryDesk(fk, admin) {
    const B = { list: null, err: '', editing: null };
    const el = h('section', { class: 'a-card a-lib', 'aria-labelledby': fk + '-h', 'data-library': '' });
    const live = h('p', { class: 'a-hint', role: 'status' });
    const tell = t => { live.textContent = t; say(t); };
    async function load() {
      const r = await YB.rpc('yb_library_list', {});
      if (!r.ok) { B.err = 'x'; B.list = null; return; }
      B.err = ''; B.list = Array.isArray(r.data) ? r.data : [];
    }
    async function openBook(x, a) {
      const u = await YB.signedUrls(LIB_BUCKET, [x.path], 3600);
      const href = u && u.ok && u.data && u.data[x.path];
      if (!href) { if (!sessionLost(u)) tell('تعذّر فتح الكتاب الآن. أعد المحاولة.'); return; }
      a.href = href; delete a.dataset.wait;
      window.open(href, '_blank', 'noopener');
    }
    function itemNode(x) {
      const a = x.kind === 'link'
        ? (safeHref(x.url) ? h('a', { class: 'a-lib-a', href: x.url, target: '_blank', rel: 'noopener noreferrer', 'data-fk': fk + '-o-' + x.id }, icon('share'), h('span', { text: x.title })) : h('b', { text: x.title }))
        : h('a', { class: 'a-lib-a', href: '#', target: '_blank', rel: 'noopener', 'data-wait': '1', 'data-fk': fk + '-o-' + x.id, onclick: e => { if (e.currentTarget.dataset.wait) { e.preventDefault(); openBook(x, e.currentTarget); } } }, icon('book-open'), h('span', { text: x.title }));
      return h('li', { class: 'a-lib-i', 'data-lib': x.id }, a,
        h('div', { class: 'a-lib-m' }, chip(x.kind === 'book' ? (/\.epub$/i.test(x.path || '') ? 'كتاب EPUB' : 'كتاب PDF') : 'رابط', 'muted'),
          admin ? chip(x.audience === 'all' ? 'للجميع' : 'لأصحاب الحسابات', x.audience === 'all' ? 'ok' : 'muted') : null),
        x.note ? h('p', { class: 'a-hint', text: x.note }) : null,
        admin && B.editing !== x.id ? h('div', { class: 'a-actions' },
          btn('تعديل', 'user', 'btn-ghost', () => { B.editing = x.id; paint(fk + '-title'); }, { 'data-fk': fk + '-e-' + x.id }),
          armed(btn('احذف', 'trash', 'btn-ghost btn-danger', () => {}, { 'data-fk': fk + '-x-' + x.id }), 'اضغط مرة أخرى للحذف', async () => {
            const r = await YB.rpc('yb_library_remove', { id: x.id });
            if (!r.ok || !r.data || !r.data.ok) { if (!sessionLost(r)) tell(errMsg(r.ok ? { error: r.data && r.data.error } : r)); return; }
            if (r.data.path) await YB.removeFiles(LIB_BUCKET, [r.data.path]);
            await load(); paint(fk + '-add'); tell('حُذف من المكتبة.');
          })) : null,
        admin && B.editing === x.id ? form(x) : null);
    }
    function form(x) {
      const ti = field({ label: 'العنوان', name: 'lib-title', required: true, max: 120, value: x ? x.title : '' });
      const ca = field({ label: 'التصنيف (اختياري)', name: 'lib-cat', max: 40, value: x && x.category ? x.category : '', placeholder: 'مثال: للقادة، تفسير، أنشطة' });
      const nt = field({ label: 'وصف قصير (اختياري)', name: 'lib-note', max: 400, value: x && x.note ? x.note : '' });
      const ur = field({ label: 'الرابط', name: 'lib-url', type: 'url', dir: 'ltr', max: 300, value: x && x.url ? x.url : '', placeholder: 'https://…' });
      ti.input.setAttribute('data-fk', fk + '-title'); ur.input.setAttribute('data-fk', fk + '-url'); ca.input.setAttribute('data-fk', fk + '-cat');
      const fid = uid('lbf');
      const file = h('input', { id: fid, type: 'file', accept: '.pdf,.epub,application/pdf,application/epub+zip', 'data-fk': fk + '-file' });
      const fileBox = h('div', { class: 'a-f' }, h('label', { for: fid, class: 'a-l', text: x && x.path ? 'ملف جديد (اختياري، يحل محل القديم)' : 'ملف الكتاب (PDF أو EPUB، حتى 20 ميغابايت)' }), file);
      const kname = uid('lbk');
      const kinds = h('fieldset', { class: 'a-comps' }, h('legend', { text: 'النوع' }),
        [['link', 'رابط'], ['book', 'كتاب (ملف)']].map(([k, l]) => h('label', { class: 'a-check' }, h('input', { type: 'radio', name: kname, value: k, checked: (x ? x.kind : 'link') === k, 'data-fk': fk + '-k-' + k }), h('span', { text: l }))));
      const audIn = h('input', { type: 'checkbox', checked: x ? x.audience === 'all' : false, 'data-fk': fk + '-all' });
      const aud = h('label', { class: 'a-check' }, audIn, h('span', { text: 'يراه الزوار أيضًا (بلا حساب)' }));
      const kind = () => kinds.querySelector('input:checked').value;
      const sync = () => { const b = kind() === 'book'; ur.hidden = b; fileBox.hidden = !b; };
      kinds.addEventListener('change', sync);
      const prog = h('p', { class: 'a-hint', role: 'status' });
      const f = h('form', { class: 'a-form a-libform', 'aria-label': x ? 'تعديل في المكتبة' : 'إضافة إلى المكتبة' }, ti, kinds, ur, fileBox, ca, nt, aud,
        h('p', { class: 'a-hint', text: 'ضع ما تملك حق نشره فقط (كتب الجمعية، أو كتبًا يأذن أصحابها بنشرها).' }), prog,
        h('div', { class: 'a-actions' }, submitBtn(x ? 'احفظ' : 'أضف إلى المكتبة', 'check'), h('button', { type: 'button', class: 'a-link', text: 'إلغاء', onclick: () => { B.editing = null; paint(fk + '-add'); } })));
      sync();
      bind(f, async () => {
        const t = ti.input.value.replace(/\s+/g, ' ').trim(), k = kind();
        if (t.length < 2) return showErr(f, 'اكتب العنوان (حرفان على الأقل).', ti.input);
        const p = { id: x ? x.id : null, title: t, kind: k, category: ca.input.value.trim(), note: nt.input.value.trim(), audience: audIn.checked ? 'all' : 'members' };
        let up = null;
        if (k === 'link') {
          p.url = ur.input.value.trim();
          if (!linkOk('website', p.url)) return showErr(f, 'الرابط غير مقبول: الصق رابط https كاملًا. روابط مجموعات المحادثة غير مسموحة.', ur.input);
        } else {
          const fl = file.files && file.files[0];
          if (!fl && !(x && x.path)) return showErr(f, 'اختر ملف الكتاب.', file);
          if (fl) {
            const pdf = /\.pdf$/i.test(fl.name), epub = /\.epub$/i.test(fl.name);
            if (!pdf && !epub) return showErr(f, 'الملف يجب أن يكون PDF أو EPUB.', file);
            if (fl.size > 20 * 1024 * 1024) return showErr(f, 'الملف أكبر من 20 ميغابايت.', file);
            up = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}/${pdf ? 'book.pdf' : 'book.epub'}`;
            prog.textContent = 'جارٍ رفع الملف…';
            const u = await YB.upload(LIB_BUCKET, up, fl, pdf ? 'application/pdf' : 'application/epub+zip');
            prog.textContent = '';
            if (!u.ok) { if (sessionLost(u)) return; return showErr(f, errMsg(u), file); }
            p.path = up;
          }
        }
        showErr(f, '');
        const r = await YB.rpc('yb_library_save', { p });
        if (!r.ok || !r.data || !r.data.ok) {
          if (up) await YB.removeFiles(LIB_BUCKET, [up]);
          if (r && sessionLost(r)) return;
          const e = r.data && r.data.error;
          return showErr(f, e === 'bad_link' ? 'الرابط غير مقبول.' : errMsg(r.ok ? { error: e } : r), ti.input);
        }
        if (r.data.old_path) await YB.removeFiles(LIB_BUCKET, [r.data.old_path]);
        B.editing = null;
        await load(); paint(fk + '-add');
        tell(x ? 'حُفظ.' : 'أُضيف إلى المكتبة.');
      });
      return f;
    }
    function paint(focusKey) {
      if (B.err) { put(el); el.hidden = true; return; }
      el.hidden = false;
      const head = h('h3', { id: fk + '-h' }, icon('book-open'), h('span', { text: 'المكتبة' }));
      if (!B.list) { put(el, head, skeleton()); return; }
      el.hidden = !admin && !B.list.length;
      const cats = [];
      B.list.forEach(x => { const c = x.category || 'عام'; if (!cats.includes(c)) cats.push(c); });
      put(el, head,
        h('p', { class: 'a-lead', text: admin ? 'كتب وروابط تضعها الإدارة للقادة والأعضاء والأسر، مرتّبة حسب التصنيف.' : 'كتب وروابط اختارتها الإدارة لك.' }),
        admin ? (B.editing === 'new' ? form(null) : h('div', { class: 'a-actions' }, btn('أضف كتابًا أو رابطًا', 'plus-square', 'btn-primary', () => { B.editing = 'new'; paint(fk + '-title'); }, { 'data-fk': fk + '-add' }))) : null,
        B.list.length ? cats.map(c => h('div', { class: 'a-lib-c', 'data-lib-cat': c }, h('h4', { text: c }),
          h('ul', { class: 'a-lib-l' }, B.list.filter(x => (x.category || 'عام') === c).map(itemNode))))
          : h('p', { class: 'a-empty', text: admin ? 'المكتبة فارغة. أضف أول كتاب أو رابط.' : 'لا شيء في المكتبة بعد.' }), live);
      if (focusKey) { const f = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (f) f.focus({ preventScroll: true }); }
    }
    return { el, start: async () => { paint(); await load(); paint(); } };
  }
  function libraryGroup() {
    if (!S.library) { S.library = libraryDesk('lib', false); S.library.start(); }
    return { key: 'library', label: 'المكتبة', icon: 'book-open', one: true, nodes: [S.library.el] };
  }

  /* ------------------------------------------------------------------ 0028: paid ad spots */
  const AD_PLACES = [['home', 'الصفحة الرئيسية', 'يراه كل زائر للموقع'], ['tournament', 'صفحة البطولة', 'تحت الجدول والنتائج، حيث تتابع الأسر المباريات'],
    ['account', 'داخل الحسابات', 'بطاقة صغيرة في لوحات القادة والأعضاء والأسر'],
    ['side', 'المكان الجانبي', 'عمود صغير بجانب المحتوى في الصفحة الرئيسية وصفحة البطولة واللوحات، وبطاقة صغيرة على الهاتف']];
  const AD_PLACE = Object.fromEntries(AD_PLACES.map(p => [p[0], p[1]]));
  // the side spot (0030) is offered once the admin has given it a price
  const adPlacesFor = cfg => AD_PLACES.filter(([k]) => k !== 'side' || (cfg && cfg.prices && cfg.prices.side));
  const AD_STATUS = { pending: ['بانتظار الدفع', 'sun'], paid: ['دُفع، بانتظار موافقة الإدارة', 'brand'], approved: ['معتمد', 'ok'], rejected: ['مرفوض', 'bad'],
    stopped: ['أُوقف', 'bad'], cancelled: ['سُحب', 'muted'] };
  const AD_ERR = { bad_date: 'اختر يومًا أول من اليوم فصاعدًا، ويومًا أخيرًا بعده (90 يومًا على الأكثر).', bad_time: 'اختر ساعة البدء وساعة الانتهاء، والانتهاء بعد البدء.',
    bad_link: 'الرابط غير مقبول: الصق رابط https كاملًا. روابط مجموعات المحادثة غير مسموحة.', bad_photo: 'الصورة لم تُرفع كما يجب (صورة واحدة حتى 2 ميغابايت). اخترها من جديد.',
    bad_video: 'الفيديو لم يُرفع كما يجب: mp4 أو webm، حتى 15 ميغابايت و30 ثانية.',
    not_paid: 'لا يُعتمد الإعلان قبل تسجيل الدفع.', wrong_status: 'تغيّرت حالة الإعلان. حدّث القائمة.', reason_required: 'اكتب سبب الرفض (3 أحرف على الأقل).',
    too_many_requests: 'لديك 5 إعلانات تنتظر. انتظر حتى يُبتّ في أحدها.' };
  const adErr = r => { const e = (r && r.data && r.data.error) || (r && r.error); return AD_ERR[e] || errMsg(r && r.ok ? { error: e } : r); };
  const adOk = r => !!(r && r.ok && r.data && r.data.ok);
  const AD_BUCKET = 'yanabee-ads';
  const money = (n, cur) => `${Number(n || 0).toLocaleString('ar-u-nu-latn', { maximumFractionDigits: 2 })}${cur ? ' ' + cur : ''}`;
  // the same price rule as the server (yb_ad_price): a whole day, or hours x the hour price but not more than a day
  function adPrice(cfg, places, d1, d2, t1, t2) {
    if (!cfg || !d1 || !d2 || d2 < d1) return null;
    const days = Math.round((new Date(d2 + 'T12:00:00Z') - new Date(d1 + 'T12:00:00Z')) / 864e5) + 1;
    let hrs = null;
    if (t1 && t2) { const [a, b] = [t1, t2].map(t => { const [x, y] = t.split(':').map(Number); return x * 60 + y; }); if (b <= a) return null; hrs = Math.ceil((b - a) / 60); }
    let one = 0;
    places.forEach(pl => {
      const p = (cfg.prices || {})[pl] || {}, day = Number(p.day) || 0, hr = Number(p.hour) || 0;
      one += hrs === null ? day : day > 0 ? Math.min(day, hrs * hr) : hrs * hr;
    });
    return Math.round(one * days * 100) / 100;
  }
  const adWhen = a => [a.start_date === a.end_date ? arDate(a.start_date) : `${arDate(a.start_date)} – ${arDate(a.end_date)}`,
    a.start_time ? `من ${a.start_time} إلى ${a.end_time} كل يوم` : 'طوال اليوم', a.repeat_mode === 'once' ? 'مرة واحدة في اليوم لكل زائر' : 'كلما فُتحت الصفحة'].join(' · ');

  // one ad as visitors see it, clearly labelled «إعلان»
  function adView(a, slot) {
    const img = h('span', { class: 'a-ad-img', hidden: true });
    const files = [a.image, a.video].filter(Boolean);
    if (files.length) photoUrls(files, AD_BUCKET).then(u => {
      const pic = a.image && u[a.image], clip = a.video && u[a.video];
      if (clip) img.replaceChildren(adVideo(clip, pic));
      else if (pic) img.replaceChildren(h('img', { src: pic, alt: '' }));
      img.hidden = !(clip || pic);
    });
    const lk = safeHref(a.link);
    const el = h('aside', { class: 'a-card a-ad' + (slot === 'side' ? ' a-ad-side' : ''), 'aria-label': 'إعلان: ' + a.advertiser, 'data-ad': a.id, 'data-ad-slot': slot },
      h('span', { class: 'a-ad-tag', text: 'إعلان' }),
      h('button', { type: 'button', class: 'a-ad-x', 'aria-label': 'أخفِ هذا الإعلان', 'data-fk': 'adx-' + slot + '-' + a.id,
        onclick: () => { AD_HIDDEN.add(a.id); document.querySelectorAll(`[data-ad="${a.id}"]`).forEach(x => { const w = x.closest('[data-ad-wrap]'); if (w) { put(w); w.hidden = true; } else x.remove(); }); say('أُخفي الإعلان.'); } }, icon('x')),
      img,
      h('div', { class: 'a-ad-t' }, h('small', { text: a.advertiser }), h('b', { text: a.title }), a.body ? h('p', { text: a.body }) : null,
        lk ? h('a', { href: lk, target: '_blank', rel: 'sponsored noopener noreferrer', class: 'a-ad-l', 'data-fk': 'adl-' + a.id }, icon('arrow-left'), h('span', { text: 'زيارة' })) : null));
    return el;
  }
  // an ad's video: muted, looping, played only while it is on screen; people who turn motion off get the picture
  // (or the paused video with its controls)
  const AD_HIDDEN = new Set();
  function adVideo(src, poster) {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce && poster) return h('img', { src: poster, alt: '' });
    const v = h('video', { src, muted: true, loop: true, playsInline: true, preload: 'metadata', 'aria-hidden': reduce ? null : 'true', controls: reduce || null, poster: poster || null, 'data-ad-video': '' });
    v.muted = true; v.defaultMuted = true;
    if (!reduce && window.IntersectionObserver) {
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!v.isConnected) { io.disconnect(); return; }
        if (e.isIntersecting && e.intersectionRatio >= 0.5) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
      }), { threshold: [0, 0.5] });
      io.observe(v);
    }
    return v;
  }
  // the side spot (0030): in the dashboard's side menu on wide screens, a small card at the end of the overview on phones
  function adSideSlots() {
    const rail = h('div', { class: 'a-side-ad', hidden: true, 'data-ad-wrap': '', 'data-ad-side-rail': '' });
    const inline = h('div', { class: 'a-ad-slot a-ad-inline', hidden: true, 'data-ad-wrap': '', 'data-ad-side-inline': '' });
    Promise.resolve(YB.rpc('yb_ads_live', { place: 'side' })).then(r => {
      const list = r && r.ok && Array.isArray(r.data) ? r.data.filter(x => !AD_HIDDEN.has(x.id)) : [];
      const a = adPick(list);
      if (!a) return;
      put(rail, adView(a, 'side')); rail.hidden = false;
      put(inline, adView(a, 'side')); inline.hidden = false;
    }).catch(() => {});
    return { rail, inline };
  }
  // «once a day» ads: remembered on this device only, in the dashboard's own key (a convenience, not a count)
  function adPick(list) {
    const st = dashStore.get(), seen = st.ad || {}, today = isoDay(new Date());
    const a = (list || []).find(x => x.repeat_mode !== 'once' || seen[x.id] !== today);
    if (a && a.repeat_mode === 'once') {
      const keep = {};
      Object.keys(seen).forEach(k => { if (seen[k] === today) keep[k] = today; });
      keep[a.id] = today; st.ad = keep; dashStore.set(st);
    }
    return a || null;
  }
  // the ad spot inside the accounts: nothing shows when there is no ad now
  function adSlotCard() {
    const el = h('div', { class: 'a-ad-slot', hidden: true, 'data-ad-slot-account': '', 'data-ad-wrap': '' });
    Promise.resolve(YB.rpc('yb_ads_live', { place: 'account' })).then(r => {
      const a = r && r.ok && Array.isArray(r.data) ? adPick(r.data.filter(x => !AD_HIDDEN.has(x.id))) : null;
      if (!a) return;
      put(el, adView(a, 'account'));
      el.hidden = false;
    }).catch(() => {});
    return el;
  }

  // the ad form: a grown-up asks for an ad; the admin also enters one for a business without an account
  function adForm(fk, cfg, admin, done) {
    const P = { places: new Set(['home']), timed: false, repeat: 'always' };
    const adv = field({ label: 'اسم الجهة المعلنة', name: fk + '-adv', required: true, max: 80, placeholder: 'مثال: مكتبة النور' });
    const ct = admin ? field({ label: 'رقم التواصل مع الجهة (للإدارة فقط)', name: fk + '-ct', max: 80, dir: 'ltr', mode: 'tel' }) : null;
    const ti = field({ label: 'عنوان الإعلان', name: fk + '-title', required: true, max: 80, placeholder: 'مثال: خصم 20% على المصاحف' });
    const bid = uid('adb');
    const bd = h('textarea', { id: bid, rows: 2, maxLength: 240, 'data-fk': fk + '-body', placeholder: 'سطر أو سطران عن العرض (اختياري)' });
    const lk = field({ label: 'رابط (اختياري)', name: fk + '-link', type: 'url', dir: 'ltr', max: 300, placeholder: 'https://…' });
    const today = isoDay(new Date());
    const d1 = field({ label: 'أول يوم', name: fk + '-d1', type: 'date', required: true, dir: 'ltr', value: today });
    const d2 = field({ label: 'آخر يوم', name: fk + '-d2', type: 'date', required: true, dir: 'ltr', value: today });
    const t1 = field({ label: 'من الساعة', name: fk + '-t1', type: 'time', dir: 'ltr', value: '18:00' });
    const t2 = field({ label: 'إلى الساعة', name: fk + '-t2', type: 'time', dir: 'ltr', value: '21:00' });
    [[adv, 'adv'], [ti, 'title'], [lk, 'link'], [d1, 'd1'], [d2, 'd2'], [t1, 't1'], [t2, 't2']].concat(ct ? [[ct, 'ct']] : []).forEach(([f, k]) => f.input.setAttribute('data-fk', fk + '-' + k));
    d1.input.min = today; d2.input.min = today;
    const pid = uid('adp');
    const pick = h('input', { id: pid, type: 'file', accept: 'image/*', 'data-fk': fk + '-file' });
    const vid = uid('adv');
    const vpick = h('input', { id: vid, type: 'file', accept: 'video/mp4,video/webm', 'data-fk': fk + '-video', 'aria-describedby': vid + '-h' });
    const est = h('p', { class: 'a-ad-est', 'aria-live': 'polite', 'data-ad-est': '' });
    const timeBox = h('div', { class: 'a-grid2', hidden: true }, t1, t2);
    const priceOf = pl => { const p = (cfg.prices || {})[pl] || {}; return `${money(p.day, cfg.currency)} لليوم${Number(p.hour) ? ' · ' + money(p.hour, cfg.currency) + ' للساعة' : ''}`; };
    const places = h('fieldset', { class: 'a-comps' }, h('legend', { text: 'أين يظهر الإعلان؟' }),
      adPlacesFor(cfg).map(([k, l, why]) => {
        const inp = h('input', { type: 'checkbox', value: k, checked: P.places.has(k), 'data-fk': fk + '-pl-' + k });
        inp.addEventListener('change', () => { if (inp.checked) P.places.add(k); else P.places.delete(k); calc(); });
        return h('label', { class: 'a-check a-ad-pl' }, inp, h('span', {}, h('b', { text: l }), h('small', { text: `${why} — ${priceOf(k)}` })));
      }));
    const radio = (key, legend, items, cur, on) => {
      const name = uid('adr');
      return h('fieldset', { class: 'a-comps' }, h('legend', { text: legend }),
        items.map(([v, l]) => { const i = h('input', { type: 'radio', name, value: v, checked: cur === v, 'data-fk': `${fk}-${key}-${v}` }); i.addEventListener('change', () => { if (i.checked) on(v); }); return h('label', { class: 'a-check' }, i, h('span', { text: l })); }));
    };
    const timing = radio('time', 'متى يظهر كل يوم؟', [['all', 'طوال اليوم'], ['window', 'في وقت محدد كل يوم']], 'all', v => { P.timed = v === 'window'; timeBox.hidden = !P.timed; calc(); });
    const repeat = radio('rep', 'كم مرة يراه الزائر؟', [['always', 'كلما فتح الصفحة'], ['once', 'مرة واحدة في اليوم']], 'always', v => { P.repeat = v; });
    function calc() {
      const n = adPrice(cfg, [...P.places], d1.input.value, d2.input.value, P.timed ? t1.input.value : null, P.timed ? t2.input.value : null);
      est.textContent = n === null || !P.places.size ? 'اختر مكانًا والأيام لترى السعر.' : `السعر: ${money(n, cfg.currency)}`;
    }
    [d1, d2, t1, t2].forEach(f => f.input.addEventListener('input', calc));
    const prog = h('p', { class: 'a-hint', role: 'status' });
    const f = h('form', { class: 'a-form a-adform', 'aria-label': admin ? 'إعلان لجهة' : 'طلب إعلان' }, adv, ct, ti,
      h('div', { class: 'a-f' }, h('label', { for: bid, class: 'a-l', text: 'نص قصير (اختياري)' }), bd), lk,
      h('div', { class: 'a-f' }, h('label', { for: pid, class: 'a-l', text: 'صورة أو شعار (اختياري)' }), pick),
      h('div', { class: 'a-f' }, h('label', { for: vid, class: 'a-l', text: 'فيديو قصير (اختياري)' }), vpick,
        h('small', { class: 'a-hint', id: vid + '-h', text: 'mp4 أو webm، حتى 30 ثانية و15 ميغابايت. يظهر بلا صوت ويعمل فقط حين يراه الزائر.' })),
      places, h('div', { class: 'a-grid2' }, d1, d2), timing, timeBox, repeat, est,
      h('p', { class: 'a-hint', text: 'يراجع المشرف كل إعلان. لا يُقبل ما لا يناسب أطفالًا وأسرًا، ولا روابط مجموعات محادثة.' }), prog,
      h('div', { class: 'a-actions' }, submitBtn(admin ? 'أضف الإعلان' : 'أرسل الطلب', 'send')));
    calc();
    bind(f, async () => {
      const a = adv.input.value.replace(/\s+/g, ' ').trim(), t = ti.input.value.replace(/\s+/g, ' ').trim(), l = lk.input.value.trim();
      if (a.length < 2) return showErr(f, 'اكتب اسم الجهة المعلنة.', adv.input);
      if (t.length < 2) return showErr(f, 'اكتب عنوان الإعلان.', ti.input);
      if (l && !linkOk('website', l)) return showErr(f, AD_ERR.bad_link, lk.input);
      if (!P.places.size) return showErr(f, 'اختر مكانًا واحدًا على الأقل.', places.querySelector('input'));
      if (!d1.input.value || !d2.input.value || d2.input.value < d1.input.value) return showErr(f, AD_ERR.bad_date, d1.input);
      if (P.timed && (!t1.input.value || !t2.input.value || t2.input.value <= t1.input.value)) return showErr(f, AD_ERR.bad_time, t1.input);
      const vf = vpick.files && vpick.files[0];
      if (vf) {
        if (!/^video\/(mp4|webm)$/.test(vf.type) || vf.size > 15 * 1024 * 1024) return showErr(f, AD_ERR.bad_video, vpick);
        const secs = await new Promise(res => { const t = document.createElement('video'); const u = URL.createObjectURL(vf); t.preload = 'metadata';
          t.onloadedmetadata = () => { URL.revokeObjectURL(u); res(t.duration); }; t.onerror = () => { URL.revokeObjectURL(u); res(NaN); }; t.src = u; setTimeout(() => res(NaN), 8000); });
        if (Number.isFinite(secs) && secs > 30.5) return showErr(f, AD_ERR.bad_video, vpick);
      }
      let image = null, video = null;
      const fl = pick.files && pick.files[0];
      if (fl) {
        prog.textContent = 'جارٍ رفع الصورة…';
        let blob;
        try { blob = await shrinkPhoto(fl, 900); } catch (e) { prog.textContent = ''; return showErr(f, YB.errorText(e), pick); }
        image = `${S.uid}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.jpg`;
        const u = await YB.upload(AD_BUCKET, image, blob, 'image/jpeg');
        prog.textContent = '';
        if (!u.ok) { if (sessionLost(u)) return; return showErr(f, errMsg(u), pick); }
      }
      if (vf) {
        prog.textContent = 'جارٍ رفع الفيديو…';
        video = `${S.uid}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.${vf.type === 'video/webm' ? 'webm' : 'mp4'}`;
        const u = await YB.upload(AD_BUCKET, video, vf, vf.type);
        prog.textContent = '';
        if (!u.ok) { if (image) await YB.removeFiles(AD_BUCKET, [image]); if (sessionLost(u)) return; return showErr(f, errMsg(u), vpick); }
      }
      showErr(f, '');
      const r = await YB.rpc('yb_ad_submit', { p: { advertiser: a, contact: ct ? ct.input.value.trim() : null, title: t, body: bd.value.trim(), link: l, image, video,
        places: [...P.places], start_date: d1.input.value, end_date: d2.input.value, start_time: P.timed ? t1.input.value : null, end_time: P.timed ? t2.input.value : null, repeat_mode: P.repeat } });
      if (!adOk(r)) { const up = [image, video].filter(Boolean); if (up.length) await YB.removeFiles(AD_BUCKET, up); if (sessionLost(r)) return; return showErr(f, adErr(r), adv.input); }
      await done(r.data);
    });
    return f;
  }

  // a grown-up: «أعلن معنا» (the prices, the form, their own ads and how to pay)
  function adRequestCard() {
    const el = h('section', { class: 'a-card a-adreq', hidden: true, 'aria-labelledby': 'adq-h', 'data-ad-request': '' });
    const D = { cfg: null, mine: [], open: false };
    const live = h('p', { class: 'a-hint', role: 'status' });
    const tell = t => { live.textContent = t; say(t); };
    async function load() {
      const [c, m] = await Promise.all([YB.rpc('yb_ads_config', {}), YB.rpc('yb_ads_mine', {})]);
      if (!c.ok || !c.data || !c.data.prices) return false;
      D.cfg = c.data; D.mine = m.ok && Array.isArray(m.data) ? m.data : [];
      return true;
    }
    function paint(focusKey) {
      const c = D.cfg;
      put(el, h('h3', { id: 'adq-h' }, icon('megaphone'), h('span', { text: 'أعلن معنا' })),
        h('p', { class: 'a-lead', text: 'لجهة أو محل يريد أن يصل إلى أسر المسابقة: اختر المكان والأيام والوقت، فيظهر السعر. يُنشر الإعلان بعد أن تتسلّم الإدارة المبلغ وتوافق عليه.' }),
        h('ul', { class: 'a-ad-prices', 'aria-label': 'الأسعار' }, adPlacesFor(c).map(([k, l]) => { const p = (c.prices || {})[k] || {};
          return h('li', {}, h('b', { text: l }), h('span', { text: `${money(p.day, c.currency)} لليوم` }), Number(p.hour) ? h('small', { text: `أو ${money(p.hour, c.currency)} للساعة في وقت محدد` }) : null); })),
        D.open ? adForm('adq', c, false, async d => { D.open = false; await load(); paint('adq-new'); tell(`أُرسل الطلب. السعر ${money(d.ad.price, d.ad.currency)}. ${d.pay_note || 'تواصل مع إدارة المسابقة للدفع.'}`); })
          : h('div', { class: 'a-actions' }, btn('اطلب إعلانًا', 'megaphone', 'btn-primary', () => { D.open = true; paint('adq-adv'); }, { 'data-fk': 'adq-new' })),
        D.mine.length ? h('div', { 'data-ad-mine': '' }, h('h4', { text: 'إعلاناتي' }), h('ul', { class: 'a-ad-l' }, D.mine.map(a => h('li', { class: 'a-ad-i', 'data-my-ad': a.id },
          h('div', { class: 'a-pl-h' }, h('b', { text: a.title }), chip((AD_STATUS[a.status] || [a.status])[0], (AD_STATUS[a.status] || [])[1])),
          h('p', { class: 'a-ev-m', text: `${a.places.map(p => AD_PLACE[p]).join('، ')} · ${adWhen(a)}` }),
          h('p', { class: 'a-ev-m', text: `السعر: ${money(a.price, a.currency)}` }),
          a.status === 'pending' && c.pay_note ? h('p', { class: 'a-alb-rn', 'data-pay-note': '', text: 'طريقة الدفع: ' + c.pay_note }) : null,
          a.review_note && (a.status === 'rejected' || a.status === 'stopped') ? h('p', { class: 'a-hint', text: 'ملاحظة الإدارة: ' + a.review_note }) : null,
          a.status === 'pending' ? h('div', { class: 'a-actions' }, armed(btn('اسحب الطلب', 'x', 'btn-ghost', () => {}, { 'data-fk': 'adq-x-' + a.id }), 'اضغط مرة أخرى للسحب', async () => {
            const r = await YB.rpc('yb_ad_cancel', { id: a.id });
            if (!adOk(r)) { if (!sessionLost(r)) tell(adErr(r)); return; }
            { const up = [r.data.image, r.data.video].filter(Boolean); if (up.length) await YB.removeFiles(AD_BUCKET, up); }
            await load(); paint('adq-new'); tell('سُحب الطلب.');
          })) : null)))) : null, live);
      if (focusKey) { const x = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (x) x.focus({ preventScroll: true }); }
    }
    load().then(okk => { if (!okk) return; el.hidden = false; paint(); }).catch(() => {});
    return el;
  }
  function adsGroup() {
    if (!S.adsReq) S.adsReq = adRequestCard();
    return { key: 'ads', label: 'أعلن معنا', icon: 'megaphone', one: true, nodes: [S.adsReq] };
  }

  // the admin: prices, the ads waiting for payment, waiting for approval, live and past
  // the admin checks the picture and the video before approving (the video does not play by itself here)
  function adMediaPreview(a) {
    const files = [a.image, a.video].filter(Boolean);
    if (!files.length) return null;
    const box = h('div', { class: 'a-ad-prev', 'data-ad-preview': a.id, 'aria-label': 'صورة الإعلان وفيديوه' });
    photoUrls(files, AD_BUCKET).then(u => {
      put(box, a.image && u[a.image] ? h('img', { src: u[a.image], alt: 'صورة الإعلان' }) : null,
        a.video && u[a.video] ? (() => { const v = h('video', { src: u[a.video], controls: true, preload: 'metadata', playsInline: true, 'aria-label': 'فيديو الإعلان' }); v.muted = true; return v; })() : null);
    });
    return box;
  }
  function adsDesk() {
    const el = h('section', { class: 'a-card a-adsdesk', 'aria-labelledby': 'ads-h', 'data-ads-desk': '' });
    const D = { cfg: null, list: [], err: false, adding: false };
    const live = h('p', { class: 'a-hint', role: 'status', 'data-ads-msg': '' });
    const tell = t => { live.textContent = t; say(t); };
    async function load() {
      const [c, l] = await Promise.all([YB.rpc('yb_ads_config', {}), YB.rpc('yb_ads_admin', {})]);
      if (!c.ok || !l.ok) { D.err = true; return; }
      D.err = false; D.cfg = c.data; D.list = Array.isArray(l.data) ? l.data : [];
    }
    async function act(rpcName, args, okText, focusKey) {
      const r = await YB.rpc(rpcName, args);
      if (!adOk(r)) { if (!sessionLost(r)) tell(adErr(r)); return; }
      await load(); paint(focusKey); tell(okText);
    }
    function settings() {
      const c = D.cfg, ins = {};
      const rows = AD_PLACES.map(([k, l]) => {
        const p = (c.prices || {})[k] || {};
        const dI = field({ label: `${l}: سعر اليوم`, name: 'adp-d-' + k, type: 'number', mode: 'decimal', value: String(Number(p.day) || 0) });
        const hI = field({ label: `${l}: سعر الساعة`, name: 'adp-h-' + k, type: 'number', mode: 'decimal', value: String(Number(p.hour) || 0), hint: 'لإعلان يظهر في وقت محدد كل يوم؛ لا يتجاوز سعر اليوم.' });
        [dI, hI].forEach(x => { x.input.min = '0'; x.input.step = '0.5'; });
        dI.input.setAttribute('data-fk', 'adp-d-' + k); hI.input.setAttribute('data-fk', 'adp-h-' + k);
        ins[k] = [dI, hI];
        return h('div', { class: 'a-grid2' }, dI, hI);
      });
      const cur = field({ label: 'العملة', name: 'adp-cur', max: 20, value: c.currency || '', placeholder: 'مثال: ريال' });
      const nid = uid('apn');
      const note = h('textarea', { id: nid, rows: 2, maxLength: 500, 'data-fk': 'adp-note', placeholder: 'مثال: حوّل المبلغ إلى حساب الجمعية ثم أرسل الإيصال لمشرف المسابقة.' });
      note.value = c.pay_note || '';
      cur.input.setAttribute('data-fk', 'adp-cur');
      const f = h('form', { class: 'a-form', 'aria-label': 'أسعار الإعلانات' }, rows, cur,
        h('div', { class: 'a-f' }, h('label', { for: nid, class: 'a-l', text: 'طريقة الدفع (تظهر للمعلن)' }), note),
        h('div', { class: 'a-actions' }, submitBtn('احفظ الأسعار', 'check')));
      bind(f, async () => {
        const prices = {};
        for (const k of Object.keys(ins)) { const d = Number(ins[k][0].input.value), hr = Number(ins[k][1].input.value); if (!(d >= 0) || !(hr >= 0)) return showErr(f, 'الأسعار أرقام من صفر فما فوق.', ins[k][0].input); prices[k] = { day: d, hour: hr }; }
        const r = await YB.rpc('yb_ads_config_set', { p: { prices, currency: cur.input.value.trim(), pay_note: note.value.trim() } });
        if (!adOk(r)) { if (sessionLost(r)) return; return showErr(f, adErr(r)); }
        await load(); paint('ads-set'); tell('حُفظت الأسعار.');
      });
      return h('details', { class: 'a-fold', open: !Object.values(c.prices || {}).some(p => Number(p.day) || Number(p.hour)) },
        h('summary', { 'data-fk': 'ads-set', text: 'الأسعار وطريقة الدفع' }), f);
    }
    function item(a) {
      const st = AD_STATUS[a.status] || [a.status, 'muted'];
      const acts = [];
      if (a.status === 'pending') {
        const rid = uid('adr');
        const ref = h('input', { id: rid, type: 'text', maxLength: 80, class: 'a-in', 'data-fk': 'adref-' + a.id, placeholder: 'رقم الإيصال أو «نقدًا»' });
        acts.push(h('div', { class: 'a-alb-ret' }, h('label', { for: rid, class: 'a-l', text: 'تسلّمت المبلغ؟' }), ref,
          btn('سجّل الدفع', 'check', 'btn-primary', () => act('yb_ad_paid', { id: a.id, paid: true, ref: ref.value.trim() || null }, 'سُجّل الدفع. يمكنك الآن الموافقة على الإعلان.', 'adok-' + a.id), { 'data-fk': 'adpay-' + a.id })),
          h('p', { class: 'a-hint', text: 'لا تظهر «وافق وانشر» قبل تسجيل الدفع.' }));
      }
      if (a.status === 'paid') acts.push(h('div', { class: 'a-actions' },
        btn('وافق وانشر', 'check', 'btn-primary', () => act('yb_ad_review', { id: a.id, action: 'approve', note: null }, 'اعتُمد الإعلان، ويظهر في أيامه وساعاته.', 'ads-set'), { 'data-fk': 'adok-' + a.id }),
        btn('لم يُدفع بعد', 'repeat', 'btn-ghost', () => act('yb_ad_paid', { id: a.id, paid: false, ref: null }, 'أُعيد الإعلان إلى «بانتظار الدفع».', 'adpay-' + a.id), { 'data-fk': 'adunpay-' + a.id })));
      if (a.status === 'pending' || a.status === 'paid') {
        const wid = uid('adw');
        const why = h('input', { id: wid, type: 'text', maxLength: 300, class: 'a-in', 'data-fk': 'adwhy-' + a.id, placeholder: 'سبب الرفض' });
        acts.push(h('div', { class: 'a-alb-ret' }, h('label', { for: wid, class: 'a-l', text: 'لا يناسب؟' }), why,
          btn('ارفض', 'x', 'btn-ghost btn-danger', () => act('yb_ad_review', { id: a.id, action: 'reject', note: why.value.trim() }, 'رُفض الإعلان، ووصل السبب لصاحبه.', 'ads-set'), { 'data-fk': 'adno-' + a.id })));
      }
      if (a.status === 'approved') acts.push(h('div', { class: 'a-actions' }, armed(btn('أوقف الإعلان', 'x', 'btn-ghost btn-danger', () => {}, { 'data-fk': 'adstop-' + a.id }), 'اضغط مرة أخرى للإيقاف',
        () => act('yb_ad_review', { id: a.id, action: 'stop', note: null }, 'أُوقف الإعلان.', 'ads-set'))));
      return h('li', { class: 'a-ad-i', 'data-admin-ad': a.id },
        h('div', { class: 'a-pl-h' }, h('b', { text: `${a.advertiser}: ${a.title}` }), chip(st[0], st[1])),
        a.body ? h('p', { class: 'a-hint', text: a.body }) : null, adMediaPreview(a),
        h('p', { class: 'a-ev-m', text: `${a.places.map(p => AD_PLACE[p]).join('، ')} · ${adWhen(a)}` }),
        h('p', { class: 'a-ev-m', text: [`السعر: ${money(a.price, a.currency)}`, a.paid_ref ? 'الإيصال: ' + a.paid_ref : null, a.owner_name ? 'طلبه: ' + a.owner_name : null, a.contact ? 'التواصل: ' + a.contact : null].filter(Boolean).join(' · ') }),
        safeHref(a.link) ? h('p', { class: 'a-hint' }, h('a', { href: a.link, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr', text: a.link })) : null,
        a.review_note ? h('p', { class: 'a-hint', text: 'ملاحظة: ' + a.review_note }) : null, acts);
    }
    function paint(focusKey) {
      const head = h('h3', { id: 'ads-h' }, icon('megaphone'), h('span', { text: 'الإعلانات المدفوعة' }));
      if (D.err) { put(el); el.hidden = true; return; }
      el.hidden = false;
      if (!D.cfg) { put(el, head, skeleton()); return; }
      const g = k => D.list.filter(a => k.includes(a.status));
      const today = isoDay(new Date());
      const liveNow = g(['approved']).filter(a => a.end_date >= today), past = D.list.filter(a => ['rejected', 'stopped', 'cancelled'].includes(a.status) || (a.status === 'approved' && a.end_date < today));
      const sec = (title, list, key) => list.length ? h('div', { class: 'a-ads-g', 'data-ads-group': key }, h('h4', { text: `${title} (${list.length})` }), h('ul', { class: 'a-ad-l' }, list.map(item))) : null;
      put(el, head,
        h('p', { class: 'a-lead', text: 'أماكن الإعلان: الصفحة الرئيسية، وصفحة البطولة، وداخل الحسابات. يظهر الإعلان في أيامه وساعاته فقط، وعليه كلمة «إعلان». لا يُعتمد قبل أن تسجّل أنك تسلّمت المبلغ.' }),
        settings(),
        D.adding ? adForm('ada', D.cfg, true, async () => { D.adding = false; await load(); paint('ada-new'); tell('أُضيف الإعلان بانتظار الدفع.'); })
          : h('div', { class: 'a-actions' }, btn('إعلان لجهة بلا حساب', 'plus-square', 'btn-ghost', () => { D.adding = true; paint('ada-adv'); }, { 'data-fk': 'ada-new' })),
        sec('بانتظار الدفع', g(['pending']), 'pending'), sec('دُفع، بانتظار موافقتك', g(['paid']), 'paid'), sec('معتمدة (الآن أو قادمة)', liveNow, 'live'),
        past.length ? h('details', { class: 'a-past' }, h('summary', { text: `منتهية أو مرفوضة (${past.length})` }), h('ul', { class: 'a-ad-l' }, past.map(item))) : null,
        D.list.length ? null : h('p', { class: 'a-empty', text: 'لا إعلانات بعد.' }), live);
      if (focusKey) { const x = el.querySelector(`[data-fk="${CSS.escape(focusKey)}"]`); if (x) x.focus({ preventScroll: true }); }
    }
    return { el, start: async () => { paint(); await load(); paint(); } };
  }

  /* --- the leader handover (yb_transfer_team), from «الأشخاص» */
  // the box stays empty until it is opened (the candidate list names other people)
  function transferBox(p, team) {
    const box = h('div', { class: 'a-transfer', hidden: true, 'data-transfer': p.id });
    box.open = () => { if (!box.firstChild) fillTransfer(box, p, team); box.hidden = false; const f = box.querySelector('select'); if (f) f.focus(); };
    return box;
  }
  function fillTransfer(box, p, team) {
    const leads = new Set(A.teams.map(t => t.leader_id));
    const inTeam = new Map(A.members.filter(m => m.user_id).map(m => [m.user_id, m.team_id]));
    const cands = A.profiles.filter(x => x.id !== p.id && (x.role === 'member' || x.role === 'parent' || (x.role === 'leader' && !leads.has(x.id)))
      && (!inTeam.has(x.id) || inTeam.get(x.id) === team.id));
    const sid = uid('f');
    const sel = h('select', { id: sid, class: 'a-select', 'data-fk': 'tr-to-' + p.id },
      h('option', { value: '', text: cands.length ? 'اختر القائد الجديد' : 'لا يوجد حساب مناسب بعد' }),
      cands.map(x => h('option', { value: x.id, text: `${x.full_name || x.email} · ${ROLE[x.role] || x.role}${inTeam.get(x.id) === team.id ? ' · في الفريق' : ''}` })));
    const fate = uid('fate');
    const opt = (v, label, on) => h('label', { class: 'a-check' }, h('input', { type: 'radio', name: fate, value: v, checked: !!on, 'data-fk': `tr-${v}-${p.id}` }), h('span', { text: label }));
    const msg = h('p', { class: 'a-live-msg', role: 'alert', hidden: true });
    const go = armed(btn('سلّم الفريق', 'repeat', 'btn-primary', null, { 'data-fk': 'tr-go-' + p.id }), 'اضغط مرة أخرى للتأكيد', async () => {
      msg.hidden = true;
      if (!sel.value) { msg.textContent = 'اختر من سيقود الفريق.'; msg.hidden = false; sel.focus(); return; }
      const f = box.querySelector(`input[name="${fate}"]:checked`).value;
      const r = await YB.rpc('yb_transfer_team', { team_id: team.id, new_leader: sel.value, old_stays: f === 'stay', old_role: f === 'stay' ? 'member' : f });
      if (!r.ok || !r.data || !r.data.ok) { if (r && sessionLost(r)) return; msg.textContent = errMsg(r.ok ? { error: r.data && r.data.error } : r); msg.hidden = false; return; }
      await refreshAdmin(`سُلّم «${team.name}» إلى قائده الجديد، وأُبلغ الطرفان.`, 'rs-' + p.id);
    });
    put(box, h('p', { class: 'a-hint', text: `يقود «${team.name}». ليصبح دوره غير «قائد فريق»، اختر من يتولى الفريق: ولي أمر، أو عضو في الفريق، أو قائد بلا فريق.` }),
      h('div', { class: 'a-f' }, h('label', { for: sid, class: 'a-l', text: 'القائد الجديد' }), sel),
      h('fieldset', { class: 'a-comps' }, h('legend', { text: 'وماذا عن القائد الحالي؟' }),
        opt('stay', 'يبقى في الفريق عضوًا', true), opt('parent', 'يغادر الفريق ويصبح ولي أمر'), opt('member', 'يغادر الفريق ويبقى حسابًا بلا فريق')),
      msg, h('div', { class: 'a-actions' }, go));
  }

  /* --- the admin's statistics (yb_analytics): charts with a table behind each one */
  function vizTip(host) {
    const tip = h('div', { class: 'a-viz-tip', role: 'tooltip', hidden: true });
    host.append(tip);
    const show = (t, x, y) => {
      tip.textContent = t; tip.hidden = false;
      const hb = host.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.max(4, Math.min(hb.width - w - 4, x - hb.left - w / 2)) + 'px';
      tip.style.top = Math.max(4, y - hb.top - tip.offsetHeight - 12) + 'px';
    };
    host.addEventListener('pointerover', e => { const m = e.target.closest('[data-tip]'); if (m && host.contains(m)) { const b = m.getBoundingClientRect(); show(m.dataset.tip, b.left + b.width / 2, b.top); } });
    host.addEventListener('pointerout', e => { if (!e.relatedTarget || !host.contains(e.relatedTarget) || !e.relatedTarget.closest('[data-tip]')) tip.hidden = true; });
    host.addEventListener('focusin', e => { const m = e.target.closest('[data-tip]'); if (m) { const b = m.getBoundingClientRect(); show(m.dataset.tip, b.left + b.width / 2, b.top); } });
    host.addEventListener('focusout', () => { tip.hidden = true; });
    return { show, hide: () => { tip.hidden = true; } };
  }
  const sv = (tag, a) => { const e = document.createElementNS(SVGNS, tag); Object.keys(a || {}).forEach(k => e.setAttribute(k, String(a[k]))); return e; };
  const fmtN = n => (Number(n) || 0).toLocaleString('ar-u-nu-latn');
  const dayLabel = d => { try { return new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short' }); } catch (e) { return d; } };
  function vizCard(title, sub, chart, table, cls) {
    const id = uid('viz');
    return h('figure', { class: 'a-card a-viz' + (cls ? ' ' + cls : ''), 'aria-labelledby': id },
      h('figcaption', {}, h('h4', { id, text: title }), sub ? h('p', { class: 'a-hint', text: sub }) : null), chart,
      table ? h('details', { class: 'a-viz-t' }, h('summary', { text: 'اعرض الأرقام جدولًا' }), table) : null);
  }
  function vizTable(cols, rows) {
    return h('div', { class: 'a-tablewrap' }, h('table', { class: 'a-tbl' }, h('thead', {}, h('tr', {}, cols.map(c => h('th', { scope: 'col', text: c })))),
      h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => i === 0 ? h('th', { scope: 'row', text: String(c) }) : h('td', { text: String(c) })))))));
  }
  // horizontal bars, one hue; the value is written beside each bar
  function barList(items, opts) {
    opts = opts || {};
    const max = Math.max(1, ...items.map(i => i.max || i.value || 0));
    return h('ul', { class: 'a-hbars' + (opts.cls ? ' ' + opts.cls : '') }, items.map(i => {
      const w = Math.round(100 * (i.value || 0) / (i.max || max));
      return h('li', { class: 'a-hb' }, h('span', { class: 'a-hb-l', text: i.label }),
        h('span', { class: 'a-hb-t', tabindex: '0', 'data-tip': i.tip || `${i.label}: ${fmtN(i.value)}` }, h('span', { class: 'a-hb-f', style: `width:${w}%` })),
        h('b', { class: 'a-hb-v', text: i.text || fmtN(i.value) }));
    }));
  }
  // lines over days (the oldest day on the right, as Arabic reads), with a crosshair and a tooltip
  function lineChart(days, series, opts) {
    opts = opts || {};
    const W = 640, H = 200, pl = 10, pr = 34, pt = 14, pb = 26;
    const n = days.length;
    const max = Math.max(1, ...series.flatMap(s => s.values));
    const x = i => pl + (n <= 1 ? 0 : (W - pl - pr) * (1 - i / (n - 1)));
    const y = v => pt + (H - pt - pb) * (1 - v / max);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'a-line', role: 'img', 'aria-label': opts.label || '' });
    [0, 0.5, 1].forEach(f => {
      const v = Math.round(max * f);
      svg.append(sv('line', { x1: pl, x2: W - pr, y1: y(v), y2: y(v), class: 'g' }));
      const t = sv('text', { x: W - pr + 6, y: y(v) + 4, class: 'ax' }); t.textContent = fmtN(v); svg.append(t);
    });
    [0, n - 1].forEach(i => { if (i < 0) return; const t = sv('text', { x: x(i), y: H - 6, class: 'ax', 'text-anchor': i === 0 ? 'end' : 'start' }); t.textContent = dayLabel(days[i]); svg.append(t); });
    series.forEach((s, k) => {
      const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
      svg.append(sv('polyline', { points: pts, class: 'ln s' + (k + 1) }));
    });
    const cross = sv('line', { y1: pt, y2: H - pb, class: 'cx', visibility: 'hidden' });
    const dots = series.map((s, k) => sv('circle', { r: 4.5, class: 'dt s' + (k + 1), visibility: 'hidden' }));
    svg.append(cross, ...dots);
    const wrap = h('div', { class: 'a-line-w', tabindex: '0', 'aria-label': (opts.label || '') + '. استخدم الأسهم للتنقل بين الأيام.' }, svg);
    const tip = vizTip(wrap);
    let at = -1;
    const mark = i => {
      at = Math.max(0, Math.min(n - 1, i));
      cross.setAttribute('x1', x(at)); cross.setAttribute('x2', x(at)); cross.setAttribute('visibility', 'visible');
      dots.forEach((d, k) => { d.setAttribute('cx', x(at)); d.setAttribute('cy', y(series[k].values[at])); d.setAttribute('visibility', 'visible'); });
      const r = svg.getBoundingClientRect();
      tip.show(`${dayLabel(days[at])} · ` + series.map(s => `${s.name}: ${fmtN(s.values[at])}`).join(' · '), r.left + r.width * x(at) / W, r.top + r.height * Math.min(...series.map(s => y(s.values[at]))) / H);
    };
    const off = () => { cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); tip.hide(); };
    wrap.addEventListener('pointermove', e => { const r = svg.getBoundingClientRect(); const px = (e.clientX - r.left) * W / r.width; mark(Math.round((1 - (px - pl) / (W - pl - pr)) * (n - 1))); });
    wrap.addEventListener('pointerleave', off);
    wrap.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { e.preventDefault(); mark(at < 0 ? 0 : at + 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); mark(at < 0 ? n - 1 : at - 1); } else if (e.key === 'Escape') off(); });
    wrap.addEventListener('blur', off);
    const legend = series.length > 1 ? h('ul', { class: 'a-legend' }, series.map((s, k) => h('li', {}, h('i', { class: 's' + (k + 1), 'aria-hidden': 'true' }), h('span', { text: `${s.name} (${fmtN(opts.total ? s.values.reduce((a, b) => a + b, 0) : (s.values[s.values.length - 1] || 0))})` })))) : null;
    return h('div', {}, legend, wrap);
  }
  // fill the gaps of a [{d, n}] list over the last `span` days (oldest first)
  function daySeries(rows, span, key) {
    const m = new Map((rows || []).map(r => [String(r.d).slice(0, 10), Number(r[key || 'n']) || 0]));
    const out = [];
    for (let i = span - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = isoDay(d); out.push([k, m.get(k) || 0]); }
    return out;
  }
  function drawAdminStats(panel) {
    const box = h('div', { class: 'a-an', 'data-stats': '' });
    panel.append(box);
    const paint = () => {
      const st = A.stats;
      if (!st) { put(box, skeleton()); return; }
      if (st.error) { put(box, errorBlock(st.error, async () => { A.stats = null; paint(); await loadStats(); paint(); })); return; }
      const t = st.teams || {}, m = st.members || {}, fd = st.feed || {}, pj = st.projects || {}, g = st.goals || {}, ms = st.matches || {}, nt = st.notes || {}, jd = st.judging || {};
      const bs = t.by_status || {}, fee = t.fee || {};
      const approved = bs.approved || 0, inComp = (t.list || []).length;
      const played = Object.values(ms).reduce((a, c) => a + (c.approved || 0), 0);
      const consentPct = m.minors ? Math.round(100 * (m.consents || 0) / m.minors) : null;
      const readPct = nt.total ? Math.round(100 * (nt.read || 0) / nt.total) : null;
      const reactions = Object.values(fd.reactions || {}).reduce((a, b) => a + b, 0);
      const kp = kpis(
        tile('الفرق المعتمدة', 'users', `${approved} من 12`, (bs.submitted ? `${bs.submitted} قيد المراجعة` : 'لا طلبات تنتظر') + (t.waitlist ? ` · ${t.waitlist} في الانتظار` : ''), approved >= 12 ? 'ok' : ''),
        tile('المشاركون', 'user', m.total || 0, `${m.joined || 0} لهم حسابات`),
        tile('موافقات الأهل', 'user-check', consentPct === null ? '—' : consentPct + '%', m.minors ? `${m.consents || 0} من ${m.minors}` : 'لا أطفال بعد', consentPct !== null && consentPct < 100 ? 'sun' : 'ok'),
        tile('الرسوم المدفوعة', 'landmark', `${(fee.paid || 0) + (fee.waived || 0)} من ${inComp}`, fee.unpaid ? `${fee.unpaid} لم تدفع` : 'مكتملة', fee.unpaid ? 'sun' : 'ok'),
        tile('مباريات معتمدة', 'trophy', played, `${g.total || 0} هدفًا · ${g.spirit || 0} روح فريق`),
        tile('مشاريع مقبولة', 'image', (pj.by_status || {}).accepted || 0, `${fmtN(pj.beneficiaries || 0)} مستفيدًا · ${pj.featured || 0} في الصفحة الرئيسية`),
        tile('الأخبار', 'megaphone', (fd.by_status || {}).published || 0, `${reactions} تفاعلًا · ${fd.comments || 0} تعليقًا${fd.reports_open ? ` · ${fd.reports_open} بلاغ` : ''}`, fd.reports_open ? 'sun' : ''),
        tile('قراءة التنبيهات', 'bell', readPct === null ? '—' : readPct + '%', `${fmtN(nt.read || 0)} من ${fmtN(nt.total || 0)}`));
      const acc = daySeries((st.accounts || {}).per_day, 60), tms = daySeries(t.per_day, 60);
      let cum = 0; const accCum = acc.map(r => (cum += r[1]));
      cum = 0; const tmCum = tms.map(r => (cum += r[1]));
      // newest first in the chart's arrays (index 0 = today, drawn at the left)
      const growth = vizCard('التسجيل خلال 60 يومًا', 'المجموع التراكمي للحسابات والفرق الجديدة في هذه الفترة.',
        lineChart(acc.map(r => r[0]), [{ name: 'الحسابات', values: accCum }, { name: 'الفرق', values: tmCum }], { label: 'التسجيل خلال 60 يومًا' }),
        vizTable(['اليوم', 'حسابات جديدة', 'فرق جديدة'], acc.map((r, i) => [r[0], r[1], tms[i][1]]).filter(r => r[1] || r[2]).map(r => [dayLabel(r[0]), r[1], r[2]])), 'wide');
      const stRows = Object.keys(STATUS).map(k => ({ label: STATUS[k], value: bs[k] || 0 }));
      const status = vizCard('الفرق حسب الحالة', null, barList(stRows), vizTable(['الحالة', 'عدد الفرق'], stRows.map(r => [r.label, r.value])));
      const tl = t.list || [];
      const consents = vizCard('موافقات الأهل لكل فريق', 'كم من الأطفال في الفريق وصلت موافقة وليّ أمره.',
        tl.length ? barList(tl.map(r => ({ label: r.name, value: r.consents, max: Math.max(1, r.minors), text: r.minors ? `${r.consents} من ${r.minors}` : '—', tip: `${r.name}: ${r.consents} من ${r.minors}` })), { cls: 'pct' }) : h('p', { class: 'a-empty', text: 'لا فرق في المسابقة بعد.' }),
        tl.length ? vizTable(['الفريق', 'الأعضاء', 'الأطفال', 'الموافقات', 'لهم حسابات', 'الرسوم'], tl.map(r => [r.name, r.members, r.minors, r.consents, r.joined, { paid: 'مدفوعة', waived: 'معفاة', unpaid: 'لم تُدفع' }[r.fee] || r.fee])) : null);
      const ag = m.ages || {};
      const ageRows = [['أقل من 10', ag.u10], ['10 إلى 12', ag.a10], ['13 إلى 15', ag.a13], ['16 و17', ag.a16], ['18 فأكثر', ag.adult], ['غير مذكور', ag.unknown]].map(([l, v]) => ({ label: l, value: v || 0 }));
      const ages = vizCard('أعمار المشاركين', null, barList(ageRows), vizTable(['العمر', 'العدد'], ageRows.map(r => [r.label, r.value])));
      const gl = (g.by_team || []).map(r => ({ label: r.name, value: r.n }));
      const goals = vizCard('الأهداف حسب الفريق', 'من المباريات المسجّلة.', gl.length ? barList(gl) : h('p', { class: 'a-empty', text: 'لم تُسجّل أهداف بعد.' }), gl.length ? vizTable(['الفريق', 'الأهداف'], gl.map(r => [r.label, r.value])) : null);
      const pl = Object.keys(SUB_PLACE).map(k => ({ label: SUB_PLACE[k], value: (pj.by_place || {})[k] || 0 }));
      const places = vizCard('المشاريع المقبولة حسب المكان', null, barList(pl), vizTable(['المكان', 'العدد'], pl.map(r => [r.label, r.value])));
      const pd = fd.per_day || [];
      const activity = vizCard('نشاط الأخبار خلال 30 يومًا', 'المنشورات والتعليقات والتفاعلات كل يوم.',
        pd.length ? lineChart(pd.map(r => r.d), [{ name: 'تفاعلات', values: pd.map(r => r.reactions) }, { name: 'تعليقات', values: pd.map(r => r.comments) }, { name: 'منشورات', values: pd.map(r => r.posts) }], { label: 'نشاط الأخبار خلال 30 يومًا', total: true }) : h('p', { class: 'a-empty', text: 'لا نشاط بعد.' }),
        pd.length ? vizTable(['اليوم', 'منشورات', 'تعليقات', 'تفاعلات'], (fd.per_day || []).filter(r => r.posts || r.comments || r.reactions).map(r => [dayLabel(r.d), r.posts, r.comments, r.reactions])) : null, 'wide');
      const rx = REACT.map(([k, emo, label]) => ({ label: `${emo} ${label}`, value: (fd.reactions || {})[k] || 0 }));
      const react = vizCard('التفاعلات حسب النوع', null, barList(rx), vizTable(['التفاعل', 'العدد'], rx.map(r => [r.label, r.value])));
      const roles = Object.keys(ROLE).map(k => ({ label: ROLE[k], value: ((st.accounts || {}).by_role || {})[k] || 0 }));
      const people = vizCard('الحسابات حسب الدور', null, barList(roles), vizTable(['الدور', 'العدد'], roles.map(r => [r.label, r.value])));
      const judge = vizCard('التحكيم', jd.published ? 'النتائج منشورة.' : 'النتائج لم تُنشر بعد.', barList([
        { label: 'الحكّام', value: jd.judges || 0 }, { label: 'الفرق التي قُيّمت', value: jd.teams_scored || 0, max: Math.max(1, approved), text: `${jd.teams_scored || 0} من ${approved}` },
        { label: 'الدرجات المسجّلة', value: jd.scores || 0 }]), null);
      let when = '';
      try { when = new Date(st.generated_at).toLocaleTimeString('ar-u-nu-latn', { hour: 'numeric', minute: '2-digit' }); } catch (e) { when = ''; }
      put(box, h('div', { class: 'a-an-h' }, h('h3', {}, icon('chart'), h('span', { text: 'الإحصاءات' })),
          h('small', { class: 'a-hint', text: when ? `آخر تحديث ${when}` : '' }),
          btn('تحديث', 'repeat', 'btn-ghost', async () => { await loadStats(); paint(); say('حُدّثت الإحصاءات.'); const f = box.querySelector('[data-fk="st-refresh"]'); if (f) f.focus(); }, { 'data-fk': 'st-refresh' })),
        kp, h('div', { class: 'a-viz-g' }, growth, status, consents, ages, goals, places, activity, react, people, judge));
      box.querySelectorAll('.a-hbars').forEach(b => vizTip(b.parentElement));
    };
    async function loadStats() {
      const r = await YB.rpc('yb_analytics', {});
      if (!r.ok || !r.data || typeof r.data !== 'object') { if (r && sessionLost(r)) return; A.stats = { error: errMsg(r) }; return; }
      A.stats = r.data;
    }
    paint();
    if (!A.stats || A.stats.error) loadStats().then(() => { if (box.isConnected) paint(); });
  }

  /* ------------------------------------------------------------------ router */
  async function route(opts) {
    opts = opts || {};
    const seq = ++S.seq;
    stopPoll();
    if (S.stopInbox) { S.stopInbox(); S.stopInbox = null; }
    if (S.stopChat) S.stopChat();
    if (S.stopTeam) S.stopTeam();
    if (S.dashObs) { S.dashObs.disconnect(); S.dashObs = null; }
    if (S.dashMo) { S.dashMo.disconnect(); S.dashMo = null; }
    if (S.mdays) { Object.values(S.mdays).forEach(f => f()); S.mdays = null; }
    S.boardP = null; S.stylesP = null; S.subsP = null; S.eventsP = null; S.journeyP = null; S.tbP = null; S.pastP = null; S.staffP = null; J.subs = []; J.warned = 0; S.sh = null; S.feed = null; S.albums = null; S.library = null; S.adsReq = null; PL.p = null; PL.list = null; S.lastGroups = null; S.myColor = null;
    document.documentElement.classList.remove('is-dash');
    S.modeSet = null;
    S.focusNext = !!opts.focus;
    if (!YB || !YB.configured) { S.rendered = 'unconfigured'; viewUnconfigured(); return; }
    root.setAttribute('aria-busy', 'true');
    if (S.rendered !== 'signedout' || opts.focus) put(root, skeleton());
    try { await YB.ready; } catch (e) { /* the link error is read below */ }
    if (seq !== S.seq) return;
    let sess = YB.session();
    if (!sess) {
      clearData();
      const had = S.uid !== null;
      S.uid = null; S.role = null; S.rendered = 'signedout';
      let notice = opts.notice, tone = opts.tone;
      if (!notice && had) { notice = S.manualOut ? 'تم تسجيل الخروج.' : 'انتهت جلستك. سجّل الدخول من جديد.'; tone = S.manualOut ? 'ok' : 'bad'; }
      S.manualOut = false; S.expired = false;
      viewSignedOut({ notice, tone, focus: opts.focus });
      return;
    }
    let profile = sess.profile;
    if (!profile) {
      put(root, skeleton());
      profile = await YB.loadProfile();
      if (seq !== S.seq) return;
    }
    if (!profile) {
      if (!YB.session()) return; // the refresh failed and the auth event already redrew the page
      S.rendered = 'error';
      mount(h('div', { class: 'a-auth' }, errorBlock('تعذّر تحميل بيانات حسابك الآن. تحقق من الاتصال ثم أعد المحاولة.', () => route()),
        h('div', { class: 'btns center' }, btn('خروج', 'x', 'btn-ghost', async () => { S.manualOut = true; await leaveDevice(); await YB.signOut(); }))));
      return;
    }
    if (YB.linkType === 'recovery' && !S.recoveryDone) { S.rendered = 'recovery'; S.uid = profile.id; viewRecovery(); return; }
    if (YB.linkType === 'signup' && !S.confirmedShown) { S.confirmedShown = true; if (!S.flash) S.flash = 'تم تأكيد بريدك الإلكتروني.'; }
    S.uid = profile.id; S.role = profile.role; S.rendered = 'role:' + profile.id + ':' + profile.role;
    clearData();
    await loadPrefs();
    if (seq !== S.seq) return;
    const role = profile.role;
    const view = role === 'admin' ? viewAdmin : role === 'officer' ? viewOfficer : role === 'leader' ? viewLeader : role === 'parent' ? viewParent : viewMember;
    try { return await view(profile, seq); } catch (e) {
      if (seq !== S.seq) return;
      S.rendered = 'error';
      mount(h('div', { class: 'a-auth' }, errorBlock('تعذّر عرض صفحتك الآن. أعد المحاولة، وإن تكرر فأخبر إدارة المسابقة.', () => route()),
        h('div', { class: 'btns center' }, btn('خروج', 'x', 'btn-ghost', async () => { S.manualOut = true; await leaveDevice(); await YB.signOut(); }))));
    }
  }

  if (YB && YB.configured) {
    YB.onAuth((s, ev) => {
      if (ev === 'SIGNED_OUT') { if (S.rendered !== 'signedout') route({ focus: true }); return; }
      if (ev === 'PASSWORD_RECOVERY') { route({ focus: true }); return; }
      if (s && s.profile && S.rendered === 'role:' + s.user.id + ':' + s.profile.role) return; // same account, same screen
      route({ focus: true });
    });
    window.addEventListener('hashchange', () => { if (S.modeSet) S.modeSet(location.hash === '#signup' ? 'signup' : location.hash === '#reset' ? 'reset' : 'login'); });
  }
  route();
})();
