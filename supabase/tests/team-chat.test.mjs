// Yanabee backend: tests for migration 0039 (a room for each team: text, pictures, stickers, voice notes).
// Run:  node supabase/tests/team-chat.test.mjs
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
for (const f of readdirSync(MIGRATIONS_DIR).filter(f => (/^00\d\d_yb_|^0001_yanabee/.test(f)) && f < '0040').sort()) await E.db.exec(readMigration(f));
const M = readMigration('0039_yb_team_chat.sql');
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0039 runs twice, ASCII only');

for (const [k, r, n] of [['admin', 'member', 'Admin'], ['off', 'member', 'Officer'], ['la', 'leader', 'Leader A'], ['lb', 'leader', 'Leader B'],
  ['ma', 'member', 'Salem Ahmad'], ['mz', 'member', 'Zaid Omar'], ['mb', 'member', 'Bilal Said'], ['pa', 'parent', 'Father A']]) await signUp(k, { app: 'yanabee', role: r, full_name: n });
await owner("select public.set_admin('admin@example.test')");
await rpc('admin', 'set_user_role', { target: U.off.id, new_role: 'officer' });
const team = async (l, n) => (await owner('insert into public.teams (name, leader_id) values ($1, $2) returning id', [n, U[l].id])).rows[0].id;
const A = await team('la', 'Team Dawn'), B = await team('lb', 'Team Hope');
const member = async (t, k, n, c) => (await owner('insert into public.team_members (team_id, full_name, age, user_id, consent_status) values ($1, $2, 13, $3, $4) returning id', [t, n, U[k].id, c])).rows[0].id;
const sal = await member(A, 'ma', 'Salem Ahmad', 'received');
await member(A, 'mz', 'Zaid Omar', 'pending');
await member(B, 'mb', 'Bilal Said', 'received');
await owner('insert into public.parent_links (parent_id, member_id) values ($1, $2)', [U.pa.id, sal]);
const slow = () => owner("update public.yb_team_msgs set created_at = created_at - interval '10 seconds' where true");
const post = async (who, a) => { await slow(); return rpc(who, 'yb_team_chat_post', { team_id: A, ...a }); };
const room = async (who, t = A) => val(await rpc(who, 'yb_team_chat', { team_id: t }));
const err = r => val(r)?.error;
const notes = async (who, kind) => (await owner('select count(*)::int n from public.yb_notifications where user_id = $1 and kind = $2 and read_at is null', [U[who].id, kind])).rows[0].n;
const file = (t, who, ext, n = 1) => `${t}/${U[who].id}/00000000-0000-4000-8000-${String(n).padStart(12, '0')}.${ext}`;
const put = (who, name) => as(who, "insert into storage.objects (bucket_id, name) values ('yanabee-chat', $1)", [name]);
const seesFile = async (who, name) => ((await as(who, "select name from storage.objects where bucket_id = 'yanabee-chat' and name = $1", [name])).rows || []).length === 1;

section('who is in the room');
eq([(await room('la')).role, (await room('ma')).role, (await room('pa')).role, (await room('admin')).role], ['leader', 'member', 'parent', 'admin'], 'the leader, a member, a linked parent and the admin are in');
for (const w of ['lb', 'mb', 'off', 'anon']) denied(await rpc(w, 'yb_team_chat', { team_id: A }), w + ' is not in this room');
for (const t of ['yb_team_msgs', 'yb_team_msg_reports', 'yb_team_msg_reads', 'yb_team_chat_conf']) denied(await as('ma', `select * from public.${t}`), t + ' is not read directly');
denied(await rpc('ma', 'yb_tchat_role', { t: A }), 'the helper is not callable');
eq([(await room('ma')).block, (await room('mz')).block, (await room('pa')).block], [null, 'consent_needed', 'chat_read_only'], 'a member writes once the guardian consented; a parent only reads');

section('writing');
eq(val(await post('ma', { kind: 'text', body: ' salam ' }))?.ok, true, 'a member writes');
eq(err(await rpc('ma', 'yb_team_chat_post', { team_id: A, kind: 'text', body: 'again' })), 'too_fast', 'a second message at once waits');
eq([await notes('la', 'team_chat'), await notes('mz', 'team_chat'), await notes('ma', 'team_chat'), await notes('pa', 'team_chat')], [1, 1, 0, 0], 'the leader and the members are told, not the writer nor the parents');
await post('ma', { kind: 'text', body: 'more' });
eq(await notes('la', 'team_chat'), 1, 'and only once until they open the room');
eq(val(await rpc('la', 'yb_team_chat_unread', { team_id: A })), 2, 'two unread');
await rpc('la', 'yb_team_chat_seen', { team_id: A, last_id: (await room('la')).messages.at(-1).id });
eq([val(await rpc('la', 'yb_team_chat_unread', { team_id: A })), await notes('la', 'team_chat')], [0, 0], 'opening the room clears both');
eq(val(await rpc('lb', 'yb_team_chat_unread', { team_id: A })), 0, 'an outsider learns nothing');
eq(err(await post('mz', { kind: 'text', body: 'x' })), 'consent_needed', 'no consent, no writing');
eq(err(await post('pa', { kind: 'text', body: 'x' })), 'chat_read_only', 'a parent does not write');
denied(await post('lb', { kind: 'text', body: 'x' }), 'another team\'s leader does not write');
for (const [a, e, why] of [[{ kind: 'text', body: 'call 0530 517 5431' }, 'contact_not_allowed', 'a phone number'], [{ kind: 'text', body: '  ' }, 'invalid_data', 'an empty text'],
  [{ kind: 'text', body: 'x'.repeat(501) }, 'invalid_data', 'a text too long'], [{ kind: 'video' }, 'invalid_data', 'an unknown kind'], [{ kind: 'sticker', sticker: '<b>' }, 'invalid_data', 'a bad sticker'],
  [{ kind: 'sticker' }, 'invalid_data', 'no sticker'], [{ kind: 'image' }, 'photo_missing', 'a picture without a file']]) eq(err(await post('ma', a)), e, 'refused: ' + why);
