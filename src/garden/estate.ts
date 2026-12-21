import * as THREE from "three";
import { envFields } from "./envFields";
import { growthCurve, flowerAmount, FLOWER_PHENOLOGY } from "./growth";
import { installGrassSway } from "./sway";
import { scatterRingPads } from "./aquatics";
import { ESTATE, GRASS_PALETTES, LEAF_DENSITY, LEAF_PALETTES, LEAF_SIZE_FACTOR, isOnIsland2Road, windDirection } from "./config";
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
import { buildLotus, makeLotusMesh, paintLotusMesh, recolorLotus, type LotusInst, type LotusPose } from "./lotus";
import { getTexturePack } from "./textures";
import { sampleBuoyancy, sampleFloatSlope, type BuoySample, type FloatSlopeSample } from "./water";

/**
 * The companion estate island: a full-scale sculpted garden island featuring
 * a richly textured two-story timber-and-plaster lakeside villa with concave
 * sweeping tiled eaves, kumiko shoji windows with warm hearth flicker, an
 * east tea veranda wing dressed with cushions, tray, steaming tea, swaying
 * noren & wind chime, a stone chimney with expanding/fading hearth smoke,
 * a mossy garden staircase & tsukubai basin, a timber pier with cross-bracing
 * & real lantern light, a true hollow lofted wooden skiff/sampan with oars,
 * basket, bamboo pole, straw hat, bow lantern & dynamic catenary mooring rope,
 * a perched shoreline egret, a weeping willow leaning over the cove, a bamboo
 * grove, an east-headland waterfall cascading into the lake, veined lily pads,
 * seasonal lotus blossoms, trees, shrubs, grass, and wildflowers.
 */

export interface EstateSource {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface EstateApi {
  group: THREE.Group;
  house: THREE.Group;
  boat: THREE.Group;
  dock: THREE.Group;
  terrain: THREE.Mesh;
  rocks: THREE.Mesh[];
  sources: EstateSource[];
  eaveCorners: THREE.Vector3[];
  houseLanternWorld: THREE.Vector3;
  dockLanternWorld: THREE.Vector3;
  gardenLanternWorld: THREE.Vector3;
  chimeWorld: THREE.Vector3;
  boatState: THREE.Vector4; // (worldX, worldZ, sinHeading, cosHeading)
  waterfallWorld: THREE.Vector3;
  /** Current waterfall flow 0..~1.5 (drives the plunge-pool churn in water.ts). */
  readonly waterfallFlow: number;
  pokeBoat: () => void;
  /** Pointer brush: bends nearby grass blades away from world (x,z), strength 0..1. */
  setBrush: (x: number, z: number, strength: number) => void;
  /** Toggle the estate's lanterns/windows on/off; returns the new state. */
  toggleLanterns: () => boolean;
  /** Knock the veranda wind chime (furin) — it swings and settles. */
  ringChime: () => void;
  update: (
    time: number,
    seasonW: number[],
    lantern: number,
    wind: number,
    wetness: number,
    growth?: number,
    sampanPos?: THREE.Vector4,
    lanternBoost?: number,
    doorOpen?: number,
    teaVisible?: number,
    koiStates?: THREE.Vector4[],
    daylight?: number,
    litter?: number,
    moisture?: number
  ) => void;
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
const MULCH_E = new THREE.Color("#6b5136");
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

    const dMain = Math.hypot((x - 0.0) * 0.82, z - ESTATE.houseZ);
    h = lerp(h, Math.max(h, ESTATE.houseY - 0.04), smoothstep(4.6, 2.5, dMain));
    const dWing = Math.hypot(x - 3.7, z - (ESTATE.houseZ + 0.15));
    h = lerp(h, Math.max(h, ESTATE.houseY - 0.08), smoothstep(3.1, 1.6, dWing));
  } else {
    h = -2.72;
  }

  const st = estStairLocal(x, z);
  if (st.t > -0.1 && st.t < 1.15) {
    const ramp = EST_STAIR.top - (EST_STAIR.top - EST_STAIR.bottom) * clamp(st.t, 0, 1) - 0.3;
    const corridor =
      smoothstep(1.36, 0.7, st.d) * smoothstep(-0.1, 0.03, st.t) * (1 - smoothstep(1.02, 1.15, st.t));
    h = lerp(h, ramp, corridor);
  }
  return h;
}

/** Exact walkable height on Island 2, including the 12 stone staircase slabs, stone landing, and wooden pier planks. */
export function estStairStepY(x: number, z: number): number | null {
  const st = estStairLocal(x, z);
  if (st.t >= -0.02 && st.t <= 1.02 && st.d <= EST_STAIR.width * 0.5 + 0.12) {
    const i = Math.min(EST_STAIR.steps - 1, Math.max(0, Math.floor(clamp(st.t, 0, 0.9999) * EST_STAIR.steps)));
    const stStepH = (EST_STAIR.top - EST_STAIR.bottom) / EST_STAIR.steps;
    return EST_STAIR.top - (i + 1) * stStepH + 0.02;
  }
  return null;
}

export function estateWalkHeight(x: number, z: number): number {
  const stepY = estStairStepY(x, z);
  if (stepY !== null) return stepY;

  // Wooden waterfront pier (dock local coordinates)
  const dockX = EST_STAIR.bx - 0.15;
  const dockZ = EST_STAIR.bz + 0.15;
  const rot = Math.atan2(-2.2, 3.6);
  const dx = x - dockX;
  const dz = z - dockZ;
  const lx = dx * Math.cos(rot) - dz * Math.sin(rot);
  const lz = dx * Math.sin(rot) + dz * Math.cos(rot);
  if (Math.abs(lx) <= 0.85 && lz >= -0.35 && lz <= 5.15) {
    return 0.395;
  }

  // Villa porch & east tea veranda deck height (local house transform)
  const hy = -0.1;
  const hx = x;
  const hz = z - ESTATE.houseZ;
  const hlx = hx * Math.cos(hy) - hz * Math.sin(hy);
  const hlz = hx * Math.sin(hy) + hz * Math.cos(hy);
  if (hlx >= 2.25 && hlx <= 5.25 && hlz >= -1.65 && hlz <= 1.85) {
    return ESTATE.houseY + 0.44;
  }
  if (hlx >= -2.9 && hlx <= 2.9 && hlz >= 1.75 && hlz <= 3.05) {
    return ESTATE.houseY + 0.36;
  }

  return Math.max(0.05, estateHeight(x, z));
}

