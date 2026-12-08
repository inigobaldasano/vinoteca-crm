-- =====================================================================
-- Vinoteca El Sarmiento · CRM · 05_segments.sql
-- A segment is a RULE that returns a live list. Saving a segment saves
-- the criteria (JSON), never the rows.
-- =====================================================================

-- criteria keys (all optional except channel, which defaults to email):
--   channel                    'email' | 'sms'
--   lifecycle                  ["prospect","customer","repeat","lapsed"]
--   purchased_within_months    int   last purchase in the last N months
--   no_interaction_for_months  int   nothing at all for N months (or never)
--   min_total_spend            number
--   top_decile                 true  top 10% of buyers by total spend
--   preferred_style            'tinto' | 'blanco' | 'rosado' | 'espumoso' | 'generoso' | 'dulce'
--   acquired_via               'online_orders' | 'store_tickets' | 'tastings'
--   attended_tasting           true | false
--   single_purchase_between_days  [min, max]  exactly one purchase, made min..max days ago
--
-- CONSENT IS NOT A CRITERION. It is applied at the bottom of this query,
-- for every segment, every count and every export. Nothing in the app can
-- switch it off, because the app never builds its own WHERE clause.
create or replace function segment_members(criteria jsonb)
returns table(
  contact_id bigint, first_name text, last_name text, email text, phone text,
  lifecycle_stage text, preferred_style text, price_band text,
  total_spend_eur numeric, purchase_count bigint, last_purchase_at timestamptz,
  value_decile integer, journey_group text)
language sql stable as $$
  select c.contact_id, c.first_name, c.last_name, c.email_norm, c.phone_norm,
         m.lifecycle_computed, m.preferred_style, m.price_band,
         m.total_spend_eur, m.purchase_count, m.last_purchase_at, m.value_decile,
         -- stable 10% control group, decided by the id, never by hand
         case when abs(hashtext('sarmiento-holdout-' || c.contact_id)) % 10 = 0
              then 'control' else 'treatment' end
  from contact c
  join contact_metrics m on m.contact_id = c.contact_id
  join contact_consent k on k.contact_id = c.contact_id
  where c.merged_into is null
    -- ---------- the marketer's criteria ----------
    and (coalesce(jsonb_array_length(criteria->'lifecycle'), 0) = 0
         or m.lifecycle_computed in (select jsonb_array_elements_text(criteria->'lifecycle')))
    and (criteria->>'purchased_within_months' is null
         or m.last_purchase_at::date >= crm_as_of() - make_interval(months => (criteria->>'purchased_within_months')::int))
    and (criteria->>'no_interaction_for_months' is null
         or m.last_interaction_at is null
         or m.last_interaction_at::date < crm_as_of() - make_interval(months => (criteria->>'no_interaction_for_months')::int))
    and (criteria->>'min_total_spend' is null
         or m.total_spend_eur >= (criteria->>'min_total_spend')::numeric)
    and (coalesce((criteria->>'top_decile')::boolean, false) = false or m.value_decile = 1)
    and (criteria->>'preferred_style' is null or m.preferred_style = criteria->>'preferred_style')
    and (criteria->>'acquired_via' is null or m.acquired_via = criteria->>'acquired_via')
    and (criteria->>'attended_tasting' is null
         or (criteria->>'attended_tasting')::boolean = (m.tastings_attended > 0))
    and (criteria->'single_purchase_between_days' is null
         or (m.purchase_count = 1
             and m.days_since_first_purchase between (criteria->'single_purchase_between_days'->>0)::int
                                                 and (criteria->'single_purchase_between_days'->>1)::int))
    -- ---------- consent and reachability: always on ----------
    and case coalesce(criteria->>'channel', 'email')
          when 'sms' then c.phone_norm is not null and k.sms_granted is true
          else           c.email_norm is not null and k.email_granted is true
        end
  order by m.total_spend_eur desc, c.contact_id
$$;

-- The three segments and the journey audience from the activation plan.
insert into segment (name, description, criteria)
select * from (values
  ('Tasting guests who never bought',
   'Conversion. Prospects who came to at least one tasting, gave email consent and have never bought. The only audience where a first-order discount is justified.',
   '{"channel":"email","lifecycle":["prospect"],"attended_tasting":true}'::jsonb),
  ('Quiet for 9 months',
   'Reactivation. Bought at least once, nothing at all (order, ticket or tasting) for 9 months. Two messages, then stop and suppress for 6 months.',
   '{"channel":"email","lifecycle":["customer","repeat","lapsed"],"no_interaction_for_months":9}'::jsonb),
  ('Top 10% · early access',
   'Top decile by spend. No discount: first access to limited allocations and a reserved seat at tastings.',
   '{"channel":"email","top_decile":true}'::jsonb),
  ('Journey · second-bottle onboarding',
   'Journey trigger. Exactly one purchase, made 30 to 60 days ago. Entry is evaluated daily; 10% held out as control.',
   '{"channel":"email","single_purchase_between_days":[30,60]}'::jsonb)
) v(name, description, criteria)
where not exists (select 1 from segment s where s.name = v.name);
