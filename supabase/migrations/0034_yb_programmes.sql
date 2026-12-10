-- Yanabee 0034: the two programmes of the owner's files (10 Dec 2026: "ok now do what is in these files and do it
-- fouces in every word" -> "Do needs to be done so it becomes perfect", "Use site's contact").
--
--  A. "the strong believer" (al-mu'min al-qawi) (strong.txt, ages 17-22, 12 weeks):
--     * yb_prog_rounds: a round of a programme (kind 'strong' or 'leaders'): title, closing date for applications,
--       start date, status open -> closed -> running -> done. One round of each kind at a time.
--     * yb_strong_apps: the sign-up form of section 06 on the site instead of Google Forms (one per account and round):
--       1 the three-part name, age 17-22, WhatsApp, area, a guardian's phone for school students; 2 grade 11/12 or the
--       university major, the school or university; 3 sport level, favourite games, health notes for the coach;
--       4 the axis that attracts most, past volunteering, the skill to gain in 3 months; 5 the commitment.
--       Then the interview of section 07: four criteria 0-5 (out of 20) and the committee's decision
--       (20-15 accept, 14-11 waitlist / conditional, under 11 a kind apology: suggested, the committee decides).
--     * yb_strong_groups: groups of 8-10 under a mentor (an account the admin names by e-mail).
--     * yb_strong_cards: the strength card of section 04: each week 0-5 on four axes (20 a week, 240 in all) with the
--       mentor's note; the general rating; the pledge signed by the participant and by the mentor.
--  B. Phase two "preparing the leaders and outstanding assistants" (leaders.txt, 16 weeks):
--     * yb_lead_cands: supervisors (team leaders) nominate outstanding members of phase one on the four 25% criteria;
--       the project's administration reviews the nominations. A name and team are kept as written (a child may have
--       no account; the season's teams are cleared when the next season starts, so nothing here points at them).
--     * yb_lead_evals: the weekly leadership evaluation, four criteria x 25%. Attendance of the training meetings.
--     * the final result: pass = at least 75% with the practical test (leading an activity of 30-60 minutes) passed
--       and the safety rules kept; the certificate "recognised assistant leader" and the medal "leadership excellence"; the
--       list of those ready for new teams.
--  Everything is private: the applicant sees their own form, decision, group, card and result; the mentor sees the
--  members of their own groups; the admin sees all. No name is public. The account's data download carries it, and
--  deleting the account deletes it. A finished round can be deleted by the admin.
-- ASCII only. Safe to run twice.

-- ---------------------------------------------------------------- 1. rounds
create table if not exists public.yb_prog_rounds (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  title       text not null,
  status      text not null default 'open',
  apply_until date,
  starts_on   date,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.profiles (id) on delete set null,
  done_at     timestamptz,
  constraint yb_prog_kind   check (kind in ('strong', 'leaders')),
  constraint yb_prog_title  check (char_length(btrim(title)) between 3 and 100),
  constraint yb_prog_status check (status in ('open', 'closed', 'running', 'done'))
);
create unique index if not exists yb_prog_rounds_one_active on public.yb_prog_rounds (kind) where status <> 'done';
create index if not exists yb_prog_rounds_created_by_idx on public.yb_prog_rounds (created_by);

-- ---------------------------------------------------------------- 2. "the strong believer" (al-mu'min al-qawi)
create table if not exists public.yb_strong_groups (
  id         uuid primary key default gen_random_uuid(),
  round_id   uuid not null references public.yb_prog_rounds (id) on delete cascade,
  name       text not null,
  mentor_id  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint yb_sg_name check (char_length(btrim(name)) between 2 and 40),
  unique (round_id, name)
);
create index if not exists yb_strong_groups_mentor_idx on public.yb_strong_groups (mentor_id);

create table if not exists public.yb_strong_apps (
  id               uuid primary key default gen_random_uuid(),
  round_id         uuid not null references public.yb_prog_rounds (id) on delete cascade,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  full_name        text not null,
  age              int not null,
  whatsapp         text not null,
  area             text not null,
  guardian_phone   text,
  level            text not null,
  grade            text,
  major            text,
  school           text not null,
  sport_level      text not null,
  games            text,
  health_note      text,
  axis_pref        text not null,
  volunteering     text,
  skill_goal       text not null,
  pledge           boolean not null default false,
  status           text not null default 'submitted',
  i1               smallint,
  i2               smallint,
  i3               smallint,
  i4               smallint,
  interview_note   text,
  interviewed_by   uuid references public.profiles (id) on delete set null,
  interviewed_at   timestamptz,
  decided_at       timestamptz,
  group_id         uuid references public.yb_strong_groups (id) on delete set null,
  pledge_signed_at timestamptz,
  mentor_signed_at timestamptz,
  mentor_signed_by uuid references public.profiles (id) on delete set null,
  rating           text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (round_id, user_id),
  constraint yb_sa_age    check (age between 17 and 22),
  constraint yb_sa_level  check (level in ('school', 'university')),
  constraint yb_sa_grade  check (grade is null or grade in ('11', '12')),
  constraint yb_sa_sport  check (sport_level in ('none', 'sometimes', 'regular')),
  constraint yb_sa_axis   check (axis_pref in ('physical', 'cultural', 'skills', 'volunteer')),
  constraint yb_sa_status check (status in ('submitted', 'accepted', 'waitlist', 'declined', 'withdrawn')),
  constraint yb_sa_iv     check (coalesce(i1, 0) between 0 and 5 and coalesce(i2, 0) between 0 and 5
                                 and coalesce(i3, 0) between 0 and 5 and coalesce(i4, 0) between 0 and 5),
  constraint yb_sa_len    check (char_length(full_name) <= 80 and char_length(whatsapp) <= 30 and char_length(area) <= 60
                                 and char_length(coalesce(guardian_phone, '')) <= 30 and char_length(coalesce(major, '')) <= 60
                                 and char_length(school) <= 80 and char_length(coalesce(games, '')) <= 120
                                 and char_length(coalesce(health_note, '')) <= 300 and char_length(coalesce(volunteering, '')) <= 300
                                 and char_length(skill_goal) <= 200 and char_length(coalesce(interview_note, '')) <= 500
                                 and char_length(coalesce(rating, '')) <= 120)
);
create index if not exists yb_strong_apps_user_idx on public.yb_strong_apps (user_id);
create index if not exists yb_strong_apps_group_idx on public.yb_strong_apps (group_id);
create index if not exists yb_strong_apps_iby_idx on public.yb_strong_apps (interviewed_by);
create index if not exists yb_strong_apps_msby_idx on public.yb_strong_apps (mentor_signed_by);

create table if not exists public.yb_strong_cards (
  app_id   uuid not null references public.yb_strong_apps (id) on delete cascade,
  week     smallint not null,
  s1       smallint not null,
  s2       smallint not null,
  s3       smallint not null,
  s4       smallint not null,
  note     text,
  by_id    uuid references public.profiles (id) on delete set null,
  at       timestamptz not null default now(),
  primary key (app_id, week),
  constraint yb_sc_week  check (week between 1 and 12),
  constraint yb_sc_score check (s1 between 0 and 5 and s2 between 0 and 5 and s3 between 0 and 5 and s4 between 0 and 5),
  constraint yb_sc_note  check (char_length(coalesce(note, '')) <= 300)
);
create index if not exists yb_strong_cards_by_idx on public.yb_strong_cards (by_id);

-- ---------------------------------------------------------------- 3. phase two
create table if not exists public.yb_lead_cands (
  id             uuid primary key default gen_random_uuid(),
  round_id       uuid not null references public.yb_prog_rounds (id) on delete cascade,
  user_id        uuid references public.profiles (id) on delete cascade,
  full_name      text not null,
  team_name      text not null,
  nominated_by   uuid references public.profiles (id) on delete set null,
  c1             smallint not null,
  c2             smallint not null,
  c3             smallint not null,
  c4             smallint not null,
  reason         text,
  status         text not null default 'nominated',
  review_note    text,
  reviewed_by    uuid references public.profiles (id) on delete set null,
  reviewed_at    timestamptz,
  attended       smallint[] not null default '{}',
  practical_ok   boolean,
  practical_note text,
  safety_ok      boolean,
  score          numeric(5, 2),
  result         text,
  medal          boolean not null default false,
  final_by       uuid references public.profiles (id) on delete set null,
  final_at       timestamptz,
  created_at     timestamptz not null default now(),
  constraint yb_lc_crit   check (c1 between 0 and 25 and c2 between 0 and 25 and c3 between 0 and 25 and c4 between 0 and 25),
  constraint yb_lc_status check (status in ('nominated', 'accepted', 'declined', 'withdrawn')),
  constraint yb_lc_result check (result is null or result in ('pass', 'fail')),
  constraint yb_lc_weeks  check (attended <@ '{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16}'::smallint[]),
  constraint yb_lc_len    check (char_length(full_name) between 2 and 80 and char_length(team_name) between 2 and 60
                                 and char_length(coalesce(reason, '')) <= 400 and char_length(coalesce(review_note, '')) <= 300
                                 and char_length(coalesce(practical_note, '')) <= 300)
);
create unique index if not exists yb_lead_cands_one_name on public.yb_lead_cands (round_id, lower(full_name), lower(team_name));
create unique index if not exists yb_lead_cands_one_user on public.yb_lead_cands (round_id, user_id) where user_id is not null;
create index if not exists yb_lead_cands_user_idx on public.yb_lead_cands (user_id);
create index if not exists yb_lead_cands_nby_idx on public.yb_lead_cands (nominated_by);
create index if not exists yb_lead_cands_rby_idx on public.yb_lead_cands (reviewed_by);
create index if not exists yb_lead_cands_fby_idx on public.yb_lead_cands (final_by);

create table if not exists public.yb_lead_evals (
  cand_id uuid not null references public.yb_lead_cands (id) on delete cascade,
  week    smallint not null,
  c1      smallint not null,
  c2      smallint not null,
  c3      smallint not null,
  c4      smallint not null,
  note    text,
  by_id   uuid references public.profiles (id) on delete set null,
  at      timestamptz not null default now(),
  primary key (cand_id, week),
  constraint yb_le_week check (week between 1 and 16),
  constraint yb_le_crit check (c1 between 0 and 25 and c2 between 0 and 25 and c3 between 0 and 25 and c4 between 0 and 25),
  constraint yb_le_note check (char_length(coalesce(note, '')) <= 300)
);
create index if not exists yb_lead_evals_by_idx on public.yb_lead_evals (by_id);

do $$
declare t text;
begin
  foreach t in array array['yb_prog_rounds', 'yb_strong_groups', 'yb_strong_apps', 'yb_strong_cards', 'yb_lead_cands', 'yb_lead_evals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- 4. helpers
create or replace function public.yb_prog_active(k text)
returns public.yb_prog_rounds
language sql stable security definer
set search_path = public, pg_temp
as $$ select r.* from public.yb_prog_rounds r where r.kind = k and r.status <> 'done' $$;

-- applications / nominations are taken while the round is open and its closing date has not passed
create or replace function public.yb_prog_taking(r public.yb_prog_rounds)
returns boolean
language sql stable
set search_path = public, pg_temp
as $$ select r.id is not null and r.status = 'open' and (r.apply_until is null or current_date <= r.apply_until) $$;

create or replace function public.yb_prog_json(r public.yb_prog_rounds)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select case when r.id is null then null else jsonb_build_object('id', r.id, 'kind', r.kind, 'title', r.title, 'status', r.status,
    'apply_until', r.apply_until, 'starts_on', r.starts_on, 'taking', public.yb_prog_taking(r), 'created_at', r.created_at, 'done_at', r.done_at) end
$$;

create or replace function public.yb_phone_ok(t text)
returns boolean
language sql immutable
set search_path = public, pg_temp
as $$ select coalesce(btrim(t), '') ~ '^\+?[0-9][0-9 -]{5,18}[0-9]$' $$;

create or replace function public.yb_strong_iv(a public.yb_strong_apps)
returns int
language sql immutable
set search_path = public, pg_temp
as $$ select case when a.i1 is null or a.i2 is null or a.i3 is null or a.i4 is null then null else a.i1 + a.i2 + a.i3 + a.i4 end $$;

-- section 07: 20-15 accept, 14-11 waitlist / conditional, under 11 a kind apology
create or replace function public.yb_strong_suggest(total int)
returns text
language sql immutable
set search_path = public, pg_temp
as $$ select case when total is null then null when total >= 15 then 'accepted' when total >= 11 then 'waitlist' else 'declined' end $$;

create or replace function public.yb_strong_card_json(app uuid)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'weeks', coalesce((select jsonb_agg(jsonb_build_object('week', c.week, 's1', c.s1, 's2', c.s2, 's3', c.s3, 's4', c.s4,
                         'total', c.s1 + c.s2 + c.s3 + c.s4, 'note', c.note) order by c.week)
                       from public.yb_strong_cards c where c.app_id = app), '[]'::jsonb),
    'sums', (select jsonb_build_object('s1', coalesce(sum(c.s1), 0), 's2', coalesce(sum(c.s2), 0), 's3', coalesce(sum(c.s3), 0),
                      's4', coalesce(sum(c.s4), 0), 'total', coalesce(sum(c.s1 + c.s2 + c.s3 + c.s4), 0), 'weeks', count(*))
               from public.yb_strong_cards c where c.app_id = app))
$$;

-- the form as its owner, the mentor and the admin see it
create or replace function public.yb_strong_form_json(a public.yb_strong_apps)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('full_name', a.full_name, 'age', a.age, 'whatsapp', a.whatsapp, 'area', a.area, 'guardian_phone', a.guardian_phone,
    'level', a.level, 'grade', a.grade, 'major', a.major, 'school', a.school, 'sport_level', a.sport_level, 'games', a.games,
    'health_note', a.health_note, 'axis_pref', a.axis_pref, 'volunteering', a.volunteering, 'skill_goal', a.skill_goal, 'pledge', a.pledge)
$$;

create or replace function public.yb_strong_mentors_app(app uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.yb_strong_apps a join public.yb_strong_groups g on g.id = a.group_id
                  where a.id = app and g.mentor_id = auth.uid())
$$;

create or replace function public.yb_lead_score(cand uuid)
returns numeric
language sql stable security definer
set search_path = public, pg_temp
as $$ select round(avg(e.c1 + e.c2 + e.c3 + e.c4)::numeric, 2) from public.yb_lead_evals e where e.cand_id = cand $$;

create or replace function public.yb_lead_json(c public.yb_lead_cands, wide boolean)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'full_name', c.full_name, 'team_name', c.team_name, 'has_account', c.user_id is not null,
    'nomination', jsonb_build_object('c1', c.c1, 'c2', c.c2, 'c3', c.c3, 'c4', c.c4, 'total', c.c1 + c.c2 + c.c3 + c.c4, 'reason', c.reason,
                    'by', (select p.full_name from public.profiles p where p.id = c.nominated_by)),
    'status', c.status, 'review_note', c.review_note, 'attended', to_jsonb(c.attended),
    'evals', coalesce((select jsonb_agg(jsonb_build_object('week', e.week, 'c1', e.c1, 'c2', e.c2, 'c3', e.c3, 'c4', e.c4,
                         'total', e.c1 + e.c2 + e.c3 + e.c4, 'note', e.note) order by e.week)
                       from public.yb_lead_evals e where e.cand_id = c.id), '[]'::jsonb),
    'avg', public.yb_lead_score(c.id), 'practical_ok', c.practical_ok, 'practical_note', c.practical_note, 'safety_ok', c.safety_ok,
    'score', c.score, 'result', c.result, 'medal', c.medal, 'final_at', c.final_at, 'created_at', c.created_at)
  || case when wide then jsonb_build_object('email', (select p.email from public.profiles p where p.id = c.user_id)) else '{}'::jsonb end
$$;

-- ---------------------------------------------------------------- 5. rounds: public and admin
-- everybody (strong.html): the round of each programme, while it is not finished
create or replace function public.yb_prog_public()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'strong', (select jsonb_build_object('title', r.title, 'status', case when public.yb_prog_taking(r) then 'open' else 'closed' end,
                 'apply_until', r.apply_until, 'starts_on', r.starts_on) from public.yb_prog_rounds r where r.kind = 'strong' and r.status <> 'done'),
    'leaders', (select jsonb_build_object('title', r.title, 'status', case when public.yb_prog_taking(r) then 'open' else 'closed' end,
                 'apply_until', r.apply_until, 'starts_on', r.starts_on) from public.yb_prog_rounds r where r.kind = 'leaders' and r.status <> 'done'))
