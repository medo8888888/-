# Sign-in emails (Supabase Auth)

Arabic, right-to-left emails for Yanabee accounts (owner, Dec 2026: "do the email templates"). The Supabase project is
shared with other apps, so every template checks the account's `app` tag, set to `yanabee` at sign-up by
`site/yanabee/js/yb-api.js`: Yanabee people get the Arabic email; everyone else keeps Supabase's standard English one,
unchanged. The check is `and .Data.app (eq …)` so an account with no tag never reaches the comparison.

| Supabase template | File | Subject (paste as is) |
|---|---|---|
| Confirm signup | `confirm_signup.html` | `{{ if and .Data.app (eq .Data.app "yanabee") }}ينابيع: أكّد حسابك{{ else }}Confirm Your Signup{{ end }}` |
| Reset password | `recovery.html` | `{{ if and .Data.app (eq .Data.app "yanabee") }}ينابيع: تغيير كلمة المرور{{ else }}Reset Your Password{{ end }}` |
| Change email address | `email_change.html` | `{{ if and .Data.app (eq .Data.app "yanabee") }}ينابيع: تأكيد البريد الجديد{{ else }}Confirm Change of Email{{ end }}` |

## How to put them in

1. Supabase dashboard → project `dhjmdiqausbcyhrguinl` → **Authentication → Emails → Templates**.
2. For each row above: open the template, paste the subject, switch the body to source, paste the whole file, **Save**.
3. Send yourself a test (sign up with a new address, or «نسيت كلمة المرور» on the account page).

The site uses the first two; the third is sent only if an email address is changed.

## The sender (needed before launch)

Supabase's built-in sender is for testing: it sends only to the project's team members and a few emails an hour.
For real families, add your own sender under **Authentication → Emails → SMTP Settings** (for example Resend or
Brevo: both have a free tier). Use an address on your own domain (for example `noreply@<your-domain>`), sender name
`ينابيع`. The templates work with any sender.

Checked by `node supabase/tests/templates.test.mjs`.
