import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { hash3 } from './slab-math';

export interface JettyBuildResult {
  group: THREE.Group;
  bollardRopeAnchorWorld: THREE.Vector3;
  coiledRopePos: THREE.Vector3;
}

export function buildWeatheredTimberJetty(
  origin: [number, number, number],
  yaw: number,
  materials: {
    plankMat: THREE.Material;
    pilingMat: THREE.Material;
    ironMat: THREE.Material;
    ropeMat: THREE.Material;
    snowCapMat: THREE.Material;
    icicleMat: THREE.Material;
  },
  disposables: DisposableBag,
): JettyBuildResult {
  const group = new THREE.Group();
  group.position.set(...origin);
  group.rotation.y = yaw;

  const deckY = 0.34;
  const jettyLen = 2.68;
  const jettyW = 1.24;

  const stringerGeo = disposables.track(new THREE.BoxGeometry(jettyLen, 0.085, 0.095));
  for (const zOff of [-0.42, 0.42]) {
    const beam = new THREE.Mesh(stringerGeo, materials.pilingMat);
    beam.position.set(jettyLen * 0.5, deckY - 0.068, zOff);
    beam.castShadow = true;
    beam.receiveShadow = true;
    group.add(beam);
  }

  const braceGeo = disposables.track(new THREE.BoxGeometry(0.08, 0.075, jettyW - 0.14));
  for (const xPos of [0.35, 1.15, 1.95, 2.52]) {
    const brace = new THREE.Mesh(braceGeo, materials.pilingMat);
    brace.position.set(xPos, deckY - 0.125, 0);
    brace.castShadow = true;
    group.add(brace);
  }

  const pilingGeo = disposables.track(new THREE.CylinderGeometry(0.064, 0.074, 0.96, 24));
  for (const xPos of [0.35, 1.15, 1.95, 2.52]) {
    for (const zOff of [-0.52, 0.52]) {
      const piling = new THREE.Mesh(pilingGeo, materials.pilingMat);
      piling.position.set(xPos, deckY - 0.44, zOff);
      piling.rotation.z = (hash3(xPos, zOff, 1.2) - 0.5) * 0.05;
      piling.castShadow = true;
      piling.receiveShadow = true;
      group.add(piling);
    }
  }

  const plankCount = 16;
  const plankStep = jettyLen / plankCount;
  const nailGeo = disposables.track(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10));
  const nailMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < plankCount; i++) {
    const h1 = hash3(i, 3.1, 7.2);
    const h2 = hash3(i, 8.4, 2.5);
    const pW = plankStep * (0.82 + h1 * 0.08);
    const pL = jettyW + (h2 - 0.5) * 0.08;
    const pH = 0.044 + (h1 - 0.5) * 0.008;

    const pGeo = disposables.track(new THREE.BoxGeometry(pW, pH, pL));
    const plank = new THREE.Mesh(pGeo, materials.plankMat);
    const px = (i + 0.5) * plankStep;
    const pz = (h1 - 0.5) * 0.025;
    plank.position.set(px, deckY + (h2 - 0.5) * 0.006, pz);
    plank.rotation.y = (h1 - 0.5) * 0.028;
    plank.rotation.x = (h2 - 0.5) * 0.016;
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);

    for (const nz of [-0.46, -0.38, 0.38, 0.46]) {
      dummy.position.set(px + (h1 - 0.5) * 0.015, deckY + pH * 0.5 + 0.003, nz);
      dummy.rotation.set(0, h2 * Math.PI, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      nailMatrices.push(dummy.matrix.clone());
    }
  }

  const nailsInst = new THREE.InstancedMesh(nailGeo, materials.ironMat, nailMatrices.length);
  for (const [i, m] of nailMatrices.entries()) nailsInst.setMatrixAt(i, m);
  nailsInst.instanceMatrix.needsUpdate = true;
  group.add(nailsInst);

  const bollard = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.072, 0.082, 0.98, 28)),
    materials.pilingMat,
  );
  bollard.position.set(2.54, deckY - 0.16, 0.54);
  bollard.castShadow = true;
  bollard.receiveShadow = true;
  group.add(bollard);

  const cap = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.074, 24, 18)),
    materials.snowCapMat,
  );
  cap.scale.set(1.0, 0.38, 1.0);
  cap.position.set(2.54, deckY + 0.33, 0.54);
  group.add(cap);

  const wrapGeo = disposables.track(new THREE.TorusGeometry(0.082, 0.013, 14, 36));
  wrapGeo.rotateX(Math.PI / 2);
  for (let w = 0; w < 5; w++) {
    const wrap = new THREE.Mesh(wrapGeo, materials.ropeMat);
    wrap.position.set(2.54, deckY + 0.12 + w * 0.025, 0.54);
    wrap.rotation.z = (w % 2 === 0 ? 1 : -1) * 0.04;
    wrap.castShadow = true;
    group.add(wrap);
  }

  const coilLocal = new THREE.Vector3(1.82, deckY + 0.028, 0.28);
  for (let c = 0; c < 5; c++) {
    const cGeo = disposables.track(new THREE.TorusGeometry(0.068 + c * 0.022, 0.012, 14, 40));
    cGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(cGeo, materials.ropeMat);
    ring.position.set(coilLocal.x, coilLocal.y + (c % 2) * 0.008, coilLocal.z);
    ring.castShadow = true;
    ring.receiveShadow = true;
    group.add(ring);
  }

  const icicleGeo = disposables.track(new THREE.ConeGeometry(0.0055, 1.0, 10));
  icicleGeo.rotateX(Math.PI);
  icicleGeo.translate(0, -0.5, 0);
  const icicleMatrices: THREE.Matrix4[] = [];
  const jettyClusters: readonly [number, number, number][] = [
    [0.42, 1, 0.068],
    [0.47, 1, 0.044],
    [1.08, 1, 0.082],
    [1.14, 1, 0.052],
    [1.21, 1, 0.036],
    [1.86, 1, 0.074],
    [1.92, 1, 0.046],
    [2.44, 1, 0.064],
    [0.58, -1, 0.072],
    [0.64, -1, 0.045],
    [1.36, -1, 0.086],
    [1.42, -1, 0.054],
    [2.16, -1, 0.066],
    [2.22, -1, 0.042],
  ];
  for (const [idx, [ix, side, len]] of jettyClusters.entries()) {
    const h1 = hash3(idx * 5.1, 2.3, 9.7);
    const iz = side * (jettyW * 0.5 - 0.02);
    dummy.position.set(ix, deckY - 0.018, iz);
    dummy.rotation.set(0, h1 * Math.PI * 2, (h1 - 0.5) * 0.04);
    dummy.scale.set(0.65 + h1 * 0.45, len, 0.65 + h1 * 0.45);
    dummy.updateMatrix();
    icicleMatrices.push(dummy.matrix.clone());
  }
  const jettyIcicles = new THREE.InstancedMesh(
    icicleGeo,
    materials.icicleMat,
    icicleMatrices.length,
  );
  for (const [i, m] of icicleMatrices.entries()) jettyIcicles.setMatrixAt(i, m);
  jettyIcicles.instanceMatrix.needsUpdate = true;
  jettyIcicles.renderOrder = 5;
  group.add(jettyIcicles);

  group.updateMatrixWorld(true);
  const bollardRopeAnchorWorld = new THREE.Vector3(2.54, deckY + 0.21, 0.54).applyMatrix4(
    group.matrixWorld,
  );
  const coiledRopePos = coilLocal.clone().applyMatrix4(group.matrixWorld);

  return { group, bollardRopeAnchorWorld, coiledRopePos };
}

