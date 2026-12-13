# ADR 0007: No PHP mirror of the simulation kernel
Status: accepted (2026-12-13); amends INV-04

With FFI rejected (ADR 0002) the server never simulates. A pure-PHP reference adapter would be code no request path calls, and it would need unsigned 64-bit arithmetic emulated on signed integers. Determinism is proven where the kernel runs: native and wasm32 builds must return identical bits for `golden.json`, and Rust tests compare sample statistics with closed-form means and variances.
