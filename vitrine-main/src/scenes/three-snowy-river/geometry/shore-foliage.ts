import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { createTaperedBranchGeometry, hash3 } from './slab-math';

export function buildAccentBambooCluster(
  specs: {
    pos: [number, number, number];
    height: number;
    radius: number;
    leanX: number;
    leanZ: number;
    seed: number;
  }[],
  culmMat: THREE.Material,
  nodeMat: THREE.Material,
  leafMat: THREE.Material,
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();
  const nodeRingGeo = disposables.track(new THREE.TorusGeometry(1, 0.16, 10, 20));

  const lPos: number[] = [];
  const lNorm: number[] = [];
  const lUv: number[] = [];
  const lIdx: number[] = [];
  const leaves = [
    { yaw: -0.45, droop: 0.72, len: 0.22, w: 0.016, yOff: 0.01 },
    { yaw: -0.18, droop: 0.62, len: 0.26, w: 0.017, yOff: 0.025 },
    { yaw: 0.05, droop: 0.56, len: 0.28, w: 0.018, yOff: 0.032 },
    { yaw: 0.28, droop: 0.66, len: 0.25, w: 0.017, yOff: 0.02 },
    { yaw: 0.52, droop: 0.78, len: 0.21, w: 0.015, yOff: 0.005 },
    { yaw: -0.25, droop: 0.88, len: 0.2, w: 0.015, yOff: -0.01 },
    { yaw: 0.2, droop: 0.9, len: 0.19, w: 0.014, yOff: -0.012 },
  ];
  for (const lf of leaves) {
    const c = Math.cos(lf.yaw);
    const s = Math.sin(lf.yaw);
    const base = lPos.length / 3;
    const m1 = lf.len * 0.35;
    const m2 = lf.len * 0.7;
    lPos.push(
      0,
      lf.yOff,
      0,
      c * m1 - s * lf.w,
      lf.yOff - lf.droop * m1 * 0.55,
      s * m1 + c * lf.w,
      c * m1 + s * lf.w,
      lf.yOff - lf.droop * m1 * 0.55,
      s * m1 - c * lf.w,
      c * m2 - s * lf.w * 0.55,
      lf.yOff - lf.droop * m2 * 1.05,
      s * m2 + c * lf.w * 0.55,
      c * m2 + s * lf.w * 0.55,
      lf.yOff - lf.droop * m2 * 1.05,
      s * m2 - c * lf.w * 0.55,
      c * lf.len,
      lf.yOff - lf.droop * lf.len * 1.38,
      s * lf.len,
    );
    for (let k = 0; k < 6; k++) lNorm.push(c * 0.25, 0.94, s * 0.25);
    lUv.push(0.5, 0, 0, 0.35, 1, 0.35, 0, 0.7, 1, 0.7, 0.5, 1);
    lIdx.push(
      base,
      base + 1,
      base + 2,
      base + 1,
      base + 3,
      base + 2,
      base + 2,
      base + 3,
      base + 4,
      base + 3,
      base + 5,
      base + 4,
    );
  }
  const leafGeo = disposables.track(new THREE.BufferGeometry());
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(lPos, 3));
  leafGeo.setAttribute('normal', new THREE.Float32BufferAttribute(lNorm, 3));
  leafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lUv, 2));
  leafGeo.setIndex(lIdx);

  const nodeMatrices: THREE.Matrix4[] = [];
  const leafMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 0, 1);

  for (const [cIdx, sp] of specs.entries()) {
    const [ox, oy, oz] = sp.pos;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      pts.push(new THREE.Vector3(ox + sp.leanX * t * t, oy + sp.height * t, oz + sp.leanZ * t * t));
    }
    const culm = new THREE.Mesh(
      disposables.track(
        createTaperedBranchGeometry(pts, sp.radius, sp.radius * 0.42, 24, 14, 0.015),
      ),
      culmMat,
    );
    culm.castShadow = true;
    group.add(culm);

    const curve = new THREE.CatmullRomCurve3(pts);
    const joints = Math.max(5, Math.round(sp.height * 2.5));
    for (let j = 1; j < joints; j++) {
      const frac = j / joints;
      const pt = curve.getPointAt(frac);
      const tan = curve.getTangentAt(frac);
      const rAt = sp.radius * (1 - frac * 0.55);
      dummy.position.copy(pt);
      dummy.quaternion.setFromUnitVectors(upVec, tan);
      dummy.scale.setScalar(rAt * 1.08);
      dummy.updateMatrix();
      nodeMatrices.push(dummy.matrix.clone());

      if (frac > 0.44) {
        for (let k = 0; k < 2; k++) {
          const h1 = hash3(sp.seed + cIdx * 11, j * 17, k * 23);
          const h2 = hash3(sp.seed + cIdx * 19, j * 29, k * 31);
          const yaw = h1 * Math.PI * 2;
          dummy.position.set(pt.x + Math.cos(yaw) * 0.07, pt.y + 0.02, pt.z + Math.sin(yaw) * 0.07);
          dummy.rotation.set((h2 - 0.5) * 0.25, yaw, (h1 - 0.5) * 0.25);
          dummy.scale.setScalar(0.75 + h2 * 0.5);
          dummy.updateMatrix();
          leafMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  const nodesInst = new THREE.InstancedMesh(nodeRingGeo, nodeMat, nodeMatrices.length);
  for (const [i, m] of nodeMatrices.entries()) nodesInst.setMatrixAt(i, m);
  nodesInst.instanceMatrix.needsUpdate = true;
  group.add(nodesInst);

  const leavesInst = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length);
  for (const [i, m] of leafMatrices.entries()) leavesInst.setMatrixAt(i, m);
  leavesInst.instanceMatrix.needsUpdate = true;
  leavesInst.castShadow = true;
  group.add(leavesInst);

  return group;
}

export function buildShorelineSedgeTufts(
  clusters: { pos: [number, number, number]; count: number; scale: number; seed: number }[],
  bladeMat: THREE.Material,
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const blades = [
    { yaw: 0.0, arch: 0.2, height: 0.58, width: 0.012 },
    { yaw: 1.05, arch: 0.26, height: 0.48, width: 0.011 },
    { yaw: 2.1, arch: 0.16, height: 0.64, width: 0.013 },
    { yaw: 3.18, arch: 0.24, height: 0.44, width: 0.011 },
    { yaw: 4.25, arch: 0.22, height: 0.54, width: 0.012 },
    { yaw: 5.32, arch: 0.28, height: 0.4, width: 0.01 },
  ];
  const segs = 4;
  for (const b of blades) {
    const cosY = Math.cos(b.yaw);
    const sinY = Math.sin(b.yaw);
    const sideX = -sinY;
    const sideZ = cosY;
    const base = positions.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const rOut = t * t * b.arch;
      const y = b.height * (t - 0.16 * t * t * t);
      const w = b.width * (1 - t * 0.92);
      const cx = cosY * rOut;
      const cz = sinY * rOut;
      positions.push(cx + sideX * w, y, cz + sideZ * w, cx - sideX * w, y, cz - sideZ * w);
      normals.push(cosY * 0.3, 0.9, sinY * 0.3, cosY * 0.3, 0.9, sinY * 0.3);
      uvs.push(0, t, 1, t);
    }
    for (let s = 0; s < segs; s++) {
      const a = base + s * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const tuftGeo = disposables.track(new THREE.BufferGeometry());
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  tuftGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  tuftGeo.setIndex(indices);

  const matrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const [cIdx, cl] of clusters.entries()) {
    for (let i = 0; i < cl.count; i++) {
      const h1 = hash3(cl.seed + cIdx * 7, i * 13, 1.3);
      const h2 = hash3(cl.seed + cIdx * 11, i * 19, 5.7);
      const h3 = hash3(cl.seed + cIdx * 17, i * 29, 9.1);
      const r = Math.sqrt(h1) * 0.38 * cl.scale;
      const theta = h2 * Math.PI * 2;
      dummy.position.set(
        cl.pos[0] + Math.cos(theta) * r,
        cl.pos[1],
        cl.pos[2] + Math.sin(theta) * r,
      );
      dummy.rotation.set((h3 - 0.5) * 0.15, theta + h1 * 3.14, (h2 - 0.5) * 0.15);
      const sc = cl.scale * (0.65 + h3 * 0.55);
      dummy.scale.set(sc, sc * (0.8 + h1 * 0.38), sc);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
  }
  const inst = new THREE.InstancedMesh(tuftGeo, bladeMat, matrices.length);
  for (const [i, m] of matrices.entries()) inst.setMatrixAt(i, m);
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true;
  group.add(inst);
  return group;
}
