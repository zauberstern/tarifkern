import { ApiProblem, api } from "./api";

export type ChaosState = { modes: string[]; active: Record<string, string> };

/** `null` where the reviewer switches are not offered (production). */
export async function fetchChaos(): Promise<ChaosState | null> {
  try {
    return await api<ChaosState>("GET", "/api/v1/chaos");
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export const setChaos = (carrier: string, mode: string): Promise<ChaosState> =>
  api("PUT", `/api/v1/chaos/${encodeURIComponent(carrier)}`, { body: { mode } });
