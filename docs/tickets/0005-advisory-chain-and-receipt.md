# 0005 Advisory hash chain and receipt export

**Build.** `Domain/Advisory/AdvisoryChain`: canonical JSON, `event_hash = SHA256(prev_hash ‖ payload)`, verifier. Receipt endpoint returns the chain for a session plus a verification result.

**Acceptance.** Any single-byte change in any event is detected. Payloads contain no personal data (test scans for the fields in `policyholders`).
