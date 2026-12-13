import { useEffect, useState } from "react";
import { decodePlzTable, type RainClass } from "../kernel/plzTable";
import { fetchPlzBytes } from "../transport/plz";

let table: Promise<Map<string, RainClass>> | null = null;

/** All German postal codes with their rain class, loaded once (about 5 kB). */
export function usePlzTable(): Map<string, RainClass> | null {
  const [loaded, setLoaded] = useState<Map<string, RainClass> | null>(null);
  useEffect(() => {
    let live = true;
    table ??= fetchPlzBytes().then(decodePlzTable);
    table.then(
      (map) => {
        if (live) {
          setLoaded(map);
        }
      },
      () => {
        // Without the table the form still works; the server checks the code.
        table = null;
      },
    );
    return () => {
      live = false;
    };
  }, []);
  return loaded;
}
