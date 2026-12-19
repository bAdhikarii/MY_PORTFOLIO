import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { createOrganicBoulderGeometry } from './riverbed-and-rocks';
import {
  createTaperedBranchGeometry,
  hash3,
  SLAB_BOTTOM_Y,
  SLAB_CENTER_Z,
  SLAB_HALF_X,
  SLAB_HALF_Z,
  sampleSlabPerimeter,
  sampleTerrainHeight,
  slabSignedDistance,
  WATER_Y,
} from './slab-math';

/**
 * Builds embedded alluvial cobbles along the cutaway soil wall, scattered shallow riverbed pebbles,
 * and exposed pine roots protruding from the upper humus stratum.
 */
export function buildCutawayGeologicalDetails(
  cobbleMat: THREE.Material,
  rootMat: THREE.Material,
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();
  const ring = sampleSlabPerimeter(180, -0.01);
  const dummy = new THREE.Object3D();

  const cobbleGeo = disposables.track(createOrganicBoulderGeometry(0.085, 0.058, 0.072, 13.7, 3));
  const cobbleMatrices: THREE.Matrix4[] = [];

  for (let i = 0; i < 76; i++) {
    const idx = Math.floor(hash3(i * 3.7, 1.9, 5.3) * ring.length) % ring.length;
    const pt = ring[idx];
    if (!pt) continue;
    const [x, z] = pt;
    const topY = sampleTerrainHeight(x, z);
    const h1 = hash3(i * 7.1, 2.3, 4.9);
    const h2 = hash3(i * 5.9, 8.7, 1.3);
    const h3 = hash3(i * 11.3, 4.1, 6.7);

    const depthFrac = 0.24 + h1 * 0.54;
    const y = topY + (SLAB_BOTTOM_Y - topY) * depthFrac;
    const rLen = Math.hypot(x, z - SLAB_CENTER_Z) || 1;
    const nx = x / rLen;
    const nz = (z - SLAB_CENTER_Z) / rLen;
    const wallTaper = -0.18 * depthFrac * depthFrac + Math.sin(depthFrac * Math.PI) * 0.035;
    const sc = 0.55 + h2 * 1.15;

    dummy.position.set(x + nx * (wallTaper + 0.015), y, z + nz * (wallTaper + 0.015));
    dummy.rotation.set(h1 * Math.PI, h2 * Math.PI * 2, h3 * Math.PI);
    dummy.scale.set(sc * (0.85 + h3 * 0.45), sc * 0.72, sc * (0.85 + h1 * 0.35));
    dummy.updateMatrix();
    cobbleMatrices.push(dummy.matrix.clone());
  }

  for (let p = 0; p < 76; p++) {
    const px = -5.4 + hash3(p * 4.3, 1.7, 9.1) * 10.8;
    const pz = -1.2 + hash3(p * 6.9, 5.1, 2.7) * 8.4;
    if (slabSignedDistance(px, pz) > -0.35) continue;
    const py = sampleTerrainHeight(px, pz);
    if (py > WATER_Y - 0.07) continue;
    const h1 = hash3(p * 8.3, 3.1, 7.7);
    const h2 = hash3(p * 2.9, 6.3, 4.5);
    const sc = 0.55 + h1 * 1.05;
    dummy.position.set(px, py + 0.018, pz);
    dummy.rotation.set(0.15 * h2, h1 * Math.PI * 2, 0.12 * h1);
    dummy.scale.set(sc * 1.15, sc * 0.55, sc * 0.95);
    dummy.updateMatrix();
    cobbleMatrices.push(dummy.matrix.clone());
  }

  const cobbleInst = new THREE.InstancedMesh(cobbleGeo, cobbleMat, cobbleMatrices.length);
  for (const [i, m] of cobbleMatrices.entries()) cobbleInst.setMatrixAt(i, m);
  cobbleInst.instanceMatrix.needsUpdate = true;
  cobbleInst.castShadow = true;
  cobbleInst.receiveShadow = true;
  group.add(cobbleInst);

  const rootCurvePts = [
    new THREE.Vector3(0, 0, -0.06),
    new THREE.Vector3(0.018, -0.04, 0.04),
    new THREE.Vector3(-0.014, -0.11, 0.095),
    new THREE.Vector3(0.008, -0.19, 0.078),
  ];
  const rootGeo = disposables.track(
    createTaperedBranchGeometry(rootCurvePts, 0.016, 0.003, 14, 10, 0.08),
  );
  const rootMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 42; i++) {
    const idx = Math.floor(hash3(i * 5.3, 9.1, 2.7) * ring.length) % ring.length;
    const pt = ring[idx];
    if (!pt) continue;
    const [x, z] = pt;
    const topY = sampleTerrainHeight(x, z);
    if (topY < WATER_Y + 0.16) continue;

    const h1 = hash3(i * 9.7, 3.3, 6.1);
    const h2 = hash3(i * 4.1, 7.9, 1.7);
    const rLen = Math.hypot(x, z - SLAB_CENTER_Z) || 1;
    const nx = x / rLen;
    const nz = (z - SLAB_CENTER_Z) / rLen;
    const outYaw = Math.atan2(nx, nz);

    dummy.position.set(x + nx * 0.01, topY - 0.09 - h1 * 0.22, z + nz * 0.01);
    dummy.rotation.set((h2 - 0.5) * 0.35, outYaw + (h1 - 0.5) * 0.55, (h1 - 0.5) * 0.45);
    const sc = 0.75 + h2 * 1.15;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    rootMatrices.push(dummy.matrix.clone());
  }

  if (rootMatrices.length > 0) {
    const rootInst = new THREE.InstancedMesh(rootGeo, rootMat, rootMatrices.length);
    for (const [i, m] of rootMatrices.entries()) rootInst.setMatrixAt(i, m);
    rootInst.instanceMatrix.needsUpdate = true;
    rootInst.castShadow = true;
    group.add(rootInst);
  }

  return group;
}

/**
 * Bounded optical water mesh in local XY (x = worldX, y = -worldZ) so rotating by
 * `rotation.x = -Math.PI / 2` aligns world (x, WATER_Y, z) and points `reflector.target` +Z up.
 */
export function createBoundedCoveWaterGeometry(segX = 84, segZ = 80): THREE.BufferGeometry {
  const inset = 0.025;
  const minX = -(SLAB_HALF_X - inset);
  const maxX = SLAB_HALF_X - inset;
  const minZ = SLAB_CENTER_Z - (SLAB_HALF_Z - inset);
  const maxZ = SLAB_CENTER_Z + (SLAB_HALF_Z - inset);

  const positions: number[] = [];
  const uvs: number[] = [];
  const bedYs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const zRaw = minZ + (maxZ - minZ) * vz;
    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const xRaw = minX + (maxX - minX) * vx;

      let x = xRaw;
      let z = zRaw;
      const sd = slabSignedDistance(x, z);
      if (sd > -inset) {
        const eps = 0.015;
        const gx = slabSignedDistance(x + eps, z) - slabSignedDistance(x - eps, z);
        const gz = slabSignedDistance(x, z + eps) - slabSignedDistance(x, z - eps);
        const gLen = Math.hypot(gx, gz) || 1;
        const push = sd + inset;
        x -= (gx / gLen) * push;
        z -= (gz / gLen) * push;
      }

      positions.push(x, -z, 0);
      uvs.push(vx, vz);
      bedYs.push(sampleTerrainHeight(x, z));
    }
  }

  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = (iz + 1) * stride + ix;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setAttribute('aBedY', new THREE.Float32BufferAttribute(bedYs, 1));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}
