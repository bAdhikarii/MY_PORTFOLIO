import type { DisposableBag } from '@engine/core/disposable';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import {
  loadCompressedGLB,
  loadPBRTextureSet,
  type PBRTextureSet,
  yieldToMain,
} from '@engine/three/asset-loader';
import { createAtmosphericBackdropNode, createProceduralSkyPMREM } from '@engine/three/atmosphere';
import * as THREE from 'three/webgpu';
import { ASSET_BASE } from '../config/constants';
import type { HeroGeometryMap, HeroMeshId } from '../types';

export interface StationAssets {
  stationEnvMap: THREE.Texture;
  kyotoEnvMap: THREE.Texture;
  concretePBR: PBRTextureSet;
  cedarPBR: PBRTextureSet;
  soilPBR: PBRTextureSet;
  ballastPBR: PBRTextureSet;
  bronzePBR: PBRTextureSet;
  fernPBR: PBRTextureSet;
  mapleSprayPBR: PBRTextureSet;
  cedarBoughPBR: PBRTextureSet;
  heroGeos: HeroGeometryMap;
  cutawayEmbankmentGeo: THREE.BufferGeometry;
  cutawayCobblesGeo: THREE.BufferGeometry;
  cutawayPipesGeo: THREE.BufferGeometry;
  tracksideFernsGeo: THREE.BufferGeometry;
  tracksideMossGeo: THREE.BufferGeometry;
  chippedCopingGeo: THREE.BufferGeometry;
  canopyGutterGeo: THREE.BufferGeometry;
  ornateDoorwayFrameGeo: THREE.BufferGeometry;
  ornateDoorwayBrassGeo: THREE.BufferGeometry;
}

