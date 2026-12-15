/**
 * The stage: renderer, camera, effects and a frame loop that only runs when asked.
 * Nothing is drawn while nothing moves; `animate(until)` keeps frames coming for a
 * transition and measures them, and slow frames lower the quality tier once and for good.
 */
import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  CanvasTexture,
  HalfFloatType,
  type Material,
  type Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  type Texture,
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

/** Blue hour over Frankfurt: deep blue above, a warm band low on the horizon. */
function duskBackdrop(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (g !== null) {
    const sky = g.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, "#1d2a44");
    sky.addColorStop(0.55, "#3a4a6b");
    sky.addColorStop(0.8, "#8a7a8c");
    sky.addColorStop(0.92, "#d9a77f");
    sky.addColorStop(1, "#e7c39a");
    g.fillStyle = sky;
    g.fillRect(0, 0, 4, 256);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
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
    this.scene.background = duskBackdrop();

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
    this.scene.background instanceof CanvasTexture && this.scene.background.dispose();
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
