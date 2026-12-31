// Browser test of the online part of register.html (migration 0037): the short request → a number → «تابع طلبك» (the
// admin's answer, then the team's link, who has written, the final send) → ?join=CODE, where each member writes.
//   python3 tools/yanabee/build.py register && node tools/yanabee/test-register-online.mjs
// The page talks to a small FAKE Supabase (page.route at https://fake.supabase.test) that answers like
// supabase/migrations/0037_yb_entries.sql (same error keys, same shapes).
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)(path.join(process.env.NODE_PATH || execSync('npm root -g').toString().trim(), 'playwright'));
const url = f => 'file://' + path.join(ROOT, 'site/yanabee', f);
let pass = 0; const fails = [];
const check = (n, ok, d = '') => { if (ok) { pass++; console.log('  ok  ' + n); } else { fails.push(n + (d ? ' — ' + d : '')); console.log('  FAIL ' + n + (d ? ' — ' + d : '')); } };
const section = t => console.log('\n' + t);
const FAKE = 'https://fake.supabase.test';
const CHILDREN = /سالم|يوسف|عمر حسن|زيد/;

/* ---------------------------------------------------------------- fake backend (0005 semantics, trimmed) */
class Fake {
  constructor() { this.teams = []; this.entries = []; this.calls = []; this.fail = null; this.offline = false; }
  digits(s) { return String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9]/g, ''); }
  key(s) { return this.digits(s).slice(-9); }
  norm(s) { return String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().replace(/^YN(?=.{8}$)/, ''); }
  ask(p) {
    if (this.fail) return { ok: false, error: this.fail };
    const dup = this.entries.find(t => t.team === p.team && this.key(t.phone) === this.key(p.phone));
    if (dup) return { ok: true, ref: dup.ref, duplicate: true };
    const ref = 'K7M2QW' + String(this.entries.length + 10);
    this.entries.push({ ...p, ref, status: 'asked', note: null, created_at: '2026-11-09T10:00:00Z' });
    return { ok: true, ref };
  }
  accept(e = this.entries[0]) {   // the admin agrees
    const t = { id: 'team-1', ref: e.ref, name: e.team, area: e.area, phone: e.phone, status: 'draft', fee: 'unpaid', consents: 0, claimed: false, group: null, next: null, note: null, created_at: e.created_at,
      code: 'ABC234', list: [{ id: 'm1', full: e.leader, leader: true, age: e.age, roles: [] }] };
    this.entries = this.entries.filter(x => x !== e); this.teams.push(t);
    return t;
  }
  find(b) { return l => l.find(x => x.ref === this.norm(b.ref) && this.key(x.phone) === this.key(b.phone) && this.key(b.phone).length >= 7); }
  track(b) {
    const e = this.find(b)(this.entries);
    if (e) return { ok: true, entry: { ref: e.ref, team: e.team, area: e.area, status: e.status, note: e.note, created_at: e.created_at } };
    const t = this.find(b)(this.teams);
    if (!t) return { ok: false, error: 'not_found' };
    const { phone, id, list, code, ...pub } = t;
    const short = n => { const [a, z] = n.split(' '); return z ? a + ' ' + z[0] + '.' : a; };
    return { ok: true, team: { team_id: id, members: list.length, minors: list.filter(m => m.age < 18).length, ...pub },
      ...(!t.claimed && ['draft', 'returned'].includes(t.status) ? { fill: { code, members: list.map(m => ({ id: m.id, name: short(m.full), leader: !!m.leader, minor: m.age < 18, roles: m.roles })) } } : {}) };
  }
  look(b) { const t = this.teams.find(x => x.code === b.code); return t ? { ok: true, team: t.name, members: t.list.length, max: 7, state: !['draft', 'returned'].includes(t.status) ? 'closed' : t.list.length >= 7 ? 'full' : 'open' } : { ok: false, error: 'team_not_found' }; }
  write(b) {
    const t = this.teams.find(x => x.code === b.code), p = b.p;
    if (t.list.some(m => m.full === p.name)) return { ok: false, error: 'duplicate_member' };
    if (p.age < 18 && !p.guardian) return { ok: false, error: 'guardian_required' };
    t.list.push({ id: 'm' + (t.list.length + 1), full: p.name, age: p.age, roles: [] });
    return { ok: true, team: t.name, members: t.list.length, minor: p.age < 18, linked: false };
  }
  drop(b) { const t = this.find(b)(this.teams); t.list = t.list.filter(m => m.id !== b.member_id); return { ok: true }; }
  send(b) { const t = this.find(b)(this.teams); t.status = 'submitted'; t.sent = b; return { ok: true, team: {} }; }
  async handle(route) {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (this.offline) return route.abort('internetdisconnected');
    const u = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()) : {};
    this.calls.push({ path: u.pathname, body });
    let out = { status: 404, body: { code: 'PGRST202', message: 'no function' } };
    const F = { yb_entry_ask: b => this.ask(b.p || {}), yb_join_look: b => this.look(b), yb_join_write: b => this.write(b), yb_entry_drop: b => this.drop(b), yb_entry_send: b => this.send(b) }[u.pathname.split('/').pop()];
    if (F) out = { status: 200, body: F(body) };
    if (u.pathname === '/rest/v1/rpc/yb_track_request') out = { status: 200, body: this.track(body) };
    if (u.pathname === '/rest/v1/rpc/yb_registration_stats') out = { status: 200, body: this.stats || { target: 12, registered: this.teams.length + 2, approved: 1 } };
    return route.fulfill({ status: out.status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(out.body) });
  }
}

