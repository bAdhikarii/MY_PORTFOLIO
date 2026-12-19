import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  attribute,
  clamp,
  float,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';
import type { StationAssets } from './assets';
import type { StationPlatformBaseMaterials } from './platform-materials';

export interface StationTrackAndSteelMaterials {
  cutawayCobbleMat: THREE.MeshStandardNodeMaterial;
  cutawayPipeMat: THREE.MeshStandardMaterial;
  tracksideFernMat: THREE.MeshStandardNodeMaterial;
  tracksideMossMat: THREE.MeshStandardNodeMaterial;
  footingBasaltMat: THREE.MeshStandardMaterial;
  tactileMat: THREE.MeshStandardMaterial;
  ballastMat: THREE.MeshStandardNodeMaterial;
  sleeperMat: THREE.MeshStandardMaterial;
  railSteelMat: THREE.MeshStandardMaterial;
  railHeadMat: THREE.MeshStandardNodeMaterial;
  railWebMat: THREE.MeshStandardMaterial;
  darkSteelMat: THREE.MeshStandardNodeMaterial;
  galvPipeMat: THREE.MeshStandardMaterial;
  cedarMat: THREE.MeshStandardMaterial;
  zincRoofMat: THREE.MeshStandardNodeMaterial;
}

export function createStationTrackAndSteelMaterials(
  assets: StationAssets,
  baseMats: StationPlatformBaseMaterials,
  track: TrackDisposable,
): StationTrackAndSteelMaterials {
  const { concretePBR, cedarPBR, ballastPBR, bronzePBR, fernPBR } = assets;
  const { tactilePBR, sleeperPBR, zincPBR } = baseMats;

  // Cohesive weathered basalt-granite retaining masonry matching the damp platform cutaway strata
  const cutawayCobbleMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: concretePBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      metalness: 0.04,
    }),
  );
  {
    const wp = positionWorld;
    const vAo = attribute('color', 'vec3').r;
    const stoneGrain = mx_fractal_noise_float(wp.mul(6.8), 3, 2.1, 0.54).mul(0.5).add(0.5);
    const moistureVar = mx_fractal_noise_float(
      vec3(wp.x.mul(1.9), wp.y.mul(3.4), wp.z.mul(1.9)),
      3,
      2.0,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    // Deep rain-dampened basalt/granite retaining masonry so dressed blocks integrate seamlessly into the dark wet platform cutaway
    const depthDarken = smoothstep(float(-1.28), float(-0.55), wp.y).oneMinus();
    const upperMasonry = mix(vec3(0.068, 0.074, 0.084), vec3(0.125, 0.132, 0.144), stoneGrain);
    const lowerBasalt = mix(vec3(0.036, 0.042, 0.05), vec3(0.072, 0.078, 0.088), stoneGrain);
    let col = mix(upperMasonry, lowerBasalt, depthDarken);
    col = col.mul(mix(float(0.76), float(1.08), moistureVar)).mul(mix(float(0.5), float(1.0), vAo));
    cutawayCobbleMat.colorNode = col;
    cutawayCobbleMat.roughnessNode = clamp(
      mix(float(0.72), float(0.9), stoneGrain).sub(depthDarken.mul(0.06)),
      float(0.64),
      float(0.94),
    );
    cutawayCobbleMat.normalNode = proceduralBumpNormal(stoneGrain, 0.015);
  }

  const cutawayPipeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5d3e30',
      roughness: 0.62,
      metalness: 0.76,
      vertexColors: true,
    }),
  );
  bronzePBR.applyTo(cutawayPipeMat, {
    normalScale: 0.55,
    aoMapIntensity: 0.85,
    roughness: 0.74,
    metalness: 0.72,
  });
  cutawayPipeMat.color.set('#8f5d46');

  // (No subterranean tree roots under an urban Japanese concrete railway station!)

  // Delicate photographic trackside lacy woodland ferns & damp retaining-wall moss
  const tracksideFernMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: fernPBR.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.64,
      metalness: 0.02,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const fTex = texture(fernPBR.map, uv());
    const nV = mx_fractal_noise_float(wp.mul(3.8), 2, 2.0, 0.5).mul(0.5).add(0.5);
    tracksideFernMat.colorNode = fTex.rgb
      .mul(vec3(0.62, 0.78, 0.54))
      .mul(mix(float(0.58), float(0.96), nV));
    tracksideFernMat.opacityNode = fTex.a;
  }

  const tracksideMossMat = track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const nM = mx_fractal_noise_float(wp.mul(8.5), 3, 2.1, 0.5).mul(0.5).add(0.5);
    tracksideMossMat.colorNode = mix(vec3(0.06, 0.16, 0.05), vec3(0.18, 0.34, 0.1), nM);
    tracksideMossMat.normalNode = proceduralBumpNormal(nM, 0.016);
  }

  const footingBasaltMat = track(
    new THREE.MeshStandardMaterial({
      color: '#101216',
      roughness: 0.94,
      metalness: 0.04,
    }),
  );

  const tactileMat = track(
    new THREE.MeshStandardMaterial({
      map: tactilePBR.map,
      normalMap: tactilePBR.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tactilePBR.roughnessMap,
      roughness: 0.52,
      metalness: 0.04,
    }),
  );

  const ballastMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.05,
    }),
  );
  {
    const wp = positionWorld;
    const bUv = vec2(wp.x.mul(0.75), wp.z.mul(0.75));
    const bCol = texture(ballastPBR.map, bUv).rgb;
    const bArm = texture(ballastPBR.armMap, bUv).rgb;
    const bGrit = mx_fractal_noise_float(wp.mul(14.0), 3, 2.2, 0.55).mul(0.5).add(0.5);
    // Authentic dark oil/grease & iron-oxide brake-dust darkening right along the 1067mm railway center (`x ≈ -4.95`)!
    const railGrease = smoothstep(float(0.18), float(0.78), abs(wp.x.add(4.95)))
      .oneMinus()
      .mul(0.44);
    const dampRock = bCol
      .mul(vec3(0.66, 0.68, 0.72))
      .mul(mix(float(0.7), float(1.12), bArm.r))
      .mul(mix(float(0.82), float(1.16), bGrit));
    ballastMat.colorNode = mix(dampRock, vec3(0.09, 0.085, 0.08), railGrease);
    ballastMat.roughnessNode = clamp(
      bArm.g.mul(0.55).add(0.38).sub(railGrease.mul(0.2)),
      float(0.56),
      float(0.96),
    );
    ballastMat.normalNode = proceduralBumpNormal(bGrit.mul(0.65).add(bArm.r.mul(0.35)), 0.02);
  }

  const sleeperMat = track(
    new THREE.MeshStandardMaterial({
      map: sleeperPBR.map,
      normalMap: sleeperPBR.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughnessMap: sleeperPBR.roughnessMap,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const railSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#464d56',
      roughness: 0.42,
      metalness: 0.68,
      envMapIntensity: 0.4,
    }),
  );

  // Authentic rain-darkened railway rail head: rusted oxidized flanks + dark burnished gunmetal crown (zero white blowout)
  const railHeadMat = track(
    new THREE.MeshStandardNodeMaterial({
      envMapIntensity: 0.36,
    }),
  );
  {
    const wp = positionWorld;
    const isTopCrown = smoothstep(float(0.65), float(0.92), normalWorld.y);
    const wearStreak = mx_fractal_noise_float(
      vec3(wp.x.mul(36.0), wp.y.mul(8.0), wp.z.mul(1.8)),
      3,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const rustPatch = mx_fractal_noise_float(
      vec3(wp.x.mul(9.0), wp.y.mul(14.0), wp.z.mul(4.5)),
      3,
      2.0,
      0.55,
    )
      .mul(0.5)
      .add(0.5);

    const rustFlank = mix(vec3(0.14, 0.085, 0.062), vec3(0.24, 0.145, 0.1), rustPatch);
    const burnishedCrown = mix(vec3(0.15, 0.165, 0.19), vec3(0.28, 0.31, 0.35), wearStreak);
    railHeadMat.colorNode = mix(rustFlank, burnishedCrown, isTopCrown);
    railHeadMat.roughnessNode = mix(
      mix(float(0.76), float(0.9), rustPatch),
      mix(float(0.36), float(0.52), wearStreak),
      isTopCrown,
    );
    railHeadMat.metalnessNode = mix(float(0.32), float(0.68), isTopCrown);
    railHeadMat.normalNode = proceduralBumpNormal(
      wearStreak.mul(0.5).add(rustPatch.mul(0.5)),
      0.0028,
    );
  }

  const railWebMat = track(
    new THREE.MeshStandardMaterial({
      color: '#524034',
      roughness: 0.68,
      metalness: 0.62,
    }),
  );

  // Weathered painted Japanese railway dark steel (subtle rain streaks, micro-rust & damp base patina!)
  const darkSteelMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.76,
    }),
  );
  {
    const wp = positionWorld;
    const rustN = mx_fractal_noise_float(
      vec3(wp.x.mul(5.2), wp.y.mul(1.8), wp.z.mul(5.2)),
      3,
      2.1,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const baseDamp = smoothstep(float(0.02), float(0.55), wp.y).oneMinus();
    const rustMask = smoothstep(float(0.62), float(0.86), rustN).mul(baseDamp.mul(0.65).add(0.25));
    const paintCol = vec3(0.11, 0.13, 0.16).mul(mix(float(0.82), float(1.16), rustN));
    const rustCol = vec3(0.26, 0.13, 0.075);
    darkSteelMat.colorNode = mix(paintCol, rustCol, rustMask.mul(0.55));
    darkSteelMat.roughnessNode = mix(float(0.42), float(0.82), rustMask);
    darkSteelMat.normalNode = proceduralBumpNormal(rustN, 0.005);
  }

  const galvPipeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#7c858e',
      roughness: 0.34,
      metalness: 0.84,
    }),
  );

  const cedarMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b48a6a',
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  cedarPBR.applyTo(cedarMat, {
    normalScale: 0.55,
    aoMapIntensity: 0.8,
    roughness: 0.86,
    metalness: 0.04,
  });

  // Weathered rain-streaked corrugated galvanized zinc canopy roof (subtle oxidation & seam grime!)
  const zincRoofMat = track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: zincPBR.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
    }),
  );
  {
    const wp = positionWorld;
    const zTex = texture(zincPBR.map, uv()).rgb;
    const zRgh = texture(zincPBR.roughnessMap, uv()).r;
    const streak = mx_fractal_noise_float(
      vec3(wp.x.mul(3.2), wp.y.mul(0.8), wp.z.mul(1.1)),
      3,
      2.1,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const rustOx = smoothstep(float(0.66), float(0.88), streak).mul(0.45);
    const eaveGrime = smoothstep(float(-2.4), float(-1.62), wp.z).mul(0.28);
    let col = zTex.mul(mix(float(0.76), float(1.08), streak)).mul(float(1.0).sub(eaveGrime));
    col = mix(col, vec3(0.24, 0.16, 0.11), rustOx.mul(0.55));
    zincRoofMat.colorNode = col;
    zincRoofMat.metalnessNode = mix(float(0.68), float(0.3), rustOx);
    zincRoofMat.roughnessNode = clamp(
      zRgh.mul(0.55).add(0.28).add(rustOx.mul(0.34)),
      float(0.36),
      float(0.88),
    );
  }

  return {
    cutawayCobbleMat,
    cutawayPipeMat,
    tracksideFernMat,
    tracksideMossMat,
    footingBasaltMat,
    tactileMat,
    ballastMat,
    sleeperMat,
    railSteelMat,
    railHeadMat,
    railWebMat,
    darkSteelMat,
    galvPipeMat,
    cedarMat,
    zincRoofMat,
  };
}
