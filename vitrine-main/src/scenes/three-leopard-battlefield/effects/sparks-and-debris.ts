import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { sampleStreetHeight } from '../battlefield/terrain-geometry';
import { PUDDLE_Y, SLAB_HALF_X, SLAB_HALF_Z } from '../config/constants';
import { randomRange } from '../config/math-utils';

export const SPARK_POOL = 900;
const DEBRIS_POOL = 40;

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  hotness: number;
}

interface FlyingDebris {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  scale: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface SparksAndDebrisHandle {
  spawnSparkShower: (
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    ricochetDir: THREE.Vector3,
    count: number,
    speedScale: number,
    heavy: boolean,
  ) => void;
  spawnBlastDebris: (origin: THREE.Vector3, count: number, speedScale: number) => void;
  setSparksVisible: (visible: boolean) => void;
  setDebrisVisible: (visible: boolean) => void;
  update: (dt: number) => void;
}

export function createSparksAndDebrisSystem(
  scene: THREE.Scene,
  concreteCutMat: THREE.Material,
  disposables: DisposableBag,
): SparksAndDebrisHandle {
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  const sparkGeo = disposables.track(new THREE.BoxGeometry(0.0072, 0.0072, 1.0));
  const sparkMat = disposables.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(5.4, 2.35, 0.55),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const sparkInstanced = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL);
  sparkInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkInstanced.frustumCulled = false;
  sparkInstanced.renderOrder = 15;
  scene.add(sparkInstanced);

