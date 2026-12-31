-- Yanabee 0039: a room for each team. Text, pictures, stickers and voice notes.
-- The owner asked for it on 28 Dec 2026 (0009 had kept student chat off until then).
-- Children use it, so a room is never private between two people:
--   * in a room: the team's leader, its members who joined, their linked parents (read only, first names only), the admin.
--   * a member writes only once a guardian's consent is recorded.
--   * the server refuses phone numbers and e-mails, slows floods, and keeps pictures and voice notes in a private bucket.
--   * everyone may report; the leader hides; the admin sees everything, hides, shows again, mutes, switches kinds off.
--   * messages and files older than 180 days are removed by the admin's button; a new season clears them all.
-- ASCII only. Safe to run twice.

-- ---------------------------------------------------------------- 1. tables
create table if not exists public.yb_team_msgs (
  id          bigint generated always as identity primary key,
  team_id     uuid not null references public.teams (id) on delete cascade,
  author      uuid references public.profiles (id) on delete cascade,
  author_name text not null default '',
  author_role text not null default '',
  kind        text not null,
  body        text,
  sticker     text,
  path        text,
  secs        int,
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  hidden_by   uuid references public.profiles (id) on delete set null,
  hidden_at   timestamptz,
  constraint yb_tm_kind_chk check (
       (kind = 'text'    and body is not null and sticker is null and path is null and secs is null)
    or (kind = 'image'   and path is not null and sticker is null and secs is null)
    or (kind = 'sticker' and sticker is not null and body is null and path is null and secs is null)
    or (kind = 'voice'   and path is not null and secs is not null and secs between 1 and 60 and body is null and sticker is null)),
  constraint yb_tm_body_len check (body is null or char_length(btrim(body)) between 1 and 500),
  constraint yb_tm_sticker_chk check (sticker is null or sticker ~ '^[a-z]{2,20}$')
);
create index if not exists yb_team_msgs_team_idx on public.yb_team_msgs (team_id, id desc);
create index if not exists yb_team_msgs_author_idx on public.yb_team_msgs (author, created_at desc);
create index if not exists yb_team_msgs_hidden_by_idx on public.yb_team_msgs (hidden_by) where hidden_by is not null;
create unique index if not exists yb_team_msgs_path_idx on public.yb_team_msgs (path) where path is not null;

create table if not exists public.yb_team_msg_reports (
  message_id  bigint not null references public.yb_team_msgs (id) on delete cascade,
  reporter    uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  resolved    boolean not null default false,
  constraint yb_team_msg_reports_pkey primary key (message_id, reporter)
);
create index if not exists yb_team_msg_reports_reporter_idx on public.yb_team_msg_reports (reporter);

create table if not exists public.yb_team_msg_reads (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  team_id     uuid not null references public.teams (id) on delete cascade,
  last_id     bigint not null default 0,
  constraint yb_team_msg_reads_pkey primary key (user_id, team_id)
);
create index if not exists yb_team_msg_reads_team_idx on public.yb_team_msg_reads (team_id);

create table if not exists public.yb_team_chat_conf (
  id          boolean primary key default true,
  open        boolean not null default true,
  images      boolean not null default true,
  voice       boolean not null default true,
  updated_at  timestamptz not null default now(),
  constraint yb_tcc_one check (id)
);
insert into public.yb_team_chat_conf (id) values (true) on conflict (id) do nothing;

alter table public.yb_team_msgs enable row level security;
alter table public.yb_team_msgs force row level security;
alter table public.yb_team_msg_reports enable row level security;
alter table public.yb_team_msg_reports force row level security;
alter table public.yb_team_msg_reads enable row level security;
alter table public.yb_team_msg_reads force row level security;
alter table public.yb_team_chat_conf enable row level security;
alter table public.yb_team_chat_conf force row level security;
revoke all on public.yb_team_msgs, public.yb_team_msg_reports, public.yb_team_msg_reads, public.yb_team_chat_conf from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. who is who in a room
-- 'admin', 'leader', 'member', 'parent', or null (not in this room)
create or replace function public.yb_tchat_role(t uuid)
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$
  select case
    when auth.uid() is null or not exists (select 1 from public.teams x where x.id = t) then null
    when public.is_admin() then 'admin'
    when exists (select 1 from public.teams x where x.id = t and x.leader_id = auth.uid()) then 'leader'
    when exists (select 1 from public.team_members m where m.team_id = t and m.user_id = auth.uid()) then 'member'
    when exists (select 1 from public.parent_links l join public.team_members m on m.id = l.member_id
                  where l.parent_id = auth.uid() and m.team_id = t) then 'parent'
  end
