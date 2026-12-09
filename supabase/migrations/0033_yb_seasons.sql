-- Yanabee 0033: seasons (owner, 9 Dec 2026: "think 2 years from the future ... so we don't regret later" -> "ok do it").
--
-- Until now the data knew one competition only. From here:
--   * yb_seasons: every season has a code, a title, a programme (one of the platform's seven team kinds), dates and a
--     status. Exactly one season is 'current' while it runs. The first competition (Surat as-Saff) is season one.
--   * teams.season_id: every team belongs to the season it registered in. No current season -> no new team.
--   * Closing a season (yb_season_close, the admin types the season's code): its public archive is kept for good (team
--     names, final standings when published, honours counted per team, the season's totals: no child's name), and
--     every account that took part gets one line of personal history (yb_season_history: team, place, own honours,
--     ayahs, days of practice, promises kept; a parent: the children's first names and teams). That line belongs to
--     the account: it is in the data download and goes with the account.
--   * Between seasons the admin removes the season's files (projects, news, team logos, albums: yb_season_files lists
--     them, and only then may the admin delete them through the Storage API).
--   * Starting the next season (yb_season_start) clears the season's data (teams and everything under them, results,
--     dates, memorisation, news, rooms, judges, the players' pool) and keeps accounts, preferences, places, the
--     library, ads, feedback rounds and the audit log. It refuses while a season is open, while season files remain,
--     without the new code typed again, and without the admin's word that the Excel copy was downloaded.
-- Everything that exists keeps working unchanged: the live season is simply "the data".
-- ASCII only. Safe to run twice.

-- ---------------------------------------------------------------- 1. seasons
create table if not exists public.yb_seasons (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  title      text not null,
  programme  text not null default 'quran',
  starts_on  date,
  ends_on    date,
  status     text not null default 'current',
  archive    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  closed_at  timestamptz,
  closed_by  uuid references public.profiles (id) on delete set null,
  constraint yb_season_code   check (code ~ '^[a-z0-9][a-z0-9-]{2,30}$'),
  constraint yb_season_title  check (char_length(btrim(title)) between 3 and 100),
  constraint yb_season_prog   check (programme in ('quran', 'scouts', 'sports', 'science', 'green', 'media', 'care')),
  constraint yb_season_status check (status in ('current', 'closed')),
  constraint yb_season_dates  check (starts_on is null or ends_on is null or ends_on >= starts_on)
);
create unique index if not exists yb_seasons_one_current on public.yb_seasons ((true)) where status = 'current';
alter table public.yb_seasons enable row level security;
alter table public.yb_seasons force row level security;
revoke all on public.yb_seasons from public, anon, authenticated;

-- season one: the first competition (competition.txt: 15 November 2026 - the ceremony on 31 January 2027)
insert into public.yb_seasons (code, title, programme, starts_on, ends_on, status)
select '2026-saff', U&'\0627\0644\0645\0633\0627\0628\0642\0629 \0627\0644\0623\0648\0644\0649: \0633\0648\0631\0629 \0627\0644\0635\0641',
       'quran', date '2026-11-15', date '2027-01-31', 'current'
where not exists (select 1 from public.yb_seasons);

create or replace function public.yb_current_season()
returns uuid
language sql stable security definer
set search_path = public, pg_temp
as $$ select s.id from public.yb_seasons s where s.status = 'current' $$;

-- ---------------------------------------------------------------- 2. teams belong to a season
alter table public.teams add column if not exists season_id uuid references public.yb_seasons (id) on delete set null;
create index if not exists teams_season_id_idx on public.teams (season_id);
update public.teams t set season_id = public.yb_current_season() where t.season_id is null;

create or replace function public.yb_teams_season()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  new.season_id := public.yb_current_season();
  if new.season_id is null then raise exception 'no_season' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists yb_teams_season on public.teams;
create trigger yb_teams_season before insert on public.teams for each row execute function public.yb_teams_season();

-- ---------------------------------------------------------------- 3. personal history
create table if not exists public.yb_season_history (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  season_id    uuid not null references public.yb_seasons (id) on delete cascade,
  role         text not null,
  team_name    text,
  rank         int,
  honours      jsonb not null default '[]'::jsonb,
  ayahs        int not null default 0,
  deed_days    int not null default 0,
  pledges_kept int not null default 0,
  children     jsonb not null default '[]'::jsonb,
  primary key (user_id, season_id, role),
  constraint yb_sh_role check (role in ('leader', 'member', 'parent'))
);
create index if not exists yb_season_history_season_idx on public.yb_season_history (season_id);
alter table public.yb_season_history enable row level security;
alter table public.yb_season_history force row level security;
revoke all on public.yb_season_history from public, anon, authenticated;

-- ---------------------------------------------------------------- 4. reading seasons
create or replace function public.yb_season_json(s public.yb_seasons)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', s.id, 'code', s.code, 'title', s.title, 'programme', s.programme,
                            'starts_on', s.starts_on, 'ends_on', s.ends_on, 'status', s.status, 'closed_at', s.closed_at)
