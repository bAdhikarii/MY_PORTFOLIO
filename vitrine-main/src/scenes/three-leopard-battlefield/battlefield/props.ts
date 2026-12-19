import type { DisposableBag } from '@engine/core/disposable';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  attribute,
  clamp,
  float,
  fract,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { extractGlbGeometry } from '../assets';
import { DRUM_X, DRUM_Z } from '../config/constants';
import type { LoadedBattlefieldAssets } from '../types';
import { sampleStreetHeight } from './terrain-geometry';

export interface BattlefieldPropsResult {
  readonly drumY: number;
  readonly laserHitTargets: THREE.Object3D[];
}

export function buildBattlefieldProps(
  scene: THREE.Scene,
  assets: LoadedBattlefieldAssets,
  emberBedMat: THREE.Material,
  baseLaserTargets: THREE.Object3D[],
  disposables: DisposableBag,
): BattlefieldPropsResult {
  const { loadedGlb, concretePBR, rustedSteelPBR, burlapPBR } = assets;

  const concretePropMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = abs(normalWorld);
    const ao = attribute('aAo', 'float');
    const wear = attribute('aWear', 'float');
    const triSum = nw.x.add(nw.y).add(nw.z).add(0.0001);
    const wx = nw.x.div(triSum);
    const wy = nw.y.div(triSum);
    const wz = nw.z.div(triSum);
    const cX = texture(concretePBR.map, vec2(wp.z, wp.y).mul(0.9)).rgb;
    const cY = texture(concretePBR.map, vec2(wp.x, wp.z).mul(0.9)).rgb;
    const cZ = texture(concretePBR.map, vec2(wp.x, wp.y).mul(0.9)).rgb;
    const cTri = cX.mul(wx).add(cY.mul(wy)).add(cZ.mul(wz));
    const grit = mx_fractal_noise_float(wp.mul(16.0), 2, 2.2, 0.55).mul(0.5).add(0.5);
    const finePit = mx_fractal_noise_float(wp.mul(36.0), 2, 2.1, 0.54).mul(0.5).add(0.5);
    const rainStreak = mx_fractal_noise_float(
      vec3(wp.x.mul(7.5), wp.y.mul(1.2), wp.z.mul(7.5)),
      2,
      2.0,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const formLine = smoothstep(
      float(0.01),
      float(0.055),
      abs(fract(wp.y.mul(2.8)).sub(0.5)),
    ).oneMinus();
    const baseGrime = smoothstep(float(0.0), float(0.42), wp.y).oneMinus().mul(0.48);
    const chippedEdge = smoothstep(float(0.42), float(0.82), wear).mul(0.24);
    let col = cTri
      .mul(vec3(0.66, 0.65, 0.62))
      .mul(mix(float(0.72), float(1.18), grit.mul(0.65).add(finePit.mul(0.35))))
      .mul(mix(float(0.8), float(1.06), rainStreak))
      .mul(float(1.0).sub(formLine.mul(0.18)))
      .mul(mix(float(0.34), float(1.08), ao))
      .mul(float(1.0).sub(baseGrime));
    col = mix(col, vec3(0.56, 0.55, 0.52), chippedEdge);
    concretePropMat.colorNode = col;
    concretePropMat.roughnessNode = clamp(
      mix(float(0.76), float(0.96), grit).sub(rainStreak.mul(0.08)).sub(baseGrime.mul(0.16)),
      float(0.62),
      float(0.97),
    );
    concretePropMat.normalNode = proceduralBumpNormal(
      grit.mul(0.5).add(finePit.mul(0.3)).add(rainStreak.mul(0.2)).sub(formLine.mul(0.32)),
      0.019,
    );
  }

  const hedgehogSteelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#9a8474',
    }),
  );
  rustedSteelPBR.applyTo(hedgehogSteelMat, { normalScale: 0.85, roughness: 0.64, metalness: 0.28 });

  const jerseyGeo1 = extractGlbGeometry(loadedGlb, 'PropJerseyBarrierA');
  const jerseyGeo2 = extractGlbGeometry(loadedGlb, 'PropJerseyBarrierB');
  const hedgehogGeo = extractGlbGeometry(loadedGlb, 'PropCzechHedgehog');
  const sandbagGeo = extractGlbGeometry(loadedGlb, 'PropSandbagWall');
  const drumGeo = extractGlbGeometry(loadedGlb, 'PropBurningDrum');
  const crateGeo = extractGlbGeometry(loadedGlb, 'PropMilitaryCrate');
  const ammoGeo = extractGlbGeometry(loadedGlb, 'PropAmmoBox');
  const rubbleAGeo = extractGlbGeometry(loadedGlb, 'PropRubbleA');
  const rubbleBGeo = extractGlbGeometry(loadedGlb, 'PropRubbleB');

  const burlapMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#968870',
      vertexColors: true,
    }),
  );
  burlapPBR.applyTo(burlapMat, { normalScale: 1.48, roughness: 0.96, metalness: 0.02 });

  const crateWoodMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: burlapPBR.map,
      normalMap: burlapPBR.normalMap,
      color: '#525742',
      roughness: 0.82,
      metalness: 0.08,
      vertexColors: true,
    }),
  );
  const ammoSteelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#3f4938',
      roughness: 0.56,
      metalness: 0.45,
      vertexColors: true,
    }),
  );
  const drumMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: rustedSteelPBR.map,
      normalMap: rustedSteelPBR.normalMap,
      color: '#543d32',
      roughness: 0.66,
      metalness: 0.54,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );

  const laserHitTargets: THREE.Object3D[] = [...baseLaserTargets];
  const placeGrounded = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    z: number,
    rotY = 0,
    scale = 1,
    sink = 0.015,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, sampleStreetHeight(x, z) - sink, z);
    m.rotation.y = rotY;
    m.scale.setScalar(scale);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    laserHitTargets.push(m);
    return m;
  };

  placeGrounded(jerseyGeo1, concretePropMat, 3.85, 0.55, 1.28, 1.05);
  placeGrounded(jerseyGeo2, concretePropMat, 4.35, -0.95, 1.62, 1.02);
  placeGrounded(jerseyGeo2, concretePropMat, -4.15, 2.35, 0.42, 1.04);
  placeGrounded(jerseyGeo1, concretePropMat, -1.65, -4.45, 0.14, 1.0);

  placeGrounded(hedgehogGeo, hedgehogSteelMat, 3.65, 2.15, 0.45, 0.96, 0.03);
  placeGrounded(hedgehogGeo, hedgehogSteelMat, -3.95, 4.15, 1.15, 0.92, 0.03);
  placeGrounded(hedgehogGeo, hedgehogSteelMat, 1.15, -4.45, 0.82, 0.94, 0.03);

  placeGrounded(sandbagGeo, burlapMat, -2.55, 0.65, 2.55, 1.05, 0.01);
  placeGrounded(sandbagGeo, burlapMat, 2.35, -3.55, -0.52, 0.98, 0.01);

  placeGrounded(crateGeo, crateWoodMat, -3.35, -0.35, 0.48, 1.0, 0.01);
  const crateTop = placeGrounded(ammoGeo, ammoSteelMat, -3.35, -0.35, 0.92, 1.0, 0.0);
  crateTop.position.y += 0.44;
  placeGrounded(crateGeo, crateWoodMat, 2.85, -1.65, -0.32, 0.92, 0.01);
  placeGrounded(ammoGeo, ammoSteelMat, 2.15, -1.45, 0.25, 0.98, 0.01);

  const drumY = sampleStreetHeight(DRUM_X, DRUM_Z);
  const drumMesh = placeGrounded(drumGeo, drumMat, DRUM_X, DRUM_Z, 0.6, 1.02, 0.01);
  // Prevent the hollow drum from casting a hard circular shadow beneath its internal fire light.
  drumMesh.castShadow = false;

  const drumLogGeo = disposables.track(new THREE.CylinderGeometry(0.042, 0.048, 0.44, 10));
  for (let dli = 0; dli < 4; dli++) {
    const dl = new THREE.Mesh(drumLogGeo, emberBedMat);
    dl.position.set(
      DRUM_X + Math.cos(dli * 1.57) * 0.07,
      drumY + 0.78 + (dli % 2) * 0.04,
      DRUM_Z + Math.sin(dli * 1.57) * 0.07,
    );
    dl.rotation.set(0.55 + dli * 0.14, dli * 1.2, 0.35);
    scene.add(dl);
  }

  const rubblePlacements: [number, number, number, number, boolean][] = [
    [-2.55, -2.25, 0.4, 1.12, true],
    [-1.45, -3.15, 1.8, 0.95, false],
    [-4.35, -0.95, 2.4, 1.05, true],
    [-3.75, -1.85, 0.9, 0.88, false],
    [-2.85, -4.55, 3.1, 1.08, false],
    [1.45, 3.65, 1.2, 0.72, true],
    [3.55, 3.45, 2.7, 0.84, false],
    [4.45, -3.85, 0.6, 0.96, true],
    [-2.05, 4.95, 2.1, 0.76, true],
    [2.95, 0.95, 0.2, 0.62, true],
    [-4.85, 0.85, 1.5, 0.88, false],
  ];
  for (const [rx, rz, rotY, sc, useA] of rubblePlacements) {
    placeGrounded(useA ? rubbleAGeo : rubbleBGeo, concretePropMat, rx, rz, rotY, sc, 0.04);
  }

  return { drumY, laserHitTargets };
}
