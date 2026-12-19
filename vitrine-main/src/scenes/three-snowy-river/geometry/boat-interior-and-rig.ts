import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { createTaperedBranchGeometry } from './slab-math';

export interface HeroBoatMaterials {
  cedarWood: THREE.Material;
  darkTrimWood: THREE.Material;
  forgedIron: THREE.Material;
  antiqueBrass: THREE.Material;
  bambooAwning: THREE.Material;
  indigoCurtain: THREE.Material;
  strawCloak: THREE.Material;
  bambooHat: THREE.Material;
  bambooRod: THREE.Material;
  lanternPaper: THREE.Material;
  ropeHemp: THREE.Material;
  celadonCeramic: THREE.Material;
  lacquerTray: THREE.Material;
  clayBrazier: THREE.Material;
  emberGlow: THREE.Material;
  crimsonSilk: THREE.Material;
  snowPillow?: THREE.Material;
}

export function addBoatInteriorProps(
  boatGroup: THREE.Group,
  materials: HeroBoatMaterials,
  disposables: DisposableBag,
): {
  brazierEmberMesh: THREE.Mesh;
  brazierLight: THREE.PointLight;
  steamOriginLocal: THREE.Vector3;
} {
  const tray = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.32, 0.016, 0.24)),
    materials.lacquerTray,
  );
  tray.position.set(-0.04, 0.078, 0.12);
  tray.rotation.y = -0.18;
  tray.receiveShadow = true;
  boatGroup.add(tray);

  const brazierProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.06, 0.0),
    new THREE.Vector2(0.076, 0.058),
    new THREE.Vector2(0.068, 0.115),
    new THREE.Vector2(0.08, 0.132),
    new THREE.Vector2(0.058, 0.132),
    new THREE.Vector2(0.05, 0.092),
  ];
  const brazier = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(brazierProfile, 36)),
    materials.clayBrazier,
  );
  brazier.position.set(-0.28, 0.07, 0.16);
  brazier.castShadow = true;
  brazier.receiveShadow = true;
  boatGroup.add(brazier);

  const brazierEmberMesh = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.046, 12, 8)),
    materials.emberGlow,
  );
  brazierEmberMesh.scale.set(1, 0.45, 1);
  brazierEmberMesh.position.set(-0.28, 0.174, 0.16);
  boatGroup.add(brazierEmberMesh);

  const brazierLight = new THREE.PointLight('#ff5a1c', 1.45, 0.95, 2.0);
  brazierLight.position.set(-0.28, 0.24, 0.16);
  boatGroup.add(brazierLight);

  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.034, 0.0),
    new THREE.Vector2(0.052, 0.045),
    new THREE.Vector2(0.046, 0.092),
    new THREE.Vector2(0.019, 0.122),
    new THREE.Vector2(0.026, 0.136),
  ];
  const winePot = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(potProfile, 32)),
    materials.celadonCeramic,
  );
  winePot.position.set(-0.28, 0.192, 0.16);
  winePot.castShadow = true;
  boatGroup.add(winePot);

  const steamOriginLocal = new THREE.Vector3(-0.28, 0.33, 0.16);

  const cupGeo = disposables.track(new THREE.CylinderGeometry(0.021, 0.013, 0.03, 12));
  const cup1 = new THREE.Mesh(cupGeo, materials.celadonCeramic);
  cup1.position.set(-0.08, 0.1, 0.14);
  const cup2 = new THREE.Mesh(cupGeo, materials.celadonCeramic);
  cup2.position.set(0.03, 0.1, 0.09);
  boatGroup.add(cup1, cup2);

  const blanket = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.28, 0.085, 0.2)),
    materials.indigoCurtain,
  );
  blanket.position.set(-0.34, 0.115, -0.18);
  blanket.rotation.y = 0.22;
  blanket.castShadow = true;
  blanket.receiveShadow = true;
  boatGroup.add(blanket);

  const creelProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.118, 0.075),
    new THREE.Vector2(0.108, 0.155),
    new THREE.Vector2(0.056, 0.215),
    new THREE.Vector2(0.074, 0.245),
  ];
  const creel = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(creelProfile, 34)),
    materials.bambooHat,
  );
  creel.position.set(-1.02, 0.078, 0.12);
  creel.rotation.z = 0.12;
  creel.castShadow = true;
  boatGroup.add(creel);

  for (let c = 0; c < 4; c++) {
    const coilGeo = disposables.track(new THREE.TorusGeometry(0.058 + c * 0.015, 0.0085, 7, 22));
    coilGeo.rotateX(Math.PI / 2);
    const coil = new THREE.Mesh(coilGeo, materials.ropeHemp);
    coil.position.set(-1.02, 0.072 + (c % 2) * 0.006, -0.14);
    boatGroup.add(coil);
  }

  const oarShaft = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.015, 0.018, 1.62, 8)),
    materials.darkTrimWood,
  );
  oarShaft.rotation.z = Math.PI / 2 - 0.05;
  oarShaft.position.set(-0.18, 0.29, -0.44);
  oarShaft.castShadow = true;
  const oarBlade = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.44, 0.014, 0.098)),
    materials.cedarWood,
  );
  oarBlade.position.set(-1.02, 0.33, -0.43);
  oarBlade.rotation.set(0.32, 0.05, -0.05);
  boatGroup.add(oarShaft, oarBlade);

  return { brazierEmberMesh, brazierLight, steamOriginLocal };
}

