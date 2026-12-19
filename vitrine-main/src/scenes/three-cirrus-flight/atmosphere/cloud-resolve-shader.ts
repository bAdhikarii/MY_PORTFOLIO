import {
  abs,
  clamp,
  dot,
  exp,
  float,
  Fn,
  getViewPosition,
  If,
  luminance,
  max,
  min,
  mix,
  normalize,
  pow,
  screenUV,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type * as THREE from 'three/webgpu';
import type { AtmosphereUniforms } from './atmosphere-uniforms';

const rgbToYCoCg = (c: THREE.Node<'vec3'>) =>
  vec3(
    dot(c, vec3(0.25, 0.5, 0.25)),
    dot(c, vec3(0.5, 0.0, -0.5)),
    dot(c, vec3(-0.25, 0.5, -0.25)),
  );

const ycocgToRGB = (c: THREE.Node<'vec3'>) =>
  vec3(c.x.add(c.y).sub(c.z), c.x.add(c.z), c.x.sub(c.y).sub(c.z));

const clipHistoryToAABB = Fn(
  ([history, boxMin, boxMax]: [THREE.Node<'vec3'>, THREE.Node<'vec3'>, THREE.Node<'vec3'>]) => {
    const center = boxMax.add(boxMin).mul(0.5);
    const extents = boxMax.sub(boxMin).mul(0.5).add(1e-6);
    const offset = history.sub(center);
    const unit = abs(offset.div(extents));
    const maxAxis = max(unit.x, max(unit.y, unit.z));
    return maxAxis.greaterThan(1.0).select(center.add(offset.div(maxAxis)), history);
  },
);

export function buildCloudResolveMaterial(
  resolveMaterial: THREE.NodeMaterial,
  sharedContext: THREE.NodeMaterial['contextNode'],
  u: AtmosphereUniforms,
  rawCloudTexNode: THREE.TextureNode,
  rawMetaTexNode: THREE.TextureNode,
  prevAccumTexNode: THREE.TextureNode,
): void {
  const resolveFn = Fn(() => {
    const uvCoord = screenUV.toConst();
    const invRes = u.uCloudInvResolution.toConst();

    const curr = rawCloudTexNode.sample(uvCoord).level(float(0.0)).toConst();
    const meta = rawMetaTexNode.sample(uvCoord).level(float(0.0)).toConst();
    const hitDistM = meta.x.mul(1000.0).toConst();
    const centerLogDist = meta.y.toConst();

    const karisScale = (rgb: THREE.Node<'vec3'>) =>
      float(1.0).div(luminance(rgb).mul(0.35).add(1.0));
    const cCenterY = rgbToYCoCg(curr.rgb.mul(karisScale(curr.rgb))).toConst();

    const m1 = cCenterY.toVar();
    const m2 = cCenterY.mul(cCenterY).toVar();
    const minT = curr.a.toVar();
    const maxT = curr.a.toVar();
    const minLogD = centerLogDist.toVar();
    const maxLogD = centerLogDist.toVar();

    const spatialAccum = vec4(0.0).toVar();
    const spatialWeight = float(0.0).toVar();

    const offsets: readonly (readonly [number, number])[] = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ];

    for (const [ox, oy] of offsets) {
      const tapUV = clamp(
        uvCoord.add(vec2(float(ox).mul(invRes.x), float(oy).mul(invRes.y))),
        vec2(0.001),
        vec2(0.999),
      );
      const tap = rawCloudTexNode.sample(tapUV).level(float(0.0)).toConst();
      const tapY = rgbToYCoCg(tap.rgb.mul(karisScale(tap.rgb))).toConst();
      m1.addAssign(tapY);
      m2.addAssign(tapY.mul(tapY));
      minT.assign(min(minT, tap.a));
      maxT.assign(max(maxT, tap.a));

      if (ox === 0 || oy === 0) {
        const tapLogD = rawMetaTexNode.sample(tapUV).level(float(0.0)).y.toConst();
        minLogD.assign(min(minLogD, tapLogD));
        maxLogD.assign(max(maxLogD, tapLogD));
        const depthSim = exp(abs(centerLogDist.sub(tapLogD)).mul(-8.0));
        const transSim = exp(abs(curr.a.sub(tap.a)).mul(-5.0));
        const wTap = depthSim.mul(transSim);
        spatialAccum.addAssign(tap.mul(wTap));
        spatialWeight.addAssign(wTap);
      }
    }

    const avgNeighbor = spatialWeight
      .greaterThan(0.001)
      .select(spatialAccum.div(max(spatialWeight, float(0.001))), curr);
    const isThinFringe = smoothstep(float(0.25), float(0.88), curr.a);
    const baseSpatialMix = mix(
      mix(float(0.42), float(0.52), isThinFringe),
      mix(float(0.22), float(0.32), isThinFringe),
      u.uHistoryValid,
    );
    const fgBypass = smoothstep(float(4.2), float(5.8), centerLogDist).toConst();
    const denoisedCurr = mix(curr, avgNeighbor, baseSpatialMix.mul(fgBypass)).toConst();

    const result = denoisedCurr.toVar();

    If(u.uCloudsEnabled.greaterThan(0.5).and(u.uHistoryValid.greaterThan(0.5)), () => {
      const viewPosMid = getViewPosition(uvCoord, float(0.5), u.uCamProjInv).toConst();
      const rdView = normalize(viewPosMid).toConst();
      const rdWorld = normalize(u.uCamWorld.mul(vec4(rdView, float(0.0))).xyz).toConst();
      const worldCloudPos = u.uCameraPos
        .add(rdWorld.mul(hitDistM))
        .sub(vec3(u.uWindAdvectStep.x, float(0.0), u.uWindAdvectStep.y))
        .toConst();

      const prevClip = u.uPrevViewProj.mul(vec4(worldCloudPos, float(1.0))).toConst();
      const validClipW = prevClip.w.greaterThan(0.0001);
      const ndcXY = prevClip.xy.div(max(abs(prevClip.w), float(0.0001)));
      const prevUV = vec2(ndcXY.x.mul(0.5).add(0.5), float(0.5).sub(ndcXY.y.mul(0.5))).toConst();

      const inBounds = validClipW
        .and(prevUV.x.greaterThan(0.002))
        .and(prevUV.x.lessThan(0.998))
        .and(prevUV.y.greaterThan(0.002))
        .and(prevUV.y.lessThan(0.998));

      If(inBounds, () => {
        const meanY = m1.div(9.0).toConst();
        const varY = max(vec3(0.0), m2.div(9.0).sub(meanY.mul(meanY)));
        const stdY = pow(varY.add(1e-7), float(0.5)).toConst();

        const depthEdgeSpan = maxLogD.sub(minLogD).toConst();
        const nearEdgeMask = smoothstep(float(5.8), float(9.2), minLogD).oneMinus().toConst();
        const isFgDepthEdge = smoothstep(float(0.32), float(1.0), depthEdgeSpan)
          .mul(nearEdgeMask)
          .toConst();

        const flashRelax = clamp(u.uStrobePulse.mul(u.uLocalInCloud), float(0.0), float(1.0));
        const gamma = mix(
          float(1.88),
          float(0.75),
          max(isFgDepthEdge, flashRelax.mul(0.55)),
        ).toConst();
        const boxMinY = meanY.sub(stdY.mul(gamma)).toConst();
        const boxMaxY = meanY.add(stdY.mul(gamma)).toConst();

        const prev = prevAccumTexNode.sample(prevUV).level(float(0.0)).toConst();
        const prevKS = karisScale(prev.rgb).toConst();
        const prevY = rgbToYCoCg(prev.rgb.mul(prevKS)).toConst();
        const clippedY = clipHistoryToAABB(prevY, boxMinY, boxMaxY).toConst();
        const clippedRGB = max(
          vec3(0.0),
          ycocgToRGB(clippedY).div(max(prevKS, float(0.05))),
        ).toConst();
        const clippedT = clamp(prev.a, minT, maxT).toConst();

        const imcLiveMotion = u.uLocalInCloud.mul(0.18);
        const baseAlpha = mix(float(0.87), float(0.68), max(u.uMotionFactor, imcLiveMotion));
        const edgeAlpha = baseAlpha.mul(mix(float(1.0), float(0.26), isFgDepthEdge));
        const temporalAlpha = edgeAlpha.mul(fgBypass).toConst();

        result.assign(
          vec4(
            mix(denoisedCurr.rgb, clippedRGB, temporalAlpha),
            mix(denoisedCurr.a, clippedT, temporalAlpha),
          ),
        );
      });
    });

    return result;
  });

  resolveMaterial.contextNode = sharedContext;
  resolveMaterial.fragmentNode = resolveFn();
  resolveMaterial.needsUpdate = true;
}
