// Yanabee backend — tests for migration 0034 (the two programmes of the owner's files): «المؤمن القوي» (the sign-up
// form, the interview out of 20 and the decision, groups and mentors, the weekly strength card out of 240, the pledge)
// and phase two «إعداد القادة» (nominations on four 25% criteria, review, weekly evaluations, attendance, the final
// result at 75% + the practical test + safety, the medal). Everything private; a new season does not touch it.
// Applies 0001 -> 0034 in PGlite.
// Run:  node supabase/tests/programmes.test.mjs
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
const M = readMigration('0034_yb_programmes.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql', '0028_yb_ads.sql',
  '0029_yb_prefs_more.sql', '0030_yb_ads_side_video.sql', '0031_yb_fk_indexes.sql', '0032_yb_feedback_mosques.sql', '0033_yb_seasons.sql']) await E.db.exec(readMigration(f));

section('0034 applies, twice, ASCII');
await E.db.exec(M);
await E.db.exec(M);
ok(true, '0034 runs twice without error (idempotent)');
ok(/^[\x00-\x7F]*$/.test(M), '0034 is ASCII only');
const M35 = readMigration('0035_yb_strong_attendance.sql');
await E.db.exec(M35);
await E.db.exec(M35);
ok(/^[\x00-\x7F]*$/.test(M35), '0035 (the attendance register) runs twice, ASCII only');
const M36 = readMigration('0036_yb_programme_life.sql');
await E.db.exec(M36);
await E.db.exec(M36);
ok(/^[\x00-\x7F]*$/.test(M36), '0036 (the weekly steps, the graduation projects, the notebook) runs twice, ASCII only');
const noIdx = (await E.db.query(`
  select c.conrelid::regclass::text t, a.attname col from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.contype = 'f' and c.conrelid::regclass::text in ('yb_prog_rounds','yb_strong_groups','yb_strong_apps','yb_strong_cards','yb_lead_cands','yb_lead_evals','yb_strong_aims','yb_strong_projects','yb_lead_pages')
     and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`)).rows;
eq(noIdx, [], 'every foreign key of the new tables has an index');

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
await signUp('admin', Y('member', 'المشرف العام'));
await owner("select public.set_admin('admin@example.test')");
for (const [k, r, n] of [['s1', 'member', 'عمر خالد الحسن'], ['s2', 'member', 'سعد ناصر العلي'], ['s3', 'member', 'فهد سالم الراشد'],
  ['mentor', 'member', 'الموجّه أحمد'], ['other', 'member', 'شخص آخر'], ['la', 'leader', 'قائد النور'], ['lb', 'leader', 'قائد الأمل'],
  ['kid', 'member', 'يوسف علي حسن']]) await signUp(k, Y(r, n));
const notes = async (who, kind) => (await owner('select data from public.yb_notifications where user_id = $1 and kind = $2 order by id', [U[who].id, kind])).rows.map((x) => x.data);

section('privacy: the tables are closed, only yb_prog_public is open to visitors');
for (const t of ['yb_prog_rounds', 'yb_strong_groups', 'yb_strong_apps', 'yb_strong_cards', 'yb_lead_cands', 'yb_lead_evals', 'yb_strong_aims', 'yb_strong_projects', 'yb_lead_pages']) {
  denied(await as('anon', `select * from public.${t}`), `a visitor cannot read ${t}`);
  denied(await as('s1', `select * from public.${t}`), `a signed-in account cannot read ${t} directly`);
}
denied(await rpc('anon', 'yb_strong_mine'), 'a visitor cannot call yb_strong_mine');
denied(await rpc('anon', 'yb_strong_admin'), 'a visitor cannot call yb_strong_admin');
eq(val(await rpc('anon', 'yb_prog_public')), { impact: null, strong: null, leaders: null }, 'no round yet: the public sees nothing');

section('rounds: the admin opens «المؤمن القوي»');
denied(await rpc('s1', 'yb_prog_round_save', { p: { kind: 'strong', title: 'الدفعة الأولى' } }), 'only the admin opens a round');
eq(val(await rpc('admin', 'yb_prog_round_save', { p: { kind: 'strong', title: 'x' } }))?.error, 'invalid_data', 'a title of 3+ letters');
const R1 = val(await rpc('admin', 'yb_prog_round_save', { p: { kind: 'strong', title: 'المؤمن القوي — الدفعة الأولى', apply_until: '2099-01-15', starts_on: '2099-02-01' } }));
eq(R1?.ok, true, 'the admin opens the round');
eq(R1?.round?.status, 'open', '…open for applications');
const pub = val(await rpc('anon', 'yb_prog_public'));
eq([pub.strong?.status, pub.strong?.apply_until], ['open', '2099-01-15'], 'the public sees «open» and the closing date');
eq(val(await rpc('admin', 'yb_prog_round_save', { p: { kind: 'strong', title: 'المؤمن القوي — الدفعة الأولى', apply_until: '2099-01-20' } }))?.round?.id, R1.round.id,
  'saving again edits the same round (one at a time)');

