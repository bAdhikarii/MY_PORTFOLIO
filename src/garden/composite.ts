import * as THREE from "three";
import type { QualityName } from "./config";

/**
 * Custom final composite pass (Appendix A task T1): the scene renders into
 * an HDR target with a depth texture, a bloom-scatter pre-pass adds
 * threshold-free glow (fourth-power taps, reference-style), and one final
 * fullscreen shader composites depth-of-field, depth occlusion, the
 * near-bank foreground layer (layer 2, blurred by bank factor), a
 * depth-stopped lake-mist slab, a sun-shaft term and the film grade
 * (contrast/saturation, night-midtone lift, vignette, grain, glint
 * suppression) before three's ACES tone mapping + sRGB conversion.
 *
 * Quality tiers degrade gracefully: `standard` drops MSAA/AO/the separate
 * foreground RT and reduces tap counts (foreground planes then render in
 * the main pass, still carrying their baked blur).
 */

export interface CompositeEnv {
  /** Distance from the camera to the current view target (focus point). */
  focusDist: number;
  /** 0 (day) … 1 (deep night). */
  night: number;
  time: number;
  /** Weather mist amount 0..1 (drives the lake-mist slab). */
  mist: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunVis: number;
  fogColor: THREE.Color;
}

interface TierParams {
  samples: number;
  dofTaps: number;
  bloomTaps: number;
  bloomDiv: number;
  ao: boolean;
  fgRT: boolean;
  bloomStrength: number;
}

// NOTE: scene-RT MSAA samples stay 0 on every tier for now; anti-aliasing
// returns with the T10 quality-budget solver (the reference likewise uses
// no MSAA + a custom resolve in its composite).
const TIERS: Record<QualityName, TierParams> = {
  standard: { samples: 0, dofTaps: 12, bloomTaps: 12, bloomDiv: 4, ao: false, fgRT: false, bloomStrength: 0.2 },
  high: { samples: 0, dofTaps: 24, bloomTaps: 24, bloomDiv: 2, ao: true, fgRT: true, bloomStrength: 0.26 },
  ultra: { samples: 0, dofTaps: 32, bloomTaps: 32, bloomDiv: 2, ao: true, fgRT: true, bloomStrength: 0.3 },
};

