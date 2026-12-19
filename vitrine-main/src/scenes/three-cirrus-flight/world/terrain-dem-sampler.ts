import {
  abs,
  attribute,
  clamp,
  float,
  floor,
  Fn,
  max,
  mix,
  smoothstep,
  step,
  texture,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { CLIPMAP_HALF_CELLS, CLIPMAP_HOLE_HALF, OPEN_OCEAN_BED_Y } from './world-constants';

export interface TerrainShaderUniforms {
  readonly uElapsed: THREE.UniformNode<'float'>;
  readonly uCamXZ: THREE.UniformNode<'vec2'>;
  readonly uSunDir: THREE.UniformNode<'vec3'>;
  readonly uSunColor: THREE.UniformNode<'color'>;
  readonly uSkyColor: THREE.UniformNode<'color'>;
  readonly uRainWetness: THREE.UniformNode<'float'>;
  readonly uWindStrength: THREE.UniformNode<'float'>;
  readonly uLightningFlash: THREE.UniformNode<'float'>;
  readonly uBaseBounds: THREE.UniformNode<'vec4'>;
  readonly uDetailBounds: THREE.UniformNode<'vec4'>;
}

export interface TerrainDemSamplers {
  readonly computeDetailWeightTSL: (xz: THREE.Node<'vec2'>) => THREE.Node<'float'>;
  readonly sampleTerrainDemTSL: (xz: THREE.Node<'vec2'>) => THREE.Node<'vec4'>;
}

export function createTerrainDemSamplers(
  baseDemTex: THREE.DataTexture,
  detailDemTex: THREE.DataTexture,
  uBaseBounds: THREE.UniformNode<'vec4'>,
  uDetailBounds: THREE.UniformNode<'vec4'>,
): TerrainDemSamplers {
  const computeDetailWeightTSL = Fn(([xz]: [THREE.Node<'vec2'>]) => {
    const uvD = xz.sub(uDetailBounds.xy).mul(uDetailBounds.z);
    const centered = abs(uvD.sub(0.5)).mul(2.0);
    const edgeDist = max(centered.x, centered.y);
    const boxMask = smoothstep(float(0.8), float(0.985), edgeDist).oneMinus();
    return boxMask.mul(uDetailBounds.w);
  });

  const sampleTerrainDemTSL = Fn(([xz]: [THREE.Node<'vec2'>]) => {
    const uvBaseRaw = xz.sub(uBaseBounds.xy).mul(uBaseBounds.z);
    const uvBase = clamp(uvBaseRaw, vec2(0.0005), vec2(0.9995));
    const baseEdge = max(abs(uvBaseRaw.x.sub(0.5)), abs(uvBaseRaw.y.sub(0.5))).mul(2.0);
    const inBase = smoothstep(float(0.96), float(1.0), baseEdge).oneMinus();

    const baseRaw = texture(baseDemTex, uvBase).level(float(0));
    const oceanFallback = vec4(float(OPEN_OCEAN_BED_Y), float(0.0), float(0.0), float(0.0));
    const baseSample = mix(oceanFallback, baseRaw, inBase);

    const wDetail = computeDetailWeightTSL(xz);
    const uvDetail = clamp(xz.sub(uDetailBounds.xy).mul(uDetailBounds.z), vec2(0.001), vec2(0.999));
    const detailSample = texture(detailDemTex, uvDetail).level(float(0));

    const blended = mix(baseSample, detailSample, wDetail);
    const oceanSink = smoothstep(float(0.03), float(0.12), blended.w);
    const safeH = mix(float(OPEN_OCEAN_BED_Y), blended.x, oceanSink);
    return vec4(safeH, blended.y, blended.z, blended.w);
  });

  return { computeDetailWeightTSL, sampleTerrainDemTSL };
}

export function createTerrainPositionNode(
  uCamXZ: THREE.UniformNode<'vec2'>,
  sampleTerrainDemTSL: TerrainDemSamplers['sampleTerrainDemTSL'],
): THREE.Node<'vec3'> {
  return Fn(() => {
    const gPos = attribute('aGridPos', 'vec2');
    const meta = attribute('aRingMeta', 'vec4');
    const cellSize = meta.x;
    const morphEnable = meta.y;
    const trimType = meta.z;

    const snap2 = cellSize.mul(2.0);
    const ringOriginX = floor(uCamXZ.x.div(snap2)).mul(snap2);
    const ringOriginZ = floor(uCamXZ.y.div(snap2)).mul(snap2);

    const innerOriginX = floor(uCamXZ.x.div(cellSize)).mul(cellSize);
    const innerOriginZ = floor(uCamXZ.y.div(cellSize)).mul(cellSize);

    const shiftX = clamp(
      floor(innerOriginX.sub(ringOriginX).div(cellSize).add(0.5)),
      float(0.0),
      float(1.0),
    );
    const shiftZ = clamp(
      floor(innerOriginZ.sub(ringOriginZ).div(cellSize).add(0.5)),
      float(0.0),
      float(1.0),
    );

    const gx = gPos.x.toVar();
    const gz = gPos.y.toVar();

    const isHorizTrim = step(float(0.5), trimType).mul(step(trimType, float(1.5)));
    const isVertTrim = step(float(1.5), trimType);

    gz.addAssign(isHorizTrim.mul(mix(float(CLIPMAP_HOLE_HALF), float(-CLIPMAP_HOLE_HALF), shiftZ)));
    gx.addAssign(isVertTrim.mul(mix(float(CLIPMAP_HOLE_HALF), float(-CLIPMAP_HOLE_HALF), shiftX)));
    gz.addAssign(isVertTrim.mul(shiftZ));

    const edgeDist = max(abs(gx), abs(gz));
    const morph = smoothstep(
      float(CLIPMAP_HALF_CELLS * 0.72),
      float(CLIPMAP_HALF_CELLS),
      edgeDist,
    ).mul(morphEnable);

    const oddX = abs(gx.sub(floor(gx.mul(0.5)).mul(2.0)));
    const oddZ = abs(gz.sub(floor(gz.mul(0.5)).mul(2.0)));
    const morphedGX = gx.sub(oddX.mul(morph));
    const morphedGZ = gz.sub(oddZ.mul(morph));

    const wx = ringOriginX.add(morphedGX.mul(cellSize));
    const wz = ringOriginZ.add(morphedGZ.mul(cellSize));
    const dem = sampleTerrainDemTSL(vec2(wx, wz));

    return vec3(wx, dem.x, wz);
  })();
}