section('the sign-up form of section 06');
const form = (o = {}) => ({ full_name: 'عمر خالد الحسن', age: 18, whatsapp: '+961 70 123 456', area: 'حي الزهور', level: 'school', grade: '12',
  guardian_phone: '03 123 456', school: 'ثانوية النور', sport_level: 'regular', games: 'كرة قدم', health_note: 'ربو خفيف',
  axis_pref: 'physical', volunteering: 'حملة نظافة', skill_goal: 'إدارة الوقت', pledge: true, ...o });
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ full_name: 'عمر خالد' }) }))?.error, 'name_three', 'the three-part name');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ age: 16 }) }))?.error, 'age_range', 'age 17-22 (16 refused)');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ age: 23 }) }))?.error, 'age_range', 'age 17-22 (23 refused)');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ whatsapp: 'abc' }) }))?.error, 'bad_phone', 'a WhatsApp number');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ guardian_phone: '' }) }))?.error, 'guardian_phone', 'a guardian\'s phone for school students');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ grade: '10' }) }))?.error, 'invalid_data', 'grade 11 or 12');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ pledge: false }) }))?.error, 'pledge_needed', 'the commitment (item 5) is required');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ axis_pref: 'chess' }) }))?.error, 'invalid_data', 'one of the four axes');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form() }))?.ok, true, 'a school student applies');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form({ skill_goal: 'العرض والتأثير' }) }))?.edited, true, 'and may edit while it waits');
eq(val(await rpc('s2', 'yb_strong_apply', { p: form({ full_name: 'سعد ناصر العلي', level: 'university', major: 'هندسة', grade: '', guardian_phone: '', school: 'الجامعة اللبنانية', age: 20 }) }))?.ok,
  true, 'a university student applies without a guardian\'s phone');
eq(val(await rpc('s3', 'yb_strong_apply', { p: form({ full_name: 'فهد سالم الراشد', age: 21, level: 'university', major: 'إدارة', school: 'جامعة بيروت' }) }))?.ok, true, 'a third applies');
const mine1 = val(await rpc('s1', 'yb_strong_mine'));
eq([mine1.app?.status, mine1.app?.form?.skill_goal, mine1.app?.form?.health_note], ['submitted', 'العرض والتأثير', 'ربو خفيف'], 'the applicant sees their own form');
ok(!('i1' in (mine1.app || {})) && !JSON.stringify(mine1).includes('interview'), 'the applicant does not see the committee\'s scores');
const sa = (await owner("select id, user_id from public.yb_strong_apps")).rows;
const appOf = (k) => sa.find((x) => x.user_id === U[k].id).id;

section('the closing date');
await owner("update public.yb_prog_rounds set apply_until = current_date - 1 where kind = 'strong'");
eq(val(await rpc('other', 'yb_strong_apply', { p: form({ full_name: 'شخص آخر هنا' }) }))?.error, 'applications_closed', 'after the closing date no new form');
eq(val(await rpc('anon', 'yb_prog_public')).strong?.status, 'closed', 'the public sees «closed»');
await owner("update public.yb_prog_rounds set apply_until = '2099-01-20' where kind = 'strong'");

section('the interview of section 07 (out of 20) and the decision');
denied(await rpc('mentor', 'yb_strong_interview', { app_id: appOf('s1'), i1: 5, i2: 5, i3: 5, i4: 5 }), 'only the admin scores interviews');
eq(val(await rpc('admin', 'yb_strong_interview', { app_id: appOf('s1'), i1: 6, i2: 5, i3: 5, i4: 5 }))?.error, 'invalid_data', 'each criterion 0-5');
eq(val(await rpc('admin', 'yb_strong_interview', { app_id: appOf('s1'), i1: 4, i2: 4, i3: 4, i4: 3, note: 'متحمس' })), { ok: true, total: 15, suggested: 'accepted' }, '15 -> accept');
eq(val(await rpc('admin', 'yb_strong_interview', { app_id: appOf('s2'), i1: 3, i2: 3, i3: 3, i4: 2 })), { ok: true, total: 11, suggested: 'waitlist' }, '11 -> waitlist / conditional');
eq(val(await rpc('admin', 'yb_strong_interview', { app_id: appOf('s3'), i1: 3, i2: 3, i3: 2, i4: 2 })), { ok: true, total: 10, suggested: 'declined' }, '10 -> a kind apology');
const adm = val(await rpc('admin', 'yb_strong_admin'));
eq(adm.apps.map((a) => a.iv_total), [15, 11, 10], 'the committee sees the totals');
eq(adm.apps[0].form.health_note, 'ربو خفيف', 'the committee sees the health note');
eq(val(await rpc('admin', 'yb_strong_decide', { app_id: appOf('s1'), status: 'accepted' }))?.ok, true, 'the committee accepts');
eq(val(await rpc('admin', 'yb_strong_decide', { app_id: appOf('s2'), status: 'accepted' }))?.ok, true, 'the committee may accept a waitlisted score (the rule only suggests)');
eq(val(await rpc('admin', 'yb_strong_decide', { app_id: appOf('s3'), status: 'declined' }))?.ok, true, 'and decline');
eq((await notes('s1', 'strong_decision')).map((d) => d.status), ['accepted'], 'the applicant is told');
eq(val(await rpc('s1', 'yb_strong_apply', { p: form() }))?.error, 'already_decided', 'a decided form is no longer edited');

