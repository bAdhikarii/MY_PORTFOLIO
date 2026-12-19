import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';

export interface TankDetailMaterials {
  readonly gunmetalMat: THREE.MeshStandardMaterial;
  readonly brushedSteelMat: THREE.MeshStandardMaterial;
  readonly rubberMat: THREE.MeshStandardMaterial;
  readonly tarpOliveMat: THREE.MeshStandardMaterial;
  readonly burlapPackMat: THREE.MeshStandardMaterial;
  readonly jerrycanMat: THREE.MeshStandardMaterial;
  readonly brassMat: THREE.MeshStandardMaterial;
  readonly woodHandleMat: THREE.MeshStandardMaterial;
  readonly periscopeGlassMat: THREE.MeshPhysicalMaterial;
  readonly tailLightMat: THREE.MeshBasicMaterial;
  readonly boreVoidMat: THREE.MeshBasicMaterial;
}

/**
 * Dedicated non-vertexColors PBR materials so procedural detail geometries
 * without a `color` attribute never black-out in WebGPU.
 */
export function createTankDetailMaterials(
  pbr: {
    rustedSteelPBR: { map: THREE.Texture; normalMap: THREE.Texture };
    burlapPBR: { map: THREE.Texture; normalMap: THREE.Texture };
  },
  disposables: DisposableBag,
): TankDetailMaterials {
  const gunmetalMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: pbr.rustedSteelPBR.map,
      normalMap: pbr.rustedSteelPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: '#343b42',
      roughness: 0.44,
      metalness: 0.74,
    }),
  );
  const brushedSteelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#727a82',
      roughness: 0.32,
      metalness: 0.88,
    }),
  );
  const rubberMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#1b1d20',
      roughness: 0.88,
      metalness: 0.06,
    }),
  );
  const tarpOliveMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: pbr.burlapPBR.map,
      normalMap: pbr.burlapPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#434d38',
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  const burlapPackMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: pbr.burlapPBR.map,
      normalMap: pbr.burlapPBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      color: '#7c725a',
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const jerrycanMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#36412e',
      roughness: 0.52,
      metalness: 0.42,
    }),
  );
  const brassMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#c9a13e',
      roughness: 0.3,
      metalness: 0.92,
    }),
  );
  const woodHandleMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#6e4f33',
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const periscopeGlassMat = disposables.track(
    new THREE.MeshPhysicalMaterial({
      color: '#14443a',
      emissive: '#0e322a',
      emissiveIntensity: 0.6,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    }),
  );
  const tailLightMat = disposables.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.22, 0.12) }),
  );
  const boreVoidMat = disposables.track(new THREE.MeshBasicMaterial({ color: '#030304' }));

  return {
    gunmetalMat,
    brushedSteelMat,
    rubberMat,
    tarpOliveMat,
    burlapPackMat,
    jerrycanMat,
    brassMat,
    woodHandleMat,
    periscopeGlassMat,
    tailLightMat,
    boreVoidMat,
  };
}

