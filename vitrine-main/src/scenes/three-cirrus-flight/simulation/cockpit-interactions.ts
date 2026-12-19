import type { DisposableBag } from '@engine/core/disposable';
import { loadCompressedGLB } from '@engine/three/asset-loader';
import * as THREE from 'three/webgpu';
import { AIRCRAFT_NODES, ASSET_BASE } from '../config/constants';
import type { CameraMode, CirrusParams, G1000AvionicsHandle } from '../types';
import {
  configureAircraftMaterials,
  loadWebPTexture,
  type ConfiguredAircraftMaterials,
} from './aircraft-materials';

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export interface LoadedAircraftAssets {
  readonly aircraftGroup: THREE.Group;
  readonly aircraftRoot: THREE.Object3D;
  readonly materials: ConfiguredAircraftMaterials;
}

export function startAircraftAssetFetches(
  disposables: DisposableBag,
  onProgress: (ratio: number) => void,
) {
  const coreAssetsPromise = Promise.all([
    loadCompressedGLB(`${ASSET_BASE}/cirrus-sr22t.glb`, disposables, onProgress),
    loadWebPTexture(`${ASSET_BASE}/fuselage_color.webp`, THREE.SRGBColorSpace, disposables),
    loadWebPTexture(`${ASSET_BASE}/fuselage_normal.webp`, THREE.NoColorSpace, disposables),
    loadWebPTexture(`${ASSET_BASE}/fuselage_arm.webp`, THREE.NoColorSpace, disposables),
    loadWebPTexture(`${ASSET_BASE}/prop_blur.webp`, THREE.SRGBColorSpace, disposables),
  ]);

  const cockpitAssetsPromise = Promise.all([
    loadWebPTexture(`${ASSET_BASE}/cockpit_color.webp`, THREE.SRGBColorSpace, disposables),
    loadWebPTexture(`${ASSET_BASE}/cockpit_normal.webp`, THREE.NoColorSpace, disposables),
    loadWebPTexture(`${ASSET_BASE}/cockpit_arm.webp`, THREE.NoColorSpace, disposables),
  ]);

  return { coreAssetsPromise, cockpitAssetsPromise };
}

export async function finalizeAircraftAssembly(params: {
  coreAssets: Awaited<ReturnType<typeof startAircraftAssetFetches>['coreAssetsPromise']>;
  cockpitAssetsPromise: ReturnType<typeof startAircraftAssetFetches>['cockpitAssetsPromise'];
  cameraMode: CameraMode;
  avionics: G1000AvionicsHandle;
  disposables: DisposableBag;
}): Promise<LoadedAircraftAssets> {
  const { coreAssets, cockpitAssetsPromise, cameraMode, avionics, disposables } = params;
  const [aircraftGltf, fuselageColor, fuselageNormal, fuselageArm, propBlur] = coreAssets;

  let initialCockpitMaps: readonly [THREE.Texture, THREE.Texture, THREE.Texture] | null = null;
  if (cameraMode === 'cockpit') {
    initialCockpitMaps = await cockpitAssetsPromise;
    if (disposables.isDisposed) {
      throw new Error('Scene disposed during cockpit texture load');
    }
  }

  const materials = configureAircraftMaterials(aircraftGltf.scene, {
    fuselageColor,
    fuselageNormal,
    fuselageArm,
    cockpitColor: initialCockpitMaps?.[0] ?? null,
    cockpitNormal: initialCockpitMaps?.[1] ?? null,
    cockpitArm: initialCockpitMaps?.[2] ?? null,
    propBlur,
    pfdTexture: avionics.pfdTexture,
    mfdTexture: avionics.mfdTexture,
  });

  if (!initialCockpitMaps) {
    void cockpitAssetsPromise
      .then(([cockpitColor, cockpitNormal, cockpitArm]) => {
        if (disposables.isDisposed) return;
        for (const mat of materials.cockpitPbrMaterials) {
          mat.color.setHex(0xffffff);
          mat.map = cockpitColor;
          mat.normalMap = cockpitNormal;
          mat.normalScale.set(0.72, 0.72);
          mat.aoMap = cockpitArm;
          mat.aoMapIntensity = 0.62;
          mat.roughnessMap = cockpitArm;
          mat.metalnessMap = cockpitArm;
          mat.roughness = 1.0;
          mat.metalness = 1.0;
          mat.needsUpdate = true;
        }
      })
      .catch(() => {
        // Keep neutral charcoal fallback materials if background fetch fails
      });
  }

  const aircraftGroup = new THREE.Group();
  aircraftGroup.name = 'CirrusAircraftLayer';
  aircraftGroup.add(aircraftGltf.scene);

  return { aircraftGroup, aircraftRoot: aircraftGltf.scene, materials };
}

