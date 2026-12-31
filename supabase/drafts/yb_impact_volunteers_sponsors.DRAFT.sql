-- Yanabee 0033: the public impact numbers, volunteering, and sponsors (owner, 9 Dec 2026: "do everything").
--
-- 1. Impact (impact.html). yb_public_impact() gives visitors the competition's totals: teams taking part, participants,
--    ayahs memorised, days of practice, promises kept, matches played, goals, accepted projects, weekly meetings and
--    their attendance. Totals only: no team, no person, no name. Callable without an account.
-- 2. Volunteers (volunteer.html). A grown-up offers help (referee, photos, organising, first aid, transport, teaching)
--    with a name, a phone and the neighbourhood. No account needed, so: an adult confirmation, a consent to keep the
--    data for the competition, no links in the note, and a rate limit per device (the address is only ever used as a
--    one-way hash, yb_client_addr). Offering again with the same phone within 30 days does not add a second row. The
--    admin is told, follows up (new -> contacted -> active / declined) and may delete an entry. Only the admin reads them.
-- 3. Sponsors (sponsors.html). The admin sets the sponsorship packages (title, price, what the sponsor gets, the
--    currency and how to get in touch) and the list of sponsors (name, level, link). Visitors read both.
-- ASCII only. Safe to run twice.

-- ---------------------------------------------------------------- 1. the public impact numbers
create or replace function public.yb_public_impact()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  with t as (select x.id from public.teams x where x.status = 'approved' and coalesce(x.waitlist, false) = false)
  select jsonb_build_object(
    'teams',        (select count(*) from t),
    'participants', (select count(*) from public.team_members m where m.team_id in (select id from t)),
    'ayahs',        (select coalesce(sum(cardinality(h.ayahs)), 0) from public.yb_hifz_marks h),
    'whole_surah',  (select count(*) from public.yb_hifz_marks h where cardinality(h.ayahs) = 14),
    'deed_days',    (select count(*) from public.yb_deed_days),
    'pledges',      (select count(*) from public.yb_pledges),
    'pledges_kept', (select count(*) from public.yb_pledges p where p.done),
    'matches',      (select count(*) from public.yb_match_live l where l.status = 'approved'),
    'goals',        (select coalesce(sum(l.sa + l.sb), 0) from public.yb_match_live l where l.status = 'approved' and l.comp = 'football'),
    'projects',     (select count(*) from public.yb_submissions s where s.status = 'accepted'),
    'meetings',     (select count(*) from public.yb_meetings),
    'attendance',   (select case when coalesce(sum(m.expected), 0) = 0 then null else round(100.0 * sum(m.present) / sum(m.expected)) end
                       from public.yb_meetings m),
    'at', now())
$$;

-- ---------------------------------------------------------------- 2. volunteers
create table if not exists public.yb_volunteers (
  id          uuid primary key default gen_random_uuid(),
  full_name   text not null,
  phone       text not null,
  area        text,
  roles       text[] not null,
  note        text,
  status      text not null default 'new',
  admin_note  text,
  created_at  timestamptz not null default now(),
  handled_by  uuid references public.profiles (id) on delete set null,
  handled_at  timestamptz,
  constraint yb_vol_name   check (char_length(btrim(full_name)) between 3 and 60),
  constraint yb_vol_phone  check (phone ~ '^[0-9]{8,15}$'),
  constraint yb_vol_area   check (area is null or char_length(area) between 2 and 60),
  constraint yb_vol_roles  check (cardinality(roles) between 1 and 6
                                  and roles <@ array['referee', 'photo', 'organise', 'first_aid', 'transport', 'teach']::text[]),
  constraint yb_vol_note   check (note is null or char_length(note) <= 300),
  constraint yb_vol_status check (status in ('new', 'contacted', 'active', 'declined')),
  constraint yb_vol_anote  check (admin_note is null or char_length(admin_note) <= 300)
);
create index if not exists yb_volunteers_created_idx on public.yb_volunteers (created_at desc);
alter table public.yb_volunteers enable row level security;
alter table public.yb_volunteers force row level security;
revoke all on public.yb_volunteers from public, anon, authenticated;

