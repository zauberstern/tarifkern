# ADR 0009: Quote events are logged in Valkey and published; the client reads both
Status: accepted (2026-12-13); amends ADR 0001

Every quote-search event gets a sequence number, is appended to a Valkey list (300-second expiry, the same lifetime as the carrier answer cache) and then published to the hub. After subscribing, the browser fetches the list and drops duplicates by sequence number. A second browser that joins a running or finished search for the same canonical risk key gets the full result this way, and correctness does not depend on the hub keeping history.
