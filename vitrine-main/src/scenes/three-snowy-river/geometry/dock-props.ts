import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';

export function buildFerrySignpostAndTools(
  materials: {
    timberMat: THREE.Material;
    signFaceMat: THREE.Material;
    ironMat: THREE.Material;
    bambooMat: THREE.Material;
    snowMat: THREE.Material;
  },
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();

  const post = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.044, 0.052, 1.48, 20)),
    materials.timberMat,
  );
  post.position.y = 0.72;
  post.castShadow = true;
  post.receiveShadow = true;
  group.add(post);

  const board = new THREE.Mesh(disposables.track(new THREE.BoxGeometry(0.86, 0.34, 0.042)), [
    materials.timberMat,
    materials.timberMat,
    materials.timberMat,
    materials.timberMat,
    materials.signFaceMat,
    materials.signFaceMat,
  ]);
  board.position.set(0, 1.24, 0.03);
  board.castShadow = true;
  board.receiveShadow = true;
  group.add(board);

  const trimGeo = disposables.track(new THREE.BoxGeometry(0.9, 0.032, 0.058));
  for (const ty of [1.07, 1.41]) {
    const trim = new THREE.Mesh(trimGeo, materials.timberMat);
    trim.position.set(0, ty, 0.03);
    group.add(trim);
  }
  const boltGeo = disposables.track(new THREE.CylinderGeometry(0.01, 0.01, 0.06, 10));
  boltGeo.rotateX(Math.PI / 2);
  for (const by of [1.14, 1.34]) {
    const bolt = new THREE.Mesh(boltGeo, materials.ironMat);
    bolt.position.set(0, by, 0.03);
    group.add(bolt);
  }

  const boardSnowGeo = disposables.track(new THREE.SphereGeometry(1, 24, 14));
  const bsPos = boardSnowGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bsPos.count; i++) {
    const ux = bsPos.getX(i);
    const uy = bsPos.getY(i);
    const uz = bsPos.getZ(i);
    const wave = Math.sin(ux * 3.8 + 0.4) * 0.008;
    bsPos.setXYZ(i, ux * 0.47, (uy > 0 ? uy ** 0.72 * 0.052 : uy * 0.018) + wave, uz * 0.058);
  }
  boardSnowGeo.computeVertexNormals();
  const boardSnow = new THREE.Mesh(boardSnowGeo, materials.snowMat);
  boardSnow.position.set(0, 1.435, 0.03);
  boardSnow.castShadow = true;
  group.add(boardSnow);

  const shovelGroup = new THREE.Group();
  shovelGroup.position.set(-0.24, 0.0, 0.2);
  shovelGroup.rotation.set(-0.26, 0.32, -0.14);
  const shovelShaft = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.015, 0.017, 1.08, 16)),
    materials.timberMat,
  );
  shovelShaft.position.y = 0.64;
  const shovelHandle = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 16)),
    materials.timberMat,
  );
  shovelHandle.rotation.z = Math.PI / 2;
  shovelHandle.position.y = 1.18;
  const shovelCollar = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.02, 0.022, 0.07, 14)),
    materials.ironMat,
  );
  shovelCollar.position.y = 0.28;
  const shovelBlade = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.24, 0.28, 0.018)),
    materials.ironMat,
  );
  shovelBlade.position.set(0, 0.14, 0.01);
  shovelShaft.castShadow = true;
  shovelBlade.castShadow = true;
  shovelGroup.add(shovelShaft, shovelHandle, shovelCollar, shovelBlade);
  group.add(shovelGroup);

  const poleGroup = new THREE.Group();
  poleGroup.position.set(0.56, 1.04, 0.14);
  poleGroup.rotation.set(-0.14, -0.08, 0.11);
  const pole = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.015, 0.02, 2.18, 16)),
    materials.bambooMat,
  );
  pole.castShadow = true;
  poleGroup.add(pole);
  const poleNodeGeo = disposables.track(new THREE.TorusGeometry(0.02, 0.0032, 8, 18));
  poleNodeGeo.rotateX(Math.PI / 2);
  for (let ni = -3; ni <= 3; ni++) {
    const nr = new THREE.Mesh(poleNodeGeo, materials.bambooMat);
    nr.position.y = ni * 0.3;
    nr.scale.setScalar(1.0 - (ni + 3) * 0.035);
    poleGroup.add(nr);
  }
  group.add(poleGroup);

  return group;
}

export function buildDocksideProps(
  materials: {
    timberMat: THREE.Material;
    ironMat: THREE.Material;
    bambooMat: THREE.Material;
    snowMat: THREE.Material;
  },
  disposables: DisposableBag,
): THREE.Group {
  const group = new THREE.Group();

  const bucket = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.135, 0.105, 0.26, 28)),
    materials.timberMat,
  );
  bucket.position.set(0, 0.13, 0);
  bucket.castShadow = true;
  bucket.receiveShadow = true;
  group.add(bucket);

  for (const [ry, rr] of [
    [0.06, 0.114],
    [0.2, 0.13],
  ] as const) {
    const hoop = new THREE.Mesh(
      disposables.track(new THREE.TorusGeometry(rr, 0.006, 12, 32)),
      materials.ironMat,
    );
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = ry;
    group.add(hoop);
  }
  const bail = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.13, 0.005, 10, 28, Math.PI)),
    materials.ironMat,
  );
  bail.position.y = 0.25;
  bail.rotation.x = 0.4;
  group.add(bail);

  const crate = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.36, 0.24, 0.26)),
    materials.timberMat,
  );
  crate.position.set(-0.34, 0.12, -0.08);
  crate.rotation.y = 0.28;
  crate.castShadow = true;
  crate.receiveShadow = true;
  group.add(crate);

  const crateSnow = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.18, 22, 14)),
    materials.snowMat,
  );
  crateSnow.scale.set(1.02, 0.19, 0.74);
  crateSnow.position.set(-0.34, 0.244, -0.08);
  crateSnow.rotation.y = 0.28;
  group.add(crateSnow);

  const creelProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.075, 0.0),
    new THREE.Vector2(0.125, 0.08),
    new THREE.Vector2(0.112, 0.165),
    new THREE.Vector2(0.058, 0.225),
    new THREE.Vector2(0.078, 0.258),
  ];
  const creel = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(creelProfile, 32)),
    materials.bambooMat,
  );
  creel.position.set(0.24, 0.0, -0.14);
  creel.rotation.z = -0.1;
  creel.castShadow = true;
  creel.receiveShadow = true;
  group.add(creel);

  return group;
}