$$;

-- p: {kind, title, apply_until, starts_on}: opens a new round (none active) or edits the active one
create or replace function public.yb_prog_round_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare k text; tt text; d1 date; d2 date; cur public.yb_prog_rounds; row public.yb_prog_rounds;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  k := btrim(coalesce(p ->> 'kind', ''));
  tt := public.yb_clean(p ->> 'title');
  begin
    d1 := nullif(p ->> 'apply_until', '')::date;
    d2 := nullif(p ->> 'starts_on', '')::date;
  exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  if k not in ('strong', 'leaders') or char_length(tt) not between 3 and 100 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  select * into cur from public.yb_prog_rounds r where r.kind = k and r.status <> 'done' for update;
  if cur.id is null then
    insert into public.yb_prog_rounds (kind, title, apply_until, starts_on, created_by) values (k, tt, d1, d2, auth.uid()) returning * into row;
  else
    update public.yb_prog_rounds r set title = tt, apply_until = d1, starts_on = d2 where r.id = cur.id returning * into row;
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'prog_round_save', jsonb_build_object('kind', k, 'round', row.id));
  return jsonb_build_object('ok', true, 'round', public.yb_prog_json(row));
end $$;

-- open (applications) -> closed (interviews / review) -> running (the weeks) -> done; closed may open again
create or replace function public.yb_prog_round_status(kind text, status text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare cur public.yb_prog_rounds; st text := btrim(coalesce(yb_prog_round_status.status, ''));
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into cur from public.yb_prog_rounds r where r.kind = yb_prog_round_status.kind and r.status <> 'done' for update;
  if cur.id is null then return jsonb_build_object('ok', false, 'error', 'no_round'); end if;
  if not ((cur.status = 'open' and st = 'closed') or (cur.status = 'closed' and st in ('open', 'running'))
          or (cur.status = 'running' and st = 'done')) then
    return jsonb_build_object('ok', false, 'error', 'bad_step');
  end if;
  update public.yb_prog_rounds r set status = st, done_at = case when st = 'done' then now() end where r.id = cur.id returning * into cur;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'prog_round_status', jsonb_build_object('kind', cur.kind, 'status', st));
  return jsonb_build_object('ok', true, 'round', public.yb_prog_json(cur));
