-- Yanabee 0032: feedback after each round, and the area's mosques (owner, 6 Dec 2026: "build the question one and
-- feedback and do mosques in area").
--
-- 1. Mosques. A place (0027) gets its neighbourhood (area) and what happens there (tags): a registration point, the
--    leaders' weekly meeting, a Quran circle, the competition's notice board, a partner mosque. The public page
--    mosques.html lists the active places of kind 'mosque', grouped by neighbourhood, from yb_places_list (already
--    open to visitors). Only the admin adds or edits places.
-- 2. Feedback rounds. The end-of-season parents' survey (0020) stays as it is. Next to it the admin opens short rounds
--    whenever a stage ends ("after the group matches"), for everybody or for one role. Each person answers once per
--    round and may change the answer while the round is open: stars 1 - 5, what was good, what to improve. The admin
--    sees counts, the average, the spread and the comments WITHOUT names, round by round. Opening a round notifies its
--    audience (kind feedback_open, group announcements). A person's answers are in their data download (yb_my_data)
--    and go with their account.
-- ASCII only. Safe to run twice.

-- ---------------------------------------------------------------- 1. the area's mosques
alter table public.yb_places add column if not exists area text;
alter table public.yb_places add column if not exists tags text[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'yb_places_area_chk') then
    alter table public.yb_places add constraint yb_places_area_chk check (area is null or char_length(area) between 2 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'yb_places_tags_chk') then
    alter table public.yb_places add constraint yb_places_tags_chk
      check (cardinality(tags) <= 5 and tags <@ array['register', 'leaders', 'halaqa', 'board', 'partner']::text[]);
  end if;
end $$;

create or replace function public.yb_place_json(p public.yb_places)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'address', p.address, 'map_url', p.map_url, 'kind', p.kind,
                            'note', p.note, 'active', p.active, 'area', p.area, 'tags', to_jsonb(coalesce(p.tags, '{}'::text[])))
$$;

-- the admin adds or edits a place: {id?, name, address, map_url, kind, note, area, tags[]}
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
  ar   text := nullif(public.yb_clean(p ->> 'area'), '');
  tg   text[] := '{}';
  row  public.yb_places%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if p ? 'tags' and p -> 'tags' <> 'null'::jsonb then
    if jsonb_typeof(p -> 'tags') <> 'array' or exists (select 1 from jsonb_array_elements(p -> 'tags') e where jsonb_typeof(e) <> 'string') then
      return jsonb_build_object('ok', false, 'error', 'invalid_data');
    end if;
    select coalesce(array_agg(distinct x order by x), '{}') into tg from jsonb_array_elements_text(p -> 'tags') x;
  end if;
  if char_length(nm) < 2 or char_length(nm) > 60 or char_length(coalesce(ad, '')) > 160 or char_length(coalesce(nt, '')) > 200
     or kd not in ('pitch', 'mosque', 'hall', 'school', 'other')
     or (ar is not null and char_length(ar) not between 2 and 60)
     or cardinality(tg) > 5 or not (tg <@ array['register', 'leaders', 'halaqa', 'board', 'partner']::text[]) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if mu is not null and not public.yb_map_url_ok(mu) then return jsonb_build_object('ok', false, 'error', 'bad_link'); end if;
  if exists (select 1 from public.yb_places x where lower(btrim(x.name)) = lower(nm) and x.id is distinct from pid) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;
  if pid is not null and exists (select 1 from public.yb_places x where x.id = pid) then
    update public.yb_places x set name = nm, address = ad, map_url = mu, kind = kd, note = nt, area = ar, tags = tg,
           updated_by = auth.uid(), updated_at = now()
    where x.id = pid returning * into row;
  else
    insert into public.yb_places (name, address, map_url, kind, note, area, tags, created_by, updated_by)
    values (nm, ad, mu, kd, nt, ar, tg, auth.uid(), auth.uid()) returning * into row;
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'place_save', jsonb_build_object('place_id', row.id, 'name', row.name));
  return jsonb_build_object('ok', true, 'place', public.yb_place_json(row));