/* ---------------------------------------------------------------- harness */
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM === undefined ? '/opt/pw-browsers/chromium' : (process.env.PW_CHROMIUM || undefined) });
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DRAFT = {
  f: { team: 'فريق الفجر', leader: 'خالد سعيد', phone: '0530 517 5431', email: '', area: 'حي السلام', rec1: 'سالم أحمد', rec2: 'يوسف علي', chess: 'عمر حسن', idea: 'حملة نظافة', coord: 'زيد محمود', pledge0: true, pledge1: true, pledge2: true, pledge3: true },
  m: [{ n: 'خالد سعيد', a: '16', c: '05301110000' }, { n: 'سالم أحمد', a: '12', c: '05302220000' }, { n: 'يوسف علي', a: '13', c: '05303330000' }, { n: 'عمر حسن', a: '14', c: '05304440000' }, { n: 'زيد محمود', a: '19', c: '05305550000' }]
};
const setCfg = ([u]) => { const cfg = { url: u, anonKey: 'fake-anon-key' }; Object.defineProperty(window, 'YB_CONFIG', { configurable: true, get: () => cfg, set: () => {} }); };
async function open(fake, { configured = true, draft = null, mobile = false, sent = null, query = '' } = {}) {
  const ctx = await browser.newContext({ ...(mobile ? PHONE : { viewport: { width: 1280, height: 900 } }), reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_FAILED|net::|Failed to load resource|ERR_INTERNET/.test(m.text())) p.errs.push(m.text()); });
  await p.clock.setFixedTime(new Date(2026, 10, 9, 10, 0, 0));   // 9 Nov 2026: registration is open (comp.js phases)
  await p.route(/fonts\.g(oogleapis|static)\.com/, r => r.abort());
  if (fake) await p.route(`${FAKE}/**`, r => fake.handle(r));
  if (configured) await p.addInitScript(setCfg, [FAKE]);
  await p.addInitScript(([d, s]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (d) localStorage.setItem('yanabee-reg-draft', JSON.stringify(d));
    if (s) localStorage.setItem('yanabee-reg-sent', JSON.stringify(s));
  }, [draft, sent]);
  await p.goto(url('register.html') + query);
  await p.waitForSelector('[data-members] tr', { state: 'attached' });
  return { ctx, p };
}
const checkForm = async p => { await p.click('[data-reg] button[type=submit]'); await p.waitForSelector('[data-done]:not([hidden])'); };
const cls = async (p, step) => (await p.getAttribute(`[data-step=${step}]`, 'class')) || '';

