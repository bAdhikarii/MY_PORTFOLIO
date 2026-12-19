import type { RiverMoodId, SnowyRiverParams } from '../types';

export const SNOW_PARTICLE_COUNT = 8_192;
export const WATER_FLOOR_Y = -2.16;
export const BOAT_FLOAT_DRAFT = -0.088;
export const BOAT_REST_Y = -1.78;
export const BOAT_REST_PITCH = -0.24;
export const BOAT_REST_ROLL = 0.21;
// Heron scale = 1.16; 3-toed feet sit at y ≈ -0.232 in local space -> +0.252 seats feet ~1.7cm into snow crown cap
export const HERO_HERON_FOOT_TO_ROOT_Y = 0.252;
export const HERO_HERON_TREE_IDX = 2;

export const DEFAULT_SNOWY_RIVER_PARAMS: SnowyRiverParams = {
  mood: 'moonlit-night',
  snowSpeed: 1.0,
  windBias: { x: 0.14, y: -0.05 },
  mistDensity: 0.72,
  lanternGlow: 1.35,
  snowCoverage: 1.0,
  autoDrift: false,
};

export const MOOD_ORDER: readonly RiverMoodId[] = [
  'moonlit-night',
  'indigo-twilight',
  'xuan-mist',
  'winter-dawn',
];
