import * as THREE from 'three/webgpu';
import { WORLD_ATLAS_BOUNDS } from '../config/regions.catalog';
import { createReusableMaskCanvases, type ReusableMaskCanvases } from './atlas-compositor';
import { packDemGridToHalfFloat } from './dem-stitcher';
import { mixCPU } from './geo-math';
import {
  BASE_COLOR_SIZE,
  BASE_DEM_SIZE,
  DETAIL_COLOR_SIZE,
  DETAIL_DEM_SIZE,
  DETAIL_WINDOW_METERS,
  OPEN_OCEAN_BED_Y,
} from './world-constants';

function createDemTexture(data: Uint16Array, size: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function createColorAtlasCanvas(size: number): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#09233c';
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16;
  return { canvas, texture };
}

export interface AtlasBackingBuffers {
  readonly baseDemHeights: Float32Array;
  readonly baseDemShelfScratch: Float32Array;
  readonly baseLandMasks: Float32Array;
  readonly baseDemHalf: Uint16Array;
  readonly detailDemHeights: Float32Array;
  readonly detailDemHalf: Uint16Array;
  readonly stagingDemHeights: Float32Array;
  readonly stagingShelfScratch: Float32Array;
  readonly stagingLandMasks: Float32Array;
  readonly stagingDemHalf: Uint16Array;
  readonly baseDemTex: THREE.DataTexture;
  readonly detailDemTex: THREE.DataTexture;
  readonly baseColorCanvas: HTMLCanvasElement;
  readonly baseColorTex: THREE.CanvasTexture;
  readonly detailColorCanvas: HTMLCanvasElement;
  readonly detailColorTex: THREE.CanvasTexture;
  readonly sharedScratchCanvas: HTMLCanvasElement;
  readonly reusableMasks: ReusableMaskCanvases;
  dispose(): void;
}

export function createAtlasBackingBuffers(): AtlasBackingBuffers {
  const reusableMasks = createReusableMaskCanvases();

  const baseDemHeights = new Float32Array(BASE_DEM_SIZE * BASE_DEM_SIZE);
  const baseDemShelfScratch = new Float32Array(BASE_DEM_SIZE * BASE_DEM_SIZE);
  const baseLandMasks = new Float32Array(BASE_DEM_SIZE * BASE_DEM_SIZE);
  const baseDemHalf = new Uint16Array(BASE_DEM_SIZE * BASE_DEM_SIZE * 4);
  baseDemHeights.fill(OPEN_OCEAN_BED_Y);

  const detailDemHeights = new Float32Array(DETAIL_DEM_SIZE * DETAIL_DEM_SIZE);
  const detailDemHalf = new Uint16Array(DETAIL_DEM_SIZE * DETAIL_DEM_SIZE * 4);
  detailDemHeights.fill(OPEN_OCEAN_BED_Y);

  const stagingDemHeights = new Float32Array(DETAIL_DEM_SIZE * DETAIL_DEM_SIZE);
  const stagingShelfScratch = new Float32Array(DETAIL_DEM_SIZE * DETAIL_DEM_SIZE);
  const stagingLandMasks = new Float32Array(DETAIL_DEM_SIZE * DETAIL_DEM_SIZE);
  const stagingDemHalf = new Uint16Array(DETAIL_DEM_SIZE * DETAIL_DEM_SIZE * 4);

  const baseDemTex = createDemTexture(baseDemHalf, BASE_DEM_SIZE);
  const detailDemTex = createDemTexture(detailDemHalf, DETAIL_DEM_SIZE);

  const sharedScratchSize = Math.max(BASE_COLOR_SIZE, DETAIL_COLOR_SIZE);
  const sharedScratchCanvas = document.createElement('canvas');
  sharedScratchCanvas.width = sharedScratchSize;
  sharedScratchCanvas.height = sharedScratchSize;

  const { canvas: baseColorCanvas, texture: baseColorTex } =
    createColorAtlasCanvas(BASE_COLOR_SIZE);
  const { canvas: detailColorCanvas, texture: detailColorTex } =
    createColorAtlasCanvas(DETAIL_COLOR_SIZE);

  packDemGridToHalfFloat(
    baseDemHeights,
    baseLandMasks,
    baseDemHalf,
    BASE_DEM_SIZE,
    WORLD_ATLAS_BOUNDS.sizeMeters,
  );
  packDemGridToHalfFloat(
    detailDemHeights,
    stagingLandMasks,
    detailDemHalf,
    DETAIL_DEM_SIZE,
    DETAIL_WINDOW_METERS,
  );
  baseDemTex.needsUpdate = true;
  detailDemTex.needsUpdate = true;
  baseColorTex.needsUpdate = true;
  detailColorTex.needsUpdate = true;

  const dispose = (): void => {
    baseDemTex.dispose();
    detailDemTex.dispose();
    baseColorTex.dispose();
    detailColorTex.dispose();
    baseColorCanvas.width = 1;
    baseColorCanvas.height = 1;
    detailColorCanvas.width = 1;
    detailColorCanvas.height = 1;
    sharedScratchCanvas.width = 1;
    sharedScratchCanvas.height = 1;
    reusableMasks.mask256Canvas.width = 1;
    reusableMasks.mask256Canvas.height = 1;
  };

  return {
    baseDemHeights,
    baseDemShelfScratch,
    baseLandMasks,
    baseDemHalf,
    detailDemHeights,
    detailDemHalf,
    stagingDemHeights,
    stagingShelfScratch,
    stagingLandMasks,
    stagingDemHalf,
    baseDemTex,
    detailDemTex,
    baseColorCanvas,
    baseColorTex,
    detailColorCanvas,
    detailColorTex,
    sharedScratchCanvas,
    reusableMasks,
    dispose,
  };
}

