import type { DisposableBag } from '@engine/core/disposable';
import type { SoundscapeController } from '@engine/core/soundscape';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  length,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { HERO_HERON_FOOT_TO_ROOT_Y, HERO_HERON_TREE_IDX } from '../config/constants';
import type { ShudderableSpruceTree } from '../geometry/spruce-forest';
import { buildNightHeronBird, type NightHeronRig } from '../geometry/wildlife';
import type { SharedRiverUniforms } from '../types';

interface GlidingHeronState {
  rig: NightHeronRig;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  baseY: number;
  bobAmp: number;
  speed: number;
  phase: number;
  wingFreq: number;
  dir: 1 | -1;
}

type HeroHeronPhase = 'perched' | 'crouch' | 'flying' | 'landing';

export interface HeronWildlifeSystem {
  launchHeron: (
    spawnTreeSnowCascade: (tree: ShudderableSpruceTree, count: number, strength?: number) => void,
    soundscape: SoundscapeController,
  ) => void;
  startleIfPerchedOnTree: (treeIdx: number) => void;
  update: (
    simDt: number,
    elapsed: number,
    spawnTreeSnowCascade: (tree: ShudderableSpruceTree, count: number, strength?: number) => void,
    soundscape: SoundscapeController,
  ) => void;
}

const GLIDING_HERON_SPECS: Omit<GlidingHeronState, 'rig'>[] = [
  {
    cx: 0.25,
    cz: 3.15,
    rx: 3.65,
    rz: 2.25,
    baseY: 3.05,
    bobAmp: 0.24,
    speed: 0.34,
    phase: 0.4,
    wingFreq: 2.45,
    dir: 1,
  },
  {
    cx: 0.55,
    cz: 3.45,
    rx: 3.15,
    rz: 2.05,
    baseY: 3.68,
    bobAmp: 0.22,
    speed: 0.29,
    phase: 2.55,
    wingFreq: 2.15,
    dir: -1,
  },
  {
    cx: -0.35,
    cz: 2.95,
    rx: 3.75,
    rz: 2.15,
    baseY: 2.68,
    bobAmp: 0.18,
    speed: 0.37,
    phase: 4.5,
    wingFreq: 2.65,
    dir: 1,
  },
];

function applyHeronWingPose(
  rig: NightHeronRig,
  flapRad: number,
  outerLagRad: number,
  foldAmt: number,
) {
  const spread = 1 - foldAmt;
  rig.leftInnerWing.rotation.z = flapRad * spread - foldAmt * 1.18;
  rig.leftInnerWing.rotation.y = foldAmt * 1.12;
  rig.leftInnerWing.rotation.x = foldAmt * 0.24;
  rig.leftOuterWing.rotation.z = outerLagRad * spread - foldAmt * 0.42;
  rig.leftOuterWing.rotation.y = -foldAmt * 0.55;

  rig.rightInnerWing.rotation.z = -flapRad * spread + foldAmt * 1.18;
  rig.rightInnerWing.rotation.y = -foldAmt * 1.12;
  rig.rightInnerWing.rotation.x = foldAmt * 0.24;
  rig.rightOuterWing.rotation.z = -outerLagRad * spread + foldAmt * 0.42;
  rig.rightOuterWing.rotation.y = foldAmt * 0.55;
}

