import type { SoundscapeController } from '@engine/core/soundscape';
import * as THREE from 'three/webgpu';
import { sampleStreetHeight } from '../battlefield/terrain-geometry';
import { ARTILLERY_ZONES } from '../config/constants';
import { randomRange } from '../config/math-utils';
import type { SceneSharedUniforms } from '../types';

export interface ArtilleryCallbacks {
  triggerRipple: (x: number, z: number, strength: number) => void;
  addCameraShake: (amount: number) => void;
  addBlastWind: (amount: number) => void;
  applyTankArtilleryShock: (impactPos: THREE.Vector3) => number;
  getTankPosition: () => THREE.Vector3;
  spawnTankShockDust: (
    tankPos: THREE.Vector3,
    awayX: number,
    awayZ: number,
    invD: number,
    showSmoke: boolean,
  ) => void;
  spawnArtilleryPlumes: (impactPos: THREE.Vector3, showSmoke: boolean) => void;
  spawnSparkShower: (
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    ricochetDir: THREE.Vector3,
    count: number,
    speedScale: number,
    heavy: boolean,
  ) => void;
  spawnBlastDebris: (origin: THREE.Vector3, count: number, speedScale: number) => void;
}

export interface ArtilleryStrikeHandle {
  triggerArtilleryStrike: (explicitImpact?: THREE.Vector3, showTracers?: boolean) => void;
  hideShell: () => void;
  update: (
    dt: number,
    elapsed: number,
    tempo: number,
    autoCombat: boolean,
    showTracers: boolean,
    showSmoke: boolean,
  ) => void;
}

export function createArtilleryStrikeSystem(
  scene: THREE.Scene,
  tracerCoreGeo: THREE.BufferGeometry,
  apShellMat: THREE.Material,
  explosionLight: THREE.PointLight,
  uniforms: SceneSharedUniforms,
  soundscape: SoundscapeController,
  callbacks: ArtilleryCallbacks,
): ArtilleryStrikeHandle {
  const { uExplPos, uExplFlash } = uniforms;

  const bombShellMesh = new THREE.Mesh(tracerCoreGeo, apShellMat);
  bombShellMesh.visible = false;
  bombShellMesh.frustumCulled = false;
  scene.add(bombShellMesh);

  const activeBomb = {
    active: false,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    target: new THREE.Vector3(),
    mesh: bombShellMesh,
  };

  let explosionLightTimer = 0;
  let nextArtilleryTimer = 3.2;

  const upAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  const detonateArtilleryBlast = (impactPos: THREE.Vector3, showSmoke: boolean) => {
    explosionLight.position.set(impactPos.x, impactPos.y + 0.95, impactPos.z);
    explosionLight.intensity = 62.0;
    explosionLightTimer = 0.58;
    uExplPos.value.copy(explosionLight.position);
    uExplFlash.value = 1.0;
    callbacks.triggerRipple(impactPos.x, impactPos.z, 1.45);
    soundscape.playEffect('artilleryThud', {
      gain: 0.78,
      pitch: randomRange(0.88, 1.12),
      pan: Math.max(-0.85, Math.min(0.85, impactPos.x / 6)),
    });

    callbacks.addCameraShake(0.19);
    callbacks.addBlastWind(1.35);

    const tankPos = callbacks.getTankPosition();
    const awayX = tankPos.x - impactPos.x;
    const awayZ = tankPos.z - impactPos.z;
    const distToTank = callbacks.applyTankArtilleryShock(impactPos);
    const invD = 1 / Math.max(1.4, distToTank);

    if (distToTank < 5.5) {
      callbacks.spawnTankShockDust(tankPos, awayX, awayZ, invD, showSmoke);
      callbacks.spawnBlastDebris(
        new THREE.Vector3(tankPos.x, tankPos.y + 0.14, tankPos.z),
        8,
        0.34,
      );
    }

    callbacks.spawnSparkShower(impactPos, upAxis, upAxis, 210, 1.58, true);
    callbacks.spawnBlastDebris(impactPos, 36, 1.12);
    callbacks.spawnArtilleryPlumes(impactPos, showSmoke);
  };

  const triggerArtilleryStrike = (explicitImpact?: THREE.Vector3, showTracers = true) => {
    const zone = ARTILLERY_ZONES[Math.floor(Math.random() * ARTILLERY_ZONES.length)] ?? [
      2.35, 2.65,
    ];
    const tx = explicitImpact ? explicitImpact.x : zone[0] + randomRange(-0.45, 0.45);
    const tz = explicitImpact ? explicitImpact.z : zone[1] + randomRange(-0.45, 0.45);
    const ty = sampleStreetHeight(tx, tz) + 0.04;

    activeBomb.active = true;
    activeBomb.target.set(tx, ty, tz);
    activeBomb.pos.set(tx + randomRange(-4.2, 4.2), ty + 14.5, tz + randomRange(-4.2, 4.2));
    activeBomb.vel.copy(activeBomb.target).sub(activeBomb.pos).normalize().multiplyScalar(44.0);
    activeBomb.mesh.visible = showTracers;
  };

  const hideShell = () => {
    activeBomb.mesh.visible = false;
  };

  const update = (
    dt: number,
    elapsed: number,
    tempo: number,
    autoCombat: boolean,
    showTracers: boolean,
    showSmoke: boolean,
  ) => {
    if (explosionLightTimer > 0) {
      explosionLightTimer = Math.max(0, explosionLightTimer - dt);
      const ef = explosionLightTimer / 0.58;
      const flick = 0.82 + Math.sin(elapsed * 44.0) * 0.18;
      explosionLight.intensity = 62.0 * ef * ef * flick;
      uExplFlash.value = ef * ef;
      if (explosionLightTimer <= 0) {
        explosionLight.intensity = 0;
        uExplFlash.value = 0;
      }
    }

    if (autoCombat) {
      nextArtilleryTimer -= dt * tempo;
      if (nextArtilleryTimer <= 0 && !activeBomb.active) {
        triggerArtilleryStrike(undefined, showTracers);
        nextArtilleryTimer = randomRange(4.8, 7.6);
      }
    }

    if (activeBomb.active) {
      activeBomb.pos.addScaledVector(activeBomb.vel, dt);
      activeBomb.mesh.position.copy(activeBomb.pos);
      tmpDir.copy(activeBomb.vel).normalize();
      tmpQuat.setFromUnitVectors(zAxis, tmpDir);
      activeBomb.mesh.quaternion.copy(tmpQuat);
      activeBomb.mesh.scale.set(0.048, 0.048, 2.8);
      if (activeBomb.pos.y <= activeBomb.target.y + 0.15) {
        activeBomb.active = false;
        activeBomb.mesh.visible = false;
        detonateArtilleryBlast(activeBomb.target, showSmoke);
      }
    }
  };

  return { triggerArtilleryStrike, hideShell, update };
}
