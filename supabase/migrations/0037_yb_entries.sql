-- Yanabee 0037: a team enters only when the admin agrees, and every member writes their own details
-- (owner, 28 Dec 2026: "the admin needs to agree so the team goes in ... then each one write the name and everything").
--
--   1. A leader sends a short request (yb_entries): team name, own name, age, phone, area. No team exists yet.
--   2. The admin agrees or declines (yb_entry_decide, admin only). Agreeing creates the team as a draft with a place
--      (or on the reserve list when the 12 places are taken), keeps the request number, and removes the request row.
--   3. The team's join code opens a page where each member writes name, age and phone (yb_join_look, yb_join_write);
--      under 18 a guardian's name is required, and the signed paper consent is still collected as before.
--   4. With 5 to 7 members the leader names the two reciters and the chess player and sends the team for the final
--      check (yb_entry_send, or the account page). The review of 0003 / 0005 (consents, fee) is unchanged.
-- A leader without an account does 3 and 4 with the request number and phone (yb_track_request), until the team is
-- linked to an account. The two older doors are closed: a leader account no longer inserts a team directly, and
-- yb_register_team (pages saved before this change) now sends a request like everyone else. Names of members are shown to the leader only as "first name + initial".
-- ASCII only.

-- ---------------------------------------------------------------- 1. requests
create table if not exists public.yb_entries (
  id         uuid primary key default gen_random_uuid(),
  ref_code   text not null unique,
  team       text not null,
  area       text,
  leader     text not null,
  age        int not null,
  phone      text not null,
  phone_key  text not null,
  email      text,
  user_id    uuid references public.profiles (id) on delete cascade,
  status     text not null default 'asked',
  note       text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint yb_en_ref    check (ref_code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  constraint yb_en_team   check (char_length(team) between 2 and 60),
  constraint yb_en_area   check (area is null or char_length(area) <= 60),
  constraint yb_en_leader check (char_length(leader) between 2 and 80),
  constraint yb_en_age    check (age between 4 and 100),
  constraint yb_en_phone  check (char_length(phone) <= 30),
  constraint yb_en_email  check (email is null or char_length(email) <= 120),
  constraint yb_en_note   check (note is null or char_length(note) <= 500),
  constraint yb_en_status check (status in ('asked', 'declined'))
);
create index if not exists yb_entries_user_idx on public.yb_entries (user_id);
create unique index if not exists yb_entries_name_uq on public.yb_entries (public.yb_norm(team)) where status = 'asked';
alter table public.yb_entries enable row level security;
alter table public.yb_entries force row level security;
revoke all on public.yb_entries from public, anon, authenticated;
comment on table public.yb_entries is 'Requests to enter a team, before the admin agrees. Phones: functions only, never a direct read.';

-- a new season starts with no old requests
create or replace function public.yb_entries_season()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.yb_entries where true;   -- the API refuses a delete without a where (safeupdate)
  return null;
end $$;
drop trigger if exists yb_entries_season on public.yb_seasons;
create trigger yb_entries_season after insert on public.yb_seasons for each row execute function public.yb_entries_season();

-- the team made by yb_entry_decide belongs to the leader who asked, not to the admin who agreed. The setting lives
-- for one statement inside that function; the API cannot set it.
create or replace function public.yb_teams_bi()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  new.name := btrim(new.name);
  if public.yb_is_client() and coalesce(current_setting('yb.entry', true), '') <> 'on' then
    new.leader_id  := auth.uid();
    new.status     := 'draft';
    new.admin_note := null;
    new.join_code  := public.yb_new_join_code();
  elsif new.join_code is null then
    new.join_code := public.yb_new_join_code();
  end if;
  return new;
end $$;

-- "Yusuf Ali Hasan" -> "Yusuf A."
create or replace function public.yb_short_name(txt text)
returns text
language sql immutable
set search_path = public, pg_temp
as $$
  select split_part(x, ' ', 1) || case when split_part(x, ' ', 2) <> '' then ' ' || left(split_part(x, ' ', 2), 1) || '.' else '' end
    from (select regexp_replace(btrim(coalesce(txt, '')), '\s+', ' ', 'g') as x) s
$$;

create or replace function public.yb_entry_json(e public.yb_entries)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('ref', e.ref_code, 'team', e.team, 'area', e.area, 'status', e.status, 'note', e.note,
                            'created_at', e.created_at, 'decided_at', e.decided_at)
$$;

-- p = {team, leader, age, phone, email?, area?, pledges: true}
create or replace function public.yb_entry_ask(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  addr text := public.yb_client_addr();
  uid  uuid := auth.uid();
  v_team text; v_leader text; v_phone text; v_key text; v_email text; v_area text; v_age int;
  e public.yb_entries; code text; admins uuid[];
begin
  if uid is not null and coalesce(public.yb_role(), '') <> 'leader' then
    return jsonb_build_object('ok', false, 'error', 'wrong_role');
  end if;
  if public.yb_rate_count('reg:' || addr, interval '1 hour') >= 5
     or public.yb_rate_count('reg:*', interval '1 hour') >= 60
     or public.yb_rate_count('reg:*', interval '1 day') >= 150 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  perform public.yb_rate_hit('reg:' || addr);
  perform public.yb_rate_hit('reg:*');
  -- requests are not kept for ever: a declined one for 30 days, a forgotten one for 120
  delete from public.yb_entries x where (x.status = 'declined' and x.decided_at < now() - interval '30 days')
                                     or x.created_at < now() - interval '120 days';

  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_argument'); end if;
  v_team   := regexp_replace(btrim(coalesce(p ->> 'team', '')), '\s+', ' ', 'g');
  v_leader := regexp_replace(btrim(coalesce(p ->> 'leader', '')), '\s+', ' ', 'g');
  v_phone  := btrim(coalesce(p ->> 'phone', ''));
  v_key    := public.yb_phone_key(v_phone);
  v_email  := nullif(btrim(coalesce(p ->> 'email', '')), '');
  v_area   := nullif(btrim(coalesce(p ->> 'area', '')), '');
  begin v_age := (p ->> 'age')::int; exception when others then v_age := null; end;
  if char_length(v_team) not between 2 and 60 then return jsonb_build_object('ok', false, 'error', 'bad_team_name'); end if;
  if char_length(v_leader) not between 2 and 80 then return jsonb_build_object('ok', false, 'error', 'bad_leader'); end if;
  if v_age is null or v_age not between 4 and 100 then return jsonb_build_object('ok', false, 'error', 'bad_age'); end if;
  if char_length(public.yb_digits(v_phone)) < 7 or char_length(v_phone) > 30 then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if v_email is not null and (char_length(v_email) > 120 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    return jsonb_build_object('ok', false, 'error', 'bad_email');
  end if;
  if v_area is not null and char_length(v_area) > 60 then return jsonb_build_object('ok', false, 'error', 'bad_area'); end if;
  if coalesce(p ->> 'pledges', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'pledges_required'); end if;
  if public.yb_current_season() is null then return jsonb_build_object('ok', false, 'error', 'no_season'); end if;

  -- the same request twice (double tap, a lost answer), or a leader account that already waits
  select * into e from public.yb_entries x
   where x.status = 'asked' and ((public.yb_norm(x.team) = public.yb_norm(v_team) and x.phone_key = v_key) or (uid is not null and x.user_id = uid))
   limit 1;
  if found then return jsonb_build_object('ok', true, 'ref', e.ref_code, 'duplicate', true, 'entry', public.yb_entry_json(e)); end if;
  if public.yb_rate_count('regp:' || v_key, interval '1 day') >= 3 then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  if uid is not null and exists (select 1 from public.teams t where t.leader_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'already_leading');
  end if;
  if exists (select 1 from public.teams t where public.yb_norm(t.name) = public.yb_norm(v_team))
     or exists (select 1 from public.yb_entries x where x.status = 'asked' and public.yb_norm(x.team) = public.yb_norm(v_team)) then
    return jsonb_build_object('ok', false, 'error', 'team_name_taken');
  end if;
  if uid is not null then delete from public.yb_entries x where x.user_id = uid; end if;   -- asking again after a no
  code := public.yb_new_ref_code();
  begin
    insert into public.yb_entries (ref_code, team, area, leader, age, phone, phone_key, email, user_id)
    values (code, v_team, v_area, v_leader, v_age, v_phone, v_key, v_email, uid) returning * into e;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'team_name_taken');
  end;
  perform public.yb_rate_hit('regp:' || v_key);
  select coalesce(array_agg(x.id), '{}') into admins from public.profiles x where x.role = 'admin';
  perform public.yb_notify(admins, 'entry_asked', jsonb_build_object('team_name', v_team));
  return jsonb_build_object('ok', true, 'ref', code, 'entry', public.yb_entry_json(e));
end $$;

-- no team without the admin's yes: the account page asks now (yb_entry_ask) instead of inserting
revoke insert on public.teams from public, anon, authenticated;

-- an old copy of the register page still calls this with the whole form: it becomes a request, nothing more
create or replace function public.yb_register_team(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' then return public.yb_entry_ask(null); end if;
  return public.yb_entry_ask(jsonb_build_object('team', p -> 'team', 'leader', p -> 'leader', 'age', p -> 'members' -> 0 -> 'age',
    'phone', p -> 'phone', 'email', p -> 'email', 'area', p -> 'area', 'pledges', p -> 'pledges'));
end $$;

-- the signed-in leader's own waiting (or declined) request
create or replace function public.yb_entry_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare e public.yb_entries;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into e from public.yb_entries x where x.user_id = auth.uid() order by x.created_at desc limit 1;
  if not found then return null; end if;
  return public.yb_entry_json(e);
end $$;

-- ---------------------------------------------------------------- 2. the admin's answer
create or replace function public.yb_entry_list()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'ref', e.ref_code, 'team', e.team, 'area', e.area, 'leader', e.leader,
           'age', e.age, 'phone', e.phone, 'email', e.email, 'account', e.user_id is not null, 'created_at', e.created_at) order by e.created_at)
    from public.yb_entries e where e.status = 'asked'), '[]'::jsonb);
