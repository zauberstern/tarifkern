import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * The quote search over HTTP and the hub, without the UI. Runs once (not per
 * viewport) and serially. Chaos switches belong to one request context (its
 * tk_visitor cookie): a switch set through `request` acts on searches sent
 * through `request` only.
 */
test.describe.configure({ mode: "serial" });

type SearchEvent = { seq: number; type: string; data: Record<string, unknown> };
type Started = { searchId: string; topic: string; hub: string; eventsUrl: string; complete: boolean };

/** A household no earlier run has asked for, so nothing comes from a cache. */
const freshRisk = () => ({
  line: "hausrat",
  plz: "60311",
  area: 60,
  sum: (40 + Math.floor(Math.random() * 4_000)) * 100_000,
  deductible: 0,
  claims: 0,
  elementar: true,
  variant: "",
});

async function eventsWhenComplete(request: APIRequestContext, eventsUrl: string): Promise<SearchEvent[]> {
  let events: SearchEvent[] = [];
  await expect(async () => {
    const body = (await (await request.get(eventsUrl)).json()) as { events: SearchEvent[]; complete: boolean };
    events = body.events;
    expect(body.complete).toBe(true);
  }).toPass({ timeout: 8_000, intervals: [100] });
  return events;
}

const setChaos = (request: APIRequestContext, carrier: string, mode: string) =>
  request.put(`/api/v1/chaos/${carrier}`, { data: { mode } });

test("a search returns at once and every carrier's quotes arrive as numbered events", async ({ request }) => {
  const response = await request.post("/api/v1/quotes/searches", { data: freshRisk() });
  expect(response.status()).toBe(202);
  const started = (await response.json()) as Started;
  expect(started.searchId).toMatch(/^[0-9a-f]{64}$/);
  expect(response.headers()["set-cookie"]).toContain("httponly");

  const events = await eventsWhenComplete(request, started.eventsUrl);
  expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
  expect(events.filter((e) => e.type === "quote")).toHaveLength(24);
  expect(events.at(-1)?.type).toBe("quote_complete");
  expect(events.at(-1)?.data).toMatchObject({ quoted: 24, degraded: [], declined: [] });

  // A reader who already has everything is still told the search is complete.
  const tail = await request.get(`${started.eventsUrl}?after=${events.length}`);
  expect(await tail.json()).toEqual({ events: [], complete: true });
});

test("two identical searches at the same moment cause one fan-out, and a later one is served from the log", async ({
  request,
}) => {
  const risk = freshRisk();
  const [a, b] = await Promise.all([
    request.post("/api/v1/quotes/searches", { data: risk }),
    request.post("/api/v1/quotes/searches", { data: risk }),
  ]);
  const started = (await a.json()) as Started;
  expect(((await b.json()) as Started).searchId).toBe(started.searchId);

  const events = await eventsWhenComplete(request, started.eventsUrl);
  expect(events.filter((e) => e.type === "quote")).toHaveLength(24);
  expect(events.filter((e) => e.type === "quote_complete")).toHaveLength(1);

  const again = await request.post("/api/v1/quotes/searches", { data: risk });
  expect(again.status()).toBe(200);
  expect(((await again.json()) as Started).complete).toBe(true);
  expect(await eventsWhenComplete(request, started.eventsUrl)).toEqual(events);
});

test("a slow, a dirty and a failing carrier are reported while the others still quote", async ({ request }) => {
  await setChaos(request, "nordlicht", "slow");
  await setChaos(request, "kranichfeld", "dirty");
  await setChaos(request, "fichtenmoor", "flaky");

  const risk = freshRisk();
  const response = await request.post("/api/v1/quotes/searches", { data: risk });
  expect(response.status()).toBe(202);
  const started = (await response.json()) as Started;
  const events = await eventsWhenComplete(request, started.eventsUrl);

  expect(events.filter((e) => e.type === "quote")).toHaveLength(15);
  const reported = (events.at(-1)?.data.degraded ?? []) as { carrier: string; reason: string }[];
  const degraded = reported.sort((x, y) => x.carrier.localeCompare(y.carrier));
  expect(degraded).toEqual([
    { carrier: "fichtenmoor", reason: "unavailable" },
    { carrier: "kranichfeld", reason: "schema" },
    { carrier: "nordlicht", reason: "timeout" },
  ]);

  // Failures are never cached: once the carriers recover, the same search runs again and is whole.
  for (const carrier of ["nordlicht", "kranichfeld", "fichtenmoor"]) {
    await setChaos(request, carrier, "off");
  }
  const retry = await request.post("/api/v1/quotes/searches", { data: risk });
  expect(retry.status()).toBe(202);
  const healed = await eventsWhenComplete(request, ((await retry.json()) as Started).eventsUrl);
  expect(healed.filter((e) => e.type === "quote")).toHaveLength(24);
});

test("the hub refuses a subscriber without a token or with a forged one", async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext(baseURL === undefined ? {} : { baseURL });
  const topic = encodeURIComponent(`https://tarifkern.invalid/searches/${"a".repeat(64)}`);

  expect((await anonymous.get(`/.well-known/mercure?match=${topic}`)).status()).toBe(401);
  const forged = await anonymous.get(`/.well-known/mercure?match=${topic}`, {
    headers: { Cookie: "mercure_access_token=eyJhbGciOiJub25lIn0.e30." },
  });
  expect(forged.status()).toBe(401);
  await anonymous.dispose();
});

test("a subscriber receives its own search and nothing of another", async ({ page, playwright, baseURL }) => {
  await page.goto("/");
  // One slow carrier keeps both searches publishing for about 2.5 s, long enough to be listening.
  // Each side switches it for itself: the page's context and the other context are two visitors.
  await setChaos(page.request, "nordlicht", "slow");

  const other = await playwright.request.newContext(baseURL === undefined ? {} : { baseURL });
  await setChaos(other, "nordlicht", "slow");
  const theirs = (await (await other.post("/api/v1/quotes/searches", { data: freshRisk() })).json()) as Started;

  const counts = await page.evaluate(
    async ({ mine, theirTopic }) => {
      const started = (await (
        await fetch("/api/v1/quotes/searches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mine),
        })
      ).json()) as { topic: string; hub: string };
      const listen = (topic: string) =>
        new Promise<number>((resolve) => {
          let received = 0;
          const source = new EventSource(`${started.hub}?match=${encodeURIComponent(topic)}`, {
            withCredentials: true,
          });
          for (const type of ["quote", "quote_complete", "carrier_degraded", "pareto_leader_changed"]) {
            source.addEventListener(type, () => {
              received += 1;
            });
          }
          setTimeout(() => {
            source.close();
            resolve(received);
          }, 4_000);
        });
      const [own, foreign] = await Promise.all([listen(started.topic), listen(theirTopic)]);
      return { own, foreign };
    },
    { mine: freshRisk(), theirTopic: theirs.topic },
  );

  // Their search did finish, and its last events were published while this browser was listening.
  const theirEvents = await eventsWhenComplete(other, theirs.eventsUrl);
  expect(theirEvents.at(-1)?.data.degraded).toEqual([{ carrier: "nordlicht", reason: "timeout" }]);
  await other.dispose();

  expect(counts.own).toBeGreaterThan(0);
  expect(counts.foreign).toBe(0);
});
