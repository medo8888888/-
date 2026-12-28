// Browser test of the long pages as a list of chapters (js/chapters.js, docpage.chapters) and the folds of the home page.
// Usage: node tools/yanabee/test-chapters.mjs
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(path.join(process.env.NODE_PATH || execSync('npm root -g').toString().trim(), 'playwright'));
const SITE = 'file://' + path.join(path.dirname(fileURLToPath(import.meta.url)), '../../site/yanabee/');
let pass = 0, fail = 0;
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok ' : 'FAIL'} ${n}${ok ? '' : ' — ' + d}`); };
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM === undefined ? '/opt/pw-browsers/chromium' : (process.env.PW_CHROMIUM || undefined) });
const open = async (url, o = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...o });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(SITE + url); await p.waitForTimeout(400);
  return { p, ctx };
};
const opened = p => p.locator('section[data-ch].is-open').evaluateAll(l => l.map(s => s.id).join());

for (const [file, n, max] of [['competition.html', 9, 5000], ['quran.html', 13, 6000], ['method.html', 10, 6000]]) {
  console.log('\n== ' + file);
  const { p, ctx } = await open(file);
  check(`${n} chapters, all closed`, await p.locator('.ch-btn[aria-expanded=false]').count() === n && await opened(p) === '');
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  check('the page is short', h < max, String(h));
  check('every closed chapter says in one line what is inside', (await p.locator('.ch-sum').allInnerTexts()).filter(x => x.trim()).length === n);
  const b2 = p.locator('.ch-btn').nth(1), b5 = p.locator('.ch-btn').nth(4), top = l => l.evaluate(e => Math.round(e.getBoundingClientRect().top));
  await b2.click();
  check('a click opens the chapter', await b2.getAttribute('aria-expanded') === 'true' && await p.locator('.ch-panel').nth(1).isVisible());
  await b5.scrollIntoViewIfNeeded();
  const y = await top(b5);
  await b5.click();
  check('opening another closes the first, and the title stays in place', (await opened(p)).split(',').length === 1 && Math.abs(await top(b5) - y) <= 14, `${y} -> ${await top(b5)}`);
  await b5.press('Enter');
  check('Enter closes it', await opened(p) === '');
  await p.emulateMedia({ media: 'print' });
  check('print shows every chapter', await p.locator('.ch-panel:not(#ch-pledge)').evaluateAll(l => l.every(e => e.getBoundingClientRect().height > 60)));
  await p.emulateMedia({ media: 'screen' });
  await p.click('[data-ch-all]');
  check('«افتح الصفحة كاملة» opens all, and again closes all', (await opened(p)).split(',').length === n && (await p.click('[data-ch-all]'), await opened(p)) === '');
  check('no script errors', p.errs.length === 0, p.errs.join('|'));
  await ctx.close();
  const m = await open(file, { viewport: { width: 375, height: 740 }, colorScheme: 'dark' });
  check('375px: no sideways scroll; rows at least 44px tall', await m.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('section[data-ch] header:has(.ch-btn)')].every(e => e.offsetHeight >= 44)));
  await m.ctx.close();
  const j = await open(file, { javaScriptEnabled: false });
  check('without JavaScript every chapter shows', await j.p.locator('.ch-panel').first().isVisible() && await j.p.locator('.ch-panel').last().isVisible() && await j.p.locator('[data-ch-bar]').isHidden());
  await j.ctx.close();
}

console.log('\n== links into closed chapters');
for (const u of ['competition.html#c-score', 'competition.html#lg7', 'quran.html#kpis', 'method.html#m-privacy', 'index.html#road', 'index.html#vision']) {
  const { p, ctx } = await open(u);
  await p.waitForTimeout(500);
  const r = await p.evaluate(() => { const b = document.getElementById(location.hash.slice(1)).getBoundingClientRect(); return [b.top, b.height]; });
  check(`${u} opens its chapter and lands on it`, r[1] > 20 && r[0] > -20 && r[0] < 700, r.join());
  await ctx.close();
}
await browser.close();
console.log(fail ? `\n${fail} FAILED, ${pass} passed` : `\nall ${pass} passed`);
process.exit(fail ? 1 : 0);
