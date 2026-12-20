import * as THREE from "three";
import { PAVILION, STAIR, stairAt, stairLocal } from "./config";
import { Rng, clamp, TAU } from "./utils";
import { islandHeight } from "./terrain";

/**
 * An octagonal hillside pavilion with a dramatically upturned, concave
 * charcoal tiled roof — eight sweeping corner horns, vermilion timber,
 * a hanging paper lantern and bells under the eaves. A stone stair
 * descends from the plinth into the garden.
 */

export interface PavilionApi {
  group: THREE.Group;
  eaveCorners: THREE.Vector3[];
  /** Ring the four eave bells (click on the roof/eaves) — they swing and settle. */
  ringBells: () => void;
  /** Toggle the pavilion's hanging + stone lanterns on/off; returns the new state. */
  toggleLanterns: () => boolean;
  update(time: number, lantern: number, wind: number, lanternBoost?: number): void;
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
  const stonePlain = new THREE.MeshStandardMaterial({ color: "#b6b2a5", roughness: 0.93, metalness: 0, flatShading: true });
  const stoneDark = new THREE.MeshStandardMaterial({ color: "#8a8880", roughness: 0.95, metalness: 0, flatShading: true });
  const stoneWarm = new THREE.MeshStandardMaterial({ color: "#c4bda9", roughness: 0.93, metalness: 0, flatShading: true });
  const woodRed = new THREE.MeshStandardMaterial({ color: "#b8402a", roughness: 0.6, metalness: 0.0 });
  const woodDeep = new THREE.MeshStandardMaterial({ color: "#8c3a22", roughness: 0.64, metalness: 0.0 });
  const woodBeam = new THREE.MeshStandardMaterial({ color: "#6e2f1e", roughness: 0.7, metalness: 0.0 });
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.12, side: THREE.DoubleSide, emissive: new THREE.Color("#05070d"), emissiveIntensity: 0.5 });
  const roofTrim = new THREE.MeshStandardMaterial({ color: "#232a38", roughness: 0.45, metalness: 0.3 });
  const hornMat = new THREE.MeshStandardMaterial({ color: "#1b2434", roughness: 0.48, metalness: 0.25 });
  const metalMat = new THREE.MeshStandardMaterial({ color: "#23262e", roughness: 0.4, metalness: 0.65 });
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

  // a little mossy apron of stones around the base (never on the stair landing)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const r = 2.25 + rng.range(-0.08, 0.2);
    const rr = rng.range(0.22, 0.36);
    const tint = rng.next();
    const yoff = rng.range(-0.06, 0.04);
    const rx = rng.range(0, 3);
    const ry = rng.range(0, 3);
    const rz = rng.range(0, 3);
    const sy = rng.range(0.45, 0.7);
    const lx = Math.cos(a) * r;
    const lz = Math.sin(a) * r;
    const sl = stairLocal(PAVILION.x + lx, PAVILION.z + lz);
    if (sl.t > -0.1 && sl.t < 1.15 && sl.d < STAIR.width * 0.5 + rr + 0.15) continue;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), tint > 0.5 ? stonePlain : stoneWarm);
    st.position.set(lx, -0.58 + yoff, lz);
    st.rotation.set(rx, ry, rz);
    st.scale.y = sy;
    st.receiveShadow = true;
    st.castShadow = true;
    g.add(st);
  }

  /* ---------------- timber frame ---------------- */
  const colH = 2.04;
  const RC = 1.28; // octagon column ring radius
  const CHORD = 2 * RC * Math.sin(Math.PI / 8); // column-to-column span
  const BEAM_R = RC * Math.cos(Math.PI / 8); // flat distance of the ring
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    const cx = Math.cos(a) * RC;
    const cz = Math.sin(a) * RC;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 0.1, 10), stoneWarm);
    base.position.set(cx, 0.05, cz);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.092, colH, 12), woodRed);
    col.position.set(cx, colH / 2 + 0.08, cz);
    col.castShadow = true;
    col.receiveShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 12), woodDeep);
    collar.position.set(cx, 0.34, cz);
    g.add(base, col, collar);
  }
  const mkBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rotY = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  // lintel ring (two levels) along every flat + little brackets at the columns
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 4; // flat normals
    const bx = Math.cos(a) * BEAM_R;
    const bz = Math.sin(a) * BEAM_R;
    const rot = a - Math.PI / 2;
    mkBox(CHORD + 0.18, 0.17, 0.15, bx, 2.04, bz, woodBeam, rot);
    mkBox(CHORD + 0.08, 0.075, 0.11, bx, 1.86, bz, woodDeep, rot);
  }
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    mkBox(0.26, 0.1, 0.1, Math.cos(a) * RC, 2.2, Math.sin(a) * RC, woodDeep, a - Math.PI / 2);
  }

  // railings on three sides (front stays open)
  function makeRail(len: number) {
    const rail = new THREE.Group();
    const addB = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      rail.add(m);
    };
    // fine dark-maroon lattice: slim rails + slender two-tier balusters (reference pavilion)
    addB(len, 0.045, 0.06, 0, 0.13, 0, woodDeep); // bottom rail
    addB(len, 0.04, 0.055, 0, 0.47, 0, woodDeep); // mid rail
    addB(len, 0.055, 0.075, 0, 0.79, 0, woodDeep); // slim top rail
    const n = Math.max(4, Math.round(len / 0.16));
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + (i / n) * len;
      addB(0.026, 0.3, 0.034, x, 0.3, 0, woodDeep); // lower balusters
      addB(0.026, 0.26, 0.034, x, 0.63, 0, woodDeep); // upper frieze slats
    }
    return rail;
  }
  const RAIL_R = BEAM_R;
  for (let k = 0; k < 8; k++) {
    if (k === 0) continue; // the π/4 flat stays open toward the stair
    const a = Math.PI / 4 + (k * Math.PI) / 4;
    const rail = makeRail(CHORD * 0.98);
    rail.position.set(Math.cos(a) * RAIL_R, 0, Math.sin(a) * RAIL_R);
    rail.rotation.y = a - Math.PI / 2;
    g.add(rail);
  }

  // low bench-like inner platform under the pavilion
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.03, 8), stoneWarm);
  deck.position.y = 0.016;
  deck.rotation.y = Math.PI / 8;
  deck.receiveShadow = true;
  g.add(deck);

  /* ---------------- roof ---------------- */
  const E = 2.44;
  const EAVE_Y = 2.16;
  const APEX_Y = 3.72;
  const LIFT = 0.85;

  // octagon: corners at π/8 + k·π/4, flats facing k·π/4 (one flat faces the stair)
  const cornerWeight = (phi: number) => Math.pow(Math.abs(Math.sin(4 * phi)), 2.3);
  const octRadius = (phi: number) => {
    let m = phi % (Math.PI / 4);
    if (m < 0) m += Math.PI / 4;
    const d = m > Math.PI / 8 ? m - Math.PI / 4 : m;
    return E / Math.cos(d);
  };

  const NT = 18;
  const NA = 144;
  const tMin = 0.035;
  const roofGeo = new THREE.BufferGeometry();
  const vCount = (NT + 1) * NA;
  const pos = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const cRoofDark = new THREE.Color("#161b26");
  const cRoofLight = new THREE.Color("#59637a");
  const cTmp = new THREE.Color();
  const roofPoint = (phi: number, t: number, target: THREE.Vector3) => {
    const cw = cornerWeight(phi);
    const r = octRadius(phi) * t * (1 + 0.13 * cw * t * t);
    const y = APEX_Y - (APEX_Y - EAVE_Y) * (1 - Math.pow(1 - t, 1.9)) + LIFT * cw * Math.pow(t, 4.0) - 0.075 * (1 - cw) * t * t * t;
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
      cTmp.copy(cRoofDark).lerp(cRoofLight, clamp(cw * t * 0.62 + tile * t * 0.09 + 0.05 * t, 0, 1));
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
  const eave = new THREE.Mesh(new THREE.TubeGeometry(eaveCurve, 220, 0.07, 5, true), roofTrim);
  eave.castShadow = true;
  g.add(eave);
  // slim inner trim, a little above the eave
  const midPts: THREE.Vector3[] = [];
  for (let i = 0; i < NA; i++) {
    const p = roofPoint((i / NA) * TAU, 0.93, new THREE.Vector3());
    p.x *= 0.985;
    p.z *= 0.985;
    p.y -= 0.03;
    midPts.push(p);
  }
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midPts, true), 200, 0.03, 4, true), roofTrim));

  // hip ridges and swept corner horns
  const hornTips: THREE.Vector3[] = [];
  for (let k = 0; k < 8; k++) {
    const phi = Math.PI / 8 + (k * Math.PI) / 4;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 20; j++) {
      const t = 0.06 + (1 - 0.06) * (j / 20);
      pts.push(roofPoint(phi, t, new THREE.Vector3()).add(new THREE.Vector3(0, 0.045, 0)));
    }
    const ridge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, 0.058, 5, false), roofTrim);
    ridge.castShadow = true;
    g.add(ridge);

    // long slender horn sweeping up off the corner (reference flying eave)
    const tip = roofPoint(phi, 1, new THREE.Vector3());
    const outDir = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi)).normalize();
    const hornGeo = new THREE.ConeGeometry(0.13, 0.7, 6);
    hornGeo.scale(1, 1, 0.58);
    hornGeo.translate(0, 0.35, 0);
    const horn = new THREE.Mesh(hornGeo, hornMat);
    horn.position.copy(tip).addScaledVector(outDir, 0.08).add(new THREE.Vector3(0, 0.02, 0));
    const axis = outDir.clone().multiplyScalar(0.66).add(new THREE.Vector3(0, 1, 0)).normalize();
    horn.quaternion.setFromUnitVectors(UP, axis);
    horn.castShadow = true;
    g.add(horn);
    hornTips.push(horn.position.clone().addScaledVector(axis, 0.7));
  }

  // ceiling ribs radiating from the lantern to the corners — they ride just
  // under the roof surface so they never break through the tiles
  for (let k = 0; k < 8; k++) {
    const phi = Math.PI / 8 + (k * Math.PI) / 4;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 16; j++) {
      const t = 0.1 + (0.95 - 0.1) * (j / 16);
      pts.push(roofPoint(phi, t, new THREE.Vector3()).add(new THREE.Vector3(0, -0.075, 0)));
    }
    const rib = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.036, 5, false),
      woodBeam
    );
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
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), metalMat);
  orb.position.y = APEX_Y - 0.05 + 0.345;
  g.add(orb);
  const orb2 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), metalMat);
  orb2.position.y = APEX_Y - 0.05 + 0.98;
  g.add(orb2);

  // little hanging bells at the corners
  const bells: { pivot: THREE.Group; phase: number }[] = [];
  for (let k = 0; k < 4; k++) {
    const tip = ringPts[(Math.round(((Math.PI / 8 + (k * Math.PI) / 2) / TAU) * NA) + NA * 4) % NA];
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
    // pale stone sidewall segments flanking every step (reference: clean stair with stone cheeks)
    for (const s of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, segLen / steps + 0.09), s > 0 ? stonePlain : stoneWarm);
      curb.position.set(
        p.x + Math.cos(heading) * s * (STAIR.width * 0.5 + 0.075),
        topY + 0.02,
        p.z - Math.sin(heading) * s * (STAIR.width * 0.5 + 0.075)
      );
      curb.rotation.y = heading;
      curb.castShadow = true;
      curb.receiveShadow = true;
      root.add(curb);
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
  const baseRoofCol = new THREE.Color("#05070d");
  const baseWoodRed = new THREE.Color("#b8402a");
  const baseWoodDeep = new THREE.Color("#8c3a22");
  const baseStonePlain = new THREE.Color("#b6b2a5");
  const baseStoneDark = new THREE.Color("#8a8880");
  const baseStoneWarm = new THREE.Color("#c4bda9");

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
  // Player interaction state: eave bells ring on click and settle; the
  // hanging paper lantern + garden stone lantern can be switched off/on.
  let bellRing = 0;
  let lanternsOn = true;
  let lastUpdateT = -1;
  function ringBells() {
    bellRing = 1;
  }
  function toggleLanterns() {
    lanternsOn = !lanternsOn;
    return lanternsOn;
  }

  function update(time: number, lantern: number, wind: number, lanternBoost = 0) {
    const dt = lastUpdateT < 0 ? 0 : clamp(time - lastUpdateT, 0, 0.05);
    lastUpdateT = time;
    if (bellRing > 0.001) bellRing *= Math.exp(-dt * 1.15);
    else bellRing = 0;
    const eff = lanternsOn ? 1 : 0;
    const lit = clamp(lantern, 0, 1.4);
    lanternMat.emissiveIntensity = 0.05 + (lit + lanternBoost * 0.7) * 1.35 * eff;
    glowMat.emissiveIntensity = 0.05 + (lit + lanternBoost * 0.85) * 1.1 * eff;
    pavLight.intensity = (lit + lanternBoost * 0.65) * 5.5 * eff;
    slLight.intensity = (lit + lanternBoost * 1.25) * 3.2 * eff;
    // Hanging lantern also catches the click impulse a little.
    hanger.rotation.z = Math.sin(time * 0.7) * 0.035 * wind + Math.sin(time * 6.4 + 0.4) * bellRing * 0.12;
    hanger.rotation.x = Math.sin(time * 0.55 + 1.3) * 0.025 * wind + Math.cos(time * 5.6) * bellRing * 0.08;
    for (const b of bells) {
      b.pivot.rotation.x =
        (Math.sin(time * 1.65 + b.phase) * 0.15 + Math.sin(time * 2.7 + b.phase * 2.0) * 0.05) * wind +
        Math.sin(time * 7.4 + b.phase) * bellRing * 0.46;
      b.pivot.rotation.z =
        Math.cos(time * 1.4 + b.phase * 1.3) * 0.11 * wind +
        Math.cos(time * 6.3 + b.phase * 1.3) * bellRing * 0.3;
    }
  }

  return { group: root, eaveCorners, ringBells, toggleLanterns, update, setWetness };
}
