import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vinoteca El Sarmiento · CRM",
  description: "A small CRM for an invented Madrid wine shop: one person, one identifier, three sources. Synthetic data only.",
};

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/contacts", label: "Contacts" },
  { href: "/segments", label: "Segments" },
  { href: "/quality", label: "Data quality" },
  { href: "/identity", label: "Identity rule" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="text-lg font-semibold text-wine-700">Vinoteca El Sarmiento</span>
              <span className="text-sm text-stone-500">CRM</span>
            </Link>
            <nav className="flex flex-wrap gap-1 text-sm">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="rounded px-3 py-1.5 text-stone-700 hover:bg-wine-50 hover:text-wine-700">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">{children}</main>
        <footer className="border-t border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-4 text-xs text-stone-500">
            Invented business, invented people. Every name, email (example.com/.org/.net) and phone number here is synthetic.
            ESIC individual project · Build your own CRM · 2026-27.
          </div>
        </footer>
      </body>
    </html>
  );
}
