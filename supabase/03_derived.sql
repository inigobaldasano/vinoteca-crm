-- =====================================================================
-- Vinoteca El Sarmiento · CRM · 03_derived.sql
-- Views. Everything here is COMPUTED from the data, never typed in.
-- =====================================================================

-- The "as of" date every derived number is measured against.
create or replace function crm_as_of() returns date
language sql stable as $$ select value::date from crm_settings where key = 'as_of_date' $$;

-- Every identifier a live person is known by, collected from the source
-- rows linked to them. A merged (dead) contact's identifiers resolve to
-- its survivor through merged_into.
create or replace view contact_identifier as
select coalesce(c.merged_into, c.contact_id) as contact_id, x.kind, x.value,
       l.source_name, l.source_row_id
from contact_source_link l
join contact c        on c.contact_id = l.contact_id
join stg_source_row s on s.source_name = l.source_name and s.source_row_id = l.source_row_id
cross join lateral (values
  ('email', s.email_norm),
  ('phone', s.phone_norm),
  ('card',  s.loyalty_card),
  ('name_postcode', case when s.name_norm is not null and s.postcode is not null
                         then s.name_norm || ' · ' || s.postcode end)
) as x(kind, value)
where x.value is not null;

-- Current consent per live contact and channel.
-- Rule: the latest EXPLICIT event wins. An unticked box at checkout is not
-- a revocation; only an unsubscribe is. "Confirmed" means a double opt-in
-- was completed after the last revocation.
create or replace view contact_consent as
select c.contact_id,
       e.granted     as email_granted,
       e.captured_at as email_captured_at,
       e.source_name as email_source,
       coalesce(ec.any_confirmed, false) as email_confirmed,
       ef.first_grant_at as email_first_granted_at,
       s.granted     as sms_granted,
       s.captured_at as sms_captured_at
from contact c
left join lateral (
  select granted, captured_at, source_name from consent_event ce
  where ce.contact_id = c.contact_id and ce.channel = 'email'
  order by captured_at desc, consent_event_id desc limit 1) e on true
left join lateral (
  select max(captured_at) as last_revoke from consent_event ce
  where ce.contact_id = c.contact_id and ce.channel = 'email' and not ce.granted) r on true
left join lateral (
  select bool_or(confirmed) as any_confirmed from consent_event ce
  where ce.contact_id = c.contact_id and ce.channel = 'email' and ce.granted
    and (r.last_revoke is null or ce.captured_at > r.last_revoke)) ec on true
left join lateral (
  select min(captured_at) as first_grant_at from consent_event ce
  where ce.contact_id = c.contact_id and ce.channel = 'email' and ce.granted
    and (r.last_revoke is null or ce.captured_at > r.last_revoke)) ef on true
left join lateral (
  select granted, captured_at from consent_event ce
  where ce.contact_id = c.contact_id and ce.channel = 'sms'
  order by captured_at desc, consent_event_id desc limit 1) s on true
where c.merged_into is null;

-- Derived attributes per live contact: recency, frequency, value, taste.
create or replace view contact_metrics as
with p as (
  select contact_id,
         count(*)                                   as purchase_count,
         min(occurred_at)                           as first_purchase_at,
         max(occurred_at)                           as last_purchase_at,
         sum(amount_eur)                            as total_spend_eur,
         sum(bottles)                               as bottles,
         count(*) filter (where channel = 'web')    as web_orders,
         count(*) filter (where channel = 'store')  as store_purchases
  from interaction where type in ('online_order', 'store_purchase')
  group by contact_id
), t as (
  select contact_id, count(*) as tastings_signed,
         count(*) filter (where attended) as tastings_attended
  from interaction where type = 'tasting' group by contact_id
), li as (
  select contact_id, max(occurred_at) as last_interaction_at from interaction group by contact_id
), st as (
  -- preferred style = the style they have spent most on
  select distinct on (contact_id) contact_id, wine_style
  from (select contact_id, wine_style, sum(amount_eur) as spend
        from interaction
        where type in ('online_order', 'store_purchase') and wine_style is not null
        group by contact_id, wine_style) x
  order by contact_id, spend desc, wine_style
)
select c.contact_id,
       coalesce(p.purchase_count, 0)                         as purchase_count,
       p.first_purchase_at, p.last_purchase_at,
       coalesce(p.total_spend_eur, 0)                        as total_spend_eur,
       round(p.total_spend_eur / nullif(p.bottles, 0), 2)   as avg_bottle_price_eur,
       case when p.bottles is null then null
            when p.total_spend_eur / nullif(p.bottles, 0) < 15 then 'everyday'
            when p.total_spend_eur / nullif(p.bottles, 0) < 30 then 'mid'
            else 'premium' end                               as price_band,
       st.wine_style                                         as preferred_style,
       coalesce(t.tastings_signed, 0)                        as tastings_signed,
       coalesce(t.tastings_attended, 0)                      as tastings_attended,
       li.last_interaction_at,
       crm_as_of() - p.last_purchase_at::date               as days_since_last_purchase,
       crm_as_of() - p.first_purchase_at::date              as days_since_first_purchase,
       crm_as_of() - li.last_interaction_at::date           as days_since_last_interaction,
       case when p.purchase_count is null then null
            else ntile(10) over (partition by p.purchase_count is null
                                 order by p.total_spend_eur desc, c.contact_id) end as value_decile,
       case when coalesce(p.web_orders, 0) > 0 and coalesce(p.store_purchases, 0) > 0 then 'web + store'
            when coalesce(p.web_orders, 0) > 0 then 'web only'
            when coalesce(p.store_purchases, 0) > 0 then 'store only'
            else 'never bought' end                          as buying_channels,
       c.founded_by_source                                   as acquired_via,
       case when p.purchase_count is null then 'prospect'
            when p.last_purchase_at::date < crm_as_of() - 365 then 'lapsed'
            when p.purchase_count = 1 then 'customer'
            else 'repeat' end                                as lifecycle_computed
from contact c
left join p  on p.contact_id  = c.contact_id
left join t  on t.contact_id  = c.contact_id
left join li on li.contact_id = c.contact_id
left join st on st.contact_id = c.contact_id
where c.merged_into is null;
