"""strong.html — برنامج «المؤمن القوي» للشباب (content/yanabee/strong.txt, the owner's PDF of 9 Dec 2026).

Every content word of the PDF comes from STRONG via t(). The page is written for the young person first (owner, 28 Dec
2026: "it isn't really the idea, I want you to be creative"): the question of the PDF's own ad, the four strengths, the
twelve weeks as a path to walk one stop at a time (js/journey.js, with the full timetable folded under it), the strength
card to try, the pledge and the sign-up. What the people who run it need (partnerships and the letter, the ad to copy,
the interview guide) is under «لمن ينظّم البرنامج», folded, on the same page. Layout, buttons and the few labels on
visuals are UI chrome. The letter and the ad keep the PDF's blanks; «انسخ» (js/strong.js) copies them with the blanks
filled from the site (owner, 10 Dec 2026: "Use site's contact"): the sign-up link on this site, «حسابي» for questions,
and the closing date the admin sets (yb_prog_public, migration 0034) or «يُعلن قريبًا».
"""
import re

import art
from core import STRONG as S, PAGE_LABEL, btn, cta, esc, ic, page, plain, strip_colon, t, table_html
from docpage import journey, programme_hero, sec, staff_fold

PAGE = 'strong.html'
SIGNUP = 'account.html#strong'
AX_ICON = ['trophy', 'book-open', 'target', 'hand-heart']
GOAL_ICON = ['trophy', 'shield', 'flag', 'hand-heart']
FACT_ICON = ['users', 'calendar', 'layers', 'user-check']
PH_TONE = ['t5', 'sun', 'sky']   # the PDF colours the three monthly stages green, orange, blue
TONE4 = ['t5', 'sky', 'sun', 't1']
WK_ICON = ['trophy', 'book-open', 'target', 'user-check']   # the four columns of the timetable
WEEK_ROWS = 12                   # «أسبوع 1 … أسبوع 12» on the card, as in the PDF


def main_title(node):
    """'01 | الرؤية …' -> ('01', 'الرؤية …')."""
    n, _, main = node.title.partition(' | ')
    return (n, main) if main else ('', node.title)


def numhead(node, level=2):
    n, main = main_title(node)
    # the PDF's own section number stays readable for a screen reader and in print; the page has its own order
    k = f'<span class="kicker sr-only">{t(n)}</span>' if n else ''
    if level == 2:
        return f'<header class="sec-head rv"><div>{k}<h2>{t(strip_colon(main))}</h2></div></header>'
    return f'<h3 class="dp-h3 rv" id="h-{node.id}">{t(strip_colon(main))}</h3>'


def ad_line(i):
    """A line of the PDF's ad without its leading emoji (the emoji stay in the ad itself, further down)."""
    return re.sub(r'^[^\w«]+', '', S['y-recruit']['y-ad'].paras[i]).strip()


def strengths():
    """'قوة البدن: دوري رياضي …' x 4, from the two middle lines of the ad."""
    out = []
    for i in (2, 3):
        for part in S['y-recruit']['y-ad'].paras[i].split('|'):
            k, _, v = re.sub(r'^[^\w«]+', '', part.strip()).partition(':')
            out.append((k.strip(), v.strip()))
    return out


STATUS = '<p class="yopen rv" data-strong-status hidden><span class="yopen-dot" aria-hidden="true"></span><span data-strong-status-t></span></p>'


def hero():
    f = S['y-facts']
    facts = ''.join(f'<li class="yf rv"><span class="yf-ic">{ic(FACT_ICON[i])}</span><small>{t(it.label)}</small><b>{t(it.body)}</b></li>'
                    for i, it in enumerate(f.items))
    four = ''.join(f'<li class="ystr rv" style="--sc:var(--{TONE4[i]})"><span class="ystr-ic">{ic(AX_ICON[i])}</span><h2>{t(k)}</h2><p>{t(v)}</p></li>'
                   for i, (k, v) in enumerate(strengths()))
    buttons = btn(SIGNUP, 'سجّل في البرنامج', 'file-text') + btn('#y-weeks', 'شاهد الأسابيع الاثني عشر', 'route', 'btn-ghost')
    top = programme_hero(art.photo('team-t3', eager=True, pos='50% 46%'), t(S.meta['kicker']), t(S.meta['title']), t(ad_line(0)), t(S.meta['subtitle']), buttons, STATUS, 'y-hero')
    return (top + f'<section class="sec ystr-sec"><div class="wrap"><ul class="ystrs" data-stagger>{four}</ul>'
            f'<blockquote class="yh-quote rv"><p>{t(S.meta["quote"])}</p></blockquote>'
            f'<p class="yh-proj rv">{t(f.title)}</p><ul class="yfacts" aria-label="{plain(S.meta["title"])}">{facts}</ul>'
            f'<p class="yimpact rv" data-strong-impact hidden></p></div></section>')


