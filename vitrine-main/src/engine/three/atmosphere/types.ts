import type * as THREE from 'three/webgpu';

export type SkyPMREMPreset = 'nocturnal' | 'moonlit' | 'dawn' | 'studio' | 'dusk' | 'autumn';

export interface ProceduralSkyPMREMConfig {
  /** Named lighting preset; any explicit field overrides the preset default. */
  preset?: SkyPMREMPreset;
  zenithColor?: THREE.ColorRepresentation;
  horizonColor?: THREE.ColorRepresentation;
  nadirColor?: THREE.ColorRepresentation;
  keyColor?: THREE.ColorRepresentation;
  keyDirection?: [number, number, number];
  keyIntensity?: number;
  /** Angular radius of the directional key softbox card in meters on a 20m dome (default `3.6`). */
  keySize?: number;
  warmBounceColor?: THREE.ColorRepresentation;
  warmBounceDirection?: [number, number, number];
  warmBounceIntensity?: number;
  rimColor?: THREE.ColorRepresentation;
  rimDirection?: [number, number, number];
  rimIntensity?: number;
  /** PMREM prefilter blur sigma (default `0.035`). */
  sigma?: number;
}

export interface AtmosphericBackdropOptions {
  /** Normalized screen-space center `[x, y]` of the radial glow (default `[0.5, 0.48]`). */
  center?: [number, number];
  /** Radial falloff radius in normalized screen units (default `0.92`). */
  radius?: number;
  /** Radial vignette curve exponent (default `1.15`). */
  exponent?: number;
  /** Anti-banding filmic micro-dither amplitude in 8-bit LSB units (default `1.4`). */
  ditherStrength?: number;
}

export interface AtmosphericBackdropHandle {
  readonly node: THREE.Node<'vec3'>;
  readonly innerColor: THREE.UniformNode<'color'>;
  readonly outerColor: THREE.UniformNode<'color'>;
  setColors: (inner: THREE.ColorRepresentation, outer: THREE.ColorRepresentation) => void;
}

export interface VolumetricLightShaftConfig {
  /** Beam length in meters extending from local origin along `-Y` (default `8`). */
  length?: number;
  /** Radius at beam apex / light emitter in meters (default `0.22`). */
  topRadius?: number;
  /** Radius at far end of beam in meters (default `2.2`). */
  bottomRadius?: number;
  /** `'cone'` for smooth lighthouse/spotlight cones or `'sheets'` for crossed volumetric sun rays. */
  shape?: 'cone' | 'sheets';
  /** Number of crossed angular planes when `shape === 'sheets'` (default `5`). */
  sheetCount?: number;
  /** Beam tint color (default `'#ffd9a3'`). */
  color?: THREE.ColorRepresentation;
  /** Overall additive luminance intensity (default `0.34`). */
  intensity?: number;
  /** Fresnel angular edge-fade exponent (default `2.2`). */
  fresnelPower?: number;
  /** Axial decay exponent along the beam length (default `1.55`). */
  axialFade?: number;
  /** Animated atmospheric dust wisp spatial scale (default `1.25`). */
  noiseScale?: number;
  /** Wisp drift speed along the beam (default `0.24`). */
  noiseSpeed?: number;
  /** Wisp contrast strength `0..1` (default `0.48`). */
  noiseStrength?: number;
  /** Cylinder radial segments for `'cone'` shape (default `32`). */
  radialSegments?: number;
}

export interface VolumetricLightShaftHandle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicNodeMaterial;
  readonly uniforms: {
    readonly time: THREE.UniformNode<'float'>;
    readonly color: THREE.UniformNode<'color'>;
    readonly intensity: THREE.UniformNode<'float'>;
    readonly noiseStrength: THREE.UniformNode<'float'>;
  };
  update: (elapsed: number) => void;
  setIntensity: (value: number) => void;
  setColor: (color: THREE.ColorRepresentation) => void;
  /** Positions the shaft apex at `origin` and aims the beam cleanly toward `target`. */
  aimAt: (
    origin: THREE.Vector3 | readonly [number, number, number],
    target: THREE.Vector3 | readonly [number, number, number],
  ) => void;
}

export interface VolumetricMistCloudConfig {
  /** Cloud volume bounding box `[width, height, depth]` in meters (default `[5, 1.8, 5]`). */
  size?: [number, number, number];
  /** Number of layered billowed cards merged into 1 draw call (default `14`). */
  layers?: number;
  /** Ambient mist base tint (default `'#7b95b5'`). */
  color?: THREE.ColorRepresentation;
  /** Internal light-scattering color for moonlight / fire glow / lightning (default `'#ff9c54'`). */
  scatterColor?: THREE.ColorRepresentation;
  /** Internal scattering brightness (default `0.38`). */
  scatterIntensity?: number;
  /** World-space origin of internal scattering light (default `[0, 1.5, 0]`). */
  scatterOrigin?: [number, number, number];
  /** Distance falloff radius for internal scattering in meters (default `4.5`). */
  scatterRadius?: number;
  /** Peak cloud opacity (default `0.22`). */
  opacity?: number;
  /** Billowing 3D noise spatial scale (default `0.72`). */
  noiseScale?: number;
  /** Mist drift velocity `[x, y, z]` in m/s (default `[0.16, 0.08, 0.1]`). */
  drift?: [number, number, number];
  /** Blending mode (default `THREE.NormalBlending`). */
  blending?: THREE.Blending;
}

export interface VolumetricMistCloudHandle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicNodeMaterial;
  readonly uniforms: {
    readonly time: THREE.UniformNode<'float'>;
    readonly color: THREE.UniformNode<'color'>;
    readonly scatterColor: THREE.UniformNode<'color'>;
    readonly scatterIntensity: THREE.UniformNode<'float'>;
    readonly scatterOrigin: THREE.UniformNode<'vec3'>;
    readonly opacity: THREE.UniformNode<'float'>;
  };
  update: (elapsed: number) => void;
  setScatterFlash: (
    intensity: number,
    color?: THREE.ColorRepresentation,
    origin?: readonly [number, number, number],
  ) => void;
}
