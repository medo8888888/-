-- Yanabee 0028: paid advertisement spots.
--
-- Places: the home page ('home'), the tournament page ('tournament') and inside the accounts ('account').
-- The admin sets a price per place: one for a whole day and one per hour (for an ad that shows only in a time
-- window each day), the currency word, and how to pay (a note shown to the advertiser).
-- A grown-up account (leader, parent, officer) asks for an ad: the business name, a title, a short text, an
-- optional https link and picture, the places, the first and last day (90 days at most), all day or one time
-- window a day (from - to), and whether a visitor sees it every time or once a day. The price is worked out by
-- the server and kept with the ad. The admin can also enter an ad for a business that has no account.
-- Steps: pending (waiting for payment) -> paid (the admin recorded the payment) -> approved (shows in its days
-- and hours) or rejected (with the reason); an approved ad can be stopped. The admin CANNOT approve an ad whose
-- payment is not recorded. Every ad is labelled as an ad on the page.
-- The pictures sit in the private bucket 'yanabee-ads' (<owner>/<file>); visitors can read only the picture of
-- an approved ad that is not over.
--
-- Idempotent; ASCII only.

insert into public.yb_settings (key, value) values
  ('ads_prices', '{"home": {"day": 0, "hour": 0}, "tournament": {"day": 0, "hour": 0}, "account": {"day": 0, "hour": 0}}'::jsonb),
  ('ads_currency', '""'::jsonb),
  ('ads_pay_note', '""'::jsonb),
  ('ads_tz', '"Asia/Riyadh"'::jsonb)
on conflict (key) do nothing;

