/**
 * Decodes public/plz.bin (written by scripts/seed_pipeline.py): for every
 * German postal code in ascending order, LEB128 of
 * (gap to the previous code × 4 + rain class − 1).
 * Rain class 1–4 is a relative rank from KOSTRA-DWD-2020, not a hazard zone.
 */
export type RainClass = 1 | 2 | 3 | 4;

export function decodePlzTable(bytes: Uint8Array): Map<string, RainClass> {
  const table = new Map<string, RainClass>();
  let plz = 0;
  let value = 0;
  let shift = 0;
  for (const byte of bytes) {
    value += (byte & 0x7f) * 2 ** shift;
    shift += 7;
    if (byte < 0x80) {
      plz += Math.floor(value / 4);
      table.set(String(plz).padStart(5, "0"), ((value % 4) + 1) as RainClass);
      value = 0;
      shift = 0;
    }
  }
  return table;
}
