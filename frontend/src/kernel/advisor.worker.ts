import { type MenuPrice, type ValuedOption, valueMenu } from "./deductibleAdvice";
import { loadKernel, type Peril, simulateMenu } from "./kernel";
import { PATHS, SEED } from "./lossModel";

/**
 * Runs the loss simulation off the main thread, so sliders and scrolling
 * never wait for it.
 */
export type AdviceRequest = { id: number; perils: Peril[]; menu: MenuPrice[] };
export type AdviceReply = { id: number; options: ValuedOption[] } | { id: number; error: string };

addEventListener("message", (event: MessageEvent<AdviceRequest>) => {
  const { id, perils, menu } = event.data;
  loadKernel()
    .then(() => valueMenu((p, deductibles) => simulateMenu(SEED, p, deductibles, PATHS), perils, menu))
    .then(
      (options): AdviceReply => ({ id, options }),
      (error: unknown): AdviceReply => ({
        id,
        error: error instanceof Error ? error.message : "Simulation fehlgeschlagen.",
      }),
    )
    .then((reply) => postMessage(reply));
});
