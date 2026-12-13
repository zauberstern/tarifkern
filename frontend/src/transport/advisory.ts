import { api } from "./api";

export type ReceiptEvent = {
  seq: number;
  type: string;
  at: string;
  data: Record<string, string | number | boolean>;
  prevHash: string;
  hash: string;
};
export type Receipt = { sessionId: string; events: ReceiptEvent[]; brokenAt: number | null };

export const reportAdvisory = (
  sessionId: string,
  type: string,
  data: Record<string, string | number | boolean>,
): Promise<ReceiptEvent> =>
  api("POST", "/api/v1/advisory/events", { body: { type, data }, headers: { "Advisory-Session": sessionId } });

export const fetchReceipt = (sessionId: string): Promise<Receipt> =>
  api("GET", `/api/v1/advisory/${encodeURIComponent(sessionId)}/receipt`);
