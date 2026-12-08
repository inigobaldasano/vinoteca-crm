-- =====================================================================
-- Vinoteca El Sarmiento · CRM · 08_evaluation.sql
-- Grades the identity rule against the ground truth the data generator
-- wrote down. Evaluation only: nothing in the CRM depends on this.
-- =====================================================================
create or replace view eval_identity_scorecard as
with m as (
  select distinct coalesce(c.merged_into, c.contact_id) as contact_id, t.true_person
  from contact_source_link l
  join contact c using (contact_id)
  join eval_ground_truth t using (source_name, source_row_id)
  where t.true_person <> 'anonymous'
), m_orig as (
  -- same, but on the contact each row first resolved to (before any merge)
  select distinct l.contact_id, t.true_person
  from contact_source_link l
  join eval_ground_truth t using (source_name, source_row_id)
  where t.true_person <> 'anonymous'
), over_merged as (
  select contact_id from m group by contact_id having count(distinct true_person) > 1
), split as (
  select true_person, array_agg(contact_id) as ids from m group by true_person having count(*) > 1
), pairs as (
  select r.review_id, r.reason, r.status,
         exists (select 1 from m_orig a join m_orig b on a.true_person = b.true_person
                 where a.contact_id = r.contact_a and b.contact_id = r.contact_b) as same_person
  from identity_review r where r.contact_b is not null
)
select 'Real people in the data (ground truth)' as measure,
       (select count(distinct true_person) from m)::int as value, 1 as ord
union all select 'Live contacts in the CRM', (select count(*) from contact where merged_into is null)::int, 2
union all select 'Contacts holding more than one real person (over-merged)', (select count(*) from over_merged)::int, 3
union all select '… of which flagged for review', (select count(*) from over_merged o
          where exists (select 1 from identity_review r where r.contact_a = o.contact_id and r.reason = 'shared_email_different_first_names'))::int, 4
union all select 'Real people split over more than one contact', (select count(*) from split)::int, 5
union all select '… of which sitting in the review queue', (select count(*) from split s
          where exists (select 1 from identity_review r where r.reason = 'pass4_same_name_same_postcode'
                        and r.contact_a = any(s.ids) and r.contact_b = any(s.ids)))::int, 6
union all select 'Pass 3 automatic merges', (select count(*) from pairs where reason = 'pass3_shared_phone_auto_merged')::int, 7
union all select '… of which correct', (select count(*) from pairs where reason = 'pass3_shared_phone_auto_merged' and same_person)::int, 8
union all select 'Pass 4 pairs in the review queue', (select count(*) from pairs where reason = 'pass4_same_name_same_postcode')::int, 9
union all select '… really the same person (should be merged by a human)', (select count(*) from pairs where reason = 'pass4_same_name_same_postcode' and same_person)::int, 10
union all select '… different people with the same name (must NOT be merged)', (select count(*) from pairs where reason = 'pass4_same_name_same_postcode' and not same_person)::int, 11;
