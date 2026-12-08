// Segment criteria: the only thing a segment stores. The app never builds
// SQL from these; it hands the cleaned JSON to segment_members() in the
// database, which also applies consent. Consent is deliberately NOT a field.

export type Criteria = {
  channel: "email" | "sms";
  lifecycle?: string[];
  purchased_within_months?: number;
  no_interaction_for_months?: number;
  min_total_spend?: number;
  top_decile?: boolean;
  preferred_style?: string;
  acquired_via?: string;
  attended_tasting?: boolean;
  single_purchase_between_days?: [number, number];
};

export const LIFECYCLES = ["prospect", "customer", "repeat", "lapsed"] as const;
export const STYLES = ["tinto", "blanco", "espumoso", "rosado", "generoso", "dulce"] as const;
export const SOURCES = ["online_orders", "store_tickets", "tastings"] as const;

const posInt = (v: unknown, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 && n <= max ? n : undefined;
};

/** Whitelist every key and type. Anything unexpected is dropped. */
export function cleanCriteria(input: unknown): Criteria {
  const raw = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const c: Criteria = { channel: raw.channel === "sms" ? "sms" : "email" };
  if (Array.isArray(raw.lifecycle)) {
    const l = raw.lifecycle.filter((x): x is string => (LIFECYCLES as readonly string[]).includes(String(x)));
    if (l.length) c.lifecycle = l;
  }
  const pw = posInt(raw.purchased_within_months, 120);
  if (pw) c.purchased_within_months = pw;
  const ni = posInt(raw.no_interaction_for_months, 120);
  if (ni) c.no_interaction_for_months = ni;
  const ms = Number(raw.min_total_spend);
  if (Number.isFinite(ms) && ms > 0 && ms < 1_000_000) c.min_total_spend = ms;
  if (raw.top_decile === true) c.top_decile = true;
  if ((STYLES as readonly string[]).includes(String(raw.preferred_style))) c.preferred_style = String(raw.preferred_style);
  if ((SOURCES as readonly string[]).includes(String(raw.acquired_via))) c.acquired_via = String(raw.acquired_via);
  if (raw.attended_tasting === true || raw.attended_tasting === false) c.attended_tasting = raw.attended_tasting;
  if (Array.isArray(raw.single_purchase_between_days) && raw.single_purchase_between_days.length === 2) {
    const a = Math.floor(Number(raw.single_purchase_between_days[0]));
    const b = Math.floor(Number(raw.single_purchase_between_days[1]));
    if (Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= a && b <= 3650) c.single_purchase_between_days = [a, b];
  }
  return c;
}

/** Plain-English version of a rule, for the screen and the CSV header. */
export function describeCriteria(c: Criteria): string[] {
  const out: string[] = [];
  if (c.lifecycle?.length) out.push(`lifecycle is ${c.lifecycle.join(" or ")}`);
  if (c.purchased_within_months) out.push(`bought in the last ${c.purchased_within_months} months`);
  if (c.no_interaction_for_months) out.push(`no order, ticket or tasting for ${c.no_interaction_for_months}+ months`);
  if (c.min_total_spend) out.push(`spent at least €${c.min_total_spend}`);
  if (c.top_decile) out.push(`top 10% of buyers by spend`);
  if (c.preferred_style) out.push(`prefers ${c.preferred_style}`);
  if (c.acquired_via) out.push(`first seen through ${c.acquired_via.replace("_", " ")}`);
  if (c.attended_tasting === true) out.push(`attended a tasting`);
  if (c.attended_tasting === false) out.push(`never attended a tasting`);
  if (c.single_purchase_between_days)
    out.push(`exactly one purchase, made ${c.single_purchase_between_days[0]}–${c.single_purchase_between_days[1]} days ago`);
  out.push(
    c.channel === "sms"
      ? "has a valid mobile AND current SMS consent (always applied)"
      : "has a valid email AND current email consent (always applied)"
  );
  return out;
}
