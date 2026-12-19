import type { DisposableBag } from '@engine/core/disposable';
import {
  clamp,
  dot,
  float,
  fract,
  length,
  max,
  mix,
  pow,
  screenCoordinate,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { disposeObject3D } from '../dispose';
import type {
  AtmosphericBackdropHandle,
  AtmosphericBackdropOptions,
  ProceduralSkyPMREMConfig,
  SkyPMREMPreset,
} from './types';

interface ResolvedSkyPMREM {
  zenithColor: THREE.ColorRepresentation;
  horizonColor: THREE.ColorRepresentation;
  nadirColor: THREE.ColorRepresentation;
  keyColor: THREE.ColorRepresentation;
  keyDirection: [number, number, number];
  keyIntensity: number;
  keySize: number;
  warmBounceColor: THREE.ColorRepresentation;
  warmBounceDirection: [number, number, number];
  warmBounceIntensity: number;
  rimColor: THREE.ColorRepresentation;
  rimDirection: [number, number, number];
  rimIntensity: number;
  sigma: number;
}

const SKY_PMREM_PRESETS: Record<SkyPMREMPreset, ResolvedSkyPMREM> = {
  nocturnal: {
    zenithColor: '#07111f',
    horizonColor: '#16273c',
    nadirColor: '#04060a',
    keyColor: '#7eb2f0',
    keyDirection: [-0.55, 0.72, 0.42],
    keyIntensity: 4.8,
    keySize: 3.4,
    warmBounceColor: '#ff9447',
    warmBounceDirection: [0.65, 0.16, 0.48],
    warmBounceIntensity: 3.2,
    rimColor: '#5688cc',
    rimDirection: [0.5, 0.48, -0.72],
    rimIntensity: 2.6,
    sigma: 0.035,
  },
  moonlit: {
    zenithColor: '#0a162b',
    horizonColor: '#1e3554',
    nadirColor: '#05080f',
    keyColor: '#b7d6ff',
    keyDirection: [-0.48, 0.78, 0.4],
    keyIntensity: 6.2,
    keySize: 3.2,
    warmBounceColor: '#ffad5c',
    warmBounceDirection: [0.58, 0.12, 0.55],
    warmBounceIntensity: 3.8,
    rimColor: '#6ea4e8',
    rimDirection: [0.62, 0.42, -0.66],
    rimIntensity: 3.1,
    sigma: 0.035,
  },
  dawn: {
    zenithColor: '#1c2b4a',
    horizonColor: '#d98a62',
    nadirColor: '#0e0c12',
    keyColor: '#ffd4a0',
    keyDirection: [0.72, 0.36, 0.58],
    keyIntensity: 7.5,
    keySize: 3.8,
    warmBounceColor: '#ff9c63',
    warmBounceDirection: [0.45, 0.08, -0.7],
    warmBounceIntensity: 2.8,
    rimColor: '#7aa8e8',
    rimDirection: [-0.7, 0.55, -0.45],
    rimIntensity: 3.2,
    sigma: 0.035,
  },
  dusk: {
    zenithColor: '#131b36',
    horizonColor: '#8d4c5c',
    nadirColor: '#07070c',
    keyColor: '#ffad78',
    keyDirection: [-0.74, 0.32, 0.58],
    keyIntensity: 6.4,
    keySize: 3.8,
    warmBounceColor: '#ff7a42',
    warmBounceDirection: [0.6, 0.14, 0.52],
    warmBounceIntensity: 3.4,
    rimColor: '#6b93d6',
    rimDirection: [0.66, 0.52, -0.54],
    rimIntensity: 3.0,
    sigma: 0.035,
  },
  autumn: {
    zenithColor: '#2c4c7a',
    horizonColor: '#e8b982',
    nadirColor: '#16120e',
    keyColor: '#fff0cc',
    keyDirection: [0.55, 0.68, 0.48],
    keyIntensity: 8.2,
    keySize: 3.6,
    warmBounceColor: '#d96e38',
    warmBounceDirection: [-0.52, 0.12, 0.62],
    warmBounceIntensity: 3.1,
    rimColor: '#98c4f2',
    rimDirection: [-0.62, 0.52, -0.58],
    rimIntensity: 3.4,
    sigma: 0.035,
  },
  studio: {
    zenithColor: '#1b212c',
    horizonColor: '#2d3544',
    nadirColor: '#08090c',
    keyColor: '#f5f8ff',
    keyDirection: [-0.52, 0.72, 0.46],
    keyIntensity: 6.8,
    keySize: 4.5,
    warmBounceColor: '#ffd1a3',
    warmBounceDirection: [0.7, 0.25, 0.5],
    warmBounceIntensity: 3.0,
    rimColor: '#8db9f2',
    rimDirection: [0.48, 0.58, -0.66],
    rimIntensity: 3.6,
    sigma: 0.04,
  },
};

function addSoftboxCard(
  envScene: THREE.Scene,
  direction: [number, number, number],
  color: THREE.ColorRepresentation,
  intensity: number,
  radius: number,
  domeRadius: number,
): void {
  if (intensity <= 0.001) return;
  const dir = new THREE.Vector3(direction[0], direction[1], direction[2]).normalize();

  const baseColor = new THREE.Color(color);
  const haloColor = baseColor.clone().multiplyScalar(intensity * 0.35);
  const coreColor = baseColor.clone().multiplyScalar(intensity);

  const haloGeo = new THREE.CircleGeometry(radius * 1.9, 24);
  const haloMat = new THREE.MeshBasicMaterial({ color: haloColor, side: THREE.DoubleSide });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.copy(dir).multiplyScalar(domeRadius * 0.92);
  haloMesh.lookAt(0, 0, 0);
  envScene.add(haloMesh);

  const coreGeo = new THREE.CircleGeometry(radius, 24);
  const coreMat = new THREE.MeshBasicMaterial({ color: coreColor, side: THREE.DoubleSide });
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.position.copy(dir).multiplyScalar(domeRadius * 0.88);
  coreMesh.lookAt(0, 0, 0);
  envScene.add(coreMesh);
}

/**
 * Generates a directional procedural PMREM environment map (vertex-graded sky dome,
 * directional key softbox, warm bounce, cool rim card, and dark nadir) at zero asset cost.
 */
export function createProceduralSkyPMREM(
  renderer: THREE.WebGPURenderer,
  disposables: DisposableBag,
  config: ProceduralSkyPMREMConfig = {},
): THREE.Texture {
  const base = SKY_PMREM_PRESETS[config.preset ?? 'nocturnal'];
  const cfg: ResolvedSkyPMREM = {
    zenithColor: config.zenithColor ?? base.zenithColor,
    horizonColor: config.horizonColor ?? base.horizonColor,
    nadirColor: config.nadirColor ?? base.nadirColor,
    keyColor: config.keyColor ?? base.keyColor,
    keyDirection: config.keyDirection ?? base.keyDirection,
    keyIntensity: config.keyIntensity ?? base.keyIntensity,
    keySize: config.keySize ?? base.keySize,
    warmBounceColor: config.warmBounceColor ?? base.warmBounceColor,
    warmBounceDirection: config.warmBounceDirection ?? base.warmBounceDirection,
    warmBounceIntensity: config.warmBounceIntensity ?? base.warmBounceIntensity,
    rimColor: config.rimColor ?? base.rimColor,
    rimDirection: config.rimDirection ?? base.rimDirection,
    rimIntensity: config.rimIntensity ?? base.rimIntensity,
    sigma: config.sigma ?? base.sigma,
  };

  const domeRadius = 20;
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(domeRadius, 32, 24);
  const posAttr = domeGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const zenith = new THREE.Color(cfg.zenithColor);
  const horizon = new THREE.Color(cfg.horizonColor);
  const nadir = new THREE.Color(cfg.nadirColor);
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i += 1) {
    const ny = posAttr.getY(i) / domeRadius;
    if (ny >= 0) {
      const t = Math.pow(Math.min(1, ny), 0.58);
      tmp.copy(horizon).lerp(zenith, t);
    } else {
      const t = Math.pow(Math.min(1, -ny), 0.45);
      tmp.copy(horizon).lerp(nadir, t);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  addSoftboxCard(
    envScene,
    cfg.keyDirection,
    cfg.keyColor,
    cfg.keyIntensity,
    cfg.keySize,
    domeRadius,
  );
  addSoftboxCard(
    envScene,
    cfg.warmBounceDirection,
    cfg.warmBounceColor,
    cfg.warmBounceIntensity,
    cfg.keySize * 0.9,
    domeRadius,
  );
  addSoftboxCard(
    envScene,
    cfg.rimDirection,
    cfg.rimColor,
    cfg.rimIntensity,
    cfg.keySize * 1.15,
    domeRadius,
  );

  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const envTarget = pmrem.fromScene(envScene, cfg.sigma);
    disposables.track(envTarget);
    return envTarget.texture;
  } finally {
    disposeObject3D(envScene);
    pmrem.dispose();
  }
}

function isColorUniformNode(
  value: THREE.ColorRepresentation | THREE.UniformNode<'color'>,
): value is THREE.UniformNode<'color'> {
  return typeof value === 'object' && value !== null && 'isUniformNode' in value;
}

/**
 * Creates a smooth screen-space radial vignette backdrop node for `scene.backgroundNode`
 * with Jimenez interleaved-gradient filmic micro-dither.
 */
export function createAtmosphericBackdropNode(
  innerHex: THREE.ColorRepresentation | THREE.UniformNode<'color'>,
  outerHex: THREE.ColorRepresentation | THREE.UniformNode<'color'>,
  options: AtmosphericBackdropOptions = {},
): THREE.Node<'vec3'> {
  const cx = options.center?.[0] ?? 0.5;
  const cy = options.center?.[1] ?? 0.48;
  const radius = Math.max(0.2, options.radius ?? 0.92);
  const exponent = Math.max(0.25, options.exponent ?? 1.15);
  const ditherAmp = (options.ditherStrength ?? 1.4) / 255.0;

  const innerNode = isColorUniformNode(innerHex) ? innerHex : uniform(new THREE.Color(innerHex));
  const outerNode = isColorUniformNode(outerHex) ? outerHex : uniform(new THREE.Color(outerHex));

  const delta = vec2(screenUV.x.sub(cx).mul(1.12), screenUV.y.sub(cy));
  const radial = clamp(length(delta).div(float(radius)), float(0), float(1));
  const vignette = pow(smoothstep(float(0.0), float(1.0), radial), float(exponent));

  // Jimenez 2014 Interleaved Gradient Noise micro-dither
  const ign = fract(
    float(52.9829189).mul(fract(dot(screenCoordinate, vec2(0.06711056, 0.00583715)))),
  );
  const dither = ign.sub(0.5).mul(ditherAmp);

  return max(mix(innerNode, outerNode, vignette).add(vec3(dither, dither, dither)), vec3(0, 0, 0));
}

/**
 * Mutable companion to `createAtmosphericBackdropNode` exposing live `innerColor` and
 * `outerColor` uniforms for smooth mood crossfades.
 */
export function createAtmosphericBackdrop(
  innerHex: THREE.ColorRepresentation,
  outerHex: THREE.ColorRepresentation,
  options: AtmosphericBackdropOptions = {},
): AtmosphericBackdropHandle {
  const innerColor = uniform(new THREE.Color(innerHex));
  const outerColor = uniform(new THREE.Color(outerHex));
  const node = createAtmosphericBackdropNode(innerColor, outerColor, options);

  return {
    node,
    innerColor,
    outerColor,
    setColors(inner, outer) {
      innerColor.value.set(inner);
      outerColor.value.set(outer);
    },
  };
}
