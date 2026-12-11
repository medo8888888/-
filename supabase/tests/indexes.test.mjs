// Yanabee backend — tests for migration 0031: every lookup column the pages search by has an index, the file is
// ASCII, and running it twice is harmless. Applies 0001 -> 0031 in PGlite.
// Run:  node supabase/tests/indexes.test.mjs
import { makeEnv, makeAsserts, readMigration } from './harness.mjs';

process.on('unhandledRejection', (e) => { console.log('  CRASH ' + ((e && e.stack) || e)); process.exit(1); });

const { ok, eq, section, finish } = makeAsserts();
const E = await makeEnv();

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
  create schema if not exists net;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $f$ select 1::bigint $f$;
`);
const M = readMigration('0031_yb_fk_indexes.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql', '0028_yb_ads.sql',
  '0029_yb_prefs_more.sql', '0030_yb_ads_side_video.sql']) await E.db.exec(readMigration(f));

section('0031 applies, twice');
await E.db.exec(M);
await E.db.exec(M);
ok(true, 'the migration runs twice without error');
ok(/^[\x00-\x7f]*$/.test(M), 'the migration file is ASCII only');

section('every lookup column has an index');
const HOT = [['yb_admin_task_done', 'team_id'], ['yb_ads', 'owner'], ['yb_awards', 'member_id'], ['yb_events', 'place_id'],
  ['yb_incidents', 'team_id'], ['yb_judge_conflicts', 'team_id'], ['yb_judge_scores', 'judge_id'], ['yb_link_requests', 'member_id'],
  ['yb_link_requests', 'team_id'], ['yb_match_marks', 'member_id'], ['yb_meet_present', 'member_id'], ['yb_post_reactions', 'user_id'],
  ['yb_posts', 'team_id'], ['yb_privacy_requests', 'user_id']];
const q = `select exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
  where i.indrelid = ('public.' || $1)::regclass and a.attname = $2) as has`;
for (const [t, c] of HOT) eq((await E.db.query(q, [t, c])).rows[0].has, true, `${t}.${c} is indexed (first column of an index)`);

section('no yb_ foreign key used by pages is left without an index');
const left = (await E.db.query(`select c.conrelid::regclass::text t, a.attname c from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and array_length(c.conkey, 1) = 1 and c.conrelid::regclass::text like 'yb\\_%'
    and a.attname in ('team_id', 'member_id', 'user_id', 'owner', 'place_id', 'judge_id')
    and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])`)).rows;
eq(left.map((r) => r.t + '.' + r.c).join(', '), '', 'no team/member/user/owner/place/judge foreign key is unindexed');

finish();
