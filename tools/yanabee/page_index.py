"""Home (the landing page): simple, in plain words, and it shows everything Yanabee does.

The owner asked for a landing page that explains the project in its own words rather than pasting the book.
So every block below is written here (Arabic, plain) from a reading of the two documents; no new facts, numbers
or names are introduced. The document's own wording stays one tap away: the team cards open a sheet with the
document's text, the detail pages carry it verbatim, and the last block of this page folds the vision, mission,
goal, growth phases and impact index exactly as written (so nothing in the document is lost).
"""
import art
import wow_gallery
from core import PLATFORM as P, ad_strip, side_ad, btn, cta, ic, logo, library_strip, news_strip, page, projects_strip, strip_colon, t
from docpage import STATUS


def _title_html():
    h = t(P.meta['title'])  # 'مشروع «ينابيع»'
    return h.replace('«ينابيع»', '<span class="brand-word">«ينابيع»</span>')


def hero():
    slides = ''.join(
        f'<div class="hp-slide" style="--k:{k}">{art.photo(name, eager=(k == 0))}</div>'
        for k, name in enumerate(('hero-home', 'team-t7', 'team-t4', 'team-t3', 'team-t5')))
    doors = (
        ('user', 'أنا طالب أو شاب', 'العب وتعرّف على الفرق السبع', 'learn.html'),
        ('flag', 'أريد قيادة فريق', 'جرّب تأسيس فريق وإنجاز تحدٍّ', 'lab.html'),
        ('home', 'ولي أمر أو مدرسة', 'الأمان وحماية الأطفال والشراكة', 'operations.html#s7'),
        ('handshake', 'شريك أو داعم', 'كيف يُموَّل المشروع وأين يصل', 'operations.html#s6'),
    )
    doors_html = ''.join(
        f'<a class="hp-door" href="{href}"><span class="hp-ic">{ic(icn)}</span><span class="hp-door-t"><b>{t(h)}</b><small>{t(d)}</small></span>{ic("arrow-left")}</a>'
        for icn, h, d, href in doors)
    sub = P.meta['subtitle'].strip('()')
    return f'''
<section class="hero hero-home hero-photo">
  <div class="hp-slides" aria-hidden="true">{slides}</div>
  <div class="hp-scrim" aria-hidden="true"></div>
  <div class="wrap hp-inner">
    <div class="hero-copy hp-copy">
      <span class="eyebrow rv">{logo(22, 'hpe', 'eb-logo')}{t(sub)}</span>
      <h1 class="rv">{_title_html()}</h1>
      <p class="hero-sub rv">نحوّل وقت الأطفال والشباب من العزلة أمام الشاشات إلى عمل جماعي ينفع الناس.</p>
      <div class="btns rv">
        {btn('#how', 'كيف يعمل؟', 'route')}
        {btn('#competition', 'المسابقة الأولى', 'trophy', 'btn-ghost')}
      </div>
    </div>
  </div>
  <nav class="hp-join" aria-labelledby="hp-join-h">
    <p class="hp-join-h" id="hp-join-h">ادخل من بابك</p>
    <div class="hp-doors">{doors_html}</div>
  </nav>
</section>'''