section('groups and mentors');
eq(val(await rpc('admin', 'yb_strong_group_save', { p: { name: 'مجموعة الفجر', mentor_email: 'nobody@example.test' } }))?.error, 'no_account', 'the mentor needs an account');
const G1 = val(await rpc('admin', 'yb_strong_group_save', { p: { name: 'مجموعة الفجر', mentor_email: 'MENTOR@example.test' } }));
eq(G1?.ok, true, 'a group with its mentor (e-mail in any case)');
eq((await notes('mentor', 'strong_mentor')).length, 1, 'the mentor is told');
eq(val(await rpc('admin', 'yb_strong_group_save', { p: { name: 'مجموعة الفجر' } }))?.error, 'duplicate', 'group names are unique in a round');
eq(val(await rpc('admin', 'yb_strong_assign', { app_id: appOf('s3'), group_id: G1.id }))?.error, 'not_accepted', 'only accepted participants join a group');
eq(val(await rpc('admin', 'yb_strong_assign', { app_id: appOf('s1'), group_id: G1.id }))?.ok, true, 'an accepted participant joins');
eq(val(await rpc('admin', 'yb_strong_assign', { app_id: appOf('s2'), group_id: G1.id }))?.ok, true, 'a second one');
eq((await notes('s1', 'strong_group')).map((d) => d.group), ['مجموعة الفجر'], 'the participant is told their group');
// at most 10 in a group
for (let i = 0; i < 8; i++) {
  await signUp('x' + i, Y('member', 'مشارك رقم ' + i));
  await owner(`insert into public.yb_strong_apps (round_id, user_id, full_name, age, whatsapp, area, level, major, school, sport_level, axis_pref, skill_goal, pledge, status, group_id)
               values ($1, $2, $3, 20, '0700000000', 'حي', 'university', 'علوم', 'جامعة', 'none', 'cultural', 'مهارة', true, 'accepted', $4)`, [R1.round.id, U['x' + i].id, 'مشارك رقم ' + i + ' العلي', G1.id]);
}
await signUp('x9', Y('member', 'الحادي عشر'));
await owner(`insert into public.yb_strong_apps (round_id, user_id, full_name, age, whatsapp, area, level, major, school, sport_level, axis_pref, skill_goal, pledge, status)
             values ($1, $2, 'الحادي عشر من هنا', 20, '0700000000', 'حي', 'university', 'علوم', 'جامعة', 'none', 'cultural', 'مهارة', true, 'accepted')`, [R1.round.id, U.x9.id]);
const x9 = (await owner('select id from public.yb_strong_apps where user_id = $1', [U.x9.id])).rows[0].id;
eq(val(await rpc('admin', 'yb_strong_assign', { app_id: x9, group_id: G1.id }))?.error, 'group_full', 'a group holds 8-10: the eleventh is refused');