$$;

-- everybody: the current season, and every closed season with its public archive (newest first)
create or replace function public.yb_seasons_public()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'current', (select public.yb_season_json(s) from public.yb_seasons s where s.status = 'current'),
    'past', coalesce((select jsonb_agg(public.yb_season_json(s) || jsonb_build_object('archive', s.archive) order by s.closed_at desc)
                        from public.yb_seasons s where s.status = 'closed'), '[]'::jsonb))
$$;

-- an account's own history, newest season first
create or replace function public.yb_my_seasons()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('season', s.title, 'code', s.code, 'programme', s.programme,
      'starts_on', s.starts_on, 'ends_on', s.ends_on, 'role', h.role, 'team_name', h.team_name, 'rank', h.rank,
      'honours', h.honours, 'ayahs', h.ayahs, 'deed_days', h.deed_days, 'pledges_kept', h.pledges_kept, 'children', h.children)
      order by s.closed_at desc, h.role)
    from public.yb_season_history h join public.yb_seasons s on s.id = h.season_id where h.user_id = auth.uid()), '[]'::jsonb);
end $$;

-- the season files: everything in the four buckets that belong to a season (projects, news, team logos, albums)
create or replace function public.yb_season_file_count()
returns int
language sql stable security definer
set search_path = public, pg_temp
as $$
  select count(*)::int from storage.objects o
   where o.bucket_id in ('yanabee-submissions', 'yanabee-feed', 'yanabee-logos', 'yanabee-albums')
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
           where x.bucket_id in ('yanabee-submissions', 'yanabee-feed', 'yanabee-logos', 'yanabee-albums')
           order by x.bucket_id, x.name limit 5000) o), '[]'::jsonb);
end $$;

-- between seasons (no current season) the admin may delete the season files
create or replace function public.yb_season_purge_ok()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select public.is_admin() and not exists (select 1 from public.yb_seasons s where s.status = 'current') $$;
drop policy if exists yb_season_purge_delete on storage.objects;
create policy yb_season_purge_delete on storage.objects for delete to authenticated
  using (bucket_id in ('yanabee-submissions', 'yanabee-feed', 'yanabee-logos', 'yanabee-albums') and (select public.yb_season_purge_ok()));

-- the admin: the current season (or the last one, closed) and what closing or starting would do
create or replace function public.yb_season_admin()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare cur public.yb_seasons%rowtype; last public.yb_seasons%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into cur from public.yb_seasons s where s.status = 'current';
  select * into last from public.yb_seasons s where s.status = 'closed' order by s.closed_at desc limit 1;
  return jsonb_build_object(
    'current', case when cur.id is null then null else public.yb_season_json(cur) end,
    'last', case when last.id is null then null else public.yb_season_json(last) || jsonb_build_object('archive', last.archive) end,
    'seasons', (select count(*) from public.yb_seasons),
    'teams', (select count(*) from public.teams),
    'approved', (select count(*) from public.teams t where t.status = 'approved' and coalesce(t.waitlist, false) = false),
    'participants', (select count(*) from public.team_members m join public.teams t on t.id = m.team_id
                      where t.status = 'approved' and coalesce(t.waitlist, false) = false),
    'accounts', (select count(*) from (
                   select m.user_id u from public.team_members m join public.teams t on t.id = m.team_id where m.user_id is not null and t.status = 'approved'
                   union select t.leader_id from public.teams t where t.status = 'approved' and t.leader_id is not null
                   union select l.parent_id from public.parent_links l join public.team_members m on m.id = l.member_id
                                           join public.teams t on t.id = m.team_id where t.status = 'approved') x),
    'published', public.yb_results_published(),
    'files', public.yb_season_file_count());
