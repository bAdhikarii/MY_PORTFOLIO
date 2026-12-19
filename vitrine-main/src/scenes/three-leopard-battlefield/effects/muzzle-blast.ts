import type { DisposableBag } from '@engine/core/disposable';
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
  positionWorld,
  pow,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { SceneSharedUniforms } from '../types';

export interface MuzzleBlastHandle {
  trigger: (muzzlePos: THREE.Vector3, muzzleDir: THREE.Vector3, showTracers: boolean) => void;
  hide: () => void;
  update: (dt: number) => void;
}

export function createMuzzleBlastSystem(
  muzzleAnchor: THREE.Object3D,
  muzzleLight: THREE.PointLight,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): MuzzleBlastHandle {
  const { uTime, uMuzzlePos, uMuzzleFlash, uMuzzleBlastAlpha } = uniforms;

  const muzzleBlastGroup = new THREE.Group();
  muzzleBlastGroup.visible = false;
  muzzleAnchor.add(muzzleBlastGroup);

  const createMuzzleFlameMat = (isCore: boolean) => {
    const m = disposables.track(
      new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const vUv = uv();
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnelSoft = pow(abs(dot(normalWorld, viewDir)), float(isCore ? 1.55 : 2.15));
    const axial = smoothstep(float(0.0), float(0.18), vUv.y).mul(
      smoothstep(float(0.16), float(1.0), vUv.y).oneMinus(),
    );
    const turb = mx_fractal_noise_float(
      vec3(vUv.x.mul(5.5), vUv.y.mul(4.5).sub(uTime.mul(18.0)), float(isCore ? 1.1 : 3.7)),
      2,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const heat = clamp(fresnelSoft.mul(axial).mul(turb.mul(0.85).add(0.45)), float(0), float(1));
    m.colorNode = isCore
      ? mix(vec3(4.8, 2.1, 0.45), vec3(9.2, 6.8, 3.2), heat)
      : mix(vec3(2.8, 0.72, 0.08), vec3(5.6, 2.4, 0.45), heat);
    m.opacityNode = heat.mul(uMuzzleBlastAlpha).mul(isCore ? 0.95 : 0.62);
    return m;
  };

  const fireballCoreMat = createMuzzleFlameMat(true);
  const fireballOuterMat = createMuzzleFlameMat(false);

  const jetConeGeo = disposables.track(new THREE.ConeGeometry(0.36, 2.95, 20, 6, true));
  jetConeGeo.rotateX(Math.PI / 2);
  jetConeGeo.translate(0, 0, 1.42);
  const jetConeMesh = new THREE.Mesh(jetConeGeo, fireballCoreMat);
  jetConeMesh.renderOrder = 13;
  muzzleBlastGroup.add(jetConeMesh);

  const outerSheathGeo = disposables.track(new THREE.ConeGeometry(0.72, 3.5, 20, 6, true));
  outerSheathGeo.rotateX(Math.PI / 2);
  outerSheathGeo.translate(0, 0, 1.65);
  const outerSheathMesh = new THREE.Mesh(outerSheathGeo, fireballOuterMat);
  outerSheathMesh.renderOrder = 13;
  muzzleBlastGroup.add(outerSheathMesh);

  const baffleGeo = disposables.track(new THREE.PlaneGeometry(1.85, 0.68, 1, 1));
  for (let bi = 0; bi < 6; bi++) {
    const fin = new THREE.Mesh(baffleGeo, bi < 2 ? fireballCoreMat : fireballOuterMat);
    fin.position.set(0, 0, 0.24 + (bi % 2) * 0.14);
    fin.rotation.z = bi * (Math.PI / 3) + 0.18;
    fin.rotation.y = (bi % 2 === 0 ? 1 : -1) * 0.22;
    fin.renderOrder = 13;
    muzzleBlastGroup.add(fin);
  }

  let muzzleBlastTimer = 0;

  const trigger = (muzzlePos: THREE.Vector3, muzzleDir: THREE.Vector3, showTracers: boolean) => {
    muzzleBlastTimer = 0.28;
    muzzleBlastGroup.visible = showTracers;
    muzzleBlastGroup.rotation.z = Math.random() * Math.PI * 2;
    muzzleLight.position.copy(muzzlePos).addScaledVector(muzzleDir, 0.85);
    muzzleLight.intensity = 158.0;
    uMuzzlePos.value.copy(muzzleLight.position);
    uMuzzleFlash.value = 1.0;
    uMuzzleBlastAlpha.value = 1.0;
  };

  const hide = () => {
    muzzleBlastGroup.visible = false;
  };

  const update = (dt: number) => {
    if (muzzleBlastTimer <= 0) return;
    muzzleBlastTimer = Math.max(0, muzzleBlastTimer - dt);
    const frac = muzzleBlastTimer / 0.28;
    const expand = 0.68 + (1.0 - frac) * 0.85;
    muzzleBlastGroup.scale.set(expand * 0.92, expand * 0.92, expand * 1.18);
    uMuzzleBlastAlpha.value = frac * frac;
    muzzleLight.intensity = 158.0 * (frac * frac);
    uMuzzleFlash.value = frac * frac;
    if (muzzleBlastTimer <= 0) {
      muzzleBlastGroup.visible = false;
      muzzleLight.intensity = 0;
      uMuzzleFlash.value = 0;
      uMuzzleBlastAlpha.value = 0;
    }
  };

  return { trigger, hide, update };
}
