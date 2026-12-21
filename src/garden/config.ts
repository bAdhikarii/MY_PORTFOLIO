import * as THREE from "three";
import { clamp, fbm2, lerp, smoothstep } from "./utils";

/* ------------------------------------------------------------------ */
/*  Public option types                                                */
/* ------------------------------------------------------------------ */

export type ClockName = "local" | "dawn" | "noon" | "dusk" | "night";
export type WeatherName = "auto" | "clear" | "mist" | "drizzle" | "rain" | "windy";
export type QualityName = "standard" | "high" | "ultra";
export type SeasonName = "spring" | "summer" | "autumn" | "winter";

export const CLOCK_ORDER: ClockName[] = ["local", "dawn", "noon", "dusk", "night"];
export const WEATHER_ORDER: WeatherName[] = ["auto", "clear", "mist", "drizzle", "rain", "windy"];
export const QUALITY_ORDER: QualityName[] = ["standard", "high", "ultra"];
export const SEASON_KEYS: SeasonName[] = ["spring", "summer", "autumn", "winter"];

/** Hour of the fixed time presets (fractional hours, 24h clock). */
export const CLOCK_HOURS: Record<Exclude<ClockName, "local">, number> = {
  dawn: 6.18,
  noon: 12.0,
  dusk: 18.32,
  night: 22.4,
};

/** Fixed weather presets mapped to the four weather channels. */
export const WEATHER_PRESETS: Record<
  Exclude<WeatherName, "auto">,
  { mist: number; drizzle: number; rain: number; gust: number }
> = {
  clear: { mist: 0, drizzle: 0, rain: 0, gust: 0 },
  mist: { mist: 1, drizzle: 0, rain: 0, gust: 0 },
  drizzle: { mist: 0, drizzle: 1, rain: 0, gust: 0.15 },
  rain: { mist: 0, drizzle: 0, rain: 1, gust: 0.35 },
  windy: { mist: 0, drizzle: 0, rain: 0, gust: 1 },
};

/** Auto weather follows the original garden's 90-minute passing-shower cycle. */
const AUTO_SCHEDULE: { at: number; w: WeatherVec }[] = [
  { at: 0, w: { mist: 0, drizzle: 0, rain: 0, gust: 0 } },
  { at: 20, w: { mist: 1, drizzle: 0, rain: 0, gust: 0 } },
  { at: 29, w: { mist: 0, drizzle: 0, rain: 0, gust: 0 } },
  { at: 44, w: { mist: 0, drizzle: 1, rain: 0, gust: 0.1 } },
  { at: 53, w: { mist: 0, drizzle: 0, rain: 1, gust: 0.3 } },
  { at: 58, w: { mist: 0, drizzle: 1, rain: 0, gust: 0.1 } },
  { at: 63, w: { mist: 1, drizzle: 0, rain: 0, gust: 0 } },
  { at: 70, w: { mist: 0, drizzle: 0, rain: 0, gust: 0 } },
];

export interface WeatherVec {
  mist: number;
  drizzle: number;
  rain: number;
  /** Dry wind strength: sways plants, boosts petal and leaf drift, no rain. */
  gust: number;
}

export function targetWeather(name: WeatherName, localHour: number): WeatherVec {
  if (name !== "auto") return { ...WEATHER_PRESETS[name] };
  const minute = (((localHour * 60) % 90) + 90) % 90;
  let i = 0;
  while (i + 1 < AUTO_SCHEDULE.length && minute >= AUTO_SCHEDULE[i + 1].at) i++;
  const a = AUTO_SCHEDULE[i];
  const b = AUTO_SCHEDULE[(i + 1) % AUTO_SCHEDULE.length];
  const end = i + 1 < AUTO_SCHEDULE.length ? AUTO_SCHEDULE[i + 1].at : 90;
  const t = smoothstep(end - 1, end, minute);
  return {
    mist: lerp(a.w.mist, b.w.mist, t),
    drizzle: lerp(a.w.drizzle, b.w.drizzle, t),
    rain: lerp(a.w.rain, b.w.rain, t),
    gust: lerp(a.w.gust, b.w.gust, t),
  };
}

/* ------------------------------------------------------------------ */
/*  Scene layout constants                                             */
/* ------------------------------------------------------------------ */

export const ISLAND = { rx: 12.6, rz: 8.7 } as const;
export const PAVILION = { x: 0.8, y: 2.72, z: -0.8 } as const;

