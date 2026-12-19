import { DisposableBag } from '@engine/core/disposable';
import { createProceduralSkyPMREM } from '@engine/three/atmosphere';
import { float, normalize, positionLocal } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { WEATHER_STYLES } from '../config/weather.presets';
import type { WeatherPreset, WeatherStyle } from '../types';
import type { SkyRadianceEvalFn } from './atmosphere-uniforms';
import type { SkyPalette } from './sky-shader';

export const SHADOW_HALF_EXTENT = 14;

export interface AtmosphereLightingRig {
  readonly skyDome: THREE.Mesh;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly lightningLight: THREE.PointLight;
  rebuildSkyPMREM(weather: WeatherPreset, sunEl: number, sunAz: number, nowSec: number): void;
  maybeRebuildSkyPMREM(weather: WeatherPreset, sunEl: number, sunAz: number, nowSec: number): void;
}

export function createAtmosphereLightingRig(params: {
  scene: THREE.Scene;
  renderer: THREE.WebGPURenderer;
  group: THREE.Group;
  disposables: DisposableBag;
  palette: SkyPalette;
  sunDirection: THREE.Vector3;
  evalSkyRadiance: SkyRadianceEvalFn;
}): AtmosphereLightingRig {
  const { scene, renderer, group, disposables, palette, sunDirection, evalSkyRadiance } = params;

  const skyGeo = disposables.track(new THREE.SphereGeometry(1, 56, 36));
  const skyMat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    }),
  );
  skyMat.colorNode = evalSkyRadiance(normalize(positionLocal), float(1.0), float(1.0));
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'PhysicalSkyDome';
  skyDome.scale.setScalar(280_000);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -100;
  group.add(skyDome);

  const sunLight = new THREE.DirectionalLight(palette.sunColor, palette.sunLightIntensity);
  sunLight.name = 'SunDirectionalLight';
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -SHADOW_HALF_EXTENT;
  sunLight.shadow.camera.right = SHADOW_HALF_EXTENT;
  sunLight.shadow.camera.top = SHADOW_HALF_EXTENT;
  sunLight.shadow.camera.bottom = -SHADOW_HALF_EXTENT;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 85;
  sunLight.shadow.normalBias = 0.024;
  sunLight.shadow.bias = -0.0002;
  sunLight.shadow.radius = 2.0;
  sunLight.position.copy(sunDirection).multiplyScalar(42);
  group.add(sunLight);
  group.add(sunLight.target);
  disposables.add(() => {
    sunLight.dispose();
  });

  const hemiLight = new THREE.HemisphereLight(
    palette.midSkyColor,
    palette.groundBounceColor,
    palette.hemiIntensity,
  );
  hemiLight.name = 'SkyHemisphereLight';
  group.add(hemiLight);
  disposables.add(() => {
    hemiLight.dispose();
  });

  const lightningLight = new THREE.PointLight('#a8d8ff', 0, 320, 1.35);
  lightningLight.name = 'StormLightningLight';
  lightningLight.castShadow = false;
  group.add(lightningLight);
  disposables.add(() => {
    lightningLight.dispose();
  });

  let currentEnvBag: DisposableBag | null = null;
  let lastPmremWeather: WeatherPreset | null = null;
  let lastPmremSunEl = -999;
  let lastPmremSunAz = -999;
  let lastPmremTime = -10;

  const rebuildSkyPMREM = (
    weather: WeatherPreset,
    sunEl: number,
    sunAz: number,
    nowSec: number,
  ) => {
    const prevBag = currentEnvBag;
    const nextBag = new DisposableBag();

    const style = WEATHER_STYLES[weather] ?? WEATHER_STYLES['golden-cumulus'];
    const keyDir: [number, number, number] = [sunDirection.x, sunDirection.y, sunDirection.z];
    const rimDir: [number, number, number] = [-sunDirection.x * 0.7, 0.55, -sunDirection.z * 0.7];
    const bounceDir: [number, number, number] = [sunDirection.x * 0.4, -0.35, sunDirection.z * 0.4];

    const envTex = createProceduralSkyPMREM(renderer, nextBag, {
      zenithColor: palette.zenithColor,
      horizonColor: palette.horizonColor,
      nadirColor: palette.groundBounceColor,
      keyColor: palette.sunColor,
      keyDirection: keyDir,
      keyIntensity: THREE.MathUtils.lerp(1.8, 8.5, style.sunVisibility),
      keySize: THREE.MathUtils.lerp(6.0, 3.0, style.sunVisibility),
      warmBounceColor: palette.horizonWarmColor,
      warmBounceDirection: bounceDir,
      warmBounceIntensity: THREE.MathUtils.lerp(0.9, 2.8, 1.0 - style.stormDarkening),
      rimColor: palette.midSkyColor,
      rimDirection: rimDir,
      rimIntensity: THREE.MathUtils.lerp(1.3, 3.2, 1.0 - style.stormDarkening * 0.5),
      sigma: THREE.MathUtils.lerp(0.026, 0.06, style.overcastMix),
    });

    scene.environment = envTex;
    currentEnvBag = nextBag;
    lastPmremWeather = weather;
    lastPmremSunEl = sunEl;
    lastPmremSunAz = sunAz;
    lastPmremTime = nowSec;

    if (prevBag) {
      prevBag.dispose();
    }
  };

  disposables.add(() => {
    if (currentEnvBag) {
      if (scene.environment) {
        scene.environment = null;
      }
      currentEnvBag.dispose();
      currentEnvBag = null;
    }
  });

  const maybeRebuildSkyPMREM = (
    weather: WeatherPreset,
    sunEl: number,
    sunAz: number,
    nowSec: number,
  ) => {
    const sunDelta = Math.abs(sunEl - lastPmremSunEl) + Math.abs(sunAz - lastPmremSunAz);
    const weatherChanged = weather !== lastPmremWeather;
    if ((weatherChanged || sunDelta > 6.0) && nowSec - lastPmremTime >= 0.45) {
      rebuildSkyPMREM(weather, sunEl, sunAz, nowSec);
    }
  };

  return {
    skyDome,
    sunLight,
    hemiLight,
    lightningLight,
    rebuildSkyPMREM,
    maybeRebuildSkyPMREM,
  };
}

