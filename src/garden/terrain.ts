import * as THREE from "three";
import { envFields } from "./envFields";
import { scatterRingPads } from "./aquatics";
import { ISLAND, PAVILION, STAIR, stairLocal, GRASS_PALETTES, isOnIsland1Road, I1_DOCK_BASE, I1_DOCK_ROT, I1_DOCK_LEN } from "./config";
import { Rng, clamp, lerp, smoothstep, fbm2, fbm3, noise2, TAU } from "./utils";
import { growthCurve, flowerAmount, FLOWER_PHENOLOGY } from "./growth";
import { buildLotus, makeLotusMesh, paintLotusMesh, recolorLotus, type LotusInst, type LotusPose } from "./lotus";
import { sampleFloatSlope, type FloatSlopeSample } from "./water";

/**
 * The island: one analytic height field shared by the mesh, object placement
 * and a rocky, mossy skin. Includes boulders, a tall scholar-rock spire,
 * winter snow caps and floating lily pads.
 */

const RX = ISLAND.rx;
const RZ = ISLAND.rz;

function edgeAt(th: number) {
  return 1 + 0.055 * Math.sin(th * 3 + 0.7) + 0.042 * Math.sin(th * 5 - 1.2) + 0.032 * Math.sin(th * 8 + 2.4) + 0.018 * Math.sin(th * 13 + 0.3);
}

export function islandHeight(x: number, z: number) {
  const nx = x / RX;
  const nz = z / RZ;
  const th = Math.atan2(nz, nx);
  const u = Math.hypot(nx, nz) / edgeAt(th);
  let h: number;
  if (u <= 1.08) {
    const q = Math.min(u, 1);
    h = 2.42 * Math.pow(Math.max(0, 1 - Math.pow(q, 2.2)), 1.15);
    h -= 2.7 * smoothstep(0.9, 1.055, u);
    const env = smoothstep(0.16, 0.5, u) * (1 - smoothstep(0.86, 1.02, u));
    h += env * ((fbm2(x * 0.34 + 5.2, z * 0.34 + 1.3, 4) - 0.5) * 0.62 + (noise2(x * 1.35 + 9, z * 1.35) - 0.5) * 0.16);
    // gently raise & flatten the ground under the pavilion
    const dp = Math.hypot(x - PAVILION.x, z - PAVILION.z);
    h = lerp(h, Math.max(h, 2.3), smoothstep(3.5, 2.0, dp));
  } else {
    h = -2.7;
  }

  // cut a corridor for the stair
  const st = stairLocal(x, z);
  if (st.t > -0.12 && st.t < 1.16) {
    const ramp = STAIR.top - (STAIR.top - STAIR.bottom) * clamp(st.t, 0, 1) - 0.34;
    const corridor =
      smoothstep(1.38, 0.72, st.d) * smoothstep(-0.12, 0.02, st.t) * (1 - smoothstep(1.02, 1.16, st.t));
    h = lerp(h, ramp, corridor);
  }
  // Cut a shallow boat slip under the Island-1 dock so the shoreline can never
  // poke up through the planks / cover the landing-to-dock join.
  {
    const dx = x - I1_DOCK_BASE.x;
    const dz = z - I1_DOCK_BASE.z;
    const lx = dx * Math.cos(I1_DOCK_ROT) - dz * Math.sin(I1_DOCK_ROT);
    const lz = dx * Math.sin(I1_DOCK_ROT) + dz * Math.cos(I1_DOCK_ROT);
    if (lz > 0.05 && lz < I1_DOCK_LEN + 0.5) {
      const lat = smoothstep(1.5, 0.95, Math.abs(lx));
      const along =
        smoothstep(0.05, 0.3, lz) * (1 - smoothstep(I1_DOCK_LEN, I1_DOCK_LEN + 0.5, lz));
      const bed = lerp(0.18, -0.9, smoothstep(0.2, 1.8, lz));
      h = lerp(h, Math.min(h, bed), lat * along);
    }
  }
  return h;
}

