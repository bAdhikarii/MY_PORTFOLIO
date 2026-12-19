import * as THREE from 'three/webgpu';
import {
  fbm2D,
  fbm3D,
  ridged3D,
  SLAB_BOTTOM_Y,
  SLAB_CENTER_Z,
  SLAB_HALF_X,
  SLAB_HALF_Z,
  sampleFootstepDepth,
  sampleSlabPerimeter,
  sampleTerrainHeight,
  slabSignedDistance,
  smoothstepJS,
  WATER_Y,
} from './slab-math';

/**
 * Sculpted snowy riverbank + recessed footprints + submerged riverbed mesh clipped to the
 * vignette slab boundary, with per-vertex `aFootstep` attribute.
 */
export function createSculptedSlabTerrainGeometry(): THREE.BufferGeometry {
  const segX = 128;
  const segZ = 116;
  const spanX = SLAB_HALF_X * 2 + 0.4;
  const spanZ = SLAB_HALF_Z * 2 + 0.4;

  const positions: number[] = [];
  const uvs: number[] = [];
  const footsteps: number[] = [];
  const vertGrid = new Int32Array((segX + 1) * (segZ + 1)).fill(-1);

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const zRaw = SLAB_CENTER_Z + (vz - 0.5) * spanZ;
    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const xRaw = (vx - 0.5) * spanX;
      const sd = slabSignedDistance(xRaw, zRaw);
      if (sd > 0.14) continue;

      let x = xRaw;
      let z = zRaw;
      if (sd > -0.02) {
        const eps = 0.02;
        const gx = slabSignedDistance(x + eps, z) - slabSignedDistance(x - eps, z);
        const gz = slabSignedDistance(x, z + eps) - slabSignedDistance(x, z - eps);
        const gLen = Math.hypot(gx, gz) || 1;
        x -= (gx / gLen) * sd;
        z -= (gz / gLen) * sd;
      }

      const y = sampleTerrainHeight(x, z);
      const idx = positions.length / 3;
      vertGrid[iz * (segX + 1) + ix] = idx;
      positions.push(x, y, z);
      uvs.push(x * 0.35, z * 0.35);
      footsteps.push(sampleFootstepDepth(x, z));
    }
  }

  const indices: number[] = [];
  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = vertGrid[iz * stride + ix] ?? -1;
      const b = vertGrid[iz * stride + ix + 1] ?? -1;
      const c = vertGrid[(iz + 1) * stride + ix] ?? -1;
      const d = vertGrid[(iz + 1) * stride + ix + 1] ?? -1;
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aFootstep', new THREE.Float32BufferAttribute(footsteps, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Geological earth and fractured-bedrock cutaway block supporting the riverbank and riverbed,
 * with a solid closed rocky underside cap.
 */
