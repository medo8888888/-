// Yanabee backend — tests for migration 0032: feedback rounds after each stage, and the area's mosques (a place's
// neighbourhood and what happens there). Applies 0001 -> 0032 in PGlite.
// Run:  node supabase/tests/feedback.test.mjs
import { makeEnv, makeAsserts, readMigration } from './harness.mjs';

process.on('unhandledRejection', (e) => { console.log('  CRASH ' + ((e && e.stack) || e)); process.exit(1); });

const { ok, eq, denied, section, finish } = makeAsserts();
const E = await makeEnv();
const { U, owner, signUp, rpc, val } = E;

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
const M = readMigration('0032_yb_feedback_mosques.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql', '0028_yb_ads.sql',
  '0029_yb_prefs_more.sql', '0030_yb_ads_side_video.sql', '0031_yb_fk_indexes.sql']) await E.db.exec(readMigration(f));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
await signUp('admin', Y('member', 'المشرف العام'));
await owner("select public.set_admin('admin@example.test')");
for (const [k, r, n] of [['pa', 'parent', 'ولي أمر'], ['pb', 'parent', 'ولي آخر'], ['la', 'leader', 'قائد الفريق'], ['ma', 'member', 'عضو صغير']]) await signUp(k, Y(r, n));

// a mosque saved before 0032 keeps working
eq(val(await rpc('admin', 'yb_place_save', { p: JSON.stringify({ name: 'مسجد قديم', kind: 'mosque' }) }))?.ok, true, 'a mosque saved before 0032');
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0032 is ASCII only');
await E.db.exec(M);
ok(true, '0032 runs twice without error (idempotent)');
const err = (r) => val(r)?.error;

section('the area\'s mosques');
const save = (who, p) => rpc(who, 'yb_place_save', { p: JSON.stringify(p) });
const m1 = val(await save('admin', { name: 'مسجد النور', kind: 'mosque', area: 'حي الزهور', address: 'شارع المدرسة', note: 'بعد صلاة العصر',
  map_url: 'https://maps.app.goo.gl/abc123', tags: ['register', 'board', 'register'] }));
eq([m1?.ok, m1?.place?.area, JSON.stringify(m1?.place?.tags)], [true, 'حي الزهور', '["board","register"]'], 'the admin adds a mosque with its neighbourhood and what happens there (repeats dropped)');
const old = val(await rpc('anon', 'yb_places_list', {})).find((p) => p.name === 'مسجد قديم');
eq([old?.area, JSON.stringify(old?.tags)], [null, '[]'], 'the older mosque has no neighbourhood and no tags yet');
const pub = val(await rpc('anon', 'yb_places_list', {})).find((p) => p.name === 'مسجد النور');
eq([pub?.kind, pub?.area, pub?.tags?.length], ['mosque', 'حي الزهور', 2], 'a visitor sees the mosque with its neighbourhood and tags');
eq(val(await save('admin', { id: m1.place.id, name: 'مسجد النور', kind: 'mosque', area: 'حي الزهور', tags: ['leaders', 'halaqa', 'partner'] }))?.place?.tags?.length, 3, 'the admin changes what happens there');
eq(err(await save('admin', { name: 'مسجد ثالث', kind: 'mosque', tags: ['party'] })), 'invalid_data', 'an unknown tag is refused');
eq(err(await save('admin', { name: 'مسجد ثالث', kind: 'mosque', tags: 'register' })), 'invalid_data', 'tags that are not a list are refused');
eq(err(await save('admin', { name: 'مسجد ثالث', kind: 'mosque', area: 'ح' })), 'invalid_data', 'a one-letter neighbourhood is refused');
eq(err(await save('admin', { name: 'مسجد ثالث', kind: 'mosque', area: 'ح'.repeat(61) })), 'invalid_data', 'a neighbourhood over 60 letters is refused');
denied(await save('pa', { name: 'مسجد ولي الأمر', kind: 'mosque', area: 'حي الزهور' }), 'a parent cannot add a mosque');
denied(await save('anon', { name: 'مسجد زائر', kind: 'mosque' }), 'a visitor cannot add a mosque');
eq(val(await rpc('admin', 'yb_place_hide', { id: m1.place.id, hide: true }))?.ok, true, 'the admin hides a mosque');
ok(!val(await rpc('anon', 'yb_places_list', {})).some((p) => p.name === 'مسجد النور'), 'a hidden mosque leaves the public list');
await rpc('admin', 'yb_place_hide', { id: m1.place.id, hide: false });