/** The companion estate island: larger than the pavilion island, with a lakeside villa. */
export const ESTATE = {
  x: 31.2,
  z: -7.4,
  rx: 15.0,
  rz: 10.3,
  peak: 2.68,
  houseY: 2.3,
  houseZ: -1.25,
} as const;

/** The stair climbs down from the pavilion's front-right towards the water. */
export const STAIR = {
  ax: 2.1,
  az: 0.82,
  bx: 6.3,
  bz: 4.9,
  top: 2.42,
  // Bottom tread meets the Island-1 dock deck (0.395) so the landing and
  // dock lip form one flush walkable surface.
  bottom: 0.42,
  width: 1.5,
  steps: 9,
} as const;

/** Island-1 boat dock at the bottom of the stone stair (shared by terrainField/terrain). */
export const I1_DOCK_BASE = { x: 6.3, z: 4.9 };
export const I1_DOCK_ROT = Math.atan2(6.3 - 2.1, 4.9 - 0.82);
export const I1_DOCK_LEN = 4.2;

export function stairAt(t: number) {
  return {
    x: lerp(STAIR.ax, STAIR.bx, t),
    z: lerp(STAIR.az, STAIR.bz, t),
    y: lerp(STAIR.top, STAIR.bottom, t),
  };
}

/** Returns parametric t along the stair axis and perpendicular distance. */
export function stairLocal(x: number, z: number) {
  const dx = STAIR.bx - STAIR.ax;
  const dz = STAIR.bz - STAIR.az;
  const len2 = dx * dx + dz * dz;
  const t = ((x - STAIR.ax) * dx + (z - STAIR.az) * dz) / len2;
  const px = STAIR.ax + dx * clamp(t, 0, 1);
  const pz = STAIR.az + dz * clamp(t, 0, 1);
  const d = Math.hypot(x - px, z - pz);
  return { t, d };
}

/* ------------------------------------------------------------------ */
/*  Shared Village Road Network (keeps grass, shrubs & flowers clear!) */
/* ------------------------------------------------------------------ */

export const VILLAGE_ROADS = {
  /** Main Island (I1): Moon Bridge west abutment -> Monastery / Pavilion front plinth (bridge side ONLY!). */
  i1BridgeToPavilion: [
    [10.55, -2.35],
    [9.45, -1.65],
    [7.9, -1.35],
    [6.35, -1.45],
    [5.95, -0.15],
    [4.8, 0.65],
    [3.4, 0.45],
    [2.35, 0.15],
  ] as [number, number][],
  /** Island 1: pavilion front -> north shoulder -> Scholar Rock overlook bench. */
  i1PavilionToOverlook: [
    [2.35, 0.15],
    [2.6, 1.4],
    [1.2, 2.3],
    [-1.0, 2.4],
    [-3.4, 2.1],
    [-5.3, 1.4],
    [-6.25, 0.98],
  ] as [number, number][],
  /** Island 2: Moon Bridge east abutment -> north of herb garden & tsukubai -> Villa House front door! */
  i2BridgeToHouse: [
    [17.45, -5.85],
    [19.0, -5.95],
    [21.2, -6.15],
    [23.5, -6.45],
    [25.6, -6.95],
    [27.7, -7.0],
    [29.35, -6.35],
    [30.93, -5.96],
  ] as [number, number][],
  /** Island 2: Villa House front porch -> East Tea Veranda -> junction with the back-dock lane.
   *  (The spur on to the Waterfall Overlook bench was removed per owner QA —
   *  the bench moved to the back dock; the lane now ends at the junction.) */
  i2HouseToWaterfall: [
    [30.93, -5.96],
    [32.6, -5.8],
    [34.01, -6.11],
    [36.4, -6.2],
  ] as [number, number][],
  /** Island 2: Curves cleanly behind east tea wing straight DOWN to the BACK-OF-HOUSE Fishing Dock apron (31.7, -16.45)! */
  i2HouseToBackDock: [
    [36.4, -6.2],
    [37.2, -9.2],
    [36.8, -12.9],
    [34.6, -15.2],
    [32.9, -15.85],
    [32.15, -16.15],
    [31.7, -16.45],
  ] as [number, number][],
};

function distToPolyline(x: number, z: number, pts: [number, number][]): number {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1) : 0;
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < minD) minD = d;
  }
  return minD;
}

