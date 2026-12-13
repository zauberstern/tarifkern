# 0004 Signed quote token and idempotent bind

**Build.** HMAC-SHA256 quote token with key id and 15-minute expiry (ADR 0005). `POST /api/v1/bindings` with an `Idempotency-Key`: verifies the token, writes policyholder, snapshot, attempt, active policy, advisory event and outbox row in one transaction (ADR 0003, 0004).

**Acceptance.**
- Tampered or expired token → `PRICE_DRIFT_DETECTED`.
- Same key and payload twice → same result, one policy row. Same key, different payload → 409.
- Overlapping period for the same holder, location and line → `DOUBLE_INSURANCE_OVERLAP` (database error 23P01).
- A failed attempt does not block a new one.
- Deleting the policyholder row leaves ledger and chain verifiable (INV-12).
- 20 concurrent binds with one key create exactly one policy.