end $$;

-- ---------------------------------------------------------------- 5. closing a season
create or replace function public.yb_season_close(confirm text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  cur public.yb_seasons%rowtype;
  pub boolean := public.yb_results_published();
  arc jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into cur from public.yb_seasons s where s.status = 'current' for update;
  if cur.id is null then return jsonb_build_object('ok', false, 'error', 'no_season'); end if;
  if btrim(coalesce(yb_season_close.confirm, '')) <> cur.code then return jsonb_build_object('ok', false, 'error', 'confirm_mismatch'); end if;

  -- the public archive: names of teams, the standings (only when the results were published), honours counted per
  -- team, and the season's totals. No child's name, no person.
  arc := jsonb_build_object(
    'teams', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'area', t.area) order by t.name)
                         from public.teams t where t.status = 'approved' and coalesce(t.waitlist, false) = false), '[]'::jsonb),
    'standings', case when pub then coalesce((select jsonb_agg(jsonb_build_object('team', x.team_name, 'rank', x.rank, 'total', x.total,
                         'hifz', x.hifz, 'fahm', x.fahm, 'tatbiq', x.tatbiq, 'football', x.football, 'chess', x.chess) order by x.rank, x.team_name)
                         from public.yb_team_totals() x), '[]'::jsonb) else '[]'::jsonb end,
    'honours', coalesce((select jsonb_agg(jsonb_build_object('team', y.name, 'kind', y.kind, 'axis', y.axis, 'count', y.n) order by y.name, y.kind, y.axis)
                         from (select t.name, h.kind, h.axis, count(*) n from public.yb_honours h join public.teams t on t.id = h.team_id
                               group by t.name, h.kind, h.axis) y), '[]'::jsonb),
    'totals', jsonb_build_object(
      'teams',        (select count(*) from public.teams t where t.status = 'approved' and coalesce(t.waitlist, false) = false),
      'participants', (select count(*) from public.team_members m join public.teams t on t.id = m.team_id
                        where t.status = 'approved' and coalesce(t.waitlist, false) = false),
      'ayahs',        (select coalesce(sum(cardinality(h.ayahs)), 0) from public.yb_hifz_marks h),
      'whole_surah',  (select count(*) from public.yb_hifz_marks h where cardinality(h.ayahs) = 14),
      'deed_days',    (select count(*) from public.yb_deed_days),
      'pledges_kept', (select count(*) from public.yb_pledges p where p.done),
      'matches',      (select count(*) from public.yb_match_live l where l.status = 'approved'),
      'projects',     (select count(*) from public.yb_submissions s where s.status = 'accepted'),
      'meetings',     (select count(*) from public.yb_meetings)),
    'published', pub);

  -- personal history: members (with an account), leaders, parents
  insert into public.yb_season_history (user_id, season_id, role, team_name, rank, honours, ayahs, deed_days, pledges_kept)
  select m.user_id, cur.id, 'member', t.name,
         case when pub then (select x.rank from public.yb_team_totals() x where x.team_id = t.id) end,
         coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'axis', h.axis) order by h.kind, h.axis)
                     from public.yb_honours h where h.member_id = m.id), '[]'::jsonb),
         coalesce((select cardinality(hm.ayahs) from public.yb_hifz_marks hm where hm.user_id = m.user_id), 0),
         (select count(*) from public.yb_deed_days d where d.user_id = m.user_id),
         (select count(*) from public.yb_pledges p where p.user_id = m.user_id and p.done)
    from public.team_members m join public.teams t on t.id = m.team_id
   where m.user_id is not null and m.user_id is distinct from t.leader_id   -- the leader is listed as a member too: one line, as leader
     and t.status = 'approved' and coalesce(t.waitlist, false) = false
  on conflict (user_id, season_id, role) do nothing;

  insert into public.yb_season_history (user_id, season_id, role, team_name, rank, honours)
  select t.leader_id, cur.id, 'leader', t.name,
         case when pub then (select x.rank from public.yb_team_totals() x where x.team_id = t.id) end,
         coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'axis', h.axis)) from public.yb_honours h
                    where h.team_id = t.id and h.kind = 'leader'), '[]'::jsonb)
    from public.teams t
   where t.leader_id is not null and t.status = 'approved' and coalesce(t.waitlist, false) = false
  on conflict (user_id, season_id, role) do nothing;

  insert into public.yb_season_history (user_id, season_id, role, children)
  select l.parent_id, cur.id, 'parent',
         jsonb_agg(jsonb_build_object('first_name', split_part(btrim(m.full_name), ' ', 1), 'team_name', t.name) order by t.name, m.full_name)
    from public.parent_links l join public.team_members m on m.id = l.member_id join public.teams t on t.id = m.team_id
   where t.status = 'approved' and coalesce(t.waitlist, false) = false
   group by l.parent_id
  on conflict (user_id, season_id, role) do nothing;

  update public.yb_seasons s set status = 'closed', archive = arc, closed_at = now(), closed_by = auth.uid() where s.id = cur.id;
  perform public.yb_notify(array(select distinct h.user_id from public.yb_season_history h where h.season_id = cur.id),
                           'season_closed', jsonb_build_object('title', cur.title));
  insert into public.audit_log (user_id, action, detail)
  values (auth.uid(), 'season_close', jsonb_build_object('season', cur.code,
          'history', (select count(*) from public.yb_season_history h where h.season_id = cur.id)));
  return jsonb_build_object('ok', true, 'history', (select count(*) from public.yb_season_history h where h.season_id = cur.id));
