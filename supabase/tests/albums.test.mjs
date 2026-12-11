// Yanabee backend — tests for migration 0027: a team's own links, the competition's places on a map, and photo
// albums (a leader's album waits for the admin; a team album shows only while every member said yes to photos).
// Applies 0001 -> 0027 in PGlite.
// Run:  node supabase/tests/albums.test.mjs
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
const M = readMigration('0027_yb_places_albums.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql']) await E.db.exec(readMigration(f));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
await signUp('admin', Y('member', 'المشرف العام'));
await owner("select public.set_admin('admin@example.test')");
for (const [k, r, n] of [['la', 'leader', 'قائد النور'], ['lb', 'leader', 'قائد الأمل'], ['ma', 'member', 'سالم أحمد'], ['mb', 'member', 'زيد الأمل'],
  ['pz', 'parent', 'ولي غريب']]) await signUp(k, Y(r, n));
async function team(who, name, first) {
  const t = (await as(who, 'insert into public.teams (name, area) values ($1, $2) returning *', [name, 'حي'])).rows[0];
  for (const k of [first, 'يوسف علي', 'عمر حسن', 'زيد محمود', 'بلال سعيد']) await owner('insert into public.team_members (team_id, full_name, age) values ($1, $2, 12)', [t.id, k]);
  return t;
}
const TA = await team('la', 'فريق النور', 'سالم أحمد');
const TB = await team('lb', 'فريق الأمل', 'زيد الأمل');
await owner("update public.teams set status = 'approved' where id = any($1)", [[TA.id, TB.id]]);
await owner("update public.team_members set user_id = $1 where team_id = $2 and full_name = 'سالم أحمد'", [U.ma.id, TA.id]);
await owner("update public.team_members set user_id = $1 where team_id = $2 and full_name = 'زيد الأمل'", [U.mb.id, TB.id]);
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0027 is ASCII only');
await E.db.exec(M);
ok(true, '0027 runs twice without error (idempotent)');
const notes = async (who, kind) => (await owner('select data from public.yb_notifications where user_id = $1 and kind = $2 order by id', [U[who].id, kind])).rows.map((r) => r.data);
const err = (r) => val(r)?.error;
const none = (r) => (r.rows && !r.rows.length ? { error: 'permission denied (no rows)' } : r);

// ---------------------------------------------------------------------------
section('team links');
const setL = (who, team_id, links) => rpc(who, 'yb_team_links_set', { team_id, links: JSON.stringify(links) });
eq(val(await setL('la', TA.id, { instagram: 'https://www.instagram.com/alnoor.team', youtube: 'https://youtube.com/@alnoor', website: 'https://alnoor.example.org/team' }))?.links?.map((x) => x.kind),
  ['instagram', 'youtube', 'website'], 'the leader adds the team\'s links (in a fixed order)');