/* ================================================================ 1. unconfigured */
section('without a backend the page stays local');
{
  const { ctx, p } = await open(null, { configured: false, draft: DRAFT });
  check('no request form; it points to the paper form, which is open', !(await p.isVisible('[data-ask]')) && await p.isVisible('[data-ask-off]') && await p.isVisible('[data-reg]'));
  check('the tracker form is hidden and says online tracking is off', !(await p.isVisible('[data-track-form]')) && await p.isVisible('[data-track-off]'));
  await checkForm(p);
  check('a checked paper form offers print and copy, and nothing to send', await p.isVisible('[data-print-form]') && !(await p.$('[data-send]')));
  check('no team count without a backend', await p.locator('[data-cs-teams]').first().isHidden());
  check('no console errors (unconfigured)', !p.errs.length, p.errs.join(' | '));
  await ctx.close();
}

/* ================================================================ 2. the request */
const fake = new Fake();
const fillAsk = async (p, o = {}) => { for (const [k, v] of Object.entries({ team: 'فريق الفجر', leader: 'خالد سعيد', age: '19', phone: '0530 517 5431', area: 'حي السلام', ...o })) await p.fill(`[data-ask] [name=${k}]`, v); };
const track = async (p) => { await p.click('[data-track-form] button[type=submit]'); };
section('the leader asks, the admin has not answered');
{
  const { ctx, p } = await open(fake);
  check('the short request is what the page opens with; the long form is folded, not gone', await p.isVisible('[data-ask]') && !(await p.isVisible('[data-ask-off]')) && !(await p.isVisible('[data-reg]')) && await p.isVisible('[data-paper] > summary') && await p.evaluate(() => document.getElementById('entry').getBoundingClientRect().top < document.getElementById('c-form').getBoundingClientRect().top));
  await p.waitForSelector('[data-cs-teams]:not([hidden])');
  check('the status strip counts registered teams', /^سُجّل 2 من 12 فريقًا/.test(await p.locator('[data-cs-teams-t]').first().textContent()));
  const errs = [];
  await p.click('[data-ask] button[type=submit]'); errs.push(await p.textContent('[data-ask-err]'));
  await fillAsk(p, { phone: '12' }); await p.click('[data-ask] button[type=submit]'); errs.push(await p.textContent('[data-ask-err]'));
  await fillAsk(p); await p.click('[data-ask] button[type=submit]'); errs.push(await p.textContent('[data-ask-err]'));
  check('one message at a time: team, phone, pledge; nothing sent yet', /اسم الفريق/.test(errs[0]) && /رقم تواصل/.test(errs[1]) && /تعهد/.test(errs[2]) && !fake.calls.some(c => c.path.endsWith('yb_entry_ask')), errs.join(' | '));
  await p.check('[data-ask] [name=pledges]');
  fake.fail = 'team_name_taken';
  await p.click('[data-ask] button[type=submit]');
  await p.waitForFunction(() => /مستخدم لفريق آخر/.test(document.querySelector('[data-ask-err]').textContent));
  fake.fail = null; fake.offline = true;
  await p.click('[data-ask] button[type=submit]');
  await p.waitForFunction(() => /تحقق من الاتصال/.test(document.querySelector('[data-ask-err]').textContent));
  check('a refusal and a lost connection are said plainly, and the form keeps what was typed', (await p.inputValue('[data-ask] [name=team]')) === 'فريق الفجر');
  fake.offline = false;
  await p.click('[data-ask] button[type=submit]');
  await p.waitForSelector('[data-sent]:not([hidden])');
  const P = fake.calls.filter(c => c.path.endsWith('yb_entry_ask')).pop().body.p;
  check('only the leader\'s details are sent', JSON.stringify(P) === JSON.stringify({ team: 'فريق الفجر', leader: 'خالد سعيد', age: 19, phone: '0530 517 5431', area: 'حي السلام', pledges: true }), JSON.stringify(P));
  check('the number is shown, and that the admin must agree', (await p.textContent('[data-sent] [data-ref]')) === 'YN-K7M2-QW10' && /ننتظر موافقة الإدارة/.test(await p.textContent('[data-sent] h3')) && !(await p.isVisible('[data-ask]')));
  const wa = decodeURIComponent(await p.getAttribute('[data-wa-sent]', 'href'));
  check('WhatsApp to the organisers carries the team and the number', wa.startsWith('https://wa.me/905305175431?text=') && wa.includes('YN-K7M2-QW10') && wa.includes('فريق الفجر'));
  await p.click('[data-copy-ref]');
  check('copy puts the number on the clipboard', (await p.evaluate(() => navigator.clipboard.readText())) === 'YN-K7M2-QW10');
  await p.waitForSelector('[data-track-out] [data-entry=asked]');
  check('the tracker says the request is with the admin; no link, no checklist', /عند إدارة المسابقة/.test(await p.textContent('[data-track-out]')) && !(await p.$('[data-fill]')) && !(await p.$('.ybc')));
  check('the request is kept on this device', await p.isVisible('[data-mine="K7M2QW10"]'));
  await p.click('[data-ask-more]'); await fillAsk(p); await p.check('[data-ask] [name=pledges]'); await p.click('[data-ask] button[type=submit]');
  await p.waitForSelector('[data-sent]:not([hidden])');
  check('the same request again: «وصل طلبكم من قبل», one request', /وصل طلبكم من قبل/.test(await p.textContent('[data-sent] h3')) && fake.entries.length === 1);
  Object.assign(fake.entries[0], { status: 'declined', note: 'اتصلوا بنا أولًا.' });
  await track(p); await p.waitForSelector('[data-entry=declined]');
  check('a no comes with its reason', /اتصلوا بنا أولًا/.test(await p.textContent('[data-entry=declined]')));
  check('no console errors (request)', !p.errs.length, p.errs.join(' | '));
  await ctx.close();
}

