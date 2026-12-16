import { expect, type Page, test } from "@playwright/test";
import { COMPLETE, expectSound, fillIntake, randomSumEuro, watch } from "./support";

/** A finished Hausrat comparison for 60 m² in Frankfurt, then the switch to "Ihr Zuhause". */
async function compare(page: Page, { sum, deductible }: { sum?: number; deductible?: number } = {}): Promise<void> {
  await page.goto("/");
  await fillIntake(page, 60, sum ?? randomSumEuro());
  if (deductible !== undefined) {
    await page.locator("#deductible").selectOption(String(deductible));
  }
  await page.getByRole("button", { name: "Tarife vergleichen" }).click();
  await expect(page.getByTestId("quote-progress")).toContainText(COMPLETE);
  // Layout shift from the switch click on, summed in the page until the scene is ready.
  await page.evaluate(() => {
    const state = window as unknown as { __switchShift: number };
    state.__switchShift = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
        if (!entry.hadRecentInput) {
          state.__switchShift += entry.value;
        }
      }
    }).observe({ type: "layout-shift" });
  });
  await page.getByTestId("view-switch").getByRole("button", { name: "Ihr Zuhause" }).click();
  await expect(page).toHaveURL(/ansicht=haus/);
  await expect(page.getByTestId("house-tally")).toContainText("von 7 Schäden bezahlt");
}

const place = (page: Page, id: string) => page.locator(`[data-testid=house-place][data-place=${id}]`);

/** Frames drawn so far, once the count has stopped changing for half a second. */
async function framesAtRest(page: Page): Promise<number> {
  const scene = page.getByTestId("house-scene");
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = Number(await scene.getAttribute("data-frames"));
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [500], timeout: 15_000 },
    )
    .toBe(true);
  return last;
}

test("the house shows what a better tariff buys, room by room, and each room proves it", async ({ page }) => {
  const { errors, layoutShift } = await watch(page);
  const verdictRequests: { url: string; session: string | undefined }[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/verdicts")) {
      verdictRequests.push({ url: request.url(), session: request.headers()["advisory-session"] });
    }
  });
  await compare(page);
  // List or house, never both: choosing happens in the list.
  await expect(page.getByTestId("quote-row")).toHaveCount(0);

  // Basis has no natural-hazard cover and no bicycle theft; it is compared with a tariff that pays more.
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await expect(page.locator("#house-rival")).not.toHaveValue("");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const line = page.getByTestId("compare-line");
  await expect(line).toContainText(/^\+\d+\s€ im Jahr: /);
  await expect(line).toContainText("Keller");
  await expect(place(page, "keller")).toHaveAttribute("data-tone", "bad");
  await expect(place(page, "keller")).toContainText("Nicht versichert");
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-tones", /keller:bad/);
  // From the small breakpoint up, the picture says the verdict in words; on a phone the buttons do.
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    await expect(page.getByTestId("house-scene").locator("[data-label=keller]")).toContainText("nicht versichert");
  }

  // The toggle lights the house as the other tariff would.
  const toggle = page.getByTestId("compare-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(place(page, "keller")).toHaveAttribute("data-tone", "good");
  await expect(place(page, "kueche")).toHaveAttribute("data-tone", "good");
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-tones", /keller:good/);

  // A room opens the proof: the verdict with the verbatim sentence, on the advisory record.
  await place(page, "keller").click();
  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "true");
  const proof = page.getByTestId("house-proof");
  await expect(proof).toContainText("Starkregen flutet den Keller");
  await expect(proof.getByTestId("verdict")).toHaveAttribute("data-outcome", "COVERED");
  await expect(proof.getByTestId("citation").first()).toBeVisible();
  // Back to your tariff: the open room is asked again.
  await toggle.click();
  await expect(proof.getByTestId("verdict")).toHaveAttribute("data-outcome", "NOT_COVERED");
  // Escape returns to the whole house.
  await page.keyboard.press("Escape");
  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "false");

  const singles = verdictRequests.filter((r) => !r.url.endsWith("verdicts:batch"));
  expect(singles.length).toBeGreaterThanOrEqual(2);
  expect(singles.every((r) => typeof r.session === "string" && r.session.length > 0)).toBe(true);
  expect(verdictRequests.some((r) => r.url.endsWith("verdicts:batch"))).toBe(true);

  // Drawn on demand: nothing is drawn while nothing moves.
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  const switchShift = await page.evaluate(() => (window as unknown as { __switchShift: number }).__switchShift);
  expect(switchShift, "layout shift from the switch click until the scene is ready").toBeLessThanOrEqual(0.01);
  const before = await framesAtRest(page);
  await page.waitForTimeout(1_500);
  expect(Number(await scene.getAttribute("data-frames"))).toBe(before);

  await expectSound(page, "house");
  expect(await layoutShift(), "cumulative layout shift").toBeLessThanOrEqual(0.01);
  expect(errors).toEqual([]);
});

