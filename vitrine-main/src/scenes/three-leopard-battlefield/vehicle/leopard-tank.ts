import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { extractGlbGeometry } from '../assets';
import { sampleStreetHeight } from '../battlefield/terrain-geometry';
import type { LeopardDetailHandles, LoadedBattlefieldAssets, SceneSharedUniforms } from '../types';
import { createLeopardMaterials } from './armor-material';
import { attachHullDetails, createTankDetailMaterials } from './detail-kit-hull';
import { attachTurretAndGunDetails } from './detail-kit-turret';

export interface LeopardTankRig {
  readonly tankRoot: THREE.Group;
  readonly hullSuspGroup: THREE.Group;
  readonly hullMesh: THREE.Mesh;
  readonly turretPivot: THREE.Group;
  readonly turretArmorMesh: THREE.Mesh;
  readonly mg3Pivot: THREE.Group;
  readonly periPivot: THREE.Group;
  readonly gunElevPivot: THREE.Group;
  readonly gunRecoilGroup: THREE.Group;
  readonly gunMesh: THREE.Mesh;
  readonly muzzleAnchor: THREE.Object3D;
  readonly laserBeam: THREE.Mesh;
  readonly laserMat: THREE.MeshBasicMaterial;
  readonly laserDot: THREE.Mesh;
  readonly laserDotMat: THREE.MeshBasicMaterial;
  readonly details: LeopardDetailHandles;
}

