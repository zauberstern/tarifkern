// Search acceptance under a constant arrival rate: the HTTP request validates the risk,
// takes the singleflight lock, queues the fan-out and answers 202 without waiting for any
// carrier (DESIGN.md, capacity model). What a browser then waits for is measured on the
// Mercure stream by ops/load/stream_timing.mjs; k6 has no EventSource.
//   RATE=250 DURATION=30s BASE=https://localhost k6 run quote_search.js
// Every search is a household no one asked for before (random area and sum), so none is
// answered from the result cache. Above the consumers' capacity the queue grows: run this
// last, and wait for the queue to drain before measuring anything else.
import http from "k6/http";
import { Counter, Trend } from "k6/metrics";

// run.sh starts k6 in the edge container's network, so localhost is the edge.
const BASE = __ENV.BASE || "https://localhost";
// The edge serves and the hub cookie is issued for the public host: send that name.
// The local edge's certificate comes from its own CA, hence no TLS check.
const HOST = { Host: __ENV.PUBLIC_HOST || "localhost" };
const RATE = Number(__ENV.RATE || 50);

const accept = new Trend("search_accept_ms", true);
const refused = new Counter("searches_refused");

export const options = {
  insecureSkipTLSVerify: true,
  summaryTrendStats: ["med", "p(95)", "p(99)", "max", "count"],
  scenarios: {
    searches: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: __ENV.DURATION || "30s",
      preAllocatedVUs: Math.max(10, Math.ceil(RATE / 2)),
      maxVUs: Math.max(50, RATE * 2),
    },
  },
};

const PLZ = ["60311", "10115", "80331", "20095", "50667", "01067", "70173", "04109"];

export default function () {
  const risk = {
    line: "hausrat",
    plz: PLZ[Math.floor(Math.random() * PLZ.length)],
    area: 20 + 5 * Math.floor(Math.random() * 180),
    sum: (10 + Math.floor(Math.random() * 4_000)) * 100_000,
    deductible: 0,
    claims: 0,
    elementar: Math.random() < 0.5,
    variant: "",
  };
  const response = http.post(`${BASE}/api/v1/quotes/searches`, JSON.stringify(risk), {
    headers: { ...HOST, "Content-Type": "application/json" },
  });
  accept.add(response.timings.duration);
  if (response.status !== 202 && response.status !== 200) {
    refused.add(1);
  }
}

export function handleSummary(data) {
  const v = data.metrics.search_accept_ms?.values ?? {};
  return {
    stdout: `${JSON.stringify({
      script: "search-accept",
      rate: RATE,
      iterations: data.metrics.iterations?.values.count ?? 0,
      dropped: data.metrics.dropped_iterations?.values.count ?? 0,
      refused: data.metrics.searches_refused?.values.count ?? 0,
      accept: { p50: v.med, p95: v["p(95)"], p99: v["p(99)"], max: v.max },
    })}\n`,
  };
}
