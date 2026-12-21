import * as THREE from "three";
import { ESTATE, ISLAND, PAVILION, type SharedUniforms } from "./config";
import { clamp } from "./utils";
import { SKY_DECLS, SKY_FN, type SkyUniforms } from "./sky";

/**
 * Lake water surface — inspired by the Ultra-Water reference renderer, adapted
 * to a calm garden lake (no FFT cascade, no seabed texture, no post pipeline):
 *
 *  • Gravity-dispersion wave bands: a long swell, a cos-2s spread wind sea and a
 *    capillary band that contributes ONLY slopes (never displacement), so the
 *    surface never aliases into mesh-like ripples.
 *  • Slope variance (LEAN-style) drives shading roughness; the Cox–Munk
 *    unresolved remainder for the wind speed is added as distance grows, so
 *    glitter sharpens near the camera and broadens toward the horizon.
 *  • Roughness-aware Fresnel (Lagarde-style) instead of plain Schlick.
 *  • Full-res MIPMAPPED planar reflection sampled with a light roughness LOD
 *    and composited PREMULTIPLIED over the procedural sky reflection, so the
 *    island reflection stays crisp and smooth on every side rather than
 *    blurring into the sky.
 *  • Pixel-cell facet glints: the GGX lobe resolved as a finite number of
 *    sun-mirroring facets per cell, crossfading between draws so they twinkle.
 *  • Area-ratio caustics: the wave Hessian refracted onto the bed plane gives a
 *    focusing determinant with mean ≈ 1 — it only redistributes direct sun.
 *  • Eikonal-inspired shore train: planar-beach travel time τ = 2√(d/gβ), fronts
 *    that refract around both island contours, Green's-law shoaling, a 0.42×depth
 *    breaking limit, per-set peeling, and foam that erodes from whitewater to
 *    lace with shoreward advection — plus a thin, patchy waterline film so the
 *    shore never reads as a white rim.
 *  • Preserved physics: interactive click ripples, koi wakes, procedural rain
 *    ripple matrix, Beer–Lambert absorption, crest subsurface scatter, lantern
 *    shimmer, rain crown glints and aerial-perspective fog.
 */

const MAX_RIPPLES = 8;
const MAX_KOI = 10;

export interface WaterEnv {
  time: number;
  deep: THREE.Color;
  shallow: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  reflectivity: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunPower: number;
  moonDir: THREE.Vector3;
  moonColor: THREE.Color;
  moonPower: number;
  lantern: number;
  wind: number;
  /** Shared slow-turning wind direction (config.windDirection) — drives wave directions. */
  windDir?: { x: number; z: number };
  rain: number;
  mist: number;
  foamColor: THREE.Color;
  koiStates?: THREE.Vector4[]; // (x, z, headingSin, headingCos)
  boatStates?: THREE.Vector4[]; // [mooredSkiff, driftingSampan, swanA, swanB]
  sampanSpeed?: number; // 0 = moored lapping ring, ~1.0 = full Kelvin V-wake & bow foam
  houseLanternPos?: THREE.Vector3;
  dockLanternPos?: THREE.Vector3;
  bridgeLanternPos?: THREE.Vector3;
  waterfallPos?: THREE.Vector3;
  /** Waterfall flow 0..~1.5 (scales plunge-pool foam/churn; ~0 when frozen/dry). */
  waterfallFlow?: number;
  /** Lake ice coverage 0..1 (EnvFields) — freezes the surface from the shores. */
  ice?: number;
}

/* ------------------------------------------------------------------ */
/*  CPU twin of the shader wave field (evalWindWaves) — buoyancy        */
/* ------------------------------------------------------------------ */
// Every floating thing (sampan, skiff, swans, lily pads, paper lanterns,
// fishing bobber) samples THIS function so they all ride the same swell the
// water shader draws — no more independent sine bobs that disagree in phase.
let wfTime = 0;
let wfWind = 1;
let wfRain = 0;
let wfDx = 0.357;
let wfDz = 0.934;
/** Current lake level (m) from EnvFields — added into every waveHeightAt sample. */
export let lakeLevelNow = 0;

/** Engine calls once per frame after evaluateAtmosphere (mirrors uWind/uRain/uWindDir). */
export function setWaveField(time: number, wind: number, rain: number, dirX: number, dirZ: number, lakeLevel = 0): void {
  wfTime = time;
  wfWind = wind;
  wfRain = rain;
  wfDx = dirX;
  wfDz = dirZ;
  lakeLevelNow = lakeLevel;
}

// Mean of exp(sin(ph) - 1) over one period = e^-1 · I0(1) → lets the sampler
// return a zero-mean heave (troughs negative, crests positive).
const WAVE_MEAN_E = Math.exp(-1) * 1.2660658777520082;

// Wind-sea octaves: [rotation off wind (rad), freq, amp, speed, directional weight]
// — identical constants to evalWindWaves() in the fragment shader above.
const WAVE_SEA: readonly [number, number, number, number, number][] = [
  [0.0, 0.30, 0.034, 0.61, 1.0],
  [0.55, 0.52, 0.023, 0.8, 0.22 + 0.78 * Math.pow(Math.cos(0.55), 4)],
  [-0.5, 0.95, 0.011, 1.08, 0.22 + 0.78 * Math.pow(Math.cos(-0.5), 4)],
  [1.0, 1.65, 0.0062, 1.42, 0.22 + 0.78 * Math.pow(Math.cos(1.0), 4)],
  [-1.3, 2.9, 0.0032, 1.88, 0.22 + 0.78 * Math.pow(Math.cos(-1.3), 4)],
];
const SWELL_C = Math.cos(0.4);
const SWELL_S = Math.sin(0.4);

/** Signed (zero-mean) wave height in metres at world (x, z) for the current wave field. */
export function waveHeightAt(x: number, z: number): number {
  const windSpeed = 2.4 + 6.0 * (wfWind - 1.0) + wfRain * 4.0;
  const chop = (0.58 + 0.55 * wfRain) * (0.72 + 0.34 * wfWind);
  const wsp = clamp(windSpeed / 9.0, 0.18, 1.0);
  const ampScale = 0.58 + 0.9 * wsp;
  const wl = Math.hypot(wfDx, wfDz) || 1;
  const wdx = wfDx / wl;
  const wdz = wfDz / wl;
  let h = 0;
  let mean = 0;
  // long swell: rotated 0.4 rad off the wind, amp 0.055, freq 0.115, speed 0.40
  {
    const dx = SWELL_C * wdx - SWELL_S * wdz;
    const dz = SWELL_S * wdx + SWELL_C * wdz;
    const a = 0.055 * (0.4 + 0.6 * wsp);
    const ph = (x * dx + z * dz) * 0.115 + wfTime * 0.4;
    h += a * Math.exp(Math.sin(ph) - 1.0);
    mean += a * WAVE_MEAN_E;
  }
  // wind sea height octaves (capillary bands have hW = 0 in the shader → skipped)
  for (let i = 0; i < WAVE_SEA.length; i++) {
    const o = WAVE_SEA[i];
    const cs = Math.cos(o[0]);
    const sn = Math.sin(o[0]);
    const dx = cs * wdx - sn * wdz;
    const dz = sn * wdx + cs * wdz;
    const a = o[2] * ampScale * o[4];
    const ph = (x * dx + z * dz) * o[1] + wfTime * o[3];
    h += a * Math.exp(Math.sin(ph) - 1.0);
    mean += a * WAVE_MEAN_E;
  }
  return (h - mean) * chop + lakeLevelNow;
}

