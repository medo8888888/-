// Browser tests for strong.html — برنامج «المؤمن القوي» (tools/yanabee/page_strong.py, js/strong.js), Playwright +
// Chromium over file:// URLs. The page reads one public call, yb_prog_public (migration 0034), answered by page.route
// on a fake host; without a backend the status stays hidden and the copy buttons still work.
//
//   node tools/yanabee/test-strong.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const globalRoot = process.env.NODE_PATH || execSync('npm root -g').toString().trim();
const { chromium } = createRequire(import.meta.url)(path.join(globalRoot, 'playwright'));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const URL_ = pathToFileURL(path.join(ROOT, 'site/yanabee', 'strong.html')).href;
const FAKE = 'https://fake.supabase.test';

let passed = 0;
const failures = [];
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok  ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await chromium.launch();
const errors = [];

async function open({ prog, width = 1280, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ locale: 'ar', reducedMotion: 'reduce', colorScheme: scheme, viewport: { width, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.route(/fonts\.g(oogleapis|static)\.com/, (r) => r.abort());
  // capture what «انسخ» puts on the clipboard, and what «اطبع» prints
  await p.addInitScript(() => {
    window.__copied = null; window.__printed = null;
    Object.defineProperty(window, 'isSecureContext', { configurable: true, get: () => true });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } });
    window.print = () => { window.__printed = document.body.className; };
  });
  if (prog !== undefined) {
    await p.addInitScript((u) => { const cfg = { url: u, anonKey: 'fake-anon-key-for-tests' }; Object.defineProperty(window, 'YB_CONFIG', { configurable: true, get: () => cfg, set: () => {} }); }, FAKE);
    await p.route(`${FAKE}/**`, (r) => {
      const fn = new URL(r.request().url()).pathname.replace('/rest/v1/rpc/', '');
      if (fn === 'yb_prog_public') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(prog) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });
  }
  await p.goto(URL_);
  await p.waitForTimeout(250);
  return { p, ctx };
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const copy = async (p, key) => {
  await p.evaluate((k) => { for (let d = document.querySelector(`[data-copy="${k}"]`).closest('details'); d; d = d.parentElement.closest('details')) d.open = true; }, key); await p.click(`[data-copy="${key}"]`); await p.waitForTimeout(120); return p.evaluate(() => window.__copied); };

