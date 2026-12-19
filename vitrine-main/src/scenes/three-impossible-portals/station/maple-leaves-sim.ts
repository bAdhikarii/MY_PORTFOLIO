import * as THREE from 'three/webgpu';
import { DOOR_POS, PORTAL_H, PORTAL_W } from '../config/constants';
import type { TrackDisposable } from '../types';
import type { StationPlatformBaseMaterials } from './platform-materials';

export const CRIMSON_LEAF_COUNT = 530;
export const GOLD_LEAF_COUNT = 320;
export const TOTAL_MAPLE_LEAVES = CRIMSON_LEAF_COUNT + GOLD_LEAF_COUNT;
export const LEAF_GROUND_LIFE = 60.0;
export const LEAF_FADE_OUT_SEC = 4.5;

export interface DynamicMapleLeaf {
  readonly isGold: boolean;
  readonly instIndex: number;
  state: 'airborne' | 'grounded';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  baseScale: number;
  flutterPhase: number;
  flutterFreq: number;
  flutterAmp: number;
  groundedAge: number;
  groundY: number;
  groundYaw: number;
  groundTiltX: number;
  groundTiltZ: number;
  layerOffset: number;
}

export interface MapleLeavesSystem {
  crimsonLeavesInst: THREE.InstancedMesh;
  goldLeavesInst: THREE.InstancedMesh;
  sampleLeafGroundY: (x: number, z: number, layerOffset: number) => number | null;
  seedInitialMapleLeaves: () => void;
  stepDynamicMapleLeaves: (simTime: number, motionDt: number) => void;
  writeTransform: (
    isGold: boolean,
    instIndex: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    scale: number,
  ) => void;
  markInstancesDirty: () => void;
}

