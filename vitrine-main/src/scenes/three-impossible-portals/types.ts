import type { ParamRecord } from '@engine/core/inspector';
import type { ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import type * as THREE from 'three/webgpu';

export type TrackDisposable = <T extends { dispose: () => void }>(item: T) => T;
export type FloatUniformNode = THREE.UniformNode<'float', number>;

export type PortalRealmId = 'station' | 'tokyo' | 'kyoto';

export interface ThreeImpossiblePortalsParams extends ParamRecord {
  bloomIntensity: number;
  rainIntensity: number;
  frameAccent: number;
  realmMotion: number;
  doorSpin: boolean;
  doorSpinSpeed: number;
  turntable: boolean;
}

export interface PortalShotSpec {
  id: number;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  turntable?: boolean;
}

export interface ThreeImpossiblePortalsHandle {
  controller: ThreeWebGPUController;
  setShot: (shotId: number) => void;
  setCamera: (pos: [number, number, number], target: [number, number, number]) => void;
  setDoorYaw: (yaw: number) => void;
  setLoopPeriod: (periodSimSec: number, startDoorYaw?: number) => void;
  setParticlesVisible: (visible: boolean) => void;
  stepThroughPortal: (realm: PortalRealmId) => void;
  getActiveRealm: () => PortalRealmId;
}

export type HeroMeshId =
  | 'station_bench'
  | 'vintage_suitcase'
  | 'wet_floor_sign'
  | 'station_clock'
  | 'canopy_lamp'
  | 'alley_crate'
  | 'tokyo_street_lamp'
  | 'postbox_showa'
  | 'torii_vermilion'
  | 'torii_dark'
  | 'kyoto_lantern_stone'
  | 'kyoto_stone_step'
  | 'tokyo_vending'
  | 'izakaya_lantern'
  | 'umbrella_handle'
  | 'umbrella_canopy'
  | 'kyoto_maple_trunk'
  | 'kyoto_maple_leaves'
  | 'kyoto_bamboo_stalks'
  | 'kyoto_bamboo_leaves';

export type HeroGeometryMap = Record<HeroMeshId, THREE.BufferGeometry>;

export interface PortalRealmHandle {
  scene: THREE.Scene;
  returnPortalMesh: THREE.Mesh;
  returnFrameGroup: THREE.Group;
  exitMarker: THREE.Object3D;
  insideCameraPos: [number, number, number];
  insideCameraTarget: [number, number, number];
  setGodRaysVisible: (visible: boolean) => void;
  update: (simTime: number) => void;
}
