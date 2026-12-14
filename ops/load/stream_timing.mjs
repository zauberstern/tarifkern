// What a browser waits for, under load: a constant arrival rate of searches, each
// subscribed to its Mercure topic exactly as the frontend does (EventSource on the hub,
// plus one catch-up read of the event log once the stream is open). Times are taken when
// the event arrives on the stream, so they include the hub and are not limited by polling.
//   node ops/load/stream_timing.mjs RATE=20 DURATION=30 BASE=http://localhost:8090
// k6 has no EventSource; it measures the plain request/response paths (ops/k6).
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.split("=")));
const BASE = args.BASE ?? "http://localhost:8090";
const RATE = Number(args.RATE ?? 10);
const DURATION_S = Number(args.DURATION ?? 30);
const GIVE_UP_MS = 4_000;
const PLZ = ["60311", "10115", "80331", "20095", "50667", "01067", "70173", "04109"];

const accept = [];
const firstQuote = [];
const fanOut = [];
let failed = 0;
let incomplete = 0;
let degraded = 0;

async function search() {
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
  const asked = performance.now();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), GIVE_UP_MS);
  try {
    const started = await fetch(`${BASE}/api/v1/quotes/searches`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(risk),
      signal: abort.signal,
    });
    accept.push(performance.now() - asked);
    if (started.status !== 202 && started.status !== 200) {
      failed += 1;
      return;
    }
    const cookie = (started.headers.get("set-cookie") ?? "").split(";")[0];
    const body = await started.json();
    const seen = new Set();
    let first = false;
    let done = false;
    const take = (seq, type) => {
      if (seen.has(seq) || done) {
        return;
      }
      seen.add(seq);
      if (type === "quote" && !first) {
        first = true;
        firstQuote.push(performance.now() - asked);
      } else if (type === "carrier_degraded") {
        degraded += 1;
      } else if (type === "quote_complete") {
        done = true;
        fanOut.push(performance.now() - asked);
        abort.abort();
      }
    };
    const stream = await fetch(`${BASE}${body.hub}?match=${encodeURIComponent(body.topic)}`, {
      headers: { Accept: "text/event-stream", Cookie: cookie },
      signal: abort.signal,
    });
    // The stream is open: whatever was published before it is in the event log.
    const log = await (await fetch(`${BASE}${body.eventsUrl}`, { signal: abort.signal })).json();
    for (const event of log.events) {
      take(event.seq, event.type);
    }
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of stream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let end = buffer.indexOf("\n\n");
      while (end >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const type = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (type !== undefined && data !== undefined) {
          take(JSON.parse(data).seq, type);
        }
        end = buffer.indexOf("\n\n");
      }
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      failed += 1;
    }
  } finally {
    clearTimeout(timer);
  }
}

const percentile = (values, p) => {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]);
};
const stats = (values) => ({ p50: percentile(values, 50), p95: percentile(values, 95), p99: percentile(values, 99), max: percentile(values, 100), count: values.length });

const running = [];
const interval = 1000 / RATE;
const begin = performance.now();
for (let i = 0; i < RATE * DURATION_S; i += 1) {
  const due = begin + i * interval;
  const wait = due - performance.now();
  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  running.push(search());
}
await Promise.all(running);
incomplete = RATE * DURATION_S - fanOut.length - failed;
console.log(
  JSON.stringify({ script: "stream", rate: RATE, searches: RATE * DURATION_S, failed, incomplete, degraded, accept: stats(accept), firstQuote: stats(firstQuote), fanOut: stats(fanOut) }),
);
