-- Yanabee 0036: the life of the two programmes between the forms (the owner, 28 Dec 2026: "there is stuff missing ...
-- be creative and continue working"). 0034 and 0035 record scores; these are the parts of the owner's files that the
-- young people themselves do, which had no tool on the site.
--
--  A. "the strong believer" (strong.txt):
--     * yb_strong_aims: one step a participant sets for the days between the two meetings of a week, and whether it was
--       done (the pledge: "to be honest with myself and my team, and to work on my body, mind and skills").
--     * yb_strong_projects: the volunteering graduation project "that each team designs and carries out" (section 02):
--       the teams form (week 6), choose an idea (week 7), the plan is approved (week 8), it is carried out (week 11),
--       its outputs and impact are assessed (week 11) and shown to the guests (week 12). One project a group; any member
--       of the group writes it; the group's mentor or the admin approves the plan, sends it back with a note, and
--       closes it after reading the result.
--  B. Phase two (leaders.txt):
--     * yb_lead_pages: "the leadership and impact notebook": the weekly task, the role carried out, the skill gained,
--       the difficulty, the next improvement (the supervisor's note is the note of the weekly evaluation, 0034).
--     * yb_lead_cands.applied: the practical applications of the plan ("4 applications at least"): weeks 3 (a group
--       task), 4 (supporting a peer), 8 (leading a mini workshop), 12 (the joint initiative), 15 (leading activities).
--  C. yb_prog_public carries the impact of the finished projects as three numbers (projects, people served, hours):
--     no title, no group and no name is public.
-- Private otherwise: a participant sees their own steps and their group's project; the mentor sees their own groups; the
-- admin sees all. Deleting the account deletes its steps and pages; deleting a finished round deletes all of it.
-- ASCII only. Safe to run twice.

-- ---------------------------------------------------------------- 1. tables
create table if not exists public.yb_strong_aims (
  app_id uuid not null references public.yb_strong_apps (id) on delete cascade,
  week   smallint not null,
  aim    text not null,
  done   boolean not null default false,
  at     timestamptz not null default now(),
  primary key (app_id, week),
  constraint yb_sm_week check (week between 1 and 12),
  constraint yb_sm_aim  check (char_length(aim) between 3 and 160)
);

create table if not exists public.yb_strong_projects (
  group_id    uuid primary key references public.yb_strong_groups (id) on delete cascade,
  title       text not null default '',
  need        text not null default '',
  idea        text not null default '',
  plan        text not null default '',
  place       text not null default '',
  on_date     date,
  status      text not null default 'draft',
  note        text,
  result      text,
  people      int,
  hours       int,
  decided_by  uuid references public.profiles (id) on delete set null,
  decided_at  timestamptz,
  updated_at  timestamptz not null default now(),
  constraint yb_spr_status check (status in ('draft', 'submitted', 'returned', 'approved', 'done')),
  constraint yb_spr_len    check (char_length(title) <= 80 and char_length(need) <= 300 and char_length(idea) <= 300
                                  and char_length(plan) <= 600 and char_length(place) <= 80
                                  and char_length(coalesce(note, '')) <= 300 and char_length(coalesce(result, '')) <= 600),
  constraint yb_spr_nums   check (coalesce(people, 0) between 0 and 100000 and coalesce(hours, 0) between 0 and 10000)
);
create index if not exists yb_strong_projects_by_idx on public.yb_strong_projects (decided_by);

create table if not exists public.yb_lead_pages (
  cand_id   uuid not null references public.yb_lead_cands (id) on delete cascade,
  week      smallint not null,
  task      text not null,
  role_done text,
  skill     text,
  challenge text,
  next_step text,
  at        timestamptz not null default now(),
  primary key (cand_id, week),
  constraint yb_lpg_week check (week between 1 and 16),
  constraint yb_lpg_len  check (char_length(task) between 3 and 200 and char_length(coalesce(role_done, '')) <= 200
                                and char_length(coalesce(skill, '')) <= 200 and char_length(coalesce(challenge, '')) <= 200
                                and char_length(coalesce(next_step, '')) <= 200)
);

alter table public.yb_lead_cands add column if not exists applied smallint[] not null default '{}';
do $$
declare t text;
begin
  if not exists (select 1 from pg_constraint where conname = 'yb_lc_applied' and conrelid = 'public.yb_lead_cands'::regclass) then
    alter table public.yb_lead_cands add constraint yb_lc_applied check (applied <@ '{3,4,8,12,15}'::smallint[]);
  end if;
  foreach t in array array['yb_strong_aims', 'yb_strong_projects', 'yb_lead_pages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- 2. the JSON the account already reads
-- the card carries the steps too (the participant, the mentor, the admin and the data download)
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
               from public.yb_strong_cards c where c.app_id = app),
    'attended', coalesce((select to_jsonb(a.attended) from public.yb_strong_apps a where a.id = app), '[]'::jsonb),
    'aims', coalesce((select jsonb_agg(jsonb_build_object('week', m.week, 'aim', m.aim, 'done', m.done) order by m.week)
                      from public.yb_strong_aims m where m.app_id = app), '[]'::jsonb))
$$;

create or replace function public.yb_lead_json(c public.yb_lead_cands, wide boolean)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', c.id, 'full_name', c.full_name, 'team_name', c.team_name, 'has_account', c.user_id is not null,
    'nomination', jsonb_build_object('c1', c.c1, 'c2', c.c2, 'c3', c.c3, 'c4', c.c4, 'total', c.c1 + c.c2 + c.c3 + c.c4, 'reason', c.reason,
                    'by', (select p.full_name from public.profiles p where p.id = c.nominated_by)),
    'status', c.status, 'review_note', c.review_note, 'attended', to_jsonb(c.attended), 'applied', to_jsonb(c.applied),
    'evals', coalesce((select jsonb_agg(jsonb_build_object('week', e.week, 'c1', e.c1, 'c2', e.c2, 'c3', e.c3, 'c4', e.c4,
                         'total', e.c1 + e.c2 + e.c3 + e.c4, 'note', e.note) order by e.week)
                       from public.yb_lead_evals e where e.cand_id = c.id), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('week', g.week, 'task', g.task, 'role_done', g.role_done, 'skill', g.skill,
                         'challenge', g.challenge, 'next_step', g.next_step) order by g.week)
                       from public.yb_lead_pages g where g.cand_id = c.id), '[]'::jsonb),
    'avg', public.yb_lead_score(c.id), 'practical_ok', c.practical_ok, 'practical_note', c.practical_note, 'safety_ok', c.safety_ok,
    'score', c.score, 'result', c.result, 'medal', c.medal, 'final_at', c.final_at, 'created_at', c.created_at)
  || case when wide then jsonb_build_object('email', (select p.email from public.profiles p where p.id = c.user_id)) else '{}'::jsonb end
