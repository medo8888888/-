// The A3 chain-of-command poster of everything in the app. node docs/poster/make_poster.mjs [out dir] -> yanabee-a3-{ar,en}.{png,pdf}
// One list, two languages: each text is [Arabic, English].
import { createRequire } from 'module'; import { execSync } from 'child_process'; import path from 'path'; import fs from 'fs'; import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(process.env.NODE_PATH || execSync('npm root -g').toString().trim(), 'playwright'));
const here = path.dirname(fileURLToPath(import.meta.url)), site = path.join(here, '../../site/yanabee'), out = process.argv[2] || path.join(here, '../../dist');
import { star, chev, bar, dia, shield, HQ, STAFF, FIELD, FRONT, PROG, TEAMS, STEPS, SCORE, BASE } from './content.mjs';
const W = { title: ['التسلسل القيادي لمشروع «ينابيع»', 'YANABEE: Chain of command'], sub: ['كل ما بنيناه في التطبيق، ومن يقود ماذا، وكيف يعمل', 'Everything built in the app, who commands what, and how it works'], down: ['الأوامر تنزل', 'Orders go down'], up: ['التقارير تصعد', 'Reports go up'],
 lv: [['القيادة', 'Command'], ['هيئة الأركان', 'Staff'], ['الميدان', 'Field'], ['الجبهة العامة', 'Public front'], ['الوحدات', 'Units'], ['خطة العملية', 'Operation'], ['قاعدة الإسناد', 'Support base']], teams: ['الفرق السبع التخصصية', 'The seven specialised teams'], score: ['كيف يجمع الفريق 100 نقطة', 'How a team earns 100 points'] };

