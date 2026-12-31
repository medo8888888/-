"""faq.html — الأسئلة الشائعة (content/yanabee/faq.txt).

Owner, 6 Dec 2026: "build the question one". Each answer is taken from the competition documents or from what the
site does; the content words come from FAQ via t(). One fold per question, grouped by theme, with a search box
(js/faq.js) and FAQPage structured data so search engines can show the answers.
"""
import json

from core import FAQ as F, PAGE_LABEL, btn, cta, ic, page, page_hero, plain, strip_colon
from docpage import fold, head, sec

PAGE = 'faq.html'
ICON = {'q-join': 'file-text', 'q-comp': 'trophy', 'q-match': 'shield', 'q-parents': 'users', 'q-site': 'smartphone'}
CHIPS = [('#q-join', 'التسجيل'), ('#q-comp', 'المسابقة'), ('#q-match', 'المباريات'), ('#q-parents', 'أولياء الأمور'), ('#q-site', 'الموقع')]


def answer_text(node):
    """The answer as plain text for the structured data (paragraphs and list items, in order)."""
    parts = []
    for kind, b in node.blocks:
        if kind == 'p':
            parts.append(plain(b))
        elif kind == 'ul':
            parts.extend(plain(it.text) for it in b)
    return ' '.join(parts)


def build():
    count = sum(len(s.subs) for s in F.sections)
    visual = (f'<div class="ch-visual rv"><div class="ch-ayah"><span class="ch-sura">{ic("message")} {count} سؤالًا</span>'
              f'<p>آخر تحديث: {plain(F.meta["updated"])}</p></div></div>')
    hero = page_hero(PAGE, plain(F.meta['project']), plain(F.meta['title']), plain(F.meta['subtitle']), CHIPS, visual, 'comp-hero')
    search = ('<section class="sec faq-find"><div class="wrap"><label class="faq-search rv" for="faq-q">'
              f'{ic("search")}<span class="sr-only">ابحث في الأسئلة</span>'
              '<input id="faq-q" type="search" placeholder="ابحث: الرسوم، العمر، التأخر، كلمة المرور…" autocomplete="off" enterkeyhint="search">'
              '</label><p class="faq-none" id="faq-none" hidden>لا يوجد سؤال بهذه الكلمات. جرّب كلمة أخرى، أو تواصل معنا من آخر الصفحة.</p>'
              '</div></section>')
    body = hero + search
    for i, s in enumerate(F.sections):
        folds = ''.join(fold(q, icon='message') for q in s.subs)
        body += sec(s.id, head(s, ICON.get(s.id)) + f'<div class="folds faq-list">{folds}</div>', 'alt' if i % 2 else '')
    body += cta('سجّل فريقك الآن', 'من 5 إلى 7 أعضاء، و10 $ للفريق. يظهر لك رقم الطلب فور الإرسال.',
                btn('register.html', 'سجّل فريقك', 'file-text') + btn('competition.html', 'لوائح المسابقة كاملة', 'book-open', 'btn-ghost'))
    data = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': plain(strip_colon(q.title)),
         'acceptedAnswer': {'@type': 'Answer', 'text': answer_text(q)}}
        for s in F.sections for q in s.subs]}
    ld = '<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace('</', '<\\/') + '</script>'
    page(PAGE, PAGE_LABEL[PAGE], body, F.meta['subtitle'], css=('css/comp.css',), js=('js/faq.js',), head=ld)
    return f'{PAGE} ({count} questions)'
