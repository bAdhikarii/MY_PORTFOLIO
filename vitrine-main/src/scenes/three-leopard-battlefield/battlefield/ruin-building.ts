import type { DisposableBag } from '@engine/core/disposable';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  attribute,
  clamp,
  cos,
  exp,
  float,
  floor,
  fract,
  length,
  min,
  mix,
  mx_fractal_noise_float,
  normalWorld,
  positionWorld,
  sin,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { extractGlbGeometry } from '../assets';
import { SIDEWALK_Y } from '../config/constants';
import type { LoadedBattlefieldAssets, SceneSharedUniforms } from '../types';

export interface RuinBuildingResult {
  readonly ruinGroup: THREE.Group;
  readonly ruinWallMesh: THREE.Mesh;
  readonly ruinHearthGrp: THREE.Group;
  readonly emberBedMat: THREE.MeshStandardNodeMaterial;
}

export function buildRuinBuilding(
  scene: THREE.Scene,
  assets: LoadedBattlefieldAssets,
  uniforms: SceneSharedUniforms,
  rustedSteelMat: THREE.Material,
  disposables: DisposableBag,
): RuinBuildingResult {
  const { loadedGlb, masonryPBR, concretePBR } = assets;
  const { uTime, uRuinFirePos, uFireStrength, uMuzzlePos, uMuzzleFlash, uExplPos, uExplFlash } =
    uniforms;

  const ruinMasonryMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalWorld;
    const ao = attribute('aAo', 'float');
    const wear = attribute('aWear', 'float');

    const triW = abs(nw);
    const triSum = triW.x.add(triW.y).add(triW.z).add(0.0001);
    const wx = triW.x.div(triSum);
    const wy = triW.y.div(triSum);
    const wz = triW.z.div(triSum);

    const masX = texture(masonryPBR.map, vec2(wp.z, wp.y).mul(0.56)).rgb;
    const masY = texture(concretePBR.map, vec2(wp.x, wp.z).mul(0.75)).rgb;
    const masZ = texture(masonryPBR.map, vec2(wp.x, wp.y).mul(0.56)).rgb;
    const masTri = masX.mul(wx).add(masY.mul(wy)).add(masZ.mul(wz));

    const concX = texture(concretePBR.map, vec2(wp.z, wp.y).mul(0.72)).rgb;
    const concZ = texture(concretePBR.map, vec2(wp.x, wp.y).mul(0.72)).rgb;
    const concTri = concX.mul(wx).add(masY.mul(wy)).add(concZ.mul(wz));

    const fineGrit = mx_fractal_noise_float(wp.mul(14.5), 2, 2.2, 0.56).mul(0.5).add(0.5);
    const medGrit = mx_fractal_noise_float(wp.mul(4.8), 2, 2.1, 0.52).mul(0.5).add(0.5);
    const macroPatch = mx_fractal_noise_float(wp.mul(0.72).add(vec3(1.3, 0.5, -2.1)), 2, 2.05, 0.5)
      .mul(0.5)
      .add(0.5);
    const rainStreaks = mx_fractal_noise_float(
      vec3(wp.x.mul(5.2), wp.y.mul(0.65), wp.z.mul(5.2)),
      2,
      2.05,
      0.52,
    )
      .mul(0.5)
      .add(0.5);

    const courseCoordY = wp.y.mul(17.92);
    const courseRow = floor(courseCoordY);
    const courseFracY = fract(courseCoordY);
    const horizCoord = wp.x.mul(wz).add(wp.z.mul(wx));
    const headCoord = horizCoord.mul(6.82).add(courseRow.mul(0.5));
    const headFrac = fract(headCoord);
    const bedMortar = float(1.0).sub(
      smoothstep(float(0.06), float(0.16), min(courseFracY, float(1.0).sub(courseFracY))),
    );
    const headMortar = float(1.0).sub(
      smoothstep(float(0.04), float(0.11), min(headFrac, float(1.0).sub(headFrac))),
    );
    const mortarRecess = clamp(bedMortar.add(headMortar.mul(0.85)), float(0), float(1)).mul(
      float(1.0).sub(wy),
    );

    const plasterField = macroPatch
      .add(medGrit.sub(0.5).mul(0.28))
      .sub(smoothstep(float(0.38), float(0.8), wear).mul(0.32));
    const plasterMask = smoothstep(float(0.52), float(0.57), plasterField).mul(
      float(1.0).sub(wy.mul(0.82)),
    );
    const plasterEdgeLip = smoothstep(float(0.49), float(0.54), plasterField)
      .mul(float(1.0).sub(plasterMask))
      .mul(float(1.0).sub(wy));
    const exposedBrickMask = float(1.0)
      .sub(plasterMask)
      .mul(float(1.0).sub(wy.mul(0.92)));

    const brickCol = masTri
      .mul(vec3(0.66, 0.54, 0.48))
      .mul(mix(float(0.72), float(1.14), fineGrit))
      .mul(float(1.0).sub(mortarRecess.mul(0.42)));
    const plasterConcrete = concTri
      .mul(vec3(0.44, 0.44, 0.46))
      .mul(mix(float(0.76), float(1.14), fineGrit.mul(0.6).add(medGrit.mul(0.4))))
      .mul(mix(float(0.74), float(1.06), rainStreaks));
    const brokenSlabConcrete = concTri
      .mul(vec3(0.42, 0.43, 0.45))
      .mul(mix(float(0.78), float(1.14), fineGrit));

    let col = mix(brickCol, plasterConcrete, plasterMask);
    col = mix(col, vec3(0.54, 0.51, 0.46), plasterEdgeLip.mul(0.75));
    col = mix(col, brokenSlabConcrete, smoothstep(float(0.62), float(0.88), wy));

    const baseDamp = smoothstep(float(0.08), float(1.25), wp.y).oneMinus().mul(0.44);
    const fireSoot = exp(length(wp.sub(uRuinFirePos)).mul(-0.62)).mul(0.4);
    const rainDark = smoothstep(float(0.2), float(0.55), rainStreaks).oneMinus().mul(0.24);
    col = col
      .mul(mix(float(0.26), float(1.08), ao))
      .mul(float(1.0).sub(clamp(baseDamp.add(fireSoot).add(rainDark), float(0), float(0.6))));

    const ruinGlow = exp(length(wp.sub(uRuinFirePos)).mul(-0.58)).mul(uFireStrength);
    const muzzleBounce = exp(length(wp.sub(uMuzzlePos)).mul(-0.28)).mul(uMuzzleFlash);
    const explBounce = exp(length(wp.sub(uExplPos)).mul(-0.48)).mul(uExplFlash);
    col = col
      .add(vec3(1.0, 0.4, 0.1).mul(ruinGlow.mul(0.11)))
      .add(vec3(1.0, 0.72, 0.34).mul(muzzleBounce.mul(0.24)))
      .add(vec3(1.0, 0.46, 0.12).mul(explBounce.mul(0.2)));

    ruinMasonryMat.colorNode = col;
    ruinMasonryMat.roughnessNode = clamp(
      mix(float(0.82), float(0.97), fineGrit).add(mortarRecess.mul(0.12)).sub(baseDamp.mul(0.18)),
      float(0.68),
      float(0.98),
    );
    const wallRelief = fineGrit
      .mul(0.34)
      .add(medGrit.mul(0.18))
      .sub(mortarRecess.mul(exposedBrickMask).mul(0.68))
      .add(plasterMask.mul(0.42));
    ruinMasonryMat.normalNode = proceduralBumpNormal(wallRelief, 0.028);
  }

  const ruinGroup = new THREE.Group();
  ruinGroup.name = 'RuinedCornerBuilding';
  // Blender corner maps Wing A to +Z and Wing B to +X when rotated Y by +PI/2.
  ruinGroup.position.set(-5.85, SIDEWALK_Y - 0.02, -5.65);
  ruinGroup.rotation.y = Math.PI / 2;
  const ruinWallMesh = new THREE.Mesh(
    extractGlbGeometry(loadedGlb, 'RuinedBuildingWall'),
    ruinMasonryMat,
  );
  ruinWallMesh.castShadow = true;
  ruinWallMesh.receiveShadow = true;
  ruinGroup.add(ruinWallMesh);

  const ruinRebarMesh = new THREE.Mesh(
    extractGlbGeometry(loadedGlb, 'RuinedBuildingRebar'),
    rustedSteelMat,
  );
  ruinRebarMesh.castShadow = true;
  ruinGroup.add(ruinRebarMesh);
  scene.add(ruinGroup);

  const emberBedMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.94,
      metalness: 0.04,
    }),
  );
  {
    const wp = positionWorld;
    const crackField = abs(
      mx_fractal_noise_float(vec3(wp.x.mul(9.5), wp.y.mul(8.0), wp.z.mul(9.5)), 2, 2.2, 0.55),
    );
    const emberCrevice = smoothstep(float(0.02), float(0.14), crackField).oneMinus();
    const pulse = sin(uTime.mul(4.8).add(wp.x.mul(7.0)))
      .mul(cos(uTime.mul(3.6).sub(wp.z.mul(6.5))))
      .mul(0.35)
      .add(0.65);
    const charBlack = vec3(0.032, 0.028, 0.026);
    const hotCrack = vec3(3.2, 0.65, 0.08).mul(emberCrevice).mul(pulse).mul(uFireStrength);
    emberBedMat.colorNode = charBlack;
    emberBedMat.emissiveNode = hotCrack;
  }

  const charredLogGeo = disposables.track(new THREE.CylinderGeometry(0.055, 0.068, 0.68, 12));
  const ruinHearthGrp = new THREE.Group();
  ruinHearthGrp.position.set(-3.45, SIDEWALK_Y + 0.04, -3.25);
  for (let li = 0; li < 6; li++) {
    const ang = (li / 6) * Math.PI * 2 + 0.3;
    const log = new THREE.Mesh(charredLogGeo, emberBedMat);
    log.position.set(Math.cos(ang) * 0.16, 0.06 + (li % 2) * 0.05, Math.sin(ang) * 0.16);
    log.rotation.set(Math.PI / 2 - 0.32 - (li % 3) * 0.1, ang, 0.25);
    log.castShadow = true;
    ruinHearthGrp.add(log);
  }
  scene.add(ruinHearthGrp);

  return { ruinGroup, ruinWallMesh, ruinHearthGrp, emberBedMat };
}