def vision():
    n, m = S['y-vision'], S['y-vision']['y-mission']
    mission = (f'<div class="ymission rv" id="y-mission"><h3>{ic("flag")}<span>{t(strip_colon(m.title))}</span></h3>'
               f'<p>{t(m.paras[0])}</p></div>')
    goals = ''.join(f'<li class="axis rv" style="--sc:var(--{TONE4[i]})"><span class="axis-ic">{ic(GOAL_ICON[i])}</span>'
                    f'<h3>{t(strip_colon(it.label))}</h3><p>{t(it.body)}</p></li>' for i, it in enumerate(n.items))
    return sec('y-vision', numhead(n) + mission + f'<ul class="axes four" data-stagger>{goals}</ul>')


def axes():
    n = S['y-axes']
    hd = n.table[0]
    cards = ''
    for i, r in enumerate(n.table[1:]):
        num, _, name = r[0].partition('. ')
        cards += (f'<li class="yax rv" style="--sc:var(--{TONE4[i]})">'
                  f'<span class="axis-ic">{ic(AX_ICON[i])}</span><h3><span class="yax-n">{esc(num)}.</span> {t(name)}</h3>'
                  f'<p><small>{t(hd[1])}</small> {t(r[1])}</p><p class="yax-out"><small>{t(hd[2])}</small> {t(r[2])}</p></li>')
    # the first header cell («المحور») labels the cards' headings
    return sec('y-axes', numhead(n) + f'<ul class="yaxes" data-stagger aria-label="{plain(hd[0])}">{cards}</ul>', 'alt')