end $$;

-- a finished round and everything in it (forms, cards, nominations), when the admin types its title
create or replace function public.yb_prog_round_delete(id uuid, confirm text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare r public.yb_prog_rounds;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into r from public.yb_prog_rounds x where x.id = yb_prog_round_delete.id;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if r.status <> 'done' then return jsonb_build_object('ok', false, 'error', 'round_running'); end if;
  if public.yb_clean(confirm) <> r.title then return jsonb_build_object('ok', false, 'error', 'confirm_mismatch'); end if;
  delete from public.yb_prog_rounds x where x.id = r.id;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'prog_round_delete', jsonb_build_object('kind', r.kind));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 6. "the strong believer" (al-mu'min al-qawi): the applicant
-- the caller's own: the round, their form, the decision, the group and mentor, the card; and whether they mentor
create or replace function public.yb_strong_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); r public.yb_prog_rounds; a public.yb_strong_apps; g public.yb_strong_groups; rr public.yb_prog_rounds;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  r := public.yb_prog_active('strong');
  -- the application of the active round, else the latest one (a finished round keeps its card and certificate)
  select x.* into a from public.yb_strong_apps x join public.yb_prog_rounds y on y.id = x.round_id
   where x.user_id = me order by (y.status <> 'done') desc, y.created_at desc limit 1;
  if a.id is not null then
    select * into g from public.yb_strong_groups x where x.id = a.group_id;
    select * into rr from public.yb_prog_rounds x where x.id = a.round_id;
  end if;
  return jsonb_build_object(
    'round', public.yb_prog_json(r),
    'app', case when a.id is null then null else jsonb_build_object('id', a.id, 'round', public.yb_prog_json(rr), 'status', a.status,
      'form', public.yb_strong_form_json(a), 'created_at', a.created_at, 'updated_at', a.updated_at,
      'group', case when g.id is null then null else jsonb_build_object('name', g.name,
                 'mentor', (select p.full_name from public.profiles p where p.id = g.mentor_id)) end,
      'pledge_signed_at', a.pledge_signed_at, 'mentor_signed_at', a.mentor_signed_at, 'rating', a.rating,
      'card', public.yb_strong_card_json(a.id)) end,
    'mentor', exists (select 1 from public.yb_strong_groups x join public.yb_prog_rounds y on y.id = x.round_id
                       where x.mentor_id = me and y.status <> 'done'));