export function isOnIsland1Road(x: number, z: number, margin = 0): boolean {
  if (distToPolyline(x, z, VILLAGE_ROADS.i1BridgeToPavilion) < 0.78 + margin) return true;
  if (distToPolyline(x, z, VILLAGE_ROADS.i1PavilionToOverlook) < 0.68 + margin) return true;
  return false;
}

const _windDirOut = { x: 1, z: 0 };
/** Shared slow-turning wind direction. Every sway and drift system reads this. */
export function windDirection(time: number) {
  const a = 0.36 + Math.sin(time * 0.05) * 0.34;
  _windDirOut.x = Math.cos(a);
  _windDirOut.z = Math.sin(a);
  return _windDirOut;
}

export interface WindSample {
  /** Wind velocity components (m/s-ish, baseSpeed-scaled). */
  x: number;
  z: number;
  speed: number;
}
const _windOut: WindSample = { x: 1, z: 0, speed: 1 };
// Shelter discs [x, z, radius, strength]: pavilion roof, estate house, hero pine canopy.
const WIND_SHELTERS: readonly (readonly [number, number, number, number])[] = [
  [PAVILION.x, PAVILION.z, 3.4, 0.72],
  [ESTATE.x, ESTATE.z + ESTATE.houseZ, 5.2, 0.78],
  [-2.35, -1.25, 3.4, 0.55],
];

/**
 * Spatial wind field (P1 EnvFields v1): the shared direction modulated by an
 * advected gust-noise field (sampled in wind-aligned coordinates travelling
 * downwind), shelter discs around structures/canopies, and a height profile.
 * `baseSpeed` is the global wind scalar (atmo.wind). CPU consumers (particles,
 * rain slant, boat drift) sample this directly; GPU sway shaders keep their
 * phase-travel approximation for now.
 */
export function sampleWind(
  x: number,
  z: number,
  y: number,
  time: number,
  baseSpeed: number,
  out: WindSample = _windOut
): WindSample {
  const wd = windDirection(time);
  // Gusts advect downwind: noise coords move against the wind over time.
  const along = x * wd.x + z * wd.z - time * 2.3;
  const across = -x * wd.z + z * wd.x;
  const gust = 0.55 + 0.95 * fbm2(along * 0.07 + 3.1, across * 0.07 - 1.7, 3);
  let shelter = 1;
  for (let i = 0; i < WIND_SHELTERS.length; i++) {
    const s = WIND_SHELTERS[i];
    const d = Math.hypot(x - s[0], z - s[1]);
    if (d < s[2] * 1.6) shelter *= 1 - s[3] * smoothstep(s[2] * 1.6, s[2] * 0.5, d);
  }
  const heightProfile = 0.65 + 0.35 * Math.pow(clamp(y, 0, 25) / 10, 0.25);
  const speed = Math.max(0.02, baseSpeed * gust * shelter * Math.min(heightProfile, 1.15));
  out.x = wd.x * speed;
  out.z = wd.z * speed;
  out.speed = speed;
  return out;
}

