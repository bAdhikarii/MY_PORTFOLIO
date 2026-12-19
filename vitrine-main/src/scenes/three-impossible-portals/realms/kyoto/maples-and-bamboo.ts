import * as THREE from 'three/webgpu';
import type { HeroGeometryMap, TrackDisposable } from '../../types';
import { hashRand, isClearOfTrail, kyotoGroundY, type KyotoMaterials } from './materials';

export function addKyotoMaplesAndBamboo(
  scene: THREE.Scene,
  heroGeos: HeroGeometryMap,
  mats: KyotoMaterials,
  track: TrackDisposable,
): void {
  const {
    barkMat,
    mapleFoliageCrimsonMat,
    mapleFoliageOrangeMat,
    mapleFoliageGoldMat,
    hillsideBarkMat,
  } = mats;
  const dummyObj = new THREE.Object3D();

  // =========================================================================
  // 4. 30 HERO BOTANICAL AUTUMN MAPLE TREES + 48 HILLSIDE AUTUMN MAPLES + 104 CANOPY CLUSTERS!
  //    (Crimson, Burnt Vermilion-Orange & Golden Amber blanketing the entire rising valley!)
  // =========================================================================
  const heroMapleSpecs: readonly {
    x: number;
    z: number;
    rotY: number;
    scale: number;
    hue: 'crimson' | 'orange' | 'gold';
  }[] = [
    // Immediate portal flanks strictly behind z = -1.1 so sharp oblique orbits frame dense glowing maples!
    { x: -4.25, z: -1.45, rotY: 0.9, scale: 1.52, hue: 'crimson' },
    { x: 4.3, z: -1.55, rotY: -0.75, scale: 1.55, hue: 'gold' },
    { x: -7.1, z: -1.8, rotY: 1.6, scale: 1.76, hue: 'orange' },
    { x: 7.2, z: -1.9, rotY: -1.3, scale: 1.72, hue: 'crimson' },
    { x: -10.6, z: -1.55, rotY: 0.55, scale: 1.88, hue: 'gold' },
    { x: 10.8, z: -1.65, rotY: -1.15, scale: 1.85, hue: 'orange' },
    { x: -14.8, z: -2.2, rotY: 1.35, scale: 2.02, hue: 'crimson' },
    { x: 15.0, z: -2.35, rotY: -0.65, scale: 1.98, hue: 'gold' },
    { x: -19.2, z: -3.2, rotY: 0.75, scale: 2.1, hue: 'orange' },
    { x: 19.4, z: -3.4, rotY: -1.45, scale: 2.08, hue: 'crimson' },
    { x: -12.6, z: -5.4, rotY: 1.9, scale: 1.95, hue: 'crimson' },
    { x: 12.8, z: -5.6, rotY: -0.45, scale: 1.92, hue: 'gold' },
    // Corridor near & mid flanks (`z = -3.8..-22.5`)
    { x: -3.95, z: -4.2, rotY: 0.45, scale: 1.45, hue: 'crimson' },
    { x: 3.95, z: -5.1, rotY: -1.15, scale: 1.52, hue: 'gold' },
    { x: -5.85, z: -7.2, rotY: 1.35, scale: 1.68, hue: 'orange' },
    { x: 5.75, z: -7.9, rotY: -0.65, scale: 1.62, hue: 'crimson' },
    { x: -9.8, z: -4.8, rotY: 0.35, scale: 1.85, hue: 'gold' },
    { x: 9.8, z: -5.6, rotY: -1.4, scale: 1.82, hue: 'orange' },
    { x: -4.15, z: -9.8, rotY: 1.65, scale: 1.44, hue: 'crimson' },
    { x: 4.25, z: -11.6, rotY: -0.45, scale: 1.56, hue: 'gold' },
    { x: -6.2, z: -13.4, rotY: 0.85, scale: 1.7, hue: 'orange' },
    { x: 6.1, z: -14.8, rotY: -1.45, scale: 1.64, hue: 'gold' },
    { x: -10.8, z: -11.8, rotY: 1.15, scale: 1.92, hue: 'crimson' },
    { x: 11.0, z: -12.4, rotY: -0.95, scale: 1.88, hue: 'orange' },
    { x: -4.25, z: -16.4, rotY: 2.1, scale: 1.55, hue: 'gold' },
    { x: 4.25, z: -17.6, rotY: -0.65, scale: 1.52, hue: 'crimson' },
    { x: -12.2, z: -19.2, rotY: 0.65, scale: 1.95, hue: 'orange' },
    { x: 12.2, z: -19.8, rotY: -1.2, scale: 1.92, hue: 'gold' },
    { x: -4.7, z: -20.8, rotY: 0.55, scale: 1.6, hue: 'crimson' },
    { x: 4.7, z: -21.2, rotY: -1.05, scale: 1.58, hue: 'gold' },
    { x: -7.5, z: -19.2, rotY: 1.75, scale: 1.76, hue: 'orange' },
    { x: 7.5, z: -19.8, rotY: -0.85, scale: 1.72, hue: 'crimson' },
    // Rich autumn maples crowning behind the summit shrine (`z = -25.8..-29.5`)
    { x: -8.8, z: -26.2, rotY: 0.4, scale: 1.88, hue: 'crimson' },
    { x: -3.2, z: -26.8, rotY: 1.3, scale: 1.82, hue: 'gold' },
    { x: 3.4, z: -26.6, rotY: -0.9, scale: 1.85, hue: 'orange' },
    { x: 9.2, z: -26.4, rotY: -1.6, scale: 1.86, hue: 'crimson' },
    { x: -15.4, z: -26.5, rotY: 0.8, scale: 2.05, hue: 'gold' },
    { x: 15.6, z: -26.8, rotY: -0.7, scale: 2.02, hue: 'orange' },
  ];

  for (const ts of heroMapleSpecs) {
    const tg = new THREE.Group();
    tg.position.set(ts.x, kyotoGroundY(ts.x, ts.z) - 0.16, ts.z);
    tg.rotation.y = ts.rotY;
    tg.scale.setScalar(ts.scale);

    const trunk = new THREE.Mesh(heroGeos.kyoto_maple_trunk, barkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tg.add(trunk);

    const leafMat =
      ts.hue === 'gold'
        ? mapleFoliageGoldMat
        : ts.hue === 'orange'
          ? mapleFoliageOrangeMat
          : mapleFoliageCrimsonMat;
    const leaves = new THREE.Mesh(heroGeos.kyoto_maple_leaves, leafMat);
    leaves.castShadow = true;
    tg.add(leaves);
    scene.add(tg);
  }

  // 4b. 14 Sculpted Blender Japanese Moso Bamboo Groves (raised nodal culms + pointed bamboo leaf sprays!)
  const bambooStalkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4c7238',
      roughness: 0.44,
      metalness: 0.04,
      vertexColors: true,
    }),
  );
  const mosoBambooLeafMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5f873c',
      emissive: '#1e2e10',
      emissiveIntensity: 0.14,
      roughness: 0.62,
      metalness: 0.0,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
  );
  const bambooGroveSpecs: readonly [number, number, number, number][] = [
    [-3.45, -3.6, 0.35, 1.05],
    [3.55, -4.1, -0.75, 1.02],
    [-4.95, -6.2, 1.2, 1.18],
    [5.05, -6.8, -1.4, 1.16],
    [-3.75, -8.8, 0.85, 1.08],
    [3.85, -9.4, -0.55, 1.12],
    [-5.4, -12.0, 2.1, 1.24],
    [5.5, -12.8, -1.9, 1.2],
    [-3.95, -15.0, 0.4, 1.12],
    [4.05, -15.6, -0.8, 1.15],
    [-5.8, -18.4, 1.65, 1.26],
    [5.9, -19.0, -1.25, 1.22],
    [-4.8, -23.5, 0.9, 1.28],
    [4.9, -23.8, -1.1, 1.28],
  ];
  for (const [bx, bz, rotY, sc] of bambooGroveSpecs) {
    const bg = new THREE.Group();
    bg.position.set(bx, kyotoGroundY(bx, bz) - 0.14, bz);
    bg.rotation.y = rotY;
    bg.scale.setScalar(sc);
    const stalks = new THREE.Mesh(heroGeos.kyoto_bamboo_stalks, bambooStalkMat);
    stalks.castShadow = true;
    stalks.receiveShadow = true;
    bg.add(stalks);
    const bLeaves = new THREE.Mesh(heroGeos.kyoto_bamboo_leaves, mosoBambooLeafMat);
    bLeaves.castShadow = true;
    bg.add(bLeaves);
    scene.add(bg);
  }

  // 96 Mid/Outer Rising-Hillside Autumn Maple Trees (Instanced Trunks + Layered Translucent Momiji Leaf Spray Cards — ZERO dodecahedrons!)
  const hillMapleTrunkGeo = track(new THREE.CylinderGeometry(0.14, 0.28, 3.8, 7));
  hillMapleTrunkGeo.translate(0, 1.9, 0);
  // Arched curved alpha-cutout momiji foliage canopy spray card (ZERO low-poly faceted balls!)
  const hillSprayGeo = track(new THREE.PlaneGeometry(3.2, 3.2, 2, 2));
  {
    const hp = hillSprayGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      const lx = hp.getX(i);
      const ly = hp.getY(i);
      const r2 = (lx * lx + ly * ly) / 5.2;
      hp.setZ(i, -r2 * 0.42);
    }
    hillSprayGeo.computeVertexNormals();
  }
  const hillMapleData: { x: number; z: number; sc: number; hue: 0 | 1 | 2 }[] = [];
  for (let mi = 0; mi < 96; mi++) {
    const isNearFlank = mi >= 64;
    const isRear = mi >= 40 && mi < 64;
    const seed = 1400 + mi * 23;
    let mx: number;
    let mz: number;
    if (isRear) {
      mx = (hashRand(seed) - 0.5) * 62.0;
      mz = -26.5 - hashRand(seed + 1) * 24.0;
    } else if (isNearFlank) {
      const side = mi % 2 === 0 ? -1 : 1;
      mx = side * (6.5 + hashRand(seed) * 34.0);
      mz = -1.1 - hashRand(seed + 1) * 7.8;
    } else {
      const side = mi % 2 === 0 ? -1 : 1;
      mx = side * (10.5 + hashRand(seed) * 28.0);
      mz = -1.5 - hashRand(seed + 1) * 44.0;
    }
    if (!isClearOfTrail(mx, mz, 4.8)) continue;
    hillMapleData.push({
      x: mx,
      z: mz,
      sc: 0.95 + hashRand(seed + 2) * 0.82,
      hue: (mi % 3) as 0 | 1 | 2,
    });
  }
  const hillTrunkInst = track(
    new THREE.InstancedMesh(hillMapleTrunkGeo, hillsideBarkMat, hillMapleData.length),
  );
  const crownMats = [mapleFoliageCrimsonMat, mapleFoliageOrangeMat, mapleFoliageGoldMat] as const;
  const crownLists: {
    pos: [number, number, number];
    sc: [number, number, number];
    rotX: number;
    rotY: number;
    rotZ: number;
  }[][] = [[], [], []];
  hillMapleData.forEach((m, idx) => {
    const gy = kyotoGroundY(m.x, m.z) - 0.25;
    dummyObj.position.set(m.x, gy, m.z);
    dummyObj.scale.setScalar(m.sc);
    dummyObj.rotation.set(0, idx * 1.1, Math.sin(idx * 2.1) * 0.08);
    dummyObj.updateMatrix();
    hillTrunkInst.setMatrixAt(idx, dummyObj.matrix);

    // 5 crossed layered translucent momiji foliage spray fans crowning each hillside maple!
    const targetList = crownLists[m.hue];
    if (targetList) {
      for (const [ox, oy, oz, sx, sy, rx, ryOff, rz] of [
        [0, 4.15, 0, 1.32, 1.12, 0.22, 0.0, 0.08],
        [0.05, 4.05, 0.05, 1.28, 1.08, -0.18, 1.48, -0.1],
        [1.05, 3.45, 0.58, 1.05, 0.92, 0.34, 0.62, -0.22],
        [-0.98, 3.55, -0.48, 1.08, 0.95, -0.28, -0.74, 0.24],
        [0.12, 4.55, -0.22, 1.18, 0.98, 0.72, 2.2, 0.12],
      ] as const) {
        targetList.push({
          pos: [m.x + ox * m.sc, gy + oy * m.sc, m.z + oz * m.sc],
          sc: [sx * m.sc, sy * m.sc, sx * m.sc],
          rotX: rx,
          rotY: idx * 0.9 + ryOff,
          rotZ: rz,
        });
      }
    }
  });
  hillTrunkInst.instanceMatrix.needsUpdate = true;
  scene.add(hillTrunkInst);

  crownLists.forEach((list, hi) => {
    const mat = crownMats[hi];
    if (!mat || list.length === 0) return;
    const inst = track(new THREE.InstancedMesh(hillSprayGeo, mat, list.length));
    list.forEach((item, idx) => {
      dummyObj.position.set(item.pos[0], item.pos[1], item.pos[2]);
      dummyObj.scale.set(item.sc[0], item.sc[1], item.sc[2]);
      dummyObj.rotation.set(item.rotX, item.rotY, item.rotZ);
      dummyObj.updateMatrix();
      inst.setMatrixAt(idx, dummyObj.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  });

  // Lush Overhanging & Mid-Forest Translucent 7-Lobed Japanese Momiji Canopy Clusters (using high-res mapleSpray!)
  const clusterGeo = hillSprayGeo;
  const clusterMats = [mapleFoliageCrimsonMat, mapleFoliageOrangeMat, mapleFoliageGoldMat] as const;
  const clusterSpecs: [number, number, number, number, 0 | 1 | 2, number][] = [
    // Hero overhanging maple canopy arching over Torii stairs
    [-2.15, 3.65, -2.9, 0.35, 0, 1.0],
    [2.25, 3.55, -3.5, -0.45, 2, 1.0],
    [-3.65, 3.15, -4.8, 0.25, 1, 1.05],
    [3.75, 3.25, -5.2, -0.35, 0, 1.05],
    [-2.4, 4.15, -6.2, 0.28, 2, 1.0],
    [2.3, 4.2, -8.4, -0.32, 0, 1.0],
    [-4.1, 3.75, -9.4, 0.38, 1, 1.1],
    [4.0, 3.85, -10.2, -0.28, 2, 1.1],
    [-2.5, 4.75, -12.6, 0.42, 0, 1.05],
    [2.4, 4.95, -15.2, -0.38, 2, 1.05],
    [-4.4, 4.55, -16.5, 0.3, 1, 1.15],
    [4.4, 4.65, -17.4, -0.4, 0, 1.15],
  ];
  // Dense mid-canopy autumn maple volumes filling left, right, near-oblique flanks & rear summit ridge (strictly z <= -1.0!)
  for (let ci = 0; ci < 180; ci++) {
    const seed = 2200 + ci * 19;
    const isNearFlank = ci >= 120;
    const isRear = ci >= 72 && ci < 120;
    const side = ci % 2 === 0 ? -1 : 1;
    const cx = isRear
      ? (hashRand(seed) - 0.5) * 34.0
      : isNearFlank
        ? side * (4.2 + hashRand(seed) * 24.0)
        : side * (3.6 + hashRand(seed) * 20.5);
    const cz = isRear
      ? -24.0 - hashRand(seed + 1) * 16.0
      : isNearFlank
        ? -1.05 - hashRand(seed + 1) * 7.6
        : -1.4 - hashRand(seed + 1) * 32.0;
    const cy =
      kyotoGroundY(cx, cz) +
      (isRear ? 3.4 + hashRand(seed + 2) * 6.5 : 2.2 + hashRand(seed + 2) * 4.5);
    const rotZ = (hashRand(seed + 3) - 0.5) * 0.9;
    const hue = (ci % 3) as 0 | 1 | 2;
    const sc = (isRear ? 1.25 : 0.95) + hashRand(seed + 4) * 0.72;
    clusterSpecs.push([cx, cy, cz, rotZ, hue, sc]);
  }
  const clusterGroups: [number, number, number, number, number][][] = [[], [], []];
  for (const [ox, oy, oz, rotZ, hue, sc] of clusterSpecs) {
    const bucket = clusterGroups[hue];
    if (!bucket) continue;
    bucket.push([ox, oy, oz, rotZ, sc]);
    bucket.push([ox * 0.97, oy + 0.22, oz - 0.48, rotZ + 0.72, sc * 0.96]);
  }
  clusterGroups.forEach((items, hi) => {
    const mat = clusterMats[hi];
    if (!mat || items.length === 0) return;
    const inst = track(new THREE.InstancedMesh(clusterGeo, mat, items.length));
    items.forEach(([ox, oy, oz, rotZ, sc], idx) => {
      dummyObj.position.set(ox, oy, oz);
      dummyObj.scale.setScalar(sc);
      dummyObj.rotation.set(idx % 2 === 0 ? 0.22 : -0.18, rotZ * 0.85, rotZ * 0.6);
      dummyObj.updateMatrix();
      inst.setMatrixAt(idx, dummyObj.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  });
}
