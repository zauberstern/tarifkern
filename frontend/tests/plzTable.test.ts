import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodePlzTable } from "../src/kernel/plzTable";

const table = decodePlzTable(new Uint8Array(readFileSync(new URL("../public/plz.bin", import.meta.url))));

describe("PLZ rain-class table", () => {
  it("holds every German postal code area", () => {
    expect(table.size).toBe(8175);
  });

  it("knows the class of known places", () => {
    expect(table.get("60311")).toBe(2); // Frankfurt am Main
    expect(table.get("01067")).toBe(4); // Dresden
    expect(table.get("25980")).toBe(1); // Sylt
  });

  it("has no entry for a code that is not in use", () => {
    expect(table.get("00000")).toBeUndefined();
    expect(table.get("01001")).toBeUndefined();
  });

  it("only holds classes 1 to 4", () => {
    expect(new Set(table.values())).toEqual(new Set([1, 2, 3, 4]));
  });
});
