import { type APIRequestContext, expect, test } from "@playwright/test";

/**
 * Taking out a contract over HTTP, with the real outbox workers and the
 * simulated carriers. No UI.
 */
type Quote = { tariffId: string; grossCents: number; token: string };
type Wallet = {
  personOnFile: boolean;
  policies: { policyNumber: string; tariffId: string; grossCents: number; validFrom: string }[];
  attempts: { attemptId: string; status: string; failureReason: string | null }[];
};
type Receipt = { attemptId: string; status: string; policyNumber: string | null };

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const uuid = () => crypto.randomUUID();
const person = {
  firstName: "Erika",
  lastName: "Mustermann",
  birthDate: "1990-04-12",
  email: "erika.mustermann@example.org",
};
const address = (houseNumber = "5") => ({
  street: "Musterstraße",
  houseNumber,
  plz: "60311",
  city: "Frankfurt am Main",
});

/** Quotes for one household in 60311, by tariff. */
async function quotes(request: APIRequestContext): Promise<Map<string, Quote>> {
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
  const started = (await (await request.post("/api/v1/quotes/searches", { data: risk })).json()) as {
    eventsUrl: string;
  };
  const found = new Map<string, Quote>();
  await expect(async () => {
    const body = (await (await request.get(started.eventsUrl)).json()) as {
      complete: boolean;
      events: { type: string; data: Quote }[];
    };
    expect(body.complete).toBe(true);
    for (const event of body.events.filter((e) => e.type === "quote")) {
      found.set(event.data.tariffId, event.data);
    }
  }).toPass({ timeout: 8_000, intervals: [100] });
  return found;
}

const quoteFor = async (request: APIRequestContext, tariffId: string): Promise<Quote> => {
  const quote = (await quotes(request)).get(tariffId);
  if (quote === undefined) {
    throw new Error(`No quote for ${tariffId}`);
  }
  return quote;
};

const bind = (request: APIRequestContext, key: string, quoteToken: string, overrides: Record<string, unknown> = {}) =>
  request.post("/api/v1/bindings", {
    headers: { "Idempotency-Key": key },
    data: { quoteToken, person, address: address(), startDate: tomorrow(), ...overrides },
  });

async function settledWallet(request: APIRequestContext, attempts: number): Promise<Wallet> {
  let wallet: Wallet = { personOnFile: false, policies: [], attempts: [] };
  await expect(async () => {
    wallet = (await (await request.get("/api/v1/wallet")).json()) as Wallet;
    // The wallet goes into the message, so a run that never settles says where it stopped.
    expect(wallet.attempts, JSON.stringify(wallet.attempts)).toHaveLength(attempts);
    expect(
      wallet.attempts.every((a) => a.status === "BOUND" || a.status === "FAILED"),
      JSON.stringify(wallet.attempts),
    ).toBe(true);
  }).toPass({ timeout: 10_000, intervals: [100] });
  return wallet;
}

test("a quote is bound into a policy at the quoted price", async ({ request }) => {
  const quote = await quoteFor(request, "nordlicht-hausrat-komfort");

  const response = await bind(request, uuid(), quote.token);
  expect(response.status()).toBe(202);
  expect(((await response.json()) as Receipt).status).toBe("INITIATED");
  const cookies = response
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value);
  const walletCookie = cookies.find((c) => c.startsWith("tk_wallet="));
  expect(walletCookie?.toLowerCase()).toContain("httponly");
  expect(walletCookie?.toLowerCase()).toContain("samesite=strict");

  const wallet = await settledWallet(request, 1);
  expect(wallet.personOnFile).toBe(true);
  expect(wallet.policies).toHaveLength(1);
  expect(wallet.policies[0]).toMatchObject({
    tariffId: quote.tariffId,
    grossCents: quote.grossCents,
    validFrom: tomorrow(),
  });
  expect(wallet.policies[0]?.policyNumber).toMatch(/^TK-[0-9A-F]{12}$/);
});

test("twenty simultaneous binds with one key make one attempt and one policy", async ({
  request,
  playwright,
  baseURL,
}) => {
  const quote = await quoteFor(request, "elbkiesel-hausrat-basis");
  const key = uuid();
  // Twenty separate clients without cookies: a double-tap, a retrying proxy, an impatient user.
  const clients = await Promise.all(
    Array.from({ length: 20 }, () => playwright.request.newContext(baseURL === undefined ? {} : { baseURL })),
  );

  const responses = await Promise.all(clients.map((client) => bind(client, key, quote.token)));

  const statuses = responses.map((r) => r.status()).sort();
  expect(statuses.filter((s) => s === 202)).toHaveLength(1);
  expect(statuses.filter((s) => s === 200)).toHaveLength(19);
  const receipts = (await Promise.all(responses.map((r) => r.json()))) as Receipt[];
  expect(new Set(receipts.map((r) => r.attemptId)).size).toBe(1);

  // Every client was handed the same wallet; it holds exactly one policy.
  const first = clients[0];
  if (first === undefined) {
    throw new Error("no client");
  }
  const wallet = await settledWallet(first, 1);
  expect(wallet.policies).toHaveLength(1);
  await Promise.all(clients.map((client) => client.dispose()));
});

