"""mosques.html — مساجد المنطقة (owner, 6 Dec 2026: "do mosques in area"; migration 0032).

The admin adds the area's mosques in «حسابي» (places of kind 'mosque', with their neighbourhood and what happens there);
js/yb-public.js lists them here for visitors, grouped by neighbourhood, with a filter and a map link. Nothing about a
mosque is written in this file: until the admin adds them, the page says so and gives the contact number. UI chrome only.
"""
from core import PAGE_LABEL, btn, cta, ic, page, page_hero

PAGE = 'mosques.html'
TAGS = [('register', 'نقطة تسجيل واستفسار', 'file-text'), ('leaders', 'لقاء القادة الأسبوعي', 'flag'),
        ('halaqa', 'حلقة تحفيظ', 'book-open'), ('board', 'لوحة إعلانات المسابقة', 'megaphone'), ('partner', 'شريك في المسابقة', 'handshake')]


def build():
    visual = (f'<div class="ch-visual rv"><div class="ch-ayah"><span class="ch-sura">{ic("landmark")} بيوت الله في حيّك</span>'
              '<p>أين تسجّل فريقك، وأين يلتقي القادة، وأين تجد إعلانات المسابقة.</p></div></div>')
    hero = page_hero(PAGE, 'مشروع ينابيع', 'مساجد المنطقة',
                     'المساجد التي تحتضن أنشطة ينابيع في الأحياء، مرتبة حسب الحي، مع رابط الخريطة لكل مسجد.',
                     [('#mq-list', 'القائمة'), ('#mq-what', 'ماذا يوجد في المسجد؟'), ('#mq-add', 'اقترح مسجدًا')], visual, 'comp-hero')
    legend = ''.join(f'<li>{ic(i)}<span><b>{lab}</b></span></li>' for _, lab, i in TAGS)
    filters = ''.join(f'<button type="button" class="mq-f" data-mq-tag="{k}" aria-pressed="false">{ic(i)}<span>{lab}</span></button>'
                      for k, lab, i in TAGS)
    body = hero + (
        '<section class="sec dp-sec" id="mq-list"><div class="wrap">'
        f'<header class="sec-head rv"><div><span class="kicker">{ic("pin")}مساجد المنطقة</span><h2>المساجد المشاركة</h2></div></header>'
        '<div class="mq-tools" data-mq-tools hidden>'
        f'<div class="mq-fs" role="group" aria-label="اعرض المساجد التي فيها"><button type="button" class="mq-f" data-mq-tag="" aria-pressed="true">{ic("grid")}<span>الكل</span></button>{filters}</div>'
        '<label class="mq-area" for="mq-area"><span>الحي</span><select id="mq-area" class="mq-sel" data-mq-area><option value="">كل الأحياء</option></select></label>'
        '</div>'
        '<p class="mq-count" data-mq-count role="status" aria-live="polite"></p>'
        '<div class="mq-groups" data-yb-mosques></div>'
        '<div class="mq-empty" data-mq-empty><p>تضيف إدارة المسابقة مساجد المنطقة هنا تباعًا. '
        'إذا كان مسجد حيّك يحتضن نشاطًا لينابيع أو يرغب في الشراكة، تواصل معنا على 05305175431.</p></div>'
        '</div></section>'
        '<section class="sec dp-sec alt" id="mq-what"><div class="wrap">'
        f'<header class="sec-head rv"><div><span class="kicker">{ic("compass")}دليل الصفحة</span><h2>ماذا يوجد في المسجد؟</h2></div></header>'
        f'<ul class="mq-legend rv">{legend}</ul>'
        '<p class="dp-p rv">المواعيد نفسها (المباريات واللقاءات) تجدها في «لوحة البطولة» وفي حسابك، مع اسم المكان وزر الخريطة.</p>'
        '</div></section>'
    )
    body += f'<div id="mq-add">' + cta('هل تعرف مسجدًا يحتضن الشباب في حيّك؟',
                'اقترحه على إدارة المسابقة ليُضاف إلى القائمة، أو ليكون نقطة تسجيل ولقاء لفرق الحي.',
                btn('faq.html#q-contact', 'كيف أتواصل معكم؟', 'message') + btn('register.html', 'سجّل فريقك', 'file-text', 'btn-ghost')) + '</div>'
    page(PAGE, PAGE_LABEL[PAGE], body, 'مساجد المنطقة التي تحتضن أنشطة مشروع ينابيع، مرتبة حسب الحي، مع رابط الخريطة.',
         css=('css/comp.css', 'css/news.css'), js=('js/yb-config.js', 'js/yb-api.js', 'js/yb-public.js'))
    return PAGE
