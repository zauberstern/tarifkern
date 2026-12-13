import init, { initSync, simulateMenu as wasmSimulateMenu } from "../../../rust-kernel/pkg/tarifkern_core.js";

/** One cause of loss; claim sizes are Gamma with this mean and shape. */
export type Peril = { claimsPerYear: number; meanClaimCents: number; shape: number };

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

/**
 * What a household retains per year under each deductible, valued on the
 * same simulated years. Call after the kernel has loaded. Amounts are whole
 * cents, far below 2^53.
 */
export function simulateMenu(
  seed: bigint,
  perils: readonly Peril[],
  deductiblesCents: readonly number[],
  paths: number,
): RetainedLoss[] {
  const flat = wasmSimulateMenu(
    seed,
    Float64Array.from(perils.flatMap((p) => [p.claimsPerYear, p.meanClaimCents, p.shape])),
    Float64Array.from(deductiblesCents),
    paths,
  );
  if (flat.length !== deductiblesCents.length * 3) {
    throw new Error("Kernel returned an incomplete result.");
  }
  return deductiblesCents.map((_, i) => ({
    meanCents: Number(flat[3 * i]),
    var95Cents: Number(flat[3 * i + 1]),
    cvar95Cents: Number(flat[3 * i + 2]),
  }));
}