section('the mentor and the strength card of section 04');
const mg = val(await rpc('mentor', 'yb_strong_mentor'));
eq([mg.length, mg[0].members.length], [1, 10], 'the mentor sees their group of 10');
const om = mg[0].members.find((m) => m.full_name === 'عمر خالد الحسن');
eq([om.health_note, om.guardian_phone], ['ربو خفيف', '03 123 456'], 'with the health note and the guardian\'s phone');
eq(val(await rpc('other', 'yb_strong_mentor')), [], 'another account mentors nothing');
eq(val(await rpc('mentor', 'yb_strong_card_save', { app_id: appOf('s1'), week: 1, s1: 5, s2: 4, s3: 4, s4: 5 }))?.error, 'not_running', 'cards wait until the weeks start');
eq(val(await rpc('admin', 'yb_prog_round_status', { kind: 'strong', status: 'running' }))?.error, 'bad_step', 'open -> running is not one step');
eq(val(await rpc('admin', 'yb_prog_round_status', { kind: 'strong', status: 'closed' }))?.ok, true, 'open -> closed (interviews)');
eq(val(await rpc('admin', 'yb_prog_round_status', { kind: 'strong', status: 'running' }))?.ok, true, 'closed -> running (the 12 weeks)');
denied(await rpc('other', 'yb_strong_card_save', { app_id: appOf('s1'), week: 1, s1: 5, s2: 4, s3: 4, s4: 5 }), 'only the group\'s mentor (or the admin) scores');
eq(val(await rpc('mentor', 'yb_strong_card_save', { app_id: appOf('s1'), week: 13, s1: 5, s2: 4, s3: 4, s4: 5 }))?.error, 'invalid_data', 'weeks 1-12');
eq(val(await rpc('mentor', 'yb_strong_card_save', { app_id: appOf('s1'), week: 1, s1: 6, s2: 4, s3: 4, s4: 5 }))?.error, 'invalid_data', 'each axis 0-5');
const CS1 = await rpc("mentor", "yb_strong_card_save", { app_id: appOf("s1"), week: 1, s1: 5, s2: 4, s3: 4, s4: 5, note: "بداية قوية" }); if (CS1.error) console.log("  SQL " + CS1.error);
eq(val(CS1), { ok: true, total: 18 }, 'week 1: 18 / 20');
eq(val(await rpc('mentor', 'yb_strong_card_save', { app_id: appOf('s1'), week: 2, s1: 5, s2: 5, s3: 5, s4: 5 }))?.total, 20, 'week 2: 20 / 20');
eq(val(await rpc('admin', 'yb_strong_card_save', { app_id: appOf('s1'), week: 2, s1: 4, s2: 5, s3: 5, s4: 5 }))?.total, 19, 'the admin may correct a week');
const card = val(await rpc('s1', 'yb_strong_mine')).app.card;
eq([card.sums.total, card.sums.weeks, card.sums.s1, card.weeks[0].note], [37, 2, 9, 'بداية قوية'], 'the participant sees the card: 37 / 240 after two weeks, the note');
eq(val(await rpc('s1', 'yb_strong_mine')).app.group, { name: 'مجموعة الفجر', mentor: 'الموجّه أحمد' }, '…the group and the mentor');

section('the pledge, the general rating');
eq(val(await rpc('mentor', 'yb_strong_mentor_sign', { app_id: appOf('s1') }))?.error, 'participant_first', 'the participant signs first');
eq(val(await rpc('s3', 'yb_strong_pledge_sign'))?.error, 'not_accepted', 'a declined applicant has no pledge to sign');
eq(val(await rpc('s1', 'yb_strong_pledge_sign'))?.ok, true, 'the participant signs');
eq(val(await rpc('mentor', 'yb_strong_mentor_sign', { app_id: appOf('s1') }))?.ok, true, 'then the mentor');
denied(await rpc('other', 'yb_strong_rating', { app_id: appOf('s1'), rating: 'ممتاز' }), 'only the mentor writes the general rating');
eq(val(await rpc('mentor', 'yb_strong_rating', { app_id: appOf('s1'), rating: 'ممتاز ومنضبط' }))?.ok, true, 'the mentor writes it');
const m2 = val(await rpc('s1', 'yb_strong_mine')).app;
ok(m2.pledge_signed_at && m2.mentor_signed_at && m2.rating === 'ممتاز ومنضبط', 'both signatures and the rating show on the participant\'s card');

section('0035: the attendance of the two weekly meetings (24)');
eq(m2.card.attended, [], 'the register starts empty');
denied(await rpc('other', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: 1, present: true }), 'only the group\'s mentor (or the admin) takes attendance');
denied(await rpc('s1', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: 1, present: true }), 'the participant does not mark themself');
eq(val(await rpc('mentor', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: 25, present: true }))?.error, 'invalid_data', 'meetings 1-24');
eq(val(await rpc('admin', 'yb_strong_attend_set', { app_id: appOf('s3'), meeting: 1, present: true }))?.error, 'not_accepted', 'only accepted participants');
for (const m of [1, 2, 4, 2]) await rpc('mentor', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: m, present: true });
eq(val(await rpc('admin', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: 3, present: true }))?.attended, 4, 'the admin too; marking twice counts once');
eq(val(await rpc('mentor', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: 4, present: false }))?.attended, 3, 'an absence removes the meeting');
eq(val(await rpc('s1', 'yb_strong_mine')).app.card.attended, [1, 2, 3], 'the participant sees the register with the card, in order');
eq(val(await rpc('mentor', 'yb_strong_mentor')).flatMap(g => g.members).find(p => p.id === appOf('s1')).card.attended, [1, 2, 3], '…the mentor too');
eq(val(await rpc('admin', 'yb_strong_admin')).apps.find(a => a.id === appOf('s1')).card.attended, [1, 2, 3], '…and the admin');
eq((await rpc('anon', 'yb_strong_attend_set', { app_id: appOf('s1'), meeting: 5, present: true })).error ? 'refused' : 'ran', 'refused', 'a visitor cannot call it');

