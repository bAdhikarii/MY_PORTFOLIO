import {
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  mx_worley_noise_vec3,
  normalize,
  normalWorld,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
} from 'three/tsl';
import type * as THREE from 'three/webgpu';
import type { UnderwaterCausticsOptions } from './types';

function evalCausticPatternAt(
  pX: THREE.Node<'float'>,
  pZ: THREE.Node<'float'>,
  t: THREE.Node<'float'>,
  scale: number,
  sharpness: number,
): THREE.Node<'float'> {
  const warpX = sin(pZ.mul(scale * 1.35).add(t.mul(1.05)))
    .mul(0.085)
    .add(cos(pX.mul(scale * 0.92).sub(t.mul(0.82))).mul(0.055));
  const warpZ = cos(pX.mul(scale * 1.28).sub(t.mul(0.98)))
    .mul(0.085)
    .add(sin(pZ.mul(scale * 0.95).add(t.mul(0.88))).mul(0.055));
  const wx = pX.add(warpX);
  const wz = pZ.add(warpZ);

  // Voronoi edge distance (F2 - F1) yields crisp optical filaments instead of blobby cells
  const coordA = vec3(
    wx
      .mul(scale)
      .add(wz.mul(scale * 0.32))
      .add(t.mul(0.24)),
    wz
      .mul(scale)
      .sub(wx.mul(scale * 0.32))
      .sub(t.mul(0.18)),
    t.mul(0.46),
  );
  const coordB = vec3(
    wx
      .mul(scale * 1.58)
      .sub(wz.mul(scale * 0.46))
      .sub(t.mul(0.2)),
    wz
      .mul(scale * 1.58)
      .add(wx.mul(scale * 0.46))
      .add(t.mul(0.24)),
    t.mul(-0.42).add(4.3),
  );

  const fA = mx_worley_noise_vec3(coordA, 0.94, 0);
  const fB = mx_worley_noise_vec3(coordB, 0.94, 0);
  const edgeA = max(fA.y.sub(fA.x), float(0));
  const edgeB = max(fB.y.sub(fB.x), float(0));

  const tightK = sharpness * 3.8;
  const softK = sharpness * 1.45;
  const filA = exp(edgeA.mul(-tightK))
    .mul(0.82)
    .add(exp(edgeA.mul(-softK)).mul(0.18));
  const filB = exp(edgeB.mul(-tightK * 1.08))
    .mul(0.72)
    .add(exp(edgeB.mul(-softK * 1.05)).mul(0.14));
  const crossNode = filA.mul(filB).mul(1.65);

  return clamp(filA.mul(0.68).add(filB.mul(0.54)).add(crossNode), float(0), float(1.45));
}

function evalCausticNormalMask(options: UnderwaterCausticsOptions): THREE.Node<'float'> {
  if (options.normalNode === null) return float(1.0);
  const floorVal = options.verticalFloor ?? 0.1;
  if (floorVal >= 0.999) return float(1.0);
  const nw = normalize(options.normalNode ?? normalWorld);
  const ld = options.lightDir ?? [-0.36, 0.88, 0.3];
  const lDir = normalize(vec3(ld[0], ld[1], ld[2]));
  const incidence = smoothstep(float(0.06), float(0.68), dot(nw, lDir));
  return mix(float(floorVal), float(1.0), incidence);
}

/**
 * Dual-layer animated Voronoi F2-F1 optical underwater caustics intensity node (`0..1.45`),
 * attenuated by surface-normal incidence so vertical underwater faces do not streak.
 */
