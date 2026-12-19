import type { DisposableBag } from '@engine/core/disposable';
import {
  atan,
  attribute,
  clamp,
  exp,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { randomRange } from '../config/math-utils';

const SCORCH_POOL = 12;

interface ArmorScorchSlot {
  active: boolean;
  onTurret: boolean;
  age: number;
  maxLife: number;
  coolDuration: number;
  heavy: boolean;
  seed: number;
}

export interface ArmorScorchHandle {
  spawnArmorScorch: (
    onTurret: boolean,
    localPos: THREE.Vector3,
    localNormal: THREE.Vector3,
    heavy: boolean,
    visible: boolean,
    localIncomingDir?: THREE.Vector3,
  ) => void;
  hideAll: () => void;
  update: (dt: number, showTracers: boolean) => void;
}

export function createArmorScorchSystem(
  turretPivot: THREE.Group,
  hullSuspGroup: THREE.Group,
  disposables: DisposableBag,
): ArmorScorchHandle {
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  const createScorchGeometry = () => {
    const geo = disposables.track(new THREE.PlaneGeometry(0.28, 0.28));
    const paramsArr = new Float32Array(SCORCH_POOL * 4);
    const paramsAttr = new THREE.InstancedBufferAttribute(paramsArr, 4);
    paramsAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aScorchParams', paramsAttr);
    return { geo, paramsArr, paramsAttr };
  };

  const turretGeoSet = createScorchGeometry();
  const hullGeoSet = createScorchGeometry();

  // Single shared NodeMaterial across both turret and hull instanced pools (1 WGSL pipeline instead of 12).
  const scorchMat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.FrontSide,
    }),
  );
  {
    const params = attribute('aScorchParams', 'vec4');
    const uHeat = params.x;
    const uScarAlpha = params.y;
    const uSeed = params.z;

    const sp = uv().sub(0.5).mul(2.0);
    const r = length(sp);
    const ang = atan(sp.y, sp.x);
    const nEdge = mx_fractal_noise_float(
      vec3(sp.x.mul(4.6).add(uSeed), sp.y.mul(4.6).sub(uSeed), uSeed),
      2,
      2.15,
      0.54,
    )
      .mul(0.5)
      .add(0.5);
    const rayStreak = sin(ang.mul(8.0).add(uSeed.mul(2.1)))
      .mul(0.5)
      .add(0.5)
      .mul(sin(ang.mul(15.0).sub(uSeed)).mul(0.5).add(0.5));

    const gougeDist = length(vec2(sp.x.mul(0.64), sp.y.mul(1.52))).add(nEdge.sub(0.5).mul(0.18));
    const craterPit = smoothstep(float(0.06), float(0.32), gougeDist).oneMinus();
    const steelRim = smoothstep(float(0.24), float(0.42), gougeDist)
      .oneMinus()
      .mul(smoothstep(float(0.14), float(0.26), gougeDist))
      .mul(smoothstep(float(0.42), float(0.76), nEdge));
    const sootRadius = r.add(nEdge.sub(0.5).mul(0.38)).sub(rayStreak.mul(0.18));
    const sootHalo = smoothstep(float(0.12), float(0.92), sootRadius)
      .oneMinus()
      .mul(smoothstep(float(0.72), float(0.98), r).oneMinus());

    const moltenCore = exp(gougeDist.mul(gougeDist).mul(-12.0));
    const moltenCol = mix(vec3(3.2, 0.54, 0.05), vec3(8.0, 4.1, 1.05), moltenCore).mul(uHeat);

    const charCol = mix(vec3(0.012, 0.013, 0.015), vec3(0.004, 0.004, 0.005), craterPit);
    const scrapedSteel = vec3(0.115, 0.125, 0.14);
    const coolScarCol = mix(charCol, scrapedSteel, steelRim.mul(0.48));

    scorchMat.colorNode = coolScarCol.add(moltenCol);
    const scarMask = clamp(
      sootHalo.mul(0.74).add(craterPit.mul(0.94)).add(steelRim.mul(0.24)),
      float(0.0),
      float(0.94),
    );
    const heatMask = clamp(moltenCore.mul(uHeat).mul(0.9), float(0.0), float(0.95));
    scorchMat.opacityNode = clamp(max(scarMask.mul(uScarAlpha), heatMask), float(0.0), float(0.95));
  }

  const turretMesh = new THREE.InstancedMesh(turretGeoSet.geo, scorchMat, SCORCH_POOL);
  turretMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  turretMesh.frustumCulled = false;
  turretMesh.renderOrder = 6;
  turretPivot.add(turretMesh);

  const hullMesh = new THREE.InstancedMesh(hullGeoSet.geo, scorchMat, SCORCH_POOL);
  hullMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  hullMesh.frustumCulled = false;
  hullMesh.renderOrder = 6;
  hullSuspGroup.add(hullMesh);

  const scorches: ArmorScorchSlot[] = [];
  for (let i = 0; i < SCORCH_POOL; i++) {
    turretMesh.setMatrixAt(i, zeroMatrix);
    hullMesh.setMatrixAt(i, zeroMatrix);
    scorches.push({
      active: false,
      onTurret: true,
      age: 0,
      maxLife: 8.5,
      coolDuration: 1.6,
      heavy: false,
      seed: i * 3.17 + 0.7,
    });
  }
  turretMesh.instanceMatrix.needsUpdate = true;
  hullMesh.instanceMatrix.needsUpdate = true;

  let scorchCursor = 0;
  const scorchTmpNorm = new THREE.Vector3();
  const scorchTmpPos = new THREE.Vector3();
  const scorchTmpQuat = new THREE.Quaternion();
  const scorchTmpRoll = new THREE.Quaternion();
  const scorchTmpTan = new THREE.Vector3();
  const scorchTmpLocalX = new THREE.Vector3();
  const scorchTmpLocalY = new THREE.Vector3();
  const scorchTmpScale = new THREE.Vector3();
  const scorchTmpMat = new THREE.Matrix4();
  const scorchZAxis = new THREE.Vector3(0, 0, 1);

  const writeParams = (
    onTurret: boolean,
    idx: number,
    heat: number,
    alpha: number,
    seed: number,
  ) => {
    const set = onTurret ? turretGeoSet : hullGeoSet;
    const o = idx * 4;
    set.paramsArr[o] = heat;
    set.paramsArr[o + 1] = alpha;
    set.paramsArr[o + 2] = seed;
    set.paramsAttr.needsUpdate = true;
  };

  const spawnArmorScorch = (
    onTurret: boolean,
    localPos: THREE.Vector3,
    localNormal: THREE.Vector3,
    heavy: boolean,
    visible: boolean,
    localIncomingDir?: THREE.Vector3,
  ) => {
    const idx = scorchCursor % SCORCH_POOL;
    const sc = scorches[idx];
    if (!sc) return;
    scorchCursor += 1;

    if (sc.active && sc.onTurret !== onTurret) {
      const prevMesh = sc.onTurret ? turretMesh : hullMesh;
      prevMesh.setMatrixAt(idx, zeroMatrix);
      prevMesh.instanceMatrix.needsUpdate = true;
      writeParams(sc.onTurret, idx, 0, 0, sc.seed);
    }

    sc.active = true;
    sc.onTurret = onTurret;
    sc.heavy = heavy;
    sc.age = 0;
    sc.coolDuration = heavy ? 2.3 : 1.55;
    sc.maxLife = heavy ? 10.2 : 8.4;
    sc.seed = Math.random() * 24.0 + 0.5;

    scorchTmpNorm.copy(localNormal).normalize();
    scorchTmpPos.copy(localPos).addScaledVector(scorchTmpNorm, 0.008);
    scorchTmpQuat.setFromUnitVectors(scorchZAxis, scorchTmpNorm);
    let rollAngle = Math.random() * Math.PI * 2;
    if (localIncomingDir) {
      scorchTmpTan
        .copy(localIncomingDir)
        .addScaledVector(scorchTmpNorm, -localIncomingDir.dot(scorchTmpNorm));
      if (scorchTmpTan.lengthSq() > 1e-4) {
        scorchTmpTan.normalize();
        scorchTmpLocalX.set(1, 0, 0).applyQuaternion(scorchTmpQuat);
        scorchTmpLocalY.set(0, 1, 0).applyQuaternion(scorchTmpQuat);
        rollAngle = Math.atan2(
          scorchTmpTan.dot(scorchTmpLocalY),
          scorchTmpTan.dot(scorchTmpLocalX),
        );
      }
    }
    scorchTmpRoll.setFromAxisAngle(scorchZAxis, rollAngle);
    scorchTmpQuat.multiply(scorchTmpRoll);
    const sz = heavy ? randomRange(1.28, 1.52) : randomRange(0.72, 0.94);
    scorchTmpScale.set(sz * 1.15, sz * 0.88, 1);
    scorchTmpMat.compose(scorchTmpPos, scorchTmpQuat, scorchTmpScale);

    const mesh = onTurret ? turretMesh : hullMesh;
    mesh.setMatrixAt(idx, scorchTmpMat);
    mesh.instanceMatrix.needsUpdate = true;
    turretMesh.visible = visible;
    hullMesh.visible = visible;
    writeParams(onTurret, idx, heavy ? 1.2 : 0.92, 1.0, sc.seed);
  };

  const hideAll = () => {
    turretMesh.visible = false;
    hullMesh.visible = false;
  };

  const update = (dt: number, showTracers: boolean) => {
    turretMesh.visible = showTracers;
    hullMesh.visible = showTracers;
    let turretMatDirty = false;
    let hullMatDirty = false;

    for (let i = 0; i < SCORCH_POOL; i++) {
      const sc = scorches[i];
      if (!sc?.active) continue;
      sc.age += dt;
      if (sc.age >= sc.maxLife) {
        sc.active = false;
        if (sc.onTurret) {
          turretMesh.setMatrixAt(i, zeroMatrix);
          turretMatDirty = true;
        } else {
          hullMesh.setMatrixAt(i, zeroMatrix);
          hullMatDirty = true;
        }
        writeParams(sc.onTurret, i, 0, 0, sc.seed);
        continue;
      }
      const heatT = Math.max(0, 1 - sc.age / sc.coolDuration);
      const heat = (sc.heavy ? 1.25 : 0.92) * heatT * heatT;
      const fadeStart = sc.maxLife * 0.68;
      const scarAlpha =
        sc.age < fadeStart ? 1.0 : Math.max(0, 1 - (sc.age - fadeStart) / (sc.maxLife - fadeStart));
      const smoothAlpha = scarAlpha * scarAlpha * (3 - 2 * scarAlpha);
      writeParams(sc.onTurret, i, heat, smoothAlpha, sc.seed);
    }
    if (turretMatDirty) turretMesh.instanceMatrix.needsUpdate = true;
    if (hullMatDirty) hullMesh.instanceMatrix.needsUpdate = true;
  };

  return { spawnArmorScorch, hideAll, update };
}
