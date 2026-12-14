import { expect, test } from "@playwright/test";
import { COMPLETE, fillIntake, randomSumEuro } from "./support";

/**
 * DESIGN target: the first quote is on screen within 800 ms of asking, on a
 * phone with a mid-range mobile connection. Measured with nothing else
 * running against the stack, three fresh searches in a row.
 */
test("the first quote is on screen within 800 ms on a throttled phone", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 40,
    downloadThroughput: 1_125_000,
    uploadThroughput: 375_000,
  });

  const measured: number[] = [];
  for (let round = 0; round < 3; round += 1) {
    await page.goto("/");
    await fillIntake(page, 60 + 5 * round, randomSumEuro());
    await page.getByRole("button", { name: "Tarife vergleichen" }).click();
    const asked = Date.now();
    await expect(page.getByTestId("quote-row").first()).toBeVisible();
    measured.push(Date.now() - asked);
    await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  }

  console.log(`time to first quote, throttled phone: ${measured.join(" / ")} ms`);
  expect(Math.max(...measured), `first quote after ${measured.join(" / ")} ms`).toBeLessThan(800);
});