eq(val(await post('ma', { kind: 'sticker', sticker: 'salam' }))?.ok, true, 'a sticker');

section('pictures and voice notes');
const img = file(A, 'ma', 'jpg'), voc = file(A, 'ma', 'webm', 2);
ok(!(await put('ma', img)).error && !(await put('ma', voc)).error, 'the member uploads both to their own folder');
for (const [w, n, why] of [['ma', file(A, 'la', 'jpg', 3), 'another person\'s folder'], ['ma', file(B, 'ma', 'jpg', 4), 'another team'], ['ma', file(A, 'ma', 'html', 5), 'another file type'],
  ['mz', file(A, 'mz', 'jpg', 6), 'no consent'], ['pa', file(A, 'pa', 'jpg', 7), 'a parent'], ['ma', `${A}/${U.ma.id}/../x.jpg`, 'a strange path']]) denied(await put(w, n), 'upload refused: ' + why);
ok(!(await seesFile('la', img)), 'nobody else sees a file before it is sent');
eq(val(await post('ma', { kind: 'image', path: img, body: 'our field' }))?.ok, true, 'the picture is sent with a line of text');
eq(val(await post('ma', { kind: 'voice', path: voc, secs: 12 }))?.ok, true, 'the voice note is sent');
eq(err(await post('ma', { kind: 'image', path: img })), 'invalid_data', 'one file, one message');
eq(err(await post('la', { kind: 'image', path: img })), 'photo_missing', 'nobody sends another person\'s file');
const v2 = file(A, 'ma', 'm4a', 8); await put('ma', v2);
eq([err(await post('ma', { kind: 'voice', path: v2, secs: 61 })), err(await post('ma', { kind: 'voice', path: v2 }))], ['invalid_data', 'invalid_data'], 'a voice note is 1 to 60 seconds');
eq([await seesFile('la', img), await seesFile('mz', img), await seesFile('pa', voc), await seesFile('admin', img)], [true, true, true, true], 'the room opens the files');
eq([await seesFile('lb', img), await seesFile('mb', voc), await seesFile('off', img), await seesFile('anon', img)], [false, false, false, false], 'nobody outside does');
await as('ma', "delete from storage.objects where bucket_id = 'yanabee-chat' and name = any($1)", [[img, v2]]);
eq([await seesFile('ma', img), await seesFile('ma', v2)], [true, false], 'the writer takes back an unused file, not a sent one');
eq((await owner("select public, file_size_limit::int s from storage.buckets where id = 'yanabee-chat'")).rows[0], { public: false, s: 2097152 }, 'the bucket is private, 2 MB a file');

section('names');
eq([(await room('la')).messages[0].author_name, (await room('pa')).messages[0].author_name], ['Salem Ahmad', 'Salem'], 'a parent sees first names only');

