import * as THREE from 'three/webgpu';

export const WATER_Y = 0.0;
export const SLAB_HALF_X = 6.3;
export const SLAB_HALF_Z = 6.1;
export const SLAB_CENTER_Z = 1.7;
export const SLAB_CORNER_R = 0.06;
export const SLAB_BOTTOM_Y = -2.55;

export function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, 0, iz);
  const b = hash3(ix + 1, 0, iz);
  const c = hash3(ix, 0, iz + 1);
  const d = hash3(ix + 1, 0, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.49;
  }
  return sum / norm;
}

export function noise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

export function fbm3D(x: number, y: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3D(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.03;
    amp *= 0.49;
  }
  return sum / norm;
}

export function ridged3D(x: number, y: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise3D(x * freq, y * freq, z * freq) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum / norm;
}

export function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Signed distance to the rounded-rectangle vignette slab boundary (< 0 is inside). */
export function slabSignedDistance(x: number, z: number): number {
  const cz = z - SLAB_CENTER_Z;
  const qx = Math.abs(x) - (SLAB_HALF_X - SLAB_CORNER_R);
  const qz = Math.abs(cz) - (SLAB_HALF_Z - SLAB_CORNER_R);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  const inDist = Math.min(Math.max(qx, qz), 0);
  return outDist + inDist - SLAB_CORNER_R;
}

/** Diagonal cove shoreline Z(x): z < shoreZ(x) is elevated riverbank, z > shoreZ(x) is cove water. */
export function coveShorelineZ(x: number): number {
  const leftPromontory = 2.05 * smoothstepJS(0.4, -3.6, x);
  const rightCove = -1.25 * smoothstepJS(-1.5, 4.2, x);
  const bend = Math.sin(x * 0.58 + 0.4) * 0.34 + Math.cos(x * 1.15) * 0.14;
  return leftPromontory + rightCove + bend;
}

export const FOOTSTEP_POINTS: readonly { x: number; z: number; yaw: number }[] = [
  { x: -3.55, z: -1.15, yaw: 0.48 },
  { x: -3.32, z: -0.92, yaw: 0.52 },
  { x: -3.14, z: -0.78, yaw: 0.46 },
  { x: -2.92, z: -0.58, yaw: 0.42 },
  { x: -2.72, z: -0.45, yaw: 0.38 },
  { x: -2.48, z: -0.26, yaw: 0.35 },
  { x: -2.3, z: -0.14, yaw: 0.32 },
  { x: -2.06, z: 0.02, yaw: 0.34 },
  { x: -1.86, z: 0.12, yaw: 0.32 },
  { x: -1.62, z: -0.55, yaw: -0.18 },
  { x: -1.25, z: -0.72, yaw: -0.22 },
  { x: -0.84, z: -0.86, yaw: -0.25 },
  { x: -0.42, z: -1.04, yaw: -0.2 },
  { x: 0.04, z: -1.16, yaw: -0.18 },
  { x: 0.5, z: -1.28, yaw: -0.14 },
  { x: 0.98, z: -1.42, yaw: -0.12 },
];

export function sampleFootstepDepth(x: number, z: number): number {
  let maxDepth = 0;
  for (const fp of FOOTSTEP_POINTS) {
    const dx = x - fp.x;
    const dz = z - fp.z;
    const cosY = Math.cos(-fp.yaw);
    const sinY = Math.sin(-fp.yaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    const d = Math.hypot(lx / 0.14, lz / 0.078);
    if (d < 1.35) {
      const k = 1 - smoothstepJS(0.45, 1.35, d);
      if (k > maxDepth) maxDepth = k;
    }
  }
  return maxDepth;
}

/** Single source-of-truth terrain height function for the entire snowy cove diorama slab. */
export function sampleTerrainHeight(x: number, z: number): number {
  const shoreZ = coveShorelineZ(x);
  const distInland = shoreZ - z;

  const deepBasin = smoothstepJS(-0.18, -2.65, distInland) * 1.68;
  const bankBlend = smoothstepJS(-0.78, 0.68, distInland);
  const baseElevation = -0.4 - deepBasin + bankBlend * (0.72 + deepBasin);

  const rearRidge = smoothstepJS(0.7, 4.1, distInland) * 0.96;
  const leftKnoll = smoothstepJS(2.4, 5.8, -x) * smoothstepJS(-1.5, 2.5, distInland) * 0.42;

  const drift = (fbm2D(x * 0.42 + 3.1, z * 0.42 - 1.7, 4) - 0.5) * 0.24 * bankBlend;
  const microDrift = (fbm2D(x * 1.45 - 2.3, z * 1.45 + 4.1, 3) - 0.5) * 0.055 * bankBlend;
  const bedRelief = (fbm2D(x * 0.72 - 1.4, z * 0.72 + 2.6, 3) - 0.5) * 0.28 * (1 - bankBlend);

  const shelterFlat = 1 - smoothstepJS(0.4, 1.5, Math.hypot(x + 3.85, z + 1.85)) * 0.45;
  const landingFlat = 1 - smoothstepJS(0.4, 1.3, Math.hypot(x + 1.9, z - 0.05)) * 0.35;

  const h =
    baseElevation +
    (rearRidge + leftKnoll + drift) * shelterFlat * landingFlat +
    microDrift +
    bedRelief;

  const footDip = sampleFootstepDepth(x, z) * 0.052 * smoothstepJS(0.08, 0.24, h);
  return h - footDip;
}

/** Samples perimeter points along the rounded-rectangle slab contour. */
export function sampleSlabPerimeter(segments = 180, inset = 0): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const dx = Math.cos(theta);
    const dz = Math.sin(theta);

    let lo = 1.0;
    let hi = 11.5;
    for (let iter = 0; iter < 18; iter++) {
      const mid = (lo + hi) * 0.5;
      if (slabSignedDistance(dx * mid, SLAB_CENTER_Z + dz * mid) < -inset) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const r = (lo + hi) * 0.5;
    pts.push([dx * r, SLAB_CENTER_Z + dz * r]);
  }
  return pts;
}

/** Builds a tapered organic branch/tube along a 3D Catmull-Rom spline. */
export function createTaperedBranchGeometry(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  tubularSegs: number,
  radialSegs: number,
  knurlAmp = 0.06,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegs, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const center = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    if (!N || !B) continue;

    const rootFlare = t < 0.15 ? 1 + ((0.15 - t) / 0.15) ** 2 * 0.45 : 1;
    const baseR = (rStart + (rEnd - rStart) * t ** 0.85) * rootFlare;

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const knurl =
        1 +
        Math.sin(theta * 3 + t * 12) * knurlAmp +
        Math.cos(theta * 5 - t * 20) * (knurlAmp * 0.5);
      const r = baseR * knurl;

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      positions.push(
        center.x + r * (cosT * N.x + sinT * B.x),
        center.y + r * (cosT * N.y + sinT * B.y),
        center.z + r * (cosT * N.z + sinT * B.z),
      );
      uvs.push(v, t * 3.5);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}
