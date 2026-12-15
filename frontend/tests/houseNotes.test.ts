import { describe, expect, it } from "vitest";
import type { Painted, PlaceId } from "../src/kernel/house";
import { type NoteCandidate, notesToShow, placeNotes } from "../src/kernel/houseNotes";
import { sceneLevel, stake } from "../src/kernel/houseStake";
import { captionText, otherNoteLine, placeNoteLines } from "../src/ui/houseNote";
import { PLACE_DAMAGE } from "../src/ui/text";

const c = (place: PlaceId, paid = false, weightCents = 0): NoteCandidate => ({ place, paid, weightCents });
const none = new Set<PlaceId>();

describe("notesToShow", () => {
  it("wide: every owned room not paid in full, the largest gap first, then in reading order", () => {
    const places = [
      c("dach", true),
      c("kueche", false, 300_000),
      c("flur", false, 120_000),
      c("keller", false, 500_000),
    ];
    expect(notesToShow(places, none, false, null, true)).toEqual(["keller", "kueche", "flur"]);
  });

  it("wide: equal gaps keep the reading order of PLACES", () => {
    const places = [c("keller", false, 100), c("dach", false, 100), c("bad", false, 100)];
    expect(notesToShow(places, none, false, null, true)).toEqual(["dach", "bad", "keller"]);
  });

  it("wide, comparing: only the rooms that change, paid or not", () => {
    const places = [c("dach", true, 0), c("kueche", true, 50_000), c("keller", false, 500_000), c("bad", false, 1)];
    const changed = new Set<PlaceId>(["kueche", "keller"]);
    expect(notesToShow(places, changed, true, null, true)).toEqual(["keller", "kueche"]);
  });

  it("wide: never more than four at once", () => {
    const places = (["dach", "terrasse", "kueche", "flur", "bad", "keller"] as PlaceId[]).map((p, i) =>
      c(p, false, (i + 1) * 100),
    );
    expect(notesToShow(places, none, false, null, true)).toEqual(["keller", "bad", "flur", "kueche"]);
  });

  it("narrow: only the focused room, and none without focus", () => {
    const places = [c("keller", false, 500_000), c("dach", true)];
    expect(notesToShow(places, none, false, null, false)).toEqual([]);
    expect(notesToShow(places, none, false, "dach", false)).toEqual(["dach"]);
    expect(notesToShow(places, new Set<PlaceId>(["keller"]), true, "keller", false)).toEqual(["keller"]);
  });

  it("a focused room shows its note at any width, even paid in full", () => {
    expect(notesToShow([c("dach", true), c("keller", false, 9)], none, false, "dach", true)).toEqual(["dach"]);
  });

  it("never a note for a room the household does not have, focused or not", () => {
    const owned = [c("dach", false, 9)];
    expect(notesToShow(owned, none, false, "keller", false)).toEqual([]);
    expect(notesToShow(owned, none, false, "keller", true)).toEqual([]);
  });
});

