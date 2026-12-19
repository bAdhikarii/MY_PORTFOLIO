import * as THREE from 'three/webgpu';
import { THREAT_TARGETS_WORLD } from '../config/constants';
import { normalizeAngleRad, randomRange } from '../config/math-utils';
import type { LeopardBattlefieldParams } from '../types';
import type { LeopardTankRig } from './leopard-tank';

export interface TurretControllerHandle {
  aimAndFire: (targetWorld?: THREE.Vector3) => void;
  applyMainGunRecoil: () => void;
  applyArtilleryShock: (impactPos: THREE.Vector3) => number;
  applyHeavyRicochetJolt: () => void;
  hideLaser: () => void;
  reset: () => void;
  update: (
    dt: number,
    rawDt: number,
    elapsed: number,
    params: LeopardBattlefieldParams,
    showLaser: boolean,
  ) => void;
}

export function createTurretController(
  tank: LeopardTankRig,
  laserHitTargets: THREE.Object3D[],
  onExecuteMainGunFire: () => void,
): TurretControllerHandle {
  const {
    tankRoot,
    hullSuspGroup,
    turretPivot,
    mg3Pivot,
    periPivot,
    gunElevPivot,
    gunRecoilGroup,
    laserBeam,
    laserMat,
    laserDot,
    laserDotMat,
    details,
  } = tank;

  let turretYaw = -0.26;
  let turretTargetYaw = -0.26;
  let gunPitch = 0.04;
  let gunTargetPitch = 0.04;

  let gunPhase: 'slewing' | 'locking' | 'cooldown' = 'slewing';
  let gunPhaseTimer = 1.4;
  let laserAlpha = 0;

  let barrelRecoilZ = 0;
  let barrelRecoilVel = 0;
  let hullPitchAngle = 0;
  let hullPitchVel = 0;
  let hullRollAngle = 0;
  let hullRollVel = 0;
  let hullBounceY = 0;
  let hullBounceVel = 0;
  let turretShockYaw = 0;
  let turretShockVel = 0;

  let lastThreatIdx = 0;
  let laserRaycastCooldown = 0;
  let lastLaserDist = 0;
  const lastLaserDotPos = new THREE.Vector3();

  const laserRaycaster = new THREE.Raycaster();
  const laserOriginWorld = new THREE.Vector3();
  const laserDirWorld = new THREE.Vector3();
  const laserAimWorld = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  const pickNextThreatTarget = () => {
    tankRoot.updateMatrixWorld(true);
    let idx = Math.floor(Math.random() * THREAT_TARGETS_WORLD.length);
    if (idx === lastThreatIdx) {
      idx = (idx + 1 + Math.floor(Math.random() * 2)) % THREAT_TARGETS_WORLD.length;
    }
    lastThreatIdx = idx;
    const tgt = THREAT_TARGETS_WORLD[idx] ?? [3.85, 0.58, 0.55];
    const localTgt = new THREE.Vector3(tgt[0], tgt[1], tgt[2]);
    tankRoot.worldToLocal(localTgt);
    const dx = localTgt.x;
    const dz = localTgt.z - 0.16;
    turretTargetYaw = Math.atan2(dx, dz);
    const horiz = Math.max(1.8, Math.hypot(dx, dz));
    gunTargetPitch = Math.max(-0.14, Math.min(0.14, Math.atan2(localTgt.y - 1.41, horiz)));
    gunPhase = 'slewing';
  };

  const applyMainGunRecoil = () => {
    barrelRecoilZ = -0.44;
    barrelRecoilVel = -1.25;
    hullPitchVel += Math.cos(turretYaw) * 0.92;
    hullRollVel += Math.sin(turretYaw) * 0.86;
    details.exciteAntennas(Math.cos(turretYaw) * 4.4, Math.sin(turretYaw) * 4.2);
  };

  const applyArtilleryShock = (impactPos: THREE.Vector3): number => {
    const awayX = tankRoot.position.x - impactPos.x;
    const awayZ = tankRoot.position.z - impactPos.z;
    const distToTank = Math.hypot(awayX, awayZ);
    const invD = 1 / Math.max(1.4, distToTank);
    const shockProximity = Math.max(0.25, Math.min(1.35, 4.6 / Math.max(1.8, distToTank)));
    hullPitchVel += awayZ * invD * 0.68 * shockProximity;
    hullRollVel -= awayX * invD * 0.76 * shockProximity;
    hullBounceVel -= 0.34 * shockProximity;
    turretShockVel += (awayX >= 0 ? 1 : -1) * 0.24 * shockProximity;
    details.exciteAntennas(
      awayZ * invD * 3.4 * shockProximity,
      -awayX * invD * 3.4 * shockProximity,
    );
    return distToTank;
  };

  const applyHeavyRicochetJolt = () => {
    hullRollVel += (Math.random() > 0.5 ? 1 : -1) * 0.32;
    hullPitchVel -= 0.22;
  };

  const aimAndFire = (targetWorld?: THREE.Vector3) => {
    if (targetWorld) {
      const localTarget = targetWorld.clone();
      tankRoot.worldToLocal(localTarget);
      const dx = localTarget.x;
      const dz = localTarget.z - 0.16;
      turretTargetYaw = Math.atan2(dx, dz);
      const horiz = Math.max(1.5, Math.hypot(dx, dz));
      gunTargetPitch = Math.max(-0.06, Math.min(0.18, Math.atan2(localTarget.y - 1.41, horiz)));
      gunPhase = 'locking';
      gunPhaseTimer = 0.28;
    } else {
      onExecuteMainGunFire();
      gunPhase = 'cooldown';
      gunPhaseTimer = randomRange(4.8, 6.8);
    }
  };

  const hideLaser = () => {
    laserBeam.visible = false;
    laserDot.visible = false;
  };

  const reset = () => {
    turretTargetYaw = -0.26;
    gunTargetPitch = 0.04;
  };

  const update = (
    dt: number,
    rawDt: number,
    elapsed: number,
    params: LeopardBattlefieldParams,
    showLaser: boolean,
  ) => {
    details.updateAntennas(dt, elapsed);

    periPivot.rotation.y = Math.sin(elapsed * 0.72) * 1.85 + Math.cos(elapsed * 0.29) * 0.9;
    mg3Pivot.rotation.y = Math.sin(elapsed * 0.45 + 1.1) * 0.42;

    const tempo = Math.max(0.25, params.combatTempo);
    const yawDiff = normalizeAngleRad(turretTargetYaw - turretYaw);
    const maxSlew = 1.05 * dt * Math.min(1.6, 0.65 + tempo * 0.35);
    if (Math.abs(yawDiff) <= maxSlew) {
      turretYaw = turretTargetYaw;
    } else {
      turretYaw += Math.sign(yawDiff) * maxSlew;
    }
    turretShockVel += (-42.0 * turretShockYaw - 8.5 * turretShockVel) * dt;
    turretShockYaw += turretShockVel * dt;
    turretPivot.rotation.y = turretYaw + turretShockYaw;

    const pitchDiff = gunTargetPitch - gunPitch;
    gunPitch += Math.sign(pitchDiff) * Math.min(Math.abs(pitchDiff), 0.38 * dt);
    gunElevPivot.rotation.x = -gunPitch;

    if (params.autoCombat) {
      if (gunPhase === 'slewing') {
        if (Math.abs(yawDiff) < 0.025 && Math.abs(pitchDiff) < 0.01) {
          gunPhase = 'locking';
          gunPhaseTimer = 0.52;
        }
      } else if (gunPhase === 'locking') {
        gunPhaseTimer -= dt;
        laserAlpha = gunPhaseTimer > 0.06 ? (Math.sin(elapsed * 42.0) > -0.25 ? 0.92 : 0.25) : 0;
        if (gunPhaseTimer <= 0) {
          laserAlpha = 0;
          onExecuteMainGunFire();
          gunPhase = 'cooldown';
          gunPhaseTimer = randomRange(4.8, 7.2) / tempo;
        }
      } else {
        gunPhaseTimer -= dt;
        if (gunPhaseTimer <= 0) {
          pickNextThreatTarget();
        }
      }
    } else if (gunPhase === 'locking') {
      gunPhaseTimer -= dt;
      laserAlpha = gunPhaseTimer > 0.05 ? 0.88 : 0;
      if (Math.abs(yawDiff) < 0.04 && gunPhaseTimer <= 0) {
        laserAlpha = 0;
        onExecuteMainGunFire();
        gunPhase = 'cooldown';
        gunPhaseTimer = 2.0;
      }
    }

    // Throttle high-poly Blender mesh raycasts to ~20Hz to protect frame pacing.
    if (laserAlpha > 0.01 && showLaser) {
      laserBeam.rotation.x = -gunPitch;
      laserRaycastCooldown -= rawDt;
      if (laserRaycastCooldown <= 0 || lastLaserDist <= 0) {
        laserRaycastCooldown = 0.05;
        tankRoot.updateMatrixWorld(true);
        laserBeam.getWorldPosition(laserOriginWorld);
        laserAimWorld
          .set(0, 0, 1)
          .applyQuaternion(laserBeam.getWorldQuaternion(tmpQuat))
          .normalize();
        laserDirWorld.copy(laserAimWorld);
        laserRaycaster.set(laserOriginWorld, laserDirWorld);
        laserRaycaster.far = 11.5;
        const lHits = laserRaycaster.intersectObjects(laserHitTargets, false);
        const firstHit = lHits[0];
        if (firstHit && firstHit.distance > 0.35) {
          lastLaserDist = firstHit.distance;
          lastLaserDotPos.copy(firstHit.point).addScaledVector(laserDirWorld, -0.02);
        } else {
          lastLaserDist = 0;
        }
      }
      if (lastLaserDist > 0.35) {
        laserMat.opacity = laserAlpha;
        laserBeam.scale.set(1, 1, lastLaserDist);
        laserBeam.visible = true;
        laserDot.position.copy(lastLaserDotPos);
        laserDotMat.opacity = laserAlpha;
        laserDot.visible = true;
      } else {
        laserBeam.visible = false;
        laserDot.visible = false;
      }
    } else {
      laserRaycastCooldown = 0;
      lastLaserDist = 0;
      laserMat.opacity = 0;
      laserBeam.visible = false;
      laserDot.visible = false;
    }

    if (Math.abs(barrelRecoilZ) > 0.0005 || Math.abs(barrelRecoilVel) > 0.0005) {
      const springK = 36.0;
      const damp = 10.5;
      barrelRecoilVel += (-springK * barrelRecoilZ - damp * barrelRecoilVel) * dt;
      barrelRecoilZ = Math.max(-0.42, Math.min(0.02, barrelRecoilZ + barrelRecoilVel * dt));
      gunRecoilGroup.position.z = barrelRecoilZ;
    }

    const suspK = 22.0;
    const suspDamp = 4.8;
    hullPitchVel += (-suspK * hullPitchAngle - suspDamp * hullPitchVel) * dt;
    hullPitchAngle += hullPitchVel * dt;
    hullRollVel += (-suspK * hullRollAngle - suspDamp * hullRollVel) * dt;
    hullRollAngle += hullRollVel * dt;
    hullBounceVel += (-48.0 * hullBounceY - 8.2 * hullBounceVel) * dt;
    hullBounceY = Math.max(-0.07, Math.min(0.05, hullBounceY + hullBounceVel * dt));
    const engineVib = Math.sin(elapsed * 34.0) * 0.0009;
    hullSuspGroup.position.y = hullBounceY;
    hullSuspGroup.rotation.x = hullPitchAngle + engineVib;
    hullSuspGroup.rotation.z = hullRollAngle;
  };

  return {
    aimAndFire,
    applyMainGunRecoil,
    applyArtilleryShock,
    applyHeavyRicochetJolt,
    hideLaser,
    reset,
    update,
  };
}