export function createUnderwaterCausticsNode(
  timeNode: THREE.Node<'float'>,
  worldPosNode: THREE.Node<'vec3'>,
  waterY: number | THREE.Node<'float'>,
  options: UnderwaterCausticsOptions = {},
): THREE.Node<'float'> {
  const scale = options.scale ?? 1.65;
  const speed = options.speed ?? 0.55;
  const surfaceFade = Math.max(0.005, options.surfaceFade ?? 0.05);
  const maxDepth = Math.max(0.2, options.maxDepth ?? 3.4);
  const sharpness = options.sharpness ?? 5.0;

  const waterYNode = typeof waterY === 'number' ? float(waterY) : waterY;
  const depth = waterYNode.sub(worldPosNode.y);
  const submergedMask = smoothstep(float(0.0), float(surfaceFade), depth);
  const depthAtten = exp(max(depth, float(0)).negate().div(float(maxDepth)));
  const normalMask = evalCausticNormalMask(options);

  const refractShift = max(depth, float(0)).mul(0.22);
  const pX = worldPosNode.x.add(refractShift);
  const pZ = worldPosNode.z.sub(refractShift.mul(0.72));
  const t = timeNode.mul(speed);

  const rawCaustics = evalCausticPatternAt(pX, pZ, t, scale, sharpness);
  return rawCaustics.mul(submergedMask).mul(depthAtten).mul(normalMask);
}

/** Chromatic RGB-dispersed underwater Voronoi F2-F1 caustic filigree node (`vec3`). */
export function createChromaticCausticsNode(
  timeNode: THREE.Node<'float'>,
  worldPosNode: THREE.Node<'vec3'>,
  waterY: number | THREE.Node<'float'>,
  options: UnderwaterCausticsOptions = {},
): THREE.Node<'vec3'> {
  const scale = options.scale ?? 1.75;
  const speed = options.speed ?? 0.58;
  const surfaceFade = Math.max(0.005, options.surfaceFade ?? 0.05);
  const maxDepth = Math.max(0.2, options.maxDepth ?? 3.8);
  const sharpness = options.sharpness ?? 5.2;
  const dispersion = options.dispersion ?? 0.012;

  const waterYNode = typeof waterY === 'number' ? float(waterY) : waterY;
  const depth = waterYNode.sub(worldPosNode.y);
  const submergedMask = smoothstep(float(0.0), float(surfaceFade), depth);
  const depthAtten = exp(max(depth, float(0)).negate().div(float(maxDepth)));
  const normalMask = evalCausticNormalMask(options);

  const dPos = max(depth, float(0));
  const refractShift = dPos.mul(0.24);
  const pX = worldPosNode.x.add(refractShift);
  const pZ = worldPosNode.z.sub(refractShift.mul(0.74));
  const t = timeNode.mul(speed);
  const disp = float(dispersion).mul(clamp(dPos.mul(0.55).add(0.35), float(0.35), float(1.3)));

  const cR = evalCausticPatternAt(pX.add(disp), pZ.sub(disp.mul(0.6)), t, scale, sharpness);
  const cG = evalCausticPatternAt(pX, pZ, t, scale, sharpness);
  const cB = evalCausticPatternAt(pX.sub(disp), pZ.add(disp.mul(0.7)), t, scale, sharpness);

  return vec3(cR, cG, cB).mul(submergedMask).mul(depthAtten).mul(normalMask);
}

// Branchless 3×3 2D Voronoi (9 cells vs 27 in 3D Worley)
function evalVoronoi2DEdge(p: THREE.Node<'vec2'>, phase: THREE.Node<'float'>): THREE.Node<'float'> {
  const cell = floor(p);
  const local = fract(p);

  let d1: THREE.Node<'float'> = float(8.0);
  let d2: THREE.Node<'float'> = float(8.0);

  for (let oy = -1; oy <= 1; oy += 1) {
    for (let ox = -1; ox <= 1; ox += 1) {
      const nb = cell.add(vec2(ox, oy));
      const h1 = fract(sin(dot(nb, vec2(127.1, 311.7))).mul(43758.5453));
      const h2 = fract(sin(dot(nb, vec2(269.5, 183.3))).mul(43758.5453));
      const pt = vec2(
        float(0.5).add(sin(phase.add(h1.mul(6.28318))).mul(0.41)),
        float(0.5).add(cos(phase.mul(0.92).add(h2.mul(6.28318))).mul(0.41)),
      );
      const diff = vec2(ox, oy).add(pt).sub(local);
      const dSq = dot(diff, diff);
      const nextD1 = min(d1, dSq);
      const nextD2 = min(d2, max(d1, dSq));
      d1 = nextD1;
      d2 = nextD2;
    }
  }

  return max(sqrt(d2).sub(sqrt(d1)), float(0.0));
}

