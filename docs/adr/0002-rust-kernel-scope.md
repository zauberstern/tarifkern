# ADR 0002: Rust does the loss simulation; WASM first, FFI only after a spike
Status: accepted (2026-12-13); FFI part pending spike result

**Context.** Tax and Pareto work on about 24 tariffs is microseconds in PHP. A 10,000-path loss simulation per slider movement is where native speed matters, and running it in the browser costs no server CPU. FFI under FrankenPHP's threaded workers is not documented, and there is a report of `FFI::scope` failing under threaded servers.

**Decision.** `tarifkern-core` implements only the simulation. It uses a seeded PRNG and the `libm` crate so wasm32 and native give identical bits. Tax and Pareto stay in pure PHP. A server FFI build is added only if `make spike-ffi` shows preload works under worker mode.

**Spike result.** See the end of this file once `make spike-ffi` has run.
