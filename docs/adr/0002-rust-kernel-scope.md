# ADR 0002: Rust does the loss simulation; WASM first, FFI only after a spike
Status: accepted (2026-12-13); FFI part pending spike result

**Context.** Tax and Pareto work on about 24 tariffs is microseconds in PHP. A 10,000-path loss simulation per slider movement is where native speed matters, and running it in the browser costs no server CPU. FFI under FrankenPHP's threaded workers is not documented, and there is a report of `FFI::scope` failing under threaded servers.

**Decision.** `tarifkern-core` implements only the simulation. It uses a seeded PRNG and the `libm` crate so wasm32 and native give identical bits. Tax and Pareto stay in pure PHP. A server FFI build is added only if `make spike-ffi` shows preload works under worker mode.

**Spike result (2026-12-13, `make spike-ffi`, PHP 8.5.13 ZTS, FrankenPHP 1.14.1).** Not viable. The spike binds libc `abs()` and calls it from 8 worker threads, 2,000 requests.

| Attempt | Result |
|---|---|
| CLI, `ffi.preload` | works |
| Worker mode, `FFI::scope()` from request code | 2,000 / 2,000 fail: "FFI API is restricted by ffi.enable" (by design: in web SAPIs only preloaded PHP code may call FFI) |
| Worker mode, binding in `opcache.preload` code | 2,000 / 2,000 fail: "Failed loading scope" (the preloaded scope is not visible in worker threads) |

**Final decision.** No FFI in the server. `ffi.enable=true` is not an option (it opens FFI to all request code). If a server-side batch simulation is ever needed, it runs as a separate native process built from the same crate, called from a Messenger consumer. The image keeps the FFI extension only so the spike stays reproducible.
