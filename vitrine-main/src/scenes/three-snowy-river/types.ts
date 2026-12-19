import type { ParamRecord, Vec2Value } from '@engine/core/inspector';
import type { LoadedGLB, PBRTextureSet } from '@engine/three/asset-loader';
import type { ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import type * as THREE from 'three/webgpu';
import type { createSharedRiverUniforms } from './environment/uniforms';
import type { ProceduralPBRMaps } from './textures/kernel';

export type RiverMoodId = 'moonlit-night' | 'indigo-twilight' | 'xuan-mist' | 'winter-dawn';

export interface SnowyRiverParams extends ParamRecord {
  mood: RiverMoodId;
  snowSpeed: number;
  windBias: Vec2Value;
  mistDensity: number;
  lanternGlow: number;
  snowCoverage: number;
  autoDrift: boolean;
}

export interface MoodPalette {
  label: string;
  bgInner: THREE.Color;
  bgOuter: THREE.Color;
  keyColor: THREE.Color;
  keyIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  fillColor: THREE.Color;
  fillGround: THREE.Color;
  fillIntensity: number;
  envIntensity: number;
  snowTint: THREE.Color;
  lanternColor: THREE.Color;
  lanternBoost: number;
  waterShallow: THREE.Color;
  waterDeep: THREE.Color;
  waterTint: THREE.Color;
  reflectionGain: number;
  exposure: number;
}

export type ActiveMoodPalette = Omit<MoodPalette, 'label'>;

export interface CameraShotSpec {
  id: number;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  drift?: boolean;
}

export interface SnowyRiverSceneHandle {
  controller: ThreeWebGPUController;
  setShot: (shotId: number) => void;
  cycleMood: () => RiverMoodId;
  setMood: (mood: RiverMoodId) => void;
  triggerRipple: (x?: number, z?: number, strength?: number) => void;
  pulseLantern: () => void;
  triggerTreeSnowfall: (treeIdx?: number) => void;
  launchHeron: () => void;
  setWaterEnabled: (enabled: boolean) => void;
  setParticlesVisible: (visible: boolean) => void;
  getWaterFill: () => number;
  getActiveShot: () => number;
}

export type SharedRiverUniforms = ReturnType<typeof createSharedRiverUniforms>;

export interface LoadedSnowyRiverAssets {
  glbAsset: LoadedGLB;
  graniteWebP: PBRTextureSet;
  cedarWebP: PBRTextureSet;
  clayTileWebP: PBRTextureSet;
  soilWebP: PBRTextureSet;
  riverbedWebP: PBRTextureSet;
  pineBoughWebP: PBRTextureSet;
  fernFrondWebP: PBRTextureSet;
  snowMicroPBR: ProceduralPBRMaps;
  bambooWeavePBR: ProceduralPBRMaps;
  strawPBR: ProceduralPBRMaps;
  barkPBR: ProceduralPBRMaps;
  bambooCulmPBR: ProceduralPBRMaps;
  lanternTex: THREE.CanvasTexture;
  cottageWindowTex: THREE.CanvasTexture;
  ferrySignTex: THREE.CanvasTexture;
}
