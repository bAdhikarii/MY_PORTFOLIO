import {
  abs,
  Break,
  clamp,
  dot,
  exp,
  float,
  Fn,
  getViewPosition,
  If,
  interleavedGradientNoise,
  isBackgroundDepth,
  length,
  log2,
  Loop,
  max,
  min,
  mix,
  normalize,
  outputStruct,
  pow,
  property,
  screenCoordinate,
  screenUV,
  smoothstep,
  texture3DLevel,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type * as THREE from 'three/webgpu';
import {
  MAX_CLOUD_DIST,
  PRIMARY_MARCH_STEPS,
  type AtmosphereUniforms,
  type SkyRadianceEvalFn,
} from './atmosphere-uniforms';
import { createCloudDensitySamplers, evalHG } from './cloud-density-shader';

export function buildCloudRaymarchMaterial(
  rawMaterial: THREE.NodeMaterial,
  sharedContext: THREE.NodeMaterial['contextNode'],
  u: AtmosphereUniforms,
  sceneDepthNode: THREE.Node<'float'>,
  evalSkyRadiance: SkyRadianceEvalFn,
): void {
  const { sampleCloudDensity, sampleSunOpticalDepth } = createCloudDensitySamplers(u);

  const outCloud = property('vec4');
  const outMeta = property('vec4');

  const rawRaymarchFn = Fn(() => {
    const uvCoord = screenUV.toConst();
    const depthVal = float(sceneDepthNode).toConst();
    const isSky = isBackgroundDepth(depthVal).toConst();
    const hitViewPos = getViewPosition(uvCoord, depthVal, u.uCamProjInv).toConst();
    const hitDist = length(hitViewPos).toConst();
    const sceneDist = isSky.select(float(MAX_CLOUD_DIST), hitDist).toConst();
    const logSceneDist = log2(sceneDist.add(1.0)).toConst();

    const accumLight = vec3(0.0).toVar();
    const finalT = float(1.0).toVar();
    const hitDistKm = float(MAX_CLOUD_DIST * 0.001).toVar();
    const hasCloud = float(0.0).toVar();

    If(u.uCloudsEnabled.greaterThan(0.5), () => {
      const viewPosMid = getViewPosition(uvCoord, float(0.5), u.uCamProjInv).toConst();
      const rdView = normalize(viewPosMid).toConst();
      const rdWorld = normalize(u.uCamWorld.mul(vec4(rdView, float(0.0))).xyz).toConst();

      const slabMin = u.uCloudBase.sub(120.0).toConst();
      const slabMax = u.uCloudTop.add(160.0).toConst();
      const roY = u.uCameraPos.y.toConst();
      const rdY = rdWorld.y.toConst();

      const safeRdY = abs(rdY)
        .lessThan(0.0005)
        .select(rdY.greaterThanEqual(0.0).select(float(0.0005), float(-0.0005)), rdY);
      const tA = slabMin.sub(roY).div(safeRdY);
      const tB = slabMax.sub(roY).div(safeRdY);
      const tEnterRaw = min(tA, tB);
      const tExitRaw = max(tA, tB);

      const insideSlab = roY.greaterThanEqual(slabMin).and(roY.lessThanEqual(slabMax));
      const maxMarchReach = insideSlab.select(float(40_000.0), float(MAX_CLOUD_DIST));
      const tStart = insideSlab
        .select(min(float(3.6), sceneDist), max(float(0.0), tEnterRaw))
        .toConst();
      const tSlabEnd = insideSlab
        .select(
          abs(rdY)
            .lessThan(0.0005)
            .select(maxMarchReach, max(float(0.0), tExitRaw)),
          max(float(0.0), tExitRaw),
        )
        .toConst();

      const tEnd = min(min(tSlabEnd, maxMarchReach), sceneDist).toConst();
      const marchSpan = tEnd.sub(tStart).toConst();

      const slabHitKm = clamp(tStart.add(marchSpan.mul(0.36)), float(40.0), float(MAX_CLOUD_DIST))
        .mul(0.001)
        .toConst();
      hitDistKm.assign(slabHitKm);

      const imcCoreActive = max(
        u.uImcCoreStrength,
        smoothstep(float(0.62), float(0.88), u.uLocalInCloud),
      ).toConst();

      If(
        marchSpan
          .greaterThan(4.0)
          .or(imcCoreActive.greaterThan(0.05))
          .and(sceneDist.greaterThan(2.6)),
        () => {
          const ignShift = vec2(u.uTemporalJitter.mul(5.588238), u.uTemporalJitter.mul(5.588238));
          const jitter = interleavedGradientNoise(screenCoordinate.xy.add(ignShift)).toConst();

          const cosTheta = dot(rdWorld, u.uSunDir).toConst();

          const hgSilver = min(evalHG(cosTheta, float(0.85)), float(3.4));
          const hgForwardMid = evalHG(cosTheta, float(0.42));
          const hgBack = evalHG(cosTheta, float(-0.34));
          const phaseOct1 = mix(
            hgBack,
            hgSilver.mul(0.46).add(hgForwardMid.mul(0.54)),
            float(0.76),
          ).toConst();
          const phaseOct2 = mix(
            float(0.079577),
            evalHG(cosTheta, float(0.32)),
            float(0.68),
          ).toConst();
          const phaseOct3 = float(0.079577).toConst();
          const powderViewMask = float(0.78)
            .mul(float(1.0).sub(pow(max(cosTheta, float(0.0)), float(2.2))))
            .toConst();

          const transmittance = float(1.0).toVar();
          const hitWeightSum = float(0.0).toVar();
          const hitDistSum = float(0.0).toVar();

          const invSteps = float(1.0 / PRIMARY_MARCH_STEPS);
          const horizonTint = evalSkyRadiance(
            normalize(
              vec3(rdWorld.x, max(rdWorld.y, u.uEarthHorizonDip.negate().add(0.005)), rdWorld.z),
            ),
            float(0.0),
            float(0.0),
          ).toConst();

          If(imcCoreActive.greaterThan(0.05).and(sceneDist.greaterThan(u.uImcNearStart)), () => {
            const IMC_STEPS = 18;
            const invImcSteps = float(1.0 / IMC_STEPS);
            const imcSpan = float(210.0);
            const stormLightDir = normalize(vec3(0.34, 0.84, -0.42)).toConst();
            const shaftBias = clamp(
              dot(rdWorld, stormLightDir).mul(0.5).add(0.5),
              float(0.0),
              float(1.0),
            ).toConst();

            Loop(IMC_STEPS, ({ i }) => {
              const f0 = float(i).mul(invImcSteps);
              const f1 = float(i).add(1.0).mul(invImcSteps);
              const c0 = f0.mul(0.2).add(f0.mul(f0).mul(0.8));
              const c1 = f1.mul(0.2).add(f1.mul(f1).mul(0.8));

              const t0 = u.uImcNearStart.add(imcSpan.mul(c0)).toConst();
              const t1 = u.uImcNearStart.add(imcSpan.mul(c1)).toConst();
              const tNear = mix(t0, t1, jitter).toConst();
              const stepNear = max(float(0.8), min(t1, sceneDist).sub(t0)).toConst();

              If(t0.lessThan(sceneDist).and(transmittance.greaterThan(0.0022)), () => {
                const nearPos = u.uCameraPos.add(rdWorld.mul(tNear)).toConst();
                const advPos = nearPos.add(u.uVaporScroll.mul(0.82)).toConst();
                const relNear = tNear.sub(u.uImcNearStart);

                const cellS = texture3DLevel(
                  u.noise3DTexture,
                  advPos.mul(float(1.0 / 560.0)),
                  float(0.0),
                );
                const midDet = texture3DLevel(
                  u.detail3DTexture,
                  advPos.mul(float(1.0 / 125.0)),
                  float(0.0),
                );

                const macroShaft = smoothstep(
                  float(0.24),
                  float(0.76),
                  cellS.r.mul(0.64).add(cellS.g.mul(0.36)),
                );
                const midRoll = midDet.r.mul(0.56).add(midDet.g.mul(0.28)).add(midDet.a.mul(0.16));
                const rawSwirl = macroShaft.mul(0.48).add(midRoll.mul(0.52));

                const nearGate = smoothstep(u.uImcNearStart, u.uImcNearStart.add(10.5), tNear);
                const billowWall = smoothstep(float(0.44), float(0.66), rawSwirl);
                const farCoreLock = smoothstep(float(92.0), float(175.0), relNear).mul(0.92);
                const localDensity = max(billowWall, farCoreLock).mul(nearGate);

                const tapPos = advPos.add(stormLightDir.mul(85.0));
                const tapMacro = texture3DLevel(
                  u.noise3DTexture,
                  tapPos.mul(float(1.0 / 560.0)),
                  float(0.0),
                ).r;
                const occl = clamp(
                  tapMacro.mul(0.66).add(midDet.b.mul(0.34)),
                  float(0.0),
                  float(1.0),
                );
                const shaftLight = exp(occl.mul(-3.5))
                  .mul(mix(float(0.14), float(1.0), macroShaft))
                  .mul(mix(float(0.46), float(1.52), shaftBias));

                const broodingCore = vec3(0.0018, 0.0038, 0.0092);
                const mistSilver = vec3(0.152, 0.208, 0.278);
                const ridgeCrest = smoothstep(float(0.38), float(0.74), midRoll).mul(0.36);
                const billowShade = clamp(
                  pow(clamp(shaftLight.mul(1.72), float(0.0), float(1.0)), float(1.08)).add(
                    ridgeCrest.mul(mix(float(0.3), float(1.0), macroShaft)),
                  ),
                  float(0.0),
                  float(1.0),
                );
                const stepCol = mix(broodingCore, mistSilver, billowShade)
                  .add(u.uSunColor.mul(u.uSunVisibility.mul(0.08).mul(billowShade)))
                  .toVar();

                const pDelta = nearPos.sub(u.uPortWingPos);
                const sDelta = nearPos.sub(u.uStbdWingPos);
                const dPortSq = dot(pDelta, pDelta);
                const dStbdSq = dot(sDelta, sDelta);
                const xenonLocal = exp(dPortSq.mul(-0.026)).add(exp(dStbdSq.mul(-0.026)));
                const portTiny = exp(dPortSq.mul(-0.22));
                const stbdTiny = exp(dStbdSq.mul(-0.22));
                stepCol.addAssign(
                  vec3(0.88, 0.95, 1.0)
                    .mul(xenonLocal.mul(u.uStrobePulse).mul(1.85))
                    .add(vec3(1.0, 0.14, 0.1).mul(portTiny.mul(0.18)))
                    .add(vec3(0.1, 1.0, 0.36).mul(stbdTiny.mul(0.18))),
                );

                const sigmaExt = mix(float(0.0035), float(0.108), localDensity)
                  .mul(nearGate)
                  .mul(imcCoreActive);
                const nearT = exp(sigmaExt.mul(stepNear).negate()).toConst();
                const nearOpac = float(1.0).sub(nearT);
                const nearW = transmittance.mul(nearOpac).toConst();

                accumLight.addAssign(stepCol.mul(nearW));
                hitDistSum.addAssign(tNear.mul(nearW));
                hitWeightSum.addAssign(nearW);
                transmittance.mulAssign(nearT);
              });
            });
          }).ElseIf(u.uLocalInCloud.greaterThan(0.05).and(sceneDist.greaterThan(6.0)), () => {
            const fringeDists: readonly [number, number][] = [
              [12.0, 16.0],
              [36.0, 32.0],
              [84.0, 58.0],
            ];
            for (const [dCenter, dStep] of fringeDists) {
              const tNear = float(dCenter)
                .add(jitter.sub(0.5).mul(float(dStep * 0.7)))
                .toConst();
              If(tNear.lessThan(sceneDist).and(transmittance.greaterThan(0.02)), () => {
                const nearPos = u.uCameraPos.add(rdWorld.mul(tNear)).toConst();
                const nearDet = texture3DLevel(
                  u.detail3DTexture,
                  nearPos.add(u.uVaporScroll.mul(0.65)).mul(float(1.0 / 135.0)),
                  float(0.0),
                );
                const fringeCol = mix(
                  u.uCloudBaseAmbient.mul(0.65),
                  u.uCloudTopAmbient.mul(1.02),
                  nearDet.g,
                ).add(u.uSunColor.mul(u.uSunVisibility.mul(0.28)));
                const nearExt = u.uLocalInCloud.mul(u.uLocalInCloud).mul(nearDet.r).mul(0.012);
                const nearT = exp(nearExt.mul(float(dStep)).negate()).toConst();
                const nearW = transmittance.mul(float(1.0).sub(nearT)).toConst();
                accumLight.addAssign(fringeCol.mul(nearW));
                hitDistSum.addAssign(tNear.mul(nearW));
                hitWeightSum.addAssign(nearW);
                transmittance.mulAssign(nearT);
              });
            }
          });

          const cubicFocus = smoothstep(float(20_000.0), float(56_000.0), marchSpan).toConst();

          Loop(PRIMARY_MARCH_STEPS, ({ i }) => {
            If(transmittance.lessThan(0.018), () => {
              Break();
            });

            const f0 = float(i).mul(invSteps);
            const f1 = float(i).add(1.0).mul(invSteps);
            const q0 = f0.mul(0.42).add(f0.mul(f0).mul(0.58));
            const q1 = f1.mul(0.42).add(f1.mul(f1).mul(0.58));
            const k0 = f0.mul(0.045).add(f0.mul(f0).mul(0.265)).add(f0.mul(f0).mul(f0).mul(0.69));
            const k1 = f1.mul(0.045).add(f1.mul(f1).mul(0.265)).add(f1.mul(f1).mul(f1).mul(0.69));
            const c0 = mix(q0, k0, cubicFocus);
            const c1 = mix(q1, k1, cubicFocus);

            const t0 = tStart.add(marchSpan.mul(c0)).toConst();
            const t1 = tStart.add(marchSpan.mul(c1)).toConst();
            const stepLen = max(float(1.0), t1.sub(t0)).toConst();
            const tSample = mix(t0, t1, jitter).toConst();

            const samplePos = u.uCameraPos.add(rdWorld.mul(tSample)).toConst();
            const useDetail = tSample
              .lessThan(13_500.0)
              .select(float(2.0), tSample.lessThan(25_000.0).select(float(1.0), float(0.0)));
            const cloudSample = sampleCloudDensity(samplePos, useDetail).toConst();

            const distFade = smoothstep(float(70_000.0), float(108_000.0), tSample).oneMinus();
            const featherSpan = mix(
              float(18.0),
              float(260.0),
              smoothstep(float(250.0), float(2400.0), sceneDist),
            );
            const depthFeather = isSky.select(
              float(1.0),
              smoothstep(float(0.0), featherSpan, tEnd.sub(tSample)),
            );
            const dens = cloudSample.x.mul(distFade).mul(depthFeather).toConst();
            const h = cloudSample.y;

            If(dens.greaterThan(0.00001), () => {
              const includeFarSunTap = transmittance
                .greaterThan(0.08)
                .select(float(1.0), float(0.0));
              const sunOD = sampleSunOpticalDepth(samplePos, includeFarSunTap).toConst();
              const stormSculpt = u.uStormDarkening.mul(0.85).toConst();

              const beer1 = exp(sunOD.mul(u.uCloudSigma.mul(1.32)).negate());
              const beer2 = exp(
                sunOD.mul(u.uCloudSigma.mul(mix(float(0.38), float(0.54), stormSculpt))).negate(),
              );
              const deepOctaveMask = mix(
                mix(float(0.11), float(0.05), stormSculpt),
                float(1.0),
                smoothstep(float(0.24), float(0.86), h),
              );
              const beer3 = exp(
                sunOD.mul(u.uCloudSigma.mul(mix(float(0.12), float(0.22), stormSculpt))).negate(),
              ).mul(deepOctaveMask);

              const powder = mix(
                float(1.0),
                float(1.0).sub(exp(sunOD.mul(u.uCloudSigma.mul(2.85)).negate()).mul(0.78)),
                powderViewMask,
              );

              const oct1 = beer1.mul(powder).mul(phaseOct1).mul(4.75);
              const oct2 = beer2.mul(phaseOct2).mul(mix(float(1.85), float(1.45), stormSculpt));
              const oct3 = beer3.mul(phaseOct3).mul(mix(float(0.82), float(0.48), stormSculpt));

              const sunEnergy = u.uSunColor
                .mul(oct1.add(oct2).add(oct3))
                .mul(mix(float(0.28), float(1.62), u.uSunVisibility))
                .mul(float(1.0).sub(u.uStormDarkening.mul(0.52)));

              const ambHeightGrad = pow(smoothstep(float(0.06), float(0.88), h), float(1.28));
              const creviceAO = mix(
                mix(float(0.19), float(0.1), stormSculpt),
                float(1.0),
                exp(sunOD.mul(mix(float(-0.5), float(-0.64), stormSculpt))),
              );
              const topBounce = u.uCloudTopAmbient
                .mul(1.05)
                .add(u.uSunColor.mul(float(0.14).mul(u.uSunVisibility)));
              const vfrSlateBelly = mix(
                u.uCloudBaseAmbient.mul(0.38),
                vec3(0.028, 0.044, 0.074),
                float(0.36),
              );
              const steelShadowBase = mix(vfrSlateBelly, vec3(0.017, 0.031, 0.058), stormSculpt);
              const groundBounceMask = pow(float(1.0).sub(h), float(1.85))
                .mul(float(1.0).sub(u.uStormDarkening.mul(0.76)))
                .mul(0.24);
              const ambient = mix(steelShadowBase, topBounce.mul(creviceAO), ambHeightGrad).add(
                u.uGroundBounceColor.mul(groundBounceMask),
              );

              const scatterCol = sunEnergy.add(ambient);
              const cloudAerial = exp(tSample.mul(u.uAerialExtinction.mul(0.55)).negate());
              const finalScatter = mix(horizonTint, scatterCol, cloudAerial);

              const stepTrans = exp(dens.mul(stepLen).mul(u.uCloudSigma).negate()).toConst();
              const stepOpac = float(1.0).sub(stepTrans).toConst();
              const contribW = transmittance.mul(stepOpac).toConst();

              accumLight.addAssign(finalScatter.mul(contribW));
              hitDistSum.addAssign(tSample.mul(contribW));
              hitWeightSum.addAssign(contribW);
              transmittance.mulAssign(stepTrans);
            });
          });

          finalT.assign(
            mix(
              smoothstep(float(0.012), float(1.0), transmittance),
              smoothstep(float(0.0015), float(1.0), transmittance),
              imcCoreActive,
            ),
          );
          const cloudOpac = float(1.0).sub(finalT).toConst();
          hasCloud.assign(smoothstep(float(0.003), float(0.05), cloudOpac));
          If(hitWeightSum.greaterThan(0.002), () => {
            const rawHitKm = clamp(hitDistSum.div(hitWeightSum), float(6.0), float(MAX_CLOUD_DIST))
              .mul(0.001)
              .toConst();
            const hitTrust = smoothstep(float(0.06), float(0.45), cloudOpac);
            hitDistKm.assign(mix(slabHitKm, rawHitKm, hitTrust));
          });
        },
      );
    });

    outCloud.assign(vec4(accumLight, finalT));
    outMeta.assign(vec4(hitDistKm, logSceneDist, hasCloud, float(1.0)));
    return vec4(0.0);
  });

  rawMaterial.contextNode = sharedContext;
  rawMaterial.colorNode = rawRaymarchFn();
  rawMaterial.outputNode = outputStruct(outCloud, outMeta);
  rawMaterial.needsUpdate = true;
}