export function canPlantEstate(x: number, z: number, margin = 0.25) {
  if (x > -3.3 - margin && x < 3.2 + margin && z > ESTATE.houseZ - 2.4 - margin && z < ESTATE.houseZ + 2.9 + margin) {
    return false;
  }
  if (x >= 2.3 - margin && x < 5.7 + margin && z > ESTATE.houseZ - 1.9 - margin && z < ESTATE.houseZ + 2.2 + margin) {
    return false;
  }
  const st = estStairLocal(x, z);
  if (st.t > -0.08 && st.t < 1.12 && st.d < EST_STAIR.width * 0.5 + 0.28 + margin) return false;
  // Keep east crag waterfall base clear
  if (Math.hypot(x - 11.4, z + 0.6) < 1.65) return false;
  // Keep back-of-house dock (local 0.5, -9.3) shoreline completely clear of rocks!
  if (Math.abs(x - 0.5) < 2.2 && z < -6.2 && z > -14.2) return false;
  // Keep village roads connecting Moon Bridge <-> Villa House <-> Waterfall Overlook completely clear of grass & shrubs!
  if (isOnIsland2Road(x + ESTATE.x, z + ESTATE.z, margin * 0.55)) return false;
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

/* ------------------------------------------------------------------ */
/*  True hollow lofted wooden skiff/sampan hull geometry               */
/* ------------------------------------------------------------------ */

function skiffHullGeo() {
  // Parametric stations from transom stern (u=0, z=-1.52) to pointed bow (u=1, z=+1.72)
  const N = 22;
  const P = 10; // half-profile from keel (v=0) up side wall to gunwale (v=1)
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const station = (u: number) => {
    const z = lerp(-1.52, 1.72, u);
    // Broad waist tapering sharply to bow, gently to flat transom stern
    const halfBeam =
      u < 0.46
        ? lerp(0.46, 0.72, Math.sin((u / 0.46) * (Math.PI / 2)))
        : lerp(0.72, 0.025, Math.pow((u - 0.46) / 0.54, 1.48));
    const sheerY = 0.36 + 0.19 * Math.pow(u, 2.35) + 0.11 * Math.pow(1 - u, 2.4);
    const keelY = lerp(-0.08, 0.02, Math.pow(u, 2.6)) + lerp(0.05, 0.0, clamp(u / 0.25, 0, 1));
    return { z, halfBeam, sheerY, keelY };
  };

  // Profile ring: left outer gunwale -> keel -> right outer gunwale -> right inner -> inner floor -> left inner
  const ringPts = (u: number, isInner: boolean) => {
    const s = station(u);
    const thick = isInner ? 0.055 : 0;
    const hb = Math.max(0.015, s.halfBeam - thick);
    const floorLift = isInner ? 0.07 : 0;
    const pts: [number, number, number][] = [];
    // go from port gunwale (-x) down through keel (0) to starboard gunwale (+x)
    for (let j = 0; j <= P * 2; j++) {
      const side = (j - P) / P; // -1..+1
      const absS = Math.abs(side);
      // Graceful flat-bottomed skiff bilge rising to flared topsides
      const x = side * hb * (0.68 + 0.32 * Math.pow(absS, 0.6));
      const y = lerp(s.keelY + floorLift, s.sheerY, Math.pow(absS, 2.25));
      pts.push([x, y, s.z]);
    }
    return pts;
  };

  const stride = P * 2 + 1;

  // Outer shell
  const outerBase = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const ring = ringPts(u, false);
    for (let j = 0; j < stride; j++) {
      verts.push(ring[j][0], ring[j][1], ring[j][2]);
      uvs.push(u * 2.2, j / (stride - 1));
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = outerBase + i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Inner concave shell (reversed winding so normals face inward/up!)
  const innerBase = verts.length / 3;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const ring = ringPts(u, true);
    for (let j = 0; j < stride; j++) {
      verts.push(ring[j][0], ring[j][1], ring[j][2]);
      uvs.push(u * 2.2, j / (stride - 1));
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = innerBase + i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Connect gunwale cap along port (j=0) and starboard (j=stride-1)
  for (let i = 0; i < N; i++) {
    // Port rail top
    const po0 = outerBase + i * stride;
    const po1 = outerBase + (i + 1) * stride;
    const pi0 = innerBase + i * stride;
    const pi1 = innerBase + (i + 1) * stride;
    indices.push(po0, pi0, po1, po1, pi0, pi1);

    // Starboard rail top
    const so0 = outerBase + i * stride + (stride - 1);
    const so1 = outerBase + (i + 1) * stride + (stride - 1);
    const si0 = innerBase + i * stride + (stride - 1);
    const si1 = innerBase + (i + 1) * stride + (stride - 1);
    indices.push(so0, so1, si0, so1, si1, si0);
  }

  // Close the flat transom stern (i=0)
  const s0o = outerBase;
  const s0i = innerBase;
  for (let j = 0; j < stride - 1; j++) {
    indices.push(s0o + j, s0o + j + 1, s0i + j, s0o + j + 1, s0i + j + 1, s0i + j);
  }

  // Flat solid inner transom cap
  const sternCenter = verts.length / 3;
  const st0 = station(0);
  verts.push(0, st0.sheerY * 0.55, st0.z + 0.02);
  uvs.push(0, 0.5);
  for (let j = 0; j < stride - 1; j++) {
    indices.push(sternCenter, s0i + j + 1, s0i + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, station };
}

/** Smooth swept concave roof slope along Z for authentic East Asian eaves. */
function curvedRoofSlope(width: number, run: number, rise: number, sign: 1 | -1, droop = 0.22) {
  const segX = 16;
  const segZ = 10;
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let iz = 0; iz <= segZ; iz++) {
    const v = iz / segZ; // 0 = ridge, 1 = eave tip
    const z = sign * v * run;
    // Gentle concave curve (steeper near ridge, gracefully flattened flare at eaves)
    const y = rise * Math.pow(1 - v, 1.38) - droop * v * (1 - v) * 0.35;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const x = (u - 0.5) * width;
      // Subtle corner upturn at gable ends
      const corner = Math.pow(Math.abs(u - 0.5) * 2, 3.2) * Math.pow(v, 2.2);
      verts.push(x, y + corner * 0.16, z);
      uvs.push(u * 2.2, v * 1.4);
    }
  }
  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (sign > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createEstate(
  detail = 1,
  opts?: {
    onRipple?: (x: number, z: number, strength: number) => void;
    /** Egret strike landed on a koi: startle it (fauna.scareAt). */
    onKoiScare?: (x: number, z: number, strength: number) => void;
  }
): EstateApi {
  const root = new THREE.Group();
  root.name = "house-island";
  root.position.set(ESTATE.x, 0, ESTATE.z);
  const rng = new Rng(20260318);
  const tex = getTexturePack();
  const sources: EstateSource[] = [];

  /* ------------------------------ textured materials ------------------------------ */
  const plaster = new THREE.MeshStandardMaterial({
    color: "#f2eadb",
    map: tex.plaster,
    bumpMap: tex.plasterBump,
    bumpScale: 0.025,
    roughness: 0.88,
  });
  const plasterBase = plaster.color.clone();

  const timber = new THREE.MeshStandardMaterial({
    color: "#5c3b2c",
    map: tex.timber,
    bumpMap: tex.timberBump,
    bumpScale: 0.018,
    roughness: 0.72,
  });
  const timberBase = timber.color.clone();

  const timberLight = new THREE.MeshStandardMaterial({
    color: "#a87954",
    map: tex.timberLight,
    bumpMap: tex.timberBump,
    bumpScale: 0.016,
    roughness: 0.7,
  });

  const stone = new THREE.MeshStandardMaterial({
    color: "#c2c4be",
    map: tex.stone,
    bumpMap: tex.stoneBump,
    bumpScale: 0.045,
    roughness: 0.92,
  });
  const stoneBase = stone.color.clone();

  const stoneDark = new THREE.MeshStandardMaterial({
    color: "#8f928f",
    map: tex.stone,
    bumpMap: tex.stoneBump,
    bumpScale: 0.05,
    roughness: 0.94,
  });
  const pathStone = new THREE.MeshStandardMaterial({ color: "#9c9789", roughness: 0.92, flatShading: true });

  const roofMat = new THREE.MeshStandardMaterial({
    color: "#b8c6d6",
    map: tex.roofTile,
    bumpMap: tex.roofTileBump,
    bumpScale: 0.055,
    roughness: 0.46,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  const roofBase = roofMat.color.clone();
  const roofEdge = new THREE.MeshStandardMaterial({ color: "#1d2836", roughness: 0.44, metalness: 0.22 });
  const shutterMat = new THREE.MeshStandardMaterial({
    color: "#335454",
    map: tex.timber,
    bumpMap: tex.timberBump,
    bumpScale: 0.012,
    roughness: 0.7,
  });

  // Layered shoji/glass window material: soft warm translucent glow at dusk/night,
  // realistic warm-paper/dark-interior tone by day instead of flat yellow paint!
  const windowMat = new THREE.MeshStandardMaterial({
    color: "#524c44",
    map: tex.shoji,
    emissive: new THREE.Color("#ffa94d"),
    emissiveMap: tex.shoji,
    emissiveIntensity: 0.08,
    roughness: 0.28,
    metalness: 0.14,
  });
  const shojiWarmMat = new THREE.MeshStandardMaterial({
    color: "#e6d6bc",
    map: tex.shoji,
    emissive: new THREE.Color("#ffad52"),
    emissiveMap: tex.shoji,
    emissiveIntensity: 0.1,
    roughness: 0.56,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: "#ffe4b2",
    emissive: new THREE.Color("#ff9f45"),
    emissiveIntensity: 0.24,
    roughness: 0.48,
  });
  const metal = new THREE.MeshStandardMaterial({ color: "#282c32", roughness: 0.36, metalness: 0.68 });
  const brass = new THREE.MeshStandardMaterial({ color: "#c29d52", roughness: 0.3, metalness: 0.78 });
  const dockMat = new THREE.MeshStandardMaterial({
    color: "#9a7d66",
    map: tex.dockPlank,
    bumpMap: tex.timberBump,
    bumpScale: 0.025,
    roughness: 0.85,
  });
  const dockBase = dockMat.color.clone();
  const boatMat = new THREE.MeshStandardMaterial({
    color: "#9b6446",
    map: tex.boatWood,
    bumpMap: tex.timberBump,
    bumpScale: 0.022,
    roughness: 0.52,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const boatTrimMat = new THREE.MeshStandardMaterial({
    color: "#593524",
    map: tex.timber,
    roughness: 0.6,
  });
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#b6986d", roughness: 0.94 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: "#6d8848", roughness: 0.58 });
  const bambooDryMat = new THREE.MeshStandardMaterial({ color: "#b89f68", roughness: 0.72 });
  const fabricNoren = new THREE.MeshStandardMaterial({ color: "#2c465e", roughness: 0.92, side: THREE.DoubleSide });
  const cushionMat = new THREE.MeshStandardMaterial({ color: "#9a3b33", roughness: 0.88 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: "#8c4d35", roughness: 0.68 });
  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const barkDark = new THREE.Color("#241b16");
  const barkLight = new THREE.Color("#574231");
  const rockMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0, flatShading: true });
  const snowMaterial = new THREE.MeshStandardMaterial({ color: "#eef3f8", roughness: 0.86, metalness: 0 });
  const icicleMat = new THREE.MeshStandardMaterial({
    color: "#d9ecff",
    roughness: 0.14,
    metalness: 0.05,
    transparent: true,
    opacity: 0.72,
  });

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
    const center = new THREE.Vector3();
    const c = new THREE.Color();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const ring = Math.floor(i / (radial + 1));
      const t = clamp(ring / tubular, 0, 1);
      curve.getPointAt(t, center);
      v.fromBufferAttribute(pos, i).sub(center);
      let r = lerp(r0, r1, Math.pow(t, 0.85));
      r *= 1 + 0.4 * Math.exp(-t * 12);
      v.multiplyScalar(r).add(center);
      pos.setXYZ(i, v.x, v.y, v.z);
      const side = (i % (radial + 1)) / radial;
      const sh = fbm2(t * 7.0 + seed, side * 3.1 + seed * 0.31, 2);
      bcColor(c, sh, t);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, barkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  const bcColor = (c: THREE.Color, sh: number, t: number) =>
    c.copy(barkDark).lerp(barkLight, clamp(0.2 + sh * 0.95 + t * 0.12, 0, 1));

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

  /* ------------------------------ boulders, headland crag & waterfall ------------------------------ */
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
  shoreRocks.forEach((r, i) => {
    const st = estStairLocal(r.x, r.z);
    if (st.t > -0.15 && st.t < 2.0 && st.d < EST_STAIR.width * 0.5 + Math.max(r.sx, r.sz) * 0.65 + 0.35) return;
    // Keep back-of-house dock (local 0.5, -7.2 -> 0.5, -12.6) clear of boulders
    if (Math.abs(r.x - 0.5) < 1.65 && r.z < -6.2 && r.z > -13.2) return;
    if (isOnIsland2Road(r.x + ESTATE.x, r.z + ESTATE.z, Math.max(r.sx, r.sz) * 0.6 + 0.3)) return;
    addRock(r, 2100 + i * 7);
  });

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
  gardenRocks.forEach((r, i) => {
    const st = estStairLocal(r.x, r.z);
    if (st.t > -0.15 && st.t < 2.0 && st.d < EST_STAIR.width * 0.5 + Math.max(r.sx, r.sz) * 0.65 + 0.35) return;
    if (Math.abs(r.x - 0.5) < 1.65 && r.z < -6.2 && r.z > -13.2) return;
    if (isOnIsland2Road(r.x + ESTATE.x, r.z + ESTATE.z, Math.max(r.sx, r.sz) * 0.62 + 0.3)) return;
    addRock(r, 2500 + i * 5);
  });

  // East rocky headland crag with cascading spring waterfall into the lake!
  const crag = { x: 11.1, z: -0.6 };
  const cragBase = estateHeight(crag.x, crag.z);
  addRock({ x: crag.x, z: crag.z, sx: 1.85, sy: 0.92, sz: 1.38, y: cragBase + 0.55, rot: 0.8, detail: 2, rough: 1.25, tilt: 0.12 }, 2901);
  const crag2 = addRock(
    { x: crag.x + 0.12, z: crag.z - 0.06, sx: 1.05, sy: 1.02, sz: 0.88, y: cragBase + 1.62, rot: 2.4, detail: 2, rough: 1.35, tilt: 0.2 },
    2902
  );
  crag2.rotation.z -= 0.14;
  const crag3 = addRock(
    { x: crag.x - 0.08, z: crag.z + 0.05, sx: 0.58, sy: 0.62, sz: 0.48, y: cragBase + 2.52, rot: 1.1, detail: 1, rough: 1.4, tilt: 0.24 },
    2903
  );
  crag3.rotation.z += 0.18;

  // Animated waterfall ribbon pouring down the south-west (camera-facing) side of the crag
  const wfTime = { value: 0 };
  const wfFlowU = { value: 1 };
  const wfFreezeU = { value: 0 };
  let wfFlow = 1;
  let wfFreeze = 0;
  const waterfallLocal = new THREE.Vector3(crag.x + 0.98, 0.05, crag.z + 1.32);
  const wfGeo = new THREE.PlaneGeometry(0.95, 2.75, 4, 18);
  const wfPos = wfGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wfPos.count; i++) {
    const px = wfPos.getX(i);
    const py = wfPos.getY(i);
    const t = 1 - (py + 1.375) / 2.75; // 0 top, 1 bottom
    // Ballistic sheet: stays close to the rock at the lip, then flings outward.
    const curveZ = Math.pow(t, 2.0) * 1.35;
    // Continuity: as the fall accelerates it THINS (was widening 0.55→1.18).
    const widthScale = lerp(1.12, 0.62, t);
    wfPos.setXYZ(i, px * widthScale, py + 1.38, curveZ);
  }
  wfGeo.computeVertexNormals();
  const wfMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: wfTime,
      uFlow: wfFlowU,
      uFreeze: wfFreezeU,
      uColor: { value: new THREE.Color("#dcecf7") },
      uFoam: { value: new THREE.Color("#f4fbff") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform float uFlow;
      uniform float uFreeze;
      uniform vec3 uColor;
      uniform vec3 uFoam;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
      }
      void main() {
        float fall = 1.0 - vUv.y; // 0 at the lip, 1 at the plunge pool
        float flowT = uTime * (1.0 - uFreeze * 0.92); // frozen sheet barely creeps
        // Accelerating sheet: pattern speed grows with fall distance (v ~ sqrt(2gh)).
        float yFlow = vUv.y + flowT * uFlow * (1.15 + fall * 2.3);
        float yFlow2 = vUv.y + flowT * uFlow * (1.7 + fall * 3.1);
        float streak1 = noise(vec2(vUv.x * 11.0, yFlow * 4.6));
        float streak2 = noise(vec2(vUv.x * 22.0 + 3.1, yFlow2 * 7.8));
        float edge = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float topFade = smoothstep(1.0, 0.88, vUv.y);
        float botSplash = smoothstep(0.28, 0.0, vUv.y);
        float foam = clamp(streak1 * 0.65 + streak2 * 0.45 + botSplash * 0.55, 0.0, 1.0);
        vec3 col = mix(uColor, uFoam, smoothstep(0.32, 0.82, foam));
        // Frozen: matte ice sheet carrying the same streaks, almost still.
        vec3 iceCol = mix(uColor * vec3(0.9, 1.02, 1.12), uFoam, 0.35 + 0.4 * streak1);
        col = mix(col, iceCol, uFreeze);
        float alpha = edge * topFade * (0.42 + foam * 0.5) * (0.3 + 0.7 * clamp(uFlow, 0.0, 1.4));
        alpha = mix(alpha, edge * topFade * 0.9, uFreeze);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wfMesh = new THREE.Mesh(wfGeo, wfMat);
  wfMesh.position.set(crag.x + 0.35, 0.02, crag.z + 0.35);
  wfMesh.rotation.y = 0.58;
  root.add(wfMesh);

  // Waterfall plunge mist particles
  const mistCount = 26;
  const mistGeo = new THREE.BufferGeometry();
  const mistPos = new Float32Array(mistCount * 3);
  const mistPhase = Array.from({ length: mistCount }, () => rng.next());
  mistGeo.setAttribute("position", new THREE.BufferAttribute(mistPos, 3));
  const mistMat = new THREE.PointsMaterial({
    map: softCircleTexture(),
    color: "#eef6fc",
    size: 0.75,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const wfMist = new THREE.Points(mistGeo, mistMat);
  wfMist.frustumCulled = false;
  root.add(wfMist);

  // Seasonal mossy rim mounds softening the waterline around the island
  for (let i = 0; i < 48; i++) {
    const th = (i / 48) * TAU + rng.range(-0.045, 0.045);
    const e = estateEdge(th);
    const u = rng.range(0.865, 0.995);
    const x = Math.cos(th) * RX * e * u;
    const z = Math.sin(th) * RZ * e * u;
    const st = estStairLocal(x, z);
    if (st.d < 1.85 && st.t > -0.05 && st.t < 1.45) continue;
    // Keep back-of-house fishing dock shoreline completely clear of mossy rim boulders!
    if (Math.abs(x - 0.5) < 2.6 && z < -6.2) continue;
    const y = Math.max(estateHeight(x, z), -0.08);
    const rad = rng.range(0.48, 0.98);
    if (isOnIsland2Road(x + ESTATE.x, z + ESTATE.z, rad * 0.72 + 0.3)) continue;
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

  // Detailed VEINED floating lily pads & pink lotus blossoms in the sheltered cove
  const padGeo = new THREE.CircleGeometry(1, 20, 0.28, TAU - 0.56);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: tex.padVeined,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const padCount = 28;
  const pads = new THREE.InstancedMesh(padGeo, padMat, padCount);
  pads.frustumCulled = false;
  pads.receiveShadow = true;
  root.add(pads);
  const padTints = ["#4b7336", "#5a823f", "#3e622d", "#668d4a", "#4f6f3b"].map((h) => new THREE.Color(h));
  const padData = scatterRingPads(rng, {
    rx: RX,
    rz: RZ,
    edge: estateEdge,
    count: padCount,
    erMin: 1.07,
    erMax: 1.24,
    sMin: 0.24,
    sMax: 0.52,
    avoid: { x: EST_STAIR.bx, z: EST_STAIR.bz, r: 2.5, dz: 2.3 },
  }).map((a, i) => {
    const tint = padTints[i % padTints.length];
    pads.setColorAt(i, tint);
    return { ...a, tint };
  });
  if (pads.instanceColor) pads.instanceColor.needsUpdate = true;

  const EST_LOTUS_COUNT = 16;
  const EST_LOTUS_YB = 0.062;
  const lotusInsts: LotusInst[] = [];
  const lotusParent: number[] = [];
  const lotusRetain: number[] = [];
  const lotusOrder: number[] = [];
  for (let i = 0; i < EST_LOTUS_COUNT; i++) {
    const pi = (i * 2 + 1) % padCount;
    const d = padData[pi];
    buildLotus(
      lotusInsts,
      i,
      {
        x: d.x + 0.05,
        z: d.z + 0.05,
        s: d.s * 1.95,
        ph: d.ph,
        white: i % 4 === 1,
        bud: i % 5 === 3,
        y: EST_LOTUS_YB,
      },
      rng
    );
    lotusParent.push(pi);
    const h = ((i * 0.6180339) % 1 + 1) % 1;
    lotusRetain.push(h * 0.85);
    lotusOrder.push(h * 0.5);
  }
  const lotusMesh = makeLotusMesh(lotusInsts);
  root.add(lotusMesh);
  const lotusPoses: LotusPose[] = [];
  for (let i = 0; i < EST_LOTUS_COUNT; i++) lotusPoses.push({ x: 0, y: 0, z: 0, q: new THREE.Quaternion() });
  const lotusGates = new Float32Array(EST_LOTUS_COUNT);
  const PAD_SNOW_E = new THREE.Color("#dfe8ee");
  let lotusWinter = -1;

  /* ------------------------------ grand lakeside villa & tea wing ------------------------------ */
  const house = new THREE.Group();
  house.name = "lake-house";
  house.position.set(0, ESTATE.houseY, ESTATE.houseZ);
  house.rotation.y = -0.1;
  root.add(house);

  // Broad coursed stone masonry terrace
  const terrace = cylinder(root, 3.65, 3.9, 0.48, 0.2, ESTATE.houseY - 0.22, ESTATE.houseZ + 0.1, stoneDark, 10);
  terrace.rotation.y = Math.PI / 10;
  box(house, 5.75, 0.36, 4.3, 0, 0.18, 0, stone);
  box(house, 5.2, 3.05, 3.7, 0, 1.86, 0, plaster);

  // Exposed structural cedar timber frame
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
    shutters = true,
    useShoji = false
  ) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, h), useShoji ? shojiWarmMat : windowMat);
    glow.position.z = 0.012;
    g.add(glow);
    box(g, w + 0.16, 0.075, 0.075, 0, h / 2 + 0.035, 0.035, timber, false);
    box(g, w + 0.16, 0.075, 0.075, 0, -h / 2 - 0.035, 0.035, timber, false);
    box(g, 0.075, h + 0.14, 0.075, -w / 2 - 0.035, 0, 0.035, timber, false);
    box(g, 0.075, h + 0.14, 0.075, w / 2 + 0.035, 0, 0.035, timber, false);
    box(g, 0.035, h, 0.048, 0, 0, 0.04, timber, false);
    box(g, w, 0.035, 0.048, 0, 0, 0.04, timber, false);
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

  for (const x of [-1.68, 1.68]) {
    makeWindow(house, x, 1.2, 1.866, 0.82, 0.9);
    makeWindow(house, x, 2.74, 1.866, 0.82, 0.82);
  }
  makeWindow(house, 0, 2.74, 1.866, 0.88, 0.82, 0, false, true);
  // Warm dimly-lit foyer interior alcove directly behind the front doorway so opening the door reveals real depth!
  const foyerMat = new THREE.MeshStandardMaterial({
    color: "#3b2616",
    emissive: new THREE.Color("#ff9d46"),
    emissiveIntensity: 0.42,
    roughness: 0.9,
  });
  box(house, 0.92, 1.54, 0.24, 0, 1.14, 1.75, foyerMat, false);

  // Hinged front door pivoted from the LEFT jamb so it swings smoothly open/shut when the Keeper enters or exits!
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.48, 1.14, 1.87);
  const door = makeWindow(doorPivot, 0.48, 0, 0, 0.96, 1.58, 0, false, true);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), brass);
  knob.position.set(0.3, -0.05, 0.09);
  door.add(knob);
  house.add(doorPivot);
  box(house, 1.68, 0.18, 0.88, 0, 0.3, 2.24, stone);
  box(house, 1.44, 0.15, 0.66, 0, 0.14, 2.7, pathStone);

  // Swaying indigo noren curtain hung above the front garden doorway!
  const norenGroup = new THREE.Group();
  norenGroup.position.set(0, 1.98, 2.02);
  const norenBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.16, 6), bambooDryMat);
  norenBar.rotation.z = Math.PI / 2;
  norenGroup.add(norenBar);
  const norenPanels: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const pGeo = new THREE.PlaneGeometry(0.31, 0.42);
    pGeo.translate(0, -0.21, 0);
    const panel = new THREE.Mesh(pGeo, fabricNoren);
    panel.position.set(-0.34 + i * 0.34, -0.01, 0);
    norenGroup.add(panel);
    norenPanels.push(panel);
  }
  house.add(norenGroup);

  // West & rear windows
  makeWindow(house, -2.608, 1.3, -0.72, 0.74, 0.9, -Math.PI / 2);
  makeWindow(house, -2.608, 2.68, 0.72, 0.74, 0.8, -Math.PI / 2);
  makeWindow(house, 2.608, 2.68, -0.72, 0.74, 0.8, Math.PI / 2);
  makeWindow(house, -1.2, 2.6, -1.866, 0.86, 0.88, Math.PI);
  makeWindow(house, 1.2, 1.26, -1.866, 0.86, 0.88, Math.PI, true, true);

  // Second-floor front timber balcony with FINE VERTICAL LATTICE BALUSTERS & flower boxes!
  box(house, 4.98, 0.14, 1.0, 0, 2.02, 2.28, timberLight);
  for (const x of [-2.28, -1.14, 0, 1.14, 2.28]) {
    box(house, 0.085, 0.76, 0.085, x, 2.42, 2.72, timber);
    beamBetween(house, new THREE.Vector3(x, 1.22, 1.84), new THREE.Vector3(x, 1.98, 2.64), 0.05, timber);
  }
  box(house, 5.02, 0.085, 0.1, 0, 2.8, 2.72, timber);
  box(house, 4.98, 0.06, 0.075, 0, 2.15, 2.72, timberLight);
  box(house, 4.98, 0.055, 0.07, 0, 2.48, 2.72, timberLight);
  // Fine vertical spindles across front balcony
  for (let i = 0; i <= 26; i++) {
    const x = -2.2 + (i / 26) * 4.4;
    if (Math.abs(Math.abs(x) - 1.14) < 0.06 || Math.abs(x) < 0.06) continue;
    box(house, 0.028, 0.62, 0.032, x, 2.46, 2.72, timberLight, false);
  }
  for (const x of [-2.42, 2.42]) {
    box(house, 0.085, 0.76, 0.085, x, 2.42, 1.86, timber);
    box(house, 0.085, 0.76, 0.085, x, 2.42, 2.72, timber);
    box(house, 0.095, 0.085, 0.94, x, 2.8, 2.29, timber);
    for (let k = 1; k <= 4; k++) {
      box(house, 0.028, 0.62, 0.028, x, 2.46, 1.86 + (k / 5) * 0.86, timberLight, false);
    }
  }
  // Balcony terracotta flower boxes with blossoms
  const boxFlowerMat = new THREE.MeshStandardMaterial({ color: "#e87898", roughness: 0.7 });
  const boxLeafMat = new THREE.MeshStandardMaterial({ color: "#4e7c34", roughness: 0.8 });
  for (const fx of [-1.7, 1.7]) {
    box(house, 0.66, 0.16, 0.18, fx, 2.86, 2.72, ceramicMat, false);
    for (let k = 0; k < 5; k++) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 0), boxLeafMat);
      bush.position.set(fx - 0.24 + k * 0.12, 2.97, 2.72 + (k % 2 ? 0.02 : -0.02));
      house.add(bush);
      if (k % 2 === 0) {
        const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), boxFlowerMat);
        fl.position.set(fx - 0.22 + k * 0.12, 3.04, 2.74);
        house.add(fl);
      }
    }
  }

  // Main gable walls & SWEPT CONCAVE ribbed slate roof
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
    beamBetween(house, new THREE.Vector3(x, 3.38, -1.85), new THREE.Vector3(x, 4.82, 0), 0.085, timber);
    beamBetween(house, new THREE.Vector3(x, 3.38, 1.85), new THREE.Vector3(x, 4.82, 0), 0.085, timber);
  }

  const roofWidth = 6.32;
  const roofRun = 2.58;
  const roofRise = 1.48;
  for (const sign of [-1, 1] as const) {
    const slopeGeo = curvedRoofSlope(roofWidth, roofRun, roofRise, sign, 0.28);
    const slope = new THREE.Mesh(slopeGeo, roofMat);
    slope.position.y = 3.38;
    slope.castShadow = true;
    slope.receiveShadow = true;
    house.add(slope);

    // Subtle under-eave rafters visible along the front & back overhangs
    for (let i = 0; i < 11; i++) {
      const rx = -roofWidth * 0.44 + (i / 10) * roofWidth * 0.88;
      box(house, 0.06, 0.075, 0.68, rx, 3.44, sign * (roofRun - 0.36), timber, false);
    }
    // Crisp dark fascia trim along the curved eave
    box(house, roofWidth + 0.08, 0.12, 0.11, 0, 3.39, sign * roofRun, roofEdge);
  }
  const ridge = cylinder(house, 0.105, 0.105, roofWidth + 0.22, 0, 4.88, 0, roofEdge, 10);
  ridge.rotation.z = Math.PI / 2;
  for (const x of [-roofWidth / 2 - 0.05, roofWidth / 2 + 0.05]) {
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 7), roofEdge);
    finial.position.set(x, 5.04, 0);
    finial.rotation.z = x > 0 ? -0.22 : 0.22;
    house.add(finial);
  }

  // Winter roof snowdrifts + delicate icicles!
  const roofSnowGroup = new THREE.Group();
  const ridgeSnow = box(roofSnowGroup, roofWidth * 0.94, 0.13, 0.56, 0, 4.91, 0, snowMaterial, false);
  ridgeSnow.scale.y = 0.85;
  for (const sign of [-1, 1] as const) {
    const drift = box(roofSnowGroup, roofWidth * 0.92, 0.08, 1.85, 0, 4.18, sign * 1.15, snowMaterial, false);
    drift.rotation.x = sign * 0.52;
    for (let i = 0; i < 14; i++) {
      const ix = -roofWidth * 0.43 + (i / 13) * roofWidth * 0.86;
      const ic = new THREE.Mesh(new THREE.ConeGeometry(0.026, rng.range(0.18, 0.38), 5), icicleMat);
      ic.rotation.x = Math.PI;
      ic.position.set(ix, 3.22, sign * (roofRun + 0.02));
      roofSnowGroup.add(ic);
    }
  }
  house.add(roofSnowGroup);

  // Prominent front dormer window
  const dormer = new THREE.Group();
  dormer.position.set(-1.12, 4.08, 1.46);
  house.add(dormer);
  box(dormer, 1.18, 0.94, 0.82, 0, 0, 0, plaster);
  const dormerGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.58), shojiWarmMat);
  dormerGlow.position.set(0, 0.02, 0.422);
  dormer.add(dormerGlow);
  for (const x of [-0.38, 0.38]) box(dormer, 0.07, 0.74, 0.07, x, 0.02, 0.45, timber, false);
  box(dormer, 0.86, 0.065, 0.07, 0, 0.33, 0.45, timber, false);
  box(dormer, 0.86, 0.065, 0.07, 0, -0.29, 0.45, timber, false);
  for (const sign of [-1, 1]) {
    const dr = box(dormer, 1.54, 0.095, 0.84, 0, 0.57, sign * 0.3, roofMat);
    dr.rotation.x = sign * 0.55;
  }
  box(dormer, 1.6, 0.09, 0.1, 0, 0.79, 0, roofEdge);

  /* ---------------- Connected East Tea Veranda Wing (FIXED railings + dressed!) ---------------- */
  const wing = new THREE.Group();
  wing.position.set(3.85, 0, 0.18);
  house.add(wing);
  box(wing, 2.75, 0.34, 2.95, 0, 0.17, 0, stone);
  box(wing, 1.9, 1.88, 1.9, -0.35, 1.28, -0.36, plaster);
  makeWindow(wing, -0.25, 1.28, 0.6, 1.12, 1.02, 0, false, true);
  makeWindow(wing, 0.61, 1.28, -0.36, 0.96, 1.0, Math.PI / 2, false, true);
  box(wing, 2.66, 0.1, 2.82, 0, 0.38, 0, timberLight);

  // Colonnade posts + FIXED supported lattice railings (no more floating rails!)
  for (const [px, pz] of [
    [1.18, 1.24],
    [1.18, -1.24],
    [-1.18, 1.24],
    [0.0, 1.24],
  ] as const) {
    box(wing, 0.12, 1.88, 0.12, px, 1.32, pz, timber);
  }
  // Front veranda railing with bottom sill + vertical spindles
  box(wing, 2.48, 0.07, 0.09, 0, 0.92, 1.24, timber);
  box(wing, 2.48, 0.055, 0.075, 0, 0.49, 1.24, timberLight);
  for (let i = 0; i <= 14; i++) {
    const rx = -1.08 + (i / 14) * 2.16;
    if (Math.abs(rx) < 0.07) continue;
    box(wing, 0.032, 0.42, 0.036, rx, 0.7, 1.24, timberLight, false);
  }
  // East veranda railing with bottom sill + vertical spindles
  box(wing, 0.09, 0.07, 2.52, 1.18, 0.92, 0, timber);
  box(wing, 0.075, 0.055, 2.52, 1.18, 0.49, 0, timberLight);
  for (let i = 0; i <= 14; i++) {
    const rz = -1.1 + (i / 14) * 2.2;
    box(wing, 0.036, 0.42, 0.032, 1.18, 0.7, rz, timberLight, false);
  }

  // Dressed Tea Table: lacquer tray, brass teapot, 2 teacups, 2 zabuton floor cushions & steam!
  box(wing, 0.76, 0.28, 0.52, 0.46, 0.56, 0.44, timber);
  box(wing, 0.48, 0.025, 0.34, 0.46, 0.71, 0.44, roofEdge, false); // lacquer tray
  cylinder(wing, 0.072, 0.058, 0.125, 0.42, 0.78, 0.42, brass, 8);
  cylinder(wing, 0.036, 0.028, 0.058, 0.57, 0.75, 0.5, ceramicMat, 8);
  cylinder(wing, 0.036, 0.028, 0.058, 0.57, 0.75, 0.36, ceramicMat, 8);
  // Zabuton cushions
  box(wing, 0.42, 0.06, 0.42, -0.14, 0.46, 0.44, cushionMat, false);
  box(wing, 0.42, 0.06, 0.42, 0.46, 0.46, -0.06, cushionMat, false);

  // Rising warm tea steam wisps
  const steamCount = 12;
  const steamGeo = new THREE.BufferGeometry();
  const steamPos = new Float32Array(steamCount * 3);
  const steamPhase = Array.from({ length: steamCount }, () => rng.next());
  steamGeo.setAttribute("position", new THREE.BufferAttribute(steamPos, 3));
  const steamMat = new THREE.PointsMaterial({
    map: softCircleTexture(),
    color: "#ffffff",
    size: 0.22,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const teaSteam = new THREE.Points(steamGeo, steamMat);
  teaSteam.frustumCulled = false;
  wing.add(teaSteam);

  // Hanging wind chime (furin) under tea veranda eave
  const chimeGroup = new THREE.Group();
  chimeGroup.position.set(1.24, 2.08, 1.38);
  cylinder(chimeGroup, 0.008, 0.008, 0.18, 0, -0.09, 0, metal, 5);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6, 0, TAU, 0, Math.PI * 0.65), icicleMat);
  bell.position.y = -0.2;
  chimeGroup.add(bell);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 0.22), new THREE.MeshStandardMaterial({ color: "#d85f5f", side: THREE.DoubleSide }));
  tag.position.y = -0.37;
  chimeGroup.add(tag);
  wing.add(chimeGroup);

  // Swept sloped slate roof over the tea wing
  const wingSlope = box(wing, 3.12, 0.12, 3.45, 0.08, 2.46, 0, roofMat);
  wingSlope.rotation.z = -0.24;
  for (let i = 0; i < 9; i++) {
    const z = -1.52 + (i / 8) * 3.04;
    const rib = box(wing, 3.1, 0.048, 0.048, 0.08, 2.53, z, roofEdge, false);
    rib.rotation.z = -0.24;
  }
  const wingSnow = box(wing, 2.86, 0.09, 3.18, 0.08, 2.55, 0, snowMaterial, false);
  wingSnow.rotation.z = -0.24;
  roofSnowGroup.add(
    (() => {
      const dummy = new THREE.Group();
      wingSnow.removeFromParent();
      dummy.add(wingSnow);
      dummy.position.set(3.85, 0, 0.18);
      return dummy;
    })()
  );

  // Courtyard storytelling props: firewood stack, ceramic planters, tsukubai basin & bamboo fence!
  // Firewood stack near west rear corner below chimney
  const woodStack = new THREE.Group();
  woodStack.position.set(2.92, 0.34, -1.78);
  box(woodStack, 0.96, 0.05, 0.42, 0, 0.04, 0, timber, false);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5 - (row === 2 ? 1 : 0); col++) {
      const log = cylinder(
        woodStack,
        0.068,
        0.072,
        0.4,
        -0.32 + col * 0.16 + row * 0.05,
        0.13 + row * 0.12,
        0,
        row % 2 ? timberLight : timber,
        7
      );
      log.rotation.x = Math.PI / 2;
    }
  }
  house.add(woodStack);

  // Terracotta planters flanking the front entrance
  for (const px of [-1.15, 1.15]) {
    cylinder(house, 0.17, 0.12, 0.28, px, 0.34, 2.48, ceramicMat, 9);
    const shrubBall = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), boxLeafMat);
    shrubBall.position.set(px, 0.56, 2.48);
    house.add(shrubBall);
  }

  // Mossy stone water basin (tsukubai) beside the front-west terrace corner
  const tsukubai = new THREE.Group();
  const tsx = -3.35;
  const tsz = 1.65;
  tsukubai.position.set(tsx, estateHeight(tsx, tsz) - 0.02, tsz);
  cylinder(tsukubai, 0.32, 0.36, 0.34, 0, 0.17, 0, stoneDark, 9);
  const basinWater = new THREE.Mesh(
    new THREE.CircleGeometry(0.22, 12),
    new THREE.MeshStandardMaterial({ color: "#3d6a7a", roughness: 0.12, metalness: 0.25 })
  );
  basinWater.rotation.x = -Math.PI / 2;
  basinWater.position.y = 0.345;
  tsukubai.add(basinWater);
  const spoutPost = cylinder(tsukubai, 0.04, 0.045, 0.65, -0.38, 0.32, -0.1, bambooMat, 6);
  spoutPost.rotation.z = 0.05;
  const spout = cylinder(tsukubai, 0.028, 0.032, 0.55, -0.18, 0.5, -0.05, bambooMat, 6);
  spout.rotation.z = Math.PI / 2 + 0.18;
  root.add(tsukubai);

  // Low decorative bamboo garden fence behind the villa
  const fenceGroup = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const fx = lerp(-3.6, 5.2, t);
    const fz = ESTATE.houseZ - 3.0 - Math.sin(t * Math.PI) * 0.6;
    const fy = estateHeight(fx, fz);
    cylinder(fenceGroup, 0.032, 0.038, 0.96, fx, fy + 0.44, fz, i % 3 === 0 ? bambooDryMat : bambooMat, 6);
    if (i < 17) {
      const nfx = lerp(-3.6, 5.2, (i + 1) / 17);
      const nfz = ESTATE.houseZ - 3.0 - Math.sin(((i + 1) / 17) * Math.PI) * 0.6;
      const nfy = estateHeight(nfx, nfz);
      beamBetween(fenceGroup, new THREE.Vector3(fx, fy + 0.68, fz), new THREE.Vector3(nfx, nfy + 0.68, nfz), 0.024, bambooDryMat);
      beamBetween(fenceGroup, new THREE.Vector3(fx, fy + 0.3, fz), new THREE.Vector3(nfx, nfy + 0.3, nfz), 0.024, bambooDryMat);
    }
  }
  root.add(fenceGroup);

  // Stone chimney & UPGRADED soft expanding/fading hearth smoke
  box(house, 0.64, 2.05, 0.68, 1.75, 4.25, -0.72, stone);
  box(house, 0.78, 0.15, 0.82, 1.75, 5.32, -0.72, stone);
  box(house, 0.44, 0.09, 0.46, 1.75, 5.43, -0.72, metal);

  const smokeCount = 24;
  const smokePuffs: THREE.Sprite[] = [];
  const smokeTex = softCircleTexture();
  const smokeSeed = Array.from({ length: smokeCount }, (_, i) => ({
    phase: i / smokeCount,
    sway: rng.range(0.6, 1.4),
    spread: rng.range(0.7, 1.35),
  }));
  const smokeGroup = new THREE.Group();
  for (let i = 0; i < smokeCount; i++) {
    const smMat = new THREE.SpriteMaterial({
      map: smokeTex,
      color: "#e2dfd8",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(smMat);
    smokeGroup.add(sp);
    smokePuffs.push(sp);
  }
  root.add(smokeGroup);
  house.updateMatrix();
  const smokeBase = new THREE.Vector3(1.75, 5.5, -0.72).applyMatrix4(house.matrix);

  // Warm interior, porch, tea-wing, garden & dock lights + hanging lanterns
  const houseLight = new THREE.PointLight("#ffb15c", 0, 18, 2);
  houseLight.position.set(0.4, 2.1, 1.6);
  house.add(houseLight);
  const porchLight = new THREE.PointLight("#ffc176", 0, 11, 2);
  porchLight.position.set(1.2, 2.0, 2.7);
  house.add(porchLight);
  const teaLight = new THREE.PointLight("#ffbd70", 0, 9, 2);
  teaLight.position.set(4.5, 1.9, 1.1);
  house.add(teaLight);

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
          px + Math.cos(stHeading) * s * (EST_STAIR.width * 0.5 + 0.32),
          topY - 0.16,
          pz - Math.sin(stHeading) * s * (EST_STAIR.width * 0.5 + 0.32)
        );
        cheek.scale.set(1.05, 0.72, 1.1);
        cheek.rotation.set(rng.range(0, 2), stHeading + rng.range(-0.3, 0.3), rng.range(0, 1));
        cheek.castShadow = true;
        cheek.receiveShadow = true;
        root.add(cheek);
      }
    }
  }

  // Stone garden lantern with REAL PointLight!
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
  const gardenLanternLight = new THREE.PointLight("#ffba6c", 0, 9.5, 2);
  gardenLanternLight.position.set(0, 0.98, 0.1);
  gardenLantern.add(gardenLanternLight);
  root.add(gardenLantern);

  // Stepping stones were upgraded & unified into worldLife.ts's continuous local village path (no duplicate overlap!).

  // Waterfront wooden pier with cross-bracing, bollards, rope coils & REAL PointLight!
  const dock = new THREE.Group();
  dock.name = "estate-dock";
  dock.position.set(EST_STAIR.bx - 0.15, 0.34, EST_STAIR.bz + 0.15);
  dock.rotation.y = Math.atan2(-2.2, 3.6);
  root.add(dock);
  // Stone-to-wood transition landing lip
  box(dock, 1.66, 0.16, 0.56, 0, -0.02, -0.08, stoneDark);
  for (let i = 0; i < 16; i++) {
    const plank = box(dock, 1.54, 0.11, 0.3, 0, 0, i * 0.33, dockMat);
    plank.rotation.y = rng.range(-0.015, 0.015);
  }
  for (const x of [-0.68, 0.68]) {
    box(dock, 0.12, 0.15, 5.25, x, -0.12, 2.45, timber);
    for (const z of [0.2, 1.65, 3.15, 4.7]) {
      cylinder(dock, 0.095, 0.115, 1.85, x, -0.78, z, timber, 8);
      // Mooring bollard cap sticking slightly above the planks
      if (z === 1.65 || z === 4.7) {
        cylinder(dock, 0.105, 0.1, 0.34, x, 0.18, z, timberLight, 8);
        // Rope coil wrapped around mooring piling
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 14), ropeMat);
        wrap.rotation.x = Math.PI / 2;
        wrap.position.set(x, 0.16, z);
        dock.add(wrap);
      }
    }
    // Cross-bracing along pilings
    beamBetween(dock, new THREE.Vector3(x, -0.15, 1.65), new THREE.Vector3(x, -0.75, 3.15), 0.04, timber);
    beamBetween(dock, new THREE.Vector3(x, -0.15, 3.15), new THREE.Vector3(x, -0.75, 4.7), 0.04, timber);
  }
  // Cross-brace between left/right front pilings
  beamBetween(dock, new THREE.Vector3(-0.68, -0.18, 4.7), new THREE.Vector3(0.68, -0.68, 4.7), 0.04, timber);
  // Coiled mooring rope sitting on pier deck
  for (let k = 0; k < 3; k++) {
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.14 + k * 0.035, 0.02, 6, 16), ropeMat);
    coil.rotation.x = Math.PI / 2;
    coil.position.set(0.32, 0.068, 3.85);
    dock.add(coil);
  }

  const dockLantern = new THREE.Group();
  dockLantern.position.set(-0.6, 0.78, 4.78);
  cylinder(dockLantern, 0.045, 0.055, 1.24, 0, -0.36, 0, timber, 7);
  box(dockLantern, 0.29, 0.35, 0.29, 0, 0.29, 0, lanternMat, false);
  box(dockLantern, 0.38, 0.07, 0.38, 0, 0.5, 0, metal);
  box(dockLantern, 0.35, 0.06, 0.35, 0, 0.09, 0, metal);
  const dockLanternLight = new THREE.PointLight("#ffbd6d", 0, 10.5, 2);
  dockLanternLight.position.set(0, 0.28, 0);
  dockLantern.add(dockLanternLight);
  dock.add(dockLantern);

  /* ---------------- UPGRADED Sculpted Hollow Wooden Skiff / Sampan ---------------- */
  dock.updateMatrix();
  const cleatLocal = new THREE.Vector3(0.68, 0.2, 4.7);
  const cleatPos = cleatLocal.clone().applyMatrix4(dock.matrix);

  const boat = new THREE.Group();
  boat.name = "estate-boat";
  boat.position.set(cleatPos.x + 1.32, 0.04, cleatPos.z + 0.12);
  boat.rotation.y = dock.rotation.y + 0.18;
  root.add(boat);

  const { geo: hullGeo, station } = skiffHullGeo();
  const hullMesh = new THREE.Mesh(hullGeo, boatMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  boat.add(hullMesh);

  // Solid keel strip running underneath for authentic silhouette
  box(boat, 0.08, 0.07, 2.75, 0, -0.08, 0.02, boatTrimMat, false);

  // Curved wooden interior floorboards (slats)
  for (let i = -3; i <= 3; i++) {
    const z = i * 0.26;
    const u = clamp((z + 1.52) / 3.24, 0.08, 0.92);
    const st = station(u);
    box(boat, st.halfBeam * 1.15, 0.032, 0.2, 0, st.keelY + 0.09, z, dockMat, false);
  }

  // Interior curved frame ribs
  for (const u of [0.22, 0.36, 0.5, 0.64, 0.78]) {
    const st = station(u);
    const ribPts = [
      new THREE.Vector3(-(st.halfBeam - 0.08), st.sheerY - 0.03, st.z),
      new THREE.Vector3(-(st.halfBeam * 0.62), st.keelY + 0.12, st.z),
      new THREE.Vector3(0, st.keelY + 0.09, st.z),
      new THREE.Vector3(st.halfBeam * 0.62, st.keelY + 0.12, st.z),
      new THREE.Vector3(st.halfBeam - 0.08, st.sheerY - 0.03, st.z),
    ];
    const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 14, 0.024, 5, false);
    const rib = new THREE.Mesh(ribGeo, boatTrimMat);
    boat.add(rib);
  }

  // Three thwart benches fitted snugly to the curved inner hull width
  for (const u of [0.24, 0.52, 0.78]) {
    const st = station(u);
    const bench = box(boat, (st.halfBeam - 0.08) * 1.92, 0.055, 0.24, 0, st.sheerY - 0.08, st.z, dockMat);
    bench.castShadow = true;
  }

  // Sculpted bow deck plate & mooring iron ring
  const bowDeckSt = station(0.88);
  const bowDeck = box(boat, 0.42, 0.045, 0.38, 0, bowDeckSt.sheerY - 0.04, 1.32, dockMat, false);
  bowDeck.rotation.x = -0.14;
  const bowRingLocal = new THREE.Vector3(0, 0.56, 1.66);
  const bowRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 10), metal);
  bowRing.position.copy(bowRingLocal);
  boat.add(bowRing);

  // Two REAL sculpted oars (tapered shafts, leather collars, flat paddle blades & brass oarlocks)
  const buildOar = (side: -1 | 1) => {
    const og = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 2.05, 8), timberLight);
    shaft.rotation.x = Math.PI / 2;
    og.add(shaft);
    // Leather collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 8), boatTrimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = 0.2;
    og.add(collar);
    // Flat tapered paddle blade
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.03, 0);
    bladeShape.lineTo(0.03, 0);
    bladeShape.quadraticCurveTo(0.095, -0.35, 0.08, -0.62);
    bladeShape.quadraticCurveTo(0, -0.68, -0.08, -0.62);
    bladeShape.quadraticCurveTo(-0.095, -0.35, -0.03, 0);
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.018, bevelEnabled: false });
    bladeGeo.rotateX(Math.PI / 2);
    const blade = new THREE.Mesh(bladeGeo, timberLight);
    blade.position.set(0, 0.01, -0.96);
    og.add(blade);
    og.position.set(side * 0.28, 0.42, -0.08);
    og.rotation.y = side * 0.09;
    og.rotation.z = side * 0.04;
    boat.add(og);

    // Brass oarlock on gunwale
    const lock = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 5, 10, Math.PI * 1.4), brass);
    lock.position.set(side * 0.68, 0.44, -0.02);
    lock.rotation.z = Math.PI * 0.8;
    boat.add(lock);
  };
  buildOar(-1);
  buildOar(1);

  // Boat storytelling props: bamboo punting pole, woven creel basket, straw hat & bow lantern!
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 3.05, 6), bambooDryMat);
  pole.rotation.x = Math.PI / 2 - 0.04;
  pole.position.set(-0.46, 0.43, 0.05);
  boat.add(pole);

  // Woven fishing basket
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.24, 10), bambooDryMat);
  basket.position.set(0.18, 0.2, -0.58);
  boat.add(basket);
  // Conical straw hat (sugegasa) resting on middle bench
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.11, 14), bambooDryMat);
  hat.position.set(-0.08, 0.37, 0.14);
  hat.rotation.z = 0.08;
  boat.add(hat);

  // Coiled rope resting on bow bench
  for (let k = 0; k < 2; k++) {
    const rCoil = new THREE.Mesh(new THREE.TorusGeometry(0.1 + k * 0.028, 0.015, 5, 12), ropeMat);
    rCoil.rotation.x = Math.PI / 2;
    rCoil.position.set(0.02, 0.39, 1.05);
    boat.add(rCoil);
  }

  // Swinging brass bow lantern with real warm light at dusk/night!
  const bowLanternPivot = new THREE.Group();
  bowLanternPivot.position.set(0, 0.84, 1.48);
  const bowHook = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.4, 6), metal);
  bowHook.position.set(0, -0.18, -0.06);
  bowHook.rotation.x = 0.28;
  boat.add(bowHook);
  const bowLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 8), lanternMat);
  bowLamp.position.y = -0.1;
  bowLanternPivot.add(bowLamp);
  cylinder(bowLanternPivot, 0.09, 0.09, 0.03, 0, -0.01, 0, metal, 8);
  cylinder(bowLanternPivot, 0.085, 0.075, 0.028, 0, -0.19, 0, metal, 8);
  const bowLampLight = new THREE.PointLight("#ffbd6d", 0, 7.5, 2);
  bowLampLight.position.set(0, -0.1, 0);
  bowLanternPivot.add(bowLampLight);
  boat.add(bowLanternPivot);

  // Dynamic smooth catenary mooring rope (re-built whenever boat bobs appreciably)
  let ropeMesh: THREE.Mesh | null = null;
  const bowWorldTmp = new THREE.Vector3();
  const ropeMid1 = new THREE.Vector3();
  const ropeMid2 = new THREE.Vector3();
  function updateMooringRope() {
    boat.updateMatrix();
    bowWorldTmp.copy(bowRingLocal).applyMatrix4(boat.matrix);
    ropeMid1.copy(cleatPos).lerp(bowWorldTmp, 0.35);
    ropeMid1.y -= 0.18;
    ropeMid2.copy(cleatPos).lerp(bowWorldTmp, 0.68);
    ropeMid2.y -= 0.16;
    const curve = new THREE.CatmullRomCurve3([cleatPos, ropeMid1, ropeMid2, bowWorldTmp]);
    const newGeo = new THREE.TubeGeometry(curve, 12, 0.02, 5, false);
    if (!ropeMesh) {
      ropeMesh = new THREE.Mesh(newGeo, ropeMat);
      root.add(ropeMesh);
    } else {
      ropeMesh.geometry.dispose();
      ropeMesh.geometry = newGeo;
    }
  }
  updateMooringRope();

  // Boat rocking impulse from clicking
  let boatImpulse = 0;
  let boatImpulseVel = 0;
  const _skiffBuoy: BuoySample = { heave: 0, slopeFwd: 0, slopeRight: 0 };
  const _padBuoyE: FloatSlopeSample = { heave: 0, slopeX: 0, slopeZ: 0 };
  const _padTiltE: THREE.Quaternion[] = [];
  const _padYE = new Float32Array(padCount);
  for (let i = 0; i < padCount; i++) _padTiltE.push(new THREE.Quaternion());
  const _lotusTiltE = new THREE.Euler();
  function pokeBoat() {
    boatImpulseVel += 1.45;
  }

  // Pointer brush (world coords): grass shader folds blades away from the point.
  function setBrush(x: number, z: number, strength: number) {
    estateBrushPos.value.set(x, 0, z);
    estateBrushStr.value = clamp(strength, 0, 1);
  }

  // Player interaction state: lanterns/windows can be switched off/on, and
  // the veranda wind chime swings with a decaying impulse when knocked.
  let lanternsOn = true;
  let chimeRing = 0;
  function toggleLanterns() {
    lanternsOn = !lanternsOn;
    return lanternsOn;
  }
  function ringChime() {
    chimeRing = 1;
  }

  /* ---------------- Perched White Egret on shoreline boulder near pier ---------------- */
  const egret = new THREE.Group();
  const egWhite = new THREE.MeshStandardMaterial({ color: "#ddd6c6", roughness: 0.82 });
  const egBeak = new THREE.MeshStandardMaterial({ color: "#d49a38", roughness: 0.5 });
  const egLeg = new THREE.MeshStandardMaterial({ color: "#2b2f33", roughness: 0.6 });
  // Standing boulder at (-2.8, 7.2) top
  egret.position.set(-2.8, estateHeight(-2.8, 7.2) + 1.0, 7.2);
  egret.rotation.y = -0.65;
  for (const lx of [-0.045, 0.045]) {
    const leg = cylinder(egret, 0.011, 0.01, 0.44, lx, 0.22, 0, egLeg, 5);
    leg.castShadow = false;
  }
  const egBody = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), egWhite);
  egBody.scale.set(0.85, 1.0, 1.45);
  egBody.position.set(0, 0.5, 0);
  egBody.rotation.x = -0.25;
  egret.add(egBody);
  const egNeck = new THREE.Group();
  egNeck.position.set(0, 0.58, 0.14);
  const neckPts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.16, 0.08), new THREE.Vector3(0, 0.34, 0.02)];
  const neckTube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(neckPts), 8, 0.032, 6, false), egWhite);
  const egHead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), egWhite);
  egHead.position.set(0, 0.37, 0.04);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.19, 6), egBeak);
  beak.rotation.x = Math.PI / 2 + 0.1;
  beak.position.set(0, 0.365, 0.16);
  egNeck.add(neckTube, egHead, beak);
  egret.add(egNeck);
  root.add(egret);

  /* ------------------------------ sculpted trees, weeping willow, bamboo & shrubs ------------------------------ */
  const leaves: LeafRec[] = [];
  const leafRng = new Rng(77123);
  const qTmp = new THREE.Quaternion();
  const qTmp2 = new THREE.Quaternion();
  const dir = new THREE.Vector3();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const addCanopy = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, n: number, exportSource = false) => {
    if (exportSource) {
      sources.push({ x: ESTATE.x + cx, y: cy, z: ESTATE.z + cz, rx, ry, rz });
    }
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

  // 1. Hero gnarled guardian tree shifted cleanly NORTH away from i2BridgeToHouse road!
  {
    const bx = -4.65;
    const bz = -3.1;
    const by = estateHeight(bx, bz) - 0.08;
    taperedTrunk(
      [V(bx, by, bz), V(-4.95, by + 1.45, -2.9), V(-5.35, by + 2.75, -2.55), V(-5.1, by + 3.95, -2.25), V(-4.45, by + 4.85, -1.95)],
      0.5,
      0.19,
      8,
      22,
      4.1
    );
    taperedTrunk([V(-5.1, by + 3.85, -2.25), V(-6.25, by + 4.45, -1.85), V(-7.2, by + 4.75, -1.6)], 0.2, 0.065, 6, 14, 5.3);
    taperedTrunk([V(-4.85, by + 4.15, -2.18), V(-3.8, by + 4.95, -1.9), V(-2.85, by + 5.35, -1.7)], 0.18, 0.06, 6, 14, 6.7);
    taperedTrunk([V(-5.0, by + 3.95, -2.3), V(-5.25, by + 4.7, -3.15), V(-5.5, by + 5.05, -3.75)], 0.17, 0.055, 6, 12, 7.9);

    addCanopy(-4.45, by + 5.35, -1.95, 1.75, 1.05, 1.45, 420, true);
    addCanopy(-6.85, by + 4.9, -1.65, 1.5, 0.95, 1.25, 340, true);
    addCanopy(-3.05, by + 5.55, -1.7, 1.35, 0.88, 1.15, 290, true);
    addCanopy(-5.45, by + 5.15, -3.45, 1.35, 0.85, 1.15, 270);
    addCanopy(-5.55, by + 4.45, -1.05, 1.3, 0.82, 1.1, 250);
  }

  // 2. Sculpted secondary garden trees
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
    addCanopy(top.x, by + h * 0.96, top.z, spread, spread * 0.66, spread * 0.86, 360, true);
    addCanopy(top.x + spread * 0.62, by + h * 0.8, top.z - 0.2, spread * 0.68, spread * 0.5, spread * 0.62, 180);
    addCanopy(top.x - spread * 0.56, by + h * 0.76, top.z + 0.25, spread * 0.65, spread * 0.48, spread * 0.6, 170);
  };

  addGardenTree(8.35, -2.25, 4.1, 0.5, 0.15, 1.72, 19.2);
  addGardenTree(1.9, -5.85, 3.85, -0.25, 0.15, 1.6, 31.4);
  addGardenTree(6.95, 3.55, 3.2, 0.35, 0.25, 1.38, 57.1);

  // 3. Weeping Willow leaning gracefully over the boat cove! (with animated curtain fronds)
  const willowFronds: { x: number; y: number; z: number; len: number; ph: number }[] = [];
  {
    const wx = -9.1;
    const wz = 3.25;
    const wy = estateHeight(wx, wz) - 0.08;
    taperedTrunk(
      [V(wx, wy, wz), V(wx - 0.35, wy + 1.35, wz + 0.6), V(wx - 0.5, wy + 2.8, wz + 1.35), V(wx - 0.35, wy + 3.9, wz + 2.1)],
      0.34,
      0.11,
      7,
      18,
      77.4
    );
    taperedTrunk([V(wx - 0.48, wy + 2.6, wz + 1.25), V(wx + 0.65, wy + 3.35, wz + 2.2), V(wx + 1.45, wy + 3.55, wz + 2.85)], 0.14, 0.045, 5, 10, 79.1);
    taperedTrunk([V(wx - 0.45, wy + 2.9, wz + 1.55), V(wx - 1.55, wy + 3.65, wz + 2.4)], 0.13, 0.04, 5, 10, 81.2);
    addCanopy(wx - 0.35, wy + 4.15, wz + 2.05, 1.75, 0.85, 1.55, 300, true);
    addCanopy(wx + 1.25, wy + 3.65, wz + 2.65, 1.25, 0.65, 1.15, 190);
    addCanopy(wx - 1.4, wy + 3.7, wz + 2.35, 1.25, 0.65, 1.15, 190);

    // Long swaying drooping willow curtain strands!
    for (let i = 0; i < 48; i++) {
      const a = rng.range(0, TAU);
      const r = rng.range(0.55, 2.05);
      willowFronds.push({
        x: wx - 0.3 + Math.cos(a) * r,
        y: wy + 3.75 + rng.range(-0.3, 0.35),
        z: wz + 2.1 + Math.sin(a) * r * 0.85,
        len: rng.range(1.65, 2.85),
        ph: rng.range(0, TAU),
      });
    }
  }
  const willowGeo = new THREE.PlaneGeometry(0.16, 1.0, 1, 6);
  willowGeo.translate(0, -0.5, 0);
  const estateTime = { value: 0 };
  const estateWind = { value: 1 };
  const estateWindX = { value: 1 };
  const estateWindZ = { value: 0 };
  const estateBrushPos = { value: new THREE.Vector3(0, 0, 0) };
  const estateBrushStr = { value: 0 };
  const estateDaylight = { value: 1 };
  const willowMat = new THREE.MeshLambertMaterial({ color: "#80a858", side: THREE.DoubleSide });
  willowMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = estateTime;
    shader.uniforms.uWind = estateWind;
    shader.uniforms.uWindX = estateWindX;
    shader.uniforms.uWindZ = estateWindZ;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind; uniform float uWindX; uniform float uWindZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 wOrig = instanceMatrix[3].xyz;
          float wPh = dot(wOrig.xz, vec2(0.5, 0.35)) - dot(wOrig.xz, vec2(uWindX, uWindZ)) * 0.14;
          float hang = clamp(-position.y, 0.0, 1.0);
          float sw = sin(uTime * 1.15 + wPh) * 0.6 + sin(uTime * 2.1 + wPh * 1.7 + hang * 2.5) * 0.35;
          float sw2 = cos(uTime * 0.92 + wPh);
          transformed.x += (sw * uWindX + sw2 * uWindZ * 0.55) * uWind * 0.28 * hang * hang;
          transformed.z += (sw * uWindZ - sw2 * uWindX * 0.55) * uWind * 0.28 * hang * hang;
        #endif`
      );
  };
  willowMat.customProgramCacheKey = () => "willow-fronds-v2";
  const willowMesh = new THREE.InstancedMesh(willowGeo, willowMat, Math.max(1, willowFronds.length));
  for (let i = 0; i < willowFronds.length; i++) {
    const f = willowFronds[i];
    snowDummy.position.set(f.x, f.y, f.z);
    snowDummy.rotation.set(0, f.ph, 0);
    snowDummy.scale.set(1.0, f.len, 1.0);
    snowDummy.updateMatrix();
    willowMesh.setMatrixAt(i, snowDummy.matrix);
  }
  willowMesh.instanceMatrix.needsUpdate = true;
  root.add(willowMesh);

  // 4. Bamboo Grove behind the villa's east rear garden (strictly clear of EVERY path!)
  // Stalks bend with the same wind as their leaves instead of staying rigid.
  const bambooCulmMat = bambooMat.clone();
  bambooCulmMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = estateTime;
    shader.uniforms.uWind = estateWind;
    shader.uniforms.uWindX = estateWindX;
    shader.uniforms.uWindZ = estateWindZ;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind; uniform float uWindX; uniform float uWindZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 cOrig = instanceMatrix[3].xyz;
          float cPh = dot(cOrig.xz, vec2(0.41, 0.23)) - dot(cOrig.xz, vec2(uWindX, uWindZ)) * 0.13;
          float bend = sin(uTime * 1.05 + cPh) * 0.7 + sin(uTime * 1.9 + cPh * 1.6) * 0.3;
          float cw = position.y * position.y;
          transformed.x += bend * uWindX * uWind * 0.16 * cw;
          transformed.z += bend * uWindZ * uWind * 0.16 * cw;
        #endif`
      );
  };
  bambooCulmMat.customProgramCacheKey = () => "estate-bamboo-culms-v1";
  const bambooCulms: { x: number; y: number; z: number; h: number; leanX: number; leanZ: number }[] = [];
  for (let i = 0; i < 24; i++) {
    const bx = rng.range(5.4, 9.8);
    const bz = rng.range(-5.2, -1.8);
    if (isOnIsland2Road(bx + ESTATE.x, bz + ESTATE.z, 0.78)) continue;
    const by = estateHeight(bx, bz);
    if (by < 0.25) continue;
    const h = rng.range(3.8, 6.2);
    const leanX = rng.range(-0.35, 0.35);
    const leanZ = rng.range(-0.35, 0.35);
    bambooCulms.push({ x: bx, y: by, z: bz, h, leanX, leanZ });
    addCanopy(bx + leanX, by + h * 0.92, bz + leanZ, 0.85, 0.55, 0.85, 65);
  }
  const culmGeo = new THREE.CylinderGeometry(0.045, 0.068, 1.0, 6);
  culmGeo.translate(0, 0.5, 0);
  const bambooMesh = new THREE.InstancedMesh(culmGeo, bambooCulmMat, Math.max(1, bambooCulms.length));
  bambooMesh.castShadow = true;
  bambooMesh.receiveShadow = true;
  for (let i = 0; i < bambooCulms.length; i++) {
    const c = bambooCulms[i];
    snowDummy.position.set(c.x, c.y - 0.1, c.z);
    snowDummy.rotation.set(c.leanZ * 0.2, 0, -c.leanX * 0.2);
    snowDummy.scale.set(1, c.h, 1);
    snowDummy.updateMatrix();
    bambooMesh.setMatrixAt(i, snowDummy.matrix);
  }
  bambooMesh.instanceMatrix.needsUpdate = true;
  root.add(bambooMesh);

  // Lush perimeter & courtyard shrubs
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
    // Use the real canopy radius so no bush hangs over the road.
    if (isOnIsland2Road(sx + ESTATE.x, sz + ESTATE.z, Math.max(rx, rz) + 0.15)) continue;
    const h = estateHeight(sx, sz);
    if (h < 0.15) continue;
    addCanopy(sx, h + ry * 0.5 + 0.05, sz, rx, ry, rz, cnt);
  }

  const leafGeo = new THREE.PlaneGeometry(0.4, 0.88, 1, 2);
  leafGeo.translate(0, 0.44, 0);
  const leafMat = new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide });
  leafMat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = estateTime;
    shader.uniforms.uWind = estateWind;
    shader.uniforms.uWindX = estateWindX;
    shader.uniforms.uWindZ = estateWindZ;
    shader.vertexShader =
      "uniform float uTime; uniform float uWind; uniform float uWindX; uniform float uWindZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 estateOrigin = instanceMatrix[3].xyz;
          float estatePhase = dot(estateOrigin.xz, vec2(0.39, 0.23)) - dot(estateOrigin.xz, vec2(uWindX, uWindZ)) * 0.14;
          float sway = sin(uTime * 1.28 + estatePhase) * 0.6 + sin(uTime * 2.3 + estatePhase * 1.8 + position.y * 2.0) * 0.3;
          float sway2 = cos(uTime * 1.06 + estatePhase);
          transformed.x += (sway * uWindX + sway2 * uWindZ * 0.46) * uWind * 0.052 * position.y;
          transformed.z += (sway * uWindZ - sway2 * uWindX * 0.46) * uWind * 0.052 * position.y;
        #endif`
      );
  };
  leafMat.customProgramCacheKey = () => "estate-leaves-v3";
  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, leaves.length));
  leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  leafMesh.frustumCulled = false;
  leafMesh.castShadow = false;
  root.add(leafMesh);

  // Lush wind-blown meadow grass
  const grass: GrassRec[] = [];
  const grassTarget = Math.round(2850 * detail);
  let attempts = 0;
  while (grass.length < grassTarget && attempts < 17000) {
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
  installGrassSway(
    grassMat,
    {
      uTime: estateTime,
      uWind: estateWind,
      uWindX: estateWindX,
      uWindZ: estateWindZ,
      uBrushPos: estateBrushPos,
      uBrushStr: estateBrushStr,
      uDaylight: estateDaylight,
    },
    { freq2: 2.85, phaseMul: 1.8, posYFreq: 2.5, gw2Second: false, coeff: 0.19, cacheKey: "estate-grass-v5" }
  );
  const grassMesh = new THREE.InstancedMesh(bladeGeometry(0.125, 0.6, 3), grassMat, Math.max(1, grass.length));
  grassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grassMesh.frustumCulled = false;
  grassMesh.receiveShadow = true;
  root.add(grassMesh);

  // Seasonal wildflowers
  const flowers: FlowerRec[] = [];
  const flowerCols = ["#f4a7be", "#fff0e8", "#ffdc7a", "#e7c8f1", "#f27d9c", "#ffe2c2"].map((h) => new THREE.Color(h));
  const flowerTarget = Math.round(420 * detail);
  attempts = 0;
  while (flowers.length < flowerTarget && attempts < 7500) {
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
      s: rng.range(0.044, 0.088),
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
  let lastDayF = 1;
  // growthCurve: shared from ./growth

  const willowSpring = new THREE.Color("#92ba56");
  const willowSummer = new THREE.Color("#6e9c46");
  const willowAutumn = new THREE.Color("#c9a544");
  const willowWinter = new THREE.Color("#8a9486");
  function paintSeason(seasonW: number[], growth: number, litter = 0, moisture = 0, daylight = 1) {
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

    const cAttr = terrainGeo.attributes.color as THREE.BufferAttribute;
    const arr = cAttr.array as Float32Array;
    // Landed leaf litter stains the grass toward mulch brown (under the snow).
    const litterTint = clamp(litter, 0, 1) * 0.42;
    for (let k = 0; k < count; k++) {
      const m = mossMask[k];
      const sh = shade[k];
      let r = lerp(baseCol[k * 3], lerp(gD.r, gL.r, sh), m);
      let g = lerp(baseCol[k * 3 + 1], lerp(gD.g, gL.g, sh), m);
      let b = lerp(baseCol[k * 3 + 2], lerp(gD.b, gL.b, sh), m);
      const sn = m * snowMask[k] * snowAmt;
      const lt = m * litterTint * (1 - sn);
      r = lerp(r, MULCH_E.r, lt);
      g = lerp(g, MULCH_E.g, lt);
      b = lerp(b, MULCH_E.b, lt);
      const dkE = 1 - clamp(moisture, 0, 1) * 0.28 * m * (1 - sn);
      r *= dkE;
      g *= dkE;
      b *= dkE;
      arr[k * 3] = lerp(r, SNOW.r, sn);
      arr[k * 3 + 1] = lerp(g, SNOW.g, sn);
      arr[k * 3 + 2] = lerp(b, SNOW.b, sn);
    }
    cAttr.needsUpdate = true;

    for (const rm of rimMounds) {
      const rArr = rm.attr.array as Float32Array;
      for (let k = 0; k < rm.attr.count; k++) {
        const kk = rm.t[k];
        const up = clamp((rm.ys[k] + 0.8) * 0.45, 0, 1);
        const sn = up * snowAmt * 0.85;
        const ltR = litterTint * 0.8 * (1 - sn);
        rArr[k * 3] = lerp(lerp(lerp(gD.r, gL.r, kk), MULCH_E.r, ltR), SNOW.r, sn);
        rArr[k * 3 + 1] = lerp(lerp(lerp(gD.g, gL.g, kk), MULCH_E.g, ltR), SNOW.g, sn);
        rArr[k * 3 + 2] = lerp(lerp(lerp(gD.b, gL.b, kk), MULCH_E.b, ltR), SNOW.b, sn);
      }
      rm.attr.needsUpdate = true;
    }

    const capAmt = smoothstep(0.02, 0.72, winter);
    snowCapMesh.visible = capAmt > 0.01;
    roofSnowGroup.visible = capAmt > 0.08;
    for (let i = 0; i < snowItems.length; i++) {
      const it = snowItems[i];
      snowDummy.position.set(it.x, it.y - (1 - capAmt) * 0.05, it.z);
      snowDummy.rotation.set(0, it.rot, 0);
      snowDummy.scale.set(it.sx * capAmt, it.sy * capAmt, it.sz * capAmt);
      snowDummy.updateMatrix();
      snowCapMesh.setMatrixAt(i, snowDummy.matrix);
    }
    snowCapMesh.instanceMatrix.needsUpdate = true;

    // Willow seasonal tint (bright green spring -> lush summer -> yellow-gold autumn -> sparse winter)
    willowMat.color.setRGB(
      willowSpring.r * seasonW[0] + willowSummer.r * seasonW[1] + willowAutumn.r * seasonW[2] + willowWinter.r * seasonW[3],
      willowSpring.g * seasonW[0] + willowSummer.g * seasonW[1] + willowAutumn.g * seasonW[2] + willowWinter.g * seasonW[3],
      willowSpring.b * seasonW[0] + willowSummer.b * seasonW[1] + willowAutumn.b * seasonW[2] + willowWinter.b * seasonW[3]
    );
    willowMesh.visible = winter < 0.88;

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

    const nightOpen = 0.18 + 0.82 * smoothstep(0.03, 0.4, daylight);
    const flowerAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.wildflower, undefined, undefined, nightOpen);
    for (let i = 0; i < flowers.length; i++) {
      const f = flowers[i];
      const fade = smoothstep(f.retain - 0.08, f.retain + 0.004, flowerAmt);
      const gf = growthCurve(growth, f.order);
      let s = f.s * fade * gf;
      if (s < 0.0015) s = 0;
      posV.set(f.x, f.y, f.z);
      qTmp.setFromAxisAngle(UP, f.rot);
      scaleV.set(s, s * 0.8, s);
      m4.compose(posV, qTmp, scaleV);
      flowerMesh.setMatrixAt(i, m4);
    }
    flowerMesh.instanceMatrix.needsUpdate = true;

    roofMat.color.copy(roofBase).lerp(SNOW, winter * 0.45);
    lastWinter = winter;
  }

  function seasonDiff(a: number[], b: number[]) {
    if (b[0] < 0) return 10;
    return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]);
  }

  const boatState = new THREE.Vector4(0, 0, 0, 1);
  let egStrikePrev = 0;
  let egNextStrikeT = 0;
  let lastLitterE = 0;
  let lastMoistureE = 0;
  let lastT = 0;
  let lastRopeT = -1;

  /* ------------------------------ animation ------------------------------ */
  function update(
    time: number,
    seasonW: number[],
    lantern: number,
    wind: number,
    wetness: number,
    growth = 1,
    sampanPos?: THREE.Vector4,
    lanternBoost = 0,
    doorOpen = 0,
    teaVisible = 1,
    koiStates?: THREE.Vector4[],
    daylight?: number,
    litter = 0,
    moisture = 0
  ) {
    const dayF = daylight ?? 1;
    const dt = clamp(time - lastT, 0, 0.05);
    lastT = time;
    estateTime.value = time;
    estateWind.value = wind;
    const wd = windDirection(time);
    const wdX = wd.x;
    const wdZ = wd.z;
    estateWindX.value = wdX;
    estateWindZ.value = wdZ;
    estateBrushStr.value *= Math.exp(-dt * 3);
    estateDaylight.value = dayF;
    wfTime.value = time;
    // Waterfall flow follows wetness/season; deep winter freezes it to ice.
    {
      const wfWinter = seasonW[3];
      const flowTarget = clamp(0.55 + wetness * 0.85 + (1 - wfWinter) * 0.25, 0.3, 1.5) * (1 - wfWinter * 0.55);
      wfFlow += (flowTarget - wfFlow) * (1 - Math.exp(-dt * 1.2));
      const freezeTarget = smoothstep(0.55, 0.85, wfWinter);
      wfFreeze += (freezeTarget - wfFreeze) * (1 - Math.exp(-dt * 0.5));
      wfFlowU.value = wfFlow;
      wfFreezeU.value = wfFreeze;
    }

    if (
      seasonDiff(seasonW, lastSeason) > 0.002 ||
      Math.abs(seasonW[3] - lastWinter) > 0.003 ||
      Math.abs(growth - lastGrowth) > 0.002 ||
      Math.abs(litter - lastLitterE) > 0.03 ||
      Math.abs(moisture - lastMoistureE) > 0.03 ||
      Math.abs(dayF - lastDayF) > 0.03
    ) {
      paintSeason(seasonW, growth, litter, moisture, dayF);
      lastSeason = seasonW.slice();
      lastGrowth = growth;
      lastLitterE = litter;
      lastMoistureE = moisture;
      lastDayF = dayF;
    }

    // Subtle organic hearth flicker on lamps & windows at dusk/night
    const flicker = 0.94 + Math.sin(time * 5.7) * 0.035 + Math.sin(time * 13.1) * 0.025;
    const eff = lanternsOn ? 1 : 0;
    const lit = clamp(lantern, 0, 1.3) * eff;
    const litFlicker = lit * flicker;

    windowMat.emissiveIntensity = 0.04 + litFlicker * 2.15;
    shojiWarmMat.emissiveIntensity = 0.06 + litFlicker * 2.35;
    lanternMat.emissiveIntensity = 0.22 + litFlicker * 2.5;
    houseLight.intensity = litFlicker * 10.5;
    porchLight.intensity = litFlicker * 4.2;
    teaLight.intensity = litFlicker * 4.8;
    gardenLanternLight.intensity = (litFlicker + lanternBoost * 1.15 * eff) * 3.8;
    dockLanternLight.intensity = litFlicker * 4.6;
    bowLampLight.intensity = litFlicker * 2.6;

    // Gentle breeze motions on lanterns, noren curtain & wind chime
    for (let i = 0; i < porchLanterns.length; i++) {
      porchLanterns[i].rotation.z = Math.sin(time * 0.8 + i * 1.7) * 0.028 * wind;
    }
    dockLantern.rotation.z = Math.sin(time * 0.72 + 0.8) * 0.03 * wind;
    bowLanternPivot.rotation.z = Math.sin(time * 1.2 + 0.5) * 0.065 * wind;
    // Animate real hinged front door swing + gently part noren curtains as the Keeper walks inside/out!
    const dAmt = clamp(doorOpen, 0, 1);
    doorPivot.rotation.y = -dAmt * Math.PI * 0.62;
    foyerMat.emissiveIntensity = 0.25 + lit * 0.72 + dAmt * 0.55;
    for (let i = 0; i < norenPanels.length; i++) {
      norenPanels[i].rotation.x = Math.abs(Math.sin(time * 1.15 + i * 0.85)) * 0.14 * wind + 0.03 + (i === 1 ? dAmt * 0.34 : 0);
      norenPanels[i].rotation.z = (i - 1) * dAmt * 0.22;
    }
    if (chimeRing > 0.001) chimeRing *= Math.exp(-dt * 1.1);
    else chimeRing = 0;
    chimeGroup.rotation.z = Math.sin(time * 1.85) * 0.12 * wind + Math.sin(time * 7.8) * chimeRing * 0.5;
    chimeGroup.rotation.x = Math.cos(time * 1.35) * 0.07 * wind + Math.cos(time * 6.6 + 0.5) * chimeRing * 0.34;

    // Tea steam rising gently above the veranda teacup
    const stAttr = steamGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < steamCount; i++) {
      const age = (time * 0.34 + steamPhase[i]) % 1;
      stAttr.setXYZ(
        i,
        0.54 + Math.sin(time * 1.3 + i) * 0.05 * age + age * 0.08 * wind,
        0.78 + age * 0.65,
        0.44 + Math.cos(time * 1.1 + i * 1.5) * 0.04 * age
      );
    }
    stAttr.needsUpdate = true;
    // Steam disappears when the tea drinker leaves the veranda.
    steamMat.opacity = clamp(0.18 + seasonW[3] * 0.18, 0.14, 0.36) * clamp(teaVisible, 0, 1);

    // Waterfall plunge mist: ballistic ease-out rise, drift grows with flow,
    // particle count gated by flow fraction (a trickle mists less than a flood).
    const mAttr = mistGeo.attributes.position as THREE.BufferAttribute;
    const flowFrac = clamp(wfFlow, 0.08, 1);
    mistMat.opacity = 0.28 * clamp(wfFlow, 0.15, 1.3) * (1 - wfFreeze * 0.85);
    for (let i = 0; i < mistCount; i++) {
      if (mistPhase[i] > flowFrac + 0.15) {
        mAttr.setXYZ(i, 0, -500, 0);
        continue;
      }
      const age = (time * 0.28 + mistPhase[i]) % 1;
      const rise = 1 - Math.exp(-age * 3.2); // fast launch, buoyant settle
      mAttr.setXYZ(
        i,
        crag.x + 0.75 + Math.sin(i * 2.3 + time * 0.6) * 0.75 * age + wdX * age * age * 0.9 * wind,
        0.06 + rise * 0.62,
        crag.z + 1.25 + Math.cos(i * 1.9 + time * 0.5) * 0.7 * age + wdZ * age * age * 0.9 * wind
      );
    }
    mAttr.needsUpdate = true;

    // Boat bobbing + clickable impulse spring + dynamic mooring rope!
    const acc = -boatImpulse * 9.0 - boatImpulseVel * 1.85;
    boatImpulseVel += acc * dt;
    boatImpulse += boatImpulseVel * dt;

    // Skiff buoyancy from the shared CPU wave field (4-point hull sampling),
    // damped as the lake freezes solid around it.
    let skiffIce = 0;
    {
      const bw = ESTATE.x + boat.position.x;
      const bz = ESTATE.z + boat.position.z;
      const bh = boat.rotation.y;
      sampleBuoyancy(bw, bz, Math.sin(bh), Math.cos(bh), 1.15, 0.45, _skiffBuoy);
      skiffIce = envFields.iceAt(bw, bz);
    }
    boat.position.y = 0.04 + clamp(_skiffBuoy.heave, -0.09, 0.14) * 0.9 * (1 - skiffIce * 0.85) + boatImpulse * 0.055;
    boat.rotation.z = clamp(Math.atan(_skiffBuoy.slopeRight) * 0.85, -0.1, 0.1) * (1 - skiffIce * 0.8) + boatImpulse * 0.12;
    boat.rotation.x = -clamp(Math.atan(_skiffBuoy.slopeFwd) * 0.65, -0.06, 0.06) * (1 - skiffIce * 0.8) + boatImpulse * 0.04;
    boatState.set(
      ESTATE.x + boat.position.x,
      ESTATE.z + boat.position.z,
      Math.sin(boat.rotation.y),
      Math.cos(boat.rotation.y)
    );
    if (time - lastRopeT > 0.08 || Math.abs(boatImpulse) > 0.02) {
      updateMooringRope();
      lastRopeT = time;
    }

    // Living perched egret: tracks passing sampan, strikes at real koi in the
    // shallows (with a brief satiation cooldown afterwards) & dusk resting tuck!
    const egWorldX = ESTATE.x - 2.8;
    const egWorldZ = ESTATE.z + 7.2;
    const egStrikeX = ESTATE.x - 1.95;
    const egStrikeZ = ESTATE.z + 8.05;
    const dBoatEg = sampanPos ? Math.hypot(sampanPos.x - egWorldX, sampanPos.y - egWorldZ) : 99;
    const alert = smoothstep(9.5, 4.2, dBoatEg);
    // Nearest real koi to the strike point — the egret only strikes at actual prey.
    let prey: THREE.Vector4 | null = null;
    let preyDist = Infinity;
    if (koiStates) {
      for (const k of koiStates) {
        const d = Math.hypot(k.x - egStrikeX, k.y - egStrikeZ);
        if (d < preyDist) {
          preyDist = d;
          prey = k;
        }
      }
    }
    const strikeCyc = (time * 0.14) % 1.0;
    const canStrike = prey !== null && preyDist < 2.2 && dayF > 0.25 && alert < 0.3 && time > egNextStrikeT;
    const strikeDip = canStrike && strikeCyc > 0.86 && strikeCyc < 0.94
      ? Math.sin(((strikeCyc - 0.86) / 0.08) * Math.PI)
      : 0;
    if (strikeDip > 0.7 && egStrikePrev <= 0.7) {
      // Bill hits the water on the prey: ripple there, startle that koi, rest.
      const tx = prey ? prey.x : egStrikeX;
      const tz = prey ? prey.y : egStrikeZ;
      opts?.onRipple?.(tx, tz, 0.34);
      if (prey) {
        opts?.onKoiScare?.(tx, tz, 1.35);
        egNextStrikeT = time + 9;
      }
    }
    egStrikePrev = strikeDip;
    const tuck = smoothstep(0.35, 0.12, dayF) * (1 - alert);
    const lookBoat = sampanPos ? Math.atan2(sampanPos.x - egWorldX, sampanPos.y - egWorldZ) - egret.rotation.y : 0;
    const scanYaw = Math.sin(time * 0.36) * 0.42 + Math.sin(time * 0.14) * 0.18;
    // Neck targets a nearby koi when one is in the shallows (track before striking).
    let neckYaw = lerp(scanYaw, clamp(lookBoat, -1.0, 1.0), alert);
    if (prey && preyDist < 4.5) {
      const lookPrey = clamp(Math.atan2(prey.x - egWorldX, prey.y - egWorldZ) - egret.rotation.y, -1.0, 1.0);
      neckYaw = lerp(neckYaw, lookPrey, 0.65 * (1 - alert));
    }
    egNeck.rotation.y = neckYaw;
    egNeck.rotation.x = lerp(Math.sin(time * 0.62) * 0.06, -0.35, tuck) + strikeDip * 0.85 - alert * 0.14;
    egBody.rotation.x = -0.25 + strikeDip * 0.42 - alert * 0.08;
    egBody.scale.y = 1.0 + Math.sin(time * 1.45) * 0.025 + alert * 0.03;

    // Lily pads riding the shared wave field (heave + surface-slope tilt),
    // shrinking in winter; lotus blooms follow their parent pad.
    const padShrinkE = 1 - seasonW[3] * 0.42;
    for (let i = 0; i < padCount; i++) {
      const d = padData[i];
      const pwx = ESTATE.x + d.x;
      const pwz = ESTATE.z + d.z;
      sampleFloatSlope(pwx, pwz, Math.max(0.16, d.s * 0.8), _padBuoyE);
      const py = 0.032 + _padBuoyE.heave * 0.8 * (1 - envFields.iceAt(pwx, pwz) * 0.9);
      const tiltX = -Math.atan(_padBuoyE.slopeZ) * 0.75 + Math.sin(time * 0.45 + d.ph) * 0.012;
      const tiltZ = Math.atan(_padBuoyE.slopeX) * 0.75 + Math.sin(time * 0.55 + d.ph * 1.7) * 0.014;
      snowDummy.position.set(d.x, py, d.z);
      snowDummy.rotation.set(tiltX, d.rot + Math.sin(time * 0.2 + d.ph) * 0.05, tiltZ);
      snowDummy.scale.setScalar(d.s * padShrinkE);
      snowDummy.updateMatrix();
      pads.setMatrixAt(i, snowDummy.matrix);
      _padYE[i] = py;
      _padTiltE[i].setFromEuler(_lotusTiltE.set(tiltX, 0, tiltZ));
    }
    pads.instanceMatrix.needsUpdate = true;
    // Lotus blooms: seasonal phenology gate, night closing, and pad-following pose.
    const lotusFlowerAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.lotus, 0.2, 0.85);
    for (let i = 0; i < EST_LOTUS_COUNT; i++) {
      const f = smoothstep(lotusRetain[i] - 0.16, lotusRetain[i] + 0.02, lotusFlowerAmt) * growthCurve(growth, lotusOrder[i]);
      lotusGates[i] = f < 0.004 ? 0 : f;
    }
    const lotusClose = 1 - smoothstep(0.03, 0.4, dayF);
    for (let i = 0; i < EST_LOTUS_COUNT; i++) {
      const pi = lotusParent[i];
      const d = padData[pi];
      const pose = lotusPoses[i];
      pose.x = d.x + 0.05;
      pose.y = EST_LOTUS_YB + (_padYE[pi] - 0.032);
      pose.z = d.z + 0.05;
      pose.q.copy(_padTiltE[pi]);
    }
    paintLotusMesh(lotusMesh, lotusInsts, lotusPoses, lotusGates, lotusClose);
    const lotusW = seasonW[3];
    if (Math.abs(lotusW - lotusWinter) > 0.01) {
      lotusWinter = lotusW;
      recolorLotus(lotusMesh, lotusInsts, lotusW);
      for (let i = 0; i < padCount; i++) {
        col.copy(padData[i].tint).lerp(PAD_SNOW_E, lotusW * 0.45);
        pads.setColorAt(i, col);
      }
      if (pads.instanceColor) pads.instanceColor.needsUpdate = true;
    }

    // Upgraded expanding & smoothly fading chimney smoke puffs (no abrupt popping!)
    for (let i = 0; i < smokeCount; i++) {
      const sd = smokeSeed[i];
      const age = (time * 0.085 + sd.phase) % 1;
      const puff = smokePuffs[i];
      puff.position.set(
        smokeBase.x + age * 1.25 * wind * wdX + Math.sin(time * 0.48 + i * 0.9) * 0.28 * age * sd.spread,
        smokeBase.y + age * 3.5,
        smokeBase.z + age * (0.3 + 0.85 * wind * wdZ) + Math.cos(time * 0.38 + i * 1.4) * 0.22 * age * sd.sway
      );
      const sz = lerp(0.28, 1.48, Math.pow(age, 0.72));
      puff.scale.setScalar(sz);
      const fade = Math.sin(age * Math.PI); // smoothly 0 -> 1 -> 0
      // Thinner on bright summer days, fuller at dusk, night and in winter.
      const smokeAmt = clamp(0.5 + 0.55 * lit + 0.3 * seasonW[3], 0.3, 1.25);
      (puff.material as THREE.SpriteMaterial).opacity = fade * fade * (0.14 + (1 - lit) * 0.06) * smokeAmt;
    }

    // Rain wetness response
    const wet = clamp(wetness, 0, 1);
    roofMat.roughness = 0.46 - wet * 0.28;
    roofMat.metalness = 0.14 + wet * 0.16;
    timber.color.copy(timberBase).multiplyScalar(1 - wet * 0.2);
    timber.roughness = 0.72 - wet * 0.3;
    plaster.color.copy(plasterBase).multiplyScalar(1 - wet * 0.1);
    stone.color.copy(stoneBase).multiplyScalar(1 - wet * 0.2);
    stone.roughness = 0.92 - wet * 0.38;
    dockMat.color.copy(dockBase).multiplyScalar(1 - wet * 0.22);
    dockMat.roughness = 0.85 - wet * 0.36;
    rockMaterial.roughness = 0.94 - wet * 0.44;
    rockMaterial.metalness = wet * 0.08;
    const rTone = 1 - wet * 0.22;
    rockMaterial.color.setRGB(rTone, rTone, rTone);
    terrainMat.roughness = 0.96 - wet * 0.24;
    padMat.roughness = 0.72 - wet * 0.38;
  }

  paintSeason([0, 1, 0, 0], 1, 0, 0, 1);
  lastSeason = [0, 1, 0, 0];
  lastGrowth = 1;
  lastDayF = 1;
  update(0, [0, 1, 0, 0], 0, 1, 0, 1);
  root.updateMatrixWorld(true);

  const eaveCorners = [
    new THREE.Vector3(-3.12, 3.38, 2.58),
    new THREE.Vector3(3.12, 3.38, 2.58),
    new THREE.Vector3(-3.12, 3.38, -2.58),
    new THREE.Vector3(5.32, 2.1, 1.66),
  ].map((p) => house.localToWorld(p));

  const houseLanternWorld = house.localToWorld(new THREE.Vector3(0.4, 2.1, 2.4));
  const dockLanternWorld = dockLantern.getWorldPosition(new THREE.Vector3());
  const gardenLanternWorld = gardenLantern.getWorldPosition(new THREE.Vector3());
  gardenLanternWorld.y += 0.94;
  const chimeWorld = chimeGroup.getWorldPosition(new THREE.Vector3());
  const waterfallWorld = root.localToWorld(waterfallLocal.clone());

  return {
    group: root,
    house,
    boat,
    dock,
    terrain,
    rocks,
    sources,
    eaveCorners,
    houseLanternWorld,
    dockLanternWorld,
    gardenLanternWorld,
    chimeWorld,
    boatState,
    waterfallWorld,
    get waterfallFlow() {
      return wfFlow;
    },
    pokeBoat,
    setBrush,
    toggleLanterns,
    ringChime,
    update,
  };
}
