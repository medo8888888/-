-- Yanabee 0027: a team's own links, the competition's places on a map, photo albums and the library.
--
-- 1. Team links: the team leader (or the admin) adds the team's own pages (Instagram, YouTube, X, TikTok,
--    Facebook, Snapchat, a website). HTTPS only, known hosts per kind, no chat-group invites and no phone
--    numbers. Approved teams' links are public (tournament page); the admin is told of every change and can
--    clear any link.
-- 2. Places: the admin keeps the list of the competition's places (name, address, a map link from Google
--    Maps, Apple Maps, Waze or OpenStreetMap). A date can pick its place from the list; the place name is
--    copied into the date so old dates keep their text.
-- 3. Albums: the admin and team leaders make albums and add photos (private bucket 'yanabee-albums',
--    paths <album>/<file>). A leader's album waits for the admin; signed-in people see published albums;
--    a team's album shows only while every member of the team said yes to photos. Nothing is public.
--
-- 4. Library: the admin adds books (PDF or EPUB files, private bucket 'yanabee-library') and links, by
--    category, each for signed-in people or for visitors too.
--
-- Idempotent; ASCII only.

-- ---------------------------------------------------------------- 1. team links
create table if not exists public.yb_team_links (
  team_id    uuid not null references public.teams (id) on delete cascade,
  kind       text not null,
  url        text not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (team_id, kind),
  constraint yb_team_links_kind_chk check (kind in ('instagram', 'youtube', 'x', 'tiktok', 'facebook', 'snapchat', 'website')),
  constraint yb_team_links_url_chk  check (char_length(url) between 12 and 200)
);
alter table public.yb_team_links enable row level security;
alter table public.yb_team_links force row level security;
revoke all on public.yb_team_links from public, anon, authenticated;

-- is this a safe link of that kind?
create or replace function public.yb_link_url_ok(kind text, url text)
returns boolean
language plpgsql immutable
set search_path = public, pg_temp
as $$
declare
  u    text := coalesce(url, '');
  host text;
  rest text;
begin
  if char_length(u) < 12 or char_length(u) > 200 then return false; end if;
  if u !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$' then return false; end if;
  host := lower(substring(u from '^https://([A-Za-z0-9.-]+)'));
  rest := coalesce(substring(u from '^https://[A-Za-z0-9.-]+(/.*)$'), '');
  if host like '%..%' or host like '.%' or host like '%.' or position('.' in host) = 0 then return false; end if;
  if host ~ '^[0-9.]+$' then return false; end if;
  -- chat groups, invites and phone links are never team links
  if host in ('wa.me', 't.me', 'telegram.me', 'telegram.org', 'discord.gg', 'chat.whatsapp.com', 'api.whatsapp.com', 'whatsapp.com', 'www.whatsapp.com')
     or host like '%.whatsapp.com' or host like '%.telegram.org' or host like '%.discord.gg' then
    return false;
  end if;
  if kind = 'website' then return true; end if;
  if char_length(rest) < 2 then return false; end if; -- a profile, not the bare site
  return case kind
    when 'instagram' then host in ('instagram.com', 'www.instagram.com')
    when 'youtube'   then host in ('youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be')
    when 'x'         then host in ('x.com', 'www.x.com', 'twitter.com', 'www.twitter.com')
    when 'tiktok'    then host in ('tiktok.com', 'www.tiktok.com', 'vm.tiktok.com')
    when 'facebook'  then host in ('facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com')
    when 'snapchat'  then host in ('snapchat.com', 'www.snapchat.com')
    else false
  end;
end $$;

-- the team's links as [{kind, url}] in a fixed order
create or replace function public.yb_team_links_of(t uuid)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', l.kind, 'url', l.url)
           order by array_position(array['instagram', 'youtube', 'x', 'tiktok', 'facebook', 'snapchat', 'website'], l.kind)), '[]'::jsonb)
  from public.yb_team_links l where l.team_id = t
$$;

