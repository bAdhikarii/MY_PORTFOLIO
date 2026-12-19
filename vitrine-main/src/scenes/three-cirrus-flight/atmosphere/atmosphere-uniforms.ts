import { uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AtmosphereCloudsHandle, CameraMode, WeatherPreset, WeatherStyle } from '../types';
import type { WeatherMapData } from './cloud-noise';
import type { SkyPalette } from './sky-shader';

export const DEFAULT_CRUISE_ALT_M = 12_000;

export const NOISE_3D_SIZE = 96;
export const DETAIL_3D_SIZE = 64;
export const WEATHER_TEX_SIZE = 256;
export const WEATHER_WORLD_SPAN = 64_000;
export const INV_WEATHER_WORLD_SPAN = 1 / WEATHER_WORLD_SPAN;

export const EARTH_RADIUS_M = 6_371_000;
export const EARTH_CURVATURE_FACTOR = 0.5 / EARTH_RADIUS_M;
export const MAX_CLOUD_DIST = 110_000;
export const PRIMARY_MARCH_STEPS = 38;

export const CLOUD_RT_SCALE = 0.74;
export const MAX_CLOUD_RT_LONG_EDGE = 1280;

export const DEG2RAD = Math.PI / 180;

export interface AtmosphereUniforms {
  readonly uElapsed: THREE.UniformNode<'float'>;
  readonly uSunDir: THREE.UniformNode<'vec3'>;
  readonly uSunColor: THREE.UniformNode<'color'>;
  readonly uZenithColor: THREE.UniformNode<'color'>;
  readonly uMidSkyColor: THREE.UniformNode<'color'>;
  readonly uHorizonColor: THREE.UniformNode<'color'>;
  readonly uHorizonWarmColor: THREE.UniformNode<'color'>;
  readonly uCloudTopAmbient: THREE.UniformNode<'color'>;
  readonly uCloudBaseAmbient: THREE.UniformNode<'color'>;
  readonly uGroundBounceColor: THREE.UniformNode<'color'>;
  readonly uEarthHorizonDip: THREE.UniformNode<'float'>;
  readonly uCameraPos: THREE.UniformNode<'vec3'>;
  readonly uCamProjInv: THREE.UniformNode<'mat4'>;
  readonly uCamWorld: THREE.UniformNode<'mat4'>;
  readonly uPrevViewProj: THREE.UniformNode<'mat4'>;
  readonly uCloudBase: THREE.UniformNode<'float'>;
  readonly uCloudTop: THREE.UniformNode<'float'>;
  readonly uCloudCoverage: THREE.UniformNode<'float'>;
  readonly uCloudDensityMult: THREE.UniformNode<'float'>;
  readonly uCloudSigma: THREE.UniformNode<'float'>;
  readonly uWindOffset: THREE.UniformNode<'vec2'>;
  readonly uWindAdvectStep: THREE.UniformNode<'vec2'>;
  readonly uHeroClearPos: THREE.UniformNode<'vec2'>;
  readonly uImcCoreStrength: THREE.UniformNode<'float'>;
  readonly uImcNearStart: THREE.UniformNode<'float'>;
  readonly uLocalInCloud: THREE.UniformNode<'float'>;
  readonly uOvercastMix: THREE.UniformNode<'float'>;
  readonly uStormDarkening: THREE.UniformNode<'float'>;
  readonly uSunVisibility: THREE.UniformNode<'float'>;
  readonly uCirrusStrength: THREE.UniformNode<'float'>;
  readonly uAerialExtinction: THREE.UniformNode<'float'>;
  readonly uHeroClearance: THREE.UniformNode<'float'>;
  readonly uCloudsEnabled: THREE.UniformNode<'float'>;
  readonly uLightningPos: THREE.UniformNode<'vec3'>;
  readonly uLightningIntensity: THREE.UniformNode<'float'>;
  readonly uStrobePulse: THREE.UniformNode<'float'>;
  readonly uPortWingPos: THREE.UniformNode<'vec3'>;
  readonly uStbdWingPos: THREE.UniformNode<'vec3'>;
  readonly uVaporScroll: THREE.UniformNode<'vec3'>;
  readonly uAircraftFwd: THREE.UniformNode<'vec3'>;
  readonly uCockpitRainStrength: THREE.UniformNode<'float'>;
  readonly uAircraftSpeedNorm: THREE.UniformNode<'float'>;
  readonly uTemporalJitter: THREE.UniformNode<'float'>;
  readonly uHistoryValid: THREE.UniformNode<'float'>;
  readonly uMotionFactor: THREE.UniformNode<'float'>;
  readonly uCloudResolution: THREE.UniformNode<'vec2'>;
  readonly uCloudInvResolution: THREE.UniformNode<'vec2'>;
  readonly weatherTexture: THREE.DataTexture;
  readonly noise3DTexture: THREE.Data3DTexture;
  readonly detail3DTexture: THREE.Data3DTexture;
}

