import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Card, PageTitle, Td, Th } from "@/components/ui";
import { contactCode, fmtInt } from "@/lib/format";

const PASSES = [
  { pass: "1", rule: "Same normalised email", confidence: "High", action: "Link automatically" },
  { pass: "2", rule: "No email: same loyalty card, or same normalised phone held by exactly one person", confidence: "High", action: "Link automatically" },
  { pass: "3", rule: "Two people share a phone but have different emails", confidence: "Medium", action: "Merge and flag; the older ID survives, the other points at it" },
  { pass: "4", rule: "Same normalised full name + same postcode, no email, phone or card in common", confidence: "Low", action: "Do NOT merge. Queue for a human" },
  { pass: "5", rule: "Nothing matched", confidence: "—", action: "Becomes its own contact, and is counted" },
];

export default async function IdentityPage() {
  const sql = await db();
  const [counts, merges, review, score, totals] = await Promise.all([
    sql`select pass, match_method, count(*)::int as n from contact_source_link group by 1, 2 order by 1, 2`,
    sql`select count(*)::int as n, count(distinct merged_into)::int as survivors from contact where merged_into is not null`,
    sql`select r.review_id, r.contact_a, r.contact_b, r.reason, r.evidence, r.status,
               a.first_name || ' ' || coalesce(a.last_name, '') as name_a, b.first_name || ' ' || coalesce(b.last_name, '') as name_b,
               a.email_norm as email_a, b.email_norm as email_b, a.phone_norm as phone_a, b.phone_norm as phone_b
        from identity_review r
        join contact a on a.contact_id = r.contact_a
        left join contact b on b.contact_id = r.contact_b
        where r.status = 'pending'
        order by r.reason, r.review_id`,
    sql`select measure, value from eval_identity_scorecard order by ord`,
    sql`select (select count(*) from stg_source_row)::int as rows,
               (select count(*) from contact_source_link)::int as linked,
               (select count(*) from contact where merged_into is null)::int as people`,
  ]);
  const byPass = (p: number) => counts.filter((c) => Number(c.pass) === p).reduce((a, c) => a + Number(c.n), 0);
  const byMethod = (m: string) => Number(counts.find((c) => c.match_method === m)?.n ?? 0);
  const t = totals[0];
  const pass4 = review.filter((r) => r.reason === "pass4_same_name_same_postcode");
  const shared = review.filter((r) => r.reason === "shared_email_different_first_names");

  return (
    <div className="space-y-8">
      <PageTitle
        title="Identity rule"
        sub="How the CRM decides that two rows are the same person. Strongest signal first; a row resolved by an earlier pass is never reconsidered; every decision is written to the link table with the rule that made it."
      />

      <Card title="The sentence the whole project rests on">
        <p className="max-w-4xl text-base leading-relaxed text-stone-800">
          Of <b>{fmtInt(t.rows)}</b> source rows, <b>{fmtInt(byMethod("email_exact"))}</b> joined a person on email,{" "}
          <b>{fmtInt(byMethod("loyalty_card_exact"))}</b> on loyalty card and <b>{fmtInt(byMethod("phone_exact"))}</b> on phone;{" "}
          <b>{fmtInt(byPass(5))}</b> matched nothing and founded a new person; <b>{fmtInt(byPass(0))}</b> were exact duplicates;{" "}
          <b>{fmtInt(merges[0].n)}</b> contacts were merged into {fmtInt(merges[0].survivors)} others on a shared phone (flagged);{" "}
          <b>{fmtInt(pass4.length)}</b> pairs wait for review; and <b>{fmtInt(t.rows - t.linked)}</b> rows could not be attached to anyone.
          Result: <b>{fmtInt(t.people)}</b> people.
        </p>
      </Card>

      <Card title="The five passes">
        <table className="w-full text-sm">
          <thead><tr><Th>Pass</Th><Th>Rule</Th><Th>Confidence</Th><Th>What happens</Th><Th className="text-right">Rows / pairs</Th></tr></thead>
          <tbody>
            {PASSES.map((p) => (
              <tr key={p.pass}>
                <Td className="font-semibold">{p.pass}</Td>
                <Td>{p.rule}</Td>
                <Td><Badge tone={p.confidence === "High" ? "green" : p.confidence === "Medium" ? "amber" : p.confidence === "Low" ? "red" : "grey"}>{p.confidence}</Badge></Td>
                <Td className="text-stone-600">{p.action}</Td>
                <Td className="text-right tabular-nums">
                  {p.pass === "1" && `${fmtInt(byPass(1))} rows`}
                  {p.pass === "2" && `${fmtInt(byPass(2))} rows`}
                  {p.pass === "3" && `${fmtInt(merges[0].n)} merges`}
                  {p.pass === "4" && `${fmtInt(pass4.length)} pairs`}
                  {p.pass === "5" && `${fmtInt(byPass(5))} new people`}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 grid gap-3 text-sm text-stone-600 md:grid-cols-2">
          <p><b>Why the CRM mints its own ID.</b> Emails change, couples share one, people have two, and the till has none at all. An email is how we <i>find</i> someone, never what we <i>call</i> them.</p>
          <p><b>Why pass 4 never merges.</b> Two &ldquo;José García&rdquo; at the same postcode can be father and son. Merging on a name destroys two histories and is hard to undo; a person can check in seconds.</p>
          <p><b>Normalisation before matching.</b> Emails trimmed and lower-cased (Gmail dots and +tags kept); phones reduced to +34 and nine digits; names lower-cased without accents, for comparison only. Unusable values become NULL, never a guess.</p>
          <p><b>Merges are reversible.</b> A merged contact is not deleted: it keeps its row, points at the survivor (merged_into) and its source links still name it. Undoing a merge is clearing one field and re-running.</p>
        </div>
      </Card>

      <Card title="Graded against the ground truth">
        <p className="mb-3 max-w-3xl text-sm text-stone-600">
          The data generator wrote down which invented person every row really belongs to. That list is never used by the rule;
          it is only used here to check it.
        </p>
        <table className="w-full max-w-2xl text-sm">
          <tbody>
            {score.map((s) => (
              <tr key={s.measure}>
                <Td className={String(s.measure).startsWith("…") ? "pl-8 text-stone-600" : ""}>{s.measure}</Td>
                <Td className="text-right font-semibold tabular-nums">{fmtInt(s.value)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title={`Review queue · ${pending(pass4.length + shared.length)}`}>
        <p className="mb-3 max-w-3xl text-sm text-stone-600">
          Nothing here has been merged. On a public demo URL the queue is read-only; in the shop, a person would confirm or
          reject each pair.
        </p>
        {shared.length > 0 && (
          <>
            <h3 className="mb-2 mt-2 text-sm font-semibold">One email, different first names · merged by pass 1, flagged</h3>
            <table className="mb-6 w-full text-sm">
              <tbody>
                {shared.map((r) => (
                  <tr key={r.review_id}>
                    <Td><Link className="font-mono text-wine-700 underline" href={`/contacts/${r.contact_a}`}>{contactCode(r.contact_a)}</Link></Td>
                    <Td className="text-stone-700">{r.evidence}</Td>
                    <Td className="text-xs text-stone-500">Likely a shared family mailbox: two people, one contact. Split by hand if confirmed.</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <h3 className="mb-2 text-sm font-semibold">Pass 4 · same name, same postcode, nothing else in common</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><Th>Name · postcode</Th><Th>Contact A</Th><Th>Contact B</Th></tr></thead>
            <tbody>
              {pass4.map((r) => (
                <tr key={r.review_id}>
                  <Td className="text-stone-700">{r.evidence}</Td>
                  {[["a", r.contact_a, r.email_a, r.phone_a], ["b", r.contact_b, r.email_b, r.phone_b]].map(([k, id, email, phone]) => (
                    <Td key={k}>
                      <Link className="font-mono text-wine-700 underline" href={`/contacts/${id}`}>{contactCode(id)}</Link>
                      <div className="text-xs text-stone-500">{email ?? "no email"} · {phone ?? "no phone"}</div>
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function pending(n: number) {
  return `${n} pending`;
}
