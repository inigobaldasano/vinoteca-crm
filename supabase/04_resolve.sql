-- =====================================================================
-- Vinoteca El Sarmiento · CRM · 04_resolve.sql
-- Identity resolution. Five passes, strongest signal first.
--
--   Pass 1  Same normalised email                      -> high, link automatically
--   Pass 2  No email: same loyalty card or same phone  -> high, link automatically
--   Pass 3  Two people share a phone, different emails -> medium, MERGE and FLAG
--   Pass 4  Same name + same postcode, nothing else    -> low, REVIEW QUEUE, no merge
--   Pass 5  Nothing matched                            -> becomes its own contact
--   (Pass 0 = an exact duplicate row, linked to wherever its original went)
--
-- Guarantees:
--   * A source row resolved earlier is never reconsidered.
--   * Every resolution writes a contact_source_link row (no link, no merge).
--   * Idempotent: run it twice, the second run changes nothing.
--
-- Usage:   select * from run_resolution();
-- =====================================================================

-- Rows still waiting to be resolved, minus anything already linked.
create or replace function _todo_refresh() returns void
language plpgsql as $$
begin
  delete from _todo t using contact_source_link l
  where l.source_name = t.source_name and l.source_row_id = t.source_row_id;
end $$;

-- Pass 1 linking: rows whose email already belongs to a live contact.
create or replace function _link_by_email() returns bigint
language plpgsql as $$
declare n bigint;
begin
  insert into contact_source_link (contact_id, source_name, source_row_id, pass, match_method, match_score, matched_on)
  select distinct on (t.source_name, t.source_row_id)
         ci.contact_id, t.source_name, t.source_row_id, 1, 'email_exact', 1.00, t.email_norm
  from _todo t
  join contact_identifier ci on ci.kind = 'email' and ci.value = t.email_norm
  order by t.source_name, t.source_row_id, ci.contact_id;
  get diagnostics n = row_count;
  perform _todo_refresh();
  return n;
end $$;

-- Pass 2 linking (rows with no email): loyalty card first, then phone.
-- Phone only links when exactly ONE live contact holds it; if two do,
-- that is a pass 3 situation and the row waits.
create or replace function _link_by_card_or_phone() returns bigint
language plpgsql as $$
declare n1 bigint; n2 bigint; total bigint := 0;
begin
  loop
    insert into contact_source_link (contact_id, source_name, source_row_id, pass, match_method, match_score, matched_on)
    select distinct on (t.source_name, t.source_row_id)
           ci.contact_id, t.source_name, t.source_row_id, 2, 'loyalty_card_exact', 1.00, t.loyalty_card
    from _todo t
    join contact_identifier ci on ci.kind = 'card' and ci.value = t.loyalty_card
    where t.email_norm is null
    order by t.source_name, t.source_row_id, ci.contact_id;
    get diagnostics n1 = row_count;
    perform _todo_refresh();

    insert into contact_source_link (contact_id, source_name, source_row_id, pass, match_method, match_score, matched_on)
    select p.contact_id, t.source_name, t.source_row_id, 2, 'phone_exact', 0.95, t.phone_norm
    from _todo t
    join (select value, min(contact_id) as contact_id
          from contact_identifier where kind = 'phone'
          group by value having count(distinct contact_id) = 1) p
      on p.value = t.phone_norm
    where t.email_norm is null;
    get diagnostics n2 = row_count;
    perform _todo_refresh();

    total := total + n1 + n2;
    exit when n1 + n2 = 0;
  end loop;
  return total;
end $$;

-- Pass 5 minting: the earliest row of each new key becomes a new person.
-- key_kind: 'email' | 'card' | 'phone' | 'row'
create or replace function _mint(key_kind text) returns bigint
language plpgsql as $$
declare n bigint;
begin
  with founders as (
    select distinct on (k) t.source_name, t.source_row_id, t.email_norm, k
    from (select t.*,
                 case key_kind when 'email' then t.email_norm
                               when 'card'  then t.loyalty_card
                               when 'phone' then t.phone_norm
                               else t.source_name || ':' || t.source_row_id end as k
          from _todo t
          where case key_kind when 'email' then t.email_norm is not null
                              when 'card'  then t.email_norm is null and t.loyalty_card is not null
                              when 'phone' then t.email_norm is null and t.phone_norm is not null
                              else true end) t
    order by k, t.occurred_at nulls last, t.source_name, t.source_row_id
  ), new_contacts as (
    insert into contact (founded_by_source, founded_by_row, email_norm)
    select source_name, source_row_id, email_norm from founders
    returning contact_id, founded_by_source, founded_by_row
  )
  insert into contact_source_link (contact_id, source_name, source_row_id, pass, match_method, match_score, matched_on)
  select nc.contact_id, nc.founded_by_source, nc.founded_by_row, 5, 'new_contact', null,
         'first row with this ' || key_kind
  from new_contacts nc;
  get diagnostics n = row_count;
  perform _todo_refresh();
  return n;
