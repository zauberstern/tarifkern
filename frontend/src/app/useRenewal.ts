import { useEffect, useState } from "react";
import { fetchRenewal, type Renewal } from "../transport/renewal";

type Result = { for: number; renewal: Renewal | null };

/** The renewal of a building premium; `null` premium means there is nothing to ask about. */
export function useRenewal(premiumCents: number | null): {
  state: "loading" | "ready" | "unavailable";
  renewal: Renewal | null;
} {
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (premiumCents === null) {
      return;
    }
    let live = true;
    fetchRenewal(premiumCents).then(
      (renewal) => live && setResult({ for: premiumCents, renewal }),
      () => live && setResult({ for: premiumCents, renewal: null }),
    );
    return () => {
      live = false;
    };
  }, [premiumCents]);

  if (premiumCents === null || result === null || result.for !== premiumCents) {
    return { state: "loading", renewal: null };
  }
  return result.renewal === null
    ? { state: "unavailable", renewal: null }
    : { state: "ready", renewal: result.renewal };
}
