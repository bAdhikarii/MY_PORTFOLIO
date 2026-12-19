import {
  ALPINE_EXTENT,
  ALPINE_GEO,
  tileToWorldBounds,
  worldToTileFrac,
  type GeoTransform,
} from './geo-math';
import type { RealEarthTileLoader } from './tile-streamer';
import {
  BASE_ZOOM,
  DETAIL_WINDOW_METERS,
  DETAIL_ZOOM,
  MID_ZOOM,
  POLISH_ZOOM,
} from './world-constants';

export interface TileJob {
  readonly geo: GeoTransform;
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly needDem: boolean;
  readonly needColor: boolean;
  readonly distSq: number;
}

export function intersectsAlps(x: number, z: number, half: number): boolean {
  const dx = Math.max(0, Math.abs(x - ALPINE_GEO.worldCenterX) - half);
  const dz = Math.max(0, Math.abs(z - ALPINE_GEO.worldCenterZ) - half);
  return dx * dx + dz * dz < ALPINE_EXTENT ** 2;
}

function plan(
  loader: RealEarthTileLoader,
  x: number,
  z: number,
  half: number,
  levels: readonly number[],
): TileJob[] {
  const jobs: TileJob[] = [];
  if (!intersectsAlps(x, z, half)) return jobs;
  const geo = ALPINE_GEO;
  for (const level of levels) {
    const start = worldToTileFrac(geo, x - half, z - half, level);
    const end = worldToTileFrac(geo, x + half, z + half, level);
    for (let ty = Math.floor(start.ty); ty <= Math.floor(end.ty); ty++) {
      for (let tx = Math.floor(start.tx); tx <= Math.floor(end.tx); tx++) {
        const bounds = tileToWorldBounds(geo, level, tx, ty);
        const cx = (bounds.minX + bounds.maxX) * 0.5,
          cz = (bounds.minZ + bounds.maxZ) * 0.5;
        if (!intersectsAlps(cx, cz, (bounds.maxX - bounds.minX) * 0.5)) continue;
        const needColor = !loader.peekColorCached(level, tx, ty);
        const needDem = level !== POLISH_ZOOM && !loader.peekDemCached(level, tx, ty);
        if (!needColor && !needDem) continue;
        const distSq = (cx - x) ** 2 + (cz - z) ** 2 + (level === DETAIL_ZOOM ? 28_000_000 : 0);
        jobs.push({ geo, z: level, x: tx, y: ty, needDem, needColor, distSq });
      }
    }
  }
  return jobs.toSorted((a, b) => a.distSq - b.distSq);
}

export function collectBaseTileJobs(loader: RealEarthTileLoader, polish = false) {
  return plan(loader, ALPINE_GEO.worldCenterX, ALPINE_GEO.worldCenterZ, ALPINE_EXTENT, [
    polish ? POLISH_ZOOM : BASE_ZOOM,
  ]);
}
export function collectDetailTileJobs(x: number, z: number, loader: RealEarthTileLoader) {
  return plan(loader, x, z, DETAIL_WINDOW_METERS / 2, [MID_ZOOM, DETAIL_ZOOM]).slice(0, 32);
}
