import { describe, expect, it } from "vitest";
import cases from "../../backend/tests/fixtures/canonical_json.json";
import { type CanonicalValue, canonicalJson } from "../src/kernel/canonicalJson";

describe("canonicalJson", () => {
  for (const c of cases) {
    it(`matches the PHP encoder: ${c.name}`, () => {
      expect(canonicalJson(c.input as CanonicalValue)).toBe(c.canonical);
    });
  }

  it("refuses fractions", () => {
    expect(() => canonicalJson({ price: 1.5 })).toThrow(TypeError);
  });

  it("refuses non-ASCII keys", () => {
    expect(() => canonicalJson({ gebäude: 1 })).toThrow(TypeError);
  });
});