export function isOnIsland2Road(worldX: number, worldZ: number, margin = 0): boolean {
  if (distToPolyline(worldX, worldZ, VILLAGE_ROADS.i2BridgeToHouse) < 0.78 + margin) return true;
  if (distToPolyline(worldX, worldZ, VILLAGE_ROADS.i2HouseToWaterfall) < 0.58 + margin) return true;
  if (distToPolyline(worldX, worldZ, VILLAGE_ROADS.i2HouseToBackDock) < 0.56 + margin) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/*  Seasonal foliage palettes                                          */
/* ------------------------------------------------------------------ */

const C = (hex: string) => new THREE.Color(hex);

/** Five leaf color variants per season (sRGB hex → linear Colors). */
export const LEAF_PALETTES: THREE.Color[][] = [
  ["#a3c24d", "#bcd363", "#84a944", "#d6e184", "#94b956"].map(C), // spring
  ["#5f8f38", "#7ea948", "#4c7f32", "#a1c157", "#6f9d44"].map(C), // summer
  ["#d98b35", "#eaaa4c", "#bd6029", "#f2ca6c", "#cd7f35"].map(C), // autumn
  ["#6b836d", "#849a82", "#566a5b", "#9dac95", "#bdc9c2"].map(C), // winter
];

export const LEAF_DENSITY = [0.93, 1.0, 0.9, 0.34];
export const LEAF_SIZE_FACTOR = [1.0, 1.04, 0.96, 0.88];

/** Grass blade palettes. */
export const GRASS_PALETTES: THREE.Color[][] = [
  ["#8aa843", "#a5c15c", "#78983c", "#c2d672", "#96b250"].map(C),
  ["#5c8231", "#78993f", "#4c6f28", "#90ab54", "#6a8d38"].map(C),
  ["#a08c3a", "#b9a04a", "#86722d", "#c9b568", "#91833a"].map(C),
  ["#7d8c72", "#95a088", "#6a7864", "#b5bda9", "#a7b09b"].map(C),
];

export const SNOW_CAPS = ["#e7edf3", "#d8e2ea", "#f4f7fa"];

/* ------------------------------------------------------------------ */
/*  Atmosphere palettes & evaluation                                   */
/* ------------------------------------------------------------------ */

interface Anchor {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  sunColor: THREE.Color;
  sunElev: number;
  sunAz: number;
  sunIntensity: number;
  moonColor: THREE.Color;
  moonElev: number;
  moonAz: number;
  moonIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  exposure: number;
  lantern: number;
  stars: number;
  cloudCover: number;
}

const NIGHT: Anchor = {
  skyTop: C("#060b1c"),
  skyHorizon: C("#1a2444"),
  cloudLit: C("#2a3457"),
  cloudShade: C("#101627"),
  sunColor: C("#ffb48a"),
  sunElev: -0.36,
  sunAz: 0.36,
  sunIntensity: 0.0,
  moonColor: C("#bccaff"),
  moonElev: 0.32,
  moonAz: -0.34,
  moonIntensity: 0.62,
  hemiSky: C("#2f4174"),
  hemiGround: C("#0c111e"),
  hemiIntensity: 0.55,
  fogColor: C("#0e1830"),
  fogDensity: 0.00115,
  waterDeep: C("#030913"),
  waterShallow: C("#15243a"),
  exposure: 1.0,
  lantern: 1.0,
  stars: 1.0,
  cloudCover: 0.22,
};

const DAWN: Anchor = {
  skyTop: C("#5d70ae"),
  skyHorizon: C("#f0b99f"),
  cloudLit: C("#ffd2bd"),
  cloudShade: C("#8f7ba4"),
  sunColor: C("#ffc59c"),
  sunElev: 0.085,
  sunAz: 0.3,
  sunIntensity: 1.65,
  moonColor: C("#bccaff"),
  moonElev: 0.5,
  moonAz: -0.4,
  moonIntensity: 0.05,
  hemiSky: C("#b6b9d8"),
  hemiGround: C("#5e4e55"),
  hemiIntensity: 0.86,
  fogColor: C("#d0a9a8"),
  fogDensity: 0.00115,
  waterDeep: C("#222c52"),
  waterShallow: C("#6a6386"),
  exposure: 1.04,
  lantern: 0.25,
  stars: 0.04,
  cloudCover: 0.34,
};

const NOON: Anchor = {
  skyTop: C("#2c66ab"),
  skyHorizon: C("#a9cbe6"),
  cloudLit: C("#ffffff"),
  cloudShade: C("#93a9c6"),
  sunColor: C("#fff4e2"),
  sunElev: 1.02,
  sunAz: 0.42,
  sunIntensity: 2.55,
  moonColor: C("#bccaff"),
  moonElev: 0.7,
  moonAz: -0.5,
  moonIntensity: 0.0,
  hemiSky: C("#bcd8f4"),
  hemiGround: C("#56654b"),
  hemiIntensity: 0.95,
  fogColor: C("#aecfe2"),
  fogDensity: 0.00095,
  waterDeep: C("#16405f"),
  waterShallow: C("#3f7fa6"),
  exposure: 0.98,
  lantern: 0.0,
  stars: 0.0,
  cloudCover: 0.3,
};

const DUSK: Anchor = {
  skyTop: C("#4c4179"),
  skyHorizon: C("#da8c82"),
  cloudLit: C("#f8b9a4"),
  cloudShade: C("#7a5273"),
  sunColor: C("#ff9d72"),
  sunElev: 0.052,
  sunAz: 0.36,
  sunIntensity: 1.9,
  moonColor: C("#bccaff"),
  moonElev: 0.3,
  moonAz: -0.3,
  moonIntensity: 0.06,
  hemiSky: C("#d8b2c9"),
  hemiGround: C("#6b564f"),
  hemiIntensity: 0.72,
  fogColor: C("#b8838e"),
  fogDensity: 0.0012,
  waterDeep: C("#0d1230"),
  waterShallow: C("#4f4469"),
  exposure: 1.0,
  lantern: 0.95,
  stars: 0.15,
  cloudCover: 0.46,
};

const SEQ: { h: number; a: Anchor }[] = [
  { h: 0, a: NIGHT },
  { h: 5.8, a: DAWN },
  { h: 12, a: NOON },
  { h: 18.2, a: DUSK },
  { h: 24, a: NIGHT },
];

export interface Atmo {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  cloudLit: THREE.Color;
  cloudShade: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunVis: number;
  moonDir: THREE.Vector3;
  moonColor: THREE.Color;
  moonIntensity: number;
  moonVis: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  exposure: number;
  lantern: number;
  stars: number;
  cloudCover: number;
  wind: number;
  rain: number;
  mist: number;
  reflectivity: number;
  lightDir: THREE.Vector3;
  lightColor: THREE.Color;
  lightIntensity: number;
  sunElev: number;
  /** Sun elevation rate (rad/hour); sign = morning/evening (T3 ephemeris). */
  sunElevRate: number;
  /** Moon elevation (rad, T3 ephemeris) and illuminated fraction 0..1. */
  moonElev: number;
  moonPhaseK: number;
  daylight: number;
}

export function createAtmo(): Atmo {
  return {
    skyTop: new THREE.Color(),
    skyHorizon: new THREE.Color(),
    cloudLit: new THREE.Color(),
    cloudShade: new THREE.Color(),
    sunDir: new THREE.Vector3(0, 0.1, -1),
    sunColor: new THREE.Color(),
    sunIntensity: 1,
    sunVis: 1,
    moonDir: new THREE.Vector3(0, 0.3, -1),
    moonColor: new THREE.Color(),
    moonIntensity: 0,
    moonVis: 0,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1,
    fogColor: new THREE.Color(),
    fogDensity: 0.001,
    waterDeep: new THREE.Color(),
    waterShallow: new THREE.Color(),
    exposure: 1,
    lantern: 0,
    stars: 0,
    cloudCover: 0.3,
    wind: 1,
    rain: 0,
    mist: 0,
    reflectivity: 0.5,
    lightDir: new THREE.Vector3(0, 1, 0),
    lightColor: new THREE.Color(),
    lightIntensity: 1,
    sunElev: 0.5,
    sunElevRate: 0,
    moonElev: 0.4,
    moonPhaseK: 1,
    daylight: 1,
  };
}

const MIST_TINT = C("#b9c2cc");
const _grey = new THREE.Color();
const _tint = new THREE.Color();
const _front = new THREE.Vector3();

function desatTo(color: THREE.Color, amount: number) {
  if (amount <= 0) return;
  const l = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  _grey.setRGB(l, l, l);
  color.lerp(_grey, clamp(amount, 0, 1));
}

/* ------------------------------------------------------------------ */
/*  Ephemeris (T3): real sun/moon directions from compact position     */
/*  math — NOAA-style solar declination/hour-angle for the sun; lunar  */
/*  ecliptic longitude from synodic phase + GMST/LST for the moon.     */
/*  The sim has no calendar date, so each season maps to a fixed       */
/*  representative date (spring Apr 15, summer solstice, autumn        */
/*  equinox, winter solstice) blended by the season weights; the       */
/*  observer sits at Tokyo (35.68°N, 139.69°E, JST ≈ UTC+9). World    */
/*  axes: +x = east, −z = north (the convention sky/water already use).*/
/*  Anchor sunElev/sunAz/moonElev/moonAz fields now only envelope      */
/*  colours/intensities — directions come from here.                   */
/* ------------------------------------------------------------------ */

const D2R = Math.PI / 180;
const LAT_RAD = 35.68 * D2R;
const LON_RAD = 139.69 * D2R;
const _tmpDir = new THREE.Vector3();

function gardenDayOfYear(seasonW: number[] | undefined, winter: number): number {
  const SEASON_DOY = [105, 172, 266, 355];
  if (seasonW && seasonW.length === 4) {
    let sum = 0;
    let acc = 0;
    for (let i = 0; i < 4; i++) {
      const wgt = Math.max(0, seasonW[i] || 0);
      acc += wgt * SEASON_DOY[i];
      sum += wgt;
    }
    if (sum > 0.001) return acc / sum;
  }
  return 172 + (355 - 172) * clamp(winter, 0, 1);
}

/** Equatorial (declination, hour angle) → horizon direction; returns elevation (rad). */
function equatorialToDir(dec: number, hourAngle: number, out: THREE.Vector3): number {
  const sinEl = Math.sin(dec) * Math.sin(LAT_RAD) + Math.cos(dec) * Math.cos(LAT_RAD) * Math.cos(hourAngle);
  const el = Math.asin(clamp(sinEl, -1, 1));
  const east = -Math.cos(dec) * Math.sin(hourAngle);
  const north = Math.sin(dec) * Math.cos(LAT_RAD) - Math.cos(dec) * Math.sin(LAT_RAD) * Math.cos(hourAngle);
  out.set(east, sinEl, -north).normalize();
  return el;
}

function sunDirectionAt(doy: number, hour: number, out: THREE.Vector3): number {
  const decl = -23.44 * D2R * Math.cos((2 * Math.PI * (doy + 10)) / 365);
  const H = (hour - 12) * 15 * D2R;
  return equatorialToDir(decl, H, out);
}

const SYNODIC_DAYS = 29.530588853;
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14);
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const _moonTmp = { el: 0, k: 1 };