export function createHeronWildlifeSystem(
  wildlifeGroup: THREE.Group,
  spruceTrees: ShudderableSpruceTree[],
  crownPerchNodes: (THREE.Object3D | undefined)[],
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): HeronWildlifeSystem {
  const { uLanternColor, uLanternPos, uPierLanternPos, uLanternStrength } = uniforms;

  const heronPaleMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.78,
      metalness: 0.01,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vUv = uv();
    const barbules = mx_fractal_noise_float(
      vec3(vUv.x.mul(42.0), vUv.y.mul(14.0), wp.y.mul(4.0)),
      3,
      2.15,
      0.55,
    )
      .mul(0.5)
      .add(0.5);
    const featherRows = sin(vUv.y.mul(22.0).add(sin(vUv.x.mul(36.0)).mul(0.65)))
      .mul(0.5)
      .add(0.5);
    const dorsalMask = smoothstep(float(0.12), float(0.76), nw.y);
    const trailingDark = smoothstep(float(0.58), float(0.96), vUv.y).mul(dorsalMask).mul(0.42);

    const breastCream = vec3(0.68, 0.71, 0.74);
    const slateWing = vec3(0.32, 0.37, 0.44);
    const tipSlate = vec3(0.14, 0.18, 0.24);
    let plumage = mix(breastCream, slateWing, dorsalMask.mul(0.84));
    plumage = mix(plumage, tipSlate, trailingDark);
    plumage = plumage.mul(
      mix(float(0.86), float(1.12), barbules.mul(0.65).add(featherRows.mul(0.35))),
    );

    const warm1 = exp(length(wp.sub(uLanternPos)).mul(-0.42));
    const warm2 = exp(length(wp.sub(uPierLanternPos)).mul(-0.44));
    const warmBounce = uLanternColor
      .mul(warm1.add(warm2.mul(0.85)))
      .mul(uLanternStrength)
      .mul(0.34);
    heronPaleMat.colorNode = plumage.add(warmBounce);
    heronPaleMat.normalNode = proceduralBumpNormal(
      barbules.mul(0.6).add(featherRows.mul(0.4)),
      0.0045,
    );
  }

  const heronSlateMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.56,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vd = normalize(cameraPosition.sub(wp));
    const sheen = pow(float(1.0).sub(clamp(abs(dot(nw, vd)), float(0), float(1))), float(2.6));
    const barb = mx_fractal_noise_float(wp.mul(34.0), 3, 2.1, 0.5).mul(0.5).add(0.5);
    heronSlateMat.colorNode = mix(vec3(0.035, 0.052, 0.075), vec3(0.08, 0.13, 0.19), sheen).mul(
      mix(float(0.82), float(1.18), barb),
    );
    heronSlateMat.normalNode = proceduralBumpNormal(barb, 0.004);
  }

  const heronBeakMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#171c24',
      roughness: 0.3,
      metalness: 0.14,
    }),
  );
  const heronLegMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#8d7f54',
      roughness: 0.65,
    }),
  );
  const heronMats = {
    palePlumage: heronPaleMat,
    slateMantle: heronSlateMat,
    beakDark: heronBeakMat,
    legOchre: heronLegMat,
  };

  const glidingHerons: GlidingHeronState[] = GLIDING_HERON_SPECS.map((spec, idx) => {
    const rig = buildNightHeronBird(heronMats, disposables);
    const sc = 0.96 + idx * 0.08;
    rig.root.scale.setScalar(sc);
    rig.legsPivot.rotation.x = 1.42;
    wildlifeGroup.add(rig.root);
    return { ...spec, rig };
  });

  const heroHeronTree = spruceTrees[HERO_HERON_TREE_IDX] ?? spruceTrees[0];
  const heroHeronCrownNode = crownPerchNodes[HERO_HERON_TREE_IDX];
  const heroHeron = buildNightHeronBird(heronMats, disposables);
  heroHeron.root.scale.setScalar(1.16);
  wildlifeGroup.add(heroHeron.root);

  const heroHeronState = {
    phase: 'perched' as HeroHeronPhase,
    timer: 0,
    nextLaunchDelay: 4.8,
    flightDuration: 7.4,
    prevPos: new THREE.Vector3(),
  };

  const perchBase = heroHeronTree
    ? heroHeronTree.perchPointWorld.clone()
    : new THREE.Vector3(-2.0, 5.2, -3.1);
  const liveCrownPerch = perchBase.clone();
  const heroFlightCurve = new THREE.CatmullRomCurve3(
    [
      perchBase.clone(),
      perchBase.clone().add(new THREE.Vector3(1.15, 0.42, 1.45)),
      new THREE.Vector3(2.95, 3.05, 1.25),
      new THREE.Vector3(3.85, 2.15, 4.45),
      new THREE.Vector3(0.45, 2.05, 5.55),
      new THREE.Vector3(-3.35, 2.65, 3.25),
      new THREE.Vector3(-3.15, 4.15, -0.45),
      perchBase.clone().add(new THREE.Vector3(-0.72, 0.48, 0.95)),
      perchBase.clone(),
    ],
    false,
    'catmullrom',
    0.5,
  );
  heroHeron.root.position.copy(perchBase);
  heroHeronState.prevPos.copy(perchBase);

  const tmpVec = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();

  const launchHeron = (
    spawnTreeSnowCascade: (tree: ShudderableSpruceTree, count: number, strength?: number) => void,
    soundscape: SoundscapeController,
  ) => {
    if (heroHeronState.phase === 'perched') {
      heroHeronState.phase = 'crouch';
      heroHeronState.timer = 0;
    } else if (heroHeronTree) {
      spawnTreeSnowCascade(heroHeronTree, 280, 1.0);
      soundscape.playEffect('heronSwoosh', { gain: 0.45, pan: -0.2 });
    }
  };

  const startleIfPerchedOnTree = (treeIdx: number) => {
    if (treeIdx === HERO_HERON_TREE_IDX && heroHeronState.phase === 'perched') {
      heroHeronState.phase = 'crouch';
      heroHeronState.timer = 0;
    }
  };

  const update = (
    simDt: number,
    elapsed: number,
    spawnTreeSnowCascade: (tree: ShudderableSpruceTree, count: number, strength?: number) => void,
    soundscape: SoundscapeController,
  ) => {
    for (const bird of glidingHerons) {
      const theta = bird.phase + elapsed * bird.speed * bird.dir;
      const x = bird.cx + Math.cos(theta) * bird.rx;
      const z = bird.cz + Math.sin(theta) * bird.rz;
      const vx = -Math.sin(theta) * bird.rx * bird.speed * bird.dir;
      const vz = Math.cos(theta) * bird.rz * bird.speed * bird.dir;
      const y = bird.baseY + Math.sin(theta * 2.0 + bird.phase) * bird.bobAmp;

      bird.rig.root.position.set(x, y, z);
      const heading = Math.atan2(vx, vz);
      bird.rig.root.rotation.set(-Math.cos(theta * 2.0 + bird.phase) * 0.08, heading, 0);
      bird.rig.bodyPivot.rotation.z = -0.22 * bird.dir;
      const glideCycle = Math.sin(elapsed * 0.55 + bird.phase * 2.1);
      const beatWeight = glideCycle > -0.15 ? 1.0 : 0.12;
      const beatPhase = elapsed * bird.wingFreq * Math.PI + bird.phase * 3.0;
      const flap = (Math.sin(beatPhase) * 0.48 + 0.05) * beatWeight + (1 - beatWeight) * 0.12;
      const outerLag = Math.sin(beatPhase - 0.85) * 0.42 * beatWeight - (1 - beatWeight) * 0.08;
      applyHeronWingPose(bird.rig, flap, outerLag, 0);
    }

    if (!heroHeronTree) return;

    heroHeronState.timer += simDt;
    const t = heroHeronState.timer;

    if (heroHeronCrownNode) {
      heroHeronTree.pivot.updateMatrixWorld(true);
      heroHeronCrownNode.getWorldPosition(liveCrownPerch);
      liveCrownPerch.y += HERO_HERON_FOOT_TO_ROOT_Y;
    } else {
      liveCrownPerch.copy(perchBase);
    }

    if (heroHeronState.phase === 'perched') {
      heroHeron.root.position.set(
        liveCrownPerch.x,
        liveCrownPerch.y + Math.sin(elapsed * 2.1) * 0.006,
        liveCrownPerch.z,
      );
      heroHeron.root.rotation.set(0, 0.52, 0);
      heroHeron.bodyPivot.rotation.set(-0.26, 0, 0);
      heroHeron.legsPivot.rotation.x = 0.24;
      heroHeron.neckPivot.rotation.set(
        0.12 + Math.sin(elapsed * 1.4) * 0.05,
        Math.sin(elapsed * 0.65) * 0.42,
        0,
      );
      applyHeronWingPose(heroHeron, 0, 0, 1.0);

      if (t >= heroHeronState.nextLaunchDelay) {
        heroHeronState.phase = 'crouch';
        heroHeronState.timer = 0;
      }
    } else if (heroHeronState.phase === 'crouch') {
      const u = Math.min(1, t / 0.58);
      heroHeron.root.position.set(
        liveCrownPerch.x,
        liveCrownPerch.y - Math.sin(u * Math.PI) * 0.065,
        liveCrownPerch.z,
      );
      heroHeron.root.rotation.set(0, 0.52, 0);
      heroHeron.bodyPivot.rotation.set(-0.26 + u * 0.48, 0, 0);
      heroHeron.neckPivot.rotation.set(0.08, 0, 0);
      heroHeron.legsPivot.rotation.x = 0.24 + u * 0.45;
      applyHeronWingPose(heroHeron, 0.42 * u, -0.25 * u, 1.0 - u);

      if (t >= 0.58) {
        spawnTreeSnowCascade(heroHeronTree, 320, 1.15);
        soundscape.playEffect('heronSwoosh', { gain: 0.52, pan: -0.25 });
        heroHeronState.phase = 'flying';
        heroHeronState.timer = 0;
        heroHeronState.prevPos.copy(liveCrownPerch);
      }
    } else if (heroHeronState.phase === 'flying') {
      const u = Math.min(1, t / heroHeronState.flightDuration);
      heroFlightCurve.getPointAt(u, tmpVec);
      heroFlightCurve.getTangentAt(u, tmpTan);
      heroHeron.root.position.copy(tmpVec);

      const yaw = Math.atan2(tmpTan.x, tmpTan.z);
      const pitch = -Math.asin(THREE.MathUtils.clamp(tmpTan.y, -0.7, 0.7));
      heroHeron.root.rotation.set(pitch * 0.75, yaw, 0);
      heroHeron.bodyPivot.rotation.set(0, 0, -0.24 * Math.sin(u * Math.PI));
      heroHeron.neckPivot.rotation.set(-0.08, 0, 0);
      heroHeron.legsPivot.rotation.x = 1.42;

      const powerBoost = u < 0.18 || u > 0.82 ? 1.45 : 0.82;
      const beatPhase = t * 8.6;
      const flap = Math.sin(beatPhase) * 0.52 * powerBoost + 0.08;
      const outerLag = Math.sin(beatPhase - 0.85) * 0.44 * powerBoost;
      applyHeronWingPose(heroHeron, flap, outerLag, 0);

      if (u >= 0.985) {
        spawnTreeSnowCascade(heroHeronTree, 115, 0.52);
        heroHeronState.phase = 'landing';
        heroHeronState.timer = 0;
      }
    } else {
      const u = Math.min(1, t / 0.75);
      const ease = 1 - (1 - u) * (1 - u);
      heroHeron.root.position.lerpVectors(
        heroHeron.root.position,
        liveCrownPerch,
        Math.min(1, simDt * 8.5),
      );
      heroHeron.root.rotation.set(
        0,
        THREE.MathUtils.lerp(heroHeron.root.rotation.y, 0.52, ease),
        0,
      );
      heroHeron.bodyPivot.rotation.set(THREE.MathUtils.lerp(0.12, -0.26, ease), 0, 0);
      heroHeron.legsPivot.rotation.x = THREE.MathUtils.lerp(1.0, 0.24, ease);
      applyHeronWingPose(heroHeron, 0.55 * (1 - ease), -0.3 * (1 - ease), ease);

      if (t >= 0.75) {
        heroHeronState.phase = 'perched';
        heroHeronState.timer = 0;
        heroHeronState.nextLaunchDelay = 8.5 + Math.random() * 3.5;
      }
    }
  };

  return {
    launchHeron,
    startleIfPerchedOnTree,
    update,
  };
}
