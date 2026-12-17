import { expect, test } from "@playwright/test";

test("the whole stack answers through the browser", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("/status");

  // PostgreSQL, Valkey and the Mercure hub report healthy.
  for (const id of ["postgres", "valkey", "mercure"]) {
    await expect(page.getByTestId(`check-${id}`)).toHaveAttribute("data-state", "ok");
  }

  // Browser -> API -> queue -> consumer -> eight carriers -> hub -> browser.
  await expect(page.getByTestId("check-stream")).toHaveAttribute("data-state", "ok");
  await expect(page.getByTestId("check-stream")).toContainText("24 Angebote");

  // WASM result equals the native golden value in every row.
  await expect(page.getByTestId("check-kernel")).toHaveAttribute("data-state", "ok");
  const rows = page.getByTestId("kernel-row");
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    await expect(row).toHaveAttribute("data-matches", "true");
  }

  await expect(page.getByTestId("overall")).toHaveAttribute("data-state", "ok");

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal scroll").toBeLessThanOrEqual(0);
  expect(consoleErrors).toEqual([]);
});

test("a malformed quote request is rejected with a problem document", async ({ request }) => {
  const response = await request.post("/api/v1/quotes/searches", { data: { line: "hausrat", plz: "not-a-plz" } });
  expect(response.status()).toBe(422);
  expect(response.headers()["content-type"]).toContain("application/problem+json");
  expect((await response.json()).errorCode).toBe("INVALID_RISK_PROFILE");
});

test("the footer says the insurers are invented and names where every figure comes from", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Versicherer und Tarife sind erfunden");
  await expect(footer).toContainText("kein Versicherungsvermittler");
  // Each source is a short name; the full citation is one hover (or focus) away.
  for (const [short, full] of [
    ["DWD", "KOSTRA-DWD-2020"],
    ["BKA", "Polizeiliche Kriminalstatistik"],
    ["Zensus", "Zensus 2022"],
    ["BaFin", "Beschwerdestatistik"],
    ["GDV", "Musterbedingungen"],
    ["OpenStreetMap", "OpenStreetMap-Mitwirkende"],
    ["GeoNames", "CC BY 4.0"],
  ] as const) {
    await expect(footer.getByText(short, { exact: true })).toHaveAttribute("title", new RegExp(full));
  }
});
