import { type APIRequestContext, expect, test } from "@playwright/test";
import { type AdvisoryReceipt, firstBreak } from "../src/kernel/chainVerify";

/** The advisory record over HTTP, verified with the same code the browser runs. */
type Receipt = AdvisoryReceipt & { brokenAt: number | null };

const session = () => crypto.randomUUID();
const risk = {
  line: "hausrat",
  plz: "60311",
  area: 60,
  sum: 3_900_000,
  deductible: 0,
  claims: 0,
  elementar: true,
  variant: "",
};

const report = (request: APIRequestContext, sessionId: string, type: string, data: Record<string, unknown>) =>
  request.post("/api/v1/advisory/events", { headers: { "Advisory-Session": sessionId }, data: { type, data } });

const receiptOf = async (request: APIRequestContext, sessionId: string): Promise<Receipt> =>
  (await (await request.get(`/api/v1/advisory/${sessionId}/receipt`)).json()) as Receipt;

test("a comparison from intake to bind leaves a chain the browser can verify", async ({ request }) => {
  const sessionId = session();

  const started = (await (
    await request.post("/api/v1/quotes/searches", { headers: { "Advisory-Session": sessionId }, data: risk })
  ).json()) as { searchId: string; eventsUrl: string };
  let token = "";
  await expect(async () => {
    const log = (await (await request.get(started.eventsUrl)).json()) as {
      complete: boolean;
      events: { type: string; data: { tariffId: string; token: string } }[];
    };
    expect(log.complete).toBe(true);
    token =
      log.events.find((e) => e.type === "quote" && e.data.tariffId === "mainbogen-hausrat-komfort")?.data.token ?? "";
  }).toPass({ timeout: 8_000, intervals: [100] });

  expect((await report(request, sessionId, "QUOTES_PRESENTED", { searchId: started.searchId })).status()).toBe(201);
  expect(
    (
      await report(request, sessionId, "TRAP_WARNING_SHOWN", {
        tariffId: "mainbogen-hausrat-basis",
        code: "NO_GROSS_NEGLIGENCE_WAIVER",
      })
    ).status(),
  ).toBe(201);
  const bound = await request.post("/api/v1/bindings", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: {
      quoteToken: token,
      advisorySession: sessionId,
      startDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      person: {
        firstName: "Erika",
        lastName: "Mustermann",
        birthDate: "1990-04-12",
        email: "erika.mustermann@example.org",
      },
      address: { street: "Musterstraße", houseNumber: "12", plz: "60311", city: "Frankfurt am Main" },
    },
  });
  expect(bound.status()).toBe(202);

  const receipt = await receiptOf(request, sessionId);
  expect(receipt.events.map((e) => e.type)).toEqual([
    "RISK_INTAKE",
    "QUOTES_PRESENTED",
    "TRAP_WARNING_SHOWN",
    "BIND_DECISION",
  ]);
  expect(receipt.brokenAt).toBeNull();
  expect(await firstBreak(receipt)).toBeNull();
  expect(receipt.events[1]?.data).toMatchObject({ searchId: started.searchId, quoted: 24, degraded: 0 });
  // The record names the contract, never the person.
  expect(JSON.stringify(receipt)).not.toMatch(/Mustermann|Erika|Musterstra|example\.org|1990/);

  // Erasing the person changes nothing in the record.
  expect((await request.delete("/api/v1/wallet/person")).status()).toBe(204);
  expect(await receiptOf(request, sessionId)).toEqual(receipt);
});

test("twenty steps reported at the same moment are numbered without gaps", async ({ request }) => {
  const sessionId = session();

  const responses = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      report(request, sessionId, "TRAP_WARNING_SHOWN", { tariffId: "nordlicht-hausrat-basis", code: `C${i}` }),
    ),
  );

  expect(responses.map((r) => r.status())).toEqual(Array.from({ length: 20 }, () => 201));
  const receipt = await receiptOf(request, sessionId);
  expect(receipt.events.map((e) => e.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  expect(receipt.brokenAt).toBeNull();
  expect(await firstBreak(receipt)).toBeNull();
});

test("free text, server-side steps and unknown sessions are refused", async ({ request }) => {
  const sessionId = session();

  const freeText = await report(request, sessionId, "TRAP_WARNING_SHOWN", { tariffId: "t", code: "Erika Mustermann" });
  expect(freeText.status()).toBe(422);
  expect(((await freeText.json()) as { errorCode: string }).errorCode).toBe("INVALID_ADVISORY_EVENT");
  expect((await report(request, sessionId, "BIND_DECISION", {})).status()).toBe(422);
  expect((await report(request, "not-a-session", "TRAP_WARNING_SHOWN", { tariffId: "t", code: "C" })).status()).toBe(
    422,
  );

  const missing = await request.get(`/api/v1/advisory/${sessionId}/receipt`);
  expect(missing.status()).toBe(404);
  expect(((await missing.json()) as { errorCode: string }).errorCode).toBe("UNKNOWN_ADVISORY_SESSION");
});
