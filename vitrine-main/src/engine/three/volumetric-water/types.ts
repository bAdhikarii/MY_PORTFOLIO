import type { reflector } from 'three/tsl';
import type * as THREE from 'three/webgpu';

export interface UnderwaterCausticsOptions {
  /** Caustic cellular spatial frequency (default `1.65`). */
  scale?: number;
  /** Animation speed multiplier (default `0.55`). */
  speed?: number;
  /** Soft fade-in distance immediately beneath `waterY` in meters (default `0.05`). */
  surfaceFade?: number;
  /** Exponential Beer-Lambert depth attenuation distance in meters (default `3.4`). */
  maxDepth?: number;
  /** Filament ridge sharpness factor controlling Voronoi edge width (default `5.0`). */
  sharpness?: number;
  /** Subtle chromatic R/G/B refractive dispersion offset in meters (default `0.018`). */
  dispersion?: number;
  /** Refracted key light direction for surface-normal caustic projection (default `[-0.36, 0.88, 0.30]`). */
  lightDir?: [number, number, number];
  /** Optional world normal override; defaults to `normalWorld` so vertical cliffs never streak. */
  normalNode?: THREE.Node<'vec3'> | null;
  /** Minimum grazing bounce caustics on vertical faces (default `0.10`, set `1.0` to disable normal masking). */
  verticalFloor?: number;
}

export interface VolumetricWaterSurfaceConfig {
  /** Optional custom geometry (if omitted, creates a subdivided PlaneGeometry). */
  geometry?: THREE.BufferGeometry;
  /**
   * Orientation of custom `geometry`:
   * - `'xy'` (default): geometry lies in local XY (rotated `-PI/2` on X to lie in world XZ)
   * - `'xz'`: geometry already lies in local XZ (normal along `+Y`)
   */
  geometryOrientation?: 'xy' | 'xz';
  /** Default PlaneGeometry width in meters (default `10`). */
  width?: number;
  /** Default PlaneGeometry depth in meters (default `10`). */
  depth?: number;
  /** PlaneGeometry subdivisions `[segX, segZ]` for smooth 3D wave vertex displacement (default `[96, 96]`). */
  segments?: [number, number];
  /** World-space Y elevation of the resting water surface (default `0`). */
  waterY?: number;
  /** Fallback constant seabed Y for Beer-Lambert depth absorption (default `waterY - 1.4`). */
  bedY?: number;
  /** Optional TSL callback returning seabed height at `worldPos` for contoured riverbeds/craters. */
  bedHeightNode?: (worldPos: THREE.Node<'vec3'>) => THREE.Node<'float'>;
  /** Optional TSL callback returning signed distance to shore/obstacles (`0` at edge, `>0` in open water). */
  shoreDistanceNode?: (worldPos: THREE.Node<'vec3'>) => THREE.Node<'float'>;
  /** Shallow clear water tint (default `'#2c7e85'`). */
  shallowColor?: THREE.ColorRepresentation;
  /** Deep Beer-Lambert absorbed water tint (default `'#061826'`). */
  deepColor?: THREE.ColorRepresentation;
  /** Beer-Lambert absorption depth scale in meters (default `1.15`). */
  absorptionDepth?: number;
  /** Shoreline / obstacle foam color (default `'#d8edf5'`). */
  foamColor?: THREE.ColorRepresentation;
  /** Foam band width in meters (default `0.36`). */
  foamWidth?: number;
  /** Shoreline foam intensity `0..1` (default `0.65`). */
  foamIntensity?: number;
  /** 3D wave displacement amplitude in meters (default `0.024`). */
  waveAmplitude?: number;
  /** Wave spatial frequency (default `1.25`). */
  waveFrequency?: number;
  /** Wave animation speed multiplier (default `1.0`). */
  waveSpeed?: number;
  /** Enable 1:1 `TSL reflector()` real-time planar reflection (default `true`). */
  enableReflection?: boolean;
  /** Planar reflection render scale (default `0.8`). */
  reflectionResolutionScale?: number;
  /** Reflection brightness gain (default `1.05`). */
  reflectionGain?: number;
  /** Wave normal warp on reflected screenUVs (default `0.011`). */
  reflectionDistortion?: number;
  /** Base shallow-water opacity so submerged rocks & fish remain visible (default `0.62`). */
  shallowOpacity?: number;
  /** Deep / grazing Fresnel max opacity (default `0.96`). */
  deepOpacity?: number;
  /** Directional key light direction for specular water glints (default `[-0.45, 0.78, 0.43]`). */
  keyLightDir?: [number, number, number];
  /** Key light specular glint color (default `'#bfd9f5'`). */
  keySpecularColor?: THREE.ColorRepresentation;
  /** Key specular brightness (default `0.42`). */
  keySpecularIntensity?: number;
  /** Number of interactive expanding ripple slots `1..6` (default `4`). */
  rippleSlots?: number;
}