end $$;

create or replace function public.yb_entry_decide(id uuid, accept boolean, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  e public.yb_entries; tid uuid; full_up boolean; lead uuid;
  nt text := nullif(btrim(coalesce(yb_entry_decide.note, '')), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if yb_entry_decide.accept is null or char_length(coalesce(nt, '')) > 500 then return jsonb_build_object('ok', false, 'error', 'invalid_argument'); end if;
  select * into e from public.yb_entries x where x.id = yb_entry_decide.id and x.status = 'asked' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;

  if not yb_entry_decide.accept then
    update public.yb_entries x set status = 'declined', note = nt, decided_at = now() where x.id = e.id;
    perform public.yb_notify(array_remove(array[e.user_id], null), 'entry_declined', jsonb_build_object('team_name', e.team, 'note', nt));
    insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'entry_declined', jsonb_build_object('ref', e.ref_code));
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;

  if public.yb_current_season() is null then return jsonb_build_object('ok', false, 'error', 'no_season'); end if;
  if exists (select 1 from public.teams t where public.yb_norm(t.name) = public.yb_norm(e.team)) then
    return jsonb_build_object('ok', false, 'error', 'team_name_taken');
  end if;
  -- an account that leads another team by now (or is no longer a leader) links later with the request number
  select x.id into lead from public.profiles x
   where x.id = e.user_id and x.role = 'leader' and not exists (select 1 from public.teams t where t.leader_id = x.id);
  perform pg_advisory_xact_lock(hashtext('yb_team_places'));
  full_up := public.yb_seats_taken() >= public.yb_team_target();
  perform set_config('yb.entry', 'on', true);
  insert into public.teams (name, area, join_code, status, leader_id, ref_code, waitlist, waitlist_at)
  values (e.team, e.area, public.yb_new_join_code(), 'draft', lead, e.ref_code, full_up, case when full_up then clock_timestamp() end)
  returning teams.id into tid;
  perform set_config('yb.entry', '', true);
  if lead is null then
    insert into public.team_members (team_id, full_name, age, guardian_phone, is_leader) values (tid, e.leader, e.age, e.phone, true);
  else
    update public.team_members m set full_name = e.leader, age = e.age, guardian_phone = e.phone where m.team_id = tid and m.is_leader;
  end if;
  insert into public.yb_registrations (team_id, phone, phone_key, email) values (tid, e.phone, e.phone_key, e.email);
  delete from public.yb_entries x where x.id = e.id;
  perform public.yb_notify(array_remove(array[lead], null), 'entry_accepted', jsonb_build_object('team_id', tid, 'team_name', e.team));
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'entry_accepted', jsonb_build_object('team_id', tid, 'ref', e.ref_code));
  return jsonb_build_object('ok', true, 'status', 'accepted', 'team_id', tid, 'waitlist', full_up);
