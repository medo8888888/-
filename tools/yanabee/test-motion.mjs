// Browser test of hover and scroll motion on every page: a pointer over a box moves it, boxes fade in one after the
// other and none stays hidden, and nothing moves for people who turn motion off.   Run: node tools/yanabee/test-motion.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(path.join(process.env.NODE_PATH || execSync('npm root -g').toString().trim(), 'playwright'));
const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'site', 'yanabee');
let bad = 0, n = 0;
const check = (t, ok, x = '') => { n++; if (!ok) bad++; console.log((ok ? '  ok    ' : '  FAIL  ') + t + (ok ? '' : '  ' + x)); };
const b = await chromium.launch();
const open = async (page, opt = {}) => {
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, ...opt });
  const p = await c.newPage();
  await p.route(/^https?:/, r => r.abort());
  p.errs = []; p.on('pageerror', e => p.errs.push(String(e)));
  await p.goto('file://' + path.join(SITE, page + '.html'));
  await p.addStyleTag({ content: '.intro{display:none!important}' });
  return p;
};
const BOX = { index: '.hprog', competition: '.ch-btn', quran: '.q-tile', strong: '.axis', teams: '.tm-team', operations: '.op-aud', leaders: '.icard', method: '.ch-btn', faq: '.fold', learn: '.ln-stamp', register: '.btn', mosques: '.btn', tournament: '.tn-btn', privacy: '.sec-head' };
const at = (h) => h.evaluate(e => { const s = getComputedStyle(e); return [s.translate, s.boxShadow, s.borderTopColor, getComputedStyle(e.closest('h2') || e, '::after').scale].join('|'); });
for (const part of [0, 1, 2, 3]) await Promise.all(Object.entries(BOX).filter((_, i) => i % 4 === part).map(async ([page, sel]) => {
  const p = await open(page);
  // every reveal arrives
  await p.evaluate(async () => { document.querySelector('[data-ch-all]')?.click(); for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 120)); } });
  await p.waitForTimeout(1500);
  const stuck = await p.evaluate(() => [...document.querySelectorAll('main .rv')].filter(e => e.offsetHeight && e.checkVisibility() && +getComputedStyle(e).opacity < 0.99).map(e => e.className));
  check(page + ': nothing stays hidden after scrolling', !stuck.length, stuck.slice(0, 5).join(', '));
  await p.evaluate(() => { const a = document.querySelector('[data-ch-all]'); if (a) a.click(); });
  if (page !== 'privacy') {
    const h = (await p.evaluateHandle(s => [...document.querySelectorAll('main ' + s)].find(e => e.offsetHeight && e.checkVisibility() && !e.disabled), sel)).asElement();
    await h.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await p.mouse.move(2, 2); await p.waitForTimeout(450);
    const before = await at(h);
    await h.hover({ force: true }); await p.waitForTimeout(450);
    const after = await at(h);
    check(page + ': a box answers the pointer', (sel === '.ch-btn' ? after.endsWith('|1') : /-\d/.test(after.split('|')[0].replace(/^-?0px$/, ''))) && after !== before, before + ' -> ' + after);
  }
  check(page + ': no wider than the screen, no errors', !p.errs.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), p.errs.join());
  await p.context().close();
}));
const q = await open('index', { reducedMotion: 'reduce' });
const c = await q.$('main .hprog'); await c.scrollIntoViewIfNeeded(); await c.hover({ force: true });
check('motion off: hover moves nothing', (await at(c)).startsWith('none'));
check('motion off: everything is visible at once', await q.evaluate(() => [...document.querySelectorAll('main .rv')].every(e => +getComputedStyle(e).opacity === 1)));
await b.close();
console.log(`${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