eq((await notes('admin', 'team_links')).map((d) => d.team), ['فريق النور'], 'the admin is told');
await setL('la', TA.id, { x: 'https://x.com/alnoor' });
eq((await notes('admin', 'team_links')).length, 1, 'a second change soon after does not tell the admin again');
denied(await setL('lb', TA.id, { x: 'https://x.com/other' }), 'another team\'s leader cannot set them');
denied(await setL('ma', TA.id, { x: 'https://x.com/other' }), 'a member cannot set them');
for (const [k, u, why] of [
  ['instagram', 'http://instagram.com/alnoor', 'not https'],
  ['instagram', 'https://evil.example.com/alnoor', 'not instagram'],
  ['instagram', 'https://instagram.com/', 'the bare site, not a profile'],
  ['website', 'https://wa.me/966500000000', 'a phone chat link'],
  ['website', 'https://chat.whatsapp.com/AbCdEf', 'a WhatsApp group invite'],
  ['website', 'https://t.me/joinchat/xyz', 'a Telegram invite'],
  ['website', 'https://192.168.1.10/x', 'a bare IP'],
  ['website', 'https://user@evil.com/x', 'a user name in the address'],
  ['website', 'https://ok.example.com/"><script>', 'quotes and tags'],
  ['website', 'javascript:alert(1)//x', 'a script link'],
  ['tiktok', 'https://www.tiktok.com/@a b', 'a space'],
  ['phone', 'https://example.com/x', 'an unknown kind']]) {
  eq(err(await setL('la', TA.id, { [k]: u })), 'bad_link', `refused: ${why}`);
}
eq(err(await setL('la', TA.id, { instagram: 'https://instagram.com/ok', website: 'https://wa.me/1' })), 'bad_link', 'one bad link refuses the whole change');
eq(val(await rpc('anon', 'yb_team_links_get', { team_id: TA.id })).map((x) => x.kind), ['instagram', 'youtube', 'x', 'website'], 'nothing was written by the refused change');
eq(val(await setL('la', TA.id, { youtube: '' }))?.links?.map((x) => x.kind), ['instagram', 'x', 'website'], 'an empty link removes it');
eq(val(await setL('admin', TA.id, { website: '' }))?.ok, true, 'the admin can clear a link');
denied(await as('anon', 'select * from public.yb_team_links'), 'nobody reads the table directly');
denied(await as('la', 'insert into public.yb_team_links (team_id, kind, url) values ($1, $2, $3)', [TA.id, 'website', 'https://bad.example.com/x']), 'nobody writes the table directly');
const pub = val(await rpc('anon', 'yb_team_links_public', {}));
eq(pub.map((t) => [t.name, t.links.length]).sort(), [['فريق الأمل', 0], ['فريق النور', 2]], 'a visitor sees the approved teams with their links');
const TC = (await owner("insert into public.teams (name, area, status) values ('فريق مسودة', 'حي', 'draft') returning *")).rows[0];
await owner("insert into public.yb_team_links (team_id, kind, url) values ($1, 'website', 'https://draft.example.com/x')", [TC.id]);
eq([val(await rpc('anon', 'yb_team_links_get', { team_id: TC.id })), pub.some((t) => t.team_id === TC.id)], [[], false], 'a team not yet approved: its links stay hidden');
eq(val(await rpc('admin', 'yb_team_links_get', { team_id: TC.id })).length, 1, 'the admin still sees them');

// ---------------------------------------------------------------------------
section('places');
const saveP = (who, p) => rpc(who, 'yb_place_save', { p: JSON.stringify(p) });
const P1 = val(await saveP('admin', { name: 'ملعب الحي', address: 'شارع الملك فهد', map_url: 'https://maps.app.goo.gl/AbC123', kind: 'pitch' }))?.place;
eq([P1?.name, P1?.kind, P1?.active], ['ملعب الحي', 'pitch', true], 'the admin adds a place with a map link');
const P2 = val(await saveP('admin', { name: 'مسجد النور', map_url: 'https://www.google.com/maps/place/x', kind: 'mosque' }))?.place;
ok(!!P2?.id, 'a Google Maps link works');
eq(err(await saveP('admin', { name: 'ملعب الحي ' })), 'duplicate', 'the same name twice is refused');
for (const [u, why] of [['https://www.google.com/search?q=x', 'a Google search'], ['https://evil.example.com/maps', 'another site'], ['http://maps.apple.com/?q=x', 'not https']]) {
  eq(err(await saveP('admin', { name: 'مكان ' + why, map_url: u })), 'bad_link', `map link refused: ${why}`);
}
eq(err(await saveP('admin', { name: 'م' })), 'invalid_data', 'a name too short');
eq(err(await saveP('admin', { name: 'قاعة', kind: 'castle' })), 'invalid_data', 'an unknown kind');
denied(await saveP('la', { name: 'ملعبي' }), 'a leader cannot add places');
eq(val(await saveP('admin', { id: P1.id, name: 'ملعب الحي الكبير', map_url: 'https://maps.apple.com/?q=x' }))?.place?.name, 'ملعب الحي الكبير', 'the admin edits a place');
eq(val(await rpc('anon', 'yb_places_list', {})).map((p) => p.name).sort(), ['ملعب الحي الكبير', 'مسجد النور'].sort(), 'everybody sees the places');
denied(await as('anon', 'select * from public.yb_places'), 'nobody reads the table directly');