test("what you own changes the comparison", async ({ page }) => {
  const { errors } = await watch(page);
  const bodies: { claims: Record<string, { householdValueCents?: number }> }[] = [];
  const singles: { householdValueCents?: number }[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") {
      return;
    }
    if (request.url().endsWith("verdicts:batch")) {
      bodies.push(request.postDataJSON());
    } else if (request.url().includes("/verdicts")) {
      singles.push(request.postDataJSON());
    }
  });
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const line = page.getByTestId("compare-line");
  await expect(line).toContainText("Keller");
  const before = await line.textContent();

  // Every claim carries the household value: 60 m² at 650 euros.
  expect(bodies.length).toBeGreaterThan(0);
  for (const body of bodies) {
    expect(Object.values(body.claims).every((c) => c.householdValueCents === 3_900_000)).toBe(true);
  }
  await place(page, "keller").click();
  await expect(page.getByTestId("house-proof").getByTestId("verdict")).toBeVisible();
  expect(singles.length).toBeGreaterThan(0);
  expect(singles.every((c) => c.householdValueCents === 3_900_000)).toBe(true);
  await page.keyboard.press("Escape");

  const owned = page.getByTestId("house-owned");
  await expect(page.getByRole("group", { name: "Was Sie haben" })).toBeVisible();
  await owned.getByLabel("Fahrrad").uncheck();
  await owned.getByLabel("Keller genutzt").uncheck();
  await expect(page).toHaveURL(/hat=cafe(&|$)/);
  await expect(page).toHaveURL(/ansicht=haus/);
  await expect(place(page, "flur")).toContainText("nicht genutzt");
  await expect(place(page, "keller")).toContainText("nicht genutzt");
  await expect(place(page, "keller")).toHaveAttribute("data-tone", "none");
  await expect(page.getByTestId("house-tally")).toContainText("von 5 Schäden bezahlt");
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-tones", /keller:none/);
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    await expect(page.getByTestId("house-scene").locator("[data-label=keller]")).toContainText("nicht genutzt");
  }
  await expect(line).not.toHaveText(before ?? "");

  // The switches are in the address, so they survive a reload.
  await page.reload();
  await expect(page.getByTestId("house-tally")).toContainText("von 5 Schäden bezahlt");
  await expect(owned.getByLabel("Fahrrad")).not.toBeChecked();
  await expect(owned.getByLabel("Laptop unterwegs")).toBeChecked();
  await expect(owned.getByLabel("Keller genutzt")).not.toBeChecked();
  await expect(place(page, "flur")).toContainText("nicht genutzt");
  await expectSound(page, "house-owned");
  expect(errors).toEqual([]);
});

test("a rival that closes nothing you have is not offered as a gain", async ({ page }) => {
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("elbkiesel-hausrat-basis");
  await page.locator("#house-rival").selectOption("kranichfeld-hausrat-komfort");
  const owned = page.getByTestId("house-owned");
  // Before anything is switched off, the cellar is the gap the dearer tariff closes.
  await expect(page.getByTestId("compare-caption")).toContainText(
    /^Zehn Jahre Aufpreis \(\d[\d.]*\u00a0€\) gegen einen Kellerschaden \(5\.000\u00a0€\)\.$/,
  );
  await owned.getByLabel("Fahrrad").uncheck();
  await owned.getByLabel("Laptop unterwegs").uncheck();
  await owned.getByLabel("Keller genutzt").uncheck();
  await expect(page).toHaveURL(/hat=(&|$)/);
  await expect(page.getByTestId("house-tally")).toContainText("von 4 Schäden bezahlt");
  // Kranichfeld Komfort pays more than Elbkiesel Basis only in the cellar (5 000 vs 0 €); every other room pays the same, with the same outcome.
  await expect(page.getByTestId("compare-line")).toContainText(
    /^Für das, was Sie haben, zahlt .+ nicht mehr als .+\.$/,
  );
  await expect(page.getByTestId("compare-toggle")).toBeDisabled();
  await expect(page.getByTestId("compare-caption")).toHaveCount(0);
  for (const id of ["flur", "cafe", "keller"]) {
    await expect(place(page, id)).toContainText("nicht genutzt");
    await expect(place(page, id)).toHaveAttribute("data-tone", "none");
  }
  expect(errors).toEqual([]);
});

