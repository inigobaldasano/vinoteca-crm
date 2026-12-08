"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dbAction } from "@/lib/db";
import { cleanCriteria } from "@/lib/criteria";

/** Live count for the builder. Runs the same database function as the export. */
export async function previewSegment(input: unknown) {
  const criteria = cleanCriteria(input);
  const sql = dbAction();
  const [r] = await sql`
    select count(*)::int as total,
           count(*) filter (where journey_group = 'control')::int as control
    from segment_members(${sql.json(criteria)})`;
  const sample = await sql`
    select contact_id, first_name, last_name, lifecycle_stage, preferred_style, total_spend_eur
    from segment_members(${sql.json(criteria)}) limit 8`;
  return {
    total: Number(r.total),
    control: Number(r.control),
    sample: sample.map((s) => ({
      contact_id: Number(s.contact_id),
      name: `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim(),
      lifecycle_stage: String(s.lifecycle_stage),
      preferred_style: s.preferred_style ? String(s.preferred_style) : null,
      total_spend_eur: Number(s.total_spend_eur),
    })),
  };
}

/** Saving stores the RULE as JSON. The list of people is never stored. */
export async function saveSegment(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const description = String(formData.get("description") ?? "").trim().slice(0, 400);
  let parsed: unknown = {};
  try { parsed = JSON.parse(String(formData.get("criteria") ?? "{}")); } catch { parsed = {}; }
  const criteria = cleanCriteria(parsed);
  if (!name) return;
  const sql = dbAction();
  const [row] = await sql`
    insert into segment (name, description, criteria)
    values (${name}, ${description || null}, ${sql.json(criteria)})
    returning segment_id`;
  revalidatePath("/segments");
  redirect(`/segments?id=${row.segment_id}`);
}
