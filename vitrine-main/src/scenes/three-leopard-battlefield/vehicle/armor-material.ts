import type { DisposableBag } from '@engine/core/disposable';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  attribute,
  clamp,
  exp,
  float,
  length,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { LoadedBattlefieldAssets, SceneSharedUniforms } from '../types';

export interface LeopardMaterials {
  readonly tankArmorMat: THREE.MeshStandardNodeMaterial;
  readonly tankGunMat: THREE.MeshStandardNodeMaterial;
  readonly tankDarkMetalMat: THREE.MeshStandardMaterial;
  readonly tankTrackMat: THREE.MeshStandardMaterial;
  readonly tankWheelMat: THREE.MeshStandardMaterial;
}

/**
 * 3D object-space Bundeswehr RAL 6031/8027/9021 Flecktarn CARC painted steel TSL material.
 */
export function createLeopardArmorNodeMaterial(
  isBarrel: boolean,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): THREE.MeshStandardNodeMaterial {
  const { uFirePos, uFireStrength, uMuzzlePos, uMuzzleFlash, uExplPos, uExplFlash } = uniforms;
  const mat = disposables.track(new THREE.MeshStandardNodeMaterial());
  const lp = positionLocal;
  const wp = positionWorld;
  const nw = normalize(normalWorld);
  const ao = attribute('aAo', 'float');
  const bakedWear = attribute('aWear', 'float');

  const camoScale = isBarrel ? float(0.95) : float(0.76);
  const nBrown = mx_fractal_noise_float(lp.mul(camoScale).add(vec3(1.7, 0.4, 3.1)), 3, 2.0, 0.5);
  const nBlack = mx_fractal_noise_float(
    lp.mul(camoScale.mul(1.22)).add(vec3(-4.2, 2.5, -1.9)),
    3,
    2.0,
    0.5,
  );
  const rhaGrain = mx_fractal_noise_float(lp.mul(18.5), 2, 2.18, 0.54).mul(0.5).add(0.5);
  const scratchNoise = mx_fractal_noise_float(
    vec3(lp.x.mul(36.0), lp.y.mul(14.0), lp.z.mul(36.0)),
    2,
    2.2,
    0.55,
  )
    .mul(0.5)
    .add(0.5);

  const bronzeGreen = vec3(0.056, 0.088, 0.044);
  const leatherBrown = vec3(0.114, 0.058, 0.028);
  const tarBlack = vec3(0.015, 0.018, 0.02);

  const brownMask = smoothstep(float(0.01), float(0.085), nBrown);
  const blackMask = smoothstep(float(0.11), float(0.19), nBlack);

  let armorCol = mix(bronzeGreen, leatherBrown, brownMask);
  armorCol = mix(armorCol, tarBlack, blackMask);
  armorCol = armorCol.mul(mix(float(0.88), float(1.12), rhaGrain));

  const edgeWear = clamp(
    smoothstep(float(0.46), float(0.86), bakedWear)
      .mul(mix(float(0.45), float(1.0), smoothstep(float(0.44), float(0.8), scratchNoise)))
      .mul(isBarrel ? 0.38 : 0.62),
    float(0),
    float(0.68),
  );
  const bareSteel = vec3(0.28, 0.31, 0.35);
  armorCol = mix(armorCol, bareSteel, edgeWear);

  const aoDark = mix(float(0.28), float(1.08), ao);
  const dustNoise = mx_fractal_noise_float(wp.mul(3.4), 2, 2.1, 0.5).mul(0.5).add(0.5);
  const splatterNoise = mx_fractal_noise_float(wp.mul(11.5), 2, 2.2, 0.54).mul(0.5).add(0.5);
  const mudSplatter = isBarrel
    ? float(0.0)
    : smoothstep(float(0.12), float(0.76), wp.y)
        .oneMinus()
        .mul(mix(float(0.24), float(0.72), dustNoise.mul(0.55).add(splatterNoise.mul(0.45))));
  const oilStreakNoise = mx_fractal_noise_float(
    vec3(lp.x.mul(14.0), lp.y.mul(4.5), lp.z.mul(3.2)),
    2,
    2.1,
    0.52,
  )
    .mul(0.5)
    .add(0.5);
  const engineSoot = isBarrel
    ? float(0.0)
    : smoothstep(float(-2.35), float(-0.75), lp.z)
        .oneMinus()
        .mul(smoothstep(float(0.25), float(0.85), nw.y))
        .mul(mix(float(0.35), float(0.82), oilStreakNoise));

  let col = armorCol.mul(aoDark);
  col = mix(col, vec3(0.115, 0.096, 0.078), mudSplatter.mul(0.78));
  col = mix(col, vec3(0.022, 0.024, 0.026), engineSoot);

  if (isBarrel) {
    const muzzleSoot = smoothstep(float(3.15), float(3.74), lp.z)
      .mul(mix(float(0.65), float(1.0), oilStreakNoise))
      .mul(0.72);
    col = mix(col, vec3(0.026, 0.028, 0.032), muzzleSoot);
  }

  const drumCatch = exp(length(wp.sub(uFirePos)).mul(-0.44))
    .mul(uFireStrength)
    .mul(0.16);
  const muzzleCatch = exp(length(wp.sub(uMuzzlePos)).mul(-0.26))
    .mul(uMuzzleFlash)
    .mul(0.42);
  const explCatch = exp(length(wp.sub(uExplPos)).mul(-0.46))
    .mul(uExplFlash)
    .mul(0.36);
  col = col
    .add(vec3(1.0, 0.44, 0.12).mul(drumCatch))
    .add(vec3(1.0, 0.76, 0.38).mul(muzzleCatch))
    .add(vec3(1.0, 0.48, 0.14).mul(explCatch));

  const topDamp = smoothstep(float(0.45), float(0.94), nw.y);
  mat.colorNode = col;
  mat.metalnessNode = mix(float(isBarrel ? 0.3 : 0.18), float(0.78), edgeWear);
  mat.roughnessNode = clamp(
    mix(float(isBarrel ? 0.58 : 0.72), float(0.5), topDamp.mul(0.48))
      .sub(edgeWear.mul(0.34))
      .sub(engineSoot.mul(0.18))
      .add(rhaGrain.sub(0.5).mul(0.08))
      .add(mudSplatter.mul(0.24)),
    float(0.26),
    float(0.94),
  );
  mat.normalNode = proceduralBumpNormal(
    rhaGrain.mul(0.78).add(scratchNoise.mul(0.22)),
    isBarrel ? 0.0022 : 0.0028,
  );
  return mat;
}

export function createLeopardMaterials(
  assets: LoadedBattlefieldAssets,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): LeopardMaterials {
  const { natoArmorPBR, rustedSteelPBR } = assets;

  const tankArmorMat = createLeopardArmorNodeMaterial(false, uniforms, disposables);
  const tankGunMat = createLeopardArmorNodeMaterial(true, uniforms, disposables);

  const tankDarkMetalMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: rustedSteelPBR.map,
      normalMap: rustedSteelPBR.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: '#343a40',
      roughness: 0.44,
      metalness: 0.72,
      vertexColors: true,
    }),
  );

  const tankTrackMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: rustedSteelPBR.map,
      normalMap: rustedSteelPBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      color: '#3a3733',
      roughness: 0.76,
      metalness: 0.42,
      vertexColors: true,
    }),
  );

  const tankWheelMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: natoArmorPBR.map,
      normalMap: natoArmorPBR.normalMap,
      color: '#50584a',
      roughness: 0.6,
      metalness: 0.34,
      vertexColors: true,
    }),
  );

  return { tankArmorMat, tankGunMat, tankDarkMetalMat, tankTrackMat, tankWheelMat };
}