export interface ExtendedAtmosphereCloudsHandle extends AtmosphereCloudsHandle {
  readonly uniforms: AtmosphereUniforms;
}

export function createAtmosphereUniforms(params: {
  sunDirection: THREE.Vector3;
  palette: SkyPalette;
  initStyle: Readonly<WeatherStyle>;
  initCoverage: number;
  initWeather: WeatherPreset;
  initCamMode: CameraMode;
  initSpawnX: number;
  initSpawnZ: number;
  initAltMeters: number;
  weatherTexture: THREE.DataTexture;
  noise3DTexture: THREE.Data3DTexture;
  detail3DTexture: THREE.Data3DTexture;
}): AtmosphereUniforms {
  const {
    sunDirection,
    palette,
    initStyle,
    initCoverage,
    initWeather,
    initCamMode,
    initSpawnX,
    initSpawnZ,
    initAltMeters,
    weatherTexture,
    noise3DTexture,
    detail3DTexture,
  } = params;

  return {
    uElapsed: uniform(0),
    uSunDir: uniform(sunDirection.clone()),
    uSunColor: uniform(palette.sunColor.clone()),
    uZenithColor: uniform(palette.zenithColor.clone()),
    uMidSkyColor: uniform(palette.midSkyColor.clone()),
    uHorizonColor: uniform(palette.horizonColor.clone()),
    uHorizonWarmColor: uniform(palette.horizonWarmColor.clone()),
    uCloudTopAmbient: uniform(palette.cloudTopAmbient.clone()),
    uCloudBaseAmbient: uniform(palette.cloudBaseAmbient.clone()),
    uGroundBounceColor: uniform(palette.groundBounceColor.clone()),
    uEarthHorizonDip: uniform(Math.sqrt((2 * Math.max(0, initAltMeters)) / EARTH_RADIUS_M)),
    uCameraPos: uniform(new THREE.Vector3(initSpawnX, initAltMeters, initSpawnZ)),
    uCamProjInv: uniform(new THREE.Matrix4()),
    uCamWorld: uniform(new THREE.Matrix4()),
    uPrevViewProj: uniform(new THREE.Matrix4()),
    uCloudBase: uniform(initStyle.cloudBase),
    uCloudTop: uniform(initStyle.cloudTop),
    uCloudCoverage: uniform(
      THREE.MathUtils.clamp(
        initCoverage * initStyle.coverageScale + initStyle.coverageBias,
        0.06,
        0.98,
      ),
    ),
    uCloudDensityMult: uniform(initStyle.densityMultiplier),
    uCloudSigma: uniform(initStyle.extinctionSigma),
    uWindOffset: uniform(new THREE.Vector2(0, 0)),
    uWindAdvectStep: uniform(new THREE.Vector2(0, 0)),
    uHeroClearPos: uniform(new THREE.Vector2(initSpawnX, initSpawnZ)),
    uImcCoreStrength: uniform(initStyle.imcCoreStrength),
    uImcNearStart: uniform(initCamMode === 'cockpit' ? 3.4 : 14.8),
    uLocalInCloud: uniform(initWeather === 'imc-storm' ? 0.96 : 0.0),
    uOvercastMix: uniform(initStyle.overcastMix),
    uStormDarkening: uniform(initStyle.stormDarkening),
    uSunVisibility: uniform(initStyle.sunVisibility),
    uCirrusStrength: uniform(initStyle.cirrusStrength),
    uAerialExtinction: uniform(initStyle.aerialExtinction),
    uHeroClearance: uniform(initStyle.heroClearance),
    uCloudsEnabled: uniform(1.0),
    uLightningPos: uniform(new THREE.Vector3(initSpawnX, 10_800, initSpawnZ - 6200)),
    uLightningIntensity: uniform(0.0),
    uStrobePulse: uniform(0.0),
    uPortWingPos: uniform(new THREE.Vector3(initSpawnX - 5.8, initAltMeters, initSpawnZ)),
    uStbdWingPos: uniform(new THREE.Vector3(initSpawnX + 5.8, initAltMeters, initSpawnZ)),
    uVaporScroll: uniform(new THREE.Vector3(0, 0, 0)),
    uAircraftFwd: uniform(new THREE.Vector3(0, 0, -1)),
    uCockpitRainStrength: uniform(0.0),
    uAircraftSpeedNorm: uniform(0.85),
    uTemporalJitter: uniform(0.0),
    uHistoryValid: uniform(0.0),
    uMotionFactor: uniform(0.0),
    uCloudResolution: uniform(new THREE.Vector2(1280, 720)),
    uCloudInvResolution: uniform(new THREE.Vector2(1 / 1280, 1 / 720)),
    weatherTexture,
    noise3DTexture,
    detail3DTexture,
  };
}

