import { lang, t } from "../i18n";
import { formatCents } from "./format";

/** German wording for the codes the server sends. One place, so the screens agree. */
const TIER: Record<string, string> = { basis: t("Basis"), komfort: t("Komfort"), premium: "Premium" };
export const tierName = (tier: string): string => TIER[tier] ?? tier;

export const LINE: Record<string, string> = {
  hausrat: t("Hausrat"),
  wohngebaeude: t("Wohngebäude"),
  privathaftpflicht: t("Privathaftpflicht"),
};

export const BUILD_YEAR: Record<string, string> = {
  vor1949: t("vor 1949"),
  "1949bis1978": t("1949 bis 1978"),
  "1979bis2000": t("1979 bis 2000"),
  ab2001: t("ab 2001"),
};

export const HOUSEHOLD: Record<string, string> = {
  single: "Single",
  paar: t("Paar ohne Kinder"),
  familie: t("Familie mit Kindern"),
};

export const FEATURE: Record<string, string> = {
  glasbruch: t("Glasbruch"),
  fahrraddiebstahl: t("Fahrraddiebstahl"),
  ueberspannung: t("Überspannungsschäden"),
  grobe_fahrlaessigkeit: t("Verzicht auf Kürzung bei grober Fahrlässigkeit"),
  elementar: t("Elementarschäden (Starkregen, Überschwemmung)"),
  aussenversicherung: t("Außenversicherung auf Reisen"),
  wertsachen_erhoeht: t("Erhöhte Grenze für Wertsachen"),
};

export const OBJECTIVE: Record<string, string> = {
  price: t("Preis"),
  coverage: t("Leistung"),
  traps: t("Hinweise"),
  deductible: t("Selbstbeteiligung"),
};

export const EXPLAIN: Record<string, string> = {
  gross: t("Jahresbeitrag"),
  net: t("Nettobeitrag"),
  insurance_tax: t("Versicherungsteuer"),
  fire_tax: t("Feuerschutzsteuer"),
  base: t("Grundbeitrag laut Tarif"),
  sum_insured: t("Versicherungssumme je m²"),
  burglary: t("Einbruchrisiko am Wohnort"),
  rain_class: t("Starkregenklasse"),
  build_year: t("Baujahr"),
  household: t("Haushalt"),
  cover_sum: t("Deckungssumme"),
  elementar: t("Elementarschutz"),
  claims: t("Vorschäden"),
  deductible: t("Selbstbeteiligung"),
};

export const SOURCE: Record<string, string> = {
  tariff: t("Tarif"),
  carrier: t("Angabe des Versicherers"),
  dwd_kostra_2020: "DWD KOSTRA-2020",
  bka_pks_2025: t("BKA Kriminalstatistik"),
  zensus_2022: t("Zensus 2022"),
  verstg: "§ 6 VersStG",
  feuerschstg: "FeuerschStG",
  statute: t("Summe"),
};

export const RAIN: Record<number, { label: string; tone: "good" | "wait" | "bad" }> = {
  1: { label: t("Starkregen: geringe Gefährdung"), tone: "good" },
  2: { label: t("Starkregen: mittlere Gefährdung"), tone: "good" },
  3: { label: t("Starkregen: erhöhte Gefährdung"), tone: "wait" },
  4: { label: t("Starkregen: hohe Gefährdung"), tone: "bad" },
};

export const DEGRADED: Record<string, string> = {
  timeout: t("hat nicht rechtzeitig geantwortet"),
  schema: t("hat eine fehlerhafte Antwort geschickt"),
  circuit_open: t("wird nach wiederholten Fehlern vorübergehend nicht angefragt"),
  unavailable: t("ist gerade nicht erreichbar"),
};

export const CARRIER: Record<string, string> = {
  alpenglimmer: "Alpenglimmer Schutz",
  elbkiesel: "Elbkiesel Versicherung",
  fichtenmoor: "Fichtenmoor Schutzbrief",
  hafenlotse: "Hafenlotse Versicherung",
  kranichfeld: "Kranichfeld Direkt",
  mainbogen: "Mainbogen Assekuranz",
  nordlicht: "Nordlicht Assekuranz",
  silberdistel: "Silberdistel Versicherung",
};

export const CHAOS_MODE: Record<string, string> = {
  off: t("normal"),
  slow: t("langsam"),
  dirty: t("fehlerhaft"),
  flaky: t("fällt aus"),
};

export const ATTEMPT: Record<string, string> = {
  INITIATED: t("Antrag eingegangen"),
  CARRIER_PENDING: t("Wird beim Versicherer eingereicht"),
  BOUND: t("Vertrag besteht"),
  FAILED: t("Nicht zustande gekommen"),
};

export const FAILURE: Record<string, string> = {
  DOUBLE_INSURANCE_OVERLAP: t("Für dieses Risiko besteht im gewählten Zeitraum bereits ein Vertrag (§ 78 VVG)."),
  CARRIER_UNAVAILABLE: t("Der Versicherer war mehrfach nicht erreichbar. Bitte versuchen Sie es später erneut."),
};

