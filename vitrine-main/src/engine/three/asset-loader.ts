import { withBaseUrl } from '@app/paths';
import { prefetchSceneModel } from '@app/scene-model-prefetch';
import type { DisposableBag } from '@engine/core/disposable';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DRACO_GLTF_CONFIG, DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import * as THREE from 'three/webgpu';
import { disposeObject3D } from './dispose';

export interface LoadedGLB {
  readonly scene: THREE.Group;
  readonly animations: readonly THREE.AnimationClip[];
  readonly gltf: GLTF;
  /** Quick lookup of every named Object3D inside the loaded scene graph. */
  readonly byName: ReadonlyMap<string, THREE.Object3D>;
  /** Convenience typed lookup for named scene nodes / animation pivots. */
  getNode: <T extends THREE.Object3D = THREE.Object3D>(name: string) => T | undefined;
}

export interface PBRTextureSetOptions {
  /** UV tiling repeat `[u, v]`. Defaults to `[1, 1]`. */
  repeat?: [number, number];
  /**
   * Whether to load `arm.webp` (AO=R, Roughness=G, Metalness=B).
   * - `true`: strictly loads `arm.webp` (rejects on error)
   * - `false`: skips `arm.webp`
   * - `undefined` (default): attempts to load `arm.webp` and falls back to `undefined` if absent
   */
  hasArm?: boolean;
  /** Texture anisotropy (default `8`). */
  anisotropy?: number;
  /** Horizontal wrap mode (default `THREE.RepeatWrapping`). */
  wrapS?: THREE.Wrapping;
  /** Vertical wrap mode (default `THREE.RepeatWrapping`). */
  wrapT?: THREE.Wrapping;
  /**
   * Vertical image flip (`true` for standard Three.js UVs, `false` for glTF/Blender UV sets).
   * Defaults to `true`.
   */
  flipY?: boolean;
}

export interface PBRTextureSet {
  readonly map: THREE.Texture;
  readonly normalMap: THREE.Texture;
  readonly armMap?: THREE.Texture;
  /** Binds `map`, `normalMap`, and packed ARM channels (AO=R, Roughness=G, Metalness=B) to a PBR material. */
  applyTo: (
    material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
    overrides?: {
      normalScale?: number | [number, number];
      aoMapIntensity?: number;
      roughness?: number;
      metalness?: number;
    },
  ) => void;
}

let sharedDracoLoader: DRACOLoader | null = null;

/**
 * Returns a persistent module-level `DRACOLoader` worker pool so Draco WASM and decoder
 * workers are initialized once per browser session rather than torn down & re-spawned on
 * every scene mount.
 */
function getSharedDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    const loader = new DRACOLoader();
    // Prefer Three.js's bundled Vite-hashed glTF Draco WASM decoder (~192 kB vs ~285 kB full
    // decoder) when WebAssembly is available; otherwise retain the loader's bundled JS fallback.
    if (typeof WebAssembly === 'object') {
      loader.setDecoderPath(DRACO_GLTF_CONFIG);
    }
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    loader.setWorkerLimit(Math.max(2, Math.min(4, Math.floor(cores / 2))));
    sharedDracoLoader = loader;
  }
  return sharedDracoLoader;
}

/**
 * Warms the shared Draco WASM decoder + worker pool ahead of scene entry (idempotent).
 */
export function preloadDracoDecoder(): void {
  if (typeof window === 'undefined') return;
  getSharedDracoLoader().preload();
}

/**
 * Low-priority background prefetch for a scene's primary GLB + Draco decoder into the
 * browser HTTP cache (called on gallery card hover/focus for near-instant scene entry).
 */
export function prefetchSceneAssets(sceneId: string): void {
  if (typeof window === 'undefined' || !sceneId) return;
  preloadDracoDecoder();
  prefetchSceneModel(sceneId);
}

/**
 * Yields one animation frame to the browser so loading progress bars, CSS transitions,
 * and input remain fluid between heavy scene assembly steps.
 */