export function buildLeopardTank(
  scene: THREE.Scene,
  assets: LoadedBattlefieldAssets,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): LeopardTankRig {
  const { loadedGlb, rustedSteelPBR, burlapPBR } = assets;
  const { tankArmorMat, tankGunMat, tankDarkMetalMat, tankTrackMat, tankWheelMat } =
    createLeopardMaterials(assets, uniforms, disposables);

  const tankRoot = new THREE.Group();
  tankRoot.name = 'Leopard2A7V_Root';
  // Seated 1.5cm into muddy roadbed so articulated Diehl 570FT track pads contact asphalt solidly.
  tankRoot.position.set(-0.35, sampleStreetHeight(-0.35, 0.05) - 0.015, 0.05);
  tankRoot.rotation.y = 0.58;
  scene.add(tankRoot);

  const hullSuspGroup = new THREE.Group();
  hullSuspGroup.name = 'HullGroup';
  tankRoot.add(hullSuspGroup);

  const hullGeo = extractGlbGeometry(loadedGlb, 'LeopardHullArmor');
  const hullDarkGeo = extractGlbGeometry(loadedGlb, 'LeopardHullDark');
  const hullMesh = new THREE.Mesh(hullGeo, tankArmorMat);
  hullMesh.name = 'Leopard_HullArmor';
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  hullSuspGroup.add(hullMesh);

  const hullDarkMesh = new THREE.Mesh(hullDarkGeo, tankDarkMetalMat);
  hullDarkMesh.castShadow = true;
  hullDarkMesh.receiveShadow = true;
  hullSuspGroup.add(hullDarkMesh);

  const markerGlowMat = disposables.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.35, 0.42) }),
  );
  const markerGeo = disposables.track(new THREE.SphereGeometry(0.038, 8, 8));
  for (const sx of [-1.06, 1.06]) {
    const hl = new THREE.Mesh(markerGeo, markerGlowMat);
    hl.position.set(sx, 0.89, 2.43);
    hullSuspGroup.add(hl);
  }

  const tracksMesh = new THREE.Mesh(extractGlbGeometry(loadedGlb, 'LeopardTracks'), tankTrackMat);
  tracksMesh.castShadow = true;
  tracksMesh.receiveShadow = true;
  tankRoot.add(tracksMesh);

  const wheelsMesh = new THREE.Mesh(
    extractGlbGeometry(loadedGlb, 'LeopardRoadwheels'),
    tankWheelMat,
  );
  wheelsMesh.castShadow = true;
  wheelsMesh.receiveShadow = true;
  tankRoot.add(wheelsMesh);

  const sprocketsMesh = new THREE.Mesh(
    extractGlbGeometry(loadedGlb, 'LeopardSprockets'),
    tankDarkMetalMat,
  );
  sprocketsMesh.castShadow = true;
  tankRoot.add(sprocketsMesh);

  const turretPivot = new THREE.Group();
  turretPivot.name = 'TurretPivot';
  turretPivot.position.set(0, 1.02, 0.16);
  hullSuspGroup.add(turretPivot);

  const turretArmorGeo = extractGlbGeometry(loadedGlb, 'LeopardTurretArmor');
  const turretAccGeo = extractGlbGeometry(loadedGlb, 'LeopardTurretAcc');
  const turretArmorMesh = new THREE.Mesh(turretArmorGeo, tankArmorMat);
  turretArmorMesh.name = 'Leopard_TurretArmor';
  turretArmorMesh.castShadow = true;
  turretArmorMesh.receiveShadow = true;
  turretPivot.add(turretArmorMesh);

  const turretAccMesh = new THREE.Mesh(turretAccGeo, tankDarkMetalMat);
  turretAccMesh.castShadow = true;
  turretAccMesh.receiveShadow = true;
  turretPivot.add(turretAccMesh);

  const mg3Pivot = new THREE.Group();
  mg3Pivot.name = 'MG3Pivot';
  mg3Pivot.position.set(0.54, 0.72, 0.2);
  turretPivot.add(mg3Pivot);
  const mg3Mesh = new THREE.Mesh(extractGlbGeometry(loadedGlb, 'LeopardMG3'), tankDarkMetalMat);
  mg3Mesh.castShadow = true;
  mg3Pivot.add(mg3Mesh);

  const opticGlassMat = disposables.track(
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 1.45, 0.85) }),
  );
  const emesLens = new THREE.Mesh(
    disposables.track(new THREE.PlaneGeometry(0.18, 0.085)),
    opticGlassMat,
  );
  // Blender starboard (+0.48, +1.12, +0.69) -> Three.js (-0.48, +0.69, +1.12).
  emesLens.position.set(-0.48, 0.69, 1.122);
  turretPivot.add(emesLens);

  const laserMat = disposables.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(4.8, 0.24, 0.16),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const laserGeo = disposables.track(new THREE.CylinderGeometry(0.006, 0.01, 1.0, 8));
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, 0.5);
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.position.set(-0.48, 0.69, 1.125);
  laserBeam.visible = false;
  laserBeam.renderOrder = 14;
  turretPivot.add(laserBeam);

  const laserDotMat = disposables.track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(6.8, 0.42, 0.22),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const laserDot = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.036, 12, 10)),
    laserDotMat,
  );
  laserDot.visible = false;
  laserDot.renderOrder = 15;
  scene.add(laserDot);

  const periPivot = new THREE.Group();
  periPivot.name = 'PeriSightPivot';
  periPivot.position.set(-0.42, 0.72, -0.18);
  turretPivot.add(periPivot);
  const periMesh = new THREE.Mesh(extractGlbGeometry(loadedGlb, 'LeopardPeriSight'), tankArmorMat);
  periMesh.castShadow = true;
  periPivot.add(periMesh);
  const periLens = new THREE.Mesh(
    disposables.track(new THREE.PlaneGeometry(0.1, 0.065)),
    opticGlassMat,
  );
  periLens.position.set(0, 0.23, 0.155);
  periPivot.add(periLens);

  const gunElevPivot = new THREE.Group();
  gunElevPivot.name = 'GunBarrelPivot';
  gunElevPivot.position.set(0, 0.39, 0.96);
  turretPivot.add(gunElevPivot);

  const gunRecoilGroup = new THREE.Group();
  gunElevPivot.add(gunRecoilGroup);

  const gunMesh = new THREE.Mesh(extractGlbGeometry(loadedGlb, 'LeopardGunBarrel'), tankGunMat);
  gunMesh.name = 'Leopard_120mm_L55';
  gunMesh.castShadow = true;
  gunMesh.receiveShadow = true;
  gunRecoilGroup.add(gunMesh);

  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0, 3.78);
  gunRecoilGroup.add(muzzleAnchor);

  const detailMats = createTankDetailMaterials({ rustedSteelPBR, burlapPBR }, disposables);
  attachHullDetails(tankRoot, hullSuspGroup, detailMats, disposables);
  const details = attachTurretAndGunDetails(
    { turretPivot, periPivot, gunElevPivot, gunRecoilGroup },
    tankArmorMat,
    detailMats,
    disposables,
  );

  return {
    tankRoot,
    hullSuspGroup,
    hullMesh,
    turretPivot,
    turretArmorMesh,
    mg3Pivot,
    periPivot,
    gunElevPivot,
    gunRecoilGroup,
    gunMesh,
    muzzleAnchor,
    laserBeam,
    laserMat,
    laserDot,
    laserDotMat,
    details,
  };
}
