import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { SIDEWALK_Y } from '../config/constants';
import type { BattlefieldMicroDetailHandles } from '../types';
import { sampleSidewalkMask, sampleStreetHeight } from './terrain-geometry';

/**
 * Urban battlefield micro-dressing using non-vertexColors PBR materials so procedural
 * BufferGeometries without a `color` attribute never render black in WebGPU.
 */
export function buildBattlefieldMicroDetails(
  scene: THREE.Scene,
  mats: {
    concreteMat: THREE.Material;
    rustedSteelMat: THREE.Material;
    darkMetalMat: THREE.Material;
    masonryPBR?: { map: THREE.Texture; normalMap: THREE.Texture };
  },
  disposables: DisposableBag,
): BattlefieldMicroDetailHandles {
  const group = new THREE.Group();
  group.name = 'BattlefieldMicroDetails';
  scene.add(group);

  const brickMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: mats.masonryPBR?.map ?? null,
      normalMap: mats.masonryPBR?.normalMap ?? null,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: '#9c7d72',
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  const brassShellMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#cfa33e', roughness: 0.28, metalness: 0.92 }),
  );
  const charredTimberMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#1b1816', roughness: 0.94, metalness: 0.04 }),
  );
  const wireMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#585f66', roughness: 0.48, metalness: 0.82 }),
  );

  const addRazorWireRun = (x0: number, z0: number, x1: number, z1: number, loops: number) => {
    const pts: THREE.Vector3[] = [];
    const segs = loops * 16;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const bx = x0 + (x1 - x0) * t;
      const bz = z0 + (z1 - z0) * t;
      const gy = sampleStreetHeight(bx, bz);
      const ang = t * loops * Math.PI * 2;
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz) || 1;
      const perpX = -dz / len;
      const perpZ = dx / len;
      const r = 0.24;
      pts.push(
        new THREE.Vector3(
          bx + perpX * Math.cos(ang) * r,
          gy + 0.24 + Math.sin(ang) * r,
          bz + perpZ * Math.cos(ang) * r,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const wire = new THREE.Mesh(
      disposables.track(new THREE.TubeGeometry(curve, segs * 2, 0.0085, 6, false)),
      wireMat,
    );
    wire.castShadow = true;
    group.add(wire);
  };
  addRazorWireRun(2.95, 1.35, 4.45, 1.75, 6);
  addRazorWireRun(-4.95, 1.95, -3.25, 2.85, 7);
  addRazorWireRun(-0.45, -4.55, 0.95, -4.35, 5);

  const addGroundedBeam = (a: THREE.Vector3, b: THREE.Vector3, w: number, h: number) => {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const beam = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(w, h, len)),
      charredTimberMat,
    );
    beam.position.copy(a).add(b).multiplyScalar(0.5);
    beam.lookAt(b);
    beam.castShadow = true;
    beam.receiveShadow = true;
    group.add(beam);
  };
  addGroundedBeam(
    new THREE.Vector3(-5.64, SIDEWALK_Y + 2.08, -4.42),
    new THREE.Vector3(-4.15, SIDEWALK_Y + 0.04, -3.65),
    0.11,
    0.13,
  );
  addGroundedBeam(
    new THREE.Vector3(-4.65, SIDEWALK_Y + 1.92, -5.56),
    new THREE.Vector3(-3.88, SIDEWALK_Y + 0.04, -4.05),
    0.1,
    0.12,
  );
  addGroundedBeam(
    new THREE.Vector3(-5.64, SIDEWALK_Y + 1.45, -2.95),
    new THREE.Vector3(-4.62, SIDEWALK_Y + 0.05, -2.55),
    0.095,
    0.11,
  );

  const downPipe = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.04, 0.04, 2.65, 14)),
    mats.rustedSteelMat,
  );
  downPipe.position.set(-1.95, SIDEWALK_Y + 1.32, -5.52);
  group.add(downPipe);
  const bracketGeo = disposables.track(new THREE.BoxGeometry(0.11, 0.035, 0.08));
  for (const by of [0.45, 1.32, 2.2]) {
    const br = new THREE.Mesh(bracketGeo, mats.darkMetalMat);
    br.position.set(-1.95, SIDEWALK_Y + by, -5.56);
    group.add(br);
  }

  const manholeIronMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#282e36',
      roughness: 0.78,
      metalness: 0.44,
    }),
  );
  const manholeBezelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#394048',
      roughness: 0.72,
      metalness: 0.5,
    }),
  );
  const manholeGeo = disposables.track(new THREE.CylinderGeometry(0.35, 0.37, 0.026, 24));
  const manholeRingGeo = disposables.track(new THREE.TorusGeometry(0.345, 0.011, 8, 24));
  const manholeInnerRingGeo = disposables.track(new THREE.TorusGeometry(0.2, 0.007, 6, 20));
  manholeRingGeo.rotateX(Math.PI / 2);
  manholeInnerRingGeo.rotateX(Math.PI / 2);
  const manholeUp = new THREE.Vector3(0, 1, 0);
  const manholeSlopeNorm = new THREE.Vector3();
  const manholeQuat = new THREE.Quaternion();
  for (const [mx, mz] of [
    [-0.78, 2.38],
    [2.12, -2.95],
    [1.45, 4.95],
  ] as const) {
    const my = sampleStreetHeight(mx, mz);
    const epsM = 0.24;
    const gx = (sampleStreetHeight(mx + epsM, mz) - sampleStreetHeight(mx - epsM, mz)) / (2 * epsM);
    const gz = (sampleStreetHeight(mx, mz + epsM) - sampleStreetHeight(mx, mz - epsM)) / (2 * epsM);
    manholeSlopeNorm.set(-gx, 1, -gz).normalize();
    manholeQuat.setFromUnitVectors(manholeUp, manholeSlopeNorm);
    const mhGrp = new THREE.Group();
    mhGrp.position.set(mx, my - 0.004, mz);
    mhGrp.quaternion.copy(manholeQuat);
    const mh = new THREE.Mesh(manholeGeo, manholeIronMat);
    mh.receiveShadow = true;
    mhGrp.add(mh);
    const mr = new THREE.Mesh(manholeRingGeo, manholeBezelMat);
    mr.position.y = 0.012;
    mhGrp.add(mr);
    const mir = new THREE.Mesh(manholeInnerRingGeo, manholeBezelMat);
    mir.position.y = 0.013;
    mhGrp.add(mir);
    group.add(mhGrp);
  }

  const brickChunkGeo = disposables.track(new THREE.BoxGeometry(0.14, 0.065, 0.085));
  const spallGeo = disposables.track(new THREE.DodecahedronGeometry(0.068, 0));
  const sPos = spallGeo.attributes.position;
  if (sPos) {
    for (let vi = 0; vi < sPos.count; vi++) {
      const vx = sPos.getX(vi);
      const vy = sPos.getY(vi);
      const vz = sPos.getZ(vi);
      const n = Math.sin(vx * 37.1 + vy * 53.7 + vz * 29.3);
      const k = 0.72 + (n * 0.5 + 0.5) * 0.52;
      sPos.setXYZ(vi, vx * k * 1.18, vy * k * 0.62, vz * k * 0.94);
    }
  }
  spallGeo.computeVertexNormals();
  const dummy = new THREE.Object3D();

  const brickMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 180 && brickMatrices.length < 135; i++) {
    const h1 = Math.abs(Math.sin(i * 127.1 + 19.3) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 269.5 + 41.7) * 43758.5453) % 1;
    const h3 = Math.abs(Math.sin(i * 419.2 + 73.1) * 43758.5453) % 1;
    const nearRuin = i < 100;
    const bx = nearRuin ? -5.5 + h1 * 5.2 : (h1 - 0.5) * 11.2;
    const bz = nearRuin ? -5.3 + h2 * 5.2 : (h2 - 0.5) * 10.8;
    if (Math.hypot(bx + 0.35, bz - 0.05) < 2.35) continue;
    const by = sampleStreetHeight(bx, bz);
    if (by < -0.04) continue;
    dummy.position.set(bx, by + 0.025, bz);
    dummy.rotation.set(h1 * 3.1, h2 * 6.28, h3 * 3.1);
    dummy.scale.set(0.65 + h1 * 0.85, 0.7 + h3 * 0.6, 0.65 + h2 * 0.8);
    dummy.updateMatrix();
    brickMatrices.push(dummy.matrix.clone());
  }
  const brickInst = new THREE.InstancedMesh(brickChunkGeo, brickMat, brickMatrices.length);
  const brickTint = new THREE.Color();
  for (const [idx, mat] of brickMatrices.entries()) {
    brickInst.setMatrixAt(idx, mat);
    const v = Math.abs(Math.sin(idx * 47.3 + 5.1)) % 1;
    if (v < 0.28) {
      brickTint.setRGB(0.42, 0.36, 0.34);
    } else if (v < 0.65) {
      brickTint.setRGB(0.74, 0.56, 0.48);
    } else {
      brickTint.setRGB(0.64, 0.6, 0.56);
    }
    brickInst.setColorAt(idx, brickTint);
  }
  brickInst.instanceMatrix.needsUpdate = true;
  if (brickInst.instanceColor) brickInst.instanceColor.needsUpdate = true;
  brickInst.castShadow = true;
  brickInst.receiveShadow = true;
  group.add(brickInst);

  const spallMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < 165 && spallMatrices.length < 115; i++) {
    const h1 = Math.abs(Math.sin(i * 311.7 + 11.1) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 183.3 + 53.9) * 43758.5453) % 1;
    const h3 = Math.abs(Math.sin(i * 547.1 + 29.3) * 43758.5453) % 1;
    const sx = (h1 - 0.5) * 11.4;
    const sz = (h2 - 0.5) * 11.0;
    if (Math.hypot(sx + 0.35, sz - 0.05) < 2.35) continue;
    const sy = sampleStreetHeight(sx, sz);
    if (sy < -0.04) continue;
    dummy.position.set(sx, sy + 0.02, sz);
    dummy.rotation.set(h1 * 6.2, h2 * 6.2, h3 * 6.2);
    dummy.scale.set(0.65 + h1 * 1.15, 0.42 + h3 * 0.55, 0.62 + h2 * 1.1);
    dummy.updateMatrix();
    spallMatrices.push(dummy.matrix.clone());
  }
  const spallInst = new THREE.InstancedMesh(spallGeo, mats.concreteMat, spallMatrices.length);
  for (const [idx, mat] of spallMatrices.entries()) spallInst.setMatrixAt(idx, mat);
  spallInst.instanceMatrix.needsUpdate = true;
  spallInst.receiveShadow = true;
  group.add(spallInst);

  const shellGeo = disposables.track(new THREE.CylinderGeometry(0.008, 0.009, 0.042, 8));
  shellGeo.rotateZ(Math.PI / 2);
  const shellInst = new THREE.InstancedMesh(shellGeo, brassShellMat, 90);
  for (let i = 0; i < 90; i++) {
    const h1 = Math.abs(Math.sin(i * 97.3 + 7.1) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 223.7 + 13.9) * 43758.5453) % 1;
    const cluster = i < 45 ? [-2.75, 0.45] : [2.25, -3.25];
    const cx = (cluster[0] ?? 0) + (h1 - 0.5) * 1.45;
    const cz = (cluster[1] ?? 0) + (h2 - 0.5) * 1.45;
    const cy = sampleStreetHeight(cx, cz);
    const lift = sampleSidewalkMask(cx, cz) > 0.5 ? 0.01 : 0.008;
    dummy.position.set(cx, cy + lift, cz);
    dummy.rotation.set(0, h1 * 6.28, (h2 - 0.5) * 0.2);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    shellInst.setMatrixAt(i, dummy.matrix);
  }
  shellInst.instanceMatrix.needsUpdate = true;
  group.add(shellInst);

  return {
    update(_elapsed: number, _blastWind: number) {},
  };
}
