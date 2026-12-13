# 0003 Quote search stream over Mercure

**Why.** Replace the smoke stream with the real one (ADR 0001).

**Build.**
- `POST /api/v1/quotes/searches`: validates the profile, returns 202 with search id, topic and a subscriber token limited to that topic and a few minutes.
- Remove `anonymous` from the hub config; subscriber tokens become mandatory.
- Consumer: 8 simulated carrier adapters (three chaos variants), called concurrently; publishes `quote`, `carrier_degraded`, `quote_complete`.
- Valkey: quote cache (300 s, never caches failures), singleflight on the canonical risk key, Lua circuit breaker.
- Carrier outcomes are a union type; no exceptions on the streaming path.

**Acceptance.**
- A subscriber without a token, or with a token for another topic, receives nothing.
- A slow carrier never delays the others; a failing carrier yields `carrier_degraded` and HTTP stays 2xx.
- Two identical searches within the cache window cause one fan-out.
- Delete the smoke endpoint, message and status check once this passes.
