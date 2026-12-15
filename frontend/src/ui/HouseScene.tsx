import { useEffect, useRef, useState } from "react";
import {
  Color,
  DirectionalLight,
  type Group,
  HemisphereLight,
  type MeshStandardMaterial,
  Raycaster,
  Vector2,
  Vector3,
} from "three";
import { buildHouse, frontOf, type RoomRig } from "./house3d/building";
import { framing, orbit, outline, placeLabels, VIEW } from "./house3d/fit";
import { furnish, loadFurniture } from "./house3d/furnish";
import { look, type RoomTone } from "./house3d/looks";
import type { Quality } from "./house3d/quality";
import { roomLightParams } from "./house3d/roomLight";
import { Stage } from "./house3d/stage";
import { disposeTextures, dressHouse, type HouseTextures, loadTextures, showNormals } from "./house3d/textures";
import { tweenValue } from "./house3d/tween";
import type { DrainPath, SceneLayout } from "./house3d/types";
import { type Actor, actorFor, VIGNETTE_MS } from "./house3d/vignettes";

/**
 * The cut-away Altbau at dusk. Light is cover: insured rooms glow warm, gaps stay dark
 * with the danger in sight. Decoration only (aria-hidden): the buttons beside it carry
 * every fact and action, so a tap on a room does what its button does.
 * Draws only while something moves; pauses off screen; falls back when WebGL fails.
 */
export type HouseSceneProps = {
  layout: SceneLayout;
  /** Places in reading order; also the order the lights change in. */
  order: readonly string[];
  tones: Readonly<Record<string, RoomTone>>;
  /**
   * How brightly each room is lit, 0..1 (how far the tariff pays). Missing: 1 for a covered
   * or limited room, 0 otherwise. The tone still picks colour and hazard.
   */
  levels?: Readonly<Record<string, number>>;
  /** Rooms the household does not have: quiet, without their bike or laptop. */
  unused?: readonly string[];
  labels: Readonly<Record<string, string>>;
  /** The verdict in a word per room, shown in the label from the small breakpoint up. */
  verdicts?: Readonly<Record<string, string>>;
  focus: string | null;
  /** A scene to play in a room, started at `at` (any increasing number). */
  play: { place: string; at: number } | null;
  calm: boolean;
  assetBase?: string;
  onSelect: (place: string) => void;
  onFallback: () => void;
  /** Once the whole house is drawn: each room's outline, label spot and note anchor, for the stills. */
  onReady?: (outline: HouseOutline) => void;
  /**
   * Where the notes may stand, each time the camera settles; null while it moves (a note
   * pinned to a moving picture would float). Pixels of the scene box.
   */
  onAnchors?: (anchors: NoteAnchors | null) => void;
  /** Fixes the rendering tier (the stills want the best, even on a software renderer). */
  quality?: Quality;
};

/** In percent of the canvas: a CSS polygon per room, the bottom centre of each label, and each note's anchor. */
export type HouseOutline = {
  polygons: Record<string, string>;
  labels: Record<string, [number, number]>;
  notes: Record<string, [number, number]>;
  /** The thing at risk per room, as x, y, w, h in percent: notes never cover it. */
  objects: Record<string, [number, number, number, number]>;
};
export type NoteBox = { x: number; y: number; w: number; h: number };
/** In pixels of the scene box: each room's note anchor (projected `Room.note`) and the room labels. */
export type NoteAnchors = {
  box: { w: number; h: number };
  notes: Record<string, [number, number]>;
  labels: NoteBox[];
  /** Each room's screen rectangle: a note stays in its own room where it can. */
  rooms: Record<string, NoteBox>;
  /** The thing at risk per room, on screen: no note covers it. */
  objects: Record<string, NoteBox>;
};

const DOT: Readonly<Record<RoomTone, string>> = { good: "bg-good", wait: "bg-wait", bad: "bg-bad", none: "bg-muted" };
const YAW = VIEW.yaw;
const PITCH = VIEW.pitch;
const LIGHT_MS = 600;
const STAGGER_MS = 180;
const CAMERA_MS = 900;
const SPRING_MS = 1200;
/** Roof slab and tiles above the gable line, in metres: part of the attic's outline. */
const ROOF_DEPTH = 0.55;