const FULL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BLOOM_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSource;
uniform float uTaps;
uniform float uRadius;
varying vec2 vUv;
vec3 bloomTap(vec3 s) {
  // Luminance-gated fourth power with a soft per-channel cap: sunlit whites
  // (swans, crane plumage at luma ~1.5) contribute little, while true HDR
  // cores (lantern emissives, sun glitter) bloom fully — no threshold cliff.
  float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
  float gate = smoothstep(0.85, 2.4, l);
  vec3 p = s * s * s * s;
  return p * gate / (1.0 + p * 0.03);
}
void main() {
  vec3 centre = texture2D(tSource, vUv).rgb;
  vec3 acc = bloomTap(centre) * 2.0;
  float wsum = 2.0;
  for (int i = 0; i < 32; i++) {
    if (float(i) >= uTaps) break;
    float a = float(i) * 2.399963 + 0.7;
    float r = sqrt((float(i) + 0.5) / 32.0);
    vec2 off = vec2(cos(a), sin(a)) * r * uRadius;
    vec3 s = texture2D(tSource, vUv + off).rgb;
    acc += bloomTap(s);
    wsum += 1.0;
  }
  gl_FragColor = vec4(acc / wsum, 1.0);
}
`;

const FINAL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform sampler2D tFg;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform float uFocusDist;
uniform float uAspect;
uniform float uTanHalfFov;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec2 uSunScreen;
uniform float uSunVis;
uniform vec3 uMistColor;
uniform float uMist;
uniform float uNight;
uniform float uTime;
uniform float uDoFTaps;
uniform float uAoOn;
uniform float uFgOn;
uniform float uBloomStrength;
varying vec2 vUv;
#include <common>
#include <packing>

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float viewDistAt(vec2 uv) {
  float d = texture2D(tDepth, clamp(uv, 0.001, 0.999)).x;
  return clamp(-perspectiveDepthToViewZ(d, uNear, uFar), 0.0, uFar);
}

vec3 camRayDir(vec2 uv) {
  vec2 ndc = uv * 2.0 - 1.0;
  return normalize(uCamFwd + uCamRight * (ndc.x * uAspect * uTanHalfFov) + uCamUp * (ndc.y * uTanHalfFov));
}

// True scene distance for the composite. Open water is a transparent surface
// that writes no depth, so its pixels read the far clear depth — the old DOF
// then treated ALL open water as far background and blurred reflections far
// from the shore while near-shore water (over submerged terrain) stayed sharp.
// Recover the lake-surface distance by intersecting the view ray with the
// y = 0 plane; sky rays (above the horizon) keep the far distance. rayT
// returns the Euclidean ray distance to the water hit (0 when not water).
float sceneDistAt(vec2 uv, out float rayT) {
  float raw = viewDistAt(uv);
  rayT = 0.0;
  if (raw > uFar * 0.9) {
    vec3 rd = camRayDir(uv);
    if (rd.y < -1e-4) {
      float tw = -uCamPos.y / rd.y;
      if (tw > 0.0 && tw < uFar) {
        rayT = tw;
        return tw * max(dot(rd, uCamFwd), 1e-3);
      }
    }
  }
  return raw;
}

void main() {
  vec2 uv = vUv;
  float rayT = 0.0;
  float dist = sceneDistAt(uv, rayT);
  vec3 col = texture2D(tScene, uv).rgb;

  // Single-pixel glint suppression: pull HDR spikes that dwarf all four
  // neighbours back toward the neighbourhood max (keeps lantern cores and
  // broad sun glitter, kills fireflies).
  {
    vec3 sx1 = texture2D(tScene, uv + vec2(uTexel.x, 0.0)).rgb;
    vec3 sx0 = texture2D(tScene, uv - vec2(uTexel.x, 0.0)).rgb;
    vec3 sy1 = texture2D(tScene, uv + vec2(0.0, uTexel.y)).rgb;
    vec3 sy0 = texture2D(tScene, uv - vec2(0.0, uTexel.y)).rgb;
    vec3 mx = max(max(sx1, sx0), max(sy1, sy0));
    float lc = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float lm = dot(mx, vec3(0.2126, 0.7152, 0.0722));
    if (lc > lm * 2.2 + 0.35) col = mix(col, mx * 1.4, 0.35);
  }

  // Depth of field: only the far field blurs (subject island stays in the
  // focal band); near-bank softness comes from the foreground layer below.
  float farF = smoothstep(uFocusDist + 8.0, uFocusDist + 41.0, dist);
  if (farF > 0.001) {
    float radius = mix(0.0025, 0.007, farF);
    vec3 blur = vec3(0.0);
    float wsum = 0.0;
    for (int i = 0; i < 32; i++) {
      if (float(i) >= uDoFTaps) break;
      float a = float(i) * 2.399963 + fract(uTime * 0.37) * 6.2831;
      float r = sqrt((float(i) + 0.5) / 32.0);
      vec2 off = vec2(cos(a), sin(a)) * r * radius;
      vec2 tuv = clamp(uv + off, 0.001, 0.999);
      // Depth-weighted taps: samples from a very different depth (across a
      // silhouette) fade out, so bright subjects (cranes, swans) don't bleed
      // white into sky/water and reflections stay defined near shores.
      float tapRayT = 0.0;
      float td = sceneDistAt(tuv, tapRayT);
      float w = (1.0 - r * 0.55) * exp(-abs(td - dist) * 0.045);
      blur += texture2D(tScene, tuv).rgb * w;
      wsum += w;
    }
    col = mix(col, blur / max(wsum, 1e-4), farF * 0.8);
  }

  // Depth occlusion: ring taps whose neighbours sit closer than the centre
  // darken crevices; faded out beyond the focal band.
  if (uAoOn > 0.5) {
    float ao = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398 + 0.39;
      vec2 off = vec2(cos(a), sin(a)) * uTexel * 7.0;
      float nd = viewDistAt(uv + off);
      float delta = dist - nd;
      ao += smoothstep(0.03, 0.18, delta) * (1.0 - smoothstep(0.35, 1.4, delta));
    }
    float band = clamp(1.25 - dist / max(uFocusDist * 2.5, 1.0), 0.0, 1.0);
    col *= 1.0 - (ao / 8.0) * 0.30 * band;
  }

  // Bloom scatter (linear HDR, threshold-free fourth power in the pre-pass).
  col += texture2D(tBloom, uv).rgb * uBloomStrength;

  // Near-bank foreground layer (layer 2), extra-blurred by bank factor.
  if (uFgOn > 0.5) {
    vec4 fg = texture2D(tFg, uv);
    if (fg.a > 0.001) {
      float bank = smoothstep(6.0, 20.0, uFocusDist);
      if (bank > 0.01) {
        float radius = mix(0.002, 0.010, bank);
        vec3 bacc = vec3(0.0);
        float bw = 0.0;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.399963 + 1.9;
          float r = sqrt((float(i) + 0.5) / 12.0);
          vec2 off = vec2(cos(a), sin(a)) * r * radius;
          vec4 s = texture2D(tFg, clamp(uv + off, 0.001, 0.999));
          bacc += s.rgb * s.a;
          bw += s.a;
        }
        if (bw > 0.001) fg = vec4(bacc / bw, clamp(fg.a, 0.0, 1.0));
      }
      col = mix(col, fg.rgb, clamp(fg.a, 0.0, 1.0));
    }
  }

  // Lake-mist slab: depth-stopped (real geometry stops the ray), hugging
  // the surface, scaled by the weather mist amount.
  if (uMist > 0.003) {
    vec3 rayDir = camRayDir(uv);
    vec3 worldPos = uCamPos + rayDir * (rayT > 0.0 ? rayT : dist);
    float hgt = exp(-max(worldPos.y, 0.0) * 0.5);
    // Density tuned to sit on top of the scene FogExp2 without replacing it.
    float slab = (1.0 - exp(-dist * uMist * 0.011)) * (0.25 + 0.75 * hgt);
    col = mix(col, uMistColor, clamp(slab, 0.0, 0.7));
  }

  // Sun shaft: soft column from the sun's screen position, fading downward.
  if (uSunVis > 0.01) {
    vec2 sd = uv - uSunScreen;
    float shaft = exp(-pow(sd.x * 4.5, 2.0) * 6.0) * exp(-max(sd.y, 0.0) * 1.4);
    col += uSunColor * shaft * 0.10 * uSunVis;
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  // Display-referred grade (reference-style, after tone mapping): contrast
  // around display mid-grey, saturation mixed TOWARD luma (desaturate),
  // night-midtone lift. (The same constants in linear HDR crushed dark
  // channels toward zero — neon saturation + darkened image; measured mean
  // HSV-S 0.67 post-T1 vs 0.50 pre-T1. Display-space is where they belong.)
  {
    vec3 dc = gl_FragColor.rgb;
    dc = (dc - 0.42) * 1.06 + 0.42;
    float dl = dot(dc, vec3(0.2126, 0.7152, 0.0722));
    dc = mix(dc, vec3(dl), 0.07);
    vec3 dc0 = clamp(dc, 0.0, 1.0);
    dc += 0.246 * uNight * dc0 * (1.0 - dc0);
    gl_FragColor.rgb = max(dc, vec3(0.0));
  }

  // Display-referred finishing: vignette + animated film grain.
  vec2 vc = uv - 0.5;
  float vig = 1.057 - dot(vc, vc) * 0.941;
  gl_FragColor.rgb *= mix(1.0, vig, 0.55);
  float grain = hash21(gl_FragCoord.xy + fract(uTime * 13.73) * 371.0) - 0.5;
  gl_FragColor.rgb += grain * 0.016 * (1.0 - 0.54 * uNight);
}
`;