export function attachHullDetails(
  tankRoot: THREE.Group,
  hullSuspGroup: THREE.Group,
  mats: TankDetailMaterials,
  disposables: DisposableBag,
): void {
  const { gunmetalMat, brushedSteelMat, rubberMat, woodHandleMat, tailLightMat, boreVoidMat } =
    mats;

  const boltGeo = disposables.track(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 6));
  const boltPositions: [number, number, number, number][] = [];
  const hingeGeo = disposables.track(new THREE.BoxGeometry(0.032, 0.052, 0.082));
  const seamGeo = disposables.track(new THREE.BoxGeometry(0.018, 0.44, 0.016));

  const hingeMatrices: THREE.Matrix4[] = [];
  const seamMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const side of [-1, 1]) {
    for (let zi = 0; zi < 16; zi++) {
      const z = -2.12 + zi * 0.285;
      const isFrontSkirt = z > 0.65;
      const topX = side * (isFrontSkirt ? 1.366 : 1.304);
      const lowX = side * (isFrontSkirt ? 1.326 : 1.288);
      boltPositions.push([topX, 0.91, z, Math.PI / 2]);
      boltPositions.push([lowX, 0.51, z, Math.PI / 2]);
    }

    for (let pi = 0; pi < 7; pi++) {
      const pz = -1.92 + pi * 0.66;
      const isFront = pz > 0.65;
      const sx = side * (isFront ? 1.356 : 1.298);
      dummy.position.set(sx, 0.955, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      hingeMatrices.push(dummy.matrix.clone());

      dummy.position.set(sx, 0.71, pz + 0.33);
      dummy.updateMatrix();
      seamMatrices.push(dummy.matrix.clone());
    }

    const cageGrp = new THREE.Group();
    cageGrp.position.set(side * 1.06, 0.89, 2.43);
    const guardBarGeo = disposables.track(new THREE.BoxGeometry(0.18, 0.012, 0.14));
    for (const gy of [-0.065, 0.065]) {
      const bar = new THREE.Mesh(guardBarGeo, gunmetalMat);
      bar.position.set(0, gy, 0.02);
      cageGrp.add(bar);
    }
    const guardSideGeo = disposables.track(new THREE.BoxGeometry(0.012, 0.14, 0.14));
    for (const gx of [-0.088, 0.088]) {
      const sbar = new THREE.Mesh(guardSideGeo, gunmetalMat);
      sbar.position.set(gx, 0, 0.02);
      cageGrp.add(sbar);
    }
    hullSuspGroup.add(cageGrp);

    const rearLamp = new THREE.Mesh(
      disposables.track(new THREE.BoxGeometry(0.09, 0.045, 0.03)),
      tailLightMat,
    );
    rearLamp.position.set(side * 1.12, 0.94, -2.625);
    hullSuspGroup.add(rearLamp);
  }

  const hullHinges = new THREE.InstancedMesh(hingeGeo, gunmetalMat, hingeMatrices.length);
  hingeMatrices.forEach((m, idx) => hullHinges.setMatrixAt(idx, m));
  hullHinges.instanceMatrix.needsUpdate = true;
  hullSuspGroup.add(hullHinges);

  const hullSeams = new THREE.InstancedMesh(seamGeo, rubberMat, seamMatrices.length);
  seamMatrices.forEach((m, idx) => hullSeams.setMatrixAt(idx, m));
  hullSeams.instanceMatrix.needsUpdate = true;
  hullSuspGroup.add(hullSeams);

  const hullBolts = new THREE.InstancedMesh(boltGeo, brushedSteelMat, boltPositions.length);
  boltPositions.forEach(([x, y, z, rz], idx) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, rz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    hullBolts.setMatrixAt(idx, dummy.matrix);
  });
  hullBolts.instanceMatrix.needsUpdate = true;
  hullSuspGroup.add(hullBolts);

  const frontCableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.68, 0.62, 2.74),
    new THREE.Vector3(-0.38, 0.545, 2.79),
    new THREE.Vector3(0.0, 0.525, 2.805),
    new THREE.Vector3(0.38, 0.545, 2.79),
    new THREE.Vector3(0.68, 0.62, 2.74),
  ]);
  const frontCable = new THREE.Mesh(
    disposables.track(new THREE.TubeGeometry(frontCableCurve, 36, 0.02, 10, false)),
    brushedSteelMat,
  );
  frontCable.castShadow = true;
  hullSuspGroup.add(frontCable);

  const shackleGeo = disposables.track(new THREE.TorusGeometry(0.036, 0.011, 10, 18));
  for (const sx of [-0.68, 0.68]) {
    const shackle = new THREE.Mesh(shackleGeo, gunmetalMat);
    shackle.position.set(sx, 0.62, 2.735);
    shackle.rotation.y = Math.PI / 2;
    hullSuspGroup.add(shackle);
  }

  const fanRingGeo = disposables.track(new THREE.TorusGeometry(0.31, 0.024, 10, 28));
  fanRingGeo.rotateX(Math.PI / 2);
  const fanMeshGeo = disposables.track(new THREE.CylinderGeometry(0.3, 0.3, 0.018, 24));
  const fanLouverGeo = disposables.track(new THREE.BoxGeometry(0.52, 0.014, 0.02));
  const louverMatrices: THREE.Matrix4[] = [];
  for (const fx of [-0.52, 0.52]) {
    const ring = new THREE.Mesh(fanRingGeo, gunmetalMat);
    ring.position.set(fx, 1.136, -1.68);
    hullSuspGroup.add(ring);
    const cavity = new THREE.Mesh(fanMeshGeo, boreVoidMat);
    cavity.position.set(fx, 1.129, -1.68);
    hullSuspGroup.add(cavity);
    for (let li = -4; li <= 4; li++) {
      dummy.position.set(fx, 1.14, -1.68 + li * 0.06);
      dummy.rotation.set(0.35, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      louverMatrices.push(dummy.matrix.clone());
    }
  }
  const fanLouvers = new THREE.InstancedMesh(fanLouverGeo, gunmetalMat, louverMatrices.length);
  louverMatrices.forEach((m, idx) => fanLouvers.setMatrixAt(idx, m));
  fanLouvers.instanceMatrix.needsUpdate = true;
  hullSuspGroup.add(fanLouvers);

  const exhSlatGeo = disposables.track(new THREE.BoxGeometry(1.58, 0.018, 0.042));
  const exhSlats = new THREE.InstancedMesh(exhSlatGeo, gunmetalMat, 6);
  for (let ei = 0; ei < 6; ei++) {
    dummy.position.set(0, 1.08, -2.12 - ei * 0.068);
    dummy.rotation.set(-0.35, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    exhSlats.setMatrixAt(ei, dummy.matrix);
  }
  exhSlats.instanceMatrix.needsUpdate = true;
  hullSuspGroup.add(exhSlats);

  const shovelHandle = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 10)),
    woodHandleMat,
  );
  shovelHandle.rotation.x = Math.PI / 2;
  shovelHandle.position.set(1.06, 1.248, -1.75);
  const shovelBlade = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.15, 0.014, 0.21)),
    gunmetalMat,
  );
  shovelBlade.position.set(1.06, 1.246, -2.24);
  hullSuspGroup.add(shovelHandle, shovelBlade);

  const hubCapGeo = disposables.track(new THREE.CylinderGeometry(0.088, 0.094, 0.042, 16));
  hubCapGeo.rotateZ(Math.PI / 2);
  const hubBoltGeo = disposables.track(new THREE.CylinderGeometry(0.01, 0.01, 0.022, 6));
  hubBoltGeo.rotateZ(Math.PI / 2);
  const hubCaps = new THREE.InstancedMesh(hubCapGeo, gunmetalMat, 14);
  const hubBolts = new THREE.InstancedMesh(hubBoltGeo, brushedSteelMat, 84);
  let capIdx = 0;
  let boltIdx = 0;
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 7; wi++) {
      const wz = -1.78 + wi * 0.595;
      const hx = side * 1.168;
      dummy.position.set(hx, 0.305, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      hubCaps.setMatrixAt(capIdx++, dummy.matrix);
      for (let bi = 0; bi < 6; bi++) {
        const ang = (bi / 6) * Math.PI * 2;
        dummy.position.set(
          hx + side * 0.018,
          0.305 + Math.sin(ang) * 0.062,
          wz + Math.cos(ang) * 0.062,
        );
        dummy.updateMatrix();
        hubBolts.setMatrixAt(boltIdx++, dummy.matrix);
      }
    }
  }
  hubCaps.instanceMatrix.needsUpdate = true;
  hubBolts.instanceMatrix.needsUpdate = true;
  tankRoot.add(hubCaps, hubBolts);
}
