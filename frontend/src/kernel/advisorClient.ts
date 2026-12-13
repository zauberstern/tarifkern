import type { AdviceReply, AdviceRequest } from "./advisor.worker";
import type { MenuPrice, ValuedOption } from "./deductibleAdvice";
import type { Peril } from "./kernel";

type Waiting = { resolve: (options: ValuedOption[]) => void; reject: (error: Error) => void };

let worker: Worker | undefined;
let nextId = 0;
const waiting = new Map<number, Waiting>();

function start(): Worker {
  const started = new Worker(new URL("./advisor.worker.ts", import.meta.url), { type: "module" });
  started.addEventListener("message", (event: MessageEvent<AdviceReply>) => {
    const caller = waiting.get(event.data.id);
    waiting.delete(event.data.id);
    if ("options" in event.data) {
      caller?.resolve(event.data.options);
    } else {
      caller?.reject(new Error(event.data.error));
    }
  });
  started.addEventListener("error", () => {
    for (const caller of waiting.values()) {
      caller.reject(new Error("Die Simulation konnte nicht gestartet werden."));
    }
    waiting.clear();
    worker = undefined;
  });
  return started;
}

/** Values a deductible menu in the background worker (started on first use). */
export function valueMenuInWorker(perils: readonly Peril[], menu: readonly MenuPrice[]): Promise<ValuedOption[]> {
  worker ??= start();
  const id = nextId++;
  const request: AdviceRequest = {
    id,
    perils: perils.map(({ claimsPerYear, meanClaimCents, shape }) => ({ claimsPerYear, meanClaimCents, shape })),
    menu: menu.map(({ deductibleCents, grossCents }) => ({ deductibleCents, grossCents })),
  };
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker?.postMessage(request);
  });
}
