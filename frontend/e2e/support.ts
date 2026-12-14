import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** Collects console errors and layout shifts from the first document on. */
export async function watch(page: Page): Promise<{ errors: string[]; layoutShift: () => Promise<number> }> {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const state = window as unknown as { __cls: number };
    state.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!entry.hadRecentInput) {
          state.__cls += entry.value;
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  return { errors, layoutShift: () => page.evaluate(() => (window as unknown as { __cls: number }).__cls) };
}

/** What every screen must satisfy at every width. */
export async function expectSound(page: Page, name: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${name}: horizontal scroll`).toBeLessThanOrEqual(0);
  const text = await page.locator("body").innerText();
  expect(text, `${name}: broken number`).not.toMatch(/NaN|undefined|Infinity/);

  const { violations } = await new AxeBuilder({ page }).analyze();
  const grave = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    grave.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    `${name}: accessibility`,
  ).toEqual([]);
}

/** Fills the intake form. A random sum keeps runs out of each other's caches. */
export async function fillIntake(page: Page, area: number, sumEuro: number): Promise<void> {
  await page.getByLabel("Postleitzahl").fill("60311");
  await page.getByLabel("Wohnfläche in m²").fill(String(area));
  await page.getByLabel("Versicherungssumme in Euro").fill(String(sumEuro));
}

export const randomSumEuro = (): number => 60_000 + Math.floor(Math.random() * 900) * 1_000;

/** All 24 quotes are in; "13 von 24 Angeboten eingetroffen" while streaming must not match. */
export const COMPLETE = /\b24 Angebote\b/;
