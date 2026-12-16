import { describe, expect, it } from "vitest";
import { problemText, tierName } from "../src/ui/text";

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

describe("problemText", () => {
  it("says in German when the server asks to slow down", () => {
    expect(problemText("RATE_LIMITED")).toBe("Zu viele Anfragen in kurzer Zeit. Bitte warten Sie einen Moment.");
    expect(problemText("CHAOS_BUSY")).toBe(
      "Gerade simulieren viele Besucher Störungen. Bitte versuchen Sie es in ein paar Sekunden erneut.",
    );
  });
});
