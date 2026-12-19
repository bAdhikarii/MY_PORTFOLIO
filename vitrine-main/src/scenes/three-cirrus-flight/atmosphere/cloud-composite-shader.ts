import {
  abs,
  atan,
  clamp,
  dot,
  exp,
  float,
  floor,
  Fn,
  fract,
  getViewPosition,
  hash,
  If,
  isBackgroundDepth,
  length,
  log2,
  max,
  min,
  mix,
  normalize,
  pow,
  screenUV,
  sin,
  smoothstep,
  texture3DLevel,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type * as THREE from 'three/webgpu';
import { MAX_CLOUD_DIST, type AtmosphereUniforms } from './atmosphere-uniforms';

export function buildCloudCompositeNode(params: {
  u: AtmosphereUniforms;
  sceneColorNode: THREE.Node<'vec4'>;
  sceneDepthNode: THREE.Node<'float'>;
  resolvedCloudTex: THREE.TextureNode;
  rawMetaTex: THREE.TextureNode;
}): THREE.Node<'vec4'> {
  const { u, sceneColorNode, sceneDepthNode, resolvedCloudTex, rawMetaTex } = params;

  const applyWindscreenRain = Fn(
    ([baseRgb, uvCoord, sceneDist]: [
      THREE.Node<'vec3'>,
      THREE.Node<'vec2'>,
      THREE.Node<'float'>,
    ]) => {
      const result = baseRgb.toVar();
      If(u.uCockpitRainStrength.greaterThan(0.01), () => {
        const glassOnlyMask = smoothstep(float(3.2), float(4.8), sceneDist);
        const windshieldMask = smoothstep(float(0.5), float(0.62), uvCoord.y).oneMinus();
        const sideEdge = smoothstep(float(0.0), float(0.035), uvCoord.x).mul(
          smoothstep(float(0.965), float(1.0), uvCoord.x).oneMinus(),
        );
        const mask = glassOnlyMask.mul(windshieldMask).mul(sideEdge).mul(u.uCockpitRainStrength);

        If(mask.greaterThan(0.004), () => {
          const centered = vec2(uvCoord.x.sub(0.5), uvCoord.y.sub(0.68));
          const flowShear = centered.x.mul(centered.y).mul(0.52);
          const flowSpeed = mix(float(3.0), float(5.8), u.uAircraftSpeedNorm);

          const uv1 = vec2(
            uvCoord.x.mul(74.0).sub(flowShear.mul(26.0)),
            uvCoord.y.mul(25.0).add(u.uElapsed.mul(flowSpeed)),
          );
          const c1 = floor(uv1);
          const f1 = fract(uv1);
          const r1 = hash(c1.x.mul(127.1).add(c1.y.mul(311.7)));
          const r1b = hash(c1.x.mul(269.5).add(c1.y.mul(183.3)));
          const active1 = smoothstep(float(0.44), float(0.52), r1b);
          const dx1 = mix(float(0.24), float(0.76), r1).add(
            sin(f1.y.mul(6.2831).add(r1.mul(14.0))).mul(0.044),
          );
          const dy1 = fract(r1b.add(u.uElapsed.mul(1.25).mul(r1.add(0.45))));
          const dBead1 = length(vec2(f1.x.sub(dx1).mul(3.2), f1.y.sub(dy1).mul(1.55)));
          const bead1 = smoothstep(float(0.08), float(0.21), dBead1).oneMinus();
          const rim1 = smoothstep(float(0.06), float(0.14), dBead1).mul(bead1);
          const trailX1 = smoothstep(float(0.012), float(0.048), abs(f1.x.sub(dx1))).oneMinus();
          const behind1 = smoothstep(float(0.0), float(0.05), f1.y.sub(dy1)).mul(
            smoothstep(float(0.06), float(0.52), f1.y.sub(dy1)).oneMinus(),
          );
          const drop1 = max(
            bead1.mul(0.68).add(rim1.mul(0.65)),
            trailX1.mul(behind1).mul(0.38),
          ).mul(active1);

          const uv2 = vec2(
            uvCoord.x.mul(118.0).sub(flowShear.mul(34.0)),
            uvCoord.y.mul(42.0).add(u.uElapsed.mul(flowSpeed.mul(0.72))),
          );
          const c2 = floor(uv2);
          const f2 = fract(uv2);
          const r2 = hash(c2.x.mul(419.2).add(c2.y.mul(173.9)));
          const r2b = hash(c2.x.mul(91.7).add(c2.y.mul(521.3)));
          const active2 = smoothstep(float(0.58), float(0.66), r2b);
          const dx2 = mix(float(0.22), float(0.78), r2);
          const dy2 = fract(r2b.add(u.uElapsed.mul(0.85).mul(r2.add(0.5))));
          const dBead2 = length(vec2(f2.x.sub(dx2).mul(2.8), f2.y.sub(dy2).mul(1.8)));
          const drop2 = smoothstep(float(0.07), float(0.18), dBead2)
            .oneMinus()
            .mul(active2)
            .mul(0.72);

          const radVec = vec2(centered.x, centered.y.mul(0.82));
          const radDist = max(length(radVec), float(0.02));
          const radAngle = atan(radVec.y, radVec.x);
          const angleCell = floor(radAngle.mul(62.0));
          const angleFract = fract(radAngle.mul(62.0));
          const streakSeed = hash(angleCell.mul(197.3).add(19.1));
          const streakActive = smoothstep(float(0.46), float(0.56), streakSeed);
          const streakScroll = fract(
            radDist.mul(3.4).sub(u.uElapsed.mul(flowSpeed.mul(0.82)).add(streakSeed.mul(7.0))),
          );
          const streakCore = smoothstep(float(0.14), float(0.48), abs(angleFract.sub(0.5)))
            .oneMinus()
            .mul(smoothstep(float(0.0), float(0.22), streakScroll))
            .mul(smoothstep(float(0.24), float(0.88), streakScroll).oneMinus())
            .mul(smoothstep(float(0.08), float(0.28), radDist))
            .mul(streakActive)
            .mul(mix(float(0.32), float(0.72), u.uLocalInCloud));

          const rainAmount = clamp(max(max(drop1, drop2), streakCore), float(0.0), float(1.0));
          const flashTint = vec3(0.85, 0.92, 1.0).mul(
            u.uStrobePulse.mul(u.uLocalInCloud).mul(0.45),
          );
          const glintCol = mix(u.uHorizonColor.mul(1.22), u.uSunColor.mul(1.28), float(0.3))
            .add(vec3(0.14, 0.17, 0.21))
            .add(flashTint);
          result.assign(
            mix(result, glintCol, clamp(rainAmount.mul(mask).mul(0.34), float(0.0), float(0.38))),
          );
        });
      });
      return result;
    },
  );

  const compositeFn = Fn(() => {
    const sceneCol = sceneColorNode;
    const outRgb = sceneCol.rgb.toVar();

    const depthVal = float(sceneDepthNode).toConst();
    const isSky = isBackgroundDepth(depthVal).toConst();
    const hitViewPos = getViewPosition(screenUV, depthVal, u.uCamProjInv).toConst();
    const hitDist = length(hitViewPos).toConst();
    const sceneDist = isSky.select(float(MAX_CLOUD_DIST), hitDist).toConst();

    If(u.uCloudsEnabled.greaterThan(0.5), () => {
      const fullLogDist = log2(sceneDist.add(1.0)).toConst();
      const texCoord = screenUV.mul(u.uCloudResolution).sub(0.5);
      const baseCell = floor(texCoord);
      const f = fract(texCoord).toConst();
      const invRes = u.uCloudInvResolution.toConst();

      const uv00 = clamp(baseCell.add(vec2(0.5, 0.5)).mul(invRes), vec2(0.001), vec2(0.999));
      const uv10 = clamp(baseCell.add(vec2(1.5, 0.5)).mul(invRes), vec2(0.001), vec2(0.999));
      const uv01 = clamp(baseCell.add(vec2(0.5, 1.5)).mul(invRes), vec2(0.001), vec2(0.999));
      const uv11 = clamp(baseCell.add(vec2(1.5, 1.5)).mul(invRes), vec2(0.001), vec2(0.999));

      const c00 = resolvedCloudTex.sample(uv00).level(float(0.0)).toConst();
      const c10 = resolvedCloudTex.sample(uv10).level(float(0.0)).toConst();
      const c01 = resolvedCloudTex.sample(uv01).level(float(0.0)).toConst();
      const c11 = resolvedCloudTex.sample(uv11).level(float(0.0)).toConst();

      const m00 = rawMetaTex.sample(uv00).level(float(0.0)).toConst();
      const m10 = rawMetaTex.sample(uv10).level(float(0.0)).toConst();
      const m01 = rawMetaTex.sample(uv01).level(float(0.0)).toConst();
      const m11 = rawMetaTex.sample(uv11).level(float(0.0)).toConst();

      const d00 = m00.y;
      const d10 = m10.y;
      const d01 = m01.y;
      const d11 = m11.y;

      const depthSlope = mix(
        float(-14.0),
        float(-3.4),
        smoothstep(float(80.0), float(400.0), sceneDist),
      ).toConst();

      const diff00 = abs(fullLogDist.sub(d00)).toConst();
      const diff10 = abs(fullLogDist.sub(d10)).toConst();
      const diff01 = abs(fullLogDist.sub(d01)).toConst();
      const diff11 = abs(fullLogDist.sub(d11)).toConst();

      const w00 = float(1.0)
        .sub(f.x)
        .mul(float(1.0).sub(f.y))
        .mul(exp(diff00.mul(depthSlope)));
      const w10 = f.x.mul(float(1.0).sub(f.y)).mul(exp(diff10.mul(depthSlope)));
      const w01 = float(1.0)
        .sub(f.x)
        .mul(f.y)
        .mul(exp(diff01.mul(depthSlope)));
      const w11 = f.x.mul(f.y).mul(exp(diff11.mul(depthSlope)));

      const best01 = diff00.lessThanEqual(diff10).select(c00, c10);
      const bestD01 = min(diff00, diff10);
      const best23 = diff01.lessThanEqual(diff11).select(c01, c11);
      const bestD23 = min(diff01, diff11);
      const nearestDepthTap = bestD01.lessThanEqual(bestD23).select(best01, best23).toConst();

      const wSum = w00.add(w10).add(w01).add(w11).toConst();
      const upsampled = wSum
        .greaterThan(0.002)
        .select(
          c00.mul(w00).add(c10.mul(w10)).add(c01.mul(w01)).add(c11.mul(w11)).div(wSum),
          nearestDepthTap,
        )
        .toConst();

      const crispCloudRgb = max(vec3(0.0), upsampled.rgb);

      const cloudMask = smoothstep(float(2.5), float(5.8), sceneDist);
      const finalT = mix(float(1.0), clamp(upsampled.a, float(0.0), float(1.0)), cloudMask);
      const finalRadiance = crispCloudRgb.mul(cloudMask);

      const viewMid = getViewPosition(screenUV, float(0.5), u.uCamProjInv);
      const rdW = normalize(u.uCamWorld.mul(vec4(normalize(viewMid), float(0.0))).xyz).toConst();

      outRgb.assign(outRgb.mul(finalT).add(finalRadiance));

      If(
        u.uLocalInCloud
          .greaterThan(0.16)
          .and(u.uImcNearStart.lessThan(6.0))
          .and(sceneDist.greaterThan(3.2)),
        () => {
          const tunnelActive = smoothstep(float(0.16), float(0.6), u.uLocalInCloud);
          const fwdAlign = abs(dot(rdW, u.uAircraftFwd));
          const tunnelPeriphery = mix(float(1.22), float(0.52), pow(fwdAlign, float(2.2)));

          const shellOffsets: readonly [number, number, number][] = [
            [2.0, 0.22, 0.14],
            [8.2, 0.115, 0.17],
            [18.5, 0.062, 0.14],
          ];
          for (const [tOff, freq, weight] of shellOffsets) {
            const effShell = u.uImcNearStart.add(float(tOff));
            const shellGate = smoothstep(effShell.sub(1.2), effShell.add(1.8), sceneDist);
            const pShell = u.uCameraPos.add(rdW.mul(effShell)).add(u.uVaporScroll);
            const detS = texture3DLevel(u.detail3DTexture, pShell.mul(float(freq)), float(0.0));
            const wispVal = smoothstep(
              float(0.5),
              float(0.86),
              detS.r.mul(0.58).add(detS.a.mul(0.42)),
            );
            const shredAlpha = wispVal
              .mul(shellGate)
              .mul(tunnelActive)
              .mul(tunnelPeriphery)
              .mul(float(weight));
            const darkWisp = vec3(0.0025, 0.0055, 0.012);
            const silverWisp = vec3(0.128, 0.176, 0.236);
            const shredCol = mix(
              darkWisp,
              silverWisp,
              smoothstep(float(0.28), float(0.76), detS.g),
            );
            outRgb.assign(mix(outRgb, shredCol, clamp(shredAlpha, float(0.0), float(0.24))));
          }
        },
      );
    });

    const withRain = applyWindscreenRain(outRgb, screenUV, sceneDist);
    return vec4(withRain, float(1.0));
  });

  return compositeFn();
}
