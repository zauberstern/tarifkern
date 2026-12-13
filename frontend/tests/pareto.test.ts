import fc from "fast-check";
import { describe, expect, it } from "vitest";
import cases from "../../backend/tests/fixtures/pareto_cases.json";
import { type Entry, rankVectors, type Vector } from "../src/kernel/pareto";

const weaklyBetter = (a: Vector, b: Vector): boolean => a.every((x, i) => x <= (b[i] as number));

describe("Pareto skyline", () => {
  for (const c of cases) {
    it(`matches the PHP ranker: ${c.name}`, () => {
      const result = rankVectors(c.vectors as unknown as Entry[]);
      expect(result.frontier).toEqual(c.frontier);
      expect(result.dominated).toEqual(c.dominated);
    });
  }

  const market = fc
    .uniqueArray(fc.integer({ min: 0, max: 99 }), { minLength: 1, maxLength: 14 })
    .chain((ids) =>
      fc.tuple(
        ...ids.map((id) =>
          fc
            .tuple(
              fc.integer({ min: 1, max: 4 }),
              fc.integer({ min: -3, max: -1 }),
              fc.integer({ min: 0, max: 2 }),
              fc.integer({ min: 0, max: 2 }),
            )
            .map((v): Entry => ({ id: `t${String(id).padStart(2, "0")}`, v })),
        ),
      ),
    );

  it("never keeps two tariffs where one is at least as good as the other (INV-06)", () => {
    fc.assert(
      fc.property(market, (entries) => {
        const byId = new Map(entries.map((e) => [e.id, e.v]));
        const { frontier } = rankVectors(entries);
        for (const a of frontier) {
          for (const b of frontier) {
            if (a !== b && weaklyBetter(byId.get(a) as Vector, byId.get(b) as Vector)) {
              return false;
            }
          }
        }
        return true;
      }),
    );
  });

  it("accounts for every tariff, and every beaten one names a frontier tariff that is at least as good (INV-06)", () => {
    fc.assert(
      fc.property(market, (entries) => {
        const byId = new Map(entries.map((e) => [e.id, e.v]));
        const { frontier, dominated } = rankVectors(entries);
        return (
          frontier.length + dominated.length === entries.length &&
          dominated.every(
            (d) =>
              frontier.includes(d.by) &&
              !frontier.includes(d.tariffId) &&
              weaklyBetter(byId.get(d.by) as Vector, byId.get(d.tariffId) as Vector),
          )
        );
      }),
    );
  });
});
