import type { DisposableBag } from '@engine/core/disposable';
import {
  clamp,
  exp,
  float,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { HeroBoatMaterials } from '../geometry/hero-boat';
import type { LoadedSnowyRiverAssets, SharedRiverUniforms } from '../types';
import type { DioramaFoliageMaterials } from './diorama-foliage-materials';
import type { DioramaStoneTimberMaterials } from './diorama-stone-timber-materials';

export interface BoatRuntimeMaterials {
  heroBoatMaterials: HeroBoatMaterials;
  lanternPaperMat: THREE.MeshStandardMaterial;
  emberGlowMat: THREE.MeshStandardMaterial;
}

export function createBoatMaterials(
  assets: LoadedSnowyRiverAssets,
  foliageMats: DioramaFoliageMaterials,
  stoneTimberMats: DioramaStoneTimberMaterials,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): BoatRuntimeMaterials {
  const { cedarWebP, bambooWeavePBR, strawPBR, lanternTex } = assets;
  const {
    uSnowTint,
    uSnowCoverage,
    uWaterLevel,
    uWaterFill,
    uWetHighWater,
    uWaterSurge,
    uBoatInWater,
  } = uniforms;

  const cedarWoodMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: cedarWebP.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: cedarWebP.armMap,
      roughness: 0.6,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const wood = texture(cedarWebP.map, uv()).rgb.mul(1.15);
    const hullWaterVis = smoothstep(float(0.02), float(0.18), uWaterFill);
    const wetHull = float(1.0).sub(smoothstep(uWaterLevel.sub(0.02), uWaterLevel.add(0.24), wp.y));
    const wetHullMem = float(1.0).sub(
      smoothstep(uWetHighWater.sub(0.26), uWetHighWater.add(0.02), wp.y),
    );
    const activeWet = max(wetHull.mul(hullWaterVis), wetHullMem.mul(0.75));
    const dampWood = mix(wood, wood.mul(0.36), activeWet.mul(0.88));
    const hullMeniscus = exp(pow(wp.y.sub(uWaterLevel).div(0.026), float(2.0)).negate())
      .mul(float(0.26).add(uWaterSurge.mul(0.35)))
      .mul(hullWaterVis)
      .mul(uBoatInWater);
    const bowFrost = smoothstep(float(0.82), float(0.97), nw.y)
      .mul(smoothstep(uWaterLevel.add(0.18), uWaterLevel.add(0.34), wp.y))
      .mul(uSnowCoverage)
      .mul(0.46);
    cedarWoodMat.colorNode = mix(
      mix(dampWood, uSnowTint, bowFrost),
      vec3(0.84, 0.94, 0.97),
      hullMeniscus,
    );
    cedarWoodMat.roughnessNode = mix(float(0.56), float(0.14), activeWet.mul(0.92));
  }

  const darkTrimMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#1e140e',
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.14,
    }),
  );

  const bambooAwningMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: bambooWeavePBR.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.12,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const weave = texture(bambooWeavePBR.map, uv()).rgb.mul(0.85);
    const nPatch = mx_fractal_noise_float(wp.mul(4.8), 3, 2.0, 0.5).mul(0.5).add(0.5);
    const snowRoof = smoothstep(float(0.65), float(0.71), wp.y)
      .mul(smoothstep(float(0.46), float(0.76), nPatch))
      .mul(uSnowCoverage);
    bambooAwningMat.colorNode = mix(
      weave,
      uSnowTint,
      clamp(snowRoof.mul(0.48), float(0), float(0.52)),
    );
    bambooAwningMat.roughnessNode = float(0.96);
  }

  const strawCloakMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: strawPBR.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: strawPBR.roughnessMap,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  {
    const nw = normalize(normalWorld);
    const straw = texture(strawPBR.map, uv()).rgb;
    const frost = smoothstep(float(0.78), float(0.96), nw.y).mul(uSnowCoverage).mul(0.36);
    strawCloakMat.colorNode = mix(straw, uSnowTint, frost);
  }

  const bambooHatMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: bambooWeavePBR.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: bambooWeavePBR.roughnessMap,
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  {
    const nw = normalize(normalWorld);
    const cane = texture(bambooWeavePBR.map, uv()).rgb.mul(vec3(1.85, 1.62, 1.18));
    const frost = smoothstep(float(0.86), float(0.97), nw.y).mul(uSnowCoverage).mul(0.48);
    bambooHatMat.colorNode = mix(cane, uSnowTint, frost);
  }

  const lanternPaperMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: lanternTex,
      emissiveMap: lanternTex,
      emissive: new THREE.Color('#ff9d38'),
      emissiveIntensity: 4.0,
      roughness: 0.34,
    }),
  );

  const emberGlowMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#3b1106',
      emissive: new THREE.Color('#ff4a14'),
      emissiveIntensity: 3.6,
      roughness: 0.85,
    }),
  );

  const heroBoatMaterials: HeroBoatMaterials = {
    cedarWood: cedarWoodMat,
    darkTrimWood: darkTrimMat,
    forgedIron: stoneTimberMats.forgedIronMat,
    antiqueBrass: stoneTimberMats.antiqueBrassMat,
    bambooAwning: bambooAwningMat,
    indigoCurtain: disposables.track(
      new THREE.MeshStandardMaterial({ color: '#1b2b3d', roughness: 0.88, metalness: 0.02 }),
    ),
    strawCloak: strawCloakMat,
    bambooHat: bambooHatMat,
    bambooRod: disposables.track(
      new THREE.MeshStandardMaterial({ color: '#9c7d4b', roughness: 0.52, metalness: 0.04 }),
    ),
    lanternPaper: lanternPaperMat,
    ropeHemp: stoneTimberMats.ropeHempMat,
    celadonCeramic: disposables.track(
      new THREE.MeshStandardMaterial({ color: '#7ea196', roughness: 0.14, metalness: 0.06 }),
    ),
    lacquerTray: disposables.track(
      new THREE.MeshStandardMaterial({ color: '#24110c', roughness: 0.2, metalness: 0.08 }),
    ),
    clayBrazier: disposables.track(
      new THREE.MeshStandardMaterial({ color: '#613426', roughness: 0.9 }),
    ),
    emberGlow: emberGlowMat,
    crimsonSilk: disposables.track(
      new THREE.MeshStandardMaterial({ color: '#961c18', roughness: 0.62 }),
    ),
    snowPillow: foliageMats.snowPillowMat,
  };

  return { heroBoatMaterials, lanternPaperMat, emberGlowMat };
}