$$;

create or replace function public.yb_strong_project_json(g uuid)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('title', p.title, 'need', p.need, 'idea', p.idea, 'plan', p.plan, 'place', p.place, 'on_date', p.on_date,
    'status', p.status, 'note', p.note, 'result', p.result, 'people', p.people, 'hours', p.hours, 'updated_at', p.updated_at)
    from public.yb_strong_projects p where p.group_id = g
$$;

-- the caller's own accepted application in the running round (null when there is none)
create or replace function public.yb_strong_my_app()
returns public.yb_strong_apps
language sql stable security definer
set search_path = public, pg_temp
as $$
  select a.* from public.yb_strong_apps a join public.yb_prog_rounds r on r.id = a.round_id
   where a.user_id = auth.uid() and a.status = 'accepted' and r.kind = 'strong' and r.status = 'running' limit 1
$$;

-- ---------------------------------------------------------------- 3. the participant: the week's step, the group's project
create or replace function public.yb_strong_aim_save(week int, aim text, done boolean default false)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; tx text := public.yb_clean(yb_strong_aim_save.aim);
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  a := public.yb_strong_my_app();
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_running'); end if;
  if coalesce(week, 0) not between 1 and 12 or char_length(coalesce(tx, '')) not between 3 and 160 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  insert into public.yb_strong_aims as m (app_id, week, aim, done)
  values (a.id, yb_strong_aim_save.week, tx, coalesce(yb_strong_aim_save.done, false))
  on conflict on constraint yb_strong_aims_pkey do update set aim = excluded.aim, done = excluded.done, at = now();
  return jsonb_build_object('ok', true);
end $$;

-- the project of my group: of the round in progress, else of the latest one I took part in
create or replace function public.yb_strong_project_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); a public.yb_strong_apps; st text;
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select x.* into a from public.yb_strong_apps x join public.yb_prog_rounds y on y.id = x.round_id
   where x.user_id = me order by (y.status <> 'done') desc, y.created_at desc limit 1;
  if a.id is null or a.status <> 'accepted' or a.group_id is null then return null; end if;
  select r.status into st from public.yb_prog_rounds r where r.id = a.round_id;
  return jsonb_build_object('can_edit', st = 'running', 'project', public.yb_strong_project_json(a.group_id));
end $$;