end $$;

-- p: the form of section 06. A new application, or the applicant's edit while it waits and the round takes forms.
create or replace function public.yb_strong_apply(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := auth.uid(); r public.yb_prog_rounds; old public.yb_strong_apps;
  nm text; ag int; wa text; ar text; gp text; lv text; gr text; mj text; sc text; sp text; gm text; hn text; ax text; vo text; sk text;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  r := public.yb_prog_active('strong');
  if not public.yb_prog_taking(r) then return jsonb_build_object('ok', false, 'error', 'applications_closed'); end if;
  select * into old from public.yb_strong_apps x where x.round_id = r.id and x.user_id = me for update;
  if old.id is not null and old.status <> 'submitted' then return jsonb_build_object('ok', false, 'error', 'already_decided'); end if;

  nm := public.yb_clean(p ->> 'full_name');
  begin ag := nullif(p ->> 'age', '')::int; exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end;
  wa := public.yb_clean(p ->> 'whatsapp');
  ar := public.yb_clean(p ->> 'area');
  gp := nullif(public.yb_clean(p ->> 'guardian_phone'), '');
  lv := btrim(coalesce(p ->> 'level', ''));
  gr := nullif(btrim(coalesce(p ->> 'grade', '')), '');
  mj := nullif(public.yb_clean(p ->> 'major'), '');
  sc := public.yb_clean(p ->> 'school');
  sp := btrim(coalesce(p ->> 'sport_level', ''));
  gm := nullif(public.yb_clean(p ->> 'games'), '');
  hn := nullif(public.yb_clean(p ->> 'health_note'), '');
  ax := btrim(coalesce(p ->> 'axis_pref', ''));
  vo := nullif(public.yb_clean(p ->> 'volunteering'), '');
  sk := public.yb_clean(p ->> 'skill_goal');

  -- 1. personal data: the three-part name, age 17-22, WhatsApp, area, the guardian's phone for school students
  if char_length(nm) not between 6 and 80 or array_length(regexp_split_to_array(nm, ' '), 1) < 3 then return jsonb_build_object('ok', false, 'error', 'name_three'); end if;
  if ag is null or ag not between 17 and 22 then return jsonb_build_object('ok', false, 'error', 'age_range'); end if;
  if not public.yb_phone_ok(wa) then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if char_length(ar) not between 2 and 60 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  -- 2. study: grade 11 / 12 or the university major, and the school or university
  if lv not in ('school', 'university') or char_length(sc) not between 2 and 80 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if lv = 'school' then
    if gr is null or gr not in ('11', '12') then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
    if gp is null or not public.yb_phone_ok(gp) then return jsonb_build_object('ok', false, 'error', 'guardian_phone'); end if;
    mj := null;
  else
    if mj is null or char_length(mj) not between 2 and 60 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
    gr := null;
    if gp is not null and not public.yb_phone_ok(gp) then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  end if;
  -- 3. sport and health; 4. screening and interests; 5. the commitment
  if sp not in ('none', 'sometimes', 'regular') or ax not in ('physical', 'cultural', 'skills', 'volunteer')
     or char_length(coalesce(gm, '')) > 120 or char_length(coalesce(hn, '')) > 300 or char_length(coalesce(vo, '')) > 300
     or char_length(sk) not between 3 and 200 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if coalesce(p ->> 'pledge', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'pledge_needed'); end if;

  insert into public.yb_strong_apps as x (round_id, user_id, full_name, age, whatsapp, area, guardian_phone, level, grade, major, school,
    sport_level, games, health_note, axis_pref, volunteering, skill_goal, pledge)
  values (r.id, me, nm, ag, wa, ar, gp, lv, gr, mj, sc, sp, gm, hn, ax, vo, sk, true)
  on conflict (round_id, user_id) do update set full_name = excluded.full_name, age = excluded.age, whatsapp = excluded.whatsapp,
    area = excluded.area, guardian_phone = excluded.guardian_phone, level = excluded.level, grade = excluded.grade, major = excluded.major,
    school = excluded.school, sport_level = excluded.sport_level, games = excluded.games, health_note = excluded.health_note,
    axis_pref = excluded.axis_pref, volunteering = excluded.volunteering, skill_goal = excluded.skill_goal, pledge = true, updated_at = now();
  return jsonb_build_object('ok', true, 'edited', old.id is not null);
end $$;

create or replace function public.yb_strong_withdraw()
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); r public.yb_prog_rounds; n int;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  r := public.yb_prog_active('strong');
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'no_round'); end if;
  update public.yb_strong_apps a set status = 'withdrawn', group_id = null, updated_at = now()
   where a.round_id = r.id and a.user_id = me and a.status <> 'withdrawn';
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- "the participant's signature" on the pledge of section 04
create or replace function public.yb_strong_pledge_sign()
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); r public.yb_prog_rounds; n int;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  r := public.yb_prog_active('strong');
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'no_round'); end if;
  update public.yb_strong_apps a set pledge_signed_at = coalesce(a.pledge_signed_at, now())
   where a.round_id = r.id and a.user_id = me and a.status = 'accepted';
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'not_accepted'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 7. "the strong believer" (al-mu'min al-qawi): the committee (admin)
create or replace function public.yb_strong_admin()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare r public.yb_prog_rounds;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  r := public.yb_prog_active('strong');
  return jsonb_build_object(
    'round', public.yb_prog_json(r),
    'done', coalesce((select jsonb_agg(public.yb_prog_json(x) || jsonb_build_object('apps', (select count(*) from public.yb_strong_apps a where a.round_id = x.id))
                        order by x.done_at desc) from public.yb_prog_rounds x where x.kind = 'strong' and x.status = 'done'), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'mentor_id', g.mentor_id,
                         'mentor', (select p.full_name from public.profiles p where p.id = g.mentor_id),
                         'mentor_email', (select p.email from public.profiles p where p.id = g.mentor_id),
                         'members', (select count(*) from public.yb_strong_apps a where a.group_id = g.id and a.status = 'accepted')) order by g.name)
                       from public.yb_strong_groups g where g.round_id = r.id), '[]'::jsonb),
    'apps', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status, 'form', public.yb_strong_form_json(a),
                       'email', (select p.email from public.profiles p where p.id = a.user_id),
                       'i1', a.i1, 'i2', a.i2, 'i3', a.i3, 'i4', a.i4, 'iv_total', public.yb_strong_iv(a),
                       'suggested', public.yb_strong_suggest(public.yb_strong_iv(a)), 'interview_note', a.interview_note, 'interviewed_at', a.interviewed_at,
                       'group_id', a.group_id, 'pledge_signed_at', a.pledge_signed_at, 'mentor_signed_at', a.mentor_signed_at, 'rating', a.rating,
                       'card', public.yb_strong_card_json(a.id), 'created_at', a.created_at) order by a.created_at)
                     from public.yb_strong_apps a where a.round_id = r.id), '[]'::jsonb));
