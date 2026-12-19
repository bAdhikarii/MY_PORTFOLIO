import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { createTaperedBranchGeometry } from './slab-math';

export interface NightHeronRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  neckPivot: THREE.Group;
  legsPivot: THREE.Group;
  leftInnerWing: THREE.Group;
  leftOuterWing: THREE.Group;
  rightInnerWing: THREE.Group;
  rightOuterWing: THREE.Group;
}

/** Builds a cambered tapered airfoil wing segment along +X (mirrorable without negative scale). */
function createAirfoilWingGeometry(
  span: number,
  rootChord: number,
  tipChord: number,
  sweepZ: number,
  thickness: number,
  mirrorX = false,
): THREE.BufferGeometry {
  const spanSegs = 18;
  const chordSegs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const xSign = mirrorX ? -1 : 1;

  for (let is = 0; is <= spanSegs; is++) {
    const u = is / spanSegs;
    const x = xSign * u * span;
    const scallop = Math.sin(u * Math.PI * 12) * 0.0065 * (0.35 + u * 0.65);
    const chord = rootChord + (tipChord - rootChord) * u ** 0.9;
    const zLead = -u * sweepZ;
    const camber = Math.sin(u * Math.PI * 0.85) * 0.018;

    for (let ic = 0; ic <= chordSegs; ic++) {
      const v = ic / chordSegs;
      const z = zLead + (0.42 - v) * chord - scallop * v * v;
      const airfoilLift = Math.sin(v * Math.PI) * thickness * (1 - u * 0.48);
      const featherRidge = Math.sin(v * Math.PI * 6) * 0.0018 * (1 - u * 0.35);
      const y = camber + airfoilLift + featherRidge;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = chordSegs + 1;
  for (let is = 0; is < spanSegs; is++) {
    for (let ic = 0; ic < chordSegs; ic++) {
      const a = is * stride + ic;
      const b = (is + 1) * stride + ic;
      const c = (is + 1) * stride + (ic + 1);
      const d = is * stride + (ic + 1);
      if (mirrorX) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Articulated Black-crowned Night Heron (+Z forward, +Y up). */
export function buildNightHeronBird(
  materials: {
    palePlumage: THREE.Material;
    slateMantle: THREE.Material;
    beakDark: THREE.Material;
    legOchre: THREE.Material;
  },
  disposables: DisposableBag,
): NightHeronRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const bodyProfile = [
    new THREE.Vector2(0.004, -0.18),
    new THREE.Vector2(0.032, -0.12),
    new THREE.Vector2(0.064, -0.03),
    new THREE.Vector2(0.072, 0.06),
    new THREE.Vector2(0.056, 0.13),
    new THREE.Vector2(0.024, 0.175),
    new THREE.Vector2(0.004, 0.19),
  ];
  const bodyGeo = disposables.track(new THREE.LatheGeometry(bodyProfile, 32));
  bodyGeo.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, materials.palePlumage);
  bodyMesh.scale.set(0.92, 0.86, 1.0);
  bodyMesh.castShadow = true;
  bodyPivot.add(bodyMesh);

  const mantleGeo = disposables.track(
    new THREE.SphereGeometry(0.068, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
  );
  const mantle = new THREE.Mesh(mantleGeo, materials.slateMantle);
  mantle.scale.set(0.95, 0.65, 2.15);
  mantle.position.set(0, 0.024, -0.01);
  mantle.castShadow = true;
  bodyPivot.add(mantle);

  const tailGeo = disposables.track(createAirfoilWingGeometry(0.14, 0.085, 0.04, 0.0, 0.008));
  tailGeo.rotateY(-Math.PI / 2);
  const tail = new THREE.Mesh(tailGeo, materials.palePlumage);
  tail.position.set(0, 0.005, -0.14);
  tail.rotation.x = 0.06;
  tail.castShadow = true;
  bodyPivot.add(tail);

  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.025, 0.145);
  bodyPivot.add(neckPivot);

  const neckPts = [
    new THREE.Vector3(0, -0.01, -0.02),
    new THREE.Vector3(0, 0.045, 0.035),
    new THREE.Vector3(0, 0.095, 0.015),
    new THREE.Vector3(0, 0.135, 0.055),
  ];
  const neckMesh = new THREE.Mesh(
    disposables.track(createTaperedBranchGeometry(neckPts, 0.034, 0.024, 20, 16, 0.01)),
    materials.palePlumage,
  );
  neckMesh.castShadow = true;
  neckPivot.add(neckMesh);

  const head = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.032, 24, 18)),
    materials.palePlumage,
  );
  head.scale.set(0.88, 0.9, 1.18);
  head.position.set(0, 0.14, 0.065);
  neckPivot.add(head);

  const crown = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.033, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54)),
    materials.slateMantle,
  );
  crown.scale.set(0.9, 0.85, 1.2);
  crown.position.set(0, 0.144, 0.062);
  neckPivot.add(crown);

  const plumeGeo = disposables.track(new THREE.ConeGeometry(0.004, 0.11, 12));
  plumeGeo.rotateX(-Math.PI * 0.62);
  for (const px of [-0.006, 0.006]) {
    const plume = new THREE.Mesh(plumeGeo, materials.palePlumage);
    plume.position.set(px, 0.136, -0.005);
    neckPivot.add(plume);
  }

  const billGeo = disposables.track(new THREE.ConeGeometry(0.011, 0.115, 16));
  billGeo.rotateX(Math.PI / 2);
  const bill = new THREE.Mesh(billGeo, materials.beakDark);
  bill.position.set(0, 0.136, 0.145);
  bill.rotation.x = 0.05;
  neckPivot.add(bill);

  const eyeRubyMat = disposables.track(
    new THREE.MeshPhysicalMaterial({
      color: '#a81818',
      emissive: '#3a0404',
      emissiveIntensity: 0.4,
      roughness: 0.08,
      clearcoat: 1.0,
    }),
  );
  const heronEyeGeo = disposables.track(new THREE.SphereGeometry(0.0055, 12, 10));
  for (const ex of [-0.024, 0.024]) {
    const eye = new THREE.Mesh(heronEyeGeo, eyeRubyMat);
    eye.position.set(ex, 0.144, 0.088);
    neckPivot.add(eye);
  }

  const legsPivot = new THREE.Group();
  legsPivot.position.set(0, -0.042, -0.035);
  bodyPivot.add(legsPivot);

  const legGeo = disposables.track(new THREE.CylinderGeometry(0.0055, 0.0045, 0.19, 12));
  const toeGeo = disposables.track(new THREE.CylinderGeometry(0.0028, 0.0018, 0.055, 10));
  toeGeo.rotateX(Math.PI / 2);
  for (const lx of [-0.024, 0.024]) {
    const leg = new THREE.Mesh(legGeo, materials.legOchre);
    leg.position.set(lx, -0.095, 0);
    legsPivot.add(leg);
    for (const tyaw of [-0.42, 0, 0.42]) {
      const toe = new THREE.Mesh(toeGeo, materials.legOchre);
      toe.position.set(lx + Math.sin(tyaw) * 0.018, -0.19, Math.cos(tyaw) * 0.022);
      toe.rotation.y = tyaw;
      legsPivot.add(toe);
    }
  }

  const buildWingSide = (sign: 1 | -1) => {
    const mirror = sign < 0;
    const innerWingGeo = disposables.track(
      createAirfoilWingGeometry(0.265, 0.195, 0.165, 0.045, 0.02, mirror),
    );
    const outerWingGeo = disposables.track(
      createAirfoilWingGeometry(0.24, 0.158, 0.052, 0.085, 0.013, mirror),
    );
    const primaryFeatherGeo = disposables.track(
      createAirfoilWingGeometry(0.115, 0.028, 0.007, 0.012, 0.004, mirror),
    );

    const innerPivot = new THREE.Group();
    innerPivot.position.set(sign * 0.052, 0.03, 0.042);

    const innerMesh = new THREE.Mesh(innerWingGeo, materials.palePlumage);
    innerMesh.castShadow = true;
    innerPivot.add(innerMesh);

    const outerPivot = new THREE.Group();
    outerPivot.position.set(sign * 0.258, 0.008, -0.042);
    innerPivot.add(outerPivot);

    const outerMesh = new THREE.Mesh(outerWingGeo, materials.palePlumage);
    outerMesh.castShadow = true;
    outerPivot.add(outerMesh);

    for (let f = 0; f < 5; f++) {
      const fanFrac = f / 4;
      const feather = new THREE.Mesh(primaryFeatherGeo, materials.slateMantle);
      feather.scale.x = 1.0 - fanFrac * 0.22;
      feather.position.set(sign * (0.21 - fanFrac * 0.03), 0.004, -0.068 - fanFrac * 0.032);
      feather.rotation.y = sign * (-0.18 + fanFrac * 0.56);
      feather.rotation.z = sign * (0.08 - fanFrac * 0.05);
      feather.castShadow = true;
      outerPivot.add(feather);
    }

    bodyPivot.add(innerPivot);
    return { innerPivot, outerPivot };
  };

  const leftSide = buildWingSide(1);
  const rightSide = buildWingSide(-1);

  return {
    root,
    bodyPivot,
    neckPivot,
    legsPivot,
    leftInnerWing: leftSide.innerPivot,
    leftOuterWing: leftSide.outerPivot,
    rightInnerWing: rightSide.innerPivot,
    rightOuterWing: rightSide.outerPivot,
  };
}

