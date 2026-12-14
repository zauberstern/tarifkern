import type { RiskPayload } from "../transport/quoteSearch";
import { formatCents } from "../ui/format";
import { BUILD_YEAR, HOUSEHOLD, LINE } from "../ui/text";

const deductible = (cents: number): string => (cents > 0 ? `, Selbstbeteiligung ${formatCents(cents)}` : "");
const elementar = (on: boolean): string => (on ? ", mit Elementarschutz" : ", ohne Elementarschutz");

/** The page heading's eyebrow and lead for a risk, in the words of its line. */
export function describeRisk(risk: RiskPayload): { eyebrow: string; lead: string } {
  switch (risk.line) {
    case "hausrat":
      return {
        eyebrow: `${LINE.hausrat} · ${risk.plz} · ${risk.area} m²`,
        lead: `Versicherungssumme ${formatCents(risk.sum)}${deductible(risk.deductible)}${elementar(risk.elementar)}.`,
      };
    case "wohngebaeude":
      return {
        eyebrow: `${LINE.wohngebaeude} · ${risk.plz} · ${risk.area} m²`,
        lead: `Baujahr ${BUILD_YEAR[risk.variant] ?? risk.variant}, gleitender Neuwert${deductible(risk.deductible)}${elementar(risk.elementar)}.`,
      };
    case "privathaftpflicht":
      return {
        eyebrow: `${LINE.privathaftpflicht} · ${HOUSEHOLD[risk.variant] ?? risk.variant}`,
        lead: `Deckungssumme ${formatCents(risk.sum)}${deductible(risk.deductible)}.`,
      };
  }
}
