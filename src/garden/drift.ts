import * as THREE from "three";
import { windDirection } from "./config";
import { Rng, clamp } from "./utils";

/**
 * Seasonal drifting particles: pink cherry petals in spring and warm leaves in
 * autumn. One instanced billboard quad per particle; all motion is computed in
 * the vertex shader, so the CPU cost is a handful of uniform writes per frame.
 * A dry "windy" weather state speeds up the drift, widens the sway and shows
 * a few extra particles in the active season.
 */

export interface DriftEnv {
  time: number;
  dt: number;
  seasonW: number[]; // [spring, summer, autumn, winter]
  wind: number; // 1 = calm, ~2.3 = strong gust
  gust: number; // 0..1 dry wind channel
}

export interface DriftApi {
  group: THREE.Group;
  update: (env: DriftEnv) => void;
}

const PETAL_COLORS = ["#f7c9d6", "#fbe3ea", "#f3b3c6", "#fff4f6", "#f9d7b3"];
const LEAF_COLORS = ["#d98b35", "#c9582a", "#eaaa4c", "#9c5a2a", "#b5652f"];

const vert = /* glsl */ `
  attribute vec4 aSeed;   // x: spawn x (0..1), y: spawn z (0..1), z: phase, w: speed jitter
  attribute float aKind;  // 0 = petal, 1 = leaf
  attribute vec3 aColor;
  attribute float aSize;

  uniform float uTime;
  uniform float uSpring;
  uniform float uAutumn;
  uniform float uWind;
  uniform float uGust;
  uniform vec2 uWindDir;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  void main() {
    float t = uTime;
    float jitter = aSeed.w;
    float ph = aSeed.z;

    // Falling: wrap from the top of the air column down to the water surface.
    float rangeY = 10.5;
    float speed = mix(0.95, 1.75, jitter) * (1.0 + uWind * 0.14);
    float life = fract((t * speed + ph * 11.37) / rangeY);
    float y = mix(10.2, 0.3, life);

    // Horizontal drift: steady wind push plus a lazy side-to-side sway.
    float spanX = 60.0;
    float push = t * (0.32 + uWind * 0.88);
    float swayAmp = 0.65 + uGust * 2.1;
    // Drift follows the shared wind direction, not only +X.
    float px = aSeed.x * spanX + push * uWindDir.x + sin(t * (0.8 + jitter * 1.3) + ph * 40.0) * swayAmp;
    float x = -11.0 + mod(px, spanX);

    float spanZ = 30.0;
    float pz = aSeed.y * spanZ + push * uWindDir.y + cos(t * (0.55 + jitter) + ph * 23.0) * (0.45 + uGust * 1.15);
    float z = -15.0 + mod(pz, spanZ);

    float vis = mix(uSpring, uAutumn, step(0.5, aKind)) * (0.55 + uGust * 0.45);
    float fade = smoothstep(0.0, 0.07, life) * (1.0 - smoothstep(0.9, 1.0, life));
    vAlpha = vis * fade;

    // Tumble in the view plane with a flutter (narrowing) as the particle falls.
    float ang = t * (1.1 + jitter * 2.4) + ph * 30.0;
    float flut = 0.35 + 0.65 * abs(cos(t * (2.0 + jitter * 3.0) + ph * 17.0));
    vec2 q = position.xy * vec2(aSize * flut, aSize);
    float cs = cos(ang);
    float sn = sin(ang);
    q = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs);

    vec4 mv = modelViewMatrix * vec4(x, y, z, 1.0);
    mv.xy += q;
    gl_Position = projectionMatrix * mv;

    vUv = uv;
    vColor = aColor;
    vKind = aKind;
  }
`;

const frag = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d;
    if (vKind > 0.5) {
      // Leaf: narrow pointed oval.
      p.x *= 1.85;
      d = length(p * vec2(1.0, 1.05));
    } else {
      // Petal: rounder, with a small notch at the tip.
      p.x *= 1.45;
      p.y -= 0.12 * p.x * p.x;
      d = length(p);
    }
    float mask = smoothstep(1.0, 0.55, d);
    float a = mask * vAlpha;
    if (a < 0.01) discard;
    vec3 col = vColor * (0.82 + 0.28 * (1.0 - d));
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createDrift(detail = 1): DriftApi {
  const group = new THREE.Group();
  group.name = "seasonal-drift";
  const rng = new Rng(731904);
  // Ambient wide-air layer. Source-driven petals and leaves near tree pads
  // live in fauna.ts; this layer adds a light scatter across both islands.
  const count = Math.round(200 * clamp(detail, 0.6, 1.5));

  const quad = new THREE.PlaneGeometry(1, 1, 1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  geo.setAttribute("uv", quad.getAttribute("uv"));
  geo.instanceCount = count;

  const seeds = new Float32Array(count * 4);
  const kinds = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  const petalCols = PETAL_COLORS.map((c) => new THREE.Color(c));
  const leafCols = LEAF_COLORS.map((c) => new THREE.Color(c));
  const col = new THREE.Color();

  for (let i = 0; i < count; i++) {
    seeds[i * 4 + 0] = rng.next();
    seeds[i * 4 + 1] = rng.next();
    seeds[i * 4 + 2] = rng.next();
    seeds[i * 4 + 3] = rng.next();
    const kind = i % 2;
    kinds[i] = kind;
    const palette = kind === 1 ? leafCols : petalCols;
    col.copy(palette[Math.floor(rng.next() * palette.length)]);
    colors[i * 3 + 0] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
    sizes[i] = kind === 1 ? rng.range(0.15, 0.28) : rng.range(0.09, 0.17);
  }

  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
  geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(kinds, 1));
  geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(colors, 3));
  geo.setAttribute("aSize", new THREE.InstancedBufferAttribute(sizes, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(18, 6, -1), 70);

  const uniforms = {
    uTime: { value: 0 },
    uSpring: { value: 0 },
    uAutumn: { value: 0 },
    uWind: { value: 1 },
    uGust: { value: 0 },
    uWindDir: { value: new THREE.Vector2(1, 0) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.name = "drift-mesh";
  group.add(mesh);

  return {
    group,
    update(env: DriftEnv) {
      uniforms.uTime.value = env.time;
      // Fade petals and leaves in slowly as the season blends in.
      uniforms.uSpring.value = clamp(env.seasonW[0] ?? 0, 0, 1);
      uniforms.uAutumn.value = clamp(env.seasonW[2] ?? 0, 0, 1);
      uniforms.uWind.value = env.wind;
      uniforms.uGust.value = clamp(env.gust, 0, 1);
      const wd = windDirection(env.time);
      uniforms.uWindDir.value.set(wd.x, wd.z);
    },
  };
}
