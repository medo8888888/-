"""strong.html — برنامج «المؤمن القوي» للشباب (content/yanabee/strong.txt, the owner's PDF of 9 Dec 2026).

Every content word comes from STRONG via t(), in the PDF's order: the facts box, 01 vision, mission and goals, 02 the
four axes, 03 the twelve weeks, 04 the strength card (printable) and the participant's pledge, 05 partnerships and the
letter, 06 the ad and the sign-up form, 07 the interview guide and the acceptance rule. Layout, buttons and the few
labels on visuals are UI chrome. The letter and the ad keep the PDF's blanks; «انسخ» (js/strong.js) copies them with
the blanks filled from the site (owner, 10 Dec 2026: "Use site's contact"): the sign-up link on this site, «حسابي» for
questions, and the closing date the admin sets (yb_prog_public, migration 0034) or «يُعلن قريبًا».
"""
from core import STRONG as S, PAGE_LABEL, btn, cta, esc, ic, page, page_hero, plain, strip_colon, t, table_html
from docpage import sec

PAGE = 'strong.html'
SIGNUP = 'account.html#strong'
AX_ICON = ['trophy', 'book-open', 'target', 'hand-heart']
GOAL_ICON = ['trophy', 'shield', 'flag', 'hand-heart']
FACT_ICON = ['users', 'calendar', 'layers', 'user-check']
PH_TONE = ['t5', 'sun', 'sky']   # the PDF colours the three monthly stages green, orange, blue
TONE4 = ['t5', 'sky', 'sun', 't1']
WEEK_ROWS = 12                   # «أسبوع 1 … أسبوع 12» on the card, as in the PDF


def main_title(node):
    """'01 | الرؤية …' -> ('01', 'الرؤية …')."""
    n, _, main = node.title.partition(' | ')
    return (n, main) if main else ('', node.title)


def numhead(node, level=2):
    n, main = main_title(node)
    k = f'<span class="kicker">{t(n)}</span>' if n else ''
    if level == 2:
        return f'<header class="sec-head rv"><div>{k}<h2>{t(strip_colon(main))}</h2></div></header>'
    return f'<h3 class="dp-h3 rv" id="h-{node.id}">{t(strip_colon(main))}</h3>'


def hero():
    f = S['y-facts']
    facts = ''.join(f'<li class="yf rv"><span class="yf-ic">{ic(FACT_ICON[i])}</span><small>{t(it.label)}</small><b>{t(it.body)}</b></li>'
                    for i, it in enumerate(f.items))
    visual = (f'<div class="ch-visual rv yh-visual"><p class="yh-proj">{t(f.title)}</p>'
              f'<blockquote class="yh-quote"><p>{t(S.meta["quote"])}</p></blockquote>'
              f'<ul class="yfacts" aria-label="{plain(S.meta["title"])}">{facts}</ul></div>')
    chips = [('#y-vision', 'الرؤية والرسالة'), ('#y-axes', 'المحاور'), ('#y-weeks', 'الجدول الزمني'), ('#y-card', 'بطاقة القوة'),
             ('#y-partners', 'الشراكات'), ('#y-recruit', 'الإعلان والتسجيل'), ('#y-interview', 'المقابلات')]
    return page_hero(PAGE, t(S.meta['kicker']), t(S.meta['title']), t(S.meta['subtitle']), chips, visual, 'comp-hero y-hero')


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
    strip = ''.join(f'<li style="--sc:var(--{PH_TONE[i]})"><b>{i + 1}</b><span>{t(s)}</span></li>' for i, s in enumerate(stages))
    hd = n.table[0]
    th = ''.join(f'<th scope="col">{t(c)}</th>' for c in hd)
    rows = ''
    for i, r in enumerate(n.table[1:]):
        ph = min(i // 4, 2)
        tds = ''.join((f'<th scope="row" data-th="{plain(hd[j])}">{t(c)}</th>' if j == 0 else
                       f'<td data-th="{plain(hd[j])}"{" class=yw-none" if c.strip() == "—" else ""}>{t(c)}</td>') for j, c in enumerate(r))
        rows += f'<tr class="yw-p{ph + 1}" style="--sc:var(--{PH_TONE[ph]})">{tds}</tr>'
    table = (f'<div class="tbl-wrap rv"><table class="tbl dp-tbl yweeks"><caption class="sr-only">{t(main_title(n)[1])}</caption>'
             f'<thead><tr>{th}</tr></thead><tbody>{rows}</tbody></table></div>')
    # the sentence stays whole; the strip repeats its three stages as a picture (hidden from screen readers)
    return sec('y-weeks', numhead(n) + f'<p class="dp-p rv">{t(intro)}</p>'
               + f'<ol class="mstrip ystages rv" aria-hidden="true">{strip}</ol>' + table)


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
    tools = (f'<p class="btns rv"><button type="button" class="btn btn-soft btn-sm" data-print-strong>{ic("printer")}<span>اطبع بطاقة القوة فارغة</span></button>'
             f'{btn(SIGNUP, "بطاقتك الأسبوعية في «حسابي»", "user", "btn-ghost btn-sm")}</p>')
    return sec('y-card', numhead(n) + tools + sheet, 'alt')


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
    return sec('y-partners', numhead(n) + f'<ul class="axes four" data-stagger>{cards}</ul>'
               + f'<div class="dp-sub" id="y-letter">{numhead(lt, 3)}{copybox(lt, "letter", "انسخ الخطاب")}</div>')


def recruit():
    n, ad, form = S['y-recruit'], S['y-recruit']['y-ad'], S['y-recruit']['y-form']
    items = ''.join(f'<li><span class="yfm-n">{esc(it.label.partition(". ")[0])}.</span><div><b>{t(it.label.partition(". ")[2])}:</b> {t(it.body)}</div></li>'
                    for it in form.items)
    status = '<p class="yopen rv" data-strong-status hidden><span class="yopen-dot" aria-hidden="true"></span><span data-strong-status-t></span></p>'
    return sec('y-recruit', numhead(n) + status
               + f'<div class="dp-sub" id="y-ad">{numhead(ad, 3)}{copybox(ad, "ad", "انسخ الإعلان")}</div>'
               + f'<div class="dp-sub" id="y-form">{numhead(form, 3)}<ol class="yform rv">{items}</ol>'
               + '<p class="ycopy-note rv">الاستمارة نفسها في الموقع: تسجّل الدخول أو تنشئ حسابًا، ثم تملؤها من «حسابي». يقرؤها مسؤولو البرنامج وحدهم، والملاحظات الصحية للمدرب والموجّه فقط.</p>'
               + f'<p class="btns rv">{btn(SIGNUP, "سجّل في البرنامج", "file-text")}</p></div>', 'alt')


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
    body = (hero() + vision() + axes() + weeks() + card() + partners() + recruit() + interview()
            + cta(t(S.meta['header']), t(S['y-vision']['y-mission'].paras[0]), buttons)
            + f'<p class="wrap y-proj">{t(S.meta["project"])}</p>')
    desc = S.meta['subtitle'] + ' — ' + S['y-vision']['y-mission'].paras[0]
    page(PAGE, PAGE_LABEL[PAGE], body, desc, css=('css/comp.css', 'css/strong.css'),
         js=('js/comp.js', 'js/yb-config.js', 'js/yb-api.js', 'js/strong.js'))
    return PAGE
