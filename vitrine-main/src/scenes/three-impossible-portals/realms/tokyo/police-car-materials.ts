import { abs, clamp, float, mix, positionLocal, smoothstep, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';

export interface PoliceCarMaterials {
  pandaBodyMat: THREE.MeshPhysicalNodeMaterial;
  whitePaintMat: THREE.MeshPhysicalMaterial;
  blackGlossMat: THREE.MeshPhysicalMaterial;
  matteTrimMat: THREE.MeshStandardMaterial;
  chromeMat: THREE.MeshStandardMaterial;
  alloyMat: THREE.MeshStandardMaterial;
  tireRubberMat: THREE.MeshStandardMaterial;
  brakeDiscMat: THREE.MeshStandardMaterial;
  tintedGlassMat: THREE.MeshPhysicalMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  drlAccentMat: THREE.MeshStandardMaterial;
  amberTurnMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  reverseLampMat: THREE.MeshStandardMaterial;
}

export function createPoliceCarMaterials(track: TrackDisposable): PoliceCarMaterials {
  const pandaBodyMat = track(
    new THREE.MeshPhysicalNodeMaterial({
      roughness: 0.26,
      metalness: 0.12,
      clearcoat: 0.68,
      clearcoatRoughness: 0.15,
    }),
  );
  {
    const lp = positionLocal;
    // Authentic Tokyo Crown patrol car black/white split:
    // Lower doors & rear quarters black up to y=0.55; front fender/bumper sweeps up to y=0.635
    // while keeping the sculpted upper hood center (|x| < 0.62, y > 0.68) crisp pearl white!
    const frontSweep = smoothstep(float(1.15), float(1.88), lp.z).mul(0.085);
    const rearSweep = smoothstep(float(-1.95), float(-1.35), lp.z).oneMinus().mul(0.045);
    const splitY = float(0.555).add(frontSweep).add(rearSweep);
    const isWhite = smoothstep(splitY.sub(0.008), splitY.add(0.008), lp.y);

    // Subtle dark panel shut-line darkening along vertical door seams (z = +0.78, -0.08, -0.95)
    const doorZone = smoothstep(float(0.28), float(0.32), lp.y).mul(
      smoothstep(float(0.68), float(0.75), abs(lp.x)),
    );
    const s1 = float(1.0).sub(smoothstep(float(0.004), float(0.012), abs(lp.z.sub(0.78))));
    const s2 = float(1.0).sub(smoothstep(float(0.004), float(0.012), abs(lp.z.add(0.08))));
    const s3 = float(1.0).sub(smoothstep(float(0.004), float(0.012), abs(lp.z.add(0.95))));
    const seamMask = clamp(s1.add(s2).add(s3), float(0), float(1)).mul(doorZone);

    const blackPaint = vec3(0.014, 0.017, 0.024);
    const whitePaint = vec3(0.48, 0.52, 0.58);
    const baseCol = mix(blackPaint, whitePaint, isWhite);
    pandaBodyMat.colorNode = mix(baseCol, vec3(0.03, 0.035, 0.045), seamMask.mul(0.76));
  }

  const whitePaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#a8b2c0',
      roughness: 0.26,
      metalness: 0.1,
      clearcoat: 0.68,
      clearcoatRoughness: 0.15,
    }),
  );

  const blackGlossMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#0e1117',
      roughness: 0.18,
      metalness: 0.15,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
    }),
  );

  const matteTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#161a21',
      roughness: 0.72,
      metalness: 0.12,
    }),
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#dbe2eb',
      roughness: 0.14,
      metalness: 0.94,
    }),
  );

  const alloyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#c4cdd8',
      roughness: 0.22,
      metalness: 0.86,
    }),
  );

  const tireRubberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#15171c',
      roughness: 0.86,
      metalness: 0.04,
    }),
  );

  const brakeDiscMat = track(
    new THREE.MeshStandardMaterial({
      color: '#7a828c',
      roughness: 0.42,
      metalness: 0.82,
    }),
  );

  const tintedGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#05080f',
      roughness: 0.06,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 0.52,
    }),
  );

  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff6e4',
      emissive: '#ffe4b4',
      emissiveIntensity: 2.25,
      roughness: 0.14,
    }),
  );

  const drlAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: '#e0f2ff',
      emissive: '#a8dcff',
      emissiveIntensity: 1.55,
      roughness: 0.14,
    }),
  );

  const amberTurnMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff9624',
      emissive: '#ff7810',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );

  const taillightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff283c',
      emissive: '#ff122a',
      emissiveIntensity: 1.55,
      roughness: 0.14,
    }),
  );

  const reverseLampMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d8e0e8',
      emissive: '#8fa4ba',
      emissiveIntensity: 0.45,
      roughness: 0.2,
    }),
  );

  return {
    pandaBodyMat,
    whitePaintMat,
    blackGlossMat,
    matteTrimMat,
    chromeMat,
    alloyMat,
    tireRubberMat,
    brakeDiscMat,
    tintedGlassMat,
    headlightMat,
    drlAccentMat,
    amberTurnMat,
    taillightMat,
    reverseLampMat,
  };
}
