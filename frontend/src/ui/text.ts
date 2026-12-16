import { formatCents } from "./format";

/** German wording for the codes the server sends. One place, so the screens agree. */
const TIER: Record<string, string> = { basis: "Basis", komfort: "Komfort", premium: "Premium" };
export const tierName = (tier: string): string => TIER[tier] ?? tier;

export const LINE: Record<string, string> = {
  hausrat: "Hausrat",
  wohngebaeude: "Wohngebäude",
  privathaftpflicht: "Privathaftpflicht",
};

export const BUILD_YEAR: Record<string, string> = {
  vor1949: "vor 1949",
  "1949bis1978": "1949 bis 1978",
  "1979bis2000": "1979 bis 2000",
  ab2001: "ab 2001",
};

export const HOUSEHOLD: Record<string, string> = {
  single: "Single",
  paar: "Paar ohne Kinder",
  familie: "Familie mit Kindern",
};

export const FEATURE: Record<string, string> = {
  glasbruch: "Glasbruch",
  fahrraddiebstahl: "Fahrraddiebstahl",
  ueberspannung: "Überspannungsschäden",
  grobe_fahrlaessigkeit: "Verzicht auf Kürzung bei grober Fahrlässigkeit",
  elementar: "Elementarschäden (Starkregen, Überschwemmung)",
  aussenversicherung: "Außenversicherung auf Reisen",
  wertsachen_erhoeht: "Erhöhte Grenze für Wertsachen",
};

export const OBJECTIVE: Record<string, string> = {
  price: "Preis",
  coverage: "Leistung",
  traps: "Hinweise",
  deductible: "Selbstbeteiligung",
};

export const EXPLAIN: Record<string, string> = {
  gross: "Jahresbeitrag",
  net: "Nettobeitrag",
  insurance_tax: "Versicherungsteuer",
  fire_tax: "Feuerschutzsteuer",
  base: "Grundbeitrag laut Tarif",
  sum_insured: "Versicherungssumme je m²",
  burglary: "Einbruchrisiko am Wohnort",
  rain_class: "Starkregenklasse",
  build_year: "Baujahr",
  household: "Haushalt",
  cover_sum: "Deckungssumme",
  elementar: "Elementarschutz",
  claims: "Vorschäden",
  deductible: "Selbstbeteiligung",
};

export const SOURCE: Record<string, string> = {
  tariff: "Tarif",
  carrier: "Angabe des Versicherers",
  dwd_kostra_2020: "DWD KOSTRA-2020",
  bka_pks_2025: "BKA Kriminalstatistik",
  zensus_2022: "Zensus 2022",
  verstg: "§ 6 VersStG",
  feuerschstg: "FeuerschStG",
  statute: "Summe",
};

export const RAIN: Record<number, { label: string; tone: "good" | "wait" | "bad" }> = {
  1: { label: "Starkregen: geringe Gefährdung", tone: "good" },
  2: { label: "Starkregen: mittlere Gefährdung", tone: "good" },
  3: { label: "Starkregen: erhöhte Gefährdung", tone: "wait" },
  4: { label: "Starkregen: hohe Gefährdung", tone: "bad" },
};

export const DEGRADED: Record<string, string> = {
  timeout: "hat nicht rechtzeitig geantwortet",
  schema: "hat eine fehlerhafte Antwort geschickt",
  circuit_open: "wird nach wiederholten Fehlern vorübergehend nicht angefragt",
  unavailable: "ist gerade nicht erreichbar",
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
  off: "normal",
  slow: "langsam",
  dirty: "fehlerhaft",
  flaky: "fällt aus",
};

export const ATTEMPT: Record<string, string> = {
  INITIATED: "Antrag eingegangen",
  CARRIER_PENDING: "Wird beim Versicherer eingereicht",
  BOUND: "Vertrag besteht",
  FAILED: "Nicht zustande gekommen",
};

export const FAILURE: Record<string, string> = {
  DOUBLE_INSURANCE_OVERLAP: "Für dieses Risiko besteht im gewählten Zeitraum bereits ein Vertrag (§ 78 VVG).",
  CARRIER_UNAVAILABLE: "Der Versicherer war mehrfach nicht erreichbar. Bitte versuchen Sie es später erneut.",
};

