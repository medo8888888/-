// Yanabee backend: tests for migration 0037 (a team enters only when the admin agrees; each member writes their own
// details). Applies 0001 -> 0037.   Run:  node supabase/tests/entries.test.mjs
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
const files = readdirSync(MIGRATIONS_DIR).filter(f => /^00\d\d_yb_|^0001_yanabee/.test(f) && f < '0038').sort();
for (const f of files) await E.db.exec(readMigration(f));
const M = readMigration('0037_yb_entries.sql');
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M) && files.length === 37, '0037 runs twice, ASCII only, after all 36 before it', String(files.length));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
for (const [k, r, n] of [['admin', 'member', 'Admin'], ['off', 'member', 'Officer'], ['la', 'leader', 'Leader A'], ['lb', 'leader', 'Leader B'], ['kid', 'member', 'Kid'], ['par', 'parent', 'Parent']]) await signUp(k, Y(r, n));
await owner("select public.set_admin('admin@example.test')");
await rpc('admin', 'set_user_role', { target: U.off.id, new_role: 'officer' });
await rpc('admin', 'yb_set_officer', { target: U.off.id, competition: 'registration', assign: true });

// a call from a client address (the gateway's header)
const from = async (who, fn, args, addr = '10.0.0.1') => {
  const ks = Object.keys(args), ps = ks.map(k => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  return val(await as(who, `select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}${k === 'p' ? '::jsonb' : ''}`).join(', ')}) as r from (select set_config('request.headers', $${ks.length + 1}, true)) h`,
    [...ps, JSON.stringify({ 'cf-connecting-ip': addr })]));
};
const one = async (sql, p = []) => (await owner(sql, p)).rows[0];
const form = (o = {}) => ({ team: 'Team Dawn', leader: 'Khalid Saeed', age: 19, phone: '0530 517 5431', area: 'Salam', pledges: true, ...o });
const PH = '+90 530 517 54 31';

section('asking: no team exists until the admin agrees');
const a = await from('anon', 'yb_entry_ask', { p: form() });
ok(a?.ok && /^[A-HJKMNP-Z2-9]{8}$/.test(a.ref) && a.entry.status === 'asked', 'a visitor without an account asks and gets a request number', JSON.stringify(a));
eq((await one('select count(*)::int n from public.teams')).n, 0, 'nothing is in the teams yet');
eq((await one('select public.yb_registration_stats() r')).r.registered, 0, 'and the public count did not move');
eq((await one("select count(*)::int n from public.yb_notifications where kind = 'entry_asked' and user_id = $1", [U.admin.id])).n, 1, 'the admin is told');
eq((await from('anon', 'yb_entry_ask', { p: form({ phone: PH }) })).ref, a.ref, 'the same request twice keeps one number');
for (const [bad, o] of [['bad_team_name', { team: 'x' }], ['bad_leader', { leader: '' }], ['bad_age', { age: 'x' }], ['bad_phone', { phone: '12' }], ['bad_email', { email: 'x' }], ['pledges_required', { pledges: false }], ['team_name_taken', { phone: '0999 111 2222' }]])
  eq((await from('anon', 'yb_entry_ask', { p: form({ ...(bad === 'team_name_taken' ? {} : { team: 'Other' }), ...o }) }, '10.1.0.' + bad.length)).error, bad, 'refused: ' + bad);
eq((await from('kid', 'yb_entry_ask', { p: form({ team: 'Kids' }) }, '10.2.0.1')).error, 'wrong_role', 'a member account does not lead a team');
for (let i = 0; i < 5; i++) await from('anon', 'yb_entry_ask', { p: form({ team: 'x' }) }, '10.3.0.1');
eq((await from('anon', 'yb_entry_ask', { p: form({ team: 'Flood' }) }, '10.3.0.1')).error, 'rate_limited', 'a flood from one address stops');

section('waiting');
const t1 = await from('anon', 'yb_track_request', { ref: 'yn-' + a.ref, phone: PH });
ok(t1.ok && t1.entry.status === 'asked' && !t1.team && !JSON.stringify(t1).includes('0530'), 'the leader follows the request by number and phone; no phone comes back');
eq((await from('anon', 'yb_track_request', { ref: a.ref, phone: '0530 000 0000' })).error, 'not_found', 'a wrong phone learns nothing');

section('only the admin decides');
const list = val(await rpc('admin', 'yb_entry_list'));
ok(list.length === 1 && list[0].leader === 'Khalid Saeed' && list[0].phone, 'the admin sees who asks and how to call them');
for (const who of ['anon', 'la', 'kid', 'par', 'off']) {
  denied(await rpc(who, 'yb_entry_list'), who + ' cannot read the requests');
  denied(await rpc(who, 'yb_entry_decide', { id: list[0].id, accept: true }), who + ' cannot let a team in');
}
for (const who of ['anon', 'la', 'off', 'admin']) denied(await as(who, 'select * from public.yb_entries'), who + ' cannot read the table directly');
const d = val(await rpc('admin', 'yb_entry_decide', { id: list[0].id, accept: true }));
ok(d?.ok && d.status === 'accepted' && d.waitlist === false, 'the admin agrees: the team is in, with a place', JSON.stringify(d));
const T = await one('select * from public.teams where id = $1', [d.team_id]);
eq([T.name, T.status, T.leader_id, T.waitlist, T.ref_code], ['Team Dawn', 'draft', null, false, a.ref], 'it is a draft with the same request number, and it is not the admin\'s team');
eq((await owner('select full_name, age, is_leader from public.team_members where team_id = $1', [d.team_id])).rows, [{ full_name: 'Khalid Saeed', age: 19, is_leader: true }], 'the leader is its first member');
eq((await one('select count(*)::int n from public.yb_entries')).n, 0, 'the request row is gone');
eq(val(await rpc('admin', 'yb_entry_decide', { id: list[0].id, accept: true }))?.error, 'not_found', 'agreeing twice does nothing');
eq((await one('select public.yb_registration_stats() r')).r.registered, 1, 'now the public count moves');
for (const who of ['anon', 'la', 'admin']) denied(await as(who, "insert into public.teams (name) values ('Side door')"), who + ' cannot insert a team past the request');
const old = await from('anon', 'yb_register_team', { p: { team: 'Old Page', leader: 'Old Leader', phone: '0530 444 5555', pledges: true, members: [{ name: 'Old Leader', age: 20, contact: '1' }] } }, '10.7.0.1');
ok(old.ok && old.ref && (await one("select status from public.yb_entries where team = 'Old Page'")).status === 'asked' && !(await one("select 1 x from public.teams where name = 'Old Page'")), 'a page saved before the change sends a request too, not a team');
await owner("delete from public.yb_entries where team = 'Old Page'");

section('each member writes their own details');
const code = T.join_code;
{ const k = await from('anon', 'yb_join_look', { code: code.toLowerCase() }); eq([Object.keys(k).sort().join(), k.team, k.members, k.state], ['max,members,ok,state,team', 'Team Dawn', 1, 'open'], 'the link shows the team and how many wrote, no names'); }
eq((await from('anon', 'yb_join_look', { code: 'ZZZZZZ' })).error, 'team_not_found', 'a wrong code opens nothing');
const W = (name, age, o = {}, who = 'anon') => from(who, 'yb_join_write', { code, p: { name, age, phone: '0530 222 0000', guardian: age < 18 ? 'Abu ' + name : null, ...o } });
eq((await W('Salem Ahmad', 12, { guardian: '' })).error, 'guardian_required', 'under 18 needs a guardian');
eq([(await W('S', 12)).error, (await W('Salem Ahmad', 2)).error, (await W('Salem Ahmad', 12, { phone: '1' })).error], ['bad_member', 'bad_age', 'bad_contact'], 'name, age and phone are checked');
const w1 = await W('Salem  Ahmad', 12);
ok(w1.ok && w1.members === 2 && w1.minor && !w1.linked, 'a child writes, with the guardian', JSON.stringify(w1));
eq((await one("select consent_status s, guardian_name g from public.team_members where full_name = 'Salem Ahmad'")), { s: 'pending', g: 'Abu Salem  Ahmad'.replace('  ', ' ') }, 'the paper consent is still owed');
eq((await W('salem ahmad', 12)).error, 'duplicate_member', 'the same name twice is refused');
ok((await W('Kid Nour', 14, {}, 'kid')).linked, 'a signed-in member is linked at once');
eq((await one("select user_id u from public.team_members where full_name = 'Kid Nour'")).u, U.kid.id, 'to their own account');
ok(!(await W('Omar Hasan', 20, {}, 'par')).linked, 'a parent account is never taken for the member');

section('the leader follows, corrects and sends');
let f = await from('anon', 'yb_track_request', { ref: a.ref, phone: PH });
eq(f.fill.members.map(m => m.name), ['Khalid S.', 'Salem A.', 'Kid N.', 'Omar H.'], 'the leader sees who wrote: first name and an initial');
eq(f.fill.code, code, 'and the code to share');
const id = n => f.fill.members.find(m => m.name.startsWith(n))?.id;
const send = (o = {}) => from('anon', 'yb_entry_send', { ref: a.ref, phone: PH, reciter: id('Salem'), reserve: id('Kid'), chess: id('Khalid'), ...o });
eq((await send()).error, 'members_count_invalid', 'four are not enough');
eq((await from('anon', 'yb_entry_drop', { ref: a.ref, phone: '0999 999 9999', member_id: id('Omar') })).error, 'not_found', 'a stranger removes nobody');
eq((await from('anon', 'yb_entry_drop', { ref: a.ref, phone: PH, member_id: id('Khalid') })).error, 'not_found', 'the leader\'s own line stays');
ok((await from('anon', 'yb_entry_drop', { ref: a.ref, phone: PH, member_id: id('Omar') })).ok, 'a wrong line is removed');
for (const n of ['Omar Hasan', 'Zaid Mahmoud', 'Ali Yasin', 'Majd Fares']) await W(n, 21);
eq((await W('Eighth One', 21)).error, 'team_full', 'seven at most');
eq((await from('anon', 'yb_join_look', { code })).state, 'full', 'and the link says so');
f = await from('anon', 'yb_track_request', { ref: a.ref, phone: PH });
eq([(await send({ reserve: id('Salem') })).error, (await send({ chess: U.kid.id })).error], ['same_reciters', 'bad_nominee'], 'the two reciters differ, and nominees are members');
const s = await send();
ok(s.ok && s.team.status === 'submitted' && s.team.roles.reciter && s.team.roles.reserve && s.team.roles.chess, 'the team goes to the final check', JSON.stringify(s));
ok((await one("select count(*)::int n from public.yb_notifications where kind = 'team_submitted'")).n === 2, 'the admin and the registration officer are told, as before');
eq([(await W('Late One', 21)).error, (await send()).error, (await from('anon', 'yb_join_look', { code })).state], ['roster_locked', 'roster_locked', 'closed'], 'after sending, the list is closed');
ok(!(await from('anon', 'yb_track_request', { ref: a.ref, phone: PH })).fill, 'and the names and the code are no longer shown');
await rpc('admin', 'yb_review_team', { team_id: T.id, decision: 'return', note: 'one phone is wrong' });
ok((await from('anon', 'yb_track_request', { ref: a.ref, phone: PH })).fill, 'sent back for a change: open again');
ok((await send()).ok && val(await rpc('off', 'yb_review_team', { team_id: T.id, decision: 'approve' })).ok, 'sent again, and approved as before');

section('a leader with an account');
const b = await from('la', 'yb_entry_ask', { p: form({ team: 'Team Noon', phone: '0530 333 4444' }) }, '10.4.0.1');
eq(val(await rpc('la', 'yb_entry_mine')).status, 'asked', 'the account shows the waiting request');
eq((await from('la', 'yb_entry_ask', { p: form({ team: 'Second', phone: '0530 333 4444' }) }, '10.4.0.1')).ref, b.ref, 'one request at a time');
let L = val(await rpc('admin', 'yb_entry_list'));
const no = val(await rpc('admin', 'yb_entry_decide', { id: L[0].id, accept: false, note: 'please call us' }));
eq([no.status, val(await rpc('la', 'yb_entry_mine')).note], ['declined', 'please call us'], 'a no comes with its reason');
eq((await one('select count(*)::int n from public.teams')).n, 1, 'and no team');
eq((await one("select count(*)::int n from public.yb_notifications where kind = 'entry_declined' and user_id = $1", [U.la.id])).n, 1, 'the leader is told');
ok((await from('la', 'yb_entry_ask', { p: form({ team: 'Team Noon', phone: '0530 333 4444' }) }, '10.4.0.1')).ref !== b.ref, 'asking again is possible');
L = val(await rpc('admin', 'yb_entry_list'));
const d2 = val(await rpc('admin', 'yb_entry_decide', { id: L[0].id, accept: true }));
const T2 = await one('select * from public.teams where id = $1', [d2.team_id]);
eq(T2.leader_id, U.la.id, 'agreed: the team is under the leader\'s account');
eq((await owner('select full_name, user_id from public.team_members where team_id = $1', [T2.id])).rows, [{ full_name: 'Khalid Saeed', user_id: U.la.id }], 'one line for the leader, linked');
await from('anon', 'yb_join_write', { code: T2.join_code, p: { name: 'New One', age: 20, phone: '0530 222 0000' } });
eq((await one("select data ->> 'members' m from public.yb_notifications where kind = 'member_wrote' and user_id = $1", [U.la.id])).m, '2', 'the leader hears when a member writes');
const g = await from('anon', 'yb_track_request', { ref: T2.ref_code, phone: '0530 333 4444' });
ok(g.team.claimed && !g.fill, 'a team with an account is managed from the account only');
eq((await from('anon', 'yb_entry_send', { ref: T2.ref_code, phone: '0530 333 4444', reciter: T2.id, reserve: T2.id, chess: T2.id })).error, 'already_claimed', 'not by number and phone');

section('places, and a new season');
await owner("insert into public.teams (name, status, waitlist) select 'Fill ' || i, 'draft', false from generate_series(1, 10) i");
await from('lb', 'yb_entry_ask', { p: form({ team: 'Team Late', phone: '0530 777 8888' }) }, '10.5.0.1');
L = val(await rpc('admin', 'yb_entry_list'));
eq(val(await rpc('admin', 'yb_entry_decide', { id: L[0].id, accept: true })).waitlist, true, 'the thirteenth team goes on the reserve list');
await from('anon', 'yb_entry_ask', { p: form({ team: 'Old Ask', phone: '0530 999 8888' }) }, '10.6.0.1');
await owner("update public.yb_seasons set status = 'closed'");
eq((await from('anon', 'yb_entry_ask', { p: form({ team: 'Between', phone: '0530 999 7777' }) }, '10.6.0.1')).error, 'no_season', 'between seasons nobody can ask');
await owner("insert into public.yb_seasons (code, title, programme, status) values ('next-one', 'Next one', 'green', 'current')");
eq((await one('select count(*)::int n from public.yb_entries')).n, 0, 'a new season starts with no old requests');
finish();