end $$;

-- section 07: the four criteria, 0-5 each
create or replace function public.yb_strong_interview(app_id uuid, i1 int, i2 int, i3 int, i4 int, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; nt text := nullif(public.yb_clean(yb_strong_interview.note), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if coalesce(i1, -1) not between 0 and 5 or coalesce(i2, -1) not between 0 and 5 or coalesce(i3, -1) not between 0 and 5
     or coalesce(i4, -1) not between 0 and 5 or char_length(coalesce(nt, '')) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  update public.yb_strong_apps x set i1 = yb_strong_interview.i1, i2 = yb_strong_interview.i2, i3 = yb_strong_interview.i3, i4 = yb_strong_interview.i4,
    interview_note = nt, interviewed_by = auth.uid(), interviewed_at = now(), updated_at = now()
   where x.id = yb_strong_interview.app_id and x.status <> 'withdrawn'
     and exists (select 1 from public.yb_prog_rounds r where r.id = x.round_id and r.status <> 'done')
  returning * into a;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'total', public.yb_strong_iv(a), 'suggested', public.yb_strong_suggest(public.yb_strong_iv(a)));
end $$;

-- the committee's decision (the rule only suggests); the applicant is told
create or replace function public.yb_strong_decide(app_id uuid, status text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; st text := btrim(coalesce(yb_strong_decide.status, '')); r public.yb_prog_rounds;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if st not in ('submitted', 'accepted', 'waitlist', 'declined') then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  update public.yb_strong_apps x set status = st, decided_at = now(), updated_at = now(),
         group_id = case when st = 'accepted' then x.group_id end
   where x.id = yb_strong_decide.app_id and x.status <> 'withdrawn'
     and exists (select 1 from public.yb_prog_rounds y where y.id = x.round_id and y.status <> 'done')
  returning * into a;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into r from public.yb_prog_rounds y where y.id = a.round_id;
  if st <> 'submitted' then
    perform public.yb_notify(array[a.user_id], 'strong_decision', jsonb_build_object('status', st, 'title', r.title));
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'strong_decide', jsonb_build_object('app', a.id, 'status', st));
  return jsonb_build_object('ok', true);
end $$;

-- p: {id (to edit), name, mentor_email (empty: no mentor yet)}
create or replace function public.yb_strong_group_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare r public.yb_prog_rounds; nm text; em text; mid uuid; gid uuid; row public.yb_strong_groups;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  r := public.yb_prog_active('strong');
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'no_round'); end if;
  nm := public.yb_clean(p ->> 'name');
  em := lower(btrim(coalesce(p ->> 'mentor_email', '')));
  if char_length(nm) not between 2 and 40 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if em <> '' then
    select x.id into mid from public.profiles x where lower(x.email) = em;
    if mid is null then return jsonb_build_object('ok', false, 'error', 'no_account'); end if;
  end if;
  begin gid := nullif(p ->> 'id', '')::uuid; exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end;
  if exists (select 1 from public.yb_strong_groups g where g.round_id = r.id and g.name = nm and g.id is distinct from gid) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;
  if gid is null then
    insert into public.yb_strong_groups (round_id, name, mentor_id) values (r.id, nm, mid) returning * into row;
  else
    update public.yb_strong_groups g set name = nm, mentor_id = mid where g.id = gid and g.round_id = r.id returning * into row;
    if row.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  end if;
  if mid is not null then perform public.yb_notify(array[mid], 'strong_mentor', jsonb_build_object('group', nm, 'title', r.title)); end if;
  return jsonb_build_object('ok', true, 'id', row.id);
end $$;

