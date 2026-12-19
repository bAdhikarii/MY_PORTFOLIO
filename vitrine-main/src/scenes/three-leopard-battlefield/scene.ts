import { SoundscapeController } from '@engine/core/soundscape';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { precompileSceneAsync, yieldToMain } from '@engine/three/asset-loader';
import type { ThreeWebGPUContext, ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { pass, uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { loadBattlefieldAssets } from './assets';
import { buildBattlefieldSubsystem } from './battlefield/build-battlefield';
import { setupEnvironmentAndBackdrop } from './battlefield/lighting';
import { sampleStreetHeight } from './battlefield/terrain-geometry';
import { createCameraController } from './camera/camera-controller';
import {
  DEFAULT_LEOPARD_PARAMS,
  DRUM_X,
  DRUM_Z,
  EMBER_PARTICLE_COUNT,
  RUIN_FIRE_X,
  RUIN_FIRE_Y,
  RUIN_FIRE_Z,
} from './config/constants';
import { randomRange } from './config/math-utils';
import { CAMERA_SHOTS } from './config/shots';
import { createAmbientFireAndSmoke } from './effects/ambient-fire-smoke';
import { createArmorScorchSystem } from './effects/armor-scorches';
import { createArtilleryStrikeSystem } from './effects/artillery-strike';
import { createEmberComputeSystem } from './effects/ember-compute';
import { createMuzzleBlastSystem } from './effects/muzzle-blast';
import { createSmokePuffsSystem } from './effects/smoke-puffs';
import { createSparksAndDebrisSystem, SPARK_POOL } from './effects/sparks-and-debris';
import { createTracerRicochetSystem } from './effects/tracers-and-ricochets';
import { bindSceneInteractions, registerSceneLayerToggles } from './interactions';
import type {
  CameraShotSpec,
  LayerVisibilityState,
  LeopardBattlefieldHandle,
  LeopardBattlefieldParams,
  SceneSharedUniforms,
} from './types';
import { buildLeopardTank } from './vehicle/leopard-tank';
import { createTurretController } from './vehicle/turret-controller';

export { CAMERA_SHOTS, DEFAULT_LEOPARD_PARAMS, EMBER_PARTICLE_COUNT };
export type { CameraShotSpec, LeopardBattlefieldHandle, LeopardBattlefieldParams };

export async function createLeopardBattlefieldScene(
  ctx: ThreeWebGPUContext,
  params: LeopardBattlefieldParams,
  viewportControls?: ViewportControlStore,
): Promise<LeopardBattlefieldHandle> {
  const { renderer, scene, camera, canvas, disposables, setTelemetryExtra } = ctx;

  viewportControls?.setLoadingProgress(0.05);
  disposables.add(() => viewportControls?.setLoadingProgress(null));

  const assetsPromise = loadBattlefieldAssets(disposables, viewportControls);
  setupEnvironmentAndBackdrop(renderer, scene, disposables);
  const cameraController = createCameraController(camera, canvas, disposables);

  const assets = await assetsPromise;
  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(0.72);
    await yieldToMain();
  }

  const uniforms: SceneSharedUniforms = {
    uTime: uniform(0),
    uDt: uniform(0.016),
    uFirePos: uniform(new THREE.Vector3(DRUM_X, 0.96, DRUM_Z)),
    uRuinFirePos: uniform(new THREE.Vector3(RUIN_FIRE_X, RUIN_FIRE_Y, RUIN_FIRE_Z)),
    uFireStrength: uniform(1.15),
    uMuzzlePos: uniform(new THREE.Vector3(1.5, 1.45, 1.8)),
    uMuzzleFlash: uniform(0.0),
    uExplPos: uniform(new THREE.Vector3(2.8, 0.35, 2.2)),
    uExplFlash: uniform(0.0),
    uMuzzleBlastAlpha: uniform(0.0),
  };

  const soundscape = new SoundscapeController();
  soundscape.addAmbientLayer('fire', 'fireCrackle', { gain: 0.28, pan: 0.16 });
  soundscape.addAmbientLayer('wind', 'urbanHum', { gain: 0.2, pan: -0.05 });
  disposables.add(() => soundscape.dispose());
  if (viewportControls) {
    disposables.add(viewportControls.registerSoundscape(soundscape));
  }

  const bf = buildBattlefieldSubsystem(scene, assets, uniforms, disposables);
  const tank = buildLeopardTank(scene, assets, uniforms, disposables);

  const ambientFireSmoke = createAmbientFireAndSmoke(scene, bf.props.drumY, uniforms, disposables);
  const emberCompute = createEmberComputeSystem(renderer, scene, uniforms, disposables);
  const sparksAndDebris = createSparksAndDebrisSystem(scene, bf.street.concreteCutMat, disposables);
  const armorScorches = createArmorScorchSystem(tank.turretPivot, tank.hullSuspGroup, disposables);
  const muzzleBlast = createMuzzleBlastSystem(
    tank.muzzleAnchor,
    bf.lighting.muzzleLight,
    uniforms,
    disposables,
  );
  const smokePuffs = createSmokePuffsSystem(scene, uniforms, disposables);

  const layerState: LayerVisibilityState = {
    fire: true,
    tracers: true,
    smoke: true,
    craters: true,
    lightCone: true,
  };
  let particlesForcedOff = false;
  let elapsed = 0;
  let bulletTime = false;
  let bulletTimeBlend = 1.0;
  let blastWind = 0;

  const tmpPosA = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  let turretController!: ReturnType<typeof createTurretController>;

  const tracerSystem = createTracerRicochetSystem(
    scene,
    tank,
    soundscape,
    {
      triggerImpactLight: bf.lighting.triggerImpactLight,
      spawnArmorScorch: armorScorches.spawnArmorScorch,
      spawnSparkShower: sparksAndDebris.spawnSparkShower,
      onHeavyRicochetHit: (worldPos) => {
        turretController.applyHeavyRicochetJolt();
        bf.craterWater.triggerRipple(worldPos.x, worldPos.z, 0.75);
      },
    },
    disposables,
  );

  const executeMainGunFire = () => {
    tank.tankRoot.updateMatrixWorld(true);
    tank.muzzleAnchor.getWorldPosition(tmpPosA);
    tank.muzzleAnchor.getWorldDirection(tmpDir);
    tmpDir.normalize();

    turretController.applyMainGunRecoil();
    cameraController.addShake(0.21);
    blastWind = Math.min(1.8, blastWind + 1.45);
    muzzleBlast.trigger(tmpPosA, tmpDir, layerState.tracers && !particlesForcedOff);

    const shockX = tmpPosA.x + tmpDir.x * 1.45;
    const shockZ = tmpPosA.z + tmpDir.z * 1.45;
    const shockY = Math.max(0.05, sampleStreetHeight(shockX, shockZ) + 0.06);
    bf.craterWater.triggerRipple(shockX, shockZ, 1.55);
    soundscape.playEffect('cannonBoom', {
      gain: 0.92,
      pitch: randomRange(0.94, 1.06),
      pan: Math.max(-0.6, Math.min(0.6, tmpDir.x * 0.45)),
    });

    tracerSystem.spawnOutgoingMainRound(tmpPosA, tmpDir);
    sparksAndDebris.spawnSparkShower(tmpPosA, tmpDir, tmpDir, 140, 1.58, true);
    sparksAndDebris.spawnBlastDebris(new THREE.Vector3(shockX, shockY, shockZ), 16, 0.68);
    smokePuffs.spawnMuzzleSmokePlumes(
      tmpPosA,
      tmpDir,
      shockX,
      shockY,
      shockZ,
      layerState.smoke && !particlesForcedOff,
    );
  };

  turretController = createTurretController(tank, bf.props.laserHitTargets, executeMainGunFire);

  const artillery = createArtilleryStrikeSystem(
    scene,
    tracerSystem.tracerCoreGeo,
    tracerSystem.apShellMat,
    bf.lighting.explosionLight,
    uniforms,
    soundscape,
    {
      triggerRipple: bf.craterWater.triggerRipple,
      addCameraShake: cameraController.addShake,
      addBlastWind: (amount) => {
        blastWind = Math.min(1.8, blastWind + amount);
      },
      applyTankArtilleryShock: turretController.applyArtilleryShock,
      getTankPosition: () => tank.tankRoot.position,
      spawnTankShockDust: smokePuffs.spawnTankShockDust,
      spawnArtilleryPlumes: smokePuffs.spawnArtilleryPlumes,
      spawnSparkShower: sparksAndDebris.spawnSparkShower,
      spawnBlastDebris: sparksAndDebris.spawnBlastDebris,
    },
  );

  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode('output');
  const bloomPass = bloom(scenePassColor, params.bloomStrength, 0.45, 1.15);
  renderPipeline.outputNode = scenePassColor.add(bloomPass);

  const fireMainGun = (targetWorld?: THREE.Vector3) => turretController.aimAndFire(targetWorld);
  const triggerApRicochet = (hitPointWorld?: THREE.Vector3, hitNormalWorld?: THREE.Vector3) =>
    tracerSystem.spawnIncomingRicochet(true, hitPointWorld, hitNormalWorld);
  const triggerTracerBurst = (count = 4, hitPointWorld?: THREE.Vector3) =>
    tracerSystem.triggerTracerBurst(count, hitPointWorld);
  const triggerArtilleryStrike = (impactWorld?: THREE.Vector3) =>
    artillery.triggerArtilleryStrike(impactWorld, layerState.tracers && !particlesForcedOff);
  const toggleBulletTime = () => {
    bulletTime = !bulletTime;
  };

  const setParticlesVisible = (visible: boolean) => {
    particlesForcedOff = !visible;
    const showFire = layerState.fire && !particlesForcedOff;
    const showTracers = layerState.tracers && !particlesForcedOff;
    const showSmoke = layerState.smoke && !particlesForcedOff;

    emberCompute.setVisible(showFire);
    ambientFireSmoke.setFireVisible(showFire);
    sparksAndDebris.setSparksVisible(showTracers);
    sparksAndDebris.setDebrisVisible(!particlesForcedOff);
    if (!showTracers) {
      tracerSystem.hideAll();
      armorScorches.hideAll();
      artillery.hideShell();
      muzzleBlast.hide();
      turretController.hideLaser();
    }
    ambientFireSmoke.setSmokeVisible(showSmoke);
    if (!showSmoke) smokePuffs.hideAll();
  };

  bindSceneInteractions(
    {
      canvas,
      camera,
      turretArmorMesh: tank.turretArmorMesh,
      hullMesh: tank.hullMesh,
      gunMesh: tank.gunMesh,
      streetMesh: bf.street.streetMesh,
      spawnIncomingRicochet: tracerSystem.spawnIncomingRicochet,
      fireMainGun,
      triggerApRicochet,
      triggerArtilleryStrike,
      setShot: cameraController.setShot,
      toggleBulletTime,
    },
    disposables,
  );

  setTelemetryExtra({
    entities: EMBER_PARTICLE_COUNT + SPARK_POOL,
    entityLabel: 'embers + sparks',
  });

  registerSceneLayerToggles(
    viewportControls,
    {
      layerState,
      soundscape,
      setFireLayerVisible: (visible) => {
        ambientFireSmoke.setFireVisible(visible);
        emberCompute.setVisible(visible);
        bf.ruin.ruinHearthGrp.visible = visible;
      },
      setTracersLayerVisible: (visible) => {
        sparksAndDebris.setSparksVisible(visible);
        if (!visible) {
          tracerSystem.hideAll();
          armorScorches.hideAll();
          artillery.hideShell();
        }
      },
      setSmokeLayerVisible: (visible) => {
        ambientFireSmoke.setSmokeVisible(visible);
        if (!visible) smokePuffs.hideAll();
      },
      setCratersVisible: bf.craterWater.setVisible,
      setLightConeVisible: bf.streetlamp.setConeVisible,
    },
    disposables,
  );

  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(0.86);
    await precompileSceneAsync(renderer, scene, camera, disposables);
  }
  if (!disposables.isDisposed) {
    viewportControls?.setLoadingProgress(1);
    viewportControls?.setLoadingProgress(null);
  }

  tracerSystem.spawnIncomingRicochet(false);

  const update = (rawDt: number) => {
    const targetScale = bulletTime ? 0.015 : 1.0;
    bulletTimeBlend += (targetScale - bulletTimeBlend) * Math.min(1, rawDt * 9.0);
    const dt = rawDt * bulletTimeBlend;
    elapsed += dt;

    uniforms.uTime.value = elapsed;
    uniforms.uDt.value = dt;
    uniforms.uFireStrength.value = params.fireIntensity;
    bloomPass.strength.value = params.bloomStrength;

    cameraController.update(rawDt, elapsed, params.autoOrbit);

    blastWind = Math.max(0, blastWind - dt * 2.1);
    bf.updateMicroDetails(elapsed, blastWind);

    const showFire = layerState.fire && !particlesForcedOff;
    const showTracers = layerState.tracers && !particlesForcedOff;
    const showSmoke = layerState.smoke && !particlesForcedOff;
    const fireVisMul = showFire ? 1.0 : 0.0;
    const tempo = Math.max(0.25, params.combatTempo);

    const drumFlicker = bf.lighting.update(dt, elapsed, params, fireVisMul);
    bf.streetlamp.update(elapsed);
    bf.craterWater.update(dt, elapsed);
    ambientFireSmoke.update(elapsed, params, blastWind, fireVisMul, drumFlicker);
    turretController.update(dt, rawDt, elapsed, params, showTracers);
    muzzleBlast.update(dt);
    artillery.update(dt, elapsed, tempo, params.autoCombat, showTracers, showSmoke);
    tracerSystem.update(dt, tempo, params.autoCombat, showTracers);
    armorScorches.update(dt, showTracers);
    sparksAndDebris.update(dt);
    smokePuffs.update(dt, blastWind, showSmoke);
    emberCompute.update(dt, showFire);
  };

  const controller: ThreeWebGPUController = {
    update,
    render: () => renderPipeline.render(),
    reset: () => {
      bulletTime = false;
      bulletTimeBlend = 1.0;
      cameraController.reset();
      turretController.reset();
      tracerSystem.spawnIncomingRicochet(false);
    },
    dispose: () => {
      renderPipeline.dispose();
    },
  };

  return {
    controller,
    setShot: cameraController.setShot,
    setParticlesVisible,
    fireMainGun,
    triggerApRicochet,
    triggerTracerBurst,
    triggerArtilleryStrike,
    toggleBulletTime,
  };
}
