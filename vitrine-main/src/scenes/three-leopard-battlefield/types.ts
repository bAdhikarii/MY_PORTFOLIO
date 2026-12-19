import type { ParamRecord } from '@engine/core/inspector';
import type { LoadedGLB, PBRTextureSet } from '@engine/three/asset-loader';
import type { ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import type * as THREE from 'three/webgpu';

export interface LeopardBattlefieldParams extends ParamRecord {
  combatTempo: number;
  fireIntensity: number;
  moonlight: number;
  bloomStrength: number;
  autoCombat: boolean;
  autoOrbit: boolean;
}

export interface CameraShotSpec {
  readonly id: number;
  readonly label: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export interface CraterSpec {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly depth: number;
}

export interface ArmorZoneSpec {
  readonly onTurret: boolean;
  readonly pos: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

export interface LeopardBattlefieldHandle {
  readonly controller: ThreeWebGPUController;
  setShot: (shotId: number) => void;
  setParticlesVisible: (visible: boolean) => void;
  fireMainGun: (targetWorld?: THREE.Vector3) => void;
  triggerApRicochet: (hitPointWorld?: THREE.Vector3, hitNormalWorld?: THREE.Vector3) => void;
  triggerTracerBurst: (count?: number, hitPointWorld?: THREE.Vector3) => void;
  triggerArtilleryStrike: (impactWorld?: THREE.Vector3) => void;
  toggleBulletTime: () => void;
}

export interface LayerVisibilityState {
  fire: boolean;
  tracers: boolean;
  smoke: boolean;
  craters: boolean;
  lightCone: boolean;
}

export interface SceneSharedUniforms {
  readonly uTime: THREE.UniformNode<'float'>;
  readonly uDt: THREE.UniformNode<'float'>;
  readonly uFirePos: THREE.UniformNode<'vec3'>;
  readonly uRuinFirePos: THREE.UniformNode<'vec3'>;
  readonly uFireStrength: THREE.UniformNode<'float'>;
  readonly uMuzzlePos: THREE.UniformNode<'vec3'>;
  readonly uMuzzleFlash: THREE.UniformNode<'float'>;
  readonly uExplPos: THREE.UniformNode<'vec3'>;
  readonly uExplFlash: THREE.UniformNode<'float'>;
  readonly uMuzzleBlastAlpha: THREE.UniformNode<'float'>;
}

export interface LoadedBattlefieldAssets {
  readonly loadedGlb: LoadedGLB;
  readonly natoArmorPBR: PBRTextureSet;
  readonly asphaltPBR: PBRTextureSet;
  readonly masonryPBR: PBRTextureSet;
  readonly concretePBR: PBRTextureSet;
  readonly strataPBR: PBRTextureSet;
  readonly rustedSteelPBR: PBRTextureSet;
  readonly burlapPBR: PBRTextureSet;
  readonly weedFernPBR: PBRTextureSet;
}

export interface LeopardDetailHandles {
  antennas: {
    group: THREE.Group;
    angleX: number;
    velX: number;
    angleZ: number;
    velZ: number;
    stiffness: number;
  }[];
  exciteAntennas: (impulseX: number, impulseZ: number) => void;
  updateAntennas: (dt: number, elapsed: number) => void;
}

export interface BattlefieldMicroDetailHandles {
  update: (elapsed: number, blastWind: number) => void;
}