export interface BuoySample {
  heave: number;
  slopeFwd: number;
  slopeRight: number;
}

/** 4-point hull buoyancy: heave at centre + surface slopes along forward/right axes. */
export function sampleBuoyancy(
  x: number,
  z: number,
  fwdX: number,
  fwdZ: number,
  halfLen: number,
  halfBeam: number,
  out: BuoySample
): void {
  const rx = fwdZ;
  const rz = -fwdX;
  const hB = waveHeightAt(x + fwdX * halfLen, z + fwdZ * halfLen);
  const hS = waveHeightAt(x - fwdX * halfLen, z - fwdZ * halfLen);
  const hR = waveHeightAt(x + rx * halfBeam, z + rz * halfBeam);
  const hL = waveHeightAt(x - rx * halfBeam, z - rz * halfBeam);
  out.heave = (hB + hS + hR + hL) * 0.25;
  out.slopeFwd = (hB - hS) / (2 * halfLen);
  out.slopeRight = (hR - hL) / (2 * halfBeam);
}

export interface FloatSlopeSample {
  heave: number;
  slopeX: number;
  slopeZ: number;
}

/** Heave + world-axis slopes for small floating discs (lily pads, paper lanterns). */
export function sampleFloatSlope(x: number, z: number, radius: number, out: FloatSlopeSample): void {
  const h = waveHeightAt(x, z);
  const hXp = waveHeightAt(x + radius, z);
  const hXm = waveHeightAt(x - radius, z);
  const hZp = waveHeightAt(x, z + radius);
  const hZm = waveHeightAt(x, z - radius);
  out.heave = h * 0.45 + (hXp + hXm + hZp + hZm) * 0.1375;
  out.slopeX = (hXp - hXm) / (2 * radius);
  out.slopeZ = (hZp - hZm) / (2 * radius);
}

const vert = /* glsl */ `
uniform mat4 uTextureMatrix;
out vec4 vRefl;
out vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vRefl = uTextureMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const frag = /* glsl */ `
precision highp float;
layout(location = 0) out highp vec4 fragColor;
#define gl_FragColor fragColor
uniform sampler2D uReflection;
uniform float uFogDensity;
uniform float uReflectivity;
uniform float uWind;
uniform vec2 uWindDir;
uniform float uRain;
uniform float uMist;
uniform float uSunPower;
uniform float uMoonPower;
uniform float uLantern;
uniform float uDaylight;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoamColor;
uniform vec3 uPavLanternPos;
uniform vec3 uStoneLanternPos;
uniform vec3 uHouseLanternPos;
uniform vec3 uDockLanternPos;
uniform vec3 uBridgeLanternPos;
uniform vec3 uWaterfallPos;
uniform float uWaterfallFlow;
uniform float uIce;
uniform vec4 uRipples[8];
uniform vec4 uKoi[10];
uniform vec4 uBoats[4];
uniform float uSampanSpeed;
uniform vec2 uReflTexel;
${SKY_DECLS}
${SKY_FN}

in vec4 vRefl;
in vec3 vWorld;

const float PI = 3.14159265;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.52);
  return fract(p.x * p.y);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
vec2 rotv(vec2 v, float a) {
  float cs = cos(a), sn = sin(a);
  return vec2(cs * v.x - sn * v.y, sn * v.x + cs * v.y);
}

// Exact shoreline contours (terrain.ts / estate.ts)
float islandEdge(float th) {
  return 1.0
    + 0.055 * sin(th * 3.0 + 0.7)
    + 0.042 * sin(th * 5.0 - 1.2)
    + 0.032 * sin(th * 8.0 + 2.4)
    + 0.018 * sin(th * 13.0 + 0.3);
}
float estateEdge(float th) {
  return 1.0
    + 0.058 * sin(th * 3.0 + 1.4)
    + 0.04 * sin(th * 5.0 - 0.8)
    + 0.03 * sin(th * 8.0 + 2.1)
    + 0.018 * sin(th * 13.0 - 0.6);
}

/* ------------------------------------------------------------------ */
/*  Wave band: one trochoid octave with analytic Hessian + slope MSS   */
/* ------------------------------------------------------------------ */
void waveOct(
  vec2 p, vec2 dir, float freq, float amp, float spd, float t, float w, float hW,
  inout float h, inout vec2 g, inout vec3 hs, inout float mss
) {
  float ph = dot(p, dir) * freq + t * spd;
  float s = sin(ph);
  float c = cos(ph);
  float e = exp(s - 1.0);
  float a = amp * w;
  h += a * e * hW;
  float d1 = a * freq * e * c;                        // dh/d(dir)
  g += dir * d1;
  float d2 = a * freq * freq * e * (c * c - s * c);   // d²h/d(dir)²
  hs.x += d2 * dir.x * dir.x;
  hs.y += d2 * dir.x * dir.y;
  hs.z += d2 * dir.y * dir.y;
  float af = a * freq;
  mss += af * af * 0.5 * 0.108 * w;                   // LEAN-style slope variance
}

void evalWindWaves(
  vec2 p, float t, float camDist, float chop, float windSpeed,
  out vec2 g, out float h, out float mss, out vec3 hs
) {
  g = vec2(0.0);
  h = 0.0;
  mss = 0.0;
  hs = vec3(0.0);

  float aa1 = 1.0 / (1.0 + camDist * 0.02);
  float aa2 = 1.0 / (1.0 + camDist * 0.055);
  float aa3 = 1.0 / (1.0 + camDist * 0.11);
  float aa4 = 1.0 / (1.0 + camDist * 0.24);

  // Wave direction = the shared slow-turning wind (same vector the vegetation
  // sway, petal drift and rain use), so waves and leaves always agree.
  vec2 wd = normalize(uWindDir);
  float wsp = clamp(windSpeed / 9.0, 0.18, 1.0);
  float ampScale = 0.58 + 0.9 * wsp;

  // long swell (rotated 0.4 rad off the wind, weakly wind dependent)
  float sw = 0.4 + 0.6 * wsp;
  waveOct(p, rotv(wd, 0.4), 0.115, 0.055, 0.40, t, sw, 1.0, h, g, hs, mss);

  // wind sea: cos-2s directional spreading about the wind
  float w0 = 0.22 + 0.78 * pow(max(cos(0.0), 0.0), 4.0);
  waveOct(p, wd, 0.30, 0.034 * ampScale, 0.61, t, w0, 1.0, h, g, hs, mss);
  float w1 = 0.22 + 0.78 * pow(max(cos(0.55), 0.0), 4.0);
  waveOct(p, rotv(wd, 0.55), 0.52, 0.023 * ampScale, 0.80, t, w1, 1.0, h, g, hs, mss);
  float w2 = 0.22 + 0.78 * pow(max(cos(-0.5), 0.0), 4.0);
  waveOct(p, rotv(wd, -0.5), 0.95, 0.011 * ampScale, 1.08, t, w2 * aa1, 1.0, h, g, hs, mss);
  float w3 = 0.22 + 0.78 * pow(max(cos(1.0), 0.0), 4.0);
  waveOct(p, rotv(wd, 1.0), 1.65, 0.0062 * ampScale, 1.42, t, w3 * aa2, 1.0, h, g, hs, mss);
  float w4 = 0.22 + 0.78 * pow(max(cos(-1.3), 0.0), 4.0);
  waveOct(p, rotv(wd, -1.3), 2.90, 0.0032 * ampScale, 1.88, t, w4 * aa2, 1.0, h, g, hs, mss);

  // capillary band: slopes only (no displacement), capillary-gravity dispersion
  float w5 = 0.3 + 0.7 * pow(max(cos(0.7), 0.0), 3.0);
  waveOct(p, rotv(wd, 0.7), 4.6, 0.0018 * ampScale, 1.45, t, w5 * aa3, 0.0, h, g, hs, mss);
  float w6 = 0.3 + 0.7 * pow(max(cos(-0.9), 0.0), 3.0);
  waveOct(p, rotv(wd, -0.9), 8.2, 0.0009 * ampScale, 1.95, t, w6 * aa4, 0.0, h, g, hs, mss);
  float w7 = 0.3 + 0.7 * pow(max(cos(0.2), 0.0), 3.0);
  waveOct(p, rotv(wd, 0.2), 13.5, 0.00045 * ampScale, 2.35, t, w7 * aa4, 0.0, h, g, hs, mss);

  g *= chop;
  h *= chop;
}

