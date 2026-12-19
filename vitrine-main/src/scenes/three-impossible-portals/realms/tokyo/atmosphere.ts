import type { DisposableBag } from '@engine/core/disposable';
import {
  createVolumetricLightShafts,
  type VolumetricLightShaftHandle,
} from '@engine/three/atmosphere';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';

export interface TokyoAtmosphereHandle {
  setGodRaysVisible: (visible: boolean) => void;
  update: (simTime: number) => void;
}

export function addTokyoAtmosphereAndLights(
  scene: THREE.Scene,
  streetGroup: THREE.Group,
  track: TrackDisposable,
  disposables: DisposableBag,
): TokyoAtmosphereHandle {
  // 10. Falling Neon-Lit Rain Streaks Inside the Tokyo Alley (Single InstancedMesh = 1 Draw Call!)
  const tokyoRainCount = 140;
  const tokyoRainGeo = track(new THREE.PlaneGeometry(0.016, 0.48));
  const tokyoRainMat = track(
    new THREE.MeshBasicMaterial({
      color: '#a8dcff',
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const tokyoRainInst = track(new THREE.InstancedMesh(tokyoRainGeo, tokyoRainMat, tokyoRainCount));
  tokyoRainInst.renderOrder = 12;
  tokyoRainInst.frustumCulled = false;
  streetGroup.add(tokyoRainInst);
  const rainDummy = new THREE.Object3D();
  const tokyoRainDrops: { x: number; z: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < tokyoRainCount; i++) {
    const rx = (((i * 73) % 100) / 100 - 0.5) * 14.0;
    const rz = -1.2 - ((i * 37) % 100) * 0.24;
    tokyoRainDrops.push({
      x: rx,
      z: rz,
      speed: 7.5 + (i % 5) * 1.1,
      phase: i * 0.37,
    });
  }

  // 10b. Subtle Volumetric Sodium Streetlamp & Police Headlight Rain Cones (via Engine v2 atmosphere.ts!)
  const tokyoVolumetricGroup = new THREE.Group();
  const tokyoShafts: VolumetricLightShaftHandle[] = [];
  for (const [lx, lz] of [
    [-4.15, -5.6],
    [4.15, -6.4],
  ] as const) {
    const lampCone = createVolumetricLightShafts(disposables, {
      shape: 'cone',
      length: 4.5,
      topRadius: 0.14,
      bottomRadius: 1.55,
      color: '#ffce8a',
      intensity: 0.17,
      fresnelPower: 2.35,
      axialFade: 1.65,
      noiseScale: 1.5,
      noiseSpeed: 0.35,
      noiseStrength: 0.45,
    });
    lampCone.aimAt([lx, 4.46, lz], [lx * 0.85, 0.0, lz]);
    tokyoVolumetricGroup.add(lampCone.mesh);
    tokyoShafts.push(lampCone);
  }
  // Subtle cool-white patrol-car headlight cones projecting down the rain-slicked avenue
  for (const hx of [-2.96, -1.88]) {
    const hlCone = createVolumetricLightShafts(disposables, {
      shape: 'cone',
      length: 5.4,
      topRadius: 0.09,
      bottomRadius: 0.92,
      color: '#d8f0ff',
      intensity: 0.14,
      fresnelPower: 2.5,
      axialFade: 1.85,
      noiseScale: 1.8,
      noiseSpeed: 0.42,
      noiseStrength: 0.4,
    });
    hlCone.aimAt([hx, 0.64, -10.15], [hx - 0.18, 0.04, -15.4]);
    tokyoVolumetricGroup.add(hlCone.mesh);
    tokyoShafts.push(hlCone);
  }
  streetGroup.add(tokyoVolumetricGroup);

  // 11. Tokyo Lighting Rig (off-axis balanced neon fill — ZERO center crosswalk/billboard or patrol-car white glare!)
  const hemi = new THREE.HemisphereLight('#42689e', '#16121e', 1.15);
  scene.add(hemi);

  const keyCyan = new THREE.PointLight('#38ddff', 16, 26, 1.5);
  keyCyan.position.set(-4.2, 6.4, -4.8);
  scene.add(keyCyan);

  const keyMagenta = new THREE.PointLight('#ff4c96', 34, 26, 1.45);
  keyMagenta.position.set(3.2, 5.2, -9.2);
  scene.add(keyMagenta);

  const crossLeftFill = new THREE.PointLight('#48d4ff', 32, 34, 1.4);
  crossLeftFill.position.set(-14.0, 7.6, -21.0);
  scene.add(crossLeftFill);

  const crossRightFill = new THREE.PointLight('#ff5aa4', 32, 34, 1.4);
  crossRightFill.position.set(14.0, 7.6, -21.0);
  scene.add(crossRightFill);

  const dirLight = new THREE.DirectionalLight('#a8ceff', 0.92);
  dirLight.position.set(-4, 14, -8);
  scene.add(dirLight);

  return {
    setGodRaysVisible(visible: boolean) {
      tokyoVolumetricGroup.visible = visible;
    },
    update(simTime: number) {
      for (const shaft of tokyoShafts) {
        shaft.update(simTime);
      }
      for (let i = 0; i < tokyoRainDrops.length; i++) {
        const rd = tokyoRainDrops[i];
        if (!rd) continue;
        const y = 7.4 - ((simTime * rd.speed + rd.phase * 2.7) % 7.4);
        rainDummy.position.set(rd.x, y, rd.z);
        rainDummy.updateMatrix();
        tokyoRainInst.setMatrixAt(i, rainDummy.matrix);
      }
      tokyoRainInst.instanceMatrix.needsUpdate = true;
    },
  };
}
