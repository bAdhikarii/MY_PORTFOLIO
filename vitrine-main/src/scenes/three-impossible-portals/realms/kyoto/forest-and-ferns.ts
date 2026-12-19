import { float, smoothstep, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';
import { buildKitsuneGuardianStatue } from './kitsune-statue';
import { hashRand, isClearOfTrail, kyotoGroundY, type KyotoMaterials, trailY } from './materials';

export function addKyotoForestAndFerns(
  scene: THREE.Scene,
  mats: KyotoMaterials,
  track: TrackDisposable,
): void {
  const {
    cedarBarkMat,
    cedarBoughSprayMat,
    bambooCulmMat,
    bambooNodeMat,
    bambooLeafMat,
    fernMat,
    stoneMat,
    bibCrimsonMat,
  } = mats;
  const dummyObj = new THREE.Object3D();

  // =========================================================================
  // MASSIVELY DENSE KYOTO CRYPTOMERIA CEDAR FOREST (`杉林` — ~280 Trunks + Layered Feathery Needle Boughs!)
  // Strictly behind portal plane (`z <= -0.95`) wrapping wide left/right (`x ∈ [-48, +48]`) & rear ridge!
  // =========================================================================
  const cedarTrunkGeo = track(new THREE.CylinderGeometry(0.11, 0.25, 1.0, 10));
  cedarTrunkGeo.translate(0, 0.5, 0);
  // Arched feathery alpha-cutout Cryptomeria cedar needle bough card (ZERO rigid geometric cones!)
  const cedarBoughGeo = track(new THREE.PlaneGeometry(2.85, 2.35, 2, 2));
  {
    const bp = cedarBoughGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) {
      const vx = bp.getX(i);
      const vy = bp.getY(i);
      const tOut = (vy + 1.175) / 2.35;
      const arch = Math.sin(tOut * Math.PI) * 0.28 - tOut * tOut * 0.34 - Math.abs(vx) * 0.14;
      bp.setXYZ(i, vx, arch, tOut * 2.15);
    }
    cedarBoughGeo.computeVertexNormals();
  }
  const cedarSpecs: [number, number, number, number][] = [];

  // 7 staggered depth rows flanking BOTH left and right sides starting right at `z = -1.0` (ZERO bald oblique slope!)
  for (const side of [-1, 1]) {
    for (let row = 0; row < 7; row++) {
      const zCount = row < 4 ? 14 : 11;
      for (let zi = 0; zi < zCount; zi++) {
        const seed = (side > 0 ? 500 : 100) + row * 37 + zi * 13;
        const jitterX = (hashRand(seed) - 0.5) * 1.8;
        const jitterZ = (hashRand(seed + 1) - 0.5) * 1.5;
        const cx = side * (3.75 + row * 4.6 + (row > 2 ? (row - 2) * 1.5 : 0)) + jitterX;
        const cz = Math.min(-0.98, -1.25 - zi * (row < 4 ? 3.1 : 4.0) + jitterZ);
        if (!isClearOfTrail(cx, cz, 3.55)) continue;
        const h = 9.5 + hashRand(seed + 2) * 7.2 + row * 1.15;
        const rScale = 0.85 + hashRand(seed + 3) * 0.55 + row * 0.08;
        cedarSpecs.push([cx, cz, h, rScale]);
      }
    }
    // Extra dense near-flank woodland wall (`z ∈ [-1.0, -7.8]`, `|x| ∈ [5.2, 42]`) specifically filling 60°–86° oblique sightlines!
    for (let ni = 0; ni < 24; ni++) {
      const seed = (side > 0 ? 3100 : 2700) + ni * 19;
      const cx = side * (5.0 + hashRand(seed) * 36.0);
      const cz = -1.0 - hashRand(seed + 1) * 6.8;
      if (!isClearOfTrail(cx, cz, 3.6)) continue;
      const h = 9.8 + hashRand(seed + 2) * 7.8;
      const rScale = 0.9 + hashRand(seed + 3) * 0.52;
      cedarSpecs.push([cx, cz, h, rScale]);
    }
  }
  // Dense towering mountain cedar backdrop blanketing the rising slope behind the summit shrine (`z = -25.5..-58`)
  for (let row = 0; row < 5; row++) {
    const xCount = 14;
    for (let xi = 0; xi < xCount; xi++) {
      const seed = 900 + row * 29 + xi * 17;
      const bx = -30.0 + (xi / (xCount - 1)) * 60.0 + (hashRand(seed) - 0.5) * 2.8;
      const bz = -25.6 - row * 6.8 + (hashRand(seed + 1) - 0.5) * 2.6;
      const h = 11.5 + hashRand(seed + 2) * 8.0 + row * 1.2;
      const rScale = 1.0 + hashRand(seed + 3) * 0.55;
      cedarSpecs.push([bx, bz, h, rScale]);
    }
  }

  const cedarTrunkInst = track(
    new THREE.InstancedMesh(cedarTrunkGeo, cedarBarkMat, cedarSpecs.length),
  );
  const cedarBoughInst = track(
    new THREE.InstancedMesh(cedarBoughGeo, cedarBoughSprayMat, cedarSpecs.length * 8),
  );
  cedarTrunkInst.castShadow = true;
  cedarTrunkInst.receiveShadow = true;

  let boughIdx = 0;
  cedarSpecs.forEach(([cx, cz, ch, rSc], idx) => {
    const gy = kyotoGroundY(cx, cz) - 0.25;
    dummyObj.position.set(cx, gy, cz);
    dummyObj.scale.set(rSc, ch, rSc);
    dummyObj.rotation.set(Math.cos(cx * 1.3) * 0.02, 0, Math.sin(cx * 1.7 + cz) * 0.028);
    dummyObj.updateMatrix();
    cedarTrunkInst.setMatrixAt(idx, dummyObj.matrix);

    // 8 radiating feathery evergreen Cryptomeria cedar needle bough sprays in the upper crown!
    for (let ti = 0; ti < 8; ti++) {
      const frac = 0.48 + (ti / 7) * 0.48;
      const bSc = (1.18 - (ti / 7) * 0.42) * (0.84 + rSc * 0.22);
      dummyObj.position.set(cx, gy + ch * frac, cz);
      dummyObj.scale.set(bSc, bSc, bSc);
      dummyObj.rotation.set(0.14 - (ti / 7) * 0.28, cx * 1.7 + ti * 2.39996, 0);
      dummyObj.updateMatrix();
      cedarBoughInst.setMatrixAt(boughIdx++, dummyObj.matrix);
    }
  });
  cedarTrunkInst.instanceMatrix.needsUpdate = true;
  cedarBoughInst.instanceMatrix.needsUpdate = true;
  scene.add(cedarTrunkInst);
  scene.add(cedarBoughInst);

  // =========================================================================
  // DENSE KYOTO BAMBOO GROVES (`竹林` — 18 Groves × 9 Culms = 162 Segmented Culms + Leaf Sprays!)
  // =========================================================================
  const bambooSegGeo = track(new THREE.CylinderGeometry(0.036, 0.046, 6.8, 7));
  bambooSegGeo.translate(0, 3.4, 0);
  const bambooRingGeo = track(new THREE.TorusGeometry(0.044, 0.008, 5, 8));
  bambooRingGeo.rotateX(Math.PI / 2);
  const bambooLeafGeo = track(new THREE.PlaneGeometry(1.75, 1.75));

  const bambooGroves: readonly [number, number][] = [
    [-3.85, -2.6],
    [3.85, -2.9],
    [-3.55, -5.8],
    [3.65, -7.4],
    [-3.75, -13.6],
    [3.75, -15.4],
    [-6.6, -3.8],
    [6.8, -4.6],
    [-7.8, -10.4],
    [7.6, -11.2],
    [-8.4, -18.2],
    [8.4, -17.6],
    [-12.2, -6.5],
    [12.4, -8.2],
    [-13.5, -15.8],
    [13.2, -16.4],
    [-10.8, -25.4],
    [10.8, -25.8],
    // Extra near-flank bamboo groves blanketing 60°–86° oblique sightlines!
    [-5.8, -1.35],
    [5.9, -1.4],
    [-8.6, -1.65],
    [8.8, -1.7],
    [-11.8, -2.2],
    [12.0, -2.4],
    [-15.6, -2.8],
    [15.8, -3.1],
    [-20.4, -4.2],
    [20.6, -4.5],
    [-10.2, -4.8],
    [10.4, -5.2],
    [-16.8, -6.8],
    [17.0, -7.2],
  ];
  const stalksPerGrove = 9;
  const totalStalks = bambooGroves.length * stalksPerGrove;
  const bambooStalkInst = track(new THREE.InstancedMesh(bambooSegGeo, bambooCulmMat, totalStalks));
  const bambooRingInst = track(
    new THREE.InstancedMesh(bambooRingGeo, bambooNodeMat, totalStalks * 5),
  );
  const bambooLeafInst = track(
    new THREE.InstancedMesh(bambooLeafGeo, bambooLeafMat, bambooGroves.length * 6),
  );

  let sIdx = 0;
  let rIdx = 0;
  let blIdx = 0;
  for (const [gx, gz] of bambooGroves) {
    const gy = kyotoGroundY(gx, gz) - 0.14;
    for (let si = 0; si < stalksPerGrove; si++) {
      const ang = (si / stalksPerGrove) * Math.PI * 2 + gx;
      const rad = 0.2 + (si % 3) * 0.34;
      const bx = gx + Math.cos(ang) * rad;
      const bz = gz + Math.sin(ang) * rad;
      const scXZ = 0.85 + (si % 3) * 0.14;
      const scY = 0.88 + (si % 4) * 0.18;
      dummyObj.position.set(bx, gy, bz);
      dummyObj.scale.set(scXZ, scY, scXZ);
      dummyObj.rotation.set(Math.sin(ang) * 0.075, 0, Math.cos(ang) * 0.075);
      dummyObj.updateMatrix();
      bambooStalkInst.setMatrixAt(sIdx++, dummyObj.matrix);

      for (let ni = 1; ni <= 5; ni++) {
        dummyObj.position.set(bx, gy + ni * 1.05 * scY, bz);
        dummyObj.scale.set(scXZ, 1, scXZ);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.updateMatrix();
        bambooRingInst.setMatrixAt(rIdx++, dummyObj.matrix);
      }
    }
    // Sunlit bamboo foliage sprays crowning each grove
    for (let li = 0; li < 6; li++) {
      const ang = (li / 6) * Math.PI * 2 + gz;
      dummyObj.position.set(
        gx + Math.cos(ang) * 0.65,
        gy + 4.4 + (li % 3) * 0.95,
        gz + Math.sin(ang) * 0.65,
      );
      const lSc = 0.85 + (li % 3) * 0.25;
      dummyObj.scale.set(lSc, lSc, lSc);
      dummyObj.rotation.set(0.25 - (li % 2) * 0.4, ang, (li % 3) * 0.4);
      dummyObj.updateMatrix();
      bambooLeafInst.setMatrixAt(blIdx++, dummyObj.matrix);
    }
  }
  bambooStalkInst.instanceMatrix.needsUpdate = true;
  bambooRingInst.instanceMatrix.needsUpdate = true;
  bambooLeafInst.instanceMatrix.needsUpdate = true;
  scene.add(bambooStalkInst);
  scene.add(bambooRingInst);
  scene.add(bambooLeafInst);

  // =========================================================================
  // 240 LUSH BOTANICAL WOODLAND FERN CLUSTERS (Curved Pinnate Fronds, 1 Draw Call!)
  // =========================================================================
  const fernFrondGeo = track(new THREE.PlaneGeometry(0.32, 0.82, 2, 6));
  {
    const fp = fernFrondGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) {
      const lx = fp.getX(i);
      const ly = fp.getY(i) + 0.41; // 0 at stem base -> 0.82 at tip
      const t = ly / 0.82;
      // Graceful outward-arching woodland fern curve (rises then bows softly down toward tip!)
      const archY = Math.sin(t * Math.PI * 0.78) * 0.36;
      const reachZ = t * 0.72;
      const cupY = Math.abs(lx) * 0.14;
      fp.setXYZ(i, lx, archY + cupY, reachZ);
    }
    fernFrondGeo.computeVertexNormals();
  }
  const fernClusterCount = 400;
  const fernInst = track(new THREE.InstancedMesh(fernFrondGeo, fernMat, fernClusterCount * 6));
  let fIdx = 0;
  for (let fi = 0; fi < fernClusterCount; fi++) {
    const side = fi % 2 === 0 ? -1 : 1;
    const isNearOblique = fi >= 240;
    const h1 = hashRand(fi * 17 + 13);
    const h2 = hashRand(fi * 29 + 41);
    const fx = isNearOblique ? side * (3.2 + h1 * 24.0) : side * (2.68 + h1 * h1 * 22.0);
    const fz = isNearOblique ? -0.95 - h2 * 8.2 : -1.1 - h2 * 38.0;
    const fy = kyotoGroundY(fx, fz) - 0.04;
    const fScale = 0.65 + hashRand(fi * 43 + 7) * 0.85;
    for (let k = 0; k < 6; k++) {
      dummyObj.position.set(fx, fy, fz);
      dummyObj.scale.setScalar(fScale);
      dummyObj.rotation.set(0, (k / 6) * Math.PI * 2 + h2 * 2.4, 0);
      dummyObj.updateMatrix();
      fernInst.setMatrixAt(fIdx++, dummyObj.matrix);
    }
  }
  fernInst.instanceMatrix.needsUpdate = true;
  scene.add(fernInst);

  // Curved Warm Golden Autumn Forest Mist Veils wrapping gracefully through deeper cedar flanks & rear ridge!
  const forestMistMat = track(
    new THREE.MeshBasicNodeMaterial({
      color: '#d8a264',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  {
    const v = uv().y;
    const vMask = smoothstep(float(0.0), float(0.28), v).mul(
      smoothstep(float(0.2), float(1.0), v).oneMinus(),
    );
    forestMistMat.opacityNode = vMask.mul(0.16);
  }
  for (const [rad, yPos, h] of [
    [26.0, 5.2, 16.0],
    [42.0, 9.0, 24.0],
  ] as const) {
    const fm = new THREE.Mesh(
      track(new THREE.CylinderGeometry(rad, rad, h, 36, 1, true, Math.PI * 0.52, Math.PI * 0.96)),
      forestMistMat,
    );
    fm.position.set(0, yPos, -3.0);
    scene.add(fm);
  }

  // Twin Carved Stone Kitsune (`狐`) Guardian Fox Statues Flanking BOTH Torii Entry & Summit Shrine Courtyard!
  for (const side of [-1, 1]) {
    const kitsuneFront = buildKitsuneGuardianStatue(stoneMat, bibCrimsonMat, track);
    kitsuneFront.position.set(side * 1.62, trailY(-4.15) + 0.02, -4.15);
    kitsuneFront.rotation.y = -side * 0.38;
    kitsuneFront.scale.setScalar(0.84);
    scene.add(kitsuneFront);

    const kitsuneSummit = buildKitsuneGuardianStatue(stoneMat, bibCrimsonMat, track);
    kitsuneSummit.position.set(side * 1.38, trailY(-18.6) + 0.02, -18.6);
    kitsuneSummit.rotation.y = -side * 0.32;
    kitsuneSummit.scale.setScalar(0.88);
    scene.add(kitsuneSummit);
  }
}