export function createMapleLeavesSystem(
  stationScene: THREE.Scene,
  doorGroup: THREE.Group,
  baseMats: StationPlatformBaseMaterials,
  track: TrackDisposable,
): MapleLeavesSystem {
  const { leafCrimsonTex, leafGoldTex } = baseMats;

  // 850 Instanced 3D-Cupped Kyoto Maple Leaves (530 Crimson + 320 Autumn Gold — only 2 Draw Calls!)
  // Continuously spill from the live rotating Kyoto (-Z) doorway, flutter organically across the
  // rain-slicked midnight platform & trackside ballast, rest on the wet ground for 60 seconds,
  // then gracefully curl/fade away and respawn back at the portal!
  const stationLeafGeo = track(new THREE.PlaneGeometry(0.285, 0.285, 2, 2));
  {
    // Subtle 8mm organic saddle-cup curvature so every leaf catches wet moonlight & amber portal sheen
    const lPos = stationLeafGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < lPos.count; vi++) {
      const lx = lPos.getX(vi);
      const ly = lPos.getY(vi);
      const curl = (lx * lx - ly * ly * 0.65) * 0.65;
      lPos.setZ(vi, curl);
    }
    lPos.needsUpdate = true;
    stationLeafGeo.computeVertexNormals();
  }
  const stLeafCrimsonMat = track(
    new THREE.MeshStandardMaterial({
      map: leafCrimsonTex,
      alphaTest: 0.32,
      roughness: 0.34,
      metalness: 0.04,
      emissive: new THREE.Color('#5a1408'),
      emissiveIntensity: 0.55,
      side: THREE.DoubleSide,
    }),
  );
  const stLeafGoldMat = track(
    new THREE.MeshStandardMaterial({
      map: leafGoldTex,
      alphaTest: 0.32,
      roughness: 0.32,
      metalness: 0.05,
      emissive: new THREE.Color('#663806'),
      emissiveIntensity: 0.52,
      side: THREE.DoubleSide,
    }),
  );

  const crimsonLeavesInst = new THREE.InstancedMesh(
    stationLeafGeo,
    stLeafCrimsonMat,
    CRIMSON_LEAF_COUNT,
  );
  crimsonLeavesInst.frustumCulled = false;
  crimsonLeavesInst.renderOrder = 2;
  stationScene.add(crimsonLeavesInst);

  const goldLeavesInst = new THREE.InstancedMesh(stationLeafGeo, stLeafGoldMat, GOLD_LEAF_COUNT);
  goldLeavesInst.frustumCulled = false;
  goldLeavesInst.renderOrder = 2;
  stationScene.add(goldLeavesInst);
  track(crimsonLeavesInst);
  track(goldLeavesInst);

  const leafColorPaletteCrimson = [
    new THREE.Color('#c8261d'),
    new THREE.Color('#e63d24'),
    new THREE.Color('#f06422'),
    new THREE.Color('#b01f1b'),
    new THREE.Color('#dc4820'),
  ];
  const leafColorPaletteGold = [
    new THREE.Color('#f4b434'),
    new THREE.Color('#e88a24'),
    new THREE.Color('#f7cf54'),
    new THREE.Color('#d97120'),
  ];
  for (let i = 0; i < CRIMSON_LEAF_COUNT; i++) {
    crimsonLeavesInst.setColorAt(
      i,
      leafColorPaletteCrimson[i % leafColorPaletteCrimson.length] ?? leafColorPaletteCrimson[0]!,
    );
  }
  if (crimsonLeavesInst.instanceColor) crimsonLeavesInst.instanceColor.needsUpdate = true;
  for (let i = 0; i < GOLD_LEAF_COUNT; i++) {
    goldLeavesInst.setColorAt(
      i,
      leafColorPaletteGold[i % leafColorPaletteGold.length] ?? leafColorPaletteGold[0]!,
    );
  }
  if (goldLeavesInst.instanceColor) goldLeavesInst.instanceColor.needsUpdate = true;

  // Deterministic pseudo-random helper so opening scatter looks curated yet organic
  let leafRngState = 133791;
  const leafRand = () => {
    leafRngState = (leafRngState * 1664525 + 1013904223) >>> 0;
    return leafRngState / 4294967296;
  };

  // Avoid solid prop footprints on the platform (bench, postbox, trashcan, locker, wet floor sign)
  const isInsideStationProp = (x: number, z: number): boolean => {
    if (x > -0.68 && x < 1.38 && z > -3.98 && z < -3.12) return true; // wooden bench
    if (x > 3.92 && x < 5.75 && z > -4.45 && z < -3.28) return true; // coin locker
    if (Math.hypot(x - 1.92, z + 3.54) < 0.36) return true; // Showa postbox
    if (Math.hypot(x - 2.58, z + 3.68) < 0.36) return true; // trash bin
    if (Math.hypot(x + 1.92, z + 0.32) < 0.28) return true; // wet floor sign
    return false;
  };

  const sampleLeafGroundY = (x: number, z: number, layerOffset: number): number | null => {
    if (z >= -4.58 && z <= 4.58) {
      // Main concrete platform slab & wet puddles (Y = 0.0, puddles at 0.0045)
      if (x >= -3.36 && x <= 6.18) {
        if (isInsideStationProp(x, z)) return null;
        return 0.009 + layerOffset;
      }
      // Left 1067mm railway track ballast bed (Y = -0.42)
      if (x >= -6.22 && x <= -3.56) {
        return -0.398 + layerOffset;
      }
    }
    return null;
  };

  const spawnLeafAtKyotoDoor = (leaf: DynamicMapleLeaf, preflightSeconds = 0) => {
    const yaw = doorGroup.rotation.y;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    // Local Kyoto doorway face is -Z; world outward normal is (-sinY, 0, -cosY)
    const outX = -sinY;
    const outZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const localX = (leafRand() - 0.5) * (PORTAL_W * 0.92);
    const localY = 0.38 + leafRand() * (PORTAL_H * 0.88);
    const localOut = 0.06 + leafRand() * 0.22;

    leaf.state = 'airborne';
    leaf.x = DOOR_POS.x + rightX * localX + outX * localOut;
    leaf.y = localY;
    leaf.z = DOOR_POS.z + rightZ * localX + outZ * localOut;

    // Gusty outward breeze from the sunlit Kyoto shrine carrying leaves wide across the platform & tracks
    const outSpeed = 0.65 + leafRand() * 1.95;
    const sideSpread = (leafRand() - 0.5) * 1.45;
    // Gentle station wind bias sweeping across open platform + toward tracks
    const ambientWindX = -0.32 + (leafRand() - 0.5) * 0.68;
    const ambientWindZ = 0.18 + (leafRand() - 0.5) * 0.86;
    leaf.vx = outX * outSpeed + rightX * sideSpread + ambientWindX;
    leaf.vz = outZ * outSpeed + rightZ * sideSpread + ambientWindZ;
    leaf.vy = -(0.24 + leafRand() * 0.38);

    leaf.rx = leafRand() * Math.PI * 2;
    leaf.ry = leafRand() * Math.PI * 2;
    leaf.rz = leafRand() * Math.PI * 2;
    leaf.vrx = (leafRand() - 0.5) * 3.2;
    leaf.vry = (leafRand() - 0.5) * 2.6;
    leaf.vrz = (leafRand() - 0.5) * 3.4;
    leaf.baseScale = 0.86 + leafRand() * 0.6;
    leaf.flutterPhase = leafRand() * Math.PI * 2;
    leaf.flutterFreq = 1.6 + leafRand() * 1.8;
    leaf.flutterAmp = 0.26 + leafRand() * 0.38;
    leaf.groundedAge = 0;

    if (preflightSeconds > 0) {
      leaf.x += leaf.vx * preflightSeconds;
      leaf.z += leaf.vz * preflightSeconds;
      leaf.y = Math.max(0.24, leaf.y + leaf.vy * preflightSeconds);
    }
  };

  const mapleLeaves: DynamicMapleLeaf[] = [];
  for (let i = 0; i < TOTAL_MAPLE_LEAVES; i++) {
    const isGold = i >= CRIMSON_LEAF_COUNT;
    const instIndex = isGold ? i - CRIMSON_LEAF_COUNT : i;
    mapleLeaves.push({
      isGold,
      instIndex,
      state: 'airborne',
      x: 0,
      y: 1,
      z: 0,
      vx: 0,
      vy: -0.4,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 1,
      vry: 1,
      vrz: 1,
      baseScale: 1,
      flutterPhase: 0,
      flutterFreq: 2,
      flutterAmp: 0.3,
      groundedAge: 0,
      groundY: 0.01,
      groundYaw: 0,
      groundTiltX: 0,
      groundTiltZ: 0,
      layerOffset: (i % 16) * 0.00045,
    });
  }

  const leafTmpMat = new THREE.Matrix4();
  const leafTmpPos = new THREE.Vector3();
  const leafTmpQuat = new THREE.Quaternion();
  const leafTmpEuler = new THREE.Euler();
  const leafTmpScale = new THREE.Vector3();

  const writeLeafInstanceMatrix = (leaf: DynamicMapleLeaf) => {
    let sc = leaf.baseScale;
    if (leaf.state === 'grounded') {
      const remaining = LEAF_GROUND_LIFE - leaf.groundedAge;
      if (remaining < LEAF_FADE_OUT_SEC) {
        const t = Math.max(0, remaining / LEAF_FADE_OUT_SEC);
        sc *= t * t;
      }
      leafTmpPos.set(leaf.x, leaf.groundY, leaf.z);
      leafTmpEuler.set(-Math.PI / 2 + leaf.groundTiltX, leaf.groundTiltZ, leaf.groundYaw, 'XYZ');
    } else {
      // Fade cleanly if drifting below cutaway edge outside the platform/track slab
      if (leaf.y < -0.45) {
        const edgeFade = Math.max(0, 1 - (-0.45 - leaf.y) / 1.35);
        sc *= edgeFade;
      }
      leafTmpPos.set(leaf.x, leaf.y, leaf.z);
      leafTmpEuler.set(leaf.rx, leaf.ry, leaf.rz, 'XYZ');
    }
    leafTmpQuat.setFromEuler(leafTmpEuler);
    leafTmpScale.setScalar(Math.max(0.0001, sc));
    leafTmpMat.compose(leafTmpPos, leafTmpQuat, leafTmpScale);
    if (leaf.isGold) {
      goldLeavesInst.setMatrixAt(leaf.instIndex, leafTmpMat);
    } else {
      crimsonLeavesInst.setMatrixAt(leaf.instIndex, leafTmpMat);
    }
  };

  // Pre-warm the leaf simulation so frame 1 already shows rich crimson & golden leaves carpeting
  // the rain-slicked platform + a lush swirling flurry actively pouring out of the Kyoto doorway!
  const seedInitialMapleLeaves = () => {
    leafRngState = 133791;
    const AIRBORNE_SEED_COUNT = 175;
    for (let i = 0; i < mapleLeaves.length; i++) {
      const leaf = mapleLeaves[i]!;
      if (i < AIRBORNE_SEED_COUNT) {
        spawnLeafAtKyotoDoor(leaf, leafRand() * 3.6);
      } else {
        // Scatter grounded leaves naturally across the ENTIRE station platform & track ballast,
        // lushly banking around the rotating doorway and open wet puddles while carpeting the whole station!
        let gx = 0;
        let gz = 0;
        let gy: number | null = null;
        for (let attempt = 0; attempt < 12 && gy === null; attempt++) {
          const clusterRoll = leafRand();
          if (clusterRoll < 0.42) {
            // Concentrated scatter around the rotating doorway & wet puddles
            const ang = leafRand() * Math.PI * 2;
            const rad = 0.65 + Math.pow(leafRand(), 0.72) * 4.1;
            gx = DOOR_POS.x + Math.cos(ang) * rad;
            gz = DOOR_POS.z + Math.sin(ang) * rad;
          } else if (clusterRoll < 0.84) {
            // Broad lush carpet across the entire concrete platform, tactile tiles & canopy edge
            gx = -3.3 + leafRand() * 9.42;
            gz = -4.46 + leafRand() * 8.92;
          } else {
            // Wind-blown leaves settled down onto the dark trackside gravel ballast & sleepers
            gx = -6.16 + leafRand() * 2.54;
            gz = -4.46 + leafRand() * 8.92;
          }
          gy = sampleLeafGroundY(gx, gz, leaf.layerOffset);
        }
        if (gy === null) {
          spawnLeafAtKyotoDoor(leaf, leafRand() * 1.8);
        } else {
          leaf.state = 'grounded';
          leaf.x = gx;
          leaf.y = gy;
          leaf.z = gz;
          leaf.groundY = gy;
          leaf.groundYaw = leafRand() * Math.PI * 2;
          leaf.groundTiltX = (leafRand() - 0.5) * 0.08;
          leaf.groundTiltZ = (leafRand() - 0.5) * 0.08;
          leaf.baseScale = 0.84 + leafRand() * 0.58;
          // Stagger initial grounded ages evenly across 0..60s for continuous steady respawn cadence
          leaf.groundedAge =
            ((i - AIRBORNE_SEED_COUNT) / (mapleLeaves.length - AIRBORNE_SEED_COUNT)) *
            LEAF_GROUND_LIFE;
        }
      }
      writeLeafInstanceMatrix(leaf);
    }
    crimsonLeavesInst.instanceMatrix.needsUpdate = true;
    goldLeavesInst.instanceMatrix.needsUpdate = true;
  };
  seedInitialMapleLeaves();

  const stepDynamicMapleLeaves = (simTime: number, motionDt: number) => {
    const breezeX = Math.sin(simTime * 0.37) * 0.24 - 0.12;
    const breezeZ = Math.cos(simTime * 0.29) * 0.22 + 0.06;
    for (let i = 0; i < mapleLeaves.length; i++) {
      const leaf = mapleLeaves[i]!;
      if (leaf.state === 'grounded') {
        leaf.groundedAge += motionDt;
        if (leaf.groundedAge >= LEAF_GROUND_LIFE) {
          spawnLeafAtKyotoDoor(leaf);
        }
      } else {
        const drag = Math.exp(-motionDt * 0.55);
        leaf.vx = leaf.vx * drag + breezeX * motionDt * 0.72;
        leaf.vz = leaf.vz * drag + breezeZ * motionDt * 0.72;
        const flutter = Math.sin(simTime * leaf.flutterFreq + leaf.flutterPhase);
        const crossFlutter = Math.cos(simTime * leaf.flutterFreq * 0.83 + leaf.flutterPhase);
        leaf.x += (leaf.vx + flutter * leaf.flutterAmp) * motionDt;
        leaf.z += (leaf.vz + crossFlutter * leaf.flutterAmp * 0.82) * motionDt;
        leaf.y += (leaf.vy + Math.abs(flutter) * 0.14) * motionDt;
        leaf.rx += leaf.vrx * motionDt;
        leaf.ry += leaf.vry * motionDt;
        leaf.rz += leaf.vrz * motionDt;

        const surfaceY = sampleLeafGroundY(leaf.x, leaf.z, leaf.layerOffset);
        if (surfaceY !== null && leaf.y <= surfaceY) {
          leaf.state = 'grounded';
          leaf.y = surfaceY;
          leaf.groundY = surfaceY;
          leaf.groundedAge = 0;
          leaf.groundYaw = leaf.ry;
          leaf.groundTiltX = flutter * 0.04;
          leaf.groundTiltZ = crossFlutter * 0.04;
        } else if (leaf.y < -1.85) {
          spawnLeafAtKyotoDoor(leaf);
        }
      }
      writeLeafInstanceMatrix(leaf);
    }
    crimsonLeavesInst.instanceMatrix.needsUpdate = true;
    goldLeavesInst.instanceMatrix.needsUpdate = true;
  };

  const writeTransform = (
    isGold: boolean,
    instIndex: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    scale: number,
  ) => {
    leafTmpPos.set(x, y, z);
    leafTmpEuler.set(rx, ry, rz);
    leafTmpQuat.setFromEuler(leafTmpEuler);
    leafTmpScale.setScalar(scale);
    leafTmpMat.compose(leafTmpPos, leafTmpQuat, leafTmpScale);
    if (isGold) {
      goldLeavesInst.setMatrixAt(instIndex, leafTmpMat);
    } else {
      crimsonLeavesInst.setMatrixAt(instIndex, leafTmpMat);
    }
  };

  const markInstancesDirty = () => {
    crimsonLeavesInst.instanceMatrix.needsUpdate = true;
    goldLeavesInst.instanceMatrix.needsUpdate = true;
  };

  return {
    crimsonLeavesInst,
    goldLeavesInst,
    sampleLeafGroundY,
    seedInitialMapleLeaves,
    stepDynamicMapleLeaves,
    writeTransform,
    markInstancesDirty,
  };
}
