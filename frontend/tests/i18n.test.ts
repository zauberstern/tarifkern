import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EN } from "../src/en";
import { pickLang, translate } from "../src/i18n";

describe("translate", () => {
  it("shows the German text without a dictionary", () => {
    expect(translate({}, "Ihr Vergleich")).toBe("Ihr Vergleich");
  });

  it("looks the German text up in English", () => {
    expect(translate(EN, "Ihr Vergleich")).toBe(EN["Ihr Vergleich"]);
  });

  it("falls back to German when a text has no English yet", () => {
    expect(translate(EN, "Kein Eintrag dafür")).toBe("Kein Eintrag dafür");
  });

  it("fills placeholders in either language", () => {
    expect(translate({}, "{count} Angebote", { count: 24 })).toBe("24 Angebote");
    expect(translate(EN, "{count} Angebote", { count: 24 })).toBe("24 quotes");
  });
});

describe("pickLang", () => {
  it("prefers what the visitor chose over the browser", () => {
    expect(pickLang("en", "de-DE")).toBe("en");
    expect(pickLang("de", "en-US")).toBe("de");
  });

  it("follows the browser otherwise: German for German, English for the rest", () => {
    expect(pickLang(null, "de-AT")).toBe("de");
    expect(pickLang(null, "fr-FR")).toBe("en");
  });

  it("ignores a stored value it does not know", () => {
    expect(pickLang("xx", "de-DE")).toBe("de");
  });
});

/** Every t("…") literal in src, read from the source so a new text without English fails here. */
function textsInSource(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return textsInSource(path);
    }
    if (!/\.tsx?$/.test(entry.name)) {
      return [];
    }
    return [...readFileSync(path, "utf8").matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)].map((match) =>
      JSON.parse(`"${match[1]}"`),
    );
  });
}

describe("the English dictionary", () => {
  const used = new Set(textsInSource(join(__dirname, "../src")));

  it("has an entry for every text the app shows", () => {
    expect([...used].filter((text) => !(text in EN))).toEqual([]);
  });

  it("has no entry the app no longer shows", () => {
    expect(Object.keys(EN).filter((text) => !used.has(text))).toEqual([]);
  });

  it("keeps the same placeholders on both sides", () => {
    const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [de, en] of Object.entries(EN)) {
      expect(holes(en), de).toEqual(holes(de));
    }
  });
});