describe("placeNotes", () => {
  const box = { w: 400, h: 300 };
  const size = { w: 100, h: 20 };

  it("puts a note above its anchor, centred on it", () => {
    const at = placeNotes({ keller: [200, 200] }, ["keller"], box, { keller: size }, []);
    expect(at.keller).toEqual([150, 200 - 20 - 10]);
  });

  it("moves the second of two overlapping notes up in 8 px steps until it is clear", () => {
    const at = placeNotes(
      { keller: [200, 200], bad: [200, 195] },
      ["keller", "bad"],
      box,
      { keller: size, bad: size },
      // Below both, so no note may step down.
      [{ x: 0, y: 204, w: 400, h: 96 }],
    );
    expect(at.keller).toEqual([150, 170]);
    // Above (165), right and left all overlap 170..190; 8 px up they still do; 16 px up, above is clear.
    expect(at.bad).toEqual([150, 149]);
  });

  it("stands beside its anchor when the room label is right above it", () => {
    const label = { x: 140, y: 162, w: 120, h: 16 };
    const at = placeNotes({ keller: [200, 200] }, ["keller"], box, { keller: size }, [label]);
    expect(at.keller).toEqual([210, 190]);
  });

  it("never covers another note's object", () => {
    const at = placeNotes(
      { keller: [200, 200], bad: [200, 175] },
      ["keller", "bad"],
      box,
      { keller: size, bad: size },
      [],
    );
    const [x, y] = at.keller ?? [0, 0];
    const dot = { x: 197, y: 172, w: 6, h: 6 };
    expect(x < dot.x + dot.w && dot.x < x + size.w && y < dot.y + dot.h && dot.y < y + size.h).toBe(false);
  });

  it("drops a note that would leave the box giving way", () => {
    const at = placeNotes(
      { keller: [200, 50], bad: [200, 45] },
      ["keller", "bad"],
      { w: 220, h: 300 },
      { keller: { w: 220, h: 20 }, bad: { w: 220, h: 20 } },
      [{ x: 0, y: 56, w: 220, h: 244 }],
    );
    expect(at.keller).toBeDefined();
    expect(at.bad).toBeUndefined();
  });

  it("drops a note that would have to rise far from its object", () => {
    const wall = { x: 0, y: 100, w: 400, h: 160 };
    expect(placeNotes({ keller: [200, 210] }, ["keller"], box, { keller: size }, [wall])).toEqual({});
  });

  it("drops a note whose anchor lies outside the box", () => {
    expect(placeNotes({ cafe: [520, 200] }, ["cafe"], box, { cafe: size }, [])).toEqual({});
  });

  it("keeps a note inside the box sideways", () => {
    const at = placeNotes({ cafe: [390, 200] }, ["cafe"], box, { cafe: size }, []);
    const [x] = at.cafe ?? [0];
    expect(x + size.w).toBeLessThanOrEqual(box.w);
  });
});

describe("sceneLevel", () => {
  const painted = (outcome: string, payoutCents: number): Painted => ({ tone: "wait", outcome, payoutCents });
  it("a possible cut is fully lit in the levels: the wait look already says it", () => {
    expect(sceneLevel(stake({ peril: "brand", amountCents: 600_000 }, painted("REDUCTION_POSSIBLE", 600_000), 0))).toBe(
      1,
    );
  });
  it("a possible cut on an underinsured sum is dimmed to what the ceiling pays", () => {
    const s = stake({ peril: "brand", amountCents: 600_000 }, painted("REDUCTION_POSSIBLE", 300_000), 0);
    expect(sceneLevel(s)).toBeCloseTo(0.5, 10);
  });
  it("otherwise the light level", () => {
    expect(sceneLevel(stake({ peril: "x", amountCents: 400_000 }, painted("LIMITED", 200_000), 0))).toBeCloseTo(0.5);
    expect(sceneLevel(stake({ peril: "x", amountCents: 400_000 }, painted("COVERED", 385_000), 15_000))).toBe(1);
    expect(sceneLevel(stake({ peril: "x", amountCents: 400_000 }, painted("NOT_COVERED", 0), 0))).toBe(0);
  });
});