function moonDirectionAt(doy: number, hour: number, out: THREE.Vector3): { el: number; k: number } {
  // Garden local time → UTC (JST = UTC+9) for the astronomical epoch math.
  const ms = Date.UTC(2026, 0, 1) + ((doy - 1) * 24 + hour - 9) * 3600000;
  const ageDays = (((ms - NEW_MOON_MS) / 86400000) % SYNODIC_DAYS + SYNODIC_DAYS) % SYNODIC_DAYS;
  const phase = (ageDays / SYNODIC_DAYS) * 2 * Math.PI;
  const k = (1 - Math.cos(phase)) / 2;
  const sunLon = (((doy - 80) / 365.24) * 360) * D2R;
  const moonLon = sunLon + phase;
  const eps = 23.44 * D2R;
  const dec = Math.asin(Math.sin(eps) * Math.sin(moonLon));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(moonLon), Math.cos(moonLon));
  const gmst = (280.46061837 + 360.98564736629 * ((ms - J2000_MS) / 86400000)) * D2R;
  let H = gmst + LON_RAD - ra;
  H = Math.atan2(Math.sin(H), Math.cos(H));
  _moonTmp.el = equatorialToDir(dec, H, out);
  _moonTmp.k = k;
  return _moonTmp;
}

/**
 * Fill `out` with the blended atmosphere for a 24h hour and weather vector.
 * All colors are linear (three.js working color space).
 * `seasonW` (optional) selects the ephemeris date; without it the date is
 * derived from the scalar `winter` weight alone.
 */