$$;

-- why the caller may not write here; null = may write
create or replace function public.yb_tchat_block(t uuid, kind text default 'text')
returns text
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare r text := public.yb_tchat_role(t); c public.yb_team_chat_conf%rowtype;
begin
  if r is null then return 'permission_denied'; end if;
  if r = 'parent' then return 'chat_read_only'; end if;
  select * into c from public.yb_team_chat_conf x where x.id;
  if r <> 'admin' then
    if not coalesce(c.open, false) then return 'chat_closed'; end if;
    if public.yb_chat_muted(auth.uid()) then return 'chat_muted'; end if;
    if r = 'member' and not exists (select 1 from public.team_members m
        where m.team_id = t and m.user_id = auth.uid() and m.consent_status = 'received') then return 'consent_needed'; end if;
    if yb_tchat_block.kind = 'image' and not c.images then return 'kind_off'; end if;
    if yb_tchat_block.kind = 'voice' and not c.voice then return 'kind_off'; end if;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- 3. the private bucket: <team>/<writer>/<uuid>.<jpg|webm|m4a>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('yanabee-chat', 'yanabee-chat', false, 2097152, array['image/jpeg', 'audio/webm', 'audio/mp4'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'audio/webm', 'audio/mp4'];

create or replace function public.yb_tchat_can_write(path text, adding boolean)
returns boolean
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare parts text[] := string_to_array(coalesce(path, ''), '/'); t uuid; p text := path;
begin
  if auth.uid() is null then return false; end if;
  if not adding and public.is_admin() then return true; end if;
  if cardinality(parts) <> 3 or parts[2] <> auth.uid()::text
     or parts[3] !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|webm|m4a)$' then return false; end if;
  t := public.yb_try_uuid(parts[1]);
  if t is null then return false; end if;
  if not adding then   -- the writer takes back a file that no message uses
    return not exists (select 1 from public.yb_team_msgs m where m.path = p);
  end if;
  if public.yb_tchat_block(t, case when parts[3] like '%.jpg' then 'image' else 'voice' end) is not null then return false; end if;
  return (select count(*) from storage.objects o where o.bucket_id = 'yanabee-chat' and o.created_at > now() - interval '1 day'
            and split_part(o.name, '/', 2) = parts[2]) < 60;
end $$;

-- the room reads the file of a message that is not hidden; the admin reads all; the writer reads a file just sent
create or replace function public.yb_tchat_can_read(path text)
returns boolean
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare p text := path; t uuid; hid boolean;
begin
  if auth.uid() is null then return false; end if;
  if public.is_admin() then return true; end if;
  select m.team_id, m.hidden into t, hid from public.yb_team_msgs m where m.path = p;
  if t is null then return split_part(coalesce(p, ''), '/', 2) = auth.uid()::text; end if;
  return not hid and public.yb_tchat_role(t) is not null;
end $$;

drop policy if exists yb_tchat_obj_insert on storage.objects;
create policy yb_tchat_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'yanabee-chat' and public.yb_tchat_can_write(name, true));
drop policy if exists yb_tchat_obj_select on storage.objects;
create policy yb_tchat_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'yanabee-chat' and public.yb_tchat_can_read(name));
drop policy if exists yb_tchat_obj_delete on storage.objects;
create policy yb_tchat_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'yanabee-chat' and public.yb_tchat_can_write(name, false));

