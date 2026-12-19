import {
  cameraPosition,
  clamp,
  color,
  Discard,
  dot,
  exp,
  float,
  Fn,
  If,
  length,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AerialPerspectiveApplyFn, CloudShadowSampleFn } from '../types';
import { fbm3TSL, vnoise2TSL } from './terrain-geometry';
import type { TerrainDemSamplers, TerrainShaderUniforms } from './terrain-shader';

const sampleOceanSwellTSL = Fn(
  ([xz, t, wind, chopFade]: [
    THREE.Node<'vec2'>,
    THREE.Node<'float'>,
    THREE.Node<'float'>,
    THREE.Node<'float'>,
  ]) => {
    const warpX = vnoise2TSL(xz.mul(0.0018).add(vec2(t.mul(0.03), t.mul(-0.02))))
      .sub(0.5)
      .mul(22.0);
    const warpZ = vnoise2TSL(xz.mul(0.0018).add(vec2(t.mul(-0.02), t.mul(0.04))))
      .sub(0.5)
      .mul(22.0);
    const p = xz.add(vec2(warpX, warpZ));

    // Long oceanic swell + cross-swell (visible even from high cruise altitude)
    const s0 = vnoise2TSL(p.mul(0.0021).add(vec2(t.mul(0.05), t.mul(-0.04))));
    const s1 = vnoise2TSL(p.mul(0.0064).add(vec2(t.mul(0.14), t.mul(-0.09))));
    const s2 = vnoise2TSL(
      vec2(p.x.mul(0.0115).sub(p.y.mul(0.0076)), p.x.mul(0.0076).add(p.y.mul(0.0115))).add(
        vec2(t.mul(-0.11), t.mul(0.16)),
      ),
    );
    // Finer wind chop (fades smoothly with altitude so far ocean stays clean)
    const c1 = vnoise2TSL(
      vec2(p.x.mul(0.029).add(p.y.mul(0.018)), p.y.mul(0.029).sub(p.x.mul(0.018))).add(
        vec2(t.mul(0.32), t.mul(0.24)),
      ),
    );
    const c2 = vnoise2TSL(
      vec2(p.x.mul(-0.064).add(p.y.mul(0.046)), p.x.mul(0.046).add(p.y.mul(0.064))).add(
        vec2(t.mul(-0.52), t.mul(0.41)),
      ),
    );

    const macroSwell = s0.mul(0.42).add(s1.mul(0.34)).add(s2.mul(0.24));
    const microChop = c1.mul(0.6).add(c2.mul(0.4)).mul(chopFade);
    return macroSwell.add(microChop.mul(0.48)).mul(wind);
  },
);