test("the same key with a different request is refused", async ({ request }) => {
  const quote = await quoteFor(request, "mainbogen-hausrat-basis");
  const key = uuid();
  expect((await bind(request, key, quote.token)).status()).toBe(202);

  const other = await bind(request, key, quote.token, { address: address("77") });

  expect(other.status()).toBe(409);
  expect(other.headers()["content-type"]).toContain("application/problem+json");
  expect(((await other.json()) as { errorCode: string }).errorCode).toBe("IDEMPOTENCY_CONFLICT");
});

test("one holder cannot insure the same home twice, however the requests race", async ({ request }) => {
  const all = await quotes(request);
  const [first, second, third] = [
    "nordlicht-hausrat-basis",
    "hafenlotse-hausrat-basis",
    "alpenglimmer-hausrat-basis",
  ].map((id) => all.get(id)?.token ?? "");
  // A first contract elsewhere gives this browser its wallet.
  expect((await bind(request, uuid(), first ?? "", { address: address("1") })).status()).toBe(202);
  await settledWallet(request, 1);

  // Two different carriers, same home, same period, at the same moment.
  const responses = await Promise.all([
    bind(request, uuid(), second ?? "", { address: address("2") }),
    bind(request, uuid(), third ?? "", { address: address("2") }),
  ]);

  // Either the pre-check caught the second one (409) or both were accepted and the ledger decided.
  const accepted = responses.filter((r) => r.status() === 202).length;
  expect(accepted).toBeGreaterThanOrEqual(1);
  const wallet = await settledWallet(request, 1 + accepted);
  expect(wallet.policies).toHaveLength(2);
  expect(wallet.attempts.filter((a) => a.status === "BOUND")).toHaveLength(2);
  for (const failed of wallet.attempts.filter((a) => a.status === "FAILED")) {
    expect(failed.failureReason).toBe("DOUBLE_INSURANCE_OVERLAP");
  }
  for (const refused of responses.filter((r) => r.status() !== 202)) {
    expect(refused.status()).toBe(409);
    expect(((await refused.json()) as { errorCode: string }).errorCode).toBe("DOUBLE_INSURANCE_OVERLAP");
  }

  // And once it is bound, a later try is turned away at the door.
  const late = await bind(request, uuid(), first ?? "", { address: address("2") });
  expect(late.status()).toBe(409);
});

test("a changed quote token is price drift, and a missing key is refused", async ({ request }) => {
  const quote = await quoteFor(request, "kranichfeld-hausrat-basis");
  const [body, mac] = quote.token.split(".");
  const cheaper = Buffer.from(body ?? "", "base64url")
    .toString()
    .replace(`"gross":${quote.grossCents}`, '"gross":100');

  const forged = await bind(request, uuid(), `${Buffer.from(cheaper).toString("base64url")}.${mac}`);
  expect(forged.status()).toBe(409);
  expect(((await forged.json()) as { errorCode: string }).errorCode).toBe("PRICE_DRIFT_DETECTED");

  const noKey = await request.post("/api/v1/bindings", {
    data: { quoteToken: quote.token, person, address: address(), startDate: tomorrow() },
  });
  expect(noKey.status()).toBe(422);
  expect(((await noKey.json()) as { errorCode: string }).errorCode).toBe("INVALID_IDEMPOTENCY_KEY");

  expect(((await (await request.get("/api/v1/wallet")).json()) as Wallet).attempts).toHaveLength(0);
});

test("a carrier outage delays the policy but does not lose it", async ({ request }) => {
  const quote = await quoteFor(request, "silberdistel-hausrat-basis");
  await request.put("/api/v1/chaos/silberdistel", { data: { mode: "flaky" } });
  try {
    expect((await bind(request, uuid(), quote.token)).status()).toBe(202);
    await expect(async () => {
      const wallet = (await (await request.get("/api/v1/wallet")).json()) as Wallet;
      expect(wallet.attempts[0]?.status).toBe("CARRIER_PENDING");
    }).toPass({ timeout: 5_000, intervals: [100] });
  } finally {
    await request.put("/api/v1/chaos/silberdistel", { data: { mode: "off" } });
  }

  const wallet = await settledWallet(request, 1);
  expect(wallet.attempts[0]?.status).toBe("BOUND");
  expect(wallet.policies).toHaveLength(1);
});

test("erasing the person keeps the contract and removes the name", async ({ request }) => {
  const quote = await quoteFor(request, "fichtenmoor-hausrat-premium");
  await bind(request, uuid(), quote.token);
  await settledWallet(request, 1);

  expect((await request.delete("/api/v1/wallet/person")).status()).toBe(204);

  const wallet = (await (await request.get("/api/v1/wallet")).json()) as Wallet;
  expect(wallet.personOnFile).toBe(false);
  expect(wallet.policies).toHaveLength(1);
  expect(JSON.stringify(wallet)).not.toContain("Mustermann");
});

test("a browser without a wallet sees an empty one", async ({ request }) => {
  const response = await request.get("/api/v1/wallet");
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ personOnFile: false, policies: [], attempts: [], topic: null });
});
