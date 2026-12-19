import type { DisposableBag } from '@engine/core/disposable';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { type LoadedGLB, loadCompressedGLB, loadPBRTextureSet } from '@engine/three/asset-loader';
import * as THREE from 'three/webgpu';
import { ASSET_BASE } from './config/constants';
import type { LoadedBattlefieldAssets } from './types';

/**
 * Unpacks Blender baked COLOR_0 (R = 32-ray AO, G = edge-wear curvature) into
 * `aAo`, `aWear`, and neutral grayscale `color` for both TSL and vertexColors PBR shaders.
 */
export function extractGlbGeometry(loaded: LoadedGLB, meshName: string): THREE.BufferGeometry {
  const obj = loaded.getNode<THREE.Mesh>(meshName);
  if (!obj?.geometry) {
    throw new Error(`[LeopardBattlefield] Missing mesh "${meshName}" in scene.glb`);
  }
  const geo = obj.geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const vCount = pos?.count ?? 0;
  const srcCol = geo.attributes.color as THREE.BufferAttribute | undefined;

  const aoArr = new Float32Array(vCount);
  const wearArr = new Float32Array(vCount);
  const grayCol = new Float32Array(vCount * 3);

  for (let i = 0; i < vCount; i++) {
    const ao = srcCol ? srcCol.getX(i) : 0.9;
    const wear = srcCol ? srcCol.getY(i) : 0.15;
    aoArr[i] = ao;
    wearArr[i] = wear;
    grayCol[i * 3] = ao;
    grayCol[i * 3 + 1] = ao;
    grayCol[i * 3 + 2] = ao;
  }

  geo.setAttribute('aAo', new THREE.BufferAttribute(aoArr, 1));
  geo.setAttribute('aWear', new THREE.BufferAttribute(wearArr, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(grayCol, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function loadBattlefieldAssets(
  disposables: DisposableBag,
  viewportControls?: ViewportControlStore,
): Promise<LoadedBattlefieldAssets> {
  return Promise.all([
    loadCompressedGLB(`${ASSET_BASE}/scene.glb`, disposables, (ratio) => {
      if (!disposables.isDisposed) {
        viewportControls?.setLoadingProgress(0.06 + ratio * 0.58);
      }
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/nato-armor`, disposables, {
      repeat: [1, 1],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/asphalt`, disposables, {
      repeat: [3, 3],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/masonry`, disposables, {
      repeat: [1.5, 1.5],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/concrete`, disposables, {
      repeat: [1, 1],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/strata`, disposables, {
      repeat: [2, 1],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/steel`, disposables, {
      repeat: [1, 1],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/burlap`, disposables, {
      repeat: [2, 2],
      hasArm: true,
      flipY: false,
    }),
    loadPBRTextureSet(`${ASSET_BASE}/textures/wild-grass`, disposables, {
      repeat: [1, 1],
      hasArm: false,
      flipY: false,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    }),
  ]).then(
    ([
      loadedGlb,
      natoArmorPBR,
      asphaltPBR,
      masonryPBR,
      concretePBR,
      strataPBR,
      rustedSteelPBR,
      burlapPBR,
      weedFernPBR,
    ]) => ({
      loadedGlb,
      natoArmorPBR,
      asphaltPBR,
      masonryPBR,
      concretePBR,
      strataPBR,
      rustedSteelPBR,
      burlapPBR,
      weedFernPBR,
    }),
  );
}