section('the admin agrees: the link, then each member writes');
Object.assign(fake.entries[0], { status: 'asked', note: null });
const T = fake.accept();
{
  const { ctx, p } = await open(fake, { sent: [{ ref: T.ref, team: T.name, phone: T.phone, at: 'x' }] });
  await p.click('[data-mine]'); await p.waitForSelector('[data-fill]');
  const link = await p.textContent('[data-join-link]');
  check('the team\'s link is there with WhatsApp and copy', /register\.html\?join=ABC234$/.test(link) && decodeURIComponent(await p.getAttribute('[data-share]', 'href')).includes(link));
  check('one has written, four to go, no send yet', /كتب بياناته: 1 من 5 إلى 7/.test(await p.textContent('[data-fill]')) && /4 أعضاء/.test(await p.textContent('[data-fill-need]')) && !(await p.$('[data-fill-send]')));
  await ctx.close();
}
{
  const { ctx, p } = await open(fake, { query: '?join=abc234', mobile: true });
  await p.waitForSelector('[data-join-form]:not([hidden])');
  check('the link shows only the member\'s form: the team, no other section', /^أهلًا بك في «فريق الفجر»$/.test(await p.textContent('[data-join-t]')) && await p.evaluate(() => [...document.querySelectorAll('main > *')].filter(e => e.getBoundingClientRect().height > 0).map(e => e.id).join() === 'join'));
  check('the guardian is not asked before the age says so', !(await p.isVisible('[name=guardian]')));
  await p.fill('[data-join-form] [name=name]', 'سالم أحمد علي'); await p.fill('[data-join-form] [name=age]', '12');
  check('under 18: the guardian\'s name and phone', await p.isVisible('[name=guardian]') && /ولي أمرك/.test(await p.textContent('[data-phone-l]')));
  await p.fill('[data-join-form] [name=phone]', '05302220000');
  await p.click('[data-join-form] button[type=submit]');
  check('without the guardian it asks for it', /اسم ولي أمرك/.test(await p.textContent('[data-join-err]')) && T.list.length === 1);
  await p.fill('[name=guardian]', 'أحمد علي');
  await p.screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + '/join.png' : undefined }).catch(() => {});
  await p.click('[data-join-form] button[type=submit]');
  await p.waitForSelector('[data-join-ok]:not([hidden])');
  check('done: thanked by first name, and the consent paper is the one step left', /وصلت بياناتك يا سالم/.test(await p.textContent('[data-join-ok] h2')) && await p.isVisible('[data-join-print]'));
  await p.evaluate(() => { window.print = () => {}; }); await p.click('[data-join-print]');
  check('the consent paper carries the name, the team and the phone', /سالم أحمد علي/.test(await p.textContent('[data-consent-print]')) && /فريق الفجر/.test(await p.textContent('[data-consent-print]')) && /05302220000/.test(await p.textContent('[data-consent-print]')));
  await p.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await p.click('[data-join-more]');
  check('a second member on the same phone starts empty', (await p.inputValue('[data-join-form] [name=name]')) === '' && !(await p.isVisible('[name=guardian]')));
  await p.fill('[data-join-form] [name=name]', 'سالم أحمد علي'); await p.fill('[data-join-form] [name=age]', '20'); await p.fill('[data-join-form] [name=phone]', '05302220000');
  await p.click('[data-join-form] button[type=submit]');
  await p.waitForFunction(() => /من قبل/.test(document.querySelector('[data-join-err]').textContent));
  check('a name already written is refused kindly', T.list.length === 2);
  await p.fill('[data-join-form] [name=name]', 'عمر حسن'); await p.click('[data-join-form] button[type=submit]');
  await p.waitForSelector('[data-join-ok]:not([hidden])');
  check('an adult is simply finished', /انتهيت/.test(await p.textContent('[data-join-ok]')) && !(await p.$('[data-join-print]')));
  check('no overflow at 390px and no console errors', (await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 1 && !p.errs.length, p.errs.join(' | '));
  await ctx.close();
}
{
  const { ctx, p } = await open(fake, { query: '?join=ZZZZZZ' });
  await p.waitForFunction(() => /غير صحيح/.test(document.querySelector('[data-join-s]').textContent));
  check('a wrong link says so and shows no form', !(await p.isVisible('[data-join-form]')));
  await ctx.close();
}

