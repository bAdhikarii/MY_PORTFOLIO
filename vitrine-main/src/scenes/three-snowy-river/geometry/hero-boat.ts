import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import {
  buildAwningSnowCapGeometry,
  buildClinkerSkiffHullGeometry,
  buildDetailedAwningGeometry,
} from './boat-hull-geometry';
import {
  addBoatBowLanternCrane,
  addBoatInteriorProps,
  type HeroBoatMaterials,
} from './boat-interior-and-rig';
import { buildGiantPandaAngler } from './panda-angler';
import { createTaperedBranchGeometry } from './slab-math';

export type { HeroBoatMaterials };

export interface HeroBoatParts {
  boatGroup: THREE.Group;
  lanternPivot: THREE.Group;
  lanternCoreMesh: THREE.Mesh;
  lanternLight: THREE.PointLight;
  brazierEmberMesh: THREE.Mesh;
  brazierLight: THREE.PointLight;
  steamOriginLocal: THREE.Vector3;
  bowRingLocal: THREE.Vector3;
  rodPivot: THREE.Group;
  rodTipInPivot: THREE.Vector3;
  lineMesh: THREE.Mesh;
  bobberMesh: THREE.Mesh;
  baitPivot: THREE.Group;
  pandaHead: THREE.Object3D | null;
  hitProxy: THREE.Mesh;
}