const PROBLEM: Record<string, string> = {
  PRICE_DRIFT_DETECTED: "Das Angebot ist nicht mehr gültig. Bitte vergleichen Sie erneut.",
  DOUBLE_INSURANCE_OVERLAP: "Für dieses Risiko besteht im gewählten Zeitraum bereits ein Vertrag (§ 78 VVG).",
  IDEMPOTENCY_CONFLICT: "Dieser Antrag wurde bereits mit anderen Angaben gesendet. Bitte laden Sie die Seite neu.",
  ADDRESS_RISK_MISMATCH: "Die Postleitzahl der Anschrift passt nicht zum berechneten Angebot.",
  INVALID_BINDING_REQUEST: "Bitte prüfen Sie Ihre Angaben.",
  UNKNOWN_PLZ: "Diese Postleitzahl ist nicht vergeben.",
  INVALID_RISK_PROFILE: "Bitte prüfen Sie Ihre Angaben.",
  NETWORK: "Keine Verbindung zum Server. Bitte versuchen Sie es erneut.",
  INVALID_CLAIM_FACTS: "Bitte prüfen Sie die Angaben zum Schaden.",
  NO_RULES_FOR_TARIFF: "Für diesen Tarif sind noch keine Regeln hinterlegt.",
  RATE_LIMITED: "Zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment.",
  CHAOS_BUSY: "Gerade simulieren viele Besucher Störungen. Bitte versuchen Sie es in ein paar Sekunden erneut.",
};

export const problemText = (errorCode: string): string =>
  PROBLEM[errorCode] ?? "Das hat nicht funktioniert. Bitte versuchen Sie es erneut.";

export const ADVISORY: Record<string, string> = {
  RISK_INTAKE: "Angaben zum Risiko aufgenommen",
  QUOTES_PRESENTED: "Angebote angezeigt",
  TRAP_WARNING_SHOWN: "Hinweis angezeigt",
  DEDUCTIBLE_ADVICE: "Empfehlung zur Selbstbeteiligung",
  CLAUSE_VERDICT: "Leistungsfrage geprüft",
  BIND_DECISION: "Abschluss beantragt",
};

export const TRAP_TITLE: Record<string, string> = {
  UNDERINSURANCE: "Unterversicherung",
  NO_GROSS_NEGLIGENCE_WAIVER: "Kürzung bei grober Fahrlässigkeit möglich",
  RENEWAL_ADJUSTMENT: "Jährliche Anpassung nicht ablehnen",
  ELEMENTAR_GAP: "Kein Elementarschutz trotz Starkregengefahr",
};

/** The full sentence for a warning, with its own figures. */
export function trapBody(code: string, figures: Record<string, number>): string {
  switch (code) {
    case "UNDERINSURANCE": {
      const required = figures.requiredSumCents;
      const ratio = figures.payoutRatioBp;
      const percent = ratio === undefined ? "" : `${Math.floor(ratio / 100)} %`;
      return required === undefined || ratio === undefined
        ? "Die Versicherungssumme liegt unter dem Wert, ab dem der Tarif auf die Anrechnung verzichtet (§ 75 VVG)."
        : `Der Tarif verzichtet erst ab ${formatCents(required)} auf die Anrechnung einer Unterversicherung. Mit Ihrer Summe würde ein Schaden nur zu etwa ${percent} ersetzt (§ 75 VVG).`;
    }
    case "NO_GROSS_NEGLIGENCE_WAIVER":
      return "Der Tarif verzichtet nicht auf den Einwand der groben Fahrlässigkeit. Nach einem gekippten Fenster oder einer unbeaufsichtigten Kerze darf der Versicherer die Leistung kürzen (§ 81 VVG).";
    case "RENEWAL_ADJUSTMENT":
      return "Wer die jährliche Anpassung der Versicherungssumme ablehnt, verliert den Unterversicherungsverzicht.";
    case "ELEMENTAR_GAP":
      return "An diesem Ort ist die Starkregengefahr erhöht, Überschwemmung und Rückstau sind in dieser Auswahl aber nicht versichert.";
    default:
      return "";
  }
}

const date = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

/** "2027-02-01" → "01.02.2027" */
export const formatDate = (iso: string): string => date.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

/** 10800 → "× 1,08" */
export const formatFactor = (basisPoints: number): string =>
  `× ${(basisPoints / 10_000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

/** One word per peril, for the notes on the house. */
export const PERIL_SHORT: Record<string, string> = {
  sturm_hagel: "Sturm",
  einbruchdiebstahl: "Einbruch",
  brand: "Brand",
  fahrraddiebstahl: "Fahrrad",
  leitungswasser: "Leitungswasser",
  elementar: "Starkregen",
};

/** The example claim of each place as one noun, for the compare caption ("gegen einen …"). */
export const PLACE_DAMAGE: Record<string, string> = {
  keller: "Kellerschaden",
  bad: "Wasserschaden",
  flur: "Fahrraddiebstahl",
  cafe: "Laptopdiebstahl",
  kueche: "Küchenbrand",
  terrasse: "Einbruch",
  dach: "Sturmschaden",
};