create or replace function public.yb_volunteer_json(v public.yb_volunteers)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', v.id, 'full_name', v.full_name, 'phone', v.phone, 'area', v.area, 'roles', to_jsonb(v.roles),
                            'note', v.note, 'status', v.status, 'admin_note', v.admin_note, 'created_at', v.created_at,
                            'handled_at', v.handled_at)
$$;

-- anyone (no account needed): {full_name, phone, area?, roles[], note?, adult: true, consent: true}
create or replace function public.yb_volunteer_apply(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  addr text := public.yb_client_addr();
  nm   text; ph text; ar text; nt text; rl text[] := '{}';
  v_id uuid;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if public.yb_rate_count('vol:' || addr, interval '1 hour') >= 3
     or public.yb_rate_count('vol:*', interval '1 hour') >= 40
     or public.yb_rate_count('vol:*', interval '1 day') >= 120 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  perform public.yb_rate_hit('vol:' || addr);
  perform public.yb_rate_hit('vol:*');
  if coalesce(p ->> 'adult', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'adult_required'); end if;
  if coalesce(p ->> 'consent', '') <> 'true' then return jsonb_build_object('ok', false, 'error', 'consent_required'); end if;
  nm := public.yb_clean(p ->> 'full_name');
  ph := public.yb_digits(p ->> 'phone');
  ar := nullif(public.yb_clean(p ->> 'area'), '');
  nt := nullif(public.yb_clean(p ->> 'note'), '');
  if jsonb_typeof(p -> 'roles') = 'array' and not exists (select 1 from jsonb_array_elements(p -> 'roles') e where jsonb_typeof(e) <> 'string') then
    select coalesce(array_agg(distinct x order by x), '{}') into rl from jsonb_array_elements_text(p -> 'roles') x;
  end if;
  if char_length(nm) not between 3 and 60 or nm ~ '[0-9<>{}@]' then return jsonb_build_object('ok', false, 'error', 'bad_name'); end if;
  if ph is null or char_length(ph) not between 8 and 15 then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if cardinality(rl) not between 1 and 6 or not (rl <@ array['referee', 'photo', 'organise', 'first_aid', 'transport', 'teach']::text[]) then
    return jsonb_build_object('ok', false, 'error', 'pick_a_role');
  end if;
  if (ar is not null and char_length(ar) not between 2 and 60) or char_length(coalesce(nt, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if coalesce(nt, '') ~* '(https?:|www\.|\.com|\.net|\.org|wa\.me|t\.me)' then return jsonb_build_object('ok', false, 'error', 'no_links'); end if;
  -- the same phone within 30 days: keep the first offer (answer the same, so nothing is revealed)
  if exists (select 1 from public.yb_volunteers v where public.yb_phone_key(v.phone) = public.yb_phone_key(ph) and v.created_at > now() - interval '30 days') then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.yb_volunteers (full_name, phone, area, roles, note) values (nm, ph, ar, rl, nt) returning id into v_id;
  perform public.yb_notify(array(select x.id from public.profiles x where x.role::text = 'admin'), 'volunteer_new',
                           jsonb_build_object('roles', to_jsonb(rl)));
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'volunteer_apply', jsonb_build_object('volunteer_id', v_id));
  return jsonb_build_object('ok', true);
end $$;

-- the admin: every offer, the new ones first
create or replace function public.yb_volunteers_list()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public.yb_volunteer_json(v)
      order by array_position(array['new', 'contacted', 'active', 'declined'], v.status), v.created_at desc)
    from public.yb_volunteers v), '[]'::jsonb);
end $$;

