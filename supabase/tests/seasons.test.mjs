// Yanabee backend — tests for migration 0033 (seasons): season one exists, teams belong to it, closing keeps a public
// archive without children's names and a personal history per account, the season's files can be removed only
// between seasons, and starting the next season clears the season's data and keeps the rest. Applies 0001 -> 0033.
// Run:  node supabase/tests/seasons.test.mjs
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
const M = readMigration('0033_yb_seasons.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql', '0028_yb_ads.sql',
  '0029_yb_prefs_more.sql', '0030_yb_ads_side_video.sql', '0031_yb_fk_indexes.sql', '0032_yb_feedback_mosques.sql']) await E.db.exec(readMigration(f));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
await signUp('admin', Y('member', 'المشرف العام'));
await owner("select public.set_admin('admin@example.test')");
for (const [k, r, n] of [['la', 'leader', 'قائد النور'], ['lb', 'leader', 'قائد الأمل'], ['ma', 'member', 'سالم أحمد العلي'], ['mb', 'member', 'زيد محمود'],
  ['pa', 'parent', 'ولي سالم'], ['lz', 'leader', 'قائد الموسم الجديد']]) await signUp(k, Y(r, n));
async function team(who, name) {
  const r = await as(who, 'insert into public.teams (name, area) values ($1, $2) returning *', [name, 'حي الزهور']);
  if (r.error) return { error: r.error };
  const t = r.rows[0];
  for (const k of ['سالم أحمد العلي', 'يوسف علي حسن', 'عمر حسن', 'زيد محمود', 'خالد سعيد']) await owner('insert into public.team_members (team_id, full_name, age) values ($1, $2, 12)', [t.id, k]);
  return t;
}
const TA = await team('la', 'فريق النور');            // registered before seasons existed
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0033 is ASCII only');
await E.db.exec(M);
ok(true, '0033 runs twice without error (idempotent)');
const err = (r) => val(r)?.error;

section('season one');
const S1 = (await owner("select * from public.yb_seasons")).rows;
eq(S1.map((s) => [s.code, s.status, s.programme, s.title]), [['2026-saff', 'current', 'quran', 'المسابقة الأولى: سورة الصف']], 'one season, current: the Surat as-Saff competition');
eq((await owner('select season_id from public.teams where id = $1', [TA.id])).rows[0].season_id, S1[0].id, 'a team from before seasons belongs to season one');
const TB = await team('lb', 'فريق الأمل');
eq((await owner('select season_id from public.teams where id = $1', [TB.id])).rows[0].season_id, S1[0].id, 'a new team joins the current season by itself');
const pubS = val(await rpc('anon', 'yb_seasons_public', {}));
eq([pubS.current?.code, pubS.past.length], ['2026-saff', 0], 'a visitor sees the current season and no past one yet');
denied(await as('anon', 'select * from public.yb_seasons'), 'a visitor cannot read the seasons table directly');
denied(await as('ma', 'select * from public.yb_season_history'), 'nobody reads the history table directly');

section('what the season recorded');
await owner("update public.teams set status = 'approved', waitlist = false where id = any($1)", [[TA.id, TB.id]]);
const mem = async (t, name) => (await owner('select id from public.team_members where team_id = $1 and full_name = $2', [t.id, name])).rows[0].id;
eq(val(await rpc('ma', 'join_team', { code: TA.join_code, member_name: 'سالم أحمد العلي' }))?.ok, true, 'a member joins team A');
eq(val(await rpc('mb', 'join_team', { code: TB.join_code, member_name: 'زيد محمود' }))?.ok, true, 'another member joins team B');
eq(val(await rpc('pa', 'link_child', { code: TA.join_code, child_name: 'سالم أحمد العلي' }))?.ok, true, 'a parent asks to follow their child');
const reqA = val(await rpc('la', 'yb_link_requests_team', {}));
eq(val(await rpc('la', 'yb_link_answer', { id: reqA[0].id, accept: true }))?.linked, true, 'and the leader confirms (0026)');
const aSalem = await mem(TA, 'سالم أحمد العلي');
await owner('insert into public.yb_hifz_marks (user_id, ayahs) values ($1, $2)', [U.ma.id, [1, 2, 3, 4, 5]]);
await owner("insert into public.yb_deed_days (user_id, day) values ($1, current_date), ($1, current_date - 1)", [U.ma.id]);
await owner(`insert into public.yb_pledges (user_id, team_id, week, field, body, done, done_at) values ($1, $2, current_date - ((extract(dow from current_date)::int + 1) % 7), 'home', 'أساعد في البيت', true, now())`, [U.ma.id, TA.id]);
eq(val(await rpc('admin', 'yb_honour_give', { kind: 'medal', axis: 'hifz', team_id: TA.id, member_id: aSalem, reason: 'حفظ متميز' }))?.ok, true, 'an honour for the member');
eq(val(await rpc('admin', 'yb_honour_give', { kind: 'leader', team_id: TA.id, reason: 'قيادة متميزة' }))?.ok, true, 'and one for the leader');
await owner("update public.yb_settings set value = 'true'::jsonb where key = 'results_published'");
await owner("insert into public.yb_week_themes (week, title, body) values (current_date - ((extract(dow from current_date)::int + 1) % 7), 'الصدق', 'نصدق')");
await owner("insert into public.yb_places (name, kind) values ('مسجد النور', 'mosque')");
await owner("insert into storage.buckets (id, name) values ('yanabee-feed', 'yanabee-feed'), ('yanabee-submissions', 'yanabee-submissions'), ('yanabee-avatars', 'yanabee-avatars') on conflict (id) do nothing");
await owner(`insert into storage.objects (bucket_id, name) values ('yanabee-feed', $1), ('yanabee-submissions', $2), ('yanabee-avatars', $3)`,
  [`${U.la.id}/p1/a.jpg`, `${TA.id}/s1/b.jpg`, `${U.ma.id}/me.jpg`]);

