import { useEffect, useRef } from "react";
import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Shape,
  Vector2,
  WebGLRenderer,
} from "three";
import type { HousePlace, HousePlan, HouseTone } from "./HouseView";

/**
 * The house as a cut-open model: every room is a box seen from inside (its front face is
 * not drawn), tinted by the verdict. Loaded only after the comparison is complete, never
 * with reduced motion or without WebGL. Decoration: the buttons beside it are the interface,
 * so a pointer on a room only does what its button does.
 */
type Props = {
  plan: HousePlan;
  places: readonly HousePlace[];
  selected: string | null;
  /** A room where something is happening right now (the simulated year). */
  pulse: string | null;
  onSelect: (id: string) => void;
};

const DEPTH = 5;
const CAFE_DEPTH = 3.5;

type Room = {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  edges: LineSegments<BufferGeometry, LineBasicMaterial>;
};

function token(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

/** Verdict colours mixed into the page colour, so the rooms read as tinted walls, not blocks. */
function palette(): Record<HouseTone | "ink", Color> {
  const paper = new Color(token("--color-paper", "#f6f5f1"));
  const tint = (name: string, fallback: string) => new Color(token(name, fallback)).lerp(paper, 0.22);
  return {
    good: tint("--color-good", "#17694a"),
    wait: tint("--color-wait", "#8a6a12"),
    bad: tint("--color-bad", "#a5321f"),
    none: tint("--color-line", "#d9d6cc"),
    ink: new Color(token("--color-ink", "#17201c")),
  };
}

function geometryFor(
  id: string,
  plan: HousePlan,
): { geometry: BufferGeometry; x: number; y: number; z: number } | null {
  const box = plan.rooms[id];
  if (box === undefined) {
    return null;
  }
  const cx = plan.width / 2;
  const cy = plan.height / 2;
  if (id === "dach") {
    const roof = new Shape();
    roof.moveTo(0, 0);
    roof.lineTo(box.w / 2, box.h);
    roof.lineTo(box.w, 0);
    roof.closePath();
    return {
      geometry: new ExtrudeGeometry(roof, { depth: DEPTH, bevelEnabled: false }),
      x: box.x - cx,
      y: cy - box.y - box.h,
      z: -DEPTH / 2,
    };
  }
  const depth = id === "cafe" ? CAFE_DEPTH : DEPTH;
  return {
    geometry: new BoxGeometry(box.w, box.h, depth),
    x: box.x + box.w / 2 - cx,
    y: cy - box.y - box.h / 2,
    z: id === "cafe" ? -DEPTH / 2 + depth / 2 : 0,
  };
}

export default function HouseScene({ plan, places, selected, pulse, onSelect }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const rooms = useRef(new Map<string, Room>());
  const state = useRef({ selected, pulse, onSelect, tones: new Map<string, HouseTone>() });
  state.current.selected = selected;
  state.current.pulse = pulse;
  state.current.onSelect = onSelect;

  // Build the scene once per floor plan; colours and highlights are updated in place.
  useEffect(() => {
    const element = host.current;
    if (element === null) {
      return;
    }
    const colors = palette();
    const renderer = new WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    element.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");
    renderer.domElement.style.display = "block";

    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 1.6));
    const sun = new DirectionalLight(0xffffff, 0.9);
    sun.position.set(6, 10, 8);
    scene.add(sun);
    const house = new Group();
    scene.add(house);

    const reach = Math.max(plan.width, plan.height * 1.6);
    const camera = new PerspectiveCamera(40, 1.6, 0.1, reach * 10);
    camera.position.set(reach * 0.12, reach * 0.22, reach * 1.0);
    camera.lookAt(0, 0, 0);

    for (const id of Object.keys(plan.rooms)) {
      const made = geometryFor(id, plan);
      if (made === null) {
        continue;
      }
      const mesh = new Mesh(
        made.geometry,
        new MeshStandardMaterial({
          color: colors.none,
          emissive: colors.none,
          emissiveIntensity: 0,
          side: BackSide,
          roughness: 0.9,
        }),
      );
      const edges = new LineSegments(
        new EdgesGeometry(made.geometry),
        new LineBasicMaterial({ color: colors.ink, transparent: true, opacity: 0.35 }),
      );
      mesh.position.set(made.x, made.y, made.z);
      edges.position.copy(mesh.position);
      mesh.userData.id = id;
      house.add(mesh, edges);
      rooms.current.set(id, { mesh, edges });
    }

    const resize = () => {
      const { clientWidth, clientHeight } = element;
      renderer.setSize(clientWidth, clientHeight, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = clientWidth / Math.max(1, clientHeight);
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);

    const ray = new Raycaster();
    const pointer = new Vector2();
    const hit = (event: PointerEvent): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      const found = ray.intersectObjects(
        [...rooms.current.values()].map((r) => r.mesh),
        false,
      )[0];
      return typeof found?.object.userData.id === "string" ? found.object.userData.id : null;
    };
    const click = (event: PointerEvent) => {
      const id = hit(event);
      if (id !== null) {
        state.current.onSelect(id);
      }
    };
    const hover = (event: PointerEvent) => {
      renderer.domElement.style.cursor = hit(event) === null ? "" : "pointer";
    };
    renderer.domElement.addEventListener("pointerup", click);
    renderer.domElement.addEventListener("pointermove", hover);

    const glow = new Map<string, number>();
    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      house.rotation.y = -0.35 + Math.sin(now / 4000) * 0.12;
      for (const [id, room] of rooms.current) {
        const tone = state.current.tones.get(id) ?? "none";
        room.mesh.material.color.copy(colors[tone]);
        room.mesh.material.emissive.copy(colors[tone]);
        const target = state.current.pulse === id ? 0.9 : state.current.selected === id ? 0.35 : 0;
        const current = glow.get(id) ?? 0;
        const next = current + (target - current) * Math.min(1, delta * 6);
        glow.set(id, next);
        room.mesh.material.emissiveIntensity = next;
        room.edges.material.opacity = state.current.selected === id ? 0.9 : 0.35;
      }
      renderer.render(scene, camera);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerup", click);
      renderer.domElement.removeEventListener("pointermove", hover);
      for (const room of rooms.current.values()) {
        room.mesh.geometry.dispose();
        room.mesh.material.dispose();
        room.edges.geometry.dispose();
        room.edges.material.dispose();
      }
      rooms.current.clear();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [plan]);

  state.current.tones = new Map(places.map((p) => [p.id, p.tone]));

  return (
    <div
      ref={host}
      className="size-full"
      data-testid="house-scene"
      data-tones={places.map((p) => `${p.id}:${p.tone}`).join(" ")}
    />
  );
}