-- the admin follows up: a new status and a short note
create or replace function public.yb_volunteer_update(id uuid, status text, admin_note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare st text := btrim(coalesce(yb_volunteer_update.status, '')); an text := nullif(public.yb_clean(yb_volunteer_update.admin_note), '');
        row public.yb_volunteers%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if st not in ('new', 'contacted', 'active', 'declined') or char_length(coalesce(an, '')) > 300 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  update public.yb_volunteers v set status = st, admin_note = an, handled_by = auth.uid(), handled_at = now()
   where v.id = yb_volunteer_update.id returning * into row;
  if row.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'volunteer_update', jsonb_build_object('volunteer_id', row.id, 'status', st));
  return jsonb_build_object('ok', true, 'volunteer', public.yb_volunteer_json(row));
end $$;

create or replace function public.yb_volunteer_remove(id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare gone uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_volunteers v where v.id = yb_volunteer_remove.id returning v.id into gone;
  if gone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'volunteer_remove', jsonb_build_object('volunteer_id', gone));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- 3. sponsors
create table if not exists public.yb_sponsors (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  tier       text not null default 'supporter',
  link       text,
  note       text,
  active     boolean not null default true,
  sort       int not null default 0,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint yb_sp_name check (char_length(btrim(name)) between 2 and 60),
  constraint yb_sp_tier check (tier in ('main', 'partner', 'supporter')),
  constraint yb_sp_link check (link is null or public.yb_link_url_ok('website', link)),
  constraint yb_sp_note check (note is null or char_length(note) <= 160)
);
alter table public.yb_sponsors enable row level security;
alter table public.yb_sponsors force row level security;
revoke all on public.yb_sponsors from public, anon, authenticated;
insert into public.yb_settings (key, value) values ('sponsor_config', '{"currency": "$", "contact": null, "packages": []}'::jsonb)
on conflict (key) do nothing;

create or replace function public.yb_sponsor_json(s public.yb_sponsors)
returns jsonb
language sql stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'tier', s.tier, 'link', s.link, 'note', s.note, 'active', s.active, 'sort', s.sort)
$$;

-- everybody: the packages and the active sponsors (the admin also gets the hidden ones)
create or replace function public.yb_sponsors_public()
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'config', coalesce((select s.value from public.yb_settings s where s.key = 'sponsor_config'), '{"currency": "$", "contact": null, "packages": []}'::jsonb),
    'sponsors', coalesce((select jsonb_agg(public.yb_sponsor_json(x)
        order by array_position(array['main', 'partner', 'supporter'], x.tier), x.sort, x.name)
      from public.yb_sponsors x where x.active or public.is_admin()), '[]'::jsonb))
$$;

