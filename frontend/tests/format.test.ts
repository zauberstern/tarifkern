import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatCents, formatEuros } from "../src/ui/format";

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

describe("formatEuros", () => {
  it("rounds half-even to whole euros with German grouping", () => {
    expect(formatEuros(120_000)).toBe("1.200 €");
    expect(formatEuros(4_950)).toBe("50 €");
    expect(formatEuros(4_850)).toBe("48 €");
    expect(formatEuros(0)).toBe("0 €");
    expect(formatEuros(50)).toBe("0 €");
    expect(formatEuros(150)).toBe("2 €");
  });

  it("puts U+2212 before negative amounts", () => {
    expect(formatEuros(-4_050)).toBe("−40 €");
    expect(formatEuros(-4_950)).toBe("−50 €");
  });

  it("is exact on large cent values", () => {
    expect(formatEuros(900_000_000_050)).toBe("9.000.000.000 €");
  });

  it("rejects fractional cents", () => {
    expect(() => formatEuros(1.5)).toThrow(RangeError);
  });
});
