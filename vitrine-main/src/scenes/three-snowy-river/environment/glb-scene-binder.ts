import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { HERO_HERON_FOOT_TO_ROOT_Y } from '../config/constants';
import { buildFerrySignpostAndTools } from '../geometry/dock-props';
import {
  buildRiverbedGravelScatter,
  buildScatteredBankScreeAndIceRim,
} from '../geometry/riverbed-and-rocks';
import { buildShorelineSedgeTufts } from '../geometry/shore-foliage';
import { sampleTerrainHeight, WATER_Y } from '../geometry/slab-math';
import type { ShudderableSpruceTree, SpruceTreeSpec } from '../geometry/spruce-forest';
import type {
  ActiveMoodPalette,
  LoadedSnowyRiverAssets,
  SharedRiverUniforms,
  SnowyRiverParams,
} from '../types';
import type { DioramaFoliageMaterials } from './diorama-foliage-materials';
import type { DioramaStoneTimberMaterials } from './diorama-stone-timber-materials';

export interface BoundGlbSceneSystem {
  spruceTrees: ShudderableSpruceTree[];
  crownPerchNodes: (THREE.Object3D | undefined)[];
  pineHitProxies: THREE.Mesh[];
  bollardRopeAnchorWorld: THREE.Vector3;
  worldChimneyTop: THREE.Vector3;
  stoneLanternCandleFlame: THREE.Mesh;
  update: (
    simDt: number,
    elapsed: number,
    params: SnowyRiverParams,
    activePalette: ActiveMoodPalette,
    uniforms: SharedRiverUniforms,
    lanternsVisible: boolean,
  ) => void;
}

const SPRUCE_SPECS: SpruceTreeSpec[] = [
  { x: -5.42, z: -2.72, height: 3.95, baseRadius: 1.18, tiers: 9, seed: 1.3 },
  { x: -3.95, z: -3.62, height: 5.25, baseRadius: 1.24, tiers: 11, seed: 4.7 },
  { x: -2.18, z: -3.28, height: 4.45, baseRadius: 1.28, tiers: 10, seed: 8.2 },
  { x: -0.62, z: -3.35, height: 5.55, baseRadius: 1.34, tiers: 12, seed: 12.6 },
  { x: 1.05, z: -3.12, height: 4.15, baseRadius: 1.22, tiers: 9, seed: 16.9 },
  { x: 2.95, z: -2.88, height: 4.55, baseRadius: 1.14, tiers: 10, seed: 21.4 },
  { x: 4.72, z: -2.35, height: 3.25, baseRadius: 1.08, tiers: 8, seed: 26.8 },
];

const STEP_COORDS: readonly [number, number, number, number][] = [
  [-3.12, -0.82, 0.28, 0.4],
  [-2.74, -0.48, 0.25, 1.1],
  [-2.38, -0.18, 0.27, 0.7],
  [-2.04, 0.05, 0.29, -0.2],
  [-1.42, 0.42, 0.26, 0.9],
];

const BOULDER_SPECS: readonly [number, number, number, number, number, number][] = [
  [-4.35, 0.95, 0.72, 0.42, 0.62, 3.1],
  [-3.45, 1.55, 0.64, 0.34, 0.52, 7.4],
  [-2.25, 1.28, 0.46, 0.28, 0.4, 11.8],
  [-4.85, -0.25, 0.82, 0.48, 0.68, 15.2],
  [0.72, -1.35, 0.68, 0.36, 0.56, 19.6],
  [3.35, -1.48, 0.74, 0.4, 0.58, 24.3],
  [4.45, -1.18, 0.52, 0.3, 0.46, 28.7],
  [-0.18, -0.88, 0.38, 0.22, 0.32, 33.1],
];

