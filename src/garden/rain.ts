import * as THREE from "three";
import { ESTATE, ISLAND, PAVILION, sampleWind, type WindSample } from "./config";
import { Rng, clamp, smoothstep, softCircleTexture, TAU } from "./utils";
import { islandHeight } from "./terrain";

/**
 * Multi-layered atmospheric rain system:
 *  1. Camera-relative 3D velocity-aligned instanced rain ribbons (3 depth strata:
 *     near bokeh streaks, midground crisp sheets, far misty curtains).
 *     Backlit by sky/moon/sun AND dynamically catching warm amber lantern glow
 *     near the pavilion and garden stone lantern!
 *  2. Lake surface splash crowns & rebound droplets bursting where drops hit water.
 *  3. Pavilion eave drip streams falling rhythmically from the four upturned
 *     corner tips and eave edges.
 *  4. Low drifting rain mist / spray haze skimming over the lake surface.
 */

export interface RainEnv {
  time: number;
  dt: number;
  rain: number; // 0..1 intensity
  mist: number; // 0..1 fog/mist channel
  wind: number; // 1 = calm breeze, ~2 = storm
  daylight: number;
  lantern: number; // 0..1 warm lantern intensity
  lightColor: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  camera: THREE.PerspectiveCamera;
  focusTarget: THREE.Vector3;
  eaveCorners: THREE.Vector3[];
}

export interface RainApi {
  group: THREE.Group;
  update: (env: RainEnv) => void;
  dispose: () => void;
}

const STONE_LANTERN_POS = new THREE.Vector3(-2.45, 2.38, 1.95);
const PAV_LANTERN_POS = new THREE.Vector3(PAVILION.x, PAVILION.y + 1.62, PAVILION.z + 0.05);
const HOUSE_LANTERN_POS = new THREE.Vector3(ESTATE.x + 0.5, ESTATE.houseY + 2.1, ESTATE.z + ESTATE.houseZ + 1.8);

