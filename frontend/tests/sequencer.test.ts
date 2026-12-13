import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Sequencer } from "../src/transport/sequencer";

const collect = (pushes: number[]): number[] => {
  const seen: number[] = [];
  const sequencer = new Sequencer<{ seq: number }>((event) => seen.push(event.seq));
  for (const seq of pushes) {
    sequencer.push({ seq });
  }
  return seen;
};

describe("event sequencer", () => {
  it("delivers in order when events arrive in order", () => {
    expect(collect([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it("holds back an early event until the gap is filled", () => {
    expect(collect([2, 3])).toEqual([]);
    expect(collect([2, 3, 1])).toEqual([1, 2, 3]);
  });

  it("drops events it has already delivered or already holds", () => {
    expect(collect([1, 1, 2, 1, 3, 3, 2])).toEqual([1, 2, 3]);
    expect(collect([3, 3, 1, 2])).toEqual([1, 2, 3]);
  });

  it("delivers 1..n exactly once for any interleaving of log and stream", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 30 }).chain((n) => {
          const all = Array.from({ length: n }, (_, i) => i + 1);
          return fc.tuple(fc.constant(all), fc.shuffledSubarray([...all, ...all], { minLength: 2 * n }));
        }),
        ([all, pushes]) => {
          expect(collect(pushes)).toEqual(all);
        },
      ),
    );
  });
});