/* ------------------------------------------------------------------ */
/*  Eikonal-inspired shore train (travel time, shoaling, breakers)     */
/* ------------------------------------------------------------------ */
vec3 shoreTrain(vec2 p, float d, float th, vec2 offDir, float t, float energy, out float billow) {
  billow = 0.0;
  float foam = 0.0;
  vec2 grad = vec2(0.0);
  if (d <= 0.006 || d > 1.25 || energy <= 0.02) return vec3(0.0);

  float beta = 0.115;
  float tau = 2.0 * sqrt(max(d, 1e-4) / (9.81 * beta));
  // fronts refract around the irregular island contours
  tau *= 1.0 + 0.07 * sin(th * 3.0 + 0.7) + 0.05 * sin(th * 5.0 - 1.2);
  float T = mix(5.4, 3.3, clamp(energy, 0.0, 1.0));
  float omega = 6.28318 / T;

  float phA = omega * (tau + t);
  float phB = omega * (tau * 1.16 + t * 1.045 + 2.17);

  float depth = beta * d * 6.0;
  float aCap = 0.21 * max(depth, 0.012);                  // H = 0.42 × depth
  float grow = 0.062 * pow(max(d, 1e-4), -0.25);          // Green's law

  // peeling: sections break early or late, a new layout every wave
  float crestIdx = floor(phA / 6.28318);
  float peel = 0.68 + 0.5 * sin(th * 2.3 + crestIdx * 1.71) * sin(crestIdx * 0.83 + 1.3);
  float brkA = clamp(grow / max(aCap * max(peel, 0.2), 1e-3), 0.0, 1.5);
  float brkB = clamp(grow / max(aCap * max(1.15 - peel * 0.4, 0.2), 1e-3), 0.0, 1.5);

  float crestA = sin(phA);
  float crestB = sin(phB);
  float pinchA = 1.0 + 1.7 * brkA * brkA * pow(max(crestA, 0.0), 3.0);
  float pinchB = 1.0 + 1.7 * brkB * brkB * pow(max(crestB, 0.0), 3.0);

  // Breakers live within ~4 m of the shore; beyond that open water stays clear.
  float gate = smoothstep(0.008, 0.05, d) * (1.0 - smoothstep(0.13, 0.30, d));
  float azw = 0.62 + 0.38 * sin(th * 3.0 + 1.9);

  // crest slope along the offshore normal (shared budget, never folds)
  float cSpeed = max(sqrt(9.81 * max(depth, 0.02)), 0.22);
  float slope =
      (aCap * min(brkA, 1.15) * omega / cSpeed) * cos(phA) * (1.0 + 2.6 * brkA * brkA * pow(max(crestA, 0.0), 2.0))
    + (aCap * 0.62 * min(brkB, 1.15) * omega / cSpeed) * cos(phB) * (1.0 + 2.6 * brkB * brkB * pow(max(crestB, 0.0), 2.0));
  grad = offDir * slope * gate * azw * energy * 0.35;

  // foam: whitewater eroding to lace, advected shoreward at the phase speed
  float foamRaw = smoothstep(0.55, 0.95, max(brkA * max(peel, 0.25), brkB * max(1.15 - peel * 0.4, 0.25)));
  float age = clamp((phA / 6.28318) - 0.52, 0.0, 1.8);
  vec2 fp = p - offDir * (age * 1.35);
  float churn = 0.5 + 0.5 * sin(t * 2.1 + fp.x * 0.9 + fp.y * 0.7);
  float lace = vnoise(fp * 2.3 + 11.7) * 0.58 + vnoise(fp * 5.6 - 4.1) * 0.42;
  lace = mix(lace, lace * (0.55 + 0.45 * churn), 0.5);
  foam = foamRaw * smoothstep(0.30, 0.68, lace) * (1.0 - smoothstep(0.85, 1.7, age)) * gate * azw * energy;

  // thin, patchy waterline film — never a solid white rim
  float film = smoothstep(0.045, 0.008, d) * (0.45 + 0.55 * sin(t * 1.15 + th * 3.7));
  float patches = smoothstep(0.46, 0.86, vnoise(p * 2.1 + vec2(t * 0.22, -t * 0.15)) * 0.75 + 0.25 * film);
  foam = clamp(foam + patches * film * energy * 0.85, 0.0, 1.0);

  billow = foam * (0.5 + 0.5 * lace);
  return vec3(grad, foam);
}

/* ------------------------------------------------------------------ */
/*  Area-ratio caustics: refraction focusing with mean ≈ 1             */
/* ------------------------------------------------------------------ */
float causticField(vec3 hs, float depth, float refr) {
  float k = refr * depth;
  float j00 = 1.0 + k * hs.x;
  float j01 = k * hs.y;
  float j11 = 1.0 + k * hs.z;
  float det = j00 * j11 - j01 * j01;
  return clamp(1.0 / max(abs(det), 0.22), 0.0, 3.2);
}

/* ------------------------------------------------------------------ */
/*  Procedural raindrop ripple matrix (3 layers, GPU, no CPU limit)    */
/* ------------------------------------------------------------------ */
vec3 rainLayer(vec2 p, float t, float scale, float speed, float seedShift) {
  vec2 sp = p * scale;
  vec2 cell = floor(sp);
  vec2 f = fract(sp) - 0.5;

  vec2 g = vec2(0.0);
  float crown = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 nb = vec2(float(x), float(y));
      vec2 id = cell + nb + seedShift;
      vec2 h = hash22(id);
      float life = fract(t * speed * (0.72 + 0.56 * h.x) + h.y);
      float age = life * 1.45;
      if (age > 1.0) continue;
      vec2 center = nb + (hash22(id + 17.3) - 0.5) * 0.78;
      vec2 d = f - center;
      float dist = length(d) + 1e-4;
      float radius = age * 0.44;
      float delta = dist - radius;
      float w = 0.036 + age * 0.045;
      float env = exp(-(delta * delta) / (w * w)) * (1.0 - age) * (1.0 - age);
      float osc = sin(delta * 54.0);
      g += (d / dist) * (osc * env * (0.68 + 0.5 * h.x));
      if (age < 0.12) {
        float cAge = age / 0.12;
        crown += exp(-dist * dist * 210.0) * (1.0 - cAge) * (0.5 + 0.5 * h.y);
      }
    }
  }
  return vec3(g, crown);
}

