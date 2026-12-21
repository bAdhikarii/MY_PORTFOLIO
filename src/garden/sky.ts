import * as THREE from "three";
import type { Atmo, SharedUniforms } from "./config";

/**
 * The sky is a huge dome sitting beyond the lake. Because the camera looks
 * slightly *down* at the garden, almost every "sky" pixel in the frame is
 * actually the sky seen in the lake's mirror. The same `skyColor()` function is
 * therefore evaluated twice: in the dome and inside the water shader, where it
 * is fed the true reflected ray for each lake pixel.
 */

export const SKY_DECLS = /* glsl */ `
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform vec3 uFogColor;
uniform vec3 uWaterDeep;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform float uTime;
uniform float uCloudCover;
uniform float uStars;
uniform float uSunVis;
uniform float uMoonVis;
uniform float uMoonPhaseK;
`;

export const SKY_FN = /* glsl */ `
float skyHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(skyHash21(i), skyHash21(i + vec2(1.0, 0.0)), u.x),
    mix(skyHash21(i + vec2(0.0, 1.0)), skyHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float skyFbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    s += a * skyNoise(p);
    p = R * p * 2.03 + vec2(3.1, 1.7);
    a *= 0.5;
  }
  return s;
}

// d: unit direction pointing at the sky. (Water passes its reflected ray.)
vec3 skyColor(vec3 dRaw, float discAmount) {
  vec3 d = normalize(dRaw);
  float h = d.y;

  vec3 sky = mix(uSkyHorizon, uSkyTop, pow(clamp(h, 0.0, 1.0), 0.5));

  float cloudMask = 0.0;
  if (h > 0.0) {
    // cloud deck projected on a tilted plane above the lake
    mat2 rot = mat2(0.809, 0.588, -0.588, 0.809);
    vec2 q = rot * (d.xz / (max(h, 0.0) + 0.2)) * vec2(0.52, 0.95);
    vec2 p = q + vec2(uTime * 0.0042, uTime * 0.0019);
    float n = skyFbm(p + vec2(0.0, 1.7));
    float n2 = skyFbm(p * 2.07 - vec2(4.2, 1.3));
    float shaped = n + (n2 - 0.5) * 0.34;
    float cov = clamp(uCloudCover, 0.0, 1.0);
    float lo = mix(1.0, 0.3, cov);
    float hi = lo + mix(0.26, 0.38, cov);
    cloudMask = smoothstep(lo, hi, shaped);

    // self-shadowing: sample the deck again, shifted away from the light
    vec2 sd = normalize(uSunDir.xz + vec2(1e-4)) * 0.3;
    float nl = skyFbm(p + vec2(0.0, 1.7) + sd);
    float lit = smoothstep(lo - 0.06, hi + 0.1, nl);
    lit = clamp(mix(0.2, 1.0, lit) + (n2 - 0.5) * 0.34, 0.0, 1.0);

    vec3 ccol = mix(uCloudShade, uCloudLit, lit);
    // silver lining at the rim of each puff
    float rim = smoothstep(lo, lo + 0.1, shaped) * (1.0 - smoothstep(lo + 0.1, hi, shaped));
    ccol = mix(ccol, uCloudLit * 1.1, rim * 0.35);

    // haze near the horizon
    float hz = 1.0 - smoothstep(0.0, 0.24, h);
    ccol = mix(ccol, uSkyHorizon, hz * 0.5);
    cloudMask *= smoothstep(0.0, 0.05, h);
    cloudMask *= mix(0.55, 1.0, smoothstep(0.02, 0.35, h));
    sky = mix(sky, ccol, cloudMask);
  } else {
    // Below the horizon: begin at the exact horizon color for a seamless
    // dome, then reach the deep lakebed tone within a few pixels.
    sky = mix(uSkyHorizon, uWaterDeep * 0.55, smoothstep(0.0, -0.035, h));
  }

  // warm scattering around the sun / moon direction
  float sdot = max(dot(d, uSunDir), 0.0);
  float clearSun = 1.0 - cloudMask * 0.72;
  sky += uSunColor * (pow(sdot, 9.0) * 0.14 + pow(sdot, 40.0) * 0.2) * uSunVis * clearSun;
  sky += uSunColor * (pow(sdot, 240.0) * 0.55 + pow(sdot, 1300.0) * 1.5) * uSunVis * clearSun;
  float disc = smoothstep(0.99955, 0.99986, sdot);
  sky = mix(sky, uSunColor * 1.8 + vec3(0.12), disc * discAmount * uSunVis * (1.0 - cloudMask * 0.8));

  // moon: aureole + maria disc shaded by the ephemeris phase terminator
  // (lit side faces the sun; k = illuminated fraction from config ephemeris).
  float mdot = max(dot(d, uMoonDir), 0.0);
  sky += uMoonColor * (pow(mdot, 10.0) * 0.045 + pow(mdot, 160.0) * 0.34) * uMoonVis * (1.0 - cloudMask * 0.6);
  float mdisc = smoothstep(0.99938, 0.9997, mdot);
  vec3 mc = uMoonColor * 1.3 + vec3(0.05);
  mc *= 0.8 + 0.3 * skyFbm(d.xz * 30.0 + 4.0);
  vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
  vec3 mUp = cross(uMoonDir, mRight);
  vec2 mp = vec2(dot(d, mRight), dot(d, mUp)) / 0.035;
  vec2 sunSide = normalize(vec2(dot(uSunDir, mRight), dot(uSunDir, mUp)) + vec2(1e-4));
  float moonLit = smoothstep(-0.12, 0.12, dot(mp, sunSide) - (1.0 - 2.0 * uMoonPhaseK) * 0.9);
  mc *= 0.05 + 0.95 * moonLit;
  sky = mix(sky, mc, mdisc * discAmount * uMoonVis * (1.0 - cloudMask * 0.5));

  // stars, only when the cloud deck lets them through
  if (h > 0.01 && uStars > 0.003) {
    vec2 suv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 64.0;
    vec2 cell = floor(suv);
    vec2 fr = fract(suv) - 0.5;
    float rnd = skyHash21(cell);
    float on = smoothstep(0.9, 0.985, rnd);
    vec2 off = (vec2(skyHash21(cell + 11.3), skyHash21(cell + 5.9)) - 0.5) * 0.55;
    float s = smoothstep(0.13, 0.015, length(fr - off));
    float tw = 0.62 + 0.38 * sin(uTime * 2.1 + rnd * 97.0);
    float above = smoothstep(0.02, 0.2, h);
    sky += vec3(0.84, 0.9, 1.0) * s * on * uStars * tw * 1.5 * above * (1.0 - cloudMask * 0.92);
  }

  return max(sky, vec3(0.0));
}
`;

