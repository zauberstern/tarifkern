/**
 * A room's own lamp, computed in the shader of that room's materials only. Real point
 * lights would shine through floors and walls (no shadows from them), lighting rooms that
 * are not insured; a per-room term cannot leak, and costs less than a light.
 */
import { Color, type Material, Vector3 } from "three";
import { look, type RoomTone } from "./looks";

/** Scales the looks to this scene: a lamp lights its room warm without blowing out the walls. */
const LAMP = 0.26;
/** Even fill per unit of look light: the whole room glows, not only the spot under the lamp. */
const FILL = 0.025;
/**
 * How a room's light follows the level: squared. AgX tone mapping is close to logarithmic, so
 * light linear in the level keeps a half-paid room looking nearly full; squared, level 0.5
 * lands about mid-way between dark and full on screen (measured on the back walls).
 */
const LIGHT_CURVE = 2;

export type RoomLightParams = {
  /** The room lamp's strength (uRoomPower). */
  lamp: number;
  /** Window and lamp-shade glow (emissive intensity). */
  glow: number;
  /** Share of the dusk outside that reaches in (uRoomShade). */
  shade: number;
  /** Even fill light (uRoomFill). */
  fill: number;
};

/**
 * A room's light for its verdict: the tone picks colour and hazard, `level` (0..1, how far
 * the tariff pays) scales the lamp, the window glow, the fill and the dusk let in, all on
 * the same curve (LIGHT_CURVE). Level 0 is a dark room.
 */
export function roomLightParams(tone: RoomTone, level: number): RoomLightParams {
  const l = look(tone);
  const k = Math.min(Math.max(level, 0), 1);
  const darkFill = l.hazardVisible ? 0.035 : 0.02;
  // A dark room stays dark under the dusk; a lit one shows it all.
  const darkShade = l.hazardVisible ? 0.16 : 0.3;
  if (l.light === 0) {
    return { lamp: 0, glow: 0, shade: darkShade, fill: darkFill };
  }
  const litShade = l.light > 3 ? 0.75 : 0.5;
  const light = k ** LIGHT_CURVE;
  return {
    lamp: l.light * LAMP * light,
    glow: l.window * light,
    shade: darkShade + (litShade - darkShade) * light,
    fill: darkFill + (l.light * FILL - darkFill) * light,
  };
}

export type RoomUniforms = {
  uRoomPos: { value: Vector3 };
  uRoomColor: { value: Color };
  /** Lamp strength: 0 off. */
  uRoomPower: { value: number };
  /** Even fill light, so a lit room glows and a dark one is not pitch black. */
  uRoomFill: { value: number };
  /** Share of the outside light (sky, dusk) that reaches the room: low keeps it dark. */
  uRoomShade: { value: number };
};

export function roomUniforms(light: readonly [number, number, number]): RoomUniforms {
  return {
    uRoomPos: { value: new Vector3(...light) },
    uRoomColor: { value: new Color("#8fa6c8") },
    uRoomPower: { value: 0 },
    uRoomFill: { value: 0 },
    uRoomShade: { value: 1 },
  };
}

const VERTEX_HEAD = "varying vec3 vRoomWorld;\n";
const VERTEX_BODY = "#include <project_vertex>\nvRoomWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;";
const FRAGMENT_HEAD =
  "uniform vec3 uRoomPos;\nuniform vec3 uRoomColor;\nuniform float uRoomPower;\nuniform float uRoomFill;\nuniform float uRoomShade;\nvarying vec3 vRoomWorld;\n";
const FRAGMENT_BODY = `#include <lights_fragment_end>
{
  reflectedLight.directDiffuse *= uRoomShade;
  reflectedLight.indirectDiffuse *= uRoomShade;
  reflectedLight.directSpecular *= uRoomShade;
  reflectedLight.indirectSpecular *= uRoomShade;
  vec3 toLamp = uRoomPos - vRoomWorld;
  float d = length(toLamp);
  vec3 worldNormal = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float facing = max(dot(worldNormal, toLamp / max(d, 1e-4)), 0.0) * 0.8 + 0.2;
  float lamp = uRoomPower * facing / (1.0 + 0.12 * d * d);
  reflectedLight.directDiffuse += diffuseColor.rgb * uRoomColor * (lamp + uRoomFill);
}`;

/** Makes `material` (a room's own clone) respond to that room's lamp. */
export function litByRoom<T extends Material>(material: T, uniforms: RoomUniforms): T {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace("#include <project_vertex>", VERTEX_BODY);
    shader.fragmentShader =
      FRAGMENT_HEAD + shader.fragmentShader.replace("#include <lights_fragment_end>", FRAGMENT_BODY);
  };
  material.customProgramCacheKey = () => "tarifkern-room-light";
  return material;
}
