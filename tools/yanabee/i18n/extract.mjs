// Pulls every Arabic interface string out of the account scripts, for the English dictionary (js/i18n-en.js).
// Plain strings come out as they are; a template literal comes out with each ${...} replaced by {0}, {1}, ...
// Usage: node tools/yanabee/i18n/extract.mjs > strings.json
import fs from 'node:fs';
const AR = /[؀-ۿ]/;
const files = ['site/yanabee/js/account.js', 'site/yanabee/js/dash-fx.js', 'site/yanabee/js/yb-api.js', 'site/yanabee/js/yb-checklist.js', 'site/yanabee/js/tournament-engine.js'];
const out = new Map();
const add = (s, kind) => { s = s.trim(); if (s && AR.test(s) && !out.has(s)) out.set(s, kind); };
function unesc(s) { return s.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (m, c) => c[0] === 'u' ? String.fromCodePoint(parseInt(c.replace(/[u{}]/g, ''), 16)) : c[0] === 'x' ? String.fromCharCode(parseInt(c.slice(1), 16)) : c === 'n' ? '\n' : c); }
function scan(src) {
  let i = 0, last = '';
  const n = src.length;
  const regexOk = () => !last || /[(,=:[!&|?{};+\-*%<>~^]$/.test(last) || /\b(return|typeof|case|in|of|void|delete|throw|new)$/.test(last);
  function str(q) { let j = i + 1, s = ''; while (j < n && src[j] !== q) { if (src[j] === '\\') { s += src[j] + src[j + 1]; j += 2; } else s += src[j++]; } i = j + 1; return unesc(s); }
  function tpl() { // at backtick; returns pattern text, scans nested expressions
    let j = i + 1, s = '', k = 0;
    while (j < n && src[j] !== '`') {
      if (src[j] === '\\') { s += unesc(src[j] + src[j + 1]); j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') {
        let d = 1; const start = j + 2; j += 2;
        // scan the expression with its own strings and templates
        while (j < n && d > 0) {
          const c = src[j];
          if (c === "'" || c === '"') { i = j; add(str(c), 'lit'); j = i; continue; }
          if (c === '`') { i = j; const p = tpl(); add(p, 'tpl'); j = i; continue; }
          if (c === '{') d++; else if (c === '}') d--;
          j++;
        }
        void start; s += '{' + (k++) + '}';
        continue;
      }
      s += src[j++];
    }
    i = j + 1; return s;
  }
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; continue; }
    if (c === "'" || c === '"') { add(str(c), 'lit'); last = 'x'; continue; }
    if (c === '`') { const p = tpl(); add(p, p.includes('{0}') ? 'tpl' : 'lit'); last = 'x'; continue; }
    if (c === '/' && regexOk()) { let j = i + 1, cls = false; while (j < n) { const d = src[j]; if (d === '\\') { j += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; else if (d === '\n') break; j++; } i = j + 1; while (/[a-z]/.test(src[i] || '')) i++; last = 'x'; continue; }
    if (!/\s/.test(c)) { if (/[A-Za-z_$0-9]/.test(c)) { let j = i; while (/[A-Za-z_$0-9]/.test(src[j] || '')) j++; last = src.slice(i, j); i = j; continue; } last = c; }
    i++;
  }
}
for (const f of files) scan(fs.readFileSync(f, 'utf8'));
// the words the page builder puts in account.html (form labels and lines from the registration form)
{
  const m = /<script type="application\/json" id="acct-data">([\s\S]*?)<\/script>/.exec(fs.readFileSync('site/yanabee/account.html', 'utf8'));
  const walk = x => { if (typeof x === 'string') add(x, 'lit'); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
  if (m) walk(JSON.parse(m[1]).words);
}
process.stdout.write(JSON.stringify(Array.from(out, ([s, k]) => ({ s, k })), null, 1));
