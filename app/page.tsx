import Link from "next/link";
import { db } from "@/lib/db";
import { Card, PageTitle, Stat, Badge, LIFECYCLE_TONE } from "@/components/ui";
import { fmtInt, fmtPct, SOURCE_LABEL } from "@/lib/format";

export default async function Overview() {
  const sql = await db();
  const [rows, people, perSource, lifecycle, asOf] = await Promise.all([
    sql`select count(*)::int as n from stg_source_row`,
    sql`select count(*)::int as n from contact where merged_into is null`,
    sql`select source_name, count(*)::int as rows,
               count(distinct coalesce(email_norm, loyalty_card, phone_norm, name_norm))
                 filter (where unresolvable_reason is null and duplicate_of is null)::int as customers
        from stg_source_row group by source_name order by source_name`,
    sql`select lifecycle_stage, count(*)::int as n from contact where merged_into is null group by 1`,
    sql`select crm_as_of()::text as d`,
  ]);
  const systemsThink = perSource.reduce((a, r) => a + Number(r.customers), 0);
  const lc = Object.fromEntries(lifecycle.map((r) => [r.lifecycle_stage, Number(r.n)]));
  const total = Number(people[0].n);

  return (
    <div className="space-y-6">
      <PageTitle
        title="One shop, three systems, one customer"
        sub={<>A small CRM for an invented wine shop in Chamberí, Madrid. All figures are live queries on synthetic data, measured as of {asOf[0].d}.</>}
      />

      <Card title="Why this shop needs a single source of truth">
        <p className="max-w-3xl leading-relaxed text-stone-700">
          Vinoteca El Sarmiento sells wine through three channels: over the counter, via a small online shop, and at a
          monthly tasting. Each channel runs on its own disconnected system. The online store identifies customers by email,
          the point-of-sale system tracks them by loyalty card and phone number, and the tasting sign-up sheet often captures
          only a name and a mobile number. Combined, the three systems report <b>{fmtInt(systemsThink)}</b> customers; once
          duplicate records are merged, the actual total is <b>{fmtInt(total)}</b> unique individuals. Currently, the shop
          cannot see that the person ordering Albariño online every summer is the same customer buying Rioja at the counter
          on Fridays, cannot track which tasting guests return to make a purchase, and cannot verify who opted in to
          marketing communications. Without a unified record per customer, the shop cannot send targeted messages, spot
          lapsed buyers, or reliably exclude unsubscribed contacts from all mailing lists.
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Source rows received" value={fmtInt(rows[0].n)} sub="orders, till tickets and tasting sign-ups, untouched" />
        <Stat label="Customers the 3 systems count" value={fmtInt(systemsThink)} sub="each by its own identifier" />
        <Stat label="People in the CRM" value={fmtInt(total)} sub={<>one minted ID each · <Link className="underline" href="/identity">how</Link></>} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Sources">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-stone-500">
                <th className="py-1">Source</th><th className="py-1">Identifies people by</th>
                <th className="py-1 text-right">Rows</th><th className="py-1 text-right">Its &ldquo;customers&rdquo;</th>
              </tr>
            </thead>
            <tbody>
              {perSource.map((s) => (
                <tr key={s.source_name} className="border-t border-stone-100">
                  <td className="py-1.5">{SOURCE_LABEL[s.source_name]}</td>
                  <td className="py-1.5 text-stone-600">
                    {s.source_name === "online_orders" ? "email" : s.source_name === "store_tickets" ? "loyalty card, phone (no email)" : "email if any, mobile, name"}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{fmtInt(s.rows)}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmtInt(s.customers)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="Lifecycle (derived, never typed)">
          <div className="space-y-2">
            {(["prospect", "customer", "repeat", "lapsed"] as const).map((k) => (
              <div key={k} className="flex items-center gap-3 text-sm">
                <div className="w-20"><Badge tone={LIFECYCLE_TONE[k]}>{k}</Badge></div>
                <div className="h-3 flex-1 rounded bg-stone-100">
                  <div className="h-3 rounded bg-wine-600" style={{ width: `${((lc[k] ?? 0) / total) * 100}%` }} />
                </div>
                <div className="w-24 text-right tabular-nums">{fmtInt(lc[k] ?? 0)} <span className="text-stone-400">{fmtPct(lc[k] ?? 0, total)}</span></div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-stone-500">
            prospect = never bought · customer = one purchase · repeat = two or more · lapsed = no purchase in 12 months.
          </p>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["/contacts", "Contacts", "Search anyone; open a person to see all three sources joined."],
          ["/segments", "Segments", "Rules with a live count. Consent is applied underneath, always."],
          ["/quality", "Data quality", "Six numbers, each with its denominator and its SQL."],
          ["/identity", "Identity rule", "The five passes, their counts and the review queue."],
        ].map(([href, t, d]) => (
          <Link key={href} href={href} className="rounded-lg border border-stone-200 bg-white p-4 hover:border-wine-600">
            <div className="font-medium text-wine-700">{t} →</div>
            <div className="mt-1 text-sm text-stone-600">{d}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
