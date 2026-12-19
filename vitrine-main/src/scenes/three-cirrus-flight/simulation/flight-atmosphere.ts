import {
  CRUISE_ALTITUDE_FT,
  CRUISE_ALTITUDE_METERS,
  CRUISE_DEFAULT_TAS_KT,
  CRUISE_ISA_OAT_C,
  CRUISE_MAX_TAS_KT,
  CRUISE_MIN_TAS_KT,
  METERS_TO_FEET,
} from '../config/constants';
import { ALPINE_ROUTE, SPAWN } from '../config/regions.catalog';
import type { FlightTelemetry, WeatherPreset } from '../types';

export const GRAVITY = 9.80665;
const GAS_CONSTANT_AIR = 287.05;
export const MPS_TO_KT = 1.94384449;
export const KT_TO_MPS = 1 / MPS_TO_KT;
export const MPS_TO_FPM = 196.850394;
export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

const ISA_SEA_LEVEL_TEMP_K = 288.15;
const ISA_TROPOPAUSE_M = 11000;
const ISA_TROPOPAUSE_TEMP_K = 216.65;
const ISA_LAPSE_K_PER_M = 0.0065;
const ISA_DENSITY_EXP = 4.25588;
const ISA_TROPOPAUSE_SIGMA = Math.pow(
  ISA_TROPOPAUSE_TEMP_K / ISA_SEA_LEVEL_TEMP_K,
  ISA_DENSITY_EXP,
);
export const STD_BARO_INHG = 29.92;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDegFromYaw(y: number): number {
  const deg = (-y * RAD_TO_DEG) % 360;
  return deg < 0 ? deg + 360 : deg;
}

export function computeThrottleForTas(tasKt: number): number {
  const span = Math.max(1, CRUISE_MAX_TAS_KT - CRUISE_MIN_TAS_KT);
  return clamp(0.32 + ((tasKt - CRUISE_MIN_TAS_KT) / span) * 0.64, 0.24, 1.0);
}

export function sampleIsaAtmosphere(altitudeMeters: number): { sigma: number; oatC: number } {
  const h = clamp(altitudeMeters, 0, 20000);
  if (h <= ISA_TROPOPAUSE_M) {
    const tempRatio = Math.max(0.5, 1 - (ISA_LAPSE_K_PER_M * h) / ISA_SEA_LEVEL_TEMP_K);
    const sigma = Math.pow(tempRatio, ISA_DENSITY_EXP);
    const oatC = 15 - (h * METERS_TO_FEET * 1.98) / 1000;
    return { sigma, oatC };
  }
  const dh = h - ISA_TROPOPAUSE_M;
  const sigma =
    ISA_TROPOPAUSE_SIGMA * Math.exp((-GRAVITY * dh) / (GAS_CONSTANT_AIR * ISA_TROPOPAUSE_TEMP_K));
  return { sigma, oatC: CRUISE_ISA_OAT_C };
}

export function getWeatherTurbulenceScale(weather: WeatherPreset): number {
  switch (weather) {
    case 'clear-alpine':
      return 0.16;
    case 'golden-cumulus':
      return 0.32;
    case 'overcast-rain':
      return 0.68;
    case 'thunderstorm':
      return 1.18;
    case 'imc-storm':
      return 1.52;
  }
}

export function sampleTurbulence(t: number, phase: number): number {
  return (
    Math.sin(t * 1.13 + phase) * 0.46 +
    Math.sin(t * 2.47 + phase * 1.71) * 0.31 +
    Math.sin(t * 4.91 + phase * 2.39) * 0.16 +
    Math.sin(t * 9.17 + phase * 0.63) * 0.07
  );
}

export function selectNearestTourWaypoint(posX: number, posZ: number, yawRad: number): number {
  let bestIdx = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  const fx = -Math.sin(yawRad);
  const fz = -Math.cos(yawRad);

  for (let i = 0; i < ALPINE_ROUTE.length; i += 1) {
    const wp = ALPINE_ROUTE[i];
    if (!wp) continue;
    const dx = wp.x - posX;
    const dz = wp.z - posZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 1800) continue;
    const dot = (dx * fx + dz * fz) / Math.max(1, dist);
    const score = dist * (1.48 - dot * 0.68);
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function createInitialTelemetry(initialThrottle: number): FlightTelemetry {
  const initialIsa = sampleIsaAtmosphere(CRUISE_ALTITUDE_METERS);
  return {
    iasKt: CRUISE_DEFAULT_TAS_KT * Math.sqrt(initialIsa.sigma),
    tasKt: CRUISE_DEFAULT_TAS_KT,
    altFt: CRUISE_ALTITUDE_FT,
    aglFt: CRUISE_ALTITUDE_FT - 2600,
    vsiFpm: 0,
    headingDeg: headingDegFromYaw(SPAWN.yaw),
    pitchDeg: 0,
    rollDeg: 0,
    throttle: initialThrottle,
    rpm: 2500,
    aoaDeg: 2.2,
    gLoad: 1.0,
    flaps: 0,
    stall: false,
    onGround: false,
    weather: 'golden-cumulus',
    inCloud: 0,
    posX: SPAWN.x,
    posY: CRUISE_ALTITUDE_METERS,
    posZ: SPAWN.z,
    region: 'swiss-alps',
    oatC: initialIsa.oatC,
    baroInHg: STD_BARO_INHG,
    activeWaypoint: ALPINE_ROUTE[0].name,
  };
}