-- the leader (or the admin) sets the team's links: {kind: url, ...}; an empty url removes that link
create or replace function public.yb_team_links_set(team_id uuid, links jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  tm  public.teams%rowtype;
  k   text;
  v   text;
  n   int := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into tm from public.teams x where x.id = yb_team_links_set.team_id;
  if tm.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not (public.is_admin() or tm.leader_id = auth.uid()) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(yb_team_links_set.links, 'null'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  -- check everything first, then write
  for k, v in select e.key, case when jsonb_typeof(e.value) = 'string' then btrim(e.value #>> '{}') else null end
              from jsonb_each(yb_team_links_set.links) e loop
    if k not in ('instagram', 'youtube', 'x', 'tiktok', 'facebook', 'snapchat', 'website') or v is null then
      return jsonb_build_object('ok', false, 'error', 'bad_link', 'kind', k);
    end if;
    if v <> '' and not public.yb_link_url_ok(k, v) then return jsonb_build_object('ok', false, 'error', 'bad_link', 'kind', k); end if;
  end loop;
  for k, v in select e.key, btrim(e.value #>> '{}') from jsonb_each(yb_team_links_set.links) e loop
    if v = '' then
      delete from public.yb_team_links l where l.team_id = tm.id and l.kind = k;
    else
      insert into public.yb_team_links as l (team_id, kind, url, updated_by) values (tm.id, k, v, auth.uid())
      on conflict on constraint yb_team_links_pkey do update set url = excluded.url, updated_by = excluded.updated_by, updated_at = now()
      where l.url is distinct from excluded.url;
    end if;
    n := n + 1;
  end loop;
  insert into public.audit_log (user_id, action, detail)
  values (auth.uid(), 'team_links', jsonb_build_object('team_id', tm.id, 'links', public.yb_team_links_of(tm.id)));
  -- one unread notice per team within half an hour is enough
  if not public.is_admin() and n > 0 then
    perform public.yb_notify(array(select q.id from public.profiles q where q.role = 'admin'
                                    and not exists (select 1 from public.yb_notifications y where y.user_id = q.id and y.kind = 'team_links'
                                                      and y.read_at is null and y.created_at > now() - interval '30 minutes'
                                                      and y.data ->> 'team_id' = tm.id::text)), 'team_links',
      jsonb_build_object('team_id', tm.id, 'team', tm.name));
  end if;
  return jsonb_build_object('ok', true, 'links', public.yb_team_links_of(tm.id));
end $$;

-- one team's links: anyone for an approved team; the team's people and the admin always
create or replace function public.yb_team_links_get(team_id uuid)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select case when exists (select 1 from public.teams t where t.id = yb_team_links_get.team_id
                             and (t.status = 'approved' or public.is_admin()
                                  or (auth.uid() is not null and auth.uid() = any (public.yb_team_people(array[t.id])))))
              then public.yb_team_links_of(yb_team_links_get.team_id) else '[]'::jsonb end
$$;

-- the approved teams with their color, badge and links (the public tournament page)
create or replace function public.yb_team_links_public()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name, 'color', s.color, 'badge', s.badge,
                                               'links', public.yb_team_links_of(t.id)) order by t.name), '[]'::jsonb)
  from public.teams t left join public.yb_team_style s on s.team_id = t.id
  where t.status = 'approved'
$$;

-- ---------------------------------------------------------------- 2. places
create table if not exists public.yb_places (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  address    text,
  map_url    text,
  kind       text not null default 'other',
  note       text,
  active     boolean not null default true,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yb_places_name_chk    check (char_length(btrim(name)) between 2 and 60),
  constraint yb_places_address_chk check (address is null or char_length(address) <= 160),
  constraint yb_places_map_chk     check (map_url is null or char_length(map_url) <= 300),
  constraint yb_places_kind_chk    check (kind in ('pitch', 'mosque', 'hall', 'school', 'other')),
  constraint yb_places_note_chk    check (note is null or char_length(note) <= 200)
);
create unique index if not exists yb_places_name_uq on public.yb_places (lower(btrim(name)));
alter table public.yb_places enable row level security;
alter table public.yb_places force row level security;
revoke all on public.yb_places from public, anon, authenticated;

-- a map link from a known map service
create or replace function public.yb_map_url_ok(url text)
returns boolean
language plpgsql immutable
set search_path = public, pg_temp
as $$
declare
  u    text := coalesce(url, '');
  host text;
  rest text;
begin
  if char_length(u) < 12 or char_length(u) > 300 then return false; end if;
  if u !~ '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$' then return false; end if;
  host := lower(substring(u from '^https://([A-Za-z0-9.-]+)'));
  rest := coalesce(substring(u from '^https://[A-Za-z0-9.-]+(/.*)$'), '');
  if host in ('google.com', 'www.google.com') then return rest like '/maps%'; end if;
  return host in ('maps.google.com', 'goo.gl', 'maps.app.goo.gl', 'maps.apple.com', 'waze.com', 'www.waze.com', 'ul.waze.com',
                  'openstreetmap.org', 'www.openstreetmap.org', 'osm.org')
     and char_length(rest) >= 2;
end $$;

create or replace function public.yb_place_json(p public.yb_places)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'map_url', p.map_url, 'kind', p.kind,
                            'note', p.note, 'active', p.active)
