import type { DisposableBag } from '@engine/core/disposable';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { loadCompressedGLB, loadPBRTextureSet } from '@engine/three/asset-loader';
import * as THREE from 'three/webgpu';
import {
  createCottageWindowTex,
  createFerrySignboardTex,
  createLanternPaperTex,
} from '../textures/lantern-and-signage';
import { createSnowMicroPBR } from '../textures/stone-and-snow';
import {
  createBambooCulmPBR,
  createPineBarkPBR,
  createStrawCloakPBR,
  createWovenBambooPBR,
} from '../textures/wood-and-foliage';
import type { LoadedSnowyRiverAssets } from '../types';

export function startSnowyRiverAssetStream(
  disposables: DisposableBag,
  viewportControls?: ViewportControlStore,
) {
  viewportControls?.setLoadingProgress(0.06);
  disposables.add(() => {
    viewportControls?.setLoadingProgress(null);
  });

  let glbProgress = 0;
  let texDone = 0;
  const updateProgress = () => {
    const ratio = Math.min(0.68, 0.06 + glbProgress * 0.34 + (texDone / 7) * 0.28);
    viewportControls?.setLoadingProgress(ratio);
  };

  const loadTexTracked = async (
    subPath: string,
    repeat: [number, number] = [1, 1],
    flipY = false,
    hasArm = true,
    clampEdge = false,
  ) => {
    const res = await loadPBRTextureSet(
      `/assets/three-snowy-river/textures/${subPath}`,
      disposables,
      {
        repeat,
        hasArm,
        flipY,
        wrapS: clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
        wrapT: clampEdge ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
      },
    );
    texDone += 1;
    updateProgress();
    return res;
  };

  return Promise.all([
    loadCompressedGLB('/assets/three-snowy-river/scene.glb', disposables, (r) => {
      glbProgress = r;
      updateProgress();
    }),
    loadTexTracked('granite', [1, 1], false, true, false),
    loadTexTracked('cedar', [1, 1], false, true, false),
    loadTexTracked('clay-tile', [1, 1], false, true, false),
    loadTexTracked('soil', [1, 1], false, true, false),
    loadTexTracked('riverbed', [1, 1], false, true, false),
    loadTexTracked('pine-bough', [1, 1], false, false, true),
    loadTexTracked('fern-frond', [1, 1], false, false, true),
  ]);
}

export function buildLoadedSnowyRiverAssets(
  streamResult: Awaited<ReturnType<typeof startSnowyRiverAssetStream>>,
  disposables: DisposableBag,
): LoadedSnowyRiverAssets {
  const [
    glbAsset,
    graniteWebP,
    cedarWebP,
    clayTileWebP,
    soilWebP,
    riverbedWebP,
    pineBoughWebP,
    fernFrondWebP,
  ] = streamResult;

  return {
    glbAsset,
    graniteWebP,
    cedarWebP,
    clayTileWebP,
    soilWebP,
    riverbedWebP,
    pineBoughWebP,
    fernFrondWebP,
    snowMicroPBR: createSnowMicroPBR(disposables),
    bambooWeavePBR: createWovenBambooPBR(disposables),
    strawPBR: createStrawCloakPBR(disposables),
    barkPBR: createPineBarkPBR(disposables),
    bambooCulmPBR: createBambooCulmPBR(disposables),
    lanternTex: createLanternPaperTex(disposables),
    cottageWindowTex: createCottageWindowTex(disposables),
    ferrySignTex: createFerrySignboardTex(disposables),
  };
}