export function buildHeroBoatAndAngler(
  materials: HeroBoatMaterials,
  disposables: DisposableBag,
): HeroBoatParts {
  const boatGroup = new THREE.Group();

  const hullMesh = new THREE.Mesh(
    disposables.track(buildClinkerSkiffHullGeometry()),
    materials.cedarWood,
  );
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  boatGroup.add(hullMesh);

  for (const side of [-1, 1]) {
    const gunwalePts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const t = u * 2 - 1;
      const x = t * 1.37;
      const halfBeam = 0.47 * Math.max(0.22, Math.sin(u * Math.PI) ** 0.54);
      const sheer = 0.19 * t * t + (t > 0 ? 0.11 * t * t * t : 0.055 * t * t);
      gunwalePts.push(new THREE.Vector3(x, 0.235 + sheer, side * halfBeam * 1.01));
    }
    const gMesh = new THREE.Mesh(
      disposables.track(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gunwalePts), 52, 0.024, 14, false),
      ),
      materials.darkTrimWood,
    );
    gMesh.castShadow = true;
    gMesh.receiveShadow = true;
    boatGroup.add(gMesh);
  }

  for (let r = 0; r < 13; r++) {
    const u = 0.12 + (r / 12) * 0.76;
    const t = u * 2 - 1;
    const x = t * 1.37;
    const halfBeam = 0.44 * Math.max(0.24, Math.sin(u * Math.PI) ** 0.54);
    const keelLift = 0.16 * t * t;
    const sheer = 0.19 * t * t + (t > 0 ? 0.11 * t * t * t : 0.055 * t * t);
    const ribPts = [
      new THREE.Vector3(x, 0.22 + sheer, -halfBeam * 0.94),
      new THREE.Vector3(x, 0.045 + keelLift * 0.8, -halfBeam * 0.46),
      new THREE.Vector3(x, -0.02 + keelLift, 0),
      new THREE.Vector3(x, 0.045 + keelLift * 0.8, halfBeam * 0.46),
      new THREE.Vector3(x, 0.22 + sheer, halfBeam * 0.94),
    ];
    const ribMesh = new THREE.Mesh(
      disposables.track(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 24, 0.011, 10, false),
      ),
      materials.darkTrimWood,
    );
    ribMesh.receiveShadow = true;
    boatGroup.add(ribMesh);
  }

  const slatGeo = disposables.track(new THREE.BoxGeometry(1.66, 0.022, 0.042));
  for (let s = -4; s <= 4; s++) {
    const slat = new THREE.Mesh(slatGeo, materials.cedarWood);
    slat.position.set(0.0, 0.058, s * 0.048);
    slat.receiveShadow = true;
    boatGroup.add(slat);
  }

  const sternBenchGeo = disposables.track(new THREE.BoxGeometry(0.21, 0.036, 0.66));
  const sternBench = new THREE.Mesh(sternBenchGeo, materials.cedarWood);
  sternBench.position.set(-0.76, 0.23, 0);
  sternBench.castShadow = true;
  sternBench.receiveShadow = true;

  const bowBenchTopY = 0.233;
  const bowBenchShape = new THREE.Shape();
  bowBenchShape.moveTo(0.46, -0.35);
  bowBenchShape.lineTo(0.88, -0.205);
  bowBenchShape.lineTo(0.88, 0.205);
  bowBenchShape.lineTo(0.46, 0.35);
  bowBenchShape.closePath();
  const bowBenchGeo = disposables.track(
    new THREE.ExtrudeGeometry(bowBenchShape, {
      depth: 0.036,
      bevelEnabled: false,
    }),
  );
  // RotateX(+PI/2) maps local (x, y, z) -> (x, -z, y), so z in [0, 0.036] -> y in [0, -0.036].
  bowBenchGeo.rotateX(Math.PI / 2);
  const bowBench = new THREE.Mesh(bowBenchGeo, materials.cedarWood);
  bowBench.position.set(0, bowBenchTopY, 0);
  bowBench.castShadow = true;
  bowBench.receiveShadow = true;

  const benchSupportGeo = disposables.track(new THREE.BoxGeometry(0.055, 0.148, 0.048));
  for (const sz of [-0.165, 0.165]) {
    const sup = new THREE.Mesh(benchSupportGeo, materials.darkTrimWood);
    sup.position.set(0.64, 0.132, sz);
    sup.castShadow = true;
    sup.receiveShadow = true;
    boatGroup.add(sup);
  }

  const cushionGroup = new THREE.Group();
  cushionGroup.position.set(0.63, bowBenchTopY, 0.02);
  const cushionCore = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.155, 0.162, 0.036, 32)),
    materials.bambooHat,
  );
  cushionCore.position.y = 0.018;
  cushionCore.castShadow = true;
  cushionCore.receiveShadow = true;
  cushionGroup.add(cushionCore);
  const cushionEdge = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.153, 0.018, 12, 32)),
    materials.strawCloak,
  );
  cushionEdge.rotation.x = Math.PI / 2;
  cushionEdge.position.y = 0.018;
  cushionEdge.castShadow = true;
  cushionEdge.receiveShadow = true;
  cushionGroup.add(cushionEdge);
  boatGroup.add(cushionGroup);

  const bowDeck = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.38, 0.032, 0.36)),
    materials.cedarWood,
  );
  bowDeck.position.set(1.08, 0.32, 0);
  bowDeck.rotation.z = 0.16;
  bowDeck.receiveShadow = true;

  const transomGeo = disposables.track(new THREE.BoxGeometry(0.045, 0.25, 0.25));
  const bowTransom = new THREE.Mesh(transomGeo, materials.darkTrimWood);
  bowTransom.position.set(1.34, 0.36, 0);
  bowTransom.rotation.z = -0.36;
  const sternTransom = new THREE.Mesh(transomGeo, materials.darkTrimWood);
  sternTransom.position.set(-1.34, 0.3, 0);
  sternTransom.rotation.z = 0.34;

  const bowRingLocal = new THREE.Vector3(-1.36, 0.34, 0.0);
  const bowRing = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.032, 0.007, 8, 16)),
    materials.forgedIron,
  );
  bowRing.position.copy(bowRingLocal);
  bowRing.rotation.y = Math.PI / 2;
  boatGroup.add(sternBench, bowBench, bowDeck, bowTransom, sternTransom, bowRing);

  const awningGroup = new THREE.Group();
  awningGroup.position.set(-0.28, 0, 0);
  boatGroup.add(awningGroup);

  const awningMesh = new THREE.Mesh(
    disposables.track(buildDetailedAwningGeometry()),
    materials.bambooAwning,
  );
  awningMesh.castShadow = true;
  awningMesh.receiveShadow = true;
  awningGroup.add(awningMesh);

  if (materials.snowPillow) {
    const awningSnowMesh = new THREE.Mesh(
      disposables.track(buildAwningSnowCapGeometry()),
      materials.snowPillow,
    );
    awningSnowMesh.castShadow = true;
    awningSnowMesh.receiveShadow = true;
    awningGroup.add(awningSnowMesh);
  }

  for (const xPos of [-0.5, -0.31, -0.11, 0.09, 0.28, 0.46]) {
    const hoopPts: THREE.Vector3[] = [];
    for (let ia = 0; ia <= 18; ia++) {
      const a = (ia / 18 - 0.5) * Math.PI * 1.07;
      hoopPts.push(new THREE.Vector3(xPos, 0.225 + Math.cos(a) * 0.474, Math.sin(a) * 0.44));
    }
    const hoop = new THREE.Mesh(
      disposables.track(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hoopPts), 36, 0.015, 14, false),
      ),
      materials.darkTrimWood,
    );
    hoop.castShadow = true;
    awningGroup.add(hoop);
  }

  const sideRailGeo = disposables.track(new THREE.CylinderGeometry(0.011, 0.011, 1.0, 14));
  sideRailGeo.rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    for (const [hOff, zOff] of [
      [0.295, 0.43],
      [0.44, 0.402],
    ] as const) {
      const rail = new THREE.Mesh(sideRailGeo, materials.darkTrimWood);
      rail.position.set(-0.02, hOff, side * zOff);
      awningGroup.add(rail);
    }

    const curtainRoll = new THREE.Mesh(
      disposables.track(new THREE.CylinderGeometry(0.036, 0.038, 0.94, 12)),
      materials.indigoCurtain,
    );
    curtainRoll.rotation.z = Math.PI / 2;
    curtainRoll.position.set(-0.02, 0.255, side * 0.448);
    curtainRoll.castShadow = true;
    awningGroup.add(curtainRoll);

    const tieGeo = disposables.track(new THREE.TorusGeometry(0.04, 0.005, 6, 14));
    tieGeo.rotateY(Math.PI / 2);
    for (const tx of [-0.36, -0.02, 0.32]) {
      const tie = new THREE.Mesh(tieGeo, materials.ropeHemp);
      tie.position.set(tx, 0.255, side * 0.448);
      awningGroup.add(tie);
    }
  }

  const { brazierEmberMesh, brazierLight, steamOriginLocal } = addBoatInteriorProps(
    boatGroup,
    materials,
    disposables,
  );

  const rodPts = [
    new THREE.Vector3(0.81, 0.455, 0.03),
    new THREE.Vector3(1.28, 0.94, 0.14),
    new THREE.Vector3(1.82, 1.24, 0.26),
    new THREE.Vector3(2.34, 1.22, 0.38),
    new THREE.Vector3(2.74, 0.98, 0.48),
  ];
  const rodCurve = new THREE.CatmullRomCurve3(rodPts);

  const rodPivotPos = new THREE.Vector3(0.84, 0.485, 0.036);
  const rodPivot = new THREE.Group();
  rodPivot.position.copy(rodPivotPos);
  boatGroup.add(rodPivot);

  const rodPtsInPivot = rodPts.map((p) => p.clone().sub(rodPivotPos));
  const rodTipInPivot = rodPtsInPivot[rodPtsInPivot.length - 1]!.clone();
  const rodMesh = new THREE.Mesh(
    disposables.track(createTaperedBranchGeometry(rodPtsInPivot, 0.015, 0.0042, 32, 8, 0.02)),
    materials.bambooRod,
  );
  rodMesh.castShadow = true;
  rodPivot.add(rodMesh);

  const pandaOrigin = new THREE.Vector3(0.63, 0.264, 0.02);
  const rodLowerGripLocal = rodCurve.getPointAt(0.014).sub(pandaOrigin);
  const rodUpperGripLocal = rodCurve.getPointAt(0.044).sub(pandaOrigin);
  const pandaAngler = buildGiantPandaAngler(
    {
      strawCloak: materials.strawCloak,
      bambooHat: materials.bambooHat,
      darkTrimWood: materials.darkTrimWood,
      ropeHemp: materials.ropeHemp,
    },
    rodLowerGripLocal,
    rodUpperGripLocal,
    bowBenchTopY - pandaOrigin.y,
    disposables,
  );
  pandaAngler.position.copy(pandaOrigin);
  boatGroup.add(pandaAngler);
  const pandaHead = pandaAngler.getObjectByName('panda-head') ?? null;

  const nodeGeo = disposables.track(new THREE.TorusGeometry(0.012, 0.0032, 6, 12));
  for (const frac of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84]) {
    const pt = rodCurve.getPointAt(frac).sub(rodPivotPos);
    const tangent = rodCurve.getTangentAt(frac);
    const ring = new THREE.Mesh(nodeGeo, materials.darkTrimWood);
    ring.position.copy(pt);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
    ring.scale.setScalar(1.06 - frac * 0.58);
    rodPivot.add(ring);
  }

  const lineMesh = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.0022, 0.0022, 1.0, 5)),
    disposables.track(
      new THREE.MeshBasicMaterial({ color: '#dce6f2', transparent: true, opacity: 0.74 }),
    ),
  );
  lineMesh.renderOrder = 5;
  boatGroup.add(lineMesh);

  const bobberMesh = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.015, 0.019, 0.098, 12)),
    disposables.track(
      new THREE.MeshStandardMaterial({
        color: '#e6392c',
        emissive: '#80150c',
        emissiveIntensity: 0.68,
        roughness: 0.24,
      }),
    ),
  );
  bobberMesh.position.set(2.8, 0.015, 0.52);
  boatGroup.add(bobberMesh);

  const baitPivot = new THREE.Group();
  baitPivot.position.set(0, -0.045, 0);
  bobberMesh.add(baitPivot);

  const subLineMat = disposables.track(
    new THREE.MeshBasicMaterial({ color: '#cfdbe8', transparent: true, opacity: 0.72 }),
  );
  const subLine = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.0022, 0.0018, 0.13, 5)),
    subLineMat,
  );
  subLine.position.y = -0.065;
  baitPivot.add(subLine);

  const sinker = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.0075, 8, 6)),
    materials.forgedIron,
  );
  sinker.position.y = -0.075;
  baitPivot.add(sinker);

  const hookPts = [
    new THREE.Vector3(0, -0.115, 0),
    new THREE.Vector3(0, -0.145, 0),
    new THREE.Vector3(0.012, -0.155, 0),
    new THREE.Vector3(0.02, -0.138, 0),
  ];
  const hookMesh = new THREE.Mesh(
    disposables.track(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hookPts), 10, 0.0024, 5, false),
    ),
    materials.antiqueBrass,
  );
  baitPivot.add(hookMesh);

  const baitPellet = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.016, 10, 8)),
    disposables.track(
      new THREE.MeshStandardMaterial({
        color: '#f2b8a2',
        emissive: '#d87654',
        emissiveIntensity: 0.45,
        roughness: 0.48,
      }),
    ),
  );
  baitPellet.scale.set(1.15, 0.85, 0.9);
  baitPellet.position.set(0.01, -0.148, 0);
  baitPivot.add(baitPellet);

  const { lanternPivot, lanternCoreMesh, lanternLight } = addBoatBowLanternCrane(
    boatGroup,
    materials,
    disposables,
  );

  const hitProxy = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(3.1, 1.48, 1.3)),
    disposables.track(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hitProxy.position.set(0.12, 0.58, 0);
  boatGroup.add(hitProxy);

  return {
    boatGroup,
    lanternPivot,
    lanternCoreMesh,
    lanternLight,
    brazierEmberMesh,
    brazierLight,
    steamOriginLocal,
    bowRingLocal,
    rodPivot,
    rodTipInPivot,
    lineMesh,
    bobberMesh,
    baitPivot,
    pandaHead,
    hitProxy,
  };
}
