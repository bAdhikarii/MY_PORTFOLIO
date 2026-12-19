import type { DisposableBag } from '@engine/core/disposable';
import type { PBRTextureSet } from '@engine/three/asset-loader';
import * as THREE from 'three/webgpu';
import type { HeroGeometryMap, PortalRealmHandle, TrackDisposable } from '../../types';
import { addReturnDoorwayFrame } from '../shared/return-doorway';
import { addKyotoAtmosphereAndLights } from './atmosphere';
import { addKyotoForestAndFerns } from './forest-and-ferns';
import { addKyotoMaplesAndBamboo } from './maples-and-bamboo';
import { createKyotoMaterials } from './materials';
import { addKyotoShrineAndSky } from './shrine-and-sky';
import { addKyotoTerrainAndSteps } from './terrain-and-steps';
import { addKyotoToriiAndLanterns } from './torii-and-lanterns';

export function buildKyotoRealm(
  heroGeos: HeroGeometryMap,
  portalW: number,
  portalH: number,
  returnPortalMat: THREE.Material,
  envMap: THREE.Texture,
  botanicalTexs: { mapleSpray: PBRTextureSet; cedarBough: PBRTextureSet },
  track: TrackDisposable,
  disposables: DisposableBag,
): PortalRealmHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c68e5c');
  scene.fog = new THREE.FogExp2('#c48c5a', 0.0145);
  scene.environment = envMap;
  scene.environmentIntensity = 0.72;

  const exitMarker = new THREE.Object3D();
  exitMarker.position.set(0, portalH * 0.5, 0);
  scene.add(exitMarker);

  const returnPortalGeo = track(new THREE.PlaneGeometry(portalW, portalH));
  const returnPortalMesh = new THREE.Mesh(returnPortalGeo, returnPortalMat);
  returnPortalMesh.position.set(0, portalH * 0.5, -0.02);
  returnPortalMesh.rotation.y = Math.PI;
  scene.add(returnPortalMesh);

  const returnFrameGroup = addReturnDoorwayFrame(scene, portalW, portalH, '#ffba5c', track);
  const mats = createKyotoMaterials(botanicalTexs, track);

  addKyotoTerrainAndSteps(scene, heroGeos, mats, track);
  addKyotoForestAndFerns(scene, mats, track);
  const lanternLights = addKyotoToriiAndLanterns(scene, heroGeos, mats, track);
  addKyotoMaplesAndBamboo(scene, heroGeos, mats, track);
  addKyotoShrineAndSky(scene, mats, track);
  const atmosphere = addKyotoAtmosphereAndLights(scene, mats, track, disposables);

  return {
    scene,
    returnPortalMesh,
    returnFrameGroup,
    exitMarker,
    insideCameraPos: [0.0, 1.72, -0.2],
    insideCameraTarget: [0.0, 2.42, -14.5],
    setGodRaysVisible: atmosphere.setGodRaysVisible,
    update(simTime: number) {
      for (const ll of lanternLights) {
        ll.light.intensity = 8.2 + Math.sin(simTime * 5.2 + ll.phase) * 0.9;
      }
      atmosphere.update(simTime);
    },
  };
}
