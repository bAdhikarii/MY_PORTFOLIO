import type { DisposableBag } from '@engine/core/disposable';
import type { SoundscapeController } from '@engine/core/soundscape';
import * as THREE from 'three/webgpu';
import {
  BOAT_FLOAT_DRAFT,
  BOAT_REST_PITCH,
  BOAT_REST_ROLL,
  BOAT_REST_Y,
} from '../config/constants';
import { buildHeroBoatAndAngler, type HeroBoatParts } from '../geometry/hero-boat';
import { WATER_Y } from '../geometry/slab-math';
import type {
  ActiveMoodPalette,
  LoadedSnowyRiverAssets,
  SharedRiverUniforms,
  SnowyRiverParams,
} from '../types';
import { createBoatMaterials } from './boat-materials';
import type { DioramaFoliageMaterials } from './diorama-foliage-materials';
import type { DioramaStoneTimberMaterials } from './diorama-stone-timber-materials';
import type { RiverWaterState } from './river-water';

export interface BoatAndMooringSystem {
  heroBoat: HeroBoatParts;
  worldBobberPos: THREE.Vector3;
  worldSteamOrigin: THREE.Vector3;
  pulseLantern: (
    soundscape: SoundscapeController,
    triggerRipple: (x: number, z: number, strength: number) => void,
  ) => void;
  nudgeBoatRock: (deltaVel: number) => void;
  nudgeBobberNibble: (deltaVel: number) => void;
  resetLanternMode: () => void;
  update: (
    simDt: number,
    elapsed: number,
    waterState: RiverWaterState,
    params: SnowyRiverParams,
    activePalette: ActiveMoodPalette,
    uniforms: SharedRiverUniforms,
    lanternsVisible: boolean,
    soundscape: SoundscapeController,
    triggerRipple: (x: number, z: number, strength: number) => void,
  ) => void;
}

