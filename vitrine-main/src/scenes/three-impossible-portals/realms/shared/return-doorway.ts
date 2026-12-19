import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';

export function addReturnDoorwayFrame(
  scene: THREE.Scene,
  portalW: number,
  portalH: number,
  coveHex: string,
  track: TrackDisposable,
): THREE.Group {
  const frameGroup = new THREE.Group();

  const bronzeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2d2824',
      roughness: 0.34,
      metalness: 0.86,
    }),
  );
  const trimBrassMat = track(
    new THREE.MeshStandardMaterial({
      color: '#8e7450',
      roughness: 0.28,
      metalness: 0.9,
    }),
  );
  const coveMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: coveHex,
      emissiveIntensity: 2.0,
      roughness: 0.2,
      metalness: 0.0,
    }),
  );

  const postW = 0.22;
  const depth = 0.24;
  const outerW = portalW + postW * 2;
  const topH = 0.28;

  const postGeo = track(new THREE.BoxGeometry(postW, portalH + topH, depth));
  const lintelGeo = track(new THREE.BoxGeometry(outerW + 0.16, topH, depth + 0.08));
  const corniceGeo = track(new THREE.BoxGeometry(outerW + 0.34, 0.09, depth + 0.18));
  const sillGeo = track(new THREE.BoxGeometry(outerW + 0.14, 0.07, depth + 0.14));
  const coveVGeo = track(new THREE.BoxGeometry(0.022, portalH - 0.04, 0.022));
  const coveHGeo = track(new THREE.BoxGeometry(portalW - 0.04, 0.022, 0.022));

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, bronzeMat);
    post.position.set(side * (portalW * 0.5 + postW * 0.5), (portalH + topH) * 0.5, 0);
    post.castShadow = true;
    post.receiveShadow = true;
    frameGroup.add(post);

    const coveV = new THREE.Mesh(coveVGeo, coveMat);
    coveV.position.set(side * (portalW * 0.5 + 0.015), portalH * 0.5, -depth * 0.45);
    frameGroup.add(coveV);
  }

  const lintel = new THREE.Mesh(lintelGeo, bronzeMat);
  lintel.position.set(0, portalH + topH * 0.5, 0);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  frameGroup.add(lintel);

  const cornice = new THREE.Mesh(corniceGeo, trimBrassMat);
  cornice.position.set(0, portalH + topH + 0.045, 0);
  cornice.castShadow = true;
  frameGroup.add(cornice);

  const sill = new THREE.Mesh(sillGeo, trimBrassMat);
  sill.position.set(0, 0.035, 0);
  sill.receiveShadow = true;
  frameGroup.add(sill);

  const coveH = new THREE.Mesh(coveHGeo, coveMat);
  coveH.position.set(0, portalH - 0.015, -depth * 0.45);
  frameGroup.add(coveH);

  scene.add(frameGroup);
  return frameGroup;
}