end $$;

-- ---------------------------------------------------------------- 6. starting the next season
-- p: {code, title, programme, starts_on, ends_on, confirm (the code again), exported: true}
create or replace function public.yb_season_start(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  cd text; tt text; pg text; s1 date; s2 date;
  row public.yb_seasons%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if exists (select 1 from public.yb_seasons s where s.status = 'current') then return jsonb_build_object('ok', false, 'error', 'season_open'); end if;
  cd := lower(btrim(coalesce(p ->> 'code', '')));
  tt := public.yb_clean(p ->> 'title');
  pg := coalesce(nullif(btrim(coalesce(p ->> 'programme', '')), ''), 'quran');
  begin
    s1 := nullif(p ->> 'starts_on', '')::date;
    s2 := nullif(p ->> 'ends_on', '')::date;
  exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  if cd !~ '^[a-z0-9][a-z0-9-]{2,30}$' or char_length(tt) not between 3 and 100
     or pg not in ('quran', 'scouts', 'sports', 'science', 'green', 'media', 'care')
     or (s1 is not null and s2 is not null and s2 < s1) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if exists (select 1 from public.yb_seasons s where s.code = cd) then return jsonb_build_object('ok', false, 'error', 'duplicate'); end if;
  if lower(btrim(coalesce(p ->> 'confirm', ''))) <> cd then return jsonb_build_object('ok', false, 'error', 'confirm_mismatch'); end if;
  if coalesce(p ->> 'exported', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'export_first'); end if;
  if public.yb_season_file_count() > 0 then
    return jsonb_build_object('ok', false, 'error', 'files_left', 'files', public.yb_season_file_count());
  end if;

  -- the season's data; accounts, preferences, places, library, ads, feedback rounds and the audit log stay
  delete from public.teams;                -- members, parent links, projects, meetings, promises, honours, albums, ... go with them
  delete from public.yb_match_live;        -- and the scorers
  delete from public.yb_result_history;
  delete from public.yb_events;            -- and attendance, the match staff
  delete from public.tournament_state;
  delete from public.yb_hifz_marks;
  delete from public.yb_deed_days;
  delete from public.yb_parent_survey;
  delete from public.yb_posts;             -- and comments, reactions
  delete from public.yb_announcements;
  delete from public.yb_chat_messages;     -- and reports
  delete from public.yb_chat_mutes;
  delete from public.yb_chat_reads;
  delete from public.yb_incidents;
  delete from public.yb_week_themes;
  delete from public.yb_admin_tasks;
  delete from public.yb_lead_meets;
  delete from public.yb_judges;
  delete from public.yb_judge_oaths;
  delete from public.yb_seekers;
  delete from public.yb_join_attempts;
  update public.yb_feedback_rounds f set closed_at = coalesce(f.closed_at, now()) where f.closed_at is null;
  update public.yb_settings s set value = 'false'::jsonb, updated_by = auth.uid(), updated_at = now()
   where s.key in ('results_published', 'transfers_open', 'parent_survey_open', 'honours_announced');

  insert into public.yb_seasons (code, title, programme, starts_on, ends_on, status) values (cd, tt, pg, s1, s2, 'current') returning * into row;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'season_start', jsonb_build_object('season', cd));
  return jsonb_build_object('ok', true, 'season', public.yb_season_json(row));
