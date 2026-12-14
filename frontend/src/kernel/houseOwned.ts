/**
 * What the household has: three rooms hold things not everyone owns (a bicycle, a laptop
 * on the move, a used cellar). The rest of the house is always owned. The owned switched
 * rooms live in the address (`?hat=`): absent means all, empty means none of the three.
 */
import { PLACES, type PlaceId } from "./house";

export type Switch = "flur" | "cafe" | "keller";
export const SWITCHES: readonly Switch[] = ["flur", "cafe", "keller"];

const isSwitch = (name: string): name is Switch => (SWITCHES as readonly string[]).includes(name);

export function parseOwned(param: string | null): ReadonlySet<PlaceId> {
  const listed = param === null ? SWITCHES : param.split(",").filter(isSwitch);
  return new Set(PLACES.map((p) => p.id).filter((id) => !isSwitch(id) || listed.includes(id)));
}

/** null when every place is owned (nothing to put in the address). */
export function ownedParam(owned: ReadonlySet<PlaceId>): string | null {
  const kept = SWITCHES.filter((id) => owned.has(id));
  return kept.length === SWITCHES.length ? null : kept.join(",");
}