end $$;

-- Pass 3: live contacts that share a phone are the same person.
-- The oldest contact survives; the others are kept, pointing at it.
create or replace function _merge_shared_phones() returns bigint
language plpgsql as $$
declare r record; n bigint := 0; m bigint; survivor bigint;
begin
  for r in
    select value, array_agg(distinct contact_id order by contact_id) as ids
    from contact_identifier where kind = 'phone'
    group by value having count(distinct contact_id) > 1
    order by value
  loop
    survivor := r.ids[1];
    -- the ids may already have been merged by an earlier phone in this loop
    select coalesce(merged_into, contact_id) into survivor from contact where contact_id = survivor;

    update contact set merged_into = survivor, merged_at = now(),
                       merge_reason = 'pass 3 · shared phone ' || r.value
    where contact_id = any(r.ids) and contact_id <> survivor and merged_into is null;
    get diagnostics m = row_count;
    n := n + m;

    -- path compression: anything that pointed at a now-dead contact points at the survivor
    update contact set merged_into = survivor
    where merged_into in (select contact_id from contact where merged_into = survivor) ;

    insert into identity_review (contact_a, contact_b, reason, evidence, status)
    select survivor, id, 'pass3_shared_phone_auto_merged', 'phone ' || r.value, 'merged'
    from unnest(r.ids) as id where id <> survivor
    on conflict do nothing;
  end loop;
  return n;
end $$;

