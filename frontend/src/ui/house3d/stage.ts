/**
 * The stage: renderer, camera, effects and a frame loop that only runs when asked.
 * Nothing is drawn while nothing moves; `animate(until)` keeps frames coming for a
 * transition and measures them, and slow frames lower the quality tier once and for good.
 */
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  BackSide,
  Color,
  Fog,
  HalfFloatType,
  type Material,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { VIEW } from "./fit";
import { nextQuality, QUALITY, type Quality, rendererName, startQuality } from "./quality";

/**
 * Blue hour over Frankfurt, top to bottom: `at` 0 is the sky overhead (from SKY_TOP up), 1 the
 * horizon. Deep blue above, through violet and pink, to the warm afterglow just over the skyline.
 */
export const EVENING_SKY: readonly { at: number; color: string }[] = [
  { at: 0, color: "#101a36" },
  { at: 0.45, color: "#22355f" },
  { at: 0.7, color: "#4d4c7a" },
  { at: 0.86, color: "#9a6a80" },
  { at: 1, color: "#d88a62" },
];
/**
 * Height of the sky's gradient, as the angle above the horizon (radians) where it reaches the
 * overhead blue. At rest the frame sees from the horizon to about 0.16 up; the afterglow keeps
 * to the lowest few degrees, behind the low city and the towers' feet.
 */
const SKY_TOP = 0.2;
/** The sky dome: well inside the far plane, round the camera, so its edge never shows. */
const SKY_RADIUS = 2700;
/**
 * The evening haze over the far world: the dusk's violet, from past the street (nothing near is
 * touched) to a quarter-veil on the towers 2.5 km off, so the skyline sits back behind the house.
 */
const EVENING_FOG = { color: "#3c4168", near: 400, far: 9000 } as const;
/**
 * Below the horizon the dome shows the dusk's ground, the haze's own violet: the street covers
 * every ray down there, so this is only seen when the street could not load, and then the house
 * stands on dark ground at dusk instead of in a void of afterglow.
 */
export const DUSK_GROUND = EVENING_FOG.color;

const SKY_VERTEX = `varying vec3 vSkyDir;
void main() {
  vSkyDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAGMENT = `uniform vec3 uSkyColor[${EVENING_SKY.length}];