// a date picks its place
const ev = await as('admin', "insert into public.yb_events (competition, kind, title, starts_at, place_id, place) values ('football', 'match', 'مباراة', now() + interval '3 days', $1, 'نص قديم') returning id, place, place_id", [P1.id]);
eq([ev.rows?.[0]?.place, ev.rows?.[0]?.place_id === P1.id], ['ملعب الحي الكبير', true], 'a date picks a place: its name is copied');
const ev2 = await as('admin', 'update public.yb_events set place_id = $1 where id = $2 returning place, status', [P2.id, ev.rows[0].id]);
eq([ev2.rows?.[0]?.place, ev2.rows?.[0]?.status], ['مسجد النور', 'changed'], 'a new place counts as a change');
eq((await as('anon', 'select place, place_id from public.yb_events where id = $1', [ev.rows[0].id])).rows?.[0]?.place_id === P2.id, true, 'a visitor reads the place of a date');
eq(val(await rpc('admin', 'yb_place_hide', { id: P2.id, hide: true }))?.place?.active, false, 'the admin hides a place');
eq(val(await rpc('la', 'yb_places_list', {})).map((p) => p.name), ['ملعب الحي الكبير'], 'a hidden place leaves the list');
eq(val(await rpc('admin', 'yb_places_list', {})).length, 2, 'the admin still sees it');
eq((await as('admin', "update public.yb_events set note = 'ok' where id = $1 returning place", [ev.rows[0].id])).rows?.[0]?.place, 'مسجد النور', 'an old date keeps its hidden place');
ok(/invalid_place/.test((await as('admin', "insert into public.yb_events (competition, kind, title, starts_at, place_id) values ('football', 'match', 'مباراة', now(), $1)", [P2.id])).error || ''), 'a new date cannot pick a hidden place');

// ---------------------------------------------------------------------------
section('albums: a leader\'s album waits for the admin');
const saveA = (who, p) => rpc(who, 'yb_album_save', { p: JSON.stringify(p) });
const put = (who, path) => as(who, "insert into storage.objects (bucket_id, name) values ('yanabee-albums', $1) returning name", [path]);
const A1 = val(await saveA('la', { title: 'تدريب الأسبوع الأول' }))?.album;
eq([A1?.team_id, A1?.status, A1?.mine], [TA.id, 'draft', true], 'the leader makes an album for the team (a draft)');
denied(await saveA('ma', { title: 'ألبومي' }), 'a member cannot make an album');
denied(await saveA('la', { title: 'ألبوم فريق آخر', team_id: TB.id }), 'a leader cannot make one for another team');
eq((await put('la', `${A1.id}/a.jpg`)).rows?.length, 1, 'the leader uploads a photo into the album folder');
denied(await put('lb', `${A1.id}/b.jpg`), 'another leader cannot upload into it');
denied(await put('la', `${A1.id}/x/b.jpg`), 'no sub-folders');
denied(await put('la', 'not-an-album/b.jpg'), 'only into an album');
eq(val(await rpc('la', 'yb_album_photo_add', { album_id: A1.id, path: `${A1.id}/a.jpg`, caption: 'الإحماء' }))?.ok, true, 'the photo is recorded');
eq(err(await rpc('la', 'yb_album_photo_add', { album_id: A1.id, path: `${A1.id}/missing.jpg` })), 'invalid_data', 'a file that was not uploaded is refused');
eq(err(await rpc('la', 'yb_album_photo_add', { album_id: A1.id, path: `${A1.id}/a.jpg` })), 'duplicate', 'the same photo twice is refused');
const seesA1 = async (who) => (val(await rpc(who, 'yb_albums_list', {})) || []).some((a) => a.id === A1.id);
eq([await seesA1('ma'), await seesA1('mb'), await seesA1('pz')], [false, false, false], 'a draft: only its maker and the admin see it');
eq(await seesA1('admin'), true, 'the admin sees the draft');
denied(none(await as('ma', "select name from storage.objects where bucket_id = 'yanabee-albums'")), 'a member cannot read the draft photos');
eq(val(await rpc('la', 'yb_album_submit', { album_id: A1.id }))?.ok, true, 'the leader sends it for review');
eq((await notes('admin', 'album_pending')).map((d) => d.title), ['تدريب الأسبوع الأول'], 'the admin is told');
eq(err(await rpc('admin', 'yb_album_moderate', { album_id: A1.id, action: 'return' })), 'reason_required', 'returning needs a reason');
eq(val(await rpc('admin', 'yb_album_moderate', { album_id: A1.id, action: 'return', note: 'أضف صورًا أوضح' }))?.ok, true, 'the admin returns it with a note');
const back = val(await rpc('la', 'yb_albums_list', {})).find((a) => a.id === A1.id);
eq([back.status, back.review_note], ['draft', 'أضف صورًا أوضح'], 'the leader sees the note');
eq((await notes('la', 'album_returned')).map((d) => d.note), ['أضف صورًا أوضح'], 'and is told');
await rpc('la', 'yb_album_submit', { album_id: A1.id });
denied(await rpc('la', 'yb_album_moderate', { album_id: A1.id, action: 'publish' }), 'a leader cannot publish');

