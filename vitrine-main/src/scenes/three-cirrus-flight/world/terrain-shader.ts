import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  cameraPosition,
  clamp,
  color,
  Discard,
  dot,
  float,
  Fn,
  If,
  length,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  sqrt,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AerialPerspectiveApplyFn, CloudShadowSampleFn } from '../types';
import {
  createTerrainPositionNode,
  type TerrainDemSamplers,
  type TerrainShaderUniforms,
} from './terrain-dem-sampler';
import { fbm3TSL, vnoise2TSL } from './terrain-geometry';
import { BASE_COLOR_SIZE, DETAIL_COLOR_SIZE } from './world-constants';

export type { TerrainDemSamplers, TerrainShaderUniforms };

export function createTerrainMaterial(params: {
  uniforms: TerrainShaderUniforms;
  samplers: TerrainDemSamplers;
  baseColorTex: THREE.CanvasTexture;
  detailColorTex: THREE.CanvasTexture;
  applyAerialPerspective: AerialPerspectiveApplyFn;
  sampleCloudShadow: CloudShadowSampleFn;
}): THREE.MeshBasicNodeMaterial {
  const {
    uniforms: {
      uElapsed,
      uCamXZ,
      uSunDir,
      uSunColor,
      uSkyColor,
      uRainWetness,
      uLightningFlash,
      uBaseBounds,
      uDetailBounds,
    },
    samplers: { computeDetailWeightTSL, sampleTerrainDemTSL },
    baseColorTex,
    detailColorTex,
    applyAerialPerspective,
    sampleCloudShadow,
  } = params;

  const terrainMat = new THREE.MeshBasicNodeMaterial({
    side: THREE.FrontSide,
  });

  terrainMat.positionNode = createTerrainPositionNode(uCamXZ, sampleTerrainDemTSL);

  const terrainColorNode = Fn(() => {
    const wp = positionWorld;
    const xz = vec2(wp.x, wp.z);
    const camVec = cameraPosition.sub(wp);
    const camDist = length(camVec).toVar();
    const viewDir = camVec.div(max(camDist, float(0.001))).toVar();

    const dem = sampleTerrainDemTSL(xz).toVar();
    const hC = dem.x.toVar();
    const nx = dem.y;
    const nz = dem.z;
    const ny = sqrt(max(float(1.0).sub(nx.mul(nx)).sub(nz.mul(nz)), float(0.02)));
    const macroN = normalize(vec3(nx, ny, nz)).toVar();
    const slopeUp = clamp(macroN.y, float(0.0), float(1.0)).toVar();

    const uvBase = clamp(xz.sub(uBaseBounds.xy).mul(uBaseBounds.z), vec2(0.0005), vec2(0.9995));
    const uvDetail = clamp(
      xz.sub(uDetailBounds.xy).mul(uDetailBounds.z),
      vec2(0.0008),
      vec2(0.9992),
    );
    const wDetail = computeDetailWeightTSL(xz).toVar();

    const dStep = float(1.0 / DETAIL_COLOR_SIZE);
    const dOA = dStep.mul(0.85);
    const dOB = dStep.mul(0.35);
    const dCenter = texture(detailColorTex, uvDetail).rgb.toVar();
    const dTapN = texture(
      detailColorTex,
      clamp(uvDetail.add(vec2(dOB, dOA.negate())), vec2(0.0005), vec2(0.9995)),
    ).rgb;
    const dTapS = texture(
      detailColorTex,
      clamp(uvDetail.add(vec2(dOB.negate(), dOA)), vec2(0.0005), vec2(0.9995)),
    ).rgb;
    const dTapE = texture(
      detailColorTex,
      clamp(uvDetail.add(vec2(dOA, dOB)), vec2(0.0005), vec2(0.9995)),
    ).rgb;
    const dTapW = texture(
      detailColorTex,
      clamp(uvDetail.add(vec2(dOA.negate(), dOB.negate())), vec2(0.0005), vec2(0.9995)),
    ).rgb;
    const dAvg4 = dTapN.add(dTapS).add(dTapE).add(dTapW).mul(0.25);

    const bStep = float(1.0 / BASE_COLOR_SIZE);
    const bOA = bStep.mul(0.85);
    const bOB = bStep.mul(0.35);
    const bCenter = texture(baseColorTex, uvBase).rgb.toVar();
    const bTapN = texture(
      baseColorTex,
      clamp(uvBase.add(vec2(bOB, bOA.negate())), vec2(0.0004), vec2(0.9996)),
    ).rgb;
    const bTapS = texture(
      baseColorTex,
      clamp(uvBase.add(vec2(bOB.negate(), bOA)), vec2(0.0004), vec2(0.9996)),
    ).rgb;
    const bTapE = texture(
      baseColorTex,
      clamp(uvBase.add(vec2(bOA, bOB)), vec2(0.0004), vec2(0.9996)),
    ).rgb;
    const bTapW = texture(
      baseColorTex,
      clamp(uvBase.add(vec2(bOA.negate(), bOB.negate())), vec2(0.0004), vec2(0.9996)),
    ).rgb;
    const bAvg4 = bTapN.add(bTapS).add(bTapE).add(bTapW).mul(0.25);

    const detailSharpFade = smoothstep(float(11_000.0), float(46_000.0), camDist).oneMinus();
    const baseSharpFade = smoothstep(float(18_000.0), float(84_000.0), camDist).oneMinus();
    const dHighPass = clamp(dCenter.sub(dAvg4), vec3(-0.15), vec3(0.17));
    const bHighPass = clamp(bCenter.sub(bAvg4), vec3(-0.12), vec3(0.14));
    const detailSharp = clamp(
      dCenter.add(dHighPass.mul(detailSharpFade.mul(0.54))),
      vec3(0.0),
      vec3(1.0),
    );
    const baseSharp = clamp(
      bCenter.add(bHighPass.mul(baseSharpFade.mul(0.42))),
      vec3(0.0),
      vec3(1.0),
    );

    const sharpBlended = mix(baseSharp, detailSharp, wDetail);
    const rawSat = clamp(
      sharpBlended.sub(vec3(0.008, 0.011, 0.018)).mul(1.052),
      vec3(0.0),
      vec3(1.0),
    ).toVar();

    const lumaWeights = vec3(0.2126, 0.7152, 0.0722);
    const dGradX = dot(dTapE.sub(dTapW), lumaWeights);
    const dGradZ = dot(dTapS.sub(dTapN), lumaWeights);
    const bGradX = dot(bTapE.sub(bTapW), lumaWeights);
    const bGradZ = dot(bTapS.sub(bTapN), lumaWeights);
    const satGradX = clamp(mix(bGradX.mul(0.55), dGradX, wDetail), float(-0.26), float(0.26));
    const satGradZ = clamp(mix(bGradZ.mul(0.55), dGradZ, wDetail), float(-0.26), float(0.26));

    const coastalBed = mix(
      color('#071a29'),
      color('#1d272c'),
      smoothstep(float(-2.0), float(0.5), hC),
    );
    const satAlbedo = mix(coastalBed, rawSat, smoothstep(float(-0.6), float(0.8), hC)).toVar();

    const nearGeoFade = smoothstep(float(10_500.0), float(36_000.0), camDist).oneMinus().toVar();
    const midGeoFade = smoothstep(float(13_500.0), float(66_000.0), camDist).oneMinus().toVar();

    const detailNoiseA = fbm3TSL(xz.mul(0.0045).add(vec2(3.7, -5.1))).toVar();
    const detailNoiseB = vnoise2TSL(xz.mul(0.022).add(vec2(-8.2, 6.4))).toVar();
    const detailNoiseC = vnoise2TSL(xz.mul(0.068).add(vec2(11.3, -9.7))).toVar();

    const ridgeMacro = float(1.0)
      .sub(
        abs(
          vnoise2TSL(xz.mul(0.0092).add(vec2(4.1, -2.7)))
            .mul(2.0)
            .sub(1.0),
        ),
      )
      .toVar();
    const ridgeMed = float(1.0)
      .sub(
        abs(
          vnoise2TSL(xz.mul(0.026).add(vec2(-7.3, 5.9)))
            .mul(2.0)
            .sub(1.0),
        ),
      )
      .toVar();
    const ridgeFine = float(1.0)
      .sub(
        abs(
          vnoise2TSL(xz.mul(0.064).add(vec2(9.4, -6.2)))
            .mul(2.0)
            .sub(1.0),
        ),
      )
      .toVar();

    const strataWave = sin(hC.mul(0.115).add(ridgeMacro.mul(3.4)).add(detailNoiseA.mul(2.6)))
      .mul(0.5)
      .add(0.5);
    const rockStrata = smoothstep(float(0.24), float(0.76), strataWave).toVar();

    const satLuma = dot(satAlbedo, lumaWeights).toVar();
    const satMax = max(satAlbedo.x, max(satAlbedo.y, satAlbedo.z));
    const satMin = min(satAlbedo.x, min(satAlbedo.y, satAlbedo.z));
    const satChroma = satMax
      .sub(satMin)
      .div(max(satMax, float(0.005)))
      .toVar();

    const rawSnowMask = smoothstep(float(0.24), float(0.52), satLuma)
      .mul(smoothstep(float(0.14), float(0.36), satChroma).oneMinus())
      .mul(smoothstep(float(820.0), float(1_520.0), hC));
    const steepCliff = smoothstep(float(0.42), float(0.68), slopeUp).oneMinus();
    const exposedCliffRibs = steepCliff
      .mul(smoothstep(float(0.42), float(0.76), ridgeMed))
      .mul(midGeoFade);
    const snowMask = rawSnowMask.mul(float(1.0).sub(exposedCliffRibs.mul(0.62))).toVar();

    const flatWater = smoothstep(float(0.955), float(0.992), slopeUp);
    const coolRatio = satAlbedo.z.add(satAlbedo.y.mul(0.42)).sub(satAlbedo.x.mul(1.14));
    const isAlpineLake = smoothstep(float(5.0), float(28.0), hC)
      .mul(smoothstep(float(-0.005), float(0.035), coolRatio))
      .mul(smoothstep(float(0.09), float(0.22), satLuma).oneMinus());
    const inlandWaterMask = flatWater.mul(isAlpineLake).mul(float(1.0).sub(snowMask)).toVar();

    const rockMask = smoothstep(float(0.6), float(0.86), slopeUp)
      .oneMinus()
      .mul(float(1.0).sub(snowMask))
      .mul(float(1.0).sub(inlandWaterMask))
      .toVar();

    const greenExcess = satAlbedo.y.sub(max(satAlbedo.x, satAlbedo.z).mul(0.88));
    const forestMask = smoothstep(float(0.006), float(0.042), greenExcess)
      .mul(smoothstep(float(0.03), float(0.24), satLuma).oneMinus().mul(0.65).add(0.35))
      .mul(float(1.0).sub(snowMask))
      .mul(float(1.0).sub(inlandWaterMask))
      .mul(float(1.0).sub(rockMask.mul(0.7)))
      .toVar();

    const canopyA = vnoise2TSL(xz.mul(0.048).add(vec2(2.3, 8.1)));
    const canopyB = vnoise2TSL(xz.mul(0.108).add(vec2(-6.4, 3.7)));
    const canopyRelief = canopyA.mul(0.6).add(canopyB.mul(0.4).mul(nearGeoFade));

    const rockRelief = ridgeMacro
      .mul(ridgeMacro)
      .mul(0.38)
      .add(ridgeMed.mul(ridgeMed).mul(0.32))
      .add(rockStrata.mul(0.18))
      .add(ridgeFine.mul(0.12).mul(nearGeoFade));

    const glacierCrevasse = pow(
      ridgeMed.mul(0.62).add(ridgeFine.mul(0.38).mul(nearGeoFade)),
      float(2.2),
    ).toVar();

    const baseSoilRelief = detailNoiseA
      .mul(0.42)
      .add(detailNoiseB.mul(0.34))
      .add(detailNoiseC.mul(0.24).mul(nearGeoFade));

    const biomeRelief = mix(mix(baseSoilRelief, canopyRelief, forestMask), rockRelief, rockMask);
    const reliefHeight = mix(biomeRelief, glacierCrevasse, snowMask.mul(0.75)).add(
      satLuma.mul(0.62),
    );

    const bumpStrength = mix(
      mix(float(0.11), float(0.18), forestMask),
      float(0.34),
      max(rockMask, snowMask.mul(0.48)),
    )
      .mul(float(1.0).sub(inlandWaterMask))
      .mul(midGeoFade);
    const viewBumpN = proceduralBumpNormal(reliefHeight, bumpStrength);
    const microShade = clamp(viewBumpN.y.mul(0.36).add(0.84), float(0.66), float(1.16));

    const lakeRippleA = vnoise2TSL(
      xz.mul(0.035).add(vec2(uElapsed.mul(0.22), uElapsed.mul(-0.14))),
    );
    const lakeRippleB = vnoise2TSL(
      xz.mul(0.075).add(vec2(uElapsed.mul(-0.28), uElapsed.mul(0.24))),
    );

    const geoPerturbX = ridgeMed
      .sub(0.5)
      .mul(0.34)
      .add(rockStrata.sub(0.5).mul(0.24).mul(rockMask))
      .add(canopyRelief.sub(0.5).mul(0.28).mul(forestMask))
      .add(detailNoiseB.sub(0.5).mul(0.18))
      .sub(satGradX.mul(1.35));
    const geoPerturbZ = ridgeMacro
      .sub(0.5)
      .mul(0.3)
      .add(ridgeFine.sub(0.5).mul(0.2).mul(nearGeoFade))
      .add(canopyA.sub(0.5).mul(0.26).mul(forestMask))
      .add(detailNoiseA.sub(0.5).mul(0.18))
      .sub(satGradZ.mul(1.35));

    const landPerturbScale = mix(mix(float(0.28), float(0.38), forestMask), float(0.64), rockMask);
    const landPerturb = vec3(geoPerturbX, float(0.0), geoPerturbZ)
      .mul(mix(landPerturbScale, float(0.36), snowMask))
      .mul(midGeoFade);
    const lakePerturb = vec3(
      lakeRippleA.sub(0.5).mul(0.055),
      float(0.0),
      lakeRippleB.sub(0.5).mul(0.055),
    ).mul(nearGeoFade);

    const nWorld = normalize(macroN.add(mix(landPerturb, lakePerturb, inlandWaterMask))).toVar();

    const shoreWetMask = smoothstep(float(0.0), float(4.5), hC.add(detailNoiseA.sub(0.5).mul(2.2)))
      .oneMinus()
      .mul(smoothstep(float(-0.7), float(0.15), hC));
    const wetness = max(uRainWetness, shoreWetMask.mul(0.74))
      .mul(float(1.0).sub(snowMask.mul(0.92)))
      .mul(float(1.0).sub(inlandWaterMask));

    const graniteCliffTint = mix(color('#35393f'), color('#575856'), rockStrata);
    const glacierIceTint = mix(satAlbedo, color('#b9d2ea'), float(0.24));
    const sculptedSatAlbedo = mix(
      mix(satAlbedo, graniteCliffTint, rawSnowMask.mul(exposedCliffRibs).mul(0.58)),
      glacierIceTint,
      snowMask.mul(float(1.0).sub(glacierCrevasse)).mul(midGeoFade).mul(0.42),
    );

    const albedo = sculptedSatAlbedo
      .mul(mix(float(1.0), float(0.68), wetness))
      .mul(mix(float(1.0), float(0.9), microShade.sub(1.0).negate()))
      .toVar();

    const rockStrataMod = mix(
      float(0.84),
      float(1.15),
      rockStrata.mul(0.55).add(ridgeMed.mul(0.45)),
    );
    const forestCrownMod = mix(float(0.88), float(1.12), canopyRelief);
    const generalMicroMod = mix(
      float(0.9),
      float(1.1),
      detailNoiseB.mul(0.45).add(detailNoiseA.mul(0.35)).add(detailNoiseC.mul(0.2)),
    );
    const microAlbedoMod = mix(
      mix(generalMicroMod, forestCrownMod, forestMask),
      rockStrataMod,
      rockMask,
    );
    albedo.mulAssign(
      mix(
        float(1.0),
        microAlbedoMod,
        midGeoFade
          .mul(0.72)
          .mul(float(1.0).sub(inlandWaterMask))
          .mul(float(1.0).sub(snowMask.mul(0.65))),
      ),
    );

    const baseRough = mix(mix(float(0.95), float(0.92), forestMask), float(0.86), rockMask);
    const roughSnow = mix(baseRough, float(0.93), snowMask);
    const roughWet = clamp(
      mix(roughSnow, float(0.22), wetness.mul(0.82)),
      float(0.08),
      float(0.96),
    );
    const finalRough = mix(roughWet, float(0.07), inlandWaterMask).toVar();

    const cloudTransmittance = clamp(sampleCloudShadow(xz), float(0.24), float(1.0)).toVar();
    const rawNdotL = dot(nWorld, uSunDir);
    const ndotl = max(rawNdotL, float(0.0)).toVar();
    const snowWrap = max(rawNdotL.mul(0.84).add(0.16), float(0.0));
    const landWrap = max(rawNdotL.mul(0.9).add(0.1), float(0.0));
    const effectiveNdotL = mix(mix(ndotl, landWrap, float(0.28)), snowWrap, snowMask.mul(0.34));

    const halfV = normalize(uSunDir.add(viewDir));
    const ndh = max(dot(nWorld, halfV), float(0.0));
    const ndv = clamp(dot(nWorld, viewDir), float(0.02), float(1.0));

    const cavityAO = mix(
      mix(float(0.78), float(1.0), smoothstep(float(0.0), float(1_200.0), hC)).mul(
        mix(float(0.82), float(1.0), slopeUp),
      ),
      float(0.95),
      snowMask.mul(0.72),
    );

    const directDiffuse = albedo
      .mul(uSunColor)
      .mul(effectiveNdotL)
      .mul(cloudTransmittance)
      .mul(1.44);

    const groundBounce = mix(color('#2d332c'), color('#7ba0c8'), snowMask);
    const skyUpTint = mix(uSkyColor.mul(0.78), uSkyColor.mul(1.14).add(color('#2c425e')), snowMask);
    const skyHemisphere = mix(groundBounce, skyUpTint, nWorld.y.mul(0.5).add(0.5));
    const ambientLight = albedo
      .mul(skyHemisphere)
      .mul(cavityAO)
      .mul(mix(float(0.86), float(1.1), snowMask));

    const fresnelPow5 = pow(float(1.0).sub(ndv), float(5.0));
    const waterFresnel = mix(float(0.02), float(0.62), fresnelPow5);
    const dryLandFresnel = clamp(
      mix(float(0.008), float(0.048), fresnelPow5),
      float(0.008),
      float(0.05),
    );
    const wetOrWater = clamp(max(wetness, inlandWaterMask), float(0.0), float(1.0));
    const activeFresnel = mix(dryLandFresnel, waterFresnel, wetOrWater);
    const specPow = mix(float(14.0), float(180.0), float(1.0).sub(finalRough));
    const nonSnowMask = float(1.0).sub(snowMask);
    const snowSparkle = snowMask
      .mul(smoothstep(float(0.84), float(0.98), detailNoiseB))
      .mul(pow(ndh, float(240.0)))
      .mul(0.14);
    const surfaceSpec = pow(ndh, specPow)
      .mul(activeFresnel)
      .mul(mix(float(0.012), float(2.1), wetOrWater))
      .mul(nonSnowMask)
      .add(snowSparkle)
      .mul(uSunColor)
      .mul(cloudTransmittance);

    const reflDir = reflect(viewDir.negate(), nWorld);
    const lakeSkyRefl = mix(
      uSkyColor.mul(0.85),
      uSunColor.mul(0.65),
      pow(max(dot(reflDir, uSunDir), float(0.0)), float(5.0)).mul(0.55),
    );
    const lakeSheen = lakeSkyRefl.mul(waterFresnel).mul(inlandWaterMask).mul(1.25);

    const lightning = albedo
      .mul(color('#b8d4ff'))
      .mul(uLightningFlash)
      .mul(float(0.32).add(slopeUp.mul(0.68)));

    const litColor = directDiffuse
      .add(ambientLight)
      .add(surfaceSpec)
      .add(lakeSheen)
      .add(lightning)
      .mul(mix(float(1.0), microShade, float(0.78)));

    // Keep discard after derivative-based texture/bump ops so WGSL control flow remains uniform.
    // Overlap deeply beneath y = 0 (-3.5 m) with ocean-shader (+4.5 m) to eliminate 1px coastal pinholes.
    If(hC.lessThan(float(-3.5)), () => {
      Discard();
    });

    return applyAerialPerspective(litColor, wp);
  })();

  terrainMat.colorNode = terrainColorNode;
  return terrainMat;
}