uniform float uSkyAt[${EVENING_SKY.length}];
uniform float uSkyTop;
uniform vec3 uSkyGround;
varying vec3 vSkyDir;
void main() {
  float elevation = asin(clamp(normalize(vSkyDir).y, -1.0, 1.0));
  float at = 1.0 - clamp(elevation / uSkyTop, 0.0, 1.0);
  vec3 color = uSkyColor[0];
  for (int i = 1; i < ${EVENING_SKY.length}; i++) {
    float k = clamp((at - uSkyAt[i - 1]) / max(uSkyAt[i] - uSkyAt[i - 1], 1e-4), 0.0, 1.0);
    color = at >= uSkyAt[i - 1] ? mix(uSkyColor[i - 1], uSkyColor[i], smoothstep(0.0, 1.0, k)) : color;
  }
  // Below the horizon, over the lowest couple of degrees, the dusk's ground; above it, untouched.
  color = mix(color, uSkyGround, smoothstep(0.0, 0.03, -elevation));
  // A whisper of noise so the long gradient does not band in 8 bits.
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(color + (n - 0.5) / 255.0, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The blue-hour sky: a dome that travels with the camera, its colour set by the angle above the horizon. */
export function eveningSky(): Mesh {
  const material = new ShaderMaterial({
    uniforms: {
      uSkyColor: { value: EVENING_SKY.map((s) => new Color(s.color)) },
      uSkyAt: { value: EVENING_SKY.map((s) => s.at) },
      uSkyTop: { value: SKY_TOP },
      uSkyGround: { value: new Color(DUSK_GROUND) },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  material.name = "evening-sky";
  const dome = new Mesh(new SphereGeometry(SKY_RADIUS, 32, 24), material);
  dome.name = "evening-sky";
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  dome.raycast = () => undefined;
  dome.onBeforeRender = (_renderer, _scene, camera) => {
    dome.position.copy(camera.position);
    dome.updateMatrixWorld();
  };
  return dome;
}

export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(VIEW.fovDeg, 1, VIEW.near, VIEW.far);
  frames = 0;
  quality: Quality;

  private readonly renderer: WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly ao: GTAOPass;
  private readonly bloom: UnrealBloomPass;
  private readonly listeners = new Set<(now: number) => void>();
  private readonly qualityListeners = new Set<(q: Quality) => void>();
  private raf = 0;
  private until = 0;
  private last = 0;
  private visible = true;
  private dirty = false;
  private frameTimes: number[] = [];
  private width = 1;
  private height = 1;

  /** `adapt`: start low on a software renderer; off when the caller fixes the tier. */
  constructor(canvas: HTMLCanvasElement, quality: Quality, adapt = true) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    // Drawn by the CPU, the full pipeline would freeze the page: start at the bottom.
    this.quality =
      adapt && startQuality(rendererName(this.renderer.getContext() as WebGL2RenderingContext)) === "low"
        ? "low"
        : quality;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = AgXToneMapping ?? ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.add(eveningSky());
    this.scene.fog = new Fog(new Color(EVENING_FOG.color), EVENING_FOG.near, EVENING_FOG.far);

    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: QUALITY[quality].samples });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
    this.ao.blendIntensity = 0.8;
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.28, 0.5, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.apply();
  }

  /** Image-based light from the sky file; the sky itself is never shown. */
  async light(skyUrl: string, intensity: number): Promise<void> {
    const hdr = await new HDRLoader().loadAsync(skyUrl);
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(hdr).texture;
    this.scene.environmentIntensity = intensity;
    hdr.dispose();
    pmrem.dispose();
    this.requestFrame();
  }

  onFrame(cb: (now: number) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  onQuality(cb: (q: Quality) => void): void {
    this.qualityListeners.add(cb);
  }

  onContextLost(cb: () => void): void {
    this.renderer.domElement.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      cb();
    });
  }

  /** One frame on the next animation frame; several requests make one frame. */
  requestFrame(): void {
    if (!this.visible) {
      this.dirty = true;
      return;
    }
    if (this.raf === 0) {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  /** Keep drawing until `until` (a performance.now() time). */
  animate(until: number): void {
    this.until = Math.max(this.until, until);
    this.requestFrame();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!visible && this.raf !== 0) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.dirty = true;
      this.last = 0;
    } else if (visible && this.dirty) {
      this.dirty = false;
      this.requestFrame();
    }
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.sizeBuffers();
    this.requestFrame();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.listeners.clear();
    this.scene.traverse((object) => {
      const mesh = object as Mesh;
      mesh.geometry?.dispose();
      const materials = ([] as Material[]).concat(mesh.material ?? []);
      for (const m of materials) {
        m.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.composer.dispose();
    this.ao.dispose();
    this.bloom.dispose();
    this.renderer.dispose();
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    for (const cb of this.listeners) {
      cb(now);
    }
    if (QUALITY[this.quality].samples === 0 && !QUALITY[this.quality].ao && !QUALITY[this.quality].bloom) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
    this.frames += 1;
    if (now < this.until) {
      if (this.last > 0) {
        this.frameTimes.push(now - this.last);
        this.frameTimes = this.frameTimes.slice(-8);
        this.degradeIfSlow();
      }
      this.last = now;
      this.requestFrame();
    } else {
      this.last = 0;
    }
  };

  private degradeIfSlow(): void {
    const next = nextQuality(this.quality, this.frameTimes);
    if (next !== this.quality) {
      this.quality = next;
      this.frameTimes = [];
      this.apply();
      for (const cb of this.qualityListeners) {
        cb(next);
      }
    }
  }

  private apply(): void {
    const q = QUALITY[this.quality];
    if (this.renderer.shadowMap.enabled !== q.shadows) {
      this.renderer.shadowMap.enabled = q.shadows;
      this.scene.traverse((object) => {
        for (const m of ([] as Material[]).concat((object as Mesh).material ?? [])) {
          m.needsUpdate = true;
        }
      });
    }
    this.ao.enabled = q.ao;
    this.bloom.enabled = q.bloom;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples !== q.samples) {
        target.samples = q.samples;
        target.dispose();
      }
    }
    this.sizeBuffers();
  }

  private sizeBuffers(): void {
    const ratio = Math.min(globalThis.devicePixelRatio || 1, QUALITY[this.quality].pixelRatioCap);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(this.width, this.height);
  }
}