export function applyAircraftWetnessAndCanopyLook(
  materials: ConfiguredAircraftMaterials,
  cameraMode: CameraMode,
  rainWetness: number,
): void {
  const canopyOpacity = cameraMode === 'cockpit' ? 0.08 : 0.42;
  for (const mat of materials.canopyGlassMaterials) {
    if (Math.abs(mat.opacity - canopyOpacity) > 0.005) {
      mat.opacity = canopyOpacity;
    }
  }

  const fuselageRoughness = THREE.MathUtils.lerp(1.0, 0.72, rainWetness);
  for (const mat of materials.fuselagePaintMaterials) {
    if (Math.abs(mat.roughness - fuselageRoughness) > 0.01) {
      mat.roughness = fuselageRoughness;
    }
  }
}

export function registerCockpitInteractions(params: {
  disposables: DisposableBag;
  canvas: HTMLCanvasElement;
  camera: THREE.PerspectiveCamera;
  aircraftGroup: THREE.Group;
  sceneParams: CirrusParams;
  cycleWeather: () => void;
  cycleTimeOfDay: () => void;
  cycleRadio: () => void;
}): void {
  const {
    disposables,
    canvas,
    camera,
    aircraftGroup,
    sceneParams,
    cycleWeather,
    cycleTimeOfDay,
    cycleRadio,
  } = params;

  disposables.listen(window, 'keydown', (event: KeyboardEvent) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableEventTarget(event.target)) return;
    if (event.code === 'KeyM') {
      cycleWeather();
    } else if (event.code === 'KeyT') {
      cycleTimeOfDay();
    } else if (event.code === 'KeyB') {
      cycleRadio();
    }
  });

  const cockpitRaycaster = new THREE.Raycaster();
  const cockpitPointerNdc = new THREE.Vector2();
  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerDownButton = -1;

  disposables.listen(
    canvas,
    'pointerdown',
    (event: PointerEvent) => {
      pointerDownX = event.clientX;
      pointerDownY = event.clientY;
      pointerDownButton = event.button;
    },
    { passive: true },
  );

  disposables.listen(
    canvas,
    'pointerup',
    (event: PointerEvent) => {
      if (sceneParams.cameraMode !== 'cockpit' || pointerDownButton !== 0) return;
      const dragDist = Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY);
      if (dragDist >= 5) return;

      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      cockpitPointerNdc.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );

      cockpitRaycaster.setFromCamera(cockpitPointerNdc, camera);
      const hits = cockpitRaycaster.intersectObject(aircraftGroup, true);
      for (const hit of hits) {
        const obj = hit.object;
        const name = obj.name;
        if (
          name === AIRCRAFT_NODES.Canopy_Glass ||
          name === AIRCRAFT_NODES.Prop_BlurDisk ||
          name === AIRCRAFT_NODES.Prop_Hub
        ) {
          continue;
        }
        const parentName = obj.parent?.name ?? '';
        const combined = `${name} ${parentName}`;
        if (
          name === AIRCRAFT_NODES.MFD_Nav_Screen ||
          parentName === AIRCRAFT_NODES.MFD_Nav_Screen
        ) {
          cycleWeather();
          return;
        }
        if (
          name === AIRCRAFT_NODES.MFD_PFD_Screen ||
          parentName === AIRCRAFT_NODES.MFD_PFD_Screen
        ) {
          cycleTimeOfDay();
          return;
        }
        if (
          name === AIRCRAFT_NODES.Throttle_Lever ||
          parentName === AIRCRAFT_NODES.Throttle_Lever ||
          /throttle|pedestal|bolster|radio|com|gtc|audio/i.test(combined)
        ) {
          cycleRadio();
          return;
        }
        break;
      }
    },
    { passive: true },
  );
}
