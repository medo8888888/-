// Yanabee backend — tests for migration 0028: paid ad spots. The admin sets the prices; a grown-up asks for an ad
// (places, days, all day or a time window, every visit or once a day); the price is worked out by the server; the
// admin records the payment, and only then may approve. Applies 0001 -> 0028 in PGlite.
// Run:  node supabase/tests/ads.test.mjs
import { makeEnv, makeAsserts, readMigration } from './harness.mjs';

process.on('unhandledRejection', (e) => { console.log('  CRASH ' + ((e && e.stack) || e)); process.exit(1); });

const { ok, eq, denied, section, finish } = makeAsserts();
const E = await makeEnv();
const { U, owner, as, signUp, rpc, val } = E;
const t0 = Date.now();

await E.db.exec(`
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id), name text, owner uuid,
    created_at timestamptz default now(), metadata jsonb, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
  create schema if not exists net;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $f$ select 1::bigint $f$;
`);
const M = readMigration('0028_yb_ads.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql']) await E.db.exec(readMigration(f));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
await signUp('admin', Y('member', 'المشرف العام'));
await owner("select public.set_admin('admin@example.test')");
for (const [k, r, n] of [['pa', 'parent', 'صاحب المكتبة'], ['la', 'leader', 'قائد النور'], ['ma', 'member', 'عضو صغير'], ['pb', 'parent', 'ولي آخر']]) await signUp(k, Y(r, n));
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0028 is ASCII only');
await E.db.exec(M);
ok(true, '0028 runs twice without error (idempotent)');
const notes = async (who, kind) => (await owner('select data from public.yb_notifications where user_id = $1 and kind = $2 order by id', [U[who].id, kind])).rows.map((r) => r.data);
const err = (r) => val(r)?.error;
const none = (r) => (r.rows && !r.rows.length ? { error: 'permission denied (no rows)' } : r);
// the competition's day and hour (Asia/Riyadh)
const now = (await owner("select (now() at time zone 'Asia/Riyadh')::date::text d, extract(hour from now() at time zone 'Asia/Riyadh')::int h")).rows[0];
const day = (n) => { const d = new Date(now.d + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hh = (h) => String(h).padStart(2, '0') + ':00';

// ---------------------------------------------------------------------------
section('prices');
const setCfg = (who, p) => rpc(who, 'yb_ads_config_set', { p: JSON.stringify(p) });
eq(val(await setCfg('admin', { prices: { home: { day: 50, hour: 10 }, tournament: { day: 30, hour: 5 }, account: { day: 20, hour: 0 } }, currency: 'ريال', pay_note: 'حوّل إلى حساب الجمعية ثم أرسل الإيصال للمشرف.' }))?.ok, true, 'the admin sets the price per place (day and hour), the currency and how to pay');
denied(await setCfg('pa', { prices: {} }), 'nobody else sets the prices');
eq(err(await setCfg('admin', { prices: { home: { day: -1 } } })), 'invalid_data', 'a price below zero is refused');
const cfg = val(await rpc('pa', 'yb_ads_config', {}));
eq([Number(cfg.prices.home.day), Number(cfg.prices.home.hour), cfg.currency, /الإيصال/.test(cfg.pay_note)], [50, 10, 'ريال', true], 'a grown-up reads the prices and how to pay');
denied(await rpc('anon', 'yb_ads_config', {}), 'a visitor does not');

// ---------------------------------------------------------------------------
section('asking for an ad');
const submit = (who, p) => rpc(who, 'yb_ad_submit', { p: JSON.stringify(p) });
const base = { advertiser: 'مكتبة النور', title: 'خصم 20% على المصاحف', body: 'زورونا في شارع المدارس', link: 'https://maktaba.example.org/offer', places: ['home', 'tournament'], start_date: day(0), end_date: day(2) };
const r1 = val(await submit('pa', base));
eq([r1?.ok, r1?.ad?.status, Number(r1?.ad?.price), r1?.ad?.currency], [true, 'pending', (50 + 30) * 3, 'ريال'], 'a parent asks for an ad: all day, two places, three days = (50 + 30) x 3');
ok(/الإيصال/.test(r1?.pay_note || ''), 'and is shown how to pay');
eq((await notes('admin', 'ad_new')).map((d) => d.advertiser), ['مكتبة النور'], 'the admin is told');
const A1 = r1.ad.id;
const r2 = val(await submit('la', { ...base, advertiser: 'مطعم الحي', title: 'وجبة العائلة', places: ['home'], start_time: '18:00', end_time: '20:30', repeat_mode: 'once', start_date: day(1), end_date: day(1) }));
eq([Number(r2?.ad?.price), r2?.ad?.start_time, r2?.ad?.end_time, r2?.ad?.repeat_mode], [30, '18:00', '20:30', 'once'], 'a time window: 3 hours (rounded up) x 10 = 30 a day, once a day per visitor');
const r3 = val(await submit('pb', { ...base, places: ['home'], start_time: '08:00', end_time: '23:00', start_date: day(0), end_date: day(0) }));
eq(Number(r3?.ad?.price), 50, 'a window that would cost more than the whole day costs the whole day');
denied(await submit('ma', base), 'a child\'s account cannot ask for an ad');
denied(await submit('anon', base), 'nor can a visitor');
for (const [p, e, why] of [
  [{ ...base, start_date: day(-1) }, 'bad_date', 'a first day in the past'],
  [{ ...base, end_date: day(95) }, 'bad_date', 'more than 90 days'],
  [{ ...base, start_time: '20:00', end_time: '18:00' }, 'bad_time', 'a window that ends before it starts'],
  [{ ...base, start_time: '20:00' }, 'bad_time', 'a window with no end'],
  [{ ...base, link: 'https://chat.whatsapp.com/abc' }, 'bad_link', 'a chat-group link'],
  [{ ...base, places: ['sidebar'] }, 'invalid_data', 'an unknown place'],
  [{ ...base, places: [] }, 'invalid_data', 'no place'],
  [{ ...base, image: `${U.pb.id}/x.jpg` }, 'bad_photo', 'someone else\'s picture'],
  [{ ...base, title: 'x' }, 'invalid_data', 'a title too short']]) eq(err(await submit('pa', p)), e, `refused: ${why}`);
eq(val(await rpc('pa', 'yb_ads_mine', {})).map((a) => [a.title, a.status]), [['خصم 20% على المصاحف', 'pending']], 'the parent sees their ad, waiting for payment');
ok(!('contact' in val(await rpc('pa', 'yb_ads_mine', {}))[0]), 'without the admin-only fields');
denied(await as('pa', 'select * from public.yb_ads'), 'nobody reads the ads table directly');

// pictures
const put = (who, path) => as(who, "insert into storage.objects (bucket_id, name) values ('yanabee-ads', $1) returning name", [path]);
eq((await put('pa', `${U.pa.id}/logo.jpg`)).rows?.length, 1, 'a grown-up uploads a picture into their own folder');
denied(await put('pa', `${U.pb.id}/logo.jpg`), 'not into someone else\'s');
denied(await put('ma', `${U.ma.id}/logo.jpg`), 'a child cannot upload');
const r4 = val(await submit('pa', { ...base, title: 'عرض بصورة', image: `${U.pa.id}/logo.jpg`, places: ['tournament'] }));
eq(r4?.ad?.image, `${U.pa.id}/logo.jpg`, 'an ad with its picture');

// ---------------------------------------------------------------------------
section('payment first, then approval');
eq(err(await rpc('admin', 'yb_ad_review', { id: A1, action: 'approve' })), 'not_paid', 'the admin CANNOT approve before the payment is recorded');
denied(await rpc('pa', 'yb_ad_paid', { id: A1, paid: true, ref: 'x' }), 'the asker cannot mark it paid');
denied(await rpc('pa', 'yb_ad_review', { id: A1, action: 'approve' }), 'nor approve it');
eq(val(await rpc('admin', 'yb_ad_paid', { id: A1, paid: true, ref: 'إيصال 1043' }))?.ok, true, 'the admin records the payment with the receipt number');
eq((await notes('pa', 'ad_paid')).length, 1, 'the asker is told the payment arrived');
eq(err(await rpc('pa', 'yb_ad_cancel', { id: A1 })), 'wrong_status', 'a paid ad can no longer be taken back by the asker');
eq(val(await rpc('admin', 'yb_ads_admin', {})).find((a) => a.id === A1)?.paid_ref, 'إيصال 1043', 'the admin sees the receipt');
eq(val(await rpc('admin', 'yb_ad_paid', { id: A1, paid: false }))?.ok, true, 'a payment recorded by mistake can be taken back');
eq(err(await rpc('admin', 'yb_ad_review', { id: A1, action: 'approve' })), 'not_paid', 'and then it cannot be approved until paid again');
await rpc('admin', 'yb_ad_paid', { id: A1, paid: true, ref: 'إيصال 1043' });
const live = async (who, place) => (val(await rpc(who, 'yb_ads_live', { place })) || []).map((a) => a.title).sort();
eq(await live('anon', 'home'), [], 'paid but not approved: not shown yet');
eq(val(await rpc('admin', 'yb_ad_review', { id: A1, action: 'approve' }))?.ok, true, 'once paid the admin approves');
eq((await notes('pa', 'ad_approved')).length, 1, 'and the asker is told');
eq(await live('anon', 'home'), ['خصم 20% على المصاحف'], 'it shows on the home page today');
eq(await live('anon', 'tournament'), ['خصم 20% على المصاحف'], 'and on the tournament page (its two places)');
eq(await live('pb', 'account'), [], 'not inside the accounts (not one of its places)');
ok(!('price' in val(await rpc('anon', 'yb_ads_live', { place: 'home' }))[0]), 'visitors see the ad, not its price');

// a time window: shows only in its hours
const win = now.h === 0 ? ['00:00', '01:00'] : now.h === 23 ? ['22:00', '23:59'] : [hh(now.h - 1), hh(now.h + 1)];
const later = now.h >= 21 ? ['00:00', '00:30'] : [hh(now.h + 2), hh(now.h + 3)];
const inWin = val(await submit('admin', { ...base, advertiser: 'محل الآن', title: 'إعلان الساعة', contact: '0500000000', places: ['account'], start_date: day(0), end_date: day(0), start_time: win[0], end_time: win[1] }));
const outWin = val(await submit('admin', { ...base, advertiser: 'محل لاحقًا', title: 'إعلان خارج الوقت', places: ['account'], start_date: day(0), end_date: day(0), start_time: later[0], end_time: later[1] }));
eq(val(await rpc('admin', 'yb_ads_admin', {})).find((a) => a.id === inWin?.ad?.id)?.contact, '0500000000', 'the admin enters an ad for a business without an account, with its contact');
for (const x of [inWin.ad.id, outWin.ad.id]) { await rpc('admin', 'yb_ad_paid', { id: x, paid: true, ref: 'نقدًا' }); await rpc('admin', 'yb_ad_review', { id: x, action: 'approve' }); }
eq(await live('pb', 'account'), ['إعلان الساعة'], 'inside the accounts: only the ad whose hour is now');
eq(await live('anon', 'account'), [], 'the accounts place is not for visitors');
eq(val(await rpc('pb', 'yb_ads_mine', {})).length, 1, 'one person does not see another\'s ads');

// future days, rejection, stopping
const fut = val(await submit('pa', { ...base, title: 'إعلان الأسبوع القادم', places: ['home'], start_date: day(7), end_date: day(8) }));
await rpc('admin', 'yb_ad_paid', { id: fut.ad.id, paid: true, ref: '1' }); await rpc('admin', 'yb_ad_review', { id: fut.ad.id, action: 'approve' });
ok(!(await live('anon', 'home')).includes('إعلان الأسبوع القادم'), 'an approved ad does not show before its first day');
eq(err(await rpc('admin', 'yb_ad_review', { id: r2.ad.id, action: 'reject' })), 'reason_required', 'rejecting needs a reason');
eq(val(await rpc('admin', 'yb_ad_review', { id: r2.ad.id, action: 'reject', note: 'لا يناسب جمهور المسابقة' }))?.ok, true, 'the admin rejects with a reason');
eq((await notes('la', 'ad_rejected')).map((d) => d.note), ['لا يناسب جمهور المسابقة'], 'the asker is told why');
eq(val(await rpc('admin', 'yb_ad_review', { id: A1, action: 'stop', note: 'طلب المعلن' }))?.ok, true, 'the admin stops a live ad');
ok(!(await live('anon', 'home')).includes('خصم 20% على المصاحف'), 'a stopped ad no longer shows');
eq(val(await rpc('pb', 'yb_ad_cancel', { id: r3.ad.id }))?.ok, true, 'the asker takes back an ad that is not paid yet');

// the picture of a live ad
await rpc('admin', 'yb_ad_paid', { id: r4.ad.id, paid: true, ref: '2' });
eq((await as('anon', "select name from storage.objects where bucket_id = 'yanabee-ads'")).rows?.length ?? 0, 0, 'before approval a visitor cannot read the picture');
denied(none(await as('pa', "delete from storage.objects where bucket_id = 'yanabee-ads' returning name")), 'the picture of a paid ad cannot be deleted by its owner');
await rpc('admin', 'yb_ad_review', { id: r4.ad.id, action: 'approve' });
eq((await as('anon', "select name from storage.objects where bucket_id = 'yanabee-ads'")).rows?.map((r) => r.name), [`${U.pa.id}/logo.jpg`], 'once approved a visitor can read it (for the ad on the page)');
eq((await as('pb', "select name from storage.objects where bucket_id = 'yanabee-ads'")).rows?.length, 1, 'and so can a signed-in person');

// limits
for (let i = 0; i < 5; i++) await submit('pb', { ...base, title: 'طلب ' + i });
eq(err(await submit('pb', { ...base, title: 'طلب زائد' })), 'too_many_requests', 'at most 5 ads waiting at once per person');

// ---------------------------------------------------------------------------
section('grants');
for (const fn of ['yb_ads_setting', 'yb_ads_tz', 'yb_ad_price', 'yb_ad_json']) {
  const r = await owner(`select bool_or(has_function_privilege('anon', p.oid, 'execute')) a, bool_or(has_function_privilege('authenticated', p.oid, 'execute')) b
                         from pg_proc p where p.proname = $1`, [fn]);
  eq([r.rows[0].a, r.rows[0].b], [false, false], `${fn}: an inside helper, nobody calls it`);
}
for (const fn of ['yb_ads_config_set', 'yb_ad_submit', 'yb_ads_admin', 'yb_ad_paid', 'yb_ad_review', 'yb_ads_mine']) {
  const r = await owner("select bool_or(has_function_privilege('anon', p.oid, 'execute')) a from pg_proc p where p.proname = $1", [fn]);
  eq(r.rows[0].a, false, `${fn}: not for visitors`);
}
eq((await owner("select public from storage.buckets where id = 'yanabee-ads'")).rows[0]?.public, false, 'the ads bucket is private');

finish(t0, 60);