  const sparks: SparkParticle[] = [];
  for (let i = 0; i < SPARK_POOL; i++) {
    sparkInstanced.setMatrixAt(i, zeroMatrix);
    sparkInstanced.setColorAt(i, new THREE.Color(1, 0.6, 0.18));
    sparks.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 0.6,
      size: 1,
      hotness: 1,
    });
  }
  sparkInstanced.instanceMatrix.needsUpdate = true;
  if (sparkInstanced.instanceColor) sparkInstanced.instanceColor.needsUpdate = true;
  let sparkCursor = 0;

  const debrisGeo = disposables.track(new THREE.DodecahedronGeometry(0.068, 0));
  const debrisInstanced = new THREE.InstancedMesh(debrisGeo, concreteCutMat, DEBRIS_POOL);
  debrisInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisInstanced.castShadow = true;
  debrisInstanced.frustumCulled = false;
  scene.add(debrisInstanced);

  const debrisPool: FlyingDebris[] = [];
  for (let i = 0; i < DEBRIS_POOL; i++) {
    debrisInstanced.setMatrixAt(i, zeroMatrix);
    debrisPool.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      rotVel: new THREE.Vector3(),
      scale: new THREE.Vector3(1, 1, 1),
      life: 0,
      maxLife: 1.8,
    });
  }
  debrisInstanced.instanceMatrix.needsUpdate = true;
  let debrisCursor = 0;

  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpMat4 = new THREE.Matrix4();
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const zAxis = new THREE.Vector3(0, 0, 1);

  const spawnSparkShower = (
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    ricochetDir: THREE.Vector3,
    count: number,
    speedScale: number,
    heavy: boolean,
  ) => {
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor % SPARK_POOL];
      if (!s) continue;
      sparkCursor += 1;
      s.active = true;
      s.pos.copy(origin).addScaledVector(normal, 0.03);
      const rx = (Math.random() - 0.5) * 2.0;
      const ry = Math.random() * 1.45 - 0.15;
      const rz = (Math.random() - 0.5) * 2.0;
      const bias = Math.random() < 0.55 ? 0.65 : 0.25;
      s.vel
        .set(
          ricochetDir.x * bias + normal.x * 0.55 + rx * 0.95,
          ricochetDir.y * bias + normal.y * 0.65 + ry * 0.95,
          ricochetDir.z * bias + normal.z * 0.55 + rz * 0.95,
        )
        .normalize()
        .multiplyScalar(randomRange(3.2, 11.8) * speedScale);
      s.maxLife = randomRange(heavy ? 0.48 : 0.28, heavy ? 1.18 : 0.72);
      s.life = s.maxLife;
      s.size = randomRange(heavy ? 1.15 : 0.72, heavy ? 2.15 : 1.38);
      s.hotness = randomRange(0.7, 1.35);
    }
  };

  const spawnBlastDebris = (origin: THREE.Vector3, count: number, speedScale: number) => {
    for (let i = 0; i < count; i++) {
      const db = debrisPool[debrisCursor % DEBRIS_POOL];
      if (!db) continue;
      debrisCursor += 1;
      db.active = true;
      const ang = Math.random() * Math.PI * 2;
      const rad = randomRange(0.08, 0.52);
      db.pos.set(
        origin.x + Math.cos(ang) * rad,
        origin.y + randomRange(0.08, 0.25),
        origin.z + Math.sin(ang) * rad,
      );
      const horizSpd = randomRange(1.8, 6.2) * speedScale;
      db.vel.set(
        Math.cos(ang) * horizSpd,
        randomRange(4.4, 9.6) * speedScale,
        Math.sin(ang) * horizSpd,
      );
      db.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      db.rotVel.set(randomRange(-9, 9), randomRange(-9, 9), randomRange(-9, 9));
      db.scale.set(randomRange(0.55, 1.55), randomRange(0.4, 1.1), randomRange(0.55, 1.45));
      db.maxLife = randomRange(1.25, 2.35);
      db.life = db.maxLife;
    }
  };

  const update = (dt: number) => {
    let sparksDirty = false;
    for (let i = 0; i < SPARK_POOL; i++) {
      const s = sparks[i];
      if (!s?.active) continue;
      sparksDirty = true;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        sparkInstanced.setMatrixAt(i, zeroMatrix);
        continue;
      }

      s.vel.y -= 14.8 * dt;
      s.vel.multiplyScalar(1 - 0.65 * dt);
      s.pos.addScaledVector(s.vel, dt);

      if (Math.abs(s.pos.x) < SLAB_HALF_X && Math.abs(s.pos.z) < SLAB_HALF_Z) {
        const gY = Math.max(PUDDLE_Y, sampleStreetHeight(s.pos.x, s.pos.z)) + 0.025;
        if (s.pos.y < gY && s.vel.y < 0) {
          s.pos.y = gY;
          s.vel.y = -s.vel.y * 0.42;
          s.vel.x *= 0.72;
          s.vel.z *= 0.72;
        }
      }

      const lifeFrac = s.life / s.maxLife;
      const spd = s.vel.length();
      tmpDir.copy(s.vel).divideScalar(Math.max(0.001, spd));
      tmpQuat.setFromUnitVectors(zAxis, tmpDir);
      const streakLen =
        Math.max(0.05, Math.min(0.48, spd * 0.032)) * s.size * (0.4 + lifeFrac * 0.6);
      const thick = (0.42 + lifeFrac * 0.44) * Math.min(1.2, s.size * 0.78);
      tmpScale.set(thick, thick, streakLen);
      tmpMat4.compose(s.pos, tmpQuat, tmpScale);
      sparkInstanced.setMatrixAt(i, tmpMat4);

      tmpColor.setRGB(
        1.0 * s.hotness,
        (0.28 + 0.72 * lifeFrac) * s.hotness,
        (0.05 + 0.68 * lifeFrac * lifeFrac) * s.hotness,
      );
      sparkInstanced.setColorAt(i, tmpColor);
    }
    if (sparksDirty) {
      sparkInstanced.instanceMatrix.needsUpdate = true;
      if (sparkInstanced.instanceColor) sparkInstanced.instanceColor.needsUpdate = true;
    }

    let debrisDirty = false;
    for (let i = 0; i < DEBRIS_POOL; i++) {
      const db = debrisPool[i];
      if (!db?.active) continue;
      debrisDirty = true;
      db.life -= dt;
      if (db.life <= 0) {
        db.active = false;
        debrisInstanced.setMatrixAt(i, zeroMatrix);
        continue;
      }
      db.vel.y -= 15.8 * dt;
      db.pos.addScaledVector(db.vel, dt);
      db.rot.x += db.rotVel.x * dt;
      db.rot.y += db.rotVel.y * dt;
      db.rot.z += db.rotVel.z * dt;
      if (Math.abs(db.pos.x) < SLAB_HALF_X && Math.abs(db.pos.z) < SLAB_HALF_Z) {
        const gY = Math.max(PUDDLE_Y, sampleStreetHeight(db.pos.x, db.pos.z)) + 0.04;
        if (db.pos.y < gY && db.vel.y < 0) {
          db.pos.y = gY;
          db.vel.y = -db.vel.y * 0.36;
          db.vel.x *= 0.66;
          db.vel.z *= 0.66;
          db.rotVel.multiplyScalar(0.65);
        }
      }
      const fadeSc = Math.min(1, (db.life / db.maxLife) * 3.0);
      tmpQuat.setFromEuler(db.rot);
      tmpScale.copy(db.scale).multiplyScalar(fadeSc);
      tmpMat4.compose(db.pos, tmpQuat, tmpScale);
      debrisInstanced.setMatrixAt(i, tmpMat4);
    }
    if (debrisDirty) {
      debrisInstanced.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    spawnSparkShower,
    spawnBlastDebris,
    setSparksVisible: (visible) => {
      sparkInstanced.visible = visible;
    },
    setDebrisVisible: (visible) => {
      debrisInstanced.visible = visible;
    },
    update,
  };
}