-- ---------------------------------------------------------------- 4. read
-- the latest 60 messages, oldest first (before = an id: the 60 before it), and what the caller may do here.
-- A hidden message keeps its place without its content, for everybody but the admin. A parent sees first names only.
create or replace function public.yb_team_chat(team_id uuid, before bigint default null)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare t uuid := yb_team_chat.team_id; r text := public.yb_tchat_role(yb_team_chat.team_id); me uuid := auth.uid(); adm boolean;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if r is null then raise exception 'permission_denied' using errcode = '42501'; end if;
  adm := r = 'admin';
  return jsonb_build_object('role', r, 'block', public.yb_tchat_block(t),
    'images', public.yb_tchat_block(t, 'image') is null, 'voice', public.yb_tchat_block(t, 'voice') is null,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.author = me,
        'author_name', case when r = 'parent' and m.author_role = 'member' then split_part(btrim(m.author_name), ' ', 1) else m.author_name end,
        'author_role', m.author_role, 'kind', m.kind,
        'body', case when m.hidden and not adm then null else m.body end,
        'sticker', case when m.hidden and not adm then null else m.sticker end,
        'path', case when m.hidden and not adm then null else m.path end,
        'secs', m.secs, 'hidden', m.hidden, 'by_author', m.hidden and m.hidden_by is not distinct from m.author, 'created_at', m.created_at,
        'reported', exists (select 1 from public.yb_team_msg_reports x where x.message_id = m.id and x.reporter = me),
        'reports', case when adm or (r = 'leader' and m.author <> me)
                        then (select count(*) from public.yb_team_msg_reports x where x.message_id = m.id and not x.resolved) else 0 end,
        'author_muted', adm and public.yb_chat_muted(m.author)) order by m.id)
      from (select x.* from public.yb_team_msgs x where x.team_id = t and (yb_team_chat.before is null or x.id < yb_team_chat.before)
             order by x.id desc limit 60) m), '[]'::jsonb));
end $$;

create or replace function public.yb_team_chat_seen(team_id uuid, last_id bigint)
returns void
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
begin
  if public.yb_tchat_role(yb_team_chat_seen.team_id) is null then raise exception 'permission_denied' using errcode = '42501'; end if;
  insert into public.yb_team_msg_reads as x (user_id, team_id, last_id)
  values (auth.uid(), yb_team_chat_seen.team_id, greatest(0, coalesce(yb_team_chat_seen.last_id, 0)))
  on conflict on constraint yb_team_msg_reads_pkey do update set last_id = greatest(x.last_id, excluded.last_id);
  update public.yb_notifications n set read_at = now()
   where n.user_id = auth.uid() and n.kind = 'team_chat' and n.read_at is null and n.data ->> 'team_id' = yb_team_chat_seen.team_id::text;
end $$;

create or replace function public.yb_team_chat_unread(team_id uuid)
returns int
language sql stable security definer
set search_path = public, pg_temp
as $$
  select case when public.yb_tchat_role(yb_team_chat_unread.team_id) is null then 0 else
    (select count(*)::int from public.yb_team_msgs m where m.team_id = yb_team_chat_unread.team_id and not m.hidden and m.author <> auth.uid()
        and m.id > coalesce((select x.last_id from public.yb_team_msg_reads x where x.user_id = auth.uid() and x.team_id = yb_team_chat_unread.team_id), 0)) end
$$;

