import * as THREE from "three";
import { ESTATE, ISLAND, windDirection } from "./config";
import { islandHeight } from "./terrain";
import { estateHeight } from "./estate";
import { Rng, clamp, lerp, smoothstep, TAU, fbm3 } from "./utils";
import { petalTexture, leafFallTexture, snowTexture, softCircleTexture } from "./utils";
import type { Pad } from "./flora";

/**
 * Ambient life around the island: koi circling in the shallow shelf (with
 * exported world positions/headings so the water shader draws V-shaped wakes),
 * drifting motes/fireflies, falling spring petals & autumn leaves, and winter snow.
 *
 * Birds (red-crowned cranes & horizon birds) live in `./birds.ts`.
 * Rain (velocity-aligned streaks, splashes, eave drips, lake mist) lives in `./rain.ts`.
 */

export interface FaunaArgs {
  time: number;
  dt: number;
  seasonW: number[];
  wind: number;
  rain: number;
  snow: number;
  night: number;
  boatPos?: THREE.Vector4; // (x, z, sinH, cosH) so koi scatter & skip breaches under boat!
}

export interface FaunaApi {
  group: THREE.Group;
  motes: THREE.Points;
  koiStates: THREE.Vector4[]; // (x, z, sinHeading, cosHeading)
  /** Startles nearby koi away from a water click, boat poke, or splash. */
  scareAt: (x: number, z: number, strength?: number) => void;
  /** Drops food at a water point: nearby koi converge, rise and nibble for ~7 s. */
  attractAt: (x: number, z: number) => void;
  /** Shakes a tree canopy: a puff of petals / leaves / snow bursts and flutters down. */
  shakeAt: (x: number, y: number, z: number, strength?: number) => void;
  /** Fraction (0..1) of petal/leaf particles currently resting as landed litter. */
  getLitterLevel: () => number;
  update: (a: FaunaArgs) => void;
}

const KOI_ORANGE = new THREE.Color("#ff7a30");
const KOI_DEEP = new THREE.Color("#c8411c");
const KOI_WHITE = new THREE.Color("#fff1e2");
const KOI_CREAM = new THREE.Color("#ffd9b0");
const SNOW_BURST_COL = new THREE.Color("#f2f7ff");
// World scale of the koi model: geometry is 1.36 m body / 1.96 m with tail, so
// 0.30 gives a realistic 0.41–0.51 m body (0.59–0.74 m incl. tail) across the
// 0.85–1.25 individual size range — previously 1.7–2.45 m, larger than the swans.
const KOI_SCALE = 0.3;
// Slower orbit than before so the smaller fish still swim at a natural pace.
const KOI_SPEED = 0.62;

