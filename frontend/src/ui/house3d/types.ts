/** The layout as the scene receives it (props); mirrors the kernel's HouseLayout structurally. */
import type { Vec3 } from "./fit";

export type { Vec3 };
export type Hazard = "roof" | "door" | "fire" | "bike" | "pipe" | "flood" | "snatch";
export type SceneFurniture = { model: string; at: Vec3; rotY: number };
export type SceneRoom = {
  place: string;
  min: Vec3;
  max: Vec3;
  light: Vec3;
  window: "back" | null;
  hazard: Hazard;
  anchor: Vec3;
  furniture: readonly SceneFurniture[];
};
export type SceneLayout = {
  width: number;
  depth: number;
  storey: number;
  slab: number;
  roofPitchDeg: number;
  rooms: readonly SceneRoom[];
  bounds: { min: Vec3; max: Vec3 };
};