/** The scene's light level per room, from data-levels ("keller:0 bad:0.51 …"). */
async function levels(page: Page): Promise<Record<string, number>> {
  const text = (await page.getByTestId("house-scene").getAttribute("data-levels")) ?? "";
  return Object.fromEntries(text.split(" ").map((pair) => [pair.split(":")[0], Number(pair.split(":")[1])]));
}

const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test("a note says what the room pays", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "notes stand in the picture from 1024 px");
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.scrollIntoViewIfNeeded();
  const note = scene.locator("xpath=..").locator("[data-note=keller]");
  await expect(note).toContainText("Starkregen 5.000\u00a0€ · zahlt 0\u00a0€");
  await expect(page.getByText("Beträge: Beispielschaden je Raum")).toBeVisible();
  // Never more than four at once.
  expect(await page.locator("[data-note]").count()).toBeLessThanOrEqual(4);
  // The button says it too, and the proof panel agrees.
  await expect(place(page, "keller")).toContainText("zahlt 0\u00a0€");
  await place(page, "keller").click();
  const proof = page.getByTestId("house-proof");
  await expect(proof.getByTestId("verdict")).toHaveAttribute("data-outcome", "NOT_COVERED");
  // A room that pays: the note's figure is the proof panel's, a possible cut never shown as full payment.
  await place(page, "kueche").click();
  await scene.scrollIntoViewIfNeeded();
  await expect(page.locator("[data-note=kueche]")).toContainText("zahlt bis 6.000\u00a0€, Kürzung möglich");
  await expect(proof.getByTestId("payout")).toContainText("Höchstens 6.000,00\u00a0€");
  expect(errors).toEqual([]);
});

test("after a switch to the rival, no note covers a room label", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "notes stand in the picture from 1024 px");
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.scrollIntoViewIfNeeded();
  await expect(page.locator("[data-note]").first()).toBeVisible();
  // The labels change their words (and widths) with the tariff shown.
  await page.getByTestId("compare-toggle").click();
  await expect(scene.locator("[data-label=keller]")).toContainText("bezahlt");
  await framesAtRest(page);
  await expect(page.locator("[data-note=keller]")).toContainText("zahlt 5.000\u00a0€");
  const notes = await page.locator("[data-note]").all();
  const labels = await scene.locator("[data-label]").all();
  for (const note of notes) {
    const a = await note.boundingBox();
    for (const label of labels) {
      const b = await label.boundingBox();
      if (a !== null && b !== null) {
        expect(overlap(a, b), `${await note.getAttribute("data-note")} covers a label`).toBe(false);
      }
    }
  }
  expect(errors).toEqual([]);
});

test("at 390 only the focused room has a note", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390", "phone only");
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.scrollIntoViewIfNeeded();
  await framesAtRest(page);
  await expect(page.locator("[data-note]")).toHaveCount(0);

  const label = await scene.locator("[data-label=keller]").boundingBox();
  if (label === null) {
    throw new Error("the cellar has no label");
  }
  await page.touchscreen.tap(label.x + label.width / 2, label.y + label.height + 18);
  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "true");
  await scene.scrollIntoViewIfNeeded();
  const note = page.locator("[data-note]");
  await expect(note).toHaveCount(1);
  await expect(note).toHaveAttribute("data-note", "keller");
  await expect(note).toBeVisible();
  await framesAtRest(page);
  const box = await scene.boundingBox();
  const at = await note.boundingBox();
  const keller = await scene.locator("[data-label=keller]").boundingBox();
  if (box === null || at === null || keller === null) {
    throw new Error("no box");
  }
  expect(at.x).toBeGreaterThanOrEqual(box.x);
  expect(at.y).toBeGreaterThanOrEqual(box.y);
  expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width);
  expect(at.y + at.height).toBeLessThanOrEqual(box.y + box.height);
  expect(overlap(at, keller), "the note covers the cellar's label").toBe(false);
  expect(errors).toEqual([]);
});