export function sampleElevationFromAtlases(
  buffers: AtlasBackingBuffers,
  detailWindowReady: boolean,
  activeDetailCenterX: number,
  activeDetailCenterZ: number,
  x: number,
  z: number,
): number {
  if (detailWindowReady) {
    const half = DETAIL_WINDOW_METERS * 0.5;
    const du = (x - (activeDetailCenterX - half)) / DETAIL_WINDOW_METERS;
    const dv = (z - (activeDetailCenterZ - half)) / DETAIL_WINDOW_METERS;
    if (du > 0.04 && du < 0.96 && dv > 0.04 && dv < 0.96) {
      const fx = du * (DETAIL_DEM_SIZE - 1);
      const fy = dv * (DETAIL_DEM_SIZE - 1);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, DETAIL_DEM_SIZE - 1);
      const y1 = Math.min(y0 + 1, DETAIL_DEM_SIZE - 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const h00 = buffers.detailDemHeights[y0 * DETAIL_DEM_SIZE + x0] ?? OPEN_OCEAN_BED_Y;
      const h10 = buffers.detailDemHeights[y0 * DETAIL_DEM_SIZE + x1] ?? OPEN_OCEAN_BED_Y;
      const h01 = buffers.detailDemHeights[y1 * DETAIL_DEM_SIZE + x0] ?? OPEN_OCEAN_BED_Y;
      const h11 = buffers.detailDemHeights[y1 * DETAIL_DEM_SIZE + x1] ?? OPEN_OCEAN_BED_Y;
      return mixCPU(mixCPU(h00, h10, tx), mixCPU(h01, h11, tx), ty);
    }
  }

  const { minX, minZ, sizeMeters } = WORLD_ATLAS_BOUNDS;
  const bu = (x - minX) / sizeMeters;
  const bv = (z - minZ) / sizeMeters;
  if (bu > 0.0 && bu < 1.0 && bv > 0.0 && bv < 1.0) {
    const fx = bu * (BASE_DEM_SIZE - 1);
    const fy = bv * (BASE_DEM_SIZE - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(x0 + 1, BASE_DEM_SIZE - 1);
    const y1 = Math.min(y0 + 1, BASE_DEM_SIZE - 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const h00 = buffers.baseDemHeights[y0 * BASE_DEM_SIZE + x0] ?? OPEN_OCEAN_BED_Y;
    const h10 = buffers.baseDemHeights[y0 * BASE_DEM_SIZE + x1] ?? OPEN_OCEAN_BED_Y;
    const h01 = buffers.baseDemHeights[y1 * BASE_DEM_SIZE + x0] ?? OPEN_OCEAN_BED_Y;
    const h11 = buffers.baseDemHeights[y1 * BASE_DEM_SIZE + x1] ?? OPEN_OCEAN_BED_Y;
    return mixCPU(mixCPU(h00, h10, tx), mixCPU(h01, h11, tx), ty);
  }

  return OPEN_OCEAN_BED_Y;
}