section('0036: the week\'s step and the graduation project');
const plan = { title: 'مكتبة المدخل', need: 'أطفال العمارة بلا كتب', idea: 'رفّ كتب مشترك في المدخل', plan: 'نجمع الكتب ثم نركّب الرفّ ثم نفتتحه', place: 'مدخل العمارة', on_date: '2099-04-20' };
eq(val(await rpc('s1', 'yb_strong_aim_save', { week: 13, aim: 'جري عشر دقائق' }))?.error, 'invalid_data', 'weeks 1-12');
eq(val(await rpc('s1', 'yb_strong_aim_save', { week: 2, aim: '  ' }))?.error, 'invalid_data', 'a step is written in words');
eq(val(await rpc('s1', 'yb_strong_aim_save', { week: 2, aim: 'جري عشر دقائق كل صباح' }))?.ok, true, 'the participant sets a step for week 2');
eq(val(await rpc('s1', 'yb_strong_aim_save', { week: 2, aim: 'جري عشر دقائق كل صباح', done: true }))?.ok, true, '…and marks it done');
eq(val(await rpc('s1', 'yb_strong_mine')).app.card.aims, [{ aim: 'جري عشر دقائق كل صباح', done: true, week: 2 }], '…and reads it with the card');
eq(val(await rpc('mentor', 'yb_strong_mentor')).flatMap(g => g.members).find(p => p.id === appOf('s1')).card.aims.length, 1, 'the mentor reads it');
for (const w of ['other', 's3', 'mentor']) eq(val(await rpc(w, 'yb_strong_aim_save', { week: 1, aim: 'خطوة' }))?.error, 'not_running', `${w} is not a participant: no step`);
ok((await rpc('anon', 'yb_strong_aim_save', { week: 1, aim: 'خطوة' })).error, 'a visitor cannot call it');
eq(val(await rpc('s1', 'yb_strong_project_mine')), { project: null, can_edit: true }, 'no project yet, the group may write one');
eq(val(await rpc('other', 'yb_strong_project_mine')), null, 'an account outside the programme has no project');
eq(val(await rpc('other', 'yb_strong_project_save', { p: plan }))?.error, 'not_running', '…and cannot write one');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { title: 'مكتبة المدخل', submit: true } }))?.error, 'project_incomplete', 'a plan is sent complete');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { title: 'مكتبة المدخل' } }))?.status, 'draft', 'but a draft is kept');
eq(val(await rpc('mentor', 'yb_strong_project_decide', { group_id: G1.id, status: 'approved' }))?.error, 'bad_step', 'a draft is not approved');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { ...plan, on_date: 'غدًا' } }))?.error, 'invalid_data', 'a real date');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { ...plan, submit: true } }))?.status, 'submitted', 'the group sends its plan');
eq((await notes('mentor', 'strong_project_new')).map((d) => d.title), ['مكتبة المدخل'], 'the mentor is told');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: plan }))?.error, 'project_locked', 'a sent plan waits for the mentor');
denied(await rpc('other', 'yb_strong_project_decide', { group_id: G1.id, status: 'approved' }), 'only the group\'s mentor or the admin decides');
denied(await rpc('s1', 'yb_strong_project_decide', { group_id: G1.id, status: 'approved' }), 'the group does not approve itself');
eq(val(await rpc('other', 'yb_strong_projects_list')), [], 'another account lists nothing');
eq(val(await rpc('mentor', 'yb_strong_projects_list')).map((g) => [g.group, g.project.status]), [['مجموعة الفجر', 'submitted']], 'the mentor lists their groups');
eq(val(await rpc('mentor', 'yb_strong_project_decide', { group_id: G1.id, status: 'returned' }))?.error, 'note_needed', 'sending back needs a reason');
eq(val(await rpc('mentor', 'yb_strong_project_decide', { group_id: G1.id, status: 'returned', note: 'من يهتم بالرفّ بعد الافتتاح؟' }))?.ok, true, 'the mentor sends it back');
eq(val(await rpc('s1', 'yb_strong_project_mine')).project.note, 'من يهتم بالرفّ بعد الافتتاح؟', 'the group reads the note');
await rpc('s1', 'yb_strong_project_save', { p: { ...plan, submit: true } });
eq(val(await rpc('admin', 'yb_strong_project_decide', { group_id: G1.id, status: 'approved' }))?.ok, true, 'the admin may approve too');
eq((await notes('s1', 'strong_project')).map((d) => d.status), ['returned', 'approved'], 'the group is told each time');
eq(val(await rpc('mentor', 'yb_strong_project_decide', { group_id: G1.id, status: 'done' }))?.error, 'no_result', 'no closing without a result');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { result: 'قصير', people: 5, hours: 5 } }))?.error, 'invalid_data', 'the result in a sentence');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { result: 'افتتحنا الرفّ وفيه خمسون كتابًا', people: 40, hours: 25 } }))?.ok, true, 'the group writes the result');
eq(val(await rpc('anon', 'yb_prog_public')).impact, null, 'not public before the mentor confirms it');
eq(val(await rpc('mentor', 'yb_strong_project_decide', { group_id: G1.id, status: 'done' }))?.ok, true, 'the mentor closes the project');
eq(val(await rpc('anon', 'yb_prog_public')).impact, { hours: 25, people: 40, projects: 1 }, 'the public sees three numbers, no title and no name');
eq(val(await rpc('s1', 'yb_strong_project_save', { p: { result: 'نص آخر بعد الإغلاق', people: 1, hours: 1 } }))?.error, 'project_locked', 'a closed project is read-only');

