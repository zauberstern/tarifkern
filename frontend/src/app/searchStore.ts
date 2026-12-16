import { useSyncExternalStore } from "react";
import { reportAdvisory } from "../transport/advisory";
import { ApiProblem } from "../transport/api";
import { type Completion, type Degraded, type Quote, type RiskPayload, runQuoteSearch } from "../transport/quoteSearch";
import { problemText } from "../ui/text";
import { advisorySession } from "./session";

type SearchState = {
  phase: "streaming" | "complete" | "failed";
  quotes: readonly Quote[];
  degraded: readonly Degraded[];
  completion: Completion | null;
  error: string | null;
};

const EMPTY: SearchState = { phase: "streaming", quotes: [], degraded: [], completion: null, error: null };

type Store = { state: SearchState; listeners: Set<() => void>; stop: () => void };

/** One live search per risk, shared by every screen that shows it. */
const stores = new Map<string, Store>();

function start(risk: RiskPayload, key: string): Store {
  const store: Store = { state: EMPTY, listeners: new Set(), stop: () => undefined };
  const set = (next: SearchState): void => {
    store.state = next;
    for (const listener of store.listeners) {
      listener();
    }
  };
  let searchId = "";
  store.stop = runQuoteSearch(
    risk,
    (event) => {
      const now = store.state;
      if (event.type === "quote") {
        set({ ...now, quotes: [...now.quotes, event.data] });
      } else if (event.type === "carrier_degraded") {
        set({ ...now, degraded: [...now.degraded, event.data] });
      } else if (event.type === "quote_complete") {
        set({ ...now, phase: "complete", completion: event.data });
        // What was shown goes on the advisory record; a failure here must not disturb the comparison.
        reportAdvisory(advisorySession(), "QUOTES_PRESENTED", { searchId }).catch(() => undefined);
      }
    },
    (error) =>
      set({
        ...store.state,
        phase: "failed",
        error: problemText(error instanceof ApiProblem ? error.errorCode : "NETWORK"),
      }),
    advisorySession(),
    (started) => {
      searchId = started.searchId;
    },
  );
  stores.set(key, store);
  return store;
}

/**
 * The live state of the search for a risk. A higher `attempt` asks the
 * carriers again (after a failure or on request).
 */
export function useQuoteSearch(risk: RiskPayload, attempt = 0): SearchState {
  const key = `${attempt}:${JSON.stringify(risk)}`;
  return useSyncExternalStore(
    (listener) => {
      const store = stores.get(key) ?? start(risk, key);
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    () => stores.get(key)?.state ?? EMPTY,
  );
}