end $$;

-- the admin corrects the current season's title, programme or dates
create or replace function public.yb_season_edit(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare tt text := public.yb_clean(p ->> 'title'); pg text := btrim(coalesce(p ->> 'programme', '')); s1 date; s2 date;
        row public.yb_seasons%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  begin
    s1 := nullif(p ->> 'starts_on', '')::date;
    s2 := nullif(p ->> 'ends_on', '')::date;
  exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  if char_length(tt) not between 3 and 100 or pg not in ('quran', 'scouts', 'sports', 'science', 'green', 'media', 'care')
     or (s1 is not null and s2 is not null and s2 < s1) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  update public.yb_seasons s set title = tt, programme = pg, starts_on = s1, ends_on = s2 where s.status = 'current' returning * into row;
  if row.id is null then return jsonb_build_object('ok', false, 'error', 'no_season'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'season_edit', jsonb_build_object('season', row.code));
  return jsonb_build_object('ok', true, 'season', public.yb_season_json(row));
end $$;

-- ---------------------------------------------------------------- 7. the data download carries the history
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
    'posts', coalesce((select jsonb_agg(jsonb_build_object('at', p.created_at, 'text', p.body, 'status', p.status, 'photos', cardinality(p.photos)) order by p.created_at)
      from public.yb_posts p where p.author = me), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('at', c.created_at, 'text', c.body) order by c.created_at) from public.yb_post_comments c where c.author = me), '[]'::jsonb),
    'phones_with_notifications', (select count(*) from public.yb_push_subs s where s.user_id = me),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'status', r.status, 'at', r.created_at, 'reply', r.reply) order by r.created_at)
      from public.yb_privacy_requests r where r.user_id = me), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on function public.yb_current_season(), public.yb_teams_season(), public.yb_season_json(public.yb_seasons),
  public.yb_seasons_public(), public.yb_my_seasons(), public.yb_season_file_count(), public.yb_season_files(), public.yb_season_purge_ok(),
  public.yb_season_admin(), public.yb_season_close(text), public.yb_season_start(jsonb), public.yb_season_edit(jsonb)
  from public, anon, authenticated;
grant execute on function public.yb_seasons_public() to anon, authenticated;
grant execute on function public.yb_season_purge_ok() to authenticated;
grant execute on function public.yb_my_seasons(), public.yb_season_files(), public.yb_season_admin(), public.yb_season_close(text),
  public.yb_season_start(jsonb), public.yb_season_edit(jsonb) to authenticated;