$$;

-- the places: everybody sees the active ones; the admin also sees the hidden ones
create or replace function public.yb_places_list()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(public.yb_place_json(p) order by p.active desc, p.name), '[]'::jsonb)
  from public.yb_places p where p.active or public.is_admin()
$$;

-- the admin adds or edits a place: {id?, name, address, map_url, kind, note}
create or replace function public.yb_place_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  pid  uuid := public.yb_try_uuid(p ->> 'id');
  nm   text := btrim(coalesce(p ->> 'name', ''));
  ad   text := nullif(btrim(coalesce(p ->> 'address', '')), '');
  mu   text := nullif(btrim(coalesce(p ->> 'map_url', '')), '');
  kd   text := coalesce(nullif(btrim(coalesce(p ->> 'kind', '')), ''), 'other');
  nt   text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  row  public.yb_places%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if char_length(nm) < 2 or char_length(nm) > 60 or char_length(coalesce(ad, '')) > 160 or char_length(coalesce(nt, '')) > 200
     or kd not in ('pitch', 'mosque', 'hall', 'school', 'other') then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if mu is not null and not public.yb_map_url_ok(mu) then return jsonb_build_object('ok', false, 'error', 'bad_link'); end if;
  if exists (select 1 from public.yb_places x where lower(btrim(x.name)) = lower(nm) and x.id is distinct from pid) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;
  if pid is not null and exists (select 1 from public.yb_places x where x.id = pid) then
    update public.yb_places x set name = nm, address = ad, map_url = mu, kind = kd, note = nt, updated_by = auth.uid(), updated_at = now()
    where x.id = pid returning * into row;
  else
    insert into public.yb_places (name, address, map_url, kind, note, created_by, updated_by)
    values (nm, ad, mu, kd, nt, auth.uid(), auth.uid()) returning * into row;
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'place_save', jsonb_build_object('place_id', row.id, 'name', row.name));
  return jsonb_build_object('ok', true, 'place', public.yb_place_json(row));
end $$;

-- the admin hides a place from the list (or shows it again); old dates keep the place name
create or replace function public.yb_place_hide(id uuid, hide boolean default true)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare row public.yb_places%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  update public.yb_places x set active = not coalesce(yb_place_hide.hide, true), updated_by = auth.uid(), updated_at = now()
  where x.id = yb_place_hide.id returning * into row;
  if row.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'place_hide', jsonb_build_object('place_id', row.id, 'active', row.active));
  return jsonb_build_object('ok', true, 'place', public.yb_place_json(row));
end $$;

-- a date may pick its place from the list; the name is copied into the date
alter table public.yb_events add column if not exists place_id uuid references public.yb_places (id) on delete set null;
grant select (place_id) on public.yb_events to anon;
grant insert (place_id), update (place_id) on public.yb_events to authenticated;

-- runs before yb_events_biu (trigger names fire in alphabetical order), so a new place counts as a change
create or replace function public.yb_events_a_place()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare nm text;
begin
  if new.place_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.place_id is not distinct from old.place_id then
    select p.name into nm from public.yb_places p where p.id = new.place_id;
  else
    select p.name into nm from public.yb_places p where p.id = new.place_id and p.active;
  end if;
  if nm is null then raise exception 'invalid_place' using errcode = 'P0001'; end if;
  new.place := nm;
  return new;
end $$;
drop trigger if exists yb_events_a_place on public.yb_events;
create trigger yb_events_a_place before insert or update on public.yb_events
  for each row execute function public.yb_events_a_place();