section('the admin\'s view');
for (const [fn, args] of [['yb_season_admin', {}], ['yb_season_files', {}], ['yb_season_close', { confirm: '2026-saff' }],
  ['yb_season_start', { p: JSON.stringify({ code: 'x2027', title: 'موسم', confirm: 'x2027', exported: true }) }], ['yb_season_edit', { p: JSON.stringify({ title: 'عنوان', programme: 'quran' }) }]]) {
  denied(await rpc('la', fn, args), `a leader cannot call ${fn}`);
  denied(await rpc('anon', fn, args), `a visitor cannot call ${fn}`);
}
const A0 = val(await rpc('admin', 'yb_season_admin', {}));
eq([A0.current?.code, Number(A0.approved), Number(A0.participants), Number(A0.accounts), A0.published, Number(A0.files)], ['2026-saff', 2, 12, 5, true, 2],
  'the admin sees the season: 2 teams, 12 participants (the leaders count as members), 5 accounts that took part, results published, 2 season files (not the avatar)');
eq(err(await rpc('admin', 'yb_season_start', { p: JSON.stringify({ code: 'x2027', title: 'موسم جديد', confirm: 'x2027', exported: true }) })), 'season_open', 'a new season cannot start while one is open');
eq((await as('admin', "delete from storage.objects where bucket_id = 'yanabee-submissions' returning name")).rows?.length || 0, 0, 'while the season runs, the admin cannot delete a team\'s project file');
eq(val(await rpc('admin', 'yb_season_edit', { p: JSON.stringify({ title: 'المسابقة الأولى: سورة الصف', programme: 'quran', starts_on: '2026-11-15', ends_on: '2027-01-31' }) }))?.ok, true, 'the admin corrects the season\'s details');
eq(err(await rpc('admin', 'yb_season_edit', { p: JSON.stringify({ title: 'عنوان', programme: 'quran', starts_on: '2027-02-01', ends_on: '2027-01-01' }) })), 'invalid_data', 'an end before the start is refused');

section('closing the season');
eq(err(await rpc('admin', 'yb_season_close', { confirm: 'wrong' })), 'confirm_mismatch', 'the wrong code is refused');
const C = val(await rpc('admin', 'yb_season_close', { confirm: '2026-saff' }));
eq([C?.ok, Number(C?.history)], [true, 5], 'the right code closes it: 5 lines of history (2 members, 2 leaders, 1 parent)');
const hist = async (who) => (await owner('select h.*, s.code from public.yb_season_history h join public.yb_seasons s on s.id = h.season_id where user_id = $1 order by role', [U[who].id])).rows;
const hm = (await hist('ma'))[0];
eq([hm.role, hm.team_name, hm.ayahs, hm.deed_days, hm.pledges_kept, hm.honours.length, typeof hm.rank], ['member', 'فريق النور', 5, 2, 1, 1, 'number'],
  'the member keeps the team, the place, the ayahs, the days, the promise kept and the honour');
const hl = (await hist('la'))[0];
eq([hl.role, hl.team_name, hl.honours.length], ['leader', 'فريق النور', 1], 'the leader keeps the team and the leader\'s honour');
const hp = (await hist('pa'))[0];
eq([hp.role, hp.children.map((c) => [c.first_name, c.team_name])], ['parent', [['سالم', 'فريق النور']]], 'the parent keeps the child\'s first name and team, not the full name');
const P1 = val(await rpc('anon', 'yb_seasons_public', {}));
const arc = P1.past[0]?.archive;
eq([P1.current, P1.past.length, arc.teams.length, arc.standings.length, Number(arc.totals.ayahs), arc.published], [null, 1, 2, 2, 5, true],
  'a visitor sees the closed season: the teams, the standings, the totals');
const arcText = JSON.stringify(P1);
ok(!/سالم|زيد|يوسف|عمر|خالد/.test(arcText), 'the public archive holds no child\'s name');
ok(arc.honours.some((h) => h.team === 'فريق النور' && h.kind === 'medal' && Number(h.count) === 1), 'honours are counted per team, without names');
eq((await owner("select count(*)::int n from public.yb_notifications where kind = 'season_closed'")).rows[0].n, 5, 'everyone with a line of history is told');
eq(err(await rpc('admin', 'yb_season_close', { confirm: '2026-saff' })), 'no_season', 'a closed season cannot be closed again');

