// Browser tests for faq.html (search, links to one question, structured data) and mosques.html (the list of the
// area's mosques from migration 0032, with its filters), Playwright + Chromium over file:// URLs. The mosques page
// talks to a fake backend: window.YB_CONFIG is pinned to a fake host and its one call is answered by page.route.
//
//   node tools/yanabee/test-faq-mosques.mjs
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';

const globalRoot = process.env.NODE_PATH || execSync('npm root -g').toString().trim();
const { chromium } = createRequire(import.meta.url)(path.join(globalRoot, 'playwright'));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const url = (f) => pathToFileURL(path.join(ROOT, 'site/yanabee', f)).href;
const FAKE = 'https://fake.supabase.test';

let passed = 0;
const failures = [];
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok  ${name}`); } else { failures.push(name); console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: 'ar', reducedMotion: 'reduce' });
const errors = [];

async function open(file, places, rpcs = {}) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${file}: ${e.message}`));
  await page.route(/fonts\.g(oogleapis|static)\.com/, (r) => r.abort());
  if (places !== undefined) {
    await page.addInitScript((u) => { const cfg = { url: u, anonKey: 'fake-anon-key-for-tests' }; Object.defineProperty(window, 'YB_CONFIG', { configurable: true, get: () => cfg, set: () => {} }); }, FAKE);
    await page.route(`${FAKE}/**`, (r) => {
      const p = new URL(r.request().url()).pathname;
      if (p === '/rest/v1/rpc/yb_places_list') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(places) });
      const fn = p.replace('/rest/v1/rpc/', '');
      if (rpcs[fn] !== undefined) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rpcs[fn]) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });
  }
  const [f, hash] = file.split('#');
  await page.goto(url(f) + (hash ? '#' + hash : ''));
  return page;
}

/* ------------------------------------------------------------------ faq.html */
console.log('\n== faq.html');
{
  const p = await open('faq.html');
  const n = await p.locator('.faq-list > details.fold').count();
  check('24 questions, each in its own fold', n === 24, String(n));
  check('all folded at first', (await p.locator('.faq-list > details.fold[open]').count()) === 0);
  const ld = await p.evaluate(() => { try { return JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent); } catch (e) { return null; } });
  check('FAQPage structured data with every question and its answer', ld && ld['@type'] === 'FAQPage' && ld.mainEntity.length === 24
    && ld.mainEntity.every((q) => q.name && q.acceptedAnswer && q.acceptedAnswer.text.length > 10));
  check('the fee answer says 10 $ per team', ld && ld.mainEntity.some((q) => /رسوم/.test(q.name) && /10 \$/.test(q.acceptedAnswer.text)));

  await p.fill('#faq-q', 'الرسوم');
  let vis = await p.locator('.faq-list > details.fold:not([hidden])').count();
  check('searching «الرسوم» narrows the list', vis >= 1 && vis < 24, String(vis));
  check('and opens what it found', (await p.locator('.faq-list > details.fold:not([hidden])[open]').count()) === vis);
  check('the fee question is among them', await p.locator('#q-fee').isVisible());
  await p.fill('#faq-q', 'اصابة');
  check('alef forms count as the same letter («اصابة» finds «الإصابة»)', await p.locator('#q-injury').isVisible());
  await p.fill('#faq-q', 'كلمة المرور');
  check('two words: both must match', await p.locator('#q-password').isVisible() && !(await p.locator('#q-fee').isVisible()));
  check('groups with no match are hidden', await p.locator('section#q-comp').isHidden());
  await p.fill('#faq-q', 'زرافة');
  check('no match: the «not found» line shows', await p.locator('#faq-none').isVisible());
  await p.press('#faq-q', 'Escape');
  check('Escape clears the search: every question is back, folded again', (await p.locator('.faq-list > details.fold:not([hidden])').count()) === 24
    && (await p.locator('.faq-list > details.fold[open]').count()) === 0 && await p.locator('#faq-none').isHidden());
  await p.close();

  const h = await open('faq.html#q-appeal');
  check('a link to one question opens it', await h.locator('#q-appeal').evaluate((d) => d.open));
  check('the menu sheet lists the FAQ and the mosques page', (await h.locator('.sheet-item[href="faq.html"]').count()) === 1 && (await h.locator('.sheet-item[href="mosques.html"]').count()) === 1);
  await h.close();
}