-- ---------------------------------------------------------------- 3. albums
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('yanabee-albums', 'yanabee-albums', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create table if not exists public.yb_albums (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  note         text,
  team_id      uuid references public.teams (id) on delete cascade,
  status       text not null default 'draft',
  cover        text,
  review_note  text,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  published_at timestamptz,
  constraint yb_albums_title_chk  check (char_length(btrim(title)) between 2 and 80),
  constraint yb_albums_note_chk   check (note is null or char_length(note) <= 300),
  constraint yb_albums_review_chk check (review_note is null or char_length(review_note) <= 300),
  constraint yb_albums_status_chk check (status in ('draft', 'pending', 'published', 'hidden'))
);
create index if not exists yb_albums_team_idx on public.yb_albums (team_id);

create table if not exists public.yb_album_photos (
  id         uuid primary key default gen_random_uuid(),
  album_id   uuid not null references public.yb_albums (id) on delete cascade,
  path       text not null unique,
  caption    text,
  added_by   uuid,
  created_at timestamptz not null default now(),
  constraint yb_album_photos_caption_chk check (caption is null or char_length(caption) <= 140),
  constraint yb_album_photos_path_chk    check (char_length(path) <= 200)
);
create index if not exists yb_album_photos_album_idx on public.yb_album_photos (album_id, created_at);

alter table public.yb_albums enable row level security;
alter table public.yb_albums force row level security;
alter table public.yb_album_photos enable row level security;
alter table public.yb_album_photos force row level security;
revoke all on public.yb_albums, public.yb_album_photos from public, anon, authenticated;

-- the admin edits any album; a leader edits the albums they made for a team they lead (not once the admin hid it)
create or replace function public.yb_album_can_edit(a uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and (
           public.is_admin()
        or exists (select 1 from public.yb_albums x where x.id = a and x.created_by = auth.uid() and x.team_id is not null
                     and x.status <> 'hidden' and public.yb_leads_team(x.team_id)))
$$;

-- who sees an album: its editors; signed-in people when it is published and (for a team album) the whole team said yes
create or replace function public.yb_album_can_see(a uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.yb_album_can_edit(a)
      or (public.yb_feed_member() and exists (
            select 1 from public.yb_albums x where x.id = a and x.status = 'published'
              and (x.team_id is null or public.yb_team_photo_ok(x.team_id))))
$$;

-- storage: <album>/<file>; at most 300 photos in an album
create or replace function public.yb_album_can_write(path text, adding boolean)
returns boolean
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  parts text[] := string_to_array(coalesce(path, ''), '/');
  aid   uuid;
begin
  if auth.uid() is null or cardinality(parts) <> 2 or parts[2] = '' or char_length(path) > 200 then return false; end if;
  aid := public.yb_try_uuid(parts[1]);
  if aid is null or not public.yb_album_can_edit(aid) then return false; end if;
  if adding and (select count(*) from storage.objects o where o.bucket_id = 'yanabee-albums'
                  and left(o.name, char_length(parts[1] || '/')) = parts[1] || '/') >= 300 then
    return false;
  end if;
  return true;
end $$;

create or replace function public.yb_album_can_read(path text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.yb_album_can_see(public.yb_try_uuid(split_part(coalesce(path, ''), '/', 1)))
$$;

drop policy if exists yb_album_obj_insert on storage.objects;
create policy yb_album_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'yanabee-albums' and (select public.yb_album_can_write(name, true)));
drop policy if exists yb_album_obj_select on storage.objects;
create policy yb_album_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'yanabee-albums' and (select public.yb_album_can_read(name)));
drop policy if exists yb_album_obj_delete on storage.objects;
create policy yb_album_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'yanabee-albums' and (select public.yb_album_can_write(name, false)));

create or replace function public.yb_album_json(a public.yb_albums, editor boolean)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', a.id, 'title', a.title, 'note', a.note, 'team_id', a.team_id,
           'team', (select t.name from public.teams t where t.id = a.team_id),
           'status', a.status, 'cover', a.cover, 'created_at', a.created_at, 'published_at', a.published_at,
           'count', (select count(*) from public.yb_album_photos p where p.album_id = a.id),
           'mine', editor,
           'review_note', case when editor then a.review_note end,
           'hidden_for_consent', case when editor and a.team_id is not null then not public.yb_team_photo_ok(a.team_id) end)
$$;

