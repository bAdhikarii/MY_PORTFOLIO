import * as THREE from 'three/webgpu';
import {
  SHELL_CRATERS,
  SIDEWALK_Y,
  SLAB_BASE_Y,
  SLAB_HALF_X,
  SLAB_HALF_Z,
} from '../config/constants';
import { smoothstepJS } from '../config/math-utils';

export function sampleSidewalkMask(x: number, z: number): number {
  const qx = Math.max(x - -2.35, 0);
  const qz = Math.max(z - -1.85, 0);
  const dNW = Math.hypot(qx, qz) + Math.min(Math.max(x - -2.35, z - -1.85), 0);
  const mNW = 1.0 - smoothstepJS(-0.14, 0.14, dNW - 0.18);

  const qx2 = Math.max(4.55 - x, 0);
  const qz2 = Math.max(z - -2.15, 0);
  const dNE = Math.hypot(qx2, qz2) + Math.min(Math.max(4.55 - x, z - -2.15), 0);
  const mNE = 1.0 - smoothstepJS(-0.14, 0.14, dNE - 0.16);

  return Math.max(mNW, mNE);
}

export function sampleStreetHeight(x: number, z: number): number {
  let h =
    Math.sin(x * 0.42 + 0.3) * Math.cos(z * 0.38 - 0.2) * 0.018 +
    Math.sin(x * 1.35 + z * 1.15) * 0.008;

  const sw = sampleSidewalkMask(x, z);
  h = h * (1 - sw) + (SIDEWALK_Y + Math.sin(x * 1.8) * Math.cos(z * 1.6) * 0.006) * sw;

  for (const c of SHELL_CRATERS) {
    const dx = x - c.x;
    const dz = z - c.z;
    const ang = Math.atan2(dz, dx);
    const warp =
      1.0 +
      0.13 * Math.sin(ang * 3 + c.x) +
      0.08 * Math.cos(ang * 5 - c.z) +
      0.05 * Math.sin(ang * 9 + c.x * 2.1);
    const rNorm = Math.hypot(dx, dz) / (c.radius * warp);
    if (rNorm < 1.32) {
      const bowl = Math.exp(-rNorm * rNorm * 2.95) * c.depth;
      const jagged = 0.65 + 0.35 * Math.sin(ang * 11 + x * 4.5) * Math.cos(ang * 7 - z * 4.2);
      const rim = Math.exp(-((rNorm - 0.98) ** 2) * 18.0) * 0.018 * jagged;
      h += (rim - bowl) * (1.0 - sw * 0.72);
    }
  }

  const dTank = Math.hypot((x + 0.35) / 2.6, (z - 0.05) / 2.2);
  const tankFlat = 1.0 - smoothstepJS(0.65, 1.15, dTank);
  h = h * (1 - tankFlat * 0.72) + 0.006 * (tankFlat * 0.72);

  return h;
}

/**
 * Top street surface mesh with `aSidewalk` and `aCrater` vertex attributes.
 */
export function createUrbanStreetSurfaceGeometry(segX = 148, segZ = 144): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(SLAB_HALF_X * 2, SLAB_HALF_Z * 2, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const sidewalkArr = new Float32Array(count);
  const craterArr = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = sampleStreetHeight(x, z);
    pos.setY(i, y);

    sidewalkArr[i] = sampleSidewalkMask(x, z);

    let cr = 0;
    for (const c of SHELL_CRATERS) {
      const d = Math.hypot(x - c.x, z - c.z) / c.radius;
      if (d < 1.35) {
        cr = Math.max(cr, 1.0 - smoothstepJS(0.45, 1.3, d));
      }
    }
    craterArr[i] = cr;
  }

  geo.setAttribute('aSidewalk', new THREE.BufferAttribute(sidewalkArr, 1));
  geo.setAttribute('aCrater', new THREE.BufferAttribute(craterArr, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Layered geological cutaway skirt + closed underside cap with outward-facing FrontSide normals.
 */
export function createUrbanCutawaySkirtGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hx = SLAB_HALF_X;
  const hz = SLAB_HALF_Z;
  const sub = 64;
  const rows = 14;

  // Counter-clockwise perimeter order viewed from above so outward normals point out.
  const edges: { x0: number; z0: number; x1: number; z1: number; nx: number; nz: number }[] = [
    { x0: -hx, z0: hz, x1: hx, z1: hz, nx: 0, nz: 1 },
    { x0: hx, z0: hz, x1: hx, z1: -hz, nx: 1, nz: 0 },
    { x0: hx, z0: -hz, x1: -hx, z1: -hz, nx: 0, nz: -1 },
    { x0: -hx, z0: -hz, x1: -hx, z1: hz, nx: -1, nz: 0 },
  ];

  let vOffset = 0;
  for (const e of edges) {
    const edgeLen = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
    for (let r = 0; r <= rows; r++) {
      const vFrac = r / rows;
      for (let c = 0; c <= sub; c++) {
        const uFrac = c / sub;
        const bx = e.x0 + (e.x1 - e.x0) * uFrac;
        const bz = e.z0 + (e.z1 - e.z0) * uFrac;
        const topY = sampleStreetHeight(bx, bz);
        const y = topY + (SLAB_BASE_Y - topY) * vFrac;

        const edgeFade = Math.sin(uFrac * Math.PI) * Math.sin(vFrac * Math.PI);
        const bulge =
          (Math.sin(bx * 2.1 + y * 5.2) * 0.032 + Math.cos(bz * 2.4 - y * 4.4) * 0.026) *
          edgeFade *
          smoothstepJS(0.06, 0.28, vFrac);

        positions.push(bx + e.nx * bulge, y, bz + e.nz * bulge);
        uvs.push((uFrac * edgeLen) / 3.2, vFrac);
      }
    }

    const stride = sub + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < sub; c++) {
        const a = vOffset + r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const f = d + 1;
        indices.push(a, d, b, b, d, f);
      }
    }
    vOffset += (rows + 1) * stride;
  }

  const b0 = vOffset;
  positions.push(
    -hx,
    SLAB_BASE_Y,
    hz,
    hx,
    SLAB_BASE_Y,
    hz,
    hx,
    SLAB_BASE_Y,
    -hz,
    -hx,
    SLAB_BASE_Y,
    -hz,
  );
  uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
  // Outward -Y normal winding for closed underside cap.
  indices.push(b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Local XY plane inset 0.28m from the cutaway perimeter so rotating X by -PI/2 aligns
 * local +Z straight up for 1:1 planar reflections without clipping out of the slab walls.
 */
export function createCraterPuddleGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(SLAB_HALF_X * 2 - 0.56, SLAB_HALF_Z * 2 - 0.56, 48, 48);
}