section('opening a round');
const open = (who, title, audience) => rpc(who, 'yb_feedback_open', { title, audience });
denied(await open('pa', 'بعد مباريات المجموعات', 'all'), 'a parent cannot open a round');
denied(await open('anon', 'بعد مباريات المجموعات', 'all'), 'a visitor cannot open a round');
eq(err(await open('admin', 'قص', 'all')), 'invalid_data', 'a title under 3 letters is refused');
eq(err(await open('admin', 'بعد مباريات المجموعات', 'everyone')), 'invalid_data', 'an unknown audience is refused');
const r1 = val(await open('admin', '  بعد   مباريات المجموعات ', 'all'));
eq([r1?.ok, r1?.round?.title, r1?.round?.open], [true, 'بعد مباريات المجموعات', true], 'the admin opens a round for everybody (spaces tidied)');
const notes = async (who) => (await owner("select count(*)::int n from public.yb_notifications where user_id = $1 and kind = 'feedback_open'", [U[who].id])).rows[0].n;
eq([await notes('pa'), await notes('pb'), await notes('la'), await notes('ma'), await notes('admin')], [1, 1, 1, 1, 0], 'everybody taking part is told, the admin is not');
eq((await owner("select public.yb_note_group('feedback_open') g")).rows[0].g, 'announcements', 'the notice goes with the announcements (can be turned off)');
const r2 = val(await open('admin', 'رأي أولياء الأمور في اللقاءات', 'parent'));
eq([await notes('pa'), await notes('la')], [2, 1], 'a round for parents tells the parents only');
const r3 = val(await open('admin', 'رأي القادة', 'leader'));
eq(err(await open('admin', 'جولة رابعة', 'all')), 'too_many_open', 'at most 3 rounds open at a time');

section('answering');
const mine = async (who) => val(await rpc(who, 'yb_feedback_mine', {}));
eq((await mine('pa')).map((x) => x.title).sort(), ['بعد مباريات المجموعات', 'رأي أولياء الأمور في اللقاءات'].sort(), 'a parent sees the round for all and the one for parents');
eq((await mine('ma')).map((x) => x.title), ['بعد مباريات المجموعات'], 'a member sees only the round for all');
eq((await mine('la')).length, 2, 'a leader sees the round for all and the one for leaders');
eq((await mine('admin')).length, 0, 'the admin has nothing to answer');
const ans = (who, round_id, rating, good, better) => rpc(who, 'yb_feedback_save', { round_id, rating, good, better });
eq(val(await ans('pa', r1.round.id, 5, 'التنظيم   ممتاز', 'مواعيد أوضح'))?.ok, true, 'a parent answers');
eq(val(await ans('pb', r1.round.id, 3, null, 'ملعب أقرب'))?.ok, true, 'another parent answers without the first box');
eq(val(await ans('ma', r1.round.id, 4, 'المباريات', null))?.ok, true, 'a member answers');
eq(val(await ans('pa', r1.round.id, 4, 'التنظيم ممتاز', 'مواعيد أوضح'))?.ok, true, 'a parent changes the answer while the round is open');
eq((await mine('pa')).find((x) => x.id === r1.round.id)?.answer?.rating, 4, 'and sees the changed answer (one answer per person)');
eq(err(await ans('pa', r1.round.id, 6, null, null)), 'invalid_data', 'six stars are refused');
eq(err(await ans('pa', r1.round.id, 0, null, null)), 'invalid_data', 'zero stars are refused');
eq(err(await ans('pa', r1.round.id, 3, 'ا'.repeat(401), null)), 'invalid_data', 'a comment over 400 letters is refused');
eq(err(await ans('ma', r2.round.id, 5, null, null)), 'not_found', 'a member cannot answer the parents\' round');
eq(err(await ans('pa', r3.round.id, 5, null, null)), 'not_found', 'a parent cannot answer the leaders\' round');
eq(err(await ans('admin', r1.round.id, 5, null, null)), 'not_found', 'the admin cannot answer');
denied(await ans('anon', r1.round.id, 5, null, null), 'a visitor cannot answer');
denied(await rpc('anon', 'yb_feedback_mine', {}), 'a visitor has no rounds');

