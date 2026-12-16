/**
 * Light is cover: how a room looks for a verdict. Covered rooms glow warm (2700 K),
 * limited ones dimmer and amber, uncovered ones stay dark under cold moonlight with the
 * danger in plain sight. Colour is never the only signal: labels say it in words.
 */
import type { Quality } from "./quality";

export type RoomTone = "good" | "wait" | "bad" | "none";
type Look = { light: number; color: string; window: number; hazardVisible: boolean };

const MOON = "#8fa6c8";

const LOOKS: Readonly<Record<RoomTone, Look>> = {
  good: { light: 6, color: "#ffc98a", window: 1.4, hazardVisible: false },
  wait: { light: 2.2, color: "#e0a85a", window: 0.6, hazardVisible: false },
  bad: { light: 0, color: MOON, window: 0, hazardVisible: true },
  none: { light: 0, color: MOON, window: 0, hazardVisible: false },
};

export const look = (tone: RoomTone): Look => LOOKS[tone];

/** The dot beside a room's label, as a Tailwind background class. */
export const TONE_DOT: Readonly<Record<RoomTone, string>> = {
  good: "bg-good",
  wait: "bg-wait",
  bad: "bg-bad",
  none: "bg-muted",
};

/** Flood water: a thin sheet you see the cellar floor through, ankle deep (metres) when full. */
type WaterLook = {
  color: string;
  opacity: number;
  transparent: true;
  /** Refraction through the water: an extra pass, so not on the low tier. */
  transmission: number;
  roughness: number;
  height: number;
};

export function waterLook(quality: Quality): WaterLook {
  const refracts = quality !== "low";
  return {
    color: "#5d8ea3",
    opacity: refracts ? 0.6 : 0.45,
    transparent: true,
    transmission: refracts ? 1 : 0,
    roughness: 0.05,
    height: 0.24,
  };
}
