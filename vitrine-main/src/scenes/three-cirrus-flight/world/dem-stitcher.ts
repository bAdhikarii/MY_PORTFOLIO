import * as THREE from 'three/webgpu';
import {
  clampCPU,
  fallbackGeoElevation,
  mixCPU,
  ALPINE_GEO,
  smoothstepCPU,
  type AlpineMask,
  type GeoTransform,
} from './geo-math';
import type { RealEarthTileLoader } from './tile-streamer';
import {
  OPEN_OCEAN_BED_Y,
  BASE_ELEVATION_LEVELS,
  DETAIL_ELEVATION_LEVELS,
  TILE_PX,
} from './world-constants';

const HEIGHT_LUT_MIN = -120.0;
const HEIGHT_LUT_MAX = 5_000.0;
const HEIGHT_LUT_SCALE = 8.0;
const HEIGHT_LUT_MAX_IDX = Math.round((HEIGHT_LUT_MAX - HEIGHT_LUT_MIN) * HEIGHT_LUT_SCALE);

const NORM_LUT_HALF = 2_048;
const NORM_LUT_MAX_IDX = NORM_LUT_HALF * 2;

let cachedHeightHalfLut: Uint16Array | null = null;
let cachedNormHalfLut: Uint16Array | null = null;

function getHalfFloatLuts(): { heightLut: Uint16Array; normLut: Uint16Array } {
  if (!cachedHeightHalfLut || !cachedNormHalfLut) {
    const toHalf = THREE.DataUtils.toHalfFloat;
    const hLut = new Uint16Array(HEIGHT_LUT_MAX_IDX + 1);
    for (let i = 0; i <= HEIGHT_LUT_MAX_IDX; i++) {
      hLut[i] = toHalf(HEIGHT_LUT_MIN + i / HEIGHT_LUT_SCALE);
    }
    const nLut = new Uint16Array(NORM_LUT_MAX_IDX + 1);
    for (let i = 0; i <= NORM_LUT_MAX_IDX; i++) {
      nLut[i] = toHalf(i / NORM_LUT_HALF - 1.0);
    }
    cachedHeightHalfLut = hLut;
    cachedNormHalfLut = nLut;
  }
  return { heightLut: cachedHeightHalfLut, normLut: cachedNormHalfLut };
}

function sampleDemLocalFromCache(
  loader: RealEarthTileLoader,
  geo: GeoTransform,
  dx: number,
  dz: number,
  preferredZooms: readonly number[],
): number {
  for (let zi = 0; zi < preferredZooms.length; zi++) {
    const z = preferredZooms[zi]!;
    const scale = 2 ** z;
    const tx = (geo.normX0 + dx * geo.normPerMeter) * scale;
    const ty = (geo.normY0 + dz * geo.normPerMeter) * scale;
    const ix = Math.floor(tx);
    const iy = Math.floor(ty);
    const tile = loader.peekDemCached(z, ix, iy);
    if (!tile) continue;

    const fx = clampCPU((tx - ix) * TILE_PX - 0.5, 0.0, TILE_PX - 1.001);
    const fy = clampCPU((ty - iy) * TILE_PX - 0.5, 0.0, TILE_PX - 1.001);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = x0 + 1 < TILE_PX ? x0 + 1 : TILE_PX - 1;
    const y1 = y0 + 1 < TILE_PX ? y0 + 1 : TILE_PX - 1;
    const ux = fx - x0;
    const uy = fy - y0;

    const row0 = y0 * TILE_PX;
    const row1 = y1 * TILE_PX;
    const h00 = tile[row0 + x0] ?? 0;
    const h10 = tile[row0 + x1] ?? 0;
    const h01 = tile[row1 + x0] ?? 0;
    const h11 = tile[row1 + x1] ?? 0;
    return mixCPU(mixCPU(h00, h10, ux), mixCPU(h01, h11, ux), uy);
  }
  return fallbackGeoElevation(geo.worldCenterX + dx, geo.worldCenterZ + dz);
}

export function taperAltitude(raw: number, mask: number): number {
  const mountain = raw * smoothstepCPU(0.04, 0.89, mask);
  const shelf = OPEN_OCEAN_BED_Y * (1 - smoothstepCPU(0, 0.27, mask));
  return clampCPU(mountain + shelf, OPEN_OCEAN_BED_Y, 4850);
}

/**
 * Smooths only submerged water texels (`h < -0.55`) into a sloping coastal bathymetry shelf,
 * keeping dry land untouched while preventing shoreline stair-stepping.
 */