end $$;

-- ---------------------------------------------------------------- 2. feedback rounds
create table if not exists public.yb_feedback_rounds (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  audience   text not null default 'all',
  opened_at  timestamptz not null default now(),
  closed_at  timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  constraint yb_fr_title check (char_length(btrim(title)) between 3 and 80),
  constraint yb_fr_aud   check (audience in ('all', 'parent', 'leader', 'member'))
);
create table if not exists public.yb_feedback (
  round_id    uuid not null references public.yb_feedback_rounds (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  rating      smallint not null,
  good        text,
  better      text,
  answered_at timestamptz not null default now(),
  primary key (round_id, user_id),
  constraint yb_fb_rating check (rating between 1 and 5),
  constraint yb_fb_good   check (good is null or char_length(good) <= 400),
  constraint yb_fb_better check (better is null or char_length(better) <= 400)
);
create index if not exists yb_feedback_user_id_idx on public.yb_feedback (user_id);
do $$ declare t text; begin
  foreach t in array array['yb_feedback_rounds', 'yb_feedback'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- the roles a round is for: 'all' = every account that takes part (not the admin, who runs the rounds)
create or replace function public.yb_feedback_for(aud text, r text)
returns boolean
language sql immutable
set search_path = public, pg_temp
as $$
  select r is not null and r <> 'admin'
     and (aud = r or (aud = 'all' and r in ('leader', 'member', 'parent', 'officer')))
$$;

create or replace function public.yb_feedback_round_json(f public.yb_feedback_rounds)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', f.id, 'title', f.title, 'audience', f.audience, 'opened_at', f.opened_at, 'closed_at', f.closed_at,
                            'open', f.closed_at is null)
$$;

-- the admin opens a round: {title, audience}; at most 3 open at a time
create or replace function public.yb_feedback_open(title text, audience text default 'all')
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  tt  text := public.yb_clean(yb_feedback_open.title);
  au  text := coalesce(nullif(btrim(coalesce(yb_feedback_open.audience, '')), ''), 'all');
  row public.yb_feedback_rounds%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if char_length(tt) not between 3 and 80 or au not in ('all', 'parent', 'leader', 'member') then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if (select count(*) from public.yb_feedback_rounds f where f.closed_at is null) >= 3 then
    return jsonb_build_object('ok', false, 'error', 'too_many_open');
  end if;
  insert into public.yb_feedback_rounds (title, audience, created_by) values (tt, au, auth.uid()) returning * into row;
  perform public.yb_notify(array(select p.id from public.profiles p where public.yb_feedback_for(au, p.role::text) and p.id <> auth.uid()),
                           'feedback_open', jsonb_build_object('round_id', row.id, 'title', row.title));
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'feedback_open', jsonb_build_object('round_id', row.id, 'audience', au));
  return jsonb_build_object('ok', true, 'round', public.yb_feedback_round_json(row));
end $$;

-- the admin closes a round (or opens it again); answers are kept
create or replace function public.yb_feedback_close(id uuid, close boolean default true)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare row public.yb_feedback_rounds%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if not coalesce(yb_feedback_close.close, true)
     and (select count(*) from public.yb_feedback_rounds f where f.closed_at is null) >= 3 then
    return jsonb_build_object('ok', false, 'error', 'too_many_open');
  end if;
  update public.yb_feedback_rounds f
     set closed_at = case when coalesce(yb_feedback_close.close, true) then coalesce(f.closed_at, now()) end
   where f.id = yb_feedback_close.id returning * into row;
  if row.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'feedback_close', jsonb_build_object('round_id', row.id, 'open', row.closed_at is null));
  return jsonb_build_object('ok', true, 'round', public.yb_feedback_round_json(row));
end $$;

-- the open rounds this person may answer, with their own answer
create or replace function public.yb_feedback_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare me uuid := auth.uid(); r text := public.yb_role();
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public.yb_feedback_round_json(f) || jsonb_build_object('answer',
      (select jsonb_build_object('rating', a.rating, 'good', a.good, 'better', a.better, 'at', a.answered_at)
         from public.yb_feedback a where a.round_id = f.id and a.user_id = me)) order by f.opened_at desc)
    from public.yb_feedback_rounds f where f.closed_at is null and public.yb_feedback_for(f.audience, r)), '[]'::jsonb);