/** Every shown note's box, and that none covers a room label or another note. */
async function notesClear(page: Page): Promise<number> {
  const scene = page.getByTestId("house-scene");
  const notes = await page.locator("[data-note]").all();
  const labels = await scene.locator("[data-label]").all();
  const boxes: { id: string | null; box: { x: number; y: number; width: number; height: number } }[] = [];
  for (const note of notes) {
    const box = await note.boundingBox();
    if (box !== null) {
      boxes.push({ id: await note.getAttribute("data-note"), box });
    }
  }
  for (const { id, box } of boxes) {
    for (const label of labels) {
      const b = await label.boundingBox();
      if (b !== null) {
        expect(overlap(box, b), `${id} covers a label`).toBe(false);
      }
    }
    for (const other of boxes) {
      if (other.id !== id) {
        expect(overlap(box, other.box), `${id} covers ${other.id}`).toBe(false);
      }
    }
  }
  return boxes.length;
}

test("on a wide screen, at least two notes stand in the picture at rest, in base and in compare", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop-1440", "notes stand in the picture from 1024 px");
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.scrollIntoViewIfNeeded();
  await framesAtRest(page);
  await expect.poll(() => page.locator("[data-note]").count()).toBeGreaterThanOrEqual(2);
  expect(await notesClear(page)).toBeGreaterThanOrEqual(2);

  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  await expect(page.getByTestId("compare-line")).toContainText("Keller");
  await framesAtRest(page);
  await expect.poll(() => page.locator("[data-note]").count()).toBeGreaterThanOrEqual(2);
  expect(await notesClear(page)).toBeGreaterThanOrEqual(2);
  // At rest a compare note names the other tariff's payout; the price is said once, in the line.
  await expect(page.locator("[data-note=keller]")).toContainText("Komfort: zahlt 5.000\u00a0€");
  await expect(page.locator("[data-note=keller]")).not.toContainText("im Jahr");
  // Focused, the note gives the price difference too.
  await place(page, "keller").click();
  await scene.scrollIntoViewIfNeeded();
  await expect(page.locator("[data-note=keller]")).toContainText(/\+\d+\u00a0€ im Jahr/);
  expect(errors).toEqual([]);
});

test("at 1600×1000 the picture at rest names at least three rooms in base and two in compare", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop-1440", "one desktop run, resized to the reference screen");
  await page.setViewportSize({ width: 1600, height: 1000 });
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.scrollIntoViewIfNeeded();
  await framesAtRest(page);
  await expect.poll(() => page.locator("[data-note]").count()).toBeGreaterThanOrEqual(3);
  expect(await notesClear(page)).toBeGreaterThanOrEqual(3);

  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  await expect(page.getByTestId("compare-line")).toContainText("Keller");
  await framesAtRest(page);
  await expect.poll(() => page.locator("[data-note]").count()).toBeGreaterThanOrEqual(2);
  expect(await notesClear(page)).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("on a phone, each owned room tapped shows its one note, in the picture, off its label", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390", "phone only");
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  for (const id of ["keller", "flur", "kueche", "cafe"]) {
    await place(page, id).tap();
    await expect(place(page, id)).toHaveAttribute("aria-pressed", "true");
    await scene.scrollIntoViewIfNeeded();
    await framesAtRest(page);
    const note = page.locator("[data-note]");
    await expect(note).toHaveCount(1);
    await expect(note).toHaveAttribute("data-note", id);
    const box = await scene.boundingBox();
    const at = await note.boundingBox();
    const label = await scene.locator(`[data-label=${id}]`).boundingBox();
    if (box === null || at === null || label === null) {
      throw new Error(`no box for ${id}`);
    }
    expect(at.x).toBeGreaterThanOrEqual(box.x);
    expect(at.y).toBeGreaterThanOrEqual(box.y);
    expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width);
    expect(at.y + at.height).toBeLessThanOrEqual(box.y + box.height);
    expect(overlap(at, label), `the ${id} note covers its label`).toBe(false);
  }
  expect(errors).toEqual([]);
});

