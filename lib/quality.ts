// The six data-quality numbers. Each one is a single query, run live, and
// the same text is printed on the Data quality screen so anyone can check it.
// Every query returns { value, denominator }.

export type QualityMetric = {
  key: string;
  title: string;
  why: string;
  denominatorLabel: string;
  sql: string;
};

export const QUALITY_METRICS: QualityMetric[] = [
  {
    key: "usable_email",
    title: "Contacts with a usable email",
    why: "Caps every email audience we will ever build.",
    denominatorLabel: "live contacts",
    sql: `select count(*) filter (where email_norm is not null) as value,
       count(*) as denominator
from contact
where merged_into is null`,
  },
  {
    key: "consent",
    title: "Contacts with marketing consent (email or SMS)",
    why: "Caps it again, and legally this is the real ceiling.",
    denominatorLabel: "live contacts",
    sql: `select count(*) filter (where email_granted is true or sms_granted is true) as value,
       count(*) as denominator
from contact_consent`,
  },
  {
    key: "duplicates",
    title: "Duplicate customer records found and merged",
    why: "What the CRM bought us on day one: each system counts its own customers; we count people.",
    denominatorLabel: "customer records across the three systems",
    sql: `with per_source as (
  -- how many customers each system believes it has, by its own identifier
  select source_name,
         count(distinct coalesce(email_norm, loyalty_card, phone_norm, name_norm)) as n
  from stg_source_row
  where unresolvable_reason is null and duplicate_of is null
  group by source_name
)
select (select sum(n) from per_source)
       - (select count(*) from contact where merged_into is null) as value,
       (select sum(n) from per_source) as denominator`,
  },
  {
    key: "unresolved",
    title: "Source rows left unresolved",
    why: "What we still cannot attach to anybody, stated honestly.",
    denominatorLabel: "source rows received",
    sql: `select count(*) filter (where l.link_id is null) as value,
       count(*) as denominator
from stg_source_row s
left join contact_source_link l
  on l.source_name = s.source_name and l.source_row_id = s.source_row_id`,
  },
  {
    key: "stale",
    title: "Contacts with no interaction in 24 months",
    why: "Our stale base.",
    denominatorLabel: "live contacts",
    sql: `select count(*) filter (
         where last_interaction_at is null
            or last_interaction_at::date < crm_as_of() - interval '24 months') as value,
       count(*) as denominator
from contact_metrics`,
  },
  {
    key: "unreachable",
    title: "Contacts reachable on no channel",
    why: "The ones we pay to store and cannot use: no email+consent and no mobile+SMS consent.",
    denominatorLabel: "live contacts",
    sql: `select count(*) filter (where not (
           (c.email_norm is not null and k.email_granted is true)
        or (c.phone_norm is not null and k.sms_granted is true))) as value,
       count(*) as denominator
from contact c
join contact_consent k on k.contact_id = c.contact_id
where c.merged_into is null`,
  },
];
