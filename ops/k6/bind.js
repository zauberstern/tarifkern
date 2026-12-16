// Bind acceptance under a constant arrival rate: the synchronous part of taking out a
// contract (token check, ledger insert, outbox entry). The carrier call happens later
// in the outbox workers and is not timed here.
//   RATE=15 DURATION=30s BASE=https://localhost k6 run bind.js
// Each bind is a new person (no wallet cookie), so the § 78 guard never refuses one.
import http from "k6/http";
import { sleep } from "k6";
import { Trend, Counter } from "k6/metrics";

// run.sh starts k6 in the edge container's network, so localhost is the edge.
const BASE = __ENV.BASE || "https://localhost";
// The edge serves and the hub cookie is issued for the public host: send that name.
// The local edge's certificate comes from its own CA, hence no TLS check.
const HOST = { Host: __ENV.PUBLIC_HOST || "localhost" };
const RATE = Number(__ENV.RATE || 15);
const accept = new Trend("bind_accept_ms", true);
const refused = new Counter("binds_refused");

export const options = {
  insecureSkipTLSVerify: true,
  summaryTrendStats: ["med", "p(95)", "p(99)", "max", "count"],
  scenarios: {
    binds: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: __ENV.DURATION || "30s",
      preAllocatedVUs: Math.max(10, RATE * 2),
      maxVUs: Math.max(40, RATE * 6),
    },
  },
};

/** One search gives 24 signed quotes, valid for 15 minutes. */
export function setup() {
  const risk = { line: "hausrat", plz: "60311", area: 60, sum: 3_900_000, deductible: 0, claims: 0, elementar: true, variant: "" };
  const started = http.post(`${BASE}/api/v1/quotes/searches`, JSON.stringify(risk), {
    headers: { ...HOST, "Content-Type": "application/json" },
  });
  for (let i = 0; i < 100; i += 1) {
    const body = http.get(`${BASE}${started.json("eventsUrl")}`, { headers: HOST }).json();
    if (body.complete) {
      return { tokens: body.events.filter((e) => e.type === "quote").map((e) => e.data.token) };
    }
    sleep(0.05);
  }
  throw new Error("the setup search did not complete");
}

export default function ({ tokens }) {
  const start = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const response = http.post(
    `${BASE}/api/v1/bindings`,
    JSON.stringify({
      quoteToken: tokens[Math.floor(Math.random() * tokens.length)],
      person: { firstName: "Last", lastName: "Test", birthDate: "1990-04-12", email: "last.test@example.org" },
      address: { street: "Lastweg", houseNumber: String(1 + Math.floor(Math.random() * 9_000)), plz: "60311", city: "Frankfurt am Main" },
      startDate: start,
    }),
    { headers: { ...HOST, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() } },
  );
  accept.add(response.timings.duration);
  if (response.status !== 202) {
    refused.add(1);
  }
}

export function handleSummary(data) {
  const v = data.metrics.bind_accept_ms?.values ?? {};
  return {
    stdout: `${JSON.stringify({
      script: "bind-accept",
      rate: RATE,
      iterations: data.metrics.iterations?.values.count ?? 0,
      dropped: data.metrics.dropped_iterations?.values.count ?? 0,
      refused: data.metrics.binds_refused?.values.count ?? 0,
      accept: { p50: v.med, p95: v["p(95)"], p99: v["p(99)"], max: v.max },
    })}\n`,
  };
}