section('the leader completes the team');
{
  ['يوسف محمود', 'زيد خالد', 'ماجد فارس', 'خطأ مكرر'].forEach(n => fake.write({ code: 'ABC234', p: { name: n, age: 20 } }));
  const { ctx, p } = await open(fake, { mobile: true, sent: [{ ref: T.ref, team: T.name, phone: T.phone, at: 'x' }] });
  await p.click('[data-mine]'); await p.waitForSelector('[data-fill-send]');
  check('members are shown as a first name and an initial only', /سالم أ\./.test(await p.textContent('.fill-l')) && !/أحمد|محمود/.test(await p.textContent('.fill-l')));
  p.on('dialog', d => d.accept());
  await p.click('[data-member=m7] .fill-x'); await p.waitForFunction(() => !document.querySelector('[data-member=m7]'));
  check('a wrong line is removed after a question; the leader\'s own cannot be', T.list.length === 6 && !(await p.$('[data-member=m1] .fill-x')));
  await p.selectOption('[data-fill-send] [name=reciter]', 'm2'); await p.selectOption('[data-fill-send] [name=reserve]', 'm2'); await p.selectOption('[data-fill-send] [name=chess]', 'm3');
  await p.click('[data-fill-send] button');
  check('the two reciters must differ', /مختلفين/.test(await p.textContent('[data-fill-err]')) && T.status === 'draft');
  await p.selectOption('[data-fill-send] [name=reserve]', 'm4');
  if (process.env.SHOT_DIR) await p.locator('[data-fill]').screenshot({ path: process.env.SHOT_DIR + '/fill.png' });
  await p.click('[data-fill-send] button');
  await p.waitForFunction(() => !document.querySelector('[data-fill]') && document.querySelector('.ybc'));
  check('sent for the final check: the list closes and the checklist stays', T.status === 'submitted' && T.sent.reciter === 'm2' && T.sent.coord === null && /قيد المراجعة/.test(await p.textContent('[data-step=review]')));
  const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('no overflow on a phone, no console errors', over <= 1 && !p.errs.length, over + p.errs.join(' | '));
  await ctx.close();
  const o2 = await open(fake, { query: '?join=ABC234' });
  await o2.p.waitForFunction(() => /لم تعد تقبل/.test(document.querySelector('[data-join-s]').textContent));
  check('after that the link is closed', !(await o2.p.isVisible('[data-join-form]')));
  await o2.ctx.close();
}