create or replace function public.yb_strong_group_remove(id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_strong_groups g where g.id = yb_strong_group_remove.id
     and exists (select 1 from public.yb_prog_rounds r where r.id = g.round_id and r.status <> 'done');
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- an accepted participant into a group of the same round (8-10 a group: at most 10); null takes them out
create or replace function public.yb_strong_assign(app_id uuid, group_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; g public.yb_strong_groups;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into a from public.yb_strong_apps x where x.id = yb_strong_assign.app_id for update;
  if a.id is null or not exists (select 1 from public.yb_prog_rounds r where r.id = a.round_id and r.status <> 'done') then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if yb_strong_assign.group_id is not null then
    if a.status <> 'accepted' then return jsonb_build_object('ok', false, 'error', 'not_accepted'); end if;
    select * into g from public.yb_strong_groups x where x.id = yb_strong_assign.group_id and x.round_id = a.round_id for update;
    if g.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    if a.group_id is distinct from g.id
       and (select count(*) from public.yb_strong_apps x where x.group_id = g.id and x.status = 'accepted') >= 10 then
      return jsonb_build_object('ok', false, 'error', 'group_full');
    end if;
  end if;
  update public.yb_strong_apps x set group_id = yb_strong_assign.group_id, updated_at = now() where x.id = a.id;
  if g.id is not null and a.group_id is distinct from g.id then
    perform public.yb_notify(array[a.user_id], 'strong_group', jsonb_build_object('group', g.name));
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 8. "the strong believer" (al-mu'min al-qawi): the mentor
-- the mentor's groups in the active round, with what the mentor needs: contact, the guardian's phone, health notes
create or replace function public.yb_strong_mentor()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'round', r.title, 'round_status', r.status,
      'members', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'full_name', a.full_name, 'age', a.age, 'level', a.level,
                    'grade', a.grade, 'major', a.major, 'school', a.school, 'whatsapp', a.whatsapp, 'guardian_phone', a.guardian_phone,
                    'health_note', a.health_note, 'pledge_signed_at', a.pledge_signed_at, 'mentor_signed_at', a.mentor_signed_at,
                    'rating', a.rating, 'card', public.yb_strong_card_json(a.id)) order by a.full_name)
                  from public.yb_strong_apps a where a.group_id = g.id and a.status = 'accepted'), '[]'::jsonb))
      order by g.name)
    from public.yb_strong_groups g join public.yb_prog_rounds r on r.id = g.round_id
   where g.mentor_id = me and r.status <> 'done'), '[]'::jsonb);
end $$;