test("when the compared tariff goes away, the open room's proof follows the tariff shown", async ({ page }) => {
  const { errors } = await watch(page);
  // Among the dearer tariffs only Kranichfeld Komfort leaves the laptop unpaid, so the cheapest one
  // above it differs from it only there: switching the laptop off leaves nothing better to compare.
  await page.route("**/verdicts:batch", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { verdicts: Record<string, Record<string, unknown>> };
    const mine = body.verdicts["kranichfeld-hausrat-komfort"];
    if (mine !== undefined) {
      for (const id of Object.keys(body.verdicts)) {
        if (id !== "kranichfeld-hausrat-komfort" && !id.endsWith("-basis")) {
          body.verdicts[id] = structuredClone(mine);
        }
      }
      body.verdicts["kranichfeld-hausrat-komfort"] = {
        ...mine,
        cafe: { ...(mine.cafe as object), outcome: "NOT_COVERED", payoutCents: 0 },
      };
    }
    await route.fulfill({ response, json: body });
  });
  await compare(page, { sum: 80_000 });
  await page.locator("#house-base").selectOption("kranichfeld-hausrat-komfort");
  await expect(page.locator("#house-rival")).toHaveValue("elbkiesel-hausrat-komfort");
  const toggle = page.getByTestId("compare-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  // The kitchen: Elbkiesel Komfort pays it in full, Kranichfeld Komfort may cut.
  await place(page, "kueche").click();
  const proof = page.getByTestId("house-proof").getByTestId("verdict");
  await expect(proof).toHaveAttribute("data-outcome", "COVERED");
  await page.getByTestId("house-owned").getByLabel("Laptop unterwegs").uncheck();
  await expect(page.locator("#house-rival")).toHaveValue("");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(place(page, "kueche")).toHaveAttribute("data-tone", "wait");
  await expect(proof).toHaveAttribute("data-outcome", "REDUCTION_POSSIBLE");
  expect(errors).toEqual([]);
});

test("underinsurance dims the rooms", async ({ page }) => {
  const { errors } = await watch(page);
  // 20 000 € for 60 m², far below the 39 000 € from which tariffs waive the deduction.
  await compare(page, { sum: 20_000 });
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-ready", "true");
  await expect.poll(async () => (await levels(page)).bad).toBeLessThan(1);
  expect((await levels(page)).bad).toBeGreaterThan(0);
  await expect(page.getByText("Gedämpftes Licht: der Tarif zahlt nur einen Teil")).toBeVisible();
  await expect(page.getByTestId("house-trap")).toContainText("§ 75 VVG");
  expect(errors).toEqual([]);
});

test("a deductible does not dim", async ({ page }) => {
  const { errors } = await watch(page);
  await compare(page, { deductible: 15_000 });
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await expect(place(page, "dach")).toHaveAttribute("data-tone", "good");
  await expect.poll(async () => (await levels(page)).dach).toBe(1);
  await expect(place(page, "dach")).toContainText("nach 150\u00a0€ Selbstbeteiligung");
  // The payout is said once, in the note line, not again in another format before it.
  await expect(place(page, "dach").locator("span.text-muted").first()).toHaveText(": Versichert");
  await expect(page.getByText("Gedämpftes Licht")).toHaveCount(0);
  await place(page, "dach").click();
  await scene.scrollIntoViewIfNeeded();
  await expect(page.locator("[data-note=dach]")).toContainText("zahlt 2.350\u00a0€ nach 150\u00a0€ Selbstbeteiligung");
  expect(errors).toEqual([]);
});

test("the house keeps its state across a round trip to the list, without loading the scene again", async ({ page }) => {
  const furniture: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("furniture.glb")) {
      furniture.push(request.url());
    }
  });
  await compare(page);
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-ready", "true");
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const toggle = page.getByTestId("compare-toggle");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await place(page, "keller").click();
  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "true");
  const requestsBefore = furniture.length;
  expect(requestsBefore).toBeGreaterThan(0);

  const views = page.getByTestId("view-switch");
  await views.getByRole("button", { name: "Liste" }).click();
  await expect(page.getByTestId("quote-row").first()).toBeVisible();
  await expect(page.getByTestId("house")).toBeHidden();
  await views.getByRole("button", { name: "Ihr Zuhause" }).click();
  await expect(page.getByTestId("house")).toBeVisible();

  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-tones", /keller:good/);
  expect(furniture.length, "furniture.glb fetched again").toBe(requestsBefore);
});

