// Yanabee backend: tests for migration 0038 (yb_season_start under the live API's safeupdate), and a guard over every
// function of every migration: no DELETE or UPDATE without a WHERE.   Run:  node supabase/tests/season-start.test.mjs
import { readdirSync } from 'node:fs';
import { makeEnv, makeAsserts, readMigration, MIGRATIONS_DIR } from './harness.mjs';

process.on('unhandledRejection', (e) => { console.log('  CRASH ' + ((e && e.stack) || e)); process.exit(1); });
const { ok, eq, denied, section, finish } = makeAsserts();
const E = await makeEnv();
const { U, owner, as, signUp, rpc, val } = E;
await E.db.exec(`
  create schema storage;
  create table storage.buckets (id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
    name text, owner uuid, created_at timestamptz default now(), metadata jsonb, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  grant select on storage.buckets to anon, authenticated, service_role;
  create schema if not exists net;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
  returns bigint language sql as $f$ select 1::bigint $f$;
`);
const files = readdirSync(MIGRATIONS_DIR).filter(f => /^00\d\d_yb_|^0001_yanabee/.test(f)).sort();
for (const f of files) await E.db.exec(readMigration(f));
const M = readMigration('0038_yb_season_start_fix.sql');
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0038 runs twice, ASCII only');

section('no delete or update without a where, in any function');
const bare = (src) => src.replace(/--[^\n]*/g, '').split(';').map(x => x.replace(/\s+/g, ' ').trim())
  .filter(x => (/\bdelete from\b/i.test(x) || /\bupdate (public\.)?\w+( (as )?\w+)? set\b/i.test(x)) && !/\bwhere\b/i.test(x));
eq(bare('begin delete from public.teams; update public.teams t set a = 1; delete from x where true; end').length, 2, 'the guard sees both kinds');
const fns = (await owner("select p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang where n.nspname = 'public' and l.lanname in ('plpgsql', 'sql')")).rows;
const bad = fns.flatMap(f => bare(f.prosrc).map(x => f.proname + ': ' + x.slice(0, 80)));
ok(fns.length > 200 && !bad.length, fns.length + ' functions checked', bad.join(' | '));

section('the next season starts');
for (const [k, r] of [['admin', 'member'], ['la', 'leader']]) await signUp(k, { app: 'yanabee', role: r, full_name: k });
await owner("select public.set_admin('admin@example.test')");
await owner("insert into public.teams (name, leader_id) values ('Team Dawn', $1)", [U.la.id]);
await owner("update public.yb_seasons set status = 'closed'");
const p = JSON.stringify({ code: 'q2027-next', title: 'Second season', programme: 'quran', confirm: 'q2027-next', exported: true });
denied(await rpc('anon', 'yb_season_start', { p }), 'a visitor cannot');
denied(await rpc('la', 'yb_season_start', { p }), 'a leader cannot');
eq((await owner('select count(*)::int n from public.teams')).rows[0].n, 1, 'and nothing was cleared');
const r = val(await rpc('admin', 'yb_season_start', { p }));
eq([r?.ok, r?.season?.code], [true, 'q2027-next'], 'the admin starts it');
eq((await owner('select (select count(*) from public.teams)::int t, (select count(*) from public.profiles)::int p')).rows[0], { t: 0, p: 2 }, 'the old teams are cleared, the accounts stay');

finish();