describe("caption and compare notes", () => {
  const diff = (deltaCents: number, gap: { place: string; amountCents: number } | null) => ({
    improved: gap === null ? [] : [gap.place],
    full: [],
    worsened: [],
    deltaCents,
    gapClosed: gap,
    sameForLess: false,
  });

  it("a dearer rival: ten years of the extra premium against the largest gap it closes", () => {
    expect(captionText(diff(3_100, { place: "keller", amountCents: 500_000 }), "Nordlicht Komfort")).toBe(
      "Zehn Jahre Aufpreis (310 €) gegen einen Kellerschaden (5.000 €).",
    );
  });

  it("a cheaper rival: what it saves in ten years", () => {
    expect(captionText(diff(-4_000, { place: "bad", amountCents: 100_000 }), "Elbkiesel Komfort")).toBe(
      "Elbkiesel Komfort spart in zehn Jahren 400 €.",
    );
  });

  it("no caption when nothing is closed, nothing compared, or the price is the same", () => {
    expect(captionText(diff(3_100, null), "X")).toBeNull();
    expect(captionText(null, "X")).toBeNull();
    expect(captionText("off", "X")).toBeNull();
    expect(captionText(diff(0, { place: "keller", amountCents: 500_000 }), "X")).toBeNull();
  });

  it("names every place's damage", () => {
    expect(PLACE_DAMAGE).toEqual({
      keller: "Kellerschaden",
      bad: "Wasserschaden",
      flur: "Fahrraddiebstahl",
      cafe: "Laptopdiebstahl",
      kueche: "Küchenbrand",
      terrasse: "Einbruch",
      dach: "Sturmschaden",
    });
  });

  it("the other tariff's line: its payout and the whole price difference, signed", () => {
    expect(otherNoteLine("Komfort", 500_000, false, 3_100)).toBe("Komfort: zahlt 5.000 € · +31 € im Jahr");
    expect(otherNoteLine("Basis", 0, false, -3_100)).toBe("Basis: zahlt 0 € · −31 € im Jahr");
    expect(otherNoteLine("Komfort", 600_000, true, 0)).toBe("Komfort: zahlt bis 6.000 € · 0 € im Jahr");
  });
});

describe("placeNoteLines", () => {
  it("names the café's claim by the laptop, not as a break-in", () => {
    const s = { amountCents: 150_000, payoutCents: 0, deductibleCents: 0, kind: "none" as const };
    expect(placeNoteLines("cafe", "einbruchdiebstahl", s)).toEqual(["Laptop 1.500 € · zahlt 0 €"]);
    expect(placeNoteLines("terrasse", "einbruchdiebstahl", s)).toEqual(["Einbruch 1.500 € · zahlt 0 €"]);
  });
});

describe("fix round 1", () => {
  const diff = (deltaCents: number, gap: { place: string; amountCents: number } | null) => ({
    deltaCents,
    gapClosed: gap,
  });

  it("no caption when the dearer tariff closes no gap in euros (better by score alone)", () => {
    expect(captionText(diff(3_100, { place: "kueche", amountCents: 0 }), "Komfort")).toBeNull();
  });

  it("a cheaper tariff still says what it saves when it is better by score alone", () => {
    expect(captionText(diff(-1_000, { place: "kueche", amountCents: 0 }), "Elbkiesel Basis")).toBe(
      "Elbkiesel Basis spart in zehn Jahren 100 €.",
    );
  });

  it("a possible cut without a figure is lit in full", () => {
    const s = stake(
      { peril: "brand", amountCents: 600_000 },
      { tone: "wait", outcome: "REDUCTION_POSSIBLE", payoutCents: null },
      0,
    );
    expect(sceneLevel(s)).toBe(1);
  });
});

describe("placeNotes, fix round 1: rooms, below, bottom", () => {
  const box = { w: 400, h: 300 };
  const size = { w: 100, h: 20 };

  it("prefers a spot inside the anchor's own room", () => {
    const rooms = { keller: { x: 100, y: 190, w: 300, h: 60 } };
    expect(placeNotes({ keller: [200, 210] }, ["keller"], box, { keller: size }, [], rooms).keller).toEqual([210, 200]);
    // Without rooms it would stand above.
    expect(placeNotes({ keller: [200, 210] }, ["keller"], box, { keller: size }, []).keller).toEqual([150, 180]);
  });

  it("never crosses into another room, even when it cannot stay in its own", () => {
    const rooms = { terrasse: { x: 190, y: 195, w: 20, h: 20 }, flur: { x: 0, y: 0, w: 400, h: 185 } };
    expect(placeNotes({ terrasse: [200, 200] }, ["terrasse"], box, { terrasse: size }, [], rooms).terrasse).toEqual([
      210, 190,
    ]);
  });

  it("stands below its anchor when nothing above or beside is free", () => {
    const label = { x: 0, y: 0, w: 400, h: 40 };
    expect(placeNotes({ keller: [200, 30] }, ["keller"], box, { keller: size }, [label]).keller).toEqual([150, 40]);
  });

  it("never leaves the box at the bottom", () => {
    const label = { x: 0, y: 200, w: 400, h: 92 };
    expect(placeNotes({ keller: [200, 295] }, ["keller"], box, { keller: size }, [label])).toEqual({});
  });
});