def facts():
    """Six short facts under the hero, without crowding: six icons with short names, and one sentence at a time (the one
    chosen). Radio buttons and CSS only, so it works without JavaScript and with the arrow keys."""
    items = (
        ('users', 'فرق صغيرة', 'من 5 إلى 7 أعضاء شاملًا القائد'),
        ('flag', 'تحدٍّ كل أسبوع', 'مهمة ميدانية تخدم جمعية أو حيّاً'),
        ('compass', 'سبعة مجالات', 'من القرآن والكشافة إلى التقنية والبيئة'),
        ('user-check', 'قادة من الأقران', 'طلاب مدرَّبون يقودون من هم أصغر منهم'),
        ('trophy', 'منافسة شريفة', 'نقاط ودوري بين الفرق، فيتعلّم الجميع التعاون'),
        ('shield', 'للجميع وبأمان', 'مسارات لذوي الإعاقة وحماية لبيانات الأطفال'),
    )
    out = ''.join(
        f'<input type="radio" name="hp-fact" id="hpf{k}" aria-describedby="hpf{k}-d"{" checked" if k == 1 else ""}>'
        f'<label for="hpf{k}"><i>{ic(icn)}</i><b>{t(h)}</b></label><p id="hpf{k}-d">{t(d)}</p>'
        for k, (icn, h, d) in enumerate(items, 1))
    return f'''
<section class="hp-facts">
  <div class="wrap"><div class="hpf" role="radiogroup" aria-label="ينابيع في ست نقاط">{out}</div></div>
</section>'''


def comp_band():
    """The first competition (competition.txt), in plain words: live status, the key numbers, register and rules."""
    facts = (('12', 'فريقًا مستهدفًا'), ('5 إلى 7', 'أعضاء في الفريق'), ('60 إلى 84', 'مشاركًا متوقعًا'),
             ('10 $', 'رسوم الفريق'), ('15 نوفمبر', 'الانطلاق'), ('31 يناير', 'حفل التكريم'))
    facts_html = ''.join(f'<li><b>{t(a)}</b><span>{t(b)}</span></li>' for a, b in facts)
    split = (('الحفظ', 10), ('الفهم', 15), ('التطبيق', 45), ('كرة القدم', 20), ('الشطرنج', 10))
    split_html = ''.join(f'<li style="--w:{v}%;--k:{i}"><b>{v}</b><span>{t(n)}</span></li>' for i, (n, v) in enumerate(split))
    return f'''
<section class="sec cband" id="competition" aria-labelledby="cband-h">
  <div class="wrap">
    <div class="cb-card rv">
      <div class="cb-copy">
        <h2 id="cband-h">المسابقة الأولى: سورة الصف</h2>
        <p>تحفظ الفرق سورة الصف وتفهمها، ثم تحوّل معانيها إلى أعمال في البيت والمدرسة والحي، ومعها دوري لكرة القدم وبطولة شطرنج.</p>
        <ol class="cb-split" aria-label="توزيع النقاط من 100">{split_html}</ol>
        <div class="btns">
          {btn('register.html', 'سجّل فريقك', 'file-text')}
          {btn('competition.html', 'اللوائح والمحاور والجوائز', 'trophy', 'btn-ghost')}
          <button type="button" class="btn btn-ghost" data-pwa-install hidden>{ic('download')}<span>ثبّت التطبيق</span></button>
        </div>
      </div>
      <div class="cb-side">
        {STATUS}
        <ul class="cb-facts">{facts_html}</ul>
      </div>
    </div>
  </div>
</section>'''


