import { t } from "../i18n";
import type { RiskPayload } from "../transport/quoteSearch";
import { formatCents } from "../ui/format";
import { BUILD_YEAR, HOUSEHOLD, LINE } from "../ui/text";

const deductible = (cents: number): string =>
  cents > 0 ? t(", Selbstbeteiligung {amount}", { amount: formatCents(cents) }) : "";
const elementar = (on: boolean): string => (on ? t(", mit Elementarschutz") : t(", ohne Elementarschutz"));

/** The page heading's eyebrow and lead for a risk, in the words of its line. */
export function describeRisk(risk: RiskPayload): { eyebrow: string; lead: string } {
  switch (risk.line) {
    case "hausrat":
      return {
        eyebrow: `${LINE.hausrat} · ${risk.plz} · ${risk.area} m²`,
        lead: t("Versicherungssumme {sum}{deductible}{elementar}.", {
          sum: formatCents(risk.sum),
          deductible: deductible(risk.deductible),
          elementar: elementar(risk.elementar),
        }),
      };
    case "wohngebaeude":
      return {
        eyebrow: `${LINE.wohngebaeude} · ${risk.plz} · ${risk.area} m²`,
        lead: t("Baujahr {year}, gleitender Neuwert{deductible}{elementar}.", {
          year: BUILD_YEAR[risk.variant] ?? risk.variant,
          deductible: deductible(risk.deductible),
          elementar: elementar(risk.elementar),
        }),
      };
    case "privathaftpflicht":
      return {
        eyebrow: `${LINE.privathaftpflicht} · ${HOUSEHOLD[risk.variant] ?? risk.variant}`,
        lead: t("Deckungssumme {sum}{deductible}.", {
          sum: formatCents(risk.sum),
          deductible: deductible(risk.deductible),
        }),
      };
  }
}