section('between seasons');
const mine = val(await rpc('ma', 'yb_my_seasons', {}));
eq(mine.map((x) => [x.code, x.role, x.team_name]), [['2026-saff', 'member', 'فريق النور']], 'the member sees their own season in «مواسمي»');
eq(val(await rpc('mb', 'yb_my_seasons', {})).length, 1, 'each account sees only its own line');
ok((await team('lz', 'فريق مبكر')).error?.includes('no_season'), 'no team can register between seasons');
eq((await owner('select count(*)::int n from public.teams')).rows[0].n, 2, 'the season\'s data is still there until the next season starts');
const files = val(await rpc('admin', 'yb_season_files', {}));
eq(files.map((f) => f.bucket).sort(), ['yanabee-feed', 'yanabee-submissions'], 'the admin gets the list of season files (not the avatars)');
eq(err(await rpc('admin', 'yb_season_start', { p: JSON.stringify({ code: 'q2027-jumua', title: 'الموسم الثاني', programme: 'quran', confirm: 'q2027-jumua', exported: true }) })), 'files_left',
  'the next season waits while season files remain');
eq((await as('la', "delete from storage.objects where bucket_id = 'yanabee-submissions' returning name")).rows?.length || 0, 0, 'a leader still cannot delete them');
eq((await as('admin', "delete from storage.objects where bucket_id in ('yanabee-feed', 'yanabee-submissions') returning name")).rows?.length, 2, 'between seasons the admin deletes them');
eq((await as('admin', "delete from storage.objects where bucket_id = 'yanabee-avatars' returning name")).rows?.length || 0, 0, 'but not the members\' own pictures');

section('starting the next season');
const start = (p) => rpc('admin', 'yb_season_start', { p: JSON.stringify(p) });
const NEXT = { code: 'q2027-jumua', title: 'الموسم الثاني: سورة الجمعة', programme: 'quran', starts_on: '2027-10-01', ends_on: '2028-01-31', confirm: 'q2027-jumua', exported: true };
eq(err(await start({ ...NEXT, confirm: 'q2027' })), 'confirm_mismatch', 'the new code must be typed again');
eq(err(await start({ ...NEXT, exported: false })), 'export_first', 'and the admin must say the Excel copy was downloaded');
eq(err(await start({ ...NEXT, code: '2026-saff', confirm: '2026-saff' })), 'duplicate', 'a code cannot be used twice');
eq(err(await start({ ...NEXT, code: 'Bad Code!', confirm: 'Bad Code!' })), 'invalid_data', 'a code with spaces or capitals is refused');
eq(err(await start({ ...NEXT, programme: 'chess-club' })), 'invalid_data', 'an unknown programme is refused');
const N = val(await start(NEXT));
eq([N?.ok, N?.season?.code, N?.season?.status], [true, 'q2027-jumua', 'current'], 'the next season starts');
const count = async (t) => (await owner(`select count(*)::int n from public.${t}`)).rows[0].n;
const gone = {};
for (const t of ['teams', 'team_members', 'parent_links', 'yb_hifz_marks', 'yb_deed_days', 'yb_pledges', 'yb_honours', 'yb_week_themes']) gone[t] = await count(t);
eq(Object.values(gone).every((n) => n === 0), true, 'the season\'s data is cleared: ' + JSON.stringify(gone));
const kept = {};
for (const t of ['profiles', 'yb_season_history', 'yb_places', 'audit_log']) kept[t] = await count(t);
ok(kept.profiles === 7 && kept.yb_season_history === 5 && kept.yb_places === 1 && kept.audit_log > 0, 'accounts, history, places and the audit log stay: ' + JSON.stringify(kept));
eq((await owner("select value from public.yb_settings where key = 'results_published'")).rows[0].value, false, 'the results are no longer published');
const TZ = await team('lz', 'فريق الجمعة');
eq((await owner('select season_id from public.teams where id = $1', [TZ.id])).rows[0].season_id, N.season.id, 'a new team joins the new season');
const P2 = val(await rpc('anon', 'yb_seasons_public', {}));
eq([P2.current?.code, P2.past.map((s) => s.code)], ['q2027-jumua', ['2026-saff']], 'a visitor sees the new season and the archive of the first');

section('privacy');
const data = val(await rpc('ma', 'yb_my_data', {}));
eq(data.seasons?.map((s) => [s.team, s.ayahs]), [['فريق النور', 5]], 'the data download carries the member\'s history');
ok(data.profile && Array.isArray(data.feedback) && 'survey_answer' in data, 'and everything it carried before');
await owner('delete from public.profiles where id = $1', [U.ma.id]);
eq((await owner('select count(*)::int n from public.yb_season_history where user_id = $1', [U.ma.id])).rows[0].n, 0, 'a deleted account takes its history with it');

finish();