-- ---------------------------------------------------------------- 5. write
create or replace function public.yb_team_chat_post(team_id uuid, kind text, body text default null, sticker text default null, path text default null, secs int default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  t uuid := yb_team_chat_post.team_id; k text := yb_team_chat_post.kind; p text := yb_team_chat_post.path; me uuid := auth.uid();
  b text := nullif(btrim(coalesce(yb_team_chat_post.body, '')), ''); r text; why text; nm text; mid bigint; tn text; who uuid[];
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  r := public.yb_tchat_role(t);
  if r is null then raise exception 'permission_denied' using errcode = '42501'; end if;
  if k is null or k not in ('text', 'image', 'sticker', 'voice') then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  why := public.yb_tchat_block(t, k);
  if why is not null then return jsonb_build_object('ok', false, 'error', why); end if;
  if char_length(coalesce(b, '')) > 500 or (k = 'text' and b is null) then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if b is not null and public.yb_has_contact(b) then return jsonb_build_object('ok', false, 'error', 'contact_not_allowed'); end if;
  if k in ('image', 'voice') and (p is null or split_part(p, '/', 1) <> t::text or split_part(p, '/', 2) <> me::text
       or p !~ (case when k = 'image' then '[.]jpg$' else '[.](webm|m4a)$' end)
       or not exists (select 1 from storage.objects o where o.bucket_id = 'yanabee-chat' and o.name = p)) then
    return jsonb_build_object('ok', false, 'error', 'photo_missing');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('yb_tchat' || me::text, 0));
  if exists (select 1 from public.yb_team_msgs m where m.author = me and m.created_at > now() - interval '2 seconds') then
    return jsonb_build_object('ok', false, 'error', 'too_fast');
  end if;
  if (select count(*) from public.yb_team_msgs m where m.author = me and m.created_at > now() - interval '1 day') >= 300 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  select case when r = 'member' then coalesce((select m.full_name from public.team_members m where m.team_id = t and m.user_id = me limit 1), x.full_name)
              else x.full_name end into nm from public.profiles x where x.id = me;
  begin
    insert into public.yb_team_msgs as m (team_id, author, author_name, author_role, kind, body, sticker, path, secs)
    values (t, me, left(coalesce(nm, ''), 80), r, k, case when k in ('text', 'image') then b end,
            case when k = 'sticker' then yb_team_chat_post.sticker end, case when k in ('image', 'voice') then p end,
            case when k = 'voice' then yb_team_chat_post.secs end)
    returning m.id into mid;
  exception when check_violation or unique_violation or not_null_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  insert into public.yb_team_msg_reads as x (user_id, team_id, last_id) values (me, t, mid)
  on conflict on constraint yb_team_msg_reads_pkey do update set last_id = greatest(x.last_id, excluded.last_id);
  -- the leader and the members are told once; nothing more until they open the room. Never the message itself.
  select x.name into tn from public.teams x where x.id = t;
  select coalesce(array_agg(u), '{}') into who
    from (select x.leader_id u from public.teams x where x.id = t union select m.user_id from public.team_members m where m.team_id = t) s
   where u is not null and u <> me
     and not exists (select 1 from public.yb_notifications n where n.user_id = u and n.kind = 'team_chat' and n.read_at is null
                       and n.data ->> 'team_id' = t::text and n.created_at > now() - interval '12 hours');
  perform public.yb_notify(who, 'team_chat', jsonb_build_object('team_id', t, 'team_name', tn));
  return jsonb_build_object('ok', true, 'id', mid);
end $$;

