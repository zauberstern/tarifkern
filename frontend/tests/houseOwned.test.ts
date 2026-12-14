import { describe, expect, it } from "vitest";
import { PLACES, type PlaceId } from "../src/kernel/house";
import { ownedParam, parseOwned, SWITCHES } from "../src/kernel/houseOwned";

const all = PLACES.map((p) => p.id);
const without = (...gone: PlaceId[]) => new Set(all.filter((id) => !gone.includes(id)));

describe("parseOwned", () => {
  it("owns every place when the parameter is absent", () => {
    expect(parseOwned(null)).toEqual(new Set(all));
  });

  it("owns none of the three switched rooms when the parameter is empty", () => {
    expect(parseOwned("")).toEqual(without("flur", "cafe", "keller"));
  });

  it("owns the listed switched rooms and all the others", () => {
    expect(parseOwned("cafe")).toEqual(without("flur", "keller"));
    expect(parseOwned("keller,flur")).toEqual(without("cafe"));
  });

  it("ignores unknown names, and names of rooms that cannot be switched", () => {
    expect(parseOwned("cafe,dach,garage")).toEqual(without("flur", "keller"));
  });
});

describe("ownedParam", () => {
  it("is null when everything is owned", () => {
    expect(ownedParam(new Set(all))).toBeNull();
  });

  it("is empty when none of the three is owned", () => {
    expect(ownedParam(without("flur", "cafe", "keller"))).toBe("");
  });

  it("lists the owned switched rooms in switch order", () => {
    expect(ownedParam(without("flur"))).toBe("cafe,keller");
    expect(ownedParam(without("flur", "keller"))).toBe("cafe");
  });

  it("round-trips every combination of the three", () => {
    for (let mask = 0; mask < 8; mask += 1) {
      const gone = SWITCHES.filter((_, i) => (mask & (1 << i)) === 0);
      const owned = without(...gone);
      expect(parseOwned(ownedParam(owned))).toEqual(owned);
    }
  });
});