/* ================================================================ 3. tracking by hand */
section('«تابع طلبك» by hand');
{
  const t = fake.teams[0];
  const { ctx, p } = await open(fake, { draft: null });
  await p.fill('[name=ref]', 'yn-k7m2-qw10');
  await p.fill('[name=tphone]', '0530 000 0000');
  await p.click('[data-track-form] button[type=submit]');
  await p.waitForSelector('[data-track-err]:not([hidden])');
  check('a wrong phone: clear message, no checklist', /لم نجد طلبًا بهذا الرقم وهذا الهاتف/.test(await p.textContent('[data-track-err]')) && !(await p.$('[data-track-out] .ybc')));
  await p.fill('[name=tphone]', '');
  await p.click('[data-track-form] button[type=submit]');
  check('an empty phone is caught on the page', /اكتب رقم الطلب ورقم هاتف القائد/.test(await p.textContent('[data-track-err]')));
  Object.assign(t, { status: 'returned', note: 'أضيفوا رقم ولي أمر العضو الثالث.', fee: 'paid', consents: 1 });
  await p.fill('[name=tphone]', '+90 530 517 54 31');
  await p.click('[data-track-form] button[type=submit]');
  await p.waitForSelector('[data-track-out] .ybc');
  check('the error is cleared on success', await p.isHidden('[data-track-err]'));
  check('returned: the review step needs action and shows the note', (await cls(p, 'review')).includes('is-bad') && /أضيفوا رقم ولي أمر العضو الثالث/.test(await p.textContent('[data-step=review] .ybc-note')));
  check('fee paid and consents complete are done', (await cls(p, 'fee')).includes('is-done') && (await cls(p, 'consent')).includes('is-done'));
  Object.assign(t, { status: 'approved', note: null, group: 1, claimed: true, next: { title: 'مباراة الجولة الأولى', starts_at: '2026-11-20T15:00:00Z', place: 'ملعب الحي', competition: 'football' } });
  await p.click('[data-track-form] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[data-step=draw]') && document.querySelector('[data-step=draw]').className.includes('is-done'));
  check('approved + drawn: «فريقكم في المجموعة ب»', /المجموعة ب/.test(await p.textContent('[data-step=draw]')));
  check('the ring shows 5 of 5', (await p.textContent('.ybc-ring')).replace(/\s/g, '') === '5من5');
  const nx = await p.textContent('[data-step=next]');
  check('the next date is listed with its place and competition', /مباراة الجولة الأولى/.test(nx) && /ملعب الحي/.test(nx) && /كرة القدم/.test(nx));
  check('a claimed team has no claim step', !(await p.$('[data-step=claim]')));
  Object.assign(t, { status: 'rejected', note: 'لم تكتمل الشروط.' });
  await p.click('[data-track-form] button[type=submit]');
  await p.waitForFunction(() => /لم يُقبل/.test(document.querySelector('[data-step=review]')?.textContent || ''));
  check('rejected: «لم يُقبل طلب التسجيل» with the note', /لم تكتمل الشروط/.test(await p.textContent('[data-step=review]')));
  check('no console errors (tracking)', !p.errs.length, p.errs.join(' | '));
  await ctx.close();
}
{
  const { ctx, p } = await open(fake, { draft: null, sent: [{ ref: 'K7M2QW10', team: 'فريق الفجر', phone: '0530 517 5431', at: '2026-11-09T10:00:00Z' }] });
  check('a request saved on this device shows as a button', await p.isVisible('[data-mine="K7M2QW10"]'));
  await p.click('[data-mine="K7M2QW10"]');
  await p.waitForSelector('[data-track-out] .ybc');
  check('one tap tracks it', /فريق الفجر/.test(await p.textContent('[data-track-out]')));
  await ctx.close();
}
{
  const { ctx, p } = await open(fake, { draft: null, query: '?ref=K7M2QW10#track' });
  check('?ref= fills the request number', (await p.inputValue('[name=ref]')) === 'K7M2QW10');
  await ctx.close();
}

