/**
 * German is the source language: every text is written in German at the place it is shown,
 * wrapped in t(), and that German text is its own key into the English dictionary (en.ts).
 * A missing entry shows the German. Switching language reloads the page, so texts built
 * once at module load are never stale and nothing has to subscribe to a language state.
 * Only English readers download the dictionary: the top-level await below holds back every
 * module that imports t() until it has arrived.
 */
export type Lang = "de" | "en";

const STORAGE_KEY = "tk-lang";

/** The visitor's own choice wins; otherwise German browsers get German and everyone else English. */
export function pickLang(stored: string | null, browser: string): Lang {
  if (stored === "de" || stored === "en") {
    return stored;
  }
  return browser.toLowerCase().startsWith("de") ? "de" : "en";
}

export function translate(
  dictionary: Record<string, string>,
  german: string,
  values: Record<string, string | number> = {},
): string {
  const text = dictionary[german] ?? german;
  return text.replace(/\{(\w+)\}/g, (hole, name: string) => (name in values ? String(values[name]) : hole));
}

function storedLang(): string | null {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null; // storage blocked: follow the browser
  }
}

export const lang: Lang = pickLang(storedLang(), globalThis.navigator?.language ?? "de");

const dictionary: Record<string, string> = lang === "en" ? (await import("./en")).EN : {};

export const t = (german: string, values?: Record<string, string | number>): string =>
  translate(dictionary, german, values);

export function switchLang(next: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // storage blocked: the choice cannot be remembered, and the reload shows the browser's language
  }
  location.reload();
}
