import * as THREE from 'three/webgpu';
import type { ThreeImpossiblePortalsParams } from '../types';

export const DEFAULT_PORTAL_PARAMS: ThreeImpossiblePortalsParams = {
  bloomIntensity: 0.28,
  rainIntensity: 1.0,
  frameAccent: 1.0,
  realmMotion: 1.0,
  doorSpin: true,
  doorSpinSpeed: 0.32,
  turntable: false,
};

export const PORTAL_W = 2.66;
export const PORTAL_H = 3.92;
export const DOOR_POS = new THREE.Vector3(1.45, 0.0, 1.02);
export const DOOR_YAW = -Math.PI * 0.34;
export const RAIN_COUNT = 4096;
export const SPLASH_COUNT = 280;
export const ASSET_BASE = '/assets/three-impossible-portals';
