import { taperAltitude } from './dem-stitcher';
import { cameraPosition, clamp, color, exp, float, length, mix, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { SPAWN, WORLD_ATLAS_BOUNDS } from '../config/regions.catalog';
import type {
  AerialPerspectiveApplyFn,
  CloudShadowSampleFn,
  TerrainWorldHandle,
  TerrainWorldUpdateInput,
} from '../types';
import { createAtlasStreamer } from './atlas-streamer';
import { clampCPU, alpineMask, fallbackGeoElevation } from './geo-math';
import { createOceanMaterial } from './ocean-shader';
import { createTerrainDemSamplers, type TerrainShaderUniforms } from './terrain-dem-sampler';
import { createClipmapGeometry, createPolarOceanGeometry } from './terrain-geometry';
import { createTerrainMaterial } from './terrain-shader';
import { CLIPMAP_FORWARD_BIAS_M, DETAIL_WINDOW_METERS, OPEN_OCEAN_BED_Y } from './world-constants';

export interface TerrainWorldOptions {
  applyAerialPerspective?: AerialPerspectiveApplyFn;
  sampleCloudShadow?: CloudShadowSampleFn;
}

let activeElevationSampler: ((x: number, z: number) => number) | null = null;

export function sampleTerrainHeight(x: number, z: number): number {
  if (activeElevationSampler) {
    return activeElevationSampler(x, z);
  }
  const mask = alpineMask(x, z);
  return mask === 0 ? OPEN_OCEAN_BED_Y : taperAltitude(fallbackGeoElevation(x, z), mask);
}

function resolveSpawnHeadingNear(x: number, z: number) {
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) >= 4200) return null;
  return { fx: -Math.sin(SPAWN.yaw), fz: -Math.cos(SPAWN.yaw) };
}