end $$;

-- ---------------------------------------------------------------- 3. each member writes their own details
create or replace function public.yb_join_look(code text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  k text := 'jlook:' || public.yb_client_addr();
  t public.teams; n int;
begin
  if public.yb_rate_count(k, interval '15 minutes') >= 15 then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  select * into t from public.teams x where x.join_code = upper(regexp_replace(coalesce(yb_join_look.code, ''), '[^A-Za-z0-9]', '', 'g'));
  if not found then
    perform public.yb_rate_hit(k);
    return jsonb_build_object('ok', false, 'error', 'team_not_found');
  end if;
  select count(*) into n from public.team_members m where m.team_id = t.id;
  return jsonb_build_object('ok', true, 'team', t.name, 'members', n, 'max', 7,
    'state', case when t.status not in ('draft', 'returned') then 'closed' when n >= 7 then 'full' else 'open' end);
end $$;

-- p = {name, age, phone, guardian?}: phone is the guardian's for a member under 18
create or replace function public.yb_join_write(code text, p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  k text := 'jwrite:' || public.yb_client_addr();
  uid uuid := auth.uid();
  t public.teams; n int; nm text; ag int; ph text; g text; me uuid;
begin
  if public.yb_rate_count(k, interval '1 hour') >= 40 then return jsonb_build_object('ok', false, 'error', 'rate_limited'); end if;
  perform public.yb_rate_hit(k);
  select * into t from public.teams x where x.join_code = upper(regexp_replace(coalesce(yb_join_write.code, ''), '[^A-Za-z0-9]', '', 'g')) for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'team_not_found'); end if;
  if t.status not in ('draft', 'returned') then return jsonb_build_object('ok', false, 'error', 'roster_locked'); end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_argument'); end if;
  nm := regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
  ph := btrim(coalesce(p ->> 'phone', ''));
  g  := nullif(regexp_replace(btrim(coalesce(p ->> 'guardian', '')), '\s+', ' ', 'g'), '');
  begin ag := (p ->> 'age')::int; exception when others then ag := null; end;
  if char_length(nm) not between 2 and 80 then return jsonb_build_object('ok', false, 'error', 'bad_member'); end if;
  if ag is null or ag not between 4 and 100 then return jsonb_build_object('ok', false, 'error', 'bad_age'); end if;
  if char_length(public.yb_digits(ph)) < 7 or char_length(ph) > 30 then return jsonb_build_object('ok', false, 'error', 'bad_contact'); end if;
  if ag < 18 and (g is null or char_length(g) < 2) then return jsonb_build_object('ok', false, 'error', 'guardian_required'); end if;
  if char_length(coalesce(g, '')) > 80 then return jsonb_build_object('ok', false, 'error', 'invalid_argument'); end if;
  if exists (select 1 from public.team_members m where m.team_id = t.id and public.yb_norm(m.full_name) = public.yb_norm(nm)) then
    return jsonb_build_object('ok', false, 'error', 'duplicate_member');
  end if;
  select count(*) into n from public.team_members m where m.team_id = t.id;
  if n >= 7 then return jsonb_build_object('ok', false, 'error', 'team_full'); end if;
  -- a signed-in member with no team is linked at once
  if uid is not null and public.yb_role() = 'member' and not exists (select 1 from public.team_members m where m.user_id = uid) then me := uid; end if;
  insert into public.team_members (team_id, full_name, age, guardian_name, guardian_phone, user_id)
  values (t.id, nm, ag, case when ag < 18 then g end, ph, me);
  perform public.yb_notify(array_remove(array[t.leader_id], null), 'member_wrote',
    jsonb_build_object('team_id', t.id, 'team_name', t.name, 'first_name', split_part(nm, ' ', 1), 'members', n + 1));
  return jsonb_build_object('ok', true, 'team', t.name, 'members', n + 1, 'minor', ag < 18, 'linked', me is not null);
end $$;

-- ---------------------------------------------------------------- 4. the leader follows, corrects and sends
create or replace function public.yb_track_request(ref text, phone text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  k text := 'track:' || public.yb_client_addr();
  c text := public.yb_ref_norm(yb_track_request.ref);
  e public.yb_entries; r jsonb; t public.teams;
begin
  if public.yb_rate_count(k, interval '15 minutes') < 10 and public.yb_rate_count('ref:' || left(c, 12), interval '15 minutes') < 5 then
    select * into e from public.yb_entries x where x.ref_code = c and x.phone_key = public.yb_phone_key(yb_track_request.phone);
    if found then return jsonb_build_object('ok', true, 'entry', public.yb_entry_json(e)); end if;
  end if;
  r := public.yb_ref_team(yb_track_request.ref, yb_track_request.phone, k);
  if not (r ->> 'ok')::boolean then return r; end if;
  select * into t from public.teams x where x.id = (r ->> 'team_id')::uuid;
  return jsonb_build_object('ok', true, 'team', public.yb_checklist_of(t.id))
    || case when t.leader_id is null and t.status in ('draft', 'returned') then jsonb_build_object('fill', jsonb_build_object(
         'code', t.join_code,
         'members', (select jsonb_agg(jsonb_build_object('id', m.id, 'name', public.yb_short_name(m.full_name), 'leader', m.is_leader,
                       'minor', coalesce(m.age < 18, false), 'roles', to_jsonb(m.roles)) order by m.is_leader desc, m.created_at)
                       from public.team_members m where m.team_id = t.id))) else '{}'::jsonb end;
end $$;

-- the leader removes a wrong line; the member can write it again
create or replace function public.yb_entry_drop(ref text, phone text, member_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare r jsonb; t public.teams;
begin
  r := public.yb_ref_team(yb_entry_drop.ref, yb_entry_drop.phone, 'track:' || public.yb_client_addr());
  if not (r ->> 'ok')::boolean then return r; end if;
  select * into t from public.teams x where x.id = (r ->> 'team_id')::uuid for update;
  if t.leader_id is not null then return jsonb_build_object('ok', false, 'error', 'already_claimed'); end if;
  if t.status not in ('draft', 'returned') then return jsonb_build_object('ok', false, 'error', 'roster_locked'); end if;
  delete from public.team_members m where m.id = yb_entry_drop.member_id and m.team_id = t.id and not m.is_leader;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yb_entry_send(ref text, phone text, reciter uuid, reserve uuid, chess uuid, coord uuid default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare r jsonb; t public.teams; n int; ids uuid[];
begin
  r := public.yb_ref_team(yb_entry_send.ref, yb_entry_send.phone, 'track:' || public.yb_client_addr());
  if not (r ->> 'ok')::boolean then return r; end if;
  select * into t from public.teams x where x.id = (r ->> 'team_id')::uuid for update;
  if t.leader_id is not null then return jsonb_build_object('ok', false, 'error', 'already_claimed'); end if;
  if t.status not in ('draft', 'returned') then return jsonb_build_object('ok', false, 'error', 'roster_locked'); end if;
  select count(*), array_agg(m.id) into n, ids from public.team_members m where m.team_id = t.id;
  if n < 5 or n > 7 then return jsonb_build_object('ok', false, 'error', 'members_count_invalid'); end if;
  if not (coalesce(yb_entry_send.reciter = any (ids), false) and coalesce(yb_entry_send.reserve = any (ids), false)
          and coalesce(yb_entry_send.chess = any (ids), false) and (yb_entry_send.coord is null or yb_entry_send.coord = any (ids))) then
    return jsonb_build_object('ok', false, 'error', 'bad_nominee');
  end if;
  if yb_entry_send.reciter = yb_entry_send.reserve then return jsonb_build_object('ok', false, 'error', 'same_reciters'); end if;
  update public.team_members m
     set roles = array_remove(array[case when m.id = yb_entry_send.reciter then 'reciter' end, case when m.id = yb_entry_send.reserve then 'reserve' end,
                                    case when m.id = yb_entry_send.chess then 'chess' end, case when m.id = yb_entry_send.coord then 'coord' end], null)
   where m.team_id = t.id;
  update public.teams x set status = 'submitted' where x.id = t.id;
  return jsonb_build_object('ok', true, 'team', public.yb_checklist_of(t.id));
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on function public.yb_entries_season(), public.yb_teams_bi(), public.yb_short_name(text), public.yb_entry_json(public.yb_entries),
  public.yb_register_team(jsonb), public.yb_entry_ask(jsonb), public.yb_entry_mine(), public.yb_entry_list(), public.yb_entry_decide(uuid, boolean, text),
  public.yb_join_look(text), public.yb_join_write(text, jsonb), public.yb_track_request(text, text),
  public.yb_entry_drop(text, text, uuid), public.yb_entry_send(text, text, uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.yb_register_team(jsonb), public.yb_entry_ask(jsonb), public.yb_join_look(text), public.yb_join_write(text, jsonb), public.yb_track_request(text, text),
  public.yb_entry_drop(text, text, uuid), public.yb_entry_send(text, text, uuid, uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.yb_entry_mine(), public.yb_entry_list(), public.yb_entry_decide(uuid, boolean, text) to authenticated;
