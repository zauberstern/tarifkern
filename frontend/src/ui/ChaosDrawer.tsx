import { CARRIER, CHAOS_MODE } from "./text";

type Props = {
  carriers: readonly string[];
  modes: readonly string[];
  active: Readonly<Record<string, string>>;
  onSet: (carrier: string, mode: string) => void;
};

/** For reviewers: make a carrier slow, wrong or absent and watch the comparison cope. */
export function ChaosDrawer({ carriers, modes, active, onSet }: Props) {
  const disturbed = Object.keys(active).length;

  return (
    <details data-testid="chaos" className="mt-10 rounded-lg border border-dashed border-line px-4 py-3 text-sm">
      <summary className="min-h-6 cursor-pointer font-medium">
        Störungen simulieren{" "}
        <span className="font-normal text-muted">
          · {disturbed === 0 ? "alle Versicherer normal" : `${disturbed} gestört`}
        </span>
      </summary>
      <p className="mt-2 max-w-prose text-muted">
        Nur in der Demo. Die Einstellung gilt für alle Besucher. Antworten werden fünf Minuten gemerkt: Ändern Sie
        danach eine Angabe (etwa die Wohnfläche), damit die Versicherer neu angefragt werden.
      </p>
      <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {carriers.map((carrier) => (
          <li key={carrier} className="flex items-center justify-between gap-3">
            <label htmlFor={`chaos-${carrier}`}>{CARRIER[carrier] ?? carrier}</label>
            <select
              id={`chaos-${carrier}`}
              value={active[carrier] ?? "off"}
              onChange={(e) => onSet(carrier, e.target.value)}
              className="min-h-9 rounded-md border border-line bg-card px-2"
            >
              {modes.map((mode) => (
                <option key={mode} value={mode}>
                  {CHAOS_MODE[mode] ?? mode}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </details>
  );
}