export function createTerrainWorld(options: TerrainWorldOptions = {}): TerrainWorldHandle {
  const applyAerialPerspective: AerialPerspectiveApplyFn =
    options.applyAerialPerspective ??
    ((surfaceColor, worldPos) => {
      const dist = length(worldPos.sub(cameraPosition));
      const haze = float(1.0).sub(exp(dist.mul(-0.000_014)));
      return mix(surfaceColor, color('#7fa8d4'), clamp(haze, float(0.0), float(0.92)));
    });

  const sampleCloudShadow: CloudShadowSampleFn = options.sampleCloudShadow ?? (() => float(1.0));
  const initSpawn = SPAWN;

  let acFwdX = -Math.sin(initSpawn.yaw);
  let acFwdZ = -Math.cos(initSpawn.yaw);
  let lastAcX: number = initSpawn.x;
  let lastAcZ: number = initSpawn.z;
  let hasPrevAc = false;
  let disposed = false;

  const uDetailBounds = uniform(
    new THREE.Vector4(
      initSpawn.x - DETAIL_WINDOW_METERS * 0.5,
      initSpawn.z - DETAIL_WINDOW_METERS * 0.5,
      1.0 / DETAIL_WINDOW_METERS,
      0.0,
    ),
  );

  const atlas = createAtlasStreamer(uDetailBounds);
  uDetailBounds.value.set(
    atlas.initialDetailCenterX - DETAIL_WINDOW_METERS * 0.5,
    atlas.initialDetailCenterZ - DETAIL_WINDOW_METERS * 0.5,
    1.0 / DETAIL_WINDOW_METERS,
    0.0,
  );

  activeElevationSampler = atlas.sampleElevation;

  const shaderUniforms: TerrainShaderUniforms = {
    uElapsed: uniform(0.0),
    uCamXZ: uniform(
      new THREE.Vector2(
        initSpawn.x + acFwdX * CLIPMAP_FORWARD_BIAS_M,
        initSpawn.z + acFwdZ * CLIPMAP_FORWARD_BIAS_M,
      ),
    ),
    uSunDir: uniform(new THREE.Vector3(-0.56, 0.27, -0.78).normalize()),
    uSunColor: uniform(new THREE.Color('#ffd39e')),
    uSkyColor: uniform(new THREE.Color('#5a8bc8')),
    uRainWetness: uniform(0.0),
    uWindStrength: uniform(0.85),
    uLightningFlash: uniform(0.0),
    uBaseBounds: uniform(
      new THREE.Vector4(
        WORLD_ATLAS_BOUNDS.minX,
        WORLD_ATLAS_BOUNDS.minZ,
        1.0 / WORLD_ATLAS_BOUNDS.sizeMeters,
        1.0,
      ),
    ),
    uDetailBounds,
  };

  const samplers = createTerrainDemSamplers(
    atlas.baseDemTex,
    atlas.detailDemTex,
    shaderUniforms.uBaseBounds,
    shaderUniforms.uDetailBounds,
  );

  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'RealEarthTerrainAndOceanGroup';

  const clipmapGeo = createClipmapGeometry();
  const terrainMat = createTerrainMaterial({
    uniforms: shaderUniforms,
    samplers,
    baseColorTex: atlas.baseColorTex,
    detailColorTex: atlas.detailColorTex,
    applyAerialPerspective,
    sampleCloudShadow,
  });
  const terrainMesh = new THREE.Mesh(clipmapGeo, terrainMat);
  terrainMesh.name = 'RealEarthTerrainClipmap';
  terrainMesh.frustumCulled = false;
  terrainGroup.add(terrainMesh);

  const oceanGeo = createPolarOceanGeometry();
  const oceanMat = createOceanMaterial({
    uniforms: shaderUniforms,
    samplers,
    applyAerialPerspective,
    sampleCloudShadow,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'EndlessOpticalOceanHorizon';
  oceanMesh.frustumCulled = false;
  terrainGroup.add(oceanMesh);

  const update = (input: TerrainWorldUpdateInput): void => {
    if (disposed) return;

    const acX = input.aircraftPos.x;
    const acZ = input.aircraftPos.z;
    const camX = input.cameraPos.x;
    const camZ = input.cameraPos.z;

    let warpedThisFrame = false;
    if (!hasPrevAc) {
      hasPrevAc = true;
      const spFwd = resolveSpawnHeadingNear(acX, acZ);
      if (spFwd) {
        acFwdX = spFwd.fx;
        acFwdZ = spFwd.fz;
      }
    } else {
      const stepDx = acX - lastAcX;
      const stepDz = acZ - lastAcZ;
      const stepDist = Math.hypot(stepDx, stepDz);
      if (stepDist > 1_200) {
        warpedThisFrame = true;
        const spFwd = resolveSpawnHeadingNear(acX, acZ);
        if (spFwd) {
          acFwdX = spFwd.fx;
          acFwdZ = spFwd.fz;
        } else {
          const cdx = acX - camX;
          const cdz = acZ - camZ;
          const cLen = Math.hypot(cdx, cdz);
          if (cLen > 2.5) {
            acFwdX = cdx / cLen;
            acFwdZ = cdz / cLen;
          }
        }
      } else if (stepDist > 0.04) {
        const vx = stepDx / stepDist;
        const vz = stepDz / stepDist;
        const blend = 1.0 - Math.exp(-3.5 * Math.max(input.dt, 0.001));
        const nx = acFwdX + (vx - acFwdX) * blend;
        const nz = acFwdZ + (vz - acFwdZ) * blend;
        const nLen = Math.hypot(nx, nz);
        if (nLen > 1e-4) {
          acFwdX = nx / nLen;
          acFwdZ = nz / nLen;
        }
      }
    }
    lastAcX = acX;
    lastAcZ = acZ;

    let camLookX = acFwdX;
    let camLookZ = acFwdZ;
    const camToAcX = acX - camX;
    const camToAcZ = acZ - camZ;
    const camToAcLen = Math.hypot(camToAcX, camToAcZ);
    if (camToAcLen > 3.5) {
      camLookX = camToAcX / camToAcLen;
      camLookZ = camToAcZ / camToAcLen;
    }

    shaderUniforms.uElapsed.value = input.elapsed;
    shaderUniforms.uCamXZ.value.set(
      camX + camLookX * CLIPMAP_FORWARD_BIAS_M,
      camZ + camLookZ * CLIPMAP_FORWARD_BIAS_M,
    );
    shaderUniforms.uSunDir.value.copy(input.sunDirection).normalize();
    shaderUniforms.uSunColor.value.copy(input.sunColor);
    shaderUniforms.uSkyColor.value.copy(input.skyColor);
    shaderUniforms.uRainWetness.value = clampCPU(input.rainWetness, 0.0, 1.0);
    shaderUniforms.uWindStrength.value = Math.max(0.25, input.windStrength);
    shaderUniforms.uLightningFlash.value = Math.max(0.0, input.lightningFlash);

    const oceanSnap = 256.0;
    oceanMesh.position.set(
      Math.floor(camX / oceanSnap) * oceanSnap,
      0.0,
      Math.floor(camZ / oceanSnap) * oceanSnap,
    );

    atlas.updateStreaming(acX, acZ, acFwdX, acFwdZ, warpedThisFrame);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    atlas.dispose();
    if (activeElevationSampler === atlas.sampleElevation) {
      activeElevationSampler = null;
    }
    clipmapGeo.dispose();
    terrainMat.dispose();
    oceanGeo.dispose();
    oceanMat.dispose();
    terrainGroup.clear();
  };

  return {
    terrainGroup,
    readyPromise: atlas.readyPromise,
    setTerrainVisible: (visible) => {
      terrainMesh.visible = visible;
    },
    setOceanVisible: (visible) => {
      oceanMesh.visible = visible;
    },
    sampleElevation: atlas.sampleElevation,
    getTileStats: () => atlas.getTileStats(),
    getSatelliteMapSource: atlas.getSatelliteMapSource,
    update,
    dispose,
  };
}
