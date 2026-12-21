import * as THREE from "three";
import { growthCurve, flowerAmount, FLOWER_PHENOLOGY } from "./growth";
import { installGrassSway } from "./sway";
import { ISLAND, LEAF_PALETTES, LEAF_DENSITY, LEAF_SIZE_FACTOR, GRASS_PALETTES } from "./config";
import { Rng, clamp, lerp, smoothstep, fbm2, TAU, leafTexture, bladeTexture, bladeGeometry } from "./utils";
import { islandHeight, canPlant } from "./terrain";
import { isOnIsland1Road, windDirection } from "./config";

/**
 * Everything green: a sculpted old tree leaning over the pavilion, several
 * smaller trees and shrubs (one instanced leaf cloud for all of them, colors
 * blended between four seasonal palettes), wind-blown grass, and wildflowers.
 */

const UP = new THREE.Vector3(0, 1, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const RX = ISLAND.rx;
const RZ = ISLAND.rz;

export interface Pad {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface FloraApi {
  group: THREE.Group;
  sources: Pad[];
  /** Pointer brush: bends nearby grass blades away from (x,z), strength 0..1. */
  setBrush: (x: number, z: number, strength: number) => void;
  update: (time: number, seasonW: number[], wind: number, growth: number, daylight?: number) => void;
}

interface LeafRec {
  x: number;
  y: number;
  z: number;
  q: THREE.Quaternion;
  size: number;
  colorIdx: number;
  retain: number;
  order: number;
  frost: number;
}

interface CherryRec {
  x: number;
  y: number;
  z: number;
  q: THREE.Quaternion;
  size: number;
  colorIdx: number;
  retain: number;
  order: number;
}

const SNOW_LEAF = new THREE.Color("#e6edf2");
/** Cherry-blossom tints: pink first, then white — both bloom on the hero tree. */
const CHERRY_COLS = ["#ffd9e6", "#ffc1d6", "#ffa9c6", "#fff4f8", "#ffffff", "#ffe8f0"].map(
  (h) => new THREE.Color(h)
);

/** Seasonal needle palettes for the hero pine (stays green longer than broadleaf). */
const PINE_PALETTES: THREE.Color[][] = [
  ["#5f8f63", "#74a574", "#4e7c52", "#87b585", "#57876a"].map((h) => new THREE.Color(h)),
  ["#4b7a55", "#5c8d63", "#3d6947", "#6f9f6f", "#456f52"].map((h) => new THREE.Color(h)),
  ["#68805a", "#798f66", "#56704c", "#8a9a72", "#5f7856"].map((h) => new THREE.Color(h)),
  ["#58705f", "#688070", "#496052", "#7a8f80", "#8b9c90"].map((h) => new THREE.Color(h)),
];

/** White pine-needle spray, drawn for instance tinting (the hero tree). */
function needleTexture() {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 128);
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, "#cfd8c8");
  g.addColorStop(0.55, "#eef3ea");
  g.addColorStop(1, "#ffffff");
  ctx.strokeStyle = g;
  ctx.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const ang = -Math.PI / 2 + (t - 0.5) * 2.5 + (Math.sin(i * 12.9898) * 0.14);
    const len = 52 + 46 * Math.abs(Math.sin(i * 7.13)) + 26 * Math.sin(i * 3.7);
    const x0 = 64 + Math.sin(i * 4.7) * 6;
    const y0 = 126;
    ctx.lineWidth = 2.6 + 1.7 * Math.abs(Math.sin(i * 2.3));
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    const mx = x0 + Math.cos(ang) * len * 0.55;
    const my = y0 + Math.sin(ang) * len * 0.55;
    ctx.quadraticCurveTo(mx + Math.sin(i) * 5, my, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Five-petal cherry-blossom card (near-white so instance colours tint pink or white). */
function cherryBlossomTexture() {
  const cv = document.createElement("canvas");
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(64, 64);
  for (let k = 0; k < 5; k++) {
    ctx.save();
    ctx.rotate((k / 5) * TAU);
    const g = ctx.createRadialGradient(0, -26, 2, 0, -26, 30);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.62, "#f8f3f6");
    g.addColorStop(1, "#e4dbe4");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, -26, 19, 25, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#fff1c8";
  ctx.beginPath();
  ctx.arc(0, 0, 7.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(214,158,96,0.6)";
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4.6, Math.sin(a) * 4.6, 1.7, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Two perpendicular unit quads so each blossom reads from every camera angle. */
function blossomCrossGeometry() {
  const a = new THREE.PlaneGeometry(1, 1).toNonIndexed();
  const b = new THREE.PlaneGeometry(1, 1);
  b.rotateY(Math.PI / 2);
  const bn = b.toNonIndexed();
  const aPos = a.getAttribute("position");
  const bPos = bn.getAttribute("position");
  const aNor = a.getAttribute("normal");
  const bNor = bn.getAttribute("normal");
  const aUv = a.getAttribute("uv");
  const bUv = bn.getAttribute("uv");
  const n = aPos.count + bPos.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  pos.set(aPos.array as Float32Array, 0);
  pos.set(bPos.array as Float32Array, aPos.count * 3);
  nor.set(aNor.array as Float32Array, 0);
  nor.set(bNor.array as Float32Array, aPos.count * 3);
  uv.set(aUv.array as Float32Array, 0);
  uv.set(bUv.array as Float32Array, aPos.count * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function createFlora(detail = 1): FloraApi {
  const group = new THREE.Group();
  group.name = "flora";
  const rng = new Rng(4711);
  const leafRng = new Rng(1234567);

  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  const barkDark = new THREE.Color("#231a15");
  const barkLight = new THREE.Color("#54402f");
  const _bc = new THREE.Color();

  /* ------------------------------------------------------------------ */
  /*  Trunks                                                             */
  /* ------------------------------------------------------------------ */

  function taperedTube(points: THREE.Vector3[], r0: number, r1: number, radial: number, tubular: number, seed: number) {
    const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
    const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const ring = Math.floor(i / (radial + 1));
      const t = clamp(ring / tubular, 0, 1);
      curve.getPointAt(t, c);
      v.fromBufferAttribute(pos, i).sub(c);
      let r = lerp(r0, r1, Math.pow(t, 0.85));
      r *= 1 + 0.42 * Math.exp(-t * 13); // root flare
      v.multiplyScalar(r).add(c);
      pos.setXYZ(i, v.x, v.y, v.z);
      const side = (i % (radial + 1)) / radial;
      const shade = fbm2(t * 7.0 + seed, side * 3.1 + seed * 0.31, 2);
      _bc.copy(barkDark).lerp(barkLight, clamp(0.2 + shade * 0.95 + t * 0.12, 0, 1));
      colors[i * 3] = _bc.r;
      colors[i * 3 + 1] = _bc.g;
      colors[i * 3 + 2] = _bc.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, barkMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const ground = (x: number, z: number) => islandHeight(x, z);

  /* ------------------------------------------------------------------ */
  /*  Leaf records                                                       */
  /* ------------------------------------------------------------------ */

  const leaves: LeafRec[] = [];
  const pineLeaves: LeafRec[] = [];
  const cherryBlooms: CherryRec[] = [];
  const cherryRng = new Rng(920417);
  const sources: Pad[] = [];
  const _dir = new THREE.Vector3();
  const _off = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();

  function addPad(pad: Pad, count: number, sMin: number, sMax: number, frostBias = 0.4, pine = false) {
    sources.push(pad);
    const n = Math.round(count * detail * 1.75);
    for (let i = 0; i < n; i++) {
      leafRng.unit(_dir);
      _dir.y = _dir.y * 0.86 + 0.12;
      _dir.normalize();
      const rad = 0.4 + 0.6 * Math.cbrt(leafRng.next());
      _off.copy(_dir).multiplyScalar(1.15).add(leafRng.unit(new THREE.Vector3()).multiplyScalar(0.85));
      _off.y += 0.2;
      _off.normalize();
      _q.setFromUnitVectors(UP, _off);
      _q.multiply(_q2.setFromAxisAngle(Y_AXIS, leafRng.range(0, TAU)));
      (pine ? pineLeaves : leaves).push({
        x: pad.x + _dir.x * pad.rx * rad,
        y: pad.y + _dir.y * pad.ry * rad,
        z: pad.z + _dir.z * pad.rz * rad,
        q: _q.clone(),
        size: leafRng.range(sMin, sMax) * 0.66,
        colorIdx: leafRng.int(0, 4),
        retain: leafRng.next(),
        order: leafRng.next() * 0.6,
        frost: leafRng.next() < frostBias ? leafRng.range(0.55, 1.0) : leafRng.range(0.0, 0.4),
      });
    }
  }

  /* --------------------------- the old tree --------------------------- */
  {
    const bx = -2.35;
    const bz = -1.25;
    const by = ground(bx, bz);
    const base = V(bx, by - 0.08, bz);
    // main trunk, leaning out over the pavilion
    taperedTube([base, V(-2.68, 3.15, -1.25), V(-3.32, 4.05, -1.12), V(-3.92, 4.98, -0.98), V(-4.2, 5.72, -0.86)], 0.72, 0.26, 10, 26, 3.1);
    // bowed roots
    taperedTube([base, V(-3.0, by - 0.05, -0.55), V(-3.75, by - 0.25, -0.25)], 0.3, 0.05, 6, 12, 1.2);
    taperedTube([base, V(-1.7, by - 0.08, -0.7), V(-0.95, by - 0.28, -0.45)], 0.27, 0.05, 6, 12, 2.7);
    taperedTube([base, V(-2.5, by - 0.1, -2.0), V(-2.7, by - 0.32, -2.85)], 0.26, 0.05, 6, 12, 4.4);
    // branches
    taperedTube([V(-4.2, 5.7, -0.86), V(-4.0, 5.98, -0.9), V(-3.0, 6.78, -0.95), V(-1.8, 7.42, -1.05), V(-0.55, 7.95, -0.95)], 0.24, 0.07, 7, 18, 5.5);
    taperedTube([V(-3.6, 5.85, -0.82), V(-2.7, 6.52, -0.45), V(-1.55, 7.05, -0.35)], 0.19, 0.06, 6, 16, 6.1);
    taperedTube([V(-4.3, 5.85, -0.86), V(-5.2, 6.5, -0.8), V(-6.3, 6.72, -0.65)], 0.24, 0.07, 7, 16, 7.3);
    taperedTube([V(-5.0, 6.4, -0.8), V(-6.2, 6.02, -0.52), V(-7.3, 6.02, -0.36), V(-8.1, 6.3, -0.26)], 0.18, 0.055, 6, 18, 8.9);
    taperedTube([V(-4.2, 5.85, -1.0), V(-4.3, 6.7, -1.9), V(-4.6, 7.2, -2.5)], 0.2, 0.065, 6, 14, 9.4);
    taperedTube([V(-4.1, 5.85, -0.72), V(-3.7, 6.5, 0.1), V(-3.3, 6.8, 0.8), V(-2.9, 7.1, 1.2)], 0.19, 0.06, 6, 16, 10.2);
    taperedTube([V(-4.3, 5.75, -0.86), V(-4.0, 6.7, -0.8), V(-3.6, 7.4, -0.75)], 0.3, 0.11, 8, 14, 11.5);

    const canopy: [number, number, number, number, number, number, number][] = [
      [-7.35, 6.3, -0.35, 1.45, 0.95, 1.2, 470],
      [-6.1, 6.95, -0.7, 1.55, 1.0, 1.3, 520],
      [-4.8, 7.68, -0.85, 1.7, 1.05, 1.4, 600],
      [-3.3, 8.55, -0.85, 1.55, 0.95, 1.3, 560],
      [-1.65, 8.3, -1.05, 1.5, 0.95, 1.25, 520],
      [-0.3, 8.0, -1.0, 1.15, 0.78, 1.05, 400],
      [-2.45, 7.35, 0.1, 1.35, 0.82, 1.15, 430],
      [-4.15, 6.9, 0.35, 1.5, 0.9, 1.3, 470],
      [-5.9, 6.1, 0.2, 1.35, 0.85, 1.15, 400],
      [-3.9, 7.35, -2.0, 1.3, 0.85, 1.1, 360],
      [-5.3, 6.7, -1.8, 1.2, 0.8, 1.05, 330],
    ];
    for (const c of canopy) {
      // the ancient pine over the pavilion: broad, flat needle-cloud pads
      const prx = c[3] * 1.16;
      const pry = c[4] * 0.5;
      const prz = c[5] * 1.16;
      addPad({ x: c[0], y: c[1], z: c[2], rx: prx, ry: pry, rz: prz }, c[6], 0.46, 0.8, 0.32, true);
      // Pink & white cherry-blossom clusters on the outer canopy shell of the
      // same hero tree (owner request: the main tree should bloom).
      const bloomN = Math.round(c[6] * 0.3 * detail);
      for (let i = 0; i < bloomN; i++) {
        cherryRng.unit(_dir);
        _dir.y = _dir.y * 0.82 + 0.18;
        _dir.normalize();
        const rad = 0.78 + 0.34 * cherryRng.next();
        _q.setFromUnitVectors(UP, _dir);
        _q.multiply(_q2.setFromAxisAngle(Y_AXIS, cherryRng.range(0, TAU)));
        const white = cherryRng.next() < 0.45;
        cherryBlooms.push({
          x: c[0] + _dir.x * prx * rad,
          y: c[1] + _dir.y * pry * rad,
          z: c[2] + _dir.z * prz * rad,
          q: _q.clone(),
          size: cherryRng.range(0.28, 0.46),
          colorIdx: white ? cherryRng.int(3, 5) : cherryRng.int(0, 2),
          retain: cherryRng.next(),
          order: cherryRng.next() * 0.6,
        });
      }
    }
  }

  /* --------------------------- smaller trees --------------------------- */
  const tree = (bx: number, bz: number, trunkPts: [number, number, number][], branches: [number, number, number][][], pads: [number, number, number, number, number, number, number][]) => {
    // Never let a tree trunk stand inside a road corridor.
    if (isOnIsland1Road(bx, bz, 0.7)) return;
    const by = ground(bx, bz) - 0.06;
    const pts = [V(bx, by, bz), ...trunkPts.map((p) => V(p[0], p[1], p[2]))];
    taperedTube(pts, 0.26, 0.075, 7, 16, bx * 1.7 + bz);
    for (let i = 0; i < branches.length; i++) {
      taperedTube(branches[i].map((p) => V(p[0], p[1], p[2])), 0.12, 0.04, 5, 12, bx + i * 2.3 + bz);
    }
    for (const p of pads) {
      addPad({ x: p[0], y: p[1], z: p[2], rx: p[3], ry: p[4], rz: p[5] }, p[6], 0.36, 0.62, 0.4);
    }
  };

  // right-hand tree rising beside the stair (kept 1.7m+ clear of the road)
  tree(
    7.55,
    0.55,
    [
      [7.45, 2.7, 0.6],
      [7.2, 3.6, 0.55],
      [7.1, 4.3, 0.45],
    ],
    [
      [
        [7.2, 3.6, 0.53],
        [8.1, 4.15, 0.45],
        [8.55, 4.55, 0.43],
      ],
      [
        [7.25, 3.5, 0.55],
        [6.6, 4.0, 0.7],
        [6.25, 4.4, 0.77],
      ],
    ],
    [
      [7.2, 4.78, 0.5, 1.65, 1.05, 1.4, 740],
      [8.25, 4.18, 0.35, 1.0, 0.75, 0.9, 270],
      [6.4, 4.08, 0.8, 0.85, 0.65, 0.8, 220],
    ]
  );
  // little tree behind the right side of the pavilion (moved off the road)
  tree(
    4.3,
    -1.3,
    [
      [4.45, 3.2, -1.25],
      [4.3, 4.0, -1.15],
    ],
    [
      [
        [4.45, 3.2, -1.25],
        [5.05, 3.8, -1.15],
        [5.2, 4.1, -1.12],
      ],
    ],
    [
      [4.3, 4.52, -1.12, 1.35, 0.9, 1.15, 540],
      [5.15, 4.06, -1.12, 0.9, 0.7, 0.8, 250],
    ]
  );
  // tall tree at the right rear (moved clear of the road)
  tree(
    8.35,
    -3.0,
    [
      [8.2, 3.3, -2.85],
      [7.9, 4.15, -2.65],
    ],
    [
      [
        [8.2, 3.3, -2.85],
        [8.95, 3.9, -2.95],
        [9.15, 4.05, -2.92],
      ],
      [
        [8.05, 3.5, -2.75],
        [7.15, 3.95, -2.4],
        [6.95, 4.08, -2.3],
      ],
    ],
    [
      [7.9, 4.62, -2.6, 1.65, 1.05, 1.35, 690],
      [8.95, 4.02, -2.92, 0.95, 0.7, 0.85, 250],
      [7.0, 4.08, -2.3, 0.9, 0.65, 0.8, 220],
    ]
  );
  // soft tree behind the pavilion roof — moved clear of the roof eaves so
  // no leaves poke through the tiles (owner QA).
  tree(
    4.4,
    -5.35,
    [
      [4.35, 3.3, -5.3],
      [4.2, 4.0, -5.2],
    ],
    [
      [
        [4.35, 3.3, -5.3],
        [5.1, 3.87, -5.38],
        [5.3, 4.02, -5.4],
      ],
      [
        [4.3, 3.4, -5.3],
        [3.5, 3.86, -5.05],
        [3.3, 3.98, -5.0],
      ],
    ],
    [
      [4.2, 4.45, -5.15, 1.55, 1.0, 1.3, 640],
      [5.3, 4.02, -5.4, 0.95, 0.7, 0.85, 240],
      [3.3, 3.96, -5.0, 0.9, 0.65, 0.8, 220],
    ]
  );
  // low tree at the left front
  tree(
    -6.0,
    2.6,
    [
      [-6.1, 2.35, 2.5],
      [-5.9, 3.1, 2.35],
    ],
    [
      [
        [-6.1, 2.35, 2.5],
        [-6.85, 2.95, 2.55],
        [-7.0, 3.12, 2.6],
      ],
      [
        [-6.0, 2.5, 2.45],
        [-5.15, 2.98, 2.48],
        [-4.95, 3.12, 2.5],
      ],
    ],
    [
      [-5.85, 3.58, 2.3, 1.25, 0.85, 1.1, 480],
      [-6.95, 3.14, 2.6, 0.85, 0.65, 0.8, 220],
      [-4.95, 3.14, 2.5, 0.8, 0.6, 0.75, 200],
    ]
  );

  /* --------------------------- shrubs --------------------------- */
  const shrubSpots: [number, number, number, number, number, number][] = [
    [-9.6, 2.2, 1.35, 0.9, 1.2, 330],
    [-6.4, 4.35, 1.25, 0.86, 1.1, 300],
    [-2.2, 5.5, 1.3, 0.9, 1.15, 300],
    [1.3, 5.6, 1.15, 0.8, 1.05, 270],
    [8.6, 4.0, 1.2, 0.85, 1.1, 280],
    [10.4, 1.9, 1.05, 0.76, 0.98, 240],
    [-10.2, -1.8, 1.2, 0.86, 1.1, 260],
    [-8.3, -4.1, 1.15, 0.8, 1.05, 260],
    [0.4, -5.9, 1.3, 0.92, 1.15, 300],
    [7.4, -3.9, 1.2, 0.85, 1.1, 280],
    [10.2, -1.8, 1.05, 0.76, 0.97, 240],
    [-5.4, 2.5, 1.5, 0.95, 1.3, 250],
    [-7.2, 2.9, 1.35, 0.85, 1.15, 220],
    [-3.7, 3.0, 1.2, 0.8, 1.05, 200],
    [-0.7, 2.9, 1.25, 0.85, 1.1, 220],
    [0.8, 2.5, 1.05, 0.7, 0.95, 180],
    [3.0, -0.2, 1.1, 0.75, 1.0, 190],
    [5.2, 1.2, 1.15, 0.78, 1.05, 200],
    [6.9, 2.6, 1.25, 0.82, 1.1, 210],
    [8.9, 0.6, 1.3, 0.85, 1.15, 210],
    [-8.0, 2.4, 1.15, 0.8, 1.0, 190],
    [-9.0, -1.7, 1.25, 0.82, 1.1, 200],
    [6.9, -3.7, 1.3, 0.86, 1.15, 210],
    [5.0, -3.2, 1.1, 0.75, 1.0, 180],
    [-0.2, -4.8, 1.35, 0.86, 1.15, 210],
    [-3.0, -4.4, 1.25, 0.82, 1.1, 200],
    [9.2, 2.8, 1.05, 0.72, 0.95, 170],
    [-5.0, -4.2, 1.15, 0.78, 1.05, 190],
    [2.6, -4.6, 1.15, 0.78, 1.05, 180],
    [-1.4, 4.6, 0.95, 0.62, 0.85, 150],
    [4.0, 5.4, 0.95, 0.62, 0.85, 150],
    // dense shoreline band (reference scene's continuous shrub ring)
    [-11.0, 0.6, 1.1, 0.7, 1.0, 230],
    [-9.8, 3.2, 1.15, 0.72, 1.05, 240],
    [-7.2, 5.5, 1.1, 0.7, 1.0, 230],
    [-4.2, 6.7, 1.05, 0.68, 0.95, 220],
    [-0.8, 7.1, 1.0, 0.66, 0.9, 210],
    [3.0, 6.9, 1.05, 0.68, 0.95, 220],
    [6.2, 5.7, 1.1, 0.7, 1.0, 230],
    [9.2, 4.4, 1.1, 0.7, 1.0, 230],
    [11.0, 2.2, 1.05, 0.68, 0.95, 220],
    [11.3, -0.8, 1.05, 0.68, 0.95, 220],
    [10.0, -3.4, 1.1, 0.7, 1.0, 230],
    [7.8, -5.4, 1.1, 0.7, 1.0, 230],
    [4.4, -6.6, 1.05, 0.68, 0.95, 220],
    [0.6, -7.1, 1.0, 0.66, 0.9, 210],
    [-3.4, -6.9, 1.05, 0.68, 0.95, 220],
    [-6.8, -5.7, 1.1, 0.7, 1.0, 230],
    [-9.4, -3.9, 1.1, 0.7, 1.0, 230],
    [-10.9, -1.6, 1.05, 0.68, 0.95, 220],
  ];
  for (const s of shrubSpots) {
    const [x, z, rx, ry, rz, cnt] = s;
    if (!canPlant(x, z, 0.05)) continue;
    // Use the real canopy radius so no bush hangs over the road.
    if (isOnIsland1Road(x, z, Math.max(rx, rz) + 0.15)) continue;
    const h = ground(x, z);
    if (h < 0.15) continue;
    addPad({ x, y: h + ry * 0.5 + 0.05, z, rx, ry, rz }, cnt, 0.26, 0.47, 0.5);
  }

  /* ------------------------------------------------------------------ */
  /*  Leaf InstancedMesh                                                 */
  /* ------------------------------------------------------------------ */
  const leafGeo = new THREE.PlaneGeometry(0.42, 0.92, 1, 2);
  leafGeo.translate(0, 0.46, 0);
  const uTime = { value: 0 };
  const uWind = { value: 1 };
  const uWindX = { value: 1 };
  const uWindZ = { value: 0 };
  const uBrushPos = { value: new THREE.Vector3(0, 0, 0) };
  const uBrushStr = { value: 0 };
  const uDaylight = { value: 1 };
  const leafMat = new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.42, side: THREE.DoubleSide });
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.uniforms.uWind = uWind;
    shader.uniforms.uWindX = uWindX;
    shader.uniforms.uWindZ = uWindZ;
    shader.uniforms.uDaylight = uDaylight;
    shader.vertexShader =
      "uniform float uTime;\nuniform float uWind;\nuniform float uWindX;\nuniform float uWindZ;\nuniform float uDaylight;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 iOrigin = instanceMatrix[3].xyz;
          float ph = dot(iOrigin.xz, vec2(0.37, 0.21));
          // Night droop (nyctinasty): leaf cards fold down toward their base at night.
          float nightOpen = smoothstep(0.02, 0.4, uDaylight);
          transformed.y *= mix(0.68, 1.0, nightOpen);
          transformed.x *= mix(0.94, 1.0, nightOpen);
          transformed.z *= mix(0.94, 1.0, nightOpen);
          // Gust front travels along the wind direction, so leaves sway in a wave.
          float gustPh = ph - dot(iOrigin.xz, vec2(uWindX, uWindZ)) * 0.12;
          float swayA = sin(uTime * 1.25 + gustPh) * 0.62 + sin(uTime * 2.35 + ph * 1.9 + position.y * 2.0) * 0.3;
          float swayB = cos(uTime * 1.05 + gustPh);
          transformed.x += (swayA * uWindX + swayB * uWindZ * 0.45) * uWind * 0.055 * position.y;
          transformed.z += (swayA * uWindZ - swayB * uWindX * 0.45) * uWind * 0.055 * position.y;
        #endif
        `
      );
  };
  leafMat.customProgramCacheKey = () => "isle-leaf-v2";

  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, Math.max(1, leaves.length));
  leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  leafMesh.frustumCulled = false;
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = false;
  leafMesh.name = "leaves";
  group.add(leafMesh);

  /* pine needle cloud for the hero tree (own texture + palette) */
  const pineMat = new THREE.MeshLambertMaterial({
    map: needleTexture(),
    alphaTest: 0.34,
    side: THREE.DoubleSide,
  });
  pineMat.onBeforeCompile = leafMat.onBeforeCompile;
  pineMat.customProgramCacheKey = () => "isle-pine-v1";
  const pineMesh = new THREE.InstancedMesh(leafGeo, pineMat, Math.max(1, pineLeaves.length));
  pineMesh.count = pineLeaves.length;
  pineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pineMesh.frustumCulled = false;
  pineMesh.castShadow = false;
  pineMesh.receiveShadow = false;
  pineMesh.name = "pine-needles";
  group.add(pineMesh);

  /* cherry-blossom clusters on the hero tree (pink and white on one tree) */
  const cherryGeo = blossomCrossGeometry();
  const cherryMat = new THREE.MeshLambertMaterial({
    map: cherryBlossomTexture(),
    alphaTest: 0.38,
    side: THREE.DoubleSide,
  });
  cherryMat.onBeforeCompile = leafMat.onBeforeCompile;
  cherryMat.customProgramCacheKey = () => "isle-cherry-v1";
  const cherryMesh = new THREE.InstancedMesh(cherryGeo, cherryMat, Math.max(1, cherryBlooms.length));
  cherryMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cherryMesh.frustumCulled = false;
  cherryMesh.castShadow = false;
  cherryMesh.receiveShadow = false;
  cherryMesh.name = "hero-cherry-blossoms";
  group.add(cherryMesh);
  {
    const cc = new THREE.Color();
    for (let i = 0; i < cherryBlooms.length; i++) {
      cc.copy(CHERRY_COLS[cherryBlooms[i].colorIdx]);
      cherryMesh.setColorAt(i, cc);
    }
    if (cherryMesh.instanceColor) cherryMesh.instanceColor.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /*  Grass                                                              */
  /* ------------------------------------------------------------------ */

  interface BladeRec {
    x: number;
    y: number;
    z: number;
    q: THREE.Quaternion;
    size: number;
    colorIdx: number;
    retain: number;
    order: number;
  }
  const blades: BladeRec[] = [];
  const bladeTarget = Math.round(3900 * detail);
  let tries = 0;
  while (blades.length < bladeTarget && tries < 16000) {
    tries++;
    const x = rng.range(-RX, RX);
    const z = rng.range(-RZ, RZ);
    const y = ground(x, z);
    if (y < 0.26) continue;
    const r = Math.hypot(x / RX, z / RZ);
    if (r > 0.955) continue;
    if (!canPlant(x, z, 0.08)) continue;
    const dens = 0.55 + 0.45 * fbm2(x * 0.5 + 3.3, z * 0.5 + 7.7, 2);
    if (rng.next() > dens) continue;
    const tiltX = rng.range(-0.28, 0.28);
    const tiltZ = rng.range(-0.28, 0.28);
    const q = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rng.range(0, TAU));
    _q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), tiltX);
    q.multiply(_q2);
    _q2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), tiltZ);
    q.multiply(_q2);
    blades.push({
      x,
      y: y - 0.02,
      z,
      q,
      size: rng.range(0.42, 0.98),
      colorIdx: rng.int(0, 4),
      retain: rng.next(),
      order: rng.next() * 0.5,
    });
  }

  const bladeGeo = bladeGeometry(0.13, 0.62, 3);
  const grassMat = new THREE.MeshLambertMaterial({ map: bladeTexture(), alphaTest: 0.22, side: THREE.DoubleSide });
  installGrassSway(
    grassMat,
    { uTime, uWind, uWindX, uWindZ, uBrushPos, uBrushStr, uDaylight },
    { freq2: 2.9, phaseMul: 1.83, posYFreq: 2.6, gw2Second: true, coeff: 0.2, cacheKey: "isle-grass-v4" }
  );
  const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, Math.max(1, blades.length));
  grassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  grassMesh.frustumCulled = false;
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;
  group.add(grassMesh);

  /* ------------------------------------------------------------------ */
  /*  Wildflowers                                                        */
  /* ------------------------------------------------------------------ */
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
  const flowers: FlowerRec[] = [];
  const flowerCols = ["#f4a7be", "#fff0e8", "#ffdc7a", "#e7c8f1", "#f27d9c", "#ffe2c2"].map((h) => new THREE.Color(h));
  const flowerTarget = Math.round(560 * detail);
  tries = 0;
  while (flowers.length < flowerTarget && tries < 8000) {
    tries++;
    const x = rng.range(-RX * 0.9, RX * 0.9);
    const z = rng.range(-RZ * 0.9, RZ * 0.9);
    const r = Math.hypot(x / RX, z / RZ);
    if (r > 0.86) continue;
    const y = ground(x, z);
    if (y < 0.42) continue;
    if (!canPlant(x, z, 0.05)) continue;
    if (rng.next() > 0.62 + 0.4 * fbm2(x * 0.8 + 11.0, z * 0.8 - 3.0, 2)) continue;
    flowers.push({
      x,
      y: y + rng.range(0.08, 0.3),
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
  flowerMesh.castShadow = false;
  group.add(flowerMesh);
  const _fc = new THREE.Color();
  for (let i = 0; i < flowers.length; i++) {
    _fc.copy(flowerCols[flowers[i].colorIdx]);
    flowerMesh.setColorAt(i, _fc);
  }
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;

  /* ------------------------------------------------------------------ */
  /*  Seasonal painting                                                  */
  /* ------------------------------------------------------------------ */
  const _m4 = new THREE.Matrix4();
  const _sc = new THREE.Vector3();
  const _col = new THREE.Color();
  const _pos = new THREE.Vector3();
  const blendPalette = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  const blendGrass = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  const blendPine = [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()];
  let lastW = [0, 1, 0, 0];
  let lastGrowth = 1;
  let lastFrost = -1;
  let lastDaylight = 1;
  const _qTmp = new THREE.Quaternion();

  function paint(seasonW: number[], growth: number, winter: number, daylight = 1) {
    let density = 0;
    let sizeF = 0;
    let grassDensity = 0;
    let grassSize = 0;
    let flowerAmt = 0;
    for (let k = 0; k < 5; k++) {
      blendPalette[k].setRGB(0, 0, 0);
      blendGrass[k].setRGB(0, 0, 0);
      blendPine[k].setRGB(0, 0, 0);
    }
    for (let s = 0; s < 4; s++) {
      const w = seasonW[s];
      density += LEAF_DENSITY[s] * w;
      sizeF += LEAF_SIZE_FACTOR[s] * w;
      grassDensity += (s === 3 ? 0.72 : 1.0) * w;
      grassSize += (s === 3 ? 0.86 : 1.0) * w;
    }
    for (let s = 0; s < 4; s++) {
      const w = seasonW[s];
      for (let k = 0; k < 5; k++) {
        blendPalette[k].r += LEAF_PALETTES[s][k].r * w;
        blendPalette[k].g += LEAF_PALETTES[s][k].g * w;
        blendPalette[k].b += LEAF_PALETTES[s][k].b * w;
        blendGrass[k].r += GRASS_PALETTES[s][k].r * w;
        blendGrass[k].g += GRASS_PALETTES[s][k].g * w;
        blendGrass[k].b += GRASS_PALETTES[s][k].b * w;
        blendPine[k].r += PINE_PALETTES[s][k].r * w;
        blendPine[k].g += PINE_PALETTES[s][k].g * w;
        blendPine[k].b += PINE_PALETTES[s][k].b * w;
      }
    }
    // Wildflowers and cherry blossoms fold at night; each has its own season.
    const nightOpen = 0.18 + 0.82 * smoothstep(0.03, 0.4, daylight);
    flowerAmt = flowerAmount(seasonW, growth, FLOWER_PHENOLOGY.wildflower, undefined, undefined, nightOpen);
    // White & pink cherry blossoms peak in spring, soften through summer and
    // fold to buds at night.
    const cherryAmt = flowerAmount(
      seasonW,
      growth,
      FLOWER_PHENOLOGY.cherry,
      0.25,
      0.9,
      0.22 + 0.78 * smoothstep(0.03, 0.4, daylight)
    );

    /* leaves */
    for (let i = 0; i < leaves.length; i++) {
      const l = leaves[i];
      const fade = smoothstep(l.retain - 0.06, l.retain + 0.002, density);
      const gf = growthCurve(growth, l.order);
      let sc = l.size * sizeF * fade * gf;
      _pos.set(l.x, l.y, l.z);
      if (sc < 0.0015) sc = 0;
      _sc.set(sc, sc, sc);
      _m4.compose(_pos, l.q, _sc);
      leafMesh.setMatrixAt(i, _m4);
      _col.copy(blendPalette[l.colorIdx]);
      _col.multiplyScalar(1.1 + 0.34 * (l.frost - 0.2));
      if (winter > 0.01) _col.lerp(SNOW_LEAF, winter * smoothstep(0.48, 0.95, l.frost) * 0.62);
      leafMesh.setColorAt(i, _col);
    }
    leafMesh.instanceMatrix.needsUpdate = true;
    if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;

    /* pine needles */
    for (let i = 0; i < pineLeaves.length; i++) {
      const l = pineLeaves[i];
      const fade = smoothstep(l.retain - 0.06, l.retain + 0.002, density);
      const gf = growthCurve(growth, l.order);
      let sc = l.size * sizeF * fade * gf;
      _pos.set(l.x, l.y, l.z);
      if (sc < 0.0015) sc = 0;
      _sc.set(sc, sc, sc);
      _m4.compose(_pos, l.q, _sc);
      pineMesh.setMatrixAt(i, _m4);
      _col.copy(blendPine[l.colorIdx]);
      _col.multiplyScalar(1.06 + 0.2 * (l.frost - 0.2));
      if (winter > 0.01) _col.lerp(SNOW_LEAF, winter * smoothstep(0.5, 0.98, l.frost) * 0.55);
      pineMesh.setColorAt(i, _col);
    }
    pineMesh.instanceMatrix.needsUpdate = true;
    if (pineMesh.instanceColor) pineMesh.instanceColor.needsUpdate = true;

    /* hero-tree cherry blossoms */
    for (let i = 0; i < cherryBlooms.length; i++) {
      const b = cherryBlooms[i];
      const fade = smoothstep(b.retain - 0.12, b.retain + 0.01, cherryAmt);
      const gf = growthCurve(growth, b.order);
      let sc = b.size * fade * gf;
      if (sc < 0.0015) sc = 0;
      _pos.set(b.x, b.y, b.z);
      _sc.set(sc, sc, sc);
      _m4.compose(_pos, b.q, _sc);
      cherryMesh.setMatrixAt(i, _m4);
    }
    cherryMesh.instanceMatrix.needsUpdate = true;

    /* grass */
    for (let i = 0; i < blades.length; i++) {
      const b = blades[i];
      const fade = smoothstep(b.retain - 0.08, b.retain + 0.002, grassDensity);
      const gf = growthCurve(growth, b.order);
      let sc = b.size * grassSize * fade * gf;
      if (sc < 0.0015) sc = 0;
      _pos.set(b.x, b.y, b.z);
      _sc.set(sc * 0.95, sc, sc * 0.95);
      _m4.compose(_pos, b.q, _sc);
      grassMesh.setMatrixAt(i, _m4);
      _col.copy(blendGrass[b.colorIdx]);
      _col.multiplyScalar(1.24 + 0.32 * (b.retain - 0.3));
      if (winter > 0.01) _col.lerp(SNOW_LEAF, winter * smoothstep(0.55, 0.95, b.retain) * 0.5);
      grassMesh.setColorAt(i, _col);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;

    /* flowers */
    for (let i = 0; i < flowers.length; i++) {
      const f = flowers[i];
      const fade = smoothstep(f.retain - 0.08, f.retain + 0.004, flowerAmt);
      const gf = growthCurve(growth, f.order);
      let sc = f.s * fade * gf;
      if (sc < 0.001) sc = 0;
      _pos.set(f.x, f.y, f.z);
      _qTmp.setFromAxisAngle(Y_AXIS, f.rot);
      _sc.set(sc, sc * 0.8, sc);
      _m4.compose(_pos, _qTmp, _sc);
      flowerMesh.setMatrixAt(i, _m4);
    }
    flowerMesh.instanceMatrix.needsUpdate = true;
  }

  paint(lastW, 1, 0, 1);

  /* ------------------------------------------------------------------ */
  /*  Update                                                             */
  /* ------------------------------------------------------------------ */
  let brushPrevT = 0;
  function setBrush(x: number, z: number, strength: number) {
    uBrushPos.value.set(x, 0, z);
    uBrushStr.value = clamp(strength, 0, 1);
  }

  function update(time: number, seasonW: number[], wind: number, growth: number, daylight = 1) {
    uTime.value = time;
    uWind.value = wind;
    uDaylight.value = clamp(daylight, 0, 1);
    const wd = windDirection(time);
    uWindX.value = wd.x;
    uWindZ.value = wd.z;
    uBrushStr.value *= Math.exp(-clamp(time - brushPrevT, 0, 0.1) * 3);
    brushPrevT = time;
    const winter = seasonW[3];
    let d = 0;
    for (let s = 0; s < 4; s++) d += Math.abs(seasonW[s] - lastW[s]);
    const changed =
      d > 0.002 ||
      Math.abs(growth - lastGrowth) > 0.0015 ||
      Math.abs(winter - lastFrost) > 0.003 ||
      Math.abs(daylight - lastDaylight) > 0.03;
    if (changed) {
      lastW = seasonW.slice();
      lastGrowth = growth;
      lastFrost = winter;
      lastDaylight = daylight;
      paint(seasonW, growth, winter, daylight);
    }
  }

  return { group, sources, setBrush, update };
}