export function blendWeatherStyleInPlace(
  currentStyle: WeatherStyle,
  targetStyle: Readonly<WeatherStyle>,
  effectiveTargetTop: number,
  dt: number,
): void {
  const blend = 1.0 - Math.exp(-dt * 3.4);
  const lerpNum = (a: number, b: number) => a + (b - a) * blend;

  currentStyle.cloudBase = lerpNum(currentStyle.cloudBase, targetStyle.cloudBase);
  currentStyle.cloudTop = lerpNum(currentStyle.cloudTop, effectiveTargetTop);
  currentStyle.coverageBias = lerpNum(currentStyle.coverageBias, targetStyle.coverageBias);
  currentStyle.coverageScale = lerpNum(currentStyle.coverageScale, targetStyle.coverageScale);
  currentStyle.densityMultiplier = lerpNum(
    currentStyle.densityMultiplier,
    targetStyle.densityMultiplier,
  );
  currentStyle.extinctionSigma = lerpNum(currentStyle.extinctionSigma, targetStyle.extinctionSigma);
  currentStyle.overcastMix = lerpNum(currentStyle.overcastMix, targetStyle.overcastMix);
  currentStyle.stormDarkening = lerpNum(currentStyle.stormDarkening, targetStyle.stormDarkening);
  currentStyle.sunVisibility = lerpNum(currentStyle.sunVisibility, targetStyle.sunVisibility);
  currentStyle.cirrusStrength = lerpNum(currentStyle.cirrusStrength, targetStyle.cirrusStrength);
  currentStyle.aerialExtinction = lerpNum(
    currentStyle.aerialExtinction,
    targetStyle.aerialExtinction,
  );
  currentStyle.rainIntensity = lerpNum(currentStyle.rainIntensity, targetStyle.rainIntensity);
  currentStyle.rainWetness = lerpNum(currentStyle.rainWetness, targetStyle.rainWetness);
  currentStyle.windSpeedX = lerpNum(currentStyle.windSpeedX, targetStyle.windSpeedX);
  currentStyle.windSpeedZ = lerpNum(currentStyle.windSpeedZ, targetStyle.windSpeedZ);
  currentStyle.heroClearance = lerpNum(currentStyle.heroClearance, targetStyle.heroClearance);
  currentStyle.sunIntensityScale = lerpNum(
    currentStyle.sunIntensityScale,
    targetStyle.sunIntensityScale,
  );
  currentStyle.hemiIntensityScale = lerpNum(
    currentStyle.hemiIntensityScale,
    targetStyle.hemiIntensityScale,
  );
  currentStyle.imcCoreStrength = lerpNum(currentStyle.imcCoreStrength, targetStyle.imcCoreStrength);
}
