import * as THREE from "three";
import { PAVILION, STAIR, stairAt } from "./config";
import { Rng, clamp, lerp, smoothstep, TAU } from "./utils";
import { islandHeight } from "./terrain";

/**
 * A square hillside pavilion (四角亭) with a dramatically upturned, concave
 * tiled roof, vermilion timber, a hanging paper lantern and bells under the
 * eaves. A stone stair descends from the plinth into the garden.
 */

export interface PavilionApi {
  group: THREE.Group;
  eaveCorners: THREE.Vector3[];
  update(time: number, lantern: number, wind: number): void;
  setWetness(wetness: number): void;
}

const UP = new THREE.Vector3(0, 1, 0);

export function createPavilion(): PavilionApi {
  const root = new THREE.Group();
  root.name = "pavilion-root";
  const g = new THREE.Group();
  g.position.set(PAVILION.x, PAVILION.y, PAVILION.z);
  root.add(g);
  const rng = new Rng(8888);

  /* ---------------- materials ---------------- */
  const stonePlain = new THREE.MeshStandardMaterial({ color: "#8b8d8a", roughness: 0.93, metalness: 0, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: "#6d7074", roughness: 0.95, metalness: 0, flatShading: true });
  const stoneWarm = new THREE.MeshStandardMaterial({ color: "#9a9384", roughness: 0.93, metalness: 0, flatShading: true });
  const woodRed = new THREE.MeshStandardMaterial({ color: "#c4532f", roughness: 0.6, metalness: 0.0 });
  const woodDeep = new THREE.MeshStandardMaterial({ color: "#8c3a22", roughness: 0.64, metalness: 0.0 });
  const woodBeam = new THREE.MeshStandardMaterial({ color: "#6e2f1e", roughness: 0.7, metalness: 0.0 });
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.12, side: THREE.DoubleSide, emissive: new THREE.Color("#0d1728"), emissiveIntensity: 0.9 });
  const roofTrim = new THREE.MeshStandardMaterial({ color: "#3d4c63", roughness: 0.45, metalness: 0.3 });
  const hornMat = new THREE.MeshStandardMaterial({ color: "#1b2434", roughness: 0.48, metalness: 0.25 });
  const metalMat = new THREE.MeshStandardMaterial({ color: "#353844", roughness: 0.4, metalness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({ color: "#b39255", roughness: 0.35, metalness: 0.72 });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: "#ffe6b8",
    roughness: 0.55,
    metalness: 0,
    emissive: new THREE.Color("#ffab52"),
    emissiveIntensity: 0.08,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: "#ffdca6",
    roughness: 0.6,
    metalness: 0,
    emissive: new THREE.Color("#ffb45a"),
    emissiveIntensity: 0.08,
  });

  /* ---------------- stone plinth ---------------- */
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.13, 2.24, 0.24, 8), stoneDark);
  plinth.position.y = -0.62;
  plinth.rotation.y = Math.PI / 8;
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(1.92, 2.05, 0.5, 8), stonePlain);
  platform.position.y = -0.25;
  platform.rotation.y = Math.PI / 8;
  for (const m of [plinth, platform]) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  // a slim moulding band around the platform top
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.965, 1.965, 0.07, 8, 1, true), stoneWarm);
  band.position.y = -0.04;
  band.rotation.y = Math.PI / 8;
  g.add(band);

  // a little mossy apron of stones around the base
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const r = 2.25 + rng.range(-0.08, 0.2);
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(rng.range(0.22, 0.36), 0), rng.next() > 0.5 ? stonePlain : stoneWarm);
    st.position.set(Math.cos(a) * r, -0.58 + rng.range(-0.06, 0.04), Math.sin(a) * r);
    st.rotation.set(rng.range(0, 3), rng.range(0, 3), rng.range(0, 3));
    st.scale.y = rng.range(0.45, 0.7);
    st.receiveShadow = true;
    st.castShadow = true;
    g.add(st);
  }

  /* ---------------- timber frame ---------------- */
  const colH = 2.04;
  const half = 1.0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 0.1, 10), stoneWarm);
      base.position.set(sx * half, 0.05, sz * half);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.092, colH, 12), woodRed);
      col.position.set(sx * half, colH / 2 + 0.08, sz * half);
      col.castShadow = true;
      col.receiveShadow = true;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 12), woodDeep);
      collar.position.set(sx * half, 0.34, sz * half);
      g.add(base, col, collar);
    }
  }
  const mkBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  // lintels (two levels) and little corner brackets
  for (const s of [-1, 1]) {
    mkBox(2.34, 0.17, 0.15, 0, 2.04, s * half, woodBeam);
    mkBox(0.15, 0.17, 2.34, s * half, 2.04, 0, woodBeam);
    mkBox(2.14, 0.075, 0.11, 0, 1.86, s * half, woodDeep);
    mkBox(0.11, 0.075, 2.14, s * half, 1.86, 0, woodDeep);
    mkBox(0.24, 0.1, 0.1, s * half, 2.2, s * half, woodDeep);
  }

  // railings on three sides (front stays open)
  const railMats: THREE.Material[] = [woodDeep, woodRed];
  function makeRail(len: number) {
    const rail = new THREE.Group();
    const addB = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      rail.add(m);
    };
    addB(len, 0.085, 0.105, 0, 0.86, 0, woodDeep);
    addB(len, 0.055, 0.07, 0, 0.5, 0, woodDeep);
    addB(len, 0.06, 0.075, 0, 0.17, 0, woodDeep);
    const n = Math.round(len / 0.225);
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + (i / n) * len;
      addB(0.045, 0.63, 0.05, x, 0.505, 0, woodRed);
    }
    // a little fretwork under the top rail, alternating
    for (let i = 0; i < n; i++) {
      if (i % 2) continue;
      const x = -len / 2 + ((i + 0.5) / n) * len;
      addB(0.12, 0.04, 0.045, x, 0.72, 0, woodDeep);
    }
    return rail;
  }
  const backRail = makeRail(2.0);
  backRail.position.set(0, 0, -half);
  g.add(backRail);
  const leftRail = makeRail(2.0);
  leftRail.rotation.y = Math.PI / 2;
  leftRail.position.set(-half, 0, 0);
  g.add(leftRail);
  const rightRail = makeRail(2.0);
  rightRail.rotation.y = Math.PI / 2;
  rightRail.position.set(half, 0, 0);
  g.add(rightRail);

  // low bench-like inner platform under the pavilion
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.03, 8), stoneWarm);
  deck.position.y = 0.016;
  deck.rotation.y = Math.PI / 8;
  deck.receiveShadow = true;
  g.add(deck);

  /* ---------------- roof ---------------- */
  const E = 2.44;
  const EAVE_Y = 2.14;
  const APEX_Y = 3.38;
  const LIFT = 0.66;

  const cornerWeight = (phi: number) => Math.pow(Math.abs(Math.sin(2 * phi)), 2.4);
  const squareRadius = (phi: number) => E / Math.max(Math.abs(Math.cos(phi)), Math.abs(Math.sin(phi)));

  const NT = 18;
  const NA = 144;
  const tMin = 0.035;
  const roofGeo = new THREE.BufferGeometry();
  const vCount = (NT + 1) * NA;
  const pos = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const cRoofDark = new THREE.Color("#2a3a58");
  const cRoofLight = new THREE.Color("#93a9c8");
  const cTmp = new THREE.Color();
  const roofPoint = (phi: number, t: number, target: THREE.Vector3) => {
    const cw = cornerWeight(phi);
    const r = squareRadius(phi) * t * (1 + 0.11 * cw * t * t);
    const y = APEX_Y - (APEX_Y - EAVE_Y) * (1 - Math.pow(1 - t, 1.9)) + LIFT * cw * Math.pow(t, 4.0) - 0.07 * (1 - cw) * t * t * t;
    return target.set(Math.cos(phi) * r, y, Math.sin(phi) * r);
  };
  const ro = new THREE.Vector3();
  for (let j = 0; j <= NT; j++) {
    const t = tMin + (1 - tMin) * (j / NT);
    for (let i = 0; i < NA; i++) {
      const phi = (i / NA) * TAU;
      roofPoint(phi, t, ro);
      const k = j * NA + i;
      pos[k * 3] = ro.x;
      pos[k * 3 + 1] = ro.y;
      pos[k * 3 + 2] = ro.z;
      const cw = cornerWeight(phi);
      const tile = 0.5 + 0.5 * Math.sin(phi * 72.0);
      cTmp.copy(cRoofDark).lerp(cRoofLight, clamp(cw * t * 0.75 + tile * t * 0.18 + 0.06 * t, 0, 1));
      cTmp.multiplyScalar(0.9 + 0.1 * t);
      col[k * 3] = cTmp.r;
      col[k * 3 + 1] = cTmp.g;
      col[k * 3 + 2] = cTmp.b;
    }
  }
  const rIdx = new Uint32Array(NT * NA * 6);
  let rp = 0;
  for (let j = 0; j < NT; j++) {
    for (let i = 0; i < NA; i++) {
      const i2 = (i + 1) % NA;
      const A = j * NA + i;
      const B = j * NA + i2;
      const C = (j + 1) * NA + i;
      const D = (j + 1) * NA + i2;
      rIdx[rp++] = A;
      rIdx[rp++] = B;
      rIdx[rp++] = C;
      rIdx[rp++] = B;
      rIdx[rp++] = D;
      rIdx[rp++] = C;
    }
  }
  roofGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  roofGeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  roofGeo.setIndex(new THREE.BufferAttribute(rIdx, 1));
  roofGeo.computeVertexNormals();
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // outer ring of the roof, for trims and ridges
  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i < NA; i++) {
    ringPts.push(roofPoint((i / NA) * TAU, 1, new THREE.Vector3()));
  }
  // eave trim
  const eaveCurve = new THREE.CatmullRomCurve3(ringPts, true, "catmullrom", 0.5);
  const eave = new THREE.Mesh(new THREE.TubeGeometry(eaveCurve, 220, 0.055, 5, true), roofTrim);
  eave.castShadow = true;
  g.add(eave);
  // slim inner trim, a little above the eave
  const midPts: THREE.Vector3[] = [];
  for (let i = 0; i < NA; i++) midPts.push(roofPoint((i / NA) * TAU, 0.93, new THREE.Vector3()).multiplyScalar(0.985).setY(EAVE_Y + 0.05));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts, true), 200, 0.03, 4, true), roofTrim));

  // hip ridges and swept corner horns
  const hornTips: THREE.Vector3[] = [];
  for (let k = 0; k < 4; k++) {
    const phi = Math.PI / 4 + (k * Math.PI) / 2;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 20; j++) {
      const t = 0.06 + (1 - 0.06) * (j / 20);
      pts.push(roofPoint(phi, t, new THREE.Vector3()).add(new THREE.Vector3(0, 0.045, 0)));
    }
    const ridge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, 0.062, 5, false), roofTrim);
    ridge.castShadow = true;
    g.add(ridge);

    const tip = roofPoint(phi, 1, new THREE.Vector3());
    const outDir = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi)).normalize();
    hornTips.push(tip.clone().addScaledVector(outDir, 0.34).add(new THREE.Vector3(0, 0.42, 0)));
    const hornGeo = new THREE.ConeGeometry(0.15, 0.52, 6);
    hornGeo.scale(1, 1, 0.62);
    hornGeo.translate(0, 0.26, 0);
    const horn = new THREE.Mesh(hornGeo, hornMat);
    horn.position.copy(tip).addScaledVector(outDir, 0.12).add(new THREE.Vector3(0, 0.06, 0));
    const axis = outDir.clone().multiplyScalar(0.72).add(new THREE.Vector3(0, 1, 0)).normalize();
    horn.quaternion.setFromUnitVectors(UP, axis);
    horn.castShadow = true;
    g.add(horn);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), goldMat);
    bead.position.copy(horn.position).addScaledVector(axis, 0.54);
    g.add(bead);
  }

  // ceiling ribs radiating from the lantern to the corners
  for (let k = 0; k < 4; k++) {
    const phi = Math.PI / 4 + (k * Math.PI) / 2;
    const a = roofPoint(phi, 0.12, new THREE.Vector3());
    const b = roofPoint(phi, 0.94, new THREE.Vector3());
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, a.distanceTo(b), 6), woodBeam);
    rib.position.copy(a).add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.02, 0));
    rib.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    g.add(rib);
  }

  // finial spire (lathe)
  const spirePts = [
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.24, 0.09),
    new THREE.Vector2(0.13, 0.15),
    new THREE.Vector2(0.1, 0.22),
    new THREE.Vector2(0.2, 0.3),
    new THREE.Vector2(0.2, 0.39),
    new THREE.Vector2(0.1, 0.46),
    new THREE.Vector2(0.07, 0.54),
    new THREE.Vector2(0.125, 0.6),
    new THREE.Vector2(0.075, 0.68),
    new THREE.Vector2(0.05, 0.8),
    new THREE.Vector2(0.032, 1.02),
    new THREE.Vector2(0.012, 1.24),
    new THREE.Vector2(0.0, 1.32),
  ];
  const spire = new THREE.Mesh(new THREE.LatheGeometry(spirePts, 14), metalMat);
  spire.position.y = APEX_Y - 0.05;
  spire.castShadow = true;
  g.add(spire);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), goldMat);
  orb.position.y = APEX_Y - 0.05 + 0.345;
  g.add(orb);
  const orb2 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), goldMat);
  orb2.position.y = APEX_Y - 0.05 + 0.98;
  g.add(orb2);

  // little hanging bells at the corners
  const bells: { pivot: THREE.Group; phase: number }[] = [];
  for (let k = 0; k < 4; k++) {
    const tip = ringPts[(Math.round(((Math.PI / 4 + (k * Math.PI) / 2) / TAU) * NA) + NA * 4) % NA];
    const pivot = new THREE.Group();
    pivot.position.copy(tip).add(new THREE.Vector3(0, -0.06, 0));
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.17, 5), metalMat);
    cord.position.y = -0.085;
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.062, 0.115, 8, 1, true), goldMat);
    bell.position.y = -0.225;
    bell.material.side = THREE.DoubleSide;
    const clap = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), metalMat);
    clap.position.y = -0.3;
    pivot.add(cord, bell, clap);
    g.add(pivot);
    bells.push({ pivot, phase: k * 1.37 });
  }

  /* ---------------- hanging paper lantern ---------------- */
  const hanger = new THREE.Group();
  hanger.position.set(0, 1.83, 0);
  const hlBody = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.3, 10, 1, true), lanternMat);
  hlBody.material.side = THREE.DoubleSide;
  const hlTop = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.035, 10), metalMat);
  hlTop.position.y = 0.165;
  const hlBot = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.1, 0.04, 10), metalMat);
  hlBot.position.y = -0.165;
  const hlCord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 5), metalMat);
  hlCord.position.y = 0.33;
  const hlTassel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.008, 0.22, 5), woodDeep);
  hlTassel.position.y = -0.29;
  hanger.add(hlBody, hlTop, hlBot, hlCord, hlTassel);
  g.add(hanger);

  const pavLight = new THREE.PointLight("#ffb066", 0, 18, 2);
  pavLight.position.set(0, 1.62, 0.05);
  g.add(pavLight);

  /* ---------------- stair ---------------- */
  const steps = STAIR.steps;
  const stepH = (STAIR.top - STAIR.bottom) / steps;
  const dx = STAIR.bx - STAIR.ax;
  const dz = STAIR.bz - STAIR.az;
  const segLen = Math.hypot(dx, dz);
  const heading = Math.atan2(dx, dz);
  for (let i = 0; i < steps; i++) {
    const p = stairAt((i + 0.5) / steps);
    const topY = STAIR.top - (i + 1) * stepH + 0.02;
    const step = new THREE.Mesh(new THREE.BoxGeometry(STAIR.width, 0.15, segLen / steps + 0.07), stonePlain);
    step.position.set(p.x, topY - 0.075, p.z);
    step.rotation.y = heading;
    step.castShadow = true;
    step.receiveShadow = true;
    root.add(step);
    // a slim stone cheek on both sides of each step, sunk into the slope
    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), rng.next() > 0.4 ? stoneWarm : stoneDark);
        cheek.position.set(
          p.x + Math.cos(heading) * s * (STAIR.width * 0.5 + 0.14),
          topY - 0.18,
          p.z - Math.sin(heading) * s * (STAIR.width * 0.5 + 0.14)
        );
        cheek.scale.set(1.0, 0.75, 1.1);
        cheek.rotation.set(rng.range(0, 2), heading + rng.range(-0.4, 0.4), rng.range(0, 1));
        cheek.castShadow = true;
        cheek.receiveShadow = true;
        root.add(cheek);
      }
    }
  }
  {
    const p = stairAt(1.035);
    const landing = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 1.15), stoneWarm);
    landing.position.set(p.x, STAIR.bottom - 0.14, p.z);
    landing.rotation.y = heading;
    landing.castShadow = true;
    landing.receiveShadow = true;
    root.add(landing);
  }

  /* ---------------- stone lantern in the garden ---------------- */
  const sl = new THREE.Group();
  const slx = -2.45;
  const slz = 1.95;
  sl.position.set(slx, islandHeight(slx, slz) - 0.03, slz);
  const slBase = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.34, 0.18, 7), stoneDark);
  slBase.position.y = 0.09;
  const slPost = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.14, 0.62, 7), stonePlain);
  slPost.position.y = 0.49;
  const slMid = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.2, 0.1, 6), stoneWarm);
  slMid.position.y = 0.85;
  const slChamber = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.32), woodDeep);
  slChamber.position.y = 1.02;
  const slGlow = new THREE.Mesh(new THREE.BoxGeometry(0.235, 0.2, 0.235), glowMat);
  slGlow.position.y = 1.02;
  const slRoof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.26, 4), stoneDark);
  slRoof.position.y = 1.29;
  slRoof.rotation.y = Math.PI / 4;
  const slTop = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), stonePlain);
  slTop.position.y = 1.46;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const postm = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.3, 0.052), stonePlain);
      postm.position.set(sx * 0.14, 1.02, sz * 0.14);
      sl.add(postm);
    }
  }
  sl.add(slBase, slPost, slMid, slChamber, slGlow, slRoof, slTop);
  sl.traverse((m: any) => {
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  const slLight = new THREE.PointLight("#ffb46a", 0, 9, 2);
  slLight.position.set(0, 1.03, 0.08);
  sl.add(slLight);
  root.add(sl);

  // Convert the 4 upturned eave horn tips to world coordinates for rain drips
  const eaveCorners = hornTips.map((p) =>
    p.clone().add(new THREE.Vector3(PAVILION.x, PAVILION.y - 0.18, PAVILION.z))
  );

  // Subtle physical rain wetness feedback: roof tiles & stone gleam, wood darkens slightly
  let wetCur = -1;
  const baseRoofCol = new THREE.Color("#0d1728");
  const baseWoodRed = new THREE.Color("#c4532f");
  const baseWoodDeep = new THREE.Color("#8c3a22");
  const baseStonePlain = new THREE.Color("#8b8d8a");
  const baseStoneDark = new THREE.Color("#6d7074");
  const baseStoneWarm = new THREE.Color("#9a9384");

  function setWetness(wetness: number) {
    const w = clamp(wetness, 0, 1);
    if (Math.abs(w - wetCur) < 0.004) return;
    wetCur = w;
    // Glazed roof tiles become sleek & reflective in rain
    roofMat.roughness = 0.52 - w * 0.34;
    roofMat.metalness = 0.12 + w * 0.16;
    roofMat.emissive.copy(baseRoofCol).multiplyScalar(1 - w * 0.25);
    roofTrim.roughness = 0.45 - w * 0.28;
    // Timber deepens subtly when damp
    woodRed.color.copy(baseWoodRed).multiplyScalar(1 - w * 0.18);
    woodRed.roughness = 0.6 - w * 0.28;
    woodDeep.color.copy(baseWoodDeep).multiplyScalar(1 - w * 0.16);
    woodDeep.roughness = 0.64 - w * 0.26;
    // Stone plinth & garden lantern darken & pick up damp sheen
    stonePlain.color.copy(baseStonePlain).multiplyScalar(1 - w * 0.2);
    stonePlain.roughness = 0.93 - w * 0.38;
    stoneDark.color.copy(baseStoneDark).multiplyScalar(1 - w * 0.2);
    stoneDark.roughness = 0.95 - w * 0.36;
    stoneWarm.color.copy(baseStoneWarm).multiplyScalar(1 - w * 0.18);
    stoneWarm.roughness = 0.93 - w * 0.34;
  }

  /* ---------------- animation ---------------- */
  function update(time: number, lantern: number, wind: number) {
    const lit = clamp(lantern, 0, 1.4);
    lanternMat.emissiveIntensity = 0.05 + lit * 1.35;
    glowMat.emissiveIntensity = 0.05 + lit * 1.1;
    pavLight.intensity = lit * 5.5;
    slLight.intensity = lit * 3.2;
    hanger.rotation.z = Math.sin(time * 0.7) * 0.035 * wind;
    hanger.rotation.x = Math.sin(time * 0.55 + 1.3) * 0.025 * wind;
    for (const b of bells) {
      b.pivot.rotation.x = (Math.sin(time * 1.65 + b.phase) * 0.15 + Math.sin(time * 2.7 + b.phase * 2.0) * 0.05) * wind;
      b.pivot.rotation.z = Math.cos(time * 1.4 + b.phase * 1.3) * 0.11 * wind;
    }
  }

  return { group: root, eaveCorners, update, setWetness };
}
