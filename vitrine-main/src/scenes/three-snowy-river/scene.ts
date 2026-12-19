import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { precompileSceneAsync, yieldToMain } from '@engine/three/asset-loader';
import type { ThreeWebGPUContext, ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import * as THREE from 'three/webgpu';
import {
  DEFAULT_SNOWY_RIVER_PARAMS,
  HERO_HERON_TREE_IDX,
  MOOD_ORDER,
  SNOW_PARTICLE_COUNT,
} from './config/constants';
import { MOOD_PALETTES } from './config/moods';
import { CAMERA_SHOTS } from './config/shots';
import {
  buildLoadedSnowyRiverAssets,
  startSnowyRiverAssetStream,
} from './environment/asset-loader';
import { createBoatAndMooringSystem } from './environment/boat-and-mooring';
import { createCameraController } from './environment/camera-controller';
import { createDioramaFoliageMaterials } from './environment/diorama-foliage-materials';
import { createDioramaStoneTimberMaterials } from './environment/diorama-stone-timber-materials';
import { bindGlbSceneObjects } from './environment/glb-scene-binder';
import { createHeronWildlifeSystem } from './environment/heron-wildlife';
import { createAudioPipelineAndInteractions } from './environment/interactions-and-audio';
import { createLightingAndAtmosphere } from './environment/lighting-and-atmosphere';
import { createRiverFishSystem } from './environment/river-fish';
import { createRiverWaterSystem } from './environment/river-water';
import { createSmokeAndSteamSystem } from './environment/smoke-and-steam';
import { createSnowfallSystem } from './environment/snowfall';
import { createTerrainAndCutaway } from './environment/terrain-and-cutaway';
import { createUnderwaterBubblesSystem } from './environment/underwater-bubbles';
import { createSharedRiverUniforms } from './environment/uniforms';
import { SLAB_HALF_X } from './geometry/slab-math';
import type { CameraShotSpec, RiverMoodId, SnowyRiverParams, SnowyRiverSceneHandle } from './types';

export { CAMERA_SHOTS, DEFAULT_SNOWY_RIVER_PARAMS, MOOD_ORDER, SNOW_PARTICLE_COUNT };
export type { CameraShotSpec, RiverMoodId, SnowyRiverParams, SnowyRiverSceneHandle };

export async function createSnowyRiverScene(
  ctx: ThreeWebGPUContext,
  params: SnowyRiverParams,
  viewportControls?: ViewportControlStore,
): Promise<SnowyRiverSceneHandle> {
  const { scene, camera, canvas, renderer, disposables, setTelemetryExtra } = ctx;

  const assetsPromise = startSnowyRiverAssetStream(disposables, viewportControls);
  const lighting = createLightingAndAtmosphere(scene, renderer, disposables, params.mood);

  const streamResult = await assetsPromise;
  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(0.74);
    await yieldToMain();
  }

  const cameraSystem = createCameraController(camera, canvas, disposables, params.autoDrift);
  const uniforms = createSharedRiverUniforms(lighting.activePalette, params);
  const assets = buildLoadedSnowyRiverAssets(streamResult, disposables);

  const { exposedRootMat } = createTerrainAndCutaway(scene, assets, uniforms, disposables);
  const waterSystem = createRiverWaterSystem(scene, lighting.activePalette, uniforms, disposables);
  const foliageMats = createDioramaFoliageMaterials(assets, uniforms, disposables);
  const stoneTimberMats = createDioramaStoneTimberMaterials(assets, uniforms, disposables);
  const glbScene = bindGlbSceneObjects(
    scene,
    assets,
    foliageMats,
    stoneTimberMats,
    exposedRootMat,
    disposables,
  );
  const boatSystem = createBoatAndMooringSystem(
    scene,
    assets,
    foliageMats,
    stoneTimberMats,
    glbScene.bollardRopeAnchorWorld,
    uniforms,
    disposables,
  );
  const smokeSystem = createSmokeAndSteamSystem(scene, uniforms, disposables);

  const wildlifeGroup = new THREE.Group();
  scene.add(wildlifeGroup);

  const snowfallSystem = createSnowfallSystem(scene, renderer, uniforms, disposables);
  const heronSystem = createHeronWildlifeSystem(
    wildlifeGroup,
    glbScene.spruceTrees,
    glbScene.crownPerchNodes,
    uniforms,
    disposables,
  );
  const fishSystem = createRiverFishSystem(wildlifeGroup, disposables);
  const bubblesSystem = createUnderwaterBubblesSystem(
    waterSystem.waterLayerGroup,
    uniforms,
    disposables,
    waterSystem.getState,
  );

  let elapsed = 0;
  let rippleCursor = 0;
  let lanternsVisible = true;

  const triggerRipple = (
    x = boatSystem.worldBobberPos.x,
    z = boatSystem.worldBobberPos.z,
    strength = 1.0,
  ) => {
    const slot = uniforms.rippleUniforms[rippleCursor % uniforms.rippleUniforms.length];
    rippleCursor += 1;
    slot?.value.set(x, z, elapsed, strength);

    if (strength >= 0.9) {
      io.soundscape.playEffect('waterPlop', {
        gain: Math.min(0.65, 0.32 * strength),
        pitch: 0.92 + Math.random() * 0.18,
        pan: THREE.MathUtils.clamp(x / SLAB_HALF_X, -0.8, 0.8),
      });
      fishSystem.startleNear(x, z);
    }
  };

  const launchHeron = () => {
    heronSystem.launchHeron(snowfallSystem.spawnTreeSnowCascade, io.soundscape);
  };

  const triggerTreeSnowfall = (treeIdx?: number) => {
    const idx =
      treeIdx !== undefined
        ? Math.max(0, Math.min(glbScene.spruceTrees.length - 1, Math.floor(treeIdx)))
        : HERO_HERON_TREE_IDX;
    const tree = glbScene.spruceTrees[idx];
    if (!tree) return;
    snowfallSystem.spawnTreeSnowCascade(tree, 300, 1.05);
    heronSystem.startleIfPerchedOnTree(idx);
  };

  const pulseLantern = () => {
    boatSystem.pulseLantern(io.soundscape, triggerRipple);
  };

  const setWaterTargetInternal = (enabled: boolean) => {
    waterSystem.setTargetEnabled(enabled, () => {
      fishSystem.startleAll();
      io.soundscape.playEffect('woodenCreak', { gain: 0.28, pitch: 1.08, pan: 0.24 });
    });
  };

  const setWaterEnabled = (enabled: boolean) => {
    setWaterTargetInternal(enabled);
    viewportControls?.setLayerVisible('water', enabled);
  };

  const setParticlesVisible = (visible: boolean) => {
    snowfallSystem.snowLayerGroup.visible = visible;
    smokeSystem.smokeLayerGroup.visible = visible;
    viewportControls?.setLayerVisible('snow', visible);
  };

  const io = createAudioPipelineAndInteractions(
    scene,
    camera,
    canvas,
    renderer,
    disposables,
    viewportControls,
    {
      getWaterFill: () => waterSystem.getState().waterFill,
      getWaterPlane: () => waterSystem.waterPlane,
      heroBoatHitProxy: boatSystem.heroBoat.hitProxy,
      pineHitProxies: glbScene.pineHitProxies,
      onSetWaterTarget: setWaterTargetInternal,
      onSetSnowVisible: (visible) => {
        snowfallSystem.snowLayerGroup.visible = visible;
      },
      onSetLanternsVisible: (visible) => {
        lanternsVisible = visible;
      },
      onSetWildlifeVisible: (visible) => {
        wildlifeGroup.visible = visible;
      },
      onPulseLantern: pulseLantern,
      onTriggerTreeSnowfall: triggerTreeSnowfall,
      onWaterClick: (x, z) => {
        triggerRipple(x, z, 1.35);
        if (Math.hypot(x - 2.05, z - 1.85) < 2.8) {
          boatSystem.nudgeBoatRock(0.14);
        }
      },
      onSetShot: cameraSystem.setShot,
      onSetMood: lighting.setMood,
      onCycleMood: lighting.cycleMood,
    },
  );

  let lastObservedParamMood: RiverMoodId = params.mood;
  let lastObservedAutoDrift: boolean = params.autoDrift;

  setTelemetryExtra({
    entities: SNOW_PARTICLE_COUNT,
    entityLabel: `snow · ${MOOD_PALETTES[lighting.getTargetMood()].label}`,
  });

  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(0.86);
    await precompileSceneAsync(renderer, scene, camera, disposables);
  }
  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(1);
    viewportControls?.setLoadingProgress(null);
  }

  const controller: ThreeWebGPUController = {
    update(dt, _elapsed) {
      const paused = dt === 0;
      if (params.mood !== lastObservedParamMood) {
        lastObservedParamMood = params.mood;
        lighting.setMood(params.mood);
      }
      if (params.autoDrift !== lastObservedAutoDrift) {
        lastObservedAutoDrift = params.autoDrift;
        cameraSystem.setAutoDrift(params.autoDrift);
      }
      uniforms.uSnowSpeed.value = params.snowSpeed;
      uniforms.uMistDensity.value = params.mistDensity;
      uniforms.uSnowCoverage.value = params.snowCoverage;

      lighting.update(dt, uniforms, waterSystem.setAquariumColors);
      cameraSystem.update();

      const simDt = paused ? 0 : Math.min(dt, 0.05);
      elapsed += simDt;
      uniforms.uTime.value = elapsed;
      uniforms.uDt.value = simDt;

      const waterState = waterSystem.update(simDt, elapsed, foliageMats.shoreIceMat, io.soundscape);
      uniforms.uWindVec.value.set(params.windBias.x * 1.45, -0.58, params.windBias.y * 1.45);

      glbScene.update(simDt, elapsed, params, lighting.activePalette, uniforms, lanternsVisible);
      boatSystem.update(
        simDt,
        elapsed,
        waterState,
        params,
        lighting.activePalette,
        uniforms,
        lanternsVisible,
        io.soundscape,
        triggerRipple,
      );
      smokeSystem.update(
        elapsed,
        boatSystem.worldSteamOrigin,
        glbScene.worldChimneyTop,
        uniforms.uWindVec.value,
      );
      heronSystem.update(simDt, elapsed, snowfallSystem.spawnTreeSnowCascade, io.soundscape);
      fishSystem.update(
        simDt,
        waterState,
        boatSystem.worldBobberPos,
        uniforms.uBobberActive.value,
        {
          triggerRipple,
          spawnBubbleChain: bubblesSystem.spawnBubbleChain,
          nudgeBobberNibble: boatSystem.nudgeBobberNibble,
        },
      );
      bubblesSystem.update(simDt, elapsed, waterState);
      snowfallSystem.update(simDt, waterState.currentWaterY, uniforms.uWindVec.value, renderer);

      setTelemetryExtra({
        entities: SNOW_PARTICLE_COUNT,
        entityLabel: `${paused ? 'frozen' : 'snow'} · ${MOOD_PALETTES[lighting.getTargetMood()].label}`,
      });
    },
    render() {
      io.renderPipeline.render();
    },
    reset() {
      cameraSystem.setAutoDrift(false);
      cameraSystem.setShot(1);
      lighting.setMood(DEFAULT_SNOWY_RIVER_PARAMS.mood);
      setWaterEnabled(true);
      boatSystem.resetLanternMode();
      triggerRipple(boatSystem.worldBobberPos.x, boatSystem.worldBobberPos.z, 1.0);
    },
    dispose() {
      io.dispose();
      cameraSystem.dispose();
    },
  };

  return {
    controller,
    setShot: cameraSystem.setShot,
    cycleMood: lighting.cycleMood,
    setMood: lighting.setMood,
    triggerRipple,
    pulseLantern,
    triggerTreeSnowfall,
    launchHeron,
    setWaterEnabled,
    setParticlesVisible,
    getWaterFill: () => waterSystem.getState().waterFill,
    getActiveShot: cameraSystem.getActiveShot,
  };
}