export function createSlabCutawaySkirtGeometry(): THREE.BufferGeometry {
  const segs = 240;
  const vBands = 18;
  const ring = sampleSlabPerimeter(segs, -0.01);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const pt = ring[i % segs];
    if (!pt) continue;
    const [x, z] = pt;
    const topY = sampleTerrainHeight(x, z);
    const u = (i / segs) * 18.0;

    const rLen = Math.hypot(x, z - SLAB_CENTER_Z) || 1;
    const nx = x / rLen;
    const nz = (z - SLAB_CENTER_Z) / rLen;

    for (let j = 0; j <= vBands; j++) {
      const f = j / vBands;
      const y = topY + (SLAB_BOTTOM_Y - topY) * f;

      const smoothTaper = -0.18 * f * f + Math.sin(f * Math.PI) * 0.035;
      const strataLedge =
        (fbm3D(x * 0.95, y * 2.4, z * 0.95, 3) - 0.5) * 0.12 * Math.sin(f * Math.PI);
      const bedrockFracture =
        (ridged3D(x * 1.45, y * 1.85, z * 1.45, 3) - 0.45) * 0.13 * smoothstepJS(0.42, 0.92, f);
      const outOff = (smoothTaper + strataLedge + bedrockFracture) * smoothstepJS(0.0, 0.09, f);

      positions.push(x + nx * outOff, y, z + nz * outOff);
      uvs.push(u, 1.0 - f);
    }
  }

  const stride = vBands + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < vBands; j++) {
      const a0 = i * stride + j;
      const a1 = a0 + 1;
      const b0 = (i + 1) * stride + j;
      const b1 = b0 + 1;
      // Perimeter advances CW from +Y, so (a0 -> b0 -> a1) yields outward normals.
      indices.push(a0, b0, a1, b0, b1, a1);
    }
  }

  const capRings = 3;
  const ringStarts: number[] = [];
  for (let cr = 1; cr <= capRings; cr++) {
    const scale = 1 - cr / (capRings + 1);
    ringStarts.push(positions.length / 3);
    for (let i = 0; i < segs; i++) {
      const baseIdx = (i * stride + vBands) * 3;
      const bx = (positions[baseIdx] ?? 0) * scale;
      const bz =
        SLAB_CENTER_Z + ((positions[baseIdx + 2] ?? SLAB_CENTER_Z) - SLAB_CENTER_Z) * scale;
      const relief = (fbm2D(bx * 0.75 + 2.3, bz * 0.75 - 1.9, 3) - 0.5) * 0.14 * (1 - scale * 0.5);
      const dip = -(1 - scale) * 0.08;
      positions.push(bx, SLAB_BOTTOM_Y + dip + relief, bz);
      uvs.push(bx * 0.25, bz * 0.25);
    }
  }
  const centerIdx = positions.length / 3;
  positions.push(0, SLAB_BOTTOM_Y - 0.11, SLAB_CENTER_Z);
  uvs.push(0, 0);

  for (let i = 0; i < segs; i++) {
    const ni = (i + 1) % segs;
    const outerA = i * stride + vBands;
    const outerB = ni * stride + vBands;
    const r0 = ringStarts[0] ?? 0;
    indices.push(outerA, outerB, r0 + i, outerB, r0 + ni, r0 + i);
  }
  for (let cr = 0; cr < capRings - 1; cr++) {
    const ra = ringStarts[cr] ?? 0;
    const rb = ringStarts[cr + 1] ?? 0;
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      indices.push(ra + i, ra + ni, rb + i, ra + ni, rb + ni, rb + i);
    }
  }
  const innerRing = ringStarts[capRings - 1] ?? 0;
  for (let i = 0; i < segs; i++) {
    const ni = (i + 1) % segs;
    indices.push(centerIdx, innerRing + i, innerRing + ni);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function createWaterEdgeCrossSectionGeometry(): THREE.BufferGeometry {
  const segs = 240;
  const ring = sampleSlabPerimeter(segs, 0.008);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < segs; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % segs];
    if (!p0 || !p1) continue;
    const y0 = sampleTerrainHeight(p0[0], p0[1]);
    const y1 = sampleTerrainHeight(p1[0], p1[1]);
    if (y0 >= WATER_Y - 0.004 && y1 >= WATER_Y - 0.004) continue;

    const top0 = WATER_Y;
    const top1 = WATER_Y;
    const bot0 = Math.min(WATER_Y - 0.008, y0 - 0.025);
    const bot1 = Math.min(WATER_Y - 0.008, y1 - 0.025);

    const base = positions.length / 3;
    const u0 = (i / segs) * 14.0;
    const u1 = ((i + 1) / segs) * 14.0;
    positions.push(p0[0], top0, p0[1], p0[0], bot0, p0[1], p1[0], top1, p1[1], p1[0], bot1, p1[1]);
    uvs.push(u0, 1, u0, 0, u1, 1, u1, 0);
    indices.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Extracts contiguous `[x, z]` water-edge perimeter polylines where `sampleTerrainHeight < WATER_Y`
 * for `createAquariumSideWalls()`. Starts at the dry rear shore (`theta = 270°`) so the front/right
 * water-cutaway boundary forms a single uninterrupted ribbon.
 */
export function getWaterPerimeterPaths(segments = 180): [number, number][][] {
  const ring = sampleSlabPerimeter(segments, 0.008);
  const startIdx = Math.floor(segments * 0.75);
  const paths: [number, number][][] = [];
  let current: [number, number][] = [];

  for (let k = 0; k <= segments; k++) {
    const pt = ring[(startIdx + k) % segments];
    if (!pt) continue;
    const h = sampleTerrainHeight(pt[0], pt[1]);
    if (h < WATER_Y - 0.004) {
      current.push([pt[0], pt[1]]);
    } else if (current.length > 0) {
      if (current.length >= 2) paths.push(current);
      current = [];
    }
  }
  if (current.length >= 2) {
    paths.push(current);
  }
  return paths;
}
