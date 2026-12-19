import type { DisposableBag } from '@engine/core/disposable';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three/webgpu';
import { SLAB_HALF_X, SLAB_HALF_Z } from '../config/constants';
import { sampleSidewalkMask, sampleStreetHeight } from './terrain-geometry';

export function buildCutawayUndergroundDetails(
  mats: {
    concrete: THREE.Material;
    rustedSteel: THREE.Material;
    darkVoid: THREE.Material;
    copperPipe: THREE.Material;
  },
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'CutawayUndergroundInfrastructure';

  const addCutSewerCulvert = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    outerR = 0.36,
    innerR = 0.27,
    len = 0.62,
  ) => {
    const culvert = new THREE.Group();
    culvert.position.set(x, y, z);
    culvert.rotation.y = rotY;

    const ringShape = new THREE.Shape();
    ringShape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    ringShape.holes.push(hole);

    const pipeGeo = disposables.track(
      new THREE.ExtrudeGeometry(ringShape, {
        depth: len,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.012,
        bevelSegments: 2,
        curveSegments: 24,
      }),
    );
    pipeGeo.translate(0, 0, -len * 0.72);
    const pipeMesh = new THREE.Mesh(pipeGeo, mats.concrete);
    pipeMesh.castShadow = true;
    pipeMesh.receiveShadow = true;
    culvert.add(pipeMesh);

    const capGeo = disposables.track(new THREE.CircleGeometry(innerR * 1.02, 20));
    capGeo.translate(0, 0, -len * 0.45);
    culvert.add(new THREE.Mesh(capGeo, mats.darkVoid));

    const barGeo = disposables.track(new THREE.CylinderGeometry(0.014, 0.014, innerR * 1.92, 6));
    for (const bx of [-0.11, 0, 0.11]) {
      const bar = new THREE.Mesh(barGeo, mats.rustedSteel);
      bar.position.set(bx, 0, len * 0.18);
      culvert.add(bar);
    }

    group.add(culvert);
  };

  addCutSewerCulvert(2.15, -0.78, SLAB_HALF_Z, 0, 0.36, 0.27, 0.56);
  addCutSewerCulvert(SLAB_HALF_X, -0.82, -1.65, Math.PI / 2, 0.34, 0.25, 0.56);
  addCutSewerCulvert(-SLAB_HALF_X, -0.84, 1.45, -Math.PI / 2, 0.3, 0.22, 0.5);

  const addCutUtilityPipe = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    radius: number,
    mat: THREE.Material,
  ) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(x, y, z);
    pGroup.rotation.y = rotY;

    const cylGeo = disposables.track(new THREE.CylinderGeometry(radius, radius, 0.48, 16, 1, true));
    cylGeo.rotateX(Math.PI / 2);
    cylGeo.translate(0, 0, -0.04);
    const pipe = new THREE.Mesh(cylGeo, mat);
    pipe.castShadow = true;
    pGroup.add(pipe);

    const lipGeo = disposables.track(new THREE.TorusGeometry(radius, radius * 0.18, 8, 18));
    lipGeo.translate(0, 0, 0.19);
    pGroup.add(new THREE.Mesh(lipGeo, mat));

    const innerGeo = disposables.track(new THREE.CircleGeometry(radius * 0.85, 14));
    innerGeo.translate(0, 0, 0.16);
    pGroup.add(new THREE.Mesh(innerGeo, mats.darkVoid));

    group.add(pGroup);
  };

  addCutUtilityPipe(-2.85, -0.56, SLAB_HALF_Z, 0, 0.105, mats.rustedSteel);
  addCutUtilityPipe(-2.52, -0.68, SLAB_HALF_Z, 0, 0.068, mats.copperPipe);
  addCutUtilityPipe(-1.95, -0.42, SLAB_HALF_Z, 0, 0.055, mats.rustedSteel);

  addCutUtilityPipe(SLAB_HALF_X, -0.54, 1.95, Math.PI / 2, 0.095, mats.rustedSteel);
  addCutUtilityPipe(SLAB_HALF_X, -0.66, 2.28, Math.PI / 2, 0.062, mats.copperPipe);
  addCutUtilityPipe(SLAB_HALF_X, -0.44, 0.65, Math.PI / 2, 0.058, mats.rustedSteel);

  const brickGeo = disposables.track(new THREE.BoxGeometry(0.46, 0.18, 0.24));
  const embeddedSpots: [number, number, number, number][] = [
    [-4.2, -0.34, SLAB_HALF_Z + 0.01, 0.04],
    [-3.65, -0.52, SLAB_HALF_Z + 0.01, -0.06],
    [0.55, -0.48, SLAB_HALF_Z + 0.01, 0.08],
    [4.45, -0.64, SLAB_HALF_Z + 0.01, -0.05],
    [SLAB_HALF_X + 0.01, -0.36, -3.45, Math.PI / 2 + 0.05],
    [SLAB_HALF_X + 0.01, -0.58, 3.65, Math.PI / 2 - 0.04],
  ];
  const stoneInst = new THREE.InstancedMesh(brickGeo, mats.concrete, embeddedSpots.length);
  const stoneDummy = new THREE.Object3D();
  embeddedSpots.forEach(([bx, by, bz, bry], idx) => {
    stoneDummy.position.set(bx, by, bz);
    stoneDummy.rotation.set(0, bry, 0);
    stoneDummy.scale.set(
      0.75 + Math.abs(Math.sin(bx)) * 0.5,
      0.8 + Math.abs(Math.cos(bz)) * 0.4,
      1,
    );
    stoneDummy.updateMatrix();
    stoneInst.setMatrixAt(idx, stoneDummy.matrix);
  });
  stoneInst.instanceMatrix.needsUpdate = true;
  group.add(stoneInst);

  return group;
}

