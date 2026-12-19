import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import {
  addCottageSweptRoofAndIcicles,
  buildChineseLatticeWindow,
  type RiversideCottageParts,
} from './cottage-roof';
import { hash3 } from './slab-math';

export type { RiversideCottageParts };

export function buildRiversideSnowCottage(
  materials: {
    timberMat: THREE.Material;
    darkTrimMat: THREE.Material;
    stoneMat: THREE.Material;
    clayTileMat: THREE.Material;
    windowGlowMat: THREE.Material;
    lanternPaperMat: THREE.Material;
    barkMat: THREE.Material;
    splitWoodMat: THREE.Material;
    ironMat: THREE.Material;
    snowMat: THREE.Material;
    icicleMat: THREE.Material;
  },
  disposables: DisposableBag,
): RiversideCottageParts {
  const group = new THREE.Group();
  const bodyW = 2.08;
  const bodyD = 1.48;
  const plinthH = 0.28;
  const wallH = 1.12;
  const eaveY = plinthH + wallH;
  const ridgeY = eaveY + 0.64;

  const plinth = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(bodyW + 0.14, plinthH + 0.34, bodyD + 0.14)),
    materials.stoneMat,
  );
  plinth.position.set(0, (plinthH - 0.34) * 0.5, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const wallBox = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(bodyW, wallH, bodyD)),
    materials.timberMat,
  );
  wallBox.position.set(0, plinthH + wallH * 0.5, 0);
  wallBox.castShadow = true;
  wallBox.receiveShadow = true;
  group.add(wallBox);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-bodyD * 0.5, 0);
  gableShape.lineTo(bodyD * 0.5, 0);
  gableShape.lineTo(0, ridgeY - eaveY);
  gableShape.closePath();
  const gableGeo = disposables.track(
    new THREE.ExtrudeGeometry(gableShape, { depth: bodyW - 0.02, bevelEnabled: false }),
  );
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-(bodyW - 0.02) * 0.5, eaveY - 0.01, 0);
  const gableMesh = new THREE.Mesh(gableGeo, materials.timberMat);
  gableMesh.castShadow = true;
  gableMesh.receiveShadow = true;
  group.add(gableMesh);

  const postGeo = disposables.track(new THREE.BoxGeometry(0.082, wallH + 0.08, 0.082));
  for (const px of [-bodyW * 0.5, 0.02, bodyW * 0.5]) {
    for (const pz of [-bodyD * 0.5, bodyD * 0.5]) {
      const post = new THREE.Mesh(postGeo, materials.darkTrimMat);
      post.position.set(px, plinthH + wallH * 0.5, pz);
      post.castShadow = true;
      group.add(post);
    }
  }
  const frontBeamGeo = disposables.track(new THREE.BoxGeometry(bodyW + 0.14, 0.072, 0.076));
  for (const pz of [-bodyD * 0.5, bodyD * 0.5]) {
    for (const by of [plinthH + 0.03, eaveY - 0.03]) {
      const beam = new THREE.Mesh(frontBeamGeo, materials.darkTrimMat);
      beam.position.set(0, by, pz);
      beam.castShadow = true;
      group.add(beam);
    }
  }
  const sideBeamGeo = disposables.track(new THREE.BoxGeometry(0.076, 0.072, bodyD + 0.14));
  for (const px of [-bodyW * 0.5, bodyW * 0.5]) {
    const beam = new THREE.Mesh(sideBeamGeo, materials.darkTrimMat);
    beam.position.set(px, eaveY - 0.03, 0);
    beam.castShadow = true;
    group.add(beam);
  }

  addCottageSweptRoofAndIcicles(
    group,
    { bodyW, bodyD, eaveY, ridgeY },
    {
      darkTrimMat: materials.darkTrimMat,
      clayTileMat: materials.clayTileMat,
      snowMat: materials.snowMat,
      icicleMat: materials.icicleMat,
    },
    disposables,
  );

  const doorX = -0.34;
  const doorW = 0.62;
  const doorH = 0.96;
  const doorFrame = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(doorW + 0.09, doorH + 0.06, 0.06)),
    materials.darkTrimMat,
  );
  doorFrame.position.set(doorX, plinthH + doorH * 0.5, bodyD * 0.5 + 0.015);
  group.add(doorFrame);

  for (const side of [-1, 1]) {
    const leaf = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(doorW * 0.48, doorH - 0.02, 0.032)),
      materials.timberMat,
    );
    leaf.position.set(doorX + side * (doorW * 0.245), plinthH + doorH * 0.5, bodyD * 0.5 + 0.03);
    leaf.castShadow = true;
    group.add(leaf);

    const ring = new THREE.Mesh(
      disposables.track(new THREE.TorusGeometry(0.022, 0.005, 6, 12)),
      materials.ironMat,
    );
    ring.position.set(doorX + side * 0.055, plinthH + doorH * 0.46, bodyD * 0.5 + 0.055);
    group.add(ring);
  }
  const transomGlow = new THREE.Mesh(
    disposables.track(new THREE.PlaneGeometry(doorW - 0.08, 0.14)),
    materials.windowGlowMat,
  );
  transomGlow.position.set(doorX, plinthH + doorH - 0.12, bodyD * 0.5 + 0.05);
  group.add(transomGlow);

  const stoopSteps = [
    { w: 0.88, d: 0.36, topY: plinthH + 0.01, z: bodyD * 0.5 + 0.2 },
    { w: 0.94, d: 0.3, topY: plinthH - 0.12, z: bodyD * 0.5 + 0.44 },
    { w: 1.0, d: 0.28, topY: plinthH - 0.25, z: bodyD * 0.5 + 0.66 },
  ];
  const stoopBaseY = -0.32;
  for (const s of stoopSteps) {
    const treadH = 0.052;
    const riserTop = s.topY - treadH;
    const riserH = Math.max(0.08, riserTop - stoopBaseY);
    const riser = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(s.w - 0.04, riserH, s.d - 0.03)),
      materials.stoneMat,
    );
    riser.position.set(doorX, stoopBaseY + riserH * 0.5, s.z - 0.015);
    riser.castShadow = true;
    riser.receiveShadow = true;

    const tread = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(s.w, treadH, s.d + 0.025)),
      materials.timberMat,
    );
    tread.position.set(doorX, s.topY - treadH * 0.5, s.z);
    tread.castShadow = true;
    tread.receiveShadow = true;

    group.add(riser, tread);
  }

  const frontWin = buildChineseLatticeWindow(
    0.66,
    0.56,
    materials.darkTrimMat,
    materials.windowGlowMat,
    disposables,
  );
  frontWin.position.set(0.52, plinthH + 0.62, bodyD * 0.5 + 0.01);
  group.add(frontWin);

  const rightWin = buildChineseLatticeWindow(
    0.72,
    0.54,
    materials.darkTrimMat,
    materials.windowGlowMat,
    disposables,
  );
  rightWin.position.set(bodyW * 0.5 + 0.01, plinthH + 0.62, 0.04);
  rightWin.rotation.y = Math.PI / 2;
  group.add(rightWin);

  const eaveLanternPivot = new THREE.Group();
  eaveLanternPivot.position.set(doorX + 0.42, eaveY - 0.06, bodyD * 0.5 + 0.28);
  group.add(eaveLanternPivot);

  const eCord = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6)),
    materials.ironMat,
  );
  eCord.position.y = -0.06;
  const eCap = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.055, 0.072, 0.024, 6)),
    materials.darkTrimMat,
  );
  eCap.position.y = -0.125;
  const eCore = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.058, 0.054, 0.145, 6)),
    materials.lanternPaperMat,
  );
  eCore.position.y = -0.205;
  const eBot = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.064, 0.048, 0.022, 6)),
    materials.darkTrimMat,
  );
  eBot.position.y = -0.285;
  eaveLanternPivot.add(eCord, eCap, eCore, eBot);

  const porchLight = new THREE.PointLight('#ff9a38', 3.4, 5.2, 1.8);
  porchLight.position.set(doorX + 0.38, plinthH + 0.78, bodyD * 0.5 + 0.52);
  group.add(porchLight);

  const windowLight = new THREE.PointLight('#ff9e3c', 2.4, 4.4, 1.9);
  windowLight.position.set(bodyW * 0.5 + 0.42, plinthH + 0.64, 0.08);
  group.add(windowLight);

  const chimX = -0.66;
  const chimZ = -0.28;
  const chimney = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.32, 0.88, 0.32)),
    materials.stoneMat,
  );
  chimney.position.set(chimX, ridgeY - 0.06, chimZ);
  chimney.castShadow = true;
  chimney.receiveShadow = true;
  group.add(chimney);

  const chimneyRim = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.38, 0.075, 0.38)),
    materials.stoneMat,
  );
  chimneyRim.position.set(chimX, ridgeY + 0.38, chimZ);
  chimneyRim.castShadow = true;
  group.add(chimneyRim);

  const chimneyFlue = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.22, 0.03, 0.22)),
    materials.darkTrimMat,
  );
  chimneyFlue.position.set(chimX, ridgeY + 0.415, chimZ);
  group.add(chimneyFlue);
  const chimneyTopLocal = new THREE.Vector3(chimX, ridgeY + 0.46, chimZ);

  const logGeo = disposables.track(new THREE.CylinderGeometry(0.052, 0.056, 0.46, 18));
  logGeo.rotateZ(Math.PI / 2);
  const logMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let row = 0; row < 3; row++) {
    const cols = 5 - (row % 2);
    for (let col = 0; col < cols; col++) {
      const h1 = hash3(row * 7, col * 11, 2.3);
      const lx = bodyW * 0.5 + 0.22 + (h1 - 0.5) * 0.04;
      const ly = 0.08 + row * 0.095;
      const lz = -0.42 + (col + (row % 2) * 0.45) * 0.145 + (h1 - 0.5) * 0.02;
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(h1 * Math.PI * 2, (h1 - 0.5) * 0.07, (h1 - 0.5) * 0.05);
      dummy.scale.set(0.92 + h1 * 0.16, 0.85 + h1 * 0.22, 0.85 + h1 * 0.22);
      dummy.updateMatrix();
      logMatrices.push(dummy.matrix.clone());
    }
  }
  const logsInst = new THREE.InstancedMesh(logGeo, materials.splitWoodMat, logMatrices.length);
  for (const [i, m] of logMatrices.entries()) logsInst.setMatrixAt(i, m);
  logsInst.instanceMatrix.needsUpdate = true;
  logsInst.castShadow = true;
  logsInst.receiveShadow = true;
  group.add(logsInst);

  const woodBase = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.54, 0.3, 0.88)),
    materials.stoneMat,
  );
  woodBase.position.set(bodyW * 0.5 + 0.22, -0.1, -0.05);
  woodBase.castShadow = true;
  woodBase.receiveShadow = true;
  group.add(woodBase);

  const stumpX = bodyW * 0.5 + 0.36;
  const stumpZ = bodyD * 0.5 + 0.12;
  const stump = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.15, 0.19, 0.58, 28)),
    materials.barkMat,
  );
  stump.position.set(stumpX, 0.03, stumpZ);
  stump.castShadow = true;
  stump.receiveShadow = true;
  group.add(stump);

  const stumpTop = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.145, 0.145, 0.014, 28)),
    materials.splitWoodMat,
  );
  stumpTop.position.set(stumpX, 0.32, stumpZ);
  group.add(stumpTop);

  const axeGroup = new THREE.Group();
  axeGroup.position.set(stumpX - 0.02, 0.35, stumpZ);
  axeGroup.rotation.set(0.15, 0.45, -0.5);
  const axeHead = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.135, 0.08, 0.024)),
    materials.ironMat,
  );
  const axeHandle = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.014, 0.017, 0.42, 8)),
    materials.splitWoodMat,
  );
  axeHandle.position.set(-0.02, 0.18, 0);
  axeHead.castShadow = true;
  axeHandle.castShadow = true;
  axeGroup.add(axeHead, axeHandle);
  group.add(axeGroup);

  return {
    group,
    chimneyTopLocal,
    porchLight,
    windowLight,
    eaveLanternPivot,
  };
}
