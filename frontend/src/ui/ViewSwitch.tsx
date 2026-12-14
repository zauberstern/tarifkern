export type View = "liste" | "haus";

const OPTIONS: [View, string][] = [
  ["liste", "Liste"],
  ["haus", "Ihr Zuhause"],
];

/** Two ways to read one comparison: the list to choose from, the house to see what each tariff pays. */
export function ViewSwitch({ value, onChange }: { value: View; onChange: (view: View) => void }) {
  return (
    <fieldset data-testid="view-switch" className="mt-6 inline-flex rounded-md border border-line bg-card p-1">
      <legend className="sr-only">Ansicht</legend>
      {OPTIONS.map(([view, label]) => (
        <button
          key={view}
          type="button"
          aria-pressed={value === view}
          onClick={() => onChange(view)}
          className="min-h-10 rounded px-4 text-sm font-medium text-muted hover:text-ink aria-pressed:bg-ink aria-pressed:text-paper"
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
