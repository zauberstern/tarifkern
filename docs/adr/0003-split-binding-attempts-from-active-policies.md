# ADR 0003: Binding attempts and active policies are separate tables
Status: accepted (2026-12-13)

**Context.** One table carrying both attempt states and the temporal uniqueness constraint lets a failed attempt block every later bind for the same risk and period. `UNIQUE ... WITHOUT OVERLAPS` cannot take a `WHERE` clause.

**Decision.** `policy_binding_attempts` owns idempotency, status, fencing and failure. `active_policies` holds bound contracts only and carries the `WITHOUT OVERLAPS` constraint. The row is inserted in the transaction that marks the attempt `BOUND`.

**Alternative not taken.** `EXCLUDE USING gist (...) WHERE (status = 'BOUND')` works on one table, but mixes two lifecycles.