vec3 evalRainRipples(vec2 p, float t, float rainAmt, float camDist, float shoreMask) {
  if (rainAmt < 0.005 || shoreMask < 0.01) return vec3(0.0);
  float distFade = (1.0 - smoothstep(26.0, 74.0, camDist)) * shoreMask;
  if (distFade < 0.01) return vec3(0.0);
  vec3 r1 = rainLayer(p, t, 0.66, 0.88, 0.0);
  vec3 r2 = rainLayer(p + vec2(3.7, 9.1), t, 0.96, 1.12, 41.7) * smoothstep(0.08, 0.45, rainAmt);
  vec3 r3 = rainLayer(p + vec2(-6.4, 2.3), t, 1.38, 1.3, 97.3) * smoothstep(0.32, 0.85, rainAmt);
  vec2 g = (r1.xy * 0.15 + r2.xy * 0.12 + r3.xy * 0.09) * rainAmt * distFade;
  float crown = (r1.z + r2.z * 0.72 + r3.z * 0.52) * rainAmt * distFade;
  return vec3(g, crown);
}

/* ------------------------------------------------------------------ */
/*  Interactive dispersive click ripples (unchanged physics)           */
/* ------------------------------------------------------------------ */
vec2 evalInteractiveRipples(vec2 p, float t, out float glintOut) {
  vec2 g = vec2(0.0);
  glintOut = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 r = uRipples[i];
    float age = t - r.z;
    if (age <= 0.0 || age > 7.5 || r.w <= 0.001) continue;
    vec2 d = p - r.xy;
    float dist = length(d) + 1e-4;
    float front = age * 1.65;
    float width = 0.36 + age * 0.19;
    float x = (dist - front) / width;
    float env = exp(-x * x) * exp(-age * 0.52) * r.w;
    float wave = (sin(x * 4.4) * 0.72 + sin(x * 8.6 + 0.8) * 0.28) * env;
    g += (d / dist) * wave;
    glintOut += max(0.0, cos(x * 4.4)) * env * 0.55;
  }
  return g;
}