section('albums: photos only when the whole team said yes');
eq(val(await rpc('admin', 'yb_album_moderate', { album_id: A1.id, action: 'publish' }))?.ok, true, 'the admin publishes');
eq((await notes('ma', 'album_new')).map((d) => d.title), ['تدريب الأسبوع الأول'], 'the team is told');
eq([await seesA1('ma'), await seesA1('mb')], [false, false], 'but nobody else sees it until every member says yes to photos');
const mine = val(await rpc('la', 'yb_albums_list', {})).find((a) => a.id === A1.id);
eq(mine.hidden_for_consent, true, 'the leader is shown why it is hidden');
await owner("update public.team_members set photo_consent = 'yes' where team_id = $1", [TA.id]);
eq([await seesA1('ma'), await seesA1('mb'), await seesA1('pz')], [true, true, true], 'everyone said yes: signed-in people see it');
denied(await rpc('anon', 'yb_albums_list', {}), 'visitors cannot list albums');
eq((await as('mb', "select name from storage.objects where bucket_id = 'yanabee-albums'")).rows?.map((r) => r.name), [`${A1.id}/a.jpg`], 'a signed-in person reads the published photos');
eq((await as('anon', "select name from storage.objects where bucket_id = 'yanabee-albums'")).rows?.length ?? 0, 0, 'a visitor reads no photo');
const ph = val(await rpc('mb', 'yb_album_photos', { album_id: A1.id }));
eq([ph?.ok, ph?.photos?.map((p) => p.caption)], [true, ['الإحماء']], 'the photos of the album, with captions');
denied(none(await as('mb', "delete from storage.objects where bucket_id = 'yanabee-albums' returning name")), 'a viewer cannot delete photos');
await owner("update public.team_members set photo_consent = 'no' where team_id = $1 and full_name = 'عمر حسن'", [TA.id]);
eq([await seesA1('mb'), (await as('mb', "select name from storage.objects where bucket_id = 'yanabee-albums'")).rows?.length], [false, 0], 'one member says no: the album hides again at once');
eq(err(await rpc('mb', 'yb_album_photos', { album_id: A1.id })), 'not_found', 'and its photos cannot be listed');
await owner("update public.team_members set photo_consent = 'yes' where team_id = $1", [TA.id]);

section('albums: changing a published album');
eq((await put('la', `${A1.id}/c.jpg`)).rows?.length, 1, 'the leader adds a photo to the published album');
eq(val(await rpc('la', 'yb_album_photo_add', { album_id: A1.id, path: `${A1.id}/c.jpg` }))?.pending, true, 'it goes back to the admin');
eq(await seesA1('mb'), false, 'and waits again before others see it');
eq((await notes('admin', 'album_pending')).length, 3, 'the admin is told');
eq(val(await rpc('admin', 'yb_album_moderate', { album_id: A1.id, action: 'publish' }))?.ok, true, 'the admin publishes again');
eq([(await notes('la', 'album_published')).length, (await notes('ma', 'album_new')).length], [1, 1], 'the leader is told; the team is not told twice');
const photos = val(await rpc('la', 'yb_album_photos', { album_id: A1.id })).photos;
eq(val(await rpc('la', 'yb_album_cover', { album_id: A1.id, photo_id: photos[1].id }))?.ok, true, 'the leader picks the cover');
eq(val(await rpc('la', 'yb_albums_list', {})).find((a) => a.id === A1.id).cover, `${A1.id}/c.jpg`, 'the cover is that photo');
eq((await as('la', "delete from storage.objects where bucket_id = 'yanabee-albums' and name = $1 returning name", [`${A1.id}/c.jpg`])).rows?.length, 1, 'the leader removes the file');
eq(val(await rpc('la', 'yb_album_photo_remove', { photo_id: photos[1].id }))?.path, `${A1.id}/c.jpg`, 'and forgets the photo');
eq(val(await rpc('la', 'yb_albums_list', {})).find((a) => a.id === A1.id).cover, `${A1.id}/a.jpg`, 'the cover moves to another photo');
denied(await rpc('lb', 'yb_album_photo_remove', { photo_id: photos[0].id }), 'another leader cannot remove photos');
eq(val(await rpc('admin', 'yb_album_moderate', { album_id: A1.id, action: 'hide', note: 'صورة غير مناسبة' }))?.ok, true, 'the admin hides it');
eq([await seesA1('mb'), await seesA1('la')], [false, false], 'hidden: nobody sees it, not even its leader');
denied(await put('la', `${A1.id}/d.jpg`), 'and the leader cannot add to it');
eq(val(await rpc('admin', 'yb_album_moderate', { album_id: A1.id, action: 'publish' }))?.ok, true, 'the admin shows it again');
eq(await seesA1('mb'), true, 'visible again');