section('withdrawing, the data download, deleting the account');
eq(val(await rpc('s2', 'yb_strong_withdraw'))?.ok, true, 'a participant may withdraw');
eq((await owner('select status, group_id from public.yb_strong_apps where id = $1', [appOf('s2')])).rows[0], { status: 'withdrawn', group_id: null }, '…and leaves the group');
const dl = val(await rpc('s1', 'yb_my_data'));
eq([dl.strong_programme?.length, dl.strong_programme?.[0]?.interview?.total, dl.strong_programme?.[0]?.card?.sums?.total], [1, 15, 37], 'the data download carries the form, the interview and the card');
eq(dl.strong_programme?.[0]?.card?.attended, [1, 2, 3], '…and the attendance register');
await owner('delete from public.profiles where id = $1', [U.s3.id]);
eq((await owner('select count(*)::int n from public.yb_strong_apps where user_id = $1', [U.s3.id])).rows[0].n, 0, 'deleting the account deletes the form');

section('phase two: nominations by the team leaders');
async function team(who, name, kids) {
  const t = (await as(who, 'insert into public.teams (name, area) values ($1, $2) returning *', [name, 'حي'])).rows[0];
  for (const k of kids) await owner('insert into public.team_members (team_id, full_name, age) values ($1, $2, 13)', [t.id, k]);
  await owner("update public.teams set status = 'approved', waitlist = false where id = $1", [t.id]);
  return t;
}
const TA = await team('la', 'فريق النور', ['يوسف علي حسن', 'زيد محمود', 'مازن فؤاد']);
const TB = await team('lb', 'فريق الأمل', ['خالد سعيد']);
eq(val(await rpc('kid', 'join_team', { code: TA.join_code, member_name: 'يوسف علي حسن' }))?.ok, true, 'Yusuf has an account in team A');
const mem = async (t, n) => (await owner('select id from public.team_members where team_id = $1 and full_name = $2', [t.id, n])).rows[0].id;
eq(val(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TA, 'زيد محمود'), c1: 20, c2: 20, c3: 20, c4: 20 } }))?.error, 'applications_closed', 'no leaders round yet');
const R2 = val(await rpc('admin', 'yb_prog_round_save', { p: { kind: 'leaders', title: 'المرحلة الثانية — الدفعة الأولى' } }));
eq(R2?.ok, true, 'the admin opens phase two');
const nm = val(await rpc('la', 'yb_lead_noms_mine'));
eq(nm.members.map((m) => m.full_name).sort(), ['زيد محمود', 'مازن فؤاد', 'يوسف علي حسن'].sort(), 'the leader sees the members of their own team');
eq(val(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TA, 'زيد محمود'), c1: 26, c2: 20, c3: 20, c4: 20 } }))?.error, 'invalid_data', 'each criterion 0-25');
const N1 = val(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TA, 'يوسف علي حسن'), c1: 25, c2: 22, c3: 23, c4: 20, reason: 'ملتزم ومبادر' } }));
eq(N1?.ok, true, 'the leader nominates Yusuf');
eq((await notes('kid', 'lead_nominated')).length, 1, 'Yusuf (with an account) is told');
const N2 = val(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TA, 'زيد محمود'), c1: 20, c2: 20, c3: 20, c4: 20 } }));
eq(N2?.ok, true, 'and Zaid (no account)');
eq(val(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TA, 'زيد محمود'), c1: 20, c2: 20, c3: 20, c4: 20 } }))?.error, 'duplicate', 'once a round');
denied(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TB, 'خالد سعيد'), c1: 20, c2: 20, c3: 20, c4: 20 } }), 'a leader nominates only their own team\'s members');
denied(await rpc('kid', 'yb_lead_nominate', { p: { full_name: 'أي اسم', team_name: 'أي فريق', c1: 20, c2: 20, c3: 20, c4: 20 } }), 'a member does not nominate');
const N3 = val(await rpc('admin', 'yb_lead_nominate', { p: { full_name: 'عمر خالد الحسن', team_name: 'المؤمن القوي', email: 's1@example.test', c1: 25, c2: 25, c3: 20, c4: 20 } }));
eq(N3?.ok, true, 'the admin nominates by name, team and e-mail (an outstanding «المؤمن القوي» graduate)');
eq(val(await rpc('la', 'yb_lead_noms_mine')).mine.length, 2, 'the leader sees their two nominations');
const N4 = val(await rpc('la', 'yb_lead_nominate', { p: { member_id: await mem(TA, 'مازن فؤاد'), c1: 10, c2: 10, c3: 10, c4: 10 } }));
eq(val(await rpc('la', 'yb_lead_remove', { id: N4.id }))?.ok, true, 'the leader may withdraw a nomination not yet reviewed');

