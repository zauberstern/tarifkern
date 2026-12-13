import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type AdvisoryReceipt, firstBreak } from "../src/kernel/chainVerify";

/** Written by the PHP domain test; both sides must agree on every hash. */
const fixture = (): AdvisoryReceipt =>
  JSON.parse(
    readFileSync(new URL("../../backend/tests/fixtures/advisory_chain.json", import.meta.url), "utf8"),
  ) as AdvisoryReceipt;

const eventAt = (receipt: AdvisoryReceipt, index: number) => {
  const event = receipt.events[index];
  if (event === undefined) {
    throw new Error(`fixture has no event ${index}`);
  }
  return event;
};

describe("advisory chain check in the browser", () => {
  it("accepts the chain the server code produced", async () => {
    const receipt = fixture();
    expect(receipt.events).toHaveLength(6);
    expect(await firstBreak(receipt)).toBeNull();
    expect(await firstBreak({ sessionId: receipt.sessionId, events: [] })).toBeNull();
  });

  it("finds a change in any field at the event where it was made", async () => {
    const changes: [number, (r: AdvisoryReceipt) => void][] = [
      [
        6,
        (r) => {
          eventAt(r, 5).data.grossCents = 12_344;
        },
      ],
      [
        3,
        (r) => {
          eventAt(r, 2).data.tariffId = "nordlicht-hausrat-basit";
        },
      ],
      [
        1,
        (r) => {
          eventAt(r, 0).data.elementar = false;
        },
      ],
      [
        4,
        (r) => {
          delete eventAt(r, 3).data.recommendedCents;
        },
      ],
      [
        4,
        (r) => {
          eventAt(r, 3).data.note = "x";
        },
      ],
      [
        3,
        (r) => {
          eventAt(r, 2).type = "CLAUSE_VERDICT";
        },
      ],
      [
        2,
        (r) => {
          eventAt(r, 1).at = "2027-01-15T10:00:02Z";
        },
      ],
      [
        5,
        (r) => {
          eventAt(r, 4).hash = "0".repeat(64);
        },
      ],
      [
        5,
        (r) => {
          eventAt(r, 4).hash = "nonsense";
        },
      ],
      [
        4,
        (r) => {
          eventAt(r, 3).prevHash = "0".repeat(64);
        },
      ],
      [
        3,
        (r) => {
          eventAt(r, 2).seq = 4;
        },
      ],
      [
        2,
        (r) => {
          (eventAt(r, 1).data as Record<string, unknown>).quoted = 24.5;
        },
      ],
      [
        1,
        (r) => {
          r.sessionId = "0198c0de-5e55-7000-8000-000000000002";
        },
      ],
      [
        3,
        (r) => {
          r.events.splice(2, 1);
        },
      ],
      [
        1,
        (r) => {
          r.events.shift();
        },
      ],
      [
        2,
        (r) => {
          r.events.splice(1, 2, eventAt(r, 2), eventAt(r, 1));
        },
      ],
    ];
    for (const [expected, change] of changes) {
      const receipt = fixture();
      change(receipt);
      expect(await firstBreak(receipt), change.toString()).toBe(expected);
    }
  });
});