export function buildRoadMarkings(disposables: DisposableBag): THREE.Group {
  const group = new THREE.Group();
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 128;
  pCanvas.height = 256;
  const pCtx = pCanvas.getContext('2d');
  if (!pCtx) throw new Error('2D canvas unavailable');
  pCtx.fillStyle = '#9aa0a4';
  pCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 420; i++) {
    const x = (i * 73) % 128;
    const y = (i * 137) % 256;
    const r = 2 + (i % 7) * 2.1;
    pCtx.fillStyle = i % 3 === 0 ? 'rgba(20,22,25,0.68)' : 'rgba(56,54,50,0.42)';
    pCtx.beginPath();
    pCtx.arc(x, y, r, 0, Math.PI * 2);
    pCtx.fill();
  }
  pCtx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 160; i++) {
    const x = (i * 97) % 128;
    const y = (i * 193) % 256;
    const r = 3 + (i % 6) * 2.8;
    pCtx.fillStyle = 'rgba(0,0,0,0.55)';
    pCtx.beginPath();
    pCtx.arc(x, y, r, 0, Math.PI * 2);
    pCtx.fill();
  }
  const paintTex = disposables.track(new THREE.CanvasTexture(pCanvas));
  paintTex.colorSpace = THREE.SRGBColorSpace;
  paintTex.needsUpdate = true;

  const paintMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: paintTex,
      color: '#9ca09e',
      roughness: 0.86,
      metalness: 0.02,
      transparent: true,
      opacity: 0.44,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );

  const stripeGeos: THREE.BufferGeometry[] = [];
  const addStripe = (cx: number, cz: number, w: number, l: number, rotY = 0) => {
    const y = sampleStreetHeight(cx, cz);
    if (y < -0.025 || sampleSidewalkMask(cx, cz) > 0.25) return;
    const geo = new THREE.PlaneGeometry(w, l, 4, 8);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const ca = Math.cos(rotY);
    const sa = Math.sin(rotY);
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = cx + lx * ca - lz * sa;
      const wz = cz + lx * sa + lz * ca;
      pos.setXYZ(i, wx, sampleStreetHeight(wx, wz) + 0.009, wz);
    }
    geo.computeVertexNormals();
    stripeGeos.push(geo);
  };

  for (let x = -4.6; x <= 4.8; x += 2.2) {
    addStripe(x, 1.42, 1.05, 0.14, 0);
  }
  for (let z = -4.4; z <= 4.6; z += 2.2) {
    addStripe(1.35, z, 0.14, 1.05, 0);
  }
  for (let i = 0; i < 5; i++) {
    addStripe(-2.15, -0.35 + i * 0.64, 1.25, 0.34, 0);
  }

  if (stripeGeos.length > 0) {
    const merged = mergeGeometries(stripeGeos, false);
    for (const g of stripeGeos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(disposables.track(merged), paintMat);
      m.receiveShadow = true;
      group.add(m);
    }
  }

  return group;
}
