import { describe, expect, it } from "vitest";
import { tierName } from "../src/ui/text";

describe("tierName", () => {
  it("names the three tiers in German", () => {
    expect(tierName("basis")).toBe("Basis");
    expect(tierName("komfort")).toBe("Komfort");
    expect(tierName("premium")).toBe("Premium");
  });

  it("shows an unknown tier code as it came", () => {
    expect(tierName("gold")).toBe("gold");
  });
});