create table if not exists public.yb_ads (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid references public.profiles (id) on delete set null,
  advertiser  text not null,
  contact     text,
  title       text not null,
  body        text,
  link        text,
  image       text,
  places      text[] not null,
  start_date  date not null,
  end_date    date not null,
  start_time  time,
  end_time    time,
  repeat_mode text not null default 'always',
  price       numeric(12, 2) not null default 0,
  currency    text,
  status      text not null default 'pending',
  paid_ref    text,
  paid_at     timestamptz,
  paid_by     uuid,
  review_note text,
  approved_at timestamptz,
  approved_by uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint yb_ads_adv_chk     check (char_length(btrim(advertiser)) between 2 and 80),
  constraint yb_ads_contact_chk check (contact is null or char_length(contact) <= 80),
  constraint yb_ads_title_chk   check (char_length(btrim(title)) between 2 and 80),
  constraint yb_ads_body_chk    check (body is null or char_length(body) <= 240),
  constraint yb_ads_link_chk    check (link is null or char_length(link) <= 300),
  constraint yb_ads_image_chk   check (image is null or char_length(image) <= 200),
  constraint yb_ads_places_chk  check (cardinality(places) between 1 and 3 and places <@ array['home', 'tournament', 'account']),
  constraint yb_ads_dates_chk   check (end_date >= start_date and end_date - start_date <= 89),
  constraint yb_ads_time_chk    check ((start_time is null and end_time is null) or (start_time is not null and end_time is not null and end_time > start_time)),
  constraint yb_ads_repeat_chk  check (repeat_mode in ('always', 'once')),
  constraint yb_ads_price_chk   check (price >= 0),
  constraint yb_ads_status_chk  check (status in ('pending', 'paid', 'approved', 'rejected', 'stopped', 'cancelled')),
  constraint yb_ads_ref_chk     check (paid_ref is null or char_length(paid_ref) <= 80),
  constraint yb_ads_note_chk    check (review_note is null or char_length(review_note) <= 300)
);
create index if not exists yb_ads_status_idx on public.yb_ads (status, start_date, end_date);
alter table public.yb_ads enable row level security;
alter table public.yb_ads force row level security;
revoke all on public.yb_ads from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('yanabee-ads', 'yanabee-ads', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- ---------------------------------------------------------------- settings
create or replace function public.yb_ads_setting(k text)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$ select s.value from public.yb_settings s where s.key = k $$;

create or replace function public.yb_ads_tz()
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$ select coalesce(public.yb_ads_setting('ads_tz') #>> '{}', 'Asia/Riyadh') $$;

-- the price of an ad: for each place, a whole day, or (with a time window) hours x the hour price but never more
-- than a whole day; times the number of days
create or replace function public.yb_ad_price(places text[], d1 date, d2 date, t1 time, t2 time)
returns numeric
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  pr   jsonb := coalesce(public.yb_ads_setting('ads_prices'), '{}'::jsonb);
  pl   text;
  day  numeric;
  hr   numeric;
  hrs  numeric;
  one  numeric := 0;
begin
  if t1 is not null and t2 is not null then hrs := ceil(extract(epoch from (t2 - t1)) / 3600.0); end if;
  foreach pl in array coalesce(places, '{}') loop
    day := coalesce((pr -> pl ->> 'day')::numeric, 0);
    hr  := coalesce((pr -> pl ->> 'hour')::numeric, 0);
    one := one + case when hrs is null then day when day > 0 then least(day, hrs * hr) else hrs * hr end;
  end loop;
  return round(one * ((d2 - d1) + 1), 2);
end $$;

-- what an advertiser needs to know: the prices, the currency, how to pay
create or replace function public.yb_ads_config()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return jsonb_build_object('prices', coalesce(public.yb_ads_setting('ads_prices'), '{}'::jsonb),
                            'currency', coalesce(public.yb_ads_setting('ads_currency') #>> '{}', ''),
                            'pay_note', coalesce(public.yb_ads_setting('ads_pay_note') #>> '{}', ''),
                            'tz', public.yb_ads_tz());
end $$;

-- the admin sets the prices, the currency and how to pay: {prices: {home: {day, hour}, ...}, currency, pay_note}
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
  foreach pl in array array['home', 'tournament', 'account'] loop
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

-- ---------------------------------------------------------------- one ad as the page sees it
create or replace function public.yb_ad_json(a public.yb_ads, full_view boolean)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('id', a.id, 'advertiser', a.advertiser, 'title', a.title, 'body', a.body, 'link', a.link, 'image', a.image,
           'places', to_jsonb(a.places), 'start_date', a.start_date, 'end_date', a.end_date,
           'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI'),
           'repeat_mode', a.repeat_mode, 'price', a.price, 'currency', a.currency, 'status', a.status,
           'paid_at', a.paid_at, 'review_note', a.review_note, 'approved_at', a.approved_at, 'created_at', a.created_at,
           'mine', a.owner = auth.uid())
         || case when full_view then jsonb_build_object('contact', a.contact, 'paid_ref', a.paid_ref,
                   'owner_name', (select p.full_name from public.profiles p where p.id = a.owner)) else '{}'::jsonb end
$$;

-- ---------------------------------------------------------------- asking for an ad
-- {advertiser, contact (admin only), title, body, link, image, places[], start_date, end_date, start_time, end_time, repeat_mode}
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
     or cardinality(pls) not between 1 and 3 or not (pls <@ array['home', 'tournament', 'account']) then
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if d1 is null or d2 is null or d2 < d1 or d2 - d1 > 89 or d1 < today or d1 > today + 365 then
    return jsonb_build_object('ok', false, 'error', 'bad_date');
  end if;
  if (t1 is null) <> (t2 is null) or (t1 is not null and t2 <= t1) then return jsonb_build_object('ok', false, 'error', 'bad_time'); end if;
  if lk is not null and not public.yb_link_url_ok('website', lk) then return jsonb_build_object('ok', false, 'error', 'bad_link'); end if;
  if img is not null and (split_part(img, '/', 1) <> auth.uid()::text or cardinality(string_to_array(img, '/')) <> 2
      or not exists (select 1 from storage.objects o where o.bucket_id = 'yanabee-ads' and o.name = img)) then
    return jsonb_build_object('ok', false, 'error', 'bad_photo');
  end if;
  if not adm and (select count(*) from public.yb_ads x where x.owner = auth.uid() and x.status in ('pending', 'paid')) >= 5 then
    return jsonb_build_object('ok', false, 'error', 'too_many_requests');
  end if;
  insert into public.yb_ads (owner, advertiser, contact, title, body, link, image, places, start_date, end_date, start_time, end_time,
                             repeat_mode, price, currency, status)
  values (auth.uid(), adv, case when adm then ct end, ttl, bd, lk, img, pls, d1, d2, t1, t2, rp,
          public.yb_ad_price(pls, d1, d2, t1, t2), coalesce(public.yb_ads_setting('ads_currency') #>> '{}', ''), 'pending')
  returning * into row;
  if not adm then
    perform public.yb_notify(array(select q.id from public.profiles q where q.role = 'admin'), 'ad_new',
      jsonb_build_object('ad_id', row.id, 'advertiser', row.advertiser, 'price', row.price, 'currency', row.currency));
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'ad_submit', jsonb_build_object('ad_id', row.id, 'price', row.price));
  return jsonb_build_object('ok', true, 'ad', public.yb_ad_json(row, adm), 'pay_note', coalesce(public.yb_ads_setting('ads_pay_note') #>> '{}', ''));
end $$;

-- the asker's own ads
create or replace function public.yb_ads_mine()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public.yb_ad_json(a, false) order by a.created_at desc) from public.yb_ads a where a.owner = auth.uid()), '[]'::jsonb);
end $$;

-- the asker takes back an ad that is not paid yet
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
  return jsonb_build_object('ok', true, 'image', a.image);
end $$;

-- ---------------------------------------------------------------- the admin
create or replace function public.yb_ads_admin()
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public.yb_ad_json(a, true) order by a.created_at desc) from public.yb_ads a), '[]'::jsonb);
end $$;

