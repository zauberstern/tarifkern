import { describe, expect, it } from "vitest";
import type { PlaceId } from "../src/kernel/house";
import { formatCents } from "../src/ui/format";
import { compareLine } from "../src/ui/HouseCompare";

const LABELS: Record<PlaceId, string> = {
  dach: "Dach",
  terrasse: "Wohnzimmer",
  kueche: "Küche",
  flur: "Flur",
  bad: "Bad",
  keller: "Keller",
  cafe: "Café",
};
const line = (d: { improved: PlaceId[]; full: PlaceId[]; worsened: PlaceId[]; deltaCents: number } | null) =>
  compareLine(d, LABELS, formatCents).replaceAll("\u00a0", " ");

describe("compareLine", () => {
  it("says what the extra money lights up", () => {
    expect(
      line({
        improved: ["kueche", "flur", "keller"],
        full: ["kueche", "flur", "keller"],
        worsened: [],
        deltaCents: 3120,
      }),
    ).toBe("+31,20 € im Jahr: Küche, Flur und Keller werden hell.");
  });

  it("uses the singular for one room, and names partial cover", () => {
    expect(line({ improved: ["keller", "flur"], full: ["keller"], worsened: [], deltaCents: 3120 })).toBe(
      "+31,20 € im Jahr: Keller wird hell, Flur wird teilweise hell.",
    );
    expect(line({ improved: ["kueche", "flur"], full: [], worsened: [], deltaCents: 100 })).toBe(
      "+1,00 € im Jahr: Küche und Flur werden teilweise hell.",
    );
  });

  it("says when the better tariff is cheaper or costs the same", () => {
    expect(line({ improved: ["kueche"], full: ["kueche"], worsened: [], deltaCents: -3120 })).toBe(
      "31,20 € günstiger im Jahr, und Küche wird hell.",
    );
    expect(line({ improved: ["kueche"], full: ["kueche"], worsened: [], deltaCents: 0 })).toBe(
      "Gleicher Preis, und Küche wird hell.",
    );
  });

  it("says what gets darker", () => {
    expect(line({ improved: ["keller"], full: ["keller"], worsened: ["cafe"], deltaCents: 500 })).toBe(
      "+5,00 € im Jahr: Keller wird hell. Dafür wird Café dunkler.",
    );
    expect(line({ improved: ["keller"], full: ["keller"], worsened: ["cafe", "dach"], deltaCents: 500 })).toBe(
      "+5,00 € im Jahr: Keller wird hell. Dafür werden Café und Dach dunkler.",
    );
  });

  it("says when no room gets lighter", () => {
    expect(line({ improved: [], full: [], worsened: ["cafe"], deltaCents: 500 })).toBe(
      "+5,00 € im Jahr: kein Raum wird heller. Dafür wird Café dunkler.",
    );
  });

  it("says no comparison is chosen when the person picked none, never that nothing better exists", () => {
    expect(compareLine("off", LABELS, formatCents)).toBe("Kein Vergleich gewählt.");
  });

  it("says when nothing better exists", () => {
    expect(line(null)).toBe("Kein anderer Tarif deckt mehr ab, ohne woanders weniger zu zahlen.");
  });
});