export interface RiverFishRig {
  root: THREE.Group;
  midPivot: THREE.Group;
  tailPivot: THREE.Group;
}

/** Articulated winter river carp/koi (+Z forward, +Y up) with 3-segment swimming spine. */
export function buildSwimmingRiverFish(
  bodyMat: THREE.Material,
  finMat: THREE.Material,
  disposables: DisposableBag,
): RiverFishRig {
  const root = new THREE.Group();

  const frontProfile = [
    new THREE.Vector2(0.002, 0.13),
    new THREE.Vector2(0.022, 0.1),
    new THREE.Vector2(0.036, 0.055),
    new THREE.Vector2(0.04, 0.015),
    new THREE.Vector2(0.035, -0.02),
  ];
  const frontGeo = disposables.track(new THREE.LatheGeometry(frontProfile, 26));
  frontGeo.rotateX(Math.PI / 2);
  const frontBody = new THREE.Mesh(frontGeo, bodyMat);
  frontBody.scale.set(0.62, 1.02, 1.0);
  root.add(frontBody);

  const eyeMat = disposables.track(
    new THREE.MeshStandardMaterial({ color: '#0d1014', roughness: 0.12, metalness: 0.3 }),
  );
  const eyeGeo = disposables.track(new THREE.SphereGeometry(0.0055, 7, 6));
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx * 0.015, 0.01, 0.092);
    root.add(eye);
  }

  const pecShape = new THREE.Shape();
  pecShape.moveTo(0, 0);
  pecShape.quadraticCurveTo(0.045, -0.01, 0.068, -0.042);
  pecShape.quadraticCurveTo(0.036, -0.056, 0.004, -0.024);
  pecShape.closePath();
  const pecGeo = disposables.track(new THREE.ShapeGeometry(pecShape, 8));
  pecGeo.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, finMat);
    pec.scale.x = sx;
    pec.position.set(sx * 0.018, -0.012, 0.042);
    pec.rotation.z = -sx * 0.24;
    root.add(pec);
  }

  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0.045, 0.028);
  dorsalShape.quadraticCurveTo(0.012, 0.072, -0.042, 0.058);
  dorsalShape.lineTo(-0.025, 0.022);
  dorsalShape.closePath();
  const dorsalGeo = disposables.track(new THREE.ShapeGeometry(dorsalShape, 8));
  dorsalGeo.rotateY(Math.PI / 2);
  const dorsal = new THREE.Mesh(dorsalGeo, finMat);
  root.add(dorsal);

  const midPivot = new THREE.Group();
  midPivot.position.set(0, 0, -0.015);
  root.add(midPivot);

  const midProfile = [
    new THREE.Vector2(0.035, 0.008),
    new THREE.Vector2(0.028, -0.035),
    new THREE.Vector2(0.016, -0.088),
  ];
  const midGeo = disposables.track(new THREE.LatheGeometry(midProfile, 22));
  midGeo.rotateX(Math.PI / 2);
  const midBody = new THREE.Mesh(midGeo, bodyMat);
  midBody.scale.set(0.56, 0.96, 1.0);
  midPivot.add(midBody);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.082);
  midPivot.add(tailPivot);

  const peduncleGeo = disposables.track(new THREE.ConeGeometry(0.014, 0.048, 8));
  peduncleGeo.rotateX(-Math.PI / 2);
  const peduncle = new THREE.Mesh(peduncleGeo, bodyMat);
  peduncle.scale.set(0.55, 0.9, 1.0);
  peduncle.position.z = -0.018;
  tailPivot.add(peduncle);

  const caudalShape = new THREE.Shape();
  caudalShape.moveTo(0, 0.009);
  caudalShape.quadraticCurveTo(-0.042, 0.048, -0.092, 0.052);
  caudalShape.quadraticCurveTo(-0.064, 0.014, -0.046, 0);
  caudalShape.quadraticCurveTo(-0.064, -0.014, -0.092, -0.052);
  caudalShape.quadraticCurveTo(-0.042, -0.048, 0, -0.009);
  caudalShape.closePath();
  const caudalGeo = disposables.track(new THREE.ShapeGeometry(caudalShape, 10));
  caudalGeo.rotateY(Math.PI / 2);
  const caudal = new THREE.Mesh(caudalGeo, finMat);
  caudal.position.z = -0.024;
  tailPivot.add(caudal);

  return { root, midPivot, tailPivot };
}
