import * as THREE from "three";
import { growthCurve, flowerAmount, FLOWER_PHENOLOGY } from "./growth";
import { ESTATE, ISLAND, LEAF_DENSITY, LEAF_SIZE_FACTOR, GRASS_PALETTES, windDirection } from "./config";
import { Rng, clamp, smoothstep, TAU, fbm2, petalTexture, makeTexture } from "./utils";
import { islandHeight, canPlant } from "./terrain";
import { estateHeight, canPlantEstate } from "./estate";

/**
 * Statement planting for the garden: tulip beds, meadow daisies, blossoming
 * shrubs and fern rosettes. Everything is instanced and follows the same
 * seasonal painting / growth / wind-sway rules as the wildflowers in flora.
 */

const RX = ISLAND.rx;
const RZ = ISLAND.rz;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

const uTime = { value: 0 };
const uWind = { value: 1 };
const uWindX = { value: 1 };
const uWindZ = { value: 0 };

/**
 * Injects a gentle instance-origin-phased sway into a material's vertex stage.
 * - "y"/"y2": stem/leaf bending in geometry local space (weight = y or y²).
 * - "world": flower heads (tulip cups, daisies, shrub blossoms). The offset is
 *   applied after the instance transform in the horizontal plane, so rotated
 *   heads sway with their stem tip instead of sliding off it. With the same
 *   amplitude as the stem (0.05), the cup follows the stem tip exactly.
 */