-- the admin sets the packages: {currency, contact, packages: [{title, price, perks: [..]}]} (at most 5 packages, 6 perks each)
create or replace function public.yb_sponsor_config_set(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  cur  text := coalesce(nullif(public.yb_clean(p ->> 'currency'), ''), '$');
  con  text := nullif(public.yb_clean(p ->> 'contact'), '');
  pk   jsonb; per jsonb; pr numeric; tt text;
  outp jsonb := '[]'::jsonb; perks jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or char_length(cur) > 10 or char_length(coalesce(con, '')) > 200 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if coalesce(con, '') ~* '(https?:|www\.|<|>)' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if p ? 'packages' then
    if jsonb_typeof(p -> 'packages') <> 'array' or jsonb_array_length(p -> 'packages') > 5 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
    for pk in select * from jsonb_array_elements(p -> 'packages') loop
      if jsonb_typeof(pk) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
      tt := public.yb_clean(pk ->> 'title');
      if char_length(tt) not between 2 and 40 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
      pr := null;
      if pk ? 'price' and pk -> 'price' <> 'null'::jsonb then
        if jsonb_typeof(pk -> 'price') <> 'number' then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
        pr := (pk ->> 'price')::numeric;
        if pr < 0 or pr > 1000000 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
      end if;
      perks := '[]'::jsonb;
      if pk ? 'perks' then
        if jsonb_typeof(pk -> 'perks') <> 'array' or jsonb_array_length(pk -> 'perks') > 6 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
        for per in select * from jsonb_array_elements(pk -> 'perks') loop
          if jsonb_typeof(per) <> 'string' or char_length(public.yb_clean(per #>> '{}')) not between 2 and 100 then
            return jsonb_build_object('ok', false, 'error', 'invalid_data');
          end if;
          perks := perks || to_jsonb(public.yb_clean(per #>> '{}'));
        end loop;
      end if;
      outp := outp || jsonb_build_object('title', tt, 'price', pr, 'perks', perks);
    end loop;
  end if;
  insert into public.yb_settings as s (key, value, updated_by, updated_at)
  values ('sponsor_config', jsonb_build_object('currency', cur, 'contact', con, 'packages', outp), auth.uid(), now())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'sponsor_config', jsonb_build_object('packages', jsonb_array_length(outp)));
  return jsonb_build_object('ok', true, 'config', jsonb_build_object('currency', cur, 'contact', con, 'packages', outp));
end $$;

-- the admin adds or edits a sponsor: {id?, name, tier, link?, note?, active?, sort?}
create or replace function public.yb_sponsor_save(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  sid uuid := public.yb_try_uuid(p ->> 'id');
  nm  text := public.yb_clean(p ->> 'name');
  ti  text := coalesce(nullif(btrim(coalesce(p ->> 'tier', '')), ''), 'supporter');
  li  text := nullif(btrim(coalesce(p ->> 'link', '')), '');
  nt  text := nullif(public.yb_clean(p ->> 'note'), '');
  ac  boolean := coalesce((p ->> 'active')::boolean, true);
  so  int := coalesce(nullif(p ->> 'sort', '')::int, 0);
  row public.yb_sponsors%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or char_length(nm) not between 2 and 60 or ti not in ('main', 'partner', 'supporter')
     or char_length(coalesce(nt, '')) > 160 or so not between -1000 and 1000 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if li is not null and not public.yb_link_url_ok('website', li) then return jsonb_build_object('ok', false, 'error', 'bad_link'); end if;
  if sid is not null and exists (select 1 from public.yb_sponsors x where x.id = sid) then
    update public.yb_sponsors x set name = nm, tier = ti, link = li, note = nt, active = ac, sort = so, updated_by = auth.uid(), updated_at = now()
     where x.id = sid returning * into row;
  else
    insert into public.yb_sponsors (name, tier, link, note, active, sort, updated_by) values (nm, ti, li, nt, ac, so, auth.uid()) returning * into row;
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'sponsor_save', jsonb_build_object('sponsor_id', row.id, 'name', row.name));
  return jsonb_build_object('ok', true, 'sponsor', public.yb_sponsor_json(row));
end $$;

create or replace function public.yb_sponsor_remove(id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare gone uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  delete from public.yb_sponsors s where s.id = yb_sponsor_remove.id returning s.id into gone;
  if gone is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'sponsor_remove', jsonb_build_object('sponsor_id', gone));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on function public.yb_public_impact(), public.yb_volunteer_json(public.yb_volunteers), public.yb_volunteer_apply(jsonb),
  public.yb_volunteers_list(), public.yb_volunteer_update(uuid, text, text), public.yb_volunteer_remove(uuid),
  public.yb_sponsor_json(public.yb_sponsors), public.yb_sponsors_public(), public.yb_sponsor_config_set(jsonb),
  public.yb_sponsor_save(jsonb), public.yb_sponsor_remove(uuid) from public, anon, authenticated;
grant execute on function public.yb_public_impact(), public.yb_volunteer_apply(jsonb), public.yb_sponsors_public() to anon, authenticated;
grant execute on function public.yb_volunteers_list(), public.yb_volunteer_update(uuid, text, text), public.yb_volunteer_remove(uuid),
  public.yb_sponsor_config_set(jsonb), public.yb_sponsor_save(jsonb), public.yb_sponsor_remove(uuid) to authenticated;
