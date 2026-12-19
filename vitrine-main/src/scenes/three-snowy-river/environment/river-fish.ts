import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { sampleTerrainHeight } from '../geometry/slab-math';
import { buildSwimmingRiverFish, type RiverFishRig } from '../geometry/wildlife';
import type { RiverWaterState } from './river-water';

interface SwimmingFishState {
  rig: RiverFishRig;
  curve: THREE.CatmullRomCurve3;
  u: number;
  baseSpeed: number;
  baseScale: number;
  depthY: number;
  tailPhase: number;
  rippleCooldown: number;
  bubbleCooldown: number;
  riseTimer: number;
  startleBoost: number;
  nibbleCooldown: number;
  curiousOfBait: boolean;
  prevPos: THREE.Vector3;
  exitPoint: THREE.Vector3;
  evacProgress: number;
  returnThreshold: number;
}

export interface RiverFishSystem {
  startleAll: () => void;
  startleNear: (x: number, z: number) => void;
  update: (
    simDt: number,
    waterState: RiverWaterState,
    worldBobberPos: THREE.Vector3,
    bobberActive: number,
    callbacks: {
      triggerRipple: (x: number, z: number, strength: number) => void;
      spawnBubbleChain: (
        x: number,
        startY: number,
        z: number,
        count: number,
        spread?: number,
        baseRadius?: number,
      ) => void;
      nudgeBobberNibble: (deltaVel: number) => void;
    },
  ) => void;
}

const FISH_EXIT_POINTS: readonly [number, number][] = [
  [5.85, 6.2],
  [-1.4, 7.35],
  [1.8, 7.45],
  [5.9, 4.65],
  [-5.85, 5.45],
  [4.6, 7.4],
];

