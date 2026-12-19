import type { ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { pass } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { DOOR_POS, DOOR_YAW, PORTAL_H } from '../config/constants';
import type { DetailedCatHandle } from '../station/cat-builder';
import type { StationLightingAndRainHandle } from '../station/lighting-and-rain';
import { createMapleLeavesLoopController, type LoopModeState } from '../station/maple-leaves-loop';
import type { MapleLeavesSystem } from '../station/maple-leaves-sim';
import type { StationPlatformBaseMaterials } from '../station/platform-materials';
import type { StationRailwayTrackHandle } from '../station/railway-track';
import type { StationShelterCanopyHandle } from '../station/shelter-canopy';
import type { StationSoundscapeHandle } from '../station/soundscape';
import type {
  PortalRealmHandle,
  PortalRealmId,
  ThreeImpossiblePortalsHandle,
  ThreeImpossiblePortalsParams,
} from '../types';
import type { PortalCameraRigHandle } from './camera-rig';
import type { PortalDoorwayHandle } from './doorway';
import type { PortalRenderTargets } from './render-targets';

export interface PortalControllerDeps {
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  stationScene: THREE.Scene;
  params: ThreeImpossiblePortalsParams;
  tokyoRealm: PortalRealmHandle;
  kyotoRealm: PortalRealmHandle;
  renderTargets: PortalRenderTargets;
  doorway: PortalDoorwayHandle;
  cameraRig: PortalCameraRigHandle;
  baseMats: StationPlatformBaseMaterials;
  railwayTrack: StationRailwayTrackHandle;
  canopy: StationShelterCanopyHandle;
  catHandle: DetailedCatHandle;
  mapleLeaves: MapleLeavesSystem;
  lightingAndRain: StationLightingAndRainHandle;
  soundscapeHandle: StationSoundscapeHandle;
  disposables: (() => void)[];
}

export function createPortalController(deps: PortalControllerDeps): ThreeImpossiblePortalsHandle {
  const {
    renderer,
    camera,
    stationScene,
    params,
    tokyoRealm,
    kyotoRealm,
    renderTargets,
    doorway,
    cameraRig,
    baseMats,
    railwayTrack,
    canopy,
    catHandle,
    mapleLeaves,
    lightingAndRain,
    soundscapeHandle,
    disposables,
  } = deps;

  const bloomPasses: { pass: ReturnType<typeof bloom>; scale: number }[] = [];
  const createRealmPipeline = (
    targetScene: THREE.Scene,
    bloomScale = 1.0,
    threshold = 1.48,
  ): THREE.RenderPipeline => {
    const pipeline = new THREE.RenderPipeline(renderer);
    const scenePass = pass(targetScene, camera);
    const sceneColor = scenePass.getTextureNode('output');
    const bloomPass = bloom(sceneColor, params.bloomIntensity * bloomScale, 0.34, threshold);
    bloomPasses.push({ pass: bloomPass, scale: bloomScale });
    pipeline.outputNode = sceneColor.add(bloomPass);
    return pipeline;
  };

  const pipelines: Record<PortalRealmId, THREE.RenderPipeline> = {
    station: createRealmPipeline(stationScene, 1.0, 1.48),
    tokyo: createRealmPipeline(tokyoRealm.scene, 0.85, 1.42),
    kyoto: createRealmPipeline(kyotoRealm.scene, 0.48, 1.72),
  };

  const { bakeLoopLeaves, evaluateLoopLeaves } = createMapleLeavesLoopController(mapleLeaves);
  let loopMode: LoopModeState | null = null;
  let simTime = 0;

  const doorCenterTmp = new THREE.Vector3();
  const doorNormalTmp = new THREE.Vector3();
  const camToDoorTmp = new THREE.Vector3();
  const upAxisY = new THREE.Vector3(0, 1, 0);

  const controller: ThreeWebGPUController = {
    reset() {
      loopMode = null;
      doorway.doorGroup.rotation.y = DOOR_YAW;
      doorway.syncDoorSpillUniforms();
      mapleLeaves.seedInitialMapleLeaves();
      cameraRig.setShot(1);
    },

    resize(width: number, height: number, dpr: number) {
      renderTargets.resize(width, height, dpr);
    },

    update(dt: number) {
      const clampedDt = Math.min(dt, 0.05);
      const motionDt = clampedDt * params.realmMotion;
      simTime += motionDt;

      baseMats.uTime.value = simTime;
      baseMats.uRainStrength.value = params.rainIntensity;
      baseMats.uFrameAccent.value = params.frameAccent;
      lightingAndRain.uRainDt.value = motionDt;

      for (const bp of bloomPasses) {
        bp.pass.strength.value = params.bloomIntensity * bp.scale;
      }
      doorway.setFrameAccent(params.frameAccent);
      for (const cone of lightingAndRain.canopyShafts) {
        cone.update(simTime);
      }

      cameraRig.updateCamera(clampedDt);
      const activeRealm = cameraRig.getActiveRealm();

      if (loopMode) {
        loopMode.phaseTime = (loopMode.phaseTime + motionDt) % loopMode.period;
        const loopFrac = loopMode.phaseTime / loopMode.period;
        const loopAngle = loopFrac * Math.PI * 2;
        railwayTrack.setSignalAspect(Math.floor(loopFrac * 8) % 2 === 0);
        if (params.doorSpin && activeRealm === 'station') {
          doorway.doorGroup.rotation.y = loopMode.baseYaw + loopAngle;
          doorway.syncDoorSpillUniforms();
        }
        canopy.secPivot.rotation.z = -loopAngle;
        for (const l of canopy.swayingLamps) {
          l.group.rotation.z = Math.sin(loopAngle * 4 + l.phase) * 0.032;
          l.group.rotation.x = Math.cos(loopAngle * 3 + l.phase) * 0.018;
        }
        catHandle.update(Math.sin(loopAngle) * 4.2);

        if (soundscapeHandle.isLeavesVisible()) {
          evaluateLoopLeaves(loopMode);
        }
      } else {
        railwayTrack.setSignalAspect(Math.floor(simTime / 2.0) % 2 === 0);
        if (params.doorSpin && activeRealm === 'station') {
          doorway.doorGroup.rotation.y += motionDt * params.doorSpinSpeed;
          doorway.syncDoorSpillUniforms();
        }
        canopy.secPivot.rotation.z = -(simTime * Math.PI * 2) / 60;
        for (const l of canopy.swayingLamps) {
          l.group.rotation.z = Math.sin(simTime * 1.15 + l.phase) * 0.032;
          l.group.rotation.x = Math.cos(simTime * 0.92 + l.phase) * 0.018;
        }
        catHandle.update(simTime);

        if (motionDt > 0 && soundscapeHandle.isLeavesVisible()) {
          mapleLeaves.stepDynamicMapleLeaves(simTime, motionDt);
        }
      }

      if (activeRealm === 'station' && motionDt > 0 && soundscapeHandle.isRainVisible()) {
        renderer.compute(lightingAndRain.computeRainUpdate);
      }

      soundscapeHandle.updateAudio(
        simTime,
        doorway.doorGroup.rotation.y,
        camera.position,
        params.rainIntensity,
      );

      if (loopMode) {
        const tokyoLoopTime = (loopMode.phaseTime / loopMode.period) * (26 / 1.35);
        tokyoRealm.update(tokyoLoopTime);
        kyotoRealm.update(loopMode.phaseTime);
      } else {
        tokyoRealm.update(simTime);
        kyotoRealm.update(simTime);
      }
    },

    render() {
      const activeRealm = cameraRig.getActiveRealm();
      if (activeRealm === 'station') {
        doorway.doorGroup.updateMatrixWorld(true);
        doorCenterTmp.set(DOOR_POS.x, PORTAL_H * 0.5, DOOR_POS.z);
        doorNormalTmp.set(0, 0, 1).applyAxisAngle(upAxisY, doorway.doorGroup.rotation.y);
        camToDoorTmp.copy(camera.position).sub(doorCenterTmp);
        const sideDot = camToDoorTmp.dot(doorNormalTmp);

        if (sideDot >= -0.8) {
          cameraRig.renderPortalPass(
            tokyoRealm.scene,
            renderTargets.rtTokyo,
            doorway.entryTokyo,
            tokyoRealm.exitMarker,
            [tokyoRealm.returnPortalMesh, tokyoRealm.returnFrameGroup],
            true,
          );
        }
        if (sideDot <= 0.8) {
          cameraRig.renderPortalPass(
            kyotoRealm.scene,
            renderTargets.rtKyoto,
            doorway.entryKyoto,
            kyotoRealm.exitMarker,
            [kyotoRealm.returnPortalMesh, kyotoRealm.returnFrameGroup],
            true,
          );
        }
        pipelines.station.render();
      } else if (activeRealm === 'tokyo') {
        cameraRig.renderPortalPass(
          stationScene,
          renderTargets.rtReturnTokyo,
          tokyoRealm.exitMarker,
          doorway.entryTokyo,
          [doorway.entryTokyo, doorway.entryKyoto],
          false,
        );
        pipelines.tokyo.render();
      } else {
        cameraRig.renderPortalPass(
          stationScene,
          renderTargets.rtReturnKyoto,
          kyotoRealm.exitMarker,
          doorway.entryKyoto,
          [doorway.entryTokyo, doorway.entryKyoto],
          false,
        );
        pipelines.kyoto.render();
      }
    },

    dispose() {
      loopMode = null;
      for (let i = disposables.length - 1; i >= 0; i--) {
        disposables[i]?.();
      }
    },
  };

  return {
    controller,
    setShot: cameraRig.setShot,
    setCamera: (pos, target) => {
      params.turntable = false;
      cameraRig.setCameraImmediate(pos, target);
    },
    setDoorYaw: (yaw: number) => {
      doorway.doorGroup.rotation.y = yaw;
      doorway.syncDoorSpillUniforms();
    },
    setLoopPeriod: (periodSimSec: number, startDoorYaw?: number) => {
      if (!Number.isFinite(periodSimSec) || periodSimSec <= 0) {
        loopMode = null;
        mapleLeaves.seedInitialMapleLeaves();
        return;
      }
      const baseYaw =
        typeof startDoorYaw === 'number' && Number.isFinite(startDoorYaw)
          ? startDoorYaw
          : doorway.doorGroup.rotation.y;
      simTime = 0;
      doorway.doorGroup.rotation.y = baseYaw;
      doorway.syncDoorSpillUniforms();
      loopMode = bakeLoopLeaves(periodSimSec, baseYaw);
      evaluateLoopLeaves(loopMode);
    },
    setParticlesVisible: soundscapeHandle.setParticlesVisible,
    stepThroughPortal: cameraRig.stepThroughPortal,
    getActiveRealm: cameraRig.getActiveRealm,
  };
}