test("opening a room plays its scene once, and a late answer never lands under the wrong tariff", async ({ page }) => {
  const { errors } = await watch(page);
  await compare(page);
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await framesAtRest(page);
  const scenes = Number((await scene.getAttribute("data-scenes")) ?? "0");

  await place(page, "keller").click();
  await expect(page.getByTestId("house-proof").getByTestId("verdict")).toHaveAttribute("data-outcome", "NOT_COVERED");
  await framesAtRest(page);
  expect(Number(await scene.getAttribute("data-scenes"))).toBe(scenes + 1);

  // Komfort's answer is slow; by the time it arrives the person is back on Basis.
  await page.route("**/tariffs/nordlicht-hausrat-komfort/verdicts", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  const toggle = page.getByTestId("compare-toggle");
  await toggle.click();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(2_500);
  await expect(page.getByTestId("house-proof").getByTestId("verdict")).toHaveAttribute("data-outcome", "NOT_COVERED");
  // Choosing no comparison is not the same as there being nothing better.
  await page.locator("#house-rival").selectOption("");
  await expect(page.getByTestId("compare-line")).toHaveText("Kein Vergleich gewählt.");
  await expect(toggle).toBeDisabled();
  expect(errors).toEqual([]);
});

test("on a phone, a swipe on the house scrolls the page and a tap opens a room", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-390", "touch only");
  const { errors } = await watch(page);
  await compare(page);
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.scrollIntoViewIfNeeded();
  const box = await scene.boundingBox();
  if (box === null) {
    throw new Error("the scene has no box");
  }

  const before = await page.evaluate(() => window.scrollY);
  // A finger dragged up across the house, as raw touch events: Linux Chromium ignores
  // synthesized scroll gestures, and CI runs on Linux.
  const cdp = await page.context().newCDPSession(page);
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height * 0.6);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 10; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - step * 20 }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);

  // A tap just under the cellar's label lands in the cellar.
  await scene.scrollIntoViewIfNeeded();
  const label = await scene.locator("[data-label=keller]").boundingBox();
  if (label === null) {
    throw new Error("the cellar has no label");
  }
  await page.touchscreen.tap(label.x + label.width / 2, label.y + label.height + 18);
  await expect(place(page, "keller")).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

/** "Nordlicht Basis · 123,45 €" → 12345 */
const centsOfLabel = (label: string) => Number(label.split("·")[1]?.replace(/[^0-9]/g, ""));
const euros = (cents: number) => `${Math.round(cents / 100).toLocaleString("de-DE")} €`;
const plain = (text: string | null) => (text ?? "").replaceAll("\u00a0", " ").trim();

/** "… Versicherer 4.846,25 €, Sie selbst 150,00 €" → [484625, 15000] */
const settledCents = (text: string): [number, number] => {
  const cents = (label: string) => Number(new RegExp(`${label} ([\\d.,]+)`).exec(text)?.[1]?.replace(/[.,]/g, ""));
  return [cents("Versicherer"), cents("Sie selbst")];
};

test("the ledger adds up", async ({ page }) => {
  const { errors } = await watch(page);
  // Seed 129896 brings eight claims in ten years for this household; the deductible makes each its own share.
  await compare(page, { sum: 80_000, deductible: 15_000 });
  await page.goto("/vergleich?jahre=129896&ansicht=haus");
  await expect(page.getByTestId("house-tally")).toContainText("von 7 Schäden bezahlt");
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const base = centsOfLabel((await page.locator("#house-base option:checked").textContent()) ?? "");
  const rival = centsOfLabel((await page.locator("#house-rival option:checked").textContent()) ?? "");
  expect(base).toBeGreaterThan(0);
  expect(rival).toBeGreaterThan(0);

  const ledger = page.getByTestId("house-ledger");
  await expect(ledger.locator("thead th")).toHaveCount(2);
  const premiums = ledger.getByTestId("ledger-Beiträge");
  await expect(premiums).toHaveCount(2);
  await expect(premiums.nth(0)).toHaveText("0 €");
  expect(plain(await premiums.nth(1).textContent())).toBe("0 €");

  await page.locator("#years-scrub").fill("5");
  await expect.poll(async () => plain(await premiums.nth(0).textContent())).toBe(euros(base * 5));
  // The ledger keeps the last complete pair until the one chosen is priced.
  await expect.poll(async () => plain(await premiums.nth(1).textContent())).toBe(euros(rival * 5));
  await expect(ledger.getByTestId("ledger-line")).toContainText("Über 5 Jahre");
  await expect(ledger.getByRole("link", { name: "Modellannahmen" })).toBeVisible();

  // All ten years: the ledger's money for the tariff shown is the sum of what the timeline settled.
  await page.locator("#years-scrub").fill("10");
  await expect(page.getByTestId("years-progress")).toContainText("Jahr 10 von 10: 8 Schäden.");
  const events = await page.getByTestId("years-events").locator("li").allInnerTexts();
  expect(events.length).toBeGreaterThan(7);
  const [insurer, household] = events
    .map((e) => settledCents(e.replaceAll("\u00a0", " ")))
    .reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
  expect(household).toBeGreaterThan(0);
  await expect.poll(async () => plain(await premiums.nth(0).textContent())).toBe(euros(base * 10));
  expect(plain(await ledger.getByTestId("ledger-Von der Versicherung bezahlt").nth(0).textContent())).toBe(
    euros(insurer),
  );
  expect(plain(await ledger.getByTestId("ledger-Selbst getragen").nth(0).textContent())).toBe(euros(household));
  expect(errors).toEqual([]);
});