-- record the payment (or take it back while the ad is not approved yet)
create or replace function public.yb_ad_paid(id uuid, paid boolean, ref text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  a  public.yb_ads%rowtype;
  rf text := nullif(btrim(coalesce(yb_ad_paid.ref, '')), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into a from public.yb_ads x where x.id = yb_ad_paid.id for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if char_length(coalesce(rf, '')) > 80 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if coalesce(yb_ad_paid.paid, false) then
    if a.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    update public.yb_ads x set status = 'paid', paid_ref = rf, paid_at = now(), paid_by = auth.uid(), updated_at = now() where x.id = a.id;
    if a.owner is not null and a.owner <> auth.uid() then
      perform public.yb_notify(array[a.owner], 'ad_paid', jsonb_build_object('ad_id', a.id, 'title', a.title));
    end if;
  else
    if a.status <> 'paid' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    update public.yb_ads x set status = 'pending', paid_ref = null, paid_at = null, paid_by = null, updated_at = now() where x.id = a.id;
  end if;
  insert into public.audit_log (user_id, action, detail)
  values (auth.uid(), case when yb_ad_paid.paid then 'ad_paid' else 'ad_unpaid' end, jsonb_build_object('ad_id', a.id, 'ref', rf, 'price', a.price));
  return jsonb_build_object('ok', true);
end $$;

-- approve (only once paid), reject (with the reason) or stop
create or replace function public.yb_ad_review(id uuid, action text, note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  a  public.yb_ads%rowtype;
  nt text := nullif(btrim(coalesce(yb_ad_review.note, '')), '');
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'permission_denied' using errcode = '42501'; end if;
  select * into a from public.yb_ads x where x.id = yb_ad_review.id for update;
  if a.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if char_length(coalesce(nt, '')) > 300 then return jsonb_build_object('ok', false, 'error', 'invalid_data'); end if;
  if yb_ad_review.action = 'approve' then
    if a.status = 'pending' then return jsonb_build_object('ok', false, 'error', 'not_paid'); end if;
    if a.status <> 'paid' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    update public.yb_ads x set status = 'approved', review_note = null, approved_at = now(), approved_by = auth.uid(), updated_at = now() where x.id = a.id;
  elsif yb_ad_review.action = 'reject' then
    if a.status not in ('pending', 'paid') then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    if nt is null or char_length(nt) < 3 then return jsonb_build_object('ok', false, 'error', 'reason_required'); end if;
    update public.yb_ads x set status = 'rejected', review_note = nt, updated_at = now() where x.id = a.id;
  elsif yb_ad_review.action = 'stop' then
    if a.status <> 'approved' then return jsonb_build_object('ok', false, 'error', 'wrong_status'); end if;
    update public.yb_ads x set status = 'stopped', review_note = nt, updated_at = now() where x.id = a.id;
  else
    return jsonb_build_object('ok', false, 'error', 'invalid_data');
  end if;
  if a.owner is not null and a.owner <> auth.uid() then
    perform public.yb_notify(array[a.owner], 'ad_' || case yb_ad_review.action when 'approve' then 'approved' when 'reject' then 'rejected' else 'stopped' end,
      jsonb_build_object('ad_id', a.id, 'title', a.title, 'note', nt));
  end if;
  insert into public.audit_log (user_id, action, detail) values (auth.uid(), 'ad_' || yb_ad_review.action, jsonb_build_object('ad_id', a.id, 'note', nt));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- what shows now
-- the approved ads of a place for today and this hour (the competition's time zone), in a shuffled order;
-- the 'account' place only for signed-in people
create or replace function public.yb_ads_live(place text)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  with nw as (select (now() at time zone public.yb_ads_tz()) as t)
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'advertiser', a.advertiser, 'title', a.title, 'body', a.body, 'link', a.link,
                                               'image', a.image, 'repeat_mode', a.repeat_mode) order by random()), '[]'::jsonb)
  from public.yb_ads a, nw
  where a.status = 'approved' and yb_ads_live.place = any (a.places)
    and (yb_ads_live.place <> 'account' or auth.uid() is not null)
    and nw.t::date between a.start_date and a.end_date
    and (a.start_time is null or nw.t::time between a.start_time and a.end_time)
$$;

-- ---------------------------------------------------------------- pictures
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
  -- the picture of a paid or approved ad stays
  if not adding and exists (select 1 from public.yb_ads a where a.image = path and a.status in ('paid', 'approved')) then return false; end if;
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
      or exists (select 1 from public.yb_ads a where a.image = path and a.status = 'approved'
                   and a.end_date >= (now() at time zone public.yb_ads_tz())::date)
$$;

drop policy if exists yb_ad_obj_insert on storage.objects;
create policy yb_ad_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'yanabee-ads' and (select public.yb_ad_can_write(name, true)));
drop policy if exists yb_ad_obj_select on storage.objects;
create policy yb_ad_obj_select on storage.objects for select to anon, authenticated
  using (bucket_id = 'yanabee-ads' and (select public.yb_ad_can_read(name)));
