import * as THREE from "three";
import { ESTATE, VILLAGE_ROADS, windDirection } from "./config";
import { Rng, TAU, clamp, lerp, smoothstep, softCircleTexture } from "./utils";
import { islandHeight } from "./terrain";
import { estateHeight } from "./estate";
import { getTexturePack } from "./textures";
import { createKeeper } from "./keeper";
import { waveHeightAt, sampleFloatSlope, type FloatSlopeSample } from "./water";

/**
 * World-connecting storytelling & living nature:
 *  - Arched timber-and-stone moon bridge spanning the channel between islands
 *  - Fully articulated Island Keeper / Ferryman (with sampan, daily habits,
 *    island chores, weather rain cape, lantern lighting rounds & habitat props)
 *  - Seated tea drinker on the estate villa's east veranda
 *  - Pair of white swans gliding gracefully across the front channel with wakes
 *  - Floating paper water lanterns (toro nagashi) drifting across the cove at dusk/night
 *  - Shoreline reeds & cattails swaying along both islands' shallows
 *  - Spring/summer butterflies & dragonflies fluttering around blooms & reeds
 */

export interface WorldLifeApi {
  group: THREE.Group;
  bridgeGroup: THREE.Group;
  bridgeLanternWorld: THREE.Vector3;
  // Wake emitters for water.ts: [sampan, swanA, swanB]
  wakeStates: [THREE.Vector4, THREE.Vector4, THREE.Vector4];
  getSampanSpeed: () => number;
  getLanternBoost: () => { estate: number; pavilion: number; bridge: number };
  getDoorOpen: () => number;
  /** How visible the tea drinker on the veranda is (0..1). Used to fade the tea steam. */
  getTeaVis: () => number;
  /** Current keeper world position, used to move the click proxy. */
  getKeeperPos: () => THREE.Vector3;
  greetKeeper: () => void;
  /** Keeper looks up and waves when the player calls the cranes from the sky. */
  callKeeperSky: () => void;
  /** Spurs the two swans to swim away and flap when the player clicks them. */
  spookSwans: () => void;
  /** Gentle click on a swan: it turns its neck toward the hand (habituates);
   *  three rapid clicks within 1.4 s instead spook the pair. */
  petSwan: (index: number, x: number, z: number) => "pet" | "spook";
  /** World position of the raised herb beds (click proxy). */
  herbWorld: THREE.Vector3;
  /** Player waters the herb beds: droplets fall, herbs perk up and grow. */
  waterHerbs: () => void;
  /** Pointer-brush disturbance: swans paddle away, insects scatter from (x,z). */
  disturbAt: (x: number, z: number, strength?: number) => void;
  update: (
    time: number,
    dt: number,
    seasonW: number[],
    lantern: number,
    wind: number,
    rain: number,
    wetness: number,
    daylight: number,
    cameraPos: THREE.Vector3,
    skiffState?: THREE.Vector4,
    koiStates?: THREE.Vector4[],
    reducedMotion?: boolean
  ) => void;
}

const UP = new THREE.Vector3(0, 1, 0);

function islandEdgeLocal(th: number) {
  return (
    1 +
    0.055 * Math.sin(th * 3 + 0.7) +
    0.042 * Math.sin(th * 5 - 1.2) +
    0.032 * Math.sin(th * 8 + 2.4) +
    0.018 * Math.sin(th * 13 + 0.3)
  );
}

/** Serene low-poly figure dressed like the keeper: layered kimono, obi, collar, sleeves and hands. */
function buildFigure(robeHex: string, hatHex?: string, sitting = false) {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: robeHex, roughness: 0.86 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(robeHex).multiplyScalar(0.72),
    roughness: 0.9,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: "#e5c5aa", roughness: 0.75 });
  const sashMat = new THREE.MeshStandardMaterial({ color: "#2d2a2a", roughness: 0.9 });
  const hairMat = new THREE.MeshStandardMaterial({ color: "#231e1c", roughness: 0.82 });
  const collarMat = new THREE.MeshStandardMaterial({ color: "#e9e2d2", roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: "#4a3524", roughness: 0.86 });

  const put = (mesh: THREE.Mesh, x: number, y: number, z: number, shadow = false) => {
    mesh.position.set(x, y, z);
    if (shadow) mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };

  // Layered V collar shared by both poses.
  const addCollar = (y: number, z: number) => {
    for (const s of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.02), collarMat);
      band.position.set(s * 0.042, y, z);
      band.rotation.z = s * 0.42;
      g.add(band);
    }
  };

  // Head with hair cap, ears and topknot (or straw hat when asked).
  const buildHead = () => {
    const headPivot = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), skinMat);
    head.position.y = 0.05;
    headPivot.add(head);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), skinMat);
      ear.position.set(s * 0.092, 0.04, 0);
      headPivot.add(ear);
    }
    if (hatHex) {
      const hatMat = new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.88 });
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.15, 16), hatMat);
      hat.position.y = 0.16;
      hat.castShadow = true;
      headPivot.add(hat);
    } else {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.103, 12, 8, 0, TAU, 0, Math.PI * 0.6), hairMat);
      hair.position.set(0, 0.06, -0.008);
      headPivot.add(hair);
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), hairMat);
      bun.position.set(0, 0.115, -0.03);
      headPivot.add(bun);
      const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.022, 8), collarMat);
      tie.position.set(0, 0.095, -0.03);
      headPivot.add(tie);
    }
    return headPivot;
  };

  if (sitting) {
    // Crossed legs in hakama, seated on the cushion.
    const base = put(new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), robeMat), 0, 0.13, 0.02, true);
    base.scale.set(1.05, 0.52, 1.0);
    for (const s of [-1, 1]) {
      const knee = put(new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), robeMat), s * 0.19, 0.12, 0.14, true);
      knee.scale.set(1.0, 0.8, 1.0);
      const foot = put(new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), skinMat), s * 0.1, 0.06, 0.27);
      foot.scale.set(0.9, 0.7, 1.4);
    }
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.25, 0.14, 12), trimMat), 0, 0.19, 0);

    // Torso, obi and collar.
    const obi = put(new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.168, 0.1, 12), sashMat), 0, 0.32, 0, true);
    obi.castShadow = true;
    const torso = put(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.148, 0.4, 12), robeMat), 0, 0.52, 0, true);
    addCollar(0.63, 0.085);

    const headPivot = buildHead();
    headPivot.position.set(0, 0.715, 0);
    g.add(headPivot);

    // Both arms rest toward the lap; armR pivots at the shoulder for the tea nod.
    const armR = new THREE.Group();
    armR.position.set(0.145, 0.65, 0.02);
    const sleeveR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, 0.27, 8), robeMat);
    sleeveR.position.set(0, -0.09, 0.06);
    sleeveR.rotation.x = Math.PI * 0.4;
    sleeveR.castShadow = true;
    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), skinMat);
    handR.position.set(0, -0.17, 0.15);
    // Small tea cup held in the hand so the sip reads clearly.
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.024, 0.055, 8),
      new THREE.MeshStandardMaterial({ color: "#9c4d35", roughness: 0.55 })
    );
    cup.position.set(0, -0.155, 0.19);
    armR.add(sleeveR, handR, cup);
    g.add(armR);

    const armL = new THREE.Group();
    armL.position.set(-0.145, 0.65, 0.02);
    const sleeveL = sleeveR.clone();
    sleeveL.position.x = 0;
    const handL = handR.clone();
    armL.add(sleeveL, handL);
    g.add(armL);

    return { group: g, torso, headPivot, armR };
  }

  // Standing figure: geta sandals, hakama, obi with back bow, samue sleeves.
  for (const s of [-1, 1]) {
    put(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.035, 0.18), woodMat), s * 0.075, 0.018, 0.02, true);
    const foot = put(new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), skinMat), s * 0.075, 0.055, 0.02);
    foot.scale.set(0.9, 0.65, 1.45);
  }

  const skirt = put(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.245, 0.86, 14), robeMat), 0, 0.48, 0, true);
  skirt.castShadow = true;
  put(new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.255, 0.035, 14), trimMat), 0, 0.06, 0);
  put(new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.162, 0.1, 14), sashMat), 0, 0.88, 0, true);
  put(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.08, 0.06), trimMat), 0, 0.89, -0.145, true);

  const torso = put(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.15, 0.46, 14), robeMat), 0, 1.14, 0, true);
  addCollar(1.26, 0.1);
  for (const s of [-1, 1]) {
    put(new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), robeMat), s * 0.15, 1.33, 0, true);
    const arm = new THREE.Group();
    arm.position.set(s * 0.165, 1.32, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.075, 0.32, 10), robeMat);
    sleeve.position.set(s * 0.015, -0.14, 0.02);
    sleeve.rotation.z = -s * 0.08;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), skinMat);
    hand.position.set(s * 0.035, -0.32, 0.03);
    arm.add(sleeve, hand);
    g.add(arm);
  }

  const headPivot = buildHead();
  headPivot.position.set(0, 1.38, 0);
  g.add(headPivot);

  return { group: g, torso, headPivot, armR: null as THREE.Group | null };
}

