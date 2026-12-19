import type * as THREE from 'three/webgpu';
import { SPAWN, WORLD_ATLAS_BOUNDS } from '../config/regions.catalog';
import type { FlightArea, SatelliteMapSource, TerrainTileStats } from '../types';
import { createAtlasBackingBuffers, sampleElevationFromAtlases } from './atlas-buffers';
import { compositeColorAtlas } from './atlas-compositor';
import {
  packDemGridToHalfFloat,
  sampleAlpineElevation,
  smoothUnderwaterCoastalShelf,
} from './dem-stitcher';
import { AlpineMask, type AtlasRect } from './geo-math';
import { collectBaseTileJobs, collectDetailTileJobs, intersectsAlps } from './tile-scheduler';
import { RealEarthTileLoader } from './tile-streamer';
import {
  BASE_DEM_SIZE,
  BASE_FETCH_TIMEOUT_MS,
  DETAIL_DEM_ROWS_PER_STEP,
  DETAIL_DEM_SIZE,
  DETAIL_FETCH_TIMEOUT_MS,
  DETAIL_FORWARD_BIAS_M,
  DETAIL_RECENTER_THRESHOLD_M,
  DETAIL_SNAP_METERS,
  DETAIL_WINDOW_METERS,
  READY_RACE_TIMEOUT_MS,
} from './world-constants';

interface DetailStagingTask {
  readonly generation: number;
  readonly centerX: number;
  readonly centerZ: number;
  readonly rect: AtlasRect;
  nextRow: number;
  phase: 'sample' | 'shelf' | 'pack' | 'composite';
}

export interface AtlasStreamerHandle {
  readonly baseDemTex: THREE.DataTexture;
  readonly detailDemTex: THREE.DataTexture;
  readonly baseColorTex: THREE.CanvasTexture;
  readonly detailColorTex: THREE.CanvasTexture;
  readonly initialDetailCenterX: number;
  readonly initialDetailCenterZ: number;
  readonly readyPromise: Promise<void>;
  sampleElevation(x: number, z: number): number;
  updateStreaming(
    acX: number,
    acZ: number,
    acFwdX: number,
    acFwdZ: number,
    warpedThisFrame: boolean,
  ): void;
  getTileStats(): TerrainTileStats;
  getSatelliteMapSource(): SatelliteMapSource | null;
  dispose(): void;
}

