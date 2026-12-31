// Yanabee backend — tests for migration 0029: more personal customisation (language of the account pages, density,
// layout, corners, an own accent colour, the order of the sections). Applies 0001 -> 0029 in PGlite.
// Run:  node supabase/tests/prefs.test.mjs
import { makeEnv, makeAsserts, readMigration } from './harness.mjs';

process.on('unhandledRejection', (e) => { console.log('  CRASH ' + ((e && e.stack) || e)); process.exit(1); });

const { ok, eq, denied, section, finish } = makeAsserts();
const E = await makeEnv();
const { as, signUp, rpc, val } = E;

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
const M = readMigration('0029_yb_prefs_more.sql');
for (const f of ['0001_yanabee.sql', '0002_yb_officer_role.sql', '0003_yb_workflow.sql', '0004_yb_schedule.sql', '0005_yb_register_fee.sql',
  '0006_yb_waitlist_roles.sql', '0007_yb_results.sql', '0008_yb_submissions.sql', '0009_yb_announcements_chat.sql', '0010_yb_judging.sql',
  '0011_yb_social.sql', '0012_yb_players.sql', '0013_yb_push.sql', '0014_yb_team_identity.sql', '0015_yb_journey.sql', '0016_yb_journey_social.sql',
  '0017_yb_admin_tools.sql', '0018_yb_appeals.sql', '0019_yb_match_care.sql', '0020_yb_impact.sql', '0021_yb_privacy.sql', '0022_yb_notice_ack.sql',
  '0023_yb_closing.sql', '0024_yb_hardening.sql', '0025_yb_news.sql', '0026_yb_confirm.sql', '0027_yb_places_albums.sql', '0028_yb_ads.sql']) await E.db.exec(readMigration(f));

const Y = (role, full_name) => ({ app: 'yanabee', role, full_name });
for (const [k, r, n] of [['pa', 'parent', 'ولي أمر'], ['ma', 'member', 'عضو']]) await signUp(k, Y(r, n));
// a row saved before 0029, to show old settings survive
const old = val(await rpc('pa', 'yb_save_prefs', { p: JSON.stringify({ theme: 'dark', accent: 'purple', hidden_sections: ['room'] }) }));
eq(old?.ok, true, 'a setting saved before 0029');
await E.db.exec(M);
ok(/^[\x00-\x7F]*$/.test(M), '0029 is ASCII only');
await E.db.exec(M);
ok(true, '0029 runs twice without error (idempotent)');
const save = async (who, p) => val(await rpc(who, 'yb_save_prefs', { p: JSON.stringify(p) }));
const mine = async (who) => val(await rpc(who, 'yb_my_prefs', {}));

section('defaults and old settings');
{
  const a = await mine('pa');
  eq(a.theme, 'dark', 'the old theme is kept'); eq(a.accent, 'purple', 'the old accent is kept');
  eq(JSON.stringify(a.hidden_sections), '["room"]', 'the old hidden section is kept');
  eq(a.lang, 'ar', 'language defaults to Arabic'); eq(a.density, 'comfy', 'density defaults to comfortable');
  eq(a.layout, 'grid', 'layout defaults to grid'); eq(a.corners, 'square', 'corners default to square');
  eq(a.accent_hex, null, 'no own colour by default'); eq(JSON.stringify(a.section_order), '[]', 'no own order by default');
  const b = await mine('ma');
  eq(b.lang, 'ar', 'a person who never saved gets the defaults too');
}

section('saving the new choices');
{
  const r = await save('pa', { lang: 'en', density: 'compact', layout: 'list', corners: 'round', accent_hex: '#1A2B3C', section_order: ['team', 'matches', 'team', 'albums'] });
  eq(r?.ok, true, 'all new choices save together');
  eq(r.prefs.lang, 'en', 'English'); eq(r.prefs.density, 'compact', 'compact'); eq(r.prefs.layout, 'list', 'list'); eq(r.prefs.corners, 'round', 'round');
  eq(r.prefs.accent_hex, '#1a2b3c', 'the colour is stored in lower case');
  eq(JSON.stringify(r.prefs.section_order), '["team","matches","albums"]', 'a repeated key keeps its first place');
  eq(r.prefs.theme, 'dark', 'a partial save keeps the rest');
  const c = await save('pa', { accent_hex: null });
  eq(c.prefs.accent_hex, null, 'the own colour can be cleared');
  const d = await save('pa', { accent_hex: '' });
  eq(d.prefs.accent_hex, null, 'an empty colour clears it too');
  const h = await save('pa', { hidden_sections: ['albums', 'library', 'ads'] });
  eq(h?.ok, true, 'newer sections can be hidden now');
  eq((await mine('ma')).lang, 'ar', 'one person\'s choices do not touch another\'s');
}

section('refusals');
{
  for (const [p, what] of [[{ lang: 'fr' }, 'an unknown language'], [{ density: 'tiny' }, 'an unknown density'], [{ layout: 'masonry' }, 'an unknown layout'],
    [{ corners: 'pill' }, 'an unknown corner style'], [{ accent_hex: 'red' }, 'a colour name'], [{ accent_hex: '#12345' }, 'a short colour'],
    [{ accent_hex: '#12345g' }, 'a colour with a bad digit'], [{ accent_hex: 5 }, 'a number as colour'], [{ section_order: 'team' }, 'an order that is not a list'],
    [{ section_order: ['Team'] }, 'an upper-case key'], [{ section_order: ['a b'] }, 'a key with a space'], [{ section_order: ['x'.repeat(25)] }, 'a key too long'],
    [{ section_order: Array.from({ length: 41 }, (_, i) => 'k' + i) }, 'more than 40 keys'], [{ hidden_sections: ['home'] }, 'hiding the overview'],
    [{ hidden_sections: ['<b>'] }, 'a hidden key with markup']]) {
    eq((await save('pa', p))?.error, 'invalid_data', `${what} is refused`);
  }
  const a = await mine('pa');
  eq(a.lang, 'en', 'a refused save changes nothing');
  denied(await rpc('anon', 'yb_save_prefs', { p: JSON.stringify({ lang: 'en' }) }), 'a visitor cannot save settings');
  denied(await rpc('anon', 'yb_my_prefs', {}), 'a visitor cannot read settings');
  denied(await as('ma', 'select * from public.yb_profile_prefs'), 'nobody reads the table directly');
  denied(await as('ma', "update public.yb_profile_prefs set lang = 'en'"), 'nobody writes the table directly');
}

finish();