-- p: {title, need, idea, plan, place, on_date, submit} while the plan is being written; {result, people, hours} once approved
create or replace function public.yb_strong_project_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps; g public.yb_strong_groups; cur public.yb_strong_projects;
  f1 text; f2 text; f3 text; f4 text; f5 text; d date; sub boolean; n1 int; n2 int; res text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  a := public.yb_strong_my_app();
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_running'); end if;
  if a.group_id is null then return jsonb_build_object('ok', false, 'error', 'no_group'); end if;
  select * into g from public.yb_strong_groups x where x.id = a.group_id;
  insert into public.yb_strong_projects (group_id) values (g.id) on conflict (group_id) do nothing;
  select * into cur from public.yb_strong_projects x where x.group_id = g.id for update;
  if cur.status in ('submitted', 'done') then return jsonb_build_object('ok', false, 'error', 'project_locked'); end if;

  if cur.status = 'approved' then
    res := public.yb_clean(p ->> 'result');
    begin
      n1 := nullif(p ->> 'people', '')::int; n2 := nullif(p ->> 'hours', '')::int;
    exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
    end;
    if char_length(coalesce(res, '')) not between 10 and 600 or coalesce(n1, -1) not between 0 and 100000 or coalesce(n2, -1) not between 0 and 10000 then
      return jsonb_build_object('ok', false, 'error', 'invalid_data');
    end if;
    update public.yb_strong_projects x set result = res, people = n1, hours = n2, updated_at = now() where x.group_id = g.id;
    if g.mentor_id is not null then
      perform public.yb_notify(array[g.mentor_id], 'strong_project_new', jsonb_build_object('group', g.name, 'title', cur.title, 'result', true));
    end if;
    return jsonb_build_object('ok', true, 'status', 'approved');
  end if;

  f1 := coalesce(public.yb_clean(p ->> 'title'), ''); f2 := coalesce(public.yb_clean(p ->> 'need'), '');
  f3 := coalesce(public.yb_clean(p ->> 'idea'), ''); f4 := coalesce(public.yb_clean(p ->> 'plan'), '');
  f5 := coalesce(public.yb_clean(p ->> 'place'), '');
  begin
    d := nullif(p ->> 'on_date', '')::date; sub := coalesce((p ->> 'submit')::boolean, false);
  exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  if char_length(f1) not between 3 and 80 or char_length(f2) > 300 or char_length(f3) > 300 or char_length(f4) > 600 or char_length(f5) > 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if sub and (char_length(f2) < 5 or char_length(f3) < 5 or char_length(f4) < 5) then
    return jsonb_build_object('ok', false, 'error', 'project_incomplete');
  end if;
  update public.yb_strong_projects x set title = f1, need = f2, idea = f3, plan = f4, place = f5, on_date = d,
    status = case when sub then 'submitted' else x.status end, updated_at = now() where x.group_id = g.id;
  if sub and g.mentor_id is not null then
    perform public.yb_notify(array[g.mentor_id], 'strong_project_new', jsonb_build_object('group', g.name, 'title', f1, 'result', false));
  end if;
  return jsonb_build_object('ok', true, 'status', case when sub then 'submitted' else cur.status end);
end $$;

-- ---------------------------------------------------------------- 4. the mentor and the admin: the plans and the results
-- the admin sees every group of the round in progress, a mentor sees their own groups
create or replace function public.yb_strong_projects_list()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('group_id', g.id, 'group', g.name, 'mine', g.mentor_id is not distinct from auth.uid(),
                     'project', public.yb_strong_project_json(g.id)) order by g.name)
                   from public.yb_strong_groups g join public.yb_prog_rounds r on r.id = g.round_id
                  where r.status <> 'done' and (public.is_admin() or g.mentor_id = auth.uid())), '[]'::jsonb);
end $$;

