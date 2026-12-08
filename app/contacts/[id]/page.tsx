import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Badge, Card, ConsentBadge, LIFECYCLE_TONE, Td, Th } from "@/components/ui";
import { contactCode, fmtDate, fmtEur, fmtInt, SOURCE_LABEL } from "@/lib/format";

const PASS_LABEL: Record<number, string> = {
  0: "0 · exact duplicate",
  1: "1 · email",
  2: "2 · card / phone",
  3: "3 · shared phone",
  5: "5 · founded this contact",
};

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: idParam } = await params;
  const asked = Number(idParam.replace(/\D/g, ""));
  if (!Number.isSafeInteger(asked) || asked <= 0) notFound();
  const sql = await db();

  const [askedRow] = await sql`select contact_id, merged_into, merge_reason, merged_at from contact where contact_id = ${asked}`;
  if (!askedRow) notFound();
  // A merged (dead) ID still resolves: it points at the survivor.
  const id = Number(askedRow.merged_into ?? askedRow.contact_id);

  const [[c], [m], [k], consentHistory, timeline, sources, mergedIn, reviews] = await Promise.all([
    sql`select * from contact where contact_id = ${id}`,
    sql`select * from contact_metrics where contact_id = ${id}`,
    sql`select * from contact_consent where contact_id = ${id}`,
    sql`select channel, granted, confirmed, captured_at, source_name, source_row_id
        from consent_event where contact_id = ${id} order by captured_at desc`,
    sql`select occurred_at, type, channel, amount_eur, bottles, wine_style, product, attended, source_name, source_record_id
        from interaction where contact_id = ${id} order by occurred_at desc`,
    sql`select l.contact_id as linked_to, l.source_name, l.source_row_id, l.pass, l.match_method, l.match_score, l.matched_on,
               s.source_record_id, s.email_raw, s.phone_raw, s.name_raw, s.loyalty_card, s.postcode, s.occurred_at
        from contact_source_link l
        join contact c2 on c2.contact_id = l.contact_id
        join stg_source_row s on s.source_name = l.source_name and s.source_row_id = l.source_row_id
        where coalesce(c2.merged_into, c2.contact_id) = ${id}
        order by s.occurred_at nulls last, l.source_name, l.source_row_id`,
    sql`select contact_id, merge_reason, merged_at from contact where merged_into = ${id} order by contact_id`,
    sql`select r.review_id, r.contact_a, r.contact_b, r.reason, r.evidence, r.status
        from identity_review r
        where ${id} in (r.contact_a, r.contact_b)
           or r.contact_b in (select contact_id from contact where merged_into = ${id})`,
  ]);
  if (!c) notFound();

  const sourceCount = new Set(sources.map((s) => s.source_name)).size;

  return (
    <div className="space-y-6">
      {askedRow.merged_into && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>{contactCode(asked)}</b> no longer exists as a separate person. It was merged into <b>{contactCode(id)}</b> on{" "}
          {fmtDate(askedRow.merged_at)} ({askedRow.merge_reason}). The old ID is kept and points here, so anything that
          still references it keeps working.
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/contacts" className="text-sm text-stone-500 hover:underline">← Contacts</Link>
          <h1 className="mt-1 text-2xl font-semibold">
            {c.first_name || c.last_name ? `${c.first_name ?? ""} ${c.last_name ?? ""}` : <span className="text-stone-400">No usable name</span>}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono text-stone-600">{contactCode(id)}</span>
            <Badge tone={LIFECYCLE_TONE[c.lifecycle_stage]}>{c.lifecycle_stage}</Badge>
            <ConsentBadge channel="email" granted={k.email_granted} />
            <ConsentBadge channel="sms" granted={k.sms_granted} />
            {k.email_granted && !k.email_confirmed && <Badge tone="amber">email consent never confirmed</Badge>}
            <span className="text-stone-500">· {sources.length} source rows from {sourceCount} source{sourceCount === 1 ? "" : "s"}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Golden record">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-stone-500">Email</dt><dd>{c.email_norm ?? <span className="text-stone-400">none</span>}</dd>
            <dt className="text-stone-500">Mobile</dt><dd>{c.phone_norm ?? <span className="text-stone-400">none</span>}</dd>
            <dt className="text-stone-500">Loyalty card</dt><dd>{c.loyalty_card ?? <span className="text-stone-400">none</span>}</dd>
            <dt className="text-stone-500">Postcode</dt><dd>{c.postcode ?? <span className="text-stone-400">none</span>}</dd>
            <dt className="text-stone-500">First seen in</dt><dd>{SOURCE_LABEL[c.founded_by_source]} row {c.founded_by_row}</dd>
          </dl>
          <p className="mt-3 text-xs text-stone-500">Each field is the most recent valid value across all linked source rows. The rows themselves are never edited.</p>
        </Card>

        <Card title="Derived attributes">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-stone-500">Purchases</dt><dd className="tabular-nums">{fmtInt(m.purchase_count)} <span className="text-stone-500">({m.buying_channels})</span></dd>
            <dt className="text-stone-500">Total spend</dt><dd className="tabular-nums">{fmtEur(m.total_spend_eur)}{m.value_decile ? <span className="text-stone-500"> · decile {m.value_decile}</span> : null}</dd>
            <dt className="text-stone-500">Avg €/bottle</dt><dd className="tabular-nums">{fmtEur(m.avg_bottle_price_eur)} {m.price_band && <Badge>{m.price_band}</Badge>}</dd>
            <dt className="text-stone-500">Preferred style</dt><dd>{m.preferred_style ?? "—"}</dd>
            <dt className="text-stone-500">First purchase</dt><dd>{fmtDate(m.first_purchase_at)}</dd>
            <dt className="text-stone-500">Last purchase</dt><dd>{fmtDate(m.last_purchase_at)}{m.days_since_last_purchase != null && <span className="text-stone-500"> · {m.days_since_last_purchase} days ago</span>}</dd>
            <dt className="text-stone-500">Tastings</dt><dd>{m.tastings_signed} signed up · {m.tastings_attended} attended</dd>
          </dl>
          <p className="mt-3 text-xs text-stone-500">Computed from interactions; none of these is typed in.</p>
        </Card>

        <Card title="Consent history">
          {consentHistory.length === 0 ? (
            <p className="text-sm text-stone-500">No explicit consent event. This person is in no marketing audience.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {consentHistory.map((e, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-stone-500">{fmtDate(e.captured_at)}</span>
                  <Badge tone={e.granted ? "green" : "red"}>{e.channel} {e.granted ? "opt-in" : "unsubscribe"}</Badge>
                  {e.confirmed && <Badge tone="blue">confirmed</Badge>}
                  <span className="text-xs text-stone-500">{SOURCE_LABEL[e.source_name]}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-stone-500">The latest explicit event per channel wins. An unticked box is not a revocation; an unsubscribe is.</p>
        </Card>
      </div>

      <Card title={`Timeline · ${timeline.length} interactions from all sources`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><Th>Date</Th><Th>What</Th><Th>Detail</Th><Th className="text-right">Bottles</Th><Th className="text-right">Amount</Th><Th>Source record</Th></tr></thead>
            <tbody>
              {timeline.map((t) => (
                <tr key={`${t.source_name}-${t.source_record_id}`}>
                  <Td className="whitespace-nowrap">{fmtDate(t.occurred_at)}</Td>
                  <Td>
                    <Badge tone={t.channel === "web" ? "blue" : t.channel === "store" ? "wine" : "amber"}>
                      {t.type === "online_order" ? "online order" : t.type === "store_purchase" ? "store purchase" : t.attended ? "tasting · attended" : "tasting · no-show"}
                    </Badge>
                  </Td>
                  <Td className="text-stone-700">{t.product}{t.wine_style ? <span className="text-stone-400"> · {t.wine_style}</span> : null}</Td>
                  <Td className="text-right tabular-nums">{t.bottles ?? ""}</Td>
                  <Td className="text-right tabular-nums">{t.amount_eur != null ? fmtEur(t.amount_eur) : ""}</Td>
                  <Td className="font-mono text-xs text-stone-500">{t.source_record_id}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Sources resolved into this contact · why we think these rows are one person">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><Th>Source · row</Th><Th>As it arrived (name / email / phone / card)</Th><Th>Rule</Th><Th>Matched on</Th><Th className="text-right">Score</Th></tr></thead>
            <tbody>
              {sources.map((s) => (
                <tr key={`${s.source_name}-${s.source_row_id}`}>
                  <Td className="whitespace-nowrap">
                    <div>{SOURCE_LABEL[s.source_name]} · {s.source_row_id}</div>
                    <div className="font-mono text-xs text-stone-500">{s.source_record_id}</div>
                  </Td>
                  <Td className="font-mono text-xs text-stone-700">
                    <div>{s.name_raw || <span className="text-stone-400">∅ name</span>}</div>
                    <div>{s.email_raw ? JSON.stringify(s.email_raw) : <span className="text-stone-400">∅ email</span>}</div>
                    <div>{s.phone_raw || <span className="text-stone-400">∅ phone</span>}{s.loyalty_card ? ` · ${s.loyalty_card}` : ""}</div>
                  </Td>
                  <Td>
                    <Badge tone={s.pass === 5 ? "grey" : s.pass === 3 ? "amber" : "green"}>{PASS_LABEL[s.pass] ?? s.pass}</Badge>
                    {Number(s.linked_to) !== id && (
                      <div className="mt-1 text-xs text-amber-700">via {contactCode(s.linked_to)} (merged in)</div>
                    )}
                  </Td>
                  <Td className="text-xs text-stone-600">{s.matched_on}</Td>
                  <Td className="text-right tabular-nums">{s.match_score ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-stone-500">
          Raw values are shown exactly as they arrived (quotes reveal stray spaces). Normalised values are used to compare, never written back.
        </p>
      </Card>

      {(mergedIn.length > 0 || reviews.length > 0) && (
        <div className="grid gap-6 md:grid-cols-2">
          {mergedIn.length > 0 && (
            <Card title="IDs merged into this person">
              <ul className="space-y-1 text-sm">
                {mergedIn.map((d) => (
                  <li key={d.contact_id}>
                    <Link className="font-mono text-wine-700 underline" href={`/contacts/${d.contact_id}`}>{contactCode(d.contact_id)}</Link>{" "}
                    <span className="text-stone-600">· {d.merge_reason}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {reviews.length > 0 && (
            <Card title="Identity flags">
              <ul className="space-y-2 text-sm">
                {reviews.map((r) => (
                  <li key={r.review_id}>
                    <Badge tone={r.status === "pending" ? "amber" : "grey"}>{r.status}</Badge>{" "}
                    <span className="text-stone-700">{r.reason.replaceAll("_", " ")}</span>
                    {r.contact_b && (
                      <> · {[r.contact_a, r.contact_b].map((x: string) => (
                        <Link key={x} className="mr-1 font-mono text-wine-700 underline" href={`/contacts/${x}`}>{contactCode(x)}</Link>
                      ))}</>
                    )}
                    <div className="text-xs text-stone-500">{r.evidence}</div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