create or replace function run_resolution()
returns table(step text, rows_affected bigint)
language plpgsql as $$
declare n bigint;
begin
  perform normalise_sources();

  drop table if exists _todo;
  create temp table _todo as
    select s.* from stg_source_row s
    where s.duplicate_of is null and s.unresolvable_reason is null
      and not exists (select 1 from contact_source_link l
                      where l.source_name = s.source_name and l.source_row_id = s.source_row_id);
  step := '0 · rows to resolve this run'; rows_affected := (select count(*) from _todo); return next;

  -- PASS 1 · email
  n := _link_by_email();
  n := n + _mint('email');
  n := n + _link_by_email();
  step := '1 · email exact (incl. new contacts minted by email)'; rows_affected := n; return next;

  -- shared mailbox check: one email, two different first names -> flag for review
  insert into identity_review (contact_a, contact_b, reason, evidence)
  select ci.contact_id, null, 'shared_email_different_first_names',
         ci.value || ' used by: ' || string_agg(distinct split_part(s.name_norm, ' ', 1), ' / ')
  from contact_identifier ci
  join stg_source_row s on s.source_name = ci.source_name and s.source_row_id = ci.source_row_id
  where ci.kind = 'email' and s.name_norm is not null
  group by ci.contact_id, ci.value
  having count(distinct split_part(s.name_norm, ' ', 1)) > 1
  on conflict do nothing;

  -- PASS 2 · loyalty card / phone (rows with no email)
  n := _link_by_card_or_phone();
  n := n + _mint('card');
  n := n + _link_by_card_or_phone();
  step := '2 · loyalty card or phone, no email (incl. new contacts)'; rows_affected := n; return next;

  -- PASS 3 · shared phone across contacts -> merge and flag
  n := _merge_shared_phones();
  step := '3 · contacts merged on shared phone (flagged)'; rows_affected := n; return next;

  n := _link_by_card_or_phone();
  n := n + _mint('phone');
  n := n + _link_by_card_or_phone();
  step := '2b · phone-only rows after merges (incl. new contacts)'; rows_affected := n; return next;

  -- PASS 5 · whatever is left (a name and nothing else) becomes its own contact
  n := _mint('row');
  step := '5 · nothing matched, own contact'; rows_affected := n; return next;

  -- PASS 0 · exact duplicates follow their original
  insert into contact_source_link (contact_id, source_name, source_row_id, pass, match_method, match_score, matched_on)
  select l.contact_id, s.source_name, s.source_row_id, 0, 'exact_duplicate', 1.00, 'duplicate of row ' || s.duplicate_of
  from stg_source_row s
  join contact_source_link l on l.source_name = s.source_name and l.source_row_id = s.duplicate_of
  where s.duplicate_of is not null
  on conflict (source_name, source_row_id) do nothing;
  get diagnostics n = row_count;
  step := '0 · exact duplicate rows'; rows_affected := n; return next;

  -- GOLDEN RECORD · best current value of each attribute, most recent first.
  update contact c set
    email_norm   = g.email_norm,
    phone_norm   = g.phone_norm,
    loyalty_card = g.loyalty_card,
    first_name   = g.first_name,
    last_name    = g.last_name,
    name_norm    = g.name_norm,
    postcode     = g.postcode
  from (
    select coalesce(c2.merged_into, c2.contact_id) as contact_id,
      (array_agg(s.email_norm   order by s.occurred_at desc nulls last) filter (where s.email_norm   is not null))[1] as email_norm,
      (array_agg(s.phone_norm   order by s.occurred_at desc nulls last) filter (where s.phone_norm   is not null))[1] as phone_norm,
      (array_agg(s.loyalty_card order by s.occurred_at desc nulls last) filter (where s.loyalty_card is not null))[1] as loyalty_card,
      (array_agg(s.first_name   order by s.occurred_at desc nulls last) filter (where s.name_norm    is not null))[1] as first_name,
      (array_agg(s.last_name    order by s.occurred_at desc nulls last) filter (where s.name_norm    is not null))[1] as last_name,
      (array_agg(s.name_norm    order by s.occurred_at desc nulls last) filter (where s.name_norm    is not null))[1] as name_norm,
      (array_agg(s.postcode     order by s.occurred_at desc nulls last) filter (where s.postcode     is not null))[1] as postcode
    from contact_source_link l
    join contact c2       on c2.contact_id = l.contact_id
    join stg_source_row s on s.source_name = l.source_name and s.source_row_id = l.source_row_id
    group by 1
  ) g
  where c.contact_id = g.contact_id and c.merged_into is null;

  -- PASS 4 · same name + same postcode, no identifier in common -> review queue, NO merge
  insert into identity_review (contact_a, contact_b, reason, evidence)
  select distinct a.contact_id, b.contact_id, 'pass4_same_name_same_postcode', a.value
  from contact_identifier a
  join contact_identifier b on b.kind = 'name_postcode' and b.value = a.value and b.contact_id > a.contact_id
  where a.kind = 'name_postcode'
  on conflict do nothing;
  get diagnostics n = row_count;
  step := '4 · pairs queued for human review (not merged)'; rows_affected := n; return next;

  -- INTERACTIONS · one per source record, attached to the surviving contact.
  insert into interaction (contact_id, occurred_at, type, channel, amount_eur, bottles, wine_style, product, attended, source_name, source_record_id)
  select coalesce(c.merged_into, c.contact_id), s.occurred_at,
         case s.source_name when 'online_orders' then 'online_order' when 'store_tickets' then 'store_purchase' else 'tasting' end,
         case s.source_name when 'online_orders' then 'web' when 'store_tickets' then 'store' else 'event' end,
         s.amount_eur, s.bottles, s.wine_style, s.product, s.attended, s.source_name, s.source_record_id
  from contact_source_link l
  join contact c        on c.contact_id = l.contact_id
  join stg_source_row s on s.source_name = l.source_name and s.source_row_id = l.source_row_id
  where s.duplicate_of is null and s.occurred_at is not null
  on conflict (source_name, source_record_id)
    do update set contact_id = excluded.contact_id
    where interaction.contact_id is distinct from excluded.contact_id;

  -- CONSENT EVENTS · only explicit events. Email from web + tastings, SMS from the till.
  insert into consent_event (contact_id, channel, granted, confirmed, captured_at, source_name, source_row_id)
  select coalesce(c.merged_into, c.contact_id), x.channel, x.granted, x.confirmed, s.occurred_at, s.source_name, s.source_row_id
  from contact_source_link l
  join contact c        on c.contact_id = l.contact_id
  join stg_source_row s on s.source_name = l.source_name and s.source_row_id = l.source_row_id
  cross join lateral (values
    ('email', s.email_optin = 'granted', coalesce(s.email_optin_confirmed, false), s.email_optin is not null),
    ('sms',   s.sms_optin   = 'granted', false,                                    s.sms_optin   is not null)
  ) as x(channel, granted, confirmed, present)
  where x.present and s.duplicate_of is null and s.occurred_at is not null
  on conflict (source_name, source_row_id, channel)
    do update set contact_id = excluded.contact_id
    where consent_event.contact_id is distinct from excluded.contact_id;

  -- LIFECYCLE · derived, refreshed on every run, never typed by hand.
  update contact c set lifecycle_stage = m.lifecycle_computed
  from contact_metrics m
  where m.contact_id = c.contact_id and c.lifecycle_stage is distinct from m.lifecycle_computed;

  step := 'live contacts after this run';
  rows_affected := (select count(*) from contact where merged_into is null); return next;
end $$;

-- Start again from zero (debugging only): wipes everything the CRM derived,
-- keeps the raw sources and the saved segments.
create or replace function reset_crm() returns void
language plpgsql as $$
begin
  truncate interaction, consent_event, identity_review, contact_source_link restart identity;
  delete from contact;
  alter table contact alter column contact_id restart with 1;
end $$;
