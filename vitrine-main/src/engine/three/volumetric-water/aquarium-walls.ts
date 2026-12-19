import type { DisposableBag } from '@engine/core/disposable';
import {
  abs,
  attribute,
  clamp,
  cos,
  dot,
  float,
  mix,
  mx_worley_noise_float,
  normalize,
  normalView,
  positionLocal,
  positionView,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { evalSharedWaveHeight } from './ripple-system';
import type {
  AquariumSideWallsConfig,
  AquariumSideWallsHandle,
  UnderwaterGodRaysConfig,
  UnderwaterGodRaysHandle,
} from './types';

function buildAquariumWallsGeometry(config: AquariumSideWallsConfig): THREE.BufferGeometry {
  const waterY = config.waterY ?? 0;
  const bottomConfig = config.bottomY;
  const evalBottomY: (x: number, z: number) => number =
    typeof bottomConfig === 'function' ? bottomConfig : () => bottomConfig ?? waterY - 1.4;
  const segsPerEdge = Math.max(4, Math.floor(config.segmentsPerEdge ?? 48));

  const polylines: [number, number][][] = [];

  if (config.paths && config.paths.length > 0) {
    for (const path of config.paths) {
      if (path.length >= 2) {
        polylines.push(path.map(([x, z]) => [x, z]));
      }
    }
  } else {
    const b = config.bounds ?? { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
    const sides = b.sides ?? (['north', 'south', 'east', 'west'] as const);
    const sampleSegment = (x0: number, z0: number, x1: number, z1: number): [number, number][] => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= segsPerEdge; i += 1) {
        const t = i / segsPerEdge;
        pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
      }
      return pts;
    };

    for (const side of sides) {
      if (side === 'south') polylines.push(sampleSegment(b.minX, b.maxZ, b.maxX, b.maxZ));
      else if (side === 'north') polylines.push(sampleSegment(b.maxX, b.minZ, b.minX, b.minZ));
      else if (side === 'east') polylines.push(sampleSegment(b.maxX, b.maxZ, b.maxX, b.minZ));
      else if (side === 'west') polylines.push(sampleSegment(b.minX, b.minZ, b.minX, b.maxZ));
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const cornerDist: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const pts of polylines) {
    const cumLen: number[] = [0];
    for (let i = 1; i < pts.length; i += 1) {
      const prev = pts[i - 1]!;
      const cur = pts[i]!;
      cumLen.push(cumLen[i - 1]! + Math.hypot(cur[0] - prev[0], cur[1] - prev[1]));
    }
    const totalLen = cumLen[cumLen.length - 1] ?? 1;

    const cornerArcPositions: number[] = [];
    if (!config.paths || config.paths.length === 0) {
      cornerArcPositions.push(0, totalLen);
    }
    for (let i = 1; i < pts.length - 1; i += 1) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const c = pts[i + 1]!;
      const v1x = b[0] - a[0];
      const v1z = b[1] - a[1];
      const v2x = c[0] - b[0];
      const v2z = c[1] - b[1];
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);
      if (l1 > 1e-5 && l2 > 1e-5) {
        const cosAng = (v1x * v2x + v1z * v2z) / (l1 * l2);
        if (cosAng < 0.82) {
          cornerArcPositions.push(cumLen[i]!);
        }
      }
    }

    for (let i = 0; i < pts.length; i += 1) {
      const pt = pts[i];
      if (!pt) continue;
      const [x, z] = pt;
      const arc = cumLen[i] ?? 0;
      const bY = Math.min(waterY - 0.02, evalBottomY(x, z));

      let minCornerD = 9.0;
      for (const ca of cornerArcPositions) {
        const d = Math.abs(arc - ca);
        if (d < minCornerD) minCornerD = d;
      }

      positions.push(x, bY, z);
      uvs.push(arc, 0);
      cornerDist.push(minCornerD);

      positions.push(x, waterY, z);
      uvs.push(arc, 1);
      cornerDist.push(minCornerD);

      if (i > 0) {
        const prevBot = vertexOffset + (i - 1) * 2;
        const prevTop = prevBot + 1;
        const curBot = vertexOffset + i * 2;
        const curTop = curBot + 1;
        indices.push(prevBot, curBot, prevTop, prevTop, curBot, curTop);
      }
    }
    vertexOffset += pts.length * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aCornerDist', new THREE.Float32BufferAttribute(cornerDist, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates cutaway glass-edge aquarium water side walls with Beer-Lambert depth tint,
 * animated underwater caustic light ribbons, a top meniscus rim locked to the surface waves,
 * and optional vertical corner highlights.
 */
export function createAquariumSideWalls(
  disposables: DisposableBag,
  config: AquariumSideWallsConfig = {},
): AquariumSideWallsHandle {
  const waveFrequency = config.waveFrequency ?? 1.25;
  const meniscusThickness = Math.max(0.003, config.meniscusThickness ?? 0.008);
  const highlightCorners = config.highlightCorners ?? true;

  const geometry = disposables.track(buildAquariumWallsGeometry(config));

  const uTime = uniform(0);
  const uShallowColor = uniform(new THREE.Color(config.shallowColor ?? '#1b8884'));
  const uDeepColor = uniform(new THREE.Color(config.deepColor ?? '#031d24'));
  const uMeniscusColor = uniform(new THREE.Color(config.meniscusColor ?? '#c4f4f6'));
  const uCausticColor = uniform(new THREE.Color(config.causticColor ?? '#6eeae2'));
  const uCausticIntensity = uniform(config.causticIntensity ?? 0.3);
  const uOpacity = uniform(config.opacity ?? 0.22);
  const uWaveAmp = uniform(config.waveAmplitude ?? 0.024);
  const uWaveSpeed = uniform(config.waveSpeed ?? 1.0);

  const material = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const vUv = uv();
  const aCornerDist = attribute('aCornerDist', 'float');

  const waveY = evalSharedWaveHeight(
    vec2(positionLocal.x, positionLocal.z),
    uTime,
    uWaveAmp,
    waveFrequency,
    uWaveSpeed,
  );
  material.positionNode = vec3(
    positionLocal.x,
    positionLocal.y.add(waveY.mul(vUv.y)),
    positionLocal.z,
  );

  const depthFactor = pow(clamp(vUv.y, float(0), float(1)), float(0.75));
  const bodyTint = mix(uDeepColor, uShallowColor, depthFactor);

  const ribbonCoord = vec3(
    vUv.x.mul(1.35).add(vUv.y.mul(0.85)).add(uTime.mul(0.26)),
    vUv.y.mul(0.42).sub(uTime.mul(0.14)),
    uTime.mul(0.36),
  );
  const causticWorley = clamp(mx_worley_noise_float(ribbonCoord, 0.94, 0), float(0), float(1));
  const causticRibbons = pow(causticWorley, float(3.8))
    .mul(smoothstep(float(0.06), float(0.95), vUv.y))
    .mul(uCausticIntensity);

  const meniscusCore = smoothstep(float(1.0 - meniscusThickness), float(0.998), vUv.y);
  const meniscusSub = smoothstep(float(1.0 - meniscusThickness * 3.5), float(0.99), vUv.y).mul(
    0.16,
  );

  const cornerEdge = highlightCorners
    ? float(1.0)
        .sub(smoothstep(float(0.0), float(0.018), aCornerDist))
        .mul(smoothstep(float(0.01), float(0.08), vUv.y))
    : float(0.0);

  const bottomSeat = smoothstep(float(0.0), float(0.04), vUv.y);
  const bottomRim = float(1.0)
    .sub(smoothstep(float(0.0), float(0.032), vUv.y))
    .mul(0.14);

  const wallBase = bodyTint
    .add(uCausticColor.mul(causticRibbons))
    .add(uMeniscusColor.mul(meniscusSub.add(bottomRim)));
  const wallWithEdge = mix(
    wallBase,
    uMeniscusColor,
    clamp(meniscusCore.mul(0.62).add(cornerEdge.mul(0.55)), float(0), float(0.75)),
  );

  const wallAlpha = clamp(
    mix(uOpacity.mul(1.28), uOpacity.mul(0.62), depthFactor)
      .add(causticRibbons.mul(0.16))
      .add(meniscusCore.mul(0.46))
      .add(cornerEdge.mul(0.38))
      .mul(mix(float(0.82), float(1.0), bottomSeat)),
    float(0.08),
    float(0.78),
  );

  material.colorNode = wallWithEdge;
  material.opacityNode = wallAlpha;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 6;

  return {
    mesh,
    material,
    uniforms: {
      time: uTime,
      shallowColor: uShallowColor,
      deepColor: uDeepColor,
      meniscusColor: uMeniscusColor,
      causticColor: uCausticColor,
      causticIntensity: uCausticIntensity,
      opacity: uOpacity,
      waveAmplitude: uWaveAmp,
      waveSpeed: uWaveSpeed,
    },
    update(elapsed: number) {
      uTime.value = elapsed;
    },
    setColors(shallow, deep) {
      uShallowColor.value.set(shallow);
      uDeepColor.value.set(deep);
    },
  };
}

/**
 * Creates animated diagonal volumetric underwater caustic light rays descending from the
 * water surface down onto the seabed inside a cutaway diorama basin.
 */
export function createUnderwaterGodRays(
  disposables: DisposableBag,
  config: UnderwaterGodRaysConfig,
): UnderwaterGodRaysHandle {
  const [minX, maxX, minZ, maxZ] = config.bounds;
  const topY = config.topY ?? -0.04;
  const bottomY = config.bottomY ?? -2.0;
  const sheetCount = Math.max(2, Math.floor(config.sheetCount ?? 7));
  const [slantX, slantZ] = config.slant ?? [-0.55, 0.35];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < sheetCount; i += 1) {
    const f = (i + 0.5) / sheetCount;
    const isAlt = i % 2 === 1;
    const base = i * 4;
    if (!isAlt) {
      const z = minZ + (maxZ - minZ) * f;
      positions.push(
        minX,
        topY,
        z,
        maxX,
        topY,
        z,
        minX + slantX,
        bottomY,
        z + slantZ,
        maxX + slantX,
        bottomY,
        z + slantZ,
      );
      for (let k = 0; k < 4; k += 1) normals.push(0, 0, 1);
    } else {
      const x = minX + (maxX - minX) * f;
      positions.push(
        x,
        topY,
        minZ,
        x,
        topY,
        maxZ,
        x + slantX,
        bottomY,
        minZ + slantZ,
        x + slantX,
        bottomY,
        maxZ + slantZ,
      );
      for (let k = 0; k < 4; k += 1) normals.push(1, 0, 0);
    }
    uvs.push(0, 1, 1, 1, 0, 0, 1, 0);
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  const geometry = disposables.track(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const uTime = uniform(0);
  const uColor = uniform(new THREE.Color(config.color ?? '#78f0e4'));
  const uIntensity = uniform(config.intensity ?? 0.24);

  const material = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const vUv = uv();
  const edgeX = smoothstep(float(0.0), float(0.24), vUv.x).mul(
    smoothstep(float(0.76), float(1.0), vUv.x).oneMinus(),
  );
  const topFade = smoothstep(float(0.84), float(1.0), vUv.y).oneMinus();
  const botFade = pow(clamp(vUv.y, float(0), float(1)), float(1.35));

  const viewDir = normalize(positionView.negate());
  const facing = pow(abs(dot(normalize(normalView), viewDir)), float(1.3));

  const wp = positionWorld;
  const streakA = sin(wp.x.mul(3.6).add(wp.z.mul(2.8)).add(uTime.mul(0.85)))
    .mul(0.5)
    .add(0.5);
  const streakB = cos(wp.x.mul(6.4).sub(wp.z.mul(5.1)).sub(uTime.mul(0.62)))
    .mul(0.5)
    .add(0.5);
  const streaks = pow(streakA.mul(0.6).add(streakB.mul(0.4)), float(2.6));

  const alpha = clamp(
    edgeX.mul(topFade).mul(botFade).mul(facing).mul(streaks).mul(uIntensity),
    float(0),
    float(0.85),
  );

  material.colorNode = uColor.mul(alpha);
  material.opacityNode = alpha;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3;

  return {
    mesh,
    material,
    uniforms: {
      time: uTime,
      color: uColor,
      intensity: uIntensity,
    },
    update(elapsed: number) {
      uTime.value = elapsed;
    },
  };
}
