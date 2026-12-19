import type { DisposableBag } from '@engine/core/disposable';
import {
  abs,
  clamp,
  dot,
  exp,
  float,
  length,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalView,
  positionView,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type {
  VolumetricLightShaftConfig,
  VolumetricLightShaftHandle,
  VolumetricMistCloudConfig,
  VolumetricMistCloudHandle,
} from './types';

function buildCrossedSheetsGeometry(
  lengthMeters: number,
  topRadius: number,
  bottomRadius: number,
  sheetCount: number,
): THREE.BufferGeometry {
  const count = Math.max(2, Math.floor(sheetCount));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const nx = -s;
    const nz = c;
    const base = i * 4;

    positions.push(
      -topRadius * c,
      0,
      -topRadius * s,
      topRadius * c,
      0,
      topRadius * s,
      -bottomRadius * c,
      -lengthMeters,
      -bottomRadius * s,
      bottomRadius * c,
      -lengthMeters,
      bottomRadius * s,
    );
    for (let v = 0; v < 4; v += 1) {
      normals.push(nx, 0, nz);
    }
    uvs.push(0, 1, 1, 1, 0, 0, 1, 0);
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

const LOCAL_DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Creates a TSL NodeMaterial volumetric light shaft / God ray / searchlight cone with
 * smooth Fresnel angular attenuation, axial fade, drifting dust wisps, and additive blending.
 */
export function createVolumetricLightShafts(
  disposables: DisposableBag,
  config: VolumetricLightShaftConfig = {},
): VolumetricLightShaftHandle {
  const lengthMeters = config.length ?? 8;
  const topRadius = config.topRadius ?? 0.22;
  const bottomRadius = config.bottomRadius ?? 2.2;
  const shape = config.shape ?? 'cone';
  const fresnelPower = config.fresnelPower ?? 2.2;
  const axialFade = config.axialFade ?? 1.55;
  const noiseScale = config.noiseScale ?? 1.25;
  const noiseSpeed = config.noiseSpeed ?? 0.24;

  let geometry: THREE.BufferGeometry;
  if (shape === 'sheets') {
    geometry = buildCrossedSheetsGeometry(
      lengthMeters,
      topRadius,
      bottomRadius,
      config.sheetCount ?? 5,
    );
  } else {
    geometry = new THREE.CylinderGeometry(
      topRadius,
      bottomRadius,
      lengthMeters,
      config.radialSegments ?? 32,
      1,
      true,
    );
    // Anchor apex at local origin so the beam extends along -Y
    geometry.translate(0, -lengthMeters * 0.5, 0);
  }
  disposables.track(geometry);

  const uTime = uniform(0);
  const uColor = uniform(new THREE.Color(config.color ?? '#ffd9a3'));
  const uIntensity = uniform(config.intensity ?? 0.34);
  const uNoiseStrength = uniform(config.noiseStrength ?? 0.48);

  const material = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const vUv = uv();
  const apexSoft = smoothstep(float(0.86), float(1.0), vUv.y).oneMinus();
  const farSoft = pow(clamp(vUv.y, float(0), float(1)), float(axialFade));
  const axialMask = apexSoft.mul(farSoft);

  const viewDir = normalize(positionView.negate());
  const facing = abs(dot(normalize(normalView), viewDir));
  const angularMask = pow(clamp(facing, float(0), float(1)), float(fresnelPower));

  const sheetEdgeMask =
    shape === 'sheets'
      ? smoothstep(
          float(0.0),
          float(0.42),
          float(0.5)
            .sub(abs(vUv.x.sub(0.5)))
            .mul(2.0),
        )
      : float(1.0);

  const wp = positionWorld;
  const wispSample = vec3(
    wp.x.mul(noiseScale).add(uTime.mul(noiseSpeed * 0.45)),
    wp.y.mul(noiseScale * 0.65).add(uTime.mul(noiseSpeed)),
    wp.z.mul(noiseScale).sub(uTime.mul(noiseSpeed * 0.35)),
  );
  const wispNoise = mx_fractal_noise_float(wispSample, 3, 2.0, 0.5).mul(0.5).add(0.5);
  const wispMod = mix(
    float(1.0),
    clamp(wispNoise.mul(1.35), float(0.18), float(1.35)),
    uNoiseStrength,
  );

  const alpha = clamp(
    axialMask.mul(angularMask).mul(sheetEdgeMask).mul(wispMod).mul(uIntensity),
    float(0),
    float(1),
  );

  material.colorNode = uColor.mul(alpha);
  material.opacityNode = alpha;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;

  const tmpOrigin = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  return {
    mesh,
    material,
    uniforms: {
      time: uTime,
      color: uColor,
      intensity: uIntensity,
      noiseStrength: uNoiseStrength,
    },
    update(elapsed: number) {
      uTime.value = elapsed;
    },
    setIntensity(value: number) {
      uIntensity.value = value;
    },
    setColor(color: THREE.ColorRepresentation) {
      uColor.value.set(color);
    },
    aimAt(origin, target) {
      if (origin instanceof THREE.Vector3) {
        tmpOrigin.copy(origin);
      } else {
        tmpOrigin.set(origin[0], origin[1], origin[2]);
      }
      if (target instanceof THREE.Vector3) {
        tmpTarget.copy(target);
      } else {
        tmpTarget.set(target[0], target[1], target[2]);
      }
      mesh.position.copy(tmpOrigin);
      tmpDir.subVectors(tmpTarget, tmpOrigin);
      if (tmpDir.lengthSq() > 1e-6) {
        tmpDir.normalize();
        mesh.quaternion.setFromUnitVectors(LOCAL_DOWN, tmpDir);
      }
    },
  };
}

function buildLayeredMistGeometry(
  size: [number, number, number],
  layers: number,
): THREE.BufferGeometry {
  const [w, h, d] = size;
  const count = Math.max(4, Math.floor(layers));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i += 1) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const isCross = i % 3 === 2;
    const hw = w * (0.44 + 0.12 * Math.sin(i * 2.13));
    const hd = d * (0.44 + 0.12 * Math.cos(i * 1.71));
    const yOff = (t - 0.5) * h;
    const xJitter = Math.sin(i * 3.7) * w * 0.08;
    const zJitter = Math.cos(i * 2.9) * d * 0.08;

    if (isCross) {
      euler.set(
        (Math.sin(i * 1.9) * 0.42 + 0.35) * (i % 2 === 0 ? 1 : -1),
        (i / count) * Math.PI * 2,
        Math.cos(i * 1.3) * 0.25,
      );
    } else {
      euler.set(Math.sin(i * 1.7) * 0.14, (i / count) * Math.PI * 1.3, Math.cos(i * 2.3) * 0.14);
    }
    q.setFromEuler(euler);

    const corners: [number, number, number][] = [
      [-hw, 0, -hd],
      [hw, 0, -hd],
      [-hw, 0, hd],
      [hw, 0, hd],
    ];
    const base = i * 4;
    for (const [cx, cy, cz] of corners) {
      v.set(cx, cy, cz).applyQuaternion(q);
      positions.push(v.x + xJitter, v.y + yOff, v.z + zJitter);
    }
    uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a layered billowed 3D volumetric mist/smoke/cloud mass with radial edge falloff,
 * drifting fractal density, and a live internal scattering uniform.
 */
export function createVolumetricMistCloud(
  disposables: DisposableBag,
  config: VolumetricMistCloudConfig = {},
): VolumetricMistCloudHandle {
  const size = config.size ?? [5, 1.8, 5];
  const layers = config.layers ?? 14;
  const noiseScale = config.noiseScale ?? 0.72;
  const drift = config.drift ?? [0.16, 0.08, 0.1];
  const scatterRadius = Math.max(0.25, config.scatterRadius ?? 4.5);

  const geometry = disposables.track(buildLayeredMistGeometry(size, layers));

  const uTime = uniform(0);
  const uColor = uniform(new THREE.Color(config.color ?? '#7b95b5'));
  const uScatterColor = uniform(new THREE.Color(config.scatterColor ?? '#ff9c54'));
  const uScatterIntensity = uniform(config.scatterIntensity ?? 0.38);
  const uScatterOrigin = uniform(
    new THREE.Vector3(
      config.scatterOrigin?.[0] ?? 0,
      config.scatterOrigin?.[1] ?? 1.5,
      config.scatterOrigin?.[2] ?? 0,
    ),
  );
  const uOpacity = uniform(config.opacity ?? 0.22);

  const material = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: config.blending ?? THREE.NormalBlending,
      side: THREE.DoubleSide,
    }),
  );

  const vUv = uv();
  const radialDist = length(vUv.sub(0.5));
  const radialMask = float(1.0).sub(smoothstep(float(0.14), float(0.49), radialDist));

  const wp = positionWorld;
  const driftOffset = vec3(uTime.mul(drift[0]), uTime.mul(drift[1]), uTime.mul(drift[2]));
  const n1 = mx_fractal_noise_float(wp.mul(noiseScale).sub(driftOffset), 3, 2.05, 0.5)
    .mul(0.5)
    .add(0.5);
  const n2 = mx_fractal_noise_float(
    wp.mul(noiseScale * 1.85).add(driftOffset.mul(0.6)),
    2,
    2.1,
    0.5,
  )
    .mul(0.5)
    .add(0.5);
  const billow = smoothstep(float(0.24), float(0.84), n1.mul(0.72).add(n2.mul(0.28)));

  const scatterDist = length(wp.sub(uScatterOrigin));
  const scatterAtten = exp(scatterDist.negate().div(float(scatterRadius)));
  const scatterTerm = scatterAtten.mul(uScatterIntensity).mul(mix(float(0.55), float(1.3), n2));

  const finalColor = uColor
    .mul(mix(float(0.72), float(1.12), n1))
    .add(uScatterColor.mul(scatterTerm));
  const alpha = clamp(radialMask.mul(billow).mul(uOpacity), float(0), float(0.95));

  material.colorNode = finalColor;
  material.opacityNode = alpha;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 10;

  return {
    mesh,
    material,
    uniforms: {
      time: uTime,
      color: uColor,
      scatterColor: uScatterColor,
      scatterIntensity: uScatterIntensity,
      scatterOrigin: uScatterOrigin,
      opacity: uOpacity,
    },
    update(elapsed: number) {
      uTime.value = elapsed;
    },
    setScatterFlash(intensity, color, origin) {
      uScatterIntensity.value = intensity;
      if (color !== undefined) {
        uScatterColor.value.set(color);
      }
      if (origin !== undefined) {
        uScatterOrigin.value.set(origin[0], origin[1], origin[2]);
      }
    },
  };
}