section('the admin\'s board: numbers and comments, no names');
denied(await rpc('pa', 'yb_feedback_board', {}), 'a parent cannot see the results');
denied(await rpc('la', 'yb_feedback_board', {}), 'a leader cannot see the results');
const board = val(await rpc('admin', 'yb_feedback_board', {}));
const b1 = board.find((x) => x.id === r1.round.id);
eq([Number(b1.answers), Number(b1.eligible), Number(b1.avg)], [3, 4, 3.7], 'three answers out of four people, average 3.7');
eq(b1.spread.map(Number), [0, 0, 1, 2, 0], 'the spread of the stars');
eq([b1.good.slice().sort(), b1.better.slice().sort()], [['التنظيم ممتاز', 'المباريات'].sort(), ['ملعب أقرب', 'مواعيد أوضح'].sort()], 'the comments, in both boxes');
const flat = JSON.stringify(board);
ok(!/user_id|full_name|email|ولي أمر|عضو صغير/.test(flat) && !flat.includes(U.pa.id), 'nobody\'s name or account is in the results');
eq(board.map((x) => x.title)[0], 'رأي القادة', 'the newest round comes first');

section('closing and opening again');
denied(await rpc('pa', 'yb_feedback_close', { id: r1.round.id, close: true }), 'a parent cannot close a round');
eq(val(await rpc('admin', 'yb_feedback_close', { id: r1.round.id, close: true }))?.round?.open, false, 'the admin closes a round');
eq(err(await ans('pa', r1.round.id, 2, null, null)), 'round_closed', 'a closed round takes no more answers');
eq((await mine('ma')).length, 0, 'and leaves the member\'s list');
eq(Number(val(await rpc('admin', 'yb_feedback_board', {})).find((x) => x.id === r1.round.id).answers), 3, 'its answers are kept');
eq(val(await open('admin', 'جولة جديدة', 'member'))?.ok, true, 'with one closed, a new round can open');
eq(err(await rpc('admin', 'yb_feedback_close', { id: r1.round.id, close: false })), 'too_many_open', 'opening an old round again still keeps the limit of 3');
eq(err(await rpc('admin', 'yb_feedback_close', { id: '00000000-0000-0000-0000-000000000000', close: true })), 'not_found', 'an unknown round');

section('privacy: the tables are closed, the answers go with the person');
denied(await E.as('pa', 'select * from public.yb_feedback'), 'a parent cannot read the answers table directly');
denied(await E.as('anon', 'select * from public.yb_feedback_rounds'), 'a visitor cannot read the rounds table directly');
const data = val(await rpc('pa', 'yb_my_data', {}));
eq(data.feedback.map((x) => [x.round, x.rating]), [['بعد مباريات المجموعات', 4]], 'a parent\'s data download carries their own answer');
ok(data.profile && 'survey_answer' in data && Array.isArray(data.posts), 'and everything it carried before');
await owner('delete from public.profiles where id = $1', [U.pb.id]);
eq(Number(val(await rpc('admin', 'yb_feedback_board', {})).find((x) => x.id === r1.round.id).answers), 2, 'a deleted account takes its answer with it');

finish();