section('albums: the admin\'s albums');
const A2 = val(await saveA('admin', { title: 'حفل الافتتاح' }))?.album;
eq([A2?.team_id, A2?.status], [null, 'draft'], 'the admin makes a competition album');
eq(err(await rpc('admin', 'yb_album_moderate', { album_id: A2.id, action: 'publish' })), 'empty', 'an empty album cannot be published');
await put('admin', `${A2.id}/1.jpg`);
await rpc('admin', 'yb_album_photo_add', { album_id: A2.id, path: `${A2.id}/1.jpg` });
eq(val(await rpc('admin', 'yb_album_moderate', { album_id: A2.id, action: 'publish' }))?.ok, true, 'the admin publishes it directly');
eq([(await notes('pz', 'album_new')).length, (await notes('admin', 'album_new')).length], [1, 0], 'everybody is told (not the admin who published)');
const A3 = val(await saveA('admin', { title: 'ألبوم فريق الأمل', team_id: TB.id }))?.album;
eq(A3?.team_id, TB.id, 'the admin can make an album for a team');
denied(await put('lb', `${A3.id}/x.jpg`), 'that team\'s leader cannot change the admin\'s album');
eq(val(await saveA('la', { id: A1.id, title: 'تدريب الأسبوع الأول 2' }))?.album?.title, 'تدريب الأسبوع الأول 2', 'the leader renames their album');
denied(await saveA('lb', { id: A1.id, title: 'سرقة' }), 'another leader cannot rename it');
eq(err(await saveA('la', { title: 'x' })), 'invalid_data', 'a title too short');
denied(await as('la', 'select * from public.yb_albums'), 'nobody reads the albums table directly');
denied(await as('la', 'select * from public.yb_album_photos'), 'nobody reads the photos table directly');

section('albums: deleting');
const A4 = val(await saveA('la', { title: 'ألبوم للحذف' }))?.album;
await put('la', `${A4.id}/z.jpg`);
await rpc('la', 'yb_album_photo_add', { album_id: A4.id, path: `${A4.id}/z.jpg` });
denied(await rpc('lb', 'yb_album_delete', { album_id: A4.id }), 'another leader cannot delete it');
eq((await as('la', "delete from storage.objects where bucket_id = 'yanabee-albums' and name like $1 returning name", [`${A4.id}/%`])).rows?.length, 1, 'the leader removes the files first');
eq(val(await rpc('la', 'yb_album_delete', { album_id: A4.id }))?.ok, true, 'then deletes the album');
eq((await owner('select count(*)::int n from public.yb_album_photos where album_id = $1', [A4.id])).rows[0].n, 0, 'its photo rows go with it');
for (let i = 0; i < 19; i++) await saveA('la', { title: 'ألبوم رقم ' + i });
eq(err(await saveA('la', { title: 'ألبوم زائد' })), 'too_many', 'at most 20 albums a team');