def programmes():
    """The two programmes after the first competition, for the young people themselves (strong.txt, leaders.txt)."""
    cards = (
        ('strong', 'strong.html', 'team-t3', '50% 46%', 'للشباب من 17 إلى 22 عامًا · 12 أسبوعًا', 'المؤمن القوي',
         'رياضة، وفكر، ومهارة، وعطاء. لقاءان في الأسبوع مع موجّه يرافقك، ومشروع تطوعي تصممه مع فريقك وتنفذه.',
         ('التأسيس', 'التمكين', 'الإنتاج والتتويج'), 'ابدأ رحلتك', 'route'),
        ('leaders', 'leaders.html', 'hero-operations', '50% 40%', 'لقادة الفرق والمتميزين · 16 أسبوعًا', 'إعداد القادة',
         'بعد المسابقة تبدأ المسؤولية: تدرّب، ثم قُد نشاطًا حقيقيًا، ثم استلم فريقًا في المبادرات القادمة.',
         ('اكتشف ذاتك', 'أصّل سلوكك', 'اندمج في مجتمعك', 'قُد في الميدان'), 'شاهد المسار', 'flag'))
    out = ''
    for key, href, ph, pos, who, title, text, steps, label, icon in cards:
        st = ''.join(f'<li>{t(x)}</li>' for x in steps)
        out += (f'<article class="hprog rv"><div class="hprog-ph" aria-hidden="true">{art.photo(ph, pos=pos)}</div><div class="hprog-b">'
                f'<p class="hprog-who">{t(who)}</p><h3>{t(title)}</h3><p>{t(text)}</p><ol class="hprog-steps" aria-label="مراحل البرنامج">{st}</ol>'
                f'<p class="hprog-st" data-prog-status="{key}" hidden></p><div class="btns">{btn(href, label, icon)}</div></div></article>')
    return f'''
<section class="sec" id="programmes" aria-labelledby="hprog-h">
  <div class="wrap">
    <header class="sec-head rv"><div><h2 id="hprog-h">وماذا بعد المسابقة؟</h2><p>برنامجان يكمل بهما الشباب الطريق: واحد يبني القوة، وآخر يصنع القادة.</p></div></header>
    <div class="hprogs">{out}</div>
  </div>
</section>'''


def _head(title, sub=''):
    s = f'<p class="sec-sub">{t(sub)}</p>' if sub else ''
    return f'<header class="sec-head rv"><div><h2>{t(title)}</h2>{s}</div></header>'


def _more(mid, title, sub, inner):
    """One folded row of «لمن يريد التفاصيل»; a link to #mid opens it (js/journey.js)."""
    return (f'<details class="doc" id="{mid}"><summary><span><b>{t(title)}</b><small>{t(sub)}</small></span>'
            f'<span class="doc-chev">{ic("chevron-down")}</span></summary><div class="more-body">{inner}</div></details>')


def how():
    steps = (
        ('users', 'سجّل فريقك', 'من 5 إلى 7 أعضاء شاملًا القائد يختارون مجالهم من المجالات السبعة ويسجّلون فريقهم في تطبيق «ينابيع».'),
        ('flag', 'تحدٍّ جديد كل أسبوع', 'يصل الفريق تحدٍّ ميداني عبر التطبيق، وكثير منها يلبّي حاجة حقيقية عند جمعية أو مدرسة أو حي.'),
        ('hand-heart', 'نفّذوه في الميدان', 'يعمل الفريق معاً على الأرض، ويرافقه قائد شاب من الأقران يوجّهه تحت إشراف موجّه إقليمي.'),
        ('trophy', 'نقاط وتقدّم', 'يرصد التطبيق النقاط تلقائياً، فتكون المنافسة عادلة، ويظهر القادة الموهوبون ليتأهلوا لقيادة مبادرات أكبر.'),
    )
    cards = ''.join(f'<li class="how-step rv"><span class="how-n" aria-hidden="true">{i}</span><h3>{t(h)}</h3><p>{t(p)}</p></li>'
                    for i, (_, h, p) in enumerate(steps, 1))
    return f'''
<section class="sec how" id="how">
  <div class="wrap">
    {_head('من التسجيل إلى الأثر، في أربع خطوات')}
    <ol class="how-grid" data-stagger>{cards}</ol>
  </div>
</section>'''


def teams():
    s2 = P['s2']
    return f'''
<section class="sec band teams-home" id="teams">
  <div class="wrap">
    {_head('سبعة مجالات، وفريق لكل اهتمام', 'اسحب البطاقات يميناً ويساراً، واضغط على أي فريق لترى ما يفعله وأثره عليك وعلى أسرتك وعلى مجتمعك.')}
    {wow_gallery.gallery()}
    <noscript><p class="sec-sub">{t(s2.paras[0])}</p></noscript>
  </div>
</section>'''


