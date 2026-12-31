"""Shared renderers for the newer documents (competition.txt, leaders.txt, method.txt).

Every content word still comes from the content files through core.t(); what is written here is
markup and UI chrome only. Pages: page_competition, page_register, page_leaders, page_method.
"""
import re

from core import SEC_ICON, ic, items_html, plain, split_kicker, strip_colon, t, table_html


def blocks_html(node, skip=()):
    """A node's own blocks in document order: paragraphs, ayat, lists, tables."""
    out = []
    for i, (kind, b) in enumerate(node.blocks):
        if i in skip:
            continue
        if kind == 'p':
            out.append(f'<p class="dp-p rv">{t(b)}</p>')
        elif kind == 'quote':
            out.append(ayah(b))
        elif kind == 'ul':
            out.append(items_html(b, 'list dp-list rv'))
        elif kind == 'table':
            out.append(table_html(b, 'tbl dp-tbl', caption=split_kicker(node.title)[1]))
    return ''.join(out)


def ayah(text):
    return f'<blockquote class="dp-ayah rv"><p>{t(text)}</p></blockquote>'


DOC_KICKER = {'p-': 'الخصوصية وحماية البيانات', 'c-': 'المسابقة الأولى · سورة الصف', 'l-': 'المرحلة الثانية · إعداد القادة', 'y-': 'برنامج «المؤمن القوي»', 'm-': 'ملحق المنهجية'}


def head(node, icon=None, level=2, sub=''):
    """Heading for a (sub)section: 'أولًا: …' becomes a kicker + title."""
    kicker, main = split_kicker(node.title)
    icon = icon or SEC_ICON.get(node.id)
    if not kicker and level == 2:
        kicker = DOC_KICKER.get(node.id[:2], '')  # UI chrome: which document this section belongs to
    k = f'<span class="kicker">{ic(icon) if icon else ""}{t(kicker)}</span>' if kicker else ''
    s = f'<p class="sec-sub">{sub}</p>' if sub else ''
    if level == 2:
        return f'<header class="sec-head rv"><div>{k}<h2>{t(strip_colon(main))}</h2>{s}</div></header>'
    return f'<h3 class="dp-h3 rv" id="h-{node.id}">{k}{t(strip_colon(main))}</h3>'


def node_html(node, level=2, icon=None):
    """A whole node: heading, own blocks, then each subsection."""
    body = head(node, icon, level) + blocks_html(node)
    for sub in node.subs:
        body += f'<div class="dp-sub" id="{sub.id}">' + head(sub, level=3) + blocks_html(sub) + '</div>'
    return body


def sec(nid, inner, cls='', tone=None):
    style = f' style="--sc:var(--{tone})"' if tone else ''
    return f'<section class="sec dp-sec {cls}" id="{nid}"{style}><div class="wrap">{inner}</div></section>'


def fold(node, open_=False, num='', icon=None):
    """A collapsible chapter (regulations): <details> keeps the text in the page for print and search."""
    kicker, main = split_kicker(node.title)
    n = f'<span class="fold-n" aria-hidden="true">{num}</span>' if num else (
        f'<span class="fold-n" aria-hidden="true">{ic(icon)}</span>' if icon else '')
    kk = f'<small>{t(kicker)}</small>' if kicker else ''
    return (f'<details class="fold rv" id="{node.id}"{" open" if open_ else ""}>'
            f'<summary>{n}<span class="fold-t">{kk}<b>{t(strip_colon(main))}</b></span>{ic("chevron-down", "i fold-c")}</summary>'
            f'<div class="fold-b">{blocks_html(node)}'
            + ''.join(f'<div class="dp-sub" id="{s.id}">{head(s, level=3)}{blocks_html(s)}</div>' for s in node.subs)
            + '</div></details>')


def seg_bar(rows, unit, label, cols=None):
    """Proportional bar for a timed agenda or a score split. rows: [(name, value, display)] — numbers from the text.
    cols: the source table's header cells, shown as the bar's key (name · value)."""
    total = sum(v for _, v, _ in rows) or 1
    segs = ''.join(
        f'<li style="--w:{v / total * 100:.3f}%;--k:{i}"><b>{t(d)}</b><span>{t(n)}</span></li>'
        for i, (n, v, d) in enumerate(rows))
    return (f'<figure class="segbar rv" aria-label="{plain(label)}"><ol>{segs}</ol>'
            f'<figcaption>{t(label)} — {total:g} {unit}'
            + (f' <small class="sb-key">({t(cols[0])} · {t(cols[1])})</small>' if cols else '') + '</figcaption></figure>')


def num(s):
    """First number in a cell ('10 دقائق' -> 10.0)."""
    m = re.search(r'\d+(?:\.\d+)?', s)
    return float(m.group()) if m else 0.0


STATUS = '''<div class="cstatus" data-comp-status aria-live="polite">
  <span class="cs-dot" aria-hidden="true"></span>
  <div class="cs-t"><b data-cs-title>المسابقة الأولى: سورة الصف</b><span data-cs-sub>التسجيل 1 نوفمبر 2026 · الانطلاق 15 نوفمبر 2026 · الختام 25 يناير 2027 · الحفل 31 يناير 2027</span></div>
  <div class="cs-count" data-cs-count hidden><b data-cs-n></b><small data-cs-unit></small></div>
  <div class="cs-teams" data-cs-teams hidden><span data-cs-teams-t></span><i class="cs-bar" aria-hidden="true"><i data-cs-bar></i></i></div>
</div>'''