export function createOceanMaterial(params: {
  uniforms: TerrainShaderUniforms;
  samplers: TerrainDemSamplers;
  applyAerialPerspective: AerialPerspectiveApplyFn;
  sampleCloudShadow: CloudShadowSampleFn;
}): THREE.MeshBasicNodeMaterial {
  const {
    uniforms: { uElapsed, uSunDir, uSunColor, uSkyColor, uWindStrength, uLightningFlash },
    samplers: { sampleTerrainDemTSL },
    applyAerialPerspective,
    sampleCloudShadow,
  } = params;

  const oceanMat = new THREE.MeshBasicNodeMaterial({
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
  });

  const oceanColorNode = Fn(() => {
    const wp = positionWorld;
    const xz = vec2(wp.x, wp.z);
    const camVec = cameraPosition.sub(wp);
    const camDist = length(camVec).toVar();
    const viewDir = camVec.div(max(camDist, float(0.001))).toVar();

    const terrainDem = sampleTerrainDemTSL(xz);
    const depth = max(terrainDem.x.negate(), float(0.0)).toVar();
    const coastSlope = length(vec2(terrainDem.y, terrainDem.z));
    const coastSteepness = smoothstep(float(0.05), float(0.28), coastSlope).toVar();

    const t = uElapsed;
    const wind = clamp(uWindStrength, float(0.35), float(2.0)).toVar();
    const chopFade = smoothstep(float(2_500.0), float(22_000.0), camDist).oneMinus().toVar();
    const swellFade = smoothstep(float(45_000.0), float(210_000.0), camDist).oneMinus();

    // Scale finite-difference step with distance while compensating amplitude so cruise-altitude
    // oceans retain visible swell normal variation instead of flattening into solid paint.
    const waveEps = clamp(camDist.mul(0.0022), float(3.0), float(26.0)).toVar();
    const w0 = sampleOceanSwellTSL(xz, t, wind, chopFade);
    const wx = sampleOceanSwellTSL(xz.add(vec2(waveEps, 0.0)), t, wind, chopFade);
    const wz = sampleOceanSwellTSL(xz.add(vec2(0.0, waveEps)), t, wind, chopFade);

    // Anisotropic macro wind streaks / Langmuir slicks visible from 3,000–15,000 ft.
    const windCoord = vec2(
      xz.x.mul(0.00055).add(xz.y.mul(0.00022)),
      xz.y.mul(0.0019).sub(xz.x.mul(0.00075)),
    );
    const windSlick = fbm3TSL(windCoord.add(vec2(t.mul(0.006), t.mul(-0.003)))).toVar();
    const slickSmoothness = smoothstep(float(0.36), float(0.76), windSlick);
    const gustPatch = fbm3TSL(xz.mul(0.00038).add(vec2(17.2, -9.4)));

    const distNormalComp = mix(
      float(1.4),
      float(2.9),
      smoothstep(float(1_500.0), float(18_000.0), camDist),
    );
    const slopeScale = distNormalComp
      .mul(mix(float(1.08), float(0.66), slickSmoothness))
      .mul(swellFade);
    const gx = wx.sub(w0).div(waveEps).mul(slopeScale);
    const gz = wz.sub(w0).div(waveEps).mul(slopeScale);
    const nWater = normalize(vec3(gx.negate(), float(1.0), gz.negate())).toVar();

    const cloudTransmittance = clamp(sampleCloudShadow(xz), float(0.24), float(1.0)).toVar();
    const sunElevFactor = clamp(uSunDir.y.mul(2.1).add(0.22), float(0.18), float(1.14));

    // Break up coastal depth with low-frequency noise so shallow water never forms a uniform halo.
    const coastBreakup = fbm3TSL(xz.mul(0.0016).add(vec2(-4.3, 9.1)));
    const effectiveDepth = depth.add(coastSteepness.mul(14.0)).add(coastBreakup.sub(0.38).mul(6.5));

    // Temperate/cold-water optical absorption: steep rocky cliffs plunge straight into deep navy,
    // while gentle bays show only a muted, desaturated dark olive-slate shallows transition.
    const sigma = vec3(0.44, 0.24, 0.16);
    const transmittance = exp(sigma.negate().mul(max(effectiveDepth, float(0.0))));

    const wetShoreSlate = mix(color('#152026'), color('#232e33'), coastBreakup)
      .mul(uSunColor.mul(cloudTransmittance).mul(0.58).add(uSkyColor.mul(0.42)))
      .mul(sunElevFactor);
    const mutedShallows = mix(color('#081f2d'), color('#0e2c38'), coastBreakup.mul(0.6))
      .mul(sunElevFactor)
      .mul(mix(float(0.58), float(1.0), cloudTransmittance));
    const deepCurrentA = color('#041526');
    const deepCurrentB = color('#061d31');
    const deepAbyss = mix(deepCurrentA, deepCurrentB, gustPatch)
      .mul(mix(float(0.68), float(1.0), sunElevFactor))
      .mul(mix(float(0.62), float(1.0), cloudTransmittance));

    const shallowAllow = float(1.0).sub(coastSteepness.mul(0.84));
    const shallowBlend = smoothstep(float(0.8), float(16.0), max(effectiveDepth, float(0.0)))
      .oneMinus()
      .mul(shallowAllow);
    const volumeInscatter = mix(deepAbyss, mutedShallows, shallowBlend.mul(0.68));
    const waterBody = wetShoreSlate
      .mul(transmittance.mul(shallowAllow.mul(0.55).add(0.12)))
      .add(volumeInscatter.mul(vec3(1.0).sub(transmittance.mul(shallowAllow.mul(0.55).add(0.12)))));

    const ndv = clamp(dot(nWater, viewDir), float(0.02), float(1.0));
    const fresnelBase = mix(float(0.025), float(0.92), pow(float(1.0).sub(ndv), float(5.0)));
    const fresnel = fresnelBase.mul(mix(float(0.88), float(1.16), slickSmoothness));

    const reflDir = reflect(viewDir.negate(), nWater);
    const reflUp = clamp(reflDir.y, float(0.0), float(1.0));
    const reflSunDot = max(dot(reflDir, uSunDir), float(0.0));
    const horizonRefl = mix(
      uSkyColor.mul(1.04),
      uSunColor.mul(0.88),
      pow(reflSunDot, float(3.4)).mul(0.62),
    );
    const zenithRefl = uSkyColor.mul(0.36);
    const reflectedSky = mix(horizonRefl, zenithRefl, pow(reflUp, float(0.55))).mul(
      mix(float(0.52), float(1.0), cloudTransmittance),
    );

    const surface = mix(waterBody, reflectedSky, clamp(fresnel, float(0.0), float(0.95))).toVar();

    // Subtle wind-patch sheen contrast + two-lobe maritime sun glint
    surface.mulAssign(mix(float(0.95), float(1.05), windSlick.mul(0.65).add(w0.mul(0.35))));

    const halfV = normalize(uSunDir.add(viewDir));
    const ndh = max(dot(nWater, halfV), float(0.0));
    const broadPow = mix(float(18.0), float(54.0), slickSmoothness);
    const sunGlint = pow(ndh, broadPow)
      .mul(mix(float(0.24), float(0.42), slickSmoothness))
      .add(pow(ndh, float(280.0)).mul(2.8))
      .mul(uSunColor)
      .mul(cloudTransmittance)
      .mul(smoothstep(float(0.0), float(0.08), uSunDir.y));
    surface.addAssign(sunGlint);

    // Restrained, patchy low-altitude surf only on gentle shallow beaches (never a closed contour ring).
    const lowAltSurfFade = smoothstep(float(900.0), float(4_200.0), camDist).oneMinus();
    const foamBand = smoothstep(float(1.1), float(3.2), depth)
      .oneMinus()
      .mul(smoothstep(float(0.15), float(0.85), depth))
      .mul(float(1.0).sub(coastSteepness));
    const foamPatch = fbm3TSL(xz.mul(0.014).add(vec2(t.mul(0.03), t.mul(-0.02))));
    const foamDetail = vnoise2TSL(xz.mul(0.055).add(vec2(t.mul(0.12), t.mul(-0.09))));
    const surfWave = sin(depth.mul(2.1).sub(t.mul(1.4)).add(foamDetail.mul(5.0)))
      .mul(0.5)
      .add(0.5);
    const shoreFoam = smoothstep(
      float(0.58),
      float(0.9),
      foamPatch.mul(0.65).add(surfWave.mul(0.35)),
    )
      .mul(foamBand)
      .mul(lowAltSurfFade)
      .mul(0.32);

    const stormMask = smoothstep(float(1.15), float(1.85), wind);
    const capNoise = vnoise2TSL(xz.mul(0.078).add(vec2(t.mul(0.28), t.mul(0.17))));
    const whitecaps = smoothstep(float(0.74), float(0.92), capNoise.add(w0.mul(0.16)))
      .mul(stormMask)
      .mul(0.36)
      .mul(chopFade);

    const foamColor = mix(
      color('#c7d6e0'),
      uSunColor.mul(0.35).add(color('#9eb2c2')),
      float(0.38),
    ).mul(mix(float(0.58), float(1.0), cloudTransmittance));
    surface.assign(
      mix(surface, foamColor, clamp(shoreFoam.add(whitecaps), float(0.0), float(0.65))),
    );

    surface.addAssign(color('#b6d6ff').mul(uLightningFlash).mul(fresnel.mul(0.86).add(0.14)));

    // Wide overlap with terrainColorNode (-3.5 m) prevents oblique-ray 1px shoreline sky pinholes
    // where interpolated clipmap triangles cross y = 0 offset from per-pixel DEM samples.
    If(terrainDem.x.greaterThan(float(4.5)), () => {
      Discard();
    });

    return applyAerialPerspective(surface, wp);
  })();

  oceanMat.colorNode = oceanColorNode;
  return oceanMat;
}
