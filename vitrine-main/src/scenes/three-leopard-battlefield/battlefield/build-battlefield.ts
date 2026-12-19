import type { DisposableBag } from '@engine/core/disposable';
import type * as THREE from 'three/webgpu';
import type { LoadedBattlefieldAssets, SceneSharedUniforms } from '../types';
import { type CraterWaterHandle, createCraterWaterSystem } from './crater-water';
import { type BattlefieldLightingHandle, createBattlefieldLighting } from './lighting';
import { buildBattlefieldMicroDetails } from './micro-details';
import { type BattlefieldPropsResult, buildBattlefieldProps } from './props';
import { type RuinBuildingResult, buildRuinBuilding } from './ruin-building';
import { type StreetAndCutawayResult, buildStreetAndCutaway } from './street-surface';
import { buildBentStreetlamp, type StreetlampHandle } from './streetlamp';

export interface BattlefieldSubsystem {
  readonly lighting: BattlefieldLightingHandle;
  readonly street: StreetAndCutawayResult;
  readonly craterWater: CraterWaterHandle;
  readonly ruin: RuinBuildingResult;
  readonly props: BattlefieldPropsResult;
  readonly streetlamp: StreetlampHandle;
  readonly updateMicroDetails: (elapsed: number, blastWind: number) => void;
}

export function buildBattlefieldSubsystem(
  scene: THREE.Scene,
  assets: LoadedBattlefieldAssets,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): BattlefieldSubsystem {
  const lighting = createBattlefieldLighting(scene);
  const street = buildStreetAndCutaway(scene, assets, uniforms, disposables);
  const craterWater = createCraterWaterSystem(scene, assets, uniforms, disposables);
  const ruin = buildRuinBuilding(scene, assets, uniforms, street.rustedSteelMat, disposables);
  const props = buildBattlefieldProps(
    scene,
    assets,
    ruin.emberBedMat,
    [street.streetMesh, ruin.ruinWallMesh],
    disposables,
  );
  const microDetails = buildBattlefieldMicroDetails(
    scene,
    {
      concreteMat: street.concreteCutMat,
      rustedSteelMat: street.rustedPipeMat,
      darkMetalMat: street.darkMetalPlainMat,
      masonryPBR: assets.masonryPBR,
    },
    disposables,
  );
  const streetlamp = buildBentStreetlamp(
    scene,
    {
      streetlampLight: lighting.streetlampLight,
      streetlampSpot: lighting.streetlampSpot,
    },
    street.rustedPipeMat,
    uniforms,
    disposables,
  );

  return {
    lighting,
    street,
    craterWater,
    ruin,
    props,
    streetlamp,
    updateMicroDetails: microDetails.update,
  };
}
