import type { DisposableBag } from '@engine/core/disposable';
import { createAquariumSideWalls, createUnderwaterGodRays } from '@engine/three/volumetric-water';
import {
  abs,
  attribute,
  cameraPosition,
  clamp,
  cos,
  dot,
  float,
  max,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { sampleTerrainHeight, SLAB_CENTER_Z, WATER_Y } from '../geometry/slab-math';
import { getWaterPerimeterPaths } from '../geometry/terrain-slab';
import type { ActiveMoodPalette, SharedRiverUniforms } from '../types';

/** Shared 3D gravity swell evaluator locking water surface and cutaway walls 1:1. */
export function evalCoveSwellHeight(
  xz: THREE.Node<'vec2'>,
  uniforms: Pick<SharedRiverUniforms, 'uTime' | 'uWaterSurge'>,
): THREE.Node<'float'> {
  const tS = uniforms.uTime.mul(0.95);
  const w1 = sin(xz.x.mul(1.66).add(xz.y.mul(0.8)).add(tS.mul(1.45))).mul(0.52);
  const w2 = cos(xz.x.mul(-1.18).add(xz.y.mul(1.85)).sub(tS.mul(1.12))).mul(0.32);
  const w3 = sin(xz.x.mul(3.04).sub(xz.y.mul(2.68)).add(tS.mul(2.15))).mul(0.16);
  return w1
    .add(w2)
    .add(w3)
    .mul(float(0.014).add(uniforms.uWaterSurge.mul(0.028)));
}

export function createCutawayAquariumWalls(
  waterLayerGroup: THREE.Group,
  activePalette: ActiveMoodPalette,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
) {
  const { uTime, uWaterLevel, uWaterFill, uWaterDeep, uWaterShallow, uWaterTint } = uniforms;

  const aquariumWalls = createAquariumSideWalls(disposables, {
    paths: getWaterPerimeterPaths(220),
    waterY: WATER_Y,
    bottomY: (x, z) => sampleTerrainHeight(x, z) - 0.025,
    waveAmplitude: 0.014,
    waveFrequency: 1.45,
    waveSpeed: 0.95,
    shallowColor: activePalette.waterShallow,
    deepColor: activePalette.waterDeep,
    meniscusColor: '#bceef2',
    meniscusThickness: 0.008,
    causticColor: '#56c6c8',
    causticIntensity: 0.06,
    opacity: 0.12,
    highlightCorners: true,
  });
  aquariumWalls.mesh.renderOrder = 6;

  {
    const wallPos = aquariumWalls.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const wallUvs = aquariumWalls.mesh.geometry.attributes.uv as THREE.BufferAttribute;
    const bottomYs = new Float32Array(wallPos.count);
    for (let i = 0; i < wallPos.count; i += 2) {
      const y0 = wallPos.getY(i);
      const y1 = i + 1 < wallPos.count ? wallPos.getY(i + 1) : y0;
      const bY = wallUvs.getY(i) < 0.5 ? y0 : y1;
      bottomYs[i] = bY;
      if (i + 1 < wallPos.count) bottomYs[i + 1] = bY;
    }
    aquariumWalls.mesh.geometry.setAttribute('aBottomY', new THREE.BufferAttribute(bottomYs, 1));
    const aBotY = attribute('aBottomY', 'float');
    const aCornerD = attribute('aCornerDist', 'float');
    const vUvW = uv();

    const wallWave = evalCoveSwellHeight(vec2(positionLocal.x, positionLocal.z), uniforms);
    const dynTopY = max(aBotY, uWaterLevel.add(wallWave));
    aquariumWalls.material.positionNode = vec3(
      positionLocal.x,
      mix(aBotY, dynTopY, vUvW.y),
      positionLocal.z,
    );

    const wpW = positionWorld;
    const viewDirW = normalize(cameraPosition.sub(wpW));
    const nwW = normalize(normalWorld);
    const glassNdv = abs(dot(nwW, viewDirW));
    const glassFresnel = pow(float(1.0).sub(clamp(glassNdv, float(0.0), float(1.0))), float(3.0));

    const outwardXZ = normalize(vec3(wpW.x, float(0.0), wpW.z.sub(float(SLAB_CENTER_Z))));
    const isFrontWall = smoothstep(float(-0.15), float(0.18), dot(outwardXZ, viewDirW));

    // Pure alpha-blended optical glass avoids a second viewportSharedTexture copy in r187 WebGPU.
    const depthFrac = clamp(vUvW.y, float(0.0), float(1.0));
    const wallColHeight = max(uWaterLevel.sub(aBotY), float(0.08));
    const distFromTopM = float(1.0).sub(depthFrac).mul(wallColHeight);
    const wallDepthTint = mix(
      uWaterDeep.rgb.mul(0.88),
      uWaterShallow.rgb.mul(0.42),
      pow(depthFrac, float(0.85)),
    );
    const opticalWallBody = wallDepthTint.add(
      uWaterTint.rgb.mul(glassFresnel.mul(0.24).mul(isFrontWall)),
    );

    const meniscusCore = float(1.0).sub(smoothstep(float(0.0), float(0.01), distFromTopM));
    const meniscusSub = float(1.0)
      .sub(smoothstep(float(0.0), float(0.032), distFromTopM))
      .mul(0.14);

    const cornerLine = float(1.0)
      .sub(smoothstep(float(0.0), float(0.014), aCornerD))
      .mul(smoothstep(float(0.01), float(0.08), depthFrac))
      .mul(mix(float(0.18), float(1.0), isFrontWall));
    const bottomLip = float(1.0)
      .sub(smoothstep(float(0.0), float(0.022), depthFrac))
      .mul(0.08)
      .mul(isFrontWall);

    const wallShim = pow(
      sin(vUvW.x.mul(3.4).add(depthFrac.mul(2.2)).add(uTime.mul(0.85)))
        .mul(cos(vUvW.x.mul(2.1).sub(depthFrac.mul(1.8)).sub(uTime.mul(0.62))))
        .mul(0.5)
        .add(0.5),
      float(3.0),
    )
      .mul(depthFrac)
      .mul(0.09)
      .mul(isFrontWall);

    const meniscusCol = vec3(0.56, 0.86, 0.88);
    const cornerCol = vec3(0.42, 0.78, 0.82);
    const glassBase = opticalWallBody
      .add(uWaterShallow.rgb.mul(wallShim))
      .add(
        meniscusCol.mul(meniscusSub.mul(mix(float(0.32), float(1.0), isFrontWall)).add(bottomLip)),
      );
    const wallColor = mix(
      mix(glassBase, cornerCol, cornerLine.mul(0.38)),
      meniscusCol,
      meniscusCore.mul(mix(float(0.26), float(0.62), isFrontWall)),
    );

    const wallHeightVis = smoothstep(float(0.012), float(0.12), uWaterLevel.sub(aBotY)).mul(
      smoothstep(float(0.004), float(0.05), uWaterFill),
    );
    const frontAlpha = clamp(
      mix(float(0.19), float(0.08), depthFrac)
        .add(glassFresnel.mul(0.09))
        .add(meniscusCore.mul(0.36))
        .add(cornerLine.mul(0.24)),
      float(0.0),
      float(0.62),
    );
    const backAlpha = clamp(
      mix(float(0.1), float(0.045), depthFrac).add(meniscusCore.mul(0.18)).add(cornerLine.mul(0.1)),
      float(0.0),
      float(0.3),
    );
    const finalWallAlpha = mix(backAlpha, frontAlpha, isFrontWall).mul(wallHeightVis);

    aquariumWalls.material.colorNode = wallColor;
    aquariumWalls.material.opacityNode = finalWallAlpha;
  }
  waterLayerGroup.add(aquariumWalls.mesh);

  const underwaterGodRays = createUnderwaterGodRays(disposables, {
    bounds: [-4.4, 5.9, 0.8, 7.3],
    topY: WATER_Y - 0.04,
    bottomY: -2.05,
    sheetCount: 7,
    slant: [-0.62, 0.42],
    color: '#62bcc4',
    intensity: 0.028,
  });
  waterLayerGroup.add(underwaterGodRays.mesh);

  return { aquariumWalls, underwaterGodRays };
}
