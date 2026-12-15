import { describe, expect, it } from "vitest";
import type { PlaceId } from "../src/kernel/house";
import { formatEuros } from "../src/ui/format";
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
type Diff = {
  improved: PlaceId[];
  full: PlaceId[];
  worsened: PlaceId[];
  deltaCents: number;
  gapClosed?: { place: PlaceId; amountCents: number } | null;
  sameForLess?: boolean;
};
const line = (d: Diff | null, names = { base: "Basis", rival: "Komfort" }) =>
  compareLine(d === null ? null : { gapClosed: null, sameForLess: false, ...d }, LABELS, formatEuros, names).replaceAll(
    "\u00a0",
    " ",
  );

describe("compareLine", () => {
  it("a rival that lights nothing more but darkens a room says so", () => {
    expect(line({ improved: [], full: [], worsened: ["keller"], deltaCents: -500 })).toBe(
      "Für das, was Sie haben, zahlt Komfort nicht mehr als Basis. Dafür wird Keller dunkler.",
    );
  });
  it("says what the extra money lights up", () => {
    expect(
      line({
        improved: ["kueche", "flur", "keller"],
        full: ["kueche", "flur", "keller"],
        worsened: [],
        deltaCents: 3120,
      }),
    ).toBe("+31 € im Jahr: Küche, Flur und Keller werden hell.");
  });

  it("uses the singular for one room, and names partial cover", () => {
    expect(line({ improved: ["keller", "flur"], full: ["keller"], worsened: [], deltaCents: 3120 })).toBe(
      "+31 € im Jahr: Keller wird hell, Flur wird teilweise hell.",
    );
    expect(line({ improved: ["kueche", "flur"], full: [], worsened: [], deltaCents: 100 })).toBe(
      "+1 € im Jahr: Küche und Flur werden teilweise hell.",
    );
  });

  it("says when the better tariff is cheaper or costs the same", () => {
    expect(line({ improved: ["kueche"], full: ["kueche"], worsened: [], deltaCents: -3120 })).toBe(
      "31 € günstiger im Jahr, und Küche wird hell.",
    );
    expect(line({ improved: ["kueche"], full: ["kueche"], worsened: [], deltaCents: 0 })).toBe(
      "Gleicher Preis, und Küche wird hell.",
    );
  });

  it("says what gets darker", () => {
    expect(line({ improved: ["keller"], full: ["keller"], worsened: ["cafe"], deltaCents: 500 })).toBe(
      "+5 € im Jahr: Keller wird hell. Dafür wird Café dunkler.",
    );
    expect(line({ improved: ["keller"], full: ["keller"], worsened: ["cafe", "dach"], deltaCents: 500 })).toBe(
      "+5 € im Jahr: Keller wird hell. Dafür werden Café und Dach dunkler.",
    );
  });

  it("says no comparison is chosen when the person picked none, never that nothing better exists", () => {
    expect(compareLine("off", LABELS, formatEuros, { base: "A", rival: "B" })).toBe("Kein Vergleich gewählt.");
  });

  it("says that the rival pays no more for what you have", () => {
    expect(line({ improved: [], full: [], worsened: [], deltaCents: 500 })).toBe(
      "Für das, was Sie haben, zahlt Komfort nicht mehr als Basis.",
    );
  });

  it("says when the rival pays the same and costs less", () => {
    expect(line({ improved: [], full: [], worsened: [], deltaCents: -4050, sameForLess: true })).toBe(
      "Komfort zahlt für das, was Sie haben, genauso viel und kostet 40 € weniger im Jahr.",
    );
  });

  it("says when nothing better exists", () => {
    expect(line(null)).toBe("Kein anderer Tarif deckt mehr ab, ohne woanders weniger zu zahlen.");
  });
});
