import type { DisposableBag } from '@engine/core/disposable';
import type { SoundscapeController } from '@engine/core/soundscape';
import * as THREE from 'three/webgpu';
import { ARMOR_HIT_ZONES } from '../config/constants';
import { randomRange } from '../config/math-utils';
import type { LeopardTankRig } from '../vehicle/leopard-tank';

const TRACER_POOL = 16;

interface ActiveTracer {
  active: boolean;
  heavy: boolean;
  allowScorch: boolean;
  phase: 'incoming' | 'ricochet' | 'outgoing';
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetPos: THREE.Vector3;
  hitNormal: THREE.Vector3;
  onTurret: boolean;
  localHit: THREE.Vector3;
  localNormal: THREE.Vector3;
  life: number;
  maxLife: number;
  length: number;
  radius: number;
  mesh: THREE.Mesh;
}

export interface RicochetImpactCallbacks {
  triggerImpactLight: (
    pos: THREE.Vector3,
    intensity: number,
    duration: number,
    hex?: string,
  ) => void;
  spawnArmorScorch: (
    onTurret: boolean,
    localPos: THREE.Vector3,
    localNormal: THREE.Vector3,
    heavy: boolean,
    visible: boolean,
    localIncomingDir?: THREE.Vector3,
  ) => void;
  spawnSparkShower: (
    origin: THREE.Vector3,
    normal: THREE.Vector3,
    ricochetDir: THREE.Vector3,
    count: number,
    speedScale: number,
    heavy: boolean,
  ) => void;
  onHeavyRicochetHit: (worldPos: THREE.Vector3) => void;
}

export interface TracerRicochetHandle {
  readonly tracerCoreGeo: THREE.BufferGeometry;
  readonly apShellMat: THREE.MeshBasicMaterial;
  spawnIncomingRicochet: (
    heavy: boolean,
    explicitWorldHit?: THREE.Vector3,
    explicitWorldNormal?: THREE.Vector3,
    explicitOnTurret?: boolean,
    allowScorch?: boolean,
  ) => void;
  spawnOutgoingMainRound: (muzzlePos: THREE.Vector3, muzzleDir: THREE.Vector3) => void;
  triggerTracerBurst: (count?: number, hitPointWorld?: THREE.Vector3) => void;
  hideAll: () => void;
  update: (dt: number, tempo: number, autoCombat: boolean, showTracers: boolean) => void;
}