/** Is this spot usable for small planting? (avoids the pavilion, stair, and village roads!) */
export function canPlant(x: number, z: number, margin = 0.25) {
  const dp = Math.hypot(x - PAVILION.x, z - PAVILION.z);
  if (dp < 2.55 + margin) return false;
  const st = stairLocal(x, z);
  // Wider/longer clear corridor than the treads themselves: leaning blades at
  // the corridor edge were spilling onto the steps, and planting resumed
  // right at the stair foot (owner QA: greenery covering stairs + dock).
  if (st.t > -0.08 && st.t < 1.24 && st.d < STAIR.width * 0.5 + 0.55 + margin) return false;
  // Island-1 boat dock deck + shoreline apron stay clear of planting.
  {
    const dx = x - I1_DOCK_BASE.x;
    const dz = z - I1_DOCK_BASE.z;
    const lx = dx * Math.cos(I1_DOCK_ROT) - dz * Math.sin(I1_DOCK_ROT);
    const lz = dx * Math.sin(I1_DOCK_ROT) + dz * Math.cos(I1_DOCK_ROT);
    if (Math.abs(lx) <= 1.0 + margin && lz >= -0.6 - margin && lz <= I1_DOCK_LEN + 0.35 + margin) return false;
  }
  if (isOnIsland1Road(x, z, margin * 0.55)) return false;
  return true;
}

/* ------------------------------------------------------------------ */
/*  Materials                                                          */
/* ------------------------------------------------------------------ */

const ROCK_DARK = new THREE.Color("#565f70");
const ROCK_MID = new THREE.Color("#808894");
const ROCK_LIGHT = new THREE.Color("#b4b9c0");
const ROCK_WARM = new THREE.Color("#91897d");
const MOSS_DARK = new THREE.Color("#3f5a22");
const MOSS_LIGHT = new THREE.Color("#82a041");
const SNOW_COLOR = new THREE.Color("#e9eff5");
const MULCH_COLOR = new THREE.Color("#6b5136");
const _c = new THREE.Color();
const _c2 = new THREE.Color();

const rockMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.94,
  metalness: 0.0,
  flatShading: true,
});

/** Pale limestone with dark hollows — the reference scene's perforated
 *  taihu scholar stone on the left shore. */
function scholarRockTexture() {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#dcd6c8";
  ctx.fillRect(0, 0, 256, 256);
  const rng = new Rng(4242);
  // weathered speckle
  for (let i = 0; i < 900; i++) {
    const v = rng.range(150, 235) | 0;
    ctx.fillStyle = `rgba(${v},${v - 6},${v - 16},${rng.range(0.1, 0.3).toFixed(2)})`;
    ctx.fillRect(rng.range(0, 256), rng.range(0, 256), rng.range(1, 3), rng.range(1, 3));
  }
  // faint vertical weathering streaks
  ctx.strokeStyle = "rgba(120,114,100,0.16)";
  for (let i = 0; i < 9; i++) {
    ctx.lineWidth = rng.range(2, 7);
    const x = rng.range(0, 256);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + rng.range(-12, 12), 84, x + rng.range(-12, 12), 170, x + rng.range(-8, 8), 256);
    ctx.stroke();
  }
  // the perforations: dark hollows with a lit lower lip
  const holes = 16;
  for (let i = 0; i < holes; i++) {
    const x = rng.range(14, 242);
    const y = rng.range(16, 240);
    const rx = rng.range(7, 22);
    const ry = rng.range(9, 30);
    const rot = rng.range(-0.7, 0.7);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    // soft dark halo
    ctx.fillStyle = "rgba(90,86,76,0.35)";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + 3.5, ry + 3.5, 0, 0, TAU);
    ctx.fill();
    // hollow core
    const g = ctx.createLinearGradient(0, -ry, 0, ry);
    g.addColorStop(0, "#39352e");
    g.addColorStop(0.7, "#4a463e");
    g.addColorStop(1, "#6b665b");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    // lit lower lip
    ctx.strokeStyle = "rgba(236,231,218,0.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 1.5, rx - 1, ry - 1, 0, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.6, 1.2);
  return tex;
}

const scholarMaterial = new THREE.MeshStandardMaterial({
  map: scholarRockTexture(),
  vertexColors: false,
  roughness: 0.9,
  flatShading: true,
});

const snowMaterial = new THREE.MeshStandardMaterial({
  color: "#eef3f8",
  roughness: 0.86,
  metalness: 0.0,
  flatShading: false,
});

/* ------------------------------------------------------------------ */
/*  Boulder geometry                                                   */
/* ------------------------------------------------------------------ */

