-- =====================================================================
-- Vinoteca El Sarmiento · CRM · 02_normalise.sql
-- Normalisation: read raw rows, produce clean comparable values,
-- write NOTHING back to the source tables.
--
-- Rule for every function: return NULL when the input is unusable.
-- Never guess, never silently correct.
-- =====================================================================

-- Email: trim + lowercase. Must look like name@domain.tld, else NULL.
-- Decision: we do NOT strip Gmail dots or +tags. Doing so is only valid
-- for Gmail and would wrongly merge two people at other providers.
create or replace function norm_email(raw text) returns text
language sql immutable as $$
  select case
    when raw is null then null
    when lower(btrim(raw)) ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then lower(btrim(raw))
    else null
  end
$$;

-- Spanish phone: keep digits, drop a 0034 / 34 prefix, then it must be
-- 9 digits starting with 6, 7 (mobile) or 9 (landline). Stored as +34XXXXXXXXX.
create or replace function norm_phone(raw text) returns text
language plpgsql immutable as $$
declare d text;
begin
  if raw is null then return null; end if;
  d := regexp_replace(raw, '\D', '', 'g');
  if d like '0034%' then d := substr(d, 5);
  elsif length(d) = 11 and d like '34%' then d := substr(d, 3);
  end if;
  if d ~ '^[679][0-9]{8}$' then return '+34' || d; end if;
  return null;
end $$;

