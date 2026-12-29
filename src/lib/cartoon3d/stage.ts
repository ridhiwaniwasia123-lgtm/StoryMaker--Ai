import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CartoonCameraMode, CartoonProject } from "../../types/cartoon";
import { CartoonTimelineSegment } from "../cartoonEngine";
import { buildCartoonEnvironment, BuiltEnvironment } from "./environments";
import { buildFruitCharacterRig, FruitRig } from "./fruitCharacters";
import { createSoftShadowTexture } from "./textures";
import { animateCastRigs, drawCartoonCinemaOverlay, updateCinematicCamera } from "./director";
import { FilmGradeShader } from "./filmMaterials";

export interface Cartoon3DFrameParams {
  project: CartoonProject;
  segment: CartoonTimelineSegment;
  prevSegment: CartoonTimelineSegment | null;
  localElapsed: number;
  timeSec: number;
  cameraMode: CartoonCameraMode;
  showSubtitles: boolean;
}

export function detectSoftwareWebGl(): boolean {
  if (typeof document === "undefined") return true;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class Cartoon3DStage {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;
  public readonly glCanvas: HTMLCanvasElement;
  public readonly hasPostProcessing: boolean;
  public readonly msaaSamples: number;
  public readonly maxAnisotropy: number;

  private env: BuiltEnvironment;
  private envMapRT: THREE.WebGLRenderTarget;
  private composerRT: THREE.WebGLRenderTarget | null = null;
  private rigs: FruitRig[];
  private shadowTex: THREE.CanvasTexture;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private disposed = false;

  constructor(
    project: CartoonProject,
    width: number,
    height: number,
    options?: { preserveDrawingBuffer?: boolean; disablePostProcessing?: boolean }
  ) {
    this.isSoftwareGl = detectSoftwareWebGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: "high-performance",
      alpha: false,
      preserveDrawingBuffer: Boolean(options?.preserveDrawingBuffer),
      precision: "highp",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    // Always render at exact full backing resolution for exports; crisp DPR up to 2 for live preview
    this.renderer.setPixelRatio(
      options?.preserveDrawingBuffer ? 1 : this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.glCanvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 120);
    this.camera.position.set(0, 2.28, 7.65);

    // High-resolution studio IBL environment map for glossy eyes, clearcoat fruit peel, and metals
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envMapRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envMapRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.maxAnisotropy = Math.min(16, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
    this.env = buildCartoonEnvironment(this.scene, project.styleId, this.maxAnisotropy, this.isSoftwareGl);

    this.shadowTex = createSoftShadowTexture();
    const cast = project.cast.slice(0, 4);
    this.rigs = cast.map((fruitId) => {
      const rig = buildFruitCharacterRig(fruitId, this.maxAnisotropy, this.shadowTex);
      this.scene.add(rig.root);
      return rig;
    });

    // Crisp Full HD GPU post-processing pipeline with TRUE 4× MSAA hardware anti-aliasing!
    // Unmasked BokehPass blur was removed because it smeared characters and important edges;
    // every frame stays tack-sharp with subtle luminance sharpening + controlled practical bloom.
    let activeSamples = 0;
    if (!this.isSoftwareGl && !options?.disablePostProcessing) {
      try {
        const gl = this.renderer.getContext() as WebGL2RenderingContext;
        const maxSamples = typeof gl?.MAX_SAMPLES === "number" ? Number(gl.getParameter(gl.MAX_SAMPLES)) || 0 : 0;
        activeSamples = maxSamples >= 4 ? 4 : maxSamples >= 2 ? 2 : 0;

        const renderTarget = new THREE.WebGLRenderTarget(width, height, {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          samples: activeSamples,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
        });
        this.composerRT = renderTarget;

        const composer = new EffectComposer(this.renderer, renderTarget);
        composer.setPixelRatio(1);
        composer.setSize(width, height);
        composer.addPass(new RenderPass(this.scene, this.camera));

        // Zero bloom on daytime sets to eliminate any milky halo or foggy glow;
        // retain only tight high-threshold accent bloom on party_disco fixtures.
        const isParty = project.styleId === "party_disco";
        let bloomPass: UnrealBloomPass | null = null;
        if (isParty) {
          bloomPass = new UnrealBloomPass(
            new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
            0.12,
            0.25,
            1.15
          );
          composer.addPass(bloomPass);
        }

        // Optical sharpening + crisp film split-tone grade (zero grain, zero haze)
        const gradePass = new ShaderPass(FilmGradeShader);
        gradePass.uniforms.uTexelSize.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
        gradePass.uniforms.uSharpen.value = 0.34;
        if (project.styleId === "party_disco") {
          gradePass.uniforms.uWarmHighlights.value.set(0xfce7f3);
          gradePass.uniforms.uCoolShadows.value.set(0xc7d2fe);
          gradePass.uniforms.uSaturation.value = 1.18;
        } else if (project.styleId === "tropical_beach") {
          gradePass.uniforms.uWarmHighlights.value.set(0xfff7e0);
          gradePass.uniforms.uCoolShadows.value.set(0xdbf4fc);
          gradePass.uniforms.uSaturation.value = 1.14;
        } else {
          gradePass.uniforms.uSaturation.value = 1.13;
        }
        composer.addPass(gradePass);

        // Final ACES Filmic tone mapping + sRGB output pass
        composer.addPass(new OutputPass());

        this.composer = composer;
        this.bloomPass = bloomPass;
        this.gradePass = gradePass;
      } catch {
        this.composer = null;
        this.composerRT?.dispose();
        this.composerRT = null;
        this.bloomPass = null;
        this.gradePass = null;
        activeSamples = 0;
      }
    }

    this.msaaSamples = activeSamples;
    this.hasPostProcessing = Boolean(this.composer);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  public resize(width: number, height: number) {
    if (this.disposed) return;
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    }
  }

  public renderFrame(params: Cartoon3DFrameParams) {
    if (this.disposed) return;
    const { segment, prevSegment, localElapsed, timeSec, cameraMode } = params;
    const isVertical = this.camera.aspect < 1;

    this.env.update(timeSec);
    const { speakerWorldPos } = animateCastRigs(
      this.rigs,
      segment,
      prevSegment,
      localElapsed,
      timeSec,
      params.project.styleId
    );
    updateCinematicCamera(
      this.camera,
      segment,
      prevSegment,
      speakerWorldPos,
      localElapsed,
      timeSec,
      cameraMode,
      isVertical
    );

    if (this.composer && this.gradePass) {
      this.gradePass.uniforms.uTime.value = timeSec;
      this.composer.render();
      return;
    }

    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Renders the razor-sharp 3D frame and composites crisp title cards / subtitles onto a 2D canvas
   * (used for both live preview and true 1080p Full HD 24fps video export).
   */
  public renderComposite(targetCtx: CanvasRenderingContext2D, width: number, height: number, params: Cartoon3DFrameParams) {
    if (this.disposed) return;
    this.renderFrame(params);
    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = "high";
    targetCtx.drawImage(this.glCanvas, 0, 0, width, height);
    drawCartoonCinemaOverlay(
      targetCtx,
      width,
      height,
      params.project,
      params.segment,
      params.showSubtitles,
      this.hasPostProcessing
    );
  }

  /**
   * Real geometric grounding check: measures each character rig's lowest world Y
   * coordinate to confirm designer shoes sit flush on the stage floor (y ≈ 0).
   */
  public inspectRigGrounding(): Array<{ id: string; minY: number; grounded: boolean }> {
    if (this.disposed) return [];
    const box = new THREE.Box3();
    return this.rigs.map((rig) => {
      rig.root.updateWorldMatrix(true, true);
      box.setFromObject(rig.root);
      const minY = Number.isFinite(box.min.y) ? Math.round(box.min.y * 1000) / 1000 : 0;
      return {
        id: rig.id,
        minY,
        grounded: Math.abs(minY) <= 0.06,
      };
    });
  }

  /**
   * Software-WebGL-safe frame pacing using a WebGL2 fence sync so CPU software
   * rasterization never starves the browser main thread.
   */
  public scheduleAfterDraw(cb: () => void, delayMs = 80): () => void {
    let cancelled = false;
    let timer = 0;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl?.fenceSync === "function") {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (cancelled) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
        if (status === gl.UNSIGNALED) {
          timer = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          timer = window.setTimeout(() => {
            if (!cancelled) cb();
          }, delayMs);
        }
      };
      timer = window.setTimeout(poll, 6);
    } else {
      timer = window.setTimeout(() => {
        if (!cancelled) cb();
      }, delayMs);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
    }
    if (this.composerRT) {
      this.composerRT.dispose();
      this.composerRT = null;
    }

    this.env.dispose();
    this.shadowTex.dispose();
    this.envMapRT.dispose();

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTex = new Set<THREE.Texture>();

    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry);
        mesh.geometry.dispose();
      }
      const mats = mesh.material
        ? Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]
        : [];
      for (const m of mats) {
        if (disposedMats.has(m)) continue;
        disposedMats.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const k of ["map", "bumpMap", "roughnessMap", "normalMap", "emissiveMap", "metalnessMap"]) {
          const val = rec[k];
          if (val && typeof (val as THREE.Texture).dispose === "function" && !disposedTex.has(val as THREE.Texture)) {
            disposedTex.add(val as THREE.Texture);
            (val as THREE.Texture).dispose();
          }
        }
        m.dispose();
      }
    });

    this.renderer.dispose();
    try {
      this.renderer.forceContextLoss();
    } catch {
      // ignore
    }
  }
}
