import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  lamp: boolean;
  drive: boolean;
  seconds: number;
  trim: number;
  depthOfField: boolean;
  gain: number;
  wind: number;
  waveGrid: number;
  cloudSpeed: number;
  rain: number;
  mist: number;
  daylight: number;
  exposure: number;
  orbit: boolean;
  practicals: boolean;
}

export const DEFAULT_PARAMS: SceneParams = {
  lamp: true,
  drive: true,
  seconds: 96,
  trim: 0,
  depthOfField: true,
  gain: 1,
  wind: 1,
  waveGrid: 0,
  cloudSpeed: 1,
  rain: 0.86,
  mist: 1,
  daylight: 1,
  exposure: 0,
  orbit: false,
  practicals: true,
};

export const CAMERA_ONLY = 1;
export const REFLECTION_ONLY = 2;
export const ASSETS = 'assets/three-stormglass';
export const SEA_LEVEL = -15.6;
export const NEAR = 0.026;
export const FAR = 2300;
export const INV_DEPTH = `fn depthReciprocal(depth:f32)->f32 { return mix(${1 / 0.026},${1 / 2300},depth); }`;
export const KEEPER_HEIGHT = 1.85;
export const EYE_LEVEL = KEEPER_HEIGHT - 0.11;
export const GALLERY_LEVEL = -0.187;
export const FOCUS = 1.95;
export const START_ANGLE = -0.221;
export type Point = [number, number, number];
