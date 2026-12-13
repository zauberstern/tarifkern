import { useEffect, useState } from "react";
import { goldenCases, runGoldenCase } from "../kernel/golden";
import { loadKernel } from "../kernel/kernel";
import { fetchHealth, type HealthReport } from "../transport/health";
import { type RiskPayload, runQuoteSearch } from "../transport/quoteSearch";
import { type Check, type CheckState, type KernelResult, StatusView } from "../ui/StatusView";

type Loadable<T> = { kind: "pending" } | { kind: "ok"; value: T } | { kind: "failed"; reason: string };

type StreamProgress = { quotes: number; complete: boolean };

/** A fixed, non-personal sample household for the end-to-end stream check. */
const SAMPLE_RISK: RiskPayload = {
  line: "hausrat",
  plz: "60311",
  area: 60,
  sum: 39_000_00,
  deductible: 0,
  claims: 0,
  elementar: true,
  variant: "",
};

const PROBES: readonly { id: string; label: string; detail: string }[] = [
  { id: "postgres", label: "PostgreSQL 18", detail: "Erreichbar, Schema und Zeitraum-Sperre vorhanden" },
  { id: "valkey", label: "Valkey", detail: "Antwortet auf Ping" },
  { id: "mercure", label: "Mercure-Hub", detail: "Nimmt Veröffentlichungen an" },
];

export function StatusScreen() {
  const [health, setHealth] = useState<Loadable<HealthReport>>({ kind: "pending" });
  const [stream, setStream] = useState<Loadable<StreamProgress>>({ kind: "pending" });
  const [kernel, setKernel] = useState<Loadable<KernelResult[]>>({ kind: "pending" });

  useEffect(() => {
    const abort = new AbortController();
    fetchHealth(abort.signal)
      .then((value) => setHealth({ kind: "ok", value }))
      .catch((error: unknown) => {
        if (!abort.signal.aborted) {
          setHealth({ kind: "failed", reason: error instanceof Error ? error.message : "Unbekannter Fehler" });
        }
      });
    return () => abort.abort();
  }, []);

  useEffect(() => {
    let quotes = 0;
    return runQuoteSearch(
      SAMPLE_RISK,
      (event) => {
        if (event.type === "quote") {
          quotes += 1;
        }
        setStream({ kind: "ok", value: { quotes, complete: event.type === "quote_complete" } });
      },
      (error) => setStream({ kind: "failed", reason: error.message }),
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadKernel()
      .then(() => {
        if (cancelled) {
          return;
        }
        const rows = goldenCases.map((c) => {
          const { got, matches } = runGoldenCase(c);
          return {
            label: `${c.perils.length} ${c.perils.length === 1 ? "Gefahr" : "Gefahren"}, ${c.deductibles.length} Selbstbeteiligungen`,
            cvar95Cents: got.at(-1)?.cvar95Cents ?? 0,
            matches,
          };
        });
        setKernel({ kind: "ok", value: rows });
      })
      .catch(() => {
        if (!cancelled) {
          setKernel({ kind: "failed", reason: "WebAssembly-Modul konnte nicht geladen werden." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const probeChecks: Check[] = PROBES.map((probe) => ({
    ...probe,
    state: health.kind === "ok" ? (health.value.probes[probe.id] ? "ok" : "failed") : health.kind,
  }));

  const streamState: CheckState =
    stream.kind === "failed" ? "failed" : stream.kind === "ok" && stream.value.complete ? "ok" : "pending";
  const streamDetail =
    stream.kind === "failed"
      ? stream.reason
      : stream.kind === "ok"
        ? `${stream.value.quotes} Angebote über den Ereignisstrom empfangen`
        : "Warte auf Angebote der Versicherer";

  const kernelState: CheckState =
    kernel.kind === "ok" ? (kernel.value.every((row) => row.matches) ? "ok" : "failed") : kernel.kind;

  const checks: Check[] = [
    ...probeChecks,
    { id: "stream", label: "Ereignisstrom", detail: streamDetail, state: streamState },
    {
      id: "kernel",
      label: "Simulationskern",
      detail: kernel.kind === "failed" ? kernel.reason : "WebAssembly gleich nativem Referenzwert",
      state: kernelState,
    },
  ];

  return (
    <StatusView
      checks={checks}
      kernel={kernel.kind === "ok" ? kernel.value : []}
      checkedAt={health.kind === "ok" ? health.value.checkedAt : null}
    />
  );
}
