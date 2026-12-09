# Moving ينابيع to its own Supabase project in Frankfurt

Why: today ينابيع shares the Supabase project `dhjmdiqausbcyhrguinl` with Hour Bank, in Singapore. Its own project
means one app's mistake, load or bill never touches the other. And the data of Turkish families sits in the EU, closer
to them and simpler to explain under KVKK.

**When:** between two seasons. Do it after the season is archived and its Excel copy is downloaded, and before you
start the next season. Moving mid-season means moving live accounts, results and photos for no gain.

Everything the site needs is in this repository. The 33 migrations build the whole database from nothing, and the
site is told which project to use only when the zip is made. Nothing in the code changes.

## What you do (about 20 minutes)

1. **Create the project.** Go to supabase.com, then New project.
   - Organization: yours. Name: `yanabee`.
   - Region: **Central EU (Frankfurt)**.
   - Database password: a long one. Keep it in your password manager; nobody else needs it.
   - Plan: Free is enough for one season of 12 teams. Pro (25 $ a month) adds daily backups you can restore and no
     pause after a week without visits. Take Pro once registration is open.
2. **Send me the project reference.** It's the 20-letter code in the project's address, `https://<ref>.supabase.co`.
   It is not a secret. Never send the database password or a `service_role`/`sb_secret_` key.
3. **Authentication settings** (Supabase, then Authentication):
   - URL Configuration: Site URL `https://yanabi.pages.dev`. Redirect URLs: `https://yanabi.pages.dev/account.html`
     (add your own domain too once you have it).
   - Emails, then Templates: paste the three files from `supabase/templates/`, with the subjects in
     `supabase/templates/README.md`.
   - Emails, then SMTP Settings: your sender (Resend or Brevo).
   - Settings: turn on leaked-password protection.

## What I do once I have the reference

1. Apply migrations `0001` … `0033` to the new project, in order. Then run the security and performance checks
   (advisors) and fix anything they report.
2. Deploy the phone-notification function `yb-push` with its settings (`verify_jwt` off, as today) and the same
   notification keys, so phones that already allowed notifications keep working.
3. Make the zip against the new project: `YB_URL=https://<ref>.supabase.co YB_KEY=<publishable key>`. The script then
   names only the new project in the site's security policy.
4. Run the full test suite, then send you the zip to upload.

## The accounts and data

The new project starts empty. There are two ways to handle the people who already have accounts:

- **Fresh start (simplest, recommended between seasons).** Families create new accounts for the new season. The old
  project keeps the archive and «مواسمي» until you are sure, then you delete the Yanabee tables there.
  - Tell families one week ahead, in «التواصل» and the WhatsApp groups.
  - Keep the Excel copy of the old season.
- **Carry the accounts over.** Supabase can copy the sign-in accounts (with their passwords, still encrypted) and the
  Yanabee tables to the new project with its command-line tool.
  - Because the old project also holds Hour Bank's accounts, only the Yanabee people must be copied, not everyone.
  - It is a careful one-off job: plan an evening, and I prepare the exact commands for that night. Everyone signs in
    again once; passwords stay the same.

## After the move

- Upload the new zip. The app on phones updates itself on the next visit.
- Check: sign in as admin, open «حسابي», open the public pages, and send yourself a test notification.
- Two weeks later, if nothing is missing, remove the Yanabee tables from the old project.
  - Hour Bank keeps the old project to itself.
  - I write that clean-up as one migration for the old project, and show it to you before it runs.
- Update `docs/YANABEE_OWNER_GUIDE.md` ("Where everything lives") with the new project reference.