const domeVert = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const domeFrag = /* glsl */ `
precision highp float;
varying vec3 vDir;
${SKY_DECLS}
${SKY_FN}
void main() {
  gl_FragColor = vec4(skyColor(normalize(vDir), 1.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export type SkyUniforms = Record<string, { value: unknown }>;

export interface SkyHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  uniforms: SkyUniforms;
  update(atmo: Atmo, time: number): void;
  dispose(): void;
}

export function createSky(shared?: SharedUniforms): SkyHandle {
  const uniforms: SkyUniforms = {
    uSkyTop: { value: new THREE.Color() },
    uSkyHorizon: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() },
    uCloudShade: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uWaterDeep: { value: new THREE.Color() },
    // T2: when the engine passes its shared set, sun/moon/time ARE the shared
    // uniform objects (also spread into the water material) — one update,
    // every consumer. Standalone use (probes) keeps private copies.
    uSunDir: shared ? shared.uSunDir : { value: new THREE.Vector3(0, 0.2, -1) },
    uSunColor: { value: new THREE.Color() },
    uMoonDir: shared ? shared.uMoonDir : { value: new THREE.Vector3(0, 0.4, -1) },
    uMoonColor: { value: new THREE.Color() },
    uTime: shared ? shared.uPhase : { value: 0 },
    uCloudCover: { value: 0.4 },
    uStars: { value: 0 },
    uSunVis: { value: 1 },
    uMoonVis: { value: 0 },
    uMoonPhaseK: { value: 1 },
  };
  const geometry = new THREE.SphereGeometry(2400, 48, 28);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: domeVert,
    fragmentShader: domeFrag,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.matrixAutoUpdate = false;
  mesh.name = "sky";

  return {
    mesh,
    material,
    uniforms,
    update(atmo: Atmo, time: number) {
      (uniforms.uSkyTop.value as THREE.Color).copy(atmo.skyTop);
      (uniforms.uSkyHorizon.value as THREE.Color).copy(atmo.skyHorizon);
      (uniforms.uCloudLit.value as THREE.Color).copy(atmo.cloudLit);
      (uniforms.uCloudShade.value as THREE.Color).copy(atmo.cloudShade);
      (uniforms.uFogColor.value as THREE.Color).copy(atmo.fogColor);
      (uniforms.uWaterDeep.value as THREE.Color).copy(atmo.waterShallow).lerp(atmo.waterDeep, 0.5);
      (uniforms.uSunDir.value as THREE.Vector3).copy(atmo.sunDir);
      (uniforms.uSunColor.value as THREE.Color).copy(atmo.sunColor);
      (uniforms.uMoonDir.value as THREE.Vector3).copy(atmo.moonDir);
      (uniforms.uMoonColor.value as THREE.Color).copy(atmo.moonColor);
      uniforms.uTime.value = time;
      uniforms.uCloudCover.value = atmo.cloudCover;
      uniforms.uStars.value = atmo.stars;
      uniforms.uSunVis.value = atmo.sunVis;
      uniforms.uMoonVis.value = atmo.moonVis;
      uniforms.uMoonPhaseK.value = atmo.moonPhaseK;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