function applySway(mat: THREE.Material, key: string, amp: number, mode: "none" | "y" | "y2" | "world") {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uWind = uWind;
    shader.uniforms.uWindX = uWindX;
    shader.uniforms.uWindZ = uWindZ;
    const headers = "uniform float uTime;\nuniform float uWind;\nuniform float uWindX;\nuniform float uWindZ;\n";
    if (mode === "world") {
      shader.vertexShader =
        headers +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          /* glsl */ `
          vec4 mvPosition = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            mvPosition = instanceMatrix * mvPosition;
            vec3 bOrigin = instanceMatrix[3].xyz;
            float bph = dot(bOrigin.xz, vec2(0.43, 0.27)) - dot(bOrigin.xz, vec2(uWindX, uWindZ)) * 0.15;
            float bw = sin(uTime * 1.5 + bph) * 0.62 + sin(uTime * 2.6 + bph * 1.8 + 2.1) * 0.3;
            float bw2 = cos(uTime * 1.2 + bph * 1.3) * 0.55 + sin(uTime * 2.2 + bph) * 0.24;
            mvPosition.x += (bw * uWindX + bw2 * uWindZ * 0.6) * uWind * ${amp.toFixed(4)};
            mvPosition.z += (bw * uWindZ - bw2 * uWindX * 0.6) * uWind * ${amp.toFixed(4)};
          #endif
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;
          `
        );
      return;
    }
    const wgt = mode === "none" ? "1.0" : mode === "y" ? "position.y" : "position.y * position.y";
    shader.vertexShader =
      headers +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 bOrigin = instanceMatrix[3].xyz;
          float bph = dot(bOrigin.xz, vec2(0.43, 0.27)) - dot(bOrigin.xz, vec2(uWindX, uWindZ)) * 0.15;
          float bw = sin(uTime * 1.5 + bph) * 0.62 + sin(uTime * 2.6 + bph * 1.8 + position.y * 2.1) * 0.3;
          float bw2 = cos(uTime * 1.2 + bph * 1.3) * 0.55 + sin(uTime * 2.2 + bph) * 0.24;
          float bwgt = ${wgt};
          transformed.x += (bw * uWindX + bw2 * uWindZ * 0.6) * uWind * ${amp.toFixed(4)} * bwgt;
          transformed.z += (bw * uWindZ - bw2 * uWindX * 0.6) * uWind * ${amp.toFixed(4)} * bwgt;
        #endif
        `
      );
  };
  mat.customProgramCacheKey = () => key;
}

/** White lance leaf so instance colors can tint it (ferns + tulip foliage). */
function lanceTexture() {
  return makeTexture(96, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, "#e6eed8");
    g.addColorStop(0.5, "#f6f9ee");
    g.addColorStop(1, "#ffffff");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.99);
    ctx.bezierCurveTo(w * 0.94, h * 0.72, w * 0.9, h * 0.3, w * 0.5, h * 0.015);
    ctx.bezierCurveTo(w * 0.1, h * 0.3, w * 0.06, h * 0.72, w * 0.5, h * 0.99);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(110,130,80,0.4)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.97);
    ctx.quadraticCurveTo(w * 0.47, h * 0.5, w * 0.5, h * 0.04);
    ctx.stroke();
  });
}

export interface BloomsApi {
  group: THREE.Group;
  update: (time: number, seasonW: number[], wind: number, growth: number, daylight?: number) => void;
}

export function createBlooms(detail = 1): BloomsApi {
  const group = new THREE.Group();
  group.name = "blooms";
  const rng = new Rng(90210);
  const ground = (x: number, z: number) => islandHeight(x, z);

  const TULIP_COLS = ["#e8577a", "#ff8f6b", "#ffd166", "#a78bfa", "#ffb3c6", "#f9f4e8"].map(
    (h) => new THREE.Color(h)
  );
  const DAISY_COLS = ["#fff8f4", "#ffc7d8", "#e2d2ff", "#ffdcc0", "#ffefb0", "#f8c8e0"].map(
    (h) => new THREE.Color(h)
  );
  const BLOSSOM_COLS = ["#ff9ec4", "#fff1f3", "#f273b6", "#ffd3e2", "#e9a8ff"].map(
    (h) => new THREE.Color(h)
  );
  const FERN_COLS = ["#5b8a3c", "#6f9d48", "#4e7a35", "#82ab57", "#527f3d"].map(
    (h) => new THREE.Color(h)
  );
  const STEM_COLS = ["#4d7c34", "#58893c", "#456f2e", "#62964a"].map((h) => new THREE.Color(h));

  /* ------------------------------------------------------------------ */
  /*  Tulip beds                                                         */
  /* ------------------------------------------------------------------ */

  interface TulipRec {
    x: number;
    y: number;
    z: number;
    h: number;
    rot: number;
    hs: number;
    colorIdx: number;
    retain: number;
    order: number;
  }

  // cx, cz, bed radius x/z, stem count (Island 1)
  const TULIP_BEDS: [number, number, number, number, number][] = [
    [-4.3, 3.7, 1.35, 0.9, 20],
    [-1.6, 4.6, 1.1, 0.8, 18],
    [2.3, 4.9, 1.15, 0.8, 18],
    [5.9, 1.4, 1.0, 0.85, 15],
    [-3.6, -3.9, 1.2, 0.85, 16],
    [1.9, -5.2, 1.15, 0.8, 16],
    [-7.6, 1.0, 1.0, 0.8, 15],
    [8.8, 1.9, 1.0, 0.75, 14],
  ];

  // Tulip beds for Island 2 (local coords added to ESTATE.x/z)
  const ESTATE_TULIP_BEDS: [number, number, number, number, number][] = [
    [-6.6, 2.2, 1.3, 0.9, 18],
    [-3.8, 3.4, 1.15, 0.8, 16],
    [2.2, 3.6, 1.3, 0.9, 18],
    [6.4, 2.4, 1.2, 0.85, 16],
    [5.4, -3.6, 1.15, 0.8, 14],
    [-4.8, -3.8, 1.2, 0.85, 15],
    [1.4, 5.4, 1.2, 0.8, 16],
  ];

  const tulips: TulipRec[] = [];
  for (const [cx, cz, brx, brz, n0] of TULIP_BEDS) {
    const n = Math.round(n0 * detail);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const rr = Math.sqrt(rng.next());
      const x = cx + Math.cos(a) * brx * rr;
      const z = cz + Math.sin(a) * brz * rr;
      if (Math.hypot(x / RX, z / RZ) > 0.92) continue;
      if (!canPlant(x, z, 0.1)) continue;
      const y = ground(x, z);
      if (y < 0.3) continue;
      tulips.push({
        x,
        y: y - 0.012,
        z,
        h: rng.range(0.27, 0.47),
        rot: rng.range(0, TAU),
        hs: rng.range(0.85, 1.2),
        colorIdx: rng.int(0, TULIP_COLS.length - 1),
        retain: rng.next(),
        order: rng.next() * 0.5,
      });
    }
  }
  for (const [cx, cz, brx, brz, n0] of ESTATE_TULIP_BEDS) {
    const n = Math.round(n0 * detail);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const rr = Math.sqrt(rng.next());
      const lx = cx + Math.cos(a) * brx * rr;
      const lz = cz + Math.sin(a) * brz * rr;
      if (Math.hypot(lx / ESTATE.rx, lz / ESTATE.rz) > 0.9) continue;
      if (!canPlantEstate(lx, lz, 0.1)) continue;
      const y = estateHeight(lx, lz);
      if (y < 0.32) continue;
      tulips.push({
        x: ESTATE.x + lx,
        y: y - 0.012,
        z: ESTATE.z + lz,
        h: rng.range(0.27, 0.47),
        rot: rng.range(0, TAU),
        hs: rng.range(0.85, 1.2),
        colorIdx: rng.int(0, TULIP_COLS.length - 1),
        retain: rng.next(),
        order: rng.next() * 0.5,
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Meadow daisies                                                     */
  /* ------------------------------------------------------------------ */

  interface DaisyRec {
    x: number;
    y: number;
    z: number;
    s: number;
    q: THREE.Quaternion;
    colorIdx: number;
    retain: number;
    order: number;
  }

  const daisies: DaisyRec[] = [];
  const daisyTarget = Math.round(300 * detail);
  let tries = 0;
  while (daisies.length < daisyTarget && tries < 6000) {
    tries++;
    const x = rng.range(-RX * 0.92, RX * 0.92);
    const z = rng.range(-RZ * 0.92, RZ * 0.92);
    if (Math.hypot(x / RX, z / RZ) > 0.88) continue;
    const y = ground(x, z);
    if (y < 0.4) continue;
    if (!canPlant(x, z, 0.08)) continue;
    if (rng.next() > 0.5 + 0.42 * fbm2(x * 0.7 + 5.1, z * 0.7 - 9.4, 2)) continue;
    const q = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rng.range(0, TAU));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    q.multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rng.range(-0.3, 0.3))
    );
    q.multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rng.range(-0.3, 0.3))
    );
    daisies.push({
      x,
      y: y + rng.range(0.05, 0.15),
      z,
      s: rng.range(0.17, 0.3),
      q,
      colorIdx: rng.int(0, DAISY_COLS.length - 1),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }
  const estDaisyGoal = daisies.length + Math.round(280 * detail);
  tries = 0;
  while (daisies.length < estDaisyGoal && tries < 6000) {
    tries++;
    const lx = rng.range(-ESTATE.rx * 0.9, ESTATE.rx * 0.9);
    const lz = rng.range(-ESTATE.rz * 0.9, ESTATE.rz * 0.9);
    if (Math.hypot(lx / ESTATE.rx, lz / ESTATE.rz) > 0.86) continue;
    const y = estateHeight(lx, lz);
    if (y < 0.4) continue;
    if (!canPlantEstate(lx, lz, 0.08)) continue;
    if (rng.next() > 0.52 + 0.4 * fbm2(lx * 0.7 + 2.1, lz * 0.7 - 5.4, 2)) continue;
    const q = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rng.range(0, TAU));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rng.range(-0.3, 0.3)));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rng.range(-0.3, 0.3)));
    daisies.push({
      x: ESTATE.x + lx,
      y: y + rng.range(0.05, 0.15),
      z: ESTATE.z + lz,
      s: rng.range(0.17, 0.3),
      q,
      colorIdx: rng.int(0, DAISY_COLS.length - 1),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Blossoming shrubs                                                  */
  /* ------------------------------------------------------------------ */

  interface BlossomRec {
    x: number;
    y: number;
    z: number;
    s: number;
    colorIdx: number;
    retain: number;
    order: number;
  }

  // x, z, rx, ry, rz — a subset of flora's shrub spots, dressed for spring
  const SHRUB_SPOTS: [number, number, number, number, number][] = [
    [-9.6, 2.2, 1.35, 0.9, 1.2],
    [-6.4, 4.35, 1.25, 0.86, 1.1],
    [-2.2, 5.5, 1.3, 0.9, 1.15],
    [1.3, 5.6, 1.15, 0.8, 1.05],
    [8.6, 4.0, 1.2, 0.85, 1.1],
    [-10.2, -1.8, 1.2, 0.86, 1.1],
    [-8.3, -4.1, 1.15, 0.8, 1.05],
    [0.4, -5.9, 1.3, 0.92, 1.15],
    [7.4, -3.9, 1.2, 0.85, 1.1],
    [-5.4, 2.5, 1.5, 0.95, 1.3],
    [-3.7, 3.0, 1.2, 0.8, 1.05],
    [0.8, 2.5, 1.05, 0.7, 0.95],
    [5.2, 1.2, 1.15, 0.78, 1.05],
    [8.9, 0.6, 1.3, 0.85, 1.15],
    [-9.0, -1.7, 1.25, 0.82, 1.1],
    [2.6, -4.6, 1.15, 0.78, 1.05],
  ];

  const blossoms: BlossomRec[] = [];
  for (const [sx, sz, rx, ry, rz] of SHRUB_SPOTS) {
    if (!canPlant(sx, sz, 0.05)) continue;
    const h = ground(sx, sz);
    if (h < 0.15) continue;
    const cy = h + ry * 0.5 + 0.05;
    const n = Math.round(rng.range(10, 17) * detail);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const rr = Math.sqrt(rng.next());
      const dy = rng.range(-0.28, 1);
      blossoms.push({
        x: sx + Math.cos(a) * rx * 0.88 * rr,
        y: cy + dy * ry * 0.82,
        z: sz + Math.sin(a) * rz * 0.88 * rr,
        s: rng.range(0.03, 0.066),
        colorIdx: rng.int(0, BLOSSOM_COLS.length - 1),
        retain: rng.next(),
        order: rng.next() * 0.5,
      });
    }
  }

  const ESTATE_SHRUB_SPOTS: [number, number, number, number, number][] = [
    [-10.2, -1.8, 1.38, 0.9, 1.18],
    [-8.8, 4.1, 1.28, 0.85, 1.12],
    [-6.6, -4.5, 1.32, 0.86, 1.14],
    [6.2, -4.9, 1.32, 0.86, 1.12],
    [9.8, 1.8, 1.32, 0.88, 1.14],
    [4.8, 5.2, 1.32, 0.86, 1.12],
    [1.8, 5.7, 1.28, 0.82, 1.08],
    [-2.0, 6.0, 1.22, 0.78, 1.04],
    [2.6, 2.9, 1.05, 0.7, 0.92],
    [6.4, 1.4, 1.12, 0.74, 0.98],
  ];
  for (const [sx, sz, rx, ry, rz] of ESTATE_SHRUB_SPOTS) {
    if (!canPlantEstate(sx, sz, 0.05)) continue;
    const h = estateHeight(sx, sz);
    if (h < 0.15) continue;
    const cy = h + ry * 0.5 + 0.05;
    const n = Math.round(rng.range(10, 16) * detail);
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU);
      const rr = Math.sqrt(rng.next());
      const dy = rng.range(-0.28, 1);
      blossoms.push({
        x: ESTATE.x + sx + Math.cos(a) * rx * 0.88 * rr,
        y: cy + dy * ry * 0.82,
        z: ESTATE.z + sz + Math.sin(a) * rz * 0.88 * rr,
        s: rng.range(0.032, 0.068),
        colorIdx: rng.int(0, BLOSSOM_COLS.length - 1),
        retain: rng.next(),
        order: rng.next() * 0.5,
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Fern rosettes                                                       */
  /* ------------------------------------------------------------------ */

  interface FernRec {
    x: number;
    y: number;
    z: number;
    s: number;
    q: THREE.Quaternion[];
    colorIdx: number;
    retain: number;
    order: number;
  }

  const TREE_BASES: [number, number][] = [
    [-2.35, -1.25],
    [7.35, -0.1],
    [4.6, -0.6],
    [8.15, -2.7],
    [4.4, -5.35],
    [-6.0, 2.6],
  ];

  const FERN_LEAVES = 5;
  const ferns: FernRec[] = [];
  const fernTarget = Math.round(46 * detail);
  tries = 0;
  while (ferns.length < fernTarget && tries < 4000) {
    tries++;
    const x = rng.range(-RX, RX);
    const z = rng.range(-RZ, RZ);
    if (Math.hypot(x / RX, z / RZ) > 0.94) continue;
    const y = ground(x, z);
    if (y < 0.16) continue;
    if (!canPlant(x, z, 0.12)) continue;
    let d = 1e9;
    for (const [tx, tz] of TREE_BASES) d = Math.min(d, Math.hypot(x - tx, z - tz));
    let prob = clamp(1.15 - d * 0.2, 0.07, 0.9);
    if (y < 0.55) prob += 0.12; // ferns like the damp shore
    if (rng.next() > prob) continue;
    const baseYaw = rng.range(0, TAU);
    const s = rng.range(0.55, 1.15);
    const q: THREE.Quaternion[] = [];
    for (let k = 0; k < FERN_LEAVES; k++) {
      const yaw = baseYaw + (k / FERN_LEAVES) * TAU + rng.range(-0.22, 0.22);
      const qq = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw);
      qq.multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          rng.range(0.82, 1.12)
        )
      );
      q.push(qq);
    }
    ferns.push({
      x,
      y: y - 0.01,
      z,
      s,
      q,
      colorIdx: rng.int(0, FERN_COLS.length - 1),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }
  const estFernGoal = ferns.length + Math.round(44 * detail);
  tries = 0;
  while (ferns.length < estFernGoal && tries < 4000) {
    tries++;
    const lx = rng.range(-ESTATE.rx, ESTATE.rx);
    const lz = rng.range(-ESTATE.rz, ESTATE.rz);
    if (Math.hypot(lx / ESTATE.rx, lz / ESTATE.rz) > 0.92) continue;
    const y = estateHeight(lx, lz);
    if (y < 0.2) continue;
    if (!canPlantEstate(lx, lz, 0.12)) continue;
    if (rng.next() > (y < 0.65 ? 0.5 : 0.24)) continue;
    const baseYaw = rng.range(0, TAU);
    const s = rng.range(0.55, 1.15);
    const q: THREE.Quaternion[] = [];
    for (let k = 0; k < FERN_LEAVES; k++) {
      const yaw = baseYaw + (k / FERN_LEAVES) * TAU + rng.range(-0.22, 0.22);
      const qq = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw);
      qq.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rng.range(0.82, 1.12)));
      q.push(qq);
    }
    ferns.push({
      x: ESTATE.x + lx,
      y: y - 0.01,
      z: ESTATE.z + lz,
      s,
      q,
      colorIdx: rng.int(0, FERN_COLS.length - 1),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Meshes                                                             */
  /* ------------------------------------------------------------------ */

  const _m4 = new THREE.Matrix4();
  const _sc = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _col = new THREE.Color();
  const _qTmp = new THREE.Quaternion();

  function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    m.count = count;
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  }

  /* tulip stems + leaves + cups */
  const stemGeo = new THREE.CylinderGeometry(0.015, 0.026, 1, 5, 1);
  stemGeo.translate(0, 0.5, 0);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
  applySway(stemMat, "isle-tulip-stem", 0.05, "y2");
  const stemMesh = makeMesh(stemGeo, stemMat, tulips.length);

  const tLeafGeo = new THREE.PlaneGeometry(0.1, 0.32, 1, 2);
  tLeafGeo.translate(0, 0.16, 0);
  const tLeafMat = new THREE.MeshLambertMaterial({
    map: lanceTexture(),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });
  applySway(tLeafMat, "isle-tulip-leaf", 0.04, "y2");
  const tLeafMesh = makeMesh(tLeafGeo, tLeafMat, tulips.length);

  const cupGeo = new THREE.SphereGeometry(1, 7, 6, 0, TAU, 1.28, Math.PI - 1.28);
  cupGeo.translate(0, 1, 0);
  const cupMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.46,
    metalness: 0,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  applySway(cupMat, "isle-tulip-cup-v2", 0.05, "world");
  const cupMesh = makeMesh(cupGeo, cupMat, tulips.length);

  for (let i = 0; i < tulips.length; i++) {
    const t = tulips[i];
    _col.copy(STEM_COLS[i % STEM_COLS.length]);
    stemMesh.setColorAt(i, _col);
    _col.copy(TULIP_COLS[t.colorIdx]);
    cupMesh.setColorAt(i, _col);
    _col.copy(FERN_COLS[(i * 3) % FERN_COLS.length]);
    tLeafMesh.setColorAt(i, _col);
  }
  if (stemMesh.instanceColor) stemMesh.instanceColor.needsUpdate = true;
  if (cupMesh.instanceColor) cupMesh.instanceColor.needsUpdate = true;
  if (tLeafMesh.instanceColor) tLeafMesh.instanceColor.needsUpdate = true;

  /* daisy petals + centers */
  const petalGeo = new THREE.PlaneGeometry(1, 1);
  const petalMat = new THREE.MeshLambertMaterial({
    map: petalTexture(),
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });
  applySway(petalMat, "isle-daisy-petal-v2", 0.02, "world");
  const petalMesh = makeMesh(petalGeo, petalMat, daisies.length);

  const centerGeo = new THREE.SphereGeometry(1, 7, 5);
  const centerMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 });
  applySway(centerMat, "isle-daisy-center-v2", 0.02, "world");
  const centerMesh = makeMesh(centerGeo, centerMat, daisies.length);

  for (let i = 0; i < daisies.length; i++) {
    _col.copy(DAISY_COLS[daisies[i].colorIdx]);
    petalMesh.setColorAt(i, _col);
    _col.set(i % 3 === 0 ? "#ffc94d" : i % 3 === 1 ? "#ffb03a" : "#ffe08a");
    centerMesh.setColorAt(i, _col);
  }
  if (petalMesh.instanceColor) petalMesh.instanceColor.needsUpdate = true;
  if (centerMesh.instanceColor) centerMesh.instanceColor.needsUpdate = true;

  /* shrub blossoms */
  const blossomGeo = new THREE.IcosahedronGeometry(1, 0);
  const blossomMat = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0 });
  applySway(blossomMat, "isle-blossom-v2", 0.03, "world");
  const blossomMesh = makeMesh(blossomGeo, blossomMat, blossoms.length);

  for (let i = 0; i < blossoms.length; i++) {
    _col.copy(BLOSSOM_COLS[blossoms[i].colorIdx]);
    blossomMesh.setColorAt(i, _col);
  }
  if (blossomMesh.instanceColor) blossomMesh.instanceColor.needsUpdate = true;

  /* fern leaves */
  const fernGeo = new THREE.PlaneGeometry(0.3, 0.7, 1, 3);
  fernGeo.translate(0, 0.35, 0);
  const fernMat = new THREE.MeshLambertMaterial({
    map: lanceTexture(),
    alphaTest: 0.4,
    side: THREE.DoubleSide,
  });
  applySway(fernMat, "isle-fern", 0.05, "y2");
  const fernMesh = makeMesh(fernGeo, fernMat, ferns.length * FERN_LEAVES);

  for (const m of [
    stemMesh,
    tLeafMesh,
    cupMesh,
    petalMesh,
    centerMesh,
    blossomMesh,
    fernMesh,
  ]) {
    group.add(m);
  }

  /* ------------------------------------------------------------------ */
  /*  Seasonal painting                                                  */
  /* ------------------------------------------------------------------ */

  // growthCurve: shared from ./growth
  const blendGrass = [
    new THREE.Color(),
    new THREE.Color(),
    new THREE.Color(),
    new THREE.Color(),
    new THREE.Color(),
  ];
  const SNOW = new THREE.Color("#e6edf2");
  let lastW = [0, 1, 0, 0];
  let lastGrowth = 1;
  let lastWinter = -1;
  let lastDaylight = 1;

  const _qLeaf = new THREE.Quaternion();
  const AXIS_X = new THREE.Vector3(1, 0, 0);

  function paint(seasonW: number[], growth: number, winter: number, daylight = 1) {
    let fernDensity = 0;
    let fernSize = 0;
    for (let k = 0; k < 5; k++) blendGrass[k].setRGB(0, 0, 0);
    for (let s = 0; s < 4; s++) {
      const w = seasonW[s];
      fernDensity += LEAF_DENSITY[s] * w;
      fernSize += LEAF_SIZE_FACTOR[s] * w;
      for (let k = 0; k < 5; k++) {
        blendGrass[k].r += GRASS_PALETTES[s][k].r * w;
        blendGrass[k].g += GRASS_PALETTES[s][k].g * w;
        blendGrass[k].b += GRASS_PALETTES[s][k].b * w;
      }
    }
    // Night closing (nyctinasty): blooms fold to buds as daylight fades.
    // Species-specific phenology: each group peaks in its own season.
    const nightOpen = 0.18 + 0.82 * smoothstep(0.03, 0.4, daylight);
    const tulipAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.tulip, undefined, undefined, nightOpen);
    const daisyAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.daisy, undefined, undefined, nightOpen);
    const blossomAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.blossom, undefined, undefined, nightOpen);

    /* tulips */
    for (let i = 0; i < tulips.length; i++) {
      const t = tulips[i];
      const fade = smoothstep(t.retain - 0.1, t.retain + 0.004, tulipAmt);
      const gf = growthCurve(growth, t.order);
      const on = fade * gf;
      // stem
      let sc = t.h * on;
      if (sc < 0.002) sc = 0;
      _pos.set(t.x, t.y, t.z);
      _qTmp.setFromAxisAngle(Y_AXIS, t.rot);
      _sc.set(1, sc, 1);
      _m4.compose(_pos, _qTmp, _sc);
      stemMesh.setMatrixAt(i, _m4);
      // leaf
      const ls = t.h * 1.7 * on;
      _sc.set(ls > 0.002 ? 0.8 : 0, Math.max(ls, 0), 1);
      _qTmp.setFromAxisAngle(Y_AXIS, t.rot + 2.1);
      _qTmp.multiply(_qLeaf.setFromAxisAngle(AXIS_X, 0.42));
      _m4.compose(_pos, _qTmp, _sc);
      tLeafMesh.setMatrixAt(i, _m4);
      // cup rides the stem tip
      let cs = t.hs * 0.12 * on;
      if (cs < 0.0015) cs = 0;
      _pos.set(t.x, t.y + t.h * on - 0.012, t.z);
      _qTmp.setFromAxisAngle(Y_AXIS, t.rot);
      _sc.set(cs, cs * 1.25, cs);
      _m4.compose(_pos, _qTmp, _sc);
      cupMesh.setMatrixAt(i, _m4);
    }
    stemMesh.instanceMatrix.needsUpdate = true;
    tLeafMesh.instanceMatrix.needsUpdate = true;
    cupMesh.instanceMatrix.needsUpdate = true;

    /* daisies */
    for (let i = 0; i < daisies.length; i++) {
      const d = daisies[i];
      const fade = smoothstep(d.retain - 0.1, d.retain + 0.004, daisyAmt);
      const gf = growthCurve(growth, d.order);
      let sc = d.s * fade * gf;
      if (sc < 0.0015) sc = 0;
      _pos.set(d.x, d.y, d.z);
      _sc.set(sc, sc, sc);
      _m4.compose(_pos, d.q, _sc);
      petalMesh.setMatrixAt(i, _m4);
      let cs = d.s * 0.13 * fade * gf;
      if (cs < 0.001) cs = 0;
      _pos.y = d.y + 0.012;
      _sc.set(cs, cs, cs * 1.5);
      _m4.compose(_pos, d.q, _sc);
      centerMesh.setMatrixAt(i, _m4);
    }
    petalMesh.instanceMatrix.needsUpdate = true;
    centerMesh.instanceMatrix.needsUpdate = true;

    /* shrub blossoms */
    for (let i = 0; i < blossoms.length; i++) {
      const b = blossoms[i];
      const fade = smoothstep(b.retain - 0.1, b.retain + 0.004, blossomAmt);
      const gf = growthCurve(growth, b.order);
      let sc = b.s * fade * gf;
      if (sc < 0.001) sc = 0;
      _pos.set(b.x, b.y, b.z);
      _sc.set(sc, sc, sc);
      _m4.compose(_pos, _qTmp.identity(), _sc);
      blossomMesh.setMatrixAt(i, _m4);
    }
    blossomMesh.instanceMatrix.needsUpdate = true;

    /* ferns */
    let fi = 0;
    for (const f of ferns) {
      const fade = smoothstep(f.retain - 0.12, f.retain + 0.004, fernDensity);
      const gf = growthCurve(growth, f.order);
      let sc = f.s * fernSize * fade * gf;
      if (sc < 0.002) sc = 0;
      _pos.set(f.x, f.y, f.z);
      _sc.set(sc, sc, sc);
      _col.copy(blendGrass[f.colorIdx]).lerp(FERN_COLS[f.colorIdx], 0.55).multiplyScalar(1.05);
      if (winter > 0.01) _col.lerp(SNOW, winter * smoothstep(0.4, 0.95, f.retain) * 0.55);
      for (let k = 0; k < FERN_LEAVES; k++) {
        _m4.compose(_pos, f.q[k], _sc);
        fernMesh.setMatrixAt(fi, _m4);
        fernMesh.setColorAt(fi, _col);
        fi++;
      }
    }
    fernMesh.instanceMatrix.needsUpdate = true;
    if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
  }

  paint(lastW, 1, 0);

  /* ------------------------------------------------------------------ */
  /*  Update                                                             */
  /* ------------------------------------------------------------------ */

  function update(time: number, seasonW: number[], wind: number, growth: number, daylight = 1) {
    uTime.value = time;
    uWind.value = wind;
    const wd = windDirection(time);
    uWindX.value = wd.x;
    uWindZ.value = wd.z;
    const winter = seasonW[3];
    let d = 0;
    for (let s = 0; s < 4; s++) d += Math.abs(seasonW[s] - lastW[s]);
    const changed =
      d > 0.002 ||
      Math.abs(growth - lastGrowth) > 0.0015 ||
      Math.abs(winter - lastWinter) > 0.003 ||
      Math.abs(daylight - lastDaylight) > 0.03;
    if (changed) {
      lastW = seasonW.slice();
      lastGrowth = growth;
      lastWinter = winter;
      lastDaylight = daylight;
      paint(seasonW, growth, winter, daylight);
    }
  }

  return { group, update };
}