export function createTracerRicochetSystem(
  scene: THREE.Scene,
  tank: LeopardTankRig,
  soundscape: SoundscapeController,
  callbacks: RicochetImpactCallbacks,
  disposables: DisposableBag,
): TracerRicochetHandle {
  const { tankRoot, hullSuspGroup, turretPivot, turretArmorMesh, hullMesh } = tank;

  const tracerCoreGeo = disposables.track(new THREE.CylinderGeometry(1, 1, 1, 8, 1, false));
  tracerCoreGeo.rotateX(Math.PI / 2);

  const mgTracerMat = disposables.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(6.2, 2.2, 0.55),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const apShellMat = disposables.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(9.5, 4.4, 1.15),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const mainRoundMat = disposables.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(11.0, 6.8, 2.1),
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const tracers: ActiveTracer[] = [];
  for (let i = 0; i < TRACER_POOL; i++) {
    const m = new THREE.Mesh(tracerCoreGeo, mgTracerMat);
    m.visible = false;
    m.frustumCulled = false;
    m.renderOrder = 14;
    scene.add(m);
    tracers.push({
      active: false,
      heavy: false,
      allowScorch: true,
      phase: 'incoming',
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      hitNormal: new THREE.Vector3(0, 1, 0),
      onTurret: true,
      localHit: new THREE.Vector3(),
      localNormal: new THREE.Vector3(0, 1, 0),
      life: 0,
      maxLife: 1,
      length: 1.2,
      radius: 0.018,
      mesh: m,
    });
  }

  let nextTracerTimer = 0.35;
  let nextApRicochetTimer = 6.2;

  const armorSnapRaycaster = new THREE.Raycaster();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tmpPosB = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpRefl = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const scorchTmpTan = new THREE.Vector3();
  const scorchTmpNormalMat = new THREE.Matrix3();

  const allocTracer = (): ActiveTracer | null => {
    for (const t of tracers) {
      if (!t.active) return t;
    }
    return tracers[0] ?? null;
  };

  const spawnIncomingRicochet = (
    heavy: boolean,
    explicitWorldHit?: THREE.Vector3,
    explicitWorldNormal?: THREE.Vector3,
    explicitOnTurret?: boolean,
    allowScorch = true,
  ) => {
    const tr = allocTracer();
    if (!tr) return;

    tankRoot.updateMatrixWorld(true);

    let onTurret = true;
    const localHit = new THREE.Vector3();
    const localNormal = new THREE.Vector3();
    const worldHit = new THREE.Vector3();
    const worldNormal = new THREE.Vector3();

    if (explicitWorldHit && explicitWorldNormal) {
      worldHit.copy(explicitWorldHit);
      worldNormal.copy(explicitWorldNormal).normalize();
      onTurret = explicitOnTurret ?? worldHit.y > 0.96;
      const parentObj = onTurret ? turretPivot : hullSuspGroup;
      localHit.copy(worldHit);
      parentObj.worldToLocal(localHit);
      const invMat = new THREE.Matrix3().getNormalMatrix(parentObj.matrixWorld).invert();
      localNormal.copy(worldNormal).applyMatrix3(invMat).normalize();
    } else {
      const poolLen = heavy ? 4 : ARMOR_HIT_ZONES.length;
      const zone = ARMOR_HIT_ZONES[Math.floor(Math.random() * poolLen)] ?? ARMOR_HIT_ZONES[0];
      if (!zone) return;
      onTurret = zone.onTurret;
      localHit.set(
        zone.pos[0] + randomRange(-0.14, 0.14),
        zone.pos[1] + randomRange(-0.08, 0.08),
        zone.pos[2] + randomRange(-0.12, 0.12),
      );
      localNormal.set(zone.normal[0], zone.normal[1], zone.normal[2]).normalize();
      const parentObj = onTurret ? turretPivot : hullSuspGroup;
      worldHit.copy(localHit).applyMatrix4(parentObj.matrixWorld);
      worldNormal.copy(localNormal).transformDirection(parentObj.matrixWorld).normalize();

      // Raycast-snap onto the actual armor triangle so impact scars sit flush on the surface.
      const targetMesh = onTurret ? turretArmorMesh : hullMesh;
      const rayOrigin = worldHit.clone().addScaledVector(worldNormal, 0.45);
      const rayDir = worldNormal.clone().negate();
      armorSnapRaycaster.set(rayOrigin, rayDir);
      armorSnapRaycaster.far = 0.95;
      const snapHits = armorSnapRaycaster.intersectObject(targetMesh, false);
      const snap = snapHits[0];
      if (snap && snap.face) {
        worldHit.copy(snap.point);
        worldNormal.copy(snap.face.normal).transformDirection(targetMesh.matrixWorld).normalize();
        localHit.copy(worldHit);
        parentObj.worldToLocal(localHit);
        const invMat = new THREE.Matrix3().getNormalMatrix(parentObj.matrixWorld).invert();
        localNormal.copy(worldNormal).applyMatrix3(invMat).normalize();
      }
    }

    const tangent = new THREE.Vector3().crossVectors(worldNormal, upAxis);
    if (tangent.lengthSq() < 0.01) tangent.set(1, 0, 0);
    tangent.normalize();
    const sideSign = Math.random() > 0.5 ? 1 : -1;
    const inFromDir = worldNormal
      .clone()
      .multiplyScalar(randomRange(0.36, 0.62))
      .addScaledVector(tangent, sideSign * randomRange(0.75, 1.05))
      .addScaledVector(upAxis, randomRange(0.02, 0.18))
      .normalize();

    const startDist = heavy ? 12.5 : 10.5;
    const speed = heavy ? 38.0 : 44.0;
    const startPos = worldHit.clone().addScaledVector(inFromDir, startDist);

    tr.active = true;
    tr.heavy = heavy;
    tr.allowScorch = allowScorch;
    tr.phase = 'incoming';
    tr.pos.copy(startPos);
    tr.targetPos.copy(worldHit);
    tr.hitNormal.copy(worldNormal);
    tr.onTurret = onTurret;
    tr.localHit.copy(localHit);
    tr.localNormal.copy(localNormal);
    tr.vel.copy(worldHit).sub(startPos).normalize().multiplyScalar(speed);
    tr.maxLife = startDist / speed + 0.04;
    tr.life = tr.maxLife;
    tr.length = heavy ? 2.45 : 1.25;
    tr.radius = heavy ? 0.036 : 0.017;
    tr.mesh.material = heavy ? apShellMat : mgTracerMat;
    tr.mesh.visible = true;
  };

  const spawnOutgoingMainRound = (muzzlePos: THREE.Vector3, muzzleDir: THREE.Vector3) => {
    const tr = allocTracer();
    if (!tr) return;
    tr.active = true;
    tr.heavy = true;
    tr.phase = 'outgoing';
    tr.pos.copy(muzzlePos).addScaledVector(muzzleDir, 0.55);
    tr.vel.copy(muzzleDir).multiplyScalar(72.0);
    tr.life = 0.42;
    tr.maxLife = 0.42;
    tr.length = 4.2;
    tr.radius = 0.056;
    tr.mesh.material = mainRoundMat;
    tr.mesh.visible = true;
  };

  const burstTimeouts = new Set<number>();
  disposables.add(() => {
    for (const id of burstTimeouts) window.clearTimeout(id);
    burstTimeouts.clear();
  });

  const triggerTracerBurst = (count = 4, hitPointWorld?: THREE.Vector3) => {
    for (let i = 0; i < count; i++) {
      const tid = window.setTimeout(() => {
        burstTimeouts.delete(tid);
        if (disposables.isDisposed) return;
        spawnIncomingRicochet(false, hitPointWorld);
      }, i * 115);
      burstTimeouts.add(tid);
    }
  };

  const hideAll = () => {
    for (const tr of tracers) tr.mesh.visible = false;
  };

  const update = (dt: number, tempo: number, autoCombat: boolean, showTracers: boolean) => {
    if (autoCombat) {
      nextTracerTimer -= dt * tempo;
      if (nextTracerTimer <= 0) {
        spawnIncomingRicochet(false);
        nextTracerTimer = Math.random() < 0.34 ? randomRange(0.11, 0.22) : randomRange(0.36, 0.92);
      }

      nextApRicochetTimer -= dt * tempo;
      if (nextApRicochetTimer <= 0) {
        spawnIncomingRicochet(true);
        nextApRicochetTimer = randomRange(8.2, 11.8);
      }
    }

    for (const tr of tracers) {
      if (!tr.active) continue;
      tr.life -= dt;
      tr.pos.addScaledVector(tr.vel, dt);

      if (tr.phase === 'incoming') {
        if (tr.life <= 0.04) {
          tankRoot.updateMatrixWorld(true);
          const parentObj = tr.onTurret ? turretPivot : hullSuspGroup;
          tmpPosB.copy(tr.localHit).applyMatrix4(parentObj.matrixWorld);
          tmpNorm.copy(tr.localNormal).transformDirection(parentObj.matrixWorld).normalize();
          tmpDir.copy(tr.vel).normalize();

          tmpRefl.copy(tmpDir).reflect(tmpNorm);
          tmpRefl.y = Math.max(0.28, tmpRefl.y + (tr.heavy ? 0.42 : 0.22));
          tmpRefl.x += randomRange(-0.18, 0.18);
          tmpRefl.z += randomRange(-0.18, 0.18);
          tmpRefl.normalize();

          tr.phase = 'ricochet';
          tr.pos.copy(tmpPosB);
          tr.vel.copy(tmpRefl).multiplyScalar(tr.heavy ? 24.5 : 30.0);
          tr.maxLife = tr.heavy ? 0.56 : 0.36;
          tr.life = tr.maxLife;
          tr.length = tr.heavy ? 2.15 : 1.05;

          callbacks.triggerImpactLight(
            tmpPosB.clone().addScaledVector(tmpNorm, 0.18),
            tr.heavy ? 52.0 : 22.0,
            tr.heavy ? 0.26 : 0.13,
            tr.heavy ? '#ffd278' : '#ffab46',
          );
          if (tr.allowScorch) {
            scorchTmpNormalMat.getNormalMatrix(parentObj.matrixWorld).invert();
            scorchTmpTan.copy(tmpDir).applyMatrix3(scorchTmpNormalMat).normalize();
            callbacks.spawnArmorScorch(
              tr.onTurret,
              tr.localHit,
              tr.localNormal,
              tr.heavy,
              showTracers,
              scorchTmpTan,
            );
          }
          callbacks.spawnSparkShower(
            tmpPosB,
            tmpNorm,
            tmpRefl,
            tr.heavy ? 155 : 40,
            tr.heavy ? 1.28 : 0.92,
            tr.heavy,
          );

          soundscape.playEffect('metallicRicochet', {
            gain: tr.heavy ? 0.72 : 0.34,
            pitch: tr.heavy ? randomRange(0.68, 0.86) : randomRange(0.95, 1.32),
            pan: Math.max(-0.75, Math.min(0.75, tmpPosB.x / 5)),
          });
          if (tr.heavy) {
            callbacks.onHeavyRicochetHit(tmpPosB);
          }
        }
      } else if (tr.phase === 'ricochet') {
        tr.vel.y -= (tr.heavy ? 11.5 : 6.0) * dt;
      }

      if (tr.life <= 0) {
        tr.active = false;
        tr.mesh.visible = false;
        continue;
      }

      tr.mesh.visible = showTracers;
      tr.mesh.position.copy(tr.pos);
      tmpDir.copy(tr.vel).normalize();
      tmpQuat.setFromUnitVectors(zAxis, tmpDir);
      tr.mesh.quaternion.copy(tmpQuat);
      const fadeScale = tr.phase === 'incoming' ? 1.0 : Math.min(1.0, (tr.life / tr.maxLife) * 1.4);
      tr.mesh.scale.set(tr.radius * fadeScale, tr.radius * fadeScale, tr.length * fadeScale);
    }
  };

  return {
    tracerCoreGeo,
    apShellMat,
    spawnIncomingRicochet,
    spawnOutgoingMainRound,
    triggerTracerBurst,
    hideAll,
    update,
  };
}
