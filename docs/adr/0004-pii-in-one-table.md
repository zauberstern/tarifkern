# ADR 0004: Personal data lives in one table; the hash chain holds references only
Status: accepted (2026-12-13)

**Context.** An append-only hash chain cannot be edited, and GDPR erasure must be possible.

**Decision.** `policyholders` is the only table with personal data. Ledger, snapshots and advisory events store `policyholder_id` and salted hashes. Erasure deletes the policyholder row; the chain still verifies.
