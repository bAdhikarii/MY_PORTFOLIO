import * as THREE from "three";
import { ESTATE, GRASS_PALETTES, LEAF_DENSITY, LEAF_PALETTES, LEAF_SIZE_FACTOR } from "./config";
import {
  Rng,
  TAU,
  bladeGeometry,
  bladeTexture,
  clamp,
  fbm2,
  fbm3,
  lerp,
  leafTexture,
  noise2,
  smoothstep,
  softCircleTexture,
} from "./utils";

/**
 * The companion estate island: a full-scale sculpted garden island (13.4m × 9.2m)
 * featuring a two-story timber-and-plaster lakeside villa with an attached east
 * tea veranda wing, stone chimney with hearth smoke, a 9-step mossy stone garden
 * staircase lit by a stone lantern, a cove pier with a moored skiff and oars,
 * weathered mossy boulders, an east rocky headland, floating lily pads, and
 * multi-layered seasonal trees, shrubs, grass, and wildflowers.
 */

export interface EstateApi {
  group: THREE.Group;
  house: THREE.Group;
  terrain: THREE.Mesh;
  rocks: THREE.Mesh[];
  eaveCorners: THREE.Vector3[];
  update: (time: number, seasonW: number[], lantern: number, wind: number, wetness: number, growth?: number) => void;
}

interface LeafRec {
  x: number;
  y: number;
  z: number;
  q: THREE.Quaternion;
  size: number;
  color: number;
  retain: number;
  order: number;
  frost: number;
}

interface GrassRec {
  x: number;
  y: number;
  z: number;
  q: THREE.Quaternion;
  size: number;
  color: number;
  retain: number;
  order: number;
}

interface FlowerRec {
  x: number;
  y: number;
  z: number;
  s: number;
  rot: number;
  colorIdx: number;
  retain: number;
  order: number;
}

const RX = ESTATE.rx;
const RZ = ESTATE.rz;
const SNOW = new THREE.Color("#e9eff5");
const UP = new THREE.Vector3(0, 1, 0);

const EST_STAIR = {
  ax: -0.6,
  az: 1.45,
  bx: -6.15,
  bz: 8.15,
  top: ESTATE.houseY - 0.14,
  bottom: 0.36,
  width: 1.5,
  steps: 12,
} as const;

function estStairLocal(x: number, z: number) {
  const dx = EST_STAIR.bx - EST_STAIR.ax;
  const dz = EST_STAIR.bz - EST_STAIR.az;
  const len2 = dx * dx + dz * dz;
  const t = ((x - EST_STAIR.ax) * dx + (z - EST_STAIR.az) * dz) / len2;
  const px = EST_STAIR.ax + dx * clamp(t, 0, 1);
  const pz = EST_STAIR.az + dz * clamp(t, 0, 1);
  return { t, d: Math.hypot(x - px, z - pz) };
}

export function estateEdge(th: number) {
  return (
    1 +
    0.058 * Math.sin(th * 3 + 1.4) +
    0.04 * Math.sin(th * 5 - 0.8) +
    0.03 * Math.sin(th * 8 + 2.1) +
    0.018 * Math.sin(th * 13 - 0.6)
  );
}

export function estateHeight(x: number, z: number) {
  const nx = x / RX;
  const nz = z / RZ;
  const th = Math.atan2(nz, nx);
  const u = Math.hypot(nx, nz) / estateEdge(th);
  let h: number;
  if (u <= 1.08) {
    const q = Math.min(u, 1);
    h = ESTATE.peak * Math.pow(Math.max(0, 1 - Math.pow(q, 2.2)), 1.14);
    h -= 2.72 * smoothstep(0.9, 1.055, u);
    const env = smoothstep(0.15, 0.48, u) * (1 - smoothstep(0.86, 1.02, u));
    h += env * ((fbm2(x * 0.33 + 11.4, z * 0.33 - 4.7, 4) - 0.5) * 0.6 + (noise2(x * 1.3 + 5, z * 1.3 - 3) - 0.5) * 0.15);

    // Level the main villa terrace & connected east tea veranda terrace
    const dMain = Math.hypot((x - 0.0) * 0.82, z - ESTATE.houseZ);
    h = lerp(h, Math.max(h, ESTATE.houseY - 0.04), smoothstep(4.6, 2.5, dMain));
    const dWing = Math.hypot(x - 3.7, z - (ESTATE.houseZ + 0.15));
    h = lerp(h, Math.max(h, ESTATE.houseY - 0.08), smoothstep(3.1, 1.6, dWing));
  } else {
    h = -2.72;
  }

  // Carve a smooth corridor for the stepped garden path down to the cove pier
  const st = estStairLocal(x, z);
  if (st.t > -0.1 && st.t < 1.15) {
    const ramp = EST_STAIR.top - (EST_STAIR.top - EST_STAIR.bottom) * clamp(st.t, 0, 1) - 0.3;
    const corridor =
      smoothstep(1.36, 0.7, st.d) * smoothstep(-0.1, 0.03, st.t) * (1 - smoothstep(1.02, 1.15, st.t));
    h = lerp(h, ramp, corridor);
  }
  return h;
}

function canPlantEstate(x: number, z: number, margin = 0.25) {
  // Keep main villa & front porch clear
  if (x > -3.3 - margin && x < 3.2 + margin && z > ESTATE.houseZ - 2.4 - margin && z < ESTATE.houseZ + 2.8 + margin) {
    return false;
  }
  // Keep east tea veranda wing clear
  if (x >= 2.3 - margin && x < 5.6 + margin && z > ESTATE.houseZ - 1.8 - margin && z < ESTATE.houseZ + 2.1 + margin) {
    return false;
  }
  // Keep stepped path clear
  const st = estStairLocal(x, z);
  if (st.t > -0.08 && st.t < 1.12 && st.d < EST_STAIR.width * 0.5 + 0.28 + margin) return false;
  return true;
}

/* ------------------------------------------------------------------ */
/*  Chiselled mossy boulder builder (matching terrain.ts geology)      */
/* ------------------------------------------------------------------ */

const ROCK_DARK = new THREE.Color("#565f70");
const ROCK_MID = new THREE.Color("#808894");
const ROCK_LIGHT = new THREE.Color("#b4b9c0");
const ROCK_WARM = new THREE.Color("#91897d");
const MOSS_DARK = new THREE.Color("#3f5a22");
const MOSS_LIGHT = new THREE.Color("#82a041");
const _rc = new THREE.Color();
const _rc2 = new THREE.Color();

