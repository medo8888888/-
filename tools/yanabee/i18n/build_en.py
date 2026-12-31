"""Writes site/yanabee/js/i18n-en.js: the English layer of the account pages (migration 0029, owner Dec 2026:
"not enough customization like layout or colors or languages" -> "English, accounts only").

The dictionary lives in tools/yanabee/i18n/en.json (Arabic interface string -> English). It was made from
tools/yanabee/i18n/extract.mjs, which lists every Arabic string in the account scripts; a template literal is listed
with {0}, {1}, ... in place of its ${...} parts. The Quranic verse and the judges' oath stay in Arabic.

Called by build.py. Run on its own:  python3 tools/yanabee/i18n/build_en.py
"""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'site' / 'yanabee' / 'js' / 'i18n-en.js'

RUNTIME = r"""
  const AR = /[؀-ۿ]/;
  const norm = s => s.replace(/\s+/g, ' ').trim();
  const punct = s => s.replace(/«/g, '“').replace(/»/g, '”').replace(/،/g, ',').replace(/؟/g, '?').replace(/؛/g, ';');
  const EX = new Map();
  Object.keys(D).forEach(k => EX.set(norm(k), D[k]));
  // a template: its fixed parts in order, matched with the variable parts captured
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const TP = Object.keys(P).map(k => {
    const n = norm(k);
    const parts = n.split(/\{\d+\}/);
    const ids = (n.match(/\{(\d+)\}/g) || []).map(x => +x.slice(1, -1));
    const lit = parts.reduce((a, b) => b.length > a.length ? b : a, '');
    return { re: new RegExp('^' + parts.map(esc).join('(.+?)') + '$'), ids, en: P[k], lit, size: parts.join('').length };
  }).filter(t => t.size >= 3).sort((a, b) => b.size - a.size);
  const LET = /[\u0621-\u064A]/;
  // a name people typed (a team, a person, a place): a few words, no sentence in it; it stays as written
  const nameLike = v => v.trim().split(/\s+/).length <= 4 && !/[.،:؛؟!]/.test(v) && v.length <= 40;
  function viaTemplate(s) {
    next: for (const t of TP) {
      if (!s.includes(t.lit)) continue;
      const m = t.re.exec(s);
      if (!m) continue;
      // a variable part never starts or ends inside an Arabic word, and Arabic in it must translate too
      let pos = 0;
      const vals = [];
      for (let i = 1; i < m.length; i++) {
        const v = m[i], at = s.indexOf(v, pos);
        if ((at > 0 && LET.test(s[at - 1]) && LET.test(v[0])) || (LET.test(s[at + v.length] || '') && LET.test(v[v.length - 1]))) continue next;
        pos = at + v.length;
        if (AR.test(v)) { const x = tr(v); if (x === null && !nameLike(v)) continue next; vals.push(x === null ? v : x); } else vals.push(v);
      }
      let en = t.en;
      t.ids.forEach((id, i) => { en = en.split('{' + id + '}').join(vals[i]); });
      return en;
    }
    return undefined;
  }
  // word by word, longest known phrase first; only when nothing Arabic is left
  function viaWords(s) {
    const w = s.split(' ');
    const out = [];
    for (let i = 0; i < w.length;) {
      let hit = false;
      for (let j = Math.min(w.length, i + 8); j > i; j--) {
        const ph = w.slice(i, j).join(' ');
        const core = ph.replace(/^[«(\[]+|[»)\]،,.:؛!؟]+$/g, '');
        const whole = EX.get(ph);
        const v = whole !== undefined ? whole : EX.get(core);
        if (v !== undefined) { out.push(whole !== undefined ? v : ph.replace(core, v)); i = j; hit = true; break; }
      }
      if (hit) continue;
      if (AR.test(w[i])) {
        // a known start followed by a name at the end («قائد فريق» + the team's name)
        const rest = w.slice(i).join(' ');
        if (out.length && nameLike(rest)) { out.push(rest); return AR.test(out.slice(0, -1).join(' ').replace(/[«»،؛؟]/g, '')) ? undefined : out.join(' '); }
        return undefined;
      }
      out.push(w[i]); i++;
    }
    const r = out.join(' ');
    return AR.test(r.replace(/[«»،؛؟]/g, '')) ? undefined : r;
  }
  // split on the joints the page uses between parts
  function viaJoints(s) {
    for (const sep of [' · ', ' — ', ' – ', '، ', ': ', '. ']) {
      if (!s.includes(sep)) continue;
      const t = s.split(sep).map(b => AR.test(b) ? tr(b) : b);
      if (t.every(x => x !== null)) return t.join(sep === '، ' ? ', ' : sep);
    }
    return undefined;
  }
  const cache = new Map();
  function tr(raw) {
    if (!raw || !AR.test(raw)) return null;
    const s = norm(raw);
    if (cache.has(s)) return cache.get(s);
    cache.set(s, null);
    let v = EX.get(s);
    if (v === undefined) v = viaTemplate(s);
    if (v === undefined) v = viaJoints(s);
    if (v === undefined) v = viaWords(s);
    v = v === undefined ? null : punct(v);
    cache.set(s, v);
    return v;
  }
  const SKIP = 'script,style,textarea,[contenteditable],[data-no-tr],[lang="ar"]';
  const ATTRS = ['aria-label', 'placeholder', 'title', 'alt', 'aria-roledescription'];
  function textNode(n) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    const v = tr(n.nodeValue);
    if (v !== null && v !== n.nodeValue.trim()) {
      const lead = n.nodeValue.match(/^\s*/)[0], trail = n.nodeValue.match(/\s*$/)[0];
      n.nodeValue = lead + v + trail;
    }
  }
  function attrs(el) {
    if (el.closest(SKIP)) return;
    ATTRS.forEach(a => { const o = el.getAttribute(a); if (o && AR.test(o)) { const v = tr(o); if (v !== null && v !== o) el.setAttribute(a, v); } });
    if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type) && AR.test(el.value)) { const v = tr(el.value); if (v !== null && v !== el.value) el.value = v; }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { textNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (root.matches(SKIP)) return; attrs(root); }
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let n;
    while ((n = it.nextNode())) { if (n.nodeType === 3) textNode(n); else attrs(n); }
  }
  let mo = null;
  function start() {
    const de = document.documentElement;
    de.lang = 'en'; de.dir = 'ltr';
    const t = tr(document.title); if (t && t !== document.title) document.title = t;
    walk(document.body);
    if (mo || !window.MutationObserver) return;
    mo = new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData') textNode(m.target);
        else if (m.type === 'attributes') { if (m.target.nodeType === 1) attrs(m.target); }
        else m.addedNodes.forEach(walk);
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  window.YB_EN = { start, tr };
"""


def main():
    d = json.loads((HERE / 'en.json').read_text(encoding='utf-8'))
    exact = {k: v for k, v in d.items() if not re.search(r'\{\d+\}', k)}
    tpl = {k: v for k, v in d.items() if re.search(r'\{\d+\}', k)}
    js = ('// The English layer of the account pages (migration 0029). Generated by tools/yanabee/i18n/build_en.py from\n'
          '// tools/yanabee/i18n/en.json: do not edit by hand. Loaded only when a person chooses English in «تخصيص حسابي».\n'
          '// It replaces known Arabic interface text with English as the page draws it; names, news and other text people\n'
          '// write are left as they are, and so are the Quranic verse and the judges\' oath.\n'
          '(() => {\n  \'use strict\';\n'
          f'  const D = {json.dumps(exact, ensure_ascii=False, separators=(",", ":"))};\n'
          f'  const P = {json.dumps(tpl, ensure_ascii=False, separators=(",", ":"))};\n'
          + RUNTIME + '})();\n')
    OUT.write_text(js, encoding='utf-8')
    return OUT


if __name__ == '__main__':
    print(main())