export function yieldToMain(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Asynchronously precompiles WGSL/GLSL render pipelines via `renderer.compileAsync()`
 * before clearing the loading overlay, preventing the multi-second main-thread freeze
 * that otherwise occurs on the first `render()` call.
 *
 * Never invoke concurrently on the same `WebGPURenderer` instance (`compileAsync`
 * mutates single-slot internal precompilation state). Pass `renderTarget` when
 * precompiling an offscreen/portal scene so cached pipelines match its HDR format
 * and sample count.
 */
export async function precompileSceneAsync(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  disposables?: DisposableBag,
  renderTarget?: THREE.RenderTarget | null,
): Promise<void> {
  if (disposables?.isDisposed) return;
  await yieldToMain();
  if (disposables?.isDisposed) return;
  const previousTarget = renderTarget !== undefined ? renderer.getRenderTarget() : undefined;
  try {
    if (renderTarget !== undefined) {
      renderer.setRenderTarget(renderTarget);
    }
    await renderer.compileAsync(scene, camera);
  } catch (error) {
    // Graceful fallback: first live render will still compile any remaining pipelines.
    console.warn('[assetLoader] compileAsync fallback:', error);
  } finally {
    if (renderTarget !== undefined) {
      renderer.setRenderTarget(previousTarget ?? null);
    }
  }
}

/**
 * Loads a Draco- and/or Meshopt-compressed `.glb` model 100% offline (bundled Vite-hashed
 * Draco WASM decoder + `MeshoptDecoder`) and automatically registers all geometries,
 * materials, and textures in `disposables`.
 */
export async function loadCompressedGLB(
  url: string,
  disposables: DisposableBag,
  onProgress?: (ratio: number) => void,
): Promise<LoadedGLB> {
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');
  loader.setDRACOLoader(getSharedDracoLoader());
  loader.setMeshoptDecoder(MeshoptDecoder);

  const gltf = await new Promise<GLTF>((resolve, reject) => {
    loader.load(
      withBaseUrl(url),
      (result) => resolve(result),
      (event) => {
        if (onProgress && event.lengthComputable && event.total > 0) {
          onProgress(Math.min(1, Math.max(0, event.loaded / event.total)));
        }
      },
      (error) => reject(error),
    );
  });

  if (disposables.isDisposed) {
    disposeObject3D(gltf.scene);
  } else {
    disposables.add(() => {
      disposeObject3D(gltf.scene);
    });
  }

  const byName = new Map<string, THREE.Object3D>();
  gltf.scene.traverse((obj) => {
    if (obj.name) {
      byName.set(obj.name, obj);
    }
  });

  onProgress?.(1);

  return {
    scene: gltf.scene,
    animations: gltf.animations,
    gltf,
    byName,
    getNode: <T extends THREE.Object3D = THREE.Object3D>(name: string) =>
      byName.get(name) as T | undefined,
  };
}

function configureTexture(
  texture: THREE.Texture,
  colorSpace: THREE.ColorSpace,
  options: Required<
    Pick<PBRTextureSetOptions, 'repeat' | 'anisotropy' | 'wrapS' | 'wrapT' | 'flipY'>
  >,
  bakedFlipY: boolean,
): THREE.Texture {
  texture.colorSpace = colorSpace;
  texture.wrapS = options.wrapS;
  texture.wrapT = options.wrapT;
  texture.repeat.set(options.repeat[0], options.repeat[1]);
  texture.anisotropy = options.anisotropy;
  texture.flipY = bakedFlipY ? false : options.flipY;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface DecodedTextureResult {
  readonly texture: THREE.Texture;
  readonly bakedFlipY: boolean;
  readonly bitmap?: ImageBitmap;
}

const sharedFallbackTextureLoader = new THREE.TextureLoader();
sharedFallbackTextureLoader.setCrossOrigin('anonymous');

async function loadTextureOffThread(url: string, flipY: boolean): Promise<DecodedTextureResult> {
  if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
    try {
      const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} loading texture ${url}`);
      }
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: flipY ? 'flipY' : 'from-image',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      return {
        texture: new THREE.Texture(bitmap),
        bakedFlipY: true,
        bitmap,
      };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('HTTP ')) {
        throw error;
      }
      // Fall through to HTMLImageElement loader if createImageBitmap options are unsupported.
    }
  }

  const texture = await new Promise<THREE.Texture>((resolve, reject) => {
    sharedFallbackTextureLoader.load(
      url,
      (tex) => resolve(tex),
      undefined,
      (err) => reject(err),
    );
  });
  return { texture, bakedFlipY: false };
}

/**
 * Loads a WebP PBR texture set (`color.webp`, `normal.webp`, and optional `arm.webp`
 * where R=AO, G=Roughness, B=Metalness) using off-thread `createImageBitmap` decoding
 * with mipmaps, RepeatWrapping, and anisotropy=8.
 * Every loaded texture and ImageBitmap is automatically tracked in `disposables`.
 */
export async function loadPBRTextureSet(
  basePath: string,
  disposables: DisposableBag,
  options?: PBRTextureSetOptions,
): Promise<PBRTextureSet> {
  const cleanBase = withBaseUrl(basePath).replace(/\/+$/, '');
  const resolved = {
    repeat: options?.repeat ?? ([1, 1] as [number, number]),
    anisotropy: options?.anisotropy ?? 8,
    wrapS: options?.wrapS ?? THREE.RepeatWrapping,
    wrapT: options?.wrapT ?? THREE.RepeatWrapping,
    flipY: options?.flipY ?? true,
  };

  const colorPromise = loadTextureOffThread(`${cleanBase}/color.webp`, resolved.flipY);
  const normalPromise = loadTextureOffThread(`${cleanBase}/normal.webp`, resolved.flipY);

  let armPromise: Promise<DecodedTextureResult | undefined>;
  if (options?.hasArm === false) {
    armPromise = Promise.resolve(undefined);
  } else if (options?.hasArm === true) {
    armPromise = loadTextureOffThread(`${cleanBase}/arm.webp`, resolved.flipY);
  } else {
    armPromise = loadTextureOffThread(`${cleanBase}/arm.webp`, resolved.flipY).catch(
      () => undefined,
    );
  }

  const [rawColor, rawNormal, rawArm] = await Promise.all([
    colorPromise,
    normalPromise,
    armPromise,
  ]);

  const map = configureTexture(
    rawColor.texture,
    THREE.SRGBColorSpace,
    resolved,
    rawColor.bakedFlipY,
  );
  const normalMap = configureTexture(
    rawNormal.texture,
    THREE.NoColorSpace,
    resolved,
    rawNormal.bakedFlipY,
  );
  const armMap = rawArm
    ? configureTexture(rawArm.texture, THREE.NoColorSpace, resolved, rawArm.bakedFlipY)
    : undefined;

  const closeBitmaps = () => {
    rawColor.bitmap?.close();
    rawNormal.bitmap?.close();
    rawArm?.bitmap?.close();
  };

  if (disposables.isDisposed) {
    map.dispose();
    normalMap.dispose();
    armMap?.dispose();
    closeBitmaps();
  } else {
    disposables.add(() => {
      map.dispose();
      normalMap.dispose();
      armMap?.dispose();
      closeBitmaps();
    });
  }

  return {
    map,
    normalMap,
    armMap,
    applyTo(material, overrides) {
      material.map = map;
      material.normalMap = normalMap;
      if (armMap) {
        material.aoMap = armMap;
        material.roughnessMap = armMap;
        material.metalnessMap = armMap;
      }
      if (overrides?.normalScale !== undefined) {
        if (Array.isArray(overrides.normalScale)) {
          material.normalScale.set(overrides.normalScale[0], overrides.normalScale[1]);
        } else {
          material.normalScale.set(overrides.normalScale, overrides.normalScale);
        }
      }
      if (overrides?.aoMapIntensity !== undefined) {
        material.aoMapIntensity = overrides.aoMapIntensity;
      }
      if (overrides?.roughness !== undefined) {
        material.roughness = overrides.roughness;
      }
      if (overrides?.metalness !== undefined) {
        material.metalness = overrides.metalness;
      }
      material.needsUpdate = true;
    },
  };
}

/**
 * Loads an equirectangular `.hdr` environment via `HDRLoader` and prefilters it into a
 * PMREM cube environment texture cleanly tracked in `disposables`.
 */
export async function loadHDRI(
  url: string,
  renderer: THREE.WebGPURenderer,
  disposables: DisposableBag,
): Promise<THREE.Texture> {
  const loader = new HDRLoader();
  const hdrTex = await new Promise<THREE.DataTexture>((resolve, reject) => {
    loader.load(
      withBaseUrl(url),
      (tex) => resolve(tex),
      undefined,
      (err) => reject(err),
    );
  });

  if (disposables.isDisposed) {
    hdrTex.dispose();
    return hdrTex;
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const envTarget = pmrem.fromEquirectangular(hdrTex);
    hdrTex.dispose();
    disposables.track(envTarget);
    return envTarget.texture;
  } finally {
    pmrem.dispose();
  }
}
