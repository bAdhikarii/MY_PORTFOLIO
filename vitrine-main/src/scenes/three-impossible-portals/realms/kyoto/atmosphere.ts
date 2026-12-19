import type { DisposableBag } from '@engine/core/disposable';
import {
  createVolumetricLightShafts,
  type VolumetricLightShaftHandle,
} from '@engine/three/atmosphere';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';
import { hashRand, kyotoGroundY, type KyotoMaterials, trailY } from './materials';

export interface KyotoAtmosphereHandle {
  setGodRaysVisible: (visible: boolean) => void;
  update: (simTime: number) => void;
}

export function addKyotoAtmosphereAndLights(
  scene: THREE.Scene,
  mats: KyotoMaterials,
  track: TrackDisposable,
  disposables: DisposableBag,
): KyotoAtmosphereHandle {
  const { leafCrimsonTex, leafGoldTex } = mats;

  // 7. Volumetric Golden Autumn God Rays (via Engine v2 atmosphere.ts!) streaming diagonally through the Torii forest
  const kyotoGodRayGroup = new THREE.Group();
  const kyotoShafts: { handle: VolumetricLightShaftHandle; baseX: number; phase: number }[] = [];
  const shaftSpecs: readonly [number, number, number][] = [
    [-0.95, -4.4, 0.0],
    [1.15, -8.2, 1.3],
    [-1.15, -12.6, 2.6],
    [0.95, -16.8, 3.9],
  ];
  for (const [bx, bz, ph] of shaftSpecs) {
    const shaft = createVolumetricLightShafts(disposables, {
      shape: 'sheets',
      sheetCount: 4,
      length: 12.2,
      topRadius: 0.45,
      bottomRadius: 2.1,
      color: '#ffd285',
      intensity: 0.21,
      fresnelPower: 1.75,
      axialFade: 1.55,
      noiseScale: 1.15,
      noiseSpeed: 0.22,
      noiseStrength: 0.52,
    });
    const groundY = trailY(bz);
    shaft.aimAt([bx + 4.4, groundY + 10.6, bz + 1.6], [bx - 0.8, groundY - 0.2, bz - 0.6]);
    kyotoGodRayGroup.add(shaft.mesh);
    kyotoShafts.push({ handle: shaft, baseX: shaft.mesh.position.x, phase: ph });
  }
  scene.add(kyotoGodRayGroup);

  // 8. 108 Fallen + 56 Drifting 5-Pointed Autumn Maple Leaves!
  const leafGeo = track(new THREE.PlaneGeometry(0.16, 0.16));
  const leafCrimsonMat = track(
    new THREE.MeshStandardMaterial({
      map: leafCrimsonTex,
      alphaTest: 0.35,
      roughness: 0.65,
      side: THREE.DoubleSide,
    }),
  );
  const leafGoldMat = track(
    new THREE.MeshStandardMaterial({
      map: leafGoldTex,
      alphaTest: 0.35,
      roughness: 0.62,
      side: THREE.DoubleSide,
    }),
  );

  for (let i = 0; i < 108; i++) {
    const fz = 1.6 - (i * 0.24 + ((i * 37) % 10) * 0.05);
    const fx = (hashRand(i * 41 + 9) - 0.5) * (i < 48 ? 4.2 : 12.0);
    const fy = (Math.abs(fx) < 2.2 ? trailY(fz) : kyotoGroundY(fx, fz)) + 0.018;
    const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? leafCrimsonMat : leafGoldMat);
    leaf.position.set(fx, fy, fz);
    leaf.rotation.set(-Math.PI / 2, 0, i * 1.25);
    leaf.scale.setScalar(0.85 + (i % 4) * 0.18);
    scene.add(leaf);
  }

  interface DriftingLeaf {
    mesh: THREE.Mesh;
    x0: number;
    z0: number;
    yBase: number;
    speed: number;
    phase: number;
  }

  const driftingLeaves: DriftingLeaf[] = [];
  for (let i = 0; i < 56; i++) {
    const dz = 0.6 - (i / 56) * 24.0;
    const dx = (hashRand(i * 53 + 17) - 0.5) * 9.5;
    const mesh = new THREE.Mesh(leafGeo, i % 3 === 0 ? leafGoldMat : leafCrimsonMat);
    mesh.scale.setScalar(0.92 + (i % 3) * 0.22);
    scene.add(mesh);
    driftingLeaves.push({
      mesh,
      x0: dx,
      z0: dz,
      yBase: Math.abs(dx) < 2.4 ? trailY(dz) : kyotoGroundY(dx, dz),
      speed: 0.34 + (i % 5) * 0.07,
      phase: i * 0.91,
    });
  }

  // 9. Kyoto Golden Afternoon Lighting Rig (rich autumn contrast, ZERO summit bloom wash-out!)
  const kyotoHemi = new THREE.HemisphereLight('#f2cf9a', '#4a301a', 0.72);
  scene.add(kyotoHemi);

  const kyotoSun = new THREE.DirectionalLight('#ffc474', 1.95);
  kyotoSun.position.set(9.5, 13.5, -4.5);
  kyotoSun.target.position.set(0, 0.5, -12.0);
  kyotoSun.castShadow = true;
  kyotoSun.shadow.mapSize.set(1024, 1024);
  kyotoSun.shadow.camera.near = 1;
  kyotoSun.shadow.camera.far = 38;
  kyotoSun.shadow.camera.left = -10;
  kyotoSun.shadow.camera.right = 10;
  kyotoSun.shadow.camera.top = 12;
  kyotoSun.shadow.camera.bottom = -12;
  kyotoSun.shadow.bias = -0.0005;
  scene.add(kyotoSun);
  scene.add(kyotoSun.target);

  const warmBounce = new THREE.PointLight('#f08a38', 11, 16, 1.5);
  warmBounce.position.set(0, 2.8, -6.2);
  scene.add(warmBounce);

  return {
    setGodRaysVisible(visible: boolean) {
      kyotoGodRayGroup.visible = visible;
    },
    update(simTime: number) {
      for (const sb of kyotoShafts) {
        sb.handle.update(simTime);
        sb.handle.mesh.position.x = sb.baseX + Math.sin(simTime * 0.35 + sb.phase) * 0.14;
      }
      for (const dl of driftingLeaves) {
        const span = 4.6;
        const drop = (simTime * dl.speed + dl.phase * 1.7) % span;
        const y = dl.yBase + span - drop;
        const swayX = Math.sin(simTime * 1.4 + dl.phase) * 0.48;
        const swayZ = Math.cos(simTime * 1.05 + dl.phase) * 0.25;
        dl.mesh.position.set(dl.x0 + swayX, y, dl.z0 + swayZ);
        dl.mesh.rotation.set(
          simTime * 1.2 + dl.phase,
          simTime * 0.9 + dl.phase * 0.5,
          Math.sin(simTime * 1.8 + dl.phase) * 0.9,
        );
      }
    },
  };
}
