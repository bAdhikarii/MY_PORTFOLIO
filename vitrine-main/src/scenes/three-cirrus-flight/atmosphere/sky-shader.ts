import {
  clamp,
  dot,
  exp,
  float,
  Fn,
  If,
  length,
  max,
  min,
  mix,
  mx_noise_float,
  normalize,
  pow,
  smoothstep,
  textureLevel,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { AerialPerspectiveApplyFn } from '../types';
import {
  DEG2RAD,
  INV_WEATHER_WORLD_SPAN,
  type AtmosphereUniforms,
  type SkyRadianceEvalFn,
} from './atmosphere-uniforms';

export interface SkyPalette {
  readonly sunColor: THREE.Color;
  readonly zenithColor: THREE.Color;
  readonly midSkyColor: THREE.Color;
  readonly horizonColor: THREE.Color;
  readonly horizonWarmColor: THREE.Color;
  readonly cloudTopAmbient: THREE.Color;
  readonly cloudBaseAmbient: THREE.Color;
  readonly groundBounceColor: THREE.Color;
  sunLightIntensity: number;
  hemiIntensity: number;
}

export function createSkyPalette(): SkyPalette {
  return {
    sunColor: new THREE.Color(),
    zenithColor: new THREE.Color(),
    midSkyColor: new THREE.Color(),
    horizonColor: new THREE.Color(),
    horizonWarmColor: new THREE.Color(),
    cloudTopAmbient: new THREE.Color(),
    cloudBaseAmbient: new THREE.Color(),
    groundBounceColor: new THREE.Color(),
    sunLightIntensity: 3.5,
    hemiIntensity: 1.0,
  };
}

const _cDawnZenith = new THREE.Color('#07102c');
const _cGoldenZenith = new THREE.Color('#0c2862');
const _cNoonZenith = new THREE.Color('#0a337a');
const _cStratosphereZenith = new THREE.Color('#030f32');
const _cStormZenith = new THREE.Color('#131c2b');

const _cDawnMid = new THREE.Color('#273a70');
const _cGoldenMid = new THREE.Color('#285ea3');
const _cNoonMid = new THREE.Color('#3071bc');
const _cStormMid = new THREE.Color('#233144');

const _cDawnHoriz = new THREE.Color('#9e748c');
const _cGoldenHoriz = new THREE.Color('#8ec8e6');
const _cNoonHoriz = new THREE.Color('#a6d8f4');
const _cStormHoriz = new THREE.Color('#4d5f73');

const _cDawnWarm = new THREE.Color('#f68046');
const _cGoldenWarm = new THREE.Color('#ffd190');
const _cNoonWarm = new THREE.Color('#e8f3fc');
const _cStormWarm = new THREE.Color('#667789');

const _cDawnSun = new THREE.Color('#ff9a52');
const _cGoldenSun = new THREE.Color('#ffe0ae');
const _cNoonSun = new THREE.Color('#fff8ed');
const _cStormSun = new THREE.Color('#b0c3d8');

const _cTopAmbGolden = new THREE.Color('#83b0e8');
const _cTopAmbNoon = new THREE.Color('#97c5f5');
const _cTopAmbStorm = new THREE.Color('#3e5066');

const _cBaseAmbGolden = new THREE.Color('#2b4062');
const _cBaseAmbNoon = new THREE.Color('#3c567a');
const _cBaseAmbStorm = new THREE.Color('#131b28');

const _cGroundClear = new THREE.Color('#455652');
const _cGroundGolden = new THREE.Color('#5f584d');
const _cGroundStorm = new THREE.Color('#151d26');

export function computeSunDirection(
  elevationDeg: number,
  azimuthDeg: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const el = THREE.MathUtils.clamp(elevationDeg, 2, 75) * DEG2RAD;
  const az = azimuthDeg * DEG2RAD;
  const cosEl = Math.cos(el);
  out.set(cosEl * Math.sin(az), Math.sin(el), cosEl * Math.cos(az)).normalize();
  return out;
}

export function updateSkyPalette(
  out: SkyPalette,
  sunElevationDeg: number,
  altitudeMeters: number,
  overcastMix: number,
  stormDarkening: number,
  sunIntensityScale: number,
  hemiIntensityScale: number,
): void {
  const el = THREE.MathUtils.clamp(sunElevationDeg, 2, 75);
  const goldenT = THREE.MathUtils.smoothstep(el, 2, 16);
  const noonT = THREE.MathUtils.smoothstep(el, 16, 48);

  const highAltT = THREE.MathUtils.clamp((altitudeMeters - 2500) / 9500, 0, 1);
  const altRayleighScale = Math.exp(-Math.max(0, altitudeMeters) / 14500);
  const stormBlend = THREE.MathUtils.clamp(overcastMix * 0.65 + stormDarkening * 0.55, 0, 0.96);

  out.zenithColor
    .copy(_cDawnZenith)
    .lerp(_cGoldenZenith, goldenT)
    .lerp(_cNoonZenith, noonT)
    .lerp(_cStratosphereZenith, highAltT * 0.88)
    .lerp(_cStormZenith, stormBlend)
    .multiplyScalar(
      THREE.MathUtils.lerp(1.0, 0.72, highAltT) *
        (0.84 + 0.16 * altRayleighScale) *
        (1.0 - stormDarkening * 0.44),
    );

  out.midSkyColor
    .copy(_cDawnMid)
    .lerp(_cGoldenMid, goldenT)
    .lerp(_cNoonMid, noonT)
    .lerp(_cStormMid, stormBlend)
    .multiplyScalar(THREE.MathUtils.lerp(1.0, 0.78, highAltT) * (1.0 - stormDarkening * 0.4));

  out.horizonColor
    .copy(_cDawnHoriz)
    .lerp(_cGoldenHoriz, goldenT)
    .lerp(_cNoonHoriz, noonT)
    .lerp(_cStormHoriz, stormBlend)
    .multiplyScalar(1.0 - stormDarkening * 0.42);

  out.horizonWarmColor
    .copy(_cDawnWarm)
    .lerp(_cGoldenWarm, goldenT)
    .lerp(_cNoonWarm, noonT)
    .lerp(_cStormWarm, stormBlend)
    .multiplyScalar(1.0 - stormDarkening * 0.46);

  out.sunColor
    .copy(_cDawnSun)
    .lerp(_cGoldenSun, goldenT)
    .lerp(_cNoonSun, noonT)
    .lerp(_cStormSun, stormBlend * 0.82);

  out.cloudTopAmbient
    .copy(_cTopAmbGolden)
    .lerp(_cTopAmbNoon, noonT)
    .lerp(_cTopAmbStorm, stormBlend)
    .multiplyScalar(1.0 - stormDarkening * 0.34);

  out.cloudBaseAmbient
    .copy(_cBaseAmbGolden)
    .lerp(_cBaseAmbNoon, noonT)
    .lerp(_cBaseAmbStorm, stormBlend)
    .multiplyScalar(1.0 - stormDarkening * 0.48);

  out.groundBounceColor
    .copy(_cGroundGolden)
    .lerp(_cGroundClear, noonT)
    .lerp(_cGroundStorm, stormBlend);

  const elIntensity = THREE.MathUtils.lerp(2.35, 4.05, goldenT * 0.55 + noonT * 0.45);
  out.sunLightIntensity = elIntensity * sunIntensityScale;
  out.hemiIntensity =
    THREE.MathUtils.lerp(0.76, 1.12, goldenT * 0.5 + noonT * 0.5) * hemiIntensityScale;
}

export function createSkyRadianceEval(u: AtmosphereUniforms): SkyRadianceEvalFn {
  return Fn(
    ([rayDir, includeSunDisc, includeCirrus]: [
      THREE.Node<'vec3'>,
      THREE.Node<'float'>,
      THREE.Node<'float'>,
    ]) => {
      const dir = normalize(rayDir).toConst();
      const limbElev = dir.y.add(u.uEarthHorizonDip).toConst();
      const posUp = max(limbElev, float(0.0)).toConst();

      const horizToMid = smoothstep(float(0.0), float(0.18), posUp).toConst();
      const midToZenith = pow(clamp(posUp, float(0.0), float(1.0)), float(0.46)).toConst();

      const cosSun = dot(dir, u.uSunDir).toConst();
      const sunAlign = clamp(cosSun.mul(0.5).add(0.5), float(0.0), float(1.0)).toConst();
      const warmBand = pow(sunAlign, float(2.1))
        .mul(smoothstep(float(0.0), float(0.32), posUp).oneMinus())
        .mul(float(1.0).sub(u.uOvercastMix.mul(0.84)))
        .toConst();

      const highAltLimb = smoothstep(float(3000.0), float(12_000.0), u.uCameraPos.y).toConst();
      const limbBand = smoothstep(float(0.0), float(0.095), posUp)
        .oneMinus()
        .mul(smoothstep(float(-0.07), float(0.0), limbElev))
        .mul(highAltLimb)
        .mul(float(1.0).sub(u.uOvercastMix.mul(0.72)))
        .toConst();

      const lowSunMask = smoothstep(float(0.12), float(0.46), u.uSunDir.y).oneMinus().toConst();
      const antiSolar = pow(
        clamp(cosSun.negate().mul(0.5).add(0.5), float(0.0), float(1.0)),
        float(2.4),
      )
        .mul(smoothstep(float(0.0), float(0.24), posUp).oneMinus())
        .mul(lowSunMask)
        .mul(float(1.0).sub(u.uOvercastMix))
        .toConst();

      const horizonCol = mix(u.uHorizonColor, u.uHorizonWarmColor, warmBand)
        .add(vec3(0.18, 0.38, 0.48).mul(limbBand.mul(0.52)))
        .add(vec3(0.12, 0.05, 0.14).mul(antiSolar.mul(0.42)))
        .toConst();

      const skyBase = mix(horizonCol, u.uMidSkyColor, horizToMid).toVar();
      skyBase.assign(mix(skyBase, u.uZenithColor, midToZenith));

      const belowFade = smoothstep(float(0.0), float(0.16), limbElev.negate()).toConst();
      const nadirTint = u.uHorizonColor.mul(0.5).add(u.uCloudBaseAmbient.mul(0.34));
      skyBase.assign(mix(skyBase, nadirTint, belowFade));

      const cosPos = max(cosSun, float(0.0)).toConst();
      const mieBroad = pow(cosPos, float(7.5)).mul(0.24).toConst();
      const mieTight = pow(cosPos, float(78.0)).mul(0.65).toConst();
      const horizonBoost = mix(
        float(1.34),
        float(0.72),
        smoothstep(float(0.05), float(0.48), posUp),
      );
      const mieHalo = u.uSunColor
        .mul(mieBroad.add(mieTight))
        .mul(horizonBoost)
        .mul(u.uSunVisibility)
        .mul(smoothstep(float(-0.06), float(0.02), limbElev));
      skyBase.addAssign(mieHalo);

      If(
        includeCirrus
          .greaterThan(0.5)
          .and(u.uCirrusStrength.greaterThan(0.02))
          .and(dir.y.greaterThan(0.008)),
        () => {
          const altDiff = max(float(1800.0), float(15_500.0).sub(u.uCameraPos.y));
          const tCirrus = min(altDiff.div(max(dir.y, float(0.032))), float(170_000.0));
          const cirrusXZ = u.uCameraPos.xz.add(dir.xz.mul(tCirrus));
          const drift = vec2(u.uElapsed.mul(24.0), u.uElapsed.mul(-10.0));
          const cPos = cirrusXZ.add(drift);

          const rotX = cPos.x.mul(0.78).add(cPos.y.mul(0.62));
          const rotY = cPos.x.mul(-0.62).add(cPos.y.mul(0.78));
          const warp1 = mx_noise_float(vec3(rotX.mul(0.00003), rotY.mul(0.000044), float(1.7)));
          const warp2 = mx_noise_float(vec3(rotX.mul(0.000074), rotY.mul(0.000088), float(6.3)));

          const streak1 = mx_noise_float(
            vec3(
              rotX.mul(0.000042).add(warp1.mul(1.18)),
              rotY.mul(0.000145).add(warp2.mul(0.62)),
              float(4.2),
            ),
          )
            .mul(0.5)
            .add(0.5);
          const streak2 = mx_noise_float(
            vec3(
              rotX.mul(0.00011).sub(warp2.mul(0.84)),
              rotY.mul(0.00044).add(warp1.mul(0.74)),
              float(9.1),
            ),
          )
            .mul(0.5)
            .add(0.5);
          const fineFibers = mx_noise_float(
            vec3(
              rotX.mul(0.00024).add(warp1.mul(0.45)),
              rotY.mul(0.00095).sub(warp2.mul(0.5)),
              float(13.7),
            ),
          )
            .mul(0.5)
            .add(0.5);

          const wisp = smoothstep(
            float(0.49),
            float(0.86),
            streak1.mul(0.5).add(streak2.mul(0.32)).add(fineFibers.mul(0.18)),
          );
          const horizonMask = smoothstep(float(0.008), float(0.15), dir.y);
          const cirrusAlpha = wisp.mul(horizonMask).mul(u.uCirrusStrength).mul(0.58);
          const cirrusSilver = pow(cosPos, float(3.2));
          const cirrusColor = mix(
            u.uHorizonWarmColor.mul(1.18),
            u.uSunColor.mul(1.44),
            cirrusSilver,
          );
          skyBase.assign(mix(skyBase, cirrusColor, clamp(cirrusAlpha, float(0.0), float(0.64))));
        },
      );

      If(includeSunDisc.greaterThan(0.5), () => {
        const discOuter = smoothstep(float(0.99978), float(0.99994), cosSun);
        const discCore = smoothstep(float(0.99992), float(0.999985), cosSun);
        const aboveHorizon = smoothstep(float(-0.015), float(0.015), limbElev);
        const limbDark = mix(float(0.62), float(1.0), discCore);
        const sunDiscHDR = u.uSunColor
          .mul(discOuter.mul(limbDark).mul(5.8))
          .mul(u.uSunVisibility)
          .mul(aboveHorizon);
        skyBase.addAssign(sunDiscHDR);
      });

      return skyBase;
    },
  );
}

export function createAerialPerspectiveFn(uniforms: AtmosphereUniforms): AerialPerspectiveApplyFn {
  const evalSky = createSkyRadianceEval(uniforms);

  return (surfaceColor: THREE.Node<'vec3'>, worldPos: THREE.Node<'vec3'>): THREE.Node<'vec3'> => {
    const toFrag = worldPos.sub(uniforms.uCameraPos);
    const dist = length(toFrag);
    const rayDir = toFrag.div(max(dist, float(0.001)));

    const avgAlt = max(float(0.0), uniforms.uCameraPos.y.add(worldPos.y).mul(0.5));
    const mieDensity = exp(avgAlt.negate().div(float(1900.0)));
    const rayleighDensity = exp(avgAlt.negate().div(float(8200.0)));
    const effectiveExt = uniforms.uAerialExtinction.mul(
      rayleighDensity.mul(0.54).add(mieDensity.mul(0.46)),
    );

    const transmittance = exp(dist.mul(effectiveExt).negate());
    const farLimbBlend = smoothstep(float(165_000.0), float(312_000.0), dist);
    const scatterWeight = clamp(
      max(float(1.0).sub(transmittance), farLimbBlend),
      float(0.0),
      float(0.96),
    );

    const horizonRay = normalize(
      vec3(rayDir.x, max(rayDir.y, uniforms.uEarthHorizonDip.negate().sub(0.008)), rayDir.z),
    );
    const inscatter = evalSky(horizonRay, float(0.0), float(0.0));

    return mix(surfaceColor, inscatter, scatterWeight);
  };
}

export function sampleCloudShadowNode(
  worldPosXZ: THREE.Node<'vec2'>,
  uniforms: AtmosphereUniforms,
): THREE.Node<'float'> {
  const shadowAltitude = uniforms.uCloudBase.add(1400.0);
  const sunY = max(uniforms.uSunDir.y, float(0.16));
  const projDist = min(shadowAltitude.div(sunY), float(24_000.0));
  const cloudXZ = worldPosXZ.add(uniforms.uSunDir.xz.mul(projDist));

  const weatherUV = cloudXZ.mul(float(INV_WEATHER_WORLD_SPAN)).add(uniforms.uWindOffset);
  const weather = textureLevel(uniforms.weatherTexture, weatherUV, float(0.0));

  const toHero = cloudXZ.sub(uniforms.uHeroClearPos);
  const heroDist = length(toHero);
  const heroWindow = smoothstep(float(900.0), float(2900.0), heroDist);
  const clearFactor = mix(float(1.0), heroWindow, uniforms.uHeroClearance);

  const rawCov = max(weather.r.mul(clearFactor), uniforms.uImcCoreStrength.mul(0.95));
  const covMask = smoothstep(
    clamp(float(1.0).sub(uniforms.uCloudCoverage).mul(0.86), float(0.06), float(0.82)),
    float(0.95),
    rawCov,
  );

  const shadowStrength = mix(float(0.72), float(0.56), uniforms.uOvercastMix).mul(
    uniforms.uCloudsEnabled,
  );
  return clamp(float(1.0).sub(covMask.mul(shadowStrength)), float(0.24), float(1.0));
}