def behind():
    cards = (
        ('landmark', 'قيادة وطنية، وتنفيذ محلي',
         'مجلس أعلى يضع السياسات ويفتح الطريق بين المدارس ومراكز الشباب والمساجد والجمعيات. أما العمل فيجري في كل منطقة وبأيدي أهلها.', 'sky'),
        ('users', 'قادة من الأقران',
         'يُدرَّب طلاب الجامعة والثانوية ليقودوا من هم أصغر منهم، ومن يتميّز منهم يدخل برنامجاً لإعداد القادة بمنح تدريبية ورعاية خاصة.', 't1'),
        ('coins', 'تمويل مدروس',
         'نحو 60% من إعادة توجيه ميزانيات أنشطة قائمة في الوزارات، و30% من شراكات الشركات، و10% من المساهمات الأهلية. والمصروفات الميدانية لا تُسوّى إلا بإثبات إنجاز التحدي.', 'sun'),
        ('shield', 'للجميع وبأمان',
         'مسارات لذوي الإعاقة، ووصول إلى القرى والمناطق النائية، ودعم نفسي وتربوي لمن يعاني العزلة. وفي المقابل حماية صارمة لبيانات الأطفال وصورهم، وتأمين صحي، ولا مكان لأي نشاط حزبي.', 't5'),
        ('handshake', 'يكمّل ولا يزاحم',
         'يتعاون مع مراكز الشباب والأندية والجمعيات والكشافة بدل أن ينافسها، فتزداد حركتها ويستفيد الجميع.', 't7'),
        ('megaphone', 'يصل إلى الجميع',
         'حملة «فريقك سر قوتك» في المدارس والجامعات، ورسائل طمأنة لأولياء الأمور، وتغطية إعلامية تُبرز كيف يتغيّر سلوك الشباب.', 't3'),
    )
    items = ''.join(
        f'<li class="pl-card rv" style="--sc:var(--{c})"><span class="pl-ic">{ic(icn)}</span><h3>{t(h)}</h3><p>{t(p)}</p></li>'
        for icn, h, p, c in cards)
    return _more('behind', 'ما الذي يقف وراء الفرق؟', 'القيادة، والقادة، والتمويل، والأمان', f'''
    <ul class="pl-grid" data-stagger>{items}</ul>
    <p class="more-link rv"><a href="operations.html">{ic('arrow-left')}<span>التفاصيل: التشغيل والحوكمة والتمويل والمخاطر</span></a></p>
''')


def road():
    phases = (
        ('السنة الأولى', 'نبني المنصة الرقمية', 'نبدأ مع 30% من استيعاب المراكز والمدارس، ونطلق رخصة المشرف وقائد الفريق.', ''),
        ('السنة الثانية', 'نتوسّع في المحافظات', 'تنتشر المسابقات، ونؤهّل 1,000 قائد موهوب، وننفّذ 100 مبادرة مجتمعية وبيئية.',
         '<div class="road-nums"><span><b data-to="1000">1,000</b> قائد موهوب</span><span><b data-to="100">100</b> مبادرة</span></div>'),
        ('من السنة الثالثة', 'نثبّت التجربة', 'تدخل المناهج إلى الجامعات، ويصبح الخريجون وقادة الفرق موجّهين وقادة إقليميين، ويتحول «وسام ينابيع الوطن» إلى برنامج سنوي ثابت.', ''),
    )
    items = ''.join(
        f'<li class="road-step rv" style="--i:{i}"><span class="road-dot" aria-hidden="true"><i></i></span>'
        f'<small>{t(when)}</small><h3>{t(h)}</h3><p>{t(p)}</p>{extra}</li>'
        for i, (when, h, p, extra) in enumerate(phases, 1))
    return _more('road', 'ثلاث مراحل نحو برنامج وطني دائم', 'من السنة الأولى إلى الثالثة، وكيف نقيس الأثر', f'''
    <ol class="road-grid" data-stagger>{items}</ol>
    <div class="measure rv">
      <span class="measure-ic">{ic('gauge')}</span>
      <p><b>كيف نعرف أن الأثر حقيقي؟</b> نعدّ الفرق المسجّلة والقادة المؤهَّلين وساعات التطوع والمشاريع المنجزة،
      ونسأل ولي الأمر والمعلم والمشرف عن الانضباط والتعاون وروح المبادرة وانخفاض ساعات استخدام الهاتف.</p>
    </div>
''')


