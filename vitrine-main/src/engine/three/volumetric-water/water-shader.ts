import type { DisposableBag } from '@engine/core/disposable';
import {
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflector,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createUnderwaterCausticsNode } from './caustics';
import { createRippleSystem, evalSharedWaveHeight } from './ripple-system';
import type { VolumetricWaterSurfaceConfig, VolumetricWaterSurfaceHandle } from './types';

/**
 * Creates a Three.js WebGPU TSL optical water surface with 3D layered wave displacement,
 * interactive expanding ripple slots, Beer-Lambert depth absorption (`shallowColor` -> `deepColor`),
 * organic shoreline/obstacle foam, and 1:1 `TSL reflector()` real-time planar reflections.
 */
export function createVolumetricWaterSurface(
  disposables: DisposableBag,
  config: VolumetricWaterSurfaceConfig = {},
): VolumetricWaterSurfaceHandle {
  const waterY = config.waterY ?? 0;
  const bedY = config.bedY ?? waterY - 1.4;
  const orientation = config.geometryOrientation ?? 'xy';
  const waveFrequency = config.waveFrequency ?? 1.25;
  const foamWidth = Math.max(0.04, config.foamWidth ?? 0.36);
  const reflectionDistortion = config.reflectionDistortion ?? 0.011;
  const shallowOpacity = config.shallowOpacity ?? 0.62;
  const deepOpacity = config.deepOpacity ?? 0.96;
  const enableReflection = config.enableReflection ?? true;

  const geometry =
    config.geometry ??
    new THREE.PlaneGeometry(
      config.width ?? 10,
      config.depth ?? 10,
      config.segments?.[0] ?? 96,
      config.segments?.[1] ?? 96,
    );
  disposables.track(geometry);

  const uTime = uniform(0);
  const uShallowColor = uniform(new THREE.Color(config.shallowColor ?? '#2c7e85'));
  const uDeepColor = uniform(new THREE.Color(config.deepColor ?? '#061826'));
  const uFoamColor = uniform(new THREE.Color(config.foamColor ?? '#d8edf5'));
  const uFoamIntensity = uniform(config.foamIntensity ?? 0.65);
  const uWaveAmp = uniform(config.waveAmplitude ?? 0.024);
  const uWaveSpeed = uniform(config.waveSpeed ?? 1.0);
  const uReflectionGain = uniform(config.reflectionGain ?? 1.05);
  const uAbsorptionDepth = uniform(Math.max(0.08, config.absorptionDepth ?? 1.15));
  const uKeySpecColor = uniform(new THREE.Color(config.keySpecularColor ?? '#bfd9f5'));
  const uKeySpecIntensity = uniform(config.keySpecularIntensity ?? 0.42);

  const ripples = createRippleSystem(
    uTime,
    uWaveAmp,
    waveFrequency,
    uWaveSpeed,
    config.rippleSlots ?? 4,
  );

  const waterReflection = enableReflection
    ? reflector({
        resolutionScale: config.reflectionResolutionScale ?? 0.5,
        bounces: false,
      })
    : null;
  if (waterReflection) {
    disposables.add(() => waterReflection.dispose());
  }

  const material = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );

  const localXZ =
    orientation === 'xy'
      ? vec2(positionLocal.x, positionLocal.y.negate())
      : vec2(positionLocal.x, positionLocal.z);
  const vertexWaveY = evalSharedWaveHeight(localXZ, uTime, uWaveAmp, waveFrequency, uWaveSpeed);
  material.positionNode =
    orientation === 'xy'
      ? vec3(positionLocal.x, positionLocal.y, positionLocal.z.add(vertexWaveY))
      : vec3(positionLocal.x, positionLocal.y.add(vertexWaveY), positionLocal.z);

  const wp = positionWorld;
  const p2 = vec2(wp.x, wp.z);
  const viewVec = cameraPosition.sub(wp);
  const camDist = length(viewVec);
  const viewDir = normalize(viewVec);

  const eps = float(0.024);
  const hC = ripples.evalSurfaceHeight(p2);
  const hX = ripples.evalSurfaceHeight(p2.add(vec2(eps, float(0))));
  const hZ = ripples.evalSurfaceHeight(p2.add(vec2(float(0), eps)));
  const gradX = hX.sub(hC).div(eps);
  const gradZ = hZ.sub(hC).div(eps);

  const nWater = normalize(vec3(gradX.mul(-0.42), float(1.0), gradZ.mul(-0.42)));
  const ndotv = clamp(dot(nWater, viewDir), float(0.04), float(1.0));
  const fresnel = mix(float(0.09), float(0.92), pow(float(1.0).sub(ndotv), float(3.4)));

  const bedYNode = config.bedHeightNode ? config.bedHeightNode(wp) : float(bedY);
  const waterDepth = max(float(waterY).sub(bedYNode), float(0.02));
  const transmittance = exp(waterDepth.negate().div(uAbsorptionDepth));
  const bodyColor = mix(uDeepColor, uShallowColor, transmittance);

  const shallowCaustic = createUnderwaterCausticsNode(uTime, vec3(wp.x, bedYNode, wp.z), waterY, {
    scale: 1.75,
    speed: 0.56,
    maxDepth: 3.2,
    normalNode: null,
  });
  const refractedBody = bodyColor.add(
    uShallowColor.mul(shallowCaustic).mul(transmittance.mul(0.6).add(0.25)).mul(0.24),
  );

  let surfaceCol: THREE.Node<'vec3'>;
  if (waterReflection) {
    const warpAtten = smoothstep(float(4.0), float(40.0), camDist).oneMinus();
    const uvOffset = vec2(gradX, gradZ).mul(reflectionDistortion).mul(warpAtten);
    waterReflection.uvNode = clamp(
      screenUV.flipX().add(uvOffset),
      vec2(0.002, 0.002),
      vec2(0.998, 0.998),
    );
    const reflCol = waterReflection.rgb.mul(uReflectionGain);
    surfaceCol = mix(refractedBody, reflCol.add(uShallowColor.mul(0.1)), fresnel);
  } else {
    surfaceCol = mix(refractedBody, uShallowColor.mul(1.35), fresnel.mul(0.65));
  }

  const keyDirRaw = config.keyLightDir ?? [-0.45, 0.78, 0.43];
  const keyDir = normalize(vec3(keyDirRaw[0], keyDirRaw[1], keyDirRaw[2]));
  const halfVec = normalize(keyDir.add(viewDir));
  const ndoth = max(dot(nWater, halfVec), float(0));
  const specBroad = pow(ndoth, float(42.0)).mul(0.36);
  const specTight = pow(ndoth, float(240.0)).mul(1.85);
  surfaceCol = surfaceCol.add(uKeySpecColor.mul(specBroad.add(specTight)).mul(uKeySpecIntensity));

  let foamAmount: THREE.Node<'float'> = float(0);
  if ((config.foamIntensity ?? 0.65) > 0) {
    const shoreDist = config.shoreDistanceNode
      ? config.shoreDistanceNode(wp)
      : waterDepth.mul(0.85);
    const foamNoise = mx_fractal_noise_float(
      vec3(p2.x.mul(5.2).add(uTime.mul(0.22)), p2.y.mul(5.2).sub(uTime.mul(0.18)), uTime.mul(0.12)),
      2,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const foamBand = float(1.0).sub(smoothstep(float(0.02), float(foamWidth), shoreDist));
    const foamLace = smoothstep(float(0.36), float(0.78), foamNoise.add(foamBand.mul(0.65))).mul(
      foamBand,
    );
    foamAmount = clamp(foamLace.mul(uFoamIntensity), float(0), float(1));

    surfaceCol = mix(surfaceCol, uFoamColor, foamAmount);
  }

  const depthAlpha = mix(float(deepOpacity), float(shallowOpacity), transmittance);
  const finalAlpha = clamp(
    max(
      mix(depthAlpha, float(deepOpacity), fresnel.mul(0.82)),
      max(foamAmount.mul(0.92), specTight.mul(uKeySpecIntensity).mul(0.5)),
    ),
    float(0.1),
    float(0.96),
  );

  material.colorNode = surfaceCol;
  material.opacityNode = finalAlpha;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 4;
  if (orientation === 'xy') {
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = waterY;
    if (waterReflection) {
      mesh.add(waterReflection.target);
    }
  } else {
    mesh.position.y = waterY;
    if (waterReflection) {
      waterReflection.target.rotation.x = -Math.PI / 2;
      mesh.add(waterReflection.target);
    }
  }

  let currentElapsed = 0;

  return {
    mesh,
    material,
    reflection: waterReflection,
    uniforms: {
      time: uTime,
      shallowColor: uShallowColor,
      deepColor: uDeepColor,
      foamColor: uFoamColor,
      foamIntensity: uFoamIntensity,
      waveAmplitude: uWaveAmp,
      waveSpeed: uWaveSpeed,
      reflectionGain: uReflectionGain,
      absorptionDepth: uAbsorptionDepth,
      keySpecularColor: uKeySpecColor,
      keySpecularIntensity: uKeySpecIntensity,
    },
    update(elapsed: number) {
      currentElapsed = elapsed;
      uTime.value = elapsed;
    },
    triggerRipple(worldX: number, worldZ: number, strength = 1.0) {
      ripples.trigger(worldX, worldZ, currentElapsed, strength);
    },
    setColors(shallow, deep) {
      uShallowColor.value.set(shallow);
      uDeepColor.value.set(deep);
    },
  };
}