section('the reserve list and the roles (migration 0006)');
{
  const t = fake.teams[0];
  Object.assign(t, { status: 'submitted', note: null, claimed: false, group: null, next: null, waitlist: true, wait_pos: 2, roles: { reciter: true, reserve: false, chess: true, coord: false } });
  fake.stats = { target: 12, registered: 12, approved: 5, waiting: 3 };
  const { ctx, p } = await open(fake, { draft: null });
  await p.waitForSelector('[data-cs-teams]:not([hidden])');
  check('a full competition: «اكتمل العدد (12 فريقًا) · 3 في قائمة الاحتياط · التسجيل الآن في قائمة الاحتياط»', (await p.locator('[data-cs-teams-t]').first().textContent()) === 'اكتمل العدد (12 فريقًا) · 3 في قائمة الاحتياط · التسجيل الآن في قائمة الاحتياط');
  await p.fill('[name=ref]', 'K7M2QW10'); await p.fill('[name=tphone]', '05305175431');
  await p.click('[data-track-form] button[type=submit]');
  await p.waitForSelector('[data-step=place]');
  check('the place step: on the reserve list, number 2, moves up by itself', (await cls(p, 'place')).includes('is-wait') && /قائمة الاحتياط \(رقم 2\)/.test(await p.textContent('[data-step=place]')) && /ينتقل تلقائيًا/.test(await p.textContent('[data-step=place]')));
  check('the roles step names the missing role, never a person', (await cls(p, 'roles')).includes('is-wait') && /لم يُحدَّد بعد: المرشح الاحتياطي للتسميع\./.test(await p.textContent('[data-step=roles]')) && !CHILDREN.test(await p.textContent('[data-track-out]')));
  check('the ring counts 7 steps when places and roles are reported', /من7$/.test((await p.textContent('.ybc-ring')).replace(/\s/g, '')));
  Object.assign(t, { waitlist: false, wait_pos: null, roles: { reciter: true, reserve: true, chess: true, coord: true } });
  await p.click('[data-track-form] button[type=submit]');
  await p.waitForFunction(() => (document.querySelector('[data-step=place]') || {}).className?.includes('is-done'));
  check('with a place and all roles both steps are done', (await cls(p, 'roles')).includes('is-done') && /للفريق مكان/.test(await p.textContent('[data-step=place]')));
  delete t.waitlist; delete t.wait_pos; delete t.roles; fake.stats = null;
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map(f => ' - ' + f).join('\n')); process.exit(1); }
