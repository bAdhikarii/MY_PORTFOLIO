import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  attribute,
  clamp,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';
import type { StationAssets } from './assets';
import { buildDetailedStationCat, type DetailedCatHandle } from './cat-builder';
import type { StationPlatformBaseMaterials } from './platform-materials';
import type { StationTrackAndSteelMaterials } from './track-and-steel-materials';

export function addStationPlatformProps(
  stationScene: THREE.Scene,
  assets: StationAssets,
  baseMats: StationPlatformBaseMaterials,
  steelMats: StationTrackAndSteelMaterials,
  track: TrackDisposable,
): { catHandle: DetailedCatHandle } {
  const { heroGeos, cedarPBR } = assets;
  const { newspaperTex, wetFloorTex } = baseMats;
  const { railSteelMat } = steelMats;

  // =========================================================================
  // 4e. Studio Hero Props on Platform (100% Poly Haven / CAD, `vertexColors: true`!)
  // =========================================================================

  // 1. Real Poly Haven `station_bench` (`painted_wooden_bench`), raw seat plank Y = 0.692
  //    Scaled Y = 0.74 -> realistic 51.2cm Japanese station bench seat height (`SEAT_TOP_Y = 0.512`)!
  const SEAT_TOP_Y = 0.514;
  const benchMat = track(
    new THREE.MeshStandardMaterial({
      map: cedarPBR.map,
      normalMap: cedarPBR.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: '#9e704c',
      roughness: 0.66,
      metalness: 0.08,
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
  );
  const benchMesh = new THREE.Mesh(heroGeos.station_bench, benchMat);
  benchMesh.position.set(0.35, 0.0, -3.55);
  benchMesh.rotation.y = Math.PI;
  benchMesh.scale.set(1.55, 0.74, 1.15);
  benchMesh.castShadow = true;
  benchMesh.receiveShadow = true;
  stationScene.add(benchMesh);

  // 2. Real Poly Haven `vintage_suitcase` seated 100% flush ON TOP of left bench slat (`Y = SEAT_TOP_Y`)
  const suitcaseMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.08,
    }),
  );
  {
    const wp = positionWorld;
    const vAo = attribute('color', 'vec3').r;
    const leatherGrain = mx_fractal_noise_float(wp.mul(28.0), 3, 2.2, 0.55).mul(0.5).add(0.5);
    const wearPatch = mx_fractal_noise_float(wp.mul(6.5), 3, 2.0, 0.5).mul(0.5).add(0.5);
    const baseLeather = mix(vec3(0.26, 0.13, 0.068), vec3(0.42, 0.23, 0.125), wearPatch);
    suitcaseMat.colorNode = baseLeather
      .mul(mix(float(0.86), float(1.1), leatherGrain))
      .mul(mix(float(0.58), float(1.0), vAo));
    suitcaseMat.roughnessNode = clamp(
      mix(float(0.48), float(0.76), leatherGrain).add(wearPatch.mul(0.08)),
      float(0.42),
      float(0.86),
    );
    suitcaseMat.normalNode = proceduralBumpNormal(leatherGrain, 0.0045);
  }
  const suitcaseMesh = new THREE.Mesh(heroGeos.vintage_suitcase, suitcaseMat);
  suitcaseMesh.position.set(-0.18, SEAT_TOP_Y, -3.52);
  suitcaseMesh.rotation.y = 0.16;
  suitcaseMesh.scale.setScalar(0.94);
  suitcaseMesh.castShadow = true;
  suitcaseMesh.receiveShadow = true;
  stationScene.add(suitcaseMesh);

  // 3. Folded `未知夕刊` Newspaper resting cleanly ON TOP of middle bench slat
  const newspaperMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.28, 0.012, 0.2)),
    track(
      new THREE.MeshStandardMaterial({
        map: newspaperTex,
        roughness: 0.88,
        metalness: 0.0,
      }),
    ),
  );
  newspaperMesh.position.set(0.32, SEAT_TOP_Y + 0.008, -3.48);
  newspaperMesh.rotation.y = -0.24;
  newspaperMesh.castShadow = true;
  newspaperMesh.receiveShadow = true;
  stationScene.add(newspaperMesh);

  // 4. Museum-Grade 100% Watertight Sculpted Ginger-Tabby Station Cat (`駅長猫`) with Red Collar & Brass Bell!
  const catHandle = buildDetailedStationCat(track);
  catHandle.group.position.set(0.84, SEAT_TOP_Y, -3.47);
  catHandle.group.rotation.y = -0.28;
  catHandle.group.scale.setScalar(1.08);
  stationScene.add(catHandle.group);

  // 5. Smooth CAD `umbrella_handle` + 8-fluted translucent `umbrella_canopy` leaned OUTSIDE right armrest!
  const umbrellaGroup = new THREE.Group();
  umbrellaGroup.position.set(1.42, 0.0, -3.38);
  umbrellaGroup.rotation.set(0.06, -0.35, 0.13);
  const umbHandleMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5a361e',
      roughness: 0.42,
      metalness: 0.1,
      vertexColors: true,
    }),
  );
  const umbCanopyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#dce8f5',
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.84,
      vertexColors: true,
    }),
  );
  const umbHandle = new THREE.Mesh(heroGeos.umbrella_handle, umbHandleMat);
  umbHandle.castShadow = true;
  umbrellaGroup.add(umbHandle);
  const umbCanopy = new THREE.Mesh(heroGeos.umbrella_canopy, umbCanopyMat);
  umbCanopy.castShadow = true;
  umbCanopy.renderOrder = 5;
  umbrellaGroup.add(umbCanopy);
  const umbShaft = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.008, 0.74, 8)),
    railSteelMat,
  );
  umbShaft.position.y = 0.37;
  umbrellaGroup.add(umbShaft);
  stationScene.add(umbrellaGroup);

  // 6. Real Poly Haven `wet_floor_sign` (`WetFloorSign_01`) beside the foreground mirror puddle
  //    (Clean high-vis safety-yellow molded plastic body — avoids UV-atlas miswrap black stripes on legs!)
  const wetSignMat = track(
    new THREE.MeshStandardMaterial({
      color: '#dfb21a',
      roughness: 0.42,
      metalness: 0.04,
      vertexColors: true,
    }),
  );
  const wetSignGroup = new THREE.Group();
  wetSignGroup.position.set(-1.92, 0.0, -0.32);
  wetSignGroup.rotation.y = 0.42;
  const wetSignMesh = new THREE.Mesh(heroGeos.wet_floor_sign, wetSignMat);
  wetSignMesh.scale.setScalar(1.12);
  wetSignMesh.castShadow = true;
  wetSignMesh.receiveShadow = true;
  wetSignGroup.add(wetSignMesh);
  // Crisp mounted front/back Japanese warning decals (`足元注意 / WET FLOOR`) matching the A-frame slope
  const wetDecalMat = track(
    new THREE.MeshStandardMaterial({
      map: wetFloorTex,
      roughness: 0.46,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const wetDecalGeo = track(new THREE.PlaneGeometry(0.21, 0.3));
  for (const side of [-1, 1] as const) {
    const decal = new THREE.Mesh(wetDecalGeo, wetDecalMat);
    decal.position.set(0, 0.33, side * 0.118);
    decal.rotation.y = side > 0 ? 0 : Math.PI;
    decal.rotation.x = side > 0 ? -0.22 : 0.22;
    wetSignGroup.add(decal);
  }
  stationScene.add(wetSignGroup);

  // 7. CAD Iconic Japanese Showa Crimson Postbox (`postbox_showa`, `〒`)
  //    Weathered painted cast-iron enamel (multi-scale matte wear, vertical rain streaks & dusty damp lower skirt; zero plastic sheen!)
  const postboxMat = track(
    new THREE.MeshStandardNodeMaterial({
      envMapIntensity: 0.85,
    }),
  );
  {
    const wp = positionWorld;
    const lp = positionLocal;
    const nw = normalize(normalWorld);
    const vAo = attribute('color', 'vec3').r;
    const paintWear = mx_fractal_noise_float(wp.mul(7.5), 3, 2.1, 0.52).mul(0.5).add(0.5);
    const rainStreak = mx_fractal_noise_float(
      vec3(wp.x.mul(16.0), wp.y.mul(2.4), wp.z.mul(16.0)),
      3,
      2.0,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const microChip = mx_fractal_noise_float(wp.mul(32.0), 2, 2.2, 0.55).mul(0.5).add(0.5);
    const baseSkirt = smoothstep(float(0.02), float(0.38), wp.y).oneMinus();
    const domeTop = smoothstep(float(0.35), float(0.85), nw.y);
    const chipMask = smoothstep(float(0.8), float(0.92), microChip).mul(
      baseSkirt.mul(0.6).add(0.25),
    );

    const crimsonBase = mix(vec3(0.32, 0.024, 0.02), vec3(0.48, 0.042, 0.032), paintWear);
    const dustySkirt = vec3(0.11, 0.045, 0.04);
    const ironChip = vec3(0.18, 0.14, 0.12);
    let col = mix(crimsonBase, dustySkirt, baseSkirt.mul(0.52));
    col = mix(col, ironChip, chipMask.mul(0.42));
    col = col.mul(mix(float(0.86), float(1.06), rainStreak)).mul(mix(float(0.52), float(1.0), vAo));
    // Subtle vertical height modulation near plinth seam
    const seamDark = smoothstep(float(0.01), float(0.09), abs(lp.y.sub(0.48)))
      .oneMinus()
      .mul(0.14);
    postboxMat.colorNode = col.mul(float(1.0).sub(seamDark));
    // Satin weathered cast-iron enamel on vertical faces (0.42-0.66), rain-dampened sheen on top dome & streak channels
    const dampGloss = domeTop
      .mul(0.14)
      .add(smoothstep(float(0.55), float(0.85), rainStreak).mul(0.09));
    postboxMat.roughnessNode = clamp(
      mix(float(0.42), float(0.66), paintWear).add(baseSkirt.mul(0.18)).sub(dampGloss),
      float(0.32),
      float(0.84),
    );
    postboxMat.metalnessNode = mix(float(0.18), float(0.48), chipMask).mul(
      float(1.0).sub(baseSkirt.mul(0.35)),
    );
    postboxMat.normalNode = proceduralBumpNormal(
      paintWear.mul(0.6).add(rainStreak.mul(0.4)),
      0.0042,
    );
  }
  const postboxGroup = new THREE.Group();
  postboxGroup.position.set(1.92, 0.0, -3.54);
  postboxGroup.rotation.y = -0.15;
  const postboxMesh = new THREE.Mesh(heroGeos.postbox_showa, postboxMat);
  postboxMesh.castShadow = true;
  postboxMesh.receiveShadow = true;
  postboxGroup.add(postboxMesh);
  stationScene.add(postboxGroup);

  return { catHandle };
}