section('phase two: the review, the weeks, the result');
denied(await rpc('la', 'yb_lead_review', { id: N1.id, status: 'accepted' }), 'only the administration reviews');
for (const n of [N1, N2, N3]) eq(val(await rpc('admin', 'yb_lead_review', { id: n.id, status: 'accepted' }))?.ok, true, 'the administration accepts');
denied(await rpc('la', 'yb_lead_remove', { id: N2.id }), 'after the review the leader can no longer withdraw it');
eq((await notes('kid', 'lead_cand_review')).map((d) => d.status), ['accepted'], 'Yusuf is told he was accepted');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N1.id, week: 1, c1: 20, c2: 20, c3: 20, c4: 20 }))?.error, 'not_running', 'evaluations wait until the weeks start');
eq(val(await rpc('admin', 'yb_prog_round_status', { kind: 'leaders', status: 'closed' }))?.ok, true, 'nominations close');
eq(val(await rpc('admin', 'yb_prog_round_status', { kind: 'leaders', status: 'running' }))?.ok, true, 'the 16 weeks start');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N1.id, week: 17, c1: 20, c2: 20, c3: 20, c4: 20 }))?.error, 'invalid_data', 'weeks 1-16');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N1.id, week: 1, c1: 26, c2: 20, c3: 20, c4: 20 }))?.error, 'invalid_data', 'each criterion 0-25');
eq(val(await rpc('admin', 'yb_lead_final', { id: N1.id, practical_ok: true, safety_ok: true }))?.error, 'no_evals', 'no result without evaluations');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N1.id, week: 1, c1: 20, c2: 20, c3: 20, c4: 20, note: 'جيد' }))?.avg, 80, 'Yusuf: week 1, 80');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N1.id, week: 2, c1: 22, c2: 20, c3: 20, c4: 20 }))?.avg, 81, 'week 2, 82: average 81');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N2.id, week: 1, c1: 18, c2: 18, c3: 17, c4: 17 }))?.avg, 70, 'Zaid: 70');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N3.id, week: 1, c1: 20, c2: 20, c3: 20, c4: 20 }))?.avg, 80, 'Omar: 80');
for (const w of [1, 2, 3]) eq(val(await rpc('admin', 'yb_lead_attend_set', { id: N1.id, week: w, present: true }))?.attended, w, `attendance, meeting ${w}`);
eq(val(await rpc('admin', 'yb_lead_attend_set', { id: N1.id, week: 2, present: true }))?.attended, 3, 'marking twice counts once');
eq(val(await rpc('admin', 'yb_lead_attend_set', { id: N1.id, week: 3, present: false }))?.attended, 2, 'and can be undone');
eq(val(await rpc('kid', 'yb_lead_page_save', { week: 1, task: 'x' }))?.error, 'invalid_data', '0036: a notebook page has a task');
eq(val(await rpc('kid', 'yb_lead_page_save', { week: 1, task: 'قيادة فقرة التعارف', skill: 'الإصغاء' }))?.ok, true, 'Yusuf writes the page of week 1');
eq(val(await rpc('kid', 'yb_lead_page_save', { week: 1, task: 'قيادة فقرة التعارف', role_done: 'قدت لعبة قصيرة', skill: 'الإصغاء', challenge: 'الوقت', next_step: 'أحضّر مؤقتًا' }))?.ok, true, '…and completes it');
eq(val(await rpc('other', 'yb_lead_page_save', { week: 1, task: 'مهمة' }))?.error, 'not_running', 'only an accepted candidate has a notebook');
eq(val(await rpc('admin', 'yb_lead_admin')).cands.find((c) => c.id === N1.id).pages, [{ task: 'قيادة فقرة التعارف', week: 1, skill: 'الإصغاء', challenge: 'الوقت', next_step: 'أحضّر مؤقتًا', role_done: 'قدت لعبة قصيرة' }], 'the supervisor reads it');
eq(val(await rpc('admin', 'yb_lead_apply_set', { id: N1.id, week: 5, done: true }))?.error, 'invalid_data', 'week 5 is a course, not an application');
eq(val(await rpc('admin', 'yb_lead_apply_set', { id: N1.id, week: 8, done: true }))?.applied, 1, 'the mini workshop is recorded');
eq(val(await rpc('admin', 'yb_lead_apply_set', { id: N1.id, week: 3, done: true }))?.applied, 2, '…and the group task');
eq(val(await rpc('admin', 'yb_lead_apply_set', { id: N1.id, week: 3, done: false }))?.applied, 1, 'and can be undone');
denied(await rpc('kid', 'yb_lead_apply_set', { id: N1.id, week: 12, done: true }), 'the candidate does not record applications');
eq(val(await rpc('admin', 'yb_lead_final', { id: N1.id, practical_ok: true, safety_ok: true, practical_note: 'قاد نشاطًا 40 دقيقة', medal: true })), { ok: true, score: 81, result: 'pass' },
  '81% + practical + safety -> pass');
