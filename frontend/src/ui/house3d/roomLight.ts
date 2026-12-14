/**
 * A room's own lamp, computed in the shader of that room's materials only. Real point
 * lights would shine through floors and walls (no shadows from them), lighting rooms that
 * are not insured; a per-room term cannot leak, and costs less than a light.
 */
import { Color, type Material, Vector3 } from "three";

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
