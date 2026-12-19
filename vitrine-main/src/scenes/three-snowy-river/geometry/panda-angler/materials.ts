import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { PandaDisposableBag } from './loft-geometry';

export interface PandaAnglerMaterialSet {
  whiteFurMat: THREE.MeshStandardNodeMaterial;
  blackFurMat: THREE.MeshStandardNodeMaterial;
  eyeGlossMat: THREE.MeshPhysicalMaterial;
  eyeGlintMat: THREE.MeshStandardMaterial;
  noseMat: THREE.MeshPhysicalMaterial;
  pawPadMat: THREE.MeshStandardMaterial;
}

export function createPandaAnglerMaterials(
  disposables: PandaDisposableBag,
): PandaAnglerMaterialSet {
  const whiteFurMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const lp = positionLocal;
    const nw = normalize(normalWorld);
    const vd = normalize(cameraPosition.sub(wp));
    const rim = pow(float(1.0).sub(clamp(abs(dot(nw, vd)), float(0), float(1))), float(2.1));

    const fineFur = mx_fractal_noise_float(
      vec3(lp.x.mul(54.0), lp.y.mul(36.0), lp.z.mul(54.0)),
      3,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const tuftFur = mx_fractal_noise_float(lp.mul(20.0), 2, 2.0, 0.5).mul(0.5).add(0.5);

    const creamCore = vec3(0.85, 0.81, 0.74);
    const warmShadow = vec3(0.64, 0.59, 0.52);
    const velvetyRim = vec3(0.98, 0.92, 0.82);
    const baseFur = mix(warmShadow, creamCore, fineFur.mul(0.55).add(tuftFur.mul(0.45)));
    whiteFurMat.colorNode = mix(baseFur, velvetyRim, rim.mul(0.48));
    whiteFurMat.roughnessNode = mix(float(0.95), float(0.76), fineFur.mul(0.6).add(rim.mul(0.4)));
    whiteFurMat.normalNode = proceduralBumpNormal(fineFur.mul(0.72).add(tuftFur.mul(0.28)), 0.0072);
  }

  const blackFurMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const lp = positionLocal;
    const nw = normalize(normalWorld);
    const vd = normalize(cameraPosition.sub(wp));
    const rim = pow(float(1.0).sub(clamp(abs(dot(nw, vd)), float(0), float(1))), float(2.5));

    const fineFur = mx_fractal_noise_float(
      vec3(lp.x.mul(58.0), lp.y.mul(38.0), lp.z.mul(58.0)),
      3,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const tuftFur = mx_fractal_noise_float(lp.mul(22.0), 2, 2.0, 0.5).mul(0.5).add(0.5);

    const deepJet = vec3(0.011, 0.012, 0.016);
    const charcoalPlush = vec3(0.028, 0.03, 0.038);
    const rimSheen = vec3(0.078, 0.078, 0.09);
    const baseBlack = mix(deepJet, charcoalPlush, fineFur.mul(0.6).add(tuftFur.mul(0.4)));
    blackFurMat.colorNode = mix(baseBlack, rimSheen, rim.mul(0.36));
    blackFurMat.roughnessNode = mix(float(0.94), float(0.74), fineFur.mul(0.55).add(rim.mul(0.45)));
    blackFurMat.normalNode = proceduralBumpNormal(fineFur.mul(0.72).add(tuftFur.mul(0.28)), 0.0072);
  }

  const eyeGlossMat = disposables.track(
    new THREE.MeshPhysicalMaterial({
      color: '#040507',
      roughness: 0.03,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.0,
    }),
  );
  const eyeGlintMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#fff6e4',
      emissive: '#ffe4b4',
      emissiveIntensity: 0.95,
      roughness: 0.1,
    }),
  );
  const noseMat = disposables.track(
    new THREE.MeshPhysicalMaterial({
      color: '#14151a',
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
    }),
  );
  const pawPadMat = disposables.track(
    new THREE.MeshStandardMaterial({
      color: '#262328',
      roughness: 0.64,
      metalness: 0.02,
    }),
  );

  return {
    whiteFurMat,
    blackFurMat,
    eyeGlossMat,
    eyeGlintMat,
    noseMat,
    pawPadMat,
  };
}