drop policy if exists yb_ad_obj_delete on storage.objects;
create policy yb_ad_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'yanabee-ads' and (select public.yb_ad_can_write(name, false)));

-- ---------------------------------------------------------------- grants
revoke all on function public.yb_ads_setting(text), public.yb_ads_tz(), public.yb_ad_price(text[], date, date, time, time),
  public.yb_ads_config(), public.yb_ads_config_set(jsonb), public.yb_ad_json(public.yb_ads, boolean), public.yb_ad_submit(jsonb),
  public.yb_ads_mine(), public.yb_ad_cancel(uuid), public.yb_ads_admin(), public.yb_ad_paid(uuid, boolean, text),
  public.yb_ad_review(uuid, text, text), public.yb_ads_live(text), public.yb_ad_can_write(text, boolean), public.yb_ad_can_read(text)
  from public, anon, authenticated;
grant execute on function public.yb_ads_live(text), public.yb_ad_can_read(text) to anon, authenticated;
grant execute on function public.yb_ads_config(), public.yb_ads_config_set(jsonb), public.yb_ad_submit(jsonb), public.yb_ads_mine(),
  public.yb_ad_cancel(uuid), public.yb_ads_admin(), public.yb_ad_paid(uuid, boolean, text), public.yb_ad_review(uuid, text, text),
  public.yb_ad_can_write(text, boolean) to authenticated;

comment on table public.yb_ads is 'Paid ad spots (home page, tournament page, inside the accounts); approved by the admin only after the payment is recorded.';
