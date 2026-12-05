-- Yanabee 0029: more personal customisation (owner, Dec 2026: "not enough customization like layout or colors
-- or languages"). Each person chooses, for their own account only:
--   lang          'ar' | 'en'            the language of the account pages (public pages stay Arabic)
--   density       'comfy' | 'compact'    spacing on cards and lists
--   layout        'grid' | 'list'        cards side by side, or one column
--   corners       'square' | 'round'     corner style
--   accent_hex    '#rrggbb' or null      an own accent colour; the page checks its contrast before using it
--   section_order text[]                 the order of the sections in the menu and on the page
-- hidden_sections now accepts any section key of the same shape (new sections could not be hidden before).
-- ASCII only. Idempotent.

alter table public.yb_profile_prefs add column if not exists lang text not null default 'ar';
alter table public.yb_profile_prefs add column if not exists density text not null default 'comfy';
alter table public.yb_profile_prefs add column if not exists layout text not null default 'grid';
alter table public.yb_profile_prefs add column if not exists corners text not null default 'square';
alter table public.yb_profile_prefs add column if not exists accent_hex text;
alter table public.yb_profile_prefs add column if not exists section_order text[] not null default '{}';

-- section keys: lower-case letters, digits, '_' or '-', at most 24 characters, at most `most` of them
create or replace function public.yb_keys_ok(k text[], most int)
returns boolean
language sql immutable
set search_path = public, pg_temp
as $$
  select coalesce(cardinality(k), 0) <= most
     and not exists (select 1 from unnest(coalesce(k, '{}'::text[])) x where x is null or x !~ '^[a-z][a-z0-9_-]{0,23}$');
$$;
revoke all on function public.yb_keys_ok(text[], int) from public, anon, authenticated;

alter table public.yb_profile_prefs drop constraint if exists yb_pp_lang_chk;
alter table public.yb_profile_prefs add constraint yb_pp_lang_chk check (lang in ('ar', 'en'));
alter table public.yb_profile_prefs drop constraint if exists yb_pp_density_chk;
alter table public.yb_profile_prefs add constraint yb_pp_density_chk check (density in ('comfy', 'compact'));
alter table public.yb_profile_prefs drop constraint if exists yb_pp_layout_chk;
alter table public.yb_profile_prefs add constraint yb_pp_layout_chk check (layout in ('grid', 'list'));
alter table public.yb_profile_prefs drop constraint if exists yb_pp_corners_chk;
alter table public.yb_profile_prefs add constraint yb_pp_corners_chk check (corners in ('square', 'round'));
alter table public.yb_profile_prefs drop constraint if exists yb_pp_hex_chk;
alter table public.yb_profile_prefs add constraint yb_pp_hex_chk check (accent_hex is null or accent_hex ~ '^#[0-9a-f]{6}$');
alter table public.yb_profile_prefs drop constraint if exists yb_pp_order_chk;
alter table public.yb_profile_prefs add constraint yb_pp_order_chk check (public.yb_keys_ok(section_order, 40));
alter table public.yb_profile_prefs drop constraint if exists yb_pp_hidden_chk;
alter table public.yb_profile_prefs add constraint yb_pp_hidden_chk
  check (public.yb_keys_ok(hidden_sections, 40) and not ('home' = any (hidden_sections)));

create or replace function public.yb_my_prefs()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare r public.yb_profile_prefs%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into r from public.yb_profile_prefs p where p.user_id = auth.uid();
  return jsonb_build_object(
    'avatar_path', r.avatar_path, 'theme', coalesce(r.theme, 'auto'), 'accent', coalesce(r.accent, 'teal'),
    'text_size', coalesce(r.text_size, 'm'), 'hidden_sections', to_jsonb(coalesce(r.hidden_sections, '{}')),
    'notify_off', to_jsonb(coalesce(r.notify_off, '{}')), 'can_avatar', public.yb_is_adult(auth.uid()),
    'lang', coalesce(r.lang, 'ar'), 'density', coalesce(r.density, 'comfy'), 'layout', coalesce(r.layout, 'grid'),
    'corners', coalesce(r.corners, 'square'), 'accent_hex', r.accent_hex,
    'section_order', to_jsonb(coalesce(r.section_order, '{}')));
end $$;

create or replace function public.yb_save_prefs(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  av text;
  hx text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_argument'; end if;
  if p ? 'avatar' then
    av := nullif(p ->> 'avatar', '');
    if av is not null then
      if not public.yb_is_adult(auth.uid()) then return jsonb_build_object('ok', false, 'error', 'avatar_adults_only'); end if;
      if split_part(av, '/', 1) <> auth.uid()::text or cardinality(string_to_array(av, '/')) <> 2
         or not exists (select 1 from storage.objects o where o.bucket_id = 'yanabee-avatars' and o.name = av) then
        return jsonb_build_object('ok', false, 'error', 'bad_photo');
      end if;
    end if;
  end if;
  if (p ? 'section_order' and jsonb_typeof(p -> 'section_order') <> 'array')
     or (p ? 'hidden_sections' and jsonb_typeof(p -> 'hidden_sections') <> 'array')
     or (p ? 'accent_hex' and jsonb_typeof(p -> 'accent_hex') not in ('string', 'null')) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if p ? 'accent_hex' then hx := lower(nullif(p ->> 'accent_hex', '')); end if;
  begin
    insert into public.yb_profile_prefs as x (user_id) values (auth.uid()) on conflict (user_id) do nothing;
    update public.yb_profile_prefs x set
      theme = case when p ? 'theme' then p ->> 'theme' else x.theme end,
      accent = case when p ? 'accent' then p ->> 'accent' else x.accent end,
      text_size = case when p ? 'text_size' then p ->> 'text_size' else x.text_size end,
      hidden_sections = case when p ? 'hidden_sections'
                             then array(select distinct e from jsonb_array_elements_text(p -> 'hidden_sections') e) else x.hidden_sections end,
      notify_off = case when p ? 'notify_off' and jsonb_typeof(p -> 'notify_off') = 'array'
                        then array(select distinct jsonb_array_elements_text(p -> 'notify_off')) else x.notify_off end,
      avatar_path = case when p ? 'avatar' then av else x.avatar_path end,
      lang = case when p ? 'lang' then p ->> 'lang' else x.lang end,
      density = case when p ? 'density' then p ->> 'density' else x.density end,
      layout = case when p ? 'layout' then p ->> 'layout' else x.layout end,
      corners = case when p ? 'corners' then p ->> 'corners' else x.corners end,
      accent_hex = case when p ? 'accent_hex' then hx else x.accent_hex end,
      -- each key keeps its first place
      section_order = case when p ? 'section_order'
                           then array(select t.e from jsonb_array_elements_text(p -> 'section_order') with ordinality as t(e, n)
                                      group by t.e order by min(t.n)) else x.section_order end,
      updated_at = now()
     where x.user_id = auth.uid();
  exception when check_violation or not_null_violation then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  return jsonb_build_object('ok', true, 'prefs', public.yb_my_prefs());
end $$;

revoke all on function public.yb_my_prefs(), public.yb_save_prefs(jsonb) from public, anon;
grant execute on function public.yb_my_prefs(), public.yb_save_prefs(jsonb) to authenticated;
