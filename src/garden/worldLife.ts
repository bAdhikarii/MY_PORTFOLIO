import * as THREE from "three";
import { ESTATE, PAVILION } from "./config";
import { Rng, TAU, clamp, lerp, smoothstep, softCircleTexture } from "./utils";
import { islandHeight } from "./terrain";
import { estateHeight } from "./estate";
import { getTexturePack } from "./textures";

/**
 * World-connecting storytelling & living nature:
 *  - Arched timber-and-stone moon bridge spanning the channel between islands
 *  - Drifting bamboo-roofed sampan with a lone cloaked boatman rowing & bow lantern
 *  - Contemplating visitor inside the octagonal pavilion
 *  - Seated tea drinker on the estate villa's east veranda
 *  - Pair of white swans gliding gracefully across the front channel with wakes
 *  - Floating paper water lanterns (toro nagashi) drifting across the cove at dusk/night
 *  - Shoreline reeds & cattails swaying along both islands' shallows
 *  - Spring/summer butterflies & dragonflies fluttering around blooms & reeds
 *  - Distant misty pine islets scattered far out in the lake for atmospheric depth
 */

export interface WorldLifeApi {
  group: THREE.Group;
  bridgeGroup: THREE.Group;
  bridgeLanternWorld: THREE.Vector3;
  // Wake emitters for water.ts: [sampan, swanA, swanB]
  wakeStates: [THREE.Vector4, THREE.Vector4, THREE.Vector4];
  update: (time: number, dt: number, seasonW: number[], lantern: number, wind: number, wetness: number, daylight: number) => void;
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

/** Graceful low-poly serene human figure (fits the poetic diorama aesthetic). */
function buildFigure(robeHex: string, hatHex?: string, sitting = false) {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: robeHex, roughness: 0.86 });
  const skinMat = new THREE.MeshStandardMaterial({ color: "#e5c5aa", roughness: 0.75 });
  const sashMat = new THREE.MeshStandardMaterial({ color: "#2d2a2a", roughness: 0.9 });
  const hairMat = new THREE.MeshStandardMaterial({ color: "#231e1c", roughness: 0.82 });

  if (sitting) {
    // Folded kimono base sitting peacefully on zabuton
    const lap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.24, 10), robeMat);
    lap.position.y = 0.12;
    lap.scale.set(1.05, 1.0, 1.15);
    lap.castShadow = true;
    g.add(lap);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.44, 10), robeMat);
    torso.position.y = 0.42;
    torso.castShadow = true;
    g.add(torso);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.7, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), skinMat);
    head.position.y = 0.04;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.102, 10, 8, 0, TAU, 0, Math.PI * 0.58), hairMat);
    hair.position.set(0, 0.055, -0.01);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), hairMat);
    bun.position.set(0, 0.08, -0.085);
    headPivot.add(head, hair, bun);
    g.add(headPivot);

    const armR = new THREE.Group();
    armR.position.set(0.14, 0.54, 0.04);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.058, 0.26, 7), robeMat);
    sleeve.position.set(0, -0.08, 0.06);
    sleeve.rotation.x = Math.PI * 0.38;
    armR.add(sleeve);
    g.add(armR);

    return { group: g, torso, headPivot, armR };
  }

  // Standing cloaked figure
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 0.88, 10), robeMat);
  skirt.position.y = 0.44;
  skirt.castShadow = true;
  g.add(skirt);

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.09, 10), sashMat);
  sash.position.y = 0.82;
  g.add(sash);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.14, 0.48, 10), robeMat);
  torso.position.y = 1.06;
  torso.castShadow = true;
  g.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.34, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.098, 10, 8), skinMat);
  head.position.y = 0.06;
  headPivot.add(head);

  if (hatHex) {
    const hatMat = new THREE.MeshStandardMaterial({ color: hatHex, roughness: 0.88 });
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.15, 16), hatMat);
    hat.position.y = 0.16;
    hat.castShadow = true;
    headPivot.add(hat);
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.106, 10, 8, 0, TAU, 0, Math.PI * 0.6), hairMat);
    hair.position.set(0, 0.072, -0.01);
    headPivot.add(hair);
  }
  g.add(headPivot);

  return { group: g, torso, headPivot, armR: null };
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
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), whiteMat);
    wing.scale.set(0.42, 0.75, 1.25);
    wing.position.set(s * 0.14, 0.21, -0.06);
    wing.rotation.z = s * -0.18;
    wing.rotation.x = 0.22;
    g.add(wing);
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

  return { group: g, neckPivot };
}

