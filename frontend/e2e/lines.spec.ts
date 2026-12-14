import { expect, type Page, test } from "@playwright/test";
import { COMPLETE, expectSound, watch } from "./support";

async function bindCheapest(
  page: Page,
  plz: string | null,
  fireTax: boolean,
  onTariff: (gross: string) => Promise<void> = async () => undefined,
): Promise<string> {
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  const row = page.getByTestId("quote-row").first();
  const listPrice = await row.getByTestId("quote-price").innerText();
  await row.getByRole("link", { name: /Details/ }).click();
  await expect(page.getByTestId("price-gross")).toHaveText(listPrice);
  // The deductible advisor and the clause prover model Hausrat only.
  await expect(page.getByTestId("advisor")).toHaveCount(0);
  await expect(page.getByTestId("prover")).toHaveCount(0);
  await onTariff(listPrice);

  await page.getByRole("button", { name: "Diesen Tarif abschließen" }).click();
  // Building cover carries fire protection tax (14 % of the 19 %); liability carries none.
  await expect(page.getByText("Feuerschutzsteuer")).toHaveCount(fireTax ? 1 : 0);
  await page.getByLabel("Vorname").fill("Erika");
  await page.getByLabel("Nachname").fill("Mustermann");
  await page.getByLabel("Geburtsdatum").fill("1990-04-12");
  await page.getByLabel("E-Mail").fill("erika.mustermann@example.org");
  await page.getByLabel("Straße").fill("Prüfweg");
  await page.getByLabel("Hausnummer").fill(String(1 + Math.floor(Math.random() * 9_000)));
  if (plz === null) {
    await expect(page.locator("#plz-fixed")).toHaveCount(0);
    await page.getByRole("button", { name: /abschließen/ }).click();
    await expect(page.getByText("Bitte Postleitzahl angeben.")).toBeVisible();
    await page.getByLabel("Postleitzahl").fill("10115");
  } else {
    await expect(page.locator("#plz-fixed")).toHaveValue(plz);
  }
  await page.getByLabel("Ort").fill("Musterstadt");
  await expectSound(page, "checkout");
  await page.getByRole("button", { name: /abschließen/ }).click();
  await expect(page.getByTestId("policy")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId("policy")).toContainText(listPrice);
  return listPrice;
}

test("a Wohngebäude contract: area and build year, no sum insured, fire tax on the bill", async ({ page }) => {
  const { errors } = await watch(page);
  await page.goto("/");
  // The radio itself is visually hidden; people tap its label.
  await page.locator("label", { hasText: "Wohngebäude" }).click();
  await expect(page.getByRole("radio", { name: "Wohngebäude" })).toBeChecked();
  await expect(page.getByLabel("Versicherungssumme in Euro")).toHaveCount(0);
  await page.getByLabel("Postleitzahl").fill("60311");
  await page.getByLabel("Wohnfläche des Gebäudes in m²").fill("20");
  await page.getByLabel("Baujahr").selectOption("1949bis1978");
  await page.getByLabel("Selbstbeteiligung je Schaden").selectOption("100000");
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByText("Bitte 30 bis 1.000 m² angeben.")).toBeVisible();
  await page.getByLabel("Wohnfläche des Gebäudes in m²").fill(String(120 + Math.floor(Math.random() * 400)));
  await expectSound(page, "intake-wohngebaeude");

  await expect(page.locator("main")).toContainText("Wohngebäudeversicherung");
  await bindCheapest(page, "60311", true, async (gross) => {
    // Next year's premium: the 2026 to 2027 adjustment factor, labelled as a secondary source,
    // explained by the VGB sentences themselves.
    const renewal = page.getByTestId("renewal");
    await expect(renewal).toHaveAttribute("data-state", "ready");
    await expect(renewal).toContainText(`statt ${gross}`);
    await expect(renewal).toContainText("von 27,63 auf 28,95");
    await expect(renewal.getByTestId("secondary-source")).toBeVisible();
    await expect(renewal.getByTestId("renewal-citation")).toHaveCount(3);
    await expect(renewal).toContainText("verändert sich der Beitrag");
    await expect(renewal).toContainText("A 13.1.3");
    await expectSound(page, "tariff-wohngebaeude");
  });
  await expect(page.getByTestId("policy")).toContainText("Wohngebäude");

  await page.getByRole("link", { name: /Beratungsbeleg/ }).click();
  await expect(page.getByTestId("chain-check")).toHaveAttribute("data-state", "intact");
  await expect(page.locator('[data-type="RISK_INTAKE"]')).toContainText("Baujahr 1949 bis 1978");
  expect(errors).toEqual([]);
});

test("a Privathaftpflicht contract: household and cover sum, no place, the address asked at checkout", async ({
  page,
}) => {
  const { errors } = await watch(page);
  await page.goto("/");
  // The radio itself is visually hidden; people tap its label.
  await page.locator("label", { hasText: "Privathaftpflicht" }).click();
  await expect(page.getByRole("radio", { name: "Privathaftpflicht" })).toBeChecked();
  await expect(page.getByLabel("Postleitzahl")).toHaveCount(0);
  await expect(page.getByText("Elementarschäden mitversichern")).toHaveCount(0);
  await page.getByLabel("Wer lebt im Haushalt?").selectOption("familie");
  await page.getByLabel("Deckungssumme").selectOption("2000000000");
  await page.getByLabel("Selbstbeteiligung je Schaden").selectOption("15000");
  await expectSound(page, "intake-haftpflicht");

  await bindCheapest(page, null, false);
  await expect(page.getByTestId("policy")).toContainText("Privathaftpflicht");

  await page.getByRole("link", { name: /Beratungsbeleg/ }).click();
  await expect(page.getByTestId("chain-check")).toHaveAttribute("data-state", "intact");
  await expect(page.locator('[data-type="RISK_INTAKE"]')).toContainText("Familie mit Kindern, Deckung 20.000.000,00 €");
  expect(errors).toEqual([]);
});