type Pose = { target: Vector3; distance: number };
type Lit = { power: number; fill: number; glow: number; shade: number; color: Color };
type RoomState = {
  rig: RoomRig;
  actor: Actor;
  from: Lit;
  to: Lit;
  start: number;
  duration: number;
  /** The household does not have this room's thing (bike, laptop). */
  absent: boolean;
};
type World = {
  stage: Stage;
  rooms: Map<string, RoomState>;
  pose: { from: Pose; to: Pose; start: number; duration: number };
  tilt: { yaw: number; pitch: number; fromYaw: number; fromPitch: number; release: number };
  vignette: { place: string; start: number } | null;
  /** Room scenes started so far (data-scenes), for tests: one per cue, never per re-render. */
  scenes: number;
  /** The note anchors are to be reported again once the camera is at rest. */
  anchorsDue: boolean;
};

function levelOf(tone: RoomTone, level: number | undefined): number {
  return level ?? (tone === "good" || tone === "wait" ? 1 : 0);
}

function lit(tone: RoomTone, level: number): Lit {
  const p = roomLightParams(tone, level);
  return { power: p.lamp, fill: p.fill, glow: p.glow, shade: p.shade, color: new Color(look(tone).color) };
}

function roomPose(layout: SceneLayout, rooms: Map<string, RoomState>, focus: string | null, aspect: number): Pose {
  const room = focus === null ? undefined : rooms.get(focus)?.rig.room;
  const { target, distance } = framing(layout.bounds, room ?? null, aspect);
  return { target: new Vector3(...target), distance };
}

function blend(a: Lit, b: Lit, k: number): Lit {
  return {
    power: a.power + (b.power - a.power) * k,
    fill: a.fill + (b.fill - a.fill) * k,
    glow: a.glow + (b.glow - a.glow) * k,
    shade: a.shade + (b.shade - a.shade) * k,
    color: a.color.clone().lerp(b.color, k),
  };
}

