import type { ArmorZoneSpec, CraterSpec, LeopardBattlefieldParams } from '../types';

export const ASSET_BASE = '/assets/three-leopard-battlefield';

export const DEFAULT_LEOPARD_PARAMS: LeopardBattlefieldParams = {
  combatTempo: 1.0,
  fireIntensity: 1.0,
  moonlight: 1.15,
  bloomStrength: 0.28,
  autoCombat: true,
  autoOrbit: false,
};

export const EMBER_PARTICLE_COUNT = 1_024;

export const SLAB_HALF_X = 6.3;
export const SLAB_HALF_Z = 6.1;
export const SLAB_BASE_Y = -1.42;
export const PUDDLE_Y = -0.055;
export const SIDEWALK_Y = 0.175;

export const DRUM_X = 2.45;
export const DRUM_Z = -0.78;
export const RUIN_FIRE_X = -3.35;
export const RUIN_FIRE_Y = 0.55;
export const RUIN_FIRE_Z = -3.15;

export const SHELL_CRATERS: readonly CraterSpec[] = [
  { x: 2.1, z: 2.55, radius: 1.76, depth: 0.29 },
  { x: -2.75, z: 2.95, radius: 1.36, depth: 0.25 },
  { x: 3.55, z: -2.65, radius: 1.28, depth: 0.24 },
  { x: -0.15, z: 4.15, radius: 1.18, depth: 0.18 },
];

export const ARMOR_HIT_ZONES: readonly ArmorZoneSpec[] = [
  { onTurret: true, pos: [0.58, 0.48, 1.16], normal: [0.46, 0.52, 0.72] },
  { onTurret: true, pos: [0.76, 0.42, 0.94], normal: [0.64, 0.44, 0.63] },
  { onTurret: true, pos: [-0.58, 0.48, 1.16], normal: [-0.46, 0.52, 0.72] },
  { onTurret: true, pos: [-0.76, 0.42, 0.94], normal: [-0.64, 0.44, 0.63] },
  { onTurret: true, pos: [1.06, 0.4, 0.15], normal: [0.96, 0.16, 0.22] },
  { onTurret: true, pos: [-1.06, 0.4, 0.15], normal: [-0.96, 0.16, 0.22] },
  { onTurret: false, pos: [0.34, 0.92, 2.08], normal: [0.06, 0.96, 0.26] },
  { onTurret: false, pos: [-0.34, 0.92, 2.08], normal: [-0.06, 0.96, 0.26] },
  { onTurret: false, pos: [1.356, 0.64, 1.45], normal: [0.98, 0.08, 0.14] },
];

export const ARTILLERY_ZONES: readonly [number, number][] = [
  [2.35, 2.65],
  [-2.85, 3.05],
  [3.65, -2.55],
  [3.85, 1.25],
  [-3.65, -0.45],
  [0.25, 4.25],
];

export const THREAT_TARGETS_WORLD: readonly [number, number, number][] = [
  [3.85, 0.58, 0.55],
  [4.35, 0.56, -0.95],
  [3.65, 0.52, 2.15],
  [-4.15, 0.54, 2.35],
  [-2.55, 0.42, 0.65],
  [2.35, 0.36, -3.55],
  [3.55, 0.32, 3.45],
];