-- one week of the strength card (the mentor of the participant's group, or the admin), while the round runs
create or replace function public.yb_strong_card_save(app_id uuid, week int, s1 int, s2 int, s3 int, s4 int, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; nt text := nullif(public.yb_clean(yb_strong_card_save.note), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_strong_apps x where x.id = yb_strong_card_save.app_id;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not (public.is_admin() or public.yb_strong_mentors_app(a.id)) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if a.status <> 'accepted' then return jsonb_build_object('ok', false, 'error', 'not_accepted'); end if;
  if not exists (select 1 from public.yb_prog_rounds r where r.id = a.round_id and r.status = 'running') then
    return jsonb_build_object('ok', false, 'error', 'not_running');
  end if;
  if coalesce(week, 0) not between 1 and 12 or coalesce(s1, -1) not between 0 and 5 or coalesce(s2, -1) not between 0 and 5
     or coalesce(s3, -1) not between 0 and 5 or coalesce(s4, -1) not between 0 and 5 or char_length(coalesce(nt, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  insert into public.yb_strong_cards as c (app_id, week, s1, s2, s3, s4, note, by_id)
  values (a.id, yb_strong_card_save.week, yb_strong_card_save.s1, yb_strong_card_save.s2, yb_strong_card_save.s3, yb_strong_card_save.s4, nt, auth.uid())
  on conflict on constraint yb_strong_cards_pkey do update set s1 = excluded.s1, s2 = excluded.s2, s3 = excluded.s3, s4 = excluded.s4,
    note = excluded.note, by_id = excluded.by_id, at = now();
  return jsonb_build_object('ok', true, 'total', s1 + s2 + s3 + s4);
end $$;

-- "the mentor's signature" (after the participant's) and "the general rating"
create or replace function public.yb_strong_mentor_sign(app_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_strong_apps x where x.id = yb_strong_mentor_sign.app_id;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not (public.is_admin() or public.yb_strong_mentors_app(a.id)) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if a.pledge_signed_at is null then return jsonb_build_object('ok', false, 'error', 'participant_first'); end if;
  update public.yb_strong_apps x set mentor_signed_at = coalesce(x.mentor_signed_at, now()), mentor_signed_by = coalesce(x.mentor_signed_by, auth.uid())
   where x.id = a.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yb_strong_rating(app_id uuid, rating text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; t text := nullif(public.yb_clean(yb_strong_rating.rating), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_strong_apps x where x.id = yb_strong_rating.app_id;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not (public.is_admin() or public.yb_strong_mentors_app(a.id)) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if char_length(coalesce(t, '')) > 120 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  update public.yb_strong_apps x set rating = t, updated_at = now() where x.id = a.id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 9. phase two: nominations
-- a team leader: the members of their approved teams to nominate from, and what they nominated in the active round
create or replace function public.yb_lead_noms_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); r public.yb_prog_rounds;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  r := public.yb_prog_active('leaders');
  return jsonb_build_object('round', public.yb_prog_json(r),
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'full_name', m.full_name, 'team', t.name) order by t.name, m.full_name)
                 from public.team_members m join public.teams t on t.id = m.team_id
                where t.leader_id = me and t.status = 'approved' and not m.is_leader), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'full_name', c.full_name, 'team_name', c.team_name, 'status', c.status,
                 'total', c.c1 + c.c2 + c.c3 + c.c4) order by c.created_at)
                from public.yb_lead_cands c where c.round_id = r.id and c.nominated_by = me), '[]'::jsonb));
end $$;

-- p: {member_id} (a leader: a member of their own approved team) or {full_name, team_name, email} (the admin),
--    and c1..c4 (0-25 each: commitment, values, cooperation, initiative) with the reason
create or replace function public.yb_lead_nominate(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := auth.uid(); r public.yb_prog_rounds; adm boolean := public.is_admin();
  mid uuid; nm text; tm text; uid_ uuid; em text; a int; b int; c int; d int; rs text; row public.yb_lead_cands;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  r := public.yb_prog_active('leaders');
  if not public.yb_prog_taking(r) then return jsonb_build_object('ok', false, 'error', 'applications_closed'); end if;
  begin
    mid := nullif(p ->> 'member_id', '')::uuid;
    a := (p ->> 'c1')::int; b := (p ->> 'c2')::int; c := (p ->> 'c3')::int; d := (p ->> 'c4')::int;
  exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  rs := nullif(public.yb_clean(p ->> 'reason'), '');
  if coalesce(a, -1) not between 0 and 25 or coalesce(b, -1) not between 0 and 25 or coalesce(c, -1) not between 0 and 25
     or coalesce(d, -1) not between 0 and 25 or char_length(coalesce(rs, '')) > 400 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if mid is not null then
    select m.full_name, t.name, m.user_id into nm, tm, uid_ from public.team_members m join public.teams t on t.id = m.team_id
     where m.id = mid and t.status = 'approved' and not m.is_leader and (t.leader_id = me or adm);
    if nm is null then raise exception 'permission_denied' using errcode = '42501'; end if;
  else
    if not adm then raise exception 'permission_denied' using errcode = '42501'; end if;
    nm := public.yb_clean(p ->> 'full_name');
    tm := public.yb_clean(p ->> 'team_name');
    em := lower(btrim(coalesce(p ->> 'email', '')));
    if em <> '' then
      select x.id into uid_ from public.profiles x where lower(x.email) = em;
      if uid_ is null then return jsonb_build_object('ok', false, 'error', 'no_account'); end if;
    end if;
  end if;
  if char_length(coalesce(nm, '')) not between 2 and 80 or char_length(coalesce(tm, '')) not between 2 and 60 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if exists (select 1 from public.yb_lead_cands x where x.round_id = r.id
               and ((lower(x.full_name) = lower(nm) and lower(x.team_name) = lower(tm)) or (uid_ is not null and x.user_id = uid_))) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;
  insert into public.yb_lead_cands (round_id, user_id, full_name, team_name, nominated_by, c1, c2, c3, c4, reason)
  values (r.id, uid_, nm, tm, me, a, b, c, d, rs) returning * into row;
  if uid_ is not null then perform public.yb_notify(array[uid_], 'lead_nominated', jsonb_build_object('title', r.title)); end if;
  insert into public.audit_log (user_id, action, detail) values (me, 'lead_nominate', jsonb_build_object('cand', row.id));
  return jsonb_build_object('ok', true, 'id', row.id);
end $$;

-- the nominating leader may withdraw a nomination that was not reviewed yet; the admin any time before the end
create or replace function public.yb_lead_remove(id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_lead_cands;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into c from public.yb_lead_cands x where x.id = yb_lead_remove.id;
  if c.id is null or not exists (select 1 from public.yb_prog_rounds r where r.id = c.round_id and r.status <> 'done') then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not (public.is_admin() or (c.nominated_by = auth.uid() and c.status = 'nominated')) then
    raise exception 'permission_denied' using errcode = '42501';
  end if;
  delete from public.yb_lead_cands x where x.id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 10. phase two: the administration
create or replace function public.yb_lead_admin()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare r public.yb_prog_rounds;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  r := public.yb_prog_active('leaders');
  return jsonb_build_object(
    'round', public.yb_prog_json(r),
    'done', coalesce((select jsonb_agg(public.yb_prog_json(x)
                        || jsonb_build_object('passed', (select count(*) from public.yb_lead_cands c where c.round_id = x.id and c.result = 'pass'),
                             'ready', coalesce((select jsonb_agg(jsonb_build_object('full_name', c.full_name, 'team_name', c.team_name, 'medal', c.medal) order by c.full_name)
                                                 from public.yb_lead_cands c where c.round_id = x.id and c.result = 'pass'), '[]'::jsonb))
                        order by x.done_at desc) from public.yb_prog_rounds x where x.kind = 'leaders' and x.status = 'done'), '[]'::jsonb),
    'cands', coalesce((select jsonb_agg(public.yb_lead_json(c, true) order by c.created_at) from public.yb_lead_cands c where c.round_id = r.id), '[]'::jsonb));
end $$;

create or replace function public.yb_lead_review(id uuid, status text, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_lead_cands; st text := btrim(coalesce(yb_lead_review.status, '')); nt text := nullif(public.yb_clean(yb_lead_review.note), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if st not in ('nominated', 'accepted', 'declined', 'withdrawn') or char_length(coalesce(nt, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  update public.yb_lead_cands x set status = st, review_note = nt, reviewed_by = auth.uid(), reviewed_at = now()
   where x.id = yb_lead_review.id and exists (select 1 from public.yb_prog_rounds r where r.id = x.round_id and r.status <> 'done')
  returning * into c;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if c.user_id is not null and st in ('accepted', 'declined') then
    perform public.yb_notify(array[c.user_id], 'lead_cand_review', jsonb_build_object('status', st));
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- the weekly leadership evaluation (four criteria x 25), while the round runs
create or replace function public.yb_lead_eval_save(id uuid, week int, c1 int, c2 int, c3 int, c4 int, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_lead_cands; nt text := nullif(public.yb_clean(yb_lead_eval_save.note), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into c from public.yb_lead_cands x where x.id = yb_lead_eval_save.id;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if c.status <> 'accepted' then return jsonb_build_object('ok', false, 'error', 'not_accepted'); end if;
  if not exists (select 1 from public.yb_prog_rounds r where r.id = c.round_id and r.status = 'running') then
    return jsonb_build_object('ok', false, 'error', 'not_running');
  end if;
  if coalesce(week, 0) not between 1 and 16 or coalesce(c1, -1) not between 0 and 25 or coalesce(c2, -1) not between 0 and 25
     or coalesce(c3, -1) not between 0 and 25 or coalesce(c4, -1) not between 0 and 25 or char_length(coalesce(nt, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  insert into public.yb_lead_evals as e (cand_id, week, c1, c2, c3, c4, note, by_id)
  values (c.id, yb_lead_eval_save.week, yb_lead_eval_save.c1, yb_lead_eval_save.c2, yb_lead_eval_save.c3, yb_lead_eval_save.c4, nt, auth.uid())
  on conflict on constraint yb_lead_evals_pkey do update set c1 = excluded.c1, c2 = excluded.c2, c3 = excluded.c3, c4 = excluded.c4,
    note = excluded.note, by_id = excluded.by_id, at = now();
  return jsonb_build_object('ok', true, 'avg', public.yb_lead_score(c.id));
end $$;

-- attendance of a training meeting (one a week: 16)
create or replace function public.yb_lead_attend_set(id uuid, week int, present boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_lead_cands;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if coalesce(week, 0) not between 1 and 16 or present is null then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  update public.yb_lead_cands x
     set attended = case when present then (select coalesce(array_agg(distinct w order by w), '{}') from unnest(x.attended || week::smallint) w)
                         else array_remove(x.attended, week::smallint) end
   where x.id = yb_lead_attend_set.id and x.status = 'accepted'
     and exists (select 1 from public.yb_prog_rounds r where r.id = x.round_id and r.status = 'running')
  returning * into c;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'attended', cardinality(c.attended));
end $$;

-- the final result: at least 75% (the average of the weekly evaluations) + the practical test + the safety rules
create or replace function public.yb_lead_final(id uuid, practical_ok boolean, safety_ok boolean, practical_note text default null, medal boolean default false)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_lead_cands; sc numeric; res text; nt text := nullif(public.yb_clean(yb_lead_final.practical_note), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into c from public.yb_lead_cands x where x.id = yb_lead_final.id for update;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if c.status <> 'accepted' then return jsonb_build_object('ok', false, 'error', 'not_accepted'); end if;
  if not exists (select 1 from public.yb_prog_rounds r where r.id = c.round_id and r.status = 'running') then
    return jsonb_build_object('ok', false, 'error', 'not_running');
  end if;
  if practical_ok is null or safety_ok is null or char_length(coalesce(nt, '')) > 300 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  sc := public.yb_lead_score(c.id);
  if sc is null then return jsonb_build_object('ok', false, 'error', 'no_evals'); end if;
  res := case when sc >= 75 and practical_ok and safety_ok then 'pass' else 'fail' end;
  update public.yb_lead_cands x set practical_ok = yb_lead_final.practical_ok, safety_ok = yb_lead_final.safety_ok, practical_note = nt,
    score = sc, result = res, medal = (res = 'pass' and coalesce(yb_lead_final.medal, false)), final_by = auth.uid(), final_at = now()
   where x.id = c.id;
  if c.user_id is not null then perform public.yb_notify(array[c.user_id], 'lead_result', jsonb_build_object('result', res)); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'lead_final', jsonb_build_object('cand', c.id, 'result', res));
  return jsonb_build_object('ok', true, 'score', sc, 'result', res);
end $$;

-- the candidate's own (with an account): status, evaluations, attendance, result, certificate
create or replace function public.yb_lead_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); c public.yb_lead_cands; r public.yb_prog_rounds;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select x.* into c from public.yb_lead_cands x join public.yb_prog_rounds y on y.id = x.round_id
   where x.user_id = me order by (y.status <> 'done') desc, y.created_at desc limit 1;
  if c.id is null then return null; end if;
  select * into r from public.yb_prog_rounds y where y.id = c.round_id;
  return public.yb_lead_json(c, false) || jsonb_build_object('round', public.yb_prog_json(r));
end $$;

-- ---------------------------------------------------------------- 11. notifications: the new kinds group with the announcements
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
         end
$$;

-- ---------------------------------------------------------------- 12. the data download carries the programmes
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
    'phones_with_notifications', (select count(*) from public.yb_push_subs s where s.user_id = me),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'status', r.status, 'at', r.created_at, 'reply', r.reply) order by r.created_at)
      from public.yb_privacy_requests r where r.user_id = me), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on function public.yb_prog_active(text), public.yb_prog_taking(public.yb_prog_rounds), public.yb_prog_json(public.yb_prog_rounds),
  public.yb_phone_ok(text), public.yb_strong_iv(public.yb_strong_apps), public.yb_strong_suggest(int), public.yb_strong_card_json(uuid),
  public.yb_strong_form_json(public.yb_strong_apps), public.yb_strong_mentors_app(uuid), public.yb_lead_score(uuid),
  public.yb_lead_json(public.yb_lead_cands, boolean),
  public.yb_prog_public(), public.yb_prog_round_save(jsonb), public.yb_prog_round_status(text, text), public.yb_prog_round_delete(uuid, text),
  public.yb_strong_mine(), public.yb_strong_apply(jsonb), public.yb_strong_withdraw(), public.yb_strong_pledge_sign(),
  public.yb_strong_admin(), public.yb_strong_interview(uuid, int, int, int, int, text), public.yb_strong_decide(uuid, text),
  public.yb_strong_group_save(jsonb), public.yb_strong_group_remove(uuid), public.yb_strong_assign(uuid, uuid),
  public.yb_strong_mentor(), public.yb_strong_card_save(uuid, int, int, int, int, int, text), public.yb_strong_mentor_sign(uuid),
  public.yb_strong_rating(uuid, text),
  public.yb_lead_noms_mine(), public.yb_lead_nominate(jsonb), public.yb_lead_remove(uuid), public.yb_lead_admin(),
  public.yb_lead_review(uuid, text, text), public.yb_lead_eval_save(uuid, int, int, int, int, int, text), public.yb_lead_attend_set(uuid, int, boolean),
  public.yb_lead_final(uuid, boolean, boolean, text, boolean), public.yb_lead_mine()
  from public, anon, authenticated;
grant execute on function public.yb_prog_public() to anon, authenticated;
grant execute on function public.yb_prog_round_save(jsonb), public.yb_prog_round_status(text, text), public.yb_prog_round_delete(uuid, text),
  public.yb_strong_mine(), public.yb_strong_apply(jsonb), public.yb_strong_withdraw(), public.yb_strong_pledge_sign(),
  public.yb_strong_admin(), public.yb_strong_interview(uuid, int, int, int, int, text), public.yb_strong_decide(uuid, text),
  public.yb_strong_group_save(jsonb), public.yb_strong_group_remove(uuid), public.yb_strong_assign(uuid, uuid),
  public.yb_strong_mentor(), public.yb_strong_card_save(uuid, int, int, int, int, int, text), public.yb_strong_mentor_sign(uuid),
  public.yb_strong_rating(uuid, text),
  public.yb_lead_noms_mine(), public.yb_lead_nominate(jsonb), public.yb_lead_remove(uuid), public.yb_lead_admin(),
  public.yb_lead_review(uuid, text, text), public.yb_lead_eval_save(uuid, int, int, int, int, int, text), public.yb_lead_attend_set(uuid, int, boolean),
  public.yb_lead_final(uuid, boolean, boolean, text, boolean), public.yb_lead_mine()
  to authenticated;