def quran():
    pillars = (
        ('book-open', 'حفظ', 'جلسة يومية قصيرة: من آية إلى ثلاث آيات، بلا استعجال. ومن يحفظ أسرع يساعد زميله الأبطأ داخل الفريق.', 't1'),
        ('lightbulb', 'فهم', 'تلاوة وتجويد وتفسير، ثم يستخرج الفريق من الآيات القيم والأحكام التي يمكن أن تُطبَّق في الحياة.', 'sky'),
        ('hand-heart', 'تطبيق', 'مهمة سلوكية كل أسبوع، ومبادرات صغيرة تخدم الحي والمدرسة والبيت، ويُحاسَب الفريق على ما فعله لا على ما حفظه فقط.', 't5'),
    )
    feats = (
        ('users', 'فريق قرآني من 6 إلى 10', 'قائد، ومسؤول جودة وسلوك، ومسؤول إعلامي. والقيادة تتداور كل شهر ليجرّبها الجميع.', 't1'),
        ('heart', 'الرفيق القرآني', 'الطالب المتميّز يرافق زميلاً أقل منه في الحفظ والمراجعة، فيتعلّم الفريق معنى التكافل.', 't7'),
        ('trophy', 'دوري القيم', 'منافسة شريفة كل أسبوع بين الفرق على نقاط الحفظ والتفسير والمبادرات والتزام الفريق.', 'sun'),
        ('handshake', 'مبادرات في المجتمع', 'خدمة الجيران، والتكافل، ورحلات مفتوحة تجمع الحلقات في «جيش خيري واحد».', 't5'),
        ('smartphone', 'تطبيق للمبادرة', 'تسميع ذاتي مع ملخص لكل مقطع، وتذكير بمهمة الأسبوع، وتقارير سريعة لأولياء الأمور، ومعرض رقمي للسور.', 'sky'),
        ('award', 'تكريم وجوائز', 'درع الفريق المثالي ووسام الرفيق التكافلي، وفي نهاية العام رحلة وتمويل لأفضل مبادرة وشهادة «قائد مجتمعي معتمد».', 't3'),
        ('gauge', 'قياس الأثر', 'تسعة مؤشرات تتابع الحفظ والتطبيق وتواصل الأسرة والمبادرات، وتقيس أثر المبادرة على الطالب والأسرة والمجتمع.', 't2'),
        ('coins', 'تمويل مستدام', 'اشتراك رمزي يُعفى منه غير القادر، وشراكات مع أهل الحي والمؤسسات، ودعم حكومي لما يخدم المجتمع.', 't4'),
    )
    pill = ''.join(
        f'<li class="qp-card rv" style="--sc:var(--{c})"><span class="qp-ic">{ic(icn)}</span><h3>{t(h)}</h3><p>{t(b)}</p></li>'
        for icn, h, b, c in pillars)
    grid = ''.join(
        f'<li class="pl-card rv" style="--sc:var(--{c})"><span class="pl-ic">{ic(icn)}</span><h3>{t(h)}</h3><p>{t(b)}</p></li>'
        for icn, h, b, c in feats)
    nums = ''.join(f'<li><b>{n}</b><span>{t(l)}</span></li>' for n, l in (
        ('1–3', 'آيات كل يوم'), ('6–10', 'طلاب في الفريق'), ('11', 'محوراً في الخطة'), ('9', 'مؤشرات للأداء')))
    rest = (f'<ul class="pl-grid">{grid}</ul><ul class="q-nums" aria-label="المبادرة بالأرقام">{nums}</ul>'
            f'<p class="more-link"><a href="quran.html">{ic("arrow-left")}<span>كل المحاور الأحد عشر: الأهداف والفريق والتطبيق والتكريم والتمويل وقياس الأثر</span></a></p>')
    return f'''
<section class="sec quran-home" id="quran">
  <div class="wrap">
    <div class="q-card rv">
      <div class="q-bg" aria-hidden="true">{art.photo('hero-quran')}</div>
      <div class="q-copy">
        <span class="kicker">{ic('book-open')}مبادرة داخل ينابيع</span>
        <h2>«حفظ، فهم، تطبيق»</h2>
        <p>مبادرة خاصة بفرق القرآن الكريم: يحفظ الفريق، ثم يفهم المعنى، ثم يحوّل ما تعلّمه إلى سلوك يراه الناس في الشارع والمدرسة والبيت.</p>
        <div class="btns">{btn('quran.html', 'اكتشف المبادرة', 'arrow-left', 'btn-primary btn-emerald')}</div>
      </div>
      <div class="q-words" aria-hidden="true"><b>حفظ</b><b>فهم</b><b>تطبيق</b></div>
    </div>
    <ul class="qp-grid" data-stagger>{pill}</ul>
    {_more('quran-more', 'ماذا في المبادرة؟', 'الفريق القرآني، والرفيق، ودوري القيم، والتكريم، وقياس الأثر', rest)}
    <p class="more-link rv"><a href="method.html">{ic('arrow-left')}<span>منهجية ربط القرآن بالسلوك</span></a></p>
  </div>
</section>'''


