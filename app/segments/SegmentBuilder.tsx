"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { previewSegment, saveSegment } from "./actions";
import { cleanCriteria, describeCriteria, LIFECYCLES, STYLES, type Criteria } from "@/lib/criteria";

type Preview = Awaited<ReturnType<typeof previewSegment>>;

const num = (v: string) => (v === "" ? undefined : Number(v));

export default function SegmentBuilder({ initial, initialName }: { initial: Criteria; initialName?: string }) {
  const [c, setC] = useState<Criteria>(initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, startTransition] = useTransition();
  const clean = cleanCriteria(c);
  const key = JSON.stringify(clean);

  useEffect(() => {
    const t = setTimeout(() => {
      startTransition(async () => setPreview(await previewSegment(JSON.parse(key))));
    }, 250);
    return () => clearTimeout(t);
  }, [key]);

  const set = (patch: Partial<Criteria>) => setC((prev) => ({ ...prev, ...patch }));
  const toggleStage = (s: string) => {
    const cur = new Set(c.lifecycle ?? []);
    if (cur.has(s)) cur.delete(s); else cur.add(s);
    set({ lifecycle: [...cur] });
  };
  const exportHref = `/segments/export?criteria=${encodeURIComponent(key)}&name=${encodeURIComponent(initialName ?? "custom segment")}`;
  const field = "rounded border border-stone-300 px-2 py-1 text-sm w-24";

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4 rounded-lg border border-stone-200 bg-white p-5 text-sm">
        <div className="flex flex-wrap items-center gap-4">
          <span className="w-44 text-stone-500">Channel</span>
          {(["email", "sms"] as const).map((ch) => (
            <label key={ch} className="flex items-center gap-1.5">
              <input type="radio" checked={c.channel === ch} onChange={() => set({ channel: ch })} /> {ch}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="w-44 text-stone-500">Lifecycle (any of)</span>
          {LIFECYCLES.map((s) => (
            <label key={s} className="flex items-center gap-1.5">
              <input type="checkbox" checked={c.lifecycle?.includes(s) ?? false} onChange={() => toggleStage(s)} /> {s}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">Bought in the last</span>
          <input type="number" min={1} className={field} value={c.purchased_within_months ?? ""} onChange={(e) => set({ purchased_within_months: num(e.target.value) })} /> months
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">No interaction for at least</span>
          <input type="number" min={1} className={field} value={c.no_interaction_for_months ?? ""} onChange={(e) => set({ no_interaction_for_months: num(e.target.value) })} /> months
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">Total spend at least</span>
          € <input type="number" min={0} className={field} value={c.min_total_spend ?? ""} onChange={(e) => set({ min_total_spend: num(e.target.value) })} />
          <label className="ml-4 flex items-center gap-1.5">
            <input type="checkbox" checked={c.top_decile ?? false} onChange={(e) => set({ top_decile: e.target.checked || undefined })} /> top 10% by spend only
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">Preferred style</span>
          <select className="rounded border border-stone-300 px-2 py-1" value={c.preferred_style ?? ""} onChange={(e) => set({ preferred_style: e.target.value || undefined })}>
            <option value="">any</option>
            {STYLES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">First seen through</span>
          <select className="rounded border border-stone-300 px-2 py-1" value={c.acquired_via ?? ""} onChange={(e) => set({ acquired_via: e.target.value || undefined })}>
            <option value="">any source</option>
            <option value="online_orders">online shop</option>
            <option value="store_tickets">till (store)</option>
            <option value="tastings">tastings</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">Attended a tasting</span>
          <select className="rounded border border-stone-300 px-2 py-1"
                  value={c.attended_tasting === undefined ? "" : String(c.attended_tasting)}
                  onChange={(e) => set({ attended_tasting: e.target.value === "" ? undefined : e.target.value === "true" })}>
            <option value="">doesn&apos;t matter</option><option value="true">yes</option><option value="false">no</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-44 text-stone-500">Exactly one purchase, made</span>
          <input type="number" min={0} className={field} value={c.single_purchase_between_days?.[0] ?? ""}
                 onChange={(e) => set({ single_purchase_between_days: e.target.value === "" ? undefined : [Number(e.target.value), c.single_purchase_between_days?.[1] ?? Number(e.target.value) + 30] })} />
          to
          <input type="number" min={0} className={field} value={c.single_purchase_between_days?.[1] ?? ""}
                 onChange={(e) => set({ single_purchase_between_days: e.target.value === "" ? undefined : [c.single_purchase_between_days?.[0] ?? 0, Number(e.target.value)] })} />
          days ago
        </div>
        <div className="rounded bg-stone-50 p-3 text-xs text-stone-600">
          There is no consent tick-box here on purpose. Consent and a valid address for the chosen channel are applied inside
          the database function every count and export goes through, so nobody who has not opted in can reach any audience.
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-wine-100 bg-wine-50 p-5">
          <div className="text-xs font-medium uppercase tracking-wide text-wine-700">Live audience</div>
          <div className={`mt-1 text-4xl font-semibold tabular-nums text-wine-900 ${pending ? "opacity-50" : ""}`}>
            {preview ? preview.total.toLocaleString("en-GB") : "…"}
          </div>
          <div className="text-sm text-wine-900">people{preview && preview.total > 0 ? ` · ${preview.control} would fall in the 10% control group if used as a journey` : ""}</div>
          <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-wine-900">
            {describeCriteria(clean).map((d) => <li key={d}>{d}</li>)}
          </ul>
          <div className="mt-4 flex gap-2">
            <a href={exportHref} className="rounded bg-wine-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-wine-900">
              Export CSV ({preview?.total ?? "…"} rows)
            </a>
          </div>
        </div>

        {preview && preview.sample.length > 0 && (
          <div className="rounded-lg border border-stone-200 bg-white p-4 text-sm">
            <div className="mb-2 text-xs font-medium uppercase tracking-wide text-stone-500">First {preview.sample.length} by spend</div>
            <ul className="space-y-1">
              {preview.sample.map((s) => (
                <li key={s.contact_id} className="flex justify-between gap-2">
                  <Link className="truncate text-wine-700 underline" href={`/contacts/${s.contact_id}`}>{s.name || `C-${s.contact_id}`}</Link>
                  <span className="whitespace-nowrap text-stone-500">{s.lifecycle_stage} · €{s.total_spend_eur.toFixed(0)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <form action={saveSegment} className="space-y-2 rounded-lg border border-stone-200 bg-white p-4 text-sm">
          <div className="text-xs font-medium uppercase tracking-wide text-stone-500">Save this rule</div>
          <input type="hidden" name="criteria" value={key} />
          <input name="name" required maxLength={80} placeholder="Segment name" className="w-full rounded border border-stone-300 px-2 py-1.5" />
          <input name="description" maxLength={400} placeholder="What it is for (optional)" className="w-full rounded border border-stone-300 px-2 py-1.5" />
          <button className="rounded border border-wine-700 px-3 py-1.5 font-medium text-wine-700 hover:bg-wine-50">Save definition</button>
          <p className="text-xs text-stone-500">Saves the rule, not the people. Reopen it next month and the count will have moved.</p>
        </form>
      </div>
    </div>
  );
}