/** Fast 2D cellular Voronoi (`F2 - F1`) dual-layer underwater caustic filigree node (`vec3`). */
export function createFastVoronoi2DCausticsNode(
  timeNode: THREE.Node<'float'>,
  worldPosNode: THREE.Node<'vec3'>,
  waterY: number | THREE.Node<'float'>,
  options: UnderwaterCausticsOptions = {},
): THREE.Node<'vec3'> {
  const scale = options.scale ?? 1.95;
  const speed = options.speed ?? 0.68;
  const surfaceFade = Math.max(0.005, options.surfaceFade ?? 0.05);
  const maxDepth = Math.max(0.2, options.maxDepth ?? 3.4);
  const sharpness = options.sharpness ?? 5.4;

  const waterYNode = typeof waterY === 'number' ? float(waterY) : waterY;
  const depth = waterYNode.sub(worldPosNode.y);
  const submergedMask = smoothstep(float(0.0), float(surfaceFade), depth);
  const dPos = max(depth, float(0.0));
  const depthAtten = exp(dPos.negate().div(float(maxDepth)));
  const normalMask = evalCausticNormalMask(options);

  const refractShift = dPos.mul(0.22);
  const pX = worldPosNode.x.add(refractShift);
  const pZ = worldPosNode.z.sub(refractShift.mul(0.72));
  const t = timeNode.mul(speed);

  const wx = pX.add(
    sin(pZ.mul(scale * 1.25).add(t.mul(1.05)))
      .mul(0.08)
      .add(cos(pX.mul(scale * 0.88).sub(t.mul(0.84))).mul(0.05)),
  );
  const wz = pZ.add(
    cos(pX.mul(scale * 1.18).sub(t.mul(0.96)))
      .mul(0.08)
      .add(sin(pZ.mul(scale * 0.92).add(t.mul(0.82))).mul(0.05)),
  );

  const pA = vec2(
    wx
      .mul(scale)
      .add(wz.mul(scale * 0.34))
      .add(t.mul(0.22)),
    wz
      .mul(scale)
      .sub(wx.mul(scale * 0.34))
      .sub(t.mul(0.18)),
  );
  const pB = vec2(
    wx
      .mul(scale * 1.54)
      .sub(wz.mul(scale * 0.44))
      .sub(t.mul(0.2)),
    wz
      .mul(scale * 1.54)
      .add(wx.mul(scale * 0.44))
      .add(t.mul(0.24)),
  );

  const edgeA = evalVoronoi2DEdge(pA, t.mul(1.15));
  const edgeB = evalVoronoi2DEdge(pB, t.mul(-1.05).add(2.7));

  const tightK = sharpness * 3.9;
  const softK = sharpness * 1.4;
  const filA = exp(edgeA.mul(-tightK))
    .mul(0.85)
    .add(exp(edgeA.mul(-softK)).mul(0.15));
  const filB = exp(edgeB.mul(-tightK * 1.08))
    .mul(0.74)
    .add(exp(edgeB.mul(-softK * 1.05)).mul(0.14));
  const crossCusp = filA.mul(filB).mul(1.85);

  const raw = clamp(filA.mul(0.68).add(filB.mul(0.56)).add(crossCusp), float(0.0), float(1.55));
  const prismR = clamp(raw.add(filA.sub(filB).mul(0.14)).mul(0.95), float(0.0), float(1.6));
  const prismG = raw.mul(1.03);
  const prismB = clamp(raw.add(filB.sub(filA).mul(0.16)).mul(1.08), float(0.0), float(1.65));

  return vec3(prismR, prismG, prismB).mul(submergedMask).mul(depthAtten).mul(normalMask);
}
