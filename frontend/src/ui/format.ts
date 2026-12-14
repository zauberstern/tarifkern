const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

/** Formats whole cents as euros without going through floating-point division. */
export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new RangeError("Cents must be a non-negative safe integer.");
  }
  const euros = Math.trunc(cents / 100);
  const rest = cents % 100;
  return euro.format(Number(`${euros}.${String(rest).padStart(2, "0")}`));
}

const wholeEuros = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

/** Whole euros for notes and totals: cents rounded half-even in integers, "−" (U+2212) for negatives. */
export function formatEuros(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError("Cents must be a safe integer.");
  }
  const abs = Math.abs(cents);
  let euros = Math.floor(abs / 100);
  const rest = abs % 100;
  if (rest > 50 || (rest === 50 && euros % 2 === 1)) {
    euros += 1;
  }
  const sign = cents < 0 && euros > 0 ? "−" : "";
  return `${sign}${wholeEuros.format(euros)} €`;
}