-- submitted -> approved | returned (with a note); approved -> done (once the group wrote the result) | returned
create or replace function public.yb_strong_project_decide(group_id uuid, status text, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare g public.yb_strong_groups; cur public.yb_strong_projects; st text := btrim(coalesce(yb_strong_project_decide.status, ''));
  nt text := nullif(public.yb_clean(yb_strong_project_decide.note), ''); who uuid[];
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select x.* into g from public.yb_strong_groups x join public.yb_prog_rounds r on r.id = x.round_id
   where x.id = yb_strong_project_decide.group_id and r.status <> 'done';
  if g.id is null or not (public.is_admin() or g.mentor_id is not distinct from auth.uid()) then
    raise exception 'permission_denied' using errcode = '42501';
  end if;
  select * into cur from public.yb_strong_projects x where x.group_id = g.id for update;
  if cur.group_id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if st not in ('approved', 'returned', 'done') or char_length(coalesce(nt, '')) > 300 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if not ((cur.status = 'submitted' and st in ('approved', 'returned')) or (cur.status = 'approved' and st in ('returned', 'done'))) then
    return jsonb_build_object('ok', false, 'error', 'bad_step');
  end if;
  if st = 'returned' and nt is null then return jsonb_build_object('ok', false, 'error', 'note_needed'); end if;
  if st = 'done' and cur.result is null then return jsonb_build_object('ok', false, 'error', 'no_result'); end if;
  update public.yb_strong_projects x set status = st, note = nt, decided_by = auth.uid(), decided_at = now(), updated_at = now() where x.group_id = g.id;
  select array_agg(a.user_id) into who from public.yb_strong_apps a where a.group_id = g.id and a.status = 'accepted';
  if who is not null then perform public.yb_notify(who, 'strong_project', jsonb_build_object('status', st, 'title', cur.title)); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 5. phase two: the notebook and the applications
create or replace function public.yb_lead_page_save(week int, task text, role_done text default null, skill text default null,
  challenge text default null, next_step text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare cid uuid; f text[] := array[public.yb_clean(yb_lead_page_save.task), nullif(public.yb_clean(yb_lead_page_save.role_done), ''),
  nullif(public.yb_clean(yb_lead_page_save.skill), ''), nullif(public.yb_clean(yb_lead_page_save.challenge), ''), nullif(public.yb_clean(yb_lead_page_save.next_step), '')];
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select c.id into cid from public.yb_lead_cands c join public.yb_prog_rounds r on r.id = c.round_id
   where c.user_id = auth.uid() and c.status = 'accepted' and r.status = 'running' limit 1;
  if cid is null then return jsonb_build_object('ok', false, 'error', 'not_running'); end if;
  if coalesce(week, 0) not between 1 and 16 or char_length(coalesce(f[1], '')) not between 3 and 200
     or exists (select 1 from unnest(f) x where char_length(x) > 200) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  insert into public.yb_lead_pages as g (cand_id, week, task, role_done, skill, challenge, next_step)
  values (cid, yb_lead_page_save.week, f[1], f[2], f[3], f[4], f[5])
  on conflict on constraint yb_lead_pages_pkey do update set task = excluded.task, role_done = excluded.role_done, skill = excluded.skill,
    challenge = excluded.challenge, next_step = excluded.next_step, at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.yb_lead_apply_set(id uuid, week int, done boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare c public.yb_lead_cands;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if coalesce(week, 0) not in (3, 4, 8, 12, 15) or done is null then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  update public.yb_lead_cands x
     set applied = case when done then (select coalesce(array_agg(distinct w order by w), '{}') from unnest(x.applied || week::smallint) w)
                        else array_remove(x.applied, week::smallint) end
   where x.id = yb_lead_apply_set.id and x.status = 'accepted'
     and exists (select 1 from public.yb_prog_rounds r where r.id = x.round_id and r.status = 'running')
  returning * into c;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'applied', cardinality(c.applied));
end $$;

-- ---------------------------------------------------------------- 6. the public answer: the rounds, and the impact in three numbers
create or replace function public.yb_prog_public()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'strong', (select jsonb_build_object('title', r.title, 'status', case when public.yb_prog_taking(r) then 'open' else 'closed' end,
                 'running', r.status = 'running', 'apply_until', r.apply_until, 'starts_on', r.starts_on)
                 from public.yb_prog_rounds r where r.kind = 'strong' and r.status <> 'done'),
    'leaders', (select jsonb_build_object('title', r.title, 'status', case when public.yb_prog_taking(r) then 'open' else 'closed' end,
                 'running', r.status = 'running', 'apply_until', r.apply_until, 'starts_on', r.starts_on)
                 from public.yb_prog_rounds r where r.kind = 'leaders' and r.status <> 'done'),
    'impact', (select case when count(*) = 0 then null else jsonb_build_object('projects', count(*), 'people', coalesce(sum(p.people), 0),
                 'hours', coalesce(sum(p.hours), 0)) end from public.yb_strong_projects p where p.status = 'done'))
$$;

-- ---------------------------------------------------------------- privileges
revoke all on function public.yb_strong_card_json(uuid), public.yb_lead_json(public.yb_lead_cands, boolean), public.yb_strong_project_json(uuid),
  public.yb_strong_my_app(), public.yb_strong_aim_save(int, text, boolean), public.yb_strong_project_mine(), public.yb_strong_project_save(jsonb),
  public.yb_strong_projects_list(), public.yb_strong_project_decide(uuid, text, text),
  public.yb_lead_page_save(int, text, text, text, text, text), public.yb_lead_apply_set(uuid, int, boolean), public.yb_prog_public()
  from public, anon, authenticated;
grant execute on function public.yb_prog_public() to anon, authenticated;
grant execute on function public.yb_strong_aim_save(int, text, boolean), public.yb_strong_project_mine(), public.yb_strong_project_save(jsonb),
  public.yb_strong_projects_list(), public.yb_strong_project_decide(uuid, text, text),
  public.yb_lead_page_save(int, text, text, text, text, text), public.yb_lead_apply_set(uuid, int, boolean) to authenticated;