-- new album or rename: {id?, title, note, team_id}
create or replace function public.yb_album_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  aid  uuid := public.yb_try_uuid(p ->> 'id');
  ttl  text := btrim(coalesce(p ->> 'title', ''));
  nt   text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  tid  uuid := public.yb_try_uuid(p ->> 'team_id');
  row  public.yb_albums%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if char_length(ttl) < 2 or char_length(ttl) > 80 or char_length(coalesce(nt, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if aid is not null and exists (select 1 from public.yb_albums x where x.id = aid) then
    if not public.yb_album_can_edit(aid) then raise exception 'permission_denied' using errcode = '42501'; end if;
    update public.yb_albums x set title = ttl, note = nt, updated_at = now() where x.id = aid returning * into row;
    return jsonb_build_object('ok', true, 'album', public.yb_album_json(row, true));
  end if;
  if public.is_admin() then
    if tid is not null and not exists (select 1 from public.teams t where t.id = tid) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  else
    if tid is null then select t.id into tid from public.teams t where t.leader_id = auth.uid() order by t.created_at limit 1; end if;
    if tid is null or not public.yb_leads_team(tid) then raise exception 'permission_denied' using errcode = '42501'; end if;
    if (select count(*) from public.yb_albums x where x.team_id = tid) >= 20 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  end if;
  insert into public.yb_albums (title, note, team_id, created_by) values (ttl, nt, tid, auth.uid()) returning * into row;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'album_new', jsonb_build_object('album_id', row.id, 'team_id', tid));
  return jsonb_build_object('ok', true, 'album', public.yb_album_json(row, true));
end $$;

-- record an uploaded photo; a leader adding to a published album sends it back to the admin
create or replace function public.yb_album_photo_add(album_id uuid, path text, caption text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  a   public.yb_albums%rowtype;
  pth text := coalesce(yb_album_photo_add.path, '');
  cap text := nullif(btrim(coalesce(yb_album_photo_add.caption, '')), '');
  pid uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_albums x where x.id = yb_album_photo_add.album_id for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.yb_album_can_edit(a.id) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if char_length(coalesce(cap, '')) > 140 or left(pth, 37) <> a.id::text || '/' or cardinality(string_to_array(pth, '/')) <> 2
     or not exists (select 1 from storage.objects o where o.bucket_id = 'yanabee-albums' and o.name = pth) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if (select count(*) from public.yb_album_photos x where x.album_id = a.id) >= 300 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  insert into public.yb_album_photos (album_id, path, caption, added_by) values (a.id, pth, cap, auth.uid())
  on conflict on constraint yb_album_photos_path_key do nothing returning id into pid;
  if pid is null then return jsonb_build_object('ok', false, 'error', 'duplicate'); end if;
  update public.yb_albums x set cover = coalesce(x.cover, pth), updated_at = now(),
         status = case when x.status = 'published' and not public.is_admin() then 'pending' else x.status end
  where x.id = a.id;
  if a.status = 'published' and not public.is_admin() then
    perform public.yb_notify(array(select q.id from public.profiles q where q.role = 'admin'), 'album_pending',
      jsonb_build_object('album_id', a.id, 'title', a.title, 'team', (select t.name from public.teams t where t.id = a.team_id)));
  end if;
  return jsonb_build_object('ok', true, 'id', pid, 'pending', a.status = 'published' and not public.is_admin());
end $$;

-- forget a photo (the page removes the file first); the cover moves to another photo
create or replace function public.yb_album_photo_remove(photo_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare ph public.yb_album_photos%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into ph from public.yb_album_photos x where x.id = yb_album_photo_remove.photo_id;
  if ph.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.yb_album_can_edit(ph.album_id) then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_album_photos x where x.id = ph.id;
  update public.yb_albums x set updated_at = now(),
         cover = case when x.cover = ph.path then (select p.path from public.yb_album_photos p where p.album_id = x.id order by p.created_at limit 1) else x.cover end
  where x.id = ph.album_id;
  return jsonb_build_object('ok', true, 'path', ph.path);
end $$;

-- the album's cover photo
create or replace function public.yb_album_cover(album_id uuid, photo_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare pth text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.yb_album_can_edit(yb_album_cover.album_id) then raise exception 'permission_denied' using errcode = '42501'; end if;
  select p.path into pth from public.yb_album_photos p where p.id = yb_album_cover.photo_id and p.album_id = yb_album_cover.album_id;
  if pth is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  update public.yb_albums x set cover = pth, updated_at = now() where x.id = yb_album_cover.album_id;
  return jsonb_build_object('ok', true);
end $$;

-- a leader sends the album to the admin
create or replace function public.yb_album_submit(album_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_albums%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_albums x where x.id = yb_album_submit.album_id for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.yb_album_can_edit(a.id) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if a.status <> 'draft' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
  if not exists (select 1 from public.yb_album_photos p where p.album_id = a.id) then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  update public.yb_albums x set status = 'pending', review_note = null, updated_at = now() where x.id = a.id;
  perform public.yb_notify(array(select q.id from public.profiles q where q.role = 'admin'), 'album_pending',
    jsonb_build_object('album_id', a.id, 'title', a.title, 'team', (select t.name from public.teams t where t.id = a.team_id)));
  return jsonb_build_object('ok', true);
end $$;

-- the admin: publish, return (with a note), hide, show again
create or replace function public.yb_album_moderate(album_id uuid, action text, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  a   public.yb_albums%rowtype;
  nt  text := nullif(btrim(coalesce(yb_album_moderate.note, '')), '');
  who uuid[];
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into a from public.yb_albums x where x.id = yb_album_moderate.album_id for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if char_length(coalesce(nt, '')) > 300 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if yb_album_moderate.action = 'publish' then
    if a.status not in ('draft', 'pending', 'hidden') then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    if not exists (select 1 from public.yb_album_photos p where p.album_id = a.id) then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
    update public.yb_albums x set status = 'published', review_note = null, published_at = coalesce(x.published_at, now()), updated_at = now() where x.id = a.id;
    if a.published_at is null then
      who := case when a.team_id is null then array(select q.id from public.profiles q)
                  else public.yb_team_people(array[a.team_id]) end;
      perform public.yb_notify(array(select u from unnest(who) u where u is distinct from auth.uid()), 'album_new',
        jsonb_build_object('album_id', a.id, 'title', a.title, 'team', (select t.name from public.teams t where t.id = a.team_id)));
    elsif a.created_by is distinct from auth.uid() and a.created_by is not null then
      perform public.yb_notify(array[a.created_by], 'album_published', jsonb_build_object('album_id', a.id, 'title', a.title));
    end if;
  elsif yb_album_moderate.action = 'return' then
    if a.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    if nt is null or char_length(nt) < 3 then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
    update public.yb_albums x set status = 'draft', review_note = nt, updated_at = now() where x.id = a.id;
    if a.created_by is not null then
      perform public.yb_notify(array[a.created_by], 'album_returned', jsonb_build_object('album_id', a.id, 'title', a.title, 'note', nt));
    end if;
  elsif yb_album_moderate.action = 'hide' then
    if a.status = 'hidden' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    update public.yb_albums x set status = 'hidden', review_note = nt, updated_at = now() where x.id = a.id;
  else
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  insert into public.audit_log (user_id, action, detail)
  values (auth.uid(), 'album_' || yb_album_moderate.action, jsonb_build_object('album_id', a.id, 'note', nt));
  return jsonb_build_object('ok', true);
end $$;

-- delete an album (the page removes its files first, while it still may)
create or replace function public.yb_album_delete(album_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_albums%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_albums x where x.id = yb_album_delete.album_id;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.yb_album_can_edit(a.id) then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_albums x where x.id = a.id;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'album_delete', jsonb_build_object('album_id', a.id, 'title', a.title));
  return jsonb_build_object('ok', true);
end $$;

-- the albums the caller may see (editors also see their drafts and pending ones)
create or replace function public.yb_albums_list()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare res jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(j order by (j ->> 'status') = 'published', coalesce(j ->> 'published_at', j ->> 'created_at') desc), '[]'::jsonb) into res
  from (select public.yb_album_json(a, public.yb_album_can_edit(a.id)) j
        from public.yb_albums a where public.yb_album_can_see(a.id)) s;
  return res;
end $$;

-- the photos of one album
create or replace function public.yb_album_photos(album_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.yb_album_can_see(yb_album_photos.album_id) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'photos', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path, 'caption', p.caption, 'created_at', p.created_at) order by p.created_at, p.id)
    from public.yb_album_photos p where p.album_id = yb_album_photos.album_id), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- 4. the library
-- The admin adds books (a PDF or EPUB file in the private bucket 'yanabee-library', path <folder>/<file>) and
-- links (HTTPS, the same safe-link rules as team links), sorted by category. Each item is for signed-in people
-- ('members') or for visitors too ('all').
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('yanabee-library', 'yanabee-library', false, 20971520, array['application/pdf', 'application/epub+zip'])
on conflict (id) do update set public = false, file_size_limit = 20971520, allowed_mime_types = array['application/pdf', 'application/epub+zip'];

create table if not exists public.yb_library (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  note       text,
  kind       text not null,
  url        text,
  path       text unique,
  category   text,
  audience   text not null default 'members',
  sort       int not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint yb_library_title_chk    check (char_length(btrim(title)) between 2 and 120),
  constraint yb_library_note_chk     check (note is null or char_length(note) <= 400),
  constraint yb_library_kind_chk     check (kind in ('book', 'link')),
  constraint yb_library_cat_chk      check (category is null or char_length(category) <= 40),
  constraint yb_library_aud_chk      check (audience in ('members', 'all')),
  constraint yb_library_url_chk      check (url is null or char_length(url) <= 300),
  constraint yb_library_path_chk     check (path is null or char_length(path) <= 200),
  constraint yb_library_content_chk  check ((kind = 'book' and path is not null and url is null) or (kind = 'link' and url is not null and path is null))
);
alter table public.yb_library enable row level security;
alter table public.yb_library force row level security;
revoke all on public.yb_library from public, anon, authenticated;

create or replace function public.yb_library_json(x public.yb_library)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', x.id, 'title', x.title, 'note', x.note, 'kind', x.kind, 'url', x.url, 'path', x.path,
                            'category', x.category, 'audience', x.audience, 'sort', x.sort, 'created_at', x.created_at)
$$;

-- what the caller may see: visitors the 'all' items, signed-in people everything
create or replace function public.yb_library_list()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(public.yb_library_json(x) order by coalesce(x.category, ''), x.sort, x.created_at desc), '[]'::jsonb)
  from public.yb_library x where x.audience = 'all' or public.yb_feed_member()
$$;

-- the admin adds or edits an item: {id?, title, note, kind, url | path, category, audience, sort}
create or replace function public.yb_library_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  iid  uuid := public.yb_try_uuid(p ->> 'id');
  ttl  text := btrim(coalesce(p ->> 'title', ''));
  nt   text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  kd   text := coalesce(p ->> 'kind', '');
  u    text := nullif(btrim(coalesce(p ->> 'url', '')), '');
  pth  text := nullif(btrim(coalesce(p ->> 'path', '')), '');
  cat  text := nullif(btrim(coalesce(p ->> 'category', '')), '');
  aud  text := coalesce(nullif(p ->> 'audience', ''), 'members');
  srt  int;
  old  public.yb_library%rowtype;
  row  public.yb_library%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  begin srt := coalesce((p ->> 'sort')::int, 0); exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end;
  if char_length(ttl) < 2 or char_length(ttl) > 120 or char_length(coalesce(nt, '')) > 400 or char_length(coalesce(cat, '')) > 40
     or kd not in ('book', 'link') or aud not in ('members', 'all') or srt not between -1000 and 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if iid is not null then select * into old from public.yb_library x where x.id = iid; end if;
  if kd = 'link' then
    if u is null or not public.yb_link_url_ok('website', u) then return jsonb_build_object('ok', false, 'error', 'bad_link'); end if;
    pth := null;
  else
    u := null;
    if pth is null then pth := old.path; end if;
    if pth is null or cardinality(string_to_array(pth, '/')) <> 2 or split_part(pth, '/', 2) = ''
       or not exists (select 1 from storage.objects o where o.bucket_id = 'yanabee-library' and o.name = pth) then
      return jsonb_build_object('ok', false, 'error', 'invalid_data');
    end if;
    if exists (select 1 from public.yb_library x where x.path = pth and x.id is distinct from iid) then return jsonb_build_object('ok', false, 'error', 'duplicate'); end if;
  end if;
  if old.id is not null then
    update public.yb_library x set title = ttl, note = nt, kind = kd, url = u, path = pth, category = cat, audience = aud, sort = srt, updated_at = now()
    where x.id = old.id returning * into row;
  else
    insert into public.yb_library (title, note, kind, url, path, category, audience, sort, created_by)
    values (ttl, nt, kd, u, pth, cat, aud, srt, auth.uid()) returning * into row;
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'library_save', jsonb_build_object('id', row.id, 'title', row.title));
  -- the old file, if a book got a new one, is for the page to remove
  return jsonb_build_object('ok', true, 'item', public.yb_library_json(row),
                            'old_path', case when old.path is not null and old.path is distinct from row.path then old.path end);