export function createBoatAndMooringSystem(
  scene: THREE.Scene,
  assets: LoadedSnowyRiverAssets,
  foliageMats: DioramaFoliageMaterials,
  stoneTimberMats: DioramaStoneTimberMaterials,
  bollardRopeAnchorWorld: THREE.Vector3,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): BoatAndMooringSystem {
  const {
    uWaterSurge,
    uBoatInWater,
    uLanternPos,
    uLanternStrength,
    uFloatPos,
    uBobberActive,
    uWindVec,
  } = uniforms;

  const { heroBoatMaterials, lanternPaperMat, emberGlowMat } = createBoatMaterials(
    assets,
    foliageMats,
    stoneTimberMats,
    uniforms,
    disposables,
  );
  const heroBoat = buildHeroBoatAndAngler(heroBoatMaterials, disposables);

  const pandaKeyFill = new THREE.PointLight('#ffd296', 1.65, 3.6, 1.8);
  pandaKeyFill.position.set(1.16, 0.88, 0.34);
  heroBoat.boatGroup.add(pandaKeyFill);

  heroBoat.boatGroup.position.set(2.05, WATER_Y + BOAT_FLOAT_DRAFT, 1.85);
  heroBoat.boatGroup.rotation.y = -0.52;
  scene.add(heroBoat.boatGroup);

  const ROPE_SEGS = 18;
  const ROPE_SIDES = 6;
  const ROPE_RADIUS = 0.011;
  const ropePosArr = new Float32Array((ROPE_SEGS + 1) * (ROPE_SIDES + 1) * 3);
  const ropeIndices: number[] = [];
  for (let i = 0; i < ROPE_SEGS; i++) {
    for (let j = 0; j < ROPE_SIDES; j++) {
      const a = i * (ROPE_SIDES + 1) + j;
      const b = (i + 1) * (ROPE_SIDES + 1) + j;
      const c = (i + 1) * (ROPE_SIDES + 1) + (j + 1);
      const d = i * (ROPE_SIDES + 1) + (j + 1);
      ropeIndices.push(a, b, d, b, c, d);
    }
  }
  const mooringLineGeo = disposables.track(new THREE.BufferGeometry());
  const mooringPosAttr = new THREE.BufferAttribute(ropePosArr, 3);
  mooringPosAttr.setUsage(THREE.DynamicDrawUsage);
  mooringLineGeo.setAttribute('position', mooringPosAttr);
  mooringLineGeo.setIndex(ropeIndices);
  const mooringLineMesh = new THREE.Mesh(mooringLineGeo, stoneTimberMats.ropeHempMat);
  mooringLineMesh.castShadow = true;
  mooringLineMesh.frustumCulled = false;
  scene.add(mooringLineMesh);

  const ropeEndWorld = new THREE.Vector3();
  const ropeMidWorld = new THREE.Vector3();
  const ropePt = new THREE.Vector3();
  const ropeTan = new THREE.Vector3();
  const ropeN = new THREE.Vector3();
  const ropeB = new THREE.Vector3();
  const ropeUpRef = new THREE.Vector3(0, 1, 0);
  const ropeFallbackUp = new THREE.Vector3(1, 0, 0);

  const updateMooringRope = () => {
    const start = bollardRopeAnchorWorld;
    ropeEndWorld.copy(heroBoat.bowRingLocal).applyMatrix4(heroBoat.boatGroup.matrixWorld);
    const span = start.distanceTo(ropeEndWorld);
    const sag = Math.max(0.03, 0.22 - Math.max(0, span - 1.15) * 0.14);
    ropeMidWorld.copy(start).lerp(ropeEndWorld, 0.5);
    ropeMidWorld.y -= sag;
    ropeMidWorld.z += 0.03;

    let ptr = 0;
    for (let i = 0; i <= ROPE_SEGS; i++) {
      const t = i / ROPE_SEGS;
      const omt = 1 - t;
      ropePt.set(
        omt * omt * start.x + 2 * omt * t * ropeMidWorld.x + t * t * ropeEndWorld.x,
        omt * omt * start.y + 2 * omt * t * ropeMidWorld.y + t * t * ropeEndWorld.y,
        omt * omt * start.z + 2 * omt * t * ropeMidWorld.z + t * t * ropeEndWorld.z,
      );
      ropeTan
        .set(
          2 * omt * (ropeMidWorld.x - start.x) + 2 * t * (ropeEndWorld.x - ropeMidWorld.x),
          2 * omt * (ropeMidWorld.y - start.y) + 2 * t * (ropeEndWorld.y - ropeMidWorld.y),
          2 * omt * (ropeMidWorld.z - start.z) + 2 * t * (ropeEndWorld.z - ropeMidWorld.z),
        )
        .normalize();
      const refUp = Math.abs(ropeTan.y) > 0.92 ? ropeFallbackUp : ropeUpRef;
      ropeN.crossVectors(refUp, ropeTan).normalize();
      ropeB.crossVectors(ropeTan, ropeN).normalize();

      for (let j = 0; j <= ROPE_SIDES; j++) {
        const ang = (j / ROPE_SIDES) * Math.PI * 2;
        const ca = Math.cos(ang) * ROPE_RADIUS;
        const sa = Math.sin(ang) * ROPE_RADIUS;
        ropePosArr[ptr++] = ropePt.x + ropeN.x * ca + ropeB.x * sa;
        ropePosArr[ptr++] = ropePt.y + ropeN.y * ca + ropeB.y * sa;
        ropePosArr[ptr++] = ropePt.z + ropeN.z * ca + ropeB.z * sa;
      }
    }
    mooringPosAttr.needsUpdate = true;
    mooringLineGeo.computeVertexNormals();
  };
  heroBoat.boatGroup.updateMatrixWorld(true);
  updateMooringRope();

  let boatRockVel = 0;
  let boatRockAngle = 0;
  let bobberNibbleVel = 0;
  let bobberNibbleDisp = 0;
  let lanternPulse = 0;
  let lanternMode = 1;
  let rodStowT = 0.0;
  let lineExtendT = 1.0;
  let prevBoatGrounded = false;

  const worldLanternPos = new THREE.Vector3();
  const worldBobberPos = new THREE.Vector3();
  const worldSteamOrigin = new THREE.Vector3();
  const rodTipBoatLocal = new THREE.Vector3();
  const bobberBoatTarget = new THREE.Vector3();
  const bobberBoatReeled = new THREE.Vector3();
  const lineStartLocal = new THREE.Vector3();
  const lineEndLocal = new THREE.Vector3();
  const lineDeltaLocal = new THREE.Vector3();
  const upAxisY = new THREE.Vector3(0, 1, 0);
  const boatInvMatrix = new THREE.Matrix4();
  const bobberWaterWorld = new THREE.Vector3();

  const pulseLantern = (
    soundscape: SoundscapeController,
    triggerRipple: (x: number, z: number, strength: number) => void,
  ) => {
    lanternMode = (lanternMode + 1) % 3;
    lanternPulse = 1.0;
    boatRockVel += 0.22;
    soundscape.playEffect('woodenCreak', { gain: 0.42, pan: 0.28 });
    triggerRipple(worldBobberPos.x, worldBobberPos.z, 1.25);
  };

  const update = (
    simDt: number,
    elapsed: number,
    waterState: RiverWaterState,
    params: SnowyRiverParams,
    activePalette: ActiveMoodPalette,
    _uniforms: SharedRiverUniforms,
    lanternsVisible: boolean,
    soundscape: SoundscapeController,
    triggerRipple: (x: number, z: number, strength: number) => void,
  ) => {
    const { waterTargetEnabled, waterFill, currentWaterY } = waterState;

    boatRockVel += -boatRockAngle * 6.0 * simDt;
    boatRockVel *= Math.exp(-2.2 * simDt);
    boatRockAngle += boatRockVel * simDt;

    const rawBoatFloatY = currentWaterY + BOAT_FLOAT_DRAFT;
    const groundT = 1 - THREE.MathUtils.smoothstep(rawBoatFloatY, BOAT_REST_Y, BOAT_REST_Y + 0.36);
    const floatWeight = 1 - groundT;
    uBoatInWater.value = floatWeight * THREE.MathUtils.smoothstep(waterFill, 0.04, 0.16);
    const isBoatGrounded = groundT > 0.65;
    if (isBoatGrounded !== prevBoatGrounded) {
      prevBoatGrounded = isBoatGrounded;
      soundscape.playEffect('woodenCreak', {
        gain: 0.34,
        pitch: isBoatGrounded ? 0.88 : 1.06,
        pan: 0.25,
      });
    }

    const surgeBob = Math.sin(elapsed * 4.4) * 0.014 * uWaterSurge.value * floatWeight;
    const boatFloatTargetY =
      Math.max(BOAT_REST_Y, rawBoatFloatY) +
      (Math.sin(elapsed * 1.15) * 0.011 + surgeBob) * floatWeight;
    heroBoat.boatGroup.position.y = boatFloatTargetY;
    heroBoat.boatGroup.rotation.z = THREE.MathUtils.lerp(
      Math.sin(elapsed * 0.85) * 0.014 + boatRockAngle * 0.24,
      BOAT_REST_PITCH,
      groundT,
    );
    heroBoat.boatGroup.rotation.x = THREE.MathUtils.lerp(
      Math.cos(elapsed * 1.05) * 0.013 + boatRockAngle,
      BOAT_REST_ROLL,
      groundT,
    );

    const lVis = lanternsVisible ? 1 : 0;
    lanternPulse *= Math.exp(-3.2 * Math.max(simDt, 0.016));
    const modeScale = lanternMode === 0 ? 0.36 : lanternMode === 2 ? 1.52 : 1.0;
    const flicker1 = 0.95 + Math.sin(elapsed * 7.2) * 0.036 + Math.sin(elapsed * 13.7) * 0.022;
    const effectiveLantern =
      (params.lanternGlow * activePalette.lanternBoost * modeScale * flicker1 +
        lanternPulse * 0.85) *
      lVis;

    heroBoat.lanternPivot.rotation.z =
      Math.sin(elapsed * 1.65) * 0.055 - uWindVec.value.x * 0.03 - boatRockAngle * 0.55;
    heroBoat.lanternPivot.rotation.x = Math.cos(elapsed * 1.38) * 0.04 - uWindVec.value.z * 0.026;

    heroBoat.lanternLight.color.copy(activePalette.lanternColor);
    heroBoat.lanternLight.intensity = 5.6 * effectiveLantern;
    pandaKeyFill.intensity = 1.65 * (0.45 + 0.55 * effectiveLantern);
    lanternPaperMat.emissive.copy(activePalette.lanternColor);
    lanternPaperMat.emissiveIntensity = 4.0 * effectiveLantern;
    uLanternStrength.value = effectiveLantern;

    const emberPulse = 0.88 + Math.sin(elapsed * 3.8) * 0.12;
    heroBoat.brazierLight.intensity = 1.45 * emberPulse * (0.65 + effectiveLantern * 0.25) * lVis;
    emberGlowMat.emissiveIntensity = 3.6 * emberPulse * lVis;

    const wantsFishing = waterTargetEnabled && waterFill >= 0.94;
    const prevLineExtend = lineExtendT;
    if (simDt > 0) {
      if (!wantsFishing) {
        lineExtendT = Math.max(0, lineExtendT - simDt * 2.55);
        rodStowT = Math.min(1, rodStowT + simDt * 1.48);
      } else {
        rodStowT = Math.max(0, rodStowT - simDt * 1.38);
        if (rodStowT < 0.26) {
          lineExtendT = Math.min(1, lineExtendT + simDt * 2.65);
        }
      }
    }
    const stowEase = rodStowT * rodStowT * (3 - 2 * rodStowT);
    const castArc =
      wantsFishing && rodStowT > 0.02 && rodStowT < 0.85 ? Math.sin(rodStowT * Math.PI) * 0.14 : 0;
    heroBoat.rodPivot.rotation.set(
      -0.24 * stowEase,
      -0.56 * stowEase,
      0.74 * stowEase + castArc + bobberNibbleDisp * 0.85 * lineExtendT,
    );
    if (heroBoat.pandaHead) {
      heroBoat.pandaHead.rotation.z = -0.06 + stowEase * 0.14;
      heroBoat.pandaHead.rotation.y = -stowEase * 0.24;
    }

    bobberNibbleVel += -bobberNibbleDisp * 32.0 * simDt;
    bobberNibbleVel *= Math.exp(-4.5 * simDt);
    bobberNibbleDisp += bobberNibbleVel * simDt;

    heroBoat.boatGroup.updateMatrixWorld(true);
    updateMooringRope();

    heroBoat.lanternCoreMesh.getWorldPosition(worldLanternPos);
    uLanternPos.value.copy(worldLanternPos);

    rodTipBoatLocal.copy(heroBoat.rodTipInPivot).applyMatrix4(heroBoat.rodPivot.matrix);
    bobberBoatReeled.set(
      rodTipBoatLocal.x + Math.sin(elapsed * 2.2) * 0.012,
      rodTipBoatLocal.y - 0.16,
      rodTipBoatLocal.z,
    );
    bobberWaterWorld.set(2.8, 0, 0.52).applyMatrix4(heroBoat.boatGroup.matrixWorld);
    bobberWaterWorld.y =
      currentWaterY +
      0.012 +
      Math.sin(elapsed * 2.6) * 0.01 +
      Math.max(-0.042, Math.min(0.028, bobberNibbleDisp));
    boatInvMatrix.copy(heroBoat.boatGroup.matrixWorld).invert();
    bobberBoatTarget.copy(bobberWaterWorld).applyMatrix4(boatInvMatrix);

    const lineEase = lineExtendT * lineExtendT * (3 - 2 * lineExtendT);
    heroBoat.bobberMesh.position.lerpVectors(bobberBoatReeled, bobberBoatTarget, lineEase);
    const swingBoost = (1 - lineEase) * 0.18;
    heroBoat.baitPivot.rotation.z =
      Math.sin(elapsed * 1.85) * (0.09 + swingBoost) + bobberNibbleDisp * 2.2 * lineEase;
    heroBoat.baitPivot.rotation.x = Math.cos(elapsed * 1.42) * (0.07 + swingBoost * 0.7);

    lineStartLocal.copy(rodTipBoatLocal);
    lineEndLocal.copy(heroBoat.bobberMesh.position);
    lineEndLocal.y += 0.045;
    lineDeltaLocal.subVectors(lineEndLocal, lineStartLocal);
    const lineLen = Math.max(0.02, lineDeltaLocal.length());
    heroBoat.lineMesh.position.copy(lineStartLocal).add(lineEndLocal).multiplyScalar(0.5);
    heroBoat.lineMesh.scale.set(1, lineLen, 1);
    heroBoat.lineMesh.quaternion.setFromUnitVectors(upAxisY, lineDeltaLocal.normalize());

    heroBoat.boatGroup.updateMatrixWorld(true);
    heroBoat.bobberMesh.getWorldPosition(worldBobberPos);
    uFloatPos.value.set(worldBobberPos.x, worldBobberPos.z);
    uBobberActive.value =
      THREE.MathUtils.smoothstep(lineExtendT, 0.82, 0.98) *
      THREE.MathUtils.smoothstep(waterFill, 0.85, 0.96);

    if (wantsFishing && prevLineExtend < 0.95 && lineExtendT >= 0.95) {
      bobberNibbleVel = -0.44;
      triggerRipple(worldBobberPos.x, worldBobberPos.z, 1.38);
      soundscape.playEffect('waterPlop', { gain: 0.5, pitch: 1.06, pan: 0.36 });
    }

    worldSteamOrigin.copy(heroBoat.steamOriginLocal).applyMatrix4(heroBoat.boatGroup.matrixWorld);
  };

  return {
    heroBoat,
    worldBobberPos,
    worldSteamOrigin,
    pulseLantern,
    nudgeBoatRock: (deltaVel: number) => {
      boatRockVel += deltaVel;
    },
    nudgeBobberNibble: (deltaVel: number) => {
      bobberNibbleVel += deltaVel;
    },
    resetLanternMode: () => {
      lanternMode = 1;
    },
    update,
  };
}