const PROBLEM: Record<string, string> = {
  PRICE_DRIFT_DETECTED: t("Das Angebot ist nicht mehr gültig. Bitte vergleichen Sie erneut."),
  DOUBLE_INSURANCE_OVERLAP: t("Für dieses Risiko besteht im gewählten Zeitraum bereits ein Vertrag (§ 78 VVG)."),
  IDEMPOTENCY_CONFLICT: t("Dieser Antrag wurde bereits mit anderen Angaben gesendet. Bitte laden Sie die Seite neu."),
  ADDRESS_RISK_MISMATCH: t("Die Postleitzahl der Anschrift passt nicht zum berechneten Angebot."),
  INVALID_BINDING_REQUEST: t("Bitte prüfen Sie Ihre Angaben."),
  UNKNOWN_PLZ: t("Diese Postleitzahl ist nicht vergeben."),
  INVALID_RISK_PROFILE: t("Bitte prüfen Sie Ihre Angaben."),
  NETWORK: t("Keine Verbindung zum Server. Bitte versuchen Sie es erneut."),
  INVALID_CLAIM_FACTS: t("Bitte prüfen Sie die Angaben zum Schaden."),
  NO_RULES_FOR_TARIFF: t("Für diesen Tarif sind noch keine Regeln hinterlegt."),
  RATE_LIMITED: t("Zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment."),
  CHAOS_BUSY: t("Gerade simulieren viele Besucher Störungen. Bitte versuchen Sie es in ein paar Sekunden erneut."),
};

export const problemText = (errorCode: string): string =>
  PROBLEM[errorCode] ?? t("Das hat nicht funktioniert. Bitte versuchen Sie es erneut.");

export const ADVISORY: Record<string, string> = {
  RISK_INTAKE: t("Angaben zum Risiko aufgenommen"),
  QUOTES_PRESENTED: t("Angebote angezeigt"),
  TRAP_WARNING_SHOWN: t("Hinweis angezeigt"),
  DEDUCTIBLE_ADVICE: t("Empfehlung zur Selbstbeteiligung"),
  CLAUSE_VERDICT: t("Leistungsfrage geprüft"),
  BIND_DECISION: t("Abschluss beantragt"),
};

export const TRAP_TITLE: Record<string, string> = {
  UNDERINSURANCE: t("Unterversicherung"),
  NO_GROSS_NEGLIGENCE_WAIVER: t("Kürzung bei grober Fahrlässigkeit möglich"),
  RENEWAL_ADJUSTMENT: t("Jährliche Anpassung nicht ablehnen"),
  ELEMENTAR_GAP: t("Kein Elementarschutz trotz Starkregengefahr"),
};

/** The full sentence for a warning, with its own figures. */
export function trapBody(code: string, figures: Record<string, number>): string {
  switch (code) {
    case "UNDERINSURANCE": {
      const required = figures.requiredSumCents;
      const ratio = figures.payoutRatioBp;
      return required === undefined || ratio === undefined
        ? t("Die Versicherungssumme liegt unter dem Wert, ab dem der Tarif auf die Anrechnung verzichtet (§ 75 VVG).")
        : t(
            "Der Tarif verzichtet erst ab {required} auf die Anrechnung einer Unterversicherung. Mit Ihrer Summe würde ein Schaden nur zu etwa {percent} % ersetzt (§ 75 VVG).",
            { required: formatCents(required), percent: Math.floor(ratio / 100) },
          );
    }
    case "NO_GROSS_NEGLIGENCE_WAIVER":
      return t(
        "Der Tarif verzichtet nicht auf den Einwand der groben Fahrlässigkeit. Nach einem gekippten Fenster oder einer unbeaufsichtigten Kerze darf der Versicherer die Leistung kürzen (§ 81 VVG).",
      );
    case "RENEWAL_ADJUSTMENT":
      return t("Wer die jährliche Anpassung der Versicherungssumme ablehnt, verliert den Unterversicherungsverzicht.");
    case "ELEMENTAR_GAP":
      return t(
        "An diesem Ort ist die Starkregengefahr erhöht, Überschwemmung und Rückstau sind in dieser Auswahl aber nicht versichert.",
      );
    default:
      return "";
  }
}

const date = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** "2027-02-01" → "01.02.2027" */
export const formatDate = (iso: string): string => date.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

/** 10800 → "× 1,08" */
export const formatFactor = (basisPoints: number): string =>
  `× ${(basisPoints / 10_000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** One word per peril, for the notes on the house. */
export const PERIL_SHORT: Record<string, string> = {
  sturm_hagel: t("Sturm"),
  einbruchdiebstahl: t("Einbruch"),
  brand: t("Brand"),
  fahrraddiebstahl: t("Fahrrad"),
  leitungswasser: t("Leitungswasser"),
  elementar: t("Starkregen"),
};

/** The example claim of each place as one noun, for the compare caption ("gegen einen …"). */
export const PLACE_DAMAGE: Record<string, string> = {
  keller: t("Kellerschaden"),
  bad: t("Wasserschaden"),
  flur: t("Fahrraddiebstahl"),
  cafe: t("Laptopdiebstahl"),
  kueche: t("Küchenbrand"),
  terrasse: t("Einbruch"),
  dach: t("Sturmschaden"),
};