export function evaluateAtmosphere(hour: number, w: WeatherVec, winter: number, out: Atmo, seasonW?: number[]) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < SEQ.length - 2 && h >= SEQ[i + 1].h) i++;
  const A = SEQ[i].a;
  const B = SEQ[i + 1].a;
  const k = smoothstep(SEQ[i].h, SEQ[i + 1].h, h);

  out.skyTop.copy(A.skyTop).lerp(B.skyTop, k);
  out.skyHorizon.copy(A.skyHorizon).lerp(B.skyHorizon, k);
  out.cloudLit.copy(A.cloudLit).lerp(B.cloudLit, k);
  out.cloudShade.copy(A.cloudShade).lerp(B.cloudShade, k);
  out.sunColor.copy(A.sunColor).lerp(B.sunColor, k);
  out.moonColor.copy(A.moonColor).lerp(B.moonColor, k);
  out.hemiSky.copy(A.hemiSky).lerp(B.hemiSky, k);
  out.hemiGround.copy(A.hemiGround).lerp(B.hemiGround, k);
  out.fogColor.copy(A.fogColor).lerp(B.fogColor, k);
  out.waterDeep.copy(A.waterDeep).lerp(B.waterDeep, k);
  out.waterShallow.copy(A.waterShallow).lerp(B.waterShallow, k);

  // T3: directions + elevations from the ephemeris (season→date), replacing
  // the anchor-lerped azimuth/elevation. Elevation rate = numeric derivative.
  const doy = gardenDayOfYear(seasonW, winter);
  out.sunElev = sunDirectionAt(doy, h, out.sunDir);
  out.sunElevRate =
    (sunDirectionAt(doy, h + 0.15, _tmpDir) - sunDirectionAt(doy, h - 0.15, _tmpDir)) / 0.3;
  const moonInfo = moonDirectionAt(doy, h, out.moonDir);
  out.moonElev = moonInfo.el;
  out.moonPhaseK = moonInfo.k;
  const sunElev = out.sunElev;

  const baseCloud = lerp(A.cloudCover, B.cloudCover, k);
  const overcast = clamp(w.mist * 0.42 + w.drizzle * 0.62 + w.rain * 0.9, 0, 1);
  const dayFactor = clamp((sunElev + 0.08) * 3.4, 0.08, 1);

  // -- weather-lightening of the sky & fog -------------------------------
  _tint.copy(MIST_TINT).multiplyScalar(lerp(0.16, 1.0, dayFactor));
  const skyDesat = clamp(overcast * 0.86, 0, 0.8);
  desatTo(out.skyTop, skyDesat * 0.6);
  out.skyTop.lerp(_tint, overcast * 0.24);
  desatTo(out.skyHorizon, skyDesat * 0.5);
  out.skyHorizon.lerp(_tint, overcast * 0.4);
  out.cloudShade.lerp(out.skyHorizon, overcast * 0.2);

  out.cloudCover = clamp(baseCloud + w.mist * 0.34 + w.drizzle * 0.5 + w.rain * 0.72 + winter * 0.04, 0, 1);
  out.cloudLit.lerp(out.cloudShade, overcast * 0.42);

  out.sunIntensity = lerp(A.sunIntensity, B.sunIntensity, k) * clamp(1 - w.mist * 0.3 - w.drizzle * 0.55 - w.rain * 0.8, 0, 1);
  out.moonIntensity =
    lerp(A.moonIntensity, B.moonIntensity, k) *
    clamp(1 - overcast * 0.8, 0, 1) *
    (0.22 + 0.78 * out.moonPhaseK) *
    smoothstep(-0.04, 0.1, out.moonElev);
  out.hemiIntensity =
    lerp(A.hemiIntensity, B.hemiIntensity, k) *
    clamp(1 - w.mist * 0.08 - w.drizzle * 0.15 - w.rain * 0.25, 0, 1) *
    (1 + winter * 0.1);
  out.hemiSky.lerp(_tint, overcast * 0.22);
  out.hemiGround.lerp(_tint, overcast * 0.08);

  out.fogColor.lerp(out.skyHorizon, clamp(overcast * 0.55 + 0.28, 0, 1));
  out.fogDensity =
    lerp(A.fogDensity, B.fogDensity, k) * (1 + winter * 0.3) +
    w.mist * 0.0025 +
    w.drizzle * 0.0007 +
    w.rain * 0.0013 +
    w.gust * 0.00025;

  out.waterDeep.lerp(out.fogColor, overcast * 0.32);
  out.waterShallow.lerp(out.fogColor, overcast * 0.22);
  out.waterDeep.multiplyScalar(1 - winter * 0.1);

  out.exposure = lerp(A.exposure, B.exposure, k);
  out.lantern = lerp(A.lantern, B.lantern, k);
  out.stars = lerp(A.stars, B.stars, k) * clamp(1 - out.cloudCover * 0.95, 0, 1);
  out.daylight = smoothstep(-0.06, 0.16, sunElev);

  out.sunVis =
    (out.sunIntensity > 0.015 ? 1 : 0) * clamp(1 - out.cloudCover * 0.93, 0, 1) * smoothstep(-0.025, 0.045, out.sunElev);
  out.moonVis =
    (out.moonIntensity > 0.015 ? 1 : 0) * clamp(1 - out.cloudCover * 0.85, 0, 1) * smoothstep(-0.03, 0.06, out.moonElev);

  out.wind = 1 + w.mist * 0.2 + w.drizzle * 0.55 + w.rain * 0.95 + w.gust * 1.25 + winter * 0.12;
  out.rain = w.drizzle * 0.38 + w.rain;
  out.mist = w.mist;
  out.reflectivity = 0.5 * clamp(1 - w.mist * 0.12 - w.drizzle * 0.2 - w.rain * 0.3 - w.gust * 0.06, 0, 1);

  if (out.sunIntensity >= out.moonIntensity) {
    out.lightColor.copy(out.sunColor);
    out.lightIntensity = out.sunIntensity;
    _front.copy(out.sunDir);
  } else {
    out.lightColor.copy(out.moonColor);
    out.lightIntensity = out.moonIntensity;
    _front.copy(out.moonDir);
  }
  // T2: the visible disc direction IS the key-light direction (sun by day,
  // moon by night) — sky disc, water glitter and the directional light can
  // no longer disagree. The 0.05 elevation floor only prevents under-lighting
  // during the twilight crossover when the winning body's elevation passes 0.
  out.lightDir.copy(_front);
  out.lightDir.y = Math.max(0.05, out.lightDir.y);
  out.lightDir.normalize();
}

