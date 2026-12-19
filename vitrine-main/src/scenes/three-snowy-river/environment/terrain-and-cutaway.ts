import type { DisposableBag } from '@engine/core/disposable';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  attribute,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  mx_worley_noise_vec2,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  sin,
  smoothstep,
  sqrt,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { buildCutawayGeologicalDetails } from '../geometry/cutaway-and-water';
import { SLAB_CENTER_Z, SLAB_HALF_X, SLAB_HALF_Z, WATER_Y } from '../geometry/slab-math';
import {
  createSculptedSlabTerrainGeometry,
  createSlabCutawaySkirtGeometry,
} from '../geometry/terrain-slab';
import type { LoadedSnowyRiverAssets, SharedRiverUniforms } from '../types';
import { createFastCausticFiligree, sampleTriplanar } from './uniforms';

export interface TerrainCutawayResult {
  exposedRootMat: THREE.MeshStandardMaterial;
}

export function createTerrainAndCutaway(
  scene: THREE.Scene,
  assets: LoadedSnowyRiverAssets,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): TerrainCutawayResult {
  const {
    uTime,
    uSnowTint,
    uSnowCoverage,
    uLanternColor,
    uLanternPos,
    uPierLanternPos,
    uCottageLightPos,
    uLanternStrength,
    uWaterLevel,
    uWaterFill,
    uWetHighWater,
    uWaterSurge,
  } = uniforms;
  const { snowMicroPBR, riverbedWebP, graniteWebP, soilWebP, barkPBR } = assets;

  const slabTerrainGeo = disposables.track(createSculptedSlabTerrainGeometry());
  const slabTerrainMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.85,
      metalness: 0.02,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const footstepAttr = attribute('aFootstep', 'float');

    const snowTex = texture(snowMicroPBR.map, vec2(wp.x, wp.z).mul(0.55)).rgb;
    const mudRockTex = sampleTriplanar(riverbedWebP.map, wp, nw, 0.95);
    const gravelGrainTex = sampleTriplanar(graniteWebP.map, wp, nw, 2.45);
    const gravelFineTex = texture(graniteWebP.map, vec2(wp.x, wp.z).mul(5.8)).rgb;
    const nDrift = mx_fractal_noise_float(wp.mul(0.72), 2, 2.05, 0.5).mul(0.5).add(0.5);
    const nSlush = mx_fractal_noise_float(wp.mul(2.8), 2, 2.1, 0.52).mul(0.5).add(0.5);
    const nCrystal = sin(wp.x.mul(29.0).add(wp.z.mul(17.0)))
      .mul(cos(wp.z.mul(31.0).sub(wp.x.mul(23.0))))
      .mul(0.5)
      .add(0.5);

    const cobbleVor = mx_worley_noise_vec2(vec2(wp.x.mul(6.4), wp.z.mul(6.4)), 0.94);
    const cobbleF1 = sqrt(max(cobbleVor.x, float(0.0)));
    const cobbleEdge = max(sqrt(max(cobbleVor.y, float(0.0))).sub(cobbleF1), float(0.0));
    const cobbleCrack = smoothstep(float(0.02), float(0.15), cobbleEdge);
    const cobbleDome = clamp(float(1.0).sub(cobbleF1.mul(1.15)), float(0.0), float(1.0));
    const fineGrainLum = clamp(
      dot(gravelFineTex, vec3(0.33, 0.34, 0.33)).mul(1.65),
      float(0),
      float(1),
    );

    const pebbleCellTone = sin(wp.x.mul(9.4).add(wp.z.mul(7.1)))
      .mul(cos(wp.z.mul(10.8).sub(wp.x.mul(6.3))))
      .mul(0.5)
      .add(0.5);
    const gravelCreviceAO = mix(
      float(0.22),
      float(1.0),
      cobbleCrack.mul(0.78).add(fineGrainLum.mul(0.22)),
    );
    const gravelHeight = cobbleDome.mul(0.68).add(fineGrainLum.mul(0.32));

    const viewDirT = normalize(cameraPosition.sub(wp));
    const snowSparkleSeed = sin(wp.x.mul(52.0).add(viewDirT.x.mul(8.0)).add(wp.z.mul(37.0)))
      .mul(cos(wp.z.mul(47.0).sub(viewDirT.z.mul(7.0)).sub(wp.x.mul(29.0))))
      .mul(0.5)
      .add(0.5);
    const diamondGlint = smoothstep(float(0.88), float(0.98), snowSparkleSeed).mul(0.45);
    const subBlue = vec3(0.76, 0.86, 1.04);
    const giCottage = exp(length(wp.sub(uCottageLightPos)).mul(-0.62));
    const giPier = exp(length(wp.sub(uPierLanternPos)).mul(-0.68));
    const giBoat = exp(length(wp.sub(uLanternPos)).mul(-0.58));
    const snowWarmGI = uLanternColor
      .mul(giCottage.mul(0.28).add(giPier.mul(0.26)).add(giBoat.mul(0.16)))
      .mul(uLanternStrength);
    const snowCol = snowTex
      .mul(
        mix(uSnowTint.rgb.mul(subBlue), uSnowTint.rgb, smoothstep(float(0.25), float(0.82), nw.y)),
      )
      .mul(mix(float(0.92), float(1.06), nCrystal))
      .add(vec3(0.88, 0.94, 1.0).mul(diamondGlint))
      .add(snowWarmGI);

    const slushCol = gravelGrainTex
      .mul(vec3(0.42, 0.37, 0.33))
      .mul(mix(float(0.58), float(1.18), pebbleCellTone))
      .mul(gravelCreviceAO);

    const bedCaustics = createFastCausticFiligree(
      uTime,
      wp,
      nw,
      uWaterLevel.sub(0.015),
      2.05,
      2.35,
      0.06,
    );
    const waterVisMask = smoothstep(float(0.02), float(0.18), uWaterFill);
    const bedDepth = max(uWaterLevel.sub(wp.y), float(0));
    const bedTrans = exp(bedDepth.negate().div(float(2.2)));
    const bedLantern1 = exp(length(wp.sub(uLanternPos)).mul(-0.54));
    const bedLantern2 = exp(length(wp.sub(uPierLanternPos)).mul(-0.58));
    const lanternPool = clamp(
      bedLantern1.mul(1.08).add(bedLantern2.mul(0.88)),
      float(0),
      float(1.25),
    );
    const moonPool = exp(length(vec2(wp.x.sub(0.35), wp.z.sub(2.4))).mul(-0.18))
      .mul(0.76)
      .add(0.28);
    const bedWarm = uLanternColor
      .mul(bedLantern1.mul(0.44).add(bedLantern2.mul(0.34)))
      .mul(uLanternStrength);

    const slateGravel = gravelGrainTex.mul(vec3(0.24, 0.31, 0.33));
    const warmCobble = gravelGrainTex.mul(vec3(0.36, 0.33, 0.27));
    const darkBasalt = mudRockTex.mul(vec3(0.1, 0.17, 0.18));
    const mossyPocket = mudRockTex.mul(vec3(0.09, 0.22, 0.14));
    const stoneColorMix = mix(
      mix(darkBasalt, slateGravel, smoothstep(float(0.24), float(0.72), pebbleCellTone)),
      warmCobble,
      smoothstep(float(0.55), float(0.88), nDrift).mul(0.65),
    );
    const bedSubstrate = mix(
      stoneColorMix,
      mossyPocket,
      smoothstep(float(0.52), float(0.84), nSlush).mul(0.42),
    )
      .mul(gravelCreviceAO)
      .mul(mix(float(0.76), float(1.24), gravelHeight));
    const bedBase = mix(bedSubstrate.mul(0.52), bedSubstrate.mul(1.18), bedTrans);

    const wetBedMask = smoothstep(uWetHighWater.sub(0.2), uWetHighWater.add(0.08), wp.y).oneMinus();
    const exposedRiverbedCol = mix(bedSubstrate.mul(1.42), bedSubstrate.mul(0.54), wetBedMask).add(
      bedWarm.mul(0.36),
    );

    const causticTint = mix(
      vec3(0.42, 0.98, 0.92),
      uLanternColor.mul(1.2),
      clamp(lanternPool.mul(0.66), float(0), float(0.76)),
    );
    const bedAlbedoBounce = clamp(
      dot(bedSubstrate, vec3(0.3, 0.45, 0.25))
        .mul(2.9)
        .add(0.32),
      float(0.28),
      float(1.2),
    );
    const causticEnergy = moonPool
      .add(lanternPool.mul(0.72))
      .mul(0.92)
      .mul(bedAlbedoBounce)
      .mul(waterVisMask);
    const submergedCol = bedBase
      .add(bedWarm.mul(0.26))
      .add(bedCaustics.mul(causticTint).mul(causticEnergy));

    const snowLine = smoothstep(
      float(WATER_Y + 0.04),
      float(WATER_Y + 0.26),
      wp.y.add(nSlush.sub(0.5).mul(0.08)).add(uSnowCoverage.sub(1.0).mul(0.08)),
    );
    const steepRockMask = float(1.0).sub(smoothstep(float(0.66), float(0.84), nw.y));
    const landSnowMask = clamp(
      snowLine.mul(float(1.0).sub(steepRockMask.mul(0.72))),
      float(0),
      float(1),
    );

    const footDarken = smoothstep(float(0.18), float(0.75), footstepAttr);
    const wetBankBand = smoothstep(uWetHighWater.sub(0.16), uWetHighWater.add(0.06), wp.y)
      .oneMinus()
      .mul(float(1.0).sub(landSnowMask.mul(0.78)));
    const bankCol = mix(slushCol, snowCol, landSnowMask);
    const wetDarkenedBank = mix(bankCol, bankCol.mul(0.48), wetBankBand.mul(0.72));
    const withFootsteps = mix(wetDarkenedBank, slushCol.mul(0.72), footDarken.mul(0.88));

    const edgeVig = smoothstep(
      float(0.62),
      float(1.22),
      length(
        vec2(wp.x.div(float(SLAB_HALF_X)), wp.z.sub(float(SLAB_CENTER_Z)).div(float(SLAB_HALF_Z))),
      ),
    ).oneMinus();
    const moodyBank = withFootsteps.mul(mix(float(0.66), float(1.0), edgeVig));
    const aboveStaticShore = smoothstep(float(WATER_Y + 0.01), float(WATER_Y + 0.16), wp.y);
    const liveSubmerged = smoothstep(uWaterLevel.sub(0.03), uWaterLevel.add(0.03), wp.y)
      .oneMinus()
      .mul(waterVisMask);
    const dryOrExposedBed = mix(exposedRiverbedCol, moodyBank, aboveStaticShore);
    const terrainWithWater = mix(dryOrExposedBed, submergedCol, liveSubmerged);

    const foamBandW = float(0.026).add(uWaterSurge.mul(0.032));
    const shoreMeniscus = exp(pow(wp.y.sub(uWaterLevel).div(foamBandW), float(2.0)).negate())
      .mul(smoothstep(float(0.36), float(0.78), nSlush))
      .mul(float(0.24).add(uWaterSurge.mul(0.48)))
      .mul(waterVisMask);
    slabTerrainMat.colorNode = mix(terrainWithWater, vec3(0.82, 0.94, 0.96), shoreMeniscus);

    const grainLum = clamp(
      dot(gravelGrainTex, vec3(0.33, 0.34, 0.33)).mul(1.8),
      float(0),
      float(1),
    );
    const bedBump = gravelHeight.mul(0.58).add(grainLum.mul(0.24)).add(nSlush.mul(0.18));
    const snowBump = nDrift.mul(0.48).add(nSlush.mul(0.36)).add(grainLum.mul(0.16));
    const terrainBump = mix(bedBump, snowBump, landSnowMask.mul(aboveStaticShore));
    slabTerrainMat.normalNode = proceduralBumpNormal(
      terrainBump,
      mix(float(0.034), float(0.005), landSnowMask.mul(aboveStaticShore)),
    );

    const crystalGlint = smoothstep(float(0.84), float(0.95), nCrystal);
    const snowRough = mix(float(0.86), float(0.26), crystalGlint.mul(0.65));
    const wetShoreRough = mix(float(0.18), float(0.34), nSlush);
    const aboveWaterRough = mix(
      mix(wetShoreRough, snowRough, landSnowMask),
      float(0.36),
      footDarken.mul(0.75),
    );
    const exposedBedRough = mix(
      float(0.78),
      mix(float(0.15), float(0.32), pebbleCellTone),
      wetBedMask,
    );
    const dryRough = mix(exposedBedRough, aboveWaterRough, aboveStaticShore);
    slabTerrainMat.roughnessNode = mix(dryRough, float(0.88), liveSubmerged);
  }

  const slabTerrainMesh = new THREE.Mesh(slabTerrainGeo, slabTerrainMat);
  slabTerrainMesh.receiveShadow = true;
  slabTerrainMesh.castShadow = false;
  scene.add(slabTerrainMesh);

  const cutawaySkirtGeo = disposables.track(createSlabCutawaySkirtGeometry());
  const cutawaySkirtMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.9,
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const soilTex = sampleTriplanar(soilWebP.map, wp, nw, 0.85);
    const rockTex = sampleTriplanar(graniteWebP.map, wp, nw, 1.15);

    const warpMacro = mx_fractal_noise_float(
      vec3(wp.x.mul(0.48), wp.y.mul(0.35), wp.z.mul(0.48)),
      3,
      2.05,
      0.5,
    ).mul(0.26);
    const warpFine = mx_fractal_noise_float(wp.mul(1.85), 3, 2.1, 0.5).mul(0.08);
    const nGrain = mx_fractal_noise_float(wp.mul(7.2), 3, 2.15, 0.52).mul(0.5).add(0.5);
    const yEff = wp.y.add(warpMacro).add(warpFine);

    const sedBand = sin(yEff.mul(22.0).add(nGrain.mul(1.6)))
      .mul(0.5)
      .add(0.5);
    const nPebble = mx_fractal_noise_float(wp.mul(15.5), 3, 2.2, 0.54).mul(0.5).add(0.5);

    const humusCol = soilTex.mul(vec3(0.38, 0.28, 0.21)).mul(mix(float(0.76), float(1.12), nGrain));
    const topsoilCol = soilTex
      .mul(vec3(0.72, 0.49, 0.34))
      .mul(mix(float(0.82), float(1.14), nGrain));
    const ochreClayCol = soilTex
      .mul(vec3(1.06, 0.84, 0.58))
      .mul(mix(float(0.82), float(1.18), sedBand));
    const glacialTillCol = mix(soilTex, rockTex, float(0.62))
      .mul(vec3(0.76, 0.72, 0.65))
      .mul(mix(float(0.74), float(1.24), smoothstep(float(0.28), float(0.78), nPebble)));
    const bedrockCol = rockTex
      .mul(vec3(0.36, 0.41, 0.48))
      .mul(mix(float(0.68), float(1.22), nGrain));

    const l2Mask = smoothstep(float(-0.18), float(-0.04), yEff).oneMinus();
    const l3Mask = smoothstep(float(-0.48), float(-0.34), yEff).oneMinus();
    const l4Mask = smoothstep(float(-0.84), float(-0.68), yEff).oneMinus();
    const l5Mask = smoothstep(float(-1.24), float(-1.06), yEff).oneMinus();

    const seam12 = exp(pow(yEff.add(0.11), float(2)).mul(-180.0));
    const seam23 = exp(pow(yEff.add(0.41), float(2)).mul(-160.0));
    const seam34 = exp(pow(yEff.add(0.76), float(2)).mul(-140.0));
    const seam45 = exp(pow(yEff.add(1.15), float(2)).mul(-120.0));
    const horizonSeamAO = float(1.0).sub(
      clamp(seam12.add(seam23).add(seam34).add(seam45).mul(0.28), float(0), float(0.32)),
    );

    let strataCol = mix(humusCol, topsoilCol, l2Mask);
    strataCol = mix(strataCol, ochreClayCol, l3Mask);
    strataCol = mix(strataCol, glacialTillCol, l4Mask);
    strataCol = mix(strataCol, bedrockCol, l5Mask);
    strataCol = strataCol.mul(horizonSeamAO);

    const topFrost = smoothstep(float(WATER_Y + 0.08), float(WATER_Y + 0.22), wp.y).mul(
      smoothstep(float(0.18), float(0.72), nw.y),
    );
    cutawaySkirtMat.colorNode = mix(strataCol, uSnowTint.mul(0.86), topFrost.mul(0.72));

    const soilLum = clamp(dot(soilTex, vec3(0.35, 0.35, 0.3)).mul(2.4), float(0), float(1));
    cutawaySkirtMat.normalNode = proceduralBumpNormal(
      soilLum.mul(0.46).add(nGrain.mul(0.3)).add(nPebble.mul(0.14)).add(sedBand.mul(0.1)),
      mix(float(0.019), float(0.026), l5Mask),
    );
    cutawaySkirtMat.roughnessNode = mix(float(0.94), float(0.72), l5Mask);
  }
  const cutawaySkirtMesh = new THREE.Mesh(cutawaySkirtGeo, cutawaySkirtMat);
  cutawaySkirtMesh.castShadow = false;
  cutawaySkirtMesh.receiveShadow = true;
  scene.add(cutawaySkirtMesh);

  const cutawayCobbleMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: graniteWebP.map,
      normalMap: graniteWebP.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: '#a8a096',
      roughness: 0.66,
      metalness: 0.04,
    }),
  );
  const exposedRootMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: barkPBR.map,
      color: '#7a5f44',
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const cutawayGeoDetails = buildCutawayGeologicalDetails(
    cutawayCobbleMat,
    exposedRootMat,
    disposables,
  );
  scene.add(cutawayGeoDetails);

  return { exposedRootMat };
}
