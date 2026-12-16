const SWITCHES: readonly [place: string, label: string][] = [
  ["flur", t("Fahrrad")],
  ["cafe", t("Laptop unterwegs")],
  ["keller", t("Keller genutzt")],
];

type Props = {
  owned: ReadonlySet<string>;
  onChange: (place: string, on: boolean) => void;
};

/** What the household has: rooms it does not use drop out of the tally and the comparison. */
import { t } from "../i18n";
export function HouseOwned({ owned, onChange }: Props) {
  return (
    <fieldset data-testid="house-owned" className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1">
      <legend className="mb-1 text-sm font-medium">{t("Was Sie haben")}</legend>
      {SWITCHES.map(([place, label]) => (
        <label key={place} className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={owned.has(place)}
            onChange={(e) => onChange(place, e.target.checked)}
            className="size-5 accent-ink"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
