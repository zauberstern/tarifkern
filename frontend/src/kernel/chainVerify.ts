import { canonicalJson } from "./canonicalJson";

export type AdvisoryEvent = {
  seq: number;
  type: string;
  at: string;
  data: Record<string, string | number | boolean>;
  prevHash: string;
  hash: string;
};
export type AdvisoryReceipt = { sessionId: string; events: AdvisoryEvent[] };

const GENESIS = "0".repeat(64);
const HEX64 = /^[0-9a-f]{64}$/;

const fromHex = (hex: string): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  return bytes;
};

const toHex = (bytes: ArrayBuffer): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Checks an advisory record in the browser, with the browser's own SHA-256,
 * so the result does not rest on the server's word:
 *
 *   hash(n) = SHA-256( hash(n-1) as 32 bytes ‖ canonical JSON of {at, data, seq, session, type} )
 *
 * Returns the sequence number where the chain first fails, or null if it holds.
 */
export async function firstBreak(receipt: AdvisoryReceipt): Promise<number | null> {
  let prevHash = GENESIS;
  for (const [index, event] of receipt.events.entries()) {
    const expectedSeq = index + 1;
    if (event.seq !== expectedSeq || event.prevHash !== prevHash || !HEX64.test(event.hash)) {
      return expectedSeq;
    }
    let text: string;
    try {
      text = canonicalJson({
        at: event.at,
        data: event.data,
        seq: event.seq,
        session: receipt.sessionId,
        type: event.type,
      });
    } catch {
      return expectedSeq;
    }
    const encoded = new TextEncoder().encode(text);
    const input = new Uint8Array(new ArrayBuffer(32 + encoded.length));
    input.set(fromHex(prevHash), 0);
    input.set(encoded, 32);
    if (toHex(await crypto.subtle.digest("SHA-256", input)) !== event.hash) {
      return expectedSeq;
    }
    prevHash = event.hash;
  }
  return null;
}