console.log('\n== strong.html — the page (no backend)');
{
  const { p, ctx } = await open();
  for (const id of ['y-vision', 'y-mission', 'y-axes', 'y-weeks', 'y-card', 'y-sheet', 'y-pledge', 'y-partners', 'y-letter', 'y-recruit', 'y-ad', 'y-form', 'y-interview'])
    check(`#${id} is on the page`, await p.locator(`#${id}`).count() === 1);
  check('hero: the quote and the four facts', await p.locator('.yh-quote').count() === 1 && await p.locator('.yfacts .yf').count() === 4);
  check('01: four strategic goals', await p.locator('#y-vision .axes .axis').count() === 4);
  check('02: four axes, each with activities and outcomes', await p.locator('.yaxes .yax').count() === 4 && await p.locator('.yaxes .yax-out').count() === 4);
  check('03: twelve weeks in three stages (4 + 4 + 4)', await p.locator('.yweeks tbody tr').count() === 12
    && await p.locator('.yweeks .yw-p1').count() === 4 && await p.locator('.yweeks .yw-p2').count() === 4 && await p.locator('.yweeks .yw-p3').count() === 4);
  check('03: the path names the three stages', (await p.locator('.jr-ph-t').allTextContents()).join('|') === 'التأسيس|التمكين|الإنتاج والتتويج');
  // the path: one week at a time
  const shown = () => p.locator('[data-jr-panel]:not([hidden])').evaluateAll((l) => l.map((e) => e.dataset.jrPanel).join());
  check('the path opens on week 1 of 12', await p.locator('[data-jr-stop]').count() === 12 && await shown() === '1' && await p.locator('[data-jr-prev]').isDisabled());
  await p.click('[data-jr-stop="7"]');
  check('a tap on 7 shows week 7 only, with its own row of the timetable', await shown() === '7'
    && (await p.locator('[data-jr-panel="7"]').textContent()).includes((await p.locator('.yweeks tbody tr').nth(6).locator('td').nth(0).textContent()).trim()));
  await p.click('[data-jr-next]');
  check('«التالي» goes to week 8', await shown() === '8' && await p.locator('[data-jr-stop="8"]').getAttribute('aria-current') === 'step');
  await p.locator('[data-jr-stop="8"]').press('End');
  check('the End key goes to week 12, and «التالي» stops there', await shown() === '12' && await p.locator('[data-jr-next]').isDisabled());
  // the card to try
  check('the card to try starts at 12 of 20', await p.locator('[data-yt-sum]').textContent() === '12');
  await p.locator('[data-yt="1"]').fill('5');
  check('a mark of 5 redraws the shape, the total and the advice', await p.locator('[data-yt-sum]').textContent() === '15' && /L90 0/.test(await p.locator('[data-yt-shape]').getAttribute('d')));
  check('the staff papers are folded', await p.locator('#y-letter').isHidden() && await p.locator('#y-interview').isHidden());
  check('the sign-up button is on the first screen', await p.locator('.y-hero a[href="account.html#strong"]').evaluate((e) => e.getBoundingClientRect().bottom < innerHeight));
  await p.evaluate(() => { location.hash = 'y-interview'; });
  await p.waitForTimeout(150);
  check('a link to #y-interview opens the folded guide', await p.locator('#y-interview').isVisible());
  const head = await p.locator('.yc-grid thead th').allTextContents();
  check('04: card columns as in the PDF (4 × 5 points, total 20, mentor note)', head.length === 7 && head[1].includes('5ن') && head[5].includes('20') && head[6].includes('الموجّه'), head.join(' | '));
  check('04: twelve blank week rows + the total row «/ 240»', await p.locator('.yc-grid tbody tr').count() === 12 && (await p.locator('.yc-total').textContent()).includes('240'));
  check('04: four participant fields and two signatures', await p.locator('.yc-fields li').count() === 4 && await p.locator('.yc-sigs li').count() === 2);
  check('05: four partnership kinds', await p.locator('#y-partners > .wrap > .axes .axis').count() === 4);
  check('06: five parts of the sign-up form', await p.locator('.yform li').count() === 5);
  check('07: interview flow + three acceptance bands', await p.locator('#y-interview .flow li').count() >= 3 && await p.locator('.ybands .yband').count() === 3);
  check('the letter and the ad keep the PDF blanks on the page', (await p.locator('#y-letter .ycopy-t').textContent()).includes('[اسم الجمعية / المؤسسة]')
    && (await p.locator('#y-ad .ycopy-t').textContent()).includes('[رابط الاستمارة]'));
  check('sign-up buttons go to account.html#strong', await p.locator('a[href="account.html#strong"]').count() >= 2);
  check('no backend -> registration status stays hidden', await p.locator('[data-strong-status]').isHidden());

  const ad = await copy(p, 'ad');
  check('«انسخ الإعلان» fills the link with this site\'s sign-up page', ad && ad.includes('account.html#strong') && !ad.includes('[رابط الاستمارة]'), ad && ad.slice(-200));
  check('…the date says «يُعلن قريبًا» until the admin sets one', ad && ad.includes('يُعلن قريبًا') && !ad.includes('[التاريخ]'));
  check('…questions go to «حسابي» on the site, no phone number', ad && ad.includes('«حسابي» في موقع ينابيع') && !ad.includes('[الرقم]'));
  check('…the copied ad keeps every line of the PDF ad', ad && ad.split('\n\n').length === await p.locator('#y-ad .ycopy-t p').count());
  check('the copy button says it copied', (await p.locator('#y-ad [data-copy-ok]').textContent()).includes('نُسخ'));
  const letter = await copy(p, 'letter');
  check('«انسخ الخطاب» signs as «إدارة مشروع ينابيع» and replaces phone and e-mail', letter && letter.includes('إدارة مشروع ينابيع')
    && !/\[(الاسم الكامل|الرقم|البريد)\]/.test(letter));
  check('…and leaves [اسم الجمعية / المؤسسة] for the sender to fill', letter && letter.includes('[اسم الجمعية / المؤسسة]'));

  await p.evaluate(() => { document.getElementById('y-cardfold').open = true; });
  await p.click('[data-print-strong]');
  check('«اطبع بطاقة القوة فارغة» prints with body.print-strong', (await p.evaluate(() => window.__printed || '')).includes('print-strong'));
  await p.emulateMedia({ media: 'print' });
  await p.evaluate(() => document.body.classList.add('print-strong'));
  check('print-strong shows the card only', await p.locator('#y-sheet').isVisible() && await p.locator('#y-vision').isHidden()
    && await p.locator('#y-interview').isHidden() && await p.locator('[data-print-strong]').isHidden());
  await ctx.close();
}