eq(val(await rpc('admin', 'yb_lead_final', { id: N2.id, practical_ok: true, safety_ok: true, medal: true })), { ok: true, score: 70, result: 'fail' }, '70% -> not yet (75% needed)');
eq(val(await rpc('admin', 'yb_lead_final', { id: N3.id, practical_ok: false, safety_ok: true })), { ok: true, score: 80, result: 'fail' }, '80% without the practical test -> not yet');
const cs = (await owner('select full_name, result, medal from public.yb_lead_cands order by full_name')).rows;
eq(cs.find((c) => c.full_name === 'زيد محمود').medal, false, 'no medal without a pass');
eq(cs.find((c) => c.full_name === 'يوسف علي حسن').medal, true, 'the medal for the one who passed');
const lm = val(await rpc('kid', 'yb_lead_mine'));
eq([lm.applied, lm.pages?.length], [[8], 1], 'Yusuf sees his applications and his pages');
eq([lm.result, lm.medal, lm.evals.length, lm.attended], ['pass', true, 2, [1, 2]], 'Yusuf sees his result, medal, evaluations and attendance');
ok(!('email' in lm), 'the candidate\'s own view has no e-mail column');
eq((await notes('kid', 'lead_result')).map((d) => d.result), ['pass'], 'Yusuf is told his result');
eq(val(await rpc('other', 'yb_lead_mine')), null, 'an account with no candidacy sees nothing');
eq(val(await rpc('s1', 'yb_my_data')).leaders_programme?.[0]?.result, 'fail', 'the data download carries the candidacy');

section('a new season does not touch the programmes');
const before = (await owner('select (select count(*) from public.yb_lead_cands)::int c, (select count(*) from public.yb_strong_apps)::int a')).rows[0];
await owner('delete from public.teams');
const after = (await owner('select (select count(*) from public.yb_lead_cands)::int c, (select count(*) from public.yb_strong_apps)::int a')).rows[0];
eq(after, before, 'clearing the season\'s teams keeps the candidates (names kept as written) and the forms');

section('finishing and deleting a round');
eq(val(await rpc('admin', 'yb_prog_round_delete', { id: R2.round.id, confirm: R2.round.title }))?.error, 'round_running', 'a running round cannot be deleted');
eq(val(await rpc('admin', 'yb_prog_round_status', { kind: 'leaders', status: 'done' }))?.ok, true, 'running -> done');
const la = val(await rpc('admin', 'yb_lead_admin'));
eq([la.round, la.done[0]?.passed, la.done[0]?.ready?.map((r) => r.full_name)], [null, 1, ['يوسف علي حسن']], 'the list of those ready for new teams');
eq(val(await rpc('anon', 'yb_prog_public')).leaders, null, 'a finished round is no longer public');
eq(val(await rpc('kid', 'yb_lead_mine'))?.result, 'pass', 'the candidate still sees the result (and the certificate)');
eq(val(await rpc('admin', 'yb_lead_eval_save', { id: N1.id, week: 3, c1: 1, c2: 1, c3: 1, c4: 1 }))?.error, 'not_running', 'a finished round is read-only');
eq(val(await rpc('admin', 'yb_prog_round_delete', { id: R2.round.id, confirm: 'خطأ' }))?.error, 'confirm_mismatch', 'deleting needs the title typed');
eq(val(await rpc('admin', 'yb_prog_round_delete', { id: R2.round.id, confirm: R2.round.title }))?.ok, true, 'the admin deletes the finished round');
eq((await owner('select count(*)::int n from public.yb_lead_cands')).rows[0].n, 0, '…with its candidates and evaluations');
eq(val(await rpc('admin', 'yb_prog_round_save', { p: { kind: 'leaders', title: 'المرحلة الثانية — الدفعة الثانية' } }))?.ok, true, 'and a new round can start');

finish(t0, 120);