// ---------------------------------------------------------------------------
section('the library');
const saveB = (who, p) => rpc(who, 'yb_library_save', { p: JSON.stringify(p) });
const putB = (who, path) => as(who, "insert into storage.objects (bucket_id, name) values ('yanabee-library', $1) returning name", [path]);
const L1 = val(await saveB('admin', { title: 'دليل القائد', kind: 'link', url: 'https://example.org/guide', category: 'للقادة' }))?.item;
eq([L1?.kind, L1?.audience], ['link', 'members'], 'the admin adds a link (for signed-in people by default)');
eq(err(await saveB('admin', { title: 'مجموعة', kind: 'link', url: 'https://chat.whatsapp.com/xyz' })), 'bad_link', 'a chat-group invite is refused');
eq(err(await saveB('admin', { title: 'كتاب', kind: 'book', path: 'abc/missing.pdf' })), 'invalid_data', 'a book whose file was not uploaded is refused');
denied(await putB('la', 'f1/book.pdf'), 'a leader cannot upload to the library');
eq((await putB('admin', 'f1/book.pdf')).rows?.length, 1, 'the admin uploads a book file');
const B1 = val(await saveB('admin', { title: 'تفسير سورة الصف', kind: 'book', path: 'f1/book.pdf', audience: 'all', note: 'للمراجعة' }))?.item;
eq([B1?.kind, B1?.path, B1?.audience], ['book', 'f1/book.pdf', 'all'], 'the admin adds a book for visitors too');
denied(await saveB('la', { title: 'رابطي', kind: 'link', url: 'https://example.org/x' }), 'a leader cannot add to the library');
eq(val(await rpc('anon', 'yb_library_list', {})).map((x) => x.title), ['تفسير سورة الصف'], 'a visitor sees only the items for everyone');
eq(val(await rpc('pz', 'yb_library_list', {})).length, 2, 'a signed-in person sees all');
eq((await as('anon', "select name from storage.objects where bucket_id = 'yanabee-library'")).rows?.map((r) => r.name), ['f1/book.pdf'], 'a visitor may read a book for everyone');
await putB('admin', 'f2/members.pdf');
await saveB('admin', { title: 'كتاب للأعضاء', kind: 'book', path: 'f2/members.pdf' });
eq((await as('anon', "select name from storage.objects where bucket_id = 'yanabee-library'")).rows?.length, 1, 'but not a book for signed-in people');
eq((await as('ma', "select name from storage.objects where bucket_id = 'yanabee-library'")).rows?.length, 2, 'a signed-in person reads both');
await putB('admin', 'f3/new.pdf');
eq(val(await saveB('admin', { id: B1.id, title: 'تفسير سورة الصف', kind: 'book', path: 'f3/new.pdf', audience: 'all' }))?.old_path, 'f1/book.pdf', 'a new file: the old one is handed back to remove');
eq(err(await saveB('admin', { title: 'نسخة', kind: 'book', path: 'f3/new.pdf' })), 'duplicate', 'one file, one item');
eq(val(await rpc('admin', 'yb_library_remove', { id: L1.id }))?.ok, true, 'the admin removes an item');
denied(await rpc('la', 'yb_library_remove', { id: B1.id }), 'a leader cannot');
denied(none(await as('la', "delete from storage.objects where bucket_id = 'yanabee-library' returning name")), 'a leader cannot delete library files');
denied(await as('anon', 'select * from public.yb_library'), 'nobody reads the table directly');
eq((await owner("select public, file_size_limit from storage.buckets where id = 'yanabee-library'")).rows[0], { public: false, file_size_limit: 20971520 }, 'the library bucket is private, 20 MB a file');

// ---------------------------------------------------------------------------
section('grants');
for (const fn of ['yb_link_url_ok', 'yb_team_links_of', 'yb_album_can_edit', 'yb_album_can_see', 'yb_album_json', 'yb_map_url_ok', 'yb_events_a_place']) {
  const r = await owner(`select bool_or(has_function_privilege('anon', p.oid, 'execute')) a, bool_or(has_function_privilege('authenticated', p.oid, 'execute')) b
                         from pg_proc p where p.proname = $1`, [fn]);
  eq([r.rows[0].a, r.rows[0].b], [false, false], `${fn}: an inside helper, nobody calls it`);
}
for (const fn of ['yb_team_links_set', 'yb_place_save', 'yb_album_save', 'yb_album_moderate', 'yb_albums_list']) {
  const r = await owner("select bool_or(has_function_privilege('anon', p.oid, 'execute')) a from pg_proc p where p.proname = $1", [fn]);
  eq(r.rows[0].a, false, `${fn}: not for visitors`);
}
eq((await owner("select public from storage.buckets where id = 'yanabee-albums'")).rows[0]?.public, false, 'the albums bucket is private');

finish(t0, 100);