-- Name, for comparison only (display keeps the original):
-- trim, collapse spaces, lowercase, strip accents.
-- A "name" containing digits is a phone typed into the wrong box: NULL.
-- We do NOT move it into the phone field - that would be guessing.
create or replace function norm_name(raw text) returns text
language plpgsql immutable as $$
declare n text;
begin
  if raw is null then return null; end if;
  n := lower(regexp_replace(btrim(raw), '\s+', ' ', 'g'));
  if n = '' or n ~ '[0-9]' then return null; end if;
  n := translate(n, 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc');
  return n;
end $$;

-- Postcode: exactly five digits, else NULL.
create or replace function norm_postcode(raw text) returns text
language sql immutable as $$
  select case when btrim(raw) ~ '^[0-9]{5}$' then btrim(raw) else null end
$$;

-- Dates: the three formats that arrive. Anything else (or an impossible
-- date such as 31/02) returns NULL instead of a guess.
create or replace function parse_source_ts(raw text) returns timestamptz
language plpgsql immutable as $$
declare r text := btrim(raw);
begin
  if r is null or r = '' then return null; end if;
  if r ~ '^\d{4}-\d{2}-\d{2}$' then
    return to_timestamp(r, 'YYYY-MM-DD')::timestamp at time zone 'Europe/Madrid';
  elsif r ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then
    return to_timestamp(r, 'YYYY-MM-DD"T"HH24:MI')::timestamp at time zone 'Europe/Madrid';
  elsif r ~ '^\d{2}/\d{2}/\d{4} \d{2}:\d{2}$' then
    return to_timestamp(r, 'DD/MM/YYYY HH24:MI')::timestamp at time zone 'Europe/Madrid';
  elsif r ~ '^\d{2}-\d{2}-\d{4}$' then
    return to_timestamp(r, 'DD-MM-YYYY')::timestamp at time zone 'Europe/Madrid';
  end if;
  return null;
exception when others then
  return null;
end $$;

-- Money: "24,50" or "24.50" -> 24.50. Anything else -> NULL.
create or replace function parse_amount(raw text) returns numeric
language sql immutable as $$
  select case when btrim(raw) ~ '^\d+([.,]\d{1,2})?$'
              then replace(btrim(raw), ',', '.')::numeric else null end
$$;

-- ---------------------------------------------------------------------
-- Staging: one row per source row, with normalised values side by side
-- with the raw ones. Rebuilt from the sources on every run.
-- ---------------------------------------------------------------------
create table if not exists stg_source_row (
  source_name       text not null,
  source_row_id     integer not null,
  source_record_id  text,
  occurred_at       timestamptz,
  email_raw text, email_norm text,
  phone_raw text, phone_norm text,
  name_raw  text, name_norm  text,
  first_name text, last_name text,
  loyalty_card text,
  postcode  text,
  amount_eur numeric, bottles integer, wine_style text, product text,
  attended boolean,
  email_optin text,           -- 'granted' / 'revoked' / null (no explicit event)
  email_optin_confirmed boolean,
  sms_optin text,
  duplicate_of integer,       -- raw_id of the identical earlier row, if any
  unresolvable_reason text,   -- why this row cannot become a person
  primary key (source_name, source_row_id)
);
alter table stg_source_row enable row level security;

create or replace function normalise_sources() returns table(field text, source text, null_count bigint, total bigint)
language plpgsql as $$
begin
  truncate stg_source_row;

  insert into stg_source_row
  select 'online_orders', o.raw_id, btrim(o.order_id), parse_source_ts(o.ordered_at),
         o.email, norm_email(o.email),
         o.phone, norm_phone(o.phone),
         btrim(concat_ws(' ', o.first_name, o.last_name)), norm_name(concat_ws(' ', o.first_name, o.last_name)),
         nullif(btrim(o.first_name), ''), nullif(btrim(o.last_name), ''),
         null, norm_postcode(o.shipping_postcode),
         parse_amount(o.amount_eur), nullif(btrim(o.bottles), '')::integer, lower(nullif(btrim(o.wine_style), '')), o.product,
         null,
         case lower(btrim(o.newsletter_optin)) when 'yes' then 'granted' when 'unsubscribed' then 'revoked' else null end,
         lower(btrim(o.optin_confirmed)) = 'true',
         null, null, null
  from source_online_orders o;

  insert into stg_source_row
  select 'store_tickets', t.raw_id, btrim(t.ticket_id), parse_source_ts(t.sold_at),
         null, null,
         t.phone, norm_phone(t.phone),
         btrim(t.customer_name), norm_name(t.customer_name),
         case when norm_name(t.customer_name) is null then null else split_part(btrim(regexp_replace(t.customer_name, '\s+', ' ', 'g')), ' ', 1) end,
         case when norm_name(t.customer_name) is null then null else nullif(btrim(substr(btrim(regexp_replace(t.customer_name, '\s+', ' ', 'g')), strpos(btrim(regexp_replace(t.customer_name, '\s+', ' ', 'g')), ' '))), '') end,
         nullif(upper(btrim(t.loyalty_card)), ''), norm_postcode(t.postcode),
         parse_amount(t.amount_eur), nullif(btrim(t.bottles), '')::integer, lower(nullif(btrim(t.wine_style), '')), t.product,
         null,
         null, null,
         case upper(btrim(t.sms_optin)) when 'S' then 'granted' else null end,
         null, null
  from source_store_tickets t;

  insert into stg_source_row
  select 'tastings', s.raw_id, btrim(s.signup_id), parse_source_ts(s.tasting_date),
         s.email, norm_email(s.email),
         s.mobile, norm_phone(s.mobile),
         btrim(s.full_name), norm_name(s.full_name),
         case when norm_name(s.full_name) is null then null else split_part(btrim(regexp_replace(s.full_name, '\s+', ' ', 'g')), ' ', 1) end,
         case when norm_name(s.full_name) is null then null else nullif(btrim(substr(btrim(regexp_replace(s.full_name, '\s+', ' ', 'g')), strpos(btrim(regexp_replace(s.full_name, '\s+', ' ', 'g')), ' '))), '') end,
         null, norm_postcode(s.postcode),
         null, null, null, s.tasting_theme,
         lower(btrim(s.attended)) = 'si',
         case lower(btrim(s.consent_email)) when 'si' then 'granted' else null end,
         false,
         null, null, null
  from source_tastings s;

  -- Exact duplicates: same source, every business column identical.
  -- The later copy points at the first one; it never becomes a second interaction.
  update stg_source_row s set duplicate_of = d.first_id
  from (
    select source_name, source_row_id,
           min(source_row_id) over (partition by source_name, md5(row_txt)) as first_id
    from (
      select 'online_orders' as source_name, raw_id as source_row_id,
             concat_ws('|', order_id, ordered_at, email, first_name, last_name, phone, shipping_postcode, product, wine_style, bottles, amount_eur, newsletter_optin, optin_confirmed) as row_txt
      from source_online_orders
      union all
      select 'store_tickets', raw_id,
             concat_ws('|', ticket_id, sold_at, loyalty_card, customer_name, phone, postcode, product, wine_style, bottles, amount_eur, sms_optin)
      from source_store_tickets
      union all
      select 'tastings', raw_id,
             concat_ws('|', signup_id, signed_up_at, tasting_date, tasting_theme, full_name, email, mobile, postcode, attended, consent_email)
      from source_tastings
    ) x
  ) d
  where s.source_name = d.source_name and s.source_row_id = d.source_row_id
    and d.first_id <> d.source_row_id;

  -- Rows that cannot become a person: nothing usable to identify anyone.
  update stg_source_row set unresolvable_reason =
    case
      when coalesce(btrim(email_raw), '') = '' and coalesce(btrim(phone_raw), '') = ''
           and coalesce(btrim(name_raw), '') = '' and loyalty_card is null
        then 'anonymous_sale'
      else 'unusable_identity'
    end
  where email_norm is null and phone_norm is null and loyalty_card is null and name_norm is null
    and duplicate_of is null;

  -- Report: how many values came back NULL per field. Those nulls are findings.
  return query
  select f.field, f.source, f.nulls, f.total from (
    select 'email' as field, source_name as source,
           count(*) filter (where coalesce(btrim(email_raw), '') <> '' and email_norm is null) as nulls,
           count(*) filter (where coalesce(btrim(email_raw), '') <> '') as total
    from stg_source_row where source_name <> 'store_tickets' group by source_name
    union all
    select 'phone', source_name,
           count(*) filter (where coalesce(btrim(phone_raw), '') <> '' and phone_norm is null),
           count(*) filter (where coalesce(btrim(phone_raw), '') <> '')
    from stg_source_row group by source_name
    union all
    select 'name', source_name,
           count(*) filter (where coalesce(btrim(name_raw), '') <> '' and name_norm is null),
           count(*) filter (where coalesce(btrim(name_raw), '') <> '')
    from stg_source_row group by source_name
    union all
    select 'date', source_name, count(*) filter (where occurred_at is null), count(*)
    from stg_source_row group by source_name
  ) f order by f.field, f.source;
end $$;
