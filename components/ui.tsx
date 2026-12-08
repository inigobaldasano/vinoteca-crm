import type { ReactNode } from "react";

export function PageTitle({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h1>
      {sub && <p className="mt-1 max-w-3xl text-sm text-stone-600">{sub}</p>}
    </div>
  );
}

export function Card({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-stone-200 bg-white p-5 ${className}`}>
      {title && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{value}</div>
      {sub && <div className="mt-1 text-xs text-stone-500">{sub}</div>}
    </div>
  );
}

const TONES = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  red: "bg-rose-50 text-rose-800 ring-rose-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  grey: "bg-stone-100 text-stone-700 ring-stone-200",
  wine: "bg-wine-50 text-wine-700 ring-wine-100",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
} as const;

export function Badge({ children, tone = "grey" }: { children: ReactNode; tone?: keyof typeof TONES }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export const LIFECYCLE_TONE: Record<string, keyof typeof TONES> = {
  prospect: "blue",
  customer: "wine",
  repeat: "green",
  lapsed: "grey",
};

export function ConsentBadge({ channel, granted }: { channel: string; granted: boolean | null }) {
  if (granted === true) return <Badge tone="green">{channel} ✓</Badge>;
  if (granted === false) return <Badge tone="red">{channel} unsubscribed</Badge>;
  return <Badge tone="grey">{channel} —</Badge>;
}

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <th className={`border-b border-stone-200 px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-stone-500 ${className}`}>{children}</th>;
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`border-b border-stone-100 px-3 py-2 align-top ${className}`}>{children}</td>;
}