end $$;

create or replace function public.yb_library_remove(id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare row public.yb_library%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_library x where x.id = yb_library_remove.id returning * into row;
  if row.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'library_remove', jsonb_build_object('id', row.id, 'title', row.title));
  return jsonb_build_object('ok', true, 'path', row.path);
end $$;

-- storage: only the admin writes; a file is read by whoever may see its item
create or replace function public.yb_library_can_write(path text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.is_admin() and cardinality(string_to_array(coalesce(path, ''), '/')) = 2
     and split_part(path, '/', 2) <> '' and char_length(path) <= 200
$$;
create or replace function public.yb_library_can_read(path text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.is_admin() or exists (select 1 from public.yb_library x where x.path = yb_library_can_read.path
                                        and (x.audience = 'all' or public.yb_feed_member()))
$$;

drop policy if exists yb_lib_obj_insert on storage.objects;
create policy yb_lib_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'yanabee-library' and (select public.yb_library_can_write(name)));
drop policy if exists yb_lib_obj_select on storage.objects;
create policy yb_lib_obj_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'yanabee-library' and (select public.yb_library_can_read(name)));
drop policy if exists yb_lib_obj_delete on storage.objects;
create policy yb_lib_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'yanabee-library' and (select public.yb_library_can_write(name)));

comment on table public.yb_library is 'The library: books (files) and links the admin adds, for signed-in people or for visitors too.';

