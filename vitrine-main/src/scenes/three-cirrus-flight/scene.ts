import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { precompileSceneAsync, yieldToMain } from '@engine/three/asset-loader';
import type { ThreeWebGPUContext, ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { convertToTexture, pass } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createAtmosphereClouds } from './atmosphere/atmosphere-system';
import { createFlightAudio } from './audio/flight-audio';
import { createG1000Avionics } from './avionics/g1000-system';
import {
  applyAircraftWetnessAndCanopyLook,
  finalizeAircraftAssembly,
  registerCockpitInteractions,
  startAircraftAssetFetches,
} from './simulation/cockpit-interactions';
import { createFlightDynamics } from './simulation/flight-dynamics';
import {
  buildCirrusLayerToggles,
  createFlightSyncCallbacks,
  createSceneDirector,
  type SceneDirectorState,
} from './simulation/scene-director';
import type {
  CirrusParams,
  CirrusSceneInternalHandle,
  CockpitToastEvent,
  CreateCirrusSceneCallbacks,
} from './types';
import { createTerrainWorld } from './world/terrain-world';

export type { CirrusSceneInternalHandle, CockpitToastEvent, CreateCirrusSceneCallbacks };

export async function createCirrusFlightScene(
  ctx: ThreeWebGPUContext,
  params: CirrusParams,
  viewportControls: ViewportControlStore,
  callbacks?: CreateCirrusSceneCallbacks,
): Promise<CirrusSceneInternalHandle> {
  const setupStartMs = performance.now();
  const { renderer, scene, camera, canvas, disposables } = ctx;

  viewportControls.setLoadingProgress(0.05);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  let aircraftLoadRatio = 0;
  let terrainReady = false;
  const updateFetchProgress = () => {
    const ratio = 0.08 + aircraftLoadRatio * 0.44 + (terrainReady ? 0.24 : 0.06);
    viewportControls.setLoadingProgress(Math.min(0.78, ratio));
  };

  const { coreAssetsPromise, cockpitAssetsPromise } = startAircraftAssetFetches(
    disposables,
    (r) => {
      aircraftLoadRatio = r;
      updateFetchProgress();
    },
  );

  const atmosphere = createAtmosphereClouds(scene, renderer, params);
  disposables.add(() => atmosphere.dispose());

  await yieldToMain();
  if (disposables.isDisposed) throw new Error('Scene disposed during atmosphere bootstrap');

  const terrain = createTerrainWorld({
    applyAerialPerspective: atmosphere.applyAerialPerspective,
    sampleCloudShadow: atmosphere.sampleCloudShadow,
  });
  scene.add(terrain.terrainGroup);
  disposables.add(() => terrain.dispose());

  const terrainReadyPromise = terrain.readyPromise.then(() => {
    terrainReady = true;
    updateFetchProgress();
  });

  const avionics = createG1000Avionics({
    sampleElevation: (x, z) => terrain.sampleElevation(x, z),
  });
  avionics.pfdTexture.flipY = false;
  avionics.pfdTexture.needsUpdate = true;
  avionics.mfdTexture.flipY = false;
  avionics.mfdTexture.needsUpdate = true;
  disposables.add(() => avionics.dispose());

  const audio = createFlightAudio();
  disposables.add(() => audio.dispose());
  disposables.add(viewportControls.registerSoundscape(audio));

  const [coreAssets] = await Promise.all([coreAssetsPromise, terrainReadyPromise]);
  if (disposables.isDisposed) throw new Error('Scene disposed during asset & real-Earth tile load');
  viewportControls.setLoadingProgress(0.8);

  const satelliteMapSource = terrain.getSatelliteMapSource();
  if (satelliteMapSource) avionics.setSatelliteMapSource?.(satelliteMapSource);

  const aircraft = await finalizeAircraftAssembly({
    coreAssets,
    cockpitAssetsPromise,
    cameraMode: params.cameraMode,
    avionics,
    disposables,
  });
  scene.add(aircraft.aircraftGroup);

  const flightDynamics = createFlightDynamics({
    domElement: canvas,
    isPaused: () => viewportControls.state.paused,
    sampleElevation: (x, z) => terrain.sampleElevation(x, z),
    initialCameraMode: params.cameraMode,
    initialAutopilot: params.autopilot,
    ...createFlightSyncCallbacks(params, callbacks),
  });
  flightDynamics.attachAircraft(aircraft.aircraftRoot);
  disposables.add(() => flightDynamics.dispose());

  const state: SceneDirectorState = {
    currentRadioStation: params.radioStation,
    currentRadioVolume: params.radioVolume,
    cloudsVisible: true,
    weatherFxVisible: true,
    lastElapsed: 0,
    emaFps: 60,
    lastTelemetry: flightDynamics.getTelemetry(),
  };

  disposables.add(
    viewportControls.registerLayerToggles(
      buildCirrusLayerToggles({
        aircraftGroup: aircraft.aircraftGroup,
        state,
        atmosphere,
        terrain,
      }),
    ),
  );

  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const cloudComposite = atmosphere.createVolumetricCloudCompositeNode(
    scenePass.getTextureNode('output'),
    scenePass.getTextureNode('depth').r,
    camera,
  );
  const cloudTex = convertToTexture(cloudComposite);
  const bloomPass = bloom(cloudTex, 0.14, 0.4, 1.55);
  renderPipeline.outputNode = cloudTex.add(bloomPass);

  disposables.add(() => {
    bloomPass.dispose();
    cloudTex.dispose();
    scenePass.dispose();
    renderPipeline.dispose();
  });

  let prevLightningFlash = 0;
  let telemetryNotifyAccum = 0;
  let lastReportedTileCount = -1;

  audio.setRadioVolume?.(state.currentRadioVolume);
  if (state.currentRadioStation !== 'off') audio.setRadioStation?.(state.currentRadioStation);

  const stepSimulation = (dt: number, elapsed: number) => {
    state.lastElapsed = elapsed;
    if (dt > 0.0005) state.emaFps = state.emaFps * 0.9 + Math.min(240, 1 / dt) * 0.1;

    flightDynamics.setCameraMode(params.cameraMode);
    flightDynamics.setAutopilot(params.autopilot);
    flightDynamics.setFlaps(params.flaps);

    if (params.radioStation !== state.currentRadioStation) {
      state.currentRadioStation = params.radioStation;
      audio.setRadioStation?.(state.currentRadioStation);
    }
    if (Math.abs(params.radioVolume - state.currentRadioVolume) > 0.005) {
      state.currentRadioVolume = THREE.MathUtils.clamp(params.radioVolume, 0, 1);
      audio.setRadioVolume?.(state.currentRadioVolume);
    }

    const pos = flightDynamics.aircraftPosition;
    const inCloud = state.cloudsVisible
      ? atmosphere.sampleCloudDensityCPU(pos.x, pos.y, pos.z, elapsed)
      : 0;

    state.lastTelemetry = flightDynamics.update({
      dt,
      elapsed,
      camera,
      weather: params.weather,
      inCloud,
      autopilot: params.autopilot,
      cameraMode: params.cameraMode,
      flaps: params.flaps,
    });

    atmosphere.update({
      dt,
      elapsed,
      camera,
      aircraftPos: flightDynamics.aircraftPosition,
      aircraftVel: flightDynamics.aircraftVelocity,
      cameraMode: params.cameraMode,
      weather: params.weather,
      sunElevation: params.sunElevation,
      sunAzimuth: params.sunAzimuth,
      cloudCoverage: params.cloudCoverage,
      cloudsVisible: state.cloudsVisible,
      weatherFxVisible: state.weatherFxVisible,
    });

    const lightningFlash = atmosphere.getLightningFlashIntensity();
    const rainIntensity = atmosphere.getRainIntensity();
    const rainWetness = atmosphere.getRainWetness();
    if (prevLightningFlash < 0.25 && lightningFlash >= 0.25) {
      audio.triggerThunder(2400 + ((elapsed * 791.3) % 2600));
    }
    prevLightningFlash = lightningFlash;

    terrain.update({
      dt,
      elapsed,
      cameraPos: camera.position,
      aircraftPos: flightDynamics.aircraftPosition,
      sunDirection: atmosphere.sunDirection,
      sunColor: atmosphere.getSunColor(),
      skyColor: atmosphere.getSkyColor(),
      rainWetness,
      windStrength: atmosphere.getWindStrength(),
      lightningFlash,
    });

    applyAircraftWetnessAndCanopyLook(aircraft.materials, params.cameraMode, rainWetness);

    const radioStatus = audio.getRadioState?.();
    state.lastTelemetry.radioStation = radioStatus?.stationId ?? state.currentRadioStation;
    state.lastTelemetry.radioState =
      radioStatus?.state ?? (state.currentRadioStation === 'off' ? 'off' : 'playing');
    avionics.update(dt, elapsed, state.lastTelemetry, params.cameraMode === 'cockpit');
    audio.update(
      dt,
      state.lastTelemetry,
      params.cameraMode,
      state.weatherFxVisible ? rainIntensity : 0,
    );

    telemetryNotifyAccum += dt;
    if (telemetryNotifyAccum >= 0.125) {
      telemetryNotifyAccum = 0;
      callbacks?.onTelemetry?.({ ...state.lastTelemetry });
      const stats = terrain.getTileStats();
      const totalTiles = stats.baseTilesLoaded + stats.detailTilesLoaded;
      if (totalTiles !== lastReportedTileCount) {
        lastReportedTileCount = totalTiles;
        ctx.setTelemetryExtra({ entities: totalTiles, entityLabel: 'earth tiles' });
      }
    }
  };

  stepSimulation(1 / 60, 0);
  callbacks?.onTelemetry?.({ ...state.lastTelemetry });

  const initialTileStats = terrain.getTileStats();
  lastReportedTileCount = initialTileStats.baseTilesLoaded + initialTileStats.detailTilesLoaded;
  ctx.setTelemetryExtra({ entities: lastReportedTileCount, entityLabel: 'earth tiles' });

  viewportControls.setLoadingProgress(0.9);
  await precompileSceneAsync(renderer, scene, camera, disposables);
  if (!disposables.isDisposed) {
    atmosphere.updateCloudPass?.(renderer, camera, null);
    renderPipeline.render();
  }
  const readyMs = Math.round(performance.now() - setupStartMs);
  viewportControls.setLoadingProgress(null);

  const director = createSceneDirector({
    params,
    state,
    camera,
    renderer,
    isWebGPU: ctx.isWebGPU,
    readyMs,
    atmosphere,
    terrain,
    flightDynamics,
    audio,
    callbacks,
    stepSimulation,
  });

  registerCockpitInteractions({
    disposables,
    canvas,
    camera,
    aircraftGroup: aircraft.aircraftGroup,
    sceneParams: params,
    cycleWeather: director.cycleWeather,
    cycleTimeOfDay: director.cycleTimeOfDay,
    cycleRadio: director.cycleRadio,
  });

  const controller: ThreeWebGPUController = {
    update: stepSimulation,
    render: () => {
      atmosphere.updateCloudPass?.(renderer, camera, null);
      renderPipeline.render();
    },
    resize: () => {
      atmosphere.resetTemporalHistory?.();
      stepSimulation(0, state.lastElapsed);
    },
    reset: director.reset,
    dispose: () => viewportControls.setLoadingProgress(null),
  };

  return { controller, ...director };
}