/* ------------------------------------------------------------------ */
/*  Shared uniforms (Appendix A task T2): one engine-owned uniform set */
/*  spread into the sky/water ShaderMaterials and injected into the    */
/*  terrain/pavilion/estate MeshStandardMaterials, so sun/moon/wind/   */
/*  light-cycle/climate have a single source of truth. Updated once    */
/*  per sim tick by the engine; derived purely from Atmo + time +      */
/*  wetness/winter, so snapshots need no extra state for it.           */
/* ------------------------------------------------------------------ */

export interface SharedUniforms {
  /** (dawn, day, dusk, night) weights 0..1, derived from sun elevation + rate. */
  uLightCycle: { value: THREE.Vector4 };
  /** (rain, wetness, winter) 0..1. */
  uClimate: { value: THREE.Vector3 };
  uSunDir: { value: THREE.Vector3 };
  uMoonDir: { value: THREE.Vector3 };
  uWindDir: { value: THREE.Vector2 };
  uWindSpeed: { value: number };
  /** Sim seconds (sky uses it as its uTime). */
  uPhase: { value: number };
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uLightCycle: { value: new THREE.Vector4(0, 1, 0, 0) },
    uClimate: { value: new THREE.Vector3(0, 0, 0) },
    uSunDir: { value: new THREE.Vector3(0, 0.2, -1).normalize() },
    uMoonDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
    uWindDir: { value: new THREE.Vector2(1, 0) },
    uWindSpeed: { value: 1 },
    uPhase: { value: 0 },
  };
}

