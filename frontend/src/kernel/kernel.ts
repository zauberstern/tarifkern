import init, { initSync, simulate as wasmSimulate } from "../../../rust-kernel/pkg/tarifkern_core.js";

export type Household = {
  claimsPerYear: number;
  meanClaimCents: number;
  deductibleCents: number;
};

export type RetainedLoss = { meanCents: number; var95Cents: number; cvar95Cents: number };

let ready: Promise<unknown> | undefined;

/** Browser: fetches and instantiates the module once. */
export function loadKernel(): Promise<unknown> {
  ready ??= init();
  return ready;
}

/** Tests: instantiate from bytes already in memory. */
export function loadKernelFromBytes(bytes: BufferSource): void {
  initSync({ module: bytes });
  ready = Promise.resolve();
}

/** Call after the kernel has loaded. Amounts are whole cents, far below 2^53. */
export function simulate(seed: bigint, household: Household, paths: number): RetainedLoss {
  const [mean, var95, cvar95] = wasmSimulate(
    seed,
    household.claimsPerYear,
    household.meanClaimCents,
    household.deductibleCents,
    paths,
  );
  if (mean === undefined || var95 === undefined || cvar95 === undefined) {
    throw new Error("Kernel returned an incomplete result.");
  }
  return { meanCents: Number(mean), var95Cents: Number(var95), cvar95Cents: Number(cvar95) };
}