-- ---------------------------------------------------------------- 6. keep it safe
create or replace function public.yb_team_chat_report(message_id bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare m public.yb_team_msgs%rowtype; tn text; ld uuid; who uuid[];
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select x.* into m from public.yb_team_msgs x where x.id = yb_team_chat_report.message_id;
  if m.id is null or public.yb_tchat_role(m.team_id) is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if m.author = auth.uid() then return jsonb_build_object('ok', false, 'error', 'invalid_argument'); end if;
  insert into public.yb_team_msg_reports (message_id, reporter) values (m.id, auth.uid()) on conflict on constraint yb_team_msg_reports_pkey do nothing;
  if not found then return jsonb_build_object('ok', true); end if;
  select x.name, x.leader_id into tn, ld from public.teams x where x.id = m.team_id;
  -- the admin always; the leader too, unless the report is about the leader
  select coalesce(array_agg(u), '{}') into who
    from (select x.id u from public.profiles x where x.role::text = 'admin' union select ld where ld is distinct from m.author) s
   where u is not null and u <> auth.uid();
  perform public.yb_notify(who, 'team_chat_report', jsonb_build_object('team_id', m.team_id, 'team_name', tn));
  return jsonb_build_object('ok', true);
end $$;

-- hide: the writer (own message), the leader (any but the admin's), the admin. Show again: the admin only.
create or replace function public.yb_team_chat_hide(message_id bigint, hide boolean default true)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare m public.yb_team_msgs%rowtype; r text; h boolean := coalesce(yb_team_chat_hide.hide, true);
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select x.* into m from public.yb_team_msgs x where x.id = yb_team_chat_hide.message_id;
  r := public.yb_tchat_role(m.team_id);
  if m.id is null or r is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not (r = 'admin' or (h and r in ('leader', 'member') and m.author = auth.uid()) or (h and r = 'leader' and m.author_role <> 'admin')) then
    raise exception 'permission_denied' using errcode = '42501';
  end if;
  if m.hidden = h then return jsonb_build_object('ok', true); end if;
  update public.yb_team_msgs x set hidden = h, hidden_by = case when h then auth.uid() end, hidden_at = case when h then now() end where x.id = m.id;
  if r = 'admin' then update public.yb_team_msg_reports x set resolved = true where x.message_id = m.id; end if;
  if m.author is distinct from auth.uid() then
    insert into public.audit_log (user_id, action, detail)
    values (auth.uid(), case when h then 'team_chat_hide' else 'team_chat_show' end, jsonb_build_object('message_id', m.id, 'team_id', m.team_id));
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yb_team_chat_resolve(message_id bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  update public.yb_team_msg_reports x set resolved = true where x.message_id = yb_team_chat_resolve.message_id;
  return jsonb_build_object('ok', true);
end $$;

-- the same list as 0009: a muted person writes in no room and leaves no comment. yb_chat_unmute lifts it.
create or replace function public.yb_team_chat_mute(message_id bigint, hours int default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare u uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if yb_team_chat_mute.hours is not null and (yb_team_chat_mute.hours < 1 or yb_team_chat_mute.hours > 24 * 90) then
    return jsonb_build_object('ok', false, 'error', 'invalid_argument');
  end if;
  select m.author into u from public.yb_team_msgs m where m.id = yb_team_chat_mute.message_id;
  if u is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if exists (select 1 from public.profiles p where p.id = u and p.role::text = 'admin') then return jsonb_build_object('ok', false, 'error', 'invalid_argument'); end if;
  insert into public.yb_chat_mutes as x (user_id, until, muted_by)
  values (u, case when yb_team_chat_mute.hours is not null then now() + make_interval(hours => yb_team_chat_mute.hours) end, auth.uid())
  on conflict (user_id) do update set until = excluded.until, reason = null, muted_by = excluded.muted_by, created_at = now();
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'chat_mute', jsonb_build_object('target', u, 'hours', yb_team_chat_mute.hours));
  perform public.yb_notify(array[u], 'chat_muted', jsonb_build_object('hours', yb_team_chat_mute.hours));
  return jsonb_build_object('ok', true);
end $$;

-- the admin's desk: the switches and every room. p = null reads; p = {open, images, voice} changes what it names
create or replace function public.yb_team_chat_desk(p jsonb default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_team_chat_conf%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if yb_team_chat_desk.p is not null then
    if jsonb_typeof(yb_team_chat_desk.p) <> 'object'
       or exists (select 1 from jsonb_each(yb_team_chat_desk.p) e where e.key not in ('open', 'images', 'voice') or jsonb_typeof(e.value) <> 'boolean') then
      return jsonb_build_object('ok', false, 'error', 'invalid_data');
    end if;
    update public.yb_team_chat_conf x set open = coalesce((yb_team_chat_desk.p ->> 'open')::boolean, x.open),
      images = coalesce((yb_team_chat_desk.p ->> 'images')::boolean, x.images), voice = coalesce((yb_team_chat_desk.p ->> 'voice')::boolean, x.voice),
      updated_at = now() where x.id;
    insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'team_chat_conf', yb_team_chat_desk.p);
  end if;
  select x.* into c from public.yb_team_chat_conf x where x.id;
  return jsonb_build_object('ok', true, 'open', c.open, 'images', c.images, 'voice', c.voice,
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('team_id', t.id, 'team', t.name,
        'messages', (select count(*) from public.yb_team_msgs m where m.team_id = t.id),
        'last_at', (select max(m.created_at) from public.yb_team_msgs m where m.team_id = t.id),
        'reports', (select count(*) from public.yb_team_msg_reports x join public.yb_team_msgs m on m.id = x.message_id where m.team_id = t.id and not x.resolved)) order by t.name)
      from public.teams t), '[]'::jsonb));
end $$;

-- files to remove: older than 180 days, or a day old and used by no message. The page removes them through the storage API.
create or replace function public.yb_team_chat_old_files()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(o.name order by o.name) from (select x.name from storage.objects x where x.bucket_id = 'yanabee-chat'
    and (x.created_at < now() - interval '180 days'
         or (x.created_at < now() - interval '1 day' and not exists (select 1 from public.yb_team_msgs m where m.path = x.name)))
    order by x.name limit 1000) o), '[]'::jsonb);
end $$;