function rockGeometry(seed: number, sx: number, sy: number, sz: number, detail: number, rough: number) {
  // A smooth, welded boulder (sphere topology) pushed around by noise, so it
  // catches the light like weathered garden stone instead of a faceted gem.
  const seg = detail <= 1 ? 14 : detail === 2 ? 22 : 30;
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
    let r = 1 + (nn - 0.5) * 0.6 * rough + (n2 - 0.5) * 0.34 * rough + (n3 - 0.5) * 0.1 * rough;
    // craggy top, broad shoulders, slightly flattened root
    const top = y > 0.35 ? 1 - (y - 0.35) * 0.24 : 1;
    const waist = 1 + 0.09 * Math.sin(y * 2.4 + seed);
    // crisp planar chisel faces for a quarried-stone silhouette
    const facet = (Math.round(x * 1.6) / 1.6 - x) * 0.18 + (Math.round(y * 1.6) / 1.6 - y) * 0.12 + (Math.round(z * 1.6) / 1.6 - z) * 0.18;
    pos.setXYZ(i, (x * r + facet) * sx * top * waist, (y * r + facet * 0.8) * sy * (y < 0 ? 0.84 : 1), (z * r + facet) * sz * top * waist);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = fbm3(x * 1.1 + seed, y * 1.1 + 8.3, z * 1.1 - 4.7, 3);
    _c.copy(ROCK_DARK).lerp(ROCK_MID, smoothstep(0.25, 0.75, t));
    if (rng.next() > 0.35) _c.lerp(ROCK_LIGHT, rng.range(0.05, 0.42) * (0.4 + t * 0.6));
    if (rng.next() > 0.72) _c.lerp(ROCK_WARM, rng.range(0.05, 0.22));
    const ny = nrm.getY(i);
    const moss = smoothstep(0.3, 0.8, ny) * smoothstep(0.35, 0.7, fbm2(x * 2.4 + seed, z * 2.4 - seed * 0.3, 3));
    if (moss > 0.02) {
      _c2.copy(MOSS_DARK).lerp(MOSS_LIGHT, fbm2(x * 5.1 + 2.0, z * 5.1 + seed, 2));
      _c.lerp(_c2, moss * 0.72);
    }
    colors[i * 3] = _c.r;
    colors[i * 3 + 1] = _c.g;
    colors[i * 3 + 2] = _c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

/* ------------------------------------------------------------------ */
/*  Main factory                                                       */
/* ------------------------------------------------------------------ */

export interface TerrainApi {
  group: THREE.Group;
  mesh: THREE.Mesh;
  rocks: THREE.Mesh[];
  heightAt: (x: number, z: number) => number;
  update: (time: number, seasonW: number[], winter: number, litter?: number, moisture?: number, growth?: number, daylight?: number) => void;
  setWetness: (wetness: number) => void;
}

export function createTerrain(): TerrainApi {
  const group = new THREE.Group();
  group.name = "island";
  const rng = new Rng(31415);

  /* ---------- terrain shell ---------- */
  const rings = 64;
  const seg = 224;
  const uMax = 1.075;
  const count = rings * seg;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const baseCol = new Float32Array(count * 3);
  const mask = new Float32Array(count);
  const shade = new Float32Array(count);
  const snowMask = new Float32Array(count);
  const baseTmp = new THREE.Color();

  for (let j = 0; j < rings; j++) {
    const uu = uMax * Math.pow((j + 1) / rings, 0.92);
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * TAU;
      const e = edgeAt(th);
      const x = Math.cos(th) * RX * e * uu;
      const z = Math.sin(th) * RZ * e * uu;
      const k = j * seg + i;
      positions[k * 3] = x;
      positions[k * 3 + 1] = islandHeight(x, z);
      positions[k * 3 + 2] = z;
    }
  }

  // sea-worn base colours + moss mask
  for (let k = 0; k < count; k++) {
    const x = positions[k * 3];
    const y = positions[k * 3 + 1];
    const z = positions[k * 3 + 2];
    const n1 = fbm2(x * 0.62 + 3.3, z * 0.62 - 8.1, 3);
    const n2 = fbm2(x * 1.7 - 1.1, z * 1.7 + 6.6, 3);

    if (y < -0.05) {
      baseTmp.set("#3a4232").lerp(_c.set("#5e5c4a"), n1 * 0.7);
    } else if (y < 0.18 + n1 * 0.22) {
      baseTmp.set("#4a5238").lerp(_c.set("#63604c"), n1);
    } else {
      baseTmp.set("#565a3a").lerp(_c.set("#6f7350"), n2);
      baseTmp.lerp(_c.set("#83785a"), smoothstep(0.6, 0.9, n1) * 0.35);
    }
    baseCol[k * 3] = baseTmp.r;
    baseCol[k * 3 + 1] = baseTmp.g;
    baseCol[k * 3 + 2] = baseTmp.b;

    const patch = smoothstep(0.36, 0.62, fbm2(x * 0.28 + 8.1, z * 0.28 + 2.7, 3));
    const m = smoothstep(0.06, 0.36, y + (n2 - 0.5) * 0.36) * clamp(0.62 + patch * 0.75, 0, 1) * (1 - smoothstep(0.93, 1.0, Math.hypot(x / RX, z / RZ)) * 0.35);
    mask[k] = m;
    shade[k] = clamp(fbm2(x * 0.9 - 3.3, z * 0.9 + 7.7, 3) * 1.25 - 0.1, 0, 1);
    snowMask[k] = smoothstep(0.28, 0.72, fbm2(x * 0.75 + 13.0, z * 0.75 + 4.0, 3));
  }

  const indices = new Uint32Array((rings - 1) * seg * 6);
  let ptr = 0;
  for (let j = 0; j < rings - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const i2 = (i + 1) % seg;
      const a = j * seg + i;
      const b = (j + 1) * seg + i;
      const c = (j + 1) * seg + i2;
      const d = j * seg + i2;
      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = b;
      indices[ptr++] = d;
      indices[ptr++] = c;
      indices[ptr++] = b;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.name = "terrain";
  terrainMesh.frustumCulled = false;
  group.add(terrainMesh);

  const wCur = [0, 1, 0, 0];
  // Filled in further below (the rim planting), repainted with every season.
  const rimMounds: { attr: THREE.BufferAttribute; t: Float32Array; ys: Float32Array }[] = [];
  function paint(seasonW: number[], winter: number, litter = 0, moisture = 0) {
    const cAttr = geo.attributes.color as THREE.BufferAttribute;
    const arr = cAttr.array as Float32Array;
    // seasonal grass blend
    const gD = [0, 0, 0];
    const gL = [0, 0, 0];
    for (let s = 0; s < 4; s++) {
      const w = seasonW[s];
      gD[0] += GRASS_PALETTES[s][0].r * w;
      gD[1] += GRASS_PALETTES[s][0].g * w;
      gD[2] += GRASS_PALETTES[s][0].b * w;
      gL[0] += GRASS_PALETTES[s][3].r * w;
      gL[1] += GRASS_PALETTES[s][3].g * w;
      gL[2] += GRASS_PALETTES[s][3].b * w;
    }
    const snowAmt = smoothstep(0.03, 0.7, winter) * 0.92;
    // Landed leaf litter stains the grass toward mulch brown (under the snow).
    const litterTint = clamp(litter, 0, 1) * 0.42;
    for (let k = 0; k < count; k++) {
      const m = mask[k];
      const sh = shade[k];
      let r = lerp(baseCol[k * 3], lerp(gD[0], gL[0], sh), m);
      let g = lerp(baseCol[k * 3 + 1], lerp(gD[1], gL[1], sh), m);
      let b = lerp(baseCol[k * 3 + 2], lerp(gD[2], gL[2], sh), m);
      const sn = m * snowMask[k] * snowAmt;
      const lt = m * litterTint * (1 - sn);
      r = lerp(r, MULCH_COLOR.r, lt);
      g = lerp(g, MULCH_COLOR.g, lt);
      b = lerp(b, MULCH_COLOR.b, lt);
      // Damp soil darkens the ground (avg moisture from EnvFields).
      const dk = 1 - clamp(moisture, 0, 1) * 0.28 * m * (1 - sn);
      r *= dk;
      g *= dk;
      b *= dk;
      r = lerp(r, SNOW_COLOR.r, sn);
      g = lerp(g, SNOW_COLOR.g, sn);
      b = lerp(b, SNOW_COLOR.b, sn);
      arr[k * 3] = r;
      arr[k * 3 + 1] = g;
      arr[k * 3 + 2] = b;
    }
    cAttr.needsUpdate = true;

    // the mossy rim mounds follow the same seasonal palette (and snow)
    for (const rm of rimMounds) {
      const arr = rm.attr.array as Float32Array;
      for (let k = 0; k < rm.attr.count; k++) {
        const kk = rm.t[k];
        const up = clamp((rm.ys[k] + 0.8) * 0.45, 0, 1);
        const sn = up * snowAmt * 0.85;
        const r0 = lerp(gD[0], gL[0], kk);
        const g0 = lerp(gD[1], gL[1], kk);
        const b0 = lerp(gD[2], gL[2], kk);
        const ltR = litterTint * 0.8 * (1 - sn);
        arr[k * 3] = lerp(lerp(r0, MULCH_COLOR.r, ltR), SNOW_COLOR.r, sn);
        arr[k * 3 + 1] = lerp(lerp(g0, MULCH_COLOR.g, ltR), SNOW_COLOR.g, sn);
        arr[k * 3 + 2] = lerp(lerp(b0, MULCH_COLOR.b, ltR), SNOW_COLOR.b, sn);
      }
      rm.attr.needsUpdate = true;
    }
  }
  paint(wCur, 0);

  /* ---------- boulders ---------- */
  const rocks: THREE.Mesh[] = [];
  const snowItems: { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }[] = [];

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
    const detail = spec.detail ?? 2;
    const g = rockGeometry(seed, spec.sx, spec.sy, spec.sz, detail, spec.rough ?? 1);
    const m = new THREE.Mesh(g, rockMaterial);
    const baseY = spec.y ?? islandHeight(spec.x, spec.z) + spec.sy * (1 - (spec.sink ?? 0.34));
    m.position.set(spec.x, baseY, spec.z);
    m.rotation.set((rng.next() - 0.5) * (spec.tilt ?? 0.22), spec.rot ?? rng.range(0, TAU), (rng.next() - 0.5) * (spec.tilt ?? 0.22));
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    rocks.push(m);

    if (spec.sy > 0.42 && baseY > 0.6) {
      snowItems.push({
        x: spec.x + (rng.next() - 0.5) * spec.sx * 0.25,
        y: baseY + spec.sy * 0.8,
        z: spec.z + (rng.next() - 0.5) * spec.sz * 0.25,
        sx: spec.sx * rng.range(0.55, 0.78),
        sy: spec.sy * rng.range(0.16, 0.24),
        sz: spec.sz * rng.range(0.55, 0.78),
        rot: rng.range(0, TAU),
      });
    }
    return m;
  };

  // proud boulders around the shore
  const shoreRocks: RockSpec[] = [
    { x: -4.9, z: 4.1, sx: 2.05, sy: 0.92, sz: 1.5, sink: 0.4 },
    { x: -7.5, z: 3.0, sx: 1.7, sy: 0.85, sz: 1.3, sink: 0.38 },
    { x: -2.5, z: 5.0, sx: 1.35, sy: 0.66, sz: 1.05, sink: 0.42 },
    { x: -9.9, z: 1.4, sx: 1.4, sy: 0.8, sz: 1.2, sink: 0.4 },
    { x: -6.4, z: 4.7, sx: 1.05, sy: 0.58, sz: 0.9, sink: 0.42 },
    { x: 4.15, z: 5.17, sx: 1.5, sy: 0.74, sz: 1.2, sink: 0.4 },
    { x: 7.7, z: 3.3, sx: 1.75, sy: 0.86, sz: 1.35, sink: 0.4 },
    { x: 10.0, z: 1.2, sx: 1.35, sy: 0.78, sz: 1.15, sink: 0.4 },
    { x: 2.2, z: 5.6, sx: 0.95, sy: 0.52, sz: 0.85, sink: 0.44 },
    { x: 7.5, z: 5.3, sx: 0.8, sy: 0.48, sz: 0.7, sink: 0.44 },
    { x: 9.6, z: -1.4, sx: 1.4, sy: 0.8, sz: 1.15, sink: 0.4 },
    { x: -1.4, z: -5.6, sx: 1.5, sy: 0.72, sz: 1.05, sink: 0.42 },
    { x: 3.0, z: -5.4, sx: 1.4, sy: 0.7, sz: 1.0, sink: 0.42 },
    { x: -7.0, z: -4.0, sx: 1.5, sy: 0.8, sz: 1.15, sink: 0.42 },
    { x: 0.6, z: 6.6, sx: 1.0, sy: 0.46, sz: 0.8, sink: 0.46 },
    { x: -3.6, z: 6.1, sx: 0.92, sy: 0.5, sz: 0.82, sink: 0.46, detail: 2 },
    { x: 3.57, z: 6.3, sx: 0.88, sy: 0.46, sz: 0.78, sink: 0.46, detail: 2 },
    { x: -10.9, z: -0.6, sx: 1.2, sy: 0.7, sz: 1.05, sink: 0.42, detail: 2 },
    { x: 10.9, z: 0.2, sx: 1.05, sy: 0.62, sz: 0.92, sink: 0.44, detail: 2 },
    { x: -8.6, z: 3.9, sx: 0.95, sy: 0.52, sz: 0.82, sink: 0.46, detail: 2 },
    { x: -5.5, z: 5.7, sx: 0.8, sy: 0.44, sz: 0.7, sink: 0.48, detail: 2 },
    { x: 8.9, z: 3.6, sx: 0.86, sy: 0.46, sz: 0.76, sink: 0.47, detail: 2 },
    { x: -3.0, z: -6.1, sx: 1.0, sy: 0.55, sz: 0.86, sink: 0.46, detail: 2 },
    { x: 6.3, z: -4.5, sx: 1.05, sy: 0.58, sz: 0.9, sink: 0.45, detail: 2 },
  ];
  shoreRocks.forEach((r, i) => {
    // NEVER let any boulder encroach on the stair treads, the stair-to-dock transition, the Island 1 boat dock, OR the Moon Bridge road!
    const sl = stairLocal(r.x, r.z);
    if (sl.t > -0.15 && sl.t < 2.2 && sl.d < STAIR.width * 0.5 + Math.max(r.sx, r.sz) * 0.65 + 0.35) return;
    if (isOnIsland1Road(r.x, r.z, Math.max(r.sx, r.sz) * 0.62 + 0.28)) return;
    const k = 0.88;
    addRock({ ...r, sx: r.sx * k, sy: r.sy * k, sz: r.sz * k }, 100 + i * 7);
  });

  // boulders scattered over the plateau
  const topRocks: RockSpec[] = [
    { x: -1.7, z: 1.0, sx: 0.95, sy: 0.55, sz: 0.8, sink: 0.36, detail: 2 },
    { x: 1.83, z: 2.5, sx: 0.85, sy: 0.5, sz: 0.75, sink: 0.36, detail: 2 },
    { x: -3.5, z: 2.3, sx: 0.8, sy: 0.48, sz: 0.7, sink: 0.36, detail: 1 },
    { x: 2.9, z: -2.2, sx: 1.05, sy: 0.6, sz: 0.85, sink: 0.36, detail: 2 },
    { x: -5.1, z: 1.0, sx: 1.2, sy: 0.58, sz: 1.0, sink: 0.38, detail: 2 },
    { x: 5.5, z: 2.1, sx: 0.9, sy: 0.5, sz: 0.75, sink: 0.36, detail: 2 },
    { x: 4.8, z: -1.9, sx: 1.0, sy: 0.56, sz: 0.8, sink: 0.36, detail: 2 },
    { x: -6.6, z: -0.6, sx: 1.1, sy: 0.55, sz: 0.95, sink: 0.4, detail: 1 },
    { x: 8.2, z: -0.4, sx: 0.95, sy: 0.52, sz: 0.8, sink: 0.38, detail: 1 },
    { x: -0.9, z: 3.4, sx: 0.8, sy: 0.44, sz: 0.7, sink: 0.4, detail: 1 },
    { x: -1.2, z: -3.6, sx: 1.2, sy: 0.62, sz: 0.95, sink: 0.36, detail: 2 },
  ];
  topRocks.forEach((r, i) => {
    const sl = stairLocal(r.x, r.z);
    if (sl.t > -0.15 && sl.t < 2.2 && sl.d < STAIR.width * 0.5 + Math.max(r.sx, r.sz) * 0.65 + 0.35) return;
    if (isOnIsland1Road(r.x, r.z, Math.max(r.sx, r.sz) * 0.62 + 0.28)) return;
    addRock(r, 400 + i * 5);
  });

  // low planting that spills over the rim and hides the join with the water
  for (let i = 0; i < 52; i++) {
    const slope = i / 52;
    const th = slope * TAU + rng.range(-0.045, 0.045);
    const e = edgeAt(th);
    const u = rng.range(0.865, 0.995);
    const x = Math.cos(th) * RX * e * u;
    const z = Math.sin(th) * RZ * e * u;
    if (stairLocal(x, z).d < 1.55 && stairLocal(x, z).t > -0.1 && stairLocal(x, z).t < 2.15) continue;
    const y = Math.max(islandHeight(x, z), -0.08);
    const rad = rng.range(0.45, 0.95);
    if (isOnIsland1Road(x, z, rad * 0.65 + 0.25)) continue;
    const g = rockGeometry(700 + i * 3, rad, rad * rng.range(0.5, 0.85), rad * rng.range(0.7, 1.0), 1, 1.25);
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
    group.add(m);
  }

  // the tall, twisted, perforated scholar rock on the left shore
  const sr = { x: -9.35, z: -0.35 };
  const srBase = islandHeight(sr.x, sr.z);
  const sr1 = addRock({ x: sr.x, z: sr.z, sx: 1.7, sy: 0.98, sz: 1.25, y: srBase + 0.62, rot: 0.6, detail: 2, rough: 1.3, tilt: 0.1 }, 911);
  const sr2 = addRock({ x: sr.x - 0.18, z: sr.z + 0.06, sx: 0.92, sy: 1.08, sz: 0.78, y: srBase + 1.9, rot: 2.1, detail: 2, rough: 1.4, tilt: 0.22 }, 912);
  sr2.rotation.z += 0.14;
  const sr3 = addRock({ x: sr.x + 0.03, z: sr.z - 0.07, sx: 0.5, sy: 0.72, sz: 0.44, y: srBase + 3.2, rot: 0.9, detail: 2, rough: 1.45, tilt: 0.28 }, 913);
  sr3.rotation.z -= 0.24;
  for (const m of [sr1, sr2, sr3]) m.material = scholarMaterial;
  addRock({ x: sr.x - 1.25, z: sr.z + 0.75, sx: 0.6, sy: 0.42, sz: 0.55, sink: 0.42, detail: 1, rough: 1.2 }, 914);
  addRock({ x: sr.x + 1.2, z: sr.z + 0.55, sx: 0.55, sy: 0.36, sz: 0.5, sink: 0.44, detail: 1, rough: 1.2 }, 915);

  /* ---------- snow caps ---------- */
  const snowGeo = new THREE.IcosahedronGeometry(1, 1);
  const snowMesh = new THREE.InstancedMesh(snowGeo, snowMaterial, Math.max(1, snowItems.length));
  snowMesh.castShadow = false;
  snowMesh.receiveShadow = true;
  snowMesh.frustumCulled = false;
  snowMesh.renderOrder = 0;
  group.add(snowMesh);
  const dummy = new THREE.Object3D();
  let snowCur = -1;
  function paintSnow(winter: number) {
    const amt = smoothstep(0.02, 0.72, winter);
    if (Math.abs(amt - snowCur) < 0.002) return;
    snowCur = amt;
    snowMesh.visible = amt > 0.01;
    for (let i = 0; i < snowItems.length; i++) {
      const it = snowItems[i];
      dummy.position.set(it.x, it.y - (1 - amt) * 0.05, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.set(it.sx * amt, it.sy * amt, it.sz * amt);
      dummy.updateMatrix();
      snowMesh.setMatrixAt(i, dummy.matrix);
    }
    snowMesh.instanceMatrix.needsUpdate = true;
  }
  paintSnow(0);

  /* ---------- floating lily pads ---------- */
  const padGeo = new THREE.CircleGeometry(1, 18, 0.28, TAU - 0.56);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({ color: "#4c6a37", roughness: 0.82, side: THREE.DoubleSide });
  const padCount = 18;
  const pads = new THREE.InstancedMesh(padGeo, padMat, padCount);
  pads.frustumCulled = false;
  pads.receiveShadow = true;
  group.add(pads);
  const padData = scatterRingPads(rng, {
    rx: RX,
    rz: RZ,
    edge: edgeAt,
    count: padCount,
    erMin: 1.075,
    erMax: 1.22,
    sMin: 0.2,
    sMax: 0.48,
    // keep the pads off the stair landing
    avoid: { x: STAIR.bx, z: STAIR.bz, r: 2.0, dz: -1.4 },
  });
  // detailed star lotus blossoms on the outer pad ring (shared builder)
  const LOTUS_COUNT = 12;
  const LOTUS_YB = 0.062;
  const lotusInsts: LotusInst[] = [];
  const lotusParent: number[] = [];
  const lotusRetain: number[] = [];
  const lotusOrder: number[] = [];
  for (let i = 0; i < LOTUS_COUNT; i++) {
    const d = padData[(i + 2) % padCount];
    buildLotus(lotusInsts, i, {
      x: d.x + 0.05,
      z: d.z + 0.05,
      s: d.s * 1.9,
      ph: d.ph,
      white: i % 5 === 1 || i % 5 === 4,
      bud: i % 7 === 3,
      y: LOTUS_YB,
    }, rng);
    lotusParent.push((i + 2) % padCount);
    const h = ((i * 0.6180339) % 1 + 1) % 1;
    lotusRetain.push(h * 0.85);
    lotusOrder.push(h * 0.5);
  }
  const lotusMesh = makeLotusMesh(lotusInsts);
  group.add(lotusMesh);
  const lotusPoses: LotusPose[] = [];
  for (let i = 0; i < LOTUS_COUNT; i++) lotusPoses.push({ x: 0, y: 0, z: 0, q: new THREE.Quaternion() });
  const lotusGates = new Float32Array(LOTUS_COUNT);
  let lotusWinter = -1;
  const PAD_BASE = new THREE.Color("#4c6a37");
  const PAD_SNOW = new THREE.Color("#dfe8ee");

  /* ---------- update ---------- */
  const _padBuoy: FloatSlopeSample = { heave: 0, slopeX: 0, slopeZ: 0 };
  const _padTilt: THREE.Quaternion[] = [];
  const _padY = new Float32Array(padCount);
  for (let i = 0; i < padCount; i++) _padTilt.push(new THREE.Quaternion());
  const _lotusTiltE = new THREE.Euler();
  let lastLitter = 0;
  let lastMoisture = 0;
  function update(time: number, seasonW: number[], winter: number, litter = 0, moisture = 0, growth = 1, daylight = 1) {
    let changed = Math.abs(seasonW[0] - wCur[0]) + Math.abs(seasonW[1] - wCur[1]) + Math.abs(seasonW[2] - wCur[2]) + Math.abs(seasonW[3] - wCur[3]);
    if (changed > 0.002 || Math.abs(litter - lastLitter) > 0.03 || Math.abs(moisture - lastMoisture) > 0.03) {
      for (let s = 0; s < 4; s++) wCur[s] = seasonW[s];
      lastLitter = litter;
      lastMoisture = moisture;
      paint(seasonW, winter, litter, moisture);
    }
    paintSnow(winter);

    // Seasonal + diel lotus gate (species phenology, pads shrink in winter).
    const flowerAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.lotus, 0.2, 0.85);
    for (let i = 0; i < LOTUS_COUNT; i++) {
      const f = smoothstep(lotusRetain[i] - 0.16, lotusRetain[i] + 0.02, flowerAmt) * growthCurve(growth, lotusOrder[i]);
      lotusGates[i] = f < 0.004 ? 0 : f;
    }
    const padShrink = 1 - winter * 0.42;
    // Lily pads riding the shared wave field (heave + surface-slope tilt).
    for (let i = 0; i < padCount; i++) {
      const d = padData[i];
      sampleFloatSlope(d.x, d.z, Math.max(0.16, d.s * 0.8), _padBuoy);
      const py = 0.032 + _padBuoy.heave * 0.8 * (1 - envFields.iceAt(d.x, d.z) * 0.9);
      const tiltX = -Math.atan(_padBuoy.slopeZ) * 0.75 + Math.sin(time * 0.45 + d.ph) * 0.012;
      const tiltZ = Math.atan(_padBuoy.slopeX) * 0.75 + Math.sin(time * 0.55 + d.ph * 1.7) * 0.014;
      dummy.position.set(d.x, py, d.z);
      dummy.rotation.set(tiltX, d.rot + Math.sin(time * 0.2 + d.ph) * 0.05, tiltZ);
      dummy.scale.setScalar(d.s * padShrink);
      dummy.updateMatrix();
      pads.setMatrixAt(i, dummy.matrix);
      _padY[i] = py;
      _padTilt[i].setFromEuler(_lotusTiltE.set(tiltX, 0, tiltZ));
    }
    pads.instanceMatrix.needsUpdate = true;
    // Lotus blooms ride their parent pad's heave and tilt and close at night.
    const close = 1 - smoothstep(0.03, 0.4, daylight);
    for (let i = 0; i < LOTUS_COUNT; i++) {
      const pi = lotusParent[i];
      const d = padData[pi];
      const pose = lotusPoses[i];
      pose.x = d.x + 0.05;
      pose.y = LOTUS_YB + (_padY[pi] - 0.032);
      pose.z = d.z + 0.05;
      pose.q.copy(_padTilt[pi]);
    }
    paintLotusMesh(lotusMesh, lotusInsts, lotusPoses, lotusGates, close);
    if (Math.abs(winter - lotusWinter) > 0.01) {
      lotusWinter = winter;
      recolorLotus(lotusMesh, lotusInsts, winter);
      padMat.color.copy(PAD_BASE).lerp(PAD_SNOW, winter * 0.45);
    }
  }
  update(0, wCur, 0);

  let wetCur = -1;
  function setWetness(wetness: number) {
    const w = clamp(wetness, 0, 1);
    if (Math.abs(w - wetCur) < 0.004) return;
    wetCur = w;
    // Wet garden boulders darken and catch sky sheen during rain
    rockMaterial.roughness = 0.94 - w * 0.44;
    rockMaterial.metalness = w * 0.08;
    const tone = 1 - w * 0.22;
    rockMaterial.color.setRGB(tone, tone, tone);
    terrainMat.roughness = 0.96 - w * 0.24;
    padMat.roughness = 0.82 - w * 0.42;
  }

  return { group, rocks, mesh: terrainMesh, heightAt: islandHeight, update, setWetness };
}
