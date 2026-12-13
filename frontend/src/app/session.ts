import type { Quote, RiskPayload } from "../transport/quoteSearch";

/**
 * What one browser tab remembers between screens. Nothing personal is kept
 * here: the checkout form is not stored.
 */
const read = <T>(key: string): T | null => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown): void => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode without storage: the flow still works within one page.
  }
};

/** A random id for this tab's advisory record. It names nobody. */
export function advisorySession(): string {
  const known = read<string>("tk.session");
  if (known !== null) {
    return known;
  }
  const fresh = crypto.randomUUID();
  write("tk.session", fresh);
  return fresh;
}

export const rememberRisk = (risk: RiskPayload): void => write("tk.risk", risk);
export const recallRisk = (): RiskPayload | null => read<RiskPayload>("tk.risk");

export type Selection = { quote: Quote; risk: RiskPayload };
export const rememberSelection = (selection: Selection): void => write("tk.selection", selection);
export const recallSelection = (): Selection | null => read<Selection>("tk.selection");

/**
 * One idempotency key per quote token: a double click, a reload or a
 * retry after a lost connection all send the same key, so the server binds
 * once.
 */
export function idempotencyKeyFor(quoteToken: string): string {
  const keys = read<Record<string, string>>("tk.keys") ?? {};
  const tail = quoteToken.slice(-24);
  const known = keys[tail];
  if (known !== undefined) {
    return known;
  }
  const fresh = crypto.randomUUID();
  write("tk.keys", { ...keys, [tail]: fresh });
  return fresh;
}
