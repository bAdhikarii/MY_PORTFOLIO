import type { DisposableBag } from '@engine/core/disposable';
import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { LoadedSnowyRiverAssets, SharedRiverUniforms } from '../types';
import { sampleTriplanar } from './uniforms';

export interface DioramaFoliageMaterials {
  snowPillowMat: THREE.MeshStandardNodeMaterial;
  barkMat: THREE.MeshStandardMaterial;
  spruceEvergreenMat: THREE.MeshStandardNodeMaterial;
  shorelineFernMat: THREE.MeshStandardNodeMaterial;
  icicleMat: THREE.MeshStandardNodeMaterial;
  shoreIceMat: THREE.MeshPhysicalMaterial;
  bambooCulmMat: THREE.MeshStandardMaterial;
  bambooLeafMat: THREE.MeshStandardNodeMaterial;
  bankScreeMat: THREE.MeshStandardNodeMaterial;
  sedgeBladeMat: THREE.MeshStandardNodeMaterial;
}

export function createDioramaFoliageMaterials(
  assets: LoadedSnowyRiverAssets,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): DioramaFoliageMaterials {
  const {
    uTime,
    uSnowTint,
    uSnowCoverage,
    uLanternColor,
    uPierLanternPos,
    uCottageLightPos,
    uLanternStrength,
  } = uniforms;
  const { snowMicroPBR, barkPBR, pineBoughWebP, fernFrondWebP, bambooCulmPBR, graniteWebP } =
    assets;

  const snowPillowMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: snowMicroPBR.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.84,
      metalness: 0.0,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const viewDirS = normalize(cameraPosition.sub(wp));
    const micro = sin(wp.x.mul(18.0).add(wp.z.mul(13.0)))
      .mul(cos(wp.z.mul(19.0).sub(wp.y.mul(15.0))))
      .mul(0.5)
      .add(0.5);
    const sparkle = smoothstep(
      float(0.88),
      float(0.98),
      sin(wp.x.mul(48.0).add(viewDirS.x.mul(9.0)).add(wp.z.mul(33.0)))
        .mul(cos(wp.z.mul(44.0).sub(viewDirS.z.mul(8.0)).sub(wp.x.mul(27.0))))
        .mul(0.5)
        .add(0.5),
    );
    const underTint = smoothstep(float(-0.2), float(0.65), nw.y);
    const sssSnow = mix(uSnowTint.rgb.mul(vec3(0.62, 0.74, 0.94)), uSnowTint.rgb, underTint);
    const giCottage = exp(length(wp.sub(uCottageLightPos)).mul(-0.66));
    const giPier = exp(length(wp.sub(uPierLanternPos)).mul(-0.72));
    const warmBounce = uLanternColor
      .mul(giCottage.mul(0.24).add(giPier.mul(0.22)))
      .mul(uLanternStrength);
    snowPillowMat.colorNode = sssSnow
      .mul(mix(float(0.9), float(1.08), micro))
      .add(vec3(0.9, 0.96, 1.0).mul(sparkle).mul(0.42))
      .add(warmBounce);
    snowPillowMat.roughnessNode = mix(float(0.86), float(0.22), sparkle.mul(0.75));
  }

  const barkMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: barkPBR.map,
      normalMap: barkPBR.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: barkPBR.roughnessMap,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );

  const spruceEvergreenMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: pineBoughWebP.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.78,
      metalness: 0.02,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const viewDirP = normalize(cameraPosition.sub(wp));
    const boughSample = texture(pineBoughWebP.map, uv());
    const n3 = sin(wp.x.mul(3.2).add(wp.y.mul(2.1)))
      .mul(cos(wp.z.mul(2.9).sub(wp.x.mul(1.7))))
      .mul(0.5)
      .add(0.5);
    const innerAO = mix(float(0.45), float(1.12), smoothstep(float(0.05), float(0.75), uv().y));
    const frostRim = pow(
      float(1.0).sub(clamp(abs(dot(nw, viewDirP)), float(0), float(1))),
      float(2.4),
    )
      .mul(smoothstep(float(0.32), float(0.92), uv().y))
      .mul(0.28);
    const pineWarmGI = uLanternColor
      .mul(exp(length(wp.sub(uCottageLightPos)).mul(-0.55)).mul(0.22))
      .mul(uLanternStrength);
    spruceEvergreenMat.colorNode = boughSample.rgb
      .mul(innerAO)
      .mul(mix(float(0.84), float(1.18), n3))
      .add(uSnowTint.mul(frostRim))
      .add(pineWarmGI);
    spruceEvergreenMat.opacityNode = boughSample.a;
  }

  const shorelineFernMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      normalMap: fernFrondWebP.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.68,
      metalness: 0.02,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
    }),
  );
  {
    const wp = positionWorld;
    const swayMask = pow(uv().y, float(1.5));
    const breeze = sin(uTime.mul(1.4).add(wp.x.mul(1.8)).add(wp.z.mul(1.5)))
      .mul(0.024)
      .mul(swayMask);
    shorelineFernMat.positionNode = vec3(
      positionLocal.x.add(breeze),
      positionLocal.y,
      positionLocal.z.add(breeze.mul(0.65)),
    );
    const fernSample = texture(fernFrondWebP.map, uv());
    const nVar = mx_fractal_noise_float(wp.mul(4.2), 2, 2.0, 0.5).mul(0.5).add(0.5);
    const tipFrost = smoothstep(float(0.68), float(0.98), uv().y).mul(uSnowCoverage).mul(0.26);
    const warmBounce = uLanternColor
      .mul(
        exp(length(wp.sub(uCottageLightPos)).mul(-0.62))
          .mul(0.18)
          .add(exp(length(wp.sub(uPierLanternPos)).mul(-0.68)).mul(0.18)),
      )
      .mul(uLanternStrength);
    const winterFern = fernSample.rgb
      .mul(vec3(0.48, 0.62, 0.42))
      .mul(mix(float(0.72), float(1.14), nVar));
    shorelineFernMat.colorNode = mix(winterFern, uSnowTint.mul(0.85), tipFrost).add(warmBounce);
    shorelineFernMat.opacityNode = fernSample.a;
  }

  const icicleMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.08,
      metalness: 0.04,
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const vd = normalize(cameraPosition.sub(wp));
    const fres = pow(float(1.0).sub(clamp(abs(dot(nw, vd)), float(0), float(1))), float(2.2));
    const tipFade = smoothstep(float(0.05), float(0.65), uv().y);
    icicleMat.colorNode = mix(vec3(0.46, 0.64, 0.78), vec3(0.76, 0.88, 0.96), fres);
    icicleMat.opacityNode = mix(float(0.14), float(0.42), fres).mul(tipFade.mul(0.65).add(0.35));
  }

  const shoreIceMat = disposables.track(
    new THREE.MeshPhysicalMaterial({
      color: '#a8cde0',
      emissive: '#162d3c',
      emissiveIntensity: 0.08,
      roughness: 0.05,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );

  const bambooCulmMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: bambooCulmPBR.map,
      normalMap: bambooCulmPBR.normalMap,
      roughnessMap: bambooCulmPBR.roughnessMap,
      roughness: 0.46,
    }),
  );
  const bambooLeafMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.58, side: THREE.DoubleSide }),
  );
  {
    const nw = normalize(normalWorld);
    const leafCol = mix(vec3(0.045, 0.115, 0.048), vec3(0.1, 0.2, 0.085), uv().y);
    const frost = smoothstep(float(0.76), float(0.95), nw.y).mul(uSnowCoverage).mul(0.24);
    bambooLeafMat.colorNode = mix(leafCol, uSnowTint, frost);
  }

  const bankScreeMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.82,
      metalness: 0.03,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const rockTex = sampleTriplanar(graniteWebP.map, wp, nw, 2.2);
    const nGrain = mx_fractal_noise_float(wp.mul(14.0), 2, 2.0, 0.5).mul(0.5).add(0.5);
    const graniteBase = mix(
      vec3(0.24, 0.22, 0.2),
      rockTex.mul(vec3(1.45, 1.38, 1.28)),
      float(0.65),
    ).mul(mix(float(0.84), float(1.16), nGrain));
    const topFrost = smoothstep(float(0.32), float(0.76), nw.y).mul(uSnowCoverage).mul(0.76);
    const giPe = uLanternColor
      .mul(
        exp(length(wp.sub(uCottageLightPos)).mul(-0.62))
          .mul(0.18)
          .add(exp(length(wp.sub(uPierLanternPos)).mul(-0.68)).mul(0.18)),
      )
      .mul(uLanternStrength);
    bankScreeMat.colorNode = mix(graniteBase, uSnowTint.mul(0.92), topFrost).add(giPe);
    bankScreeMat.roughnessNode = mix(float(0.78), float(0.88), topFrost);
    bankScreeMat.normalNode = proceduralBumpNormal(nGrain, 0.012);
  }

  const sedgeBladeMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.86, side: THREE.DoubleSide }),
  );
  sedgeBladeMat.colorNode = mix(vec3(0.14, 0.12, 0.08), vec3(0.32, 0.27, 0.18), uv().y);

  return {
    snowPillowMat,
    barkMat,
    spruceEvergreenMat,
    shorelineFernMat,
    icicleMat,
    shoreIceMat,
    bambooCulmMat,
    bambooLeafMat,
    bankScreeMat,
    sedgeBladeMat,
  };
}