describe("placeNotes keeps the object at risk clear", () => {
  it("never covers the thing a note talks about", () => {
    const bike = { x: 160, y: 175, w: 120, h: 40 };
    const at = placeNotes(
      { flur: [200, 200] },
      ["flur"],
      { w: 400, h: 300 },
      { flur: { w: 100, h: 20 } },
      [],
      {},
      { flur: bike },
    );
    const [x, y] = at.flur ?? [0, 0];
    expect(x < bike.x + bike.w && bike.x < x + 100 && y < bike.y + bike.h && bike.y < y + 20).toBe(false);
    expect(at.flur).toEqual([150, 154]);
  });
});

describe("placeNotes, final wave: the margin beside the house", () => {
  const box = { w: 500, h: 300 };
  const size = { w: 60, h: 30 };
  // Four rooms make the house, x 100..300; the café stands to its right.
  const house = {
    dach: { x: 100, y: 50, w: 200, h: 50 },
    kueche: { x: 100, y: 100, w: 100, h: 50 },
    bad: { x: 200, y: 100, w: 100, h: 50 },
    terrasse: { x: 100, y: 150, w: 200, h: 50 },
  };
  // A label over the whole house leaves no spot in it or right beside the anchor.
  const cover = { x: 95, y: 40, w: 215, h: 170 };

  it("a Küche note with no room in the house stands left of its wall, at its anchor's height", () => {
    const at = placeNotes({ kueche: [150, 125] }, ["kueche"], box, { kueche: size }, [cover], house);
    expect(at.kueche).toEqual([100 - 10 - 60, 125 - 15]);
  });

  it("a Bad note stands right of the house", () => {
    const at = placeNotes({ bad: [250, 125] }, ["bad"], box, { bad: size }, [cover], house);
    expect(at.bad).toEqual([300 + 10, 125 - 15]);
  });

  it("moves up or down at most 16 px to clear something in the margin", () => {
    const post = { x: 0, y: 95, w: 95, h: 27 };
    const at = placeNotes({ kueche: [150, 125] }, ["kueche"], box, { kueche: size }, [cover, post], house);
    expect(at.kueche).toEqual([30, 126]);
  });

  it("never covers the café, and drops the note when the margin is taken", () => {
    const cafe = { x: 305, y: 60, w: 150, h: 140 };
    const at = placeNotes({ bad: [250, 125] }, ["bad"], box, { bad: size }, [cover], { ...house, cafe });
    expect(at).toEqual({});
  });

  it("never leaves the box in the margin", () => {
    const at = placeNotes(
      { kueche: [150, 125] },
      ["kueche"],
      { w: 500, h: 300 },
      { kueche: { w: 120, h: 30 } },
      [cover],
      house,
    );
    expect(at).toEqual({});
  });

  it("the roof and the café have no margin", () => {
    const at = placeNotes({ dach: [200, 75] }, ["dach"], box, { dach: size }, [cover], house);
    expect(at).toEqual({});
  });
});

describe("compare notes at rest", () => {
  it("the other tariff's line without the price, which the compare line already says", () => {
    expect(otherNoteLine("Komfort", 500_000, false, null)).toBe("Komfort: zahlt 5.000 €");
    expect(otherNoteLine("Komfort", 600_000, true, null)).toBe("Komfort: zahlt bis 6.000 €");
  });
});