function makeFullscreenPass(material: THREE.ShaderMaterial) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
  );
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  return scene;
}

const _size = new THREE.Vector2();
const _v = new THREE.Vector3();
const _fwd = new THREE.Vector3();

export class CompositePass {
  private params: TierParams;
  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private bloomRT: THREE.WebGLRenderTarget | null = null;
  private fgRT: THREE.WebGLRenderTarget | null = null;
  private depthTex: THREE.DepthTexture | null = null;
  private w = 0;
  private h = 0;
  private dirty = true;

  private bloomMat: THREE.ShaderMaterial;
  private finalMat: THREE.ShaderMaterial;
  private bloomScene: THREE.Scene;
  private finalScene: THREE.Scene;
  private dummyCam = new THREE.Camera();

  constructor(quality: QualityName) {
    this.params = TIERS[quality];
    this.bloomMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: BLOOM_FRAG,
      uniforms: {
        tSource: { value: null },
        uTaps: { value: 24 },
        uRadius: { value: 0.008 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: FINAL_FRAG,
      uniforms: {
        tScene: { value: null },
        tDepth: { value: null },
        tBloom: { value: null },
        tFg: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uNear: { value: 0.35 },
        uFar: { value: 3600 },
        uFocusDist: { value: 50 },
        uAspect: { value: 1.78 },
        uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(15)) },
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color() },
        uSunScreen: { value: new THREE.Vector2(10, 10) },
        uSunVis: { value: 0 },
        uMistColor: { value: new THREE.Color() },
        uMist: { value: 0 },
        uNight: { value: 0 },
        uTime: { value: 0 },
        uDoFTaps: { value: 24 },
        uAoOn: { value: 1 },
        uFgOn: { value: 1 },
        uBloomStrength: { value: 0.26 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.bloomScene = makeFullscreenPass(this.bloomMat);
    this.finalScene = makeFullscreenPass(this.finalMat);
  }

  setQuality(q: QualityName): void {
    this.params = TIERS[q];
    this.dirty = true;
  }

  private ensureSize(renderer: THREE.WebGLRenderer): void {
    renderer.getDrawingBufferSize(_size);
    const w = Math.max(2, Math.floor(_size.x));
    const h = Math.max(2, Math.floor(_size.y));
    if (!this.dirty && w === this.w && h === this.h && this.sceneRT) return;
    this.w = w;
    this.h = h;
    this.dirty = false;
    this.sceneRT?.dispose();
    this.bloomRT?.dispose();
    this.fgRT?.dispose();
    this.depthTex?.dispose();

    this.depthTex = new THREE.DepthTexture(w, h);
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, {
      samples: this.params.samples,
      depthBuffer: true,
      depthTexture: this.depthTex,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const bd = Math.max(1, this.params.bloomDiv);
    this.bloomRT = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(w / bd)), Math.max(2, Math.floor(h / bd)), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.fgRT = new THREE.WebGLRenderTarget(w, h, {
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const u = this.finalMat.uniforms;
    u.tScene.value = this.sceneRT.texture;
    u.tDepth.value = this.depthTex;
    u.tBloom.value = this.bloomRT.texture;
    u.tFg.value = this.fgRT.texture;
    u.uTexel.value.set(1 / w, 1 / h);
    this.bloomMat.uniforms.uRadius.value = 26 / w;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, env: CompositeEnv): void {
    this.ensureSize(renderer);
    const u = this.finalMat.uniforms;
    const useFgRT = this.params.fgRT;

    // Scene pass: layer 2 (foreground) excluded when it gets its own RT.
    const prevMask = camera.layers.mask;
    if (useFgRT) camera.layers.set(0);
    renderer.setRenderTarget(this.sceneRT);
    renderer.render(scene, camera);

    // Foreground pass: layer 2 only. Must clear with alpha 0 — the final
    // composite uses fg alpha as coverage, and the renderer's default
    // clear alpha is 1 (an opaque clear-colour frame otherwise).
    if (useFgRT) {
      camera.layers.set(2);
      renderer.setRenderTarget(this.fgRT);
      const prevClear = new THREE.Color();
      renderer.getClearColor(prevClear);
      const prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      // A Color scene.background forces opaque clears in three — null it here.
      const prevBg = scene.background;
      scene.background = null;
      renderer.render(scene, camera);
      scene.background = prevBg;
      renderer.setClearColor(prevClear, prevAlpha);
      camera.layers.mask = prevMask;
    }

    // Bloom scatter pre-pass (threshold-free fourth power).
    const bu = this.bloomMat.uniforms;
    bu.tSource.value = this.sceneRT!.texture;
    bu.uTaps.value = this.params.bloomTaps;
    renderer.setRenderTarget(this.bloomRT);
    renderer.render(this.bloomScene, this.dummyCam);

    // Final composite uniforms.
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uFocusDist.value = Math.max(2, env.focusDist);
    u.uAspect.value = camera.aspect;
    u.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    (u.uCamPos.value as THREE.Vector3).copy(camera.position);
    const m = camera.matrixWorld.elements;
    (u.uCamRight.value as THREE.Vector3).set(m[0], m[1], m[2]);
    (u.uCamUp.value as THREE.Vector3).set(m[4], m[5], m[6]);
    (u.uCamFwd.value as THREE.Vector3).set(-m[8], -m[9], -m[10]);
    (u.uSunDir.value as THREE.Vector3).copy(env.sunDir);
    (u.uSunColor.value as THREE.Color).copy(env.sunColor);
    u.uSunVis.value = env.sunVis;
    (u.uMistColor.value as THREE.Color).copy(env.fogColor);
    u.uMist.value = env.mist;
    u.uNight.value = env.night;
    u.uTime.value = env.time;
    u.uDoFTaps.value = this.params.dofTaps;
    u.uAoOn.value = this.params.ao ? 1 : 0;
    u.uFgOn.value = useFgRT ? 1 : 0;
    u.uBloomStrength.value = this.params.bloomStrength;

    // Sun screen position for the shaft (off-screen when behind the camera).
    camera.getWorldDirection(_fwd);
    const sunScreen = u.uSunScreen.value as THREE.Vector2;
    if (_fwd.dot(env.sunDir) > 0.05) {
      _v.copy(camera.position).addScaledVector(env.sunDir, 120).project(camera);
      sunScreen.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5);
    } else {
      sunScreen.set(10, 10);
    }

    renderer.setRenderTarget(null);
    renderer.render(this.finalScene, this.dummyCam);
  }

  dispose(): void {
    this.sceneRT?.dispose();
    this.bloomRT?.dispose();
    this.fgRT?.dispose();
    this.depthTex?.dispose();
    this.bloomMat.dispose();
    this.finalMat.dispose();
  }
}
