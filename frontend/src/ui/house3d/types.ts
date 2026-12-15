/** The layout as the scene receives it (props); mirrors the kernel's HouseLayout structurally. */
import type { Vector3 } from "three";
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
  /** Where the room's note is pinned. */
  note: Vec3;
  /** The thing at risk, kept clear of notes. */
  object?: { min: Vec3; max: Vec3 };
  furniture: readonly SceneFurniture[];
  /** Model pairs allowed to overlap. */
  nested?: readonly (readonly [string, string])[];
};
export type SceneStreet = {
  pavement: number;
  kerb: number;
  road: number;
  drop: number;
  cut: readonly [number, number];
  left: { x0: number; x1: number; height: number };
  right: { x0: number; x1: number; height: number };
  depth: number;
};
export type SceneLayout = {
  width: number;
  depth: number;
  storey: number;
  slab: number;
  roofPitchDeg: number;
  rooms: readonly SceneRoom[];
  bounds: { min: Vec3; max: Vec3 };
  street: SceneStreet;
};
/**
 * The way flood water takes under the street: from the cellar's floor drain along the house
 * connection to the sewer (`points`, always downhill), with the backflow valve on it (`valve`).
 * `cut` is where the section's front face cuts it, so water can be drawn the way the pipes are:
 * the face's z, the sewer's centre and bore radius, and the connection's drop into the sewer as
 * the half-width inside its stoneware and the heights it runs between (`drop`: bottom, top).
 */
export type DrainPath = {
  valve: Vector3;
  points: Vector3[];
  cut: { z: number; sewer: Vector3; bore: number; half: number; drop: readonly [number, number] };
};
