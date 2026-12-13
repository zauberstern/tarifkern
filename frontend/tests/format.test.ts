import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatCents } from "../src/ui/format";

const digitsOf = (text: string) => text.replace(/\D/g, "");

describe("formatCents", () => {
  it("formats in German euro notation", () => {
    expect(formatCents(123_456)).toBe("1.234,56 €");
    expect(formatCents(5)).toBe("0,05 €");
  });

  it("never loses or invents a cent", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 99_999_999_999 }), (cents) => {
        expect(Number(digitsOf(formatCents(cents)))).toBe(cents);
      }),
      { numRuns: 1_000 },
    );
  });

  it("rejects negative and fractional input", () => {
    expect(() => formatCents(-1)).toThrow(RangeError);
    expect(() => formatCents(1.5)).toThrow(RangeError);
  });
});
