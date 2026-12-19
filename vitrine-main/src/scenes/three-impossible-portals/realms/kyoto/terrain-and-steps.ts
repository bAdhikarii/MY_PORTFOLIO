import * as THREE from 'three/webgpu';
import type { HeroGeometryMap, TrackDisposable } from '../../types';
import { hashRand, isClearOfTrail, kyotoGroundY, type KyotoMaterials, trailY } from './materials';

export function addKyotoTerrainAndSteps(
  scene: THREE.Scene,
  heroGeos: HeroGeometryMap,
  mats: KyotoMaterials,
  track: TrackDisposable,
): void {
  const { stoneMat, bambooRailMat, mossGroundMat, cedarTimberMat } = mats;

  // 1. Extended Entry Stone Landing (`z = +2.4` to `-2.4`) + Sculpted Hand-Hewn Irregular Mossy Granite Steps + Bamboo Handrails!
  const landingGeo = track(new THREE.BoxGeometry(6.2, 0.36, 5.4));
  const landing = new THREE.Mesh(landingGeo, stoneMat);
  landing.position.set(0, -0.24, -0.2);
  landing.receiveShadow = true;
  scene.add(landing);

  const curbSideGeo = track(new THREE.BoxGeometry(0.42, 0.34, 0.98));
  const railPostGeo = track(new THREE.CylinderGeometry(0.042, 0.048, 0.92, 12));
  const railBarGeo = track(new THREE.CylinderGeometry(0.032, 0.032, 2.85, 12));

  for (let i = 0; i < 25; i++) {
    const sz = -2.6 - i * 0.92;
    const sy = trailY(sz);
    // Alternating mirrored & subtly varied Blender hand-hewn 4-flagstone steps (ZERO sterile repeated boxes!)
    const step = new THREE.Mesh(heroGeos.kyoto_stone_step, stoneMat);
    step.position.set((i % 2 === 0 ? 1 : -1) * 0.025, sy, sz);
    step.scale.set(i % 2 === 0 ? 1 : -1, 1.0, 1.02);
    step.rotation.y = Math.sin(i * 2.3) * 0.012;
    step.receiveShadow = true;
    step.castShadow = true;
    scene.add(step);

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(curbSideGeo, stoneMat);
      curb.position.set(side * 2.28 + Math.sin(i * 1.7 + side) * 0.02, sy + 0.02, sz);
      curb.rotation.y = Math.cos(i * 2.1 + side) * 0.03;
      curb.receiveShadow = true;
      scene.add(curb);

      if (i % 3 === 0 && i < 22) {
        const post = new THREE.Mesh(railPostGeo, cedarTimberMat);
        post.position.set(side * 2.26, sy + 0.56, sz);
        scene.add(post);
        const rail = new THREE.Mesh(railBarGeo, bambooRailMat);
        rail.rotation.x = Math.PI / 2 - 0.072;
        rail.position.set(side * 2.26, sy + 0.96, sz - 1.38);
        scene.add(rail);
      }
    }
  }

  const terrainGeo = track(new THREE.PlaneGeometry(132, 124, 84, 78));
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i) - 24.0;
      const wy = kyotoGroundY(wx, wz) - 0.16;
      pos.setXYZ(i, wx, wy, wz);
    }
    terrainGeo.computeVertexNormals();
  }
  const forestFloor = new THREE.Mesh(terrainGeo, mossGroundMat);
  forestFloor.receiveShadow = true;
  scene.add(forestFloor);

  // Stacked mossy granite retaining wall blocks (`石垣`) along both flanks of the stairs
  const wallStoneGeo = track(new THREE.BoxGeometry(0.55, 0.42, 0.92));
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 21; wi++) {
      const wz = -2.8 - wi * 0.94;
      const wy = trailY(wz);
      const wb = new THREE.Mesh(wallStoneGeo, stoneMat);
      wb.position.set(side * 2.68 + Math.sin(wi * 1.9) * 0.04, wy + 0.04, wz);
      wb.rotation.y = Math.sin(wi * 2.7 + side) * 0.08;
      wb.receiveShadow = true;
      scene.add(wb);
    }
  }

  const dummyObj = new THREE.Object3D();

  // 54 Mossy Granite Boulders & Rock Outcrops carpeting stair flanks & wooded slopes!
  const boulderGeo = track(new THREE.DodecahedronGeometry(0.55, 2));
  const boulderPositions: [number, number, number][] = [
    [-3.15, -3.9, 1.05],
    [3.25, -4.4, 0.92],
    [-3.5, -7.2, 0.88],
    [3.45, -8.1, 1.02],
    [-3.4, -9.8, 1.25],
    [3.5, -11.4, 1.15],
    [-3.8, -14.2, 1.08],
    [3.65, -15.6, 0.95],
    [-4.2, -18.2, 1.18],
    [4.1, -18.8, 1.12],
    [-5.6, -5.8, 1.35],
    [5.8, -6.2, 1.28],
  ];
  for (let bi = 0; bi < 74; bi++) {
    const side = bi % 2 === 0 ? -1 : 1;
    const isNearFlank = bi >= 42;
    const rx = isNearFlank
      ? side * (3.6 + hashRand(bi * 19 + 1) * 24.0)
      : side * (3.8 + hashRand(bi * 7 + 1) * 24.0);
    const rz = isNearFlank
      ? -1.0 - hashRand(bi * 23 + 3) * 8.5
      : -1.1 - hashRand(bi * 11 + 3) * 38.0;
    if (!isClearOfTrail(rx, rz, 3.2)) continue;
    boulderPositions.push([rx, rz, 0.78 + hashRand(bi * 13 + 5) * 1.15]);
  }
  const boulderInst = track(new THREE.InstancedMesh(boulderGeo, stoneMat, boulderPositions.length));
  boulderPositions.forEach(([bx, bz, sc], idx) => {
    dummyObj.position.set(bx, kyotoGroundY(bx, bz) + 0.08, bz);
    dummyObj.scale.set(sc * 1.25, sc * 0.68, sc);
    dummyObj.rotation.set(bx * 0.4, bz * 0.7, 0.25);
    dummyObj.updateMatrix();
    boulderInst.setMatrixAt(idx, dummyObj.matrix);
  });
  boulderInst.instanceMatrix.needsUpdate = true;
  scene.add(boulderInst);
}
