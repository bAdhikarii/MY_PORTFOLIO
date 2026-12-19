import {
  clamp,
  float,
  Fn,
  If,
  length,
  max,
  mix,
  pow,
  smoothstep,
  texture3DLevel,
  textureLevel,
  vec2,
  vec3,
} from 'three/tsl';
import type * as THREE from 'three/webgpu';
import {
  EARTH_CURVATURE_FACTOR,
  INV_WEATHER_WORLD_SPAN,
  WEATHER_WORLD_SPAN,
  type AtmosphereUniforms,
} from './atmosphere-uniforms';

export const evalHG = Fn(([cosT, g]: [THREE.Node<'float'>, THREE.Node<'float'>]) => {
  const g2 = g.mul(g);
  const denom = max(float(0.045), float(1.0).add(g2).sub(g.mul(2.0).mul(cosT)));
  return float(1.0)
    .sub(g2)
    .div(pow(denom, float(1.5)).mul(float(4.0 * Math.PI)));
});

export interface CloudDensitySamplers {
  readonly sampleMacroCloud: (p: THREE.Node<'vec3'>) => THREE.Node<'vec2'>;
  readonly sampleCloudDensity: (
    p: THREE.Node<'vec3'>,
    includeDetail: THREE.Node<'float'>,
  ) => THREE.Node<'vec2'>;
  readonly sampleSunOpticalDepth: (
    p: THREE.Node<'vec3'>,
    includeFarTap: THREE.Node<'float'>,
  ) => THREE.Node<'float'>;
}