function createMistWispTexture() {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 128;
  const ctx = cv.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 128);
  // Soft layered horizontal cloud puffs so lake mist feels wispy, never circular
  const puffs = [
    { x: 128, y: 74, rx: 95, ry: 34, a: 0.42 },
    { x: 84, y: 68, rx: 66, ry: 28, a: 0.34 },
    { x: 174, y: 70, rx: 68, ry: 28, a: 0.34 },
    { x: 128, y: 56, rx: 62, ry: 22, a: 0.25 },
  ];
  for (const p of puffs) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1, p.ry / p.rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.rx);
    g.addColorStop(0, `rgba(255,255,255,${p.a})`);
    g.addColorStop(0.5, `rgba(255,255,255,${p.a * 0.45})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, p.rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  return tex;
}

export function createRain(
  detail = 1,
  opts?: { onRipple?: (x: number, z: number, strength: number) => void }
): RainApi {
  const group = new THREE.Group();
  group.name = "rain-system";
  const rng = new Rng(54321);

  /* ------------------------------------------------------------------ */
  /*  1. Instanced velocity-aligned 3D raindrop streaks                  */
  /* ------------------------------------------------------------------ */
  const dropCount = Math.round(2100 * clamp(detail, 0.5, 1.5));
  const baseQuad = new THREE.PlaneGeometry(1, 1, 1, 1);
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.index = baseQuad.index;
  rainGeo.attributes.position = baseQuad.attributes.position;
  rainGeo.attributes.uv = baseQuad.attributes.uv;

  const aSeed = new Float32Array(dropCount * 4); // x0, z0, yPhase, speedScale
  const aMeta = new Float32Array(dropCount * 4); // width, length, alpha, layer(0=near,0.5=mid,1=far)

  for (let i = 0; i < dropCount; i++) {
    const r = rng.next();
    let layer: number;
    let width: number;
    let len: number;
    let alpha: number;
    let speed: number;
    let spreadX: number;
    let spreadZ: number;
    if (r < 0.12) {
      // Near bokeh foreground drops: gently wider, silky soft, fast parallax
      layer = 0.0;
      width = rng.range(0.032, 0.054);
      len = rng.range(1.15, 1.9);
      alpha = rng.range(0.14, 0.26);
      speed = rng.range(24.0, 32.0);
      spreadX = 42;
      spreadZ = 28;
    } else if (r < 0.68) {
      // Midground hero sheets wrapping around both large islands
      layer = 0.5;
      width = rng.range(0.017, 0.032);
      len = rng.range(0.85, 1.6);
      alpha = rng.range(0.24, 0.44);
      speed = rng.range(19.0, 26.0);
      spreadX = 58;
      spreadZ = 38;
    } else {
      // Distant misty curtain across the rear lake
      layer = 1.0;
      width = rng.range(0.025, 0.044);
      len = rng.range(0.7, 1.3);
      alpha = rng.range(0.12, 0.22);
      speed = rng.range(15.0, 21.0);
      spreadX = 82;
      spreadZ = 54;
    }
    aSeed[i * 4] = rng.range(-spreadX * 0.5, spreadX * 0.5);
    aSeed[i * 4 + 1] = rng.range(-spreadZ * 0.5, spreadZ * 0.5);
    aSeed[i * 4 + 2] = rng.next(); // vertical phase [0..1]
    aSeed[i * 4 + 3] = speed;

    aMeta[i * 4] = width;
    aMeta[i * 4 + 1] = len;
    aMeta[i * 4 + 2] = alpha;
    aMeta[i * 4 + 3] = layer;
  }

  rainGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(aSeed, 4));
  rainGeo.setAttribute("aMeta", new THREE.InstancedBufferAttribute(aMeta, 4));
  rainGeo.instanceCount = dropCount;
  baseQuad.dispose();

  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRain: { value: 0 },
      uWindVec: { value: new THREE.Vector3(2.8, -22.0, 1.0) },
      uCenter: { value: new THREE.Vector3(0, 0, 0) },
      uSkyColor: { value: new THREE.Color("#cfdceb") },
      uLightColor: { value: new THREE.Color("#ffd0b0") },
      uDaylight: { value: 0.5 },
      uLantern: { value: 0.0 },
      uPavPos: { value: PAV_LANTERN_POS.clone() },
      uStonePos: { value: STONE_LANTERN_POS.clone() },
      uHousePos: { value: HOUSE_LANTERN_POS.clone() },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec4 aMeta;
      uniform float uTime;
      uniform float uRain;
      uniform vec3 uWindVec;
      uniform vec3 uCenter;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vLayer;
      varying vec3 vWorld;

      void main() {
        vUv = uv;
        vLayer = aMeta.w;

        // Layer-dependent wrap volume spanning both companion islands
        vec3 box = vLayer < 0.25
          ? vec3(42.0, 24.0, 28.0)
          : (vLayer < 0.75 ? vec3(58.0, 28.0, 38.0) : vec3(82.0, 32.0, 54.0));

        float speed = aSeed.w;
        float speedRatio = speed / 22.0;
        vec3 vel = vec3(uWindVec.x * speedRatio, -speed, uWindVec.z * speedRatio);

        // Seamless toroidal wrapping in world space around uCenter
        vec3 rel;
        rel.x = mod(aSeed.x + vel.x * uTime - uCenter.x + box.x * 0.5, box.x) - box.x * 0.5;
        rel.z = mod(aSeed.y + vel.z * uTime - uCenter.z + box.z * 0.5, box.z) - box.z * 0.5;
        float fallT = fract(aSeed.z + (uTime * speed) / box.y);
        rel.y = (1.0 - fallT) * box.y;
        vec3 center = vec3(uCenter.x + rel.x, rel.y, uCenter.z + rel.z);

        // Velocity-aligned billboard axis: streak strictly follows its 3D motion
        vec3 dir = normalize(vel);
        vec3 toCam = normalize(cameraPosition - center);
        vec3 side = cross(dir, toCam);
        float sideLen = length(side);
        side = sideLen > 0.001 ? side / sideLen : vec3(1.0, 0.0, 0.0);

        float dist = length(cameraPosition - center);
        // Scale slightly with camera distance so streaks stay crisp & legible, never sub-pixel flicker
        float distThick = 1.0 + clamp((dist - 18.0) * 0.015, 0.0, 0.65);
        float lenScale = mix(0.62, 1.18, uRain);
        float w = aMeta.x * distThick;
        float l = aMeta.y * lenScale * (0.85 + 0.15 * speedRatio);

        vec3 wp = center + side * (position.x * w) + dir * (position.y * l);
        vWorld = wp;

        // Progressive density fade (sparse in drizzle, full in heavy rain)
        float dropMask = smoothstep(0.0, 0.18, uRain - aSeed.z * 0.45 * (1.0 - uRain));
        // Fade cleanly near water contact and high sky spawn edge
        float waterFade = smoothstep(-0.1, 1.1, wp.y);
        float topFade = smoothstep(box.y, box.y - 4.0, rel.y);
        // Soft proximity fade right against the camera lens
        float nearFade = smoothstep(2.2, 6.5, dist);
        // Keep interior under the pavilion roof slightly drier
        vec2 dp = wp.xz - vec2(0.8, -0.8);
        float underRoof = (wp.y < 4.95) ? smoothstep(1.35, 2.25, max(abs(dp.x), abs(dp.y))) : 1.0;
        vec2 dh = wp.xz - vec2(${ESTATE.x.toFixed(1)}, ${(ESTATE.z + ESTATE.houseZ).toFixed(2)});
        float underHouse = (wp.y < 6.05) ? smoothstep(2.15, 3.05, max(abs(dh.x), abs(dh.y))) : 1.0;

        vAlpha = aMeta.z * uRain * dropMask * waterFade * topFade * nearFade * mix(0.18, 1.0, underRoof) * mix(0.24, 1.0, underHouse);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vLayer;
      varying vec3 vWorld;

      uniform vec3 uSkyColor;
      uniform vec3 uLightColor;
      uniform float uDaylight;
      uniform float uLantern;
      uniform vec3 uPavPos;
      uniform vec3 uStonePos;
      uniform vec3 uHousePos;

      void main() {
        // Cross-section Gaussian feather (no hard polygon edges)
        float x = (vUv.x - 0.5) * 2.0;
        float across = exp(-x * x * 4.5);

        // Longitudinal optical profile: faint trailing top (uv.y = 0) -> soft bead glint near bottom (uv.y = 0.85)
        float along = pow(clamp(vUv.y, 0.0, 1.0), 1.9) * smoothstep(1.0, 0.82, vUv.y);
        float headGlint = exp(-pow((vUv.y - 0.85) * 9.5, 2.0)) * 0.62;
        float shape = across * (along * 0.8 + headGlint);

        // Base color: cool sky-refracted sheen blended with daylight/twilight tint
        vec3 baseCol = mix(uSkyColor, mix(uSkyColor, uLightColor, 0.22), 0.3 + uDaylight * 0.25);

        // Real-time warm amber illumination from pavilion, stone, and villa lanterns
        float dPav = length(vWorld - uPavPos);
        float dStone = length(vWorld - uStonePos);
        float dHouse = length(vWorld - uHousePos);
        float glowPav = exp(-dPav * dPav * 0.025) * uLantern * 1.15;
        float glowStone = exp(-dStone * dStone * 0.06) * uLantern * 0.85;
        float glowHouse = exp(-dHouse * dHouse * 0.018) * uLantern * 1.2;
        float warmGlow = clamp(glowPav + glowStone + glowHouse, 0.0, 1.5);
        vec3 col = mix(baseCol, vec3(1.0, 0.68, 0.36), clamp(warmGlow * 0.78, 0.0, 0.88));
        col += vec3(1.0, 0.72, 0.4) * warmGlow * 0.35;

        // Layer softness: near bokeh slightly dimmer alpha so it never blocks the hero pavilion
        float layerBoost = vLayer < 0.25 ? 0.62 : (vLayer < 0.75 ? 1.0 : 0.68);
        float a = shape * vAlpha * layerBoost * (1.0 + warmGlow * 0.38);
        if (a < 0.004) discard;

        gl_FragColor = vec4(col, clamp(a, 0.0, 0.56));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });

  const rainMesh = new THREE.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 4;
  group.add(rainMesh);

  /* ------------------------------------------------------------------ */
  /*  2. Lake surface splash crowns & rebound micro-droplets             */
  /* ------------------------------------------------------------------ */
  const splashCount = Math.round(135 * clamp(detail, 0.5, 1.4));
  const splashPlane = new THREE.PlaneGeometry(1, 1);
  const splashGeo = new THREE.InstancedBufferGeometry();
  splashGeo.index = splashPlane.index;
  splashGeo.attributes.position = splashPlane.attributes.position;
  splashGeo.attributes.uv = splashPlane.attributes.uv;

  const sData = new Float32Array(splashCount * 4); // x, z, phase, duration
  const sSize = new Float32Array(splashCount * 2); // scale, brightness
  for (let i = 0; i < splashCount; i++) {
    // Reject spots inside the dry island contour
    let sx = 0;
    let sz = 0;
    for (let tries = 0; tries < 14; tries++) {
      sx = rng.range(-18.0, ESTATE.x + ESTATE.rx + 6.0);
      sz = rng.range(-22.0, 22.0);
      const outsideMain = Math.hypot(sx / (ISLAND.rx * 1.04), sz / (ISLAND.rz * 1.04)) > 1.0;
      const outsideEstate = Math.hypot((sx - ESTATE.x) / (ESTATE.rx * 1.04), (sz - ESTATE.z) / (ESTATE.rz * 1.04)) > 1.0;
      if (outsideMain && outsideEstate) break;
    }
    sData[i * 4] = sx;
    sData[i * 4 + 1] = sz;
    sData[i * 4 + 2] = rng.next();
    sData[i * 4 + 3] = rng.range(0.24, 0.42);
    sSize[i * 2] = rng.range(0.28, 0.62);
    sSize[i * 2 + 1] = rng.range(0.65, 1.15);
  }
  splashGeo.setAttribute("aSplash", new THREE.InstancedBufferAttribute(sData, 4));
  splashGeo.setAttribute("aSize", new THREE.InstancedBufferAttribute(sSize, 2));
  splashGeo.instanceCount = splashCount;
  splashPlane.dispose();

  const splashMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRain: { value: 0 },
      uColor: { value: new THREE.Color("#dbe7f2") },
      uLantern: { value: 0 },
      uPavPos: { value: PAV_LANTERN_POS.clone() },
      uStonePos: { value: STONE_LANTERN_POS.clone() },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSplash;
      attribute vec2 aSize;
      uniform float uTime;
      uniform float uRain;
      varying vec2 vUv;
      varying float vAge;
      varying float vAlpha;
      varying vec3 vWorld;

      void main() {
        vUv = uv;
        float cycle = aSplash.w * 1.65; // staggered quiet intervals between drops
        float raw = fract(aSplash.z + uTime / cycle);
        float act = raw * 1.65; // 0..1 splash crown window, >1 resting
        vAge = clamp(act, 0.0, 1.0);

        float show = smoothstep(0.0, 0.25, uRain - aSplash.z * 0.55 * (1.0 - uRain));
        float vis = (act < 1.0 ? 1.0 : 0.0) * show * uRain;

        vec3 base = vec3(aSplash.x, 0.04, aSplash.y);
        // Subtle deterministic re-jitter each cycle so splashes never feel tiled
        float cycIdx = floor(aSplash.z + uTime / cycle);
        base.x += sin(cycIdx * 12.9898 + aSplash.y) * 2.1;
        base.z += cos(cycIdx * 78.233 + aSplash.x) * 1.6;
        // Keep away from dry island core
        float erA = length(base.xz / vec2(${ISLAND.rx.toFixed(1)}, ${ISLAND.rz.toFixed(1)}));
        float erB = length((base.xz - vec2(${ESTATE.x.toFixed(1)}, ${ESTATE.z.toFixed(1)})) / vec2(${ESTATE.rx.toFixed(1)}, ${ESTATE.rz.toFixed(1)}));
        vis *= smoothstep(1.02, 1.12, min(erA, erB));

        // Camera-facing vertical splash billboard seated right on the water surface
        vec3 toCam = normalize(vec3(cameraPosition.x - base.x, 0.0, cameraPosition.z - base.z));
        vec3 right = vec3(toCam.z, 0.0, -toCam.x);

        float s = aSize.x * (0.55 + 0.65 * vAge) * mix(0.65, 1.15, uRain);
        float h = s * 0.72 * (0.28 + 0.72 * sin(vAge * 3.14159));
        vec3 wp = base + right * (position.x * s) + vec3(0.0, (position.y + 0.5) * h, 0.0);
        vWorld = wp;
        vAlpha = vis * aSize.y * sin(vAge * 3.14159);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      varying float vAge;
      varying float vAlpha;
      varying vec3 vWorld;

      uniform vec3 uColor;
      uniform float uLantern;
      uniform vec3 uPavPos;
      uniform vec3 uStonePos;

      void main() {
        if (vAlpha < 0.01) discard;
        vec2 p = vec2(vUv.x - 0.5, vUv.y);
        // Crown vase arc: widens upward with age + tiny upward rebound beads
        float width = 0.08 + vAge * 0.34;
        float lipY = sin(vAge * 3.14159) * 0.52 + 0.06;
        float rimDist = abs(abs(p.x) - width * sqrt(max(0.0, p.y / max(lipY, 0.01))));
        float crown = smoothstep(0.07, 0.015, rimDist) * smoothstep(lipY + 0.14, lipY * 0.4, p.y) * smoothstep(0.0, 0.12, p.y);

        // Two delicate rebound micro-droplets jumping off the crown
        float jetY = clamp(vAge * 1.6 - vAge * vAge * 1.35, 0.0, 0.9);
        float dropC = smoothstep(0.065, 0.01, length(p - vec2(0.0, jetY)));
        float dropL = smoothstep(0.055, 0.01, length(p - vec2(-0.18 * vAge, jetY * 0.72)));
        float dropR = smoothstep(0.055, 0.01, length(p - vec2(0.18 * vAge, jetY * 0.78)));

        float mask = clamp(crown * 0.8 + dropC * 0.9 + (dropL + dropR) * 0.65, 0.0, 1.0);
        // Warm glow tint near lanterns
        float dPav = length(vWorld - uPavPos);
        float dStone = length(vWorld - uStonePos);
        float warm = clamp(exp(-dPav * dPav * 0.025) * uLantern * 1.2 + exp(-dStone * dStone * 0.06) * uLantern * 0.9, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0, 0.78, 0.48), warm * 0.65);

        float a = mask * vAlpha * 0.85;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const splashMesh = new THREE.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 3;
  group.add(splashMesh);

  /* ------------------------------------------------------------------ */
  /*  3. Pavilion eave drip beads falling off the 4 upturned corners     */
  /* ------------------------------------------------------------------ */
  const dripCount = 36;
  const dripGeo = new THREE.SphereGeometry(0.024, 6, 5);
  dripGeo.scale(0.65, 2.2, 0.65); // sleek elongated falling raindrop bead
  const dripMat = new THREE.MeshBasicMaterial({
    color: "#e2edf8",
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const drips = new THREE.InstancedMesh(dripGeo, dripMat, dripCount);
  drips.frustumCulled = false;
  drips.renderOrder = 3;
  group.add(drips);

  const dripState = Array.from({ length: dripCount }, (_, i) => ({
    cornerIdx: i,
    phase: rng.next(),
    period: rng.range(0.55, 1.15),
    jitterX: rng.range(-0.14, 0.14),
    jitterZ: rng.range(-0.14, 0.14),
    prevT: 0,
    splashed: false,
  }));
  const _dummy = new THREE.Object3D();

  /* ------------------------------------------------------------------ */
  /*  4. Low lake rain-mist / spray wisps drifting over the water        */
  /* ------------------------------------------------------------------ */
  const wispCount = 18;
  const wispTex = createMistWispTexture();
  const wispMat = new THREE.SpriteMaterial({
    map: wispTex,
    color: "#cfd9e4",
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  interface Wisp {
    sprite: THREE.Sprite;
    bx: number;
    by: number;
    bz: number;
    sx: number;
    sy: number;
    speed: number;
    ph: number;
  }
  const wisps: Wisp[] = [];
  for (let i = 0; i < wispCount; i++) {
    const sp = new THREE.Sprite(wispMat);
    const th = (i / wispCount) * TAU + rng.range(-0.15, 0.15);
    const rad = rng.range(11.5, 28.0);
    const bx = Math.cos(th) * rad * 1.15;
    const bz = Math.sin(th) * rad * 0.85 - 2.0;
    const by = rng.range(0.9, 2.7);
    const sx = rng.range(11.0, 22.0);
    const sy = rng.range(3.2, 6.2);
    sp.position.set(bx, by, bz);
    sp.scale.set(sx, sy, 1);
    sp.renderOrder = 2;
    group.add(sp);
    wisps.push({ sprite: sp, bx, by, bz, sx, sy, speed: rng.range(0.14, 0.36), ph: rng.range(0, TAU) });
  }

  /* ------------------------------------------------------------------ */
  /*  Update                                                             */
  /* ------------------------------------------------------------------ */
  const _windVec = new THREE.Vector3();
  const _colorTmp = new THREE.Color();
  const _windSample: WindSample = { x: 0, z: 0, speed: 0 };

  // Ensure softCircleTexture import isn't flagged unused if we switch to custom textures
  void softCircleTexture;

  function update(env: RainEnv) {
    const { time, rain, mist, wind, daylight, lantern } = env;
    const rainAmt = clamp(rain, 0, 1);

    // Subtle wind gust modulation for living diagonal rain sheets
    const gust = 0.82 + 0.28 * Math.sin(time * 0.68) + 0.16 * Math.sin(time * 1.73);
    // Rain slants along the spatial wind field sampled at the focus point
    // (sheltering/gusts included), not a single global diagonal.
    const windMag = (1.6 + (wind - 1.0) * 5.2 + rainAmt * 2.8) * gust;
    sampleWind(env.focusTarget.x, env.focusTarget.z, 6, time, windMag, _windSample);
    const windX = _windSample.x;
    const windZ = _windSample.z * 0.85 + 0.25;
    _windVec.set(windX, -22.0, windZ);

    // --- 1. Rain streaks ---
    rainMesh.visible = rainAmt > 0.01;
    if (rainMesh.visible) {
      const u = rainMat.uniforms;
      u.uTime.value = time;
      u.uRain.value = rainAmt;
      (u.uWindVec.value as THREE.Vector3).copy(_windVec);
      // Center rain volume halfway between camera target and slightly forward towards camera
      (u.uCenter.value as THREE.Vector3).copy(env.focusTarget).lerp(env.camera.position, 0.22);
      (u.uSkyColor.value as THREE.Color).copy(env.skyHorizon).lerp(new THREE.Color("#dce8f2"), 0.55);
      (u.uLightColor.value as THREE.Color).copy(env.lightColor);
      u.uDaylight.value = daylight;
      u.uLantern.value = lantern;
    }

    // --- 2. Surface splash crowns ---
    splashMesh.visible = rainAmt > 0.02;
    if (splashMesh.visible) {
      const u = splashMat.uniforms;
      u.uTime.value = time;
      u.uRain.value = rainAmt;
      _colorTmp.copy(env.skyHorizon).lerp(new THREE.Color("#edf5fc"), 0.62);
      (u.uColor.value as THREE.Color).copy(_colorTmp);
      u.uLantern.value = lantern;
    }

    // --- 3. Pavilion eave corner drips ---
    drips.visible = rainAmt > 0.08 && env.eaveCorners.length > 0;
    if (drips.visible) {
      dripMat.opacity = clamp(rainAmt * 0.65, 0, 0.62);
      _colorTmp.copy(env.skyHorizon).lerp(new THREE.Color("#ffe0b0"), lantern * 0.45).lerp(new THREE.Color("#eef5ff"), 0.3);
      dripMat.color.copy(_colorTmp);
      for (let i = 0; i < dripCount; i++) {
        const d = dripState[i];
        const corner = env.eaveCorners[d.cornerIdx % env.eaveCorners.length];
        const t = ((time / d.period + d.phase) % 1 + 1) % 1;
        const wx = corner.x + d.jitterX + windX * 0.055 * t;
        const wz = corner.z + d.jitterZ + windZ * 0.055 * t;
        // Gravity fall, clamped at the terrain/water surface below this eave:
        // the drop lands (once per cycle) with a small ripple instead of
        // vanishing mid-air at the end of its cycle.
        const floorY = Math.max(islandHeight(wx, wz), 0.015);
        const maxFall = Math.max(0.15, corner.y - 0.08 - floorY);
        const fall = Math.min(0.5 * 9.8 * Math.pow(t * 0.72, 2), maxFall);
        if (t < d.prevT) d.splashed = false;
        d.prevT = t;
        if (!d.splashed && fall >= maxFall - 1e-4) {
          d.splashed = true;
          // Only splash when the drop actually reaches the water surface —
          // drips landing on the hill/plinth are silent (and must not spam the
          // 8-slot ripple buffer).
          if (floorY <= 0.05) opts?.onRipple?.(wx, wz, 0.22);
        }
        const s = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.86, 1.0, t)) * (0.65 + 0.55 * rainAmt);
        _dummy.position.set(wx, corner.y - 0.08 - fall, wz);
        _dummy.rotation.set(0, 0, -Math.atan2(windX * 0.08, 1.0));
        _dummy.scale.set(s, s * (0.7 + t * 1.15), s);
        _dummy.updateMatrix();
        drips.setMatrixAt(i, _dummy.matrix);
      }
      drips.instanceMatrix.needsUpdate = true;
    }

    // --- 4. Lake mist / rain spray wisps ---
    const mistAmt = clamp(mist * 0.65 + rainAmt * 0.55, 0, 1);
    wispMat.opacity = mistAmt * 0.145;
    wispMat.color.copy(env.fogColor).lerp(env.skyHorizon, 0.42);
    for (const w of wisps) {
      w.sprite.visible = mistAmt > 0.03;
      if (!w.sprite.visible) continue;
      const drift = Math.sin(time * w.speed * 0.3 + w.ph) * 4.5 + Math.cos(time * 0.09 + w.ph) * 2.2;
      w.sprite.position.set(w.bx + drift, w.by + Math.sin(time * 0.25 + w.ph) * 0.28, w.bz + Math.cos(time * 0.14 + w.ph) * 1.6);
      const pulse = 0.92 + 0.12 * Math.sin(time * 0.22 + w.ph * 1.5);
      w.sprite.scale.set(w.sx * pulse, w.sy * (0.85 + rainAmt * 0.35), 1);
    }
  }

  function dispose() {
    rainGeo.dispose();
    rainMat.dispose();
    splashGeo.dispose();
    splashMat.dispose();
    dripGeo.dispose();
    dripMat.dispose();
    wispTex.dispose();
    wispMat.dispose();
  }

  return { group, update, dispose };
}