export function updateSharedUniforms(
  u: SharedUniforms,
  atmo: Atmo,
  time: number,
  wetness: number,
  winter: number
): void {
  const twilight = clamp(1 - Math.abs(atmo.sunElev) / 0.24, 0, 1);
  const dawn = clamp(atmo.sunElevRate * 5, 0, 1) * twilight;
  const dusk = clamp(-atmo.sunElevRate * 5, 0, 1) * twilight;
  const day = clamp(atmo.daylight, 0, 1);
  const night = clamp(1 - day - dawn - dusk, 0, 1);
  u.uLightCycle.value.set(dawn, day, dusk, night);
  u.uClimate.value.set(clamp(atmo.rain, 0, 1), clamp(wetness, 0, 1), clamp(winter, 0, 1));
  u.uSunDir.value.copy(atmo.sunDir);
  u.uMoonDir.value.copy(atmo.moonDir);
  const wd = windDirection(time);
  u.uWindDir.value.set(wd.x, wd.z);
  u.uWindSpeed.value = atmo.wind;
  u.uPhase.value = time;
}

/**
 * Register the shared uniforms on a MeshStandardMaterial (chains any
 * existing onBeforeCompile, e.g. estate sway injectors). The fragment
 * hook is deliberately small: up-facing snow dusting in winter and
 * rain-wet darkening, both driven by uClimate so every standard surface
 * answers the same weather. T4/T8 will build height-aware detail here.
 */
export function injectSharedUniforms(mat: THREE.Material, shared: SharedUniforms): void {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m || m.isMeshStandardMaterial !== true) return;
  const prev = m.onBeforeCompile.bind(m);
  const prevKey = m.customProgramCacheKey();
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uClimate = shared.uClimate;
    shader.uniforms.uLightCycle = shared.uLightCycle;
    // three may invoke onBeforeCompile more than once for one material
    // (program variants); guard so declarations are never duplicated.
    if (!shader.fragmentShader.includes("uniform vec3 uClimate;")) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uClimate;\nuniform vec4 uLightCycle;")
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
  {
    vec3 sharedWorldNormal = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    float sharedSnowUp = smoothstep(0.55, 0.85, sharedWorldNormal.y) * clamp(uClimate.z, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.93, 0.97), sharedSnowUp * 0.30);
    diffuseColor.rgb *= 1.0 - clamp(uClimate.x, 0.0, 1.0) * clamp(uClimate.y, 0.0, 1.0) * 0.22;
  }`
        );
    }
  };
  m.customProgramCacheKey = () => `sharedClimate|${prevKey}`;
}