/** Graceful white swan mesh. */
function buildSwan() {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({ color: "#f6f5f0", roughness: 0.68 });
  const beakMat = new THREE.MeshStandardMaterial({ color: "#d67a2a", roughness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#202224", roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), whiteMat);
  body.scale.set(0.82, 0.62, 1.55);
  body.position.y = 0.12;
  body.castShadow = true;
  g.add(body);

  // Arched folded wing puffs
  const wings: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), whiteMat);
    wing.scale.set(0.42, 0.75, 1.25);
    wing.position.set(s * 0.14, 0.21, -0.06);
    wing.rotation.z = s * -0.18;
    wing.rotation.x = 0.22;
    g.add(wing);
    wings.push(wing);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 7), whiteMat);
  tail.rotation.x = -Math.PI * 0.34;
  tail.position.set(0, 0.24, -0.34);
  g.add(tail);

  // Graceful S-curved neck
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.16, 0.24);
  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.14, 0.12),
    new THREE.Vector3(0, 0.36, 0.04),
    new THREE.Vector3(0, 0.48, 0.1),
  ]);
  const neck = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 12, 0.048, 7, false), whiteMat);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), whiteMat);
  head.position.set(0, 0.5, 0.13);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), darkMat);
  knob.position.set(0, 0.51, 0.19);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.12, 6), beakMat);
  beak.rotation.x = Math.PI / 2 + 0.12;
  beak.position.set(0, 0.485, 0.23);
  neckPivot.add(neck, head, knob, beak);
  g.add(neckPivot);

  return { group: g, neckPivot, wings };
}