export function createRiverFishSystem(
  wildlifeGroup: THREE.Group,
  disposables: DisposableBag,
): RiverFishSystem {
  const carpSilverMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#9db1bd',
      emissive: '#354b58',
      emissiveIntensity: 0.32,
      roughness: 0.24,
      metalness: 0.45,
    }),
  );
  const carpBronzeMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#8f7b58',
      emissive: '#40321c',
      emissiveIntensity: 0.28,
      roughness: 0.28,
      metalness: 0.36,
    }),
  );
  const koiVermilionMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#ee6b30',
      emissive: '#c44214',
      emissiveIntensity: 0.48,
      roughness: 0.22,
      metalness: 0.22,
    }),
  );
  const koiGoldMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#f2b84c',
      emissive: '#ba7218',
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.28,
    }),
  );
  const fishFinMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#b8cad6',
      emissive: '#344450',
      emissiveIntensity: 0.22,
      roughness: 0.34,
      transparent: false,
      side: THREE.DoubleSide,
    }),
  );
  const koiFinMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#f4c090',
      emissive: '#944a1a',
      emissiveIntensity: 0.3,
      roughness: 0.32,
      transparent: false,
      side: THREE.DoubleSide,
    }),
  );

  const fishRouteSpecs: {
    pts: [number, number][];
    mat: THREE.Material;
    fin: THREE.Material;
    scale: number;
    speed: number;
    depthY: number;
    curiousOfBait: boolean;
  }[] = [
    {
      pts: [
        [2.85, 3.65],
        [4.15, 3.68],
        [4.55, 5.15],
        [2.55, 5.65],
        [1.45, 4.35],
      ],
      mat: koiVermilionMat,
      fin: koiFinMat,
      scale: 1.18,
      speed: 0.052,
      depthY: -0.095,
      curiousOfBait: true,
    },
    {
      pts: [
        [-0.85, 2.15],
        [0.85, 2.75],
        [0.55, 4.65],
        [-1.65, 4.85],
        [-2.35, 3.25],
      ],
      mat: koiGoldMat,
      fin: koiFinMat,
      scale: 1.08,
      speed: 0.048,
      depthY: -0.088,
      curiousOfBait: false,
    },
    {
      pts: [
        [-2.85, 5.25],
        [-0.35, 6.25],
        [2.65, 6.15],
        [3.15, 4.25],
        [-0.45, 3.55],
      ],
      mat: carpSilverMat,
      fin: fishFinMat,
      scale: 1.12,
      speed: 0.044,
      depthY: -0.115,
      curiousOfBait: false,
    },
    {
      pts: [
        [3.55, 2.35],
        [4.85, 3.15],
        [4.28, 3.74],
        [3.25, 4.75],
        [2.25, 3.35],
      ],
      mat: carpSilverMat,
      fin: fishFinMat,
      scale: 0.96,
      speed: 0.056,
      depthY: -0.105,
      curiousOfBait: true,
    },
    {
      pts: [
        [-3.65, 3.15],
        [-1.85, 2.55],
        [-1.25, 4.45],
        [-3.45, 5.65],
        [-4.55, 4.25],
      ],
      mat: carpBronzeMat,
      fin: fishFinMat,
      scale: 1.02,
      speed: 0.046,
      depthY: -0.125,
      curiousOfBait: false,
    },
    {
      pts: [
        [1.15, 5.85],
        [3.85, 6.35],
        [5.05, 4.85],
        [4.35, 2.55],
        [1.85, 3.85],
      ],
      mat: carpBronzeMat,
      fin: fishFinMat,
      scale: 0.92,
      speed: 0.05,
      depthY: -0.135,
      curiousOfBait: false,
    },
  ];

  const swimmingFish: SwimmingFishState[] = fishRouteSpecs.map((spec, idx) => {
    const rig = buildSwimmingRiverFish(spec.mat, spec.fin, disposables);
    rig.root.scale.setScalar(spec.scale);
    wildlifeGroup.add(rig.root);
    const curve = new THREE.CatmullRomCurve3(
      spec.pts.map(([x, z]) => new THREE.Vector3(x, spec.depthY, z)),
      true,
      'catmullrom',
      0.5,
    );
    const u0 = (idx * 0.19) % 1;
    const p0 = curve.getPointAt(u0);
    rig.root.position.copy(p0);
    const [ex, ez] = FISH_EXIT_POINTS[idx % FISH_EXIT_POINTS.length] ?? [0, 7.4];
    return {
      rig,
      curve,
      u: u0,
      baseSpeed: spec.speed,
      baseScale: spec.scale,
      depthY: spec.depthY,
      tailPhase: idx * 1.37,
      rippleCooldown: 1.8 + idx * 1.35,
      bubbleCooldown: 2.4 + idx * 1.65,
      riseTimer: 0,
      startleBoost: 0,
      nibbleCooldown: 0,
      curiousOfBait: spec.curiousOfBait,
      prevPos: p0.clone(),
      exitPoint: new THREE.Vector3(ex, -0.42, ez),
      evacProgress: 0,
      returnThreshold: 0.72 + idx * 0.026,
    };
  });

  const tmpVec = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  const fishSteerPos = new THREE.Vector3();
  const fishDirVec = new THREE.Vector3();

  const startleAll = () => {
    for (const fish of swimmingFish) {
      fish.startleBoost = Math.max(fish.startleBoost, 1.0);
    }
  };

  const startleNear = (x: number, z: number) => {
    for (const fish of swimmingFish) {
      const d = Math.hypot(fish.rig.root.position.x - x, fish.rig.root.position.z - z);
      if (d < 2.65) {
        fish.startleBoost = Math.max(fish.startleBoost, 1.0 - d / 2.65);
      }
    }
  };

  const update = (
    simDt: number,
    waterState: RiverWaterState,
    worldBobberPos: THREE.Vector3,
    bobberActive: number,
    callbacks: {
      triggerRipple: (x: number, z: number, strength: number) => void;
      spawnBubbleChain: (
        x: number,
        startY: number,
        z: number,
        count: number,
        spread?: number,
        baseRadius?: number,
      ) => void;
      nudgeBobberNibble: (deltaVel: number) => void;
    },
  ) => {
    if (simDt <= 0) return;
    const { waterTargetEnabled, waterFill, currentWaterY } = waterState;

    for (const fish of swimmingFish) {
      fish.startleBoost *= Math.exp(-1.8 * simDt);
      fish.nibbleCooldown = Math.max(0, fish.nibbleCooldown - simDt);

      const shouldEvac = !waterTargetEnabled || waterFill < fish.returnThreshold;
      if (shouldEvac) {
        fish.evacProgress = Math.min(1, fish.evacProgress + simDt * 1.42);
        if (!waterTargetEnabled) {
          fish.startleBoost = Math.max(fish.startleBoost, 0.85);
        }
      } else {
        fish.evacProgress = Math.max(0, fish.evacProgress - simDt * 0.82);
      }

      const distToBait = Math.hypot(
        fish.rig.root.position.x - worldBobberPos.x,
        fish.rig.root.position.z - worldBobberPos.z,
      );
      const inspectingBait =
        fish.curiousOfBait &&
        fish.evacProgress < 0.05 &&
        bobberActive > 0.75 &&
        distToBait < 0.44 &&
        fish.startleBoost < 0.2;
      const speedMul = inspectingBait ? 0.42 : 1.0 + fish.startleBoost * 2.15;

      fish.u = (fish.u + fish.baseSpeed * speedMul * simDt) % 1;
      fish.curve.getPointAt(fish.u, tmpVec);
      fish.curve.getTangentAt(fish.u, tmpTan);

      const evacEase = fish.evacProgress * fish.evacProgress * (3 - 2 * fish.evacProgress);
      fishSteerPos.lerpVectors(tmpVec, fish.exitPoint, evacEase);

      fish.rippleCooldown -= simDt;
      if (fish.rippleCooldown <= 0 && fish.evacProgress < 0.05 && waterFill > 0.85) {
        fish.rippleCooldown = 3.6 + Math.random() * 2.6;
        fish.riseTimer = 1.15;
        callbacks.triggerRipple(fishSteerPos.x, fishSteerPos.z, 0.54);
        callbacks.spawnBubbleChain(
          fishSteerPos.x,
          Math.min(currentWaterY - 0.14, fish.depthY - 0.06),
          fishSteerPos.z,
          2 + Math.floor(Math.random() * 2),
          0.032,
          0.015,
        );
      }
      if (fish.riseTimer > 0) {
        fish.riseTimer = Math.max(0, fish.riseTimer - simDt);
      }

      fish.bubbleCooldown -= simDt;
      if (fish.bubbleCooldown <= 0 && fish.evacProgress < 0.08 && waterFill > 0.78) {
        fish.bubbleCooldown = 5.4 + Math.random() * 5.2;
        const snoutX = fishSteerPos.x + tmpTan.x * 0.11;
        const snoutZ = fishSteerPos.z + tmpTan.z * 0.11;
        callbacks.spawnBubbleChain(
          snoutX,
          Math.min(currentWaterY - 0.16, fish.depthY - 0.04),
          snoutZ,
          2 + Math.floor(Math.random() * 2),
          0.028,
          0.014,
        );
      }

      if (inspectingBait && distToBait < 0.28 && fish.nibbleCooldown <= 0) {
        fish.nibbleCooldown = 4.5;
        callbacks.nudgeBobberNibble(-0.34);
        callbacks.triggerRipple(worldBobberPos.x, worldBobberPos.z, 0.62);
        callbacks.spawnBubbleChain(
          worldBobberPos.x,
          currentWaterY - 0.26,
          worldBobberPos.z,
          3,
          0.036,
          0.015,
        );
      }

      const localBedY = sampleTerrainHeight(fishSteerPos.x, fishSteerPos.z);
      const riseLift = Math.sin((fish.riseTimer / 1.15) * Math.PI) * 0.048 * (1 - evacEase);
      const baitLift = inspectingBait ? 0.02 : 0;
      const swimCeiling = currentWaterY - 0.065;
      const swimFloor = localBedY + 0.075;
      const desiredFishY = THREE.MathUtils.lerp(
        fish.depthY + riseLift + baitLift,
        Math.min(swimCeiling - 0.08, -0.35),
        evacEase,
      );
      const targetY = Math.max(swimFloor, Math.min(swimCeiling, desiredFishY));
      fish.rig.root.position.set(fishSteerPos.x, targetY, fishSteerPos.z);

      const waterColDepth = currentWaterY - localBedY;
      const presence =
        (1 - THREE.MathUtils.smoothstep(fish.evacProgress, 0.72, 0.99)) *
        THREE.MathUtils.smoothstep(waterColDepth, 0.14, 0.34) *
        THREE.MathUtils.smoothstep(waterFill, 0.18, 0.36);
      fish.rig.root.visible = presence > 0.015;
      fish.rig.root.scale.setScalar(fish.baseScale * Math.max(0.001, presence));

      fishDirVec.subVectors(fish.rig.root.position, fish.prevPos);
      const moveSpeedSq = fishDirVec.x * fishDirVec.x + fishDirVec.z * fishDirVec.z;
      const heading =
        fish.evacProgress > 0.02 && moveSpeedSq > 1e-7
          ? Math.atan2(fishDirVec.x, fishDirVec.z)
          : Math.atan2(tmpTan.x, tmpTan.z);
      fish.rig.root.rotation.set(
        fish.riseTimer > 0.55 ? -0.12 : fish.riseTimer > 0 ? 0.08 : 0,
        heading,
        0,
      );

      const evacBoost = fish.evacProgress > 0.02 && fish.evacProgress < 0.98 ? 0.85 : 0;
      const swimFreq = 5.4 + (fish.startleBoost + evacBoost) * 10.5;
      fish.tailPhase += swimFreq * simDt;
      const sw = 0.22 + (fish.startleBoost + evacBoost) * 0.24;
      fish.rig.root.rotation.y += Math.sin(fish.tailPhase) * sw * 0.18;
      fish.rig.midPivot.rotation.y = Math.sin(fish.tailPhase - 0.95) * sw * 0.85;
      fish.rig.tailPivot.rotation.y = Math.sin(fish.tailPhase - 1.9) * sw * 1.45;
      fish.prevPos.copy(fish.rig.root.position);
    }
  };

  return {
    startleAll,
    startleNear,
    update,
  };
}
