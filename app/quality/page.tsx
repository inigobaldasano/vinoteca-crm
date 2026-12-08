import { db } from "@/lib/db";
import { Card, PageTitle, Td, Th } from "@/components/ui";
import { QUALITY_METRICS } from "@/lib/quality";
import { fmtInt, fmtPct, SOURCE_LABEL } from "@/lib/format";

export default async function QualityPage() {
  const sql = await db();
  const results = await Promise.all(
    QUALITY_METRICS.map(async (m) => {
      const [r] = await sql.unsafe(m.sql); // fixed text from lib/quality.ts, no user input
      return { ...m, value: Number(r.value), denominator: Number(r.denominator) };
    })
  );

  const nulls = await sql`
    select source_name, 'email' as field,
           count(*) filter (where coalesce(btrim(email_raw), '') <> '')::int as filled,
           count(*) filter (where coalesce(btrim(email_raw), '') <> '' and email_norm is null)::int as unusable
      from stg_source_row where source_name <> 'store_tickets' group by source_name
    union all
    select source_name, 'phone',
           count(*) filter (where coalesce(btrim(phone_raw), '') <> '')::int,
           count(*) filter (where coalesce(btrim(phone_raw), '') <> '' and phone_norm is null)::int
      from stg_source_row group by source_name
    union all
    select source_name, 'name',
           count(*) filter (where coalesce(btrim(name_raw), '') <> '')::int,
           count(*) filter (where coalesce(btrim(name_raw), '') <> '' and name_norm is null)::int
      from stg_source_row group by source_name
    union all
    select source_name, 'date', count(*)::int, count(*) filter (where occurred_at is null)::int
      from stg_source_row group by source_name
    order by 2, 1`;

  const unresolved = await sql`
    select coalesce(s.unresolvable_reason, case when s.duplicate_of is not null then 'duplicate_of_unresolvable_row' end) as reason,
           s.source_name, count(*)::int as n
    from stg_source_row s
    left join contact_source_link l on l.source_name = s.source_name and l.source_row_id = s.source_row_id
    where l.link_id is null
    group by 1, 2 order by 3 desc`;

  const unreachable = results.find((r) => r.key === "unreachable")!;
  const [ur] = await sql`
    select count(*) filter (where c.email_norm is null)::int as no_email,
           count(*) filter (where c.email_norm is null and m.acquired_via = 'store_tickets')::int as till_no_email
    from contact c
    join contact_consent k on k.contact_id = c.contact_id
    join contact_metrics m on m.contact_id = c.contact_id
    where c.merged_into is null
      and not ((c.email_norm is not null and k.email_granted is true)
            or (c.phone_norm is not null and k.sms_granted is true))`;

  return (
    <div className="space-y-8">
      <PageTitle
        title="Data quality"
        sub="Six numbers, each computed live from the data, each shown with its denominator. Open any card to read the exact SQL that produced it."
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {results.map((r) => (
          <div key={r.key} className="flex flex-col rounded-lg border border-stone-200 bg-white p-5">
            <div className="text-sm font-medium text-stone-700">{r.title}</div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums">{fmtInt(r.value)}</span>
              <span className="text-stone-500">/ {fmtInt(r.denominator)} {r.denominatorLabel}</span>
            </div>
            <div className="mt-1 text-lg font-medium tabular-nums text-wine-700">{fmtPct(r.value, r.denominator)}</div>
            <div className="mt-2 h-2 rounded bg-stone-100">
              <div className="h-2 rounded bg-wine-600" style={{ width: `${(r.value / (r.denominator || 1)) * 100}%` }} />
            </div>
            <p className="mt-3 text-sm text-stone-600">{r.why}</p>
            <details className="mt-auto pt-3 text-xs">
              <summary className="cursor-pointer text-stone-500">SQL</summary>
              <pre className="mt-2 overflow-x-auto rounded bg-stone-900 p-3 text-[11px] leading-relaxed text-stone-100">{r.sql}</pre>
            </details>
          </div>
        ))}
      </div>

      <Card title="What the shop should do about one of these">
        <p className="max-w-3xl text-sm leading-relaxed text-stone-700">
          <b>{fmtPct(unreachable.value, unreachable.denominator)}</b> of the people in the CRM ({fmtInt(unreachable.value)} of{" "}
          {fmtInt(unreachable.denominator)}) cannot be contacted on any channel: they have no email with consent and no mobile
          with SMS consent. {fmtInt(ur.no_email)} of them have no email at all, and {fmtInt(ur.till_no_email)} of those were first
          seen at the till, whose loyalty-card form never asks for one. For that group the fix is not a campaign, it is the counter: when a card holder pays, the till should ask for an email and a tick-box in exchange
          for something worth it (a reserved seat at the next tasting), and the new email arrives as one more till row that the
          identity rule attaches to the same person through the loyalty card.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Normalisation findings · values that arrived but could not be used">
          <table className="w-full text-sm">
            <thead><tr><Th>Field</Th><Th>Source</Th><Th className="text-right">Arrived filled</Th><Th className="text-right">Unusable → NULL</Th></tr></thead>
            <tbody>
              {nulls.map((n) => (
                <tr key={`${n.field}-${n.source_name}`}>
                  <Td>{n.field}</Td><Td>{SOURCE_LABEL[n.source_name]}</Td>
                  <Td className="text-right tabular-nums">{fmtInt(n.filled)}</Td>
                  <Td className={`text-right tabular-nums ${n.unusable ? "font-semibold text-rose-700" : "text-stone-400"}`}>{fmtInt(n.unusable)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-stone-500">
            Normalisation returns NULL instead of guessing: an email without a domain, a phone with too few digits, a phone typed
            into the name box, an impossible date such as 31/02. Each NULL here is a finding, not an error to hide.
          </p>
        </Card>

        <Card title="Rows that did not become a person">
          <table className="w-full text-sm">
            <thead><tr><Th>Why</Th><Th>Source</Th><Th className="text-right">Rows</Th></tr></thead>
            <tbody>
              {unresolved.map((u) => (
                <tr key={`${u.reason}-${u.source_name}`}>
                  <Td>{String(u.reason).replaceAll("_", " ")}</Td>
                  <Td>{SOURCE_LABEL[u.source_name]}</Td>
                  <Td className="text-right tabular-nums">{fmtInt(u.n)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-stone-500">
            An anonymous till sale is real revenue but not a customer: there is nobody to attach it to. &ldquo;Unusable identity&rdquo;
            means something was typed (for example a phone in the name box) but nothing could be read safely.
          </p>
        </Card>
      </div>
    </div>
  );
}
