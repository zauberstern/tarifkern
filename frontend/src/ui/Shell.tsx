import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { lang, switchLang, t } from "../i18n";

const nav = [
  { to: "/", label: t("Vergleich") },
  { to: "/vertraege", label: t("Verträge") },
];

/** Page frame: wordmark, two destinations, the language switch, and the standing note that this is a demo. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 sm:px-8">
      <header className="flex items-baseline justify-between gap-4 border-b border-line py-5">
        <Link to="/" className="font-mono text-sm uppercase tracking-[0.18em] text-ink">
          TarifKern
        </Link>
        <nav aria-label={t("Hauptnavigation")} className="flex items-baseline gap-5 text-sm">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                `underline-offset-4 hover:underline ${isActive ? "text-ink underline" : "text-muted"}`
              }
            >
              {item.label}
            </NavLink>
          ))}
          {/* Names the other language in that language, so a reader who needs it can find it. */}
          <button
            type="button"
            lang={lang === "de" ? "en" : "de"}
            onClick={() => switchLang(lang === "de" ? "en" : "de")}
            className="font-mono text-xs uppercase tracking-[0.18em] text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            {lang === "de" ? "English" : "Deutsch"}
          </button>
        </nav>
      </header>
      {/* At least one screen high: the footer starts below the fold, so content that loads later never moves it in view. */}
      <main className="min-h-dvh flex-1 py-8 sm:py-12">{children}</main>
      <footer className="border-t border-line py-5 font-mono text-xs text-muted">
        {t("Versicherer und Tarife sind erfunden")} · {t("Daten:")}{" "}
        {SOURCES.map(([short, citation], i) => (
          <span key={short}>
            {i === 0 ? "" : ", "}
            <abbr title={citation} className="cursor-help no-underline">
              {short}
            </abbr>
          </span>
        ))}{" "}
        · {t("kein Versicherungsvermittler")} ·{" "}
        <Link to="/status" className="underline underline-offset-4">
          {t("Systemstatus")}
        </Link>
      </footer>
    </div>
  );
}

/** Where the real figures come from: a short name, the full citation on hover. */
const SOURCES = [
  ["DWD", t("Deutscher Wetterdienst, Starkregen KOSTRA-DWD-2020 (CC BY 4.0)")],
  ["BKA", t("Bundeskriminalamt, Polizeiliche Kriminalstatistik 2025, Wohnungseinbruch nach Kreisen")],
  ["Zensus", t("Statistische Ämter des Bundes und der Länder, Zensus 2022")],
  ["BaFin", t("BaFin, Beschwerdestatistik 2025")],
  ["GDV", t("GDV-Musterbedingungen VHB 2022, VGB 2022 und AVB PHV")],
  ["OpenStreetMap", t("Postleitzahlgebiete © OpenStreetMap-Mitwirkende (ODbL)")],
  ["GeoNames", t("Postleitzahlen und Kreise: GeoNames (CC BY 4.0)")],
] as const;

export function PageTitle({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <div>
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted">{eyebrow}</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
      {lead === undefined ? null : <p className="mt-3 max-w-prose text-muted">{lead}</p>}
    </div>
  );
}

export const buttonPrimary =
  "inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 text-sm font-medium text-paper transition-colors hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50";
export const buttonQuiet =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-line bg-card px-4 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50";
export const fieldInput =
  "mt-1.5 block min-h-11 w-full rounded-md border border-line bg-card px-3 text-base text-ink placeholder:text-muted focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink aria-[invalid=true]:border-bad";
