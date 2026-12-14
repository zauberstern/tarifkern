import { request } from "@playwright/test";

/**
 * `make e2e` deletes the dev container cache and restarts every PHP
 * process, so the first search would also measure Symfony compiling its
 * container and a cold opcache: costs of this dev setup, not of a search.
 * One search through API, queue and carriers before the timed tests.
 * Chaos switches live in Valkey and outlast an interrupted run, so every
 * carrier is set back to normal first.
 */
export default async function warmUp(): Promise<void> {
  const api = await request.newContext({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080" });
  const chaos = (await (await api.get("/api/v1/chaos")).json()) as { active: Record<string, string> };
  for (const carrier of Object.keys(chaos.active)) {
    await api.put(`/api/v1/chaos/${encodeURIComponent(carrier)}`, { data: { mode: "off" } });
  }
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