test("the ledger and the timeline stay up while another tariff is being priced", async ({ page }) => {
  const { errors } = await watch(page);
  await compare(page);
  await page.goto("/vergleich?jahre=5&ansicht=haus");
  await expect(page.getByTestId("house-tally")).toContainText("von 7 Schäden bezahlt");
  await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
  await page.locator("#house-rival").selectOption("nordlicht-hausrat-komfort");
  const ledger = page.getByTestId("house-ledger");
  await page.locator("#years-scrub").fill("5");
  await expect(ledger.getByTestId("ledger-Beiträge")).toHaveCount(2);

  // The next batch is held back; until it comes, the last answers keep standing.
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/verdicts:batch", async (route) => {
    await held;
    await route.continue();
  });
  await page.locator("#house-base").selectOption("nordlicht-hausrat-komfort");
  await page.waitForTimeout(600);
  await expect(ledger).toBeVisible();
  await expect(ledger.getByTestId("ledger-Beiträge").first()).toBeVisible();
  await expect(page.getByTestId("years-progress")).not.toHaveText("Wird gerechnet …");
  release();
  await expect(ledger).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the house stands still, and ten years can be dragged through, replayable by their seed", async ({ page }) => {
    const { errors } = await watch(page);
    await compare(page);
    await expect(page.getByTestId("house-scene")).toHaveAttribute("data-tones", /keller:(good|wait|bad)/);

    // The seed sits in the address; this one has a stolen bicycle and a burst pipe.
    await page.goto("/vergleich?jahre=5&ansicht=haus");
    await expect(page.getByTestId("house-tally")).toContainText("von 7 Schäden bezahlt");
    await page.locator("#house-base").selectOption("nordlicht-hausrat-basis");
    const years = page.getByTestId("house-years");
    await expect(years.getByTestId("years-seed")).toHaveText("Startwert 5");
    await expect(years.getByTestId("years-progress")).toHaveText("10 Jahre bereit.");

    const scrub = page.locator("#years-scrub");
    await scrub.fill("10");
    await expect(scrub).toHaveAttribute("aria-valuetext", "Jahr 10 von 10");
    await expect(years.getByTestId("years-progress")).toHaveText("Jahr 10 von 10: 2 Schäden.");
    const events = years.getByTestId("years-events").locator("li");
    await expect(events).toHaveCount(2);
    await expect(events.nth(0)).toContainText("Flur");
    await expect(events.nth(0)).toContainText("Nicht versichert: Versicherer 0,00 €");
    await expect(events.nth(1)).toContainText("Bad");
    await expect(years.getByTestId("years-landscape")).toContainText("im Mittel");
    // Back to year 3: the list follows the scrubber.
    await scrub.fill("3");
    await expect(events).toHaveCount(1);

    // Komfort insures bicycles: the same year, paid differently.
    await page.locator("#house-base").selectOption("nordlicht-hausrat-komfort");
    await expect(events.nth(0)).not.toContainText("Nicht versichert");

    // Under reduced motion the house is still drawn, and it does not move.
    const scene = page.getByTestId("house-scene");
    await expect(scene).toHaveAttribute("data-ready", "true");
    const before = await framesAtRest(page);
    await page.waitForTimeout(1_500);
    expect(Number(await scene.getAttribute("data-frames"))).toBe(before);

    // Another run changes the address, so it can be shared and replayed.
    await years.getByRole("button", { name: "Anderer Verlauf" }).click();
    await expect(page).toHaveURL(/jahre=\d+/);
    await expect(page).not.toHaveURL(/jahre=5(&|$)/);

    await expectSound(page, "house-calm");
    expect(errors).toEqual([]);
  });
});

