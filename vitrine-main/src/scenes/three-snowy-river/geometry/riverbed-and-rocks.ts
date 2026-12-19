import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import {
  coveShorelineZ,
  fbm3D,
  hash3,
  ridged3D,
  sampleTerrainHeight,
  slabSignedDistance,
  WATER_Y,
} from './slab-math';

/** Welds a non-indexed IcosahedronGeometry into an indexed sphere with shared vertex normals. */
function createWeldedIcoSphere(detail: number): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, detail);
  const rawPos = raw.attributes.position as THREE.BufferAttribute;

  const vertMap = new Map<string, number>();
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < rawPos.count; i++) {
    const x = rawPos.getX(i);
    const y = rawPos.getY(i);
    const z = rawPos.getZ(i);
    const key = `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;
    let idx = vertMap.get(key);
    if (idx === undefined) {
      idx = positions.length / 3;
      vertMap.set(key, idx);
      positions.push(x, y, z);
    }
    indices.push(idx);
  }
  raw.dispose();

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  return geom;
}

export function createOrganicBoulderGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  detail = 4,
): THREE.BufferGeometry {
  const geom = createWeldedIcoSphere(detail);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  const shearX = (hash3(seed, 1.7, 3.1) - 0.5) * 0.44;
  const shearZ = (hash3(seed, 5.3, 2.9) - 0.5) * 0.44;
  const cutYaw = hash3(seed, 9.1, 4.7) * Math.PI * 2;
  const cutCos = Math.cos(cutYaw);
  const cutSin = Math.sin(cutYaw);
  const cutYaw2 = cutYaw + 1.15;
  const cutCos2 = Math.cos(cutYaw2);
  const cutSin2 = Math.sin(cutYaw2);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    const rotX = ux * cutCos - uz * cutSin;
    const rotZ = ux * cutSin + uz * cutCos;
    const rotX2 = ux * cutCos2 - uz * cutSin2;
    const cut1 = Math.max(0, rotX * 0.84 + uy * 0.44 - 0.22);
    const cut2 = Math.max(0, -rotZ * 0.8 + uy * 0.42 - 0.22);
    const cut3 = Math.max(0, -rotX2 * 0.78 + uy * 0.36 - 0.26);
    const cut4 = Math.max(0, rotZ * 0.76 - uy * 0.25 - 0.32);
    const flatTop = Math.max(0, uy - 0.48) * 0.62;

    let x = (ux - cut1 * 0.58 * cutCos + cut3 * 0.42 * cutCos2) * rx + uy * shearX * rx;
    let y = (uy - flatTop) * ry;
    let z = (uz - cut2 * 0.56 * cutCos - cut4 * 0.38 * cutSin) * rz + uy * shearZ * rz;

    const ridge = ridged3D(ux * 2.8 + seed, uy * 2.1 + seed * 0.4, uz * 2.8 - seed, 4) ** 1.65;
    const strataRaw = fbm3D(ux * 1.5 - seed, uy * 3.4 + seed, uz * 1.5 + seed, 3);
    const terrace = (Math.floor(strataRaw * 4.5) / 4.5) * 0.42 + strataRaw * 0.58;
    const chip = ridged3D(ux * 6.2 + seed, uy * 6.2, uz * 6.2 - seed, 2) - 0.5;

    const scale = 0.68 + ridge * 0.44 + (terrace - 0.5) * 0.28 + chip * 0.14;
    x *= scale;
    z *= scale;
    y += (terrace - 0.5) * 0.18 + chip * 0.065;
    if (y < -ry * 0.72) y = -ry * 0.72;

    pos.setXYZ(i, x, y, z);
  }

  const uvArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvArr[i * 2] = (pos.getX(i) + pos.getZ(i)) * 0.6;
    uvArr[i * 2 + 1] = pos.getY(i) * 0.6;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  geom.computeVertexNormals();
  return geom;
}

export function buildRiverbedGravelScatter(
  pebbleMat: THREE.Material,
  disposables: DisposableBag,
): THREE.InstancedMesh {
  const pebbleGeo = disposables.track(createOrganicBoulderGeometry(0.115, 0.056, 0.095, 73.1, 2));
  const pPos = pebbleGeo.attributes.position as THREE.BufferAttribute;
  const pCols = new Float32Array(pPos.count * 3);
  for (let i = 0; i < pPos.count; i++) {
    const py = pPos.getY(i);
    const ao = Math.max(0.48, Math.min(1.0, 0.76 + py * 3.8));
    pCols[i * 3] = ao;
    pCols[i * 3 + 1] = ao;
    pCols[i * 3 + 2] = ao;
  }
  pebbleGeo.setAttribute('color', new THREE.BufferAttribute(pCols, 3));

  const dummy = new THREE.Object3D();
  const matrices: THREE.Matrix4[] = [];

  const pushPebble = (x: number, z: number, scale: number, seed: number) => {
    if (slabSignedDistance(x, z) > -0.2) return;
    const bedY = sampleTerrainHeight(x, z);
    if (bedY > WATER_Y + 0.08) return;
    // Keep resting skiff hull keel footprint free of oversized cobbles so grounded boat sits cleanly.
    const dxBoat = x - 2.15;
    const dzBoat = z - 1.95;
    const nearBoat = Math.hypot(dxBoat, dzBoat) < 1.25;
    const effScale = nearBoat ? Math.min(scale, 0.52) : scale;

    const h1 = hash3(seed, 2.3, 9.1);
    const h2 = hash3(seed, 6.7, 3.4);
    const h3 = hash3(seed, 4.1, 8.2);
    const sx = effScale * (0.72 + h1 * 0.72);
    const sy = effScale * (0.48 + h2 * 0.52);
    const sz = effScale * (0.72 + h3 * 0.68);
    dummy.position.set(x, bedY + sy * 0.016, z);
    dummy.rotation.set((h1 - 0.5) * 0.42, h2 * Math.PI * 2, (h3 - 0.5) * 0.42);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  };

  for (let i = 0; i < 165; i++) {
    const s = 1400 + i * 19.3;
    const x = -5.85 + hash3(s, 1.1, 4.7) * 11.7;
    const shoreZ = coveShorelineZ(x);
    const z = shoreZ - 0.15 + hash3(s, 3.7, 8.9) * 3.1;
    const isCobble = hash3(s, 7.3, 2.5) > 0.68;
    const sc = isCobble ? 0.85 + hash3(s, 5.1, 9.3) * 1.15 : 0.34 + hash3(s, 5.1, 9.3) * 0.55;
    pushPebble(x, z, sc, s);
  }

  for (let i = 0; i < 215; i++) {
    const s = 2600 + i * 23.7;
    const x = -5.95 + hash3(s, 2.9, 6.1) * 11.9;
    const z = 0.2 + hash3(s, 8.3, 1.7) * 7.35;
    const isCobble = hash3(s, 4.9, 7.1) > 0.72;
    const sc = isCobble ? 0.92 + hash3(s, 9.7, 3.3) * 1.35 : 0.36 + hash3(s, 9.7, 3.3) * 0.58;
    pushPebble(x, z, sc, s);
  }

  const inst = new THREE.InstancedMesh(pebbleGeo, pebbleMat, matrices.length);
  for (const [i, m] of matrices.entries()) {
    inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = true;
  inst.receiveShadow = true;
  disposables.add(() => inst.dispose());
  return inst;
}

export function buildScatteredBankScreeAndIceRim(
  screeMat: THREE.Material,
  iceRimMat: THREE.Material,
  boulderSpecs: readonly [number, number, number, number, number, number][],
  cottageOrigin: [number, number],
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  const crumbGeo = disposables.track(createOrganicBoulderGeometry(0.048, 0.032, 0.042, 41.3, 2));
  const crumbMatrices: THREE.Matrix4[] = [];

  const pushCrumb = (x: number, z: number, scale: number, seed: number) => {
    if (slabSignedDistance(x, z) > -0.22) return;
    const y = sampleTerrainHeight(x, z);
    if (y < WATER_Y - 0.04) return;
    const h1 = hash3(seed, 1.3, 7.9);
    const h2 = hash3(seed, 5.7, 2.1);
    const h3 = hash3(seed, 9.1, 4.3);
    dummy.position.set(x, y + scale * 0.008, z);
    dummy.rotation.set(h1 * Math.PI, h2 * Math.PI * 2, h3 * Math.PI);
    dummy.scale.set(
      scale * (0.75 + h1 * 0.7),
      scale * (0.55 + h2 * 0.55),
      scale * (0.75 + h3 * 0.7),
    );
    dummy.updateMatrix();
    crumbMatrices.push(dummy.matrix.clone());
  };

  for (const [bi, [bx, bz, rx, , rz]] of boulderSpecs.entries()) {
    for (let k = 0; k < 8; k++) {
      const s = bi * 31 + k * 7.3 + 2.1;
      const ang = hash3(s, 2.7, 8.3) * Math.PI * 2;
      const dist = (0.78 + hash3(s, 4.9, 1.7) * 0.58) * Math.max(rx, rz);
      pushCrumb(
        bx + Math.cos(ang) * dist,
        bz + Math.sin(ang) * dist,
        0.55 + hash3(s, 6.1, 3.5) * 1.15,
        s,
      );
    }
  }

  for (let i = 0; i < 28; i++) {
    const s = 300 + i * 11.7;
    const ang = (i / 28) * Math.PI * 2 + hash3(s, 1.9, 5.3) * 0.25;
    const rx = 1.15 + hash3(s, 3.7, 8.1) * 0.65;
    const rz = 0.88 + hash3(s, 7.1, 2.9) * 0.58;
    pushCrumb(
      cottageOrigin[0] + Math.cos(ang) * rx,
      cottageOrigin[1] + Math.sin(ang) * rz,
      0.48 + hash3(s, 4.3, 9.7) * 0.95,
      s,
    );
  }

  for (let i = 0; i < 32; i++) {
    const s = 600 + i * 13.3;
    const x = -5.1 + (i / 31) * 9.8 + (hash3(s, 2.1, 6.7) - 0.5) * 0.45;
    const shoreZ = coveShorelineZ(x);
    const z = shoreZ - 0.12 - hash3(s, 5.3, 1.9) * 0.95;
    pushCrumb(x, z, 0.45 + hash3(s, 8.9, 3.1) * 1.05, s);
  }

  if (crumbMatrices.length > 0) {
    const crumbInst = new THREE.InstancedMesh(crumbGeo, screeMat, crumbMatrices.length);
    for (const [i, m] of crumbMatrices.entries()) crumbInst.setMatrixAt(i, m);
    crumbInst.instanceMatrix.needsUpdate = true;
    crumbInst.castShadow = true;
    crumbInst.receiveShadow = true;
    group.add(crumbInst);
  }

  const icePlateShape = new THREE.Shape();
  icePlateShape.moveTo(-0.24, -0.05);
  icePlateShape.lineTo(-0.13, 0.1);
  icePlateShape.lineTo(0.06, 0.13);
  icePlateShape.lineTo(0.22, 0.05);
  icePlateShape.lineTo(0.17, -0.08);
  icePlateShape.lineTo(-0.06, -0.1);
  icePlateShape.closePath();
  const iceShelfGeo = disposables.track(
    new THREE.ExtrudeGeometry(icePlateShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.006,
      bevelSegments: 2,
    }),
  );
  iceShelfGeo.rotateX(Math.PI / 2);

  const iceMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 14; i++) {
    const s = 900 + i * 17.1;
    const x = -5.1 + (i / 13) * 9.6 + (hash3(s, 1.7, 4.3) - 0.5) * 0.25;
    // Skip jetty and mooring approach footprint so skim-ice frames natural rocky coves.
    if (x > -2.35 && x < 0.95) continue;
    const shoreZ = coveShorelineZ(x);
    const z = shoreZ + 0.02 + hash3(s, 3.3, 7.1) * 0.1;
    if (slabSignedDistance(x, z) > -0.3) continue;
    const sc = 0.34 + hash3(s, 6.7, 2.9) * 0.38;
    dummy.position.set(x, WATER_Y + 0.005, z);
    dummy.rotation.set(0, hash3(s, 8.1, 5.3) * Math.PI * 2, 0);
    dummy.scale.set(sc * 0.95, 1.0, sc * 0.65);
    dummy.updateMatrix();
    iceMatrices.push(dummy.matrix.clone());
  }

  if (iceMatrices.length > 0) {
    const iceInst = new THREE.InstancedMesh(iceShelfGeo, iceRimMat, iceMatrices.length);
    for (const [i, m] of iceMatrices.entries()) iceInst.setMatrixAt(i, m);
    iceInst.instanceMatrix.needsUpdate = true;
    iceInst.renderOrder = 5;
    group.add(iceInst);
  }

  return group;
}
