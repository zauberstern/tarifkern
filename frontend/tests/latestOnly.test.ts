import { describe, expect, it } from "vitest";
import { latestOnly } from "../src/app/latestOnly";

describe("latestOnly", () => {
  it("lets only the most recent request answer, whatever order the replies arrive in", () => {
    const guard = latestOnly();
    const basis = guard.next();
    const komfort = guard.next();
    expect(komfort.current()).toBe(true);
    expect(basis.current()).toBe(false);
  });
  it("forgets every request on reset (the room was closed)", () => {
    const guard = latestOnly();
    const open = guard.next();
    guard.reset();
    expect(open.current()).toBe(false);
  });
});
