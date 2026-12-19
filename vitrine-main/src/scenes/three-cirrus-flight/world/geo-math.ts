import { ALPS, WORLD_ATLAS_BOUNDS } from '../config/regions.catalog';
import { DEG2RAD, EARTH_CIRCUMFERENCE_M, TILE_PX } from './world-constants';

export interface AtlasRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export function clampCPU(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function fractCPU(v: number): number {
  return v - Math.floor(v);
}

export function smoothstepCPU(low: number, high: number, x: number): number {
  const t = clampCPU((x - low) / (high - low), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

export function mixCPU(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function hash21CPU(ix: number, iz: number): number {
  const wx = ix - Math.floor(ix / 512.0) * 512.0;
  const wz = iz - Math.floor(iz / 512.0) * 512.0;
  let px = fractCPU(wx * 0.1031);
  let py = fractCPU(wz * 0.1031);
  let pz = px;
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d;
  py += d;
  pz += d;
  return fractCPU((px + py) * pz);
}

export function vnoise2CPU(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6.0 - 15.0) + 10.0);
  const uz = fz * fz * fz * (fz * (fz * 6.0 - 15.0) + 10.0);
  const a = hash21CPU(ix, iz);
  const b = hash21CPU(ix + 1.0, iz);
  const c = hash21CPU(ix, iz + 1.0);
  const d = hash21CPU(ix + 1.0, iz + 1.0);
  return mixCPU(mixCPU(a, b, ux), mixCPU(c, d, ux), uz);
}

export function fbm3CPU(x: number, z: number): number {
  let px = x;
  let pz = z;
  let sum = 0.0;
  let amp = 0.54;
  let norm = 0.0;
  for (let i = 0; i < 3; i++) {
    sum += vnoise2CPU(px, pz) * amp;
    norm += amp;
    const nx = px * 1.6 - pz * 1.2 + 13.7;
    const nz = px * 1.2 + pz * 1.6 - 9.3;
    px = nx;
    pz = nz;
    amp *= 0.48;
  }
  return sum / norm;
}

export function ridged3CPU(x: number, z: number): number {
  let px = x;
  let pz = z;
  let sum = 0.0;
  let amp = 0.55;
  let norm = 0.0;
  for (let i = 0; i < 3; i++) {
    const n = vnoise2CPU(px, pz) * 2.0 - 1.0;
    const r = Math.max(0.0, 1.0 - Math.sqrt(n * n + 0.02));
    sum += r * r * amp;
    norm += amp;
    const nx = px * 1.62 - pz * 1.22 + 17.1;
    const nz = px * 1.22 + pz * 1.62 - 12.4;
    px = nx;
    pz = nz;
    amp *= 0.48;
  }
  return sum / norm;
}

// Sample a single angular coastline so every ray meets the ocean exactly once.
// The full-height core includes both the start and the first leg of the circuit.
export const ALPINE_EXTENT = 24_000;
export function alpineMask(x: number, z: number): number {
  const dx = x - ALPS.worldCenter.x,
    dz = z - ALPS.worldCenter.z;
  const radius = Math.hypot(dx, dz);
  if (radius <= 15_200) return 1;
  if (radius >= ALPINE_EXTENT) return 0;
  const nx = dx / radius,
    nz = dz / radius;
  const headlands = (fbm3CPU(nx * 2.8 + 3.1, nz * 2.8 - 1.9) - 0.5) * 4100;
  const coves = (fbm3CPU(nx * 12.4 - 5.4, nz * 12.4 + 4.2) - 0.5) * 1260;
  const shore = 21_280 + headlands + coves;
  return 1 - smoothstepCPU(15_200, shore, radius);
}

export class AlpineMask {
  private readonly size = 768;
  private readonly data = new Float32Array(this.size * this.size);
  constructor() {
    const { minX, minZ, sizeMeters } = WORLD_ATLAS_BOUNDS;
    const step = sizeMeters / (this.size - 1);
    for (let y = 0; y < this.size; y++)
      for (let x = 0; x < this.size; x++) {
        this.data[y * this.size + x] = alpineMask(minX + x * step, minZ + y * step);
      }
  }
  sample(x: number, z: number): number {
    const { minX, minZ, sizeMeters } = WORLD_ATLAS_BOUNDS;
    const u = (x - minX) / sizeMeters,
      v = (z - minZ) / sizeMeters;
    if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return 0;
    const fx = u * (this.size - 1),
      fy = v * (this.size - 1);
    const x0 = Math.floor(fx),
      y0 = Math.floor(fy);
    const i = y0 * this.size + x0,
      j = i + this.size;
    return mixCPU(
      mixCPU(this.data[i]!, this.data[i + 1]!, fx - x0),
      mixCPU(this.data[j]!, this.data[j + 1]!, fx - x0),
      fy - y0,
    );
  }
}

export interface GeoTransform {
  readonly worldCenterX: number;
  readonly worldCenterZ: number;
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly cosLat: number;
  readonly normX0: number;
  readonly normY0: number;
  readonly normPerMeter: number;
}

export function createGeoTransform(
  worldCenterX: number,
  worldCenterZ: number,
  latDeg: number,
  lonDeg: number,
): GeoTransform {
  const latRad = latDeg * DEG2RAD;
  const cosLat = Math.cos(latRad);
  const normX0 = (lonDeg + 180.0) / 360.0;
  const normY0 = (1.0 - Math.log(Math.tan(latRad) + 1.0 / cosLat) / Math.PI) * 0.5;
  const normPerMeter = 1.0 / (EARTH_CIRCUMFERENCE_M * cosLat);
  return {
    worldCenterX,
    worldCenterZ,
    latDeg,
    lonDeg,
    cosLat,
    normX0,
    normY0,
    normPerMeter,
  };
}

export const ALPINE_GEO = createGeoTransform(
  ALPS.worldCenter.x,
  ALPS.worldCenter.z,
  ALPS.geoCenter.lat,
  ALPS.geoCenter.lon,
);

export function localOffsetToTileFrac(
  geo: GeoTransform,
  dx: number,
  dz: number,
  z: number,
): { tx: number; ty: number } {
  const scale = 2 ** z;
  return {
    tx: (geo.normX0 + dx * geo.normPerMeter) * scale,
    ty: (geo.normY0 + dz * geo.normPerMeter) * scale,
  };
}

export function worldToTileFrac(
  geo: GeoTransform,
  wx: number,
  wz: number,
  z: number,
): { tx: number; ty: number } {
  return localOffsetToTileFrac(geo, wx - geo.worldCenterX, wz - geo.worldCenterZ, z);
}

export function tileToLocalBounds(
  geo: GeoTransform,
  z: number,
  x: number,
  y: number,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const invScale = 1.0 / 2 ** z;
  const metersPerNorm = 1.0 / geo.normPerMeter;
  return {
    minX: (x * invScale - geo.normX0) * metersPerNorm,
    maxX: ((x + 1) * invScale - geo.normX0) * metersPerNorm,
    minZ: (y * invScale - geo.normY0) * metersPerNorm,
    maxZ: ((y + 1) * invScale - geo.normY0) * metersPerNorm,
  };
}

export function tileToWorldBounds(
  geo: GeoTransform,
  z: number,
  x: number,
  y: number,
): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const b = tileToLocalBounds(geo, z, x, y);
  return {
    minX: geo.worldCenterX + b.minX,
    maxX: geo.worldCenterX + b.maxX,
    minZ: geo.worldCenterZ + b.minZ,
    maxZ: geo.worldCenterZ + b.maxZ,
  };
}

export function fallbackGeoElevation(wx: number, wz: number): number {
  const ridge = ridged3CPU(wx * 0.000_14 + 1.4, wz * 0.000_14 - 2.2);
  const hills = fbm3CPU(wx * 0.000_32 - 3.7, wz * 0.000_32 + 5.1);
  return 560 + ridge * 2950 + hills * 480;
}

export function createFallbackDemTile(
  geo: GeoTransform,
  z: number,
  x: number,
  y: number,
): Float32Array {
  const out = new Float32Array(TILE_PX * TILE_PX);
  const b = tileToWorldBounds(geo, z, x, y);
  const stepX = (b.maxX - b.minX) / TILE_PX;
  const stepZ = (b.maxZ - b.minZ) / TILE_PX;
  for (let py = 0; py < TILE_PX; py++) {
    const wz = b.minZ + (py + 0.5) * stepZ;
    for (let px = 0; px < TILE_PX; px++) {
      const wx = b.minX + (px + 0.5) * stepX;
      out[py * TILE_PX + px] = fallbackGeoElevation(wx, wz);
    }
  }
  return out;
}

export function createFallbackColorTile(
  geo: GeoTransform,
  z: number,
  x: number,
  y: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_PX;
  canvas.height = TILE_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const img = ctx.createImageData(TILE_PX, TILE_PX);
  const data = img.data;
  const b = tileToWorldBounds(geo, z, x, y);
  const stepX = (b.maxX - b.minX) / TILE_PX;
  const stepZ = (b.maxZ - b.minZ) / TILE_PX;

  for (let py = 0; py < TILE_PX; py++) {
    const wz = b.minZ + (py + 0.5) * stepZ;
    for (let px = 0; px < TILE_PX; px++) {
      const wx = b.minX + (px + 0.5) * stepX;
      const h = fallbackGeoElevation(wx, wz);
      const n = fbm3CPU(wx * 0.000_8, wz * 0.000_8);
      let r = 64;
      let g = 86;
      let bl = 54;
      if (h > 2150) {
        r = 224;
        g = 232;
        bl = 240;
      } else if (h > 1300) {
        r = 104 + n * 30;
        g = 102 + n * 28;
        bl = 98 + n * 26;
      } else {
        r = 46 + n * 38;
        g = 76 + n * 44;
        bl = 42 + n * 28;
      }
      const idx = (py * TILE_PX + px) * 4;
      data[idx] = clampCPU(Math.round(r), 0, 255);
      data[idx + 1] = clampCPU(Math.round(g), 0, 255);
      data[idx + 2] = clampCPU(Math.round(bl), 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
