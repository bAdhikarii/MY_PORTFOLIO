import type { DisposableBag } from '@engine/core/disposable';
import {
  attribute,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { WATER_Y } from '../geometry/slab-math';
import type { LoadedSnowyRiverAssets, SharedRiverUniforms } from '../types';
import { createFastCausticFiligree, sampleTriplanar } from './uniforms';

export interface DioramaStoneTimberMaterials {
  antiqueBrassMat: THREE.MeshStandardMaterial;
  clayTileMat: THREE.MeshStandardMaterial;
  cottageWindowGlowMat: THREE.MeshStandardMaterial;
  pierTimberMat: THREE.MeshStandardNodeMaterial;
  pierPilingMat: THREE.MeshStandardNodeMaterial;
  carvedGraniteMat: THREE.MeshStandardNodeMaterial;
  forgedIronMat: THREE.MeshStandardMaterial;
  ropeHempMat: THREE.MeshStandardMaterial;
  splitWoodMat: THREE.MeshStandardMaterial;
  shorelineBoulderMat: THREE.MeshStandardNodeMaterial;
  riverbedStoneMat: THREE.MeshStandardNodeMaterial;
  stoneLanternGraniteMat: THREE.MeshStandardNodeMaterial;
}

export function createDioramaStoneTimberMaterials(
  assets: LoadedSnowyRiverAssets,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): DioramaStoneTimberMaterials {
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
  const { clayTileWebP, cottageWindowTex, cedarWebP, graniteWebP } = assets;

  const antiqueBrassMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#c29b54',
      roughness: 0.28,
      metalness: 0.88,
    }),
  );

  const clayTileMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: clayTileWebP.map,
      normalMap: clayTileWebP.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: clayTileWebP.armMap,
      aoMap: clayTileWebP.armMap,
      roughness: 0.88,
      metalness: 0.04,
      vertexColors: true,
      side: THREE.DoubleSide,
    }),
  );

  const cottageWindowGlowMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: cottageWindowTex,
      emissiveMap: cottageWindowTex,
      emissive: new THREE.Color('#ff9d3b'),
      emissiveIntensity: 2.35,
      roughness: 0.42,
    }),
  );

  const pierTimberMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: cedarWebP.normalMap,
      normalScale: new THREE.Vector2(1.32, 1.32),
      roughnessMap: cedarWebP.armMap,
      roughness: 0.78,
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const woodRaw = texture(cedarWebP.map, uv()).rgb.mul(1.12);
    const n3 = mx_fractal_noise_float(wp.mul(3.8), 3, 2.05, 0.5).mul(0.5).add(0.5);
    const nWeather = mx_fractal_noise_float(wp.mul(8.5), 2, 2.1, 0.5).mul(0.5).add(0.5);
    const wood = woodRaw.mul(mix(float(0.84), float(1.14), nWeather));
    const dampMoss = smoothstep(float(WATER_Y + 0.14), float(WATER_Y + 0.52), wp.y)
      .oneMinus()
      .mul(smoothstep(float(0.45), float(0.82), n3));
    const weatheredWood = mix(wood, vec3(0.08, 0.14, 0.07), dampMoss.mul(0.38));
    const plankFrost = smoothstep(float(0.78), float(0.95), nw.y)
      .mul(smoothstep(float(0.44), float(0.76), n3))
      .mul(uSnowCoverage)
      .mul(0.76);
    pierTimberMat.colorNode = mix(weatheredWood, uSnowTint, plankFrost);
  }

  const pierPilingMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: cedarWebP.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.74,
      metalness: 0.04,
    }),
  );
  {
    const wp = positionWorld;
    const wood = texture(cedarWebP.map, uv()).rgb.mul(0.82);
    const nMoss = mx_fractal_noise_float(wp.mul(9.5), 2, 2.0, 0.5).mul(0.5).add(0.5);
    const pilingWaterVis = smoothstep(float(0.02), float(0.18), uWaterFill);
    const wetMask = float(1.0).sub(
      smoothstep(uWetHighWater.sub(0.26), uWetHighWater.add(0.04), wp.y),
    );
    const mossBand = smoothstep(float(WATER_Y - 0.14), float(WATER_Y + 0.06), wp.y)
      .mul(float(1.0).sub(smoothstep(float(WATER_Y + 0.14), float(WATER_Y + 0.28), wp.y)))
      .mul(smoothstep(float(0.42), float(0.78), nMoss));
    const wetWood = mix(wood, wood.mul(0.32), wetMask.mul(0.9));
    const pilingCaustics = createFastCausticFiligree(
      uTime,
      wp,
      normalize(normalWorld),
      uWaterLevel.sub(0.015),
      2.1,
      3.2,
      0.28,
    );
    const pilingFoam = exp(pow(wp.y.sub(uWaterLevel).div(0.032), float(2.0)).negate())
      .mul(smoothstep(float(0.36), float(0.76), nMoss))
      .mul(float(0.28).add(uWaterSurge.mul(0.45)))
      .mul(pilingWaterVis);
    const basePiling = mix(wetWood, vec3(0.08, 0.22, 0.09), mossBand.mul(0.78)).add(
      pilingCaustics
        .mul(vec3(0.42, 0.96, 0.88))
        .mul(0.78)
        .mul(pilingWaterVis),
    );
    pierPilingMat.colorNode = mix(basePiling, vec3(0.82, 0.94, 0.96), pilingFoam);
    pierPilingMat.roughnessNode = mix(float(0.78), float(0.14), wetMask.mul(0.92));
  }

  const carvedGraniteMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: graniteWebP.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: graniteWebP.armMap,
      roughness: 0.8,
      metalness: 0.04,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const tex = sampleTriplanar(graniteWebP.map, wp, nw, 1.15);
    const n3 = mx_fractal_noise_float(wp.mul(6.0), 2, 2.0, 0.5).mul(0.5).add(0.5);
    const dust = smoothstep(float(0.78), float(0.95), nw.y).mul(n3).mul(0.35).mul(uSnowCoverage);
    carvedGraniteMat.colorNode = mix(tex, uSnowTint, dust);
  }

  const forgedIronMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#22262c',
      roughness: 0.36,
      metalness: 0.86,
    }),
  );

  const ropeHempMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#9c7e52',
      roughness: 0.88,
      metalness: 0.0,
    }),
  );

  const splitWoodMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: cedarWebP.map,
      normalMap: cedarWebP.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      color: '#a8865c',
      roughness: 0.86,
      metalness: 0.0,
    }),
  );

  const shorelineBoulderMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: graniteWebP.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.76,
      metalness: 0.05,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.05));
    const rockTex = texture(graniteWebP.map, uv()).rgb;
    const nMacro = sin(wp.x.mul(2.1).add(wp.z.mul(1.7)))
      .mul(cos(wp.z.mul(2.3).sub(wp.y.mul(1.9))))
      .mul(0.5)
      .add(0.5);
    const nFine = sin(wp.x.mul(7.4).sub(wp.z.mul(6.1)))
      .mul(cos(wp.y.mul(8.2).add(wp.x.mul(4.3))))
      .mul(0.5)
      .add(0.5);
    const cleavageStep = sin(wp.y.mul(24.0).add(nMacro.mul(3.2)))
      .mul(0.5)
      .add(0.5);

    const rockWaterVis = smoothstep(float(0.02), float(0.18), uWaterFill);
    const wetMask = float(1.0).sub(
      smoothstep(uWetHighWater.sub(0.26), uWetHighWater.add(0.06), wp.y),
    );
    const rockCaustics = createFastCausticFiligree(
      uTime,
      wp,
      nw,
      uWaterLevel.sub(0.015),
      2.05,
      2.3,
      0.08,
    );
    const rLanternPool = clamp(
      exp(length(wp.sub(uLanternPos)).mul(-0.56)).add(
        exp(length(wp.sub(uPierLanternPos)).mul(-0.58)),
      ),
      float(0),
      float(1.15),
    );
    const rCausticTint = mix(
      vec3(0.44, 0.94, 0.88),
      uLanternColor.mul(1.16),
      clamp(rLanternPool.mul(0.72), float(0), float(0.8)),
    );
    const rMoonPool = exp(length(vec2(wp.x.sub(0.35), wp.z.sub(2.2))).mul(-0.2))
      .mul(0.7)
      .add(0.24);
    const dryMineral = rockTex.mul(vec3(1.38, 1.32, 1.24));
    const wetRock = mix(dryMineral, dryMineral.mul(vec3(0.2, 0.29, 0.31)), wetMask.mul(0.9)).mul(
      mix(float(0.84), float(1.16), cleavageStep),
    );
    const mossCrevice = smoothstep(float(0.54), float(0.84), nMacro)
      .mul(smoothstep(float(0.22), float(0.78), nw.y))
      .mul(smoothstep(float(WATER_Y - 0.15), float(WATER_Y + 0.45), wp.y));
    const mossedRock = mix(wetRock, vec3(0.12, 0.26, 0.08), mossCrevice.mul(0.58));
    const snowMask = smoothstep(
      float(0.74).sub(uSnowCoverage.mul(0.08)),
      float(0.9),
      nw.y.add(nMacro.sub(0.5).mul(0.22)),
    ).mul(smoothstep(float(WATER_Y + 0.24), float(WATER_Y + 0.48), wp.y));

    const giRock = uLanternColor
      .mul(
        exp(length(wp.sub(uCottageLightPos)).mul(-0.65))
          .mul(0.2)
          .add(exp(length(wp.sub(uPierLanternPos)).mul(-0.7)).mul(0.2)),
      )
      .mul(uLanternStrength);
    const rockFoam = exp(
      pow(wp.y.sub(uWaterLevel).div(float(0.032).add(uWaterSurge.mul(0.03))), float(2.0)).negate(),
    )
      .mul(smoothstep(float(0.34), float(0.76), nFine))
      .mul(float(0.24).add(uWaterSurge.mul(0.45)))
      .mul(rockWaterVis);

    const boulderBaseCol = mix(
      mossedRock,
      uSnowTint,
      clamp(snowMask.mul(0.88), float(0), float(0.9)),
    )
      .mul(vAo)
      .add(
        rockCaustics
          .mul(rCausticTint)
          .mul(rMoonPool.add(rLanternPool.mul(0.7)).mul(0.68))
          .mul(rockWaterVis),
      )
      .add(giRock);
    shorelineBoulderMat.colorNode = mix(boulderBaseCol, vec3(0.82, 0.94, 0.96), rockFoam);
    const submergedRockMask = smoothstep(uWaterLevel.sub(0.12), uWaterLevel.add(0.02), wp.y)
      .oneMinus()
      .mul(rockWaterVis);
    const rockRoughBase = mix(float(0.8), float(0.16), wetMask.mul(0.92));
    shorelineBoulderMat.roughnessNode = mix(
      mix(rockRoughBase, float(0.86), submergedRockMask),
      float(0.88),
      snowMask,
    );
  }

  const riverbedStoneMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: graniteWebP.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughness: 0.84,
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.05));
    const tex = sampleTriplanar(graniteWebP.map, wp, nw, 1.85);
    const stoneVar = sin(wp.x.mul(3.15).add(wp.z.mul(2.45)))
      .mul(cos(wp.z.mul(3.6).sub(wp.x.mul(2.15))))
      .mul(0.5)
      .add(0.5);
    const mossCap = smoothstep(float(0.45), float(0.86), nw.y).mul(
      smoothstep(float(0.52), float(0.8), stoneVar),
    );
    const stoneWaterVis = smoothstep(float(0.02), float(0.18), uWaterFill);
    const caustics = createFastCausticFiligree(
      uTime,
      wp,
      nw,
      uWaterLevel.sub(0.015),
      2.1,
      2.4,
      0.08,
    );
    const subDepth = max(uWaterLevel.sub(wp.y), float(0));
    const depthTrans = exp(subDepth.negate().div(float(2.2)));
    const bLantern1 = exp(length(wp.sub(uLanternPos)).mul(-0.54));
    const bLantern2 = exp(length(wp.sub(uPierLanternPos)).mul(-0.58));
    const lPool = clamp(bLantern1.mul(1.08).add(bLantern2.mul(0.88)), float(0), float(1.25));
    const mPool = exp(length(vec2(wp.x.sub(0.35), wp.z.sub(2.4))).mul(-0.18))
      .mul(0.74)
      .add(0.28);
    const warmPool = uLanternColor
      .mul(bLantern1.mul(0.42).add(bLantern2.mul(0.34)))
      .mul(uLanternStrength);
    const cTint = mix(
      vec3(0.46, 0.96, 0.9),
      uLanternColor.mul(1.16),
      clamp(lPool.mul(0.68), float(0), float(0.78)),
    );
    const slateCobble = tex.mul(vec3(0.28, 0.36, 0.38));
    const warmGranite = tex.mul(vec3(0.46, 0.42, 0.34));
    const mineralBase = mix(
      slateCobble,
      warmGranite,
      smoothstep(float(0.28), float(0.74), stoneVar),
    );
    const withMoss = mix(mineralBase, vec3(0.09, 0.24, 0.14), mossCap.mul(0.55));
    const liveSub = smoothstep(uWaterLevel.sub(0.03), uWaterLevel.add(0.03), wp.y)
      .oneMinus()
      .mul(stoneWaterVis);
    const wetStoneMem = smoothstep(
      uWetHighWater.sub(0.2),
      uWetHighWater.add(0.08),
      wp.y,
    ).oneMinus();
    const exposedCobbleCol = mix(withMoss.mul(1.24), withMoss.mul(0.46), wetStoneMem);
    const submergedCobbleCol = mix(withMoss.mul(0.44), withMoss.mul(1.18), depthTrans);
    const stoneFoam = exp(
      pow(wp.y.sub(uWaterLevel).div(float(0.03).add(uWaterSurge.mul(0.03))), float(2.0)).negate(),
    )
      .mul(smoothstep(float(0.36), float(0.76), stoneVar))
      .mul(float(0.24).add(uWaterSurge.mul(0.45)))
      .mul(stoneWaterVis);
    const rockCol = mix(exposedCobbleCol, submergedCobbleCol, liveSub);
    const stoneAlbedoBounce = clamp(
      dot(withMoss, vec3(0.3, 0.45, 0.25))
        .mul(2.5)
        .add(0.32),
      float(0.3),
      float(1.2),
    );
    riverbedStoneMat.colorNode = mix(
      rockCol
        .mul(vAo)
        .add(warmPool.mul(0.3))
        .add(
          caustics
            .mul(cTint)
            .mul(mPool.add(lPool.mul(0.74)).mul(0.72).mul(stoneAlbedoBounce))
            .mul(stoneWaterVis),
        ),
      vec3(0.82, 0.94, 0.96),
      stoneFoam,
    );
    riverbedStoneMat.roughnessNode = mix(
      mix(float(0.78), float(0.14), wetStoneMem),
      float(0.86),
      liveSub,
    );
  }

  const stoneLanternGraniteMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: graniteWebP.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: graniteWebP.armMap,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.18,
    }),
  );
  {
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.05));
    const tex = texture(graniteWebP.map, uv()).rgb.mul(0.46).mul(vAo);
    stoneLanternGraniteMat.colorNode = tex;
  }

  return {
    antiqueBrassMat,
    clayTileMat,
    cottageWindowGlowMat,
    pierTimberMat,
    pierPilingMat,
    carvedGraniteMat,
    forgedIronMat,
    ropeHempMat,
    splitWoodMat,
    shorelineBoulderMat,
    riverbedStoneMat,
    stoneLanternGraniteMat,
  };
}