export function addBoatBowLanternCrane(
  boatGroup: THREE.Group,
  materials: HeroBoatMaterials,
  disposables: DisposableBag,
): {
  lanternPivot: THREE.Group;
  lanternCoreMesh: THREE.Mesh;
  lanternLight: THREE.PointLight;
} {
  const cranePts = [
    new THREE.Vector3(0.96, 0.26, -0.26),
    new THREE.Vector3(1.05, 0.78, -0.32),
    new THREE.Vector3(1.22, 1.08, -0.36),
    new THREE.Vector3(1.38, 1.04, -0.38),
  ];
  const craneMesh = new THREE.Mesh(
    disposables.track(createTaperedBranchGeometry(cranePts, 0.018, 0.011, 20, 8, 0.02)),
    materials.forgedIron,
  );
  craneMesh.castShadow = true;
  boatGroup.add(craneMesh);

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(1.38, 1.03, -0.38);
  boatGroup.add(lanternPivot);

  const cord = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.004, 0.004, 0.13, 6)),
    materials.forgedIron,
  );
  cord.position.y = -0.065;
  lanternPivot.add(cord);

  const capGeo = disposables.track(new THREE.CylinderGeometry(0.092, 0.125, 0.036, 6));
  const topCap = new THREE.Mesh(capGeo, materials.darkTrimWood);
  topCap.position.y = -0.14;
  const botCap = new THREE.Mesh(capGeo, materials.darkTrimWood);
  botCap.position.y = -0.39;
  botCap.rotation.x = Math.PI;
  const finial = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.02, 10, 8)),
    materials.antiqueBrass,
  );
  finial.position.y = -0.112;
  const brassCollar = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.098, 0.006, 6, 12)),
    materials.antiqueBrass,
  );
  brassCollar.rotation.x = Math.PI / 2;
  brassCollar.position.y = -0.156;
  const brassBaseRing = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.095, 0.006, 6, 12)),
    materials.antiqueBrass,
  );
  brassBaseRing.rotation.x = Math.PI / 2;
  brassBaseRing.position.y = -0.372;
  lanternPivot.add(topCap, botCap, finial, brassCollar, brassBaseRing);

  const ribGeo = disposables.track(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 6));
  const cornerBeadGeo = disposables.track(new THREE.SphereGeometry(0.011, 7, 6));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const rib = new THREE.Mesh(ribGeo, materials.darkTrimWood);
    rib.position.set(Math.cos(a) * 0.106, -0.265, Math.sin(a) * 0.106);
    const tipTop = new THREE.Mesh(cornerBeadGeo, materials.antiqueBrass);
    tipTop.position.set(Math.cos(a) * 0.122, -0.154, Math.sin(a) * 0.122);
    const tipBot = new THREE.Mesh(cornerBeadGeo, materials.antiqueBrass);
    tipBot.position.set(Math.cos(a) * 0.12, -0.376, Math.sin(a) * 0.12);
    lanternPivot.add(rib, tipTop, tipBot);
  }

  const lanternCoreMesh = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.098, 0.092, 0.22, 6)),
    materials.lanternPaper,
  );
  lanternCoreMesh.position.y = -0.265;
  lanternPivot.add(lanternCoreMesh);

  const tasselBead = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.013, 8, 8)),
    materials.antiqueBrass,
  );
  tasselBead.position.y = -0.415;
  const tasselKnot = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.012, 8, 8)),
    materials.crimsonSilk,
  );
  tasselKnot.position.y = -0.432;
  const strandGeo = disposables.track(new THREE.CylinderGeometry(0.0032, 0.002, 0.098, 5));
  for (let s = 0; s < 5; s++) {
    const sa = (s / 5) * Math.PI * 2;
    const strand = new THREE.Mesh(strandGeo, materials.crimsonSilk);
    strand.position.set(Math.cos(sa) * 0.007, -0.482, Math.sin(sa) * 0.007);
    strand.rotation.z = Math.cos(sa) * 0.08;
    strand.rotation.x = Math.sin(sa) * 0.08;
    lanternPivot.add(strand);
  }
  lanternPivot.add(tasselBead, tasselKnot);

  const lanternLight = new THREE.PointLight('#ff9c38', 6.4, 8.8, 1.75);
  lanternLight.position.set(0, -0.265, 0);
  lanternPivot.add(lanternLight);

  return { lanternPivot, lanternCoreMesh, lanternLight };
}