section('reports, hiding, muting');
const id = async k => (await room('admin')).messages.find(m => m.kind === k).id;
const im = await id('image'), tx = await id('text');
eq(val(await rpc('pa', 'yb_team_chat_report', { message_id: im }))?.ok, true, 'a parent reports a picture');
await rpc('pa', 'yb_team_chat_report', { message_id: im });
eq([await notes('admin', 'team_chat_report'), await notes('la', 'team_chat_report')], [1, 1], 'the admin and the leader are told once');
eq([(await room('admin')).messages.find(m => m.id === im).reports, (await room('la')).messages.find(m => m.id === im).reports, (await room('ma')).messages.find(m => m.id === im).reports], [1, 1, 0], 'the writer does not learn of it');
eq(err(await rpc('lb', 'yb_team_chat_report', { message_id: im })), 'not_found', 'an outsider cannot report');
eq(err(await rpc('ma', 'yb_team_chat_report', { message_id: im })), 'invalid_argument', 'nobody reports themselves');
const lm = val(await post('la', { kind: 'text', body: 'from the leader' })).id;
await owner("update public.yb_notifications set read_at = now() where kind = 'team_chat_report'");
await rpc('ma', 'yb_team_chat_report', { message_id: lm });
eq([await notes('admin', 'team_chat_report'), await notes('la', 'team_chat_report'), (await room('la')).messages.find(m => m.id === lm).reports], [1, 0, 0], 'a report about the leader goes to the admin only');
denied(await rpc('ma', 'yb_team_chat_hide', { message_id: lm }), 'a member cannot hide another\'s message');
denied(await rpc('pa', 'yb_team_chat_hide', { message_id: lm }), 'nor a parent');
eq(val(await rpc('la', 'yb_team_chat_hide', { message_id: im }))?.ok, true, 'the leader hides the picture');
const hidden = (await room('ma')).messages.find(m => m.id === im);
eq([hidden.hidden, hidden.path, hidden.body, await seesFile('ma', img), await seesFile('la', img), await seesFile('admin', img)], [true, null, null, false, false, true], 'its content and file are gone for the room; the admin still sees it');
denied(await rpc('la', 'yb_team_chat_hide', { message_id: im, hide: false }), 'only the admin shows it again');
eq(val(await rpc('admin', 'yb_team_chat_hide', { message_id: im, hide: false }))?.ok, true, 'the admin does');
await rpc('ma', 'yb_team_chat_hide', { message_id: tx });
const own = (await room('la')).messages.find(m => m.id === tx);
eq([own.hidden, own.by_author, own.body, (await room('admin')).messages.find(m => m.id === tx).body], [true, true, null, 'salam'], 'a writer takes back their own message; the admin keeps it');
denied(await rpc('la', 'yb_team_chat_mute', { message_id: tx, hours: 24 }), 'a leader does not mute');
eq(val(await rpc('admin', 'yb_team_chat_mute', { message_id: tx, hours: 24 }))?.ok, true, 'the admin mutes');
eq([err(await post('ma', { kind: 'text', body: 'x' })), !!(await put('ma', file(A, 'ma', 'jpg', 9))).error], ['chat_muted', true], 'a muted member neither writes nor uploads');
await rpc('admin', 'yb_chat_unmute', { target: U.ma.id });
eq(val(await post('ma', { kind: 'text', body: 'back' }))?.ok, true, 'and writes again once it is lifted');

section('the admin\'s desk');
const desk = async p => val(await rpc('admin', 'yb_team_chat_desk', p ? { p: JSON.stringify(p) } : {}));
for (const f of ['yb_team_chat_desk', 'yb_team_chat_old_files', 'yb_team_chat_purge']) denied(await rpc('la', f, {}), f + ' is the admin\'s');
eq((await desk()).rooms.map(r => [r.team, r.messages > 0, r.reports]), [['Team Dawn', true, 1], ['Team Hope', false, 0]], 'every room with its open reports');
await desk({ voice: false });
eq([(await room('ma')).images, (await room('ma')).voice, !!(await put('ma', file(A, 'ma', 'webm', 10))).error], [true, false, true], 'voice notes switched off alone');
await desk({ open: false });
eq([(await room('ma')).block, err(await post('la', { kind: 'text', body: 'x' })), (await room('ma')).messages.length > 0], ['chat_closed', 'chat_closed', true], 'rooms closed: reading stays');
eq(val(await post('admin', { kind: 'text', body: 'closed for now' }))?.ok, true, 'the admin still writes');
eq((await desk({ open: 'yes' })).error, 'invalid_data', 'a bad switch is refused');
await desk({ open: true, voice: true });

section('cleaning');
await owner("update storage.objects set created_at = now() - interval '200 days' where name = $1", [voc]);
await owner("update public.yb_team_msgs set created_at = now() - interval '200 days' where path = $1", [voc]);
await owner("insert into storage.objects (bucket_id, name, created_at) values ('yanabee-chat', $1, now() - interval '2 days')", [file(A, 'ma', 'jpg', 11)]);
eq(val(await rpc('admin', 'yb_team_chat_old_files', {})).sort(), [voc, file(A, 'ma', 'jpg', 11)].sort(), 'old files and files no message uses');
eq(val(await rpc('admin', 'yb_team_chat_purge', {})), 1, 'messages older than 180 days go');
const files = val(await rpc('admin', 'yb_season_files', {}));
eq([files.filter(f => f.bucket === 'yanabee-chat').length, val(await rpc('admin', 'yb_my_data', {})) !== undefined], [3, true], 'the season cleaning lists the chat files');
eq(val(await rpc('ma', 'yb_my_data', {})).team_chat.some(x => x.text === 'back'), true, 'a person\'s copy holds what they wrote');
await rpc('ma', 'yb_save_prefs', { p: JSON.stringify({ notify_off: ['chat'] }) });
await owner("update public.yb_notifications set read_at = now() where kind = 'team_chat'");
await post('la', { kind: 'text', body: 'news' });
eq([await notes('ma', 'team_chat'), await notes('mz', 'team_chat')], [0, 1], 'a person may turn the room\'s alerts off');
await owner('delete from public.teams where id = $1', [A]);
eq((await owner('select count(*)::int n from public.yb_team_msgs')).rows[0].n, 0, 'the room goes with its team');

finish();
