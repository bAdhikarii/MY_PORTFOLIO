import * as THREE from "three";
import { Rng, TAU } from "./utils";

/**
 * The scene's shared lotus blossom: a star of pointed petals in three
 * nested rings around a gold stamen cluster (plus closed buds), built
 * as instances so every lily colony on the lake uses the same detailed
 * flower without extra draw calls.
 */

export interface LotusInst {
  fi: number;
  /** absolute base height of the flower centre */
  yb: number;
  /** offset from the flower centre, scaled by the growth gate */
  ox: number;
  oy: number;
  oz: number;
  q: THREE.Quaternion;
  sx: number;
  sy: number;
  sz: number;
  col: THREE.Color;
}

export interface LotusSpec {
  x: number;
  z: number;
  s: number;
  ph: number;
  white: boolean;
  bud: boolean;
  /** absolute base y (defaults to just above the pad) */
  y?: number;
}

let _geo: THREE.CylinderGeometry | null = null;
/** One pointed petal: base at origin, tip +Y. */
export function lotusPetalGeo(): THREE.CylinderGeometry {
  if (!_geo) {
    _geo = new THREE.CylinderGeometry(0.014, 0.085, 1, 5, 1, false);
    _geo.translate(0, 0.5, 0);
  }
  return _geo;
}

let _mat: THREE.MeshStandardMaterial | null = null;
export function lotusBloomMat(): THREE.MeshStandardMaterial {
  if (!_mat) {
    _mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.56,
      emissive: "#ffffff",
      emissiveIntensity: 0.05,
      side: THREE.DoubleSide,
    });
  }
  return _mat;
}

const PINK = new THREE.Color("#f4a9c2");
const WHITE = new THREE.Color("#faf8f0");
const GOLD = new THREE.Color("#f0c33c");
const BUD_PINK = new THREE.Color("#e78aa8");
const BUD_PALE = new THREE.Color("#eef0e2");
const FROST = new THREE.Color("#e8edf2");

const _A = new THREE.Vector3();

function pushPetal(
  out: LotusInst[],
  fi: number,
  yb: number,
  phi: number,
  lift: number,
  len: number,
  w: number,
  t: number,
  col: THREE.Color,
  radial = 0,
  yOff = 0
) {
  _A.set(Math.sin(phi), 0, -Math.cos(phi));
  out.push({
    fi,
    yb,
    ox: Math.cos(phi) * radial,
    oy: yOff,
    oz: Math.sin(phi) * radial,
    q: new THREE.Quaternion().setFromAxisAngle(_A, Math.PI / 2 - lift),
    sx: w,
    sy: len,
    sz: t,
    col,
  });
}

/** Append every instance of one blossom (open star or closed bud) to `out`. */
export function buildLotus(out: LotusInst[], fi: number, spec: LotusSpec, rng: Rng) {
  const yb = spec.y ?? 0.075;
  const base = spec.white ? WHITE : PINK;
  const tone = base
    .clone()
    .multiplyScalar(spec.white ? rng.range(0.97, 1.0) : rng.range(0.9, 1.07));

  if (spec.bud) {
    pushPetal(out, fi, yb, spec.ph, 0.06, 0.2, 0.9, 0.9, spec.white ? BUD_PALE : BUD_PINK, 0, 0.01);
    pushPetal(out, fi, yb, spec.ph + 2.2, 0.3, 0.15, 0.5, 0.5, tone, 0.01, 0);
    pushPetal(out, fi, yb, spec.ph + 4.3, 0.3, 0.15, 0.5, 0.5, tone, 0.01, 0);
    return;
  }
  // outer ring — nine pointed petals, nearly flat
  for (let j = 0; j < 9; j++) {
    const phi = spec.ph + (j / 9) * TAU + rng.range(-0.06, 0.06);
    pushPetal(out, fi, yb, phi, 0.3 + rng.range(-0.04, 0.04), 0.27, 0.66, 0.24, tone, 0.012, 0.005);
  }
  // middle ring — seven, lifted
  const mid = tone.clone().lerp(WHITE, 0.14);
  for (let j = 0; j < 7; j++) {
    const phi = spec.ph + (j / 7) * TAU + 0.36 + rng.range(-0.05, 0.05);
    pushPetal(out, fi, yb, phi, 0.78 + rng.range(-0.05, 0.05), 0.2, 0.52, 0.2, mid, 0.01, 0.015);
  }
  // inner ring — five, steep
  const inner = tone.clone().lerp(WHITE, 0.3);
  for (let j = 0; j < 5; j++) {
    const phi = spec.ph + (j / 5) * TAU + 0.9 + rng.range(-0.05, 0.05);
    pushPetal(out, fi, yb, phi, 1.16, 0.13, 0.42, 0.18, inner, 0.008, 0.03);
  }
  // gold stamen cluster
  for (let j = 0; j < 7; j++) {
    const phi = spec.ph + (j / 7) * TAU + 0.2;
    pushPetal(out, fi, yb, phi, 1.46, 0.07, 0.3, 0.3, GOLD, 0.02, 0.035);
  }
}

/** Build the shared instanced mesh for a finished instance list. */
export function makeLotusMesh(insts: LotusInst[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(lotusPetalGeo(), lotusBloomMat(), Math.max(1, insts.length));
  mesh.count = insts.length;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  for (let k = 0; k < insts.length; k++) mesh.setColorAt(k, insts[k].col);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

export interface LotusPose {
  /** Flower centre in the field's parent space (before petal offsets). */
  x: number;
  y: number;
  z: number;
  /** Parent tilt (e.g. the lily pad it rides); identity for a still flower. */
  q: THREE.Quaternion;
}

const _lp = new THREE.Vector3();
const _lq = new THREE.Quaternion();
const _ls = new THREE.Vector3();
const _lm = new THREE.Matrix4();

/**
 * Compose every petal matrix for a lotus field from per-flower poses and
 * growth gates. `close` (0..1) folds the star inward into a closed bud at
 * night. Petals ride the parent pad's heave and tilt so they never detach.
 */
export function paintLotusMesh(
  mesh: THREE.InstancedMesh,
  insts: LotusInst[],
  poses: LotusPose[],
  gates: Float32Array,
  close: number
) {
  const spread = 1 - close * 0.7;
  const lift = 1 + close * 0.3;
  const widen = 1 - close * 0.4;
  const tall = 1 + close * 0.15;
  for (let k = 0; k < insts.length; k++) {
    const it = insts[k];
    const f = gates[it.fi];
    const pose = poses[it.fi];
    _lp.set(it.ox * f * spread, it.oy * f * lift, it.oz * f * spread).applyQuaternion(pose.q);
    _lp.x += pose.x;
    _lp.y += pose.y;
    _lp.z += pose.z;
    _lq.copy(pose.q).multiply(it.q);
    _ls.set(it.sx * f * widen, it.sy * f * tall, it.sz * f * widen);
    _lm.compose(_lp, _lq, _ls);
    mesh.setMatrixAt(k, _lm);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

const _fc = new THREE.Color();
/** Lerp every petal toward frost as winter settles (0 = untouched). */
export function recolorLotus(mesh: THREE.InstancedMesh, insts: LotusInst[], winter: number) {
  for (let k = 0; k < insts.length; k++) {
    _fc.copy(insts[k].col);
    if (winter > 0.01) _fc.lerp(FROST, winter * 0.4);
    mesh.setColorAt(k, _fc);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
