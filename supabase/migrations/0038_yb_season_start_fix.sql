-- Yanabee 0038: starting the next season works from the site.
-- The live API loads safeupdate, which refuses a DELETE without a WHERE, also inside a function. yb_season_start (0033)
-- clears the old season's data that way, so the button would stop with an error (and change nothing).
-- The function is the one of 0033; only the 21 delete lines gained "where true". Applying this file deletes nothing.
-- ASCII only.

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
  delete from public.teams where true;                -- members, parent links, projects, meetings, promises, honours, albums, ... go with them
  delete from public.yb_match_live where true;        -- and the scorers
  delete from public.yb_result_history where true;
  delete from public.yb_events where true;            -- and attendance, the match staff
  delete from public.tournament_state where true;
  delete from public.yb_hifz_marks where true;
  delete from public.yb_deed_days where true;
  delete from public.yb_parent_survey where true;
  delete from public.yb_posts where true;             -- and comments, reactions
  delete from public.yb_announcements where true;
  delete from public.yb_chat_messages where true;     -- and reports
  delete from public.yb_chat_mutes where true;
  delete from public.yb_chat_reads where true;
  delete from public.yb_incidents where true;
  delete from public.yb_week_themes where true;
  delete from public.yb_admin_tasks where true;
  delete from public.yb_lead_meets where true;
  delete from public.yb_judges where true;
  delete from public.yb_judge_oaths where true;
  delete from public.yb_seekers where true;
  delete from public.yb_join_attempts where true;
  update public.yb_feedback_rounds f set closed_at = coalesce(f.closed_at, now()) where f.closed_at is null;
  update public.yb_settings s set value = 'false'::jsonb, updated_by = auth.uid(), updated_at = now()
   where s.key in ('results_published', 'transfers_open', 'parent_survey_open', 'honours_announced');

  insert into public.yb_seasons (code, title, programme, starts_on, ends_on, status) values (cd, tt, pg, s1, s2, 'current') returning * into row;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'season_start', jsonb_build_object('season', cd));
  return jsonb_build_object('ok', true, 'season', public.yb_season_json(row));
end $$;

revoke all on function public.yb_season_start(jsonb) from public, anon, authenticated;
grant execute on function public.yb_season_start(jsonb) to authenticated;
