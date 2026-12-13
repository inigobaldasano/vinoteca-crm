import Link from "next/link";
import { db } from "@/lib/db";
import { Card, PageTitle, Td, Th } from "@/components/ui";
import { cleanCriteria, describeCriteria } from "@/lib/criteria";
import { fmtDate, fmtInt } from "@/lib/format";
import SegmentBuilder from "./SegmentBuilder";

const JOURNEY_NAME = "Journey · second-bottle onboarding";

export default async function SegmentsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const sql = await db();
  const saved = await sql`
    select segment_id, name, description, criteria, created_at from segment order by segment_id`;
  // One count per segment, each with its criteria passed as a parameter
  // (much faster than evaluating the rule inside a correlated subquery).
  const segments = await Promise.all(
    saved.map(async (s) => {
      const [c] = await sql`
        select count(*)::int as live_count,
               count(*) filter (where journey_group = 'control')::int as control_count
        from segment_members(${sql.json(s.criteria)})`;
      return {
        segment_id: String(s.segment_id),
        name: String(s.name),
        description: s.description ? String(s.description) : null,
        criteria: s.criteria as unknown,
        created_at: s.created_at as Date,
        live_count: Number(c.live_count),
        control_count: Number(c.control_count),
      };
    })
  );
  const selected = segments.find((s) => String(s.segment_id) === id);
  const initial = cleanCriteria(selected?.criteria ?? { channel: "email" });
  const journey = segments.find((s) => s.name === JOURNEY_NAME);

  return (
    <div className="space-y-8">
      <PageTitle
        title="Segments"
        sub="A segment is a rule, not a list. Every count below is recalculated from the data each time the page loads; saving stores only the criteria as JSON."
      />

      <Card title="Saved segments">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><Th>Segment</Th><Th>Rule</Th><Th className="text-right">Live count</Th><Th></Th></tr></thead>
            <tbody>
              {segments.map((s) => {
                const crit = cleanCriteria(s.criteria);
                return (
                  <tr key={s.segment_id} className={String(s.segment_id) === id ? "bg-wine-50" : ""}>
                    <Td className="max-w-xs">
                      <div className="font-medium">{s.name}</div>
                      {s.description && <div className="mt-0.5 text-xs text-stone-500">{s.description}</div>}
                      <div className="mt-0.5 text-xs text-stone-400">saved {fmtDate(s.created_at)}</div>
                    </Td>
                    <Td className="text-xs text-stone-600">
                      <ul className="list-disc pl-4">{describeCriteria(crit).map((d) => <li key={d}>{d}</li>)}</ul>
                      <code className="mt-1 block break-all text-[11px] text-stone-400">{JSON.stringify(s.criteria)}</code>
                    </Td>
                    <Td className="text-right text-lg font-semibold tabular-nums">{fmtInt(s.live_count)}</Td>
                    <Td className="whitespace-nowrap text-right">
                      <Link href={`/segments?id=${s.segment_id}#builder`} className="mr-3 text-wine-700 underline">open</Link>
                      <a href={`/segments/export?id=${s.segment_id}`} className="text-wine-700 underline">CSV</a>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {journey && (
        <Card title="Journey trigger · second-bottle onboarding">
          <div className="grid gap-6 text-sm md:grid-cols-[1fr_260px]">
            <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-2">
              <dt className="text-stone-500">Trigger event</dt>
              <dd>Day 30 after a customer&apos;s first purchase (web or store), with no second purchase yet. Evaluated every morning.</dd>
              <dt className="text-stone-500">Who enters</dt>
              <dd>Exactly one purchase, made 30–60 days ago, a valid email and current email consent. The 30-day window lets anyone missed on a given day still enter.</dd>
              <dt className="text-stone-500">Who is excluded</dt>
              <dd>Anyone without consent (always, in the database). Anyone who buys again leaves at once, because they stop matching &ldquo;exactly one purchase&rdquo;. Anyone in the &ldquo;Quiet for 9 months&rdquo; reactivation flow is not in this window by definition.</dd>
              <dt className="text-stone-500">Messages</dt>
              <dd>Day 30: &ldquo;how was the bottle?&rdquo; plus two picks in their preferred style and price band. Day 45: invitation to the next tasting. No discount.</dd>
              <dt className="text-stone-500">Control group</dt>
              <dd>10% of entrants receive nothing, chosen by a hash of the contact ID so it is stable and nobody picks it by hand.</dd>
              <dt className="text-stone-500">Success</dt>
              <dd>Share of entrants who make a second purchase within 60 days of entry, treatment vs control. The difference is the effect of the journey; without the control group we would only be measuring people who would have come back anyway.</dd>
            </dl>
            <div className="rounded-lg bg-stone-50 p-4">
              <div className="text-xs uppercase tracking-wide text-stone-500">Entrants today</div>
              <div className="text-3xl font-semibold tabular-nums">{fmtInt(journey.live_count)}</div>
              <div className="mt-1 text-sm text-stone-600">
                {fmtInt(Number(journey.live_count) - Number(journey.control_count))} treatment · {fmtInt(journey.control_count)} control
              </div>
              <p className="mt-3 text-xs text-stone-500">
                Small on purpose: these are only the people whose first purchase fell in the last window. A small shop gets a handful a month.
              </p>
            </div>
          </div>
        </Card>
      )}

      <div id="builder">
        <h2 className="mb-3 text-lg font-semibold">
          {selected ? <>Builder · <span className="text-wine-700">{selected.name}</span></> : "Builder · new segment"}
        </h2>
        <SegmentBuilder key={id ?? "new"} initial={initial} initialName={selected?.name} />
      </div>
    </div>
  );
}
