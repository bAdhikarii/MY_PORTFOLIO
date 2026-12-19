import { SoundscapeController } from '@engine/core/soundscape';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import * as THREE from 'three/webgpu';
import { DOOR_POS, PORTAL_H } from '../config/constants';
import type { PortalRealmHandle } from '../types';

export interface StationSoundscapeHandle {
  setParticlesVisible: (visible: boolean) => void;
  isRainVisible: () => boolean;
  isLeavesVisible: () => boolean;
  updateAudio: (
    simTime: number,
    doorYaw: number,
    cameraPos: THREE.Vector3,
    rainIntensity: number,
  ) => void;
}

export function createStationSoundscapeAndLayers(options: {
  viewportControls: ViewportControlStore;
  rainSprites: THREE.Sprite;
  splashSprites: THREE.Sprite;
  crimsonLeavesInst: THREE.InstancedMesh;
  goldLeavesInst: THREE.InstancedMesh;
  puddleMesh: THREE.Mesh;
  doorGroup: THREE.Group;
  signalGroup: THREE.Group;
  tokyoRealm: PortalRealmHandle;
  kyotoRealm: PortalRealmHandle;
  disposables: (() => void)[];
}): StationSoundscapeHandle {
  const {
    viewportControls,
    rainSprites,
    splashSprites,
    crimsonLeavesInst,
    goldLeavesInst,
    puddleMesh,
    doorGroup,
    signalGroup,
    tokyoRealm,
    kyotoRealm,
    disposables,
  } = options;

  const soundscape = new SoundscapeController();
  soundscape.addAmbientLayer('rain', 'rainHiss', { gain: 0.34, filterHz: 2400 });
  soundscape.addAmbientLayer('tokyoHum', 'urbanHum', { gain: 0.28, pan: -0.14 });
  soundscape.addAmbientLayer('kyotoWind', 'autumnWind', { gain: 0.02, pan: 0.18 });
  const unregisterSound = viewportControls.registerSoundscape(soundscape);
  disposables.push(() => {
    unregisterSound();
    soundscape.dispose();
  });

  let rainLayerEnabled = true;
  let leavesLayerEnabled = true;
  let particlesVisible = true;
  let lastKyotoMix = 0;
  let lastChimeTime = -10;

  const syncParticleVisibility = () => {
    const showRain = rainLayerEnabled && particlesVisible;
    const showLeaves = leavesLayerEnabled && particlesVisible;
    rainSprites.visible = showRain;
    splashSprites.visible = showRain;
    crimsonLeavesInst.visible = showLeaves;
    goldLeavesInst.visible = showLeaves;
  };

  const unregisterLayers = viewportControls.registerLayerToggles([
    {
      id: 'rain',
      label: 'Rain',
      visible: true,
      onChange: (visible) => {
        rainLayerEnabled = visible;
        syncParticleVisibility();
      },
    },
    {
      id: 'leaves',
      label: 'Maple Leaves',
      visible: true,
      onChange: (visible) => {
        leavesLayerEnabled = visible;
        syncParticleVisibility();
      },
    },
    {
      id: 'puddles',
      label: 'Puddles',
      visible: true,
      onChange: (visible) => {
        puddleMesh.visible = visible;
      },
    },
    {
      id: 'portal',
      label: 'Portal',
      visible: true,
      onChange: (visible) => {
        doorGroup.visible = visible;
      },
    },
    {
      id: 'signal',
      label: 'Signal',
      visible: true,
      onChange: (visible) => {
        signalGroup.visible = visible;
      },
    },
    {
      id: 'godRays',
      label: 'God Rays',
      visible: true,
      onChange: (visible) => {
        tokyoRealm.setGodRaysVisible(visible);
        kyotoRealm.setGodRaysVisible(visible);
      },
    },
  ]);
  disposables.push(unregisterLayers);

  const doorCenterTmp = new THREE.Vector3();
  const doorNormalTmp = new THREE.Vector3();
  const camToDoorTmp = new THREE.Vector3();
  const upAxisY = new THREE.Vector3(0, 1, 0);

  return {
    setParticlesVisible(visible: boolean) {
      particlesVisible = Boolean(visible);
      syncParticleVisibility();
    },
    isRainVisible: () => rainLayerEnabled && particlesVisible,
    isLeavesVisible: () => leavesLayerEnabled && particlesVisible,
    updateAudio(simTime, doorYaw, cameraPos, rainIntensity) {
      doorCenterTmp.set(DOOR_POS.x, PORTAL_H * 0.5, DOOR_POS.z);
      doorNormalTmp.set(0, 0, 1).applyAxisAngle(upAxisY, doorYaw);
      camToDoorTmp.copy(cameraPos).sub(doorCenterTmp);
      const camDoorDist = Math.max(0.01, camToDoorTmp.length());
      const cosFacingTokyo = camToDoorTmp.dot(doorNormalTmp) / camDoorDist;
      const kyotoMix = Math.max(0, Math.min(1, (-cosFacingTokyo + 0.15) / 0.85));
      const rainBase = rainLayerEnabled ? Math.min(1.4, rainIntensity) : 0;
      soundscape.setLayerGain('rain', rainBase * (0.36 - 0.12 * kyotoMix), 0.25);
      soundscape.setLayerGain('tokyoHum', 0.28 * (1 - kyotoMix * 0.88), 0.25);
      soundscape.setLayerGain('kyotoWind', 0.02 + 0.36 * kyotoMix, 0.25);
      if (kyotoMix > 0.65 && lastKyotoMix <= 0.65 && simTime - lastChimeTime > 6.5) {
        lastChimeTime = simTime;
        soundscape.playEffect('shrineChime', {
          gain: 0.34,
          pitch: 0.96 + (Math.sin(simTime * 1.7) * 0.5 + 0.5) * 0.12,
          pan: 0.15,
        });
      }
      lastKyotoMix = kyotoMix;
    },
  };
}
