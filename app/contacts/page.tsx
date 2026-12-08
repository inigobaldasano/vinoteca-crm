import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, ConsentBadge, LIFECYCLE_TONE, PageTitle, Td, Th } from "@/components/ui";
import { contactCode, fmtDate, fmtEur, fmtInt, SOURCE_LABEL } from "@/lib/format";

const PAGE_SIZE = 25;

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; stage?: string; consent?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const stage = ["prospect", "customer", "repeat", "lapsed"].includes(sp.stage ?? "") ? sp.stage! : "";
  const consent = ["email", "sms", "none"].includes(sp.consent ?? "") ? sp.consent! : "";
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
  const sql = await db();

  const idFromCode = /^c-?\d+$/i.test(q) ? Number(q.replace(/\D/g, "")) : null;
  const digits = q.replace(/\D/g, "");

  // Search looks at EVERY identifier ever linked to a person (old emails,
  // second phone, loyalty card), not only the current golden values.
  const search = q
    ? sql`and (
        c.contact_id = ${idFromCode ?? -1}
        or c.name_norm like '%' || coalesce(norm_name(${q}), '§') || '%'
        or exists (select 1 from contact_identifier ci
                   where ci.contact_id = c.contact_id
                     and (ci.value = lower(${q})
                          or (ci.kind = 'email' and ci.value like '%' || lower(${q}) || '%')
                          or (ci.kind = 'card'  and ci.value = upper(${q}))
                          or (ci.kind = 'phone' and length(${digits}) >= 6 and ci.value like '%' || ${digits} || '%'))))`
    : sql``;
  const stageF = stage ? sql`and c.lifecycle_stage = ${stage}` : sql``;
  const consentF =
    consent === "email" ? sql`and k.email_granted is true`
    : consent === "sms" ? sql`and k.sms_granted is true`
    : consent === "none" ? sql`and k.email_granted is not true and k.sms_granted is not true`
    : sql``;

  const rows = await sql`
    select c.contact_id, c.first_name, c.last_name, c.email_norm, c.phone_norm, c.loyalty_card, c.lifecycle_stage,
           m.purchase_count, m.total_spend_eur, m.last_interaction_at,
           k.email_granted, k.sms_granted,
           (select array_agg(distinct l.source_name order by l.source_name)
              from contact_source_link l join contact c2 on c2.contact_id = l.contact_id
             where coalesce(c2.merged_into, c2.contact_id) = c.contact_id) as sources,
           count(*) over () as total
    from contact c
    join contact_metrics m on m.contact_id = c.contact_id
    join contact_consent k on k.contact_id = c.contact_id
    where c.merged_into is null ${search} ${stageF} ${consentF}
    order by c.contact_id
    limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`;

  const total = rows.length ? Number(rows[0].total) : 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (stage) u.set("stage", stage);
    if (consent) u.set("consent", consent);
    u.set("page", String(p));
    return `/contacts?${u.toString()}`;
  };

  return (
    <div>
      <PageTitle
        title="Contacts"
        sub="One row per real person (merged records are hidden; they live on as pointers to the survivor). Search finds people by any email, phone or loyalty card they have ever used."
      />
      <form className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm" action="/contacts">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-500">Search</span>
          <input name="q" defaultValue={q} placeholder="name, email, phone, SAR-card or C-0042"
                 className="w-72 rounded border border-stone-300 px-2 py-1.5" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-500">Lifecycle</span>
          <select name="stage" defaultValue={stage} className="rounded border border-stone-300 px-2 py-1.5">
            <option value="">all</option>
            <option>prospect</option><option>customer</option><option>repeat</option><option>lapsed</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-stone-500">Consent</span>
          <select name="consent" defaultValue={consent} className="rounded border border-stone-300 px-2 py-1.5">
            <option value="">any</option>
            <option value="email">email consent</option>
            <option value="sms">SMS consent</option>
            <option value="none">no consent</option>
          </select>
        </label>
        <button className="rounded bg-wine-700 px-4 py-1.5 font-medium text-white hover:bg-wine-900">Filter</button>
        {(q || stage || consent) && <Link href="/contacts" className="py-1.5 text-stone-500 underline">clear</Link>}
        <span className="ml-auto py-1.5 text-stone-500">{fmtInt(total)} contacts</span>
      </form>

      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <Th>ID</Th><Th>Name</Th><Th>Email / phone</Th><Th>Lifecycle</Th><Th>Sources</Th>
              <Th className="text-right">Purchases</Th><Th className="text-right">Spend</Th><Th>Last activity</Th><Th>Consent</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.contact_id} className="hover:bg-wine-50/50">
                <Td><Link className="font-mono text-wine-700 underline" href={`/contacts/${r.contact_id}`}>{contactCode(r.contact_id)}</Link></Td>
                <Td>
                  <Link href={`/contacts/${r.contact_id}`} className="hover:underline">
                    {r.first_name || r.last_name ? `${r.first_name ?? ""} ${r.last_name ?? ""}` : <span className="text-stone-400">no name</span>}
                  </Link>
                </Td>
                <Td className="text-stone-600">
                  <div>{r.email_norm ?? <span className="text-stone-400">no email</span>}</div>
                  <div className="text-xs">{r.phone_norm ?? ""}{r.loyalty_card ? ` · ${r.loyalty_card}` : ""}</div>
                </Td>
                <Td><Badge tone={LIFECYCLE_TONE[r.lifecycle_stage]}>{r.lifecycle_stage}</Badge></Td>
                <Td><div className="flex flex-wrap gap-1">{(r.sources ?? []).map((s: string) => <Badge key={s}>{SOURCE_LABEL[s]}</Badge>)}</div></Td>
                <Td className="text-right tabular-nums">{fmtInt(r.purchase_count)}</Td>
                <Td className="text-right tabular-nums">{fmtEur(r.total_spend_eur)}</Td>
                <Td className="whitespace-nowrap">{fmtDate(r.last_interaction_at)}</Td>
                <Td><div className="flex gap-1"><ConsentBadge channel="email" granted={r.email_granted} /><ConsentBadge channel="sms" granted={r.sms_granted} /></div></Td>
              </tr>
            ))}
            {!rows.length && (
              <tr><Td className="py-8 text-center text-stone-500" >No contact matches.</Td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <span className="text-stone-500">Page {page} of {pages}</span>
        <div className="flex gap-2">
          {page > 1 && <Link className="rounded border border-stone-300 bg-white px-3 py-1" href={link(page - 1)}>← Previous</Link>}
          {page < pages && <Link className="rounded border border-stone-300 bg-white px-3 py-1" href={link(page + 1)}>Next →</Link>}
        </div>
      </div>
    </div>
  );
}
