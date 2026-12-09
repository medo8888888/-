# ينابيع — the owner's guide

For the person who runs the competition (December 2026). The technical documents are `docs/YANABEE.md` (the site)
and `docs/YANABEE_APP.md` (accounts and the backend); this one is about running it.

## Where everything lives

| What | Where |
|---|---|
| The site | https://yanabi.pages.dev (Cloudflare Pages project `yanabi`) |
| The upload | `dist/yanabee-site.zip`, built by `bash tools/yanabee/make_zip.sh dist/yanabee-site.zip` |
| Accounts and data | Supabase project `dhjmdiqausbcyhrguinl` (shared with Hour Bank; Yanabee tables start with `yb_`) |
| Phone notifications | Supabase edge function `yb-push` (version 7) |
| Sign-in emails | `supabase/templates/` (paste them in; see below) |
| Code and history | GitHub `medo8888888/-`, branch `claude/epic-davinci-tcpy41` |

The public pages: الرئيسية، المسابقة الأولى، سجّل فريقك، لوحة البطولة، الفرق السبع، حفظ فهم تطبيق، إعداد القادة،
منهجية التطبيق، التشغيل والحوكمة، تعلّم والعب، مختبر ينابيع، **الأسئلة الشائعة**، **مساجد المنطقة**، الخصوصية.
Everyone with an account gets their own dashboard in «حسابي»: the admin, officers, team leaders, members and parents.

## Before you open registration (one time)

1. **Upload the site.** Cloudflare → Workers & Pages → `yanabi` → Create deployment → upload the zip.
   Or connect the project to GitHub once (build command `bash tools/yanabee/pages_build.sh`, output `dist/cf/site`)
   and every push goes live by itself.
2. **Your admin account** is already set (one admin in the database). Keep its password long and unique.
3. **Sign-in emails.** Supabase → Authentication → Emails → Templates: paste the three files from
   `supabase/templates/` with the subjects in `supabase/templates/README.md`.
4. **A real email sender.** Supabase → Authentication → Emails → SMTP Settings (Resend or Brevo, free tiers).
   Without it Supabase sends only a few test emails an hour, so families will not get their confirmation emails.
5. **Leaked-password protection.** Supabase → Authentication → Settings → turn it on.
6. **Backups.** Supabase → Database → Backups: make sure daily backups (or point-in-time recovery) are on.
7. **Clean the test data.** The database holds one team with one member. If that was a test, reject or delete it
   in «الفرق» so the 12 places start empty.
8. **Fill in the basics from your dashboard:**
   - «الجدول»: add the venues once (pitches, halls, and the area's **mosques** with their neighbourhood, map link and
     what happens there). The mosques appear on «مساجد المنطقة».
   - «الإعلانات»: set the price of each ad place (day / hour) and how to pay, if you want paid ads.
   - «المكتبة»: the Surat as-Saff explanation and any guide for leaders.
   - «التواصل»: a first announcement («فُتح التسجيل»).
9. **Tell people.** Share the registration link `https://yanabi.pages.dev/register.html` and the FAQ
   `https://yanabi.pages.dev/faq.html` in the WhatsApp groups and at the mosques, with a deadline.

## The season, step by step (from the competition plan)

| When | What you do in «حسابي» |
|---|---|
| 1 – 14 Nov: registration | «الفرق»: review each request, mark the fee paid (10 $ a team), approve. After 12 teams new ones go to the waiting list by themselves. |
| Every week | «أدوات الإدارة» → «هذا الأسبوع»: the value of the week, tasks for the leaders. «القادة»: attendance of the leaders' weekly meeting. |
| Matches | «الجدول»: the dates (each with its venue). «النتائج»: approve the results the officers enter. «لوحة البطولة» updates itself. |
| After each stage | «أدوات الإدارة» → «الأثر» → «جولات الرأي»: open a short feedback round (for everybody, or parents, leaders or members). Read the answers there, without names. |
| Projects | «المشاريع»: review what the teams send; pick the best for the home page. |
| Judging | «التحكيم»: choose the judges, follow their marks, publish the final results when they are complete. |
| 15 – 24 Jan: finals | «أدوات الإدارة» → «المباريات»: the qualified teams; appeals («التظلمات») within 48 hours. |
| 25 – 30 Jan | «الأثر»: open the parents' survey, then copy the impact report for partners and sponsors. «تصدير»: the Excel workbook. |
| 31 Jan: the ceremony | «أدوات الإدارة» → «الختام»: honours, certificates, the ceremony show on the big screen. |

## Rules the site keeps for you

- Children's names never appear to visitors; a child's photo is shown only with the parent's photo consent.
- Parents see only their own child, and only after the team leader confirms the link.
- Feedback and survey answers reach you without names.
- Every admin action is recorded (who, what, when).
- Never put the Supabase **service_role** key in the site, a message or the repository. The site only needs the public key.

## When something goes wrong

- A family did not get the confirmation email → check step 4 (the email sender).
- A page looks old after an upload → the app updates itself on the next visit; a hard refresh also works.
- A phone gets no notifications → the person must allow notifications in «حسابي» → تخصيص, on that phone.
- Anything else → the FAQ page answers the common questions; for the rest, the contact number 05305175431.

## Ideas for next season

A public impact page (numbers only, no names), a sponsor page with fixed packages, a volunteer sign-up for referees
and photographers, and a monthly challenge between seasons so the teams stay together.
