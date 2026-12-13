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