export interface StoneLanternParts {
  group: THREE.Group;
  candleFlame: THREE.Mesh;
  light: THREE.SpotLight;
  fireboxGlow: THREE.PointLight;
}

export function buildCarvedStoneLantern(
  graniteMat: THREE.Material,
  snowMat: THREE.Material,
  flameMat: THREE.Material,
  disposables: DisposableBag,
): StoneLanternParts {
  const group = new THREE.Group();

  const base1 = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.28, 0.34, 0.1, 6)),
    graniteMat,
  );
  base1.position.y = 0.05;
  const base2 = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.21, 0.26, 0.075, 6)),
    graniteMat,
  );
  base2.position.y = 0.135;

  const shaftProfile = [
    new THREE.Vector2(0.125, 0.0),
    new THREE.Vector2(0.105, 0.06),
    new THREE.Vector2(0.088, 0.28),
    new THREE.Vector2(0.112, 0.31),
    new THREE.Vector2(0.086, 0.34),
    new THREE.Vector2(0.095, 0.56),
    new THREE.Vector2(0.135, 0.62),
  ];
  const shaft = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(shaftProfile, 28)),
    graniteMat,
  );
  shaft.position.y = 0.17;

  const hearth = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.24, 0.15, 0.1, 6)),
    graniteMat,
  );
  hearth.position.y = 0.83;

  const mullionGeo = disposables.track(new THREE.CylinderGeometry(0.02, 0.022, 0.26, 6));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const m = new THREE.Mesh(mullionGeo, graniteMat);
    m.position.set(Math.cos(a) * 0.155, 1.01, Math.sin(a) * 0.155);
    m.castShadow = true;
    group.add(m);
  }

  const saucer = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.068, 0.052, 0.025, 24)),
    graniteMat,
  );
  saucer.position.y = 0.895;
  const candleFlame = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.042, 24, 18)),
    flameMat,
  );
  candleFlame.scale.set(0.85, 1.45, 0.85);
  candleFlame.position.y = 0.96;

  const roofProfile = [
    new THREE.Vector2(0.02, 0.25),
    new THREE.Vector2(0.12, 0.2),
    new THREE.Vector2(0.25, 0.12),
    new THREE.Vector2(0.4, 0.025),
    new THREE.Vector2(0.42, -0.022),
    new THREE.Vector2(0.18, -0.022),
  ];
  const roof = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(roofProfile, 6)),
    graniteMat,
  );
  roof.position.y = 1.16;

  const snowRoofProfile = [
    new THREE.Vector2(0.018, 0.275),
    new THREE.Vector2(0.118, 0.226),
    new THREE.Vector2(0.245, 0.145),
    new THREE.Vector2(0.365, 0.055),
    new THREE.Vector2(0.372, 0.032),
  ];
  const snowRoof = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(snowRoofProfile, 6)),
    snowMat,
  );
  snowRoof.position.y = 1.165;

  const finialProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.058, 0.02),
    new THREE.Vector2(0.048, 0.065),
    new THREE.Vector2(0.018, 0.125),
    new THREE.Vector2(0.0, 0.145),
  ];
  const finial = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(finialProfile, 28)),
    graniteMat,
  );
  finial.position.y = 1.4;

  for (const part of [base1, base2, shaft, hearth, saucer, roof, snowRoof, finial]) {
    part.castShadow = true;
    part.receiveShadow = true;
    group.add(part);
  }
  group.add(candleFlame);

  const light = new THREE.SpotLight('#ff9a36', 9.5, 6.8, 1.18, 0.72, 1.8);
  light.position.set(0, 1.07, 0);
  light.target.position.set(0, 0.0, 0);
  group.add(light, light.target);

  const fireboxGlow = new THREE.PointLight('#ff9430', 1.15, 2.2, 2.0);
  fireboxGlow.position.set(0, 0.94, 0);
  group.add(fireboxGlow);

  return { group, candleFlame, light, fireboxGlow };
}