/* ------------------------------------------------------------------ */
/*  Koi wakes (unchanged physics)                                      */
/* ------------------------------------------------------------------ */
vec2 evalKoiWakes(vec2 p, float t) {
  vec2 g = vec2(0.0);
  for (int i = 0; i < 10; i++) {
    vec4 k = uKoi[i];
    vec2 rel = p - k.xy;
    float d2 = dot(rel, rel);
    // Sized for the rescaled koi (~0.6 m incl. tail): short V-wake ~0.95 m long.
    if (d2 > 1.9) continue;
    vec2 fwd = vec2(k.z, k.w);
    vec2 right = vec2(k.w, -k.z);
    float along = -dot(rel, fwd);
    if (along < -0.12 || along > 0.95) continue;
    float side = dot(rel, right);
    float target = 0.05 + along * 0.2;
    float band = abs(side) - target;
    float fade = smoothstep(-0.12, 0.06, along) * pow(1.0 - clamp(along / 0.95, 0.0, 1.0), 1.7);
    float env = exp(-band * band * 46.0) * fade;
    float sgn = side >= 0.0 ? 1.0 : -1.0;
    float osc = sin(along * 16.0 - t * 4.6 + float(i) * 1.3) * 0.55 + sin(band * 26.0) * 0.45;
    g += (right * sgn * 0.65 - fwd * 0.45) * (osc * env * 0.03);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/*  Kelvin boat wakes, stern oar wash, bow crest & hull lapping rings  */
/* ------------------------------------------------------------------ */
vec2 evalBoatWakes(vec2 p, float t, out float foamOut) {
  vec2 g = vec2(0.0);
  foamOut = 0.0;

  // [0]: moored skiff gentle lapping oval ring with organic water breakup
  vec4 mb = uBoats[0];
  vec2 mr = p - mb.xy;
  if (dot(mr, mr) < 20.0) {
    vec2 mfwd = vec2(mb.z, mb.w);
    vec2 mright = vec2(mb.w, -mb.z);
    float dEll = length(vec2(dot(mr, mright) / 0.88, dot(mr, mfwd) / 1.82));
    float ring = exp(-pow(dEll - (1.04 + 0.14 * sin(t * 1.15)), 2.0) * 14.0);
    float ring2 = exp(-pow(dEll - (1.42 + 0.16 * sin(t * 1.15 - 1.2)), 2.0) * 10.0) * 0.55;
    float breakup = 0.55 + 0.45 * vnoise(p * 3.1 + vec2(t * 0.22, -t * 0.18));
    g += normalize(mr + vec2(1e-4)) * sin(dEll * 18.0 - t * 2.5) * (ring + ring2) * 0.036;
    foamOut += smoothstep(0.55, 1.0, ring) * 0.09 * breakup;
  }

  // [1]: Keeper's sampan — true speed-scaled Kelvin V-wake + transverse stern waves + bow crest + lacy oar wash!
  {
    vec4 b = uBoats[1];
    vec2 rel = p - b.xy;
    if (dot(rel, rel) < 165.0) {
      vec2 fwd = vec2(b.z, b.w);
      vec2 right = vec2(b.w, -b.z);
      float along = -dot(rel, fwd); // negative ahead of boat center, positive behind stern
      float side = dot(rel, right);
      float spd = clamp(uSampanSpeed, 0.0, 1.5);
      float moving = smoothstep(0.05, 0.42, spd);

      // Moored lapping ring when docked/stopped
      if (moving < 0.99) {
        float dEll = length(vec2(side / 0.92, along / 2.28));
        float mRing = exp(-pow(dEll - (1.02 + 0.12 * sin(t * 1.05 + 0.8)), 2.0) * 15.0);
        g += normalize(rel + vec2(1e-4)) * sin(dEll * 17.0 - t * 2.2) * mRing * 0.036 * (1.0 - moving);
        foamOut += smoothstep(0.55, 1.0, mRing) * 0.08 * (1.0 - moving);
      }

      if (moving > 0.01 && along > -2.6 && along < 12.2) {
        // 1. Sharp bow displacement crest hugging the curved prow cutwater (-2.3..+0.4)
        float bowZone = smoothstep(-2.45, -1.85, along) * (1.0 - smoothstep(-0.3, 1.2, along));
        float hullHalf = max(0.08, 0.62 * smoothstep(-2.25, -0.5, along));
        float bowDist = abs(abs(side) - hullHalf);
        float bowCrest = exp(-bowDist * bowDist * 16.0) * bowZone;
        float bowNoise = 0.6 + 0.4 * vnoise(p * 4.5 - fwd * t * 1.4);
        float bowSgn = side >= 0.0 ? 1.0 : -1.0;
        g += (right * bowSgn * 0.85 + fwd * 0.48) * bowCrest * 0.12 * moving;
        foamOut += bowCrest * 0.52 * bowNoise * moving;

        // 2. Diverging Kelvin cusp V-arms (~19.5° half angle -> tan ≈ 0.355)
        float maxAlong = 11.8;
        float distStern = max(0.0, along + 1.85);
        float cusp = 0.24 + distStern * 0.355;
        float band = abs(side) - cusp;
        float armFade = smoothstep(-1.95, 0.0, along) * pow(1.0 - clamp(along / maxAlong, 0.0, 1.0), 1.35);
        float armEnv = exp(-band * band * 2.8) * armFade;
        float armEnvInner = exp(-pow(band + 0.52, 2.0) * 5.2) * armFade * 0.62;
        float armOsc = sin(band * 5.4 - t * 3.8 + along * 0.9);
        float armOsc2 = sin((band + 0.52) * 7.2 - t * 4.4);
        g += (right * bowSgn * 0.78 - fwd * 0.46) * ((armOsc * armEnv + armOsc2 * armEnvInner) * 0.115 * moving);
        float lacy = smoothstep(0.28, 0.82, vnoise(p * 2.8 + vec2(-t * 0.3, t * 0.22)));
        foamOut += (armEnv * smoothstep(-0.1, 0.75, armOsc) * 0.38 + armEnvInner * 0.18) * (0.45 + 0.55 * lacy) * moving;

        // 3. Transverse rolling stern wavelets inside the V-cone
        float inCone = smoothstep(cusp + 0.25, cusp - 0.55, abs(side));
        float transFade = smoothstep(1.2, 2.4, along) * (1.0 - smoothstep(4.0, 11.0, along));
        float transWave = sin(along * 4.6 - t * 3.5);
        g -= fwd * (transWave * inCone * transFade * 0.068 * moving);
        foamOut += max(0.0, transWave) * inCone * transFade * 0.12 * lacy * moving;

        // 4. Turbulent frothy stern oar-wash trail dissolving behind the transom
        float washWidth = 0.36 + max(0.0, along - 1.5) * 0.14;
        float washEnv = exp(-(side * side) / max(0.08, washWidth * washWidth))
          * smoothstep(1.3, 2.05, along)
          * pow(1.0 - clamp((along - 1.3) / 8.8, 0.0, 1.0), 1.6);
        float swirl = vnoise(vec2(side * 3.8 + sin(along * 2.0 + t * 1.4) * 0.4, along * 2.6 - t * 1.9));
        g += vec2(sin(along * 3.1 - t * 2.5), cos(side * 5.2 + t * 2.0)) * washEnv * 0.032 * moving;
        foamOut += washEnv * smoothstep(0.32, 0.85, swirl) * 0.44 * moving;
      }
    }
  }

  // [2..3]: graceful gliding swans V-wakes
  for (int i = 2; i < 4; i++) {
    vec4 b = uBoats[i];
    vec2 rel = p - b.xy;
    // Sized for the rescaled swans (~1.3 m body): longer, wider V-wake.
    if (dot(rel, rel) > 56.0) continue;
    vec2 fwd = vec2(b.z, b.w);
    vec2 right = vec2(b.w, -b.z);
    float along = -dot(rel, fwd);
    if (along < -0.95 || along > 6.4) continue;
    float side = dot(rel, right);
    float spread = 0.24 + along * 0.3;
    float band = abs(side) - spread;
    float fade = smoothstep(-0.95, 0.3, along) * pow(1.0 - clamp(along / 6.4, 0.0, 1.0), 1.45);
    float env = exp(-band * band * 7.5) * fade;
    float sgn = side >= 0.0 ? 1.0 : -1.0;
    float osc = sin(along * 4.2 - t * 3.6 + float(i) * 1.5);
    g += (right * sgn * 0.72 - fwd * 0.42) * (osc * env * 0.03);
    foamOut += env * 0.14 * smoothstep(-0.2, 0.6, osc);
  }
  return g;
}

/* ------------------------------------------------------------------ */
/*  GGX specular + roughness-aware Fresnel (Lagarde-style)             */
/* ------------------------------------------------------------------ */
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float ndh = max(dot(N, H), 0.0);
  float ndv = max(dot(N, V), 0.001);
  float ndl = max(dot(N, L), 0.0);
  float a = rough * rough;
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(PI * denom * denom, 1e-5);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  return D * G * ndl / max(4.0 * ndv * ndl, 0.001);
}

float fresnelRough(float vdh, float f0, float rough) {
  float f = pow(1.0 - vdh, 5.0);
  float f90 = clamp(f0 + rough * (1.0 - f0), 0.0, 1.0);
  return f0 + (f90 - f0) * f;
}

/* ------------------------------------------------------------------ */
/*  Pixel-cell facet glints (crossfading sun-mirroring facets)         */
/* ------------------------------------------------------------------ */
float facetGlints(vec3 N, vec3 V, vec3 L, vec2 p, float t, float variance, float camDist) {
  if (variance < 4e-5 || camDist > 150.0) return 0.0;
  vec2 cell = floor(p * 3.1);
  float h1 = hash21(cell);
  float h2 = hash21(cell + 17.31);
  float ph = fract(t * (2.2 + 1.8 * h2) + h1);
  float fade = smoothstep(0.0, 0.35, ph) * smoothstep(1.0, 0.65, ph);
  vec2 jitter = (vec2(hash21(cell + 3.7), hash21(cell + 9.1)) - 0.5) * 2.6 * sqrt(variance);
  vec3 Ng = normalize(N + vec3(jitter.x, 0.0, jitter.y) * 0.4);
  vec3 R = reflect(-V, Ng);
  float present = step(1.0 - clamp(variance * 34.0, 0.02, 0.44), h1);
  float gate = smoothstep(30.0, 120.0, camDist) * 0.8 + 0.2;
  return pow(max(dot(R, L), 0.0), 620.0) * present * fade * gate;
}

/* ------------------------------------------------------------------ */
/*  Mipmapped planar reflection, sampled by roughness-derived LOD      */
/*  Returns PREMULTIPLIED island colour over the (transparent) bed.    */
/* ------------------------------------------------------------------ */
vec3 sampleReflectionPM(vec2 ruv, float lod, out float aOut) {
  vec4 s = textureLod(uReflection, clamp(ruv, vec2(0.002), vec2(0.998)), lod);
  // Narrow edge fade only (keep reflection right up to the frame edge).
  vec2 edge = smoothstep(vec2(0.0), vec2(0.018), ruv) * (1.0 - smoothstep(vec2(0.982), vec2(1.0), ruv));
  aOut = s.a * edge.x * edge.y;
  return s.rgb;
}

void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  float camDist = length(cameraPosition - vWorld);
  float t = uTime;

  /* ---- shoreline contours & shallow depth for both islands ---- */
  vec2 epA = vWorld.xz / vec2(${ISLAND.rx.toFixed(1)}, ${ISLAND.rz.toFixed(1)});
  float erA = length(epA);
  float thA = atan(epA.y, epA.x);
  float shoreA = erA - islandEdge(thA);

  vec2 epB = (vWorld.xz - vec2(${ESTATE.x.toFixed(1)}, ${ESTATE.z.toFixed(1)})) / vec2(${ESTATE.rx.toFixed(1)}, ${ESTATE.rz.toFixed(1)});
  float erB = length(epB);
  float thB = atan(epB.y, epB.x);
  float shoreB = erB - estateEdge(thB);

  float shoreDist = min(shoreA, shoreB);
  float th = shoreB < shoreA ? thB : thA;
  vec2 islandCenter = shoreB < shoreA ? vec2(${ESTATE.x.toFixed(1)}, ${ESTATE.z.toFixed(1)}) : vec2(0.0, 0.0);
  vec2 offDir = (length(vWorld.xz - islandCenter) > 1e-4) ? normalize(vWorld.xz - islandCenter) : vec2(0.0, 1.0);
  float shoreMask = smoothstep(-0.02, 0.06, shoreDist);
  float shallowFactor = 1.0 - smoothstep(0.0, 0.42, max(0.0, shoreDist));
  float depthM = clamp(max(0.0, shoreDist) * 4.8, 0.0, 3.2);

  /* ---- wind waves with Hessian & slope variance ---- */
  float windSpeed = 2.4 + 6.0 * (uWind - 1.0) + uRain * 4.0;
  float chop = (0.58 + 0.55 * uRain) * (0.72 + 0.34 * uWind);
  vec2 wg; float wh; float mss; vec3 hs;
  evalWindWaves(vWorld.xz, t, camDist, chop, windSpeed, wg, wh, mss, hs);
  wg *= mix(0.62, 1.0, smoothstep(0.0, 0.25, shoreDist)); // calmer in the shallows

  /* ---- eikonal-inspired shore train ---- */
  float shoreEnergy = clamp(0.18 + 0.34 * (uWind - 1.0) + 0.3 * uRain + 0.1 * uMist, 0.08, 0.82);
  float billow = 0.0;
  vec3 shore = shoreTrain(vWorld.xz, max(shoreDist, 0.0), th, offDir, t, shoreEnergy, billow);
  vec2 sg = shore.xy;
  sg += offDir * billow * 1.15;
  float shoreFoam = shore.z;

  vec3 rainData = evalRainRipples(vWorld.xz, t, uRain, camDist, shoreMask);
  float intGlint = 0.0;
  vec2 rg = evalInteractiveRipples(vWorld.xz, t, intGlint);
  vec2 kg = evalKoiWakes(vWorld.xz, t);
  float boatFoam = 0.0;
  vec2 bg = evalBoatWakes(vWorld.xz, t, boatFoam);

  // Waterfall plunge pool churning ring beneath east crag waterfall
  vec2 wfd = vWorld.xz - uWaterfallPos.xz;
  float wfDist = length(wfd);
  float wfFoam = exp(-wfDist * wfDist * 0.38) * (0.55 + 0.45 * sin(wfDist * 9.0 - t * 5.5)) * 0.75 * (0.12 + 0.88 * uWaterfallFlow);
  vec2 wfg = (wfDist > 0.02 && wfDist < 5.0) ? (wfd / wfDist) * sin(wfDist * 8.0 - t * 6.0) * exp(-wfDist * 0.7) * 0.11 * clamp(uWaterfallFlow, 0.0, 1.5) : vec2(0.0);

  shoreFoam = clamp(shoreFoam + boatFoam + wfFoam, 0.0, 1.0);

  vec2 grad = wg + sg * shoreMask + rainData.xy + rg * 0.62 + kg + bg + wfg;
  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
  float ndv = max(dot(N, V), 0.0);

  /* ---- slope-variance roughness (LEAN + Cox–Munk remainder) ---- */
  float cm = 0.003 + 5.12e-3 * windSpeed;
  float unresolved = cm * smoothstep(4.0, 70.0, camDist);
  float specRough = clamp(sqrt(2.0 * max(mss + unresolved, 1e-5)), 0.05, 0.5);
  float geoAA = clamp(1.0 - camDist * 0.0045, 0.4, 1.0);

  /* ---- roughness-aware Fresnel ---- */
  float fresnel = fresnelRough(ndv, 0.02, specRough);
  float weatherClear = 1.0 - uRain * 0.14 - uMist * 0.08;
  float reflMix = clamp(mix(fresnel * 1.12, 1.0, 0.08) * mix(0.72, 1.0, uReflectivity * 2.0), 0.0, 0.985);
  reflMix *= weatherClear;
  // Mirrored-island layer: strong floor so reflections read clearly from every
  // viewing angle (including the steep near side of the islands), not only at
  // grazing Fresnel angles.
  float islandMix = clamp(mix(0.82, 0.99, fresnel * 1.12) * mix(0.86, 1.0, uReflectivity * 2.0), 0.0, 0.99) * weatherClear;

  /* ---- procedural sky reflection on the mirrored ray ---- */
  vec3 R = reflect(-V, N);
  vec3 skyRefl = skyColor(normalize(vec3(R.x, max(R.y, 0.001), R.z)), 0.0);

  /* ---- mipmapped planar reflection, light roughness blur only ---- */
  vec2 uv = vRefl.xy / max(vRefl.w, 1e-4);
  // Smooth low-frequency reflection warp: two slow, long ripple trains move the
  // whole mirrored image gently with the wind. This replaces the old
  // full-spectrum gradient warp, whose high-frequency wave / capillary / wake
  // jitter smeared reflections far from the shoreline (the tall tree canopy)
  // into a blur while leaving near-shore reflections crisp.
  vec2 rdir = normalize(uWindDir);
  vec2 rperp = vec2(-rdir.y, rdir.x);
  float rPh1 = dot(vWorld.xz, rdir) * 0.55 + t * 0.9;
  float rPh2 = dot(vWorld.xz, rperp) * 0.82 - t * 0.62;
  vec2 rWarp = vec2(
    sin(rPh1) * 0.62 + sin(rPh2 * 1.27 + 1.7) * 0.38,
    cos(rPh2) * 0.62 + cos(rPh1 * 0.83 + 0.6) * 0.38
  );
  float warpAmp = 0.0020 * (0.7 + 0.45 * uWind) + uRain * 0.0012;
  vec2 ruv = uv + rWarp * warpAmp;
  // Full-res target + light roughness LOD = crisp, smooth mirror surface.
  float reflLod = clamp(specRough * 0.85 + uRain * 0.35 + max(uWind - 1.0, 0.0) * 0.22, 0.0, 1.4);
  float rtA = 0.0;
  vec3 rtRGB = sampleReflectionPM(ruv, reflLod, rtA);

  /* ---- Beer–Lambert body colour ---- */
  vec3 absorption = exp(-vec3(1.15, 0.72, 0.56) * depthM * 1.05);
  vec3 body = mix(uDeep, uShallow, clamp(absorption.g * 0.78 + 0.06, 0.0, 1.0));
  body *= 0.92 + 0.12 * vnoise(vWorld.xz * 0.32 + t * 0.03);

  /* ---- area-ratio caustics (mean ≈ 1, redistributes direct sun) ---- */
  if (shallowFactor > 0.01 && uSunPower > 0.02) {
    float caust = causticField(hs, depthM, 0.85);
    float cMask = pow(shallowFactor, 2.7) * smoothstep(-0.01, 0.04, shoreDist) * (1.0 - uRain * 0.65);
    vec3 cTint = mix(uShallow, uSunColor, 0.45);
    body += cTint * caust * cMask * min(uSunPower * 0.11, 0.2);
  }

  /* ---- crest subsurface scatter (Atlas-style, tinted by depth) ---- */
  float sssDot = pow(clamp(dot(V, -uSunDir + N * 0.35), 0.0, 1.0), 3.0);
  float crest = smoothstep(0.012, 0.08, wh + billow * 6.0);
  vec3 scatterTint = mix(uShallow, vec3(0.16, 0.46, 0.42), 0.4);
  body += scatterTint * sssDot * crest * uSunPower * (0.12 + 0.1 * shallowFactor);

  /* ---- composite: body -> sky -> planar island (premultiplied) ---- */
  vec3 col = mix(body, skyRefl, reflMix);
  float aEff = clamp(rtA * islandMix, 0.0, 1.0);
  col = col * (1.0 - aEff) + rtRGB * aEff;

  /* ---- GGX sun & moon glitter + facet glints (T3 shaped paths) ---- */
  float sunGlint = ggxSpec(N, V, uSunDir, specRough) * geoAA;
  float sunBroad = ggxSpec(N, V, uSunDir, specRough * 2.4);
  vec3 spec = vec3(0.0);
  spec += uSunColor * (sunGlint * 0.2 + sunBroad * 0.05) * uSunPower * (1.0 - uMist * 0.45);
  spec += uSunColor * facetGlints(N, V, uSunDir, vWorld.xz, t, mss + unresolved * 0.3, camDist) * uSunPower * 1.7 * (1.0 - uMist * 0.5);

  // Moon gets the same broken facet-sparkle path as the sun (previously a
  // smooth GGX column); its broad GGX term is softened so the path reads as
  // a narrow, broken glitter streak under the moon position.
  float moonGlint = ggxSpec(N, V, uMoonDir, specRough * 1.15) * geoAA;
  spec += uMoonColor * moonGlint * 0.10 * uMoonPower * (1.0 - uMist * 0.4);
  spec += uMoonColor * facetGlints(N, V, uMoonDir, vWorld.xz, t, mss + unresolved * 0.3, camDist) * uMoonPower * 1.15 * (1.0 - uMist * 0.45);

  // Energy clamp (T3): preserve hue, cap luminance so ACES never blows a
  // broad white region — sparkle path, not a solid column.
  float specLum = dot(spec, vec3(0.2126, 0.7152, 0.0722));
  spec *= min(1.0, 1.9 / max(specLum, 1e-4));
  col += spec;

  /* ---- lantern shimmer columns ---- */
  if (uLantern > 0.01) {
    float rippleBreak = 0.55 + 0.45 * vnoise(vWorld.xz * 2.8 + vec2(0.0, t * 0.8));
    vec3 toPav = uPavLanternPos - vWorld;
    float dPav = length(toPav.xz);
    float sPav = ggxSpec(N, V, normalize(toPav), 0.095 + uRain * 0.09);
    col += vec3(1.0, 0.56, 0.22) * sPav * exp(-dPav * dPav * 0.017) * shoreMask * rippleBreak * uLantern * 0.95;

    vec3 toStone = uStoneLanternPos - vWorld;
    float dStone = length(toStone.xz);
    float sStone = ggxSpec(N, V, normalize(toStone), 0.11 + uRain * 0.09);
    col += vec3(1.0, 0.62, 0.26) * sStone * exp(-dStone * dStone * 0.032) * shoreMask * rippleBreak * uLantern * 0.58;

    vec3 toHouse = uHouseLanternPos - vWorld;
    float dHouse = length(toHouse.xz);
    float sHouse = ggxSpec(N, V, normalize(toHouse), 0.1 + uRain * 0.09);
    col += vec3(1.0, 0.6, 0.26) * sHouse * exp(-dHouse * dHouse * 0.012) * shoreMask * rippleBreak * uLantern * 0.95;

    vec3 toDock = uDockLanternPos - vWorld;
    float dDock = length(toDock.xz);
    float sDock = ggxSpec(N, V, normalize(toDock), 0.11 + uRain * 0.09);
    col += vec3(1.0, 0.64, 0.28) * sDock * exp(-dDock * dDock * 0.04) * shoreMask * rippleBreak * uLantern * 0.65;

    vec3 toBridge = uBridgeLanternPos - vWorld;
    float dBridge = length(toBridge.xz);
    float sBridge = ggxSpec(N, V, normalize(toBridge), 0.1 + uRain * 0.09);
    col += vec3(1.0, 0.62, 0.26) * sBridge * exp(-dBridge * dBridge * 0.022) * shoreMask * rippleBreak * uLantern * 0.85;
  }

  /* ---- rain crown glints & click-ripple highlights ---- */
  vec3 glintTint = mix(uFogColor, vec3(1.0), 0.52) * mix(0.28, 0.85, uDaylight);
  col += glintTint * rainData.z * 0.28;
  col += glintTint * clamp(intGlint, 0.0, 1.0) * 0.11;

  /* ---- shore whitewater, lace & waterline film ---- */
  if (shoreFoam > 0.004) {
    vec3 underFoam = mix(body, skyRefl, reflMix * 0.4);
    vec3 foamCol = mix(uFoamColor, underFoam, 0.35);
    float backlit = pow(clamp(dot(V, -uSunDir), 0.0, 1.0), 2.0) * uSunPower;
    col = mix(col, foamCol, clamp(shoreFoam * 0.46, 0.0, 0.68));
    col += foamCol * backlit * shoreFoam * 0.18;
    col += foamCol * shoreFoam * 0.045 * uDaylight;
  }

  /* ---- wet meniscus contact AO ---- */
  float contactAO = 1.0 - (1.0 - smoothstep(-0.01, 0.055, shoreDist)) * 0.32;
  col *= contactAO;

  /* ---- lake ice (EnvFields): freezes from the shores inward, matte pale ---- */
  if (uIce > 0.001) {
    float iceF = uIce * (1.0 - smoothstep(0.12, 0.85, shoreDist)) * 0.92;
    vec3 iceCol = vec3(0.78, 0.85, 0.92) * (0.55 + 0.45 * uDaylight);
    col = mix(col, iceCol, clamp(iceF, 0.0, 1.0));
  }

  /* ---- aerial-perspective fog ---- */
  float fogF = 1.0 - exp(-pow(uFogDensity * camDist, 2.0));
  // Far water must dissolve into the sky colour along its own view ray —
  // fading to the scene fog tint instead leaves a colour step at the water's
  // far edge, which reads as a hard horizon line. Mid distances keep the fog
  // tint so land and water share the same aerial perspective; misty weather
  // keeps the fog colour, where the horizon is fog-coloured by definition.
  vec3 hazeRay = normalize(vWorld - cameraPosition);
  // Aerial haze on water comes from the sky just ABOVE the horizon — the
  // below-horizon branch of skyColor darkens toward the deep-water tint and
  // would re-introduce a kink exactly at the waterline.
  hazeRay.y = max(hazeRay.y, 0.0);
  float skyHaze = smoothstep(400.0, 1800.0, camDist) * (1.0 - uMist * 0.65);
  vec3 haze = mix(uFogColor, skyColor(hazeRay, 0.0), skyHaze);
  col = mix(col, haze, clamp(fogF, 0.0, 0.997));

  float alpha = mix(0.48, 0.995, smoothstep(0.05, 0.5, max(0.0, shoreDist)));
  alpha = mix(alpha, 1.0, max(fresnel * 0.35, fogF));
  alpha = max(alpha, uIce * (1.0 - smoothstep(0.12, 0.85, shoreDist)) * 0.95);

  gl_FragColor = vec4(max(col, vec3(0.0)), clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Water {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly mirrorCamera = new THREE.PerspectiveCamera();
  private rt: THREE.WebGLRenderTarget | null = null;
  private rtW = 0;
  private rtH = 0;
  private textureMatrix = new THREE.Matrix4();
  private normal = new THREE.Vector3(0, 1, 0);
  private mirrorPos = new THREE.Vector3(0, 0, 0);
  private ripples: THREE.Vector4[] = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
  private koiStates: THREE.Vector4[] = Array.from({ length: MAX_KOI }, () => new THREE.Vector4(999, 999, 0, 1));
  private boatStates: THREE.Vector4[] = Array.from({ length: 4 }, () => new THREE.Vector4(999, 999, 0, 1));
  private rippleIdx = 0;
  private texel = new THREE.Vector2(1 / 512, 1 / 512);

  private _view = new THREE.Vector3();
  private _look = new THREE.Vector3();
  private _target = new THREE.Vector3();
  private _rot = new THREE.Matrix4();
  private _plane = new THREE.Plane();
  private _clip = new THREE.Vector4();
  private _q = new THREE.Vector4();
  private _prevClearColor = new THREE.Color();

  private fallbackTex: THREE.DataTexture;

  constructor(skyUniforms: SkyUniforms, shared?: SharedUniforms) {
    // Open-ocean horizon: the plane runs past the camera's far plane and
    // fogs fully into the sky-horizon colour, so water meets sky seamlessly.
    const geometry = new THREE.PlaneGeometry(10000, 10000, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    const data = new Uint8Array([0, 0, 0, 0]);
    this.fallbackTex = new THREE.DataTexture(data, 1, 1);
    this.fallbackTex.needsUpdate = true;

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        ...skyUniforms,
        uReflection: { value: this.fallbackTex as THREE.Texture },
        uTextureMatrix: { value: this.textureMatrix },
        uReflTexel: { value: this.texel },
        uFogDensity: { value: 0.001 },
        uReflectivity: { value: 0.5 },
        uWind: { value: 1 },
        // T2: shared wind-direction object when the engine provides one
        // (sun/moon/time already arrive shared via the sky uniforms spread).
        uWindDir: shared ? shared.uWindDir : { value: new THREE.Vector2(0.357, 0.934) },
        uRain: { value: 0 },
        uMist: { value: 0 },
        uSunPower: { value: 1 },
        uMoonPower: { value: 0 },
        uLantern: { value: 0 },
        uDaylight: { value: 1 },
        uDeep: { value: new THREE.Color("#16405f") },
        uShallow: { value: new THREE.Color("#3f7fa6") },
        uFoamColor: { value: new THREE.Color("#f2f5f6") },
        uPavLanternPos: { value: new THREE.Vector3(PAVILION.x, PAVILION.y + 1.62, PAVILION.z + 0.05) },
        uStoneLanternPos: { value: new THREE.Vector3(-2.45, 2.38, 1.95) },
        uHouseLanternPos: { value: new THREE.Vector3(ESTATE.x + 0.5, ESTATE.houseY + 2.1, ESTATE.z + ESTATE.houseZ + 2.0) },
        uDockLanternPos: { value: new THREE.Vector3(ESTATE.x - 9.2, 1.1, ESTATE.z + 12.1) },
        uBridgeLanternPos: { value: new THREE.Vector3(14.0, 3.2, -4.1) },
        uWaterfallPos: { value: new THREE.Vector3(ESTATE.x + 12.0, 0.0, ESTATE.z + 0.9) },
        uWaterfallFlow: { value: 1 },
        uIce: { value: 0 },
        uRipples: { value: this.ripples },
        uKoi: { value: this.koiStates },
        uBoats: { value: this.boatStates },
        uSampanSpeed: { value: 0 },
      },
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.position.y = 0;
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.mesh.name = "lake";
    this.mesh.matrixAutoUpdate = false;
    this.mesh.updateMatrix();
    this.mesh.updateMatrixWorld(true);

    this.mirrorCamera.matrixAutoUpdate = true;
  }

  /** pixel dimensions of the main canvas drawing buffer */
  setSize(w: number, h: number, scale: number) {
    const nw = Math.max(96, Math.floor(w * scale));
    const nh = Math.max(64, Math.floor(h * scale));
    if (!this.rt || nw !== this.rtW || nh !== this.rtH) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(nw, nh, {
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: true,
        depthBuffer: true,
        stencilBuffer: false,
        samples: 0,
      });
      this.rt.texture.colorSpace = THREE.NoColorSpace;
      this.rtW = nw;
      this.rtH = nh;
      this.texel.set(1 / nw, 1 / nh);
      this.material.uniforms.uReflection.value = this.rt.texture;
    }
  }

  addRipple(x: number, z: number, strength: number, time: number, delay = 0) {
    const r = this.ripples[this.rippleIdx % MAX_RIPPLES];
    r.set(x, z, time + delay, strength);
    this.rippleIdx++;
    this.material.uniforms.uRipples.value = this.ripples;
  }

  clearRipples() {
    for (const r of this.ripples) r.set(0, 0, -100, 0);
  }

  update(env: WaterEnv) {
    const u = this.material.uniforms;
    u.uDeep.value.copy(env.deep);
    u.uShallow.value.copy(env.shallow);
    u.uFogDensity.value = env.fogDensity;
    u.uReflectivity.value = env.reflectivity;
    u.uSunPower.value = env.sunPower;
    u.uMoonPower.value = env.moonPower;
    u.uLantern.value = env.lantern;
    u.uWind.value = env.wind;
    if (env.windDir) u.uWindDir.value.set(env.windDir.x, env.windDir.z);
    u.uRain.value = env.rain;
    u.uMist.value = env.mist;
    u.uDaylight.value = clamp(env.sunDir.y * 3.0 + 0.45, 0.35, 1.0);
    u.uFoamColor.value.copy(env.foamColor);

    if (env.koiStates) {
      for (let i = 0; i < MAX_KOI; i++) {
        if (env.koiStates[i]) this.koiStates[i].copy(env.koiStates[i]);
      }
    }
    if (env.boatStates) {
      for (let i = 0; i < 4; i++) {
        if (env.boatStates[i]) this.boatStates[i].copy(env.boatStates[i]);
      }
    }
    u.uSampanSpeed.value = env.sampanSpeed ?? 0;
    if (env.houseLanternPos) u.uHouseLanternPos.value.copy(env.houseLanternPos);
    if (env.dockLanternPos) u.uDockLanternPos.value.copy(env.dockLanternPos);
    if (env.bridgeLanternPos) u.uBridgeLanternPos.value.copy(env.bridgeLanternPos);
    if (env.waterfallPos) u.uWaterfallPos.value.copy(env.waterfallPos);
    if (env.waterfallFlow !== undefined) u.uWaterfallFlow.value = env.waterfallFlow;
    if (env.ice !== undefined) u.uIce.value = env.ice;
  }

  /** Renders the mirrored scene into the reflection target. */
  renderReflection(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    if (!this.rt) return;
    const vc = this.mirrorCamera;
    const camPos = camera.position;

    this._view
      .set(this.mirrorPos.x - camPos.x, this.mirrorPos.y - camPos.y, this.mirrorPos.z - camPos.z)
      .reflect(this.normal)
      .negate()
      .add(this.mirrorPos);
    this._rot.extractRotation(camera.matrixWorld);
    this._look.set(0, 0, -1).applyMatrix4(this._rot).add(camPos);
    this._target
      .subVectors(this.mirrorPos, this._look)
      .reflect(this.normal)
      .negate()
      .add(this.mirrorPos);

    vc.position.copy(this._view);
    vc.up.set(0, 1, 0).applyMatrix4(this._rot).reflect(this.normal);
    vc.lookAt(this._target);
    vc.near = camera.near;
    vc.far = camera.far;
    vc.updateMatrixWorld();
    vc.matrixWorldInverse.copy(vc.matrixWorld).invert();
    vc.projectionMatrix.copy(camera.projectionMatrix);

    const plane = this._plane.setFromNormalAndCoplanarPoint(this.normal, this.mirrorPos);
    plane.applyMatrix4(vc.matrixWorldInverse);
    const clip = this._clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = vc.projectionMatrix.elements;
    const q = this._q;
    q.x = (Math.sign(clip.x) + e[8]) / e[0];
    q.y = (Math.sign(clip.y) + e[9]) / e[5];
    q.z = -1.0;
    q.w = (1.0 + e[10]) / e[14];
    clip.multiplyScalar(2.0 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1.0 - 0.003;
    e[14] = clip.w;
    vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();

    const tm = this.textureMatrix;
    tm.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1
    );
    tm.multiply(vc.projectionMatrix);
    tm.multiply(vc.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._prevClearColor);
    this.mesh.visible = false;
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(this._prevClearColor, prevAlpha);
    renderer.autoClear = prevAutoClear;
    this.mesh.visible = true;
  }

  get reflectionTarget() {
    return this.rt;
  }

  dispose() {
    this.rt?.dispose();
    this.fallbackTex.dispose();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
