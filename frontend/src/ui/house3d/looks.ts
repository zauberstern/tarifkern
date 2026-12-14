/**
 * Light is cover: how a room looks for a verdict. Covered rooms glow warm (2700 K),
 * limited ones dimmer and amber, uncovered ones stay dark under cold moonlight with the
 * danger in plain sight. Colour is never the only signal: labels say it in words.
 */
export type RoomTone = "good" | "wait" | "bad" | "none";
export type Look = { light: number; color: string; window: number; hazardVisible: boolean; tag: "Grenze" | null };

const MOON = "#8fa6c8";

const LOOKS: Readonly<Record<RoomTone, Look>> = {
  good: { light: 6, color: "#ffc98a", window: 1.4, hazardVisible: false, tag: null },
  wait: { light: 2.2, color: "#e0a85a", window: 0.6, hazardVisible: false, tag: "Grenze" },
  bad: { light: 0, color: MOON, window: 0, hazardVisible: true, tag: null },
  none: { light: 0, color: MOON, window: 0, hazardVisible: false, tag: null },
};

export const look = (tone: RoomTone): Look => LOOKS[tone];