export interface VolumetricWaterSurfaceHandle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicNodeMaterial;
  readonly reflection: ReturnType<typeof reflector> | null;
  readonly uniforms: {
    readonly time: THREE.UniformNode<'float'>;
    readonly shallowColor: THREE.UniformNode<'color'>;
    readonly deepColor: THREE.UniformNode<'color'>;
    readonly foamColor: THREE.UniformNode<'color'>;
    readonly foamIntensity: THREE.UniformNode<'float'>;
    readonly waveAmplitude: THREE.UniformNode<'float'>;
    readonly waveSpeed: THREE.UniformNode<'float'>;
    readonly reflectionGain: THREE.UniformNode<'float'>;
    readonly absorptionDepth: THREE.UniformNode<'float'>;
    readonly keySpecularColor: THREE.UniformNode<'color'>;
    readonly keySpecularIntensity: THREE.UniformNode<'float'>;
  };
  update: (elapsed: number) => void;
  /** Spawns an expanding physical ripple ring at world `(worldX, worldZ)`. */
  triggerRipple: (worldX: number, worldZ: number, strength?: number) => void;
  setColors: (shallow: THREE.ColorRepresentation, deep: THREE.ColorRepresentation) => void;
}

export type AquariumWallSide = 'north' | 'south' | 'east' | 'west';

export interface AquariumSideWallsConfig {
  /** Axis-aligned diorama water volume bounds (used when `paths` is omitted). */
  bounds?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    /** Which faces to generate (default all 4). */
    sides?: readonly AquariumWallSide[];
  };
  /** Custom world-space XZ polylines (`[x, z][]`) for organic curved cutaway rims. */
  paths?: readonly (readonly [number, number][])[];
  /** Resting water surface Y elevation in meters (default `0`). */
  waterY?: number;
  /** Seabed floor Y (constant or `(x, z) => y` callback matching terrain cutaway, default `waterY - 1.4`). */
  bottomY?: number | ((x: number, z: number) => number);
  /** Horizontal subdivisions per straight edge so meniscus tracks waves cleanly (default `48`). */
  segmentsPerEdge?: number;
  /** Wave amplitude matching `createVolumetricWaterSurface` (default `0.024`). */
  waveAmplitude?: number;
  /** Wave spatial frequency matching `createVolumetricWaterSurface` (default `1.25`). */
  waveFrequency?: number;
  /** Wave speed matching `createVolumetricWaterSurface` (default `1.0`). */
  waveSpeed?: number;
  /** Shallow upper cross-section water tint (default `'#2c8890'`). */
  shallowColor?: THREE.ColorRepresentation;
  /** Deep lower cross-section water tint (default `'#051622'`). */
  deepColor?: THREE.ColorRepresentation;
  /** Luminous top meniscus rim color (default `'#c8f2f7'`). */
  meniscusColor?: THREE.ColorRepresentation;
  /** Meniscus band height in normalized UV space `0..0.2` (default `0.036`). */
  meniscusThickness?: number;
  /** Animated underwater caustic light ribbon tint (default `'#78dfeb'`). */
  causticColor?: THREE.ColorRepresentation;
  /** Caustic ribbon intensity along cross-section walls (default `0.45`). */
  causticIntensity?: number;
  /** Overall cutaway water wall translucency (default `0.34` for crystal-clear underwater viewing). */
  opacity?: number;
  /** Highlight sharp 90° vertical cutaway water corners with a crisp refractive glass edge line (default `true`). */
  highlightCorners?: boolean;
}

export interface AquariumSideWallsHandle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicNodeMaterial;
  readonly uniforms: {
    readonly time: THREE.UniformNode<'float'>;
    readonly shallowColor: THREE.UniformNode<'color'>;
    readonly deepColor: THREE.UniformNode<'color'>;
    readonly meniscusColor: THREE.UniformNode<'color'>;
    readonly causticColor: THREE.UniformNode<'color'>;
    readonly causticIntensity: THREE.UniformNode<'float'>;
    readonly opacity: THREE.UniformNode<'float'>;
    readonly waveAmplitude: THREE.UniformNode<'float'>;
    readonly waveSpeed: THREE.UniformNode<'float'>;
  };
  update: (elapsed: number) => void;
  setColors: (shallow: THREE.ColorRepresentation, deep: THREE.ColorRepresentation) => void;
}

export interface UnderwaterGodRaysConfig {
  /** World-space bounds `[minX, maxX, minZ, maxZ]` inside the water basin. */
  bounds: [number, number, number, number];
  /** Top Y (just beneath water surface, default `-0.04`). */
  topY?: number;
  /** Bottom Y (seabed depth, default `-2.0`). */
  bottomY?: number;
  /** Number of diagonal translucent caustic ray sheets (default `7`). */
  sheetCount?: number;
  /** Slant offset `[dx, dz]` from top to bottom matching sun/moon refraction direction (default `[-0.55, 0.35]`). */
  slant?: [number, number];
  /** Underwater ray color (default `'#78f0e4'`). */
  color?: THREE.ColorRepresentation;
  /** Additive brightness intensity (default `0.24`). */
  intensity?: number;
}

export interface UnderwaterGodRaysHandle {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshBasicNodeMaterial;
  readonly uniforms: {
    readonly time: THREE.UniformNode<'float'>;
    readonly color: THREE.UniformNode<'color'>;
    readonly intensity: THREE.UniformNode<'float'>;
  };
  update: (elapsed: number) => void;
}
