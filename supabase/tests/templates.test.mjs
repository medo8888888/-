// The sign-in email templates (supabase/templates): both versions are there (Arabic for Yanabee accounts, the
// standard English for the other apps on the shared project), the link is there, the template tags balance, and
// nothing is loaded from outside (no images, scripts or styles from other hosts: mail apps block them anyway).
// Run:  node supabase/tests/templates.test.mjs
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'templates');
let pass = 0, fail = 0;
const check = (ok, what) => { if (ok) { pass++; console.log('  ok  ' + what); } else { fail++; console.log('  FAIL ' + what); } };

// a tiny stand-in for the Go template language Supabase uses: only the forms these files use
function render(src, v) {
  let s = src;
  s = s.replace(/\{\{ if and \.Data\.app \(eq \.Data\.app "yanabee"\) \}\}([\s\S]*)\{\{ else \}\}([\s\S]*)\{\{ end \}\}\s*$/, (m, a, b) => (v.Data.app === 'yanabee' ? a : b));
  s = s.replace(/\{\{ if \.Data\.full_name \}\}([\s\S]*?)\{\{ end \}\}/g, (m, a) => (v.Data.full_name ? a : ''));
  s = s.replace(/\{\{ \.Data\.full_name \}\}/g, v.Data.full_name || '').replace(/\{\{ \.ConfirmationURL \}\}/g, v.ConfirmationURL)
    .replace(/\{\{ \.Email \}\}/g, v.Email).replace(/\{\{ \.NewEmail \}\}/g, v.NewEmail);
  return s;
}

for (const f of ['confirm_signup.html', 'recovery.html', 'email_change.html']) {
  const src = fs.readFileSync(path.join(DIR, f), 'utf8');
  const opens = (src.match(/\{\{ if /g) || []).length, ends = (src.match(/\{\{ end \}\}/g) || []).length;
  check(opens === ends && opens >= 2, `${f}: every {{ if }} has its {{ end }}`);
  const v = { ConfirmationURL: 'https://example.invalid/verify?token=abc', Email: 'old@example.invalid', NewEmail: 'new@example.invalid', Data: { app: 'yanabee', full_name: 'أحمد' } };
  const ar = render(src, v);
  check(!/\{\{/.test(ar), `${f}: the Yanabee version has no template tag left`);
  check(/dir="rtl"/.test(ar) && /lang="ar"/.test(ar) && /ينابيع/.test(ar), `${f}: the Yanabee version is Arabic, right to left`);
  check((ar.match(/https:\/\/example\.invalid\/verify\?token=abc/g) || []).length >= 2, `${f}: the button and the copy-paste line both carry the link`);
  check(/السلام عليكم أحمد/.test(ar), `${f}: greets the person by name`);
  check(!/السلام عليكم ،/.test(render(src, { ...v, Data: { app: 'yanabee' } })), `${f}: without a name the greeting still reads well`);
  check(!/<img|<script|<link|@import|url\(/i.test(ar), `${f}: nothing is loaded from outside`);
  const en = render(src, { ...v, Data: { app: 'hourbank' } });
  check(!/ينابيع/.test(en) && /example\.invalid\/verify/.test(en), `${f}: other apps get the standard English email, with the link`);
  const none = render(src, { ...v, Data: {} });
  check(!/ينابيع/.test(none), `${f}: an account without an app tag gets the standard email`);
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