function estateRockGeometry(seed: number, sx: number, sy: number, sz: number, detail: number, rough: number) {
  const seg = detail <= 1 ? 14 : detail === 2 ? 22 : 28;
  const geo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const rng = new Rng(seed);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nn = fbm3(x * 1.5 + seed * 0.07, y * 1.5 + seed * 0.11, z * 1.5 - seed * 0.05, 3);
    const n2 = fbm3(x * 3.7 + seed * 0.13, y * 3.7 + 4.2, z * 3.7 - 1.7, 2);
    const n3 = fbm3(x * 7.5 - seed * 0.3, y * 7.5 + 1.2, z * 7.5 + 8.1, 2);
    const r = 1 + (nn - 0.5) * 0.6 * rough + (n2 - 0.5) * 0.34 * rough + (n3 - 0.5) * 0.1 * rough;
    const top = y > 0.35 ? 1 - (y - 0.35) * 0.24 : 1;
    const waist = 1 + 0.09 * Math.sin(y * 2.4 + seed);
    const facet =
      (Math.round(x * 1.6) / 1.6 - x) * 0.18 +
      (Math.round(y * 1.6) / 1.6 - y) * 0.12 +
      (Math.round(z * 1.6) / 1.6 - z) * 0.18;
    pos.setXYZ(
      i,
      (x * r + facet) * sx * top * waist,
      (y * r + facet * 0.8) * sy * (y < 0 ? 0.84 : 1),
      (z * r + facet) * sz * top * waist
    );
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = fbm3(x * 1.1 + seed, y * 1.1 + 8.3, z * 1.1 - 4.7, 3);
    _rc.copy(ROCK_DARK).lerp(ROCK_MID, smoothstep(0.25, 0.75, t));
    if (rng.next() > 0.35) _rc.lerp(ROCK_LIGHT, rng.range(0.05, 0.42) * (0.4 + t * 0.6));
    if (rng.next() > 0.72) _rc.lerp(ROCK_WARM, rng.range(0.05, 0.22));
    const ny = nrm.getY(i);
    const moss = smoothstep(0.3, 0.8, ny) * smoothstep(0.35, 0.7, fbm2(x * 2.4 + seed, z * 2.4 - seed * 0.3, 3));
    if (moss > 0.02) {
      _rc2.copy(MOSS_DARK).lerp(MOSS_LIGHT, fbm2(x * 5.1 + 2.0, z * 5.1 + seed, 2));
      _rc.lerp(_rc2, moss * 0.72);
    }
    colors[i * 3] = _rc.r;
    colors[i * 3 + 1] = _rc.g;
    colors[i * 3 + 2] = _rc.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function createEstate(detail = 1): EstateApi {
  const root = new THREE.Group();
  root.name = "house-island";
  root.position.set(ESTATE.x, 0, ESTATE.z);
  const rng = new Rng(20260318);

  /* ------------------------------ materials ------------------------------ */
  const plaster = new THREE.MeshStandardMaterial({ color: "#e6dcc4", roughness: 0.88 });
  const plasterBase = plaster.color.clone();
  const timber = new THREE.MeshStandardMaterial({ color: "#4a3026", roughness: 0.72 });
  const timberBase = timber.color.clone();
  const timberLight = new THREE.MeshStandardMaterial({ color: "#76503a", roughness: 0.7 });
  const stone = new THREE.MeshStandardMaterial({ color: "#7d8182", roughness: 0.94, flatShading: true });
  const stoneBase = stone.color.clone();
  const stoneDark = new THREE.MeshStandardMaterial({ color: "#666a6f", roughness: 0.95, flatShading: true });
  const pathStone = new THREE.MeshStandardMaterial({ color: "#989386", roughness: 0.94, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: "#324459", roughness: 0.5, metalness: 0.12 });
  const roofBase = roofMat.color.clone();
  const roofEdge = new THREE.MeshStandardMaterial({ color: "#1f2b3a", roughness: 0.46, metalness: 0.18 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: "#35585a", roughness: 0.72 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: "#ffd99a",
    emissive: new THREE.Color("#ffad55"),
    emissiveIntensity: 0.25,
    roughness: 0.32,
    metalness: 0.05,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: "#ffe0a6",
    emissive: new THREE.Color("#ff9f45"),
    emissiveIntensity: 0.3,
    roughness: 0.5,
  });
  const metal = new THREE.MeshStandardMaterial({ color: "#292d33", roughness: 0.4, metalness: 0.65 });
  const brass = new THREE.MeshStandardMaterial({ color: "#b4924f", roughness: 0.35, metalness: 0.7 });
  const dockMat = new THREE.MeshStandardMaterial({ color: "#725039", roughness: 0.86 });
  const dockBase = dockMat.color.clone();
  const boatMat = new THREE.MeshStandardMaterial({ color: "#6f3f2c", roughness: 0.68 });
  const boatInner = new THREE.MeshStandardMaterial({ color: "#2e211c", roughness: 0.9, side: THREE.DoubleSide });
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const barkDark = new THREE.Color("#241b16");
  const barkLight = new THREE.Color("#574231");
  const rockMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0, flatShading: true });
  const snowMaterial = new THREE.MeshStandardMaterial({ color: "#eef3f8", roughness: 0.86, metalness: 0 });

  const box = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    shadow = true
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  };

  const cylinder = (
    parent: THREE.Object3D,
    rt: number,
    rb: number,
    h: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    segments = 10
  ) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const beamBetween = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material) => {
    const delta = b.clone().sub(a);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 7), mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, delta.normalize());
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  function taperedTrunk(points: THREE.Vector3[], r0: number, r1: number, radial: number, tubular: number, seed: number) {
    const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
    const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    const bc = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ring = Math.floor(i / (radial + 1));
      const t = clamp(ring / tubular, 0, 1);
      curve.getPointAt(t, c);
      v.fromBufferAttribute(pos, i).sub(c);
      let r = lerp(r0, r1, Math.pow(t, 0.85));
      r *= 1 + 0.4 * Math.exp(-t * 12);
      v.multiplyScalar(r).add(c);
      pos.setXYZ(i, v.x, v.y, v.z);
      const side = (i % (radial + 1)) / radial;
      const sh = fbm2(t * 7.0 + seed, side * 3.1 + seed * 0.31, 2);
      bc.copy(barkDark).lerp(barkLight, clamp(0.2 + sh * 0.95 + t * 0.12, 0, 1));
      cols[i * 3] = bc.r;
      cols[i * 3 + 1] = bc.g;
      cols[i * 3 + 2] = bc.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, barkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }

  /* ------------------------------ island shell ------------------------------ */
  const rings = 62;
  const seg = 216;
  const uMax = 1.075;
  const count = rings * seg;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const baseCol = new Float32Array(count * 3);
  const mossMask = new Float32Array(count);
  const shade = new Float32Array(count);
  const snowMask = new Float32Array(count);
  const tmpColor = new THREE.Color();
  const tmpC2 = new THREE.Color();

  for (let j = 0; j < rings; j++) {
    const u = uMax * Math.pow((j + 1) / rings, 0.92);
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * TAU;
      const e = estateEdge(th);
      const x = Math.cos(th) * RX * e * u;
      const z = Math.sin(th) * RZ * e * u;
      const k = j * seg + i;
      positions[k * 3] = x;
      positions[k * 3 + 1] = estateHeight(x, z);
      positions[k * 3 + 2] = z;
    }
  }

  for (let k = 0; k < count; k++) {
    const x = positions[k * 3];
    const y = positions[k * 3 + 1];
    const z = positions[k * 3 + 2];
    const n1 = fbm2(x * 0.6 + 6.1, z * 0.6 - 5.2, 3);
    const n2 = fbm2(x * 1.65 - 2.3, z * 1.65 + 4.4, 3);

    if (y < -0.05) {
      tmpColor.set("#3a4232").lerp(tmpC2.set("#5e5c4a"), n1 * 0.7);
    } else if (y < 0.18 + n1 * 0.22) {
      tmpColor.set("#4a5238").lerp(tmpC2.set("#63604c"), n1);
    } else {
      tmpColor.set("#565a3a").lerp(tmpC2.set("#6f7350"), n2);
      tmpColor.lerp(tmpC2.set("#83785a"), smoothstep(0.6, 0.9, n1) * 0.35);
    }
    baseCol[k * 3] = tmpColor.r;
    baseCol[k * 3 + 1] = tmpColor.g;
    baseCol[k * 3 + 2] = tmpColor.b;

    const patch = smoothstep(0.36, 0.62, fbm2(x * 0.28 + 4.5, z * 0.28 - 3.9, 3));
    const m =
      smoothstep(0.06, 0.36, y + (n2 - 0.5) * 0.36) *
      clamp(0.62 + patch * 0.75, 0, 1) *
      (1 - smoothstep(0.93, 1.0, Math.hypot(x / RX, z / RZ)) * 0.35);
    mossMask[k] = m;
    shade[k] = clamp(fbm2(x * 0.88 - 5.1, z * 0.88 + 3.2, 3) * 1.25 - 0.1, 0, 1);
    snowMask[k] = smoothstep(0.28, 0.72, fbm2(x * 0.75 + 9.0, z * 0.75 - 6.0, 3));
  }

  const indices = new Uint32Array((rings - 1) * seg * 6);
  let ptr = 0;
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const ni = (i + 1) % seg;
      const a = j * seg + i;
      const b = (j + 1) * seg + i;
      const c = (j + 1) * seg + ni;
      const d = j * seg + ni;
      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = c;
      indices[ptr++] = b;
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  terrainGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  terrainGeo.setIndex(new THREE.BufferAttribute(indices, 1));
  terrainGeo.computeVertexNormals();
  terrainGeo.computeBoundingSphere();

  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.name = "house-island-terrain";
  terrain.receiveShadow = true;
  terrain.castShadow = true;
  terrain.frustumCulled = false;
  root.add(terrain);

  /* ------------------------------ boulders & rim mounds ------------------------------ */
  const rocks: THREE.Mesh[] = [];
  const snowItems: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }[] = [];
  const rimMounds: { attr: THREE.BufferAttribute; t: Float32Array; ys: Float32Array }[] = [];

  type RockSpec = {
    x: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    detail?: number;
    sink?: number;
    y?: number;
    rot?: number;
    rough?: number;
    tilt?: number;
  };

  const addRock = (spec: RockSpec, seed: number) => {
    const d = spec.detail ?? 2;
    const g = estateRockGeometry(seed, spec.sx, spec.sy, spec.sz, d, spec.rough ?? 1);
    const m = new THREE.Mesh(g, rockMaterial);
    const baseY = spec.y ?? estateHeight(spec.x, spec.z) + spec.sy * (1 - (spec.sink ?? 0.36));
    m.position.set(spec.x, baseY, spec.z);
    m.rotation.set(
      (rng.next() - 0.5) * (spec.tilt ?? 0.22),
      spec.rot ?? rng.range(0, TAU),
      (rng.next() - 0.5) * (spec.tilt ?? 0.22)
    );
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    rocks.push(m);

    if (spec.sy > 0.4 && baseY > 0.55) {
      snowItems.push({
        x: spec.x + (rng.next() - 0.5) * spec.sx * 0.24,
        y: baseY + spec.sy * 0.8,
        z: spec.z + (rng.next() - 0.5) * spec.sz * 0.24,
        sx: spec.sx * rng.range(0.55, 0.78),
        sy: spec.sy * rng.range(0.16, 0.24),
        sz: spec.sz * rng.range(0.55, 0.78),
        rot: rng.range(0, TAU),
      });
    }
    return m;
  };

  // Proud shoreline boulders anchoring the 30.0m × 20.6m island
  const shoreRocks: RockSpec[] = [
    { x: -12.2, z: 2.0, sx: 1.68, sy: 0.84, sz: 1.35, sink: 0.4 },
    { x: -9.6, z: 4.9, sx: 1.9, sy: 0.9, sz: 1.45, sink: 0.4 },
    { x: -2.8, z: 7.2, sx: 1.55, sy: 0.72, sz: 1.22, sink: 0.42 },
    { x: 1.6, z: 7.7, sx: 1.78, sy: 0.82, sz: 1.38, sink: 0.42 },
    { x: 5.9, z: 6.2, sx: 1.98, sy: 0.94, sz: 1.5, sink: 0.4 },
    { x: 9.9, z: 4.1, sx: 1.72, sy: 0.86, sz: 1.34, sink: 0.4 },
    { x: 12.8, z: 1.2, sx: 1.52, sy: 0.8, sz: 1.24, sink: 0.42 },
    { x: 11.9, z: -2.7, sx: 1.62, sy: 0.84, sz: 1.3, sink: 0.42 },
    { x: 8.3, z: -5.8, sx: 1.65, sy: 0.82, sz: 1.28, sink: 0.42 },
    { x: 3.5, z: -7.3, sx: 1.5, sy: 0.74, sz: 1.18, sink: 0.43 },
    { x: -2.0, z: -7.4, sx: 1.6, sy: 0.78, sz: 1.24, sink: 0.43 },
    { x: -7.6, z: -5.7, sx: 1.72, sy: 0.86, sz: 1.34, sink: 0.42 },
    { x: -11.7, z: -2.5, sx: 1.58, sy: 0.82, sz: 1.28, sink: 0.42 },
    { x: -13.2, z: -0.2, sx: 1.32, sy: 0.7, sz: 1.1, sink: 0.44 },
    { x: 3.9, z: 7.1, sx: 1.05, sy: 0.54, sz: 0.9, sink: 0.45 },
    { x: -0.7, z: 8.0, sx: 1.15, sy: 0.56, sz: 0.95, sink: 0.46 },
    { x: 8.0, z: 5.4, sx: 1.1, sy: 0.56, sz: 0.92, sink: 0.45 },
    { x: -8.3, z: 6.1, sx: 1.08, sy: 0.54, sz: 0.9, sink: 0.46 },
  ];
  shoreRocks.forEach((r, i) => addRock(r, 2100 + i * 7));

  // Mid-slope & garden boulders flanking the stairs and villa meadows
  const gardenRocks: RockSpec[] = [
    { x: -3.5, z: 2.2, sx: 1.02, sy: 0.56, sz: 0.86, sink: 0.36 },
    { x: 0.9, z: 3.2, sx: 1.15, sy: 0.62, sz: 0.94, sink: 0.36 },
    { x: 5.1, z: 2.8, sx: 1.22, sy: 0.64, sz: 0.98, sink: 0.36 },
    { x: 8.2, z: 1.6, sx: 1.28, sy: 0.68, sz: 1.04, sink: 0.38 },
    { x: -7.1, z: -0.9, sx: 1.25, sy: 0.65, sz: 1.0, sink: 0.38 },
    { x: -5.6, z: -3.6, sx: 1.15, sy: 0.6, sz: 0.94, sink: 0.38 },
    { x: 6.6, z: -3.3, sx: 1.2, sy: 0.64, sz: 0.98, sink: 0.38 },
    { x: -9.4, z: 1.5, sx: 1.08, sy: 0.56, sz: 0.9, sink: 0.4 },
    { x: 2.8, z: 5.2, sx: 1.12, sy: 0.56, sz: 0.92, sink: 0.38 },
    { x: -5.2, z: 4.8, sx: 1.05, sy: 0.54, sz: 0.88, sink: 0.38 },
  ];
  gardenRocks.forEach((r, i) => addRock(r, 2500 + i * 5));

  // Dramatic 3-tiered east rocky headland crag (balances the main island's left scholar spire)
  const crag = { x: 11.1, z: -0.6 };
  const cragBase = estateHeight(crag.x, crag.z);
  addRock({ x: crag.x, z: crag.z, sx: 1.65, sy: 0.78, sz: 1.2, y: cragBase + 0.55, rot: 0.8, detail: 2, rough: 1.25, tilt: 0.12 }, 2901);
  const crag2 = addRock(
    { x: crag.x + 0.14, z: crag.z - 0.06, sx: 0.9, sy: 0.84, sz: 0.76, y: cragBase + 1.52, rot: 2.4, detail: 2, rough: 1.35, tilt: 0.2 },
    2902
  );
  crag2.rotation.z -= 0.14;
  const crag3 = addRock(
    { x: crag.x - 0.04, z: crag.z + 0.05, sx: 0.48, sy: 0.52, sz: 0.42, y: cragBase + 2.34, rot: 1.1, detail: 1, rough: 1.4, tilt: 0.24 },
    2903
  );
  crag3.rotation.z += 0.18;

  // Seasonal mossy rim mounds softening the waterline around the entire island
  for (let i = 0; i < 48; i++) {
    const th = (i / 48) * TAU + rng.range(-0.045, 0.045);
    const e = estateEdge(th);
    const u = rng.range(0.865, 0.995);
    const x = Math.cos(th) * RX * e * u;
    const z = Math.sin(th) * RZ * e * u;
    const st = estStairLocal(x, z);
    if (st.d < 1.85 && st.t > -0.05 && st.t < 1.45) continue;
    const y = Math.max(estateHeight(x, z), -0.08);
    const rad = rng.range(0.48, 0.98);
    const g = estateRockGeometry(3100 + i * 3, rad, rad * rng.range(0.5, 0.85), rad * rng.range(0.7, 1.0), 1, 1.25);
    const cAttr = g.attributes.color as THREE.BufferAttribute;
    const tv = new Float32Array(cAttr.count);
    const ys = new Float32Array(cAttr.count);
    for (let k = 0; k < cAttr.count; k++) {
      tv[k] = rng.next();
      ys[k] = cAttr.getY(k);
    }
    cAttr.setUsage(THREE.DynamicDrawUsage);
    rimMounds.push({ attr: cAttr, t: tv, ys });
    const m = new THREE.Mesh(g, rockMaterial);
    m.position.set(x, y + rad * 0.2, z);
    m.scale.y = 0.85;
    m.receiveShadow = true;
    m.castShadow = false;
    root.add(m);
  }

  // Winter snow caps on proud boulders
  const snowCapGeo = new THREE.IcosahedronGeometry(1, 1);
  const snowCapMesh = new THREE.InstancedMesh(snowCapGeo, snowMaterial, Math.max(1, snowItems.length));
  snowCapMesh.frustumCulled = false;
  snowCapMesh.receiveShadow = true;
  root.add(snowCapMesh);
  const snowDummy = new THREE.Object3D();

  // Floating lily pads & pink lotus blossoms in the sheltered cove
  const padGeo = new THREE.CircleGeometry(1, 18, 0.28, TAU - 0.56);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({ color: "#4c6a37", roughness: 0.82, side: THREE.DoubleSide });
  const padCount = 16;
  const pads = new THREE.InstancedMesh(padGeo, padMat, padCount);
  pads.frustumCulled = false;
  pads.receiveShadow = true;
  root.add(pads);
  const padData: { x: number; z: number; s: number; ph: number; rot: number }[] = [];
  for (let i = 0; i < padCount; i++) {
    const th = rng.range(0, TAU);
    const er = rng.range(1.08, 1.21);
    const e = estateEdge(th);
    let x = Math.cos(th) * RX * e * er;
    let z = Math.sin(th) * RZ * e * er;
    if (Math.hypot(x - EST_STAIR.bx, z - EST_STAIR.bz) < 2.4) z += 2.2;
    padData.push({ x, z, s: rng.range(0.22, 0.48), ph: rng.range(0, TAU), rot: rng.range(0, TAU) });
  }
  const lotusMat = new THREE.MeshStandardMaterial({ color: "#f3b5c8", roughness: 0.6, emissive: "#7a3a50", emissiveIntensity: 0.12 });
  const lotusCore = new THREE.MeshStandardMaterial({ color: "#ffd36e", roughness: 0.6 });
  const lotuses: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const d = padData[(i * 4) % padCount];
    const lg = new THREE.Group();
    const petals = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.11, 7, 1, true), lotusMat);
    petals.position.y = 0.06;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), lotusCore);
    core.position.y = 0.11;
    lg.add(petals, core);
    lg.position.set(d.x + 0.05, 0.07, d.z + 0.05);
    lg.scale.setScalar(d.s * 1.8);
    root.add(lg);
    lotuses.push(lg);
  }

  /* ------------------------------ grand lakeside villa & tea wing ------------------------------ */
  const house = new THREE.Group();
  house.name = "lake-house";
  house.position.set(0, ESTATE.houseY, ESTATE.houseZ);
  house.rotation.y = -0.1;
  root.add(house);

  // Broad stone masonry terrace supporting both the main villa and the east tea wing
  const terrace = cylinder(root, 3.65, 3.9, 0.48, 0.2, ESTATE.houseY - 0.22, ESTATE.houseZ + 0.1, stoneDark, 10);
  terrace.rotation.y = Math.PI / 10;
  box(house, 5.7, 0.36, 4.25, 0, 0.18, 0, stone);
  box(house, 5.2, 3.05, 3.7, 0, 1.86, 0, plaster);

  // Exposed structural cedar timber frame on main villa
  for (const x of [-2.58, -0.88, 0.88, 2.58]) {
    for (const z of [-1.83, 1.83]) box(house, 0.15, 3.1, 0.15, x, 1.86, z, timber);
  }
  for (const y of [0.38, 1.96, 3.3]) {
    box(house, 5.36, 0.14, 0.15, 0, y, 1.84, timber);
    box(house, 5.36, 0.14, 0.15, 0, y, -1.84, timber);
    box(house, 0.15, 0.14, 3.82, 2.6, y, 0, timber);
    box(house, 0.15, 0.14, 3.82, -2.6, y, 0, timber);
  }
  for (const x of [-2.59, 2.59]) {
    for (const z of [-0.92, 0.92]) box(house, 0.13, 3.05, 0.13, x, 1.86, z, timber);
  }
  for (const x of [-2.56, 2.56]) {
    beamBetween(house, new THREE.Vector3(x, 2.68, 1.84), new THREE.Vector3(x * 0.82, 3.3, 1.84), 0.06, timber);
    beamBetween(house, new THREE.Vector3(x, 2.68, -1.84), new THREE.Vector3(x * 0.82, 3.3, -1.84), 0.06, timber);
  }

  const makeWindow = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY = 0,
    shutters = true
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, h), windowMat);
    glow.position.z = 0.012;
    g.add(glow);
    box(g, w + 0.16, 0.075, 0.075, 0, h / 2 + 0.035, 0.035, timber, false);
    box(g, w + 0.16, 0.075, 0.075, 0, -h / 2 - 0.035, 0.035, timber, false);
    box(g, 0.075, h + 0.14, 0.075, -w / 2 - 0.035, 0, 0.035, timber, false);
    box(g, 0.075, h + 0.14, 0.075, w / 2 + 0.035, 0, 0.035, timber, false);
    box(g, 0.045, h, 0.055, 0, 0, 0.04, timber, false);
    box(g, w, 0.045, 0.055, 0, 0, 0.04, timber, false);
    box(g, w + 0.28, 0.09, 0.22, 0, -h / 2 - 0.11, 0.07, stone, false);
    if (shutters) {
      const sl = box(g, w * 0.34, h + 0.08, 0.07, -w * 0.75, 0, 0.015, shutterMat, false);
      const sr = box(g, w * 0.34, h + 0.08, 0.07, w * 0.75, 0, 0.015, shutterMat, false);
      for (const s of [sl, sr]) {
        for (let k = -2; k <= 2; k++) box(s, w * 0.3, 0.025, 0.025, 0, k * h * 0.14, 0.05, timberLight, false);
      }
    }
    parent.add(g);
    return g;
  };

  // Front facade windows & double garden doors
  for (const x of [-1.68, 1.68]) {
    makeWindow(house, x, 1.2, 1.866, 0.82, 0.9);
    makeWindow(house, x, 2.74, 1.866, 0.82, 0.82);
  }
  makeWindow(house, 0, 2.74, 1.866, 0.88, 0.82, 0, false);
  const door = makeWindow(house, 0, 1.14, 1.87, 0.96, 1.58, 0, false);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), brass);
  knob.position.set(0.3, -0.05, 0.09);
  door.add(knob);
  box(house, 1.65, 0.18, 0.85, 0, 0.3, 2.22, stone);
  box(house, 1.4, 0.15, 0.65, 0, 0.14, 2.68, pathStone);

  // West & rear windows
  makeWindow(house, -2.608, 1.3, -0.72, 0.74, 0.9, -Math.PI / 2);
  makeWindow(house, -2.608, 2.68, 0.72, 0.74, 0.8, -Math.PI / 2);
  makeWindow(house, 2.608, 2.68, -0.72, 0.74, 0.8, Math.PI / 2);
  makeWindow(house, -1.2, 2.6, -1.866, 0.86, 0.88, Math.PI);
  makeWindow(house, 1.2, 1.26, -1.866, 0.86, 0.88, Math.PI);

  // Second-floor front timber balcony
  box(house, 4.95, 0.14, 0.98, 0, 2.02, 2.28, timberLight);
  for (const x of [-2.28, -1.14, 0, 1.14, 2.28]) {
    box(house, 0.08, 0.76, 0.08, x, 2.42, 2.72, timber);
    beamBetween(house, new THREE.Vector3(x, 1.22, 1.84), new THREE.Vector3(x, 1.98, 2.64), 0.05, timber);
  }
  box(house, 4.98, 0.09, 0.095, 0, 2.8, 2.72, timber);
  box(house, 4.98, 0.068, 0.08, 0, 2.36, 2.72, timberLight);
  for (const x of [-2.42, 2.42]) {
    box(house, 0.085, 0.76, 0.085, x, 2.42, 1.86, timber);
    box(house, 0.085, 0.76, 0.085, x, 2.42, 2.72, timber);
    box(house, 0.095, 0.09, 0.94, x, 2.8, 2.29, timber);
  }

  // Main gable walls & broad ribbed slate roof
  const gableMat = plaster.clone();
  gableMat.side = THREE.DoubleSide;
  for (const x of [-2.6, 2.6]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([x, 3.38, -1.85, x, 3.38, 1.85, x, 4.82, 0], 3)
    );
    geo.computeVertexNormals();
    const gable = new THREE.Mesh(geo, gableMat);
    gable.castShadow = true;
    house.add(gable);
    beamBetween(house, new THREE.Vector3(x, 3.38, -1.85), new THREE.Vector3(x, 4.82, 0), 0.08, timber);
    beamBetween(house, new THREE.Vector3(x, 3.38, 1.85), new THREE.Vector3(x, 4.82, 0), 0.08, timber);
  }

  const roofWidth = 6.2;
  const roofRun = 2.48;
  const roofRise = 1.44;
  const slopeLen = Math.hypot(roofRun, roofRise);
  const slopeAngle = Math.atan2(roofRise, roofRun);
  for (const sign of [-1, 1]) {
    const slope = box(house, roofWidth, 0.14, slopeLen, 0, 4.1, sign * roofRun * 0.5, roofMat);
    slope.rotation.x = sign * slopeAngle;
    for (let i = 0; i < 17; i++) {
      const x = -roofWidth * 0.47 + (i / 16) * roofWidth * 0.94;
      const rib = box(house, 0.055, 0.055, slopeLen * 0.98, x, 4.18, sign * roofRun * 0.5, roofEdge, false);
      rib.rotation.x = sign * slopeAngle;
    }
    for (let j = 1; j < 6; j++) {
      const t = j / 6;
      const course = box(
        house,
        roofWidth * 0.98,
        0.026,
        0.036,
        0,
        4.82 - roofRise * t + 0.075,
        sign * roofRun * t,
        roofEdge,
        false
      );
      course.rotation.x = sign * slopeAngle;
    }
    box(house, roofWidth + 0.1, 0.15, 0.13, 0, 3.38, sign * roofRun, roofEdge);
  }
  const ridge = cylinder(house, 0.095, 0.095, roofWidth + 0.16, 0, 4.86, 0, roofEdge, 10);
  ridge.rotation.z = Math.PI / 2;
  for (const x of [-roofWidth / 2, roofWidth / 2]) {
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.36, 7), roofEdge);
    finial.position.set(x, 5.0, 0);
    house.add(finial);
  }

  // Prominent front dormer window
  const dormer = new THREE.Group();
  dormer.position.set(-1.12, 4.08, 1.46);
  house.add(dormer);
  box(dormer, 1.18, 0.94, 0.82, 0, 0, 0, plaster);
  const dormerGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.58), windowMat);
  dormerGlow.position.set(0, 0.02, 0.422);
  dormer.add(dormerGlow);
  for (const x of [-0.38, 0.38]) box(dormer, 0.07, 0.74, 0.07, x, 0.02, 0.45, timber, false);
  box(dormer, 0.86, 0.065, 0.07, 0, 0.33, 0.45, timber, false);
  box(dormer, 0.86, 0.065, 0.07, 0, -0.29, 0.45, timber, false);
  box(dormer, 0.048, 0.58, 0.055, 0, 0.02, 0.46, timber, false);
  for (const sign of [-1, 1]) {
    const dr = box(dormer, 1.5, 0.095, 0.8, 0, 0.57, sign * 0.3, roofMat);
    dr.rotation.x = sign * 0.55;
  }
  box(dormer, 1.56, 0.085, 0.095, 0, 0.79, 0, roofEdge);

  /* ---------------- Connected East Tea Veranda Wing ---------------- */
  const wing = new THREE.Group();
  wing.position.set(3.85, 0, 0.18);
  house.add(wing);
  box(wing, 2.75, 0.34, 2.95, 0, 0.17, 0, stone);
  // Cozy shoji-window inner tea room + open front veranda deck
  box(wing, 1.9, 1.88, 1.9, -0.35, 1.28, -0.36, plaster);
  makeWindow(wing, -0.25, 1.28, 0.6, 1.12, 1.02, 0, false);
  makeWindow(wing, 0.61, 1.28, -0.36, 0.96, 1.0, Math.PI / 2, false);
  // Veranda deck & colonnade posts
  box(wing, 2.62, 0.1, 2.78, 0, 0.38, 0, timberLight);
  for (const [px, pz] of [
    [1.18, 1.24],
    [1.18, -1.24],
    [-1.18, 1.24],
  ] as const) {
    box(wing, 0.12, 1.88, 0.12, px, 1.32, pz, timber);
  }
  // Low veranda railing & tea table
  box(wing, 2.42, 0.075, 0.08, 0, 0.92, 1.24, timber);
  box(wing, 0.08, 0.075, 2.48, 1.18, 0.92, 0, timber);
  box(wing, 0.66, 0.28, 0.46, 0.52, 0.56, 0.56, timber);
  cylinder(wing, 0.07, 0.055, 0.12, 0.48, 0.76, 0.55, brass, 8);
  // Pitched slate roof over the tea wing
  const wingSlope = box(wing, 3.05, 0.12, 3.35, 0.08, 2.46, 0, roofMat);
  wingSlope.rotation.z = -0.24;
  for (let i = 0; i < 9; i++) {
    const z = -1.48 + (i / 8) * 2.96;
    const rib = box(wing, 3.02, 0.048, 0.048, 0.08, 2.53, z, roofEdge, false);
    rib.rotation.z = -0.24;
  }

  // Stone chimney & lazy hearth smoke
  box(house, 0.64, 2.05, 0.68, 1.75, 4.25, -0.72, stone);
  box(house, 0.78, 0.15, 0.82, 1.75, 5.32, -0.72, stone);
  box(house, 0.44, 0.09, 0.46, 1.75, 5.43, -0.72, metal);

  const smokeCount = 22;
  const smokeGeo = new THREE.BufferGeometry();
  const smokePos = new Float32Array(smokeCount * 3);
  const smokePhase = Array.from({ length: smokeCount }, () => rng.next());
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: softCircleTexture(),
    color: "#dbd8d1",
    size: 0.68,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  root.add(smoke);
  house.updateMatrix();
  const smokeBase = new THREE.Vector3(1.75, 5.48, -0.72).applyMatrix4(house.matrix);

  // Warm interior, porch, and tea-wing lights + hanging lanterns
  const houseLight = new THREE.PointLight("#ffb15c", 0, 18, 2);
  houseLight.position.set(0.4, 2.1, 1.6);
  house.add(houseLight);
  const porchLight = new THREE.PointLight("#ffc176", 0, 10, 2);
  porchLight.position.set(1.2, 2.0, 2.7);
  house.add(porchLight);

  const porchLanterns: THREE.Group[] = [];
  for (const [lx, ly, lz] of [
    [-2.05, 2.2, 2.12],
    [2.05, 2.2, 2.12],
    [4.95, 1.98, 1.38],
  ] as const) {
    const g = new THREE.Group();
    g.position.set(lx, ly, lz);
    cylinder(g, 0.025, 0.025, 0.28, 0, 0.22, 0, metal, 6);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.28, 8), lanternMat);
    g.add(lamp);
    cylinder(g, 0.14, 0.14, 0.045, 0, 0.16, 0, metal, 8);
    cylinder(g, 0.13, 0.11, 0.04, 0, -0.16, 0, metal, 8);
    house.add(g);
    porchLanterns.push(g);
  }

  /* ---------------- Stepped Stone Staircase, Garden Lantern & Cove Pier ---------------- */
  const stSteps = EST_STAIR.steps;
  const stStepH = (EST_STAIR.top - EST_STAIR.bottom) / stSteps;
  const stDx = EST_STAIR.bx - EST_STAIR.ax;
  const stDz = EST_STAIR.bz - EST_STAIR.az;
  const stLen = Math.hypot(stDx, stDz);
  const stHeading = Math.atan2(stDx, stDz);
  for (let i = 0; i < stSteps; i++) {
    const t = (i + 0.5) / stSteps;
    const px = lerp(EST_STAIR.ax, EST_STAIR.bx, t);
    const pz = lerp(EST_STAIR.az, EST_STAIR.bz, t);
    const topY = EST_STAIR.top - (i + 1) * stStepH + 0.02;
    const step = box(root, EST_STAIR.width, 0.15, stLen / stSteps + 0.08, px, topY - 0.075, pz, pathStone);
    step.rotation.y = stHeading;
    if (i % 2 === 0) {
      for (const s of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), s > 0 ? stone : stoneDark);
        cheek.position.set(
          px + Math.cos(stHeading) * s * (EST_STAIR.width * 0.5 + 0.16),
          topY - 0.16,
          pz - Math.sin(stHeading) * s * (EST_STAIR.width * 0.5 + 0.16)
        );
        cheek.scale.set(1.05, 0.72, 1.1);
        cheek.rotation.set(rng.range(0, 2), stHeading + rng.range(-0.3, 0.3), rng.range(0, 1));
        cheek.castShadow = true;
        cheek.receiveShadow = true;
        root.add(cheek);
      }
    }
  }

  // Stone garden lantern beside the stepped path
  const gardenLantern = new THREE.Group();
  const glx = -2.35;
  const glz = 3.65;
  gardenLantern.position.set(glx, estateHeight(glx, glz) - 0.02, glz);
  cylinder(gardenLantern, 0.25, 0.32, 0.16, 0, 0.08, 0, stoneDark, 7);
  cylinder(gardenLantern, 0.1, 0.13, 0.58, 0, 0.45, 0, stone, 7);
  cylinder(gardenLantern, 0.25, 0.18, 0.09, 0, 0.78, 0, pathStone, 6);
  box(gardenLantern, 0.28, 0.24, 0.28, 0, 0.94, 0, timber);
  box(gardenLantern, 0.21, 0.18, 0.21, 0, 0.94, 0, lanternMat, false);
  const glRoof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.24, 4), stoneDark);
  glRoof.position.y = 1.18;
  glRoof.rotation.y = Math.PI / 4;
  glRoof.castShadow = true;
  gardenLantern.add(glRoof);
  root.add(gardenLantern);

  // Waterfront wooden pier in the sheltered front-left cove (faces the channel!)
  const dock = new THREE.Group();
  dock.position.set(EST_STAIR.bx - 0.15, 0.34, EST_STAIR.bz + 0.15);
  dock.rotation.y = Math.atan2(-2.2, 3.6);
  root.add(dock);
  for (let i = 0; i < 16; i++) {
    const plank = box(dock, 1.48, 0.11, 0.3, 0, 0, i * 0.33, dockMat);
    plank.rotation.y = rng.range(-0.016, 0.016);
  }
  for (const x of [-0.66, 0.66]) {
    box(dock, 0.12, 0.15, 5.25, x, -0.12, 2.45, timber);
    for (const z of [0.2, 1.65, 3.15, 4.7]) cylinder(dock, 0.09, 0.11, 1.75, x, -0.82, z, timber, 8);
  }
  const dockLantern = new THREE.Group();
  dockLantern.position.set(-0.58, 0.76, 4.78);
  cylinder(dockLantern, 0.045, 0.055, 1.2, 0, -0.36, 0, timber, 7);
  box(dockLantern, 0.29, 0.35, 0.29, 0, 0.29, 0, lanternMat, false);
  box(dockLantern, 0.38, 0.07, 0.38, 0, 0.5, 0, metal);
  box(dockLantern, 0.35, 0.06, 0.35, 0, 0.09, 0, metal);
  dock.add(dockLantern);

  // Moored wooden skiff with oars resting across the thwarts & catenary mooring rope
  dock.updateMatrix();
  const cleatPos = new THREE.Vector3(0.62, 0.12, 4.45).applyMatrix4(dock.matrix);
  const boat = new THREE.Group();
  boat.position.set(cleatPos.x + 1.05, 0.06, cleatPos.z + 0.15);
  boat.rotation.y = dock.rotation.y + 0.12;
  root.add(boat);
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10), boatMat);
  hull.scale.set(0.68, 0.32, 1.58);
  hull.position.y = 0.13;
  hull.castShadow = true;
  boat.add(hull);
  const cavity = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), boatInner);
  cavity.scale.set(0.55, 0.21, 1.36);
  cavity.position.y = 0.29;
  boat.add(cavity);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.058, 6, 28), timberLight);
  rim.scale.set(0.68, 1.58, 1);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.34;
  boat.add(rim);
  for (const z of [-0.76, 0, 0.76]) box(boat, 1.08, 0.08, 0.23, 0, 0.36, z, dockMat);
  for (const s of [-1, 1]) {
    const oar = box(boat, 0.06, 0.04, 1.85, s * 0.26, 0.41, -0.1, timberLight, false);
    oar.rotation.y = s * 0.08;
  }
  const bowPos = new THREE.Vector3(boat.position.x - 0.35, 0.36, boat.position.z - 0.15);
  const ropeMid = cleatPos.clone().lerp(bowPos, 0.5).add(new THREE.Vector3(0, -0.14, 0));
  const ropeGeo = new THREE.BufferGeometry().setFromPoints([cleatPos, ropeMid, bowPos]);
  root.add(new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: "#9a8060" })));

  /* ------------------------------ sculpted trees, shrubs, grass & flowers ------------------------------ */
  const leaves: LeafRec[] = [];
  const leafRng = new Rng(77123);
  const qTmp = new THREE.Quaternion();
  const qTmp2 = new THREE.Quaternion();
  const dir = new THREE.Vector3();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const addCanopy = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, n: number) => {
    for (let i = 0; i < Math.round(n * detail * 1.45); i++) {
      leafRng.unit(dir);
      dir.y = dir.y * 0.85 + 0.14;
      dir.normalize();
      const rad = 0.38 + 0.62 * Math.cbrt(leafRng.next());
      qTmp.setFromUnitVectors(UP, dir);
      qTmp.multiply(qTmp2.setFromAxisAngle(UP, leafRng.range(0, TAU)));
      leaves.push({
        x: cx + dir.x * rx * rad,
        y: cy + dir.y * ry * rad,
        z: cz + dir.z * rz * rad,
        q: qTmp.clone(),
        size: leafRng.range(0.28, 0.48),
        color: leafRng.int(0, 4),
        retain: leafRng.next(),
        order: leafRng.next() * 0.6,
        frost: leafRng.next(),
      });
    }
  };

  // 1. Grand sculptural guardian tree behind the villa's west gable
  {
    const bx = -4.35;
    const bz = -1.85;
    const by = estateHeight(bx, bz) - 0.08;
    taperedTrunk(
      [V(bx, by, bz), V(-4.75, by + 1.45, -1.75), V(-5.25, by + 2.75, -1.55), V(-5.1, by + 3.95, -1.35), V(-4.45, by + 4.85, -1.15)],
      0.5,
      0.19,
      8,
      22,
      4.1
    );
    taperedTrunk([V(-5.1, by + 3.85, -1.35), V(-6.25, by + 4.45, -1.05), V(-7.2, by + 4.75, -0.8)], 0.2, 0.065, 6, 14, 5.3);
    taperedTrunk([V(-4.85, by + 4.15, -1.28), V(-3.8, by + 4.95, -1.2), V(-2.85, by + 5.35, -1.1)], 0.18, 0.06, 6, 14, 6.7);
    taperedTrunk([V(-5.0, by + 3.95, -1.4), V(-5.25, by + 4.7, -2.35), V(-5.5, by + 5.05, -2.95)], 0.17, 0.055, 6, 12, 7.9);

    addCanopy(-4.45, by + 5.35, -1.15, 1.75, 1.05, 1.45, 420);
    addCanopy(-6.85, by + 4.9, -0.85, 1.5, 0.95, 1.25, 340);
    addCanopy(-3.05, by + 5.55, -1.1, 1.35, 0.88, 1.15, 290);
    addCanopy(-5.45, by + 5.15, -2.65, 1.35, 0.85, 1.15, 270);
    addCanopy(-5.55, by + 4.45, -0.25, 1.3, 0.82, 1.1, 250);
  }

  // Helper for sculpted secondary garden trees
  const addGardenTree = (
    bx: number,
    bz: number,
    h: number,
    leanX: number,
    leanZ: number,
    spread: number,
    seed: number
  ) => {
    const by = estateHeight(bx, bz) - 0.06;
    const mid = V(bx + leanX * 0.45, by + h * 0.52, bz + leanZ * 0.45);
    const top = V(bx + leanX, by + h * 0.88, bz + leanZ);
    taperedTrunk([V(bx, by, bz), mid, top], 0.25, 0.075, 7, 16, seed);
    taperedTrunk([mid, V(top.x + spread * 0.58, by + h * 0.78, top.z - 0.2)], 0.12, 0.045, 5, 10, seed + 1.7);
    taperedTrunk([mid, V(top.x - spread * 0.52, by + h * 0.74, top.z + 0.25)], 0.11, 0.04, 5, 10, seed + 3.1);
    addCanopy(top.x, by + h * 0.96, top.z, spread, spread * 0.66, spread * 0.86, 360);
    addCanopy(top.x + spread * 0.62, by + h * 0.8, top.z - 0.2, spread * 0.68, spread * 0.5, spread * 0.62, 180);
    addCanopy(top.x - spread * 0.56, by + h * 0.76, top.z + 0.25, spread * 0.65, spread * 0.48, spread * 0.6, 170);
  };

  addGardenTree(8.35, -2.25, 4.1, 0.5, 0.15, 1.72, 19.2); // East crag tree
  addGardenTree(3.15, -4.95, 3.85, -0.25, 0.2, 1.6, 31.4); // Rear ridge tree
  addGardenTree(-8.45, 1.95, 3.45, -0.45, 0.25, 1.48, 43.8); // West cove tree
  addGardenTree(6.95, 3.55, 3.2, 0.35, 0.25, 1.38, 57.1); // South-east meadow tree

  // Lush perimeter & courtyard shrubs (leaving house facade and stair open)
  const shrubSpots: [number, number, number, number, number, number][] = [
    [-10.2, -1.8, 1.38, 0.9, 1.18, 190],
    [-8.8, 4.1, 1.28, 0.85, 1.12, 175],
    [-6.6, -4.5, 1.32, 0.86, 1.14, 180],
    [-1.6, -5.6, 1.42, 0.92, 1.2, 195],
    [6.2, -4.9, 1.32, 0.86, 1.12, 180],
    [9.8, 1.8, 1.32, 0.88, 1.14, 185],
    [8.9, 3.9, 1.22, 0.8, 1.06, 165],
    [4.8, 5.2, 1.32, 0.86, 1.12, 180],
    [1.8, 5.7, 1.28, 0.82, 1.08, 175],
    [-2.0, 6.0, 1.22, 0.78, 1.04, 165],
    [-3.8, 2.8, 1.08, 0.72, 0.95, 145],
    [2.6, 2.9, 1.05, 0.7, 0.92, 140],
    [6.4, 1.4, 1.12, 0.74, 0.98, 150],
    [-11.2, 0.7, 1.22, 0.8, 1.06, 160],
    [10.4, -3.3, 1.22, 0.8, 1.04, 160],
    [0.5, 6.6, 1.12, 0.72, 0.98, 150],
    [-4.8, 6.6, 1.08, 0.7, 0.94, 145],
    [7.2, 5.0, 1.12, 0.72, 0.96, 145],
  ];
  for (const [sx, sz, rx, ry, rz, cnt] of shrubSpots) {
    if (!canPlantEstate(sx, sz, 0.05)) continue;
    const h = estateHeight(sx, sz);
    if (h < 0.15) continue;
    addCanopy(sx, h + ry * 0.5 + 0.05, sz, rx, ry, rz, cnt);
  }

  const leafGeo = new THREE.PlaneGeometry(0.4, 0.88, 1, 2);
  leafGeo.translate(0, 0.44, 0);
  const estateTime = { value: 0 };
  const estateWind = { value: 1 };
  const leafMat = new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide });
  leafMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = estateTime;
    shader.uniforms.uWind = estateWind;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 estateOrigin = instanceMatrix[3].xyz;
          float estatePhase = dot(estateOrigin.xz, vec2(0.39, 0.23));
          float sway = sin(uTime * 1.28 + estatePhase) * 0.6 + sin(uTime * 2.3 + estatePhase * 1.8 + position.y * 2.0) * 0.3;
          transformed.x += sway * uWind * 0.052 * position.y;
          transformed.z += cos(uTime * 1.06 + estatePhase) * uWind * 0.024 * position.y;
        #endif`
      );
  };
  leafMat.customProgramCacheKey = () => "estate-leaves-v2";
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, leaves.length));
  leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  leafMesh.frustumCulled = false;
  leafMesh.castShadow = false;
  root.add(leafMesh);

  // Lush wind-blown meadow grass (~2,200 blades)
  const grass: GrassRec[] = [];
  const grassTarget = Math.round(2650 * detail);
  let attempts = 0;
  while (grass.length < grassTarget && attempts < 16000) {
    attempts++;
    const x = rng.range(-RX, RX);
    const z = rng.range(-RZ, RZ);
    const r = Math.hypot(x / RX, z / RZ);
    if (r > 0.95) continue;
    const y = estateHeight(x, z);
    if (y < 0.24) continue;
    if (!canPlantEstate(x, z, 0.08)) continue;
    const dens = 0.55 + 0.45 * fbm2(x * 0.5 + 7.1, z * 0.5 - 3.3, 2);
    if (rng.next() > dens) continue;
    const q = new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, TAU));
    q.multiply(qTmp2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), rng.range(-0.26, 0.26)));
    q.multiply(qTmp2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), rng.range(-0.26, 0.26)));
    grass.push({
      x,
      y: y - 0.02,
      z,
      q,
      size: rng.range(0.42, 0.96),
      color: rng.int(0, 4),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }
  const grassMat = new THREE.MeshLambertMaterial({ map: bladeTexture(), alphaTest: 0.22, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = estateTime;
    shader.uniforms.uWind = estateWind;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 estateGrassOrigin = instanceMatrix[3].xyz;
          float estateGrassPhase = dot(estateGrassOrigin.xz, vec2(0.29, 0.17));
          float gw = sin(uTime * 1.7 + estateGrassPhase) * 0.6 + sin(uTime * 2.85 + estateGrassPhase * 1.8 + position.y * 2.5) * 0.32;
          float gw2 = sin(uTime * 1.35 + estateGrassPhase * 0.7) * 0.5;
          float wgt = position.y * position.y;
          transformed.x += gw * uWind * 0.19 * wgt;
          transformed.z += gw2 * uWind * 0.14 * wgt;
        #endif`
      );
  };
  grassMat.customProgramCacheKey = () => "estate-grass-v2";
  const grassMesh = new THREE.InstancedMesh(bladeGeometry(0.125, 0.6, 3), grassMat, Math.max(1, grass.length));
  grassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grassMesh.frustumCulled = false;
  grassMesh.receiveShadow = true;
  root.add(grassMesh);

  // Seasonal wildflowers (~300 blossoms)
  const flowers: FlowerRec[] = [];
  const flowerCols = ["#f4a7be", "#fff0e8", "#ffdc7a", "#e7c8f1", "#f27d9c", "#ffe2c2"].map((h) => new THREE.Color(h));
  const flowerTarget = Math.round(370 * detail);
  attempts = 0;
  while (flowers.length < flowerTarget && attempts < 7000) {
    attempts++;
    const x = rng.range(-RX * 0.9, RX * 0.9);
    const z = rng.range(-RZ * 0.9, RZ * 0.9);
    if (Math.hypot(x / RX, z / RZ) > 0.86) continue;
    const y = estateHeight(x, z);
    if (y < 0.38) continue;
    if (!canPlantEstate(x, z, 0.06)) continue;
    if (rng.next() > 0.6 + 0.4 * fbm2(x * 0.8 - 5.0, z * 0.8 + 4.0, 2)) continue;
    flowers.push({
      x,
      y: y + rng.range(0.08, 0.28),
      z,
      s: rng.range(0.042, 0.085),
      rot: rng.range(0, TAU),
      colorIdx: rng.int(0, flowerCols.length - 1),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }
  const flowerGeo = new THREE.IcosahedronGeometry(1, 0);
  const flowerMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, Math.max(1, flowers.length));
  flowerMesh.frustumCulled = false;
  for (let i = 0; i < flowers.length; i++) flowerMesh.setColorAt(i, flowerCols[flowers[i].colorIdx]);
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  root.add(flowerMesh);

  /* ------------------------------ seasonal & growth painting ------------------------------ */
  const blendLeaf = Array.from({ length: 5 }, () => new THREE.Color());
  const blendGrass = Array.from({ length: 5 }, () => new THREE.Color());
  const m4 = new THREE.Matrix4();
  const scaleV = new THREE.Vector3();
  const posV = new THREE.Vector3();
  const col = new THREE.Color();
  let lastSeason = [-1, -1, -1, -1];
  let lastWinter = -1;
  let lastGrowth = -1;
  const growthCurve = (g: number, order: number) => smoothstep(0, 1, clamp((g * 1.7 - order) / 0.55, 0, 1));

  function paintSeason(seasonW: number[], growth: number) {
    let density = 0;
    let sizeF = 0;
    for (let s = 0; s < 4; s++) {
      density += LEAF_DENSITY[s] * seasonW[s];
      sizeF += LEAF_SIZE_FACTOR[s] * seasonW[s];
    }
    for (let k = 0; k < 5; k++) {
      blendLeaf[k].setRGB(0, 0, 0);
      blendGrass[k].setRGB(0, 0, 0);
      for (let s = 0; s < 4; s++) {
        blendLeaf[k].r += LEAF_PALETTES[s][k].r * seasonW[s];
        blendLeaf[k].g += LEAF_PALETTES[s][k].g * seasonW[s];
        blendLeaf[k].b += LEAF_PALETTES[s][k].b * seasonW[s];
        blendGrass[k].r += GRASS_PALETTES[s][k].r * seasonW[s];
        blendGrass[k].g += GRASS_PALETTES[s][k].g * seasonW[s];
        blendGrass[k].b += GRASS_PALETTES[s][k].b * seasonW[s];
      }
    }

    const winter = seasonW[3];
    const snowAmt = smoothstep(0.03, 0.7, winter) * 0.92;
    const gD = blendGrass[0];
    const gL = blendGrass[3];

    // Terrain vertex colors
    const cAttr = terrainGeo.attributes.color as THREE.BufferAttribute;
    const arr = cAttr.array as Float32Array;
    for (let k = 0; k < count; k++) {
      const m = mossMask[k];
      const sh = shade[k];
      let r = lerp(baseCol[k * 3], lerp(gD.r, gL.r, sh), m);
      let g = lerp(baseCol[k * 3 + 1], lerp(gD.g, gL.g, sh), m);
      let b = lerp(baseCol[k * 3 + 2], lerp(gD.b, gL.b, sh), m);
      const sn = m * snowMask[k] * snowAmt;
      arr[k * 3] = lerp(r, SNOW.r, sn);
      arr[k * 3 + 1] = lerp(g, SNOW.g, sn);
      arr[k * 3 + 2] = lerp(b, SNOW.b, sn);
    }
    cAttr.needsUpdate = true;

    // Seasonal mossy rim mounds
    for (const rm of rimMounds) {
      const rArr = rm.attr.array as Float32Array;
      for (let k = 0; k < rm.attr.count; k++) {
        const kk = rm.t[k];
        const up = clamp((rm.ys[k] + 0.8) * 0.45, 0, 1);
        const sn = up * snowAmt * 0.85;
        rArr[k * 3] = lerp(lerp(gD.r, gL.r, kk), SNOW.r, sn);
        rArr[k * 3 + 1] = lerp(lerp(gD.g, gL.g, kk), SNOW.g, sn);
        rArr[k * 3 + 2] = lerp(lerp(gD.b, gL.b, kk), SNOW.b, sn);
      }
      rm.attr.needsUpdate = true;
    }

    // Boulder snow caps
    const capAmt = smoothstep(0.02, 0.72, winter);
    snowCapMesh.visible = capAmt > 0.01;
    for (let i = 0; i < snowItems.length; i++) {
      const it = snowItems[i];
      snowDummy.position.set(it.x, it.y - (1 - capAmt) * 0.05, it.z);
      snowDummy.rotation.set(0, it.rot, 0);
      snowDummy.scale.set(it.sx * capAmt, it.sy * capAmt, it.sz * capAmt);
      snowDummy.updateMatrix();
      snowCapMesh.setMatrixAt(i, snowDummy.matrix);
    }
    snowCapMesh.instanceMatrix.needsUpdate = true;

    // Leaves
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      const fade = smoothstep(l.retain - 0.06, l.retain + 0.004, density);
      const gf = growthCurve(growth, l.order);
      let s = l.size * sizeF * fade * gf;
      if (s < 0.0015) s = 0;
      posV.set(l.x, l.y, l.z);
      scaleV.setScalar(s);
      m4.compose(posV, l.q, scaleV);
      leafMesh.setMatrixAt(i, m4);
      col.copy(blendLeaf[l.color]).multiplyScalar(1.08 + (l.frost - 0.2) * 0.32);
      if (winter > 0.01) col.lerp(SNOW, winter * smoothstep(0.48, 0.95, l.frost) * 0.62);
      leafMesh.setColorAt(i, col);
    }
    leafMesh.instanceMatrix.needsUpdate = true;
    if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;

    // Grass
    const grassDensity = 1 - winter * 0.28;
    const grassScale = 1 - winter * 0.14;
    for (let i = 0; i < grass.length; i++) {
      const g = grass[i];
      const fade = smoothstep(g.retain - 0.08, g.retain + 0.004, grassDensity);
      const gf = growthCurve(growth, g.order);
      let s = g.size * grassScale * fade * gf;
      if (s < 0.0015) s = 0;
      posV.set(g.x, g.y, g.z);
      scaleV.set(s * 0.95, s, s * 0.95);
      m4.compose(posV, g.q, scaleV);
      grassMesh.setMatrixAt(i, m4);
      col.copy(blendGrass[g.color]).multiplyScalar(1.22 + (g.retain - 0.3) * 0.3);
      if (winter > 0.01) col.lerp(SNOW, winter * smoothstep(0.55, 0.95, g.retain) * 0.5);
      grassMesh.setColorAt(i, col);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;

    // Wildflowers
    const flowerAmt = (seasonW[0] * 1.0 + seasonW[1] * 0.82 + seasonW[2] * 0.32) * smoothstep(0.25, 0.9, growth);
    for (let i = 0; i < flowers.length; i++) {
      const f = flowers[i];
      const fade = smoothstep(f.retain - 0.08, f.retain + 0.004, flowerAmt);
      const gf = growthCurve(growth, f.order);
      let s = f.s * fade * gf;
      if (s < 0.001) s = 0;
      posV.set(f.x, f.y, f.z);
      qTmp.setFromAxisAngle(UP, f.rot);
      scaleV.set(s, s * 0.8, s);
      m4.compose(posV, qTmp, scaleV);
      flowerMesh.setMatrixAt(i, m4);
    }
    flowerMesh.instanceMatrix.needsUpdate = true;

    roofMat.color.copy(roofBase).lerp(SNOW, winter * 0.62);
    lastWinter = winter;
  }

  function seasonDiff(a: number[], b: number[]) {
    if (b[0] < 0) return 10;
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]);
  }

  /* ------------------------------ animation ------------------------------ */
  function update(time: number, seasonW: number[], lantern: number, wind: number, wetness: number, growth = 1) {
    estateTime.value = time;
    estateWind.value = wind;

    if (seasonDiff(seasonW, lastSeason) > 0.002 || Math.abs(seasonW[3] - lastWinter) > 0.003 || Math.abs(growth - lastGrowth) > 0.002) {
      paintSeason(seasonW, growth);
      lastSeason = seasonW.slice();
      lastGrowth = growth;
    }

    const lit = clamp(lantern, 0, 1.3);
    windowMat.emissiveIntensity = 0.22 + lit * 2.4;
    lanternMat.emissiveIntensity = 0.24 + lit * 2.6;
    houseLight.intensity = lit * 9.5;
    porchLight.intensity = lit * 3.2;

    for (let i = 0; i < porchLanterns.length; i++) {
      porchLanterns[i].rotation.z = Math.sin(time * 0.8 + i * 1.7) * 0.025 * wind;
    }
    dockLantern.rotation.z = Math.sin(time * 0.72 + 0.8) * 0.03 * wind;

    // Bobbing skiff & lily pads
    boat.position.y = 0.06 + Math.sin(time * 0.85) * 0.035;
    boat.rotation.z = Math.sin(time * 0.68 + 0.4) * 0.032;
    boat.rotation.x = Math.sin(time * 0.53 + 1.2) * 0.02;

    for (let i = 0; i < padCount; i++) {
      const d = padData[i];
      snowDummy.position.set(d.x, 0.032 + Math.sin(time * 0.7 + d.ph) * 0.012, d.z);
      snowDummy.rotation.set(
        Math.sin(time * 0.45 + d.ph) * 0.03,
        d.rot + Math.sin(time * 0.2 + d.ph) * 0.05,
        Math.sin(time * 0.55 + d.ph * 1.7) * 0.035
      );
      snowDummy.scale.setScalar(d.s);
      snowDummy.updateMatrix();
      pads.setMatrixAt(i, snowDummy.matrix);
    }
    pads.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < lotuses.length; i++) {
      lotuses[i].position.y = 0.075 + Math.sin(time * 0.7 + i * 1.9) * 0.011;
      lotuses[i].rotation.y = Math.sin(time * 0.25 + i) * 0.08;
    }

    // Drifting chimney smoke
    const sp = smokeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < smokeCount; i++) {
      const age = (time * 0.072 + smokePhase[i]) % 1;
      sp.setXYZ(
        i,
        smokeBase.x + age * 0.85 * wind + Math.sin(time * 0.45 + i) * 0.18 * age,
        smokeBase.y + age * 2.95,
        smokeBase.z + age * 0.35 + Math.cos(time * 0.35 + i * 1.7) * 0.14 * age
      );
    }
    sp.needsUpdate = true;
    smokeMat.opacity = 0.1 + (1 - lit) * 0.035;

    // Rain wetness material response
    const wet = clamp(wetness, 0, 1);
    roofMat.roughness = 0.5 - wet * 0.32;
    roofMat.metalness = 0.12 + wet * 0.15;
    timber.color.copy(timberBase).multiplyScalar(1 - wet * 0.2);
    timber.roughness = 0.72 - wet * 0.3;
    plaster.color.copy(plasterBase).multiplyScalar(1 - wet * 0.1);
    stone.color.copy(stoneBase).multiplyScalar(1 - wet * 0.2);
    stone.roughness = 0.94 - wet * 0.38;
    dockMat.color.copy(dockBase).multiplyScalar(1 - wet * 0.22);
    dockMat.roughness = 0.86 - wet * 0.36;
    rockMaterial.roughness = 0.94 - wet * 0.44;
    rockMaterial.metalness = wet * 0.08;
    const rTone = 1 - wet * 0.22;
    rockMaterial.color.setRGB(rTone, rTone, rTone);
    terrainMat.roughness = 0.96 - wet * 0.24;
    padMat.roughness = 0.82 - wet * 0.42;
  }

  paintSeason([0, 1, 0, 0], 1);
  lastSeason = [0, 1, 0, 0];
  lastGrowth = 1;
  update(0, [0, 1, 0, 0], 0, 1, 0, 1);
  root.updateMatrixWorld(true);

  const eaveCorners = [
    new THREE.Vector3(-3.08, 3.38, 2.48),
    new THREE.Vector3(3.08, 3.38, 2.48),
    new THREE.Vector3(-3.08, 3.38, -2.48),
    new THREE.Vector3(5.32, 2.1, 1.66),
  ].map((p) => house.localToWorld(p));

  return { group: root, house, terrain, rocks, eaveCorners, update };
}
