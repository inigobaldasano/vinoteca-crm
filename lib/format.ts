const eur = new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR" });
const int = new Intl.NumberFormat("en-GB");

export const fmtEur = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : eur.format(Number(v));

export const fmtInt = (v: unknown) =>
  v === null || v === undefined ? "—" : int.format(Number(v));

export const fmtPct = (num: unknown, den: unknown) => {
  const n = Number(num), d = Number(den);
  if (!d) return "—";
  return `${((n / d) * 100).toFixed(1)}%`;
};

export const fmtDate = (v: unknown) => {
  if (!v) return "—";
  const d = v instanceof Date ? v : new Date(String(v));
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Europe/Madrid" });
};

export const contactCode = (id: unknown) => `C-${String(id).padStart(4, "0")}`;

export const SOURCE_LABEL: Record<string, string> = {
  online_orders: "Online shop",
  store_tickets: "Till (store)",
  tastings: "Tastings",
};
