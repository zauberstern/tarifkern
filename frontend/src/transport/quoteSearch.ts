import { t } from "../i18n";
import { Sequencer } from "./sequencer";

/** The request shape of POST /api/v1/quotes/searches (RiskProfile::toPayload on the server). */
export type RiskPayload = {
  line: "hausrat" | "wohngebaeude" | "privathaftpflicht";
  plz: string;
  area: number;
  sum: number;
  deductible: number;
  claims: number;
  elementar: boolean;
  variant: string;
};

type ExplainNode = {
  code: string;
  amount: number;
  factorBp: number | null;
  source: string;
  children: ExplainNode[];
};
type TrapWarning = { code: string; figures: Record<string, number> };
export type Quote = {
  tariffId: string;
  carrierCode: string;
  carrierName: string;
  line: string;
  tier: string;
  netCents: number;
  insuranceTaxCents: number;
  fireTaxCents: number;
  grossCents: number;
  deductibleCents: number;
  coverageScore: number;
  elementarCovered: boolean;
  features: string[];
  exclusions: string[];
  warnings: TrapWarning[];
  explain: ExplainNode;
  /** The price under every deductible of the tariff, ascending. */
  deductibleMenu: { deductibleCents: number; grossCents: number }[];
  token?: string;
};
export type Degraded = { carrier: string; reason: "timeout" | "schema" | "circuit_open" | "unavailable" };
export type Completion = {
  quoted: number;
  declined: { tariffId: string; reason: string }[];
  degraded: Degraded[];
  frontier: string[];
  dominated: { tariffId: string; by: string; betterOn: string[] }[];
};

export type SearchEvent =
  | { seq: number; type: "quote"; data: Quote }
  | { seq: number; type: "carrier_degraded"; data: Degraded }
  | { seq: number; type: "pareto_leader_changed"; data: { tariffId: string } }
  | { seq: number; type: "quote_complete"; data: Completion };

const EVENT_TYPES = ["quote", "carrier_degraded", "pareto_leader_changed", "quote_complete"] as const;
const POLL_MS = 400;

type Started = { searchId: string; topic: string; hub: string; eventsUrl: string };
type SearchStarted = { searchId: string };
type Problem = { errorCode?: string; detail?: string };

class SearchRefused extends Error {
  constructor(
    readonly errorCode: string,
    detail: string,
  ) {
    super(detail);
  }
}

/**
 * Starts (or joins) the search for a risk and delivers its events once
 * each, in order. Events come from the hub; the event log fills in what was
 * published before the subscription was open, and takes over entirely if
 * the stream fails (ADR 0009). Returns a function that stops listening.
 */
export function runQuoteSearch(
  risk: RiskPayload,
  onEvent: (event: SearchEvent) => void,
  onError: (error: Error) => void,
  advisorySession?: string,
  onStarted?: (started: SearchStarted) => void,
): () => void {
  let source: EventSource | null = null;
  let poll: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const stop = (): void => {
    stopped = true;
    source?.close();
    if (poll !== null) {
      clearTimeout(poll);
    }
  };
  const sequencer = new Sequencer<SearchEvent>((event) => {
    if (stopped) {
      return;
    }
    onEvent(event);
    if (event.type === "quote_complete") {
      stop();
    }
  });

  const catchUp = async (eventsUrl: string): Promise<void> => {
    const response = await fetch(eventsUrl, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      throw new Error(t("Ereignisprotokoll antwortet mit {status}.", { status: response.status }));
    }
    const body = (await response.json()) as { events: SearchEvent[] };
    for (const event of body.events) {
      sequencer.push(event);
    }
  };
  const pollUntilComplete = (eventsUrl: string): void => {
    if (stopped) {
      return;
    }
    catchUp(eventsUrl)
      .then(() => {
        poll = setTimeout(() => pollUntilComplete(eventsUrl), POLL_MS);
      })
      .catch((error: unknown) => {
        stop();
        onError(error instanceof Error ? error : new Error(t("Unbekannter Fehler")));
      });
  };

  fetch("/api/v1/quotes/searches", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(advisorySession === undefined ? {} : { "Advisory-Session": advisorySession }),
    },
    body: JSON.stringify(risk),
  })
    .then(async (response) => {
      if (!response.ok) {
        const problem = (await response.json().catch(() => ({}))) as Problem;
        throw new SearchRefused(problem.errorCode ?? `HTTP_${response.status}`, problem.detail ?? "");
      }
      return (await response.json()) as Started;
    })
    .then((started) => {
      if (stopped) {
        return;
      }
      onStarted?.({ searchId: started.searchId });
      source = new EventSource(`${started.hub}?match=${encodeURIComponent(started.topic)}`, { withCredentials: true });
      for (const type of EVENT_TYPES) {
        source.addEventListener(type, (message) => {
          const { seq, ...data } = JSON.parse((message as MessageEvent<string>).data) as { seq: number };
          sequencer.push({ seq, type, data } as SearchEvent);
        });
      }
      // Subscribed: now read what was published before.
      source.addEventListener("open", () => {
        catchUp(started.eventsUrl).catch(() => pollUntilComplete(started.eventsUrl));
      });
      source.addEventListener("error", () => {
        // No stream (blocked, proxy, expired cookie): the event log alone is enough.
        source?.close();
        pollUntilComplete(started.eventsUrl);
      });
    })
    .catch((error: unknown) => {
      stop();
      onError(error instanceof Error ? error : new Error(t("Unbekannter Fehler")));
    });

  return stop;
}
