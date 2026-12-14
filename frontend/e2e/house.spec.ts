import { expect, type Page, test } from "@playwright/test";
import { COMPLETE, expectSound, fillIntake, randomSumEuro, watch } from "./support";

/** A finished Hausrat comparison for 60 m² in Frankfurt; the house sits below the list. */
async function compare(page: Page): Promise<void> {
  await page.goto("/");
  await fillIntake(page, 60, randomSumEuro());
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  await expect(page.getByTestId("house-tally")).toContainText("von 7 Schäden bezahlt");
}

const place = (page: Page, id: string) => page.locator(`[data-testid=house-place][data-place=${id}]`);

test("the house shows what a tariff pays, room by room, and each room proves it", async ({ page }) => {
  const { errors, layoutShift } = await watch(page);
  const verdictRequests: { url: string; session: string | undefined }[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/verdicts")) {
      verdictRequests.push({ url: request.url(), session: request.headers()["advisory-session"] });
    }
  });
  await compare(page);
  const house = page.getByTestId("house");

  // Basis has no natural-hazard cover and no bicycle theft; Komfort has both.
  await house.getByLabel("Tarif").selectOption("nordlicht-hausrat-basis");
  await expect(place(page, "keller")).toHaveAttribute("data-tone", "bad");
  await expect(place(page, "keller")).toContainText("Nicht versichert");
  await expect(place(page, "flur")).toHaveAttribute("data-tone", "bad");
  await expect(place(page, "kueche")).toHaveAttribute("data-tone", "wait");
  await house.getByLabel("Tarif").selectOption("nordlicht-hausrat-komfort");
  await expect(place(page, "keller")).toHaveAttribute("data-tone", "good");
  await expect(place(page, "kueche")).toHaveAttribute("data-tone", "good");
  await expect(place(page, "flur")).toHaveAttribute("data-tone", /good|wait/);

  // A room opens the proof: the verdict with the verbatim sentence, on the advisory record.
  await place(page, "keller").click();
  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "true");
  const proof = page.getByTestId("house-proof");
  await expect(proof).toContainText("Starkregen flutet den Keller");
  await expect(proof.getByTestId("verdict")).toHaveAttribute("data-outcome", "COVERED");
  await expect(proof.getByTestId("citation").first()).toBeVisible();
  // Switching the tariff re-asks for the open room.
  await house.getByLabel("Tarif").selectOption("nordlicht-hausrat-basis");
  await expect(proof.getByTestId("verdict")).toHaveAttribute("data-outcome", "NOT_COVERED");

  const singles = verdictRequests.filter((r) => !r.url.endsWith("verdicts:batch"));
  expect(singles.length).toBeGreaterThanOrEqual(2);
  expect(singles.every((r) => typeof r.session === "string" && r.session.length > 0)).toBe(true);
  expect(verdictRequests.some((r) => r.url.endsWith("verdicts:batch"))).toBe(true);

  // With motion allowed and WebGL present, the 3D model replaces the drawing, painted the same.
  await expect(page.getByTestId("house-scene").locator("canvas")).toBeVisible();
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-tones", /keller:bad/);

  await expectSound(page, "house");
  expect(await layoutShift(), "cumulative layout shift").toBeLessThanOrEqual(0.01);
  expect(errors).toEqual([]);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the house is a flat plan, and ten years are shown at once, replayable by their seed", async ({ page }) => {
    const { errors } = await watch(page);
    await compare(page);
    await expect(page.getByTestId("house-plan")).toBeVisible();
    await expect(page.getByTestId("house-scene")).toHaveCount(0);
    await expect(page.locator("[data-testid=house-plan] [data-place=keller]")).toHaveAttribute(
      "data-tone",
      /good|wait|bad/,
    );

    // The seed sits in the address; this one has a stolen bicycle and a burst pipe.
    await page.goto("/vergleich?jahre=5");
    await expect(page.getByTestId("house-tally")).toContainText("von 7 Schäden bezahlt");
    await page.getByTestId("house").getByLabel("Tarif").selectOption("nordlicht-hausrat-basis");
    const years = page.getByTestId("house-years");
    await expect(years.getByTestId("years-seed")).toHaveText("Startwert 5");
    await years.getByRole("button", { name: "Abspielen" }).click();
    await expect(years.getByTestId("years-progress")).toHaveText("Jahr 10 von 10: 2 Schäden.");
    const events = years.getByTestId("years-events").locator("li");
    await expect(events).toHaveCount(2);
    await expect(events.nth(0)).toContainText("Flur");
    await expect(events.nth(0)).toContainText("Nicht versichert: Versicherer 0,00 €");
    await expect(events.nth(1)).toContainText("Bad");
    await expect(years.getByTestId("years-landscape")).toContainText("im Mittel");

    // Komfort insures bicycles: the same year, paid differently.
    await page.getByTestId("house").getByLabel("Tarif").selectOption("nordlicht-hausrat-komfort");
    await expect(events.nth(0)).not.toContainText("Nicht versichert");

    // Another run changes the address, so it can be shared and replayed.
    await years.getByRole("button", { name: "Anderer Verlauf" }).click();
    await expect(page).toHaveURL(/jahre=\d+/);
    await expect(page).not.toHaveURL(/jahre=5$/);

    await expectSound(page, "house-calm");
    expect(errors).toEqual([]);
  });
});

test("the batch endpoint refuses more than it may answer", async ({ request }) => {
  const claim = { peril: "brand", amountCents: 100_000 };
  const response = await request.post("/api/v1/tariffs/verdicts:batch", {
    data: {
      tariffIds: ["nordlicht-hausrat-basis"],
      contract: { livingAreaSqm: 60, sumInsuredCents: 3_900_000, deductibleCents: 0 },
      claims: Object.fromEntries(["a", "b", "c", "d", "e", "f", "g", "h"].map((k) => [k, claim])),
    },
  });
  expect(response.status()).toBe(422);
  expect((await response.json()).errorCode).toBe("INVALID_SCENARIO_BATCH");
});
