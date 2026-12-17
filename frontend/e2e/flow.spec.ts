import { expect, test } from "@playwright/test";
import { COMPLETE, expectSound, fillIntake, randomSumEuro, watch } from "./support";

test("from four answers to a contract and a verifiable receipt", async ({ page }, testInfo) => {
  const { errors, layoutShift } = await watch(page);

  // Intake: the rain class appears from the local table once five digits are typed.
  await page.goto("/");
  // Each screen says in one plain sentence what the visitor is looking at and what comes next.
  await expect(page.getByText(/Danach sehen Sie für jeden Tarif/)).toBeVisible();
  await expect(page.getByTestId("rain-badge")).toHaveAttribute("data-rain", "");
  await page.getByLabel("Postleitzahl").fill("6031");
  await expect(page.getByTestId("rain-badge")).toHaveAttribute("data-rain", "");
  await page.getByLabel("Postleitzahl").fill("60311");
  await expect(page.getByTestId("rain-badge")).toHaveAttribute("data-rain", /^[1-4]$/);
  await expect(page.getByTestId("rain-badge")).toContainText("Starkregen");

  // 60 m² at 650 EUR needs 39.000 EUR; less is flagged before anything is sent.
  await page.getByLabel("Wohnfläche in m²").fill("60");
  await page.getByLabel("Versicherungssumme in Euro").fill("20000");
  await expect(page.getByTestId("sum-note")).toContainText("39.000,00 €");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByLabel("Versicherungssumme in Euro")).toHaveValue("39000");
  await fillIntake(page, 60, randomSumEuro());
  await expectSound(page, "intake");

  // Comparison: all 24 quotes arrive (how fast is measured alone, in timing.serial.spec.ts).
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  await expect(page.getByTestId("quote-row")).toHaveCount(24);
  await expect(page.getByTestId("how-to-read")).toContainText("Leistung");
  await expect(page.getByTestId("how-to-read")).toContainText("Beste Wahl");

  // Sorted by price; "Beste Wahl" marks the undominated ones.
  const prices = (await page.getByTestId("quote-price").allInnerTexts()).map((t) => Number(t.replace(/[^\d]/g, "")));
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
  const best = await page.locator('[data-testid="quote-row"][data-best="true"]').count();
  expect(best).toBeGreaterThan(0);
  expect(best).toBeLessThan(24);
  await page.getByLabel("Nur beste Wahl").check();
  await expect(page.getByTestId("quote-row")).toHaveCount(best);
  await page.getByLabel("Nur beste Wahl").uncheck();
  await expectSound(page, "comparison");

  // Detail: the tree of price steps adds up to the price in the list.
  const row = page.getByTestId("quote-row").first();
  const listPrice = await row.getByTestId("quote-price").innerText();
  await row.getByRole("link", { name: /Details/ }).click();
  await expect(page.getByText(/Wie sich der Preis zusammensetzt/)).toBeVisible();
  await expect(page.getByTestId("price-gross")).toHaveText(listPrice);
  await expect(page.getByTestId("explain-tree")).toContainText("Grundbeitrag laut Tarif");
  await expect(page.getByTestId("explain-tree")).toContainText("Versicherungsteuer");

  // Deductible advice: simulated in a worker, the same on every run, and it reacts to the slider.
  const advisor = page.getByTestId("advisor");
  await expect(advisor).toHaveAttribute("data-state", "ready");
  await expect(advisor.getByTestId("advisor-row")).toHaveCount(4);
  await expect(advisor.locator('[data-recommended="true"]')).toHaveCount(1);
  const totals = () => advisor.getByTestId("advisor-total").allInnerTexts();
  const balanced = await totals();
  await page.getByLabel("Wie schwer träfe Sie ein Schadenjahr?").fill("100");
  // Someone who cannot absorb a bad year is told to take no deductible.
  await expect(advisor.locator('[data-recommended="true"]')).toContainText("keine");
  expect(await totals()).not.toEqual(balanced);
  expect((await totals())[0]).toBe(balanced[0]);
  await expect(advisor.getByTestId("break-even").first()).toContainText(/schadenfreien Jahr|spart nichts/);
  await expectSound(page, "tariff");

  // Checkout: empty form is refused in the browser, a double tap binds once.
  await page.getByRole("button", { name: "Diesen Tarif abschließen" }).click();
  await expect(page.getByTestId("price-gross")).toHaveText(listPrice);
  await page.getByRole("button", { name: /abschließen/ }).click();
  await expect(page.getByText("Bitte Vornamen angeben.")).toBeVisible();
  // Where personal data is typed, the page says plainly that nothing real happens here.
  await expect(page.getByRole("note")).toContainText("Demonstration mit erfundenen Versicherern");
  await expect(page.getByRole("note")).toContainText("keine echten Daten");
  await page.getByLabel("Vorname").fill("Erika");
  await page.getByLabel("Nachname").fill("Mustermann");
  await page.getByLabel("Geburtsdatum").fill("1990-04-12");
  await page.getByLabel("E-Mail").fill("erika.mustermann@example.org");
  await page.getByLabel("Straße").fill(`Prüfweg ${testInfo.project.name}`);
  await page.getByLabel("Hausnummer").fill(String(1 + Math.floor(Math.random() * 9_000)));
  await page.getByLabel("Ort").fill("Frankfurt am Main");
  await expectSound(page, "checkout");

  const binds: number[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith("/api/v1/bindings")) {
      binds.push(response.status());
    }
  });
  await page.getByRole("button", { name: /abschließen/ }).dblclick();

  // Wallet: exactly one contract, at the price that was shown.
  await expect(page.getByTestId("policy")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId("policy")).toContainText(listPrice);
  await expect(page.getByTestId("policy")).toContainText(/TK-[0-9A-F]{12}/i);
  await expect(page.getByTestId("attempt")).toHaveCount(0);
  expect(binds.filter((status) => status === 202)).toHaveLength(1);
  await expectSound(page, "wallet");

  // Receipt: the browser recomputes the chain itself.
  await page.getByRole("link", { name: /Beratungsbeleg/ }).click();
  await expect(page.getByTestId("chain-check")).toHaveAttribute("data-state", "intact");
  const types = await page
    .getByTestId("receipt-event")
    .evaluateAll((items) => items.map((i) => i.getAttribute("data-type")));
  expect(types[0]).toBe("RISK_INTAKE");
  expect(types).toContain("QUOTES_PRESENTED");
  expect(types).toContain("DEDUCTIBLE_ADVICE");
  await expect(page.locator('[data-type="DEDUCTIBLE_ADVICE"]')).toContainText("Empfohlen: keine Selbstbeteiligung");
  expect(types.at(-1)).toBe("BIND_DECISION");
  await expect(page.locator("main")).not.toContainText("Mustermann");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Beleg als JSON speichern" }).click();
  expect((await download).suggestedFilename()).toMatch(/^tarifkern-beleg-.+\.json$/);
  await expectSound(page, "receipt");
  const receiptUrl = page.url();

  // Erasure: the person goes, contract and receipt stay intact.
  await page.getByRole("link", { name: "Verträge" }).click();
  await page.getByRole("button", { name: "Meine persönlichen Daten löschen" }).click();
  await expect(page.getByTestId("erased-note")).toBeVisible();
  await expect(page.getByTestId("policy")).toHaveCount(1);
  await page.goto(receiptUrl);
  await expect(page.getByTestId("chain-check")).toHaveAttribute("data-state", "intact");

  expect(await layoutShift(), "cumulative layout shift").toBeLessThanOrEqual(0.01);
  expect(errors).toEqual([]);
});