def try_it():
    return f'''
<section class="sec try" id="try">
  <div class="wrap">
    {_head('افهمه باللعب')}
    <div class="try-grid" data-stagger>
      <a class="try-card rv" href="learn.html" style="--sc:var(--sun)"><span class="try-ic">{ic('trophy')}</span><h3>تعلّم والعب</h3>
        <p>اختبارات وألعاب ذاكرة وبطاقات تعرّفك على الفرق والمحاور، وجواز تجمع فيه الينابيع السبعة.</p><span class="try-go">ابدأ{ic('arrow-left')}</span></a>
      <a class="try-card rv" href="lab.html" style="--sc:var(--sky)"><span class="try-ic">{ic('compass')}</span><h3>مختبر ينابيع</h3>
        <p>نموذج تجريبي: أسّس فريقاً وأنجز تحديات أسبوعية، أو أدِر موسماً كاملاً كمشرف إقليمي.</p><span class="try-go">ادخل المختبر{ic('arrow-left')}</span></a>
      <button type="button" class="try-card rv" data-open-chat style="--sc:var(--accent)"><span class="try-ic">{ic('message')}</span><h3>اسأل المساعد</h3>
        <p>اسأل عن أي تفصيل، وسيجيبك مما ورد في وثائق المشروع.</p><span class="try-go">اسأل{ic('arrow-left')}</span></button>
    </div>
  </div>
</section>'''


def document():
    """The document's own wording, folded: the vision/mission/goal and the growth phases and impact index, verbatim."""
    s1, s5, s9 = P['s1'], P['s5'], P['s9']
    v, m, g = s1['vision'], s1['mission'], s1['goal']
    goals = ''.join(f'<li>{t(it.text)}</li>' for it in g.items)
    ph, im = s9['phases'], s9['impact']
    phases = ''.join(f'<li>{t(it.text)}</li>' for it in ph.items)
    impact = ''.join(f'<li>{t(it.text)}</li>' for it in im.items)
    sub = P.meta['subtitle'].strip('()')
    return f'''
    <details class="doc" id="doc">
      <summary><span class="doc-ic">{ic('file-text')}</span><span><b>من الوثيقة كما كُتبت</b><small>{t(P.meta['title'])} — {t(sub)}</small></span><span class="doc-chev">{ic('chevron-down')}</span></summary>
      <div class="doc-body">
        <h3 id="s1">{t(s1.title)}</h3>
        <h4 id="vision">{t(v.title)}</h4><p>{t(v.paras[0])}</p>
        <h4 id="mission">{t(m.title)}</h4><p>{t(m.paras[0])}</p>
        <h4 id="goal">{t(g.title)}</h4><ul>{goals}</ul>
        <h3>{t(s5.title)}</h3><p>{t(s5.paras[0])}</p>
        <h3 id="s9">{t(s9.title)}</h3>
        <h4 id="phases">{t(strip_colon(ph.title))}</h4><ul>{phases}</ul>
        <h4 id="impact">{t(strip_colon(im.title))}</h4><ul>{impact}</ul>
      </div>
    </details>
<script>(function(){{var d=document.getElementById('doc');function o(){{var h=location.hash.slice(1);if(h&&d&&!d.open){{var t=document.getElementById(h);if(t&&d.contains(t)){{d.open=true;t.scrollIntoView()}}}}}}o();addEventListener('hashchange',o)}})();</script>'''


