import { expect, test } from "@playwright/test";
import { expectSound, randomSumEuro, watch } from "./support";

test("the comparison reads in English, the choice is kept, and German comes back", async ({ page }) => {
  const { errors } = await watch(page);

  // The browser says de-DE; the visitor's own choice wins.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Was Ihre Versicherung zahlt, wissen Sie vorher.");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Know what your policy pays before you need it.");
  await expect(page).toHaveTitle(/Compare home contents/);

  await page.getByLabel("Postcode").fill("60311");
  await page.getByLabel("Living area in m²").fill("60");
  await page.getByLabel("Sum insured in euros").fill(String(randomSumEuro()));
  await expectSound(page, "english intake");
  await page.getByRole("button", { name: "Compare plans" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your comparison");
  await expect(page.getByTestId("quote-progress")).toContainText(/\b24 quotes\b/);
  await expect(page.getByTestId("quote-row")).toHaveCount(24);
  await expectSound(page, "english comparison");
  expect(await page.evaluate(() => localStorage.getItem("tk-lang"))).toBe("en");

  await page.getByRole("button", { name: "Deutsch" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ihr Vergleich");
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Was Ihre Versicherung zahlt, wissen Sie vorher.");
  expect(errors).toEqual([]);
});
