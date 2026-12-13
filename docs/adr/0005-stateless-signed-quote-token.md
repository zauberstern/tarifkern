# ADR 0005: Quotes are a signed token until bind
Status: accepted (2026-12-13)

**Context.** Persisting every displayed quote turns a read-heavy workload into tens of thousands of inserts per second.

**Decision.** The server signs the canonical quote payload with HMAC-SHA256 and a 15-minute expiry. The bind request presents the token; the snapshot row is written inside the bind transaction.

**Consequences.** Key rotation needs a key id in the token. A quote cannot be revoked before expiry, which is acceptable at 15 minutes.