test("the comparison page does not shift while quotes arrive", async ({ page }) => {
  const { errors, layoutShift } = await watch(page);
  await page.goto("/");
  await fillIntake(page, 85, randomSumEuro());
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  // Let late paints settle before reading the total.
  await page.waitForTimeout(600);
  expect(await layoutShift()).toBeLessThanOrEqual(0.01);
  expect(errors).toEqual([]);
});

test("wrong input is explained in the form and nothing is sent", async ({ page }) => {
  let searches = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/quotes/searches")) {
      searches += 1;
    }
  });
  await page.goto("/");
  await page.getByLabel("Postleitzahl").fill("00000");
  await expect(page.getByTestId("rain-badge")).toContainText("nicht vergeben");
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByText("Bitte 10 bis 1.000 m² angeben.")).toBeVisible();
  await expect(page.getByText("Bitte 5.000 bis 1.000.000 Euro angeben.")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(searches).toBe(0);
});

test("pages that need an earlier step lead back to the start", async ({ page }) => {
  for (const path of ["/vergleich", "/abschluss", "/tarif/nordlicht-hausrat-basis", "/gibt-es-nicht"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Tarife vergleichen" })).toBeVisible();
  }
  await page.goto("/vertraege");
  await expect(page.getByTestId("wallet-status")).toContainText("Noch kein Vertrag");
});

test("the model's assumptions are one tap away and say what is assumed", async ({ page }) => {
  const { errors } = await watch(page);
  await page.goto("/annahmen");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Empfehlung zur Selbstbeteiligung");
  await expect(page.getByTestId("assumption-row")).toHaveCount(7);
  await expect(page.locator("main")).toContainText("Annahmen");
  await expect(page.locator("main")).toContainText("20.000 Jahre");
  await expectSound(page, "assumptions");
  expect(errors).toEqual([]);
});

test("the clause prover answers with verbatim citations and the search only finds text", async ({ page }) => {
  const { errors } = await watch(page);
  await page.goto("/");
  await fillIntake(page, 60, randomSumEuro());
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  // Rows outside the viewport are not rendered, so navigate in the app, the way a click does:
  // a reload would start a second search, which under load may miss a slow carrier.
  await page.evaluate(() => {
    history.pushState(null, "", "/tarif/nordlicht-hausrat-komfort");
    dispatchEvent(new PopStateEvent("popstate"));
  });

  const prover = page.getByTestId("prover");
  await prover.getByLabel("Was ist passiert?").selectOption("einbruchdiebstahl");
  await prover.getByLabel("Schadenhöhe in Euro").fill("300000");
  await prover.getByLabel("Was ist betroffen?").selectOption("wertsachen");
  await prover.getByRole("button", { name: "Prüfen" }).click();
  await expect(prover.getByTestId("verdict")).toHaveAttribute("data-outcome", "LIMITED");
  await expect(prover.getByTestId("citation").filter({ hasText: "bis 20 Prozent der Versicherungssumme" })).toHaveCount(
    1,
  );
  await expect(prover.getByTestId("citation").filter({ hasText: "VHB 2022 · A 4.1.1" })).toHaveCount(1);

  await prover.getByLabel("Was ist passiert?").selectOption("leitungswasser");
  await prover.getByLabel("Was ist betroffen?").selectOption("hausrat");
  await prover.getByLabel("Trifft etwas davon zu?").selectOption("reinigungswasser");
  await prover.getByRole("button", { name: "Prüfen" }).click();
  await expect(prover.getByTestId("verdict")).toHaveAttribute("data-outcome", "NOT_COVERED");
  await expect(prover.getByTestId("citation")).toContainText("Plansch- oder Reinigungswasser");
  await expect(prover.getByTestId("payout")).toHaveCount(0);

  await prover.getByLabel("In den Bedingungen suchen").fill("Rohrbruch im Winter");
  await prover.getByRole("button", { name: "Suchen" }).click();
  await expect(prover.getByTestId("clause-hits")).toContainText("A 5.3");
  await expectSound(page, "prover");
  expect(errors).toEqual([]);
});
