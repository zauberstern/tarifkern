import { request } from "@playwright/test";

/**
 * `make e2e` deletes the dev container cache and restarts every PHP
 * process, so the first search would also measure Symfony compiling its
 * container and a cold opcache: costs of this dev setup, not of a search.
 * One search through API, queue and carriers before the timed tests.
 * Chaos switches belong to the browser that set them, so none can be left
 * over from an interrupted run.
 */
export default async function warmUp(): Promise<void> {
  const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:8080";
  // The production stack on localhost: the edge's certificate comes from its local CA.
  const api = await request.newContext({ baseURL, ignoreHTTPSErrors: baseURL.startsWith("https://localhost") });
  const risk = {
    line: "hausrat",
    plz: "60311",
    area: 45,
    sum: 2_925_000,
    deductible: 0,
    claims: 0,
    elementar: false,
    variant: "",
  };
  const started = (await (await api.post("/api/v1/quotes/searches", { data: risk })).json()) as { eventsUrl: string };
  for (let attempt = 0; attempt < 75; attempt += 1) {
    const body = (await (await api.get(started.eventsUrl)).json()) as { complete: boolean };
    if (body.complete) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  await api.dispose();
}
