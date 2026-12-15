import { useSearchParams } from "react-router";
import { PLACES } from "../kernel/house";
import { ALTBAU } from "../kernel/houseLayout";
import HouseScene from "../ui/HouseScene";
import type { RoomTone } from "../ui/house3d/looks";
import type { Quality } from "../ui/house3d/quality";

/**
 * Development only: the house alone, full screen, for looking at it and for rendering the
 * stills. `?tones=dach:good,keller:bad` (or `all-good`), `&levels=terrasse:0.6`, `&unused=flur,cafe`, `&focus=kueche`,
 * `&calm=1`, `&quality=high|medium|low` (a fixed tier).
 * When drawn, the room outlines are on `body[data-outline]` (JSON), for scripts/house-stills.mjs.
 */
const TONES: readonly RoomTone[] = ["good", "wait", "bad", "none"];
const QUALITIES: readonly Quality[] = ["high", "medium", "low"];

function tonesFrom(text: string | null): Record<string, RoomTone> {
  const all = text?.startsWith("all-") === true ? text.slice(4) : null;
  const pairs = (text ?? "").split(",").map((pair) => pair.split(":"));
  return Object.fromEntries(
    PLACES.map(({ id }) => {
      const wanted = all ?? pairs.find(([place]) => place === id)?.[1] ?? "good";
      return [id, TONES.includes(wanted as RoomTone) ? (wanted as RoomTone) : "none"];
    }),
  );
}

function levelsFrom(text: string | null): Record<string, number> {
  const pairs = (text ?? "").split(",").map((pair) => pair.split(":"));
  return Object.fromEntries(
    pairs.flatMap(([place, value]) =>
      place === undefined || value === undefined || Number.isNaN(Number(value)) ? [] : [[place, Number(value)]],
    ),
  );
}

export default function HouseAtelier() {
  const [params] = useSearchParams();
  const focus = params.get("focus");
  const play = params.get("play");
  const quality = QUALITIES.find((q) => q === params.get("quality")) ?? null;
  return (
    <div className="fixed inset-0">
      <HouseScene
        layout={ALTBAU}
        order={PLACES.map((p) => p.id)}
        tones={tonesFrom(params.get("tones"))}
        levels={levelsFrom(params.get("levels"))}
        unused={params.get("unused")?.split(",") ?? []}
        labels={Object.fromEntries(PLACES.map((p) => [p.id, p.label]))}
        focus={focus}
        play={play === null ? null : { place: play, at: 1 }}
        calm={params.get("calm") === "1"}
        onSelect={() => undefined}
        onFallback={() => document.body.setAttribute("data-fallback", "true")}
        onReady={(outline) => document.body.setAttribute("data-outline", JSON.stringify(outline))}
        {...(quality === null ? {} : { quality })}
      />
    </div>
  );
}
