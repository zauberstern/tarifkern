import { describe, expect, it } from "vitest";
import { PLACES } from "../src/kernel/house";
import { ALTBAU, FURNITURE_MODELS, type Room, type Vec3 } from "../src/kernel/houseLayout";

const inside = (p: Vec3, min: Vec3, max: Vec3) => p.every((v, i) => v >= (min[i] as number) && v <= (max[i] as number));
const overlaps = (a: Room, b: Room) =>
  [0, 1, 2].every((i) => (a.min[i] as number) < (b.max[i] as number) && (b.min[i] as number) < (a.max[i] as number));

describe("The Altbau", () => {
  it("has every place exactly once", () => {
    expect(ALTBAU.rooms.map((r) => r.place).sort()).toEqual(PLACES.map((p) => p.id).sort());
  });

  it("has rooms that do not overlap", () => {
    for (const a of ALTBAU.rooms) {
      for (const b of ALTBAU.rooms) {
        if (a !== b) {
          expect(overlaps(a, b), `${a.place} / ${b.place}`).toBe(false);
        }
      }
    }
  });

  it("keeps furniture, light, hazard and note inside their room", () => {
    for (const room of ALTBAU.rooms) {
      expect(inside(room.light, room.min, room.max), `${room.place} light`).toBe(true);
      expect(inside(room.anchor, room.min, room.max), `${room.place} anchor`).toBe(true);
      expect(inside(room.note, room.min, room.max), `${room.place} note`).toBe(true);
      if (room.object !== undefined) {
        expect(inside(room.object.min, room.min, room.max), `${room.place} object`).toBe(true);
        expect(inside(room.object.max, room.min, room.max), `${room.place} object`).toBe(true);
      }
      for (const f of room.furniture) {
        expect(inside(f.at, room.min, room.max), `${room.place} ${f.model}`).toBe(true);
      }
    }
  });

  it("fits inside its bounds", () => {
    for (const room of ALTBAU.rooms) {
      expect(inside(room.min, ALTBAU.bounds.min, ALTBAU.bounds.max)).toBe(true);
      expect(inside(room.max, ALTBAU.bounds.min, ALTBAU.bounds.max)).toBe(true);
    }
  });

  it("only uses packed models, and uses each of them", () => {
    const used = new Set(ALTBAU.rooms.flatMap((r) => r.furniture.map((f) => f.model)));
    expect([...used].sort()).toEqual([...FURNITURE_MODELS].sort());
  });

  it("stands the café on the pavement in front of the right neighbour", () => {
    const cafe = ALTBAU.rooms.find((r) => r.place === "cafe") as Room;
    const { pavement, right } = ALTBAU.street;
    expect(cafe.min[2]).toBeGreaterThanOrEqual(0);
    expect(cafe.max[2]).toBeLessThanOrEqual(pavement);
    expect(cafe.min[0]).toBeGreaterThanOrEqual(right.x0);
    expect(cafe.max[0]).toBeLessThanOrEqual(right.x1);
  });

  it("cuts the street away in front of the whole house, so the cellar shows", () => {
    const [from, to] = ALTBAU.street.cut;
    expect(from).toBeLessThanOrEqual(ALTBAU.bounds.min[0]);
    expect(to).toBeGreaterThanOrEqual(ALTBAU.width + 0.3);
    expect(ALTBAU.street.left.x1).toBeLessThanOrEqual(from);
  });

  it("has one hazard per place", () => {
    expect(new Set(ALTBAU.rooms.map((r) => r.hazard)).size).toBe(7);
  });
});
