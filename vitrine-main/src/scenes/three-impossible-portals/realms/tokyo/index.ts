import type { DisposableBag } from '@engine/core/disposable';
import { uniform } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { HeroGeometryMap, PortalRealmHandle, TrackDisposable } from '../../types';
import { addReturnDoorwayFrame } from '../shared/return-doorway';
import { batchStaticTokyoMeshes, createTokyoArchitectureKit } from './architecture-kit';
import { addTokyoAtmosphereAndLights } from './atmosphere';
import { addTokyoNeonAndSkyline } from './neon-and-skyline';
import { buildJapanesePoliceCar } from './police-car-builder';
import { createTokyoRoadMaterials } from './road-materials';
import { addTokyoStreetFurniture } from './street-furniture';
import { addTokyoStreetProps } from './street-props';
import { addTokyoStreetSurface } from './street-surface';
import { addTokyoUrbanBuildings } from './urban-buildings';

export function buildTokyoRealm(
  heroGeos: HeroGeometryMap,
  portalW: number,
  portalH: number,
  returnPortalMat: THREE.Material,
  envMap: THREE.Texture,
  track: TrackDisposable,
  disposables: DisposableBag,
): PortalRealmHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#040812');
  scene.fog = new THREE.FogExp2('#071022', 0.0165);
  scene.environment = envMap;
  scene.environmentIntensity = 0.28;

  const exitMarker = new THREE.Object3D();
  exitMarker.position.set(0, portalH * 0.5, 0);
  scene.add(exitMarker);

  const returnPortalGeo = track(new THREE.PlaneGeometry(portalW, portalH));
  const returnPortalMesh = new THREE.Mesh(returnPortalGeo, returnPortalMat);
  returnPortalMesh.position.set(0, portalH * 0.5, -0.02);
  returnPortalMesh.rotation.y = Math.PI;
  scene.add(returnPortalMesh);

  const returnFrameGroup = addReturnDoorwayFrame(scene, portalW, portalH, '#48e6ff', track);
  const archKit = createTokyoArchitectureKit(track);
  const uRealmTime = uniform(0);

  const streetGroup = new THREE.Group();
  scene.add(streetGroup);

  const roadMats = createTokyoRoadMaterials(uRealmTime, track);
  const { roadMirrorMesh, guardWhiteMat } = addTokyoStreetSurface(
    streetGroup,
    roadMats,
    archKit,
    uRealmTime,
    track,
  );
  addTokyoStreetProps(streetGroup, heroGeos, archKit, guardWhiteMat, track);
  addTokyoUrbanBuildings(streetGroup, archKit);
  addTokyoStreetFurniture(streetGroup, heroGeos, archKit, track);
  const { lanterns, mistVeil, skyWrap, skyCap } = addTokyoNeonAndSkyline(
    streetGroup,
    heroGeos,
    archKit,
    track,
  );

  const policeCar = buildJapanesePoliceCar(track);
  policeCar.group.position.set(-2.42, 0.0, -7.8);
  policeCar.group.rotation.y = Math.PI - 0.06;
  streetGroup.add(policeCar.group);

  const animatedTokyoObjects = new Set<THREE.Object3D>([
    policeCar.group,
    roadMirrorMesh,
    mistVeil,
    skyWrap,
    skyCap,
  ]);
  for (const np of archKit.norenPanels) animatedTokyoObjects.add(np.mesh);
  for (const l of lanterns) animatedTokyoObjects.add(l.group);
  batchStaticTokyoMeshes(streetGroup, animatedTokyoObjects, track);

  const atmosphere = addTokyoAtmosphereAndLights(scene, streetGroup, track, disposables);

  return {
    scene,
    returnPortalMesh,
    returnFrameGroup,
    exitMarker,
    insideCameraPos: [0.0, 2.05, -0.55],
    insideCameraTarget: [0.0, 2.95, -16.5],
    setGodRaysVisible: atmosphere.setGodRaysVisible,
    update(simTime: number) {
      uRealmTime.value = simTime;
      atmosphere.update(simTime);
      for (const l of lanterns) {
        l.group.rotation.z = Math.sin(simTime * 1.45 + l.phase) * 0.085;
        l.group.rotation.x = Math.cos(simTime * 1.1 + l.phase) * 0.04;
      }
      for (const np of archKit.norenPanels) {
        np.mesh.rotation.x = Math.sin(simTime * 1.9 + np.phase) * 0.085;
      }
      for (const n of archKit.neonMats) {
        const pulse = 0.95 + Math.sin(simTime * 2.2 + n.phase) * 0.05;
        n.mat.emissiveIntensity = n.base * pulse;
      }
      policeCar.update(simTime);
    },
  };
}
