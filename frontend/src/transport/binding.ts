import { api } from "./api";

export type Person = { firstName: string; lastName: string; birthDate: string; email: string };
export type Address = { street: string; houseNumber: string; plz: string; city: string };
export type BindRequest = {
  quoteToken: string;
  person: Person;
  address: Address;
  startDate: string;
  advisorySession: string;
};
export type BindReceipt = {
  attemptId: string;
  status: string;
  failureReason: string | null;
  policyNumber: string | null;
};

export type WalletPolicy = {
  policyNumber: string;
  tariffId: string;
  carrierName: string;
  line: string;
  tier: string;
  validFrom: string;
  validUntil: string;
  netCents: number;
  insuranceTaxCents: number;
  fireTaxCents: number;
  grossCents: number;
  deductibleCents: number;
  /** The advisory record of the visit in which this contract was taken out, if one was kept. */
  advisorySession: string | null;
};
export type WalletAttempt = {
  attemptId: string;
  status: "INITIATED" | "CARRIER_PENDING" | "BOUND" | "FAILED";
  failureReason: string | null;
  tariffId: string;
  carrierName: string;
  line: string;
  validFrom: string;
  grossCents: number;
  policyNumber: string | null;
  advisorySession: string | null;
};
export type Wallet = { personOnFile: boolean; policies: WalletPolicy[]; attempts: WalletAttempt[] };

/** Safe to call twice with the same key: the server returns the first result. */
export const bindPolicy = (idempotencyKey: string, request: BindRequest): Promise<BindReceipt> =>
  api("POST", "/api/v1/bindings", { body: request, headers: { "Idempotency-Key": idempotencyKey } });

export const fetchWallet = (): Promise<Wallet> => api("GET", "/api/v1/wallet");

export const erasePerson = (): Promise<null> => api("DELETE", "/api/v1/wallet/person");
