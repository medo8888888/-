-- Yanabee 0035: the attendance of "the strong believer" (al-mu'min al-qawi) (strong.txt). The owner, 11 Dec 2026:
-- "you added everything in the two files that can be added and use on the website".
--  * strong.txt: "two meetings a week (12 weeks)", the pledge of section 06 "I pledge to attend two meetings a week for
--    12 weeks", week 3 "track early attendance and deal with any absence", weeks 4 and 8 "the monthly evaluation and
--    honouring the most disciplined". The weeks of 0034 had no register: this adds one.
--  * yb_strong_apps.attended: the meetings attended, numbered 1-24 (meetings 2w-1 and 2w are the two of week w).
--  * yb_strong_attend_set: the group's mentor (or the admin) marks one meeting, while the round runs.
--  * yb_strong_card_json carries 'attended', so the participant, the mentor, the admin and the data download all see it
--    with the card (the monthly evaluation is worked out on the page from the card and the register).
-- ASCII only. Safe to run twice.

alter table public.yb_strong_apps add column if not exists attended smallint[] not null default '{}';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'yb_sa_attended' and conrelid = 'public.yb_strong_apps'::regclass) then
    alter table public.yb_strong_apps add constraint yb_sa_attended
      check (attended <@ '{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24}'::smallint[]);
  end if;
end $$;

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
    'attended', coalesce((select to_jsonb(a.attended) from public.yb_strong_apps a where a.id = app), '[]'::jsonb))
$$;

-- one meeting (1-24) present or absent; the mentor of the participant's group or the admin, while the round runs
create or replace function public.yb_strong_attend_set(app_id uuid, meeting int, present boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_strong_apps;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_strong_apps x where x.id = yb_strong_attend_set.app_id;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not (public.is_admin() or public.yb_strong_mentors_app(a.id)) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if a.status <> 'accepted' then return jsonb_build_object('ok', false, 'error', 'not_accepted'); end if;
  if not exists (select 1 from public.yb_prog_rounds r where r.id = a.round_id and r.status = 'running') then
    return jsonb_build_object('ok', false, 'error', 'not_running');
  end if;
  if coalesce(meeting, 0) not between 1 and 24 or present is null then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  update public.yb_strong_apps x
     set attended = case when present then (select coalesce(array_agg(distinct m order by m), '{}') from unnest(x.attended || meeting::smallint) m)
                         else array_remove(x.attended, meeting::smallint) end,
         updated_at = now()
   where x.id = a.id
  returning * into a;
  return jsonb_build_object('ok', true, 'attended', cardinality(a.attended));
end $$;

revoke all on function public.yb_strong_card_json(uuid), public.yb_strong_attend_set(uuid, int, boolean) from public, anon, authenticated;
grant execute on function public.yb_strong_attend_set(uuid, int, boolean) to authenticated;