-- ---------------------------------------------------------------- grants
revoke all on function public.yb_library_json(public.yb_library), public.yb_library_list(), public.yb_library_save(jsonb),
  public.yb_library_remove(uuid), public.yb_library_can_write(text), public.yb_library_can_read(text) from public, anon, authenticated;
grant execute on function public.yb_library_list() to anon, authenticated;
grant execute on function public.yb_library_save(jsonb), public.yb_library_remove(uuid), public.yb_library_can_write(text) to authenticated;
grant execute on function public.yb_library_can_read(text) to anon, authenticated;
revoke all on function public.yb_link_url_ok(text, text), public.yb_team_links_of(uuid), public.yb_team_links_set(uuid, jsonb),
  public.yb_team_links_get(uuid), public.yb_team_links_public(), public.yb_map_url_ok(text), public.yb_place_json(public.yb_places),
  public.yb_places_list(), public.yb_place_save(jsonb), public.yb_place_hide(uuid, boolean), public.yb_events_a_place(),
  public.yb_album_can_edit(uuid), public.yb_album_can_see(uuid), public.yb_album_can_write(text, boolean), public.yb_album_can_read(text),
  public.yb_album_json(public.yb_albums, boolean), public.yb_album_save(jsonb), public.yb_album_photo_add(uuid, text, text),
  public.yb_album_photo_remove(uuid), public.yb_album_cover(uuid, uuid), public.yb_album_submit(uuid), public.yb_album_moderate(uuid, text, text),
  public.yb_album_delete(uuid), public.yb_albums_list(), public.yb_album_photos(uuid)
  from public, anon, authenticated;
grant execute on function public.yb_team_links_get(uuid), public.yb_team_links_public(), public.yb_places_list() to anon, authenticated;
grant execute on function public.yb_team_links_set(uuid, jsonb), public.yb_place_save(jsonb), public.yb_place_hide(uuid, boolean),
  public.yb_album_save(jsonb), public.yb_album_photo_add(uuid, text, text), public.yb_album_photo_remove(uuid), public.yb_album_cover(uuid, uuid),
  public.yb_album_submit(uuid), public.yb_album_moderate(uuid, text, text), public.yb_album_delete(uuid), public.yb_albums_list(),
  public.yb_album_photos(uuid) to authenticated;
-- the storage policies run as the signed-in person and call these
grant execute on function public.yb_album_can_write(text, boolean), public.yb_album_can_read(text) to authenticated;

comment on table public.yb_team_links is 'A team''s own pages (HTTPS, known hosts), set by its leader or the admin; public for approved teams.';
comment on table public.yb_places is 'The competition''s places with a map link; dates may pick one.';
comment on table public.yb_albums is 'Photo albums; a leader''s album waits for the admin; a team album shows only while every member agreed to photos.';
