import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  clamp,
  exp,
  float,
  floor,
  fract,
  hash,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  createCorrugatedZincPBR,
  createCreosoteSleeperPBR,
  createExitSignTexture,
  createHazardStripesTexture,
  createMapleLeafTexture,
  createNewspaperTexture,
  createStationClockFaceTexture,
  createStationSignTexture,
  createTactileYellowPBR,
  createTimetableTexture,
  createWetFloorSignTexture,
  type ThreePBRMaps,
} from '../textures';
import type { FloatUniformNode, ThreeImpossiblePortalsParams, TrackDisposable } from '../types';
import type { StationAssets } from './assets';

export interface StationPlatformBaseMaterials {
  tactilePBR: ThreePBRMaps;
  sleeperPBR: ThreePBRMaps;
  zincPBR: ThreePBRMaps;
  stationSignTex: THREE.CanvasTexture;
  timetableTex: THREE.CanvasTexture;
  clockFaceTex: THREE.CanvasTexture;
  newspaperTex: THREE.CanvasTexture;
  exitSignTex: THREE.CanvasTexture;
  wetFloorTex: THREE.CanvasTexture;
  hazardTex: THREE.CanvasTexture;
  leafCrimsonTex: THREE.CanvasTexture;
  leafGoldTex: THREE.CanvasTexture;
  uTime: FloatUniformNode;
  uRainStrength: FloatUniformNode;
  uFrameAccent: FloatUniformNode;
  uTokyoSpillPos: THREE.UniformNode<'vec3', THREE.Vector3>;
  uKyotoSpillPos: THREE.UniformNode<'vec3', THREE.Vector3>;
  evalCellularRainRipples: (p2: THREE.Node<'vec2'>) => THREE.Node<'vec3'>;
  concreteMat: THREE.MeshStandardNodeMaterial;
  concreteEdgeMat: THREE.MeshStandardMaterial;
  strataMat: THREE.MeshStandardNodeMaterial;
}