def weeks():
    n = S['y-weeks']
    intro = n.paras[0]
    stages = [x.strip() for x in intro.rpartition(': ')[2].split('←')]
    hd = n.table[0]
    th = ''.join(f'<th scope="col">{t(c)}</th>' for c in hd)
    rows = ''
    for i, r in enumerate(n.table[1:]):
        ph = min(i // 4, 2)
        tds = ''.join((f'<th scope="row" data-th="{plain(hd[j])}">{t(c)}</th>' if j == 0 else
                       f'<td data-th="{plain(hd[j])}"{" class=yw-none" if c.strip() == "—" else ""}>{t(c)}</td>') for j, c in enumerate(r))
        rows += f'<tr class="yw-p{ph + 1}" style="--sc:var(--{PH_TONE[ph]})">{tds}</tr>'
    table = (f'<div class="tbl-wrap"><table class="tbl dp-tbl yweeks"><caption class="sr-only">{t(main_title(n)[1])}</caption>'
             f'<thead><tr>{th}</tr></thead><tbody>{rows}</tbody></table></div>')
    mile = {4: 'hand-heart', 8: 'hand-heart', 11: 'trophy', 12: 'award'}   # the two campaigns, the final and the projects, the graduation
    phases = []
    for p in range(3):
        wk = []
        for i in range(p * 4, p * 4 + 4):
            r = n.table[1 + i]
            items = ''.join(f'<li><span class="jr-ic">{ic(WK_ICON[j])}</span><div><small>{t(hd[j + 1])}</small><p>{t(c)}</p></div></li>'
                            for j, c in enumerate(r[1:]) if c.strip() != '—')
            wk.append((i + 1, mile.get(i + 1), f'<ul class="jr-items">{items}</ul>'))
        phases.append((stages[p].rstrip('.'), PH_TONE[p], wk))
    # the sentence stays whole; the path under it is the same table, one week at a time
    return sec('y-weeks', numhead(n) + f'<p class="dp-p rv">{t(intro)}</p>' + journey('y-path', main_title(n)[1], phases)
               + staff_fold('y-table', 'calendar', 'الجدول كاملاً في صفحة واحدة', 'الأسابيع الاثنا عشر بكل محاورها، للطباعة أو المراجعة', table))


def card():
    n, pl = S['y-card'], S['y-card']['y-pledge']
    fields = ''.join(f'<li><span>{t(it.label)}:</span><i></i></li>' for it in n.items)
    hd, total = n.table[0], n.table[1]
    th = ''.join(f'<th scope="col">{t(c)}</th>' for c in hd)
    wk = ''
    for w in range(1, WEEK_ROWS + 1):
        cells = ''.join('<td></td>' for _ in hd[1:-2])
        wk += f'<tr><th scope="row">أسبوع {w}</th>{cells}<td class="yc-sum">20 /</td><td class="yc-note"></td></tr>'
    tot = ''.join((f'<th scope="row">{t(c)}</th>' if j == 0 else f'<td>{t(c)}</td>') for j, c in enumerate(total))
    sigs = ''.join(f'<li><span>{t(it.label)}:</span><i></i></li>' for it in pl.items)
    sheet = (f'<div class="ycard rv" id="y-sheet"><p class="yc-hdr">{t(S.meta["header"])}</p>'
             f'<p class="dp-p">{t(n.paras[0])}</p><ul class="yc-fields">{fields}</ul>'
             f'<div class="tbl-wrap"><table class="tbl yc-grid"><caption class="sr-only">{t(main_title(n)[1])}</caption>'
             f'<thead><tr>{th}</tr></thead><tbody>{wk}</tbody><tfoot><tr class="yc-total">{tot}</tr></tfoot></table></div>'
             f'<div class="yc-pledge" id="y-pledge"><h3>{t(strip_colon(pl.title))}</h3><p>{t(pl.paras[0])}</p><ul class="yc-sigs">{sigs}</ul></div>'
             f'<p class="yc-ftr">{t(S.meta["footer"])}</p></div>')
    tools = f'<p class="btns"><button type="button" class="btn btn-soft btn-sm" data-print-strong>{ic("printer")}<span>اطبع بطاقة القوة فارغة</span></button></p>'
    # try the card: four 0-5 marks as in the PDF, drawn as the shape of the week (js/strong.js); nothing is saved or sent
    dials = ''.join(f'<li style="--sc:var(--{TONE4[i]})"><label for="yt-{i}">{t(c.replace(" (5ن)", ""))}</label>'
                    f'<input type="range" id="yt-{i}" min="0" max="5" step="1" value="{v}" data-yt="{i}"><output for="yt-{i}">{v}</output></li>'
                    for i, (c, v) in enumerate(zip(hd[1:5], (3, 2, 4, 3))))
    names = ''.join(f'<span class="yt-n yt-n{i}">{t(c.replace(" (5ن)", ""))}</span>' for i, c in enumerate(hd[1:5]))
    rings = ''.join(f'<path d="M0-{r}L{r} 0 0 {r}-{r} 0Z"/>' for r in (18, 36, 54, 72, 90))
    trial = (f'<div class="ytry rv" data-strong-try><div class="yt-fig" aria-hidden="true"><svg viewBox="-100 -100 200 200"><g class="yt-rings">{rings}<path d="M0-90V90M-90 0H90"/></g>'
             f'<path class="yt-shape" data-yt-shape d="M0-54L36 0 0 72-54 0Z"/></svg>{names}</div>'
             f'<div class="yt-side"><h3>جرّبها: كيف كان أسبوعك؟</h3><p>أعطِ نفسك من 0 إلى 5 في كل محور بصدق، وانظر إلى شكل قوتك. لا يُحفظ شيء ولا يُرسل.</p>'
             f'<ul class="yt-dials">{dials}</ul><p class="yt-sum" role="status"><b data-yt-sum>12</b> <span>من 20</span> <span data-yt-tip></span></p></div></div>')
    return sec('y-card', numhead(n) + trial
               + f'<p class="btns rv">{btn(SIGNUP, "بطاقتك الأسبوعية في «حسابي»", "user", "btn-ghost btn-sm")}</p>'
               + staff_fold('y-cardfold', 'file-text', 'بطاقة القوة والميثاق كما في الوثيقة', 'ورقة واحدة للطباعة والتوقيع', tools + sheet), 'alt')


def copybox(node, key, label):
    """A text block from the PDF, shown as written; «انسخ» copies it with the blanks filled (js/strong.js)."""
    lines = ''.join(f'<p>{t(p)}</p>' for p in node.paras)
    return (f'<div class="ycopy rv" data-copy-box="{key}"><div class="ycopy-t" data-copy-src>{lines}</div>'
            f'<p class="btns"><button type="button" class="btn btn-soft btn-sm" data-copy="{key}">{ic("file-text")}<span>{label}</span></button>'
            f'<span class="ycopy-ok" role="status" aria-live="polite" data-copy-ok></span></p>'
            f'<p class="ycopy-note">الفراغات بين القوسين [ ] تبقى هنا كما في الوثيقة، ويملؤها زر النسخ: رابط التسجيل في الموقع، وآخر موعد تحدده الإدارة، والاستفسار من «حسابي».</p></div>')


def partners():
    n, lt = S['y-partners'], S['y-partners']['y-letter']
    cards = ''.join(f'<li class="axis rv" style="--sc:var(--{TONE4[i]})"><span class="axis-ic">{ic(["trophy", "book-open", "hand-heart", "award"][i])}</span>'
                    f'<h3>{t(strip_colon(it.label))}</h3><p>{t(it.body)}</p></li>' for i, it in enumerate(n.items))
    return sec('y-partners', numhead(n) + f'<ul class="axes four">{cards}</ul>'
               + f'<div class="dp-sub" id="y-letter">{numhead(lt, 3)}{copybox(lt, "letter", "انسخ الخطاب")}</div>')


def recruit():
    n, form = S['y-recruit'], S['y-recruit']['y-form']
    items = ''.join(f'<li><span class="yfm-n">{esc(it.label.partition(". ")[0])}.</span><div><b>{t(it.label.partition(". ")[2])}:</b> {t(it.body)}</div></li>'
                    for it in form.items)
    return sec('y-recruit', numhead(n)
               + f'<div class="dp-sub" id="y-form">{numhead(form, 3)}<ol class="yform rv">{items}</ol>'
               + '<p class="ycopy-note rv">الاستمارة نفسها في الموقع: تسجّل الدخول أو تنشئ حسابًا، ثم تملؤها من «حسابي». يقرؤها مسؤولو البرنامج وحدهم، والملاحظات الصحية للمدرب والموجّه فقط.</p>'
               + f'<p class="btns rv">{btn(SIGNUP, "سجّل في البرنامج", "file-text")}</p></div>')


def advert():
    ad = S['y-recruit']['y-ad']
    return f'<div class="dp-sub wrap" id="y-ad">{numhead(ad, 3)}{copybox(ad, "ad", "انسخ الإعلان")}</div>'


def staff():
    return ('<section class="sec alt" id="y-staff"><div class="wrap"><header class="sec-head rv"><div><span class="kicker">للإدارة والموجّهين</span>'
            '<h2>لمن ينظّم البرنامج</h2></div></header><div class="folds">'
            + staff_fold('y-f-partners', 'handshake', 'الشراكات وخطاب التعاون', 'أنواع الشراكة، وخطاب جاهز للنسخ', partners())
            + staff_fold('y-f-ad', 'megaphone', 'إعلان الاستقطاب', 'نص جاهز لواتساب ومنصات التواصل', advert())
            + staff_fold('y-f-interview', 'user-check', 'دليل مقابلات الفرز', 'الأسئلة الأربعة والدرجات وقرار القبول', interview())
            + '</div></div></section>')


def interview():
    n = S['y-interview']
    flow_p, rule = n.paras[0], n.paras[1]
    lead, _, steps = flow_p.partition(': ')
    flow = ''.join(f'<li>{t(x.strip())}</li>' for x in steps.split('←'))
    rk, _, rest = rule.partition('): ')
    bands = ''.join(f'<li class="yband b{i + 1}">{t(x.strip())}</li>' for i, x in enumerate(rest.split('|')))
    return sec('y-interview', numhead(n)
               + f'<p class="dp-p rv"><b>{t(lead)}:</b></p><ol class="flow rv" aria-label="{plain(flow_p)}">{flow}</ol>'
               + table_html(n.table, 'tbl dp-tbl', main_title(n)[1])
               + f'<div class="ydecide rv"><p><b>{t(rk)}):</b></p><ul class="ybands">{bands}</ul></div>'
               + '<p class="ycopy-note rv">لجنة الفرز تسجّل الدرجات الأربع من «حسابي»، فيظهر المجموع من 20 والقرار المقترح بحسب هذه القاعدة، ويبقى القرار الأخير للجنة.</p>')


def build():
    buttons = btn(SIGNUP, 'سجّل في البرنامج', 'file-text') + btn('leaders.html', 'المرحلة الثانية: إعداد القادة', 'user-check', 'btn-ghost')
    body = (hero() + weeks() + axes() + vision() + card() + recruit() + staff()
            + cta(t(S.meta['header']), t(S['y-vision']['y-mission'].paras[0]), buttons)
            + f'<p class="wrap y-proj">{t(S.meta["project"])}</p>')
    desc = S.meta['subtitle'] + ' — ' + S['y-vision']['y-mission'].paras[0]
    page(PAGE, PAGE_LABEL[PAGE], body, desc, css=('css/comp.css', 'css/journey.css', 'css/strong.css'),
         js=('js/comp.js', 'js/journey.js', 'js/yb-config.js', 'js/yb-api.js', 'js/strong.js'))
    return PAGE
