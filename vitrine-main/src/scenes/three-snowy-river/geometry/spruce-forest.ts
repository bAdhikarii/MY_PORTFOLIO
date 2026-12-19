import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { createTaperedBranchGeometry, hash3, sampleTerrainHeight } from './slab-math';
import {
  createSpruceBoughEvergreenGeometry,
  createSpruceBoughSnowCapGeometry,
} from './spruce-boughs';

export interface SpruceTreeSpec {
  x: number;
  z: number;
  height: number;
  baseRadius: number;
  tiers: number;
  seed: number;
}

export interface ShudderableSpruceTree {
  index: number;
  pivot: THREE.Group;
  upperPivot: THREE.Group;
  hitProxy: THREE.Mesh;
  origin: THREE.Vector3;
  height: number;
  baseRadius: number;
  perchPointWorld: THREE.Vector3;
  shudderAmp: number;
  shudderTimer: number;
  shudderAxis: number;
}

export interface SpruceForestResult {
  group: THREE.Group;
  trees: ShudderableSpruceTree[];
}

export function buildSnowLadenSpruceForest(
  specs: SpruceTreeSpec[],
  barkMat: THREE.Material,
  evergreenMat: THREE.Material,
  snowCapMat: THREE.Material,
  disposables: DisposableBag,
): SpruceForestResult {
  const group = new THREE.Group();
  const boughGeo = disposables.track(createSpruceBoughEvergreenGeometry());
  const snowGeo = disposables.track(createSpruceBoughSnowCapGeometry());
  const hitProxyMat = disposables.track(new THREE.MeshBasicMaterial({ visible: false }));
  const trees: ShudderableSpruceTree[] = [];
  const dummy = new THREE.Object3D();

  for (const [treeIdx, spec] of specs.entries()) {
    const groundY = sampleTerrainHeight(spec.x, spec.z);
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, groundY, spec.z);
    group.add(pivot);

    const splitY = spec.height * 0.46;
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, splitY, 0);
    pivot.add(upperPivot);

    const trunkR = 0.085 + spec.height * 0.014;
    const midOffX = (hash3(spec.seed, 1, 2) - 0.5) * 0.08;
    const midOffZ = (hash3(spec.seed, 3, 4) - 0.5) * 0.08;

    const lowerTrunkGeo = disposables.track(
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0, -0.14, 0),
          new THREE.Vector3(midOffX * 0.5, splitY * 0.55, midOffZ * 0.5),
          new THREE.Vector3(midOffX, splitY + 0.06, midOffZ),
        ],
        trunkR,
        trunkR * 0.58,
        14,
        14,
        0.06,
      ),
    );
    const lowerTrunk = new THREE.Mesh(lowerTrunkGeo, barkMat);
    lowerTrunk.castShadow = true;
    lowerTrunk.receiveShadow = true;
    pivot.add(lowerTrunk);

    const upperTrunkGeo = disposables.track(
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(midOffX, -0.04, midOffZ),
          new THREE.Vector3(midOffX * 0.4, (spec.height - splitY) * 0.5, midOffZ * 0.4),
          new THREE.Vector3(0, spec.height * 0.96 - splitY, 0),
        ],
        trunkR * 0.6,
        0.014,
        14,
        12,
        0.05,
      ),
    );
    const upperTrunk = new THREE.Mesh(upperTrunkGeo, barkMat);
    upperTrunk.castShadow = true;
    upperTrunk.receiveShadow = true;
    upperPivot.add(upperTrunk);

    const lowerBoughs: THREE.Matrix4[] = [];
    const lowerSnow: THREE.Matrix4[] = [];
    const upperBoughs: THREE.Matrix4[] = [];
    const upperSnow: THREE.Matrix4[] = [];

    const denseTiers = Math.round(spec.tiers * 1.15);
    for (let tier = 0; tier < denseTiers; tier++) {
      const frac = tier / (denseTiers - 1);
      const localY = spec.height * (0.1 + frac * 0.86);
      const isUpper = localY >= splitY;
      const relY = isUpper ? localY - splitY : localY;

      const tierRad = spec.baseRadius * (1 - frac ** 0.88 * 0.84);
      const boughsInWhorl = Math.max(5, Math.round(10 - frac * 4.2));
      const goldenTwist = tier * 2.39996 + spec.seed;

      for (let b = 0; b < boughsInWhorl; b++) {
        const h1 = hash3(spec.seed + tier * 13, b * 17, 1.1);
        const h2 = hash3(spec.seed + tier * 29, b * 23, 5.7);
        const yaw = goldenTwist + (b / boughsInWhorl) * Math.PI * 2 + (h1 - 0.5) * 0.35;

        const lenScale = tierRad * (0.85 + h2 * 0.32);
        const wScale = tierRad * (0.78 + h1 * 0.28);
        const pitch = 0.14 + (1 - frac) * 0.18 + (h1 - 0.5) * 0.1;

        dummy.position.set(0, relY + (h2 - 0.5) * 0.06, 0);
        dummy.rotation.set(pitch, yaw, (h1 - 0.5) * 0.14);
        dummy.scale.set(wScale, 0.85 + (1 - frac) * 0.35, lenScale);
        dummy.updateMatrix();
        (isUpper ? upperBoughs : lowerBoughs).push(dummy.matrix.clone());

        if (h2 > 0.08) {
          dummy.scale.set(
            wScale * 0.96,
            (0.85 + (1 - frac) * 0.45) * (0.82 + h1 * 0.36),
            lenScale * 0.95,
          );
          dummy.updateMatrix();
          (isUpper ? upperSnow : lowerSnow).push(dummy.matrix.clone());
        }
      }
    }

    dummy.position.set(0, spec.height * 0.96 - splitY, 0);
    dummy.rotation.set(-Math.PI * 0.42, spec.seed, 0);
    dummy.scale.set(0.18, 0.24, 0.36);
    dummy.updateMatrix();
    upperBoughs.push(dummy.matrix.clone());
    upperSnow.push(dummy.matrix.clone());

    const addInst = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[],
    ) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      for (const [i, m] of mats.entries()) inst.setMatrixAt(i, m);
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      parent.add(inst);
    };

    addInst(pivot, boughGeo, evergreenMat, lowerBoughs);
    addInst(pivot, snowGeo, snowCapMat, lowerSnow);
    addInst(upperPivot, boughGeo, evergreenMat, upperBoughs);
    addInst(upperPivot, snowGeo, snowCapMat, upperSnow);

    const hitProxy = new THREE.Mesh(
      disposables.track(new THREE.ConeGeometry(spec.baseRadius * 1.05, spec.height * 0.95, 8)),
      hitProxyMat,
    );
    hitProxy.position.y = spec.height * 0.5;
    hitProxy.userData.pineTreeIndex = treeIdx;
    pivot.add(hitProxy);

    const perchY = groundY + spec.height * 0.62;
    const perchOut = spec.baseRadius * 0.46;
    const perchPointWorld = new THREE.Vector3(
      spec.x + perchOut * 0.65,
      perchY,
      spec.z + perchOut * 0.78,
    );

    trees.push({
      index: treeIdx,
      pivot,
      upperPivot,
      hitProxy,
      origin: new THREE.Vector3(spec.x, groundY, spec.z),
      height: spec.height,
      baseRadius: spec.baseRadius,
      perchPointWorld,
      shudderAmp: 0,
      shudderTimer: 0,
      shudderAxis: 0.4,
    });
  }

  return { group, trees };
}
