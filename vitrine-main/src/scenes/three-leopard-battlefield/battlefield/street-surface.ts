import type { DisposableBag } from '@engine/core/disposable';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  attribute,
  clamp,
  exp,
  float,
  floor,
  fract,
  length,
  min,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { extractGlbGeometry } from '../assets';
import type { LoadedBattlefieldAssets, SceneSharedUniforms } from '../types';
import { buildCutawayUndergroundDetails, buildRoadMarkings } from './cutaway-details';
import {
  createUrbanCutawaySkirtGeometry,
  createUrbanStreetSurfaceGeometry,
} from './terrain-geometry';

export interface StreetAndCutawayResult {
  readonly streetMesh: THREE.Mesh;
  readonly concreteCutMat: THREE.MeshStandardMaterial;
  readonly rustedSteelMat: THREE.MeshStandardMaterial;
  readonly rustedPipeMat: THREE.MeshStandardMaterial;
  readonly darkMetalPlainMat: THREE.MeshStandardMaterial;
}

export function buildStreetAndCutaway(
  scene: THREE.Scene,
  assets: LoadedBattlefieldAssets,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): StreetAndCutawayResult {
  const { loadedGlb, asphaltPBR, concretePBR, strataPBR, rustedSteelPBR, weedFernPBR } = assets;
  const { uFirePos, uRuinFirePos, uFireStrength, uMuzzlePos, uMuzzleFlash, uExplPos, uExplFlash } =
    uniforms;

  const streetGeo = disposables.track(createUrbanStreetSurfaceGeometry(148, 144));
  const streetMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.02,
    }),
  );
  {
    const wp = positionWorld;
    const swAttr = attribute('aSidewalk', 'float');
    const crAttr = attribute('aCrater', 'float');
    const uvAsph = vec2(wp.x, wp.z).mul(0.58);
    const uvConc = vec2(wp.x, wp.z).mul(0.84);

    const asphCol = texture(asphaltPBR.map, uvAsph).rgb;
    const asphArm = texture(asphaltPBR.armMap, uvAsph).rgb;
    const concCol = texture(concretePBR.map, uvConc).rgb;
    const concArm = texture(concretePBR.armMap, uvConc).rgb;

    const tarmacMed = mx_fractal_noise_float(
      vec3(wp.x.mul(6.8), wp.z.mul(6.8), float(0.9)),
      2,
      2.2,
      0.54,
    )
      .mul(0.5)
      .add(0.5);
    const tarmacFine = mx_fractal_noise_float(
      vec3(wp.x.mul(22.0), wp.z.mul(22.0), float(4.3)),
      2,
      2.15,
      0.56,
    )
      .mul(0.5)
      .add(0.5);
    const patchNoise = mx_fractal_noise_float(
      vec3(wp.x.mul(0.62), wp.z.mul(0.62), float(2.1)),
      2,
      2.05,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const roadCrackField = abs(
      mx_fractal_noise_float(vec3(wp.x.mul(1.85), wp.z.mul(1.85), float(7.4)), 3, 2.15, 0.52),
    );
    const roadCrack = smoothstep(float(0.008), float(0.055), roadCrackField)
      .oneMinus()
      .mul(float(1.0).sub(swAttr));
    const craterSoot = clamp(crAttr.mul(1.05), float(0), float(0.92));

    const slabCoord = vec2(wp.x, wp.z).div(1.15);
    const slabCell = floor(slabCoord);
    const slabFrac = fract(slabCoord);
    const slabEdgeDist = min(
      min(slabFrac.x, float(1.0).sub(slabFrac.x)),
      min(slabFrac.y, float(1.0).sub(slabFrac.y)),
    );
    const slabJoint = float(1.0).sub(smoothstep(float(0.006), float(0.026), slabEdgeDist));
    const slabTone = sin(slabCell.x.mul(12.9898).add(slabCell.y.mul(78.233)))
      .mul(43758.5453)
      .fract()
      .mul(0.18)
      .add(0.91);

    const curbTransition = swAttr.mul(float(1.0).sub(swAttr)).mul(4.0);
    const gutterSeam = smoothstep(float(0.02), float(0.32), swAttr).mul(
      smoothstep(float(0.12), float(0.52), swAttr).oneMinus(),
    );

    const darkAsphalt = asphCol
      .mul(vec3(0.56, 0.6, 0.66))
      .mul(mix(float(0.74), float(1.24), tarmacFine.mul(0.55).add(tarmacMed.mul(0.45))))
      .mul(mix(float(0.8), float(1.14), patchNoise))
      .mul(mix(float(0.72), float(1.06), asphArm.r))
      .mul(float(1.0).sub(roadCrack.mul(0.58)));

    const darkSidewalk = concCol
      .mul(vec3(0.54, 0.55, 0.57))
      .mul(slabTone)
      .mul(mix(float(0.8), float(1.18), tarmacFine.mul(0.5).add(tarmacMed.mul(0.5))))
      .mul(mix(float(0.74), float(1.06), concArm.r))
      .mul(float(1.0).sub(slabJoint.mul(0.46)));

    let baseCol = mix(darkAsphalt, darkSidewalk, swAttr);
    baseCol = baseCol.add(vec3(0.055, 0.055, 0.052).mul(curbTransition).mul(tarmacMed));
    baseCol = baseCol.mul(float(1.0).sub(gutterSeam.mul(0.42)));

    // Tank sits at (-0.35, 0.05) with yaw +0.58 rad; project world coords into hull-local frame.
    const tDx = wp.x.add(0.35);
    const tDz = wp.z.sub(0.05);
    const tankLocalX = tDx.mul(0.83646).sub(tDz.mul(0.54802));
    const tankLocalZ = tDx.mul(0.54802).add(tDz.mul(0.83646));
    const trackBand = smoothstep(
      float(0.14),
      float(0.31),
      abs(abs(tankLocalX).sub(1.02)),
    ).oneMinus();
    const trackPath = smoothstep(float(1.75), float(2.35), tankLocalZ)
      .oneMinus()
      .mul(smoothstep(float(-6.8), float(-4.8), tankLocalZ));
    const trackMask = trackBand.mul(trackPath).mul(float(1.0).sub(swAttr));
    const treadLug = sin(tankLocalZ.mul(44.0)).mul(0.5).add(0.5);
    const mudTrailCol = mix(vec3(0.068, 0.06, 0.052), vec3(0.115, 0.1, 0.084), treadLug);
    baseCol = mix(baseCol, mudTrailCol, trackMask.mul(0.72));

    const underTankX = smoothstep(float(0.95), float(1.62), abs(tankLocalX)).oneMinus();
    const underTankZ = smoothstep(float(2.05), float(2.92), abs(tankLocalZ)).oneMinus();
    const tankContactAO = underTankX.mul(underTankZ).mul(0.54);
    const ruinWallAO = smoothstep(float(0.05), float(0.95), abs(wp.x.add(5.35)))
      .oneMinus()
      .mul(smoothstep(float(-1.8), float(-0.2), wp.z).oneMinus())
      .add(
        smoothstep(float(0.05), float(0.95), abs(wp.z.add(5.15)))
          .oneMinus()
          .mul(smoothstep(float(-1.8), float(-0.2), wp.x).oneMinus()),
      )
      .clamp(0, 1)
      .mul(0.46);
    baseCol = baseCol.mul(
      float(1.0).sub(clamp(tankContactAO.add(ruinWallAO), float(0), float(0.62))),
    );

    const oilDist = length(vec2(tankLocalX, tankLocalZ.add(2.05)));
    const oilSlick = smoothstep(float(0.15), float(0.85), oilDist)
      .oneMinus()
      .mul(float(1.0).sub(swAttr));
    baseCol = mix(baseCol, vec3(0.022, 0.025, 0.03), oilSlick.mul(0.7));

    const ruinDustDist = length(vec2(wp.x.add(3.6), wp.z.add(3.6)));
    const ruinDust = smoothstep(float(1.4), float(4.6), ruinDustDist)
      .oneMinus()
      .mul(mix(float(0.42), float(1.0), patchNoise.mul(0.6).add(tarmacMed.mul(0.4))))
      .mul(0.36);
    baseCol = mix(baseCol, vec3(0.34, 0.28, 0.24), ruinDust);

    const dampPatch = smoothstep(float(0.56), float(0.76), patchNoise)
      .mul(float(1.0).sub(swAttr))
      .mul(float(1.0).sub(ruinDust.mul(1.8)).clamp(0, 1));
    const craterWetRim = smoothstep(float(0.18), float(0.68), crAttr).mul(float(1.0).sub(swAttr));
    const wetTotal = clamp(dampPatch.mul(0.45), float(0), float(0.65));
    baseCol = mix(baseCol, baseCol.mul(0.62), wetTotal.mul(0.65));
    baseCol = mix(
      baseCol,
      vec3(0.032, 0.035, 0.04),
      clamp(craterSoot.add(craterWetRim.mul(0.45)), float(0), float(0.88)),
    );

    const warmDrum = exp(length(wp.sub(uFirePos)).mul(-0.48)).mul(uFireStrength);
    const warmRuin = exp(length(wp.sub(uRuinFirePos)).mul(-0.46)).mul(uFireStrength.mul(0.58));
    const warmMuzzle = exp(length(wp.sub(uMuzzlePos)).mul(-0.26)).mul(uMuzzleFlash);
    const warmExpl = exp(length(wp.sub(uExplPos)).mul(-0.56)).mul(uExplFlash);
    const fireTint = vec3(1.0, 0.42, 0.1)
      .mul(warmDrum.add(warmRuin).mul(0.11))
      .add(vec3(1.0, 0.72, 0.34).mul(warmMuzzle.mul(0.32)))
      .add(vec3(1.0, 0.44, 0.1).mul(warmExpl.mul(0.24)));

    streetMat.colorNode = baseCol.add(fireTint);
    const dryRoadRgh = clamp(
      asphArm.g
        .mul(0.55)
        .add(mix(float(0.36), float(0.46), tarmacFine))
        .add(craterSoot.mul(0.12)),
      float(0.76),
      float(0.96),
    );
    let roadRgh = mix(dryRoadRgh, float(0.54), trackMask.mul(0.7));
    roadRgh = mix(roadRgh, float(0.28), oilSlick.mul(0.84));
    roadRgh = mix(roadRgh, float(0.5), wetTotal.mul(0.72));
    roadRgh = mix(roadRgh, float(0.66), craterWetRim.mul(0.65));
    const sidewalkRgh = clamp(
      concArm.g
        .mul(0.45)
        .add(mix(float(0.44), float(0.54), tarmacFine))
        .add(slabJoint.mul(0.12)),
      float(0.76),
      float(0.96),
    );
    streetMat.roughnessNode = mix(roadRgh, sidewalkRgh, swAttr);

    const roadBumpHeight = tarmacFine
      .mul(0.48)
      .add(tarmacMed.mul(0.34))
      .sub(roadCrack.mul(0.52))
      .add(treadLug.mul(trackMask).mul(0.32));
    const swBumpHeight = tarmacFine.mul(0.45).add(tarmacMed.mul(0.3)).sub(slabJoint.mul(0.55));
    const tarmacBumpAmp = mix(float(0.015), float(0.0085), wetTotal.mul(0.72));
    streetMat.normalNode = proceduralBumpNormal(
      mix(roadBumpHeight, swBumpHeight, swAttr),
      mix(tarmacBumpAmp, float(0.0115), swAttr),
    );
  }
  const streetMesh = new THREE.Mesh(streetGeo, streetMat);
  streetMesh.name = 'UrbanStreetSurface';
  streetMesh.receiveShadow = true;
  scene.add(streetMesh);

  const roadMarkings = buildRoadMarkings(disposables);
  scene.add(roadMarkings);

  const cutawayGeo = disposables.track(createUrbanCutawaySkirtGeometry());
  const cutawayMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.04,
      side: THREE.FrontSide,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalWorld;
    const uvSide = vec2(wp.x.add(wp.z).mul(0.34), wp.y.mul(0.68));
    const strataTex = texture(strataPBR.map, uvSide).rgb;
    const concTex = texture(concretePBR.map, uvSide.mul(1.2)).rgb;

    const warp = mx_fractal_noise_float(
      vec3(wp.x.mul(0.5), wp.y.mul(0.4), wp.z.mul(0.5)),
      2,
      2.1,
      0.5,
    ).mul(0.065);
    const depthUndul = smoothstep(float(-0.62), float(-0.24), wp.y).oneMinus();
    const yEff = wp.y.add(warp.mul(depthUndul));
    const grain = mx_fractal_noise_float(wp.mul(7.2), 2, 2.2, 0.52).mul(0.5).add(0.5);
    const aggGrain = mx_fractal_noise_float(wp.mul(18.0), 2, 2.2, 0.55).mul(0.5).add(0.5);

    const roadbedCol = mix(
      vec3(0.085, 0.095, 0.115),
      concTex.mul(vec3(0.58, 0.6, 0.62)),
      smoothstep(float(0.02), float(0.14), wp.y),
    );
    const leanSlabCol = concTex
      .mul(vec3(0.92, 0.94, 0.96))
      .mul(mix(float(0.88), float(1.12), grain));
    const gravelCol = strataTex
      .mul(vec3(1.18, 1.06, 0.88))
      .mul(mix(float(0.74), float(1.28), smoothstep(float(0.28), float(0.76), aggGrain)));
    const soilCol = strataTex.mul(vec3(0.78, 0.52, 0.36)).mul(mix(float(0.76), float(1.2), grain));
    const bedCol = concTex.mul(vec3(0.22, 0.26, 0.32)).mul(mix(float(0.72), float(1.16), grain));

    const mLean = smoothstep(float(-0.11), float(-0.07), yEff).oneMinus();
    const mGravel = smoothstep(float(-0.28), float(-0.23), yEff).oneMinus();
    const mSoil = smoothstep(float(-0.58), float(-0.5), yEff).oneMinus();
    const mBed = smoothstep(float(-1.09), float(-0.98), yEff).oneMinus();

    const joint1 = exp(pow(yEff.add(0.09), float(2)).mul(-650.0));
    const joint2 = exp(pow(yEff.add(0.255), float(2)).mul(-500.0));
    const joint3 = exp(pow(yEff.add(0.54), float(2)).mul(-240.0));
    const joint4 = exp(pow(yEff.add(1.03), float(2)).mul(-180.0));
    const layerJointAO = float(1.0).sub(
      clamp(joint1.add(joint2).add(joint3).add(joint4).mul(0.32), float(0), float(0.36)),
    );

    let col = mix(roadbedCol, leanSlabCol, mLean);
    col = mix(col, gravelCol, mGravel);
    col = mix(col, soilCol, mSoil);
    col = mix(col, bedCol, mBed);
    col = col.mul(layerJointAO);
    const underMask = smoothstep(float(-0.9), float(-0.4), nw.y).oneMinus();
    col = mix(col, vec3(0.04, 0.045, 0.052), underMask);

    cutawayMat.colorNode = col;
    cutawayMat.roughnessNode = mix(float(0.9), float(0.74), mBed);
    cutawayMat.normalNode = proceduralBumpNormal(
      grain.mul(0.55).add(aggGrain.mul(0.45)),
      mix(float(0.014), float(0.022), mGravel.sub(mBed).clamp(0, 1)),
    );
  }
  const cutawayMesh = new THREE.Mesh(cutawayGeo, cutawayMat);
  cutawayMesh.castShadow = true;
  cutawayMesh.receiveShadow = true;
  scene.add(cutawayMesh);

  const concreteCutMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#888782',
    }),
  );
  concretePBR.applyTo(concreteCutMat, { normalScale: 1.25, roughness: 0.9, metalness: 0.04 });

  const rustedSteelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#8e7a6c',
      vertexColors: true,
    }),
  );
  rustedSteelPBR.applyTo(rustedSteelMat, { normalScale: 0.9, roughness: 0.74, metalness: 0.56 });

  const rustedPipeMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#7a5c4a',
    }),
  );
  rustedSteelPBR.applyTo(rustedPipeMat, { normalScale: 0.85, roughness: 0.75, metalness: 0.74 });

  const copperPipeMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#7c533c',
      roughness: 0.48,
      metalness: 0.74,
    }),
  );
  const darkVoidMat = disposables.track(new THREE.MeshBasicMaterial({ color: '#030405' }));

  const darkMetalPlainMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: rustedSteelPBR.map,
      normalMap: rustedSteelPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: '#343a40',
      roughness: 0.46,
      metalness: 0.72,
    }),
  );

  const undergroundGroup = buildCutawayUndergroundDetails(
    {
      concrete: concreteCutMat,
      rustedSteel: rustedPipeMat,
      darkVoid: darkVoidMat,
      copperPipe: copperPipeMat,
    },
    disposables,
  );
  scene.add(undergroundGroup);

  const urbanWeedGeo = extractGlbGeometry(loadedGlb, 'UrbanCrackedGrass');
  const urbanWeedMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: weedFernPBR.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.8,
      metalness: 0.0,
      alphaTest: 0.32,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const wTex = texture(weedFernPBR.map, uv());
    const nW = mx_fractal_noise_float(wp.mul(4.0), 2, 2.0, 0.5).mul(0.5).add(0.5);
    urbanWeedMat.colorNode = wTex.rgb
      .mul(vec3(0.62, 0.66, 0.44))
      .mul(mix(float(0.68), float(1.12), nW));
    urbanWeedMat.opacityNode = wTex.a;
  }
  const urbanWeedsMesh = new THREE.Mesh(urbanWeedGeo, urbanWeedMat);
  urbanWeedsMesh.castShadow = true;
  urbanWeedsMesh.receiveShadow = true;
  scene.add(urbanWeedsMesh);

  return {
    streetMesh,
    concreteCutMat,
    rustedSteelMat,
    rustedPipeMat,
    darkMetalPlainMat,
  };
}