export function createCloudDensitySamplers(u: AtmosphereUniforms): CloudDensitySamplers {
  const sampleMacroCloud = Fn(([p]: [THREE.Node<'vec3'>]) => {
    const dx = p.x.sub(u.uCameraPos.x);
    const dz = p.z.sub(u.uCameraPos.z);
    const horizDistSq = dx.mul(dx).add(dz.mul(dz));
    const curvedY = p.y.add(horizDistSq.mul(float(EARTH_CURVATURE_FACTOR))).toConst();

    const slabThickness = max(float(450.0), u.uCloudTop.sub(u.uCloudBase));
    const hRaw = curvedY.sub(u.uCloudBase).div(slabThickness);
    const hNorm = clamp(hRaw, float(0.0), float(1.0)).toConst();

    const weatherUV = p.xz.mul(float(INV_WEATHER_WORLD_SPAN)).add(u.uWindOffset);
    const weather = textureLevel(u.weatherTexture, weatherUV, float(0.0));

    const heroDist = length(p.xz.sub(u.uHeroClearPos)).toConst();
    const heroWindow = smoothstep(float(1100.0), float(3400.0), heroDist);
    const clearFactor = mix(float(1.0), heroWindow, u.uHeroClearance);

    const baseLocalTop = mix(
      weather.b,
      float(1.0),
      weather.g.mul(u.uStormDarkening.mul(0.55).add(0.22)),
    );
    const localTop = mix(baseLocalTop, float(1.0), u.uImcCoreStrength);
    const h = clamp(hRaw.div(max(localTop, float(0.22))), float(0.0), float(1.0)).toConst();

    const baseGrad = smoothstep(float(0.0), float(0.09), h);
    const topGrad = mix(
      smoothstep(float(0.62), float(1.0), h).oneMinus(),
      smoothstep(float(0.76), float(1.0), h).oneMinus(),
      u.uImcCoreStrength,
    );
    const anvilFlare = smoothstep(float(0.7), float(0.88), h)
      .mul(smoothstep(float(0.9), float(1.0), h).oneMinus())
      .mul(u.uStormDarkening.mul(weather.g))
      .mul(0.38);
    const altoShelf = smoothstep(float(0.54), float(0.6), hNorm)
      .mul(smoothstep(float(0.62), float(0.69), hNorm).oneMinus())
      .mul(smoothstep(float(0.56), float(0.84), weather.a))
      .mul(mix(float(0.16), float(0.32), u.uOvercastMix));
    const heightProfile = clamp(
      baseGrad.mul(topGrad).add(anvilFlare).add(altoShelf),
      float(0.0),
      float(1.0),
    );

    const synopticCov = clamp(
      weather.r.mul(clearFactor).add(weather.g.mul(u.uStormDarkening.mul(0.34).add(0.1))),
      float(0.0),
      float(1.0),
    );
    const baseCov = max(synopticCov, u.uImcCoreStrength.mul(0.96));
    const threshold = clamp(float(1.0).sub(u.uCloudCoverage), float(0.05), float(0.9));
    const cov = clamp(
      baseCov.sub(threshold).div(max(float(1.0).sub(threshold), float(0.1))),
      float(0.0),
      float(1.0),
    );

    return vec2(cov.mul(heightProfile), h);
  });

  const sampleCloudDensity = Fn(([p, includeDetail]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
    const macro = sampleMacroCloud(p).toConst();
    const envelope = macro.x;
    const h = macro.y;
    const outDens = float(0.0).toVar();

    If(envelope.greaterThan(0.003), () => {
      const shear = vec3(h.mul(360.0), float(0.0), h.mul(-240.0));
      const windShift = vec3(
        u.uWindOffset.x.mul(float(WEATHER_WORLD_SPAN * 0.48)),
        float(0.0),
        u.uWindOffset.y.mul(float(WEATHER_WORLD_SPAN * 0.48)),
      );
      const vfrStormScale = u.uStormDarkening.mul(0.65);
      const macroScale = mix(float(1.0 / 4900.0), float(1.0 / 2450.0), vfrStormScale);
      const macroUVW = p.add(shear).add(windShift).mul(macroScale);
      const shapeSample = texture3DLevel(u.noise3DTexture, macroUVW, float(0.0));

      const lowFreqFbm = shapeSample.g
        .mul(0.58)
        .add(shapeSample.b.mul(0.27))
        .add(shapeSample.a.mul(0.15));
      const rawBaseCloud = clamp(
        shapeSample.r.sub(float(1.0).sub(lowFreqFbm).mul(0.3)).div(0.7),
        float(0.0),
        float(1.0),
      );
      const plumpCore = smoothstep(float(0.18), float(0.62), envelope).mul(
        float(0.46).add(lowFreqFbm.mul(0.24)),
      );
      const baseCloud = max(rawBaseCloud, plumpCore);
      const shaped = smoothstep(float(0.026), float(0.76), baseCloud.mul(envelope)).toVar();

      If(
        includeDetail.greaterThan(0.5).and(shaped.greaterThan(0.002)).and(shaped.lessThan(0.76)),
        () => {
          const detMidUVW = p
            .add(shear.mul(1.2))
            .add(windShift.mul(1.12))
            .mul(float(1.0 / 980.0));
          const detMid = texture3DLevel(u.detail3DTexture, detMidUVW, float(0.0));
          const midFbm = detMid.r.mul(0.56).add(detMid.g.mul(0.29)).add(detMid.b.mul(0.15));
          const combinedWorley = midFbm.toVar();

          If(includeDetail.greaterThan(1.5), () => {
            const detFineUVW = p
              .add(shear.mul(1.5))
              .add(windShift.mul(1.32))
              .mul(float(1.0 / 340.0));
            const detFine = texture3DLevel(u.detail3DTexture, detFineUVW, float(0.0));
            const fineFbm = detFine.r.mul(0.54).add(detFine.g.mul(0.31)).add(detFine.b.mul(0.15));
            combinedWorley.assign(midFbm.mul(0.56).add(fineFbm.mul(0.44)));
          });

          const detailMod = mix(
            detMid.a.mul(0.42).add(combinedWorley.mul(0.58)),
            float(1.0).sub(combinedWorley.mul(0.9)),
            smoothstep(float(0.06), float(0.42), h),
          );
          const edgeWeight = pow(
            float(1.0).sub(clamp(shaped.mul(1.26), float(0.0), float(0.99))),
            float(1.4),
          );
          const erodeStrength = mix(float(0.38), float(0.42), vfrStormScale);
          const eroded = clamp(
            shaped
              .sub(float(1.0).sub(detailMod).mul(erodeStrength).mul(edgeWeight))
              .div(float(1.0).sub(erodeStrength.mul(0.62))),
            float(0.0),
            float(1.0),
          );
          shaped.assign(eroded);
        },
      );

      outDens.assign(shaped.mul(u.uCloudDensityMult));
    });

    return vec2(outDens, h);
  });

  const sampleSunOpticalDepth = Fn(
    ([p, includeFarTap]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
      const s1 = sampleCloudDensity(p.add(u.uSunDir.mul(135.0)), float(0.0)).x;
      const s2 = sampleCloudDensity(p.add(u.uSunDir.mul(480.0)), float(0.0)).x;
      const od = s1.mul(215.0).add(s2.mul(590.0)).toVar();
      If(includeFarTap.greaterThan(0.5), () => {
        const s3 = sampleCloudDensity(p.add(u.uSunDir.mul(1750.0)), float(0.0)).x;
        od.addAssign(s3.mul(1720.0));
      }).Else(() => {
        od.addAssign(s2.mul(1380.0));
      });
      return od;
    },
  );

  return { sampleMacroCloud, sampleCloudDensity, sampleSunOpticalDepth };
}
