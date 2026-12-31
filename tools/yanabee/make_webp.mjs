// WebP copies of the site photos (owner, Dec 2026: "i need this to be ready"; Lighthouse: the home photo was the
// slowest thing on a phone). art.photo() serves them through <picture>, with the JPEG kept for old browsers.
// Run after adding or changing a photo:  node tools/yanabee/make_webp.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'site', 'yanabee', 'assets', 'photos');
let saved = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.jpg')).sort()) {
  const src = path.join(DIR, f), out = src.replace(/\.jpg$/, '.webp');
  await sharp(src).webp({ quality: 72, effort: 6 }).toFile(out);
  const a = fs.statSync(src).size, b = fs.statSync(out).size;
  saved += a - b;
  console.log(`${f}: ${Math.round(a / 1024)} KB -> ${Math.round(b / 1024)} KB`);
}
console.log(`saved ${Math.round(saved / 1024)} KB in all`);
