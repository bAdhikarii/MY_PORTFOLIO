import { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { DEFAULT_CIRRUS_PARAMS } from '../config/constants';
import { SPAWN } from '../config/regions.catalog';
import { WEATHER_STYLES } from '../config/weather.presets';
import type {
  AtmosphereUpdateInput,
  CameraMode,
  CirrusParams,
  CloudShadowSampleFn,
  WeatherPreset,
  WeatherStyle,
} from '../types';
import {
  blendWeatherStyleInPlace,
  createAtmosphereLightingRig,
  SHADOW_HALF_EXTENT,
} from './atmosphere-rig';
import {
  createAtmosphereUniforms,
  DEFAULT_CRUISE_ALT_M,
  EARTH_RADIUS_M,
  INV_WEATHER_WORLD_SPAN,
  sampleCloudDensityOnCpu,
  type AtmosphereUniforms,
  type ExtendedAtmosphereCloudsHandle,
} from './atmosphere-uniforms';
import { buildCloudCompositeNode } from './cloud-composite-shader';
import {
  createCloudDetail3DTexture,
  createCloudNoise3DTexture,
  createWeatherMapTexture,
} from './cloud-noise';
import { VolumetricCloudTemporalNode } from './cloud-raymarch-pass';
import { createCloudVaporVolume, createRainVolume } from './precipitation';
import {
  computeSunDirection,
  createAerialPerspectiveFn,
  createSkyPalette,
  createSkyRadianceEval,
  sampleCloudShadowNode,
  updateSkyPalette,
} from './sky-shader';

export type { AtmosphereUniforms, ExtendedAtmosphereCloudsHandle };

export function createAtmosphereClouds(
  scene: THREE.Scene,
  renderer: THREE.WebGPURenderer,
  initialParams: Partial<CirrusParams> = {},
): ExtendedAtmosphereCloudsHandle {
  const disposables = new DisposableBag();
  const group = new THREE.Group();
  group.name = 'CirrusAtmosphereGroup';

  const initWeather: WeatherPreset = initialParams.weather ?? DEFAULT_CIRRUS_PARAMS.weather;
  const initSunEl = initialParams.sunElevation ?? DEFAULT_CIRRUS_PARAMS.sunElevation;
  const initSunAz = initialParams.sunAzimuth ?? DEFAULT_CIRRUS_PARAMS.sunAzimuth;
  const initCoverage = initialParams.cloudCoverage ?? DEFAULT_CIRRUS_PARAMS.cloudCoverage;
  const initCamMode: CameraMode = initialParams.cameraMode ?? DEFAULT_CIRRUS_PARAMS.cameraMode;
  const initSpawn = SPAWN;
  const initAltMeters = DEFAULT_CRUISE_ALT_M;

  const noise3DTexture = disposables.track(createCloudNoise3DTexture());
  const detail3DTexture = disposables.track(createCloudDetail3DTexture());
  const weatherMap = createWeatherMapTexture();
  disposables.track(weatherMap.texture);

  const sunDirection = computeSunDirection(initSunEl, initSunAz, new THREE.Vector3());
  const initStyle = WEATHER_STYLES[initWeather] ?? WEATHER_STYLES['golden-cumulus'];
  const palette = createSkyPalette();
  updateSkyPalette(
    palette,
    initSunEl,
    initAltMeters,
    initStyle.overcastMix,
    initStyle.stormDarkening,
    initStyle.sunIntensityScale,
    initStyle.hemiIntensityScale,
  );

  const uniforms = createAtmosphereUniforms({
    sunDirection,
    palette,
    initStyle,
    initCoverage,
    initWeather,
    initCamMode,
    initSpawnX: initSpawn.x,
    initSpawnZ: initSpawn.z,
    initAltMeters,
    weatherTexture: weatherMap.texture,
    noise3DTexture,
    detail3DTexture,
  });

  const evalSkyRadiance = createSkyRadianceEval(uniforms);
  const rig = createAtmosphereLightingRig({
    scene,
    renderer,
    group,
    disposables,
    palette,
    sunDirection,
    evalSkyRadiance,
  });

  const rainVolume = createRainVolume(
    disposables,
    uniforms.uElapsed,
    uniforms.uCameraPos,
    uniforms.uStrobePulse,
    uniforms.uLocalInCloud,
  );
  group.add(rainVolume.mesh);

  const vaporVolume = createCloudVaporVolume(disposables, uniforms);
  group.add(vaporVolume.mesh);

  scene.add(group);
  disposables.add(() => {
    scene.remove(group);
  });

  rig.rebuildSkyPMREM(initWeather, initSunEl, initSunAz, 0);

  const applyAerialPerspective = createAerialPerspectiveFn(uniforms);
  const sampleCloudShadow: CloudShadowSampleFn = (worldPosXZ) =>
    sampleCloudShadowNode(worldPosXZ, uniforms);

  const currentStyle: WeatherStyle = { ...initStyle };
  let curRainIntensity = initStyle.rainIntensity;
  let curRainWetness = initStyle.rainWetness;
  let curWindSpeedX = initStyle.windSpeedX;
  let curWindSpeedZ = initStyle.windSpeedZ;
  let windAccX = 0;
  let windAccZ = 0;

  let temporalNode: VolumetricCloudTemporalNode | null = null;
  let temporalFrameIndex = 0;
  let hasPrevCamera = false;
  let lastCameraMode: CameraMode = initCamMode;
  let lastWeather: WeatherPreset = initWeather;
  let lastCloudsVisible = true;
  let localInCloudSmooth = initWeather === 'imc-storm' ? 0.96 : 0.0;
  const heroClearAnchorXZ = new THREE.Vector2(initSpawn.x, initSpawn.z);

  const _camPos = new THREE.Vector3();
  const _prevCamPos = new THREE.Vector3();
  const _camFwd = new THREE.Vector3();
  const _prevCamFwd = new THREE.Vector3();
  const _shadowTarget = new THREE.Vector3();
  const _currViewProj = new THREE.Matrix4();

  const resetTemporalHistory = (): void => {
    hasPrevCamera = false;
    uniforms.uHistoryValid.value = 0.0;
    temporalNode?.requestHistoryReset();
  };

  const createVolumetricCloudCompositeNode = (
    sceneColorNode: THREE.Node<'vec4'>,
    sceneDepthNode: THREE.Node<'float'>,
    camera: THREE.PerspectiveCamera,
  ): THREE.Node<'vec4'> => {
    camera.updateMatrixWorld();
    uniforms.uCamProjInv.value.copy(camera.projectionMatrixInverse);
    uniforms.uCamWorld.value.copy(camera.matrixWorld);
    camera.getWorldPosition(uniforms.uCameraPos.value);
    _currViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    uniforms.uPrevViewProj.value.copy(_currViewProj);

    const cloudPassNode = new VolumetricCloudTemporalNode(
      uniforms,
      sceneDepthNode,
      evalSkyRadiance,
    );
    temporalNode = cloudPassNode;
    disposables.add(() => {
      if (temporalNode === cloudPassNode) {
        temporalNode = null;
      }
      cloudPassNode.dispose();
    });

    return buildCloudCompositeNode({
      u: uniforms,
      sceneColorNode,
      sceneDepthNode,
      resolvedCloudTex: cloudPassNode.getResolvedTextureNode(),
      rawMetaTex: cloudPassNode.getMetaTextureNode(),
    });
  };

  const updateCloudPass = (
    _renderer: THREE.WebGPURenderer,
    camera: THREE.PerspectiveCamera,
    _sceneDepthTexture?: THREE.Texture | null,
  ): void => {
    camera.updateMatrixWorld();
    uniforms.uCamProjInv.value.copy(camera.projectionMatrixInverse);
    uniforms.uCamWorld.value.copy(camera.matrixWorld);
    camera.getWorldPosition(uniforms.uCameraPos.value);
  };

  const sampleCloudDensityCPU = (x: number, y: number, z: number, _elapsed: number): number =>
    sampleCloudDensityOnCpu(uniforms, weatherMap, x, y, z);

  const update = (input: AtmosphereUpdateInput): void => {
    const dt = Math.min(Math.max(input.dt, 0), 0.1);
    uniforms.uElapsed.value = input.elapsed;

    const velX = input.aircraftVel.x;
    const velY = input.aircraftVel.y;
    const velZ = input.aircraftVel.z;
    const horizSpeed = Math.hypot(velX, velZ);
    const fwdX = horizSpeed > 1.0 ? velX / horizSpeed : -0.25;
    const fwdZ = horizSpeed > 1.0 ? velZ / horizSpeed : -0.968;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const weatherKey: WeatherPreset = input.weather;
    const isImcStorm = weatherKey === 'imc-storm';
    const isCockpit: boolean = input.cameraMode === 'cockpit';
    uniforms.uImcNearStart.value = isCockpit ? 3.4 : 14.8;

    const weatherChangedJump = weatherKey !== lastWeather;
    const discreteJump =
      input.cameraMode !== lastCameraMode ||
      weatherChangedJump ||
      input.cloudsVisible !== lastCloudsVisible;

    if (discreteJump) {
      lastCameraMode = input.cameraMode;
      lastWeather = weatherKey;
      lastCloudsVisible = input.cloudsVisible;

      if (weatherChangedJump) {
        const nextStyle = WEATHER_STYLES[weatherKey] ?? WEATHER_STYLES['golden-cumulus'];
        Object.assign(currentStyle, nextStyle);
        localInCloudSmooth = isImcStorm ? 0.96 : 0.0;
      }
      resetTemporalHistory();
    }

    uniforms.uHeroClearPos.value.copy(heroClearAnchorXZ);

    const targetStyle = WEATHER_STYLES[weatherKey] ?? WEATHER_STYLES['golden-cumulus'];
    const highCovTurretLift =
      weatherKey === 'golden-cumulus'
        ? THREE.MathUtils.smoothstep(input.cloudCoverage, 0.72, 0.95) * 3000
        : 0;
    blendWeatherStyleInPlace(
      currentStyle,
      targetStyle,
      targetStyle.cloudTop + highCovTurretLift,
      dt,
    );

    curWindSpeedX = currentStyle.windSpeedX;
    curWindSpeedZ = currentStyle.windSpeedZ;

    const stepWindX = curWindSpeedX * dt;
    const stepWindZ = curWindSpeedZ * dt;
    windAccX += stepWindX * INV_WEATHER_WORLD_SPAN;
    windAccZ += stepWindZ * INV_WEATHER_WORLD_SPAN;
    uniforms.uWindOffset.value.set(windAccX % 1, windAccZ % 1);
    uniforms.uWindAdvectStep.value.set(stepWindX * 0.48, stepWindZ * 0.48);

    uniforms.uAircraftFwd.value.set(fwdX, 0, fwdZ);
    uniforms.uPortWingPos.value.set(
      input.aircraftPos.x - rightX * 5.84,
      input.aircraftPos.y + 0.15,
      input.aircraftPos.z - rightZ * 5.84,
    );
    uniforms.uStbdWingPos.value.set(
      input.aircraftPos.x + rightX * 5.84,
      input.aircraftPos.y + 0.15,
      input.aircraftPos.z + rightZ * 5.84,
    );

    const relFlowX = curWindSpeedX * 0.45 - velX * 0.55;
    const relFlowZ = curWindSpeedZ * 0.45 - velZ * 0.55;
    uniforms.uVaporScroll.value.x = (uniforms.uVaporScroll.value.x + relFlowX * dt) % 4096;
    uniforms.uVaporScroll.value.y = (uniforms.uVaporScroll.value.y - 2.6 * dt) % 4096;
    uniforms.uVaporScroll.value.z = (uniforms.uVaporScroll.value.z + relFlowZ * dt) % 4096;

    const strobeCycle = ((input.elapsed % 1.35) + 1.35) % 1.35;
    let strobeEnv = 0.0;
    if (strobeCycle < 0.09) {
      strobeEnv = strobeCycle < 0.045 ? 1.0 : Math.exp(-(strobeCycle - 0.045) / 0.015);
    }
    uniforms.uStrobePulse.value = strobeEnv;

    input.camera.updateMatrixWorld();
    input.camera.getWorldPosition(_camPos);
    input.camera.getWorldDirection(_camFwd);

    if (hasPrevCamera) {
      uniforms.uPrevViewProj.value.copy(_currViewProj);
      const jumpDist = _camPos.distanceTo(_prevCamPos);
      const fwdDot = THREE.MathUtils.clamp(_camFwd.dot(_prevCamFwd), -1, 1);
      const rotDeltaRad = Math.acos(fwdDot);
      if (jumpDist > 120.0 || rotDeltaRad > 0.45) {
        resetTemporalHistory();
      } else {
        uniforms.uMotionFactor.value = THREE.MathUtils.clamp(rotDeltaRad / 0.09, 0.0, 1.0);
      }
    } else {
      uniforms.uMotionFactor.value = 0.0;
    }

    _currViewProj.multiplyMatrices(input.camera.projectionMatrix, input.camera.matrixWorldInverse);
    if (!hasPrevCamera) {
      uniforms.uPrevViewProj.value.copy(_currViewProj);
      hasPrevCamera = true;
    }
    _prevCamPos.copy(_camPos);
    _prevCamFwd.copy(_camFwd);

    if (dt > 0) {
      temporalFrameIndex = (temporalFrameIndex + 1) & 15;
    }
    uniforms.uTemporalJitter.value = temporalFrameIndex;

    uniforms.uCameraPos.value.copy(_camPos);
    uniforms.uCamProjInv.value.copy(input.camera.projectionMatrixInverse);
    uniforms.uCamWorld.value.copy(input.camera.matrixWorld);

    const altMeters = Math.max(0, _camPos.y);
    uniforms.uEarthHorizonDip.value = Math.sqrt((2 * altMeters) / EARTH_RADIUS_M);

    rig.skyDome.position.copy(_camPos);
    const domeScale = Math.max(120_000, Math.min(input.camera.far * 0.85, 310_000));
    rig.skyDome.scale.setScalar(domeScale);

    computeSunDirection(input.sunElevation, input.sunAzimuth, sunDirection);
    uniforms.uSunDir.value.copy(sunDirection);

    uniforms.uCloudBase.value = currentStyle.cloudBase;
    uniforms.uCloudTop.value = currentStyle.cloudTop;
    uniforms.uCloudCoverage.value = THREE.MathUtils.clamp(
      input.cloudCoverage * currentStyle.coverageScale + currentStyle.coverageBias,
      0.06,
      0.98,
    );
    uniforms.uCloudDensityMult.value = currentStyle.densityMultiplier;
    uniforms.uCloudSigma.value = currentStyle.extinctionSigma;
    uniforms.uImcCoreStrength.value = currentStyle.imcCoreStrength;
    uniforms.uStormDarkening.value = currentStyle.stormDarkening;
    uniforms.uHeroClearance.value = currentStyle.heroClearance;
    uniforms.uCloudsEnabled.value = input.cloudsVisible ? 1.0 : 0.0;

    const rawLocalInCloud = input.cloudsVisible
      ? sampleCloudDensityCPU(_camPos.x, _camPos.y, _camPos.z, input.elapsed)
      : 0;
    const imcBlend = 1.0 - Math.exp(-dt * 5.8);
    localInCloudSmooth = localInCloudSmooth + (rawLocalInCloud - localInCloudSmooth) * imcBlend;
    uniforms.uLocalInCloud.value = localInCloudSmooth;

    curRainIntensity = currentStyle.rainIntensity;
    curRainWetness = currentStyle.rainWetness;

    updateSkyPalette(
      palette,
      input.sunElevation,
      altMeters,
      currentStyle.overcastMix,
      currentStyle.stormDarkening,
      currentStyle.sunIntensityScale,
      currentStyle.hemiIntensityScale,
    );

    uniforms.uSunColor.value.copy(palette.sunColor);
    uniforms.uZenithColor.value.copy(palette.zenithColor);
    uniforms.uMidSkyColor.value.copy(palette.midSkyColor);
    uniforms.uHorizonColor.value.copy(palette.horizonColor);
    uniforms.uHorizonWarmColor.value.copy(palette.horizonWarmColor);
    uniforms.uCloudTopAmbient.value.copy(palette.cloudTopAmbient);
    uniforms.uCloudBaseAmbient.value.copy(palette.cloudBaseAmbient);
    uniforms.uGroundBounceColor.value.copy(palette.groundBounceColor);

    uniforms.uOvercastMix.value = currentStyle.overcastMix;
    uniforms.uStormDarkening.value = currentStyle.stormDarkening;
    uniforms.uSunVisibility.value = currentStyle.sunVisibility;
    uniforms.uCirrusStrength.value = currentStyle.cirrusStrength;
    uniforms.uAerialExtinction.value = currentStyle.aerialExtinction;
    uniforms.uLightningIntensity.value = 0;

    const texelWorld = (SHADOW_HALF_EXTENT * 2) / 2048;
    _shadowTarget.set(
      Math.round(input.aircraftPos.x / texelWorld) * texelWorld,
      Math.round(input.aircraftPos.y / texelWorld) * texelWorld,
      Math.round(input.aircraftPos.z / texelWorld) * texelWorld,
    );
    rig.sunLight.target.position.copy(_shadowTarget);
    rig.sunLight.position.copy(_shadowTarget).addScaledVector(sunDirection, 42);
    rig.sunLight.target.updateMatrixWorld();
    rig.sunLight.color.copy(palette.sunColor);
    const imcSunAtten = 1.0 - THREE.MathUtils.clamp(localInCloudSmooth * 0.88, 0, 0.88);
    rig.sunLight.intensity = palette.sunLightIntensity * imcSunAtten;

    rig.hemiLight.color.copy(palette.midSkyColor);
    rig.hemiLight.groundColor.copy(palette.groundBounceColor);
    const imcHemiAtten = 1.0 - THREE.MathUtils.clamp(localInCloudSmooth * 0.46, 0, 0.46);
    rig.hemiLight.intensity = palette.hemiIntensity * imcHemiAtten;

    rig.lightningLight.intensity = 0;

    const exteriorPrecipMask = isImcStorm
      ? 1.0
      : THREE.MathUtils.clamp(localInCloudSmooth * 1.85, 0.0, 1.0);
    const effectiveExteriorRain = curRainIntensity * (isCockpit ? 1.0 : exteriorPrecipMask);
    const showRainParticles = input.weatherFxVisible && effectiveExteriorRain > 0.04;
    rainVolume.mesh.visible = showRainParticles;
    if (showRainParticles) {
      rainVolume.uRainOpacity.value = effectiveExteriorRain;
      const relX = THREE.MathUtils.clamp(
        curWindSpeedX * 0.35 - input.aircraftVel.x * 0.45,
        -48,
        48,
      );
      const relY = THREE.MathUtils.clamp(-11.5 - input.aircraftVel.y * 0.35, -36, -5);
      const relZ = THREE.MathUtils.clamp(
        curWindSpeedZ * 0.35 - input.aircraftVel.z * 0.45,
        -48,
        48,
      );
      rainVolume.uStreakVel.value.set(relX, relY, relZ);
      rainVolume.uMinCamDist.value = isCockpit ? 3.3 : 2.6;
    } else {
      rainVolume.uRainOpacity.value = 0;
    }

    const showVaporShreds =
      input.cloudsVisible && input.weatherFxVisible && localInCloudSmooth >= 0.12;
    vaporVolume.mesh.visible = showVaporShreds;
    if (showVaporShreds) {
      vaporVolume.uVaporOpacity.value = THREE.MathUtils.smoothstep(localInCloudSmooth, 0.12, 0.65);
      vaporVolume.uVaporVel.value.set(
        curWindSpeedX * 0.45 - velX,
        -2.4 - velY,
        curWindSpeedZ * 0.45 - velZ,
      );
      vaporVolume.uVaporMinDist.value = isCockpit ? 4.2 : 15.8;
    } else {
      vaporVolume.uVaporOpacity.value = 0;
    }

    const cockpitWetStrength =
      input.weatherFxVisible && isCockpit
        ? Math.max(curRainIntensity, localInCloudSmooth * 0.85)
        : 0.0;
    uniforms.uCockpitRainStrength.value = cockpitWetStrength > 0.02 ? cockpitWetStrength : 0.0;
    uniforms.uAircraftSpeedNorm.value = THREE.MathUtils.clamp(
      input.aircraftVel.length() / 108.0,
      0.25,
      1.35,
    );

    rig.maybeRebuildSkyPMREM(weatherKey, input.sunElevation, input.sunAzimuth, input.elapsed);
  };

  return {
    group,
    sunLight: rig.sunLight,
    hemiLight: rig.hemiLight,
    lightningLight: rig.lightningLight,
    sunDirection,
    uniforms,
    applyAerialPerspective,
    sampleCloudShadow,
    createVolumetricCloudCompositeNode,
    updateCloudPass,
    resetTemporalHistory,
    sampleCloudDensityCPU,
    getLightningFlashIntensity: () => 0,
    getRainIntensity: () => curRainIntensity,
    getRainWetness: () => curRainWetness,
    getSunColor: () => palette.sunColor,
    getSkyColor: () => palette.midSkyColor,
    getWindStrength: () => Math.hypot(curWindSpeedX, curWindSpeedZ) / 45.0,
    update,
    dispose: () => {
      disposables.dispose();
    },
  };
}