export function createAtlasStreamer(uDetailBounds: THREE.UniformNode<'vec4'>): AtlasStreamerHandle {
  const maskLut = new AlpineMask();
  const tileLoader = new RealEarthTileLoader();
  const buffers = createAtlasBackingBuffers();

  const baseAtlasRect: AtlasRect = {
    minX: WORLD_ATLAS_BOUNDS.minX,
    maxX: WORLD_ATLAS_BOUNDS.maxX,
    minZ: WORLD_ATLAS_BOUNDS.minZ,
    maxZ: WORLD_ATLAS_BOUNDS.maxZ,
  };

  const initSpawn = SPAWN;
  const initFwdX = -Math.sin(initSpawn.yaw);
  const initFwdZ = -Math.cos(initSpawn.yaw);
  const initFocusX = initSpawn.x + initFwdX * DETAIL_FORWARD_BIAS_M;
  const initFocusZ = initSpawn.z + initFwdZ * DETAIL_FORWARD_BIAS_M;
  let targetDetailCenterX = Math.round(initFocusX / DETAIL_SNAP_METERS) * DETAIL_SNAP_METERS;
  let targetDetailCenterZ = Math.round(initFocusZ / DETAIL_SNAP_METERS) * DETAIL_SNAP_METERS;
  let activeDetailCenterX = targetDetailCenterX;
  let activeDetailCenterZ = targetDetailCenterZ;

  let detailWindowReady = false;
  let detailDirty = false;
  let detailStagingRequested = false;
  let lastDetailUploadMs = 0;
  let lastPumpCheckMs = 0;
  let basePolishStarted = false;
  let basePolishDirty = false;
  let lastBasePolishMs = 0;

  let baseTilesTotal = 0;
  let baseTilesLoaded = 0;
  let detailTilesLoaded = 0;
  let detailTilesPending = 0;
  let activeRegion: FlightArea = 'swiss-alps';
  let disposed = false;

  const refreshBaseColorAtlasOnly = (): void => {
    if (disposed) return;
    compositeColorAtlas(
      buffers.baseColorCanvas,
      buffers.sharedScratchCanvas,
      buffers.reusableMasks,
      baseAtlasRect,
      tileLoader,
      maskLut,
      buffers.baseDemHeights,
      BASE_DEM_SIZE,
      false,
    );
    buffers.baseColorTex.needsUpdate = true;
    basePolishDirty = false;
    lastBasePolishMs = performance.now();
  };

  const rebuildBaseAtlas = (): void => {
    if (disposed) return;
    const { minX, minZ, sizeMeters } = WORLD_ATLAS_BOUNDS;
    const inv = 1.0 / (BASE_DEM_SIZE - 1);

    for (let py = 0; py < BASE_DEM_SIZE; py++) {
      const wz = minZ + py * inv * sizeMeters;
      const row = py * BASE_DEM_SIZE;
      for (let px = 0; px < BASE_DEM_SIZE; px++) {
        const wx = minX + px * inv * sizeMeters;
        const s = sampleAlpineElevation(tileLoader, maskLut, wx, wz, false);
        buffers.baseDemHeights[row + px] = s.height;
        buffers.baseLandMasks[row + px] = s.landMask;
      }
    }

    smoothUnderwaterCoastalShelf(
      buffers.baseDemHeights,
      buffers.baseDemShelfScratch,
      BASE_DEM_SIZE,
    );
    packDemGridToHalfFloat(
      buffers.baseDemHeights,
      buffers.baseLandMasks,
      buffers.baseDemHalf,
      BASE_DEM_SIZE,
      sizeMeters,
    );
    buffers.baseDemTex.needsUpdate = true;
    refreshBaseColorAtlasOnly();
  };

  let detailGeneration = 0;
  let activeStagingTask: DetailStagingTask | null = null;
  const queuedDetailKeys = new Set<string>();

  const startDetailStagingTask = (): void => {
    if (disposed) return;
    const half = DETAIL_WINDOW_METERS * 0.5;
    const rect: AtlasRect = {
      minX: targetDetailCenterX - half,
      maxX: targetDetailCenterX + half,
      minZ: targetDetailCenterZ - half,
      maxZ: targetDetailCenterZ + half,
    };
    activeStagingTask = {
      generation: detailGeneration,
      centerX: targetDetailCenterX,
      centerZ: targetDetailCenterZ,
      rect,
      nextRow: 0,
      phase: 'sample',
    };
    detailDirty = false;
    detailStagingRequested = false;
  };

  const stepDetailStagingTask = (): boolean => {
    if (disposed || !activeStagingTask) return false;
    const task = activeStagingTask;
    if (task.generation !== detailGeneration) {
      activeStagingTask = null;
      return false;
    }

    if (task.phase === 'sample') {
      const inv = 1.0 / (DETAIL_DEM_SIZE - 1);
      const endRow = Math.min(task.nextRow + DETAIL_DEM_ROWS_PER_STEP, DETAIL_DEM_SIZE);
      for (let py = task.nextRow; py < endRow; py++) {
        const wz = task.rect.minZ + py * inv * DETAIL_WINDOW_METERS;
        const row = py * DETAIL_DEM_SIZE;
        for (let px = 0; px < DETAIL_DEM_SIZE; px++) {
          const wx = task.rect.minX + px * inv * DETAIL_WINDOW_METERS;
          const s = sampleAlpineElevation(tileLoader, maskLut, wx, wz, true);
          buffers.stagingDemHeights[row + px] = s.height;
          buffers.stagingLandMasks[row + px] = s.landMask;
        }
      }
      task.nextRow = endRow;
      if (task.nextRow >= DETAIL_DEM_SIZE) task.phase = 'shelf';
      return true;
    }

    if (task.phase === 'shelf') {
      smoothUnderwaterCoastalShelf(
        buffers.stagingDemHeights,
        buffers.stagingShelfScratch,
        DETAIL_DEM_SIZE,
      );
      task.phase = 'pack';
      return true;
    }

    if (task.phase === 'pack') {
      packDemGridToHalfFloat(
        buffers.stagingDemHeights,
        buffers.stagingLandMasks,
        buffers.stagingDemHalf,
        DETAIL_DEM_SIZE,
        DETAIL_WINDOW_METERS,
      );
      task.phase = 'composite';
      return true;
    }

    compositeColorAtlas(
      buffers.detailColorCanvas,
      buffers.sharedScratchCanvas,
      buffers.reusableMasks,
      task.rect,
      tileLoader,
      maskLut,
      buffers.stagingDemHeights,
      DETAIL_DEM_SIZE,
      true,
    );

    buffers.detailDemHeights.set(buffers.stagingDemHeights);
    buffers.detailDemHalf.set(buffers.stagingDemHalf);
    activeDetailCenterX = task.centerX;
    activeDetailCenterZ = task.centerZ;
    detailWindowReady = true;

    buffers.detailDemTex.needsUpdate = true;
    buffers.detailColorTex.needsUpdate = true;
    uDetailBounds.value.set(task.rect.minX, task.rect.minZ, 1.0 / DETAIL_WINDOW_METERS, 1.0);
    lastDetailUploadMs = performance.now();
    activeStagingTask = null;
    return false;
  };

  const startBackgroundBasePolish = (): void => {
    if (disposed || basePolishStarted) return;
    basePolishStarted = true;
    for (const job of collectBaseTileJobs(tileLoader, true)) {
      if (job.needColor) {
        void tileLoader
          .loadColorTile(job.geo, job.z, job.x, job.y, DETAIL_FETCH_TIMEOUT_MS)
          .then((res) => {
            if (!disposed && res !== null) basePolishDirty = true;
          });
      }
    }
  };

  const pumpDetailTilesAround = (cx: number, cz: number, forceRecenter: boolean): void => {
    if (disposed) return;
    const snappedX = Math.round(cx / DETAIL_SNAP_METERS) * DETAIL_SNAP_METERS;
    const snappedZ = Math.round(cz / DETAIL_SNAP_METERS) * DETAIL_SNAP_METERS;

    if (forceRecenter) {
      const jumpDist = Math.hypot(snappedX - activeDetailCenterX, snappedZ - activeDetailCenterZ);
      if (jumpDist > DETAIL_WINDOW_METERS * 0.85) {
        tileLoader.clearPendingQueue();
        detailWindowReady = false;
        uDetailBounds.value.w = 0.0;
      }
      targetDetailCenterX = snappedX;
      targetDetailCenterZ = snappedZ;
      detailGeneration++;
      activeStagingTask = null;
      queuedDetailKeys.clear();
      detailStagingRequested = true;
    }

    const jobs = collectDetailTileJobs(targetDetailCenterX, targetDetailCenterZ, tileLoader);
    lastPumpCheckMs = performance.now();
    if (jobs.length === 0) return;

    const gen = detailGeneration;
    for (const job of jobs) {
      const baseKey = `${job.z}/${job.x}/${job.y}`;
      const enqueue = (prefix: 'dem' | 'col') => {
        const key = `${prefix}:${baseKey}`;
        if (queuedDetailKeys.has(key)) return;
        queuedDetailKeys.add(key);
        detailTilesPending++;
        const req =
          prefix === 'dem'
            ? tileLoader.loadDemTile(job.geo, job.z, job.x, job.y, DETAIL_FETCH_TIMEOUT_MS)
            : tileLoader.loadColorTile(job.geo, job.z, job.x, job.y, DETAIL_FETCH_TIMEOUT_MS);
        void req
          .then((res) => {
            if (disposed || res === null) return;
            detailTilesLoaded++;
            if (gen === detailGeneration) detailDirty = true;
          })
          .finally(() => {
            detailTilesPending = Math.max(0, detailTilesPending - 1);
            queuedDetailKeys.delete(key);
          });
      };
      if (job.needDem) enqueue('dem');
      if (job.needColor) enqueue('col');
    }
  };

  const preloadBaseAndInitialDetail = async (): Promise<void> => {
    const priorityJobs = collectBaseTileJobs(tileLoader);
    baseTilesTotal = priorityJobs.length * 2;
    const enqueueBaseJobs = (jobs: typeof priorityJobs) => {
      const promises: Promise<unknown>[] = [];
      for (const job of jobs) {
        promises.push(
          tileLoader
            .loadDemTile(job.geo, job.z, job.x, job.y, BASE_FETCH_TIMEOUT_MS)
            .then((res) => {
              if (!disposed && res !== null) baseTilesLoaded++;
            }),
        );
        promises.push(
          tileLoader
            .loadColorTile(job.geo, job.z, job.x, job.y, BASE_FETCH_TIMEOUT_MS)
            .then((res) => {
              if (!disposed && res !== null) baseTilesLoaded++;
            }),
        );
      }
      return promises;
    };

    const priorityPromises = enqueueBaseJobs(priorityJobs);
    const raceTimeout = new Promise<void>((resolve) => {
      window.setTimeout(resolve, READY_RACE_TIMEOUT_MS);
    });

    await Promise.race([Promise.allSettled(priorityPromises), raceTimeout]);
    if (disposed) return;

    rebuildBaseAtlas();
    pumpDetailTilesAround(targetDetailCenterX, targetDetailCenterZ, false);

    if (baseTilesLoaded < baseTilesTotal) {
      void Promise.allSettled(priorityPromises).then(() => {
        if (!disposed) rebuildBaseAtlas();
      });
    }
  };

  const readyPromise = preloadBaseAndInitialDetail();

  const updateStreaming = (
    acX: number,
    acZ: number,
    acFwdX: number,
    acFwdZ: number,
    warpedThisFrame: boolean,
  ): void => {
    activeRegion =
      sampleElevationFromAtlases(
        buffers,
        detailWindowReady,
        activeDetailCenterX,
        activeDetailCenterZ,
        acX,
        acZ,
      ) > 0
        ? 'swiss-alps'
        : 'open-ocean';

    const focusX = acX + acFwdX * DETAIL_FORWARD_BIAS_M;
    const focusZ = acZ + acFwdZ * DETAIL_FORWARD_BIAS_M;
    const nowMs = performance.now();

    // Preserve the last useful detail patch offshore, without allocating ocean-only atlases.
    if (!intersectsAlps(focusX, focusZ, DETAIL_WINDOW_METERS / 2)) return;
    const distFromTarget = Math.hypot(focusX - targetDetailCenterX, focusZ - targetDetailCenterZ);
    if (warpedThisFrame || distFromTarget > DETAIL_RECENTER_THRESHOLD_M) {
      pumpDetailTilesAround(focusX, focusZ, true);
    } else if (detailTilesPending < 8 && nowMs - lastPumpCheckMs >= 260) {
      pumpDetailTilesAround(targetDetailCenterX, targetDetailCenterZ, false);
    }

    if (activeStagingTask) {
      stepDetailStagingTask();
    } else if (detailStagingRequested || detailDirty) {
      const elapsedSinceUpload = nowMs - lastDetailUploadMs;
      if (
        !detailWindowReady ||
        elapsedSinceUpload >= 520 ||
        (detailTilesPending === 0 && elapsedSinceUpload >= 110)
      ) {
        startDetailStagingTask();
        stepDetailStagingTask();
      }
    } else if (detailWindowReady && detailTilesPending === 0) {
      if (!basePolishStarted) {
        startBackgroundBasePolish();
      } else if (basePolishDirty && nowMs - lastBasePolishMs >= 1_200) {
        refreshBaseColorAtlasOnly();
      }
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    activeStagingTask = null;
    tileLoader.dispose();
    buffers.dispose();
  };

  return {
    baseDemTex: buffers.baseDemTex,
    detailDemTex: buffers.detailDemTex,
    baseColorTex: buffers.baseColorTex,
    detailColorTex: buffers.detailColorTex,
    initialDetailCenterX: activeDetailCenterX,
    initialDetailCenterZ: activeDetailCenterZ,
    readyPromise,
    sampleElevation: (x, z) =>
      sampleElevationFromAtlases(
        buffers,
        detailWindowReady,
        activeDetailCenterX,
        activeDetailCenterZ,
        x,
        z,
      ),
    updateStreaming,
    getTileStats: (): TerrainTileStats => ({
      baseTilesLoaded,
      baseTilesTotal,
      detailTilesLoaded,
      detailTilesPending,
      failedTiles: tileLoader.failedTiles,
      fallbackActive: tileLoader.realTilesLoaded === 0 && tileLoader.failedTiles > 0,
      activeRegion,
    }),
    getSatelliteMapSource: (): SatelliteMapSource | null => ({
      image: buffers.baseColorCanvas,
      minX: WORLD_ATLAS_BOUNDS.minX,
      maxX: WORLD_ATLAS_BOUNDS.maxX,
      minZ: WORLD_ATLAS_BOUNDS.minZ,
      maxZ: WORLD_ATLAS_BOUNDS.maxZ,
    }),
    dispose,
  };
}