def details():
    """The last stop, for whoever wants to know more: three folded papers."""
    return f'''
<section class="sec more-sec" id="more">
  <div class="wrap">
    {_head('لمن يريد التفاصيل', 'لأولياء الأمور والشركاء والمدارس. افتح ما يهمّك.')}
    <div class="mores">{behind()}{road()}{document()}</div>
  </div>
</section>'''


# Opening scene (once per browser session, home page only; see js/intro.js, css/intro.css).
# `?intro` in the URL replays it (and is the only way to see it under browser automation, so the test suites
# that drive the home page are not held up by it). It is skipped when you arrive from another page of the site.
INTRO_HEAD = ("<script>(function(){try{var d=document.documentElement,q=location.search.indexOf('intro')>-1,"
              "s=!q&&location.origin!=='null'&&document.referrer.indexOf(location.origin+'/')===0;"
              "if(s){sessionStorage.setItem('yb-intro','1')}else if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&(q||(!navigator.webdriver&&!sessionStorage.getItem('yb-intro')&&!location.hash))){"
              "d.classList.add('intro-on');setTimeout(function(){d.classList.remove('intro-on')},2600)}}catch(e){}})();</script>")
INTRO = f'''<div class="intro" id="intro" aria-hidden="true"><canvas class="intro-canvas"></canvas>
  <div class="intro-mark">{logo(84, 'intro', 'intro-logo')}</div><div class="intro-word">ينابيع</div></div>
'''


def build():
    body = (INTRO + hero() + facts() + news_strip() + how() + teams() + comp_band() + programmes() + ad_strip('home') + projects_strip() + library_strip()
            + quran() + try_it() + details() + side_ad()
            + cta(t(P.meta['title']), 'اسأل المساعد عن أي تفصيل، أو ابحث في الفرق والمحاور والمؤشرات.',
                  f'<button type="button" class="btn btn-primary" data-open-chat>{ic("sparkles")}<span>اسأل مساعد ينابيع</span></button>'
                  f'<button type="button" class="btn btn-ghost" data-open-search>{ic("search")}<span>ابحث في الموقع</span></button>'
                  f'<a class="btn btn-ghost" href="faq.html">{ic("message")}<span>الأسئلة الشائعة</span></a>'))
    desc = 'منصة وطنية تجمع الأطفال والشباب في فرق صغيرة تتنافس في تحديات ميدانية تخدم المجتمع، في سبعة مجالات وتحت مظلة وطنية واحدة.'
    page('index.html', 'مشروع «ينابيع»', body, desc,
         css=('css/home.css', 'css/landing.css', 'css/gallery.css', 'css/intro.css', 'css/news.css'),
         js=('js/gallery.js', 'js/intro.js', 'js/comp.js', 'js/journey.js', 'js/yb-config.js', 'js/yb-api.js', 'js/yb-news.js', 'js/yb-projects.js', 'js/yb-public.js'),
         head=INTRO_HEAD)
    return 'index.html'
