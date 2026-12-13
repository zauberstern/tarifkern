# ADR 0001: Stream quotes through Mercure, fan out in Messenger consumers
Status: accepted (2026-12-13)

**Context.** PHP executions occupy one thread each. Holding a browser stream, or a 2.5 s carrier fan-out, inside a request thread ties capacity to concurrent users.

**Decision.** `POST /quotes/searches` returns `202` with a topic. A bounded Messenger consumer pool does the fan-out and publishes to the Mercure hub built into FrankenPHP. Browsers subscribe to the hub. Replay uses the hub's `Last-Event-ID`; no Valkey Streams.

**Consequences.** Request threads stay short. Back-pressure is queue depth. One more moving part (consumers) in Compose. The hub must be enabled explicitly; it is off by default.