test("without WebGL the house is painted stills, and every room still proves its answer", async ({ page }) => {
  const { errors } = await watch(page);
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === "webgl2" ? null : (original as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof original;
  });
  await compare(page);
  const stills = page.getByTestId("house-stills");
  await expect(stills).toBeVisible();
  await expect(page.getByTestId("house-scene")).toHaveCount(0);
  await expect(stills.locator("[data-place=keller]")).toHaveAttribute("data-tone", /good|wait|bad/);
  // The labels are placed again at this size: none covers another.
  const spots = await stills.locator("[data-place]").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute("data-place"), x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
  for (const [i, a] of spots.entries()) {
    for (const b of spots.slice(i + 1)) {
      expect(overlap(a, b), `stills labels ${a.id} and ${b.id} overlap`).toBe(false);
    }
  }
  await place(page, "keller").click();
  await expect(page.getByTestId("house-proof").getByTestId("verdict")).toHaveAttribute("data-outcome", /.+/);
  await expectSound(page, "house-stills");
  expect(errors).toEqual([]);
});

test("when the GPU drops the scene, the stills take its place and the rooms keep working", async ({ page }) => {
  const { errors } = await watch(page);
  await compare(page);
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await scene.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  await expect(page.getByTestId("house-stills")).toBeVisible();
  await expect(scene).toHaveCount(0);
  await place(page, "keller").click();
  await expect(page.getByTestId("house-proof").getByTestId("verdict")).toHaveAttribute("data-outcome", /.+/);
  expect(errors.filter((e) => !/CONTEXT_LOST|context lost/i.test(e))).toEqual([]);
});

test("when the furniture cannot load, the stills take over without an error on the page", async ({ page }) => {
  const { errors } = await watch(page);
  await page.route("**/house/furniture.glb", (route) => route.fulfill({ status: 404 }));
  await compare(page);
  await expect(page.getByTestId("house-stills")).toBeVisible();
  await expect(page.getByTestId("house-scene")).toHaveCount(0);
  // The browser itself reports the 404; nothing else may reach the console.
  expect(errors.filter((e) => !e.includes("Failed to load resource"))).toEqual([]);
});

test("a missing texture leaves the house standing", async ({ page }) => {
  const { errors } = await watch(page);
  await page.route("**/house/tex/oak*", (route) => route.fulfill({ status: 404 }));
  await compare(page);
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("house-stills")).toHaveCount(0);
  // The browser itself reports the 404; nothing else may reach the console.
  expect(errors.filter((e) => !e.includes("Failed to load resource"))).toEqual([]);
});

test("without any texture the house still stands, drawn, not as stills", async ({ page }) => {
  const { errors } = await watch(page);
  await page.route("**/house/tex/**", (route) => route.fulfill({ status: 404 }));
  await compare(page);
  await expect(page.getByTestId("house-scene")).toHaveAttribute("data-ready", "true");
  await framesAtRest(page);
  await expect(page.getByTestId("house-stills")).toHaveCount(0);
  // The browser itself reports the 404s; nothing else may reach the console.
  expect(errors.filter((e) => !e.includes("Failed to load resource"))).toEqual([]);
});

test("the street joins the house once it is drawn, and then the scene rests", async ({ page }) => {
  const { errors } = await watch(page);
  await compare(page);
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await expect(scene).toHaveAttribute("data-street", "true");
  const rest = await framesAtRest(page);
  await page.waitForTimeout(1000);
  expect(Number(await scene.getAttribute("data-frames"))).toBe(rest);
  expect(errors).toEqual([]);
});

test("a street that cannot load leaves the house standing on its own ground", async ({ page }) => {
  const { errors } = await watch(page);
  await page.route("**/assets/street-*.js", (route) => route.fulfill({ status: 404 }));
  await compare(page);
  const scene = page.getByTestId("house-scene");
  await expect(scene).toHaveAttribute("data-ready", "true");
  await framesAtRest(page);
  await expect(scene).not.toHaveAttribute("data-street", "true");
  await expect(page.getByTestId("house-stills")).toHaveCount(0);
  // The browser itself reports the 404; nothing else may reach the console.
  expect(errors.filter((e) => !e.includes("Failed to load resource"))).toEqual([]);
});

test.describe("in a dark colour scheme", () => {
  test.use({ colorScheme: "dark" });

  test("the house and its controls read well", async ({ page }) => {
    const { errors } = await watch(page);
    await compare(page);
    await expect(page.getByTestId("house-scene")).toHaveAttribute("data-ready", "true");
    await place(page, "bad").click();
    await expect(page.getByTestId("house-proof").getByTestId("verdict")).toBeVisible();
    await expectSound(page, "house-dark");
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