create or replace function public.yb_team_chat_purge()
returns int
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_team_msgs m where m.created_at < now() - interval '180 days';
  get diagnostics n = row_count;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'team_chat_purge', jsonb_build_object('deleted', n));
  return n;
end $$;

-- ---------------------------------------------------------------- 7. what already exists learns about the rooms
-- a person may turn the room's alerts off
alter table public.yb_profile_prefs drop constraint if exists yb_pp_notify_chk;
alter table public.yb_profile_prefs add constraint yb_pp_notify_chk check (notify_off <@ array['matches', 'projects', 'announcements', 'feed', 'chat']);
create or replace function public.yb_note_group(kind text)
returns text
language sql immutable
set search_path = public, pg_temp
as $$
  select case
           when kind in ('result_pending', 'result_approved') or kind like 'event_%' then 'matches'
           when kind in ('submission_new', 'submission_reviewed', 'submission_featured') then 'projects'
           when kind in ('announcement', 'week_theme', 'admin_task', 'survey_open', 'feedback_open') then 'announcements'
           when kind in ('post_pending', 'comment_new') then 'feed'
           when kind = 'team_chat' then 'chat'
         end
$$;

-- the season's file cleaning counts the chat files too (the rows go with their teams)
create or replace function public.yb_season_file_count()
returns int
language sql stable security definer
set search_path = public, pg_temp
as $$
  select count(*)::int from storage.objects o
   where o.bucket_id in ('yanabee-submissions', 'yanabee-feed', 'yanabee-logos', 'yanabee-albums', 'yanabee-chat')
$$;

create or replace function public.yb_season_files()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name) order by o.bucket_id, o.name)
    from (select x.bucket_id, x.name from storage.objects x
           where x.bucket_id in ('yanabee-submissions', 'yanabee-feed', 'yanabee-logos', 'yanabee-albums', 'yanabee-chat')
           order by x.bucket_id, x.name limit 5000) o), '[]'::jsonb);
end $$;