export function createWorldLife(detail = 1): WorldLifeApi {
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
  /*  2. Drifting Sampan & Lone Cloaked Boatman (Character #1)           */
  /* ------------------------------------------------------------------ */
  const sampan = new THREE.Group();
  sampan.name = "drifting-sampan";
  const sHullMat = new THREE.MeshStandardMaterial({
    color: "#7c4b32",
    map: tex.boatWood,
    roughness: 0.58,
    side: THREE.DoubleSide,
  });
  const canopyMat = new THREE.MeshStandardMaterial({ color: "#9c8356", roughness: 0.88, side: THREE.DoubleSide });
  // Tapered canoe-sampan shell built from lofted profile
  const sN = 14;
  const sPts: THREE.Vector3[] = [];
  for (let i = 0; i <= sN; i++) {
    const u = i / sN;
    const z = lerp(-1.85, 1.85, u);
    const r = Math.sin(u * Math.PI) * 0.62 + 0.04;
    sPts.push(new THREE.Vector3(r, 0, z));
  }
  // Outer simple curved skiff hull
  const sVerts: number[] = [];
  const sIdx: number[] = [];
  const P = 8;
  for (let i = 0; i <= sN; i++) {
    const u = i / sN;
    const z = lerp(-1.85, 1.85, u);
    const hb = Math.sin(u * Math.PI) * 0.58 + 0.03;
    const sheer = 0.28 + Math.pow(Math.abs(u - 0.5) * 2, 2.2) * 0.24;
    for (let j = 0; j <= P * 2; j++) {
      const side = (j - P) / P;
      sVerts.push(side * hb, lerp(-0.04, sheer, Math.pow(Math.abs(side), 2.1)), z);
    }
  }
  const stride = P * 2 + 1;
  for (let i = 0; i < sN; i++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = i * stride + j;
      sIdx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.Float32BufferAttribute(sVerts, 3));
  sGeo.setIndex(sIdx);
  sGeo.computeVertexNormals();
  const sHull = new THREE.Mesh(sGeo, sHullMat);
  sHull.castShadow = true;
  sampan.add(sHull);

  // Curved woven bamboo cabin arch (axis along hull Z, crown pointing straight up +Y!)
  const canopyGeo = new THREE.CylinderGeometry(0.56, 0.56, 1.38, 14, 1, true, -Math.PI * 0.45, Math.PI * 0.9);
  canopyGeo.rotateX(-Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.24, -0.05);
  canopy.castShadow = true;
  sampan.add(canopy);

  // Lone boatman standing near stern holding a long rowing/punting oar
  const boatman = buildFigure("#34495a", "#cfb57c", false);
  boatman.group.position.set(0, 0.08, -1.0);
  boatman.group.scale.setScalar(0.84);
  sampan.add(boatman.group);

  const oarPivot = new THREE.Group();
  oarPivot.position.set(0.32, 0.58, -0.82);
  const oarShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 2.55, 6), woodDeck);
  oarShaft.rotation.x = Math.PI * 0.32;
  oarShaft.position.set(0.18, -0.42, -0.58);
  const oarBlade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.022), woodDeck);
  oarBlade.rotation.x = Math.PI * 0.32;
  oarBlade.position.set(0.18, -1.06, -1.48);
  oarPivot.add(oarShaft, oarBlade);
  sampan.add(oarPivot);

  // Glowing bow lantern swinging at front prow
  const sLanternPivot = new THREE.Group();
  sLanternPivot.position.set(0, 0.72, 1.62);
  const sHook = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.42, 5), woodDark);
  sHook.position.set(0, -0.2, -0.06);
  sHook.rotation.x = 0.28;
  sampan.add(sHook);
  const sLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.16, 8), lanternGlow);
  sLamp.position.y = -0.12;
  sLanternPivot.add(sLamp);
  const sLight = new THREE.PointLight("#ffbd6d", 0, 8.5, 2);
  sLight.position.y = -0.12;
  sLanternPivot.add(sLight);
  sampan.add(sLanternPivot);
  group.add(sampan);

  /* ------------------------------------------------------------------ */
  /*  3. Serene Characters inside Pavilion (I1) & Tea Veranda (I2)       */
  /* ------------------------------------------------------------------ */
  const pavVisitor = buildFigure("#6e3b46", undefined, false);
  pavVisitor.group.position.set(PAVILION.x + 0.35, PAVILION.y + 0.04, PAVILION.z + 0.25);
  pavVisitor.group.rotation.y = 1.05; // gazing out across the water toward the moon bridge!
  pavVisitor.group.scale.setScalar(0.88);
  group.add(pavVisitor.group);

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

  /* ------------------------------------------------------------------ */
  /*  4. Pair of White Swans gliding in the front cove channel           */
  /* ------------------------------------------------------------------ */
  const swanA = buildSwan();
  const swanB = buildSwan();
  swanB.group.scale.setScalar(0.88);
  group.add(swanA.group, swanB.group);

  /* ------------------------------------------------------------------ */
  /*  5. Floating Paper Water Lanterns (toro nagashi) at dusk/night      */
  /* ------------------------------------------------------------------ */
  const wLanternCount = 12;
  const wLanterns: { g: THREE.Group; ph: number; bx: number; bz: number; driftR: number; sp: number }[] = [];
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
  const reedCount = Math.round(240 * detail);
  const reedGeo = new THREE.PlaneGeometry(0.08, 1.0, 1, 5);
  reedGeo.translate(0, 0.5, 0);
  const reedMat = new THREE.MeshLambertMaterial({ color: "#688242", side: THREE.DoubleSide });
  reedMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = reedTime;
    shader.uniforms.uWind = reedWind;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 rOrig = instanceMatrix[3].xyz;
          float rPh = dot(rOrig.xz, vec2(0.45, 0.31));
          float hgt = position.y * position.y;
          transformed.x += (sin(uTime * 1.45 + rPh) * 0.65 + sin(uTime * 2.5 + rPh * 1.8) * 0.35) * uWind * 0.22 * hgt;
          transformed.z += cos(uTime * 1.15 + rPh) * uWind * 0.14 * hgt;
        #endif`
      );
  };
  reedMat.customProgramCacheKey = () => "shore-reeds-v1";
  const reedMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  const cattailGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.24, 6);
  const cattailMat = new THREE.MeshStandardMaterial({ color: "#4d3221", roughness: 0.92 });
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
  const bfGeo = new THREE.PlaneGeometry(0.11, 0.08);
  const bfCols = ["#ffe26a", "#fff2f6", "#a8dcff", "#ffb074", "#d9b4ff"].map((h) => new THREE.Color(h));
  interface Flyer {
    root: THREE.Group;
    wL: THREE.Mesh;
    wR: THREE.Mesh;
    cx: number;
    cy: number;
    cz: number;
    r: number;
    sp: number;
    ph: number;
    isDragonfly: boolean;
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
    const gL = isDragonfly ? new THREE.PlaneGeometry(0.22, 0.04) : bfGeo;
    gL.translate(isDragonfly ? -0.11 : -0.055, 0, 0);
    const gR = gL.clone();
    gR.scale(-1, 1, 1);
    const wL = new THREE.Mesh(gL, mat);
    const wR = new THREE.Mesh(gR, mat);
    root.add(wL, wR);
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
      wL,
      wR,
      cx,
      cy: isDragonfly ? rng.range(0.55, 1.35) : rng.range(1.6, 3.8),
      cz,
      r: rng.range(1.6, 3.6),
      sp: isDragonfly ? rng.range(1.1, 1.8) : rng.range(0.45, 0.85),
      ph: rng.range(0, TAU),
      isDragonfly,
    });
  }

  /* ------------------------------------------------------------------ */
  /*  8. Distant Misty Pine Islets (adds deep atmospheric horizon scale) */
  /* ------------------------------------------------------------------ */
  const isletGroup = new THREE.Group();
  isletGroup.name = "distant-islets";
  const isletRockMat = new THREE.MeshStandardMaterial({ color: "#4e5d6b", roughness: 0.96, flatShading: true });
  const isletPineMat = new THREE.MeshStandardMaterial({ color: "#2d433e", roughness: 0.92, flatShading: true });
  const isletSpecs = [
    { x: -48, z: -92, s: 12.5, h: 7.5 },
    { x: 18, z: -118, s: 16.0, h: 9.8 },
    { x: 86, z: -96, s: 13.8, h: 8.2 },
    { x: 112, z: -36, s: 11.2, h: 6.4 },
    { x: -78, z: -28, s: 10.5, h: 5.8 },
  ];
  for (const sp of isletSpecs) {
    const g = new THREE.Group();
    g.position.set(sp.x, -0.4, sp.z);
    const crag = new THREE.Mesh(new THREE.ConeGeometry(sp.s, sp.h, 8), isletRockMat);
    crag.position.y = sp.h * 0.42;
    crag.scale.set(1.25, 1.0, 0.72);
    g.add(crag);
    const shoulder = new THREE.Mesh(new THREE.ConeGeometry(sp.s * 0.65, sp.h * 0.62, 7), isletRockMat);
    shoulder.position.set(sp.s * 0.58, sp.h * 0.24, sp.s * 0.14);
    shoulder.scale.set(1.1, 1.0, 0.8);
    g.add(shoulder);

    for (let p = 0; p < 7; p++) {
      const ph = rng.range(2.2, 4.4);
      const px = rng.range(-sp.s * 0.55, sp.s * 0.75);
      const pz = rng.range(-sp.s * 0.2, sp.s * 0.25);
      const py = sp.h * clamp(0.68 - Math.abs(px) / (sp.s * 1.1), 0.18, 0.75);
      const pine = new THREE.Mesh(new THREE.ConeGeometry(rng.range(0.95, 1.6), ph, 6), isletPineMat);
      pine.position.set(px, py + ph * 0.35, pz);
      g.add(pine);
    }
    isletGroup.add(g);
  }
  group.add(isletGroup);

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
  function update(time: number, _dt: number, seasonW: number[], lantern: number, wind: number, wetness: number, daylight: number) {
    reedTime.value = time;
    reedWind.value = wind;

    const flicker = 0.94 + Math.sin(time * 6.1) * 0.035 + Math.sin(time * 12.7) * 0.025;
    const lit = clamp(lantern, 0, 1.3) * flicker;
    lanternGlow.emissiveIntensity = 0.2 + lit * 2.5;
    wlPaperMat.emissiveIntensity = 0.15 + lit * 2.6;
    for (const pt of bridgeLights) pt.intensity = lit * 4.8;
    sLight.intensity = lit * 4.2;

    const winter = seasonW[3];
    bridgeSnow.visible = winter > 0.08;
    reedMat.color.setRGB(
      reedSpring.r * seasonW[0] + reedSummer.r * seasonW[1] + reedAutumn.r * seasonW[2] + reedWinter.r * seasonW[3],
      reedSpring.g * seasonW[0] + reedSummer.g * seasonW[1] + reedAutumn.g * seasonW[2] + reedWinter.g * seasonW[3],
      reedSpring.b * seasonW[0] + reedSummer.b * seasonW[1] + reedAutumn.b * seasonW[2] + reedWinter.b * seasonW[3]
    );

    // Wetness response on bridge timber
    const wet = clamp(wetness, 0, 1);
    woodDeck.color.copy(woodBase).multiplyScalar(1 - wet * 0.22);
    woodDeck.roughness = 0.82 - wet * 0.34;
    woodVerm.color.copy(vermBase).multiplyScalar(1 - wet * 0.18);
    woodVerm.roughness = 0.62 - wet * 0.26;

    // 1. Drifting Sampan serene front-channel loop
    const st = time * 0.055 + 0.65;
    const sx = 14.5 + Math.cos(st) * 14.0;
    const sz = 14.5 + Math.sin(st) * 4.2;
    const dsx = -Math.sin(st) * 14.0;
    const dsz = Math.cos(st) * 4.2;
    const sHead = Math.atan2(dsx, dsz);
    sampan.position.set(sx, 0.04 + Math.sin(time * 0.92) * 0.032, sz);
    sampan.rotation.set(Math.sin(time * 0.6) * 0.02, sHead, Math.sin(time * 0.78) * 0.035);
    oarPivot.rotation.y = Math.sin(time * 1.15) * 0.32;
    oarPivot.rotation.x = Math.cos(time * 1.15) * 0.08;
    sLanternPivot.rotation.z = Math.sin(time * 1.25) * 0.08 * wind;
    boatman.torso.rotation.x = Math.sin(time * 1.15) * 0.08;
    wakeStates[0].set(sx, sz, Math.sin(sHead), Math.cos(sHead));

    // 2. Subtle life on pavilion & veranda characters
    pavVisitor.headPivot.rotation.y = Math.sin(time * 0.28) * 0.28;
    pavVisitor.torso.scale.y = 1.0 + Math.sin(time * 1.35) * 0.015;
    teaDrinker.headPivot.rotation.y = Math.sin(time * 0.34 + 1.2) * 0.22;
    if (teaDrinker.armR) {
      teaDrinker.armR.rotation.x = Math.max(0, Math.sin(time * 0.42)) * -0.45;
    }

    // 3. Pair of Swans gliding smoothly in open cove channel
    for (let i = 0; i < 2; i++) {
      const th = time * 0.14 - i * 0.55;
      const cx = 15.2 + Math.cos(th) * 2.5 + i * 0.42;
      const cz = 8.4 + Math.sin(th) * 1.9 + i * 0.35;
      const dx = -Math.sin(th) * 2.5;
      const dz = Math.cos(th) * 1.9;
      const h = Math.atan2(dx, dz);
      const sw = i === 0 ? swanA : swanB;
      sw.group.position.set(cx, 0.02 + Math.sin(time * 1.1 + i) * 0.015, cz);
      sw.group.rotation.y = h;
      sw.neckPivot.rotation.x = Math.sin(time * 0.72 + i * 2.0) * 0.1;
      sw.neckPivot.rotation.y = Math.sin(time * 0.45 + i * 1.4) * 0.18;
      wakeStates[i + 1].set(cx, cz, Math.sin(h), Math.cos(h));
    }

    // 4. Floating Water Lanterns glowing at dusk/night
    const showWL = smoothstep(0.08, 0.65, lantern);
    for (let i = 0; i < wLanternCount; i++) {
      const w = wLanterns[i];
      w.g.visible = showWL > 0.02;
      if (!w.g.visible) continue;
      const wx = w.bx + Math.sin(time * w.sp + w.ph) * w.driftR;
      const wz = w.bz + Math.cos(time * w.sp * 0.8 + w.ph) * w.driftR * 0.7;
      w.g.position.set(wx, 0.02 + Math.sin(time * 1.1 + w.ph) * 0.018, wz);
      w.g.rotation.y = w.ph + Math.sin(time * 0.4 + w.ph) * 0.4;
      wGlowMats[i].opacity = showWL * (0.42 + Math.sin(time * 3.8 + w.ph) * 0.08);
    }

    // 5. Butterflies & Dragonflies (active in spring/summer daylight, sleep in winter/night)
    const bfVis = clamp((seasonW[0] + seasonW[1] * 1.1 + seasonW[2] * 0.35) * daylight, 0, 1);
    for (const f of flyers) {
      f.root.visible = bfVis > 0.12 && (f.isDragonfly ? seasonW[1] + seasonW[0] * 0.4 > 0.25 : true);
      if (!f.root.visible) continue;
      const t = time * f.sp + f.ph;
      const fx = f.cx + Math.sin(t) * f.r + Math.sin(t * 2.3) * 0.45;
      const fz = f.cz + Math.cos(t * 0.85) * f.r * 0.82;
      const fy = f.cy + Math.sin(t * 1.9 + f.ph) * (f.isDragonfly ? 0.18 : 0.48);
      f.root.position.set(fx, fy, fz);
      f.root.rotation.y = Math.atan2(Math.cos(t) * f.r, -Math.sin(t * 0.85) * f.r * 0.82);
      const flap = Math.sin(time * (f.isDragonfly ? 42 : 18) + f.ph) * (f.isDragonfly ? 0.35 : 0.95);
      f.wL.rotation.z = flap;
      f.wR.rotation.z = -flap;
    }
  }

  update(0, 0.016, [0, 1, 0, 0], 0, 1, 0, 1);

  return { group, bridgeGroup, bridgeLanternWorld, wakeStates, update };
}