function page(i) {
  const T = a => a[i], it = a => { const s = a[i]; return s.replace(/\*([^*]+)\*?/, '<em>$1</em>'); }, li = l => `<ul>${l.map(a => `<li class="${a[0][0] === '*' ? 'n' : ''}">${it(a)}</li>`).join('')}</ul>`;
  const row = (k, c, x) => `<section class="row ${c}"><div class="rail"><b>${k + 1}</b><span>${T(W.lv[k])}</span></div><div class="body">${x}</div></section>`;
  const css = fs.readFileSync(path.join(site, 'css/fonts.css'), 'utf8').replace(/url\((['"]?)([^'")]+)\1\)/g, (m, q, u) => `url("${pathToFileURL(path.join(site, 'css', u.split('?')[0]))}")`);
  return `<!doctype html><html lang="${i ? 'en' : 'ar'}" dir="${i ? 'ltr' : 'rtl'}"><meta charset="utf-8"><style>${css}
@page{size:420mm 297mm;margin:0}*{box-sizing:border-box;margin:0;padding:0}
body{width:1587px;height:1122px;overflow:hidden;background:#f1f2ec;color:#1a2226;font:10.9px/1.36 'IBM Plex Sans Arabic',sans-serif;-webkit-print-color-adjust:exact}
main{position:relative;height:1122px;padding:14px 24px 18px;display:flex;flex-direction:column;justify-content:space-between}
b,h1,h2,h3{font-family:'Readex Pro','IBM Plex Sans Arabic',sans-serif;font-weight:700}
header{display:flex;align-items:center;gap:14px}header img{width:46px}h1{font-size:29px;line-height:1.45}header p{font-size:13px;color:#3b464c}
.key{margin-inline-start:auto;display:flex;gap:18px;font-size:11px;align-items:center}.key span{display:flex;gap:6px;align-items:center}.key svg{width:12px;height:18px}.tag{width:14px;height:10px;background:#f7c948;border-radius:2px}
.row{display:grid;grid-template-columns:30px 1fr;gap:10px;position:relative;z-index:1}.rail{background:#26332f;color:#fff;border-radius:3px;display:flex;flex-direction:column;align-items:center;gap:5px;padding:5px 0;overflow:hidden}.rail b{font-size:14px;line-height:1}.rail span{writing-mode:vertical-rl;font-size:10px;font-weight:600;white-space:nowrap}
html[lang=en] .rail span{transform:rotate(180deg)}
.g6{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}.box{background:#fff;border:1.4px solid #26332f;border-radius:4px;overflow:hidden;display:flex;flex-direction:column}
.cap{background:#0b6a62;color:#fff;padding:5px 9px;display:flex;gap:8px;align-items:center}.cap h2{font-size:13.8px;line-height:1.25}.cap small{display:block;font-size:10px;line-height:1.3;opacity:.95}.cap .no{font:700 15px 'Readex Pro';border-inline-end:1px solid #ffffff80;padding-inline-end:8px}
ul{list-style:none;padding:6px 9px;display:grid;gap:2.2px}li{padding-inline-start:9px;position:relative}li:before{content:'';position:absolute;inset-inline-start:0;top:6px;width:4px;height:4px;background:#0b6a62}
em{font-style:normal;background:#f7c948;box-shadow:0 0 0 1.5px #f7c948;border-radius:1px}
.ins{display:flex;gap:2px;color:#f7dc8a;fill:#f7dc8a;min-width:26px;justify-content:center;align-items:center}.ins svg{height:15px;width:auto}.ins.ch{flex-direction:column;gap:0}.ins.ch svg{height:9px}
.field .cap{background:#4b5532}.field li:before{background:#4b5532}
.hq{width:900px;margin:auto;border-width:2px}.hq .cap{background:#26332f;padding:7px 14px;gap:14px}.hq h2{font-size:18px;line-height:1.5}.hq small{font-size:11.5px}.hq .ins svg{height:20px}.hq ul{grid-template-columns:repeat(4,auto);justify-content:space-between;padding:6px 14px;font-size:12.5px;font-weight:600}.hq li:before{top:6px}
.front{display:grid;grid-template-columns:1.42fr 1.05fr .95fr 1fr;gap:10px}.front .cap{background:#2f4a63;padding:3px 9px}.front dl{padding:5px 9px;display:grid;gap:2.5px}.front dt{font-weight:700;display:inline;font-family:'Readex Pro'}.front dd{display:inline;color:#3b464c}
.units{display:grid;grid-template-columns:1.25fr 1.25fr 1.1fr;gap:10px}.units p{padding:5px 9px}.units .cap{background:#6b4a1f;padding:3px 9px}.t7{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;padding:6px 9px}.t7 span{color:#fff;border-radius:2px;padding:2px 5px;font-weight:600;font-size:10.6px;text-align:center}
.steps{display:grid;grid-template-columns:repeat(10,1fr);gap:4px}.steps div{background:#26332f;color:#fff;padding:5px 15px 6px;min-height:58px;clip-path:polygon(0 0,calc(100% - 9px) 0,100% 50%,calc(100% - 9px) 100%,0 100%,9px 50%)}html[dir=rtl] .steps div{clip-path:polygon(9px 0,100% 0,calc(100% - 9px) 50%,100% 100%,9px 100%,0 50%)}
.steps b{font-size:12.4px;display:block;color:#f7dc8a}.steps em{background:none;box-shadow:none}.steps .new{background:#f7c948;color:#1a2226}.steps .new b{color:#1a2226}html[lang=en] body{font-size:10.6px}.steps p{font-size:10.2px;line-height:1.3}
.score{display:flex;align-items:center;gap:8px;margin-top:6px}.score>b{font-size:11.6px;white-space:nowrap}.score div{flex:1;display:flex;height:19px;border-radius:2px;overflow:hidden}.score i{font-style:normal;color:#fff;font-weight:600;text-align:center;line-height:19px;white-space:nowrap;border-inline-end:1.5px solid #f1f2ec}
.base{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}.base div{border-top:4px solid #26332f;background:#fff;padding:5px 9px;border-radius:0 0 3px 3px}.base b{font-size:12px}
#w{position:absolute;inset:0;width:100%;height:100%;z-index:0}</style><body><main><svg id="w"></svg>
<header><img src="${pathToFileURL(path.join(site, 'assets/logo.svg'))}"><div><h1>${T(W.title)}</h1><p>${T(W.sub)}</p></div><div class="key"><span><svg viewBox="0 0 12 18"><path d="M6 0v13M1 9l5 7 5-7" stroke="#26332f" stroke-width="2.4" fill="none"/></svg>${T(W.down)}</span><span><svg viewBox="0 0 12 18"><path d="M6 18V5M1 9l5-7 5 7" stroke="#26332f" stroke-width="2.4" fill="none"/></svg>${T(W.up)}</span></div></header>
${row(0, 'r0', `<div class="box hq" id="hq"><div class="cap"><span class="ins">${star.repeat(4)}</span><div><h2>${T(HQ.t)}</h2><small>${T(HQ.s)}</small></div></div>${li(HQ.l)}</div>`)}
${row(1, 'staff', `<div class="g6">${STAFF.map(s => `<div class="box"><div class="cap"><span class="no">${s[0]}</span><div><h2>${T(s[1])}</h2><small>${T(s[2])}</small></div></div>${li(s[3])}</div>`).join('')}</div>`)}
${row(2, 'field', `<div class="g6">${FIELD.map(s => `<div class="box"><div class="cap"><span class="ins ${s[0].includes('M1 9') ? 'ch' : ''}">${s[0]}</span><div><h2>${T(s[1])}</h2><small>${T(s[2])}</small></div></div>${li(s[3])}</div>`).join('')}</div>`)}
${row(3, 'fr', `<div class="front">${FRONT.map(g => `<div class="box"><div class="cap"><h2>${T(g[0])}</h2></div><dl>${g[1].map(p => `<div><dt>${T(p[0])}:</dt> <dd>${it(p[1])}</dd></div>`).join('')}</dl></div>`).join('')}</div>`)}
${row(4, 'un', `<div class="units">${PROG.map(p => `<div class="box"><div class="cap"><div><h2>${T(p[0])}</h2><small>${T(p[1])}</small></div></div><p>${T(p[2])}</p></div>`).join('')}<div class="box"><div class="cap"><h2>${T(W.teams)}</h2></div><div class="t7">${TEAMS.map((t, k) => `<span style="background:${['#0e8a62', '#b0651a', '#cf4330', '#3b5bdb', '#4a8f1f', '#8743c0', '#c03668'][k]}">${T(t)}</span>`).join('')}</div></div></div>`)}
${row(5, 'op', `<div class="steps">${STEPS.map((s, k) => `<div class="${s[1][0][0] === '*' ? 'new' : ''}"><b>${k + 1}. ${T(s[0])}</b><p>${it(s[1])}</p></div>`).join('')}</div><div class="score"><b>${T(W.score)}</b><div>${SCORE.map(s => `<i style="width:${s[0]}%;background:${s[2]}">${T(s[1])} ${s[0]}</i>`).join('')}</div></div>`)}
${row(6, 'bs', `<div class="base">${BASE.map(b => `<div><b>${T(b[0])}</b><p>${T(b[1])}</p></div>`).join('')}</div>`)}
</main><script>document.fonts.ready.then(()=>{const M=document.querySelector('main').getBoundingClientRect(),R=e=>{const r=e.getBoundingClientRect();return{x:r.left+r.width/2-M.left,t:r.top-M.top,b:r.bottom-M.top}},S=[...document.querySelectorAll('.staff .box')].map(R),F=[...document.querySelectorAll('.field .box')].map(R),G=[...document.querySelectorAll('.front .box')].map(R),U=[...document.querySelectorAll('.units .box')].map(R),H=R(document.getElementById('hq'));let d='',ar='';
const fan=(tops,bots,both)=>{const a=Math.max(...tops.map(o=>o.b)),z=bots[0].t,y=(a+z)/2,all=tops.concat(bots).map(o=>o.x);d+='M'+Math.min(...all)+' '+y+'H'+Math.max(...all);tops.forEach(o=>{d+='M'+o.x+' '+o.b+'V'+y;if(both)ar+='M'+(o.x-3.5)+' '+(o.b+5)+'h7l-3.500-5z'});bots.forEach(o=>{d+='M'+o.x+' '+y+'V'+z;ar+='M'+(o.x-3.5)+' '+(z-5)+'h7l-3.500 5z'})};
fan([H],S,1);fan(S,F,1);fan(F,G);fan(G,U);document.getElementById('w').innerHTML='<path d="'+d+'" stroke="#26332f" stroke-width="1.8" fill="none"/><path d="'+ar+'" fill="#26332f"/>';document.body.dataset.ok=1})</script></body></html>`;
}
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM === undefined ? '/opt/pw-browsers/chromium' : (process.env.PW_CHROMIUM || undefined) });
for (const [i, l] of [[0, 'ar'], [1, 'en']]) {
  const f = path.join(here, `.tmp-${l}.html`); fs.writeFileSync(f, page(i));
  const p = await b.newPage({ viewport: { width: 1587, height: 1122 }, deviceScaleFactor: 3.126 });
  await p.goto(pathToFileURL(f).href); await p.waitForSelector('body[data-ok]');
  console.log(l, JSON.stringify(await p.evaluate(() => { const m = document.querySelector('main'), rows = [...m.children].filter(e => e.id !== 'w'), r = rows.map(e => e.getBoundingClientRect()); return { gaps: r.slice(1).map((x, k) => Math.round(x.top - r[k].bottom)), h: r.map(x => Math.round(x.height)), end: Math.round(r.at(-1).bottom), cut: [...document.querySelectorAll('.rail,.score i,.t7 span,.steps div')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map(e => e.textContent.slice(0, 30)), fonts: [...document.fonts].filter(x => x.status === 'loaded').length }; })));
  await p.screenshot({ path: path.join(out, `yanabee-a3-${l}.png`) });
  await p.pdf({ path: path.join(out, `yanabee-a3-${l}.pdf`), width: '420mm', height: '297mm', printBackground: true, pageRanges: '1' });
  fs.unlinkSync(f);
}
await b.close();