export function sampleCloudDensityOnCpu(
  u: AtmosphereUniforms,
  weatherMap: WeatherMapData,
  x: number,
  y: number,
  z: number,
): number {
  const imcCore = u.uImcCoreStrength.value;
  if (u.uCloudsEnabled.value < 0.5) return 0;
  if (imcCore > 0.85) return 0.96;

  const base = u.uCloudBase.value;
  const top = u.uCloudTop.value;
  if (y < base - 100 || y > top + 100) return 0;

  const uCoord = (((x * INV_WEATHER_WORLD_SPAN + u.uWindOffset.value.x) % 1) + 1) % 1;
  const vCoord = (((z * INV_WEATHER_WORLD_SPAN + u.uWindOffset.value.y) % 1) + 1) % 1;
  const fx = uCoord * WEATHER_TEX_SIZE;
  const fy = vCoord * WEATHER_TEX_SIZE;
  const ix = Math.floor(fx) & (WEATHER_TEX_SIZE - 1);
  const iy = Math.floor(fy) & (WEATHER_TEX_SIZE - 1);
  const idx = (iy * WEATHER_TEX_SIZE + ix) * 4;

  const weatherR = (weatherMap.bytes[idx] ?? 0) / 255;
  const weatherG = (weatherMap.bytes[idx + 1] ?? 0) / 255;
  const weatherB = (weatherMap.bytes[idx + 2] ?? 0) / 255;

  const hRaw = (y - base) / Math.max(450, top - base);

  const dxHero = x - u.uHeroClearPos.value.x;
  const dzHero = z - u.uHeroClearPos.value.y;
  const heroDist = Math.hypot(dxHero, dzHero);
  const heroWindow = THREE.MathUtils.smoothstep(heroDist, 1100, 3400);
  const clearFactor = THREE.MathUtils.lerp(1.0, heroWindow, u.uHeroClearance.value);

  const baseLocalTop = THREE.MathUtils.lerp(
    weatherB,
    1.0,
    weatherG * (u.uStormDarkening.value * 0.55 + 0.22),
  );
  const localTop = THREE.MathUtils.lerp(baseLocalTop, 1.0, imcCore);
  const h = THREE.MathUtils.clamp(hRaw / Math.max(localTop, 0.22), 0, 1);

  const baseGrad = THREE.MathUtils.smoothstep(h, 0.0, 0.09);
  const topGrad = THREE.MathUtils.lerp(
    1.0 - THREE.MathUtils.smoothstep(h, 0.62, 1.0),
    1.0 - THREE.MathUtils.smoothstep(h, 0.76, 1.0),
    imcCore,
  );
  const heightProfile = baseGrad * topGrad;

  const synopticCov = THREE.MathUtils.clamp(
    weatherR * clearFactor + weatherG * (u.uStormDarkening.value * 0.34 + 0.1),
    0,
    1,
  );
  const baseCov = Math.max(synopticCov, imcCore * 0.96);
  const threshold = THREE.MathUtils.clamp(1.0 - u.uCloudCoverage.value, 0.05, 0.9);
  const cov = THREE.MathUtils.clamp((baseCov - threshold) / Math.max(1.0 - threshold, 0.1), 0, 1);

  return THREE.MathUtils.clamp(cov * heightProfile * 1.75, 0, 1);
}

export type SkyRadianceEvalFn = (
  rayDir: THREE.Node<'vec3'>,
  includeSunDisc: THREE.Node<'float'>,
  includeCirrus: THREE.Node<'float'>,
) => THREE.Node<'vec3'>;
