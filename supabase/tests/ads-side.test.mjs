// Yanabee backend — tests for migration 0030: the side ad spot and video ads. Applies 0001 -> 0030 in PGlite.
// Run:  node supabase/tests/ads-side.test.mjs
import { makeEnv, makeAsserts, readMigration } from './harness.mjs';

process.on('unhandledRejection', (e) => { console.log('  CRASH ' + ((e && e.stack) || e)); process.exit(1); });

const { ok, eq, denied, section, finish } = makeAsserts();
const E = await makeEnv();
const { U, owner, as, signUp, rpc, val } = E;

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
const M = readMigration('0030_yb_ads_side_video.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql', '0028_yb_ads.sql', '0029_yb_prefs_more.sql']) await E.db.exec(readMigration(f));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
await signUp('admin', Y('member', 'المشرف العام'));
await owner("select public.set_admin('admin@example.test')");
for (const [k, r, n] of [['pa', 'parent', 'صاحب المحل'], ['pb', 'parent', 'ولي آخر'], ['ma', 'member', 'عضو صغير']]) await signUp(k, Y(r, n));
// an ad asked for before 0030 keeps working
const now = (await owner("select (now() at time zone 'Asia/Riyadh')::date::text d")).rows[0];
const day = (n) => { const d = new Date(now.d + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const submit = (who, p) => rpc(who, 'yb_ad_submit', { p: JSON.stringify(p) });
const base = { advertiser: 'مكتبة النور', title: 'خصم على المصاحف', places: ['home'], start_date: day(0), end_date: day(1) };
const old = val(await submit('pa', base));
eq(old?.ok, true, 'an ad asked for before 0030');
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0030 is ASCII only');
await E.db.exec(M);
ok(true, '0030 runs twice without error (idempotent)');
const err = (r) => val(r)?.error;

section('the side spot has its own price');
eq(val(await rpc('admin', 'yb_ads_config_set', { p: JSON.stringify({ prices: { home: { day: 50, hour: 10 }, tournament: { day: 30 }, account: { day: 20 }, side: { day: 15, hour: 3 } }, currency: 'ريال', pay_note: 'حوّل ثم أرسل الإيصال.' }) }))?.ok, true, 'the admin sets a price for the side spot');
const cfg = val(await rpc('pa', 'yb_ads_config', {}));
eq([Number(cfg.prices.side.day), Number(cfg.prices.side.hour)], [15, 3], 'and a grown-up reads it');
const s1 = val(await submit('pa', { ...base, title: 'في الجانب', places: ['side'], start_date: day(0), end_date: day(2) }));
eq([s1?.ok, Number(s1?.ad?.price), JSON.stringify(s1?.ad?.places)], [true, 45, '["side"]'], 'an ad on the side spot: 15 x 3 days');
const s4 = val(await submit('pa', { ...base, title: 'في كل مكان', places: ['home', 'tournament', 'account', 'side'], start_date: day(0), end_date: day(0) }));
eq(Number(s4?.ad?.price), 50 + 30 + 20 + 15, 'all four places together');
eq(err(await submit('pa', { ...base, places: ['popup'] })), 'invalid_data', 'an unknown place is still refused');

section('a short video');
const put = (who, path, meta) => as(who, "insert into storage.objects (bucket_id, name, metadata) values ('yanabee-ads', $1, $2::jsonb) returning name", [path, meta ? JSON.stringify(meta) : null]);
eq((await put('pa', `${U.pa.id}/clip.mp4`, { mimetype: 'video/mp4', size: 4000000 })).rows?.length, 1, 'a grown-up uploads a short video into their folder');
denied(await put('ma', `${U.ma.id}/clip.mp4`, { mimetype: 'video/mp4', size: 1000 }), 'a child cannot upload');
await put('pa', `${U.pa.id}/poster.jpg`, { mimetype: 'image/jpeg', size: 90000 });
const v1 = val(await submit('pa', { ...base, title: 'إعلان بفيديو', places: ['side'], video: `${U.pa.id}/clip.mp4`, image: `${U.pa.id}/poster.jpg` }));
eq([v1?.ok, v1?.ad?.video, v1?.ad?.image], [true, `${U.pa.id}/clip.mp4`, `${U.pa.id}/poster.jpg`], 'an ad with a video and a still picture');
await put('pa', `${U.pa.id}/big.mp4`, { mimetype: 'video/mp4', size: 20000000 });
eq(err(await submit('pa', { ...base, video: `${U.pa.id}/big.mp4` })), 'bad_video', 'a video over 15 MB is refused');
await put('pa', `${U.pa.id}/big.jpg`, { mimetype: 'image/jpeg', size: 3000000 });
eq(err(await submit('pa', { ...base, image: `${U.pa.id}/big.jpg` })), 'bad_photo', 'a picture over 2 MB is refused');
eq(err(await submit('pa', { ...base, video: `${U.pa.id}/poster.jpg` })), 'bad_video', 'a picture given as the video is refused');
eq(err(await submit('pa', { ...base, image: `${U.pa.id}/clip.mp4` })), 'bad_photo', 'a video given as the picture is refused');
await put('pb', `${U.pb.id}/their.mp4`, { mimetype: 'video/mp4', size: 1000 });
eq(err(await submit('pa', { ...base, video: `${U.pb.id}/their.mp4` })), 'bad_video', 'someone else\'s video is refused');
eq(err(await submit('pa', { ...base, video: `${U.pa.id}/missing.mp4` })), 'bad_video', 'a video that was never uploaded is refused');
{ const bk = (await owner("select allowed_mime_types::text m, file_size_limit::bigint l from storage.buckets where id = 'yanabee-ads'")).rows[0];
  ok(/video\/mp4/.test(bk.m) && /video\/webm/.test(bk.m) && /image\/jpeg/.test(bk.m) && Number(bk.l) === 15728640, 'the ad bucket takes mp4 and webm videos up to 15 MB, and still pictures'); }

section('payment first, then the video shows');
const V = v1.ad.id;
eq(err(await rpc('admin', 'yb_ad_review', { id: V, action: 'approve' })), 'not_paid', 'still no approval before the payment');
const read = (who, path) => as(who, "select name from storage.objects where bucket_id = 'yanabee-ads' and name = $1", [path]);
eq((await read('anon', `${U.pa.id}/clip.mp4`)).rows?.length || 0, 0, 'a visitor cannot open the video before approval');
eq(val(await rpc('admin', 'yb_ad_paid', { id: V, paid: true, ref: 'إيصال 7' }))?.ok, true, 'the admin records the payment');
eq(val(await rpc('admin', 'yb_ad_review', { id: V, action: 'approve' }))?.ok, true, 'and approves');
const live = val(await rpc('anon', 'yb_ads_live', { place: 'side' }));
eq(live.map((a) => [a.title, a.video, a.image]), [['إعلان بفيديو', `${U.pa.id}/clip.mp4`, `${U.pa.id}/poster.jpg`]], 'a visitor sees it on the side spot, with its video and picture');
eq(val(await rpc('anon', 'yb_ads_live', { place: 'home' })).length, 0, 'and not on the home page it was not bought for');
eq((await read('anon', `${U.pa.id}/clip.mp4`)).rows?.length, 1, 'a visitor can now open the video of the approved ad');
eq((await read('anon', `${U.pa.id}/big.mp4`)).rows?.length || 0, 0, 'but not the asker\'s other files');
const del = (who, path) => E.db.transaction(async (tx) => {
  await tx.exec('set local role authenticated');
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U[who].id, role: 'authenticated' })]);
  return tx.query("delete from storage.objects where bucket_id = 'yanabee-ads' and name = $1 returning name", [path]);
}).then(r => r.rows.length, () => -1);
eq(await del('pa', `${U.pa.id}/clip.mp4`), 0, 'the asker cannot delete the video of an approved ad');

section('taking back an ad hands back its files');
const c1 = val(await submit('pa', { ...base, title: 'سأسحبه', video: `${U.pa.id}/clip.mp4` }));
const back = val(await rpc('pa', 'yb_ad_cancel', { id: c1.ad.id }));
eq([back?.ok, back?.video], [true, `${U.pa.id}/clip.mp4`], 'cancelling returns the video path so the page can delete it');
eq(val(await rpc('pa', 'yb_ads_mine', {})).some((a) => 'video' in a), true, 'the asker\'s list carries the video field');

finish();