/* -------------------------------------------------------------- mosques.html */
console.log('\n== mosques.html');
{
  const p = await open('mosques.html');
  check('not connected: the notice and the contact number show', await p.locator('[data-mq-empty]').isVisible() && /05305175431/.test(await p.locator('[data-mq-empty]').innerText()));
  check('not connected: no filters', await p.locator('[data-mq-tools]').isHidden());
  await p.close();

  const none = await open('mosques.html', []);
  await none.waitForTimeout(300);
  check('connected, no mosque yet: the notice stays', await none.locator('[data-mq-empty]').isVisible() && (await none.locator('.mq-c').count()) === 0);
  await none.close();

  const rows = [
    { id: 'm1', name: 'مسجد النور', kind: 'mosque', active: true, area: 'حي الزهور', address: 'شارع المدرسة', note: 'بعد صلاة العصر', map_url: 'https://maps.app.goo.gl/abc123', tags: ['register', 'board'] },
    { id: 'm2', name: 'مسجد الفرقان', kind: 'mosque', active: true, area: 'حي الزهور', tags: ['leaders'] },
    { id: 'm3', name: '<img src=x onerror=alert(1)>', kind: 'mosque', active: true, area: 'حي السلام', map_url: 'javascript:alert(1)', tags: ['halaqa', 'bogus'] },
    { id: 'm4', name: 'مسجد بلا حي', kind: 'mosque', active: true, tags: [] },
    { id: 'm5', name: 'مسجد مخفي', kind: 'mosque', active: false, area: 'حي الزهور', tags: [] },
    { id: 'p1', name: 'ملعب الحي', kind: 'pitch', active: true, area: 'حي الزهور', tags: [] },
  ];
  const m = await open('mosques.html', rows);
  await m.waitForSelector('.mq-c');
  check('only active mosques: 4 cards (no pitch, no hidden mosque)', (await m.locator('.mq-c').count()) === 4);
  const heads = await m.locator('.mq-gh').allInnerTexts();
  check('grouped by neighbourhood, «أحياء أخرى» last', heads.length === 3 && heads[heads.length - 1] === 'أحياء أخرى' && heads.includes('حي الزهور') && heads.includes('حي السلام'), heads.join(' | '));
  check('the notice is gone and the filters show', await m.locator('[data-mq-empty]').isHidden() && await m.locator('[data-mq-tools]').isVisible());
  check('the count says 4 mosques', /4 مساجد/.test(await m.locator('[data-mq-count]').innerText()));
  check('a name is text, never markup', (await m.locator('.mq-c img').count()) === 0 && (await m.locator('.mq-c', { hasText: '<img' }).count()) === 1);
  check('only a real map link becomes a button', (await m.locator('.mq-c .ybt-map').count()) === 1 && (await m.locator('.mq-c[data-mosque="m1"] .ybt-map').getAttribute('href')) === 'https://maps.app.goo.gl/abc123');
  check('tags in words; an unknown tag is dropped', (await m.locator('.mq-c[data-mosque="m1"] .mq-tag').allInnerTexts()).join('،') === 'نقطة تسجيل واستفسار،لوحة إعلانات المسابقة'
    && (await m.locator('.mq-c[data-mosque="m3"] .mq-tag').count()) === 1);
  check('a filter with no mosque behind it is hidden', await m.locator('[data-mq-tag="partner"]').isHidden() && await m.locator('[data-mq-tag="register"]').isVisible());
  await m.click('[data-mq-tag="register"]');
  check('filter «نقطة تسجيل»: one mosque, the button pressed', (await m.locator('.mq-c').count()) === 1 && (await m.locator('[data-mq-tag="register"]').getAttribute('aria-pressed')) === 'true'
    && (await m.locator('[data-mq-tag=""]').getAttribute('aria-pressed')) === 'false');
  await m.click('[data-mq-tag=""]');
  await m.selectOption('[data-mq-area]', 'حي الزهور');
  check('neighbourhood «حي الزهور»: its two mosques, sorted by name', (await m.locator('.mq-c h4').allInnerTexts()).join('،') === 'مسجد الفرقان،مسجد النور');
  check('and the count names the neighbourhood', /في حي الزهور/.test(await m.locator('[data-mq-count]').innerText()));
  await m.click('[data-mq-tag="halaqa"]');
  check('neighbourhood + a filter with nothing in it: a short «nothing here» line', (await m.locator('.mq-c').count()) === 0 && await m.locator('.mq-none').isVisible());
  await m.setViewportSize({ width: 360, height: 800 });
  check('no sideways scroll on a phone', await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await m.close();
}

/* ------------------------------------------------- tournament.html: «المواسم السابقة» (0033) */
console.log('\n== tournament.html: past seasons');
{
  const p = await open('tournament.html', [], { yb_seasons_public: { current: null, past: [] } });
  await p.waitForTimeout(400);
  check('no closed season yet: «المواسم السابقة» stays hidden', await p.locator('[data-yb-seasons]').isHidden());
  await p.close();
  const past = [
    { code: '2027-jumua', title: 'المسابقة الثانية: سورة الجمعة', programme: 'quran', starts_on: '2027-10-01', ends_on: '2027-12-20', closed_at: '2027-12-25T10:00:00Z',
      archive: { teams: [{ name: 'الأمل' }, { name: '<b>x</b>' }], standings: [], totals: { teams: 2, participants: 12 }, published: false } },
    { code: '2026-saff', title: 'المسابقة الأولى: سورة الصف', programme: 'quran', starts_on: '2026-11-15', ends_on: '2027-01-31', closed_at: '2027-02-01T10:00:00Z',
      archive: { teams: [{ name: 'النور' }, { name: 'الفجر' }], standings: [{ team: 'النور', rank: 1, total: 88 }, { team: 'الفجر', rank: 2, total: 71 }],
        totals: { teams: 2, participants: 12, ayahs: 140, deed_days: 0, matches: 3 }, published: true } },
  ];
  const q = await open('tournament.html', [], { yb_seasons_public: { current: null, past } });
  await q.locator('[data-yb-seasons]:not([hidden])').waitFor({ timeout: 8000 });
  check('two closed seasons: two cards, newest first', (await q.locator('.ybs-c').count()) === 2 && (await q.locator('.ybs-c').first().getAttribute('data-season')) === '2027-jumua');
  const first = q.locator('.ybs-c[data-season="2026-saff"]');
  check('the champion is named from the published standings', /البطل: النور/.test((await first.innerText()).replace(/\s+/g, ' ')));
  check('totals in words; a zero total is left out', /140/.test(await first.locator('.ybs-n').innerText()) && !/يوم تطبيق/.test(await first.locator('.ybs-n').innerText()));
  await first.locator('.ybs-d summary').click();
  check('«الترتيب النهائي» lists the teams with their points', (await first.locator('.ybs-o li').count()) === 2 && /88/.test(await first.locator('.ybs-o li').first().innerText()));
  const second = q.locator('.ybs-c[data-season="2027-jumua"]');
  check('unpublished standings: no champion, the teams are listed instead, as text', (await second.locator('.ybs-champ').count()) === 0
    && /الأمل/.test(await second.innerText()) && (await second.locator('b', { hasText: 'x' }).count()) === 0 && /<b>x<\/b>/.test(await second.innerText()));
  await q.setViewportSize({ width: 360, height: 800 });
  check('no sideways scroll on a phone (past seasons)', await q.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await q.close();
}

check('no script errors on either page', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) { console.log('FAIL ' + failures.length + '/' + (passed + failures.length)); process.exit(1); }
console.log('ALL GREEN');
