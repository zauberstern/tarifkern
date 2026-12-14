import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { firstBreak } from "../kernel/chainVerify";
import { fetchReceipt, type Receipt, type ReceiptEvent } from "../transport/advisory";
import { ApiProblem } from "../transport/api";
import { OUTCOME } from "../ui/ClauseProver";
import { formatCents } from "../ui/format";
import { type ChainCheck, ReceiptView } from "../ui/ReceiptView";
import { PageTitle } from "../ui/Shell";
import { LINE, TRAP_TITLE } from "../ui/text";

/** One line per entry, from its own fields only. */
function summary(event: ReceiptEvent): string {
  const d = event.data;
  switch (event.type) {
    case "RISK_INTAKE":
      return `${LINE[String(d.line)] ?? d.line}, PLZ ${d.plz}, ${d.area} m², Summe ${formatCents(Number(d.sum))}${d.elementar === true ? ", mit Elementarschutz" : ""}`;
    case "QUOTES_PRESENTED":
      return `${d.quoted} Angebote${Number(d.degraded) > 0 ? `, ${d.degraded} Versicherer ohne Antwort` : ""}`;
    case "TRAP_WARNING_SHOWN":
      return `${TRAP_TITLE[String(d.code)] ?? d.code} · ${d.tariffId}`;
    case "DEDUCTIBLE_ADVICE": {
      const plain = (cents: number) =>
        cents === 0 ? "keine Selbstbeteiligung" : `${formatCents(cents)} Selbstbeteiligung`;
      return `Empfohlen: ${plain(Number(d.recommendedCents))}; gewählt: ${plain(Number(d.chosenCents))} · ${d.tariffId}`;
    }
    case "CLAUSE_VERDICT":
      return `${OUTCOME[String(d.outcome)]?.title ?? d.outcome} · ${d.tariffId}`;
    case "BIND_DECISION":
      return `${d.tariffId} für ${formatCents(Number(d.grossCents))} im Jahr`;
    default:
      return String(d.tariffId ?? "");
  }
}

export function ReceiptScreen() {
  const { sessionId = "" } = useParams();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [missing, setMissing] = useState(false);
  const [check, setCheck] = useState<ChainCheck>({ kind: "checking" });

  useEffect(() => {
    let live = true;
    fetchReceipt(sessionId).then(
      async (loaded) => {
        // The server's own verdict (`brokenAt`) is not used: the browser recomputes every hash.
        const brokenAt = await firstBreak(loaded);
        if (live) {
          setReceipt(loaded);
          setCheck(
            brokenAt === null ? { kind: "intact", events: loaded.events.length } : { kind: "broken", at: brokenAt },
          );
        }
      },
      (error: unknown) => {
        if (live) {
          setMissing(error instanceof ApiProblem && error.status === 404);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [sessionId]);

  const download = () => {
    if (receipt === null) {
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `tarifkern-beleg-${receipt.sessionId}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageTitle
        eyebrow="Beratungsbeleg"
        title={missing ? "Zu dieser Sitzung gibt es keinen Beleg." : "Was wann angezeigt und entschieden wurde"}
        lead="Jeder Eintrag enthält den Hash des vorigen. Wird nachträglich etwas geändert, bricht die Kette. Der Beleg nennt keine Person."
      />
      {missing ? null : (
        <ReceiptView
          events={(receipt?.events ?? []).map((e) => ({
            seq: e.seq,
            type: e.type,
            at: e.at,
            summary: summary(e),
            hash: e.hash,
          }))}
          check={check}
          onDownload={download}
        />
      )}
    </>
  );
}