def chapters(html, sums, label='فصول الصفحة'):
    """Long pages as a quiet list of chapters (js/chapters.js, css/chapters.css): one line each, opened one at a time.

    sums: {section id: the one line shown while the chapter is closed}. The text stays in the page: without JavaScript and
    in print everything shows, and find-in-page, links and the search open the chapter they point into.
    """
    n = 0
    for sid, line in sums.items():
        m = re.search(r'<section\b[^>]*\bid="' + re.escape(sid) + r'"[^>]*>', html)
        assert m, f'chapters: no section #{sid}'
        depth, end = 1, m.end()
        while depth:
            k = re.compile(r'<section\b|</section>').search(html, end)
            depth += 1 if k.group().startswith('<section') else -1
            end = k.end()
        inner = html[m.end():end - len('</section>')].rstrip()
        cut = inner.index('</header>') + len('</header>')
        hd, rest = inner[:cut], inner[cut:]
        assert hd.endswith('</div></header>'), sid
        hd = hd[:-len('</div></header>')] + f'<p class="ch-sum">{t(line)}</p></div></header>'
        tail = ''
        if '<div class="wrap">' in hd:  # the wrap closes after the panel
            assert rest.endswith('</div>'), sid
            rest, tail = rest[:-6], '</div>'
        n += 1
        html = (html[:m.start()] + m.group()[:-1] + ' data-ch>' + hd
                + f'<div class="ch-panel" id="ch-{sid}">{rest}</div>{tail}</section>' + html[end:])
    first = re.search(r'<section\b[^>]*\bdata-ch>', html).start()
    bar = (f'<div class="ch-bar" data-ch-bar hidden><div class="wrap"><p>{label}: {n}. اضغط على عنوان لتفتحه.</p>'
           f'<button type="button" class="btn btn-ghost btn-sm" data-ch-all aria-pressed="false"><span>افتح الصفحة كاملة</span></button></div></div>')
    return html[:first] + bar + html[first:] + '<script src="js/chapters.js"></script>'


def journey(jid, label, phases, unit='الأسبوع'):
    """The weeks as a path to walk (js/journey.js): one stop per week, one panel at a time.

    phases: [(title, tone, [(n, milestone icon or None, panel html)])]. Without JavaScript, and in print, every panel shows.
    """
    stops, panels, total = '', '', sum(len(w) for _, _, w in phases)
    for title, tone, weeks_ in phases:
        lis = ''.join(f'<li><button type="button" class="jr-stop{" is-mile" if icn else ""}" data-jr-stop="{n}" aria-label="{unit} {n}">'
                      f'<b>{n}</b>{ic(icn) if icn else ""}</button></li>' for n, icn, _ in weeks_)
        stops += f'<li class="jr-ph" style="--sc:var(--{tone})"><span class="jr-ph-t">{t(title)}</span><ol class="jr-stops">{lis}</ol></li>'
        panels += ''.join(f'<article class="jr-panel" data-jr-panel="{n}" style="--sc:var(--{tone})" aria-label="{unit} {n}">'
                          f'<header><h3>{unit} {n}<small> من {total}</small></h3><span class="jr-in">{t(title)}</span></header>{html}</article>'
                          for n, _, html in weeks_)
    return (f'<div class="jr rv" id="{jid}" data-journey="{total}"><p class="jr-now" data-jr-now hidden></p>'
            f'<ol class="jr-path" aria-label="{plain(label)}">{stops}</ol>'
            f'<div class="jr-panels" aria-live="polite">{panels}</div>'
            f'<div class="jr-nav"><button type="button" class="btn btn-ghost btn-sm" data-jr-prev>{ic("arrow-left", "i jr-flip")}<span>السابق</span></button>'
            f'<button type="button" class="btn btn-soft btn-sm" data-jr-next><span>التالي</span>{ic("arrow-left")}</button></div></div>')


def staff_fold(fid, icon, title, sub, inner):
    """Working papers of the people who run a programme: on the page, one tap away, out of the visitor's reading path."""
    return (f'<details class="fold jr-staff" id="{fid}"><summary><span class="fold-n" aria-hidden="true">{ic(icon)}</span>'
            f'<span class="fold-t"><b>{t(title)}</b><small>{t(sub)}</small></span>{ic("chevron-down", "i fold-c")}</summary>'
            f'<div class="jr-staff-b">{inner}</div></details>')


def programme_hero(photo_html, kicker, title, hook, sub, buttons, extra='', cls=''):
    """The opening of a programme page: a question to the reader, the way in, and people rather than a table."""
    return f'''
<section class="hero hero-page ph-hero {cls}">
  <div class="wrap ph-grid">
    <div class="ph-copy">
      <span class="eyebrow rv">{kicker}</span>
      <h1 class="rv">{title}</h1>
      <p class="ph-hook rv">{hook}</p>
      <p class="hero-lead rv">{sub}</p>
      <div class="btns rv">{buttons}</div>
      {extra}
    </div>
    <div class="ph-photo rv" aria-hidden="true">{photo_html}</div>
  </div>
</section>'''