function finGeo(points: number[][], cRoot: THREE.Color, cTip: THREE.Color, axis: 0 | 1 | 2, span: number) {
  const pos = new Float32Array(points.length * 3);
  const col = new Float32Array(points.length * 3);
  const c = new THREE.Color();
  for (let i = 0; i < points.length; i++) {
    pos[i * 3] = points[i][0];
    pos[i * 3 + 1] = points[i][1];
    pos[i * 3 + 2] = points[i][2];
    const t = clamp(Math.abs(points[i][axis]) / span, 0, 1);
    c.copy(cRoot).lerp(cTip, t);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function koiBodyGeo(seed: number) {
  const g = new THREE.SphereGeometry(1, 18, 12);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const rng = new Rng(seed);
  const whiteCut = rng.range(0.46, 0.6);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    // Streamlined koi teardrop: fuller shoulders near +0.25, slender tail peduncle toward -1
    const u = pz * 0.5 + 0.5; // 0 = tail, 1 = nose
    const taperX = lerp(0.32, 1.0, Math.sin(Math.pow(u, 0.72) * Math.PI) * 0.85 + 0.15);
    const taperY = lerp(0.45, 1.0, Math.sin(Math.pow(u, 0.75) * Math.PI) * 0.82 + 0.18);
    const sx = px * 0.165 * taperX;
    const sy = py * 0.195 * taperY;
    const sz = pz * 0.68;
    pos.setXYZ(i, sx, sy, sz);

    const n = fbm3(px * 1.25 + seed * 0.13, py * 1.25 + 4.1, pz * 1.25 - 2.2, 2);
    const patch = smoothstep(whiteCut, whiteCut + 0.1, n);
    const cap = smoothstep(0.35, 0.8, py);
    c.copy(KOI_ORANGE).lerp(KOI_DEEP, cap * 0.5 * (1 - patch)).lerp(KOI_WHITE, patch * 0.9);
    if (py < -0.35) c.lerp(KOI_CREAM, 0.45);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.computeVertexNormals();
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

interface Koi {
  g: THREE.Group;
  tail: THREE.Group;
  body: THREE.Group;
  pectL: THREE.Mesh;
  pectR: THREE.Mesh;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  theta0: number;
  speed: number;
  dir: number;
  ph: number;
  scale: number;
  // Smoothed flee/feed displacement + velocity (spring-damped) so scares and
  // pellets ease the fish away/toward instead of teleporting the offset.
  fx: number;
  fz: number;
  fvx: number;
  fvz: number;
}

export function createFauna(opts: {
  sources: Pad[];
  onKoiSplash?: (x: number, z: number) => void;
  /** Runtime RNG seed (engine master-seed fork); default preserves legacy stream. */
  seed?: number;
}): FaunaApi {
  const group = new THREE.Group();
  group.name = "fauna";
  const rng = new Rng(opts.seed ?? 9090);
  const leafSources = opts.sources.filter((p) => p.y > 2.8);
  const emitPads = leafSources.length ? leafSources : opts.sources;

  /* ------------------------------------------------------------------ */
  /*  Koi                                                                */
  /* ------------------------------------------------------------------ */
  const koiMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.05,
    side: THREE.DoubleSide,
    emissive: new THREE.Color("#2a0f04"),
    emissiveIntensity: 0.38,
  });
  const tailGeo = finGeo(
    [
      [0, 0, 0],
      [-0.32, 0, -0.72],
      [0, -0.02, -0.34],
      [0, 0, 0],
      [0, -0.02, -0.34],
      [0.32, 0, -0.72],
    ],
    KOI_ORANGE,
    KOI_WHITE,
    2,
    0.72
  );
  const dorsalGeo = finGeo(
    [
      [0, 0, 0.2],
      [0, 0.16, -0.08],
      [0, 0.02, -0.26],
    ],
    KOI_DEEP,
    KOI_ORANGE,
    2,
    0.26
  );
  const pectoralGeo = finGeo(
    [
      [0, 0, 0],
      [0.26, -0.1, -0.16],
      [0.14, -0.01, 0.12],
    ],
    KOI_ORANGE,
    KOI_CREAM,
    0,
    0.26
  );
  const kois: Koi[] = [];
  const koiStates: THREE.Vector4[] = [];
  const koiParams = [
    { cx: 0.3, cz: 0.2, rx: 14.45, rz: 10.85, theta0: 1.25, speed: 0.1, dir: 1, scale: 1.25 },
    { cx: -0.4, cz: 0.1, rx: 15.0, rz: 11.15, theta0: 2.05, speed: 0.075, dir: 1, scale: 1.0 },
    { cx: 0.8, cz: 0.5, rx: 14.05, rz: 10.55, theta0: 0.55, speed: 0.115, dir: 1, scale: 0.85 },
    { cx: 0.1, cz: 0.4, rx: 15.45, rz: 11.45, theta0: 2.7, speed: 0.085, dir: -1, scale: 1.12 },
    { cx: 0.6, cz: 0.0, rx: 14.75, rz: 11.0, theta0: 3.65, speed: 0.095, dir: 1, scale: 0.92 },
    { cx: -0.2, cz: 0.3, rx: 15.2, rz: 11.3, theta0: 4.35, speed: 0.068, dir: 1, scale: 1.05 },
    { cx: ESTATE.x, cz: ESTATE.z, rx: 16.85, rz: 11.95, theta0: 1.75, speed: 0.082, dir: 1, scale: 1.12 },
    { cx: ESTATE.x, cz: ESTATE.z, rx: 17.45, rz: 12.4, theta0: 2.85, speed: 0.068, dir: -1, scale: 0.98 },
    { cx: ESTATE.x, cz: ESTATE.z, rx: 16.4, rz: 11.6, theta0: 4.1, speed: 0.09, dir: 1, scale: 0.92 },
    { cx: ESTATE.x, cz: ESTATE.z, rx: 17.1, rz: 12.1, theta0: 0.4, speed: 0.078, dir: 1, scale: 1.06 },
  ];
  koiParams.forEach((p, i) => {
    const g = new THREE.Group();
    const body = new THREE.Group();
    const bodyMesh = new THREE.Mesh(koiBodyGeo(200 + i * 13), koiMat);
    bodyMesh.frustumCulled = false;
    const dorsal = new THREE.Mesh(dorsalGeo, koiMat);
    dorsal.position.set(0, 0.15, 0.0);
    body.add(bodyMesh, dorsal);
    const tail = new THREE.Group();
    tail.position.set(0, 0, -0.56);
    const tailMesh = new THREE.Mesh(tailGeo, koiMat);
    tail.add(tailMesh);
    const pectL = new THREE.Mesh(pectoralGeo, koiMat);
    pectL.position.set(-0.11, -0.08, 0.18);
    const pectR = new THREE.Mesh(pectoralGeo, koiMat);
    pectR.position.set(0.11, -0.08, 0.18);
    pectR.scale.x = -1;
    g.add(body, tail, pectL, pectR);
    g.scale.setScalar(p.scale * KOI_SCALE);
    group.add(g);
    kois.push({ g, tail, body, pectL, pectR, ...p, ph: rng.range(0, TAU), fx: 0, fz: 0, fvx: 0, fvz: 0 });
    koiStates.push(new THREE.Vector4(0, 0, 0, 1));
  });

  /* ------------------------------------------------------------------ */
  /*  Drifting motes / pulsing clustered fireflies                       */
  /* ------------------------------------------------------------------ */
  const motesCount = 175;
  const motesGeo = new THREE.BufferGeometry();
  const motesPos = new Float32Array(motesCount * 3);
  const motesCol = new Float32Array(motesCount * 3);
  const motesBaseCol: THREE.Color[] = [];
  const motesSeed: { bx: number; by: number; bz: number; ax: number; ay: number; az: number; ph: number; sp: number; blink: number }[] = [];
  {
    const warm = [new THREE.Color("#ffe38a"), new THREE.Color("#c8ff78"), new THREE.Color("#ffd06b"), new THREE.Color("#fff1c6")];
    for (let i = 0; i < motesCount; i++) {
      let bx: number, by: number, bz: number;
      if (i < 55) {
        // Clustered low near the moon bridge, cove channel, reeds & boat pier!
        bx = rng.range(9.0, 23.5);
        by = rng.range(0.45, 3.2);
        bz = rng.range(-5.8, 10.5);
      } else {
        const onEstate = i % 2 === 0;
        bx = onEstate ? ESTATE.x + rng.range(-13.5, 13.5) : rng.range(-14, 14);
        by = rng.range(0.6, 10.5);
        bz = onEstate ? ESTATE.z + rng.range(-9.5, 9.5) : rng.range(-8, 10);
      }
      motesSeed.push({
        bx,
        by,
        bz,
        ax: rng.range(0.25, 1.15),
        ay: rng.range(0.15, 0.58),
        az: rng.range(0.25, 1.05),
        ph: rng.range(0, TAU),
        sp: rng.range(0.18, 0.55),
        blink: rng.range(0.9, 2.4),
      });
      motesPos[i * 3] = bx;
      motesPos[i * 3 + 1] = by;
      motesPos[i * 3 + 2] = bz;
      const c = warm[i % warm.length];
      motesBaseCol.push(c);
      motesCol[i * 3] = c.r;
      motesCol[i * 3 + 1] = c.g;
      motesCol[i * 3 + 2] = c.b;
    }
  }
  motesGeo.setAttribute("position", new THREE.BufferAttribute(motesPos, 3));
  motesGeo.setAttribute("color", new THREE.BufferAttribute(motesCol, 3));
  const motesMat = new THREE.PointsMaterial({
    map: softCircleTexture(),
    size: 0.15,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(motesGeo, motesMat);
  motes.frustumCulled = false;
  motes.renderOrder = 3;
  group.add(motes);

  /* ------------------------------------------------------------------ */
  /*  Falling petals                                                     */
  /* ------------------------------------------------------------------ */
  const petalCount = 170;
  const petalGeo = new THREE.BufferGeometry();
  const petalPos = new Float32Array(petalCount * 3);
  const petalCol = new Float32Array(petalCount * 3);
  const petalSeed: { px: number; py: number; pz: number; vx: number; vy: number; vz: number; ph: number; life: number; t: number; spin: number; col: number; landed: boolean }[] = [];
  const petalColors = [new THREE.Color("#ffd7e2"), new THREE.Color("#fff1f4"), new THREE.Color("#f7b6c9"), new THREE.Color("#ffe9e2")];
  function spawnPetal(i: number, fresh: boolean) {
    const pad = emitPads[Math.floor(rng.next() * emitPads.length)];
    const a = rng.range(0, TAU);
    const rr = Math.sqrt(rng.next()) * Math.min(pad.rx, pad.rz) * 0.9;
    const d = petalSeed[i];
    d.px = pad.x + Math.cos(a) * rr;
    d.py = pad.y + rng.range(-pad.ry * 0.5, pad.ry * 0.7);
    d.pz = pad.z + Math.sin(a) * rr;
    d.vx = rng.range(-0.14, 0.38);
    d.vy = -rng.range(0.16, 0.38);
    d.vz = rng.range(-0.1, 0.25);
    d.ph = rng.range(0, TAU);
    d.life = rng.range(7, 14);
    d.t = fresh ? rng.range(0, d.life) : 0;
    d.spin = rng.range(0.3, 1.0);
    d.landed = false;
    d.col = Math.floor(rng.next() * petalColors.length);
    const c = petalColors[d.col];
    petalCol[i * 3] = c.r;
    petalCol[i * 3 + 1] = c.g;
    petalCol[i * 3 + 2] = c.b;
    petalPos[i * 3] = d.px;
    petalPos[i * 3 + 1] = d.py;
    petalPos[i * 3 + 2] = d.pz;
  }
  for (let i = 0; i < petalCount; i++) {
    petalSeed.push({ px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, ph: 0, life: 10, t: 0, spin: 0.5, col: 0, landed: false });
    spawnPetal(i, true);
  }
  petalGeo.setAttribute("position", new THREE.BufferAttribute(petalPos, 3));
  petalGeo.setAttribute("color", new THREE.BufferAttribute(petalCol, 3));
  const petalMat = new THREE.PointsMaterial({
    map: petalTexture(),
    size: 0.3,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    vertexColors: true,
    alphaTest: 0.12,
  });
  const petals = new THREE.Points(petalGeo, petalMat);
  petals.frustumCulled = false;
  petals.renderOrder = 2;
  group.add(petals);

  /* ------------------------------------------------------------------ */
  /*  Falling autumn leaves                                              */
  /* ------------------------------------------------------------------ */
  const leafCount = 110;
  const fallGeo = new THREE.BufferGeometry();
  const fallPos = new Float32Array(leafCount * 3);
  const fallCol = new Float32Array(leafCount * 3);
  const fallData: { px: number; py: number; pz: number; vx: number; vy: number; vz: number; ph: number; life: number; t: number; col: number; landed: boolean }[] = [];
  const leafColors = [new THREE.Color("#e08b34"), new THREE.Color("#c95a25"), new THREE.Color("#f0b352"), new THREE.Color("#d97a2c"), new THREE.Color("#a95026")];
  function spawnFall(i: number, fresh: boolean) {
    const pad = emitPads[Math.floor(rng.next() * emitPads.length)];
    const a = rng.range(0, TAU);
    const rr = Math.sqrt(rng.next()) * Math.min(pad.rx, pad.rz) * 0.95;
    let d = fallData[i];
    if (!d) {
      d = { px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, ph: 0, life: 9, t: 0, col: 0, landed: false };
      fallData[i] = d;
    }
    d.px = pad.x + Math.cos(a) * rr;
    d.py = pad.y + rng.range(-pad.ry * 0.5, pad.ry * 0.65);
    d.pz = pad.z + Math.sin(a) * rr;
    d.vx = rng.range(-0.16, 0.4);
    d.vy = -rng.range(0.3, 0.62);
    d.vz = rng.range(-0.12, 0.28);
    d.ph = rng.range(0, TAU);
    d.life = rng.range(5.5, 10.5);
    d.landed = false;
    d.t = fresh ? rng.range(0, d.life) : 0;
    d.col = Math.floor(rng.next() * leafColors.length);
    const c = leafColors[d.col];
    fallCol[i * 3] = c.r;
    fallCol[i * 3 + 1] = c.g;
    fallCol[i * 3 + 2] = c.b;
    fallPos[i * 3] = d.px;
    fallPos[i * 3 + 1] = d.py;
    fallPos[i * 3 + 2] = d.pz;
  }
  for (let i = 0; i < leafCount; i++) spawnFall(i, true);
  fallGeo.setAttribute("position", new THREE.BufferAttribute(fallPos, 3));
  fallGeo.setAttribute("color", new THREE.BufferAttribute(fallCol, 3));
  const fallMat = new THREE.PointsMaterial({
    map: leafFallTexture(),
    size: 0.36,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    vertexColors: true,
    alphaTest: 0.12,
  });
  const fallLeaves = new THREE.Points(fallGeo, fallMat);
  fallLeaves.frustumCulled = false;
  fallLeaves.renderOrder = 2;
  group.add(fallLeaves);

  /* ------------------------------------------------------------------ */
  /*  Snow                                                               */
  /* ------------------------------------------------------------------ */
  const snowCount = 1850;
  const snowGeo = new THREE.BufferGeometry();
  const snowPos = new Float32Array(snowCount * 3);
  const snowSeed: { x: number; y: number; z: number; vy: number; ph: number; rest: number }[] = [];
  for (let i = 0; i < snowCount; i++) {
    const x = rng.range(-18, ESTATE.x + ESTATE.rx + 4);
    const y = rng.range(0, 18);
    const z = rng.range(-22, 13);
    snowSeed.push({ x, y, z, vy: rng.range(0.9, 2.2), ph: rng.range(0, TAU), rest: 0 });
    snowPos[i * 3] = x;
    snowPos[i * 3 + 1] = y;
    snowPos[i * 3 + 2] = z;
  }
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: snowTexture(),
    color: "#f3f8ff",
    size: 0.17,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    alphaTest: 0.05,
  });
  const snowMesh = new THREE.Points(snowGeo, snowMat);
  snowMesh.frustumCulled = false;
  snowMesh.renderOrder = 2;
  group.add(snowMesh);

  /* ------------------------------------------------------------------ */
  /*  Shake burst (tap a tree: petals / leaves / snow puff)              */
  /* ------------------------------------------------------------------ */
  const BURST_MAX = 64;
  const burstGeo = new THREE.BufferGeometry();
  const burstPos = new Float32Array(BURST_MAX * 3);
  const burstCol = new Float32Array(BURST_MAX * 3);
  const burstData: {
    x: number; y: number; z: number; vx: number; vy: number; vz: number;
    ph: number; t: number; life: number; spin: number;
  }[] = [];
  for (let i = 0; i < BURST_MAX; i++) {
    burstData.push({ x: 0, y: -500, z: 0, vx: 0, vy: 0, vz: 0, ph: 0, t: 0, life: 0, spin: 0 });
    burstPos[i * 3 + 1] = -500;
  }
  burstGeo.setAttribute("position", new THREE.BufferAttribute(burstPos, 3));
  burstGeo.setAttribute("color", new THREE.BufferAttribute(burstCol, 3));
  const burstMat = new THREE.PointsMaterial({
    map: leafFallTexture(),
    size: 0.26,
    sizeAttenuation: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    vertexColors: true,
    alphaTest: 0.12,
  });
  const burstPts = new THREE.Points(burstGeo, burstMat);
  burstPts.frustumCulled = false;
  burstPts.renderOrder = 2;
  burstPts.visible = false;
  group.add(burstPts);
  const pendingShakes: { x: number; y: number; z: number; s: number }[] = [];
  let burstCursor = 0;
  function shakeAt(x: number, y: number, z: number, strength = 1) {
    pendingShakes.push({ x, y, z, s: clamp(strength, 0.2, 1.6) });
  }

  /* ------------------------------------------------------------------ */
  /*  Update                                                             */
  /* ------------------------------------------------------------------ */
  let leapTimer = 6.5;
  let leapProgress = -1;
  let leapIdx = 0;
  let splashedThisLeap = false;

  // Short-lived points of disturbance (water clicks, boat pokes, splashes).
  const scares: { x: number; z: number; t: number; s: number }[] = [];
  const SCARE_LIFE = 1.4;
  function scareAt(x: number, z: number, strength = 1) {
    scares.push({ x, z, t: 0, s: clamp(strength, 0, 1.4) });
    if (scares.length > 4) scares.shift();
  }

  // Food pellet dropped by the player (hold on water): nearby koi converge
  // on the point, rise toward the surface and nibble, then drift back to
  // their patrol ellipses as the pellet is eaten (~7 s envelope).
  const feed = { x: 0, z: 0, t: 99 };
  function attractAt(x: number, z: number) {
    feed.x = x;
    feed.z = z;
    feed.t = 0;
    scares.length = 0; // food overrides recent startles at the same spot
  }

  // Floor height for falling litter: island terrain / estate terrain, or the
  // water surface (0.015) when the particle drifts out over the lake.
  function groundFloorY(x: number, z: number): number {
    if (Math.hypot(x / ISLAND.rx, z / ISLAND.rz) < 1.3) return Math.max(islandHeight(x, z), 0.015);
    if (Math.hypot((x - ESTATE.x) / ESTATE.rx, (z - ESTATE.z) / ESTATE.rz) < 1.3) {
      return Math.max(estateHeight(x, z), 0.015);
    }
    return 0.015;
  }
  let litterFrac = 0;

  function update(a: FaunaArgs) {
    const { time, dt, seasonW } = a;
    for (const sc of scares) sc.t += dt;
    while (scares.length && scares[0].t > SCARE_LIFE) scares.shift();
    feed.t += dt;
    const feedEnv =
      feed.t < 7 ? smoothstep(0, 0.8, feed.t) * (1 - smoothstep(5, 7, feed.t)) : 0;

    // Occasional graceful koi leap/breach with ripple splash (skips if boat is right overhead!)
    const bx = a.boatPos?.x ?? 999;
    const bz = a.boatPos?.y ?? 999;
    if (leapProgress < 0) {
      leapTimer -= dt;
      if (leapTimer <= 0 && a.snow < 0.15) {
        const cand = Math.floor(rng.next() * kois.length);
        const cf = kois[cand];
        if (Math.hypot(cf.g.position.x - bx, cf.g.position.z - bz) > 4.2) {
          leapIdx = cand;
          leapProgress = 0;
          splashedThisLeap = false;
          // Takeoff splash as the koi breaks the surface.
          opts.onKoiSplash?.(cf.g.position.x, cf.g.position.z);
        } else {
          leapTimer = 2.0;
        }
      }
    } else {
      leapProgress += dt * 1.15;
      if (leapProgress >= 1.0) {
        leapProgress = -1;
        leapTimer = 9.0 + rng.range(2.0, 9.0);
      }
    }

    // koi — burst-and-glide swim rhythm + gentle scatter away from approaching boat!
    for (let i = 0; i < kois.length; i++) {
      const f = kois[i];
      const burst = 0.72 + 0.38 * Math.pow(Math.max(0, Math.sin(time * 0.55 + f.ph * 1.7)), 1.8);
      const th = f.theta0 + f.dir * f.speed * KOI_SPEED * (time + 0.35 * Math.sin(time * 0.42 + f.ph));
      const wob = Math.sin(th * 2 + f.ph) * 0.24;
      let x = f.cx + Math.cos(th) * (f.rx + wob);
      let z = f.cz + Math.sin(th) * (f.rz + wob * 0.7) + Math.sin(time * 0.4 + f.ph) * 0.18;
      // Scatter gently away from the moving sampan hull
      const dbx = x - bx;
      const dbz = z - bz;
      const distBoat = Math.hypot(dbx, dbz);
      let scare = 0;
      let pushX = distBoat < 3.6 && distBoat > 0.05 ? (dbx / distBoat) * (1 - distBoat / 3.6) : 0;
      let pushZ = distBoat < 3.6 && distBoat > 0.05 ? (dbz / distBoat) * (1 - distBoat / 3.6) : 0;
      scare = distBoat < 3.6 ? 1 - distBoat / 3.6 : 0;
      // Flee any recent disturbance (click on water, boat poke, koi splash).
      for (const sc of scares) {
        const sx = x - sc.x;
        const sz = z - sc.z;
        const sd = Math.hypot(sx, sz);
        if (sd < 4.8 && sd > 0.05) {
          const life = 1 - sc.t / SCARE_LIFE;
          const k = (1 - sd / 4.8) * life * sc.s;
          if (k > scare) scare = k;
          pushX += (sx / sd) * k * 1.5;
          pushZ += (sz / sd) * k * 1.5;
        }
      }
      // Converge on a dropped pellet (only koi whose patrol passes near it).
      let feedPull = 0;
      if (feedEnv > 0) {
        const fx = feed.x - x;
        const fz = feed.z - z;
        const fd = Math.hypot(fx, fz);
        if (fd > 0.2 && fd < 9) {
          feedPull = feedEnv * (1 - fd / 9);
          pushX += (fx / fd) * feedPull * 1.6;
          pushZ += (fz / fd) * feedPull * 1.6;
        }
      }
      // Spring-damper toward the desired offset: a scare/pellet changes the
      // target, and the fish glides there smoothly (no frame-to-frame jumps).
      const targetX = pushX * 1.35;
      const targetZ = pushZ * 1.35;
      const fK = 28;
      const fC = 9.5;
      f.fvx += ((targetX - f.fx) * fK - f.fvx * fC) * dt;
      f.fvz += ((targetZ - f.fz) * fK - f.fvz * fC) * dt;
      f.fx += f.fvx * dt;
      f.fz += f.fvz * dt;
      x += f.fx;
      z += f.fz;
      // Smoothed startle level (drives dive depth, tail speed, swim beat).
      const scareSm = clamp(Math.hypot(f.fx, f.fz) * 0.72, 0, 1);
      // Rescaled koi swim just under the surface (half-height ≈ 6 cm at KOI_SCALE).
      let y = -0.095 + Math.sin(time * 0.95 + f.ph) * 0.03 - scareSm * 0.12 - a.night * 0.05;
      if (feedPull > 0) y += feedPull * (0.075 + Math.sin(time * 3.1 + i * 1.7) * 0.02);
      let pitch = 0;
      if (i === leapIdx && leapProgress >= 0) {
        const arc = Math.sin(leapProgress * Math.PI);
        y += arc * 0.5;
        pitch = -Math.cos(leapProgress * Math.PI) * 0.65;
        if (leapProgress > 0.85 && !splashedThisLeap) {
          splashedThisLeap = true;
          opts.onKoiSplash?.(x, z);
        }
      }
      f.g.position.set(x, y, z);
      const dx = -Math.sin(th) * f.rx * f.dir;
      const dz = Math.cos(th) * f.rz * f.dir;
      // Steer with the smoothed displacement (plus its velocity) so heading
      // turns gradually with the body instead of snapping on a new scare.
      const heading = Math.atan2(dx + f.fx * 2.4 + f.fvx * 0.5, dz + f.fz * 2.4 + f.fvz * 0.5);
      f.g.rotation.x = pitch;
      f.g.rotation.y = heading;
      f.g.rotation.z = Math.sin(time * 1.1 + f.ph) * 0.055;
      const swim = time * (6.2 * burst + scareSm * 5.2) + f.ph;
      f.tail.rotation.y = Math.sin(swim) * (0.48 + scareSm * 0.25);
      f.body.rotation.y = Math.sin(swim + 1.35) * 0.085;
      f.pectL.rotation.y = 0.22 + Math.sin(swim * 0.5) * 0.16;
      f.pectR.rotation.y = -(0.22 + Math.sin(swim * 0.5 + 0.3) * 0.16);
      if (i < koiStates.length) koiStates[i].set(x, z, Math.sin(heading), Math.cos(heading));
    }

    // Authentic warm-season fireflies (hidden in freezing snow/heavy rain!) + daytime motes
    const warmFactor = clamp(seasonW[0] * 0.9 + seasonW[1] * 1.1 + seasonW[2] * 0.3, 0, 1);
    const weatherClear = clamp(1 - a.rain * 1.25 - a.snow * 1.8, 0, 1);
    const fireflyActive = a.night * warmFactor * weatherClear;
    const mPos = motesGeo.attributes.position as THREE.BufferAttribute;
    const mCol = motesGeo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < motesCount; i++) {
      const m = motesSeed[i];
      const wander = Math.sin(time * 0.19 + m.ph * 2.3) * 0.55;
      mPos.setXYZ(
        i,
        m.bx + Math.sin(time * m.sp * 0.85 + m.ph) * (m.ax + 0.35) + wander,
        m.by + Math.sin(time * m.sp * 0.72 + m.ph * 1.4) * m.ay,
        m.bz + Math.cos(time * m.sp * 0.8 + m.ph) * (m.az + 0.35) - wander * 0.6
      );
      // Bioluminescent flash-and-pause cycle: crisp burst -> soft glow tail -> long dark pause!
      const cyc = (time * (0.28 + (m.blink % 0.25)) + m.ph) % 1.0;
      const flash = cyc < 0.16 ? smoothstep(0, 0.05, cyc) * (1 - smoothstep(0.06, 0.16, cyc)) : 0;
      const pulse = lerp(0.85, flash * 1.65 + 0.06, fireflyActive);
      const bc = motesBaseCol[i];
      mCol.setXYZ(i, bc.r * pulse, bc.g * pulse, bc.b * pulse);
    }
    mPos.needsUpdate = true;
    mCol.needsUpdate = true;
    const dayDustOp = 0.14 * (1 - a.night) * weatherClear;
    motesMat.opacity = clamp(dayDustOp + fireflyActive * 0.82, 0.02, 0.9);
    motesMat.size = lerp(0.12, 0.26, fireflyActive);

    // Shared slow-turning wind direction for every falling particle.
    const wd = windDirection(time);
    const wdx = wd.x;
    const wdz = wd.z;

    // petals — fall, LAND on terrain/water, rest a while, then respawn.
    let landedNow = 0;
    const petalAmt = clamp(seasonW[0] * 1.0 + seasonW[1] * 0.42 + seasonW[2] * 0.22, 0, 1);
    petalMat.opacity = petalAmt * 0.95;
    if (petalAmt > 0.01) {
      const pPos = petalGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < petalCount; i++) {
        const d = petalSeed[i];
        d.t += dt;
        if (!d.landed) {
          // Drag integration: velocity relaxes toward the wind drift (horizontal)
          // and the petal terminal fall speed (vertical) — gusts ease in/out
          // instead of snapping the constant-velocity path.
          const dragK = 1 - Math.exp(-dt * 1.8);
          d.vx += (wdx * (0.18 + a.wind * 0.5) - d.vx) * dragK;
          d.vz += (wdz * (0.18 + a.wind * 0.5) - d.vz) * dragK;
          const termY = -0.3 + Math.sin(d.t * 1.6 * d.spin + d.ph) * 0.09;
          d.vy += (termY - d.vy) * (1 - Math.exp(-dt * 2.2));
          d.px += (d.vx + Math.sin(d.t * 1.6 * d.spin + d.ph) * 0.2) * dt;
          d.py += d.vy * dt;
          d.pz += (d.vz + Math.cos(d.t * 1.2 * d.spin + d.ph) * 0.14) * dt;
          const fy = groundFloorY(d.px, d.pz);
          if (d.py <= fy) {
            d.py = fy;
            d.landed = true;
            d.vy = 0;
            d.life = Math.max(d.life, d.t + 14); // rests as litter a while
          }
        } else {
          // Resting litter: only a slow wind creep across ground / water.
          const fy = groundFloorY(d.px, d.pz);
          d.py = fy;
          d.px += wdx * 0.04 * a.wind * dt;
          d.pz += wdz * 0.04 * a.wind * dt;
        }
        if (d.landed) landedNow++;
        if (d.t > d.life) spawnPetal(i, false);
        pPos.setXYZ(i, d.px, d.py, d.pz);
      }
      pPos.needsUpdate = true;
    }

    // autumn leaves — same landing behaviour, longer rest (real litter layer).
    const fallAmt = clamp(seasonW[2] * 1.0 + seasonW[0] * 0.1, 0, 1);
    fallMat.opacity = fallAmt * 0.95;
    if (fallAmt > 0.01) {
      const fPos = fallGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < leafCount; i++) {
        const d = fallData[i];
        d.t += dt;
        if (!d.landed) {
          // Heavier leaves: slower drag relaxation, deeper terminal fall speed.
          const dragK = 1 - Math.exp(-dt * 1.15);
          d.vx += (wdx * (0.22 + a.wind * 0.65) - d.vx) * dragK;
          d.vz += (wdz * (0.22 + a.wind * 0.65) - d.vz) * dragK;
          const termYL = -0.52 + Math.sin(d.t * 1.9 + d.ph) * 0.14;
          d.vy += (termYL - d.vy) * (1 - Math.exp(-dt * 1.6));
          d.px += (d.vx + Math.sin(d.t * 1.9 + d.ph) * 0.3) * dt;
          d.py += d.vy * dt;
          d.pz += (d.vz + Math.cos(d.t * 1.4 + d.ph) * 0.2) * dt;
          const fy = groundFloorY(d.px, d.pz);
          if (d.py <= fy) {
            d.py = fy;
            d.landed = true;
            d.vy = 0;
            d.life = Math.max(d.life, d.t + 18);
          }
        } else {
          const fy = groundFloorY(d.px, d.pz);
          d.py = fy;
          d.px += wdx * 0.04 * a.wind * dt;
          d.pz += wdz * 0.04 * a.wind * dt;
        }
        if (d.landed) landedNow++;
        if (d.t > d.life) spawnFall(i, false);
        fPos.setXYZ(i, d.px, d.py, d.pz);
      }
      fPos.needsUpdate = true;
    }
    litterFrac = landedNow / (petalCount + leafCount);

    // Shake bursts: petals (spring/summer), leaves (autumn) or snow puffs
    // (winter) burst out of a tapped canopy with an upward kick, then
    // flutter down and vanish on landing.
    if (pendingShakes.length) {
      while (pendingShakes.length) {
        const sh = pendingShakes.shift()!;
        const n = Math.round(20 + 16 * sh.s);
        const winterW = seasonW[3];
        const autumnW = seasonW[2];
        const pal = autumnW > 0.5 ? leafColors : petalColors;
        for (let k = 0; k < n; k++) {
          const b = burstData[burstCursor];
          const ang = rng.range(0, TAU);
          const rr = rng.range(0, 1.25);
          b.x = sh.x + Math.cos(ang) * rr;
          b.y = sh.y + rng.range(-0.5, 0.55);
          b.z = sh.z + Math.sin(ang) * rr;
          const out = rng.range(0.35, 1.3) * sh.s;
          b.vx = Math.cos(ang) * out + wdx * 0.5;
          b.vz = Math.sin(ang) * out + wdz * 0.5;
          b.vy = rng.range(0.35, 1.35) * sh.s;
          b.ph = rng.range(0, TAU);
          b.t = 0;
          b.life = rng.range(2.2, 4.2);
          b.spin = rng.range(0.4, 1.1);
          const c = winterW > 0.5 ? SNOW_BURST_COL : pal[Math.floor(rng.next() * pal.length)];
          burstCol[burstCursor * 3] = c.r;
          burstCol[burstCursor * 3 + 1] = c.g;
          burstCol[burstCursor * 3 + 2] = c.b;
          burstCursor = (burstCursor + 1) % BURST_MAX;
        }
      }
      (burstGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
    let burstAlive = 0;
    {
      const bPos = burstGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < BURST_MAX; i++) {
        const b = burstData[i];
        if (b.t >= b.life) continue;
        b.t += dt;
        b.vy -= 1.55 * dt; // gentle gravity, buoyant flutter like petals
        const drag = Math.exp(-dt * 0.85);
        b.vx *= drag;
        b.vz *= drag;
        b.x += (b.vx + wdx * 0.45 * a.wind + Math.sin(b.t * 2.4 * b.spin + b.ph) * 0.3) * dt;
        b.y += (b.vy + Math.cos(b.t * 1.8 + b.ph) * 0.12) * dt;
        b.z += (b.vz + wdz * 0.45 * a.wind + Math.cos(b.t * 2.0 * b.spin + b.ph) * 0.24) * dt;
        if (b.y < 0.035 || b.t >= b.life) {
          b.t = b.life;
          bPos.setXYZ(i, 0, -500, 0);
          continue;
        }
        burstAlive++;
        bPos.setXYZ(i, b.x, b.y, b.z);
      }
      bPos.needsUpdate = true;
    }
    burstPts.visible = burstAlive > 0;

    // snow
    const snowAmt = clamp(a.snow, 0, 1);
    snowMat.opacity = snowAmt;
    snowMesh.visible = snowAmt > 0.01;
    if (snowMesh.visible) {
      const sPos = snowGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < snowCount; i++) {
        const d = snowSeed[i];
        if (d.rest > 0) {
          // Landed flake: rests on terrain/water a moment, then recycles to the sky.
          d.rest -= dt;
          d.y = groundFloorY(d.x, d.z);
          if (d.rest <= 0) {
            d.y = rng.range(15, 18.0);
            d.x = rng.range(-18, ESTATE.x + ESTATE.rx + 4);
            d.z = rng.range(-22, 13);
          }
        } else {
          d.y -= d.vy * dt * (0.8 + a.wind * 0.2);
          const sw = dt * (0.8 + a.wind * 0.2);
          d.x += (Math.sin(time * 0.7 + d.ph) * 0.55 + 0.35 * a.wind * wdx) * sw;
          d.z += (Math.cos(time * 0.5 + d.ph * 1.3) * 0.3 + 0.35 * a.wind * wdz) * sw;
          const fy = groundFloorY(d.x, d.z);
          if (d.y <= fy) {
            d.y = fy;
            d.rest = 1.2 + (d.ph % 1) * 1.8;
          }
        }
        sPos.setXYZ(i, d.x, d.y, d.z);
      }
      sPos.needsUpdate = true;
    }
  }

  return { group, motes, koiStates, scareAt, attractAt, shakeAt, getLitterLevel: () => litterFrac, update };
}