export function bindGlbSceneObjects(
  scene: THREE.Scene,
  assets: LoadedSnowyRiverAssets,
  foliageMats: DioramaFoliageMaterials,
  stoneTimberMats: DioramaStoneTimberMaterials,
  exposedRootMat: THREE.MeshStandardMaterial,
  disposables: DisposableBag,
): BoundGlbSceneSystem {
  const { glbAsset, cedarWebP, lanternTex, ferrySignTex } = assets;

  const riverbedGravelScatter = buildRiverbedGravelScatter(
    stoneTimberMats.riverbedStoneMat,
    disposables,
  );
  scene.add(riverbedGravelScatter);

  scene.add(glbAsset.scene);

  // Hide GLB SkiffGroup so the procedural panda angler + clinker skiff hero rig owns the skiff.
  const glbSkiffUnused = glbAsset.getNode('SkiffGroup');
  if (glbSkiffUnused) {
    glbSkiffUnused.visible = false;
  }

  const bindGlbMesh = (
    name: string,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
  ) => {
    const obj = glbAsset.getNode(name);
    if (!obj) return;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = mat;
        child.castShadow = castShadow;
        child.receiveShadow = receiveShadow;
      }
    });
  };

  bindGlbMesh('UndercutCliffBoulders', stoneTimberMats.shorelineBoulderMat, true, true);
  bindGlbMesh('DanglingCutawayRoots', exposedRootMat, false, false);
  bindGlbMesh('SubmergedRiverbedStones', stoneTimberMats.riverbedStoneMat, false, true);
  bindGlbMesh('ShorelineFerns', foliageMats.shorelineFernMat, false, true);
  bindGlbMesh('Bamboo_Culms', foliageMats.bambooCulmMat, false, false);
  // Keep bamboo leaves shadow-free so radial rosettes do not cast geometric star shadows onto snow.
  bindGlbMesh('Bamboo_Leaves', foliageMats.bambooLeafMat, false, false);

  const accentBamboo = glbAsset.getNode('WeepingBambooGrove') ?? new THREE.Group();

  glbAsset.scene.updateMatrixWorld(true);
  const pineHitProxyMat = disposables.track(new THREE.MeshBasicMaterial({ visible: false }));
  const spruceTrees: ShudderableSpruceTree[] = [];
  const crownPerchNodes: (THREE.Object3D | undefined)[] = [];

  for (const [treeIdx, spec] of SPRUCE_SPECS.entries()) {
    const pivot =
      (glbAsset.getNode(`SpruceTree_${treeIdx}`) as THREE.Group | undefined) ?? new THREE.Group();
    const upperPivot =
      (glbAsset.getNode(`SpruceTree_${treeIdx}_Upper`) as THREE.Group | undefined) ??
      new THREE.Group();
    const crownPerchNode = glbAsset.getNode(`SpruceTree_${treeIdx}_CrownPerch`);
    crownPerchNodes.push(crownPerchNode);

    bindGlbMesh(`SpruceTree_${treeIdx}_Bark`, foliageMats.barkMat, true, true);
    bindGlbMesh(`SpruceTree_${treeIdx}_Needles`, foliageMats.spruceEvergreenMat, false, true);
    bindGlbMesh(`SpruceTree_${treeIdx}_Snow`, foliageMats.snowPillowMat, true, true);
    bindGlbMesh(`SpruceTree_${treeIdx}_Upper_Bark`, foliageMats.barkMat, true, true);
    bindGlbMesh(`SpruceTree_${treeIdx}_Upper_Needles`, foliageMats.spruceEvergreenMat, false, true);
    bindGlbMesh(`SpruceTree_${treeIdx}_Upper_Snow`, foliageMats.snowPillowMat, true, true);

    const hitProxy = new THREE.Mesh(
      disposables.track(new THREE.ConeGeometry(spec.baseRadius * 1.05, spec.height * 0.95, 8)),
      pineHitProxyMat,
    );
    hitProxy.position.y = spec.height * 0.5;
    hitProxy.userData.pineTreeIndex = treeIdx;
    pivot.add(hitProxy);

    const groundY = sampleTerrainHeight(spec.x, spec.z);
    const crownWorld = new THREE.Vector3(spec.x, groundY + spec.height * 0.96 + 0.18, spec.z);
    if (crownPerchNode) {
      crownPerchNode.getWorldPosition(crownWorld);
    }
    crownWorld.y += HERO_HERON_FOOT_TO_ROOT_Y;

    spruceTrees.push({
      index: treeIdx,
      pivot,
      upperPivot,
      hitProxy,
      origin: new THREE.Vector3(spec.x, groundY, spec.z),
      height: spec.height,
      baseRadius: spec.baseRadius,
      perchPointWorld: crownWorld,
      shudderAmp: 0,
      shudderTimer: 0,
      shudderAxis: 0.4,
    });
  }
  const pineHitProxies = spruceTrees.map((t) => t.hitProxy);

  const jettyGroup =
    (glbAsset.getNode('JettyGroup') as THREE.Group | undefined) ?? new THREE.Group();
  bindGlbMesh('Jetty_Planks', stoneTimberMats.pierTimberMat, true, true);
  bindGlbMesh('Jetty_Pilings', stoneTimberMats.pierPilingMat, true, true);
  bindGlbMesh('Jetty_Bolts', stoneTimberMats.forgedIronMat, false, true);
  bindGlbMesh('Jetty_Ropes', stoneTimberMats.ropeHempMat, true, true);
  bindGlbMesh('Jetty_Snow', foliageMats.snowPillowMat, true, true);

  {
    const jIcicleGeo = disposables.track(new THREE.ConeGeometry(0.011, 1.0, 6));
    jIcicleGeo.rotateX(Math.PI);
    jIcicleGeo.translate(0, -0.5, 0);
    const iDummy = new THREE.Object3D();
    const jIcicles = new THREE.InstancedMesh(jIcicleGeo, foliageMats.icicleMat, 28);
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const t = Math.floor(i / 2) / 13;
      const px = 0.25 + t * 2.38;
      const len = 0.08 + (Math.sin(i * 19.7) * 0.5 + 0.5) * 0.14;
      iDummy.position.set(px, 0.315, side * 0.69);
      iDummy.rotation.set(0, i * 1.1, 0);
      iDummy.scale.set(0.85, len, 0.85);
      iDummy.updateMatrix();
      jIcicles.setMatrixAt(i, iDummy.matrix);
    }
    jIcicles.instanceMatrix.needsUpdate = true;
    jettyGroup.add(jIcicles);
  }
  jettyGroup.updateMatrixWorld(true);
  const bollardRopeAnchorWorld = new THREE.Vector3(2.54, 0.55, 0.54).applyMatrix4(
    jettyGroup.matrixWorld,
  );

  const stoneLanternGroup =
    (glbAsset.getNode('StoneLanternGroup') as THREE.Group | undefined) ?? new THREE.Group();
  bindGlbMesh('StoneLantern_Body', stoneTimberMats.stoneLanternGraniteMat, true, true);
  bindGlbMesh('StoneLantern_Snow', foliageMats.snowPillowMat, true, true);

  const candleFlameMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#fff6cc',
      emissive: new THREE.Color('#ffaa3b'),
      emissiveIntensity: 5.0,
      roughness: 0.2,
    }),
  );
  const stoneLanternFlame = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.042, 12, 10)),
    candleFlameMat,
  );
  stoneLanternFlame.scale.set(0.85, 1.45, 0.85);
  stoneLanternFlame.position.set(0, 0.97, 0);
  stoneLanternGroup.add(stoneLanternFlame);

  const stoneLanternSpot = new THREE.SpotLight('#ff9a36', 9.5, 6.8, 1.18, 0.72, 1.8);
  stoneLanternSpot.position.set(0, 1.07, 0);
  stoneLanternSpot.target.position.set(0, 0.0, 0);
  stoneLanternGroup.add(stoneLanternSpot, stoneLanternSpot.target);

  const stoneLanternFireboxGlow = new THREE.PointLight('#ff9430', 1.15, 2.2, 2.0);
  stoneLanternFireboxGlow.position.set(0, 0.94, 0);
  stoneLanternGroup.add(stoneLanternFireboxGlow);

  const cottageX = -3.92;
  const cottageZ = -1.94;
  const cottageTrimMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#221710',
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.16,
      vertexColors: true,
    }),
  );
  const cottageLanternMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: lanternTex,
      emissiveMap: lanternTex,
      emissive: new THREE.Color('#ff9a36'),
      emissiveIntensity: 3.4,
      roughness: 0.36,
    }),
  );
  const cottageGroup =
    (glbAsset.getNode('CottageGroup') as THREE.Group | undefined) ?? new THREE.Group();
  bindGlbMesh('Cottage_StonePlinth', stoneTimberMats.carvedGraniteMat, true, true);
  bindGlbMesh('Cottage_TimberWalls', stoneTimberMats.pierTimberMat, true, true);
  bindGlbMesh('Cottage_TimberTrim', cottageTrimMat, true, true);
  bindGlbMesh('Cottage_WindowPanes', stoneTimberMats.cottageWindowGlowMat, false, false);
  bindGlbMesh('Cottage_RoofTiles', stoneTimberMats.clayTileMat, true, true);
  bindGlbMesh('Cottage_RoofSnow', foliageMats.snowPillowMat, true, true);
  bindGlbMesh('Cottage_PropSnow', foliageMats.snowPillowMat, true, true);
  bindGlbMesh('Cottage_Firewood', stoneTimberMats.splitWoodMat, true, true);
  bindGlbMesh('Cottage_Hatchet', stoneTimberMats.forgedIronMat, true, true);
  bindGlbMesh('Cottage_EaveLanternCage', cottageTrimMat, true, false);
  bindGlbMesh('Cottage_EaveLanternCore', cottageLanternMat, false, false);

  {
    const cIcicleGeo = disposables.track(new THREE.ConeGeometry(0.012, 1.0, 6));
    cIcicleGeo.rotateX(Math.PI);
    cIcicleGeo.translate(0, -0.5, 0);
    const cDummy = new THREE.Object3D();
    const cIcicles = new THREE.InstancedMesh(cIcicleGeo, foliageMats.icicleMat, 24);
    for (let i = 0; i < 24; i++) {
      const frac = i / 23;
      const ex = (frac - 0.5) * 2.52;
      const edgeT = Math.abs(frac * 2 - 1);
      const eaveEdgeY = 1.35 + edgeT * edgeT * edgeT * 0.085;
      const len = 0.085 + (Math.sin(i * 17.3) * 0.5 + 0.5) * 0.16;
      cDummy.position.set(ex, eaveEdgeY, 1.15);
      cDummy.rotation.set(0, i * 0.8, 0);
      cDummy.scale.set(0.85, len, 0.85);
      cDummy.updateMatrix();
      cIcicles.setMatrixAt(i, cDummy.matrix);
    }
    cIcicles.instanceMatrix.needsUpdate = true;
    cottageGroup.add(cIcicles);
  }

  const cottagePorchLight = new THREE.PointLight('#ff9a38', 3.4, 5.2, 1.8);
  cottagePorchLight.position.set(0.04, 1.06, 1.26);
  cottageGroup.add(cottagePorchLight);

  const cottageWindowLight = new THREE.PointLight('#ff9e3c', 2.4, 4.4, 1.9);
  cottageWindowLight.position.set(1.46, 0.92, 0.08);
  cottageGroup.add(cottageWindowLight);

  const cottageEaveLanternPivot =
    (glbAsset.getNode('Cottage_EaveLanternPivot') as THREE.Group | undefined) ?? new THREE.Group();
  cottageGroup.updateMatrixWorld(true);
  const worldChimneyTop = new THREE.Vector3(-0.66, 2.46, -0.28).applyMatrix4(
    cottageGroup.matrixWorld,
  );

  const signX = 2.05;
  const signZ = -1.78;
  const ferrySignFaceMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: ferrySignTex,
      normalMap: cedarWebP.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  const ferrySignpost = buildFerrySignpostAndTools(
    {
      timberMat: stoneTimberMats.pierTimberMat,
      signFaceMat: ferrySignFaceMat,
      ironMat: stoneTimberMats.forgedIronMat,
      bambooMat: disposables.track(
        new THREE.MeshStandardMaterial({ color: '#9a7b4a', roughness: 0.56, metalness: 0.04 }),
      ),
      snowMat: foliageMats.snowPillowMat,
    },
    disposables,
  );
  ferrySignpost.position.set(signX, sampleTerrainHeight(signX, signZ) - 0.02, signZ);
  ferrySignpost.rotation.y = -0.32;
  scene.add(ferrySignpost);

  for (const [sx, sz, rad, rotY] of STEP_COORDS) {
    const stone = new THREE.Mesh(
      disposables.track(new THREE.CylinderGeometry(rad, rad * 1.12, 0.09, 7)),
      stoneTimberMats.carvedGraniteMat,
    );
    stone.position.set(sx, sampleTerrainHeight(sx, sz) - 0.015, sz);
    stone.rotation.y = rotY;
    stone.castShadow = false;
    stone.receiveShadow = true;
    scene.add(stone);
  }

  const bankScreeAndIce = buildScatteredBankScreeAndIceRim(
    foliageMats.bankScreeMat,
    foliageMats.shoreIceMat,
    BOULDER_SPECS,
    [cottageX, cottageZ],
    disposables,
  );
  scene.add(bankScreeAndIce);

  const shorelineSedge = buildShorelineSedgeTufts(
    [
      { pos: [-2.85, WATER_Y - 0.02, 1.38], count: 8, scale: 0.82, seed: 2.1 },
      { pos: [-1.95, WATER_Y - 0.02, 1.02], count: 7, scale: 0.72, seed: 5.4 },
      { pos: [0.35, WATER_Y - 0.02, -0.78], count: 8, scale: 0.76, seed: 8.8 },
      { pos: [2.75, WATER_Y - 0.02, -1.18], count: 7, scale: 0.78, seed: 12.3 },
      { pos: [4.25, WATER_Y - 0.02, -1.12], count: 6, scale: 0.7, seed: 16.7 },
    ],
    foliageMats.sedgeBladeMat,
    disposables,
  );
  scene.add(shorelineSedge);

  const worldPierLanternPos = new THREE.Vector3();

  const update = (
    simDt: number,
    elapsed: number,
    params: SnowyRiverParams,
    activePalette: ActiveMoodPalette,
    uniforms: SharedRiverUniforms,
    lanternsVisible: boolean,
  ) => {
    accentBamboo.rotation.z = Math.sin(elapsed * 0.88) * 0.012 - uniforms.uWindVec.value.x * 0.01;
    shorelineSedge.rotation.z = Math.sin(elapsed * 1.3) * 0.018 - uniforms.uWindVec.value.x * 0.014;

    const lVis = lanternsVisible ? 1 : 0;
    const flicker2 = 0.94 + Math.cos(elapsed * 6.4) * 0.04 + Math.sin(elapsed * 11.9) * 0.024;
    stoneLanternSpot.color.copy(activePalette.lanternColor);
    stoneLanternSpot.intensity =
      9.2 * params.lanternGlow * activePalette.lanternBoost * flicker2 * lVis;
    stoneLanternFireboxGlow.color.copy(activePalette.lanternColor);
    stoneLanternFireboxGlow.intensity =
      1.05 * params.lanternGlow * activePalette.lanternBoost * flicker2 * lVis;
    candleFlameMat.emissiveIntensity = 4.6 * flicker2 * lVis;

    const hearthFlicker = 0.94 + Math.sin(elapsed * 5.6) * 0.04 + Math.cos(elapsed * 11.3) * 0.025;
    cottagePorchLight.color.copy(activePalette.lanternColor);
    cottagePorchLight.intensity =
      3.5 * params.lanternGlow * activePalette.lanternBoost * hearthFlicker * lVis;
    cottageWindowLight.color.copy(activePalette.lanternColor);
    cottageWindowLight.intensity =
      2.5 * params.lanternGlow * activePalette.lanternBoost * hearthFlicker * lVis;
    stoneTimberMats.cottageWindowGlowMat.emissive.copy(activePalette.lanternColor);
    stoneTimberMats.cottageWindowGlowMat.emissiveIntensity =
      2.25 * params.lanternGlow * activePalette.lanternBoost * hearthFlicker * lVis;
    cottageLanternMat.emissive.copy(activePalette.lanternColor);
    cottageLanternMat.emissiveIntensity = 3.2 * hearthFlicker * lVis;
    cottageEaveLanternPivot.rotation.z =
      Math.sin(elapsed * 1.45 + 0.8) * 0.048 - uniforms.uWindVec.value.x * 0.022;

    stoneLanternFlame.getWorldPosition(worldPierLanternPos);
    uniforms.uPierLanternPos.value.copy(worldPierLanternPos);

    for (const tree of spruceTrees) {
      if (tree.shudderAmp > 0.002) {
        tree.shudderTimer += simDt;
        const env = Math.exp(-tree.shudderTimer * 3.0) * tree.shudderAmp;
        const baseWave = Math.sin(tree.shudderTimer * 15.5) * 0.046 * env;
        const upperWave = Math.sin(tree.shudderTimer * 15.5 - 0.62) * 0.118 * env;
        const cosA = Math.cos(tree.shudderAxis);
        const sinA = Math.sin(tree.shudderAxis);
        tree.pivot.rotation.set(baseWave * sinA, 0, baseWave * cosA);
        tree.upperPivot.rotation.set(upperWave * sinA, 0, upperWave * cosA);
        if (env < 0.003) {
          tree.shudderAmp = 0;
          tree.pivot.rotation.set(0, 0, 0);
          tree.upperPivot.rotation.set(0, 0, 0);
        }
      }
    }
  };

  return {
    spruceTrees,
    crownPerchNodes,
    pineHitProxies,
    bollardRopeAnchorWorld,
    worldChimneyTop,
    stoneLanternCandleFlame: stoneLanternFlame,
    update,
  };
}