export function createWorldLife(
  detail = 1,
  opts?: {
    onWaterRipple?: (x: number, z: number, strength: number) => void;
    /** Fauna bait drop (keeper fishing attracts nearby koi). */
    attractFish?: (x: number, z: number) => void;
  }
): WorldLifeApi {
  const group = new THREE.Group();
  group.name = "world-life";
  const rng = new Rng(20261220);
  const tex = getTexturePack();

  /* ------------------------------------------------------------------ */
  /*  1. Arched Timber-and-Stone Moon Bridge between the two islands     */
  /* ------------------------------------------------------------------ */
  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = "moon-bridge";
  const pA = new THREE.Vector3(10.55, Math.max(0.42, islandHeight(10.55, -2.35)), -2.35);
  const pB = new THREE.Vector3(17.45, Math.max(0.42, estateHeight(17.45 - ESTATE.x, -5.85 - ESTATE.z)), -5.85);
  const spanVec = pB.clone().sub(pA);
  const spanLen = spanVec.length();
  const bridgeYaw = Math.atan2(spanVec.x, spanVec.z);

  bridgeGroup.position.copy(pA).add(pB).multiplyScalar(0.5);
  bridgeGroup.position.y = 0;
  bridgeGroup.rotation.y = bridgeYaw;

  const woodDark = new THREE.MeshStandardMaterial({
    color: "#6b3b29",
    map: tex.timber,
    bumpMap: tex.timberBump,
    bumpScale: 0.022,
    roughness: 0.72,
  });
  const woodVerm = new THREE.MeshStandardMaterial({ color: "#a13f2c", map: tex.timberLight, roughness: 0.62 });
  const woodDeck = new THREE.MeshStandardMaterial({
    color: "#8f6d52",
    map: tex.dockPlank,
    bumpMap: tex.timberBump,
    bumpScale: 0.024,
    roughness: 0.82,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: "#9a9992",
    map: tex.stone,
    bumpMap: tex.stoneBump,
    bumpScale: 0.04,
    roughness: 0.92,
  });
  const brassMat = new THREE.MeshStandardMaterial({ color: "#c29d52", roughness: 0.32, metalness: 0.78 });
  const lanternGlow = new THREE.MeshStandardMaterial({
    color: "#ffe4b2",
    emissive: new THREE.Color("#ff9d42"),
    emissiveIntensity: 0.2,
    roughness: 0.5,
  });
  const snowMat = new THREE.MeshStandardMaterial({ color: "#edf3f8", roughness: 0.86 });
  const woodBase = woodDeck.color.clone();
  const vermBase = woodVerm.color.clone();

  const archPeak = 2.45;
  const endY = 0.62;
  const bridgeW = 1.65;
  const archY = (t: number) => endY + (archPeak - endY) * Math.sin(t * Math.PI);

  // Stone abutments firmly anchored on both islands' shores
  for (const s of [-1, 1]) {
    const ab = new THREE.Mesh(new THREE.BoxGeometry(bridgeW + 0.65, 1.35, 1.35), stoneMat);
    ab.position.set(0, 0.15, s * (spanLen * 0.5 + 0.18));
    ab.castShadow = true;
    ab.receiveShadow = true;
    bridgeGroup.add(ab);
  }

  // Twin curved laminated arch beams beneath deck
  const archPtsL: THREE.Vector3[] = [];
  const archPtsR: THREE.Vector3[] = [];
  const railPtsL: THREE.Vector3[] = [];
  const railPtsR: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const z = lerp(-spanLen * 0.5, spanLen * 0.5, t);
    const y = archY(t);
    archPtsL.push(new THREE.Vector3(-bridgeW * 0.48, y - 0.12, z));
    archPtsR.push(new THREE.Vector3(bridgeW * 0.48, y - 0.12, z));
    railPtsL.push(new THREE.Vector3(-bridgeW * 0.48, y + 0.88, z));
    railPtsR.push(new THREE.Vector3(bridgeW * 0.48, y + 0.88, z));
  }
  for (const pts of [archPtsL, archPtsR]) {
    const archBeam = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.13, 6, false), woodDark);
    archBeam.castShadow = true;
    archBeam.receiveShadow = true;
    bridgeGroup.add(archBeam);
  }
  // Swept vermilion upper handrails
  for (const pts of [railPtsL, railPtsR]) {
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.055, 6, false), woodVerm);
    rail.castShadow = true;
    bridgeGroup.add(rail);
  }

  // Curved timber deck planks + fine vertical balusters + lower curb rail + winter snow strips
  const bridgeSnow = new THREE.Group();
  const plankCount = 28;
  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const z = lerp(-spanLen * 0.5, spanLen * 0.5, t);
    const y = archY(t);
    const dy = (archY(t + 0.02) - archY(t - 0.02)) / (0.04 * spanLen);
    const pitch = -Math.atan(dy);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(bridgeW, 0.085, (spanLen / plankCount) * 0.9), woodDeck);
    plank.position.set(0, y, z);
    plank.rotation.x = pitch;
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridgeGroup.add(plank);

    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        const bal = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.86, 0.045), woodVerm);
        bal.position.set(s * bridgeW * 0.48, y + 0.44, z);
        bridgeGroup.add(bal);
      }
    }
    if (i % 3 === 0) {
      const sn = new THREE.Mesh(new THREE.BoxGeometry(bridgeW * 0.86, 0.05, 0.36), snowMat);
      sn.position.set(0, y + 0.055, z);
      sn.rotation.x = pitch;
      bridgeSnow.add(sn);
    }
  }
  bridgeGroup.add(bridgeSnow);

  // Brass-capped newel posts at ends + mid-arch peak lanterns!
  const bridgeLights: THREE.PointLight[] = [];
  for (const [tz, isLantern] of [
    [0.02, true],
    [0.5, false],
    [0.98, true],
  ] as const) {
    const z = lerp(-spanLen * 0.5, spanLen * 0.5, tz);
    const y = archY(tz);
    for (const s of [-1, 1]) {
      const px = s * bridgeW * 0.48;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.115, 1.18, 0.115), woodVerm);
      post.position.set(px, y + 0.56, z);
      post.castShadow = true;
      bridgeGroup.add(post);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), brassMat);
      cap.position.set(px, y + 1.18, z);
      bridgeGroup.add(cap);

      if (isLantern && s === 1) {
        const lBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.22), lanternGlow);
        lBox.position.set(px, y + 1.38, z);
        bridgeGroup.add(lBox);
        const lRoof = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.14, 4), stoneMat);
        lRoof.position.set(px, y + 1.56, z);
        lRoof.rotation.y = Math.PI / 4;
        bridgeGroup.add(lRoof);
        const pt = new THREE.PointLight("#ffbd6d", 0, 11, 2);
        pt.position.set(px, y + 1.38, z);
        bridgeGroup.add(pt);
        bridgeLights.push(pt);
      }
    }
  }
  group.add(bridgeGroup);
  bridgeGroup.updateMatrixWorld(true);
  const bridgeLanternWorld = bridgeGroup.localToWorld(new THREE.Vector3(bridgeW * 0.48, archPeak + 1.1, 0));

  /* ------------------------------------------------------------------ */
  /*  1b. Natural Local Village Paths Connecting Moon Bridge (NO stairs) */
  /* ------------------------------------------------------------------ */
  const villagePathGroup = new THREE.Group();
  villagePathGroup.name = "village-paths";

  const dirtPathMat = new THREE.MeshStandardMaterial({
    color: "#b89668",
    map: tex.stone,
    bumpMap: tex.stoneBump,
    bumpScale: 0.036,
    roughness: 0.94,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const dirtBaseColor = dirtPathMat.color.clone();
  const dirtSnowColor = new THREE.Color("#dce5ee");
  const flagStoneMat = new THREE.MeshStandardMaterial({
    color: "#c8bfad",
    map: tex.stone,
    bumpMap: tex.stoneBump,
    bumpScale: 0.04,
    roughness: 0.88,
    flatShading: true,
  });
  const flagStoneMossMat = new THREE.MeshStandardMaterial({
    color: "#989d86",
    map: tex.stone,
    bumpMap: tex.stoneBump,
    bumpScale: 0.036,
    roughness: 0.92,
    flatShading: true,
  });
  const flagBaseColor = flagStoneMat.color.clone();
  const pebbleMat = new THREE.MeshStandardMaterial({ color: "#7b786e", roughness: 0.94, flatShading: true });
  void pebbleMat;
  const stakeMat = new THREE.MeshStandardMaterial({ color: "#684e38", map: tex.timber, roughness: 0.88 });

  const pathSurfaceY = (x: number, z: number) => {
    const dEst = Math.hypot((x - ESTATE.x) / ESTATE.rx, (z - ESTATE.z) / ESTATE.rz);
    if (dEst < 1.25) return Math.max(0.18, estateHeight(x - ESTATE.x, z - ESTATE.z));
    return Math.max(0.18, islandHeight(x, z));
  };

  /** Ground-hugging civil-engineered village road: smooth packed earth + flush flat stone pavers + clear shoulder curbs (NO stairs, NO obstacles!). */
  function buildVillagePath(
    pts: [number, number][],
    halfWidth = 0.56,
    samples = 48,
    majorRoad = false
  ) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const sideCount = 3; // left edge, crown center, right edge
    let accumLen = 0;
    let prevPt = curve.getPoint(0);

    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const nx = -tan.z;
      const nz = tan.x;
      const nLen = Math.hypot(nx, nz) || 1;
      const rx = nx / nLen;
      const rz = nz / nLen;
      if (i > 0) accumLen += Math.hypot(p.x - prevPt.x, p.z - prevPt.z);
      prevPt = p;

      const hw = halfWidth * (majorRoad ? 0.98 + 0.04 * Math.sin(accumLen * 0.9) : 1.0);

      for (let s = 0; s < sideCount; s++) {
        const u = s / (sideCount - 1); // 0..1
        const lat = (u - 0.5) * 2 * hw;
        const wx = p.x + rx * lat;
        const wz = p.z + rz * lat;
        // Gently crowned roadbed cleanly above terrain mesh without creating artificial walls
        const crown = s === 1 ? 0.08 : 0.025;
        const wy = pathSurfaceY(wx, wz) + crown;
        verts.push(wx, wy, wz);
        uvs.push(u * 1.2, accumLen * 0.45);
      }
      if (i < samples) {
        const row = i * sideCount;
        const next = (i + 1) * sideCount;
        // Upward (+Y) CCW winding order
        indices.push(row, row + 1, next, row + 1, next + 1, next);
        indices.push(row + 1, row + 2, next + 1, row + 2, next + 2, next + 1);
      }
    }

    const laneGeo = new THREE.BufferGeometry();
    laneGeo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    laneGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    laneGeo.setIndex(indices);
    laneGeo.computeVertexNormals();
    const laneMesh = new THREE.Mesh(laneGeo, dirtPathMat);
    laneMesh.receiveShadow = true;
    villagePathGroup.add(laneMesh);

    // Flush recessed flat stone pavers embedded neatly into the roadbed (never sticking up to block the path!)
    const totalLen = curve.getLength();
    const spacing = majorRoad ? 0.68 : 0.78;
    const stoneCount = Math.floor(totalLen / spacing);
    for (let i = 1; i < stoneCount; i++) {
      const t = clamp(i / stoneCount, 0.06, 0.94);
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const yaw = Math.atan2(tan.x, tan.z);
      const nx = -tan.z;
      const nz = tan.x;
      const nLen = Math.hypot(nx, nz) || 1;
      const lat = rng.range(-halfWidth * 0.14, halfWidth * 0.14);
      const sx = p.x + (nx / nLen) * lat;
      const sz = p.z + (nz / nLen) * lat;
      const sy = pathSurfaceY(sx, sz);
      const hAhead = pathSurfaceY(sx + tan.x * 0.22, sz + tan.z * 0.22);
      const hBack = pathSurfaceY(sx - tan.x * 0.22, sz - tan.z * 0.22);
      const pitch = -Math.atan2(hAhead - hBack, 0.44);

      const radX = majorRoad ? rng.range(0.32, 0.4) : rng.range(0.22, 0.28);
      const radZ = majorRoad ? rng.range(0.22, 0.3) : rng.range(0.18, 0.24);
      // Thin flush paver (height 0.036m, top sits neatly 0.012m above roadbed crown!)
      const stn = new THREE.Mesh(
        new THREE.CylinderGeometry(1, 1.04, 0.036, 8),
        i % 3 === 0 ? flagStoneMossMat : flagStoneMat
      );
      stn.scale.set(radX, 1, radZ);
      stn.position.set(sx, sy + 0.074, sz);
      stn.rotation.order = "YXZ";
      stn.rotation.set(pitch, yaw + rng.range(-0.14, 0.14), 0);
      stn.receiveShadow = true;
      villagePathGroup.add(stn);

      // Subtle low-profile stone shoulder edging along middle of major roads only (never across intersections/ends!)
      if (majorRoad && t > 0.12 && t < 0.88) {
        for (const side of [-1, 1]) {
          const cLat = side * (halfWidth * 0.96);
          const cx = p.x + (nx / nLen) * cLat;
          const cz = p.z + (nz / nLen) * cLat;
          const curb = new THREE.Mesh(
            new THREE.BoxGeometry(0.1, 0.075, 0.34),
            i % 2 === 0 ? flagStoneMossMat : flagStoneMat
          );
          curb.position.set(cx, pathSurfaceY(cx, cz) + 0.035, cz);
          curb.rotation.order = "YXZ";
          curb.rotation.set(pitch, yaw, 0);
          curb.receiveShadow = true;
          villagePathGroup.add(curb);
        }
      }
    }
  }

  // Island 1 MAJOR ROAD: Moon Bridge west abutment -> Monastery / Pavilion front plinth (bridge side ONLY — left path removed!)
  buildVillagePath(VILLAGE_ROADS.i1BridgeToPavilion, 0.62, 56, true);
  // Island 2 MAJOR ROAD: Moon Bridge east abutment -> north of herb garden & tsukubai -> Villa House front door!
  buildVillagePath(VILLAGE_ROADS.i2BridgeToHouse, 0.62, 62, true);
  // Island 2 East Lane: Villa Front Porch -> East Tea Veranda -> Waterfall Overlook bench!
  buildVillagePath(VILLAGE_ROADS.i2HouseToWaterfall, 0.46, 48, false);
  // Island 2 Back-of-House Lane: curves behind east tea wing -> BACK-OF-HOUSE Fishing Dock (31.7, -14.6)!
  buildVillagePath(VILLAGE_ROADS.i2HouseToBackDock, 0.48, 42, false);

  // Broad flush gravel/flagstone welcome apron right at both Moon Bridge stone abutments
  for (const [ax, az] of [
    [10.55, -2.35],
    [17.45, -5.85],
  ]) {
    const ay = pathSurfaceY(ax, az);
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.92, 0.06, 12), flagStoneMat);
    apron.position.set(ax, ay + 0.045, az);
    apron.receiveShadow = true;
    villagePathGroup.add(apron);
  }

  /* ---- Shared realistic timber pier builder ---- */
  function buildTimberDock(
    baseX: number,
    baseZ: number,
    yaw: number,
    length: number,
    opts?: { stool?: boolean; fishTrap?: boolean; lamp?: boolean }
  ) {
    const dk = new THREE.Group();
    dk.position.set(baseX, 0.34, baseZ);
    dk.rotation.y = yaw;
    // Stone-to-wood abutment landing lip flush against shore/stairs
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.18, 0.6), stoneMat);
    lip.position.set(0, -0.02, -0.06);
    lip.castShadow = true;
    lip.receiveShadow = true;
    dk.add(lip);

    const plankStep = 0.33;
    const plankCount = Math.floor(length / plankStep);
    for (let i = 0; i < plankCount; i++) {
      const pl = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.11, 0.295), woodDeck);
      pl.position.set(0, 0, i * plankStep + 0.12);
      pl.rotation.y = rng.range(-0.012, 0.012);
      pl.castShadow = true;
      pl.receiveShadow = true;
      dk.add(pl);
    }
    for (const x of [-0.66, 0.66]) {
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, length), woodDark);
      stringer.position.set(x, -0.12, length * 0.5);
      stringer.castShadow = true;
      dk.add(stringer);
      const pileStops = [0.22, length * 0.45, length * 0.88];
      for (let pi = 0; pi < pileStops.length; pi++) {
        const pz = pileStops[pi];
        const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 1.8, 8), woodDark);
        pile.position.set(x, -0.76, pz);
        pile.castShadow = true;
        dk.add(pile);
        if (pi === pileStops.length - 1) {
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.095, 0.34, 8), stakeMat);
          cap.position.set(x, 0.18, pz);
          dk.add(cap);
          const coil = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.02, 6, 12), stakeMat);
          coil.rotation.x = Math.PI / 2;
          coil.position.set(x, 0.16, pz);
          dk.add(coil);
        }
      }
    }
    if (opts?.stool) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.32, 8), woodDark);
      st.position.set(0.32, 0.21, length - 0.85);
      st.castShadow = true;
      dk.add(st);
    }
    if (opts?.fishTrap) {
      const trap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.34, 8), stakeMat);
      trap.position.set(-0.44, 0.22, length - 1.15);
      trap.castShadow = true;
      dk.add(trap);
    }
    if (opts?.lamp) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.88, 6), woodDark);
      post.position.set(0.62, 0.44, length - 0.28);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18), lanternGlow);
      glow.position.set(0.62, 0.9, length - 0.28);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.14, 4), stoneMat);
      roof.position.set(0.62, 1.07, length - 0.28);
      roof.rotation.y = Math.PI / 4;
      const pt = new THREE.PointLight("#ffbd6d", 0, 9.5, 2);
      pt.position.set(0.62, 0.9, length - 0.28);
      bridgeLights.push(pt);
      dk.add(post, glow, roof, pt);
    }
    return dk;
  }

  /* ---- Island 1 Boat Dock connecting directly to stone stair bottom (6.3, 4.9) ---- */
  const i1StairYaw = Math.atan2(6.3 - 2.1, 4.9 - 0.82);
  const i1BoatDock = buildTimberDock(6.3, 4.9, i1StairYaw, 4.2, { lamp: true, fishTrap: true });
  i1BoatDock.name = "island1-boat-dock";
  villagePathGroup.add(i1BoatDock);

  /* ---- Island 2 2nd Fishing & Relaxation Dock — BACK (north shore) shoreline world (31.7, -16.7), flush with path! ---- */
  const i2Dock2 = buildTimberDock(31.7, -16.7, Math.PI, 4.2, { stool: true, fishTrap: true, lamp: true });
  i2Dock2.name = "estate-fishing-dock-2";
  // Smooth stone transition pad connecting the end of the village path directly onto the dock abutment lip!
  const d2Apron = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.24, 1.05), flagStoneMat);
  d2Apron.position.set(31.7, Math.max(0.32, pathSurfaceY(31.7, -16.4)) - 0.04, -16.4);
  d2Apron.receiveShadow = true;
  villagePathGroup.add(i2Dock2, d2Apron);

  // B) Mossy stone way-shrine (hokora) & incense bowl tucked cleanly OFF the road shoulder (4.95, 2.0)
  const shrine = new THREE.Group();
  shrine.position.set(4.95, pathSurfaceY(4.95, 2.0) - 0.02, 2.0);
  shrine.rotation.y = -0.35;
  const shBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.52), flagStoneMossMat);
  shBase.position.y = 0.11;
  shBase.castShadow = true;
  const shBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.36), flagStoneMat);
  shBody.position.y = 0.46;
  shBody.castShadow = true;
  const shRoof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.24, 4), stoneMat);
  shRoof.rotation.y = Math.PI / 4;
  shRoof.position.y = 0.82;
  shRoof.castShadow = true;
  const shGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.04), lanternGlow);
  shGlow.position.set(0, 0.45, 0.18);
  const incBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.08, 8), woodDark);
  incBowl.position.set(0, 0.26, 0.28);
  shrine.add(shBase, shBody, shRoof, shGlow, incBowl);
  villagePathGroup.add(shrine);

  // C) Wooden resting bench at the Scholar Rock Overlook (-6.95, 0.72) right beside end of west lane
  const bench = new THREE.Group();
  bench.position.set(-6.95, pathSurfaceY(-6.95, 0.72), 0.72);
  bench.rotation.y = 0.55;
  const bSeat = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 0.42), woodDeck);
  bSeat.position.y = 0.42;
  bSeat.castShadow = true;
  bSeat.receiveShadow = true;
  bench.add(bSeat);
  for (const s of [-0.52, 0.52]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.36), woodDark);
    leg.position.set(s, 0.21, 0);
    leg.castShadow = true;
    bench.add(leg);
  }
  villagePathGroup.add(bench);

  // D) Woven flower basket & ceramic watering jar tucked cleanly beside Pavilion plinth, well off the road (-1.55, -0.4)
  const pavProps = new THREE.Group();
  pavProps.position.set(-1.55, pathSurfaceY(-1.55, -0.4), -0.4);
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.24, 9), stakeMat);
  basket.position.y = 0.12;
  basket.castShadow = true;
  const flowerPuff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), new THREE.MeshStandardMaterial({ color: "#e5a6b8", roughness: 0.85 }));
  flowerPuff.position.y = 0.26;
  const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.3, 10), new THREE.MeshStandardMaterial({ color: "#5d6e78", roughness: 0.48 }));
  jar.position.set(0.32, 0.15, 0.12);
  jar.castShadow = true;
  pavProps.add(basket, flowerPuff, jar);
  villagePathGroup.add(pavProps);

  // E) Small timber viewing bench cleanly past the end of the Waterfall Overlook trail (41.1, -11.35)
  const wfBench = new THREE.Group();
  // Bench sits on the bank beside the path, not in the walking line.
  wfBench.position.set(40.35, pathSurfaceY(40.35, -10.95), -10.95);
  wfBench.rotation.y = 1.25;
  const wfSeat = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 0.38), woodDeck);
  wfSeat.position.y = 0.42;
  wfSeat.castShadow = true;
  for (const s of [-0.46, 0.46]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 0.32), woodDark);
    leg.position.set(s, 0.21, 0);
    wfBench.add(leg);
  }
  wfBench.add(wfSeat);
  villagePathGroup.add(wfBench);

  group.add(villagePathGroup);

  /* ------------------------------------------------------------------ */
  /*  2. Island Keeper / Ferryman & Working Sampan + Habitat Props       */
  /* ------------------------------------------------------------------ */
  const keeper = createKeeper();
  group.add(keeper.group);

  /* ------------------------------------------------------------------ */
  /*  3. Serene Character on Tea Veranda (I2) — Pavilion stays open      */
  /* ------------------------------------------------------------------ */
  const teaDrinker = buildFigure("#4b5f52", undefined, true);
  // Placed inside world coords matching estate house wing cushion at (-0.14, 0.46, 0.44)
  const houseYaw = -0.1;
  const wingLocal = new THREE.Vector3(3.85 - 0.14, 0.46, 0.18 + 0.44);
  wingLocal.applyAxisAngle(UP, houseYaw);
  teaDrinker.group.position.set(
    ESTATE.x + wingLocal.x,
    ESTATE.houseY + wingLocal.y,
    ESTATE.z + ESTATE.houseZ + wingLocal.z
  );
  teaDrinker.group.rotation.y = Math.PI * 0.45 + houseYaw;
  teaDrinker.group.scale.setScalar(0.92);
  group.add(teaDrinker.group);
  // Collect materials so the drinker can fade in and out smoothly.
  const teaMats: THREE.Material[] = [];
  teaDrinker.group.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (mat && !teaMats.includes(mat)) {
      mat.transparent = true;
      teaMats.push(mat);
    }
  });
  let teaVis = 1;

  /* ------------------------------------------------------------------ */
  /*  4. Pair of White Swans gliding in the front cove channel           */
  /* ------------------------------------------------------------------ */
  // Real mute-swan proportions: the mesh is ~0.74 m body length, so 1.7 gives a
  // ~1.26 m body (head ~1.1 m above the waterline); swan B is the smaller adult.
  const SWAN_SCALE = 1.7;
  const swanA = buildSwan();
  const swanB = buildSwan();
  swanA.group.scale.setScalar(SWAN_SCALE);
  swanB.group.scale.setScalar(SWAN_SCALE * 0.88);
  group.add(swanA.group, swanB.group);
  for (const sw of [swanA, swanB]) {
    sw.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.userData.pick = "swan";
    });
  }
  let spookT = 0;
  let swanPhase = 0;
  const disturb = { x: 0, z: 0, t: 99, s: 0 };
  // Swan petting: gentle touch state + habituation, rapid clicks cause a spook.
  const swanPet = { idx: -1, x: 0, z: 0, t: 99 };
  let swanPetStreak = 0;
  let swanPetStreakT = -10;
  let swanCalm = 0;
  let lifeT = 0;
  // Smoothed paddle-away displacement per swan (spring-damped) so a pointer
  // swish nudges them off gracefully instead of snapping each event.
  const swanFlee = [
    { x: 0, z: 0, vx: 0, vz: 0 },
    { x: 0, z: 0, vx: 0, vz: 0 },
  ];

  /* ------------------------------------------------------------------ */
  /*  5. Floating Paper Water Lanterns (toro nagashi) at dusk/night      */
  /* ------------------------------------------------------------------ */
  const wLanternCount = 12;
  const wLanterns: { g: THREE.Group; ph: number; bx: number; bz: number; driftR: number; sp: number }[] = [];
  const _lanternBuoy: FloatSlopeSample = { heave: 0, slopeX: 0, slopeZ: 0 };
  const wlBaseMat = new THREE.MeshStandardMaterial({ color: "#5e3e28", roughness: 0.8 });
  const wlPaperMat = new THREE.MeshStandardMaterial({
    color: "#ffecd0",
    emissive: new THREE.Color("#ffa648"),
    emissiveIntensity: 0.4,
    roughness: 0.55,
  });
  for (let i = 0; i < wLanternCount; i++) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.28), wlBaseMat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18), wlPaperMat);
    body.position.y = 0.13;
    g.add(base, body);
    const bx = rng.range(9.5, 22.0);
    const bz = rng.range(2.2, 13.8);
    wLanterns.push({ g, ph: rng.range(0, TAU), bx, bz, driftR: rng.range(0.6, 1.8), sp: rng.range(0.18, 0.34) });
    group.add(g);
  }

  /* ------------------------------------------------------------------ */
  /*  6. Shoreline Reeds & Cattails swaying around BOTH islands          */
  /* ------------------------------------------------------------------ */
  const reedTime = { value: 0 };
  const reedWind = { value: 1 };
  const reedWindX = { value: 1 };
  const reedWindZ = { value: 0 };
  const reedCount = Math.round(240 * detail);
  const reedGeo = new THREE.PlaneGeometry(0.08, 1.0, 1, 5);
  reedGeo.translate(0, 0.5, 0);
  const reedMat = new THREE.MeshLambertMaterial({ color: "#688242", side: THREE.DoubleSide });
  reedMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = reedTime;
    shader.uniforms.uWind = reedWind;
    shader.uniforms.uWindX = reedWindX;
    shader.uniforms.uWindZ = reedWindZ;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind; uniform float uWindX; uniform float uWindZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 rOrig = instanceMatrix[3].xyz;
          float rPh = dot(rOrig.xz, vec2(0.45, 0.31)) - dot(rOrig.xz, vec2(uWindX, uWindZ)) * 0.15;
          float hgt = position.y * position.y;
          float rSw = sin(uTime * 1.45 + rPh) * 0.65 + sin(uTime * 2.5 + rPh * 1.8) * 0.35;
          float rSw2 = cos(uTime * 1.15 + rPh);
          transformed.x += (rSw * uWindX + rSw2 * uWindZ * 0.6) * uWind * 0.22 * hgt;
          transformed.z += (rSw * uWindZ - rSw2 * uWindX * 0.6) * uWind * 0.22 * hgt;
        #endif`
      );
  };
  reedMat.customProgramCacheKey = () => "shore-reeds-v2";
  const reedMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  const cattailGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.24, 6);
  const cattailMat = new THREE.MeshStandardMaterial({ color: "#4d3221", roughness: 0.92 });
  // Cattail heads ride the same wind sway as the reed stems under them.
  cattailMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = reedTime;
    shader.uniforms.uWind = reedWind;
    shader.uniforms.uWindX = reedWindX;
    shader.uniforms.uWindZ = reedWindZ;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind; uniform float uWindX; uniform float uWindZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 rOrig = instanceMatrix[3].xyz;
          float rPh = dot(rOrig.xz, vec2(0.45, 0.31)) - dot(rOrig.xz, vec2(uWindX, uWindZ)) * 0.15;
          float stemH = instanceMatrix[3].y + 0.18;
          float hgt = stemH * stemH;
          float rSw = sin(uTime * 1.45 + rPh) * 0.65 + sin(uTime * 2.5 + rPh * 1.8) * 0.35;
          float rSw2 = cos(uTime * 1.15 + rPh);
          transformed.x += (rSw * uWindX + rSw2 * uWindZ * 0.6) * uWind * 0.22 * hgt;
          transformed.z += (rSw * uWindZ - rSw2 * uWindX * 0.6) * uWind * 0.22 * hgt;
        #endif`
      );
  };
  cattailMat.customProgramCacheKey = () => "shore-cattails-v2";
  const cattailMesh = new THREE.InstancedMesh(cattailGeo, cattailMat, Math.round(reedCount * 0.35));

  const dummy = new THREE.Object3D();
  let rPlaced = 0;
  let cPlaced = 0;
  // Cluster reeds in natural tufts around Island 1 & Island 2 shallows
  const tufts = [
    { cx: -9.8, cz: 5.5, r: 1.6, n: 24 },
    { cx: -12.6, cz: 1.2, r: 1.4, n: 20 },
    { cx: 9.8, cz: 3.4, r: 1.5, n: 22 },
    { cx: -5.2, cz: -7.8, r: 1.4, n: 18 },
    // Island 2 clusters
    { cx: ESTATE.x - 13.8, cz: ESTATE.z + 4.4, r: 1.8, n: 26 },
    { cx: ESTATE.x + 12.2, cz: ESTATE.z + 3.8, r: 1.6, n: 22 },
    { cx: ESTATE.x + 3.6, cz: ESTATE.z + 8.9, r: 1.5, n: 22 },
    { cx: ESTATE.x - 1.5, cz: ESTATE.z + 9.2, r: 1.4, n: 20 },
    { cx: ESTATE.x + 8.8, cz: ESTATE.z - 6.8, r: 1.5, n: 18 },
  ];
  for (const tf of tufts) {
    for (let k = 0; k < Math.round(tf.n * detail) && rPlaced < reedCount; k++) {
      const a = rng.range(0, TAU);
      const rr = Math.sqrt(rng.next()) * tf.r;
      const x = tf.cx + Math.cos(a) * rr;
      const z = tf.cz + Math.sin(a) * rr;
      const h = rng.range(0.75, 1.55);
      dummy.position.set(x, -0.05, z);
      dummy.rotation.set(rng.range(-0.1, 0.1), rng.range(0, TAU), rng.range(-0.1, 0.1));
      dummy.scale.set(1.0, h, 1.0);
      dummy.updateMatrix();
      reedMesh.setMatrixAt(rPlaced, dummy.matrix);
      rPlaced++;

      if (k % 3 === 0 && cPlaced < cattailMesh.count) {
        dummy.position.set(x, h - 0.18, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        cattailMesh.setMatrixAt(cPlaced, dummy.matrix);
        cPlaced++;
      }
    }
  }
  reedMesh.count = rPlaced;
  cattailMesh.count = cPlaced;
  reedMesh.instanceMatrix.needsUpdate = true;
  cattailMesh.instanceMatrix.needsUpdate = true;
  group.add(reedMesh, cattailMesh);

  /* ------------------------------------------------------------------ */
  /*  7. Butterflies (spring/summer) & Dragonflies (summer/dusk)         */
  /* ------------------------------------------------------------------ */
  const bfCount = 16;
  // Rescaled insects with real bodies (were bodiless 0.22 m / 0.44 m planes).
  // Butterflies: ~0.12 m wingspan, slim body + two antennae.
  // Dragonflies: ~0.16 m span across FOUR wings, abdomen + thorax + head/eyes.
  const bfCols = ["#ffe26a", "#fff2f6", "#a8dcff", "#ffb074", "#d9b4ff"].map((h) => new THREE.Color(h));
  const bfWingGeo = new THREE.PlaneGeometry(0.06, 0.05);
  bfWingGeo.translate(-0.03, 0, 0);
  const dfWingForeGeo = new THREE.PlaneGeometry(0.08, 0.015);
  dfWingForeGeo.translate(-0.04, 0, 0);
  const dfWingHindGeo = new THREE.PlaneGeometry(0.072, 0.019);
  dfWingHindGeo.translate(-0.036, 0, 0);
  const bugBodyMat = new THREE.MeshStandardMaterial({ color: "#2b221c", roughness: 0.85 });
  const dfBodyMat = new THREE.MeshStandardMaterial({ color: "#1f5f5a", roughness: 0.5 });
  const bugEyeMat = new THREE.MeshStandardMaterial({ color: "#0e1517", roughness: 0.4 });
  const antGeo = new THREE.CylinderGeometry(0.0014, 0.0014, 0.036, 4);
  const bfBodyGeo = new THREE.SphereGeometry(1, 7, 5);
  const dfAbdoGeo = new THREE.SphereGeometry(1, 8, 6);
  const dfThoraxGeo = new THREE.SphereGeometry(0.013, 7, 6);
  const dfHeadGeo = new THREE.SphereGeometry(0.011, 7, 6);
  const dfEyeGeo = new THREE.SphereGeometry(0.007, 6, 5);
  interface Flyer {
    root: THREE.Group;
    /** Left wings first, then right wings (2 for a butterfly, 4 for a dragonfly). */
    wings: THREE.Mesh[];
    cx: number;
    cy: number;
    cz: number;
    r: number;
    sp: number;
    ph: number;
    isDragonfly: boolean;
    // Smoothed scatter displacement + velocity (spring-damped).
    sx: number;
    sz: number;
    svx: number;
    svz: number;
  }
  const flyers: Flyer[] = [];
  for (let i = 0; i < bfCount; i++) {
    const isDragonfly = i >= 10;
    const onEstate = i % 2 === 1;
    const root = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: isDragonfly ? "#56d4c4" : bfCols[i % bfCols.length],
      side: THREE.DoubleSide,
    });
    const wings: THREE.Mesh[] = [];
    if (isDragonfly) {
      // Four wings: fore + hind on each side, slightly staggered along the body.
      for (const s of [-1, 1]) {
        for (const [geo, zOff] of [
          [dfWingForeGeo, 0.014],
          [dfWingHindGeo, -0.022],
        ] as const) {
          const wg = s < 0 ? geo : geo.clone().scale(-1, 1, 1);
          const w = new THREE.Mesh(wg, mat);
          w.position.set(0, 0.004, zOff);
          root.add(w);
          wings.push(w);
        }
      }
      // Slender abdomen, thorax, head and two large compound eyes.
      const abdo = new THREE.Mesh(dfAbdoGeo, dfBodyMat);
      abdo.scale.set(0.0075, 0.0075, 0.052);
      abdo.position.set(0, 0, -0.022);
      const thorax = new THREE.Mesh(dfThoraxGeo, dfBodyMat);
      thorax.position.set(0, 0.002, 0.02);
      const head = new THREE.Mesh(dfHeadGeo, dfBodyMat);
      head.position.set(0, 0.003, 0.036);
      root.add(abdo, thorax, head);
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(dfEyeGeo, bugEyeMat);
        eye.position.set(s * 0.008, 0.007, 0.04);
        root.add(eye);
      }
    } else {
      for (const s of [-1, 1]) {
        const wg = s < 0 ? bfWingGeo : bfWingGeo.clone().scale(-1, 1, 1);
        const w = new THREE.Mesh(wg, mat);
        w.position.set(0, 0.006, 0);
        root.add(w);
        wings.push(w);
      }
      // Slim body + two forward-up antennae.
      const body = new THREE.Mesh(bfBodyGeo, bugBodyMat);
      body.scale.set(0.007, 0.007, 0.026);
      body.position.set(0, 0, -0.004);
      root.add(body);
      for (const s of [-1, 1]) {
        const ant = new THREE.Mesh(antGeo, bugBodyMat);
        ant.position.set(s * 0.006, 0.018, 0.036);
        ant.rotation.x = 1.05;
        ant.rotation.z = -s * 0.35;
        root.add(ant);
      }
    }
    group.add(root);

    const cx = isDragonfly
      ? onEstate
        ? ESTATE.x - 10 + rng.range(-4, 6)
        : rng.range(6, 16)
      : onEstate
        ? ESTATE.x + rng.range(-9, 8)
        : rng.range(-8, 7);
    const cz = isDragonfly
      ? onEstate
        ? ESTATE.z + rng.range(5, 11)
        : rng.range(1, 9)
      : onEstate
        ? ESTATE.z + rng.range(-5, 5)
        : rng.range(-5, 5);
    flyers.push({
      root,
      wings,
      cx,
      cy: isDragonfly ? rng.range(0.55, 1.35) : rng.range(1.6, 3.8),
      cz,
      r: rng.range(1.6, 3.6),
      sp: isDragonfly ? rng.range(1.1, 1.8) : rng.range(0.45, 0.85),
      ph: rng.range(0, TAU),
      isDragonfly,
      sx: 0,
      sz: 0,
      svx: 0,
      svz: 0,
    });
  }

  
  // Subtle ambient warm glow sprites around water lanterns so they shimmer at dusk
  const glowTex = softCircleTexture();
  const wGlowMats: THREE.SpriteMaterial[] = [];
  for (let i = 0; i < wLanternCount; i++) {
    const sm = new THREE.SpriteMaterial({
      map: glowTex,
      color: "#ffba64",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sp = new THREE.Sprite(sm);
    sp.position.y = 0.16;
    sp.scale.setScalar(0.95);
    wLanterns[i].g.add(sp);
    wGlowMats.push(sm);
  }

  const wakeStates: [THREE.Vector4, THREE.Vector4, THREE.Vector4] = [
    new THREE.Vector4(0, 0, 0, 1),
    new THREE.Vector4(0, 0, 0, 1),
    new THREE.Vector4(0, 0, 0, 1),
  ];

  // Unused helper reference kept clean
  void islandEdgeLocal;

  const reedSpring = new THREE.Color("#7c9c4a");
  const reedSummer = new THREE.Color("#5a7e3a");
  const reedAutumn = new THREE.Color("#b4984c");
  const reedWinter = new THREE.Color("#8f8a74");
  const defaultCamPos = new THREE.Vector3(15, 20, 60);
  function update(
    time: number,
    dt: number,
    seasonW: number[],
    lantern: number,
    wind: number,
    rain: number,
    wetness: number,
    daylight: number,
    cameraPos: THREE.Vector3,
    skiffState?: THREE.Vector4,
    koiStates?: THREE.Vector4[],
    reducedMotion?: boolean
  ) {
    reedTime.value = time;
    reedWind.value = wind;
    const reedWd = windDirection(time);
    reedWindX.value = reedWd.x;
    reedWindZ.value = reedWd.z;

    const lBoost = keeper.getLanternBoost();
    const flicker = 0.94 + Math.sin(time * 6.1) * 0.035 + Math.sin(time * 12.7) * 0.025;
    const lit = clamp(lantern + lBoost.bridge * 0.85, 0, 1.5) * flicker;
    lanternGlow.emissiveIntensity = 0.2 + lit * 2.5;
    wlPaperMat.emissiveIntensity = 0.15 + clamp(lantern, 0, 1.3) * flicker * 2.6;
    for (const pt of bridgeLights) pt.intensity = lit * 4.8;

    const winter = seasonW[3];
    bridgeSnow.visible = winter > 0.08;
    reedMat.color.setRGB(
      reedSpring.r * seasonW[0] + reedSummer.r * seasonW[1] + reedAutumn.r * seasonW[2] + reedWinter.r * seasonW[3],
      reedSpring.g * seasonW[0] + reedSummer.g * seasonW[1] + reedAutumn.g * seasonW[2] + reedWinter.g * seasonW[3],
      reedSpring.b * seasonW[0] + reedSummer.b * seasonW[1] + reedAutumn.b * seasonW[2] + reedWinter.b * seasonW[3]
    );

    // Wetness & gentle winter frost response on bridge timber & local village paths
    const wet = clamp(wetness, 0, 1);
    woodDeck.color.copy(woodBase).multiplyScalar(1 - wet * 0.22);
    woodDeck.roughness = 0.82 - wet * 0.34;
    woodVerm.color.copy(vermBase).multiplyScalar(1 - wet * 0.18);
    woodVerm.roughness = 0.62 - wet * 0.26;
    dirtPathMat.color.copy(dirtBaseColor).multiplyScalar(1 - wet * 0.28).lerp(dirtSnowColor, winter * 0.65);
    dirtPathMat.roughness = 0.96 - wet * 0.3;
    flagStoneMat.color.copy(flagBaseColor).multiplyScalar(1 - wet * 0.24).lerp(dirtSnowColor, winter * 0.45);
    flagStoneMat.roughness = 0.92 - wet * 0.32;

    // 1. Living Island Keeper / Ferryman + Working Sampan
    keeper.update({
      time,
      dt,
      seasonW,
      lantern,
      wind,
      rain,
      wetness,
      daylight,
      cameraPos,
      skiffState,
      swanStates: wakeStates,
      koiStates,
      attractFish: opts?.attractFish,
      reducedMotion,
      onWaterRipple: opts?.onWaterRipple,
    });
    wakeStates[0].copy(keeper.sampanWakeState);

    // 2. Tea Drinker: fades in/out, sips from a real cup, nods when Keeper joins.
    lifeT += dt;
    spookT = Math.max(0, spookT - dt);
    disturb.t += dt;
    swanPet.t += dt;
    const teaJoin = keeper.isKeeperAtTea();
    const teaAway = (rain > 0.55 || lantern > 0.92) && !teaJoin;
    teaVis += ((teaAway ? 0 : 1) - teaVis) * (1 - Math.exp(-dt * 3.2));
    teaDrinker.group.visible = teaVis > 0.02;
    for (const m of teaMats) m.opacity = teaVis;
    teaDrinker.headPivot.rotation.y = Math.sin(time * 0.34 + 1.2) * (teaJoin ? 0.12 : 0.22);
    teaDrinker.headPivot.rotation.x = teaJoin ? Math.sin(time * 1.4) * 0.08 + 0.06 : 0;
    if (teaDrinker.armR) {
      const sip = Math.pow(Math.max(0, Math.sin(time * 0.42)), 2.2);
      teaDrinker.armR.rotation.x = -0.12 - sip * 0.95;
      teaDrinker.headPivot.rotation.x += sip * 0.12;
    }

    // 3. Pair of White Swans — roam, avoid the boat, doze with tucked necks at dusk,
    //    and spook into a quick paddle and wing flap when clicked!
    const bxS = wakeStates[0].x;
    const bzS = wakeStates[0].y;
    const spook = clamp(spookT / 1.6, 0, 1);
    // Unified night proxy: daylight (not the lantern level) drives resting/tucking.
    const calmRest =
      clamp(smoothstep(0.3, 0.85, 1 - daylight) + smoothstep(0.25, 0.6, rain), 0, 1) * (1 - spook * 0.85);
    swanPhase += dt * (0.095 - calmRest * 0.065 + spook * 0.16);
    const sleepTuck = smoothstep(0.75, 0.15, daylight) * (1 - spook);
    for (let i = 0; i < 2; i++) {
      const th = swanPhase - i * 0.62;
      let cx = lerp(14.5 + Math.cos(th) * 4.4 + Math.sin(th * 2.1) * 1.4, 10.6 + i * 1.05, calmRest);
      let cz = lerp(11.6 + Math.sin(th) * 3.1 + Math.cos(th * 1.7) * 0.9, 6.2 + i * 0.72, calmRest);
      // Avoid passing sampan gracefully!
      const dxB = cx - bxS;
      const dzB = cz - bzS;
      const dB = Math.hypot(dxB, dzB);
      if (dB < 4.5 && dB > 0.05) {
        const push = (1 - dB / 4.5) * 2.4;
        cx += (dxB / dB) * push;
        cz += (dzB / dB) * push;
      }
      // Fast pointer swish nearby paddles the swan away from the hand —
      // spring-damped displacement so it glides off smoothly.
      let pushTX = 0;
      let pushTZ = 0;
      if (disturb.t < 1.6) {
        const dxP = cx - disturb.x;
        const dzP = cz - disturb.z;
        const dP = Math.hypot(dxP, dzP);
        if (dP < 6 && dP > 0.05) {
          const pushP = (1 - disturb.t / 1.6) * disturb.s * (1 - dP / 6) * 2.0;
          pushTX = (dxP / dP) * pushP;
          pushTZ = (dzP / dP) * pushP;
        }
      }
      const sf = swanFlee[i];
      sf.vx += ((pushTX - sf.x) * 16 - sf.vx * 6.4) * dt;
      sf.vz += ((pushTZ - sf.z) * 16 - sf.vz * 6.4) * dt;
      sf.x += sf.vx * dt;
      sf.z += sf.vz * dt;
      cx += sf.x;
      cz += sf.z;
      const dx = -Math.sin(th) * 4.4;
      const dz = Math.cos(th) * 3.1;
      const h = Math.atan2(
        dx + (dB < 4.5 ? dxB : 0) + sf.x * 2.4 + sf.vx * 0.5,
        dz + (dB < 4.5 ? dzB : 0) + sf.z * 2.4 + sf.vz * 0.5
      );
      const sw = i === 0 ? swanA : swanB;
      sw.group.position.set(cx, 0.02 + waveHeightAt(cx, cz) * 0.9 + spook * 0.025, cz);
      sw.group.rotation.y = h;
      // Petting response: the touched swan turns its neck toward the player's
      // hand and dips its head a little. Habituation (swanCalm) makes repeated
      // gentle pets calmer, smaller responses.
      let petEnv = 0;
      if (swanPet.t < 3.2 && swanPet.idx === i) {
        petEnv = smoothstep(0, 0.35, swanPet.t) * (1 - smoothstep(2.3, 3.2, swanPet.t)) * (1 - spook);
      }
      const petAmp = petEnv * (1 / (1 + swanCalm * 0.32));
      let petYaw = 0;
      if (petAmp > 0.001) {
        let ang = Math.atan2(swanPet.x - cx, swanPet.z - cz) - h;
        while (ang > Math.PI) ang -= TAU;
        while (ang < -Math.PI) ang += TAU;
        petYaw = clamp(ang, -0.9, 0.9) * petAmp;
      }
      const tuck = sleepTuck * (1 - petAmp);
      // Periodic graceful foraging head-dip underwater (paused while spooked or dozing).
      const dipCyc = (time * 0.12 + i * 0.45) % 1.0;
      const forageDip =
        dipCyc > 0.8 && dipCyc < 0.95 && calmRest < 0.5
          ? Math.sin(((dipCyc - 0.8) / 0.15) * Math.PI) * (1 - spook) * (1 - petAmp)
          : 0;
      sw.neckPivot.rotation.x =
        Math.sin(time * 0.72 + i * 2.0) * 0.1 * (1 - tuck) + forageDip * 0.85 + tuck * 1.25 - spook * 0.18 + petAmp * 0.2;
      sw.neckPivot.rotation.y = Math.sin(time * 0.45 + i * 1.4) * 0.18 * (1 - tuck * 0.8) + petYaw;
      // Folded wings ruffle and lift a little during a spook.
      const flap = spook * Math.abs(Math.sin(time * 15 + i * 1.7));
      sw.wings[0].rotation.z = 0.18 * (1 + flap * 2.2);
      sw.wings[1].rotation.z = -0.18 * (1 + flap * 2.2);
      wakeStates[i + 1].set(cx, cz, Math.sin(h), Math.cos(h));
    }

    // 4. Floating Water Lanterns pushed gently aside by the passing sampan's bow/wake!
    const showWL = smoothstep(0.08, 0.65, lantern);
    for (let i = 0; i < wLanternCount; i++) {
      const w = wLanterns[i];
      w.g.visible = showWL > 0.02;
      if (!w.g.visible) continue;
      let wx = w.bx + Math.sin(time * w.sp + w.ph) * w.driftR;
      let wz = w.bz + Math.cos(time * w.sp * 0.8 + w.ph) * w.driftR * 0.7;
      const lxB = wx - bxS;
      const lzB = wz - bzS;
      const dl = Math.hypot(lxB, lzB);
      if (dl < 3.4 && dl > 0.05) {
        const push = (1 - dl / 3.4) * 1.15;
        wx += (lxB / dl) * push;
        wz += (lzB / dl) * push;
      }
      // Paper lanterns ride the shared wave field (heave + slope tilt).
      sampleFloatSlope(wx, wz, 0.22, _lanternBuoy);
      w.g.position.set(wx, 0.02 + _lanternBuoy.heave * 1.1, wz);
      w.g.rotation.set(
        -Math.atan(_lanternBuoy.slopeZ) * 0.9,
        w.ph + Math.sin(time * 0.4 + w.ph) * 0.4,
        Math.atan(_lanternBuoy.slopeX) * 0.9
      );
      wGlowMats[i].opacity = showWL * (0.42 + Math.sin(time * 3.8 + w.ph) * 0.08);
    }

    // 5. Butterflies (erratic flutter + brief rests) & Dragonflies (authentic hover-dart-hover!), sheltered in rain/gale!
    const calmBugWeather = clamp(1 - rain * 2.8, 0, 1) * clamp(1 - Math.max(0, wind - 1.35) * 1.6, 0, 1);
    const bfVis = clamp((seasonW[0] + seasonW[1] * 1.1 + seasonW[2] * 0.35) * daylight * calmBugWeather, 0, 1);
    for (const f of flyers) {
      f.root.visible = bfVis > 0.14 && (f.isDragonfly ? seasonW[1] + seasonW[0] * 0.4 > 0.25 : true);
      if (!f.root.visible) continue;
      // Brush scatter: flyers drift away from a fast swish near them —
      // spring-damped so they glide off instead of jumping on each event.
      let pushTX = 0;
      let pushTZ = 0;
      if (disturb.t < 1.6) {
        const dxP = f.cx - disturb.x;
        const dzP = f.cz - disturb.z;
        const dP = Math.hypot(dxP, dzP);
        if (dP < 5 && dP > 0.05) {
          const k = (1 - disturb.t / 1.6) * disturb.s * (1 - dP / 5) * 1.7;
          pushTX = (dxP / dP) * k;
          pushTZ = (dzP / dP) * k;
        }
      }
      f.svx += ((pushTX - f.sx) * 24 - f.svx * 8) * dt;
      f.svz += ((pushTZ - f.sz) * 24 - f.svz * 8) * dt;
      f.sx += f.svx * dt;
      f.sz += f.svz * dt;
      const pushX = f.sx;
      const pushZ = f.sz;
      if (f.isDragonfly) {
        // Authentic dragonfly flight: freeze hovering, then dart sharply to a new spot!
        const cyc = (time * 0.42 + f.ph) % 1.0;
        const stepIdx = Math.floor(time * 0.42 + f.ph);
        const p0x = f.cx + Math.sin(stepIdx * 2.1 + f.ph) * f.r;
        const p0z = f.cz + Math.cos(stepIdx * 1.7 + f.ph) * f.r * 0.85;
        const p1x = f.cx + Math.sin((stepIdx + 1) * 2.1 + f.ph) * f.r;
        const p1z = f.cz + Math.cos((stepIdx + 1) * 1.7 + f.ph) * f.r * 0.85;
        const dart = smoothstep(0.0, 0.22, cyc);
        f.root.position.set(lerp(p0x, p1x, dart) + pushX, f.cy + Math.sin(time * 2.6 + f.ph) * 0.08, lerp(p0z, p1z, dart) + pushZ);
        f.root.rotation.y = Math.atan2(p1x - p0x, p1z - p0z);
        // Four wings: left pair [fore, hind] then right pair; hind wings lag a touch.
        for (let w = 0; w < f.wings.length; w++) {
          const sgn = w < 2 ? 1 : -1;
          const lag = w % 2 === 1 ? 0.55 : 0;
          f.wings[w].rotation.z = sgn * Math.sin(time * 48 + f.ph + lag) * 0.32;
        }
      } else {
        // Butterfly erratic figure-8 flutter with a smooth resting descent and wing-fan pause.
        const restCyc = (time * 0.18 + f.ph) % 1.0;
        const restBlend = smoothstep(0.82, 0.86, restCyc) * (1 - smoothstep(0.94, 0.98, restCyc));
        const t = time * f.sp + f.ph;
        const moveScale = 1 - restBlend * 0.94;
        const fx = f.cx + Math.sin(t) * f.r * moveScale + Math.sin(t * 2.7) * 0.45 * moveScale;
        const fz = f.cz + Math.sin(t * 1.7) * f.r * 0.72 * moveScale;
        const fy = f.cy + lerp(Math.sin(t * 2.3 + f.ph) * 0.42, -0.35, restBlend);
        f.root.position.set(fx + pushX, fy, fz + pushZ);
        if (restBlend < 0.5) f.root.rotation.y = Math.atan2(Math.cos(t) * f.r, Math.cos(t * 1.7) * f.r * 0.72);
        const flap = lerp(Math.sin(time * 24 + f.ph) * 0.98, 0.4 + Math.sin(time * 3.0 + f.ph) * 0.12, restBlend);
        f.wings[0].rotation.z = flap;
        f.wings[1].rotation.z = -flap;
      }
    }
  }

  update(0, 0.016, [0, 1, 0, 0], 0, 1, 0, 0, 1, defaultCamPos);

  const disturbAt = (x: number, z: number, strength = 0.6) => {
    disturb.x = x;
    disturb.z = z;
    disturb.s = clamp(strength, 0, 1.4);
    disturb.t = 0;
  };

  const spookSwans = () => {
    spookT = 1.6;
    swanPet.idx = -1;
    opts?.onWaterRipple?.(wakeStates[1].x, wakeStates[1].y, 0.5);
    opts?.onWaterRipple?.(wakeStates[2].x, wakeStates[2].y, 0.45);
  };

  const petSwan = (index: number, x: number, z: number): "pet" | "spook" => {
    if (lifeT - swanPetStreakT > 1.4) swanPetStreak = 0;
    swanPetStreakT = lifeT;
    swanPetStreak++;
    if (swanPetStreak >= 3) {
      swanPetStreak = 0;
      swanCalm = Math.max(0, swanCalm - 2);
      spookSwans();
      return "spook";
    }
    swanPet.idx = index;
    swanPet.x = x;
    swanPet.z = z;
    swanPet.t = 0;
    swanCalm = Math.min(6, swanCalm + 1);
    return "pet";
  };

  return {
    group,
    bridgeGroup,
    bridgeLanternWorld,
    wakeStates,
    getSampanSpeed: keeper.getSampanSpeed,
    getLanternBoost: keeper.getLanternBoost,
    getDoorOpen: keeper.getDoorOpen,
    getTeaVis: () => teaVis,
    getKeeperPos: keeper.getKeeperPos,
    greetKeeper: keeper.greet,
    callKeeperSky: keeper.callSky,
    spookSwans,
    petSwan,
    herbWorld: keeper.herbWorld,
    waterHerbs: keeper.waterHerbs,
    disturbAt,
    update,
  };
}
