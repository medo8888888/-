-- Yanabee 0030: a side ad spot and video ads (owner, Dec 2026: "video for ads", "ads on the side, places that
-- get attention without making it annoying").
--   * a fourth place 'side': a narrow column beside the content on wide screens (public pages and the dashboard's
--     side menu); on phones the page shows it as a small card inside the content, never as a pop-up.
--   * an ad may carry a short video (mp4 or webm, 15 MB at most) besides or instead of its picture; the page plays it
--     muted, looping, only while it is on screen, and shows the picture (or nothing) to people who turn motion off.
--   * the same rules as 0028: the price comes from the admin's prices, nothing shows before the payment is recorded
--     and the admin approves.
-- ASCII only. Idempotent.

alter table public.yb_ads add column if not exists video text;
alter table public.yb_ads drop constraint if exists yb_ads_video_chk;
alter table public.yb_ads add constraint yb_ads_video_chk check (video is null or char_length(video) <= 200);
alter table public.yb_ads drop constraint if exists yb_ads_places_chk;
alter table public.yb_ads add constraint yb_ads_places_chk
  check (cardinality(places) between 1 and 4 and places <@ array['home', 'tournament', 'account', 'side']);

-- the bucket takes short videos too; a picture is still kept to 2 MB by yb_ad_submit
update storage.buckets set file_size_limit = 15728640,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']
where id = 'yanabee-ads';

-- a file of the ad: in the owner's folder, present, of the right kind and size (when the storage knows them)
create or replace function public.yb_ad_file_ok(path text, kind text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select split_part(coalesce(path, ''), '/', 1) = auth.uid()::text and cardinality(string_to_array(path, '/')) = 2
     and exists (select 1 from storage.objects o where o.bucket_id = 'yanabee-ads' and o.name = path
                   and (o.metadata ->> 'mimetype' is null or o.metadata ->> 'mimetype' like kind || '/%')
                   and coalesce((o.metadata ->> 'size')::bigint, 0) <= case when kind = 'video' then 15728640 else 2097152 end)
$$;

create or replace function public.yb_ads_config_set(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  pl  text;
  res jsonb := '{}'::jsonb;
  d   numeric;
  h   numeric;
  cur text := btrim(coalesce(p ->> 'currency', ''));
  nt  text := btrim(coalesce(p ->> 'pay_note', ''));
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p -> 'prices', 'null'::jsonb)) <> 'object'
     or char_length(cur) > 20 or char_length(nt) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  foreach pl in array array['home', 'tournament', 'account', 'side'] loop
    begin
      d := coalesce((p -> 'prices' -> pl ->> 'day')::numeric, 0);
      h := coalesce((p -> 'prices' -> pl ->> 'hour')::numeric, 0);
    exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
    end;
    if d < 0 or h < 0 or d > 1000000 or h > 1000000 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
    res := res || jsonb_build_object(pl, jsonb_build_object('day', d, 'hour', h));
  end loop;
  insert into public.yb_settings as s (key, value, updated_by) values ('ads_prices', res, auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.yb_settings as s (key, value, updated_by) values ('ads_currency', to_jsonb(cur), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.yb_settings as s (key, value, updated_by) values ('ads_pay_note', to_jsonb(nt), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'ads_config', jsonb_build_object('prices', res, 'currency', cur));
  return jsonb_build_object('ok', true, 'config', public.yb_ads_config());
end $$;

create or replace function public.yb_ad_json(a public.yb_ads, full_view boolean)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', a.id, 'advertiser', a.advertiser, 'title', a.title, 'body', a.body, 'link', a.link, 'image', a.image,
           'video', a.video, 'places', to_jsonb(a.places), 'start_date', a.start_date, 'end_date', a.end_date,
           'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI'),
           'repeat_mode', a.repeat_mode, 'price', a.price, 'currency', a.currency, 'status', a.status,
           'paid_at', a.paid_at, 'review_note', a.review_note, 'approved_at', a.approved_at, 'created_at', a.created_at,
           'mine', a.owner = auth.uid())
         || case when full_view then jsonb_build_object('contact', a.contact, 'paid_ref', a.paid_ref,
                   'owner_name', (select p.full_name from public.profiles p where p.id = a.owner)) else '{}'::jsonb end
$$;

-- {advertiser, contact (admin only), title, body, link, image, video, places[], start_date, end_date, start_time, end_time, repeat_mode}
create or replace function public.yb_ad_submit(p jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  adm  boolean := public.is_admin();
  adv  text := btrim(coalesce(p ->> 'advertiser', ''));
  ttl  text := btrim(coalesce(p ->> 'title', ''));
  bd   text := nullif(btrim(coalesce(p ->> 'body', '')), '');
  lk   text := nullif(btrim(coalesce(p ->> 'link', '')), '');
  img  text := nullif(btrim(coalesce(p ->> 'image', '')), '');
  vid  text := nullif(btrim(coalesce(p ->> 'video', '')), '');
  ct   text := nullif(btrim(coalesce(p ->> 'contact', '')), '');
  rp   text := coalesce(nullif(p ->> 'repeat_mode', ''), 'always');
  pls  text[];
  d1   date; d2 date; t1 time; t2 time;
  today date := (now() at time zone public.yb_ads_tz())::date;
  row  public.yb_ads%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.yb_is_adult(auth.uid()) then raise exception 'permission_denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p -> 'places', 'null'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  select coalesce(array_agg(distinct x), '{}') into pls from jsonb_array_elements_text(p -> 'places') x;
  begin
    d1 := (p ->> 'start_date')::date; d2 := (p ->> 'end_date')::date;
    t1 := nullif(p ->> 'start_time', '')::time; t2 := nullif(p ->> 'end_time', '')::time;
  exception when others then return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end;
  if char_length(adv) not between 2 and 80 or char_length(ttl) not between 2 and 80 or char_length(coalesce(bd, '')) > 240
     or char_length(coalesce(ct, '')) > 80 or rp not in ('always', 'once')
     or cardinality(pls) not between 1 and 4 or not (pls <@ array['home', 'tournament', 'account', 'side']) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if d1 is null or d2 is null or d2 < d1 or d2 - d1 > 89 or d1 < today or d1 > today + 365 then
    return jsonb_build_object('ok', false, 'error', 'bad_date');
  end if;
  if (t1 is null) <> (t2 is null) or (t1 is not null and t2 <= t1) then return jsonb_build_object('ok', false, 'error', 'bad_time'); end if;
  if lk is not null and not public.yb_link_url_ok('website', lk) then return jsonb_build_object('ok', false, 'error', 'bad_link'); end if;
  if img is not null and not public.yb_ad_file_ok(img, 'image') then return jsonb_build_object('ok', false, 'error', 'bad_photo'); end if;
  if vid is not null and not public.yb_ad_file_ok(vid, 'video') then return jsonb_build_object('ok', false, 'error', 'bad_video'); end if;
  if not adm and (select count(*) from public.yb_ads x where x.owner = auth.uid() and x.status in ('pending', 'paid')) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many_requests');
  end if;
  insert into public.yb_ads (owner, advertiser, contact, title, body, link, image, video, places, start_date, end_date, start_time, end_time,
                             repeat_mode, price, currency, status)
  values (auth.uid(), adv, case when adm then ct end, ttl, bd, lk, img, vid, pls, d1, d2, t1, t2, rp,
          public.yb_ad_price(pls, d1, d2, t1, t2), coalesce(public.yb_ads_setting('ads_currency') #>> '{}', ''), 'pending')
  returning * into row;
  if not adm then
    perform public.yb_notify(array(select q.id from public.profiles q where q.role = 'admin'), 'ad_new',
      jsonb_build_object('ad_id', row.id, 'advertiser', row.advertiser, 'price', row.price, 'currency', row.currency));
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'ad_submit', jsonb_build_object('ad_id', row.id, 'price', row.price));
  return jsonb_build_object('ok', true, 'ad', public.yb_ad_json(row, adm), 'pay_note', coalesce(public.yb_ads_setting('ads_pay_note') #>> '{}', ''));
end $$;

create or replace function public.yb_ad_cancel(id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare a public.yb_ads%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into a from public.yb_ads x where x.id = yb_ad_cancel.id for update;
  if a.id is null or (a.owner is distinct from auth.uid() and not public.is_admin()) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
  update public.yb_ads x set status = 'cancelled', updated_at = now() where x.id = a.id;
  return jsonb_build_object('ok', true, 'image', a.image, 'video', a.video);
end $$;

-- the approved ads of a place for today and this hour; 'account' only for signed-in people
create or replace function public.yb_ads_live(place text)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  with nw as (select (now() at time zone public.yb_ads_tz()) as t)
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'advertiser', a.advertiser, 'title', a.title, 'body', a.body, 'link', a.link,
                                               'image', a.image, 'video', a.video, 'repeat_mode', a.repeat_mode) order by random()), '[]'::jsonb)
  from public.yb_ads a, nw
  where a.status = 'approved' and yb_ads_live.place = any (a.places)
    and (yb_ads_live.place <> 'account' or auth.uid() is not null)
    and nw.t::date between a.start_date and a.end_date
    and (a.start_time is null or nw.t::time between a.start_time and a.end_time)
$$;

create or replace function public.yb_ad_can_write(path text, adding boolean)
returns boolean
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare parts text[] := string_to_array(coalesce(path, ''), '/');
begin
  if auth.uid() is null or cardinality(parts) <> 2 or parts[2] = '' or char_length(path) > 200 then return false; end if;
  if not adding and public.is_admin() then return true; end if;
  if parts[1] <> auth.uid()::text or not public.yb_is_adult(auth.uid()) then return false; end if;
  -- the picture or video of a paid or approved ad stays
  if not adding and exists (select 1 from public.yb_ads a where path in (a.image, a.video) and a.status in ('paid', 'approved')) then return false; end if;
  if adding and (select count(*) from storage.objects o where o.bucket_id = 'yanabee-ads'
                  and left(o.name, char_length(parts[1] || '/')) = parts[1] || '/') >= 20 then
    return false;
  end if;
  return true;
end $$;

create or replace function public.yb_ad_can_read(path text)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public.is_admin()
      or (auth.uid() is not null and split_part(coalesce(path, ''), '/', 1) = auth.uid()::text)
      or exists (select 1 from public.yb_ads a where path in (a.image, a.video) and a.status = 'approved'
                   and a.end_date >= (now() at time zone public.yb_ads_tz())::date)
$$;

revoke all on function public.yb_ad_file_ok(text, text), public.yb_ads_config_set(jsonb), public.yb_ad_json(public.yb_ads, boolean),
  public.yb_ad_submit(jsonb), public.yb_ad_cancel(uuid), public.yb_ads_live(text), public.yb_ad_can_write(text, boolean),
  public.yb_ad_can_read(text) from public, anon, authenticated;
grant execute on function public.yb_ads_live(text), public.yb_ad_can_read(text) to anon, authenticated;
grant execute on function public.yb_ads_config_set(jsonb), public.yb_ad_submit(jsonb), public.yb_ad_cancel(uuid),
  public.yb_ad_can_write(text, boolean) to authenticated;

comment on table public.yb_ads is 'Paid ad spots (home page, tournament page, inside the accounts, the side spot); a picture and/or a short video; approved by the admin only after the payment is recorded.';
