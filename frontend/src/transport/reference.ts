import { api } from "./api";

/** Public data about a postal code area; nothing about a person. */
export type PlzFacts = { plz: string; rainClass: number; burglaryQuintile: number; burglariesPer100k: number };

export const fetchPlzFacts = (plz: string): Promise<PlzFacts> => api("GET", `/api/v1/plz/${encodeURIComponent(plz)}`);
