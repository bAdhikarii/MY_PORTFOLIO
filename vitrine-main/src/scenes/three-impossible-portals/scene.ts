import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { precompileSceneAsync } from '@engine/three/asset-loader';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import * as THREE from 'three/webgpu';
import { PORTAL_H, PORTAL_W } from './config/constants';
import { createPortalCameraRig } from './portal/camera-rig';
import { createPortalDoorway } from './portal/doorway';
import { createPortalController } from './portal/pipeline';
import { createPortalRenderTargets } from './portal/render-targets';
import { buildKyotoRealm } from './realms/kyoto';
import { buildTokyoRealm } from './realms/tokyo';
import { loadStationAssets } from './station/assets';
import { addStationLightingAndRain } from './station/lighting-and-rain';
import { createMapleLeavesSystem } from './station/maple-leaves-sim';
import { addStationPlatformCutaway } from './station/platform-cutaway';
import { addStationPlatformFurniture } from './station/platform-furniture';
import { createStationPlatformBaseMaterials } from './station/platform-materials';
import { addStationPlatformProps } from './station/platform-props';
import { addStationRailwayTrack } from './station/railway-track';
import { addStationShelterCanopy } from './station/shelter-canopy';
import { createStationSoundscapeAndLayers } from './station/soundscape';
import { createStationTrackAndSteelMaterials } from './station/track-and-steel-materials';
import type {
  ThreeImpossiblePortalsHandle,
  ThreeImpossiblePortalsParams,
  TrackDisposable,
} from './types';

export { DEFAULT_PORTAL_PARAMS } from './config/constants';
export { PORTAL_SHOTS } from './config/shots';
export type {
  PortalRealmId,
  PortalShotSpec,
  ThreeImpossiblePortalsHandle,
  ThreeImpossiblePortalsParams,
} from './types';

export async function createThreeImpossiblePortalsScene(
  ctx: ThreeWebGPUContext,
  params: ThreeImpossiblePortalsParams,
  viewportControls: ViewportControlStore,
): Promise<ThreeImpossiblePortalsHandle> {
  const { renderer, scene: stationScene, camera, canvas, disposables: bag } = ctx;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const disposables: (() => void)[] = [];
  const track: TrackDisposable = (item) => {
    disposables.push(() => item.dispose());
    return item;
  };

  const assets = await loadStationAssets(renderer, stationScene, viewportControls, bag);
  const renderTargets = createPortalRenderTargets(ctx, track);

  const tokyoRealm = buildTokyoRealm(
    assets.heroGeos,
    PORTAL_W,
    PORTAL_H,
    renderTargets.portalReturnTokyoMat,
    assets.stationEnvMap,
    track,
    bag,
  );
  const kyotoRealm = buildKyotoRealm(
    assets.heroGeos,
    PORTAL_W,
    PORTAL_H,
    renderTargets.portalReturnKyotoMat,
    assets.kyotoEnvMap,
    { mapleSpray: assets.mapleSprayPBR, cedarBough: assets.cedarBoughPBR },
    track,
    bag,
  );

  const baseMats = createStationPlatformBaseMaterials(assets, params, track);
  const steelMats = createStationTrackAndSteelMaterials(assets, baseMats, track);

  const { puddleMesh } = addStationPlatformCutaway(
    stationScene,
    assets,
    baseMats,
    steelMats,
    track,
    disposables,
  );
  const railwayTrack = addStationRailwayTrack(stationScene, baseMats, steelMats, track);
  const canopy = addStationShelterCanopy(stationScene, assets, baseMats, steelMats, track);
  const { catHandle } = addStationPlatformProps(stationScene, assets, baseMats, steelMats, track);
  addStationPlatformFurniture(stationScene, baseMats, steelMats, track);

  const doorway = createPortalDoorway(stationScene, assets, baseMats, renderTargets, params, track);
  const mapleLeaves = createMapleLeavesSystem(stationScene, doorway.doorGroup, baseMats, track);
  const lightingAndRain = addStationLightingAndRain(renderer, stationScene, baseMats, track, bag);

  const cameraRig = createPortalCameraRig(renderer, camera, canvas, params, disposables);
  const soundscapeHandle = createStationSoundscapeAndLayers({
    viewportControls,
    rainSprites: lightingAndRain.rainSprites,
    splashSprites: lightingAndRain.splashSprites,
    crimsonLeavesInst: mapleLeaves.crimsonLeavesInst,
    goldLeavesInst: mapleLeaves.goldLeavesInst,
    puddleMesh,
    doorGroup: doorway.doorGroup,
    signalGroup: railwayTrack.signalGroup,
    tokyoRealm,
    kyotoRealm,
    disposables,
  });

  // Sequentially precompile station + visible portal WGSL pipelines before dismissing loader.
  if (!bag.isDisposed) {
    viewportControls.setLoadingProgress(0.86);
    await precompileSceneAsync(renderer, stationScene, camera, bag);
  }
  if (!bag.isDisposed) {
    viewportControls.setLoadingProgress(0.94);
    await precompileSceneAsync(
      renderer,
      tokyoRealm.scene,
      cameraRig.portalCam,
      bag,
      renderTargets.rtTokyo,
    );
  }
  if (!bag.isDisposed) {
    viewportControls.setLoadingProgress(1);
    viewportControls.setLoadingProgress(null);
  }

  return createPortalController({
    renderer,
    camera,
    stationScene,
    params,
    tokyoRealm,
    kyotoRealm,
    renderTargets,
    doorway,
    cameraRig,
    baseMats,
    railwayTrack,
    canopy,
    catHandle,
    mapleLeaves,
    lightingAndRain,
    soundscapeHandle,
    disposables,
  });
}