export function smoothUnderwaterCoastalShelf(
  heights: Float32Array,
  scratch: Float32Array,
  size: number,
): void {
  scratch.set(heights);
  // Single steep anti-staircase pass keeps shoreline edges clean without creating a wide
  // artificial shallow-water halo around steep coastal slopes.
  const dropPerTexel = 13.5;
  for (let py = 0; py < size; py++) {
    const row = py * size;
    const rowU = (py > 0 ? py - 1 : 0) * size;
    const rowD = (py + 1 < size ? py + 1 : size - 1) * size;
    for (let px = 0; px < size; px++) {
      const idx = row + px;
      const h0 = scratch[idx] ?? OPEN_OCEAN_BED_Y;
      if (h0 >= -0.55) {
        heights[idx] = h0;
        continue;
      }
      const pxL = px > 0 ? px - 1 : 0;
      const pxR = px + 1 < size ? px + 1 : size - 1;
      let maxN = scratch[row + pxL] ?? h0;
      const nR = scratch[row + pxR] ?? h0;
      const nU = scratch[rowU + px] ?? h0;
      const nD = scratch[rowD + px] ?? h0;
      if (nR > maxN) maxN = nR;
      if (nU > maxN) maxN = nU;
      if (nD > maxN) maxN = nD;
      const cappedMax = maxN > 1.2 ? 1.2 : maxN;
      const shelfH = cappedMax - dropPerTexel;
      const nextH = shelfH > h0 ? shelfH : h0;
      heights[idx] = nextH < -1.8 ? nextH : -1.8;
    }
  }
  for (let py = 0; py < size; py++) {
    const row = py * size;
    for (let px = 0; px < size; px++) {
      const idx = row + px;
      const h0 = heights[idx] ?? OPEN_OCEAN_BED_Y;
      if (h0 >= -0.55) {
        scratch[idx] = h0;
        continue;
      }
      const hL = Math.min(heights[row + (px > 0 ? px - 1 : 0)] ?? h0, 0.8);
      const hR = Math.min(heights[row + (px + 1 < size ? px + 1 : size - 1)] ?? h0, 0.8);
      const avg = hL * 0.2 + h0 * 0.6 + hR * 0.2;
      scratch[idx] = avg < -1.8 ? avg : -1.8;
    }
  }
  for (let py = 0; py < size; py++) {
    const row = py * size;
    const rowU = (py > 0 ? py - 1 : 0) * size;
    const rowD = (py + 1 < size ? py + 1 : size - 1) * size;
    for (let px = 0; px < size; px++) {
      const idx = row + px;
      const hOrig = scratch[idx] ?? OPEN_OCEAN_BED_Y;
      if (hOrig >= -0.55) {
        heights[idx] = hOrig;
        continue;
      }
      const hU = Math.min(scratch[rowU + px] ?? hOrig, 0.8);
      const hD = Math.min(scratch[rowD + px] ?? hOrig, 0.8);
      const avg = hU * 0.2 + hOrig * 0.6 + hD * 0.2;
      heights[idx] = avg < -1.8 ? avg : -1.8;
    }
  }
}

export function sampleAlpineElevation(
  loader: RealEarthTileLoader,
  coast: AlpineMask,
  x: number,
  z: number,
  detail: boolean,
) {
  const landMask = coast.sample(x, z);
  if (!landMask) return { height: OPEN_OCEAN_BED_Y, landMask };
  const raw = sampleDemLocalFromCache(
    loader,
    ALPINE_GEO,
    x - ALPINE_GEO.worldCenterX,
    z - ALPINE_GEO.worldCenterZ,
    detail ? DETAIL_ELEVATION_LEVELS : BASE_ELEVATION_LEVELS,
  );
  return { height: taperAltitude(raw, landMask), landMask };
}

export function packDemGridToHalfFloat(
  heights: Float32Array,
  landMasks: Float32Array,
  outHalf: Uint16Array,
  size: number,
  worldSpanMeters: number,
): void {
  const cellM = worldSpanMeters / (size - 1);
  const invTwoCellM = 1.0 / (cellM * 2.0);
  const { heightLut, normLut } = getHalfFloatLuts();

  for (let py = 0; py < size; py++) {
    const pyPrev = py > 0 ? py - 1 : 0;
    const pyNext = py < size - 1 ? py + 1 : size - 1;
    const row = py * size;
    const rowPrev = pyPrev * size;
    const rowNext = pyNext * size;

    for (let px = 0; px < size; px++) {
      const pxPrev = px > 0 ? px - 1 : 0;
      const pxNext = px < size - 1 ? px + 1 : size - 1;

      const idx = row + px;
      const hC = heights[idx] ?? OPEN_OCEAN_BED_Y;
      const hL = heights[row + pxPrev] ?? hC;
      const hR = heights[row + pxNext] ?? hC;
      const hU = heights[rowPrev + px] ?? hC;
      const hD = heights[rowNext + px] ?? hC;

      const dhdx = (hR - hL) * invTwoCellM;
      const dhdz = (hD - hU) * invTwoCellM;
      const invLen = 1.0 / Math.sqrt(dhdx * dhdx + 1.0 + dhdz * dhdz);
      const nx = -dhdx * invLen;
      const nz = -dhdz * invLen;

      const hClamped =
        hC < HEIGHT_LUT_MIN ? HEIGHT_LUT_MIN : hC > HEIGHT_LUT_MAX ? HEIGHT_LUT_MAX : hC;
      const hIdx = Math.round((hClamped - HEIGHT_LUT_MIN) * HEIGHT_LUT_SCALE);
      const nxIdx = Math.round((clampCPU(nx, -0.995, 0.995) + 1.0) * NORM_LUT_HALF);
      const nzIdx = Math.round((clampCPU(nz, -0.995, 0.995) + 1.0) * NORM_LUT_HALF);
      const mIdx = Math.round((clampCPU(landMasks[idx] ?? 0.0, 0.0, 1.0) + 1.0) * NORM_LUT_HALF);

      const outIdx = idx * 4;
      outHalf[outIdx] = heightLut[hIdx]!;
      outHalf[outIdx + 1] = normLut[nxIdx]!;
      outHalf[outIdx + 2] = normLut[nzIdx]!;
      outHalf[outIdx + 3] = normLut[mIdx]!;
    }
  }
}