export default function HouseScene(props: HouseSceneProps) {
  const { layout, order, tones, labels, focus, play, calm, assetBase = "/house/" } = props;
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labelRefs = useRef(new Map<string, HTMLDivElement>());
  const world = useRef<World | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [ready, setReady] = useState(false);
  const [quality, setQuality] = useState<Quality>("high");

  // Build once per layout: stage, house, lights, furniture, hazards.
  useEffect(() => {
    const element = canvas.current;
    const box = host.current;
    if (element === null || box === null) {
      return;
    }
    let stage: Stage;
    try {
      const coarse = globalThis.matchMedia?.("(pointer: coarse)").matches === true;
      const fixed = latest.current.quality;
      stage = new Stage(element, fixed ?? (coarse ? "medium" : "high"), fixed === undefined);
    } catch {
      latest.current.onFallback();
      return;
    }
    setQuality(stage.quality);
    stage.onQuality(setQuality);
    stage.onContextLost(() => latest.current.onFallback());
    let alive = true;

    const building = buildHouse(layout);
    stage.scene.add(building.root);
    const centre = new Vector3(
      (layout.bounds.min[0] + layout.bounds.max[0]) / 2,
      (layout.bounds.min[1] + layout.bounds.max[1]) / 2,
      0,
    );
    const key = new DirectionalLight(new Color("#b9c8e6"), 3.2);
    // Behind and above: a rim of dusk light on roof and ground that cannot reach into the rooms.
    key.position.copy(centre).add(new Vector3(-7, 14, -9));
    key.target.position.copy(centre);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 4;
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 50 });
    stage.scene.add(key, key.target, new HemisphereLight(new Color("#6f86b3"), new Color("#3a3029"), 1.1));

    const aspect = () => Math.max(0.3, box.clientWidth / Math.max(1, box.clientHeight));
    const first = roomPose(layout, new Map(), null, aspect());
    const state: World = {
      stage,
      rooms: new Map(),
      pose: { from: first, to: first, start: 0, duration: 0 },
      tilt: { yaw: 0, pitch: 0, fromYaw: 0, fromPitch: 0, release: 0 },
      vignette: null,
      scenes: 0,
      anchorsDue: true,
    };

    const placeCamera = (now: number) => {
      const { from, to, start, duration } = state.pose;
      const k = tweenValue(0, 1, start, duration, now);
      const target = from.target.clone().lerp(to.target, k);
      const distance = from.distance + (to.distance - from.distance) * k;
      if (state.tilt.release > 0) {
        state.tilt.yaw = tweenValue(state.tilt.fromYaw, 0, state.tilt.release, SPRING_MS, now);
        state.tilt.pitch = tweenValue(state.tilt.fromPitch, 0, state.tilt.release, SPRING_MS, now);
      }
      const y = YAW + state.tilt.yaw;
      const p = PITCH + state.tilt.pitch;
      stage.camera.position.set(...orbit([target.x, target.y, target.z], distance, y, p));
      stage.camera.lookAt(target);
      stage.camera.updateMatrixWorld();
    };

    const projected = new Vector3();
    const labelAt = new Map<string, { x: number; y: number }>();
    const pitch = (layout.roofPitchDeg * Math.PI) / 180;
    let reportOutline = false;
    /** A room's outline corners in pixels of the box. */
    const cornersOf = (r: RoomRig["room"], width: number, height: number) => {
      {
        // Under the gable a room ends at the roof line, not at its box: its outline follows the slopes.
        const inside = r.min[0] >= 0 && r.max[0] <= layout.width;
        const roofAt = (x: number) => building.ridge - Math.abs(x - layout.width / 2) * Math.tan(pitch);
        const xs =
          inside && r.min[0] < layout.width / 2 && r.max[0] > layout.width / 2
            ? [r.min[0], layout.width / 2, r.max[0]]
            : [r.min[0], r.max[0]];
        const corners: [number, number][] = [];
        for (const x of xs) {
          // A room that reaches the roof owns the roof too: its damage (loose tiles) shows there.
          const underRoof = inside && roofAt(x) < r.max[1];
          const top = underRoof ? roofAt(x) + ROOF_DEPTH : r.max[1];
          // Inside the house a room is seen through its cut face (z = 0): its outline is that face,
          // so neighbours never share pixels. The roof's top runs back, so it keeps the back edge too;
          // the café stands alone and keeps its whole box.
          const front = frontOf(r);
          const points: [number, number][] = inside
            ? [[r.min[1], 0], [top, 0], ...(underRoof ? ([[top, r.min[2]]] as [number, number][]) : [])]
            : [
                [r.min[1], r.min[2]],
                [r.min[1], front],
                [top, r.min[2]],
                [top, front],
              ];
          for (const [y, z] of points) {
            projected.set(x, y, z).project(stage.camera);
            corners.push([((projected.x + 1) / 2) * width, ((1 - projected.y) / 2) * height]);
          }
        }
        return corners;
      }
    };
    const outlineNow = (): HouseOutline => {
      const width = box.clientWidth;
      const height = box.clientHeight;
      const polygons: Record<string, string> = {};
      const labelSpots: Record<string, [number, number]> = {};
      for (const [place, room] of state.rooms) {
        polygons[place] = outline(cornersOf(room.rig.room, width, height), width, height);
        const at = labelAt.get(place);
        const el = labelRefs.current.get(place);
        if (at !== undefined && el !== undefined) {
          // The label's bottom centre: at another size the label keeps its pixels, so its middle
          // and its foot are what the stills place it by, not its corner.
          labelSpots[place] = [
            Number((((at.x + el.offsetWidth / 2) / width) * 100).toFixed(1)),
            Number((((at.y + el.offsetHeight) / height) * 100).toFixed(1)),
          ];
        }
      }
      const notes: Record<string, [number, number]> = {};
      for (const [place, [x, y]] of Object.entries(noteSpots(width, height))) {
        notes[place] = [Number(((x / width) * 100).toFixed(1)), Number(((y / height) * 100).toFixed(1))];
      }
      const pct = (v: number, of: number) => Number(((v / of) * 100).toFixed(1));
      const objects: Record<string, [number, number, number, number]> = {};
      for (const [place, r] of Object.entries(objectRects(width, height))) {
        objects[place] = [pct(r.x, width), pct(r.y, height), pct(r.w, width), pct(r.h, height)];
      }
      return { polygons, labels: labelSpots, notes, objects };
    };
    /** Each room's thing at risk, projected to a pixel rectangle of the box. */
    const objectRects = (width: number, height: number) => {
      const rects: Record<string, NoteBox> = {};
      for (const [place, room] of state.rooms) {
        const o = room.rig.room.object;
        if (o === undefined) {
          continue;
        }
        const xs: number[] = [];
        const ys: number[] = [];
        for (const x of [o.min[0], o.max[0]]) {
          for (const y of [o.min[1], o.max[1]]) {
            for (const z of [o.min[2], o.max[2]]) {
              projected.set(x, y, z).project(stage.camera);
              xs.push(((projected.x + 1) / 2) * width);
              ys.push(((1 - projected.y) / 2) * height);
            }
          }
        }
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        rects[place] = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      }
      return rects;
    };
    /** Each room's note anchor, projected to pixels of the box. */
    const noteSpots = (width: number, height: number) => {
      const spots: Record<string, [number, number]> = {};
      for (const [place, room] of state.rooms) {
        projected.set(...room.rig.room.note).project(stage.camera);
        if (projected.z < 1) {
          spots[place] = [((projected.x + 1) / 2) * width, ((1 - projected.y) / 2) * height];
        }
      }
      return spots;
    };
    const anchorsNow = (): NoteAnchors => {
      const width = box.clientWidth;
      const height = box.clientHeight;
      const labels: NoteBox[] = [];
      for (const [place, at] of labelAt) {
        const el = labelRefs.current.get(place);
        if (el !== undefined && el.style.visibility !== "hidden") {
          labels.push({ x: at.x, y: at.y, w: el.offsetWidth, h: el.offsetHeight });
        }
      }
      const rooms: Record<string, NoteBox> = {};
      for (const [place, room] of state.rooms) {
        const corners = cornersOf(room.rig.room, width, height);
        const xs = corners.map(([x]) => x);
        const ys = corners.map(([, y]) => y);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        rooms[place] = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
      }
      return {
        box: { w: width, h: height },
        notes: noteSpots(width, height),
        labels,
        rooms,
        objects: objectRects(width, height),
      };
    };
    const placeLabelsNow = () => {
      const width = box.clientWidth;
      const height = box.clientHeight;
      const boxes = [];
      for (const [place, room] of state.rooms) {
        const el = labelRefs.current.get(place);
        if (el === undefined) {
          continue;
        }
        const r = room.rig.room;
        // At the cut face; a room before the facades (the café) at its own middle.
        const z = r.max[2] > 0 ? (r.min[2] + r.max[2]) / 2 : -0.1;
        projected.set((r.min[0] + r.max[0]) / 2, r.min[1] + (r.max[1] - r.min[1]) * 0.92, z).project(stage.camera);
        const visible = projected.z < 1 && Math.abs(projected.x) < 1.05 && Math.abs(projected.y) < 1.05;
        el.style.visibility = visible ? "visible" : "hidden";
        boxes.push({
          id: place,
          x: ((projected.x + 1) / 2) * width,
          y: ((1 - projected.y) / 2) * height,
          w: el.offsetWidth,
          h: el.offsetHeight,
        });
      }
      boxes.sort((a, b) => a.y - b.y);
      for (const [id, at] of Object.entries(placeLabels(boxes, width))) {
        labelAt.set(id, at);
        const el = labelRefs.current.get(id);
        if (el !== undefined) {
          el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
        }
      }
    };

    stage.onFrame((now) => {
      placeCamera(now);
      for (const room of state.rooms.values()) {
        const now_ = blend(room.from, room.to, tweenValue(0, 1, room.start, room.duration, now));
        const u = room.rig.uniforms;
        u.uRoomPower.value = now_.power;
        u.uRoomFill.value = now_.fill;
        u.uRoomShade.value = now_.shade;
        u.uRoomColor.value.copy(now_.color);
        for (const m of room.rig.glows as MeshStandardMaterial[]) {
          m.emissiveIntensity = now_.glow * (m.name === "lamp" ? 2.4 : 1);
        }
      }
      const v = state.vignette;
      const room = v === null ? undefined : state.rooms.get(v.place);
      if (v !== null && room !== undefined) {
        const p = (now - v.start) / VIGNETTE_MS;
        if (p >= 1) {
          room.actor.end();
          state.vignette = null;
        } else if (p >= 0) {
          room.actor.play(p);
        }
      }
      placeLabelsNow();
      // Notes follow the camera only once it rests: hidden while it moves, placed when it stops.
      const resting = now >= state.pose.start + state.pose.duration && state.tilt.yaw === 0 && state.tilt.pitch === 0;
      if (state.rooms.size > 0 && resting && state.anchorsDue) {
        state.anchorsDue = false;
        latest.current.onAnchors?.(anchorsNow());
      } else if (!resting && !state.anchorsDue) {
        state.anchorsDue = true;
        latest.current.onAnchors?.(null);
      }
      if (reportOutline) {
        reportOutline = false;
        latest.current.onReady?.(outlineNow());
      }
      box.dataset.frames = String(stage.frames + 1);
    });

    const resize = new ResizeObserver(() => {
      if (box.clientWidth === 0 || box.clientHeight === 0) {
        return; // hidden (display: none): keep the last size; it is measured again when shown
      }
      stage.resize(box.clientWidth, box.clientHeight);
      const pose = roomPose(layout, state.rooms, latest.current.focus, aspect());
      state.pose = { from: pose, to: pose, start: 0, duration: 0 };
      state.anchorsDue = true;
      stage.requestFrame();
    });
    resize.observe(box);
    const seen = new IntersectionObserver(([entry]) =>
      stage.setVisible(entry?.isIntersecting === true && !document.hidden),
    );
    seen.observe(box);
    const onVisibility = () => stage.setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVisibility);

    // Pointer: a tap picks a room; a mouse drag tilts the model a little and springs back.
    const raycaster = new Raycaster();
    const hits = [...building.rigs.values()].map((r) => r.hit);
    let down: { x: number; y: number; type: string; yaw: number; pitch: number } | null = null;
    const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, type: e.pointerType, yaw: state.tilt.yaw, pitch: state.tilt.pitch };
      state.tilt.release = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (down === null || down.type !== "mouse" || e.buttons === 0 || latest.current.calm) {
        return;
      }
      state.tilt.yaw = clamp(down.yaw - (e.clientX - down.x) * 0.004, -VIEW.tilt.yaw, VIEW.tilt.yaw);
      state.tilt.pitch = clamp(down.pitch + (e.clientY - down.y) * 0.003, -VIEW.tilt.down, VIEW.tilt.up);
      stage.requestFrame();
    };
    const onUp = (e: PointerEvent) => {
      if (down === null) {
        return;
      }
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (state.tilt.yaw !== 0 || state.tilt.pitch !== 0) {
        state.tilt.fromYaw = state.tilt.yaw;
        state.tilt.fromPitch = state.tilt.pitch;
        state.tilt.release = performance.now();
        stage.animate(performance.now() + SPRING_MS);
      }
      if (moved > 6) {
        return;
      }
      const rect = element.getBoundingClientRect();
      raycaster.setFromCamera(
        new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1),
        stage.camera,
      );
      const place = raycaster.intersectObjects(hits, false)[0]?.object.userData.place;
      if (typeof place === "string") {
        latest.current.onSelect(place);
      }
    };
    element.addEventListener("pointerdown", onDown);
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerup", onUp);

    // Textures never reject: one that fails to load leaves its surfaces in their flat colour.
    let textures: HouseTextures = {};
    let street: Group | null = null;
    /** The street's drain, for the cellar's flood to come up; none until the street is in. */
    let drain: DrainPath | undefined;
    // The street comes after the house, as its own chunk; if it cannot load, the house keeps its ground.
    const addStreet = () =>
      import("./house3d/street")
        .then(({ default: buildStreet }) => {
          if (!alive) {
            return;
          }
          street = buildStreet(layout, textures, stage.quality);
          drain = street.userData.drain as DrainPath | undefined;
          building.ground.visible = false;
          stage.scene.add(street);
          box.dataset.street = "true";
          stage.requestFrame();
        })
        .catch((error: unknown) => {
          if (import.meta.env.DEV) {
            console.error("street not added; the house keeps its own ground", error);
          }
        });
    Promise.all([
      loadFurniture(`${assetBase}furniture.glb`),
      stage.light(`${assetBase}sky.hdr`, 0.35),
      loadTextures(assetBase, stage.quality),
    ])
      .then(([models, , loaded]) => {
        textures = loaded;
        if (!alive) {
          disposeTextures(loaded);
          return;
        }
        dressHouse(building.root, textures, stage.quality);
        for (const [place, rig] of building.rigs) {
          const placed = furnish(rig, models);
          const actor = actorFor(rig, {
            layout,
            ridge: building.ridge,
            placed,
            quality: stage.quality,
            get drain() {
              return drain;
            },
          });
          const tone = latest.current.tones[place] ?? "none";
          const absent = latest.current.unused?.includes(place) === true;
          actor.show(tone === "bad", absent);
          const now = lit(tone, levelOf(tone, latest.current.levels?.[place]));
          state.rooms.set(place, { rig, actor, from: now, to: now, start: 0, duration: 0, absent });
        }
        stage.onQuality((q) => {
          showNormals(building.root, textures, q !== "low");
          if (street !== null) {
            showNormals(street, textures, q !== "low");
          }
          for (const room of state.rooms.values()) {
            room.actor.quality?.(q);
          }
        });
        world.current = state;
        setReady(true);
        reportOutline = true;
        stage.requestFrame();
        void addStreet();
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.error("house scene setup failed", error);
        }
        if (alive) {
          latest.current.onFallback();
        }
      });

    return () => {
      alive = false;
      world.current = null;
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerup", onUp);
      stage.dispose();
      (street?.userData.dispose as (() => void) | undefined)?.();
      disposeTextures(textures);
    };
  }, [layout, assetBase]);

  // Light is cover: rooms change one after another, in reading order.
  // Keyed on content, not on the objects: a parent re-render with the same tones draws nothing.
  const lighting = order
    .map((place) => {
      const tone = tones[place] ?? "none";
      return `${place}:${tone}:${levelOf(tone, props.levels?.[place])}:${props.unused?.includes(place) === true ? 1 : 0}`;
    })
    .join(" ");
  useEffect(() => {
    const state = world.current;
    if (state === null || !ready) {
      return;
    }
    const now = performance.now();
    let i = 0;
    let last = now;
    let quiet = false;
    for (const entry of lighting.split(" ")) {
      const [place = "", toneText, levelText, unusedText] = entry.split(":");
      const room = state.rooms.get(place);
      if (room === undefined) {
        continue;
      }
      const tone = toneText as RoomTone;
      const target = lit(tone, Number(levelText));
      const absent = unusedText === "1";
      if (room.absent !== absent) {
        // Switched off or on again: the bike or laptop leaves or returns at once, no fade.
        room.absent = absent;
        room.actor.show(tone === "bad", absent);
        quiet = true;
      }
      if (
        target.power === room.to.power &&
        target.shade === room.to.shade &&
        target.glow === room.to.glow &&
        target.fill === room.to.fill
      ) {
        continue;
      }
      const start = calm ? now : now + i * STAGGER_MS;
      const current = blend(room.from, room.to, tweenValue(0, 1, room.start, room.duration, now));
      Object.assign(room, { from: current, to: target, start, duration: calm ? 0 : LIGHT_MS });
      room.actor.show(tone === "bad", absent);
      last = Math.max(last, start + (calm ? 0 : LIGHT_MS));
      i += 1;
    }
    if (i > 0) {
      state.stage.animate(last + 16);
    } else if (quiet) {
      state.stage.requestFrame();
    }
  }, [lighting, ready, calm]);

  // Tones and verdict words change the labels' widths: the notes are placed again around them.
  const wording = order.map((p) => `${tones[p] ?? "none"}:${props.verdicts?.[p] ?? ""}`).join(" ");
  useEffect(() => {
    const state = world.current;
    if (state === null || !ready || wording === "") {
      return;
    }
    state.anchorsDue = true;
    state.stage.requestFrame();
  }, [wording, ready]);

  // The camera: whole house, or into one room.
  useEffect(() => {
    const state = world.current;
    const box = host.current;
    if (state === null || box === null || !ready) {
      return;
    }
    const aspect = Math.max(0.3, box.clientWidth / Math.max(1, box.clientHeight));
    const to = roomPose(layout, state.rooms, focus, aspect);
    const now = performance.now();
    const p = state.pose;
    const k = tweenValue(0, 1, p.start, p.duration, now);
    const from = {
      target: p.from.target.clone().lerp(p.to.target, k),
      distance: p.from.distance + (p.to.distance - p.from.distance) * k,
    };
    state.pose = { from, to, start: now, duration: calm ? 0 : CAMERA_MS };
    // The notes leave with the old view and come back when the camera rests on the new one.
    latest.current.onAnchors?.(null);
    state.anchorsDue = true;
    state.stage.animate(now + (calm ? 0 : CAMERA_MS) + 16);
  }, [focus, ready, calm, layout]);

  // A scene in a room (opened, or a simulated claim).
  // Keyed on the cue's values, not the object: a parent re-render must not restart a scene.
  const playPlace = play?.place ?? null;
  const playAt = play?.at ?? null;
  useEffect(() => {
    const state = world.current;
    if (state === null || !ready || playPlace === null || playAt === null || calm) {
      return;
    }
    const previous = state.vignette;
    if (previous !== null) {
      state.rooms.get(previous.place)?.actor.end();
    }
    const delay = latest.current.focus === playPlace ? CAMERA_MS * 0.6 : 0;
    state.vignette = { place: playPlace, start: performance.now() + delay };
    state.scenes += 1;
    if (host.current !== null) {
      host.current.dataset.scenes = String(state.scenes);
    }
    state.stage.animate(state.vignette.start + VIGNETTE_MS + 32);
  }, [playPlace, playAt, ready, calm]);

  return (
    <div
      ref={host}
      aria-hidden="true"
      className="relative h-full w-full touch-pan-y select-none overflow-hidden"
      data-testid="house-scene"
      data-tones={order.map((p) => `${p}:${tones[p] ?? "none"}`).join(" ")}
      data-levels={order
        .map((p) => `${p}:${Number(levelOf(tones[p] ?? "none", props.levels?.[p]).toFixed(2))}`)
        .join(" ")}
      data-quality={quality}
      data-ready={ready ? "true" : "false"}
      data-frames="0"
      data-scenes="0"
    >
      <canvas ref={canvas} className="block h-full w-full" />
      <div className="pointer-events-none absolute inset-0">
        {order.map((place) => (
          <div
            key={place}
            ref={(el) => {
              if (el === null) {
                labelRefs.current.delete(place);
              } else {
                labelRefs.current.set(place, el);
              }
            }}
            data-label={place}
            data-tone={tones[place] ?? "none"}
            className="absolute top-0 left-0 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-card/90 px-2 py-0.5 font-medium text-[11px] text-ink leading-tight shadow-sm ring-1 ring-line"
            style={{ visibility: ready ? "visible" : "hidden" }}
          >
            <span className={`size-1.5 rounded-full ${DOT[tones[place] ?? "none"]}`} />
            {/* Name and verdict are one run of text: the flex gap is only after the dot. */}
            <span>
              {labels[place] ?? place}
              {props.verdicts?.[place] === undefined ? null : (
                <span className="max-sm:hidden"> · {props.verdicts[place]}</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
