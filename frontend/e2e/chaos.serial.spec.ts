import { expect, test } from "@playwright/test";
import { COMPLETE, fillIntake, randomSumEuro, watch } from "./support";

const DISTURBED = { nordlicht: "slow", elbkiesel: "dirty", kranichfeld: "flaky" } as const;

test.afterEach(async ({ request }) => {
  for (const carrier of Object.keys(DISTURBED)) {
    await request.put(`/api/v1/chaos/${carrier}`, { data: { mode: "off" } });
  }
});

test("with three carriers disturbed from the drawer, the comparison still completes and says who is missing", async ({
  page,
}) => {
  const { errors } = await watch(page);
  await page.goto("/");
  await fillIntake(page, 70, randomSumEuro());
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);

  await page.getByTestId("chaos").locator("summary").click();
  const names = {
    nordlicht: "Nordlicht Assekuranz",
    elbkiesel: "Elbkiesel Versicherung",
    kranichfeld: "Kranichfeld Direkt",
  };
  for (const [carrier, mode] of Object.entries(DISTURBED)) {
    await page
      .getByTestId("chaos")
      .getByLabel(names[carrier as keyof typeof names], { exact: true })
      .selectOption(mode);
  }
  await expect(page.getByTestId("chaos")).toContainText("3 gestört");

  // New figures, so no remembered answer is reused.
  await page.getByRole("link", { name: "Angaben ändern" }).click();
  await fillIntake(page, 70, randomSumEuro() + 500);
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();

  await expect(page.getByTestId("quote-progress")).toContainText("15 Angebote", { timeout: 10_000 });
  await expect(page.getByTestId("quote-row")).toHaveCount(15);
  const notice = page.getByTestId("degraded");
  for (const name of Object.values(names)) {
    await expect(notice).toContainText(name);
  }
  await expect(page.getByRole("button", { name: "Erneut anfragen" })).toBeVisible();
  expect(errors.filter((e) => !e.includes("Failed to load resource"))).toEqual([]);
});
