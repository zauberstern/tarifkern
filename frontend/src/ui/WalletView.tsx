import { Link } from "react-router";
import { t } from "../i18n";
import { formatCents } from "./format";
import { buttonQuiet } from "./Shell";
import { ATTEMPT, FAILURE, formatDate, LINE, tierName } from "./text";

type PolicyView = {
  policyNumber: string;
  carrierName: string;
  line: string;
  tier: string;
  validFrom: string;
  validUntil: string;
  grossCents: number;
  deductibleCents: number;
  /** Where this contract's advisory record is shown, if there is one. */
  receiptPath: string | null;
};
type AttemptView = {
  attemptId: string;
  status: string;
  failureReason: string | null;
  carrierName: string;
  validFrom: string;
  grossCents: number;
};

type Props = {
  loading: boolean;
  policies: readonly PolicyView[];
  /** Attempts that are not (yet) a policy. */
  open: readonly AttemptView[];
  personOnFile: boolean;
  erasing: boolean;
  onErase: () => void;
};

export function WalletView({ loading, policies, open, personOnFile, erasing, onErase }: Props) {
  const empty = !loading && policies.length === 0 && open.length === 0;

  return (
    <div className="mt-8 space-y-10">
      <p data-testid="wallet-status" aria-live="polite" className="min-h-5 text-sm text-muted">
        {loading ? t("Verträge werden geladen …") : empty ? t("Noch kein Vertrag in diesem Browser.") : ""}
      </p>

      {open.length === 0 ? null : (
        <section aria-labelledby="open-heading">
          <h2 id="open-heading" className="text-lg font-semibold">
            {t("Anträge")}
          </h2>
          <ul className="mt-3 space-y-2">
            {open.map((attempt) => (
              <li
                key={attempt.attemptId}
                data-testid="attempt"
                data-status={attempt.status}
                className="rounded-lg border border-line bg-card px-4 py-3"
              >
                <p className="flex justify-between gap-4">
                  <span className="font-medium">{attempt.carrierName}</span>
                  <span className={attempt.status === "FAILED" ? "text-bad" : "text-wait"}>
                    {ATTEMPT[attempt.status] ?? attempt.status}
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  {t("{amount} im Jahr, ab {date}", {
                    amount: formatCents(attempt.grossCents),
                    date: formatDate(attempt.validFrom),
                  })}
                  {attempt.failureReason === null
                    ? ""
                    : ` · ${FAILURE[attempt.failureReason] ?? attempt.failureReason}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {policies.length === 0 ? null : (
        <section aria-labelledby="policies-heading">
          <h2 id="policies-heading" className="text-lg font-semibold">
            {t("Verträge")}
          </h2>
          <ul className="mt-3 space-y-2">
            {policies.map((policy) => (
              <li
                key={policy.policyNumber}
                data-testid="policy"
                className="rounded-lg border border-line bg-card px-4 py-3"
              >
                <p className="flex flex-wrap justify-between gap-x-4">
                  <span className="font-medium">
                    {policy.carrierName}{" "}
                    <span className="font-normal text-muted">
                      · {LINE[policy.line] ?? policy.line} {tierName(policy.tier)}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums">{formatCents(policy.grossCents)}</span>
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  <span className="font-mono">{policy.policyNumber}</span> ·{" "}
                  {t("{from} bis {until}", {
                    from: formatDate(policy.validFrom),
                    until: formatDate(policy.validUntil),
                  })}
                  {policy.deductibleCents > 0
                    ? ` · ${t("{amount} Selbstbeteiligung", { amount: formatCents(policy.deductibleCents) })}`
                    : ""}
                </p>
                {policy.receiptPath === null ? null : (
                  <p className="mt-1.5 text-sm">
                    <Link
                      to={policy.receiptPath}
                      className="inline-flex min-h-11 items-center underline underline-offset-4"
                      aria-label={t("Beratungsbeleg ansehen zu {number}", { number: policy.policyNumber })}
                    >
                      {t("Beratungsbeleg ansehen")}
                    </Link>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        {personOnFile ? (
          <button type="button" onClick={onErase} disabled={erasing} className={buttonQuiet}>
            {t("Meine persönlichen Daten löschen")}
          </button>
        ) : policies.length > 0 ? (
          <p data-testid="erased-note" className="self-center text-sm text-muted">
            {t("Persönliche Daten gelöscht. Die Verträge bleiben ohne Namen bestehen.")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
