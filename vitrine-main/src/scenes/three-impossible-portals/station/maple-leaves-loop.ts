import * as THREE from 'three/webgpu';
import { DOOR_POS, PORTAL_H, PORTAL_W } from '../config/constants';
import { CRIMSON_LEAF_COUNT, GOLD_LEAF_COUNT, type MapleLeavesSystem } from './maple-leaves-sim';

export interface LoopLeafTrajectory {
  readonly isGold: boolean;
  readonly instIndex: number;
  readonly birthPhase: number;
  readonly baseScale: number;
  readonly samples: Float32Array;
  readonly sampleCount: number;
  readonly landed: boolean;
  readonly landAge: number;
  readonly fellOffEdge: boolean;
  readonly offEdgeAge: number;
  readonly groundX: number;
  readonly groundY: number;
  readonly groundZ: number;
  readonly groundYaw: number;
  readonly groundTiltX: number;
  readonly groundTiltZ: number;
}

export interface LoopModeState {
  readonly period: number;
  readonly baseYaw: number;
  readonly stepDt: number;
  readonly trajectories: LoopLeafTrajectory[];
  phaseTime: number;
}

export function createMapleLeavesLoopController(leaves: MapleLeavesSystem) {
  const { sampleLeafGroundY, crimsonLeavesInst, goldLeavesInst } = leaves;
  const leafTmpMat = new THREE.Matrix4();
  const leafTmpPos = new THREE.Vector3();
  const leafTmpQuat = new THREE.Quaternion();
  const leafTmpEuler = new THREE.Euler();
  const leafTmpScale = new THREE.Vector3();

  const bakeLoopLeaves = (periodSimSec: number, baseYaw: number): LoopModeState => {
    const STEP_DT = 1 / 30;
    const DYNAMIC_CRIMSON = 230;
    const DYNAMIC_GOLD = 140;
    const DYNAMIC_TOTAL = DYNAMIC_CRIMSON + DYNAMIC_GOLD;
    let rng = 24681357;
    const rand = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };

    const trajectories: LoopLeafTrajectory[] = [];
    const maxSteps = Math.ceil(periodSimSec / STEP_DT) + 1;
    const scratchBuf = new Float32Array(maxSteps * 6);

    for (let m = 0; m < DYNAMIC_TOTAL; m++) {
      const isGold = m >= DYNAMIC_CRIMSON;
      const instIndex = isGold ? m - DYNAMIC_CRIMSON : m;
      // Golden-ratio quasi-random stagger ensures uniform lush flow around all 360° of door rotation
      const birthFrac = (((m * 0.61803398875 + 0.137) % 1) + 1) % 1;
      const birthPhase = birthFrac * periodSimSec;
      const birthYaw = baseYaw + birthFrac * Math.PI * 2;
      const sinY = Math.sin(birthYaw);
      const cosY = Math.cos(birthYaw);
      const outX = -sinY;
      const outZ = -cosY;
      const rightX = cosY;
      const rightZ = -sinY;

      const localX = (rand() - 0.5) * (PORTAL_W * 0.92);
      const localY = 0.38 + rand() * (PORTAL_H * 0.88);
      const localOut = 0.06 + rand() * 0.22;

      let x = DOOR_POS.x + rightX * localX + outX * localOut;
      let y = localY;
      let z = DOOR_POS.z + rightZ * localX + outZ * localOut;

      const outSpeed = 0.65 + rand() * 1.95;
      const sideSpread = (rand() - 0.5) * 1.45;
      const ambientWindX = -0.32 + (rand() - 0.5) * 0.68;
      const ambientWindZ = 0.18 + (rand() - 0.5) * 0.86;
      let vx = outX * outSpeed + rightX * sideSpread + ambientWindX;
      let vz = outZ * outSpeed + rightZ * sideSpread + ambientWindZ;
      const vy = -(0.24 + rand() * 0.38);

      let rx = rand() * Math.PI * 2;
      let ry = rand() * Math.PI * 2;
      let rz = rand() * Math.PI * 2;
      const vrx = (rand() - 0.5) * 3.2;
      const vry = (rand() - 0.5) * 2.6;
      const vrz = (rand() - 0.5) * 3.4;
      const baseScale = 0.86 + rand() * 0.6;
      const flutterPhase = rand() * Math.PI * 2;
      const flutterFreq = 1.6 + rand() * 1.8;
      const flutterAmp = 0.26 + rand() * 0.38;
      const layerOffset = (m % 16) * 0.00045;

      let landed = false;
      let landAge = periodSimSec;
      let fellOffEdge = false;
      let offEdgeAge = periodSimSec;
      let groundX = x;
      let groundY = 0.01;
      let groundZ = z;
      let groundYaw = ry;
      let groundTiltX = 0;
      let groundTiltZ = 0;

      let sampleCount = 0;
      for (let step = 0; step < maxSteps; step++) {
        const off = step * 6;
        scratchBuf[off] = x;
        scratchBuf[off + 1] = y;
        scratchBuf[off + 2] = z;
        scratchBuf[off + 3] = rx;
        scratchBuf[off + 4] = ry;
        scratchBuf[off + 5] = rz;
        sampleCount = step + 1;

        const age = step * STEP_DT;
        const tWorld = birthPhase + age;
        const loopAng = (tWorld / periodSimSec) * Math.PI * 2;
        const breezeX = Math.sin(loopAng * 2) * 0.24 - 0.12;
        const breezeZ = Math.cos(loopAng * 2) * 0.22 + 0.06;

        const drag = Math.exp(-STEP_DT * 0.55);
        vx = vx * drag + breezeX * STEP_DT * 0.72;
        vz = vz * drag + breezeZ * STEP_DT * 0.72;
        const flutter = Math.sin(age * flutterFreq + flutterPhase);
        const crossFlutter = Math.cos(age * flutterFreq * 0.83 + flutterPhase);
        x += (vx + flutter * flutterAmp) * STEP_DT;
        z += (vz + crossFlutter * flutterAmp * 0.82) * STEP_DT;
        y += (vy + Math.abs(flutter) * 0.14) * STEP_DT;
        rx += vrx * STEP_DT;
        ry += vry * STEP_DT;
        rz += vrz * STEP_DT;

        const surfaceY = sampleLeafGroundY(x, z, layerOffset);
        if (surfaceY !== null && y <= surfaceY) {
          landed = true;
          landAge = (step + 1) * STEP_DT;
          groundX = x;
          groundY = surfaceY;
          groundZ = z;
          groundYaw = ry;
          groundTiltX = flutter * 0.04;
          groundTiltZ = crossFlutter * 0.04;
          if (step + 1 < maxSteps) {
            const nextOff = (step + 1) * 6;
            scratchBuf[nextOff] = groundX;
            scratchBuf[nextOff + 1] = groundY;
            scratchBuf[nextOff + 2] = groundZ;
            scratchBuf[nextOff + 3] = -Math.PI / 2 + groundTiltX;
            scratchBuf[nextOff + 4] = groundTiltZ;
            scratchBuf[nextOff + 5] = groundYaw;
            sampleCount = step + 2;
          }
          break;
        }
        if (y < -1.85) {
          fellOffEdge = true;
          offEdgeAge = (step + 1) * STEP_DT;
          break;
        }
      }

      trajectories.push({
        isGold,
        instIndex,
        birthPhase,
        baseScale,
        samples: scratchBuf.slice(0, sampleCount * 6),
        sampleCount,
        landed,
        landAge,
        fellOffEdge,
        offEdgeAge,
        groundX,
        groundY,
        groundZ,
        groundYaw,
        groundTiltX,
        groundTiltZ,
      });
    }

    // Remaining 480 leaves form the lush wet grounded carpet across the platform, puddles & track ballast
    // (wet leaves naturally adhere to rain-slicked concrete for 60s+, so they stay steady across a 10s loop).
    const writeCarpetSlot = (isGold: boolean, instIndex: number, slotOrder: number) => {
      const layerOffset = (slotOrder % 16) * 0.00045;
      let gx = 0;
      let gz = 0;
      let gy: number | null = null;
      for (let attempt = 0; attempt < 16 && gy === null; attempt++) {
        const clusterRoll = rand();
        if (clusterRoll < 0.42) {
          const ang = rand() * Math.PI * 2;
          const rad = 0.65 + Math.pow(rand(), 0.72) * 4.1;
          gx = DOOR_POS.x + Math.cos(ang) * rad;
          gz = DOOR_POS.z + Math.sin(ang) * rad;
        } else if (clusterRoll < 0.84) {
          gx = -3.3 + rand() * 9.42;
          gz = -4.46 + rand() * 8.92;
        } else {
          gx = -6.16 + rand() * 2.54;
          gz = -4.46 + rand() * 8.92;
        }
        gy = sampleLeafGroundY(gx, gz, layerOffset);
      }
      if (gy === null) {
        leafTmpPos.set(0, -10, 0);
        leafTmpEuler.set(0, 0, 0);
        leafTmpScale.setScalar(0.0001);
      } else {
        const yaw = rand() * Math.PI * 2;
        const tiltX = (rand() - 0.5) * 0.08;
        const tiltZ = (rand() - 0.5) * 0.08;
        const sc = 0.84 + rand() * 0.58;
        leafTmpPos.set(gx, gy, gz);
        leafTmpEuler.set(-Math.PI / 2 + tiltX, tiltZ, yaw, 'XYZ');
        leafTmpScale.setScalar(sc);
      }
      leafTmpQuat.setFromEuler(leafTmpEuler);
      leafTmpMat.compose(leafTmpPos, leafTmpQuat, leafTmpScale);
      if (isGold) {
        goldLeavesInst.setMatrixAt(instIndex, leafTmpMat);
      } else {
        crimsonLeavesInst.setMatrixAt(instIndex, leafTmpMat);
      }
    };

    let carpetOrder = 0;
    for (let idx = DYNAMIC_CRIMSON; idx < CRIMSON_LEAF_COUNT; idx++) {
      writeCarpetSlot(false, idx, carpetOrder++);
    }
    for (let idx = DYNAMIC_GOLD; idx < GOLD_LEAF_COUNT; idx++) {
      writeCarpetSlot(true, idx, carpetOrder++);
    }

    return {
      period: periodSimSec,
      baseYaw,
      stepDt: STEP_DT,
      trajectories,
      phaseTime: 0,
    };
  };

  const evaluateLoopLeaves = (lm: LoopModeState) => {
    const period = lm.period;
    const invStepDt = 1 / lm.stepDt;
    const BIRTH_FADE = 0.28;
    const END_FADE = Math.min(2.6, period * 0.22);

    for (let i = 0; i < lm.trajectories.length; i++) {
      const tr = lm.trajectories[i]!;
      const age = (((lm.phaseTime - tr.birthPhase) % period) + period) % period;
      let sc = tr.baseScale;

      if (age < BIRTH_FADE) {
        const u = age / BIRTH_FADE;
        sc *= u * u * (3 - 2 * u);
      }
      const remaining = period - age;
      if (remaining < END_FADE) {
        const u = Math.max(0, remaining / END_FADE);
        sc *= u * u;
      }

      if (tr.landed && age >= tr.landAge) {
        leafTmpPos.set(tr.groundX, tr.groundY, tr.groundZ);
        leafTmpEuler.set(-Math.PI / 2 + tr.groundTiltX, tr.groundTiltZ, tr.groundYaw, 'XYZ');
      } else if (tr.fellOffEdge && age >= tr.offEdgeAge) {
        leafTmpPos.set(0, -10, 0);
        leafTmpEuler.set(0, 0, 0);
        sc = 0;
      } else {
        const fStep = age * invStepDt;
        const idx0 = Math.min(tr.sampleCount - 1, Math.floor(fStep));
        const idx1 = Math.min(tr.sampleCount - 1, idx0 + 1);
        const frac = fStep - idx0;
        const o0 = idx0 * 6;
        const o1 = idx1 * 6;
        const s = tr.samples;
        const lx = s[o0]! + (s[o1]! - s[o0]!) * frac;
        const ly = s[o0 + 1]! + (s[o1 + 1]! - s[o0 + 1]!) * frac;
        const lz = s[o0 + 2]! + (s[o1 + 2]! - s[o0 + 2]!) * frac;
        const lrx = s[o0 + 3]! + (s[o1 + 3]! - s[o0 + 3]!) * frac;
        const lry = s[o0 + 4]! + (s[o1 + 4]! - s[o0 + 4]!) * frac;
        const lrz = s[o0 + 5]! + (s[o1 + 5]! - s[o0 + 5]!) * frac;
        if (ly < -0.45) {
          sc *= Math.max(0, 1 - (-0.45 - ly) / 1.35);
        }
        leafTmpPos.set(lx, ly, lz);
        leafTmpEuler.set(lrx, lry, lrz, 'XYZ');
      }

      leafTmpQuat.setFromEuler(leafTmpEuler);
      leafTmpScale.setScalar(Math.max(0.0001, sc));
      leafTmpMat.compose(leafTmpPos, leafTmpQuat, leafTmpScale);
      if (tr.isGold) {
        goldLeavesInst.setMatrixAt(tr.instIndex, leafTmpMat);
      } else {
        crimsonLeavesInst.setMatrixAt(tr.instIndex, leafTmpMat);
      }
    }
    crimsonLeavesInst.instanceMatrix.needsUpdate = true;
    goldLeavesInst.instanceMatrix.needsUpdate = true;
  };

  return { bakeLoopLeaves, evaluateLoopLeaves };
}