export async function loadStationAssets(
  renderer: THREE.WebGPURenderer,
  stationScene: THREE.Scene,
  viewportControls: ViewportControlStore,
  bag: DisposableBag,
): Promise<StationAssets> {
  viewportControls.setLoadingProgress(0.06);
  let glbProgress = 0;
  let texDone = 0;
  const totalTexSets = 5;
  const updateLoadRatio = () => {
    const ratio = 0.06 + glbProgress * 0.4 + (texDone / totalTexSets) * 0.2;
    viewportControls.setLoadingProgress(Math.min(0.68, ratio));
  };

  const bindArmUv0 = (pbr: PBRTextureSet): PBRTextureSet => {
    if (pbr.armMap) pbr.armMap.channel = 0;
    texDone += 1;
    updateLoadRatio();
    return pbr;
  };

  const assetBase = ASSET_BASE;
  const assetsPromise = Promise.all([
    loadCompressedGLB(`${assetBase}/scene.glb`, bag, (ratio) => {
      glbProgress = ratio;
      updateLoadRatio();
    }),
    loadPBRTextureSet(`${assetBase}/textures/concrete`, bag, {
      repeat: [3, 3],
      hasArm: true,
      flipY: false,
    }).then(bindArmUv0),
    loadPBRTextureSet(`${assetBase}/textures/cedar`, bag, {
      repeat: [2, 2],
      hasArm: true,
      flipY: false,
    }).then(bindArmUv0),
    loadPBRTextureSet(`${assetBase}/textures/soil`, bag, {
      repeat: [2, 2],
      hasArm: true,
      flipY: false,
    }).then(bindArmUv0),
    loadPBRTextureSet(`${assetBase}/textures/ballast`, bag, {
      repeat: [3, 6],
      hasArm: true,
      flipY: false,
    }).then(bindArmUv0),
    loadPBRTextureSet(`${assetBase}/textures/bronze`, bag, {
      repeat: [2, 4],
      hasArm: true,
      flipY: false,
    }).then(bindArmUv0),
    loadPBRTextureSet(`${assetBase}/textures/fern-frond`, bag, {
      repeat: [1, 1],
      hasArm: false,
      flipY: false,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    }),
    loadPBRTextureSet(`${assetBase}/textures/maple-spray`, bag, {
      repeat: [1, 1],
      hasArm: false,
      flipY: false,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    }),
    loadPBRTextureSet(`${assetBase}/textures/pine-bough`, bag, {
      repeat: [1, 1],
      hasArm: false,
      flipY: false,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    }),
  ]);

  // Directional nocturnal & autumn sky PMREM environments generated while assets stream in parallel
  const stationEnvMap = createProceduralSkyPMREM(renderer, bag, {
    preset: 'nocturnal',
    zenithColor: '#0c1626',
    horizonColor: '#1b2b42',
    nadirColor: '#05080f',
    keyColor: '#98c2f4',
    keyDirection: [-0.55, 0.72, 0.45],
    keyIntensity: 5.4,
    warmBounceColor: '#ffab54',
    warmBounceDirection: [0.58, 0.16, 0.48],
    warmBounceIntensity: 3.4,
    rimColor: '#6ca0e8',
    rimDirection: [0.52, 0.45, -0.72],
    rimIntensity: 3.1,
  });
  const kyotoEnvMap = createProceduralSkyPMREM(renderer, bag, {
    preset: 'autumn',
    keyDirection: [0.58, 0.68, -0.32],
  });

  // Rich midnight rainy slate-blue radial studio backdrop cleanly silhouetting dark steel canopy, rails & 220 dangling roots!
  stationScene.background = new THREE.Color('#152030');
  stationScene.backgroundNode = createAtmosphericBackdropNode('#202f42', '#0f1722', {
    center: [0.5, 0.47],
    radius: 0.96,
    exponent: 1.12,
  });
  stationScene.environment = stationEnvMap;
  stationScene.environmentIntensity = 0.36;

  const [
    loadedGlb,
    concretePBR,
    cedarPBR,
    soilPBR,
    ballastPBR,
    bronzePBR,
    fernPBR,
    mapleSprayPBR,
    cedarBoughPBR,
  ] = await assetsPromise;

  if (!bag.isDisposed) {
    viewportControls.setLoadingProgress(0.72);
    await yieldToMain();
  }

  const requireGlbGeometry = (nodeName: string): THREE.BufferGeometry => {
    const node = loadedGlb.getNode<THREE.Mesh>(nodeName);
    if (!node || !node.geometry) {
      throw new Error(`Missing required Blender studio mesh node "${nodeName}" in scene.glb`);
    }
    return node.geometry;
  };

  const glbPropNodeNames: Record<HeroMeshId, string> = {
    station_bench: 'Prop_StationBench',
    vintage_suitcase: 'Prop_VintageSuitcase',
    wet_floor_sign: 'Prop_WetFloorSign',
    station_clock: 'Prop_StationClock',
    canopy_lamp: 'Prop_CanopyLamp',
    alley_crate: 'Prop_AlleyCrate',
    tokyo_street_lamp: 'Prop_TokyoStreetLamp',
    postbox_showa: 'Prop_PostboxShowa',
    torii_vermilion: 'Prop_ToriiVermilion',
    torii_dark: 'Prop_ToriiDark',
    kyoto_lantern_stone: 'Prop_KyotoLantern',
    kyoto_stone_step: 'Prop_KyotoStoneStep',
    tokyo_vending: 'Prop_TokyoVending',
    izakaya_lantern: 'Prop_IzakayaLantern',
    umbrella_handle: 'Prop_UmbrellaHandle',
    umbrella_canopy: 'Prop_UmbrellaCanopy',
    kyoto_maple_trunk: 'Prop_KyotoMapleTrunk',
    kyoto_maple_leaves: 'Prop_KyotoMapleLeaves',
    kyoto_bamboo_stalks: 'Prop_KyotoBambooStalks',
    kyoto_bamboo_leaves: 'Prop_KyotoBambooLeaves',
  };

  const heroGeos = {} as HeroGeometryMap;
  for (const [id, nodeName] of Object.entries(glbPropNodeNames) as [HeroMeshId, string][]) {
    heroGeos[id] = requireGlbGeometry(nodeName);
  }

  const cutawayEmbankmentGeo = requireGlbGeometry('CutawayEmbankment');
  const cutawayCobblesGeo = requireGlbGeometry('CutawayCobbles');
  const cutawayPipesGeo = requireGlbGeometry('CutawayPipes');
  const tracksideFernsGeo = requireGlbGeometry('TracksideFerns');
  const tracksideMossGeo = requireGlbGeometry('TracksideMoss');
  const chippedCopingGeo = requireGlbGeometry('ChippedCoping');
  const canopyGutterGeo = requireGlbGeometry('CanopyGutterDownspout');
  const ornateDoorwayFrameGeo = requireGlbGeometry('OrnateDoorwayFrame');
  const ornateDoorwayBrassGeo = requireGlbGeometry('OrnateDoorwayBrass');

  return {
    stationEnvMap,
    kyotoEnvMap,
    concretePBR,
    cedarPBR,
    soilPBR,
    ballastPBR,
    bronzePBR,
    fernPBR,
    mapleSprayPBR,
    cedarBoughPBR,
    heroGeos,
    cutawayEmbankmentGeo,
    cutawayCobblesGeo,
    cutawayPipesGeo,
    tracksideFernsGeo,
    tracksideMossGeo,
    chippedCopingGeo,
    canopyGutterGeo,
    ornateDoorwayFrameGeo,
    ornateDoorwayBrassGeo,
  };
}