console.log('\n== strong.html — registration open (yb_prog_public)');
{
  const { p, ctx } = await open({ prog: { strong: { status: 'open', apply_until: '2027-01-15', starts_on: '2027-02-01' } } });
  const st = p.locator('[data-strong-status]');
  check('open round -> «التسجيل مفتوح» with the closing date', await st.isVisible() && (await st.textContent()).includes('التسجيل مفتوح') && (await st.textContent()).includes('2027'), await st.textContent());
  check('no finished project yet: the impact line stays hidden', await p.locator('[data-strong-impact]').isHidden());
  check('…not styled as closed', !(await st.getAttribute('class')).includes('closed'));
  const ad = await copy(p, 'ad');
  check('the copied ad carries the admin\'s date', ad && ad.includes('15') && ad.includes('2027') && !ad.includes('يُعلن قريبًا'));
  await ctx.close();
}

console.log('\n== strong.html — the weeks are running');
{
  const d = new Date(Date.now() - 15 * 864e5), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const { p, ctx } = await open({ prog: { strong: { status: 'closed', running: true, starts_on: iso }, impact: { projects: 3, people: 120, hours: 75 } } });
  check('15 days after the start the path opens on week 3', await p.locator('[data-jr-panel="3"]').isVisible() && (await p.locator('[data-jr-now]').textContent()).includes('الأسبوع 3'));
  check('the impact line: three numbers', /3 .*120 .*75 /.test(await p.locator('[data-strong-impact]').textContent()));
  await ctx.close();
}

console.log('\n== strong.html — registration closed');
{
  const { p, ctx } = await open({ prog: { strong: { status: 'closed', apply_until: '2027-01-15', starts_on: '2027-02-01' } } });
  const st = p.locator('[data-strong-status]');
  check('closed round -> «التسجيل مغلق الآن»', await st.isVisible() && (await st.textContent()).includes('مغلق') && (await st.getAttribute('class')).includes('closed'));
  const ad = await copy(p, 'ad');
  check('a closed round does not put its old date in the ad', ad && ad.includes('يُعلن قريبًا'));
  await ctx.close();
}
{
  const { p, ctx } = await open({ prog: { strong: null } });
  check('no round opened -> status hidden', await p.locator('[data-strong-status]').isHidden());
  await ctx.close();
}

console.log('\n== strong.html — phone width and dark mode');
for (const scheme of ['light', 'dark']) {
  const { p, ctx } = await open({ width: 375, scheme });
  check(`375px ${scheme}: no horizontal page scroll`, await overflow(p) <= 1, String(await overflow(p)));
  await p.evaluate(() => document.querySelectorAll('details').forEach((x) => { x.open = true; }));
  check(`375px ${scheme}: no page scroll with every paper open`, await overflow(p) <= 1, String(await overflow(p)));
  const box = await p.locator('#y-sheet .tbl-wrap').evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
  check(`375px ${scheme}: the card grid scrolls inside its own box`, box.sw >= box.cw);
  check(`375px ${scheme}: the card grid stays a table (not stacked cards)`, await p.locator('.yc-grid tbody tr').first().evaluate((e) => getComputedStyle(e).display) === 'table-row');
  await ctx.close();
}

check('no console errors / page errors', errors.length === 0, errors.join(' / '));
await browser.close();
console.log(`\n${failures.length ? 'FAIL ' + failures.length + '/' + (passed + failures.length) : 'all ' + passed + ' passed'}`);
if (failures.length) { failures.forEach((f) => console.log('  x ' + f)); process.exit(1); }