export function createStationPlatformBaseMaterials(
  assets: StationAssets,
  params: ThreeImpossiblePortalsParams,
  track: TrackDisposable,
): StationPlatformBaseMaterials {
  const { concretePBR, soilPBR, ballastPBR } = assets;

  const tactilePBR = track(createTactileYellowPBR());
  const sleeperPBR = track(createCreosoteSleeperPBR());
  const zincPBR = track(createCorrugatedZincPBR());

  const stationSignTex = track(createStationSignTexture());
  const timetableTex = track(createTimetableTexture());
  const clockFaceTex = track(createStationClockFaceTexture());
  const newspaperTex = track(createNewspaperTexture());
  const exitSignTex = track(createExitSignTexture());
  const wetFloorTex = track(createWetFloorSignTexture());
  const hazardTex = track(createHazardStripesTexture());
  const leafCrimsonTex = track(createMapleLeafTexture('crimson'));
  const leafGoldTex = track(createMapleLeafTexture('gold'));

  // Shared real-time station uniforms (hoisted so concreteMat, puddles, rain & ground splashes all share them)
  const uTime = uniform(0);
  const uRainStrength = uniform(params.rainIntensity);
  const uFrameAccent = uniform(params.frameAccent);
  const uTokyoSpillPos = uniform(new THREE.Vector3(0.45, 2.05, 1.55));
  const uKyotoSpillPos = uniform(new THREE.Vector3(2.45, 2.15, 0.55));

  // Reusable 3-layer procedural cellular raindrop ripple field (returns vec3(gradX, gradZ, ringHeight))
  // Produces dozens of crisp, organically staggered concentric raindrop impact rings per square meter!
  const evalCellularRainRipples = (p2: THREE.Node<'vec2'>) => {
    const evalLayer = (scale: number, timeScale: number, seedOff: number, ang: number) => {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const rx = p2.x.mul(ca).sub(p2.y.mul(sa)).mul(scale);
      const rz = p2.x.mul(sa).add(p2.y.mul(ca)).mul(scale);
      const cellX = floor(rx);
      const cellZ = floor(rz);
      const locX = fract(rx);
      const locZ = fract(rz);

      const cellId = cellX.mul(127.1).add(cellZ.mul(311.7)).add(seedOff);
      const hx = hash(cellId);
      const hz = hash(cellId.add(73.13));
      const hPh = hash(cellId.add(191.77));
      const hSpd = hash(cellId.add(317.41)).mul(0.35).add(0.85);

      const dropX = hx.mul(0.56).add(0.22);
      const dropZ = hz.mul(0.56).add(0.22);
      const dx = locX.sub(dropX);
      const dz = locZ.sub(dropZ);
      const dist = length(vec2(dx, dz)).add(0.0001);

      const age = fract(uTime.mul(timeScale).mul(hSpd).add(hPh));
      const radius = age.mul(0.44);
      const delta = dist.sub(radius);
      const env = exp(delta.mul(delta).mul(-380.0))
        .mul(smoothstep(float(0.0), float(0.08), age))
        .mul(pow(clamp(float(1.0).sub(age), float(0), float(1)), float(1.75)))
        .mul(smoothstep(float(0.32), float(0.48), dist).oneMinus());

      const wave = sin(delta.mul(64.0)).mul(env);
      const dirX = dx.div(dist);
      const dirZ = dz.div(dist);
      const wgx = dirX.mul(ca).add(dirZ.mul(sa)).mul(wave);
      const wgz = dirZ.mul(ca).sub(dirX.mul(sa)).mul(wave);
      return vec3(wgx, wgz, wave);
    };

    const l1 = evalLayer(0.92, 0.78, 13.7, 0.0);
    const l2 = evalLayer(1.48, 1.08, 97.3, 0.74);
    const l3 = evalLayer(2.25, 1.42, 241.9, 1.48);
    return l1.mul(0.48).add(l2.mul(0.36)).add(l3.mul(0.26)).mul(uRainStrength);
  };

  // World-Space Non-Repeating Station Platform Concrete Slab Material (ZERO identical repeating tiles!)
  // Dry & matte under the sheltered cedar canopy roof, visibly rain-soaked & glistening everywhere outside!
  const concreteMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.05,
    }),
  );
  {
    const wp = positionWorld;
    const p2 = vec2(wp.x, wp.z);

    // 1.52m × 1.52m expansion joint grid + unique hash per individual concrete slab
    const slabCoord = p2.div(1.52);
    const slabId = floor(slabCoord);
    const slabFract = slabCoord.fract();
    const slabHash = hash(slabId.x.mul(127.1).add(slabId.y.mul(311.7)));

    const jointDist = abs(slabFract.x.sub(0.5)).max(abs(slabFract.y.sub(0.5)));
    const isJoint = smoothstep(float(0.478), float(0.496), jointDist);

    // Multi-scale irrational-frequency domain-warped world-space noise (ZERO tiling periodicity!)
    const warpX = mx_fractal_noise_float(
      vec3(wp.x.mul(0.31), wp.z.mul(0.29), float(1.4)),
      3,
      2.05,
      0.5,
    );
    const warpZ = mx_fractal_noise_float(
      vec3(wp.x.mul(0.27), wp.z.mul(0.33), float(4.8)),
      3,
      2.05,
      0.5,
    );
    const warpedP = vec3(wp.x.add(warpX.mul(1.15)), wp.z.add(warpZ.mul(1.15)), float(0.5));

    const macroWeather = mx_fractal_noise_float(warpedP.mul(0.42), 4, 2.08, 0.52).mul(0.5).add(0.5);
    const stainNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.73).add(warpZ.mul(0.6)), wp.z.mul(0.69).sub(warpX.mul(0.6)), float(7.2)),
      4,
      2.12,
      0.54,
    )
      .mul(0.5)
      .add(0.5);
    const microGrit = mx_fractal_noise_float(
      vec3(wp.x.mul(11.5), wp.z.mul(11.5), float(2.3)),
      3,
      2.1,
      0.55,
    )
      .mul(0.5)
      .add(0.5);

    // Exact sheltered canopy roof dry footprint (`X ∈ [-2.68, 5.58]`, `Z ∈ [-4.64, -1.60]`)
    // with organic drip-line variation so ONLY under-canopy stays dry while all exposed concrete is rain-soaked!
    const dripJitter = warpX.mul(0.16);
    const dryCanX = smoothstep(float(-2.74), float(-2.36), wp.x.add(dripJitter)).mul(
      smoothstep(float(5.32), float(5.68), wp.x.sub(dripJitter)).oneMinus(),
    );
    const dryCanZ = smoothstep(float(-1.82), float(-1.46), wp.z.add(dripJitter)).oneMinus();
    const canopySheltered = dryCanX.mul(dryCanZ);
    const wetExposed = float(1.0).sub(canopySheltered);
    const rainSoak = clamp(
      wetExposed
        .mul(mix(float(0.84), float(1.0), stainNoise))
        .mul(clamp(uRainStrength, float(0.25), float(1.2))),
      float(0),
      float(1),
    );

    // Animated thin-film raindrop ripples shimmering across the wet exposed concrete!
    const concRip = evalCellularRainRipples(p2);

    // Dual irrational-scale world-space PBR concrete sampling (ZERO tiling repetition, crisp aggregate pitting!)
    const pbrUvA = vec2(wp.x.mul(0.43).add(warpX.mul(0.08)), wp.z.mul(0.43).add(warpZ.mul(0.08)));
    const pbrUvB = vec2(wp.x.mul(0.97).sub(warpZ.mul(0.06)), wp.z.mul(0.97).add(warpX.mul(0.06)));
    const pbrColA = texture(concretePBR.map, pbrUvA).rgb;
    const pbrColB = texture(concretePBR.map, pbrUvB).rgb;
    const pbrArmA = texture(concretePBR.armMap, pbrUvA).rgb;
    const pbrArmB = texture(concretePBR.armMap, pbrUvB).rgb;
    const pbrCol = mix(pbrColA, pbrColB, float(0.42));
    const pbrAo = mix(pbrArmA.r, pbrArmB.r, float(0.45));
    const pbrRgh = mix(pbrArmA.g, pbrArmB.g, float(0.45));

    // Hairline concrete expansion cracks & subtle aggregate wear
    const crackField = abs(
      mx_fractal_noise_float(vec3(wp.x.mul(1.65), wp.z.mul(1.65), float(9.1)), 4, 2.15, 0.52),
    );
    const hairlineCrack = smoothstep(float(0.007), float(0.042), crackField).oneMinus().mul(0.42);

    // Subtle per-slab tone variation + moss/grime near back fence (`z < -3.8`) + rust/water drip stain along canopy line (`z ~ -1.55`)!
    const slabTone = mix(float(0.84), float(1.1), slabHash);
    const baseGray = pbrCol
      .mul(vec3(0.56, 0.58, 0.61))
      .mul(slabTone)
      .mul(mix(float(0.74), float(1.12), pbrAo))
      .mul(mix(float(0.82), float(1.16), macroWeather))
      .mul(mix(float(0.86), float(1.14), microGrit))
      .mul(float(1.0).sub(hairlineCrack));

    // Grounded contact AO beneath canopy columns, bench, portal sill & back safety fence!
    const portalFootDist = length(vec2(wp.x.sub(1.45), wp.z.sub(1.02)).mul(vec2(0.75, 1.45)));
    const portalContactAO = smoothstep(float(0.35), float(1.65), portalFootDist)
      .oneMinus()
      .mul(0.24);
    const benchAO = smoothstep(
      float(0.35),
      float(1.35),
      length(vec2(wp.x.sub(0.35), wp.z.add(3.65))),
    )
      .oneMinus()
      .mul(0.28);
    const fenceGrime = smoothstep(float(-4.5), float(-3.4), wp.z).oneMinus().mul(0.38);
    const dripStreak = exp(pow(wp.z.add(1.56), float(2)).mul(-14.0))
      .mul(smoothstep(float(-2.7), float(-2.3), wp.x))
      .mul(smoothstep(float(5.2), float(5.6), wp.x).oneMinus())
      .mul(stainNoise)
      .mul(0.34);
    let col = mix(baseGray, vec3(0.14, 0.165, 0.135), fenceGrime);
    col = mix(col, vec3(0.12, 0.11, 0.1), dripStreak);
    col = col.mul(float(1.0).sub(clamp(portalContactAO.add(benchAO), float(0), float(0.42))));
    // Darken rain-soaked exposed concrete realistically vs dry textured under-canopy concrete
    col = mix(col, col.mul(vec3(0.46, 0.5, 0.56)), rainSoak).mul(float(1.0).sub(isJoint.mul(0.68)));
    const filmRingGlint = max(concRip.z, float(0)).mul(rainSoak).mul(0.022);
    col = col.add(vec3(0.45, 0.66, 0.88).mul(filmRingGlint));

    concreteMat.colorNode = col;
    const dryConcreteRgh = clamp(
      pbrRgh.mul(0.55).add(mix(float(0.38), float(0.48), microGrit)),
      float(0.76),
      float(0.96),
    );
    const wetConcreteRgh = clamp(
      mix(float(0.42), float(0.18), stainNoise).add(pbrRgh.sub(0.5).mul(0.14)),
      float(0.16),
      float(0.54),
    );
    concreteMat.roughnessNode = clamp(
      mix(dryConcreteRgh, wetConcreteRgh, rainSoak)
        .add(isJoint.mul(0.22))
        .add(hairlineCrack.mul(0.18)),
      float(0.16),
      float(0.96),
    );
    concreteMat.normalNode = proceduralBumpNormal(
      microGrit
        .mul(mix(float(0.48), float(0.18), rainSoak))
        .add(pbrAo.mul(0.24))
        .add(macroWeather.mul(0.14))
        .sub(isJoint.mul(0.34))
        .sub(hairlineCrack.mul(0.38))
        .add(concRip.z.mul(rainSoak).mul(0.26)),
      0.0115,
    );
  }

  const concreteEdgeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#464d56',
      roughness: 0.84,
      metalness: 0.04,
      vertexColors: true,
    }),
  );
  concretePBR.applyTo(concreteEdgeMat, {
    normalScale: 0.55,
    aoMapIntensity: 0.75,
    roughness: 0.92,
    metalness: 0.08,
  });

  // Authentic 4-Layer Japanese Railway Civil-Engineering Foundation & Sub-Base Cross-Section!
  // Layer 1 (-0.45 -> -0.62): Concrete foundation footing / compacted grey track-ballast sub-base
  // Layer 2 (-0.62 -> -0.86): Pale crushed limestone gravel drainage bedding
  // Layer 3 (-0.86 -> -1.18): Warm earthy ochre-brown sandy clay engineering backfill around utility pipes
  // Layer 4 (-1.18 -> -1.52): Deep fractured dark basalt-slate subgrade bedrock!
  const strataMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.04,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const uvSide = vec2(wp.x.add(wp.z).mul(0.42), wp.y.mul(0.85));
    const soilTex = texture(soilPBR.map, uvSide).rgb;
    const concTex = texture(concretePBR.map, uvSide.mul(1.2)).rgb;
    const ballTex = texture(ballastPBR.map, uvSide.mul(1.4)).rgb;

    const warp = mx_fractal_noise_float(
      vec3(wp.x.mul(0.55), wp.y.mul(0.45), wp.z.mul(0.55)),
      3,
      2.05,
      0.5,
    ).mul(0.065);
    const grain = mx_fractal_noise_float(wp.mul(8.5), 3, 2.15, 0.52).mul(0.5).add(0.5);
    const yEff = wp.y.add(warp);

    const underTrack = smoothstep(float(-3.8), float(-3.2), wp.x).oneMinus();
    const footingConc = concTex
      .mul(vec3(0.52, 0.54, 0.57))
      .mul(mix(float(0.84), float(1.14), grain));
    const trackBallastSub = ballTex
      .mul(vec3(0.72, 0.72, 0.74))
      .mul(mix(float(0.8), float(1.18), grain));
    const layer1Col = mix(footingConc, trackBallastSub, underTrack);
    const layer2Gravel = mix(concTex, ballTex, float(0.55))
      .mul(vec3(0.78, 0.74, 0.66))
      .mul(mix(float(0.8), float(1.18), grain));
    const layer3Clay = soilTex
      .mul(vec3(0.78, 0.58, 0.42))
      .mul(mix(float(0.76), float(1.18), grain));
    const layer4Bedrock = concTex
      .mul(vec3(0.24, 0.27, 0.32))
      .mul(mix(float(0.72), float(1.16), grain));

    const m2 = smoothstep(float(-0.67), float(-0.58), yEff).oneMinus();
    const m3 = smoothstep(float(-0.92), float(-0.82), yEff).oneMinus();
    const m4 = smoothstep(float(-1.26), float(-1.14), yEff).oneMinus();

    let sCol = mix(layer1Col, layer2Gravel, m2);
    sCol = mix(sCol, layer3Clay, m3);
    sCol = mix(sCol, layer4Bedrock, m4);
    const bottomShade = smoothstep(float(-0.88), float(-0.35), nw.y).oneMinus();
    sCol = mix(sCol, vec3(0.06, 0.07, 0.085), bottomShade);

    strataMat.colorNode = sCol;
    strataMat.roughnessNode = mix(float(0.92), float(0.78), m4);
    strataMat.normalNode = proceduralBumpNormal(grain, 0.018);
  }

  return {
    tactilePBR,
    sleeperPBR,
    zincPBR,
    stationSignTex,
    timetableTex,
    clockFaceTex,
    newspaperTex,
    exitSignTex,
    wetFloorTex,
    hazardTex,
    leafCrimsonTex,
    leafGoldTex,
    uTime,
    uRainStrength,
    uFrameAccent,
    uTokyoSpillPos,
    uKyotoSpillPos,
    evalCellularRainRipples,
    concreteMat,
    concreteEdgeMat,
    strataMat,
  };
}