end $$;

-- answer a round (again, while it is open): stars 1 - 5, what was good, what to improve
create or replace function public.yb_feedback_save(round_id uuid, rating int, good text default null, better text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := auth.uid();
  f  public.yb_feedback_rounds%rowtype;
  g  text := nullif(public.yb_clean(yb_feedback_save.good), '');
  b  text := nullif(public.yb_clean(yb_feedback_save.better), '');
begin
  if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into f from public.yb_feedback_rounds x where x.id = yb_feedback_save.round_id;
  if f.id is null or not public.yb_feedback_for(f.audience, public.yb_role()) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if f.closed_at is not null then return jsonb_build_object('ok', false, 'error', 'round_closed'); end if;
  if yb_feedback_save.rating is null or yb_feedback_save.rating not between 1 and 5
     or char_length(coalesce(g, '')) > 400 or char_length(coalesce(b, '')) > 400 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  insert into public.yb_feedback as a (round_id, user_id, rating, good, better, answered_at)
  values (f.id, me, yb_feedback_save.rating, g, b, now())
  on conflict on constraint yb_feedback_pkey do update set rating = excluded.rating, good = excluded.good, better = excluded.better, answered_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- the admin's board: every round, newest first, with the numbers and the comments (never who wrote them)
create or replace function public.yb_feedback_board()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public.yb_feedback_round_json(f) || jsonb_build_object(
      'eligible', (select count(*) from public.profiles p where public.yb_feedback_for(f.audience, p.role::text)),
      'answers',  (select count(*) from public.yb_feedback a where a.round_id = f.id),
      'avg',      (select round(avg(a.rating), 1) from public.yb_feedback a where a.round_id = f.id),
      'spread',   (select jsonb_agg((select count(*) from public.yb_feedback a where a.round_id = f.id and a.rating = s) order by s)
                     from generate_series(1, 5) s),
      'good',     coalesce((select jsonb_agg(x.good) from (select a.good from public.yb_feedback a
                     where a.round_id = f.id and a.good is not null order by md5(a.user_id::text || f.id::text) limit 60) x), '[]'::jsonb),
      'better',   coalesce((select jsonb_agg(x.better) from (select a.better from public.yb_feedback a
                     where a.round_id = f.id and a.better is not null order by md5(a.user_id::text || f.id::text) limit 60) x), '[]'::jsonb))
    order by f.opened_at desc) from public.yb_feedback_rounds f), '[]'::jsonb);
end $$;

-- a new round goes with the announcements in the notification choices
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

-- the data download (0021) also carries this person's feedback answers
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
    'posts', coalesce((select jsonb_agg(jsonb_build_object('at', p.created_at, 'text', p.body, 'status', p.status, 'photos', cardinality(p.photos)) order by p.created_at)
      from public.yb_posts p where p.author = me), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('at', c.created_at, 'text', c.body) order by c.created_at) from public.yb_post_comments c where c.author = me), '[]'::jsonb),
    'phones_with_notifications', (select count(*) from public.yb_push_subs s where s.user_id = me),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'status', r.status, 'at', r.created_at, 'reply', r.reply) order by r.created_at)
      from public.yb_privacy_requests r where r.user_id = me), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on function public.yb_feedback_for(text, text), public.yb_feedback_round_json(public.yb_feedback_rounds),
  public.yb_feedback_open(text, text), public.yb_feedback_close(uuid, boolean), public.yb_feedback_mine(),
  public.yb_feedback_save(uuid, int, text, text), public.yb_feedback_board() from public, anon, authenticated;
grant execute on function public.yb_feedback_open(text, text), public.yb_feedback_close(uuid, boolean), public.yb_feedback_mine(),
  public.yb_feedback_save(uuid, int, text, text), public.yb_feedback_board() to authenticated;
