import { dbAction } from "@/lib/db";
import { cleanCriteria } from "@/lib/criteria";

// CSV export of a segment. Only the fields a campaign needs: who (ID), how to
// greet them (first name), where to send (email OR mobile, by channel) and
// what to say (preferred style, price band). No surname, postcode, spend or
// history: a campaign tool does not need them, so they do not leave the CRM.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const sql = dbAction();
  let name = url.searchParams.get("name") ?? "segment";
  let raw: unknown = {};

  const id = Number(url.searchParams.get("id"));
  if (Number.isSafeInteger(id) && id > 0) {
    const [s] = await sql`select name, criteria from segment where segment_id = ${id}`;
    if (!s) return new Response("Segment not found", { status: 404 });
    name = s.name;
    raw = s.criteria;
  } else {
    try { raw = JSON.parse(url.searchParams.get("criteria") ?? "{}"); } catch { raw = {}; }
  }

  const criteria = cleanCriteria(raw);
  const rows = await sql`
    select contact_id, first_name, email, phone, preferred_style, price_band
    from segment_members(${sql.json(criteria)})`;

  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const address = criteria.channel === "sms" ? "mobile" : "email";
  const lines = [
    ["contact_id", "first_name", address, "preferred_style", "price_band"].join(","),
    ...rows.map((r) =>
      [r.contact_id, r.first_name, criteria.channel === "sms" ? r.phone : r.email, r.preferred_style, r.price_band].map(esc).join(",")
    ),
  ];
  const slug = name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "segment";
  return new Response(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-${rows.length}-rows.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