-- the copy of a person's data holds what they wrote in the room
create or replace function public.yb_my_data()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return jsonb_build_object('generated_at', now(),
    'profile', (select jsonb_build_object('full_name', p.full_name, 'email', p.email, 'phone', p.phone, 'role', p.role, 'created_at', p.created_at) from public.profiles p where p.id = me),
    'teams_led', coalesce((select jsonb_agg(jsonb_build_object('team', t.name, 'area', t.area, 'status', t.status, 'created_at', t.created_at)) from public.teams t where t.leader_id = me), '[]'::jsonb),
    'membership', coalesce((select jsonb_agg(jsonb_build_object('team', t.name, 'full_name', m.full_name, 'age', m.age, 'guardian_phone', m.guardian_phone, 'roles', m.roles,
        'consent', m.consent_status, 'photo_consent', m.photo_consent, 'joined_at', m.created_at,
        'meetings_attended', (select count(*) from public.yb_meet_present a where a.member_id = m.id)))
      from public.team_members m join public.teams t on t.id = m.team_id where m.user_id = me), '[]'::jsonb),
    'children', coalesce((select jsonb_agg(jsonb_build_object('full_name', m.full_name, 'team', t.name, 'age', m.age, 'consent', m.consent_status, 'photo_consent', m.photo_consent))
      from public.parent_links l join public.team_members m on m.id = l.member_id join public.teams t on t.id = m.team_id where l.parent_id = me), '[]'::jsonb),
    'promises', coalesce((select jsonb_agg(jsonb_build_object('week', p.week, 'field', p.field, 'text', p.body, 'kept', p.done, 'parent_note', p.parent_note) order by p.week)
      from public.yb_pledges p where p.user_id = me), '[]'::jsonb),
    'ayahs_marked', coalesce((select to_jsonb(h.ayahs) from public.yb_hifz_marks h where h.user_id = me), '[]'::jsonb),
    'practice_days', coalesce((select jsonb_agg(d.day order by d.day) from public.yb_deed_days d where d.user_id = me), '[]'::jsonb),
    'survey_answer', (select jsonb_build_object('q1', s.q1, 'q2', s.q2, 'q3', s.q3, 'note', s.note, 'at', s.answered_at) from public.yb_parent_survey s where s.parent_id = me),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('round', f.title, 'rating', a.rating, 'good', a.good, 'better', a.better, 'at', a.answered_at) order by a.answered_at)
      from public.yb_feedback a join public.yb_feedback_rounds f on f.id = a.round_id where a.user_id = me), '[]'::jsonb),
    'seasons', coalesce((select jsonb_agg(jsonb_build_object('season', s.title, 'role', h.role, 'team', h.team_name, 'rank', h.rank, 'honours', h.honours,
        'ayahs', h.ayahs, 'deed_days', h.deed_days, 'pledges_kept', h.pledges_kept, 'children', h.children) order by s.created_at)
      from public.yb_season_history h join public.yb_seasons s on s.id = h.season_id where h.user_id = me), '[]'::jsonb),
    'strong_programme', coalesce((select jsonb_agg(jsonb_build_object('round', r.title, 'form', public.yb_strong_form_json(a), 'status', a.status,
        'interview', jsonb_build_object('i1', a.i1, 'i2', a.i2, 'i3', a.i3, 'i4', a.i4, 'total', public.yb_strong_iv(a), 'note', a.interview_note),
        'group', (select g.name from public.yb_strong_groups g where g.id = a.group_id), 'pledge_signed_at', a.pledge_signed_at,
        'mentor_signed_at', a.mentor_signed_at, 'rating', a.rating, 'card', public.yb_strong_card_json(a.id), 'applied_at', a.created_at) order by a.created_at)
      from public.yb_strong_apps a join public.yb_prog_rounds r on r.id = a.round_id where a.user_id = me), '[]'::jsonb),
    'leaders_programme', coalesce((select jsonb_agg(public.yb_lead_json(c, false) || jsonb_build_object('round', r.title) order by c.created_at)
      from public.yb_lead_cands c join public.yb_prog_rounds r on r.id = c.round_id where c.user_id = me), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('at', p.created_at, 'text', p.body, 'status', p.status, 'photos', cardinality(p.photos)) order by p.created_at)
      from public.yb_posts p where p.author = me), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('at', c.created_at, 'text', c.body) order by c.created_at) from public.yb_post_comments c where c.author = me), '[]'::jsonb),
    'team_chat', coalesce((select jsonb_agg(jsonb_build_object('at', c.created_at, 'kind', c.kind, 'text', c.body, 'seconds', c.secs) order by c.id)
      from public.yb_team_msgs c where c.author = me), '[]'::jsonb),
    'phones_with_notifications', (select count(*) from public.yb_push_subs s where s.user_id = me),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'status', r.status, 'at', r.created_at, 'reply', r.reply) order by r.created_at)
      from public.yb_privacy_requests r where r.user_id = me), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- 8. privileges
revoke all on function public.yb_tchat_role(uuid), public.yb_tchat_block(uuid, text), public.yb_tchat_can_write(text, boolean), public.yb_tchat_can_read(text),
  public.yb_team_chat(uuid, bigint), public.yb_team_chat_seen(uuid, bigint), public.yb_team_chat_unread(uuid),
  public.yb_team_chat_post(uuid, text, text, text, text, int), public.yb_team_chat_report(bigint), public.yb_team_chat_hide(bigint, boolean),
  public.yb_team_chat_resolve(bigint), public.yb_team_chat_mute(bigint, int), public.yb_team_chat_desk(jsonb), public.yb_team_chat_old_files(),
  public.yb_team_chat_purge() from public, anon, authenticated;
grant execute on function public.yb_tchat_can_write(text, boolean), public.yb_tchat_can_read(text),
  public.yb_team_chat(uuid, bigint), public.yb_team_chat_seen(uuid, bigint), public.yb_team_chat_unread(uuid),
  public.yb_team_chat_post(uuid, text, text, text, text, int), public.yb_team_chat_report(bigint), public.yb_team_chat_hide(bigint, boolean),
  public.yb_team_chat_resolve(bigint), public.yb_team_chat_mute(bigint, int), public.yb_team_chat_desk(jsonb), public.yb_team_chat_old_files(),
  public.yb_team_chat_purge() to authenticated;

comment on table public.yb_team_msgs is 'A team''s supervised room: text, pictures, stickers, voice notes. No direct access; read and written through yb_team_chat*.';
comment on table public.yb_team_chat_conf is 'One row: whether the team rooms, their pictures and their voice notes are on.';
