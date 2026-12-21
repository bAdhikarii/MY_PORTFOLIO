import * as THREE from "three";
import { clamp, lerp, smoothstep, TAU } from "./utils";
import { SpatialHash } from "./spatial";
import type { BirdsSnapshot } from "./snapshot";

/**
 * Red-crowned cranes (Grus japonensis) in serene soaring formation,
 * plus a small distant cluster of horizon birds for atmospheric scale.
 *
 * Each crane has:
 *  - A lofted teardrop avian torso, curved S-neck, sculpted head, crimson crown,
 *    signature black throat/neck stripe, tapered bill, black arched tertial
 *    tail plumes, and slender tucked trailing legs.
 *  - Articulated 3-stage cambered airfoil wings (inner arm -> outer hand ->
 *    6 individually splayed slotted primary finger feathers).
 *  - Biomechanically lagged, asymmetric downstroke/upstroke kinematics with
 *    alternating flap bursts and thermal glides, body heave counter-thrust,
 *    and curvature-driven banking roll.
 *  - Soft backlit feather translucency + rim lighting + exponential scene fog.
 */

export interface BirdsEnv {
  time: number;
  dt: number;
  wind: number;
  rain: number;
  night: number;
  /** Seasonal weights [spring, summer, autumn, winter 0..1] (winter behavior). */
  seasonW: number[];
  lightDir: THREE.Vector3;
  lightColor: THREE.Color;
  lightIntensity: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  hemiGround: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
}

export interface BirdsApi {
  group: THREE.Group;
  /** Current world position of the lead crane (for spatial calls). */
  readonly leaderPos: THREE.Vector3;
  /** Player calls the cranes (click on the sky): the flock banks toward that
   *  world point and descends for a closer fly-by, then resumes its circuit. */
  callToward: (x: number, z: number) => void;
  /** Serializable crane-agent state (sim snapshot/restore). */
  snapshot: () => BirdsSnapshot;
  restoreSnapshot: (s: BirdsSnapshot) => void;
  update: (env: BirdsEnv) => void;
  dispose: () => void;
}

/* ------------------------------------------------------------------ */
/*  Feather shader material (soft PBR-like lighting + translucency)    */
/* ------------------------------------------------------------------ */

function createFeatherMaterial(
  baseUniforms: Record<string, { value: unknown }>,
  options: { translucency?: number; doubleSide?: boolean; fade?: boolean } = {}
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...baseUniforms,
      uTranslucency: { value: options.translucency ?? 0.35 },
      // All bird materials share the flock's uFade uniform, so cranes and distant birds fade together.
      uFade: baseUniforms.uFade ?? { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vColor;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      varying float vFogDist;
      void main() {
        vColor = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        // Normal matrix handles non-uniform wing/feather scaling accurately
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vFogDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vColor;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      varying float vFogDist;

      uniform vec3 uLightDir;
      uniform vec3 uLightColor;
      uniform float uLightInt;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uGroundColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uNight;
      uniform float uTranslucency;
      uniform float uFade;

      void main() {
        vec3 N = normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 L = normalize(uLightDir);

        // Soft wrap diffuse for plush plumage instead of harsh plastic shading
        float ndl = dot(N, L);
        float wrap = clamp((ndl + 0.42) / 1.42, 0.0, 1.0);
        float shadowSide = smoothstep(-0.3, 0.6, ndl);

        // Hemisphere ambient sky/lake bounce (underside picks up horizon/lake tint)
        float skyFactor = N.y * 0.5 + 0.5;
        vec3 hemi = mix(mix(uGroundColor, uSkyHorizon, 0.45), mix(uSkyHorizon, uSkyTop, 0.55), skyFactor);

        // Subtle grazing rim light separating white wings from dusk/night sky
        float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);

        // Thin-feather subsurface backlight translucency
        float back = pow(clamp(dot(V, -L), 0.0, 1.0), 2.5);
        float edgeGlow = back * (0.45 + 0.55 * (1.0 - abs(ndl))) * uTranslucency;

        vec3 lit = vColor * (
          hemi * mix(0.82, 0.65, uNight) +
          uLightColor * uLightInt * wrap * 0.42 +
          uLightColor * edgeGlow * (0.22 + uLightInt * 0.26) +
          mix(uSkyHorizon, uLightColor, shadowSide * 0.5) * rim * 0.15
        );

        // Slight crisp moon/twilight readability when night is deep
        lit += vColor * mix(uSkyTop, uSkyHorizon, 0.65) * 0.22 * uNight;

        // Aerial perspective fog matching scene.fog (FogExp2)
        float fogF = 1.0 - exp(-pow(uFogDensity * vFogDist, 2.0));
        // Soft extra aerial wash because birds fly high through atmospheric haze
        float distFade = smoothstep(22.0, 125.0, vFogDist) * 0.28;
        lit = mix(lit, uFogColor, clamp(fogF + distFade, 0.0, 0.88));

        gl_FragColor = vec4(max(lit, vec3(0.0)), uFade);
        if (uFade < 0.01) discard;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: !!options.fade,
  });
}

/* ------------------------------------------------------------------ */
/*  Geometry builders                                                  */
/* ------------------------------------------------------------------ */

function paintGeo(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number, out: THREE.Color) => void) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(pos.getX(i), pos.getY(i), pos.getZ(i), c);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return geo;
}

/**
 * Smooth lofted tube along a spine with elliptical cross-section (rx, ry),
 * vertical bias (yOff), and per-vertex color callback.
 * Local orientation: +Z forward, +Y up, +X right.
 */
interface LoftRing {
  z: number;
  y: number;
  rx: number;
  ry: number;
}

function buildLoft(rings: LoftRing[], radial: number, colorFn: (u: number, angle: number, x: number, y: number, z: number, out: THREE.Color) => void) {
  const n = rings.length;
  const verts = new Float32Array(n * (radial + 1) * 3);
  const cols = new Float32Array(n * (radial + 1) * 3);
  const indices: number[] = [];
  const c = new THREE.Color();

  for (let i = 0; i < n; i++) {
    const r = rings[i];
    const u = i / Math.max(1, n - 1);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const x = ca * r.rx;
      // Slightly keel-shaped chest underside when on body
      const keel = sa < 0 ? 1.0 + 0.08 * Math.sin(Math.PI * u) * (-sa) : 1.0;
      const y = r.y + sa * r.ry * keel;
      const z = r.z;
      const k = i * (radial + 1) + j;
      verts[k * 3] = x;
      verts[k * 3 + 1] = y;
      verts[k * 3 + 2] = z;
      colorFn(u, a, x, y, z, c);
      cols[k * 3] = c.r;
      cols[k * 3 + 1] = c.g;
      cols[k * 3 + 2] = c.b;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const A = i * (radial + 1) + j;
      const B = (i + 1) * (radial + 1) + j;
      const C = (i + 1) * (radial + 1) + (j + 1);
      const D = i * (radial + 1) + (j + 1);
      indices.push(A, D, B, B, D, C);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Airfoil-cambered crane wing segment extending along +X from x = 0 to x = span.
 * Leading edge at +Z, trailing edge swept backwards to -Z.
 */
function buildWingSegment(
  span: number,
  chordRoot: number,
  chordTip: number,
  thickRoot: number,
  thickTip: number,
  leadSweepTip: number,
  camber: number,
  segsX: number,
  segsC: number,
  scallopAmt: number,
  colorFn: (u: number, v: number, top: boolean, out: THREE.Color) => void
) {
  const verts: number[] = [];
  const cols: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();

  // Build top and bottom skins around a closed airfoil profile loop per spanwise station
  const loopN = segsC * 2;
  for (let i = 0; i <= segsX; i++) {
    const u = i / segsX;
    const x = u * span;
    const zLead = lerp(0, leadSweepTip, Math.pow(u, 1.15));
    const chord = lerp(chordRoot, chordTip, u);
    const thick = lerp(thickRoot, thickTip, u);
    const scallop = scallopAmt * Math.sin(u * Math.PI * 5.0) * Math.sin(u * Math.PI);
    const archY = Math.sin(u * Math.PI) * 0.015;

    for (let j = 0; j <= loopN; j++) {
      const top = j <= segsC;
      // v = 0 at leading edge, 1 at trailing edge
      const v = top ? j / segsC : 1.0 - (j - segsC) / segsC;
      // Classic NACA-inspired rounded leading edge thickness distribution
      const yt = 5.0 * thick * (0.2969 * Math.sqrt(Math.max(0, v)) - 0.126 * v - 0.3516 * v * v + 0.2843 * v * v * v - 0.1036 * v * v * v * v);
      const yc = camber * Math.sin(v * Math.PI) * (1.0 - 0.35 * u);
      const y = archY + yc + (top ? yt : -yt * 0.55);
      const localChord = chord + scallop * v;
      const z = zLead - v * localChord;

      verts.push(x, y, z);
      colorFn(u, v, top, c);
      cols.push(c.r, c.g, c.b);
    }
  }

  const stride = loopN + 1;
  for (let i = 0; i < segsX; i++) {
    for (let j = 0; j < loopN; j++) {
      const A = i * stride + j;
      const B = (i + 1) * stride + j;
      const C = (i + 1) * stride + (j + 1);
      const D = i * stride + (j + 1);
      indices.push(A, B, D, B, C, D);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Individual curved, tapered primary finger-feather blade anchored at root (0,0,0),
 * extending primarily along +X with graceful upward tip curl and gentle camber.
 */
function buildFeatherBlade(length: number, width: number, curl: number, cRoot: THREE.Color, cTip: THREE.Color) {
  const segs = 6;
  const verts: number[] = [];
  const cols: number[] = [];
  const indices: number[] = [];
  const c = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = t * length;
    const y = curl * t * t * length;
    const halfW = width * 0.5 * Math.pow(1.0 - Math.pow(t, 1.45), 0.72) * (0.4 + 0.6 * Math.min(1, t * 4.5 + 0.35));
    const zLead = halfW * 0.75;
    const zTrail = -halfW * 1.25;
    const twist = -0.14 * t; // slight aerodynamic washout

    verts.push(x, y + Math.sin(twist) * zLead, zLead);
    verts.push(x, y + Math.sin(twist) * zTrail, zTrail);

    c.copy(cRoot).lerp(cTip, smoothstep(0.0, 0.72, t));
    cols.push(c.r, c.g, c.b);
    cols.push(c.r * 0.92, c.g * 0.92, c.b * 0.95);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const d = (i + 1) * 2;
    const e = (i + 1) * 2 + 1;
    indices.push(a, d, b, b, d, e);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/*  Factory                                                            */
/* ------------------------------------------------------------------ */

const C_WHITE = new THREE.Color("#f3f1eb");
const C_CREAM = new THREE.Color("#ebe6da");
const C_BELLY = new THREE.Color("#d9dce2");
const C_SLATE = new THREE.Color("#42464f");
const C_CHARCOAL = new THREE.Color("#1d2026");
const C_RED = new THREE.Color("#c02d25");
const C_BEAK = new THREE.Color("#7f8060");
const C_LEG = new THREE.Color("#22252b");

export function createBirds(): BirdsApi {
  const group = new THREE.Group();
  group.name = "birds";

  const sharedUniforms: Record<string, { value: unknown }> = {
    uLightDir: { value: new THREE.Vector3(0.5, 0.6, 0.5).normalize() },
    uLightColor: { value: new THREE.Color("#ffd0b0") },
    uLightInt: { value: 1.5 },
    uSkyTop: { value: new THREE.Color("#4c4179") },
    uSkyHorizon: { value: new THREE.Color("#da8c82") },
    uGroundColor: { value: new THREE.Color("#5a4a55") },
    uFogColor: { value: new THREE.Color("#b8838e") },
    uFogDensity: { value: 0.0012 },
    uNight: { value: 0.0 },
    uFade: { value: 1.0 },
  };

  const bodyMat = createFeatherMaterial(sharedUniforms, { translucency: 0.22, doubleSide: false, fade: true });
  const wingMat = createFeatherMaterial(sharedUniforms, { translucency: 0.55, doubleSide: true, fade: true });
  const darkMat = createFeatherMaterial(sharedUniforms, { translucency: 0.36, doubleSide: true, fade: true });
  const distantMat = createFeatherMaterial(sharedUniforms, { translucency: 0.48, doubleSide: true });

  /* -------- Shared crane geometries (built once, reused per bird) -------- */
  const bodyGeo = buildLoft(
    [
      { z: -0.56, y: 0.02, rx: 0.008, ry: 0.008 },
      { z: -0.45, y: 0.02, rx: 0.065, ry: 0.048 },
      { z: -0.28, y: 0.015, rx: 0.135, ry: 0.105 },
      { z: -0.08, y: 0.005, rx: 0.185, ry: 0.15 },
      { z: 0.14, y: 0.005, rx: 0.18, ry: 0.148 },
      { z: 0.34, y: 0.022, rx: 0.125, ry: 0.105 },
      { z: 0.49, y: 0.042, rx: 0.072, ry: 0.062 },
      // Neck curving gracefully straight ahead in flight posture
      { z: 0.67, y: 0.056, rx: 0.045, ry: 0.046 },
      { z: 0.85, y: 0.068, rx: 0.036, ry: 0.038 },
      { z: 1.0, y: 0.095, rx: 0.042, ry: 0.042 },
      // Sculpted head
      { z: 1.09, y: 0.118, rx: 0.054, ry: 0.052 },
      { z: 1.18, y: 0.115, rx: 0.042, ry: 0.042 },
      { z: 1.24, y: 0.108, rx: 0.024, ry: 0.024 },
      { z: 1.255, y: 0.106, rx: 0.01, ry: 0.01 },
    ],
    14,
    (u, angle, _x, y, _z, out) => {
      const sa = Math.sin(angle);
      // Base white plumage, cool soft belly shade
      out.copy(C_WHITE).lerp(C_BELLY, smoothstep(0.1, -0.85, sa) * 0.55);
      // Classic Red-Crowned Crane black neck band / throat stripe
      if (u > 0.5 && u < 0.84) {
        const neckBand = smoothstep(0.5, 0.58, u) * (1.0 - smoothstep(0.79, 0.84, u));
        // Black wraps along front/throat and sides of the neck, leaving white nape stripe
        const sideWrap = smoothstep(0.72, -0.1, sa);
        out.lerp(C_CHARCOAL, neckBand * sideWrap);
      }
      // Subtle crimson forehead patch on crown top
      if (u > 0.78 && u < 0.94 && sa > 0.52) {
        const spot = smoothstep(0.78, 0.84, u) * (1.0 - smoothstep(0.9, 0.95, u)) * smoothstep(0.52, 0.82, sa);
        out.lerp(C_RED, spot * 0.92);
      }
      // Blackish cheek & eye lores
      if (u > 0.8 && u < 0.92 && sa < 0.25 && sa > -0.65) {
        out.lerp(C_CHARCOAL, 0.78);
      }
      // Trailing tertial rump tip hint
      if (u < 0.18 && y > 0.01) {
        out.lerp(C_CHARCOAL, smoothstep(0.18, 0.02, u) * 0.65);
      }
    }
  );

  // Tapered slender bill
  const beakGeo = new THREE.ConeGeometry(0.02, 0.29, 7);
  beakGeo.rotateX(Math.PI / 2);
  paintGeo(beakGeo, (_x, _y, z, c) => c.copy(C_BEAK).lerp(C_SLATE, smoothstep(0.08, -0.12, z) * 0.45));

  // Arched black tertial tail plume bustle (signature crane silhouette behind torso)
  const bustleGeo = buildFeatherBlade(0.46, 0.22, -0.1, C_CHARCOAL, C_CHARCOAL);
  bustleGeo.rotateY(Math.PI / 2); // +X rotates to -Z (backward over tail)

  // Slender tucked trailing legs
  const legGeo = new THREE.CylinderGeometry(0.0085, 0.012, 0.86, 5);
  legGeo.rotateX(Math.PI / 2);
  paintGeo(legGeo, (_x, _y, _z, c) => c.copy(C_LEG));
  const toeGeo = new THREE.CylinderGeometry(0.005, 0.008, 0.14, 4);
  toeGeo.rotateX(Math.PI / 2);
  paintGeo(toeGeo, (_x, _y, _z, c) => c.copy(C_LEG));

  // Inner wing (shoulder -> wrist): white leading coverts + deep black trailing secondaries!
  const innerWingSpan = 0.72;
  const innerWingGeo = buildWingSegment(
    innerWingSpan,
    0.58,
    0.48,
    0.045,
    0.028,
    0.09,
    0.042,
    8,
    7,
    0.025,
    (u, v, top, out) => {
      // Red-crowned crane has crisp white fore-wing coverts and striking black inner secondaries
      const blackCut = lerp(0.56, 0.48, u);
      const isSecondary = smoothstep(blackCut - 0.08, blackCut + 0.06, v);
      const shade = top ? C_WHITE : C_BELLY;
      out.copy(shade).lerp(C_CREAM, (1.0 - v) * 0.12).lerp(C_CHARCOAL, isSecondary);
    }
  );

  // Outer wing (wrist -> wingtip hand): white leading edge transitioning to charcoal primaries
  const outerWingSpan = 0.74;
  const outerWingGeo = buildWingSegment(
    outerWingSpan,
    0.48,
    0.26,
    0.028,
    0.012,
    -0.14,
    0.026,
    8,
    6,
    0.02,
    (u, v, top, out) => {
      const tipBlack = smoothstep(0.42, 0.85, u);
      const trailBlack = smoothstep(0.44 - u * 0.25, 0.62 - u * 0.25, v);
      const black = Math.max(tipBlack, trailBlack);
      out.copy(top ? C_WHITE : C_BELLY).lerp(C_CHARCOAL, black * 0.96);
    }
  );

  // Individual slotted primary finger feather blades at the wingtips
  const primaryGeos = [
    buildFeatherBlade(0.48, 0.082, 0.18, C_CHARCOAL, C_CHARCOAL),
    buildFeatherBlade(0.54, 0.078, 0.22, C_CHARCOAL, C_CHARCOAL),
    buildFeatherBlade(0.56, 0.076, 0.2, C_CHARCOAL, C_CHARCOAL),
    buildFeatherBlade(0.51, 0.076, 0.15, C_CHARCOAL, C_CHARCOAL),
    buildFeatherBlade(0.43, 0.078, 0.11, C_CHARCOAL, C_CHARCOAL),
    buildFeatherBlade(0.35, 0.082, 0.07, C_SLATE, C_CHARCOAL),
  ];

  // Build one articulated crane side wing (sign = +1 right, -1 left)
  interface WingRig {
    shoulder: THREE.Group;
    wrist: THREE.Group;
    fingers: THREE.Mesh[];
    sign: 1 | -1;
  }
  function makeWing(sign: 1 | -1): WingRig {
    const shoulder = new THREE.Group();
    shoulder.position.set(sign * 0.13, 0.055, 0.09);

    const inner = new THREE.Mesh(innerWingGeo, wingMat);
    if (sign < 0) inner.scale.x = -1;
    shoulder.add(inner);

    const wrist = new THREE.Group();
    wrist.position.set(sign * innerWingSpan * 0.985, 0.015, 0.085);

    const outer = new THREE.Mesh(outerWingGeo, wingMat);
    if (sign < 0) outer.scale.x = -1;
    wrist.add(outer);

    const fingers: THREE.Mesh[] = [];
    // Negative Y rotation swings +X toward +Z (leading finger forward),
    // positive Y rotation swings +X toward -Z (trailing primaries swept back).
    const fanAngles = [-0.22, -0.06, 0.1, 0.28, 0.46, 0.65];
    const zOffsets = [-0.03, -0.065, -0.1, -0.15, -0.2, -0.26];
    for (let f = 0; f < primaryGeos.length; f++) {
      const m = new THREE.Mesh(primaryGeos[f], darkMat);
      m.position.set(sign * outerWingSpan * 0.93, 0.012, zOffsets[f]);
      m.rotation.y = sign * fanAngles[f];
      m.rotation.z = sign * (0.04 + (5 - f) * 0.01);
      if (sign < 0) m.scale.x = -1;
      wrist.add(m);
      fingers.push(m);
    }

    shoulder.add(wrist);
    return { shoulder, wrist, fingers, sign };
  }

  /* ---------------- Crane flock state ---------------- */
  interface CraneAgent {
    root: THREE.Group;
    bodyPivot: THREE.Group;
    wingL: WingRig;
    wingR: WingRig;
    // Formation offsets relative to the flock path leader
    leadLag: number; // parameter offset behind leader
    latOffset: number; // lateral spread (world units)
    altOffset: number;
    scale: number;
    // Flap/glide state machine (independent per crane so flock feels alive!)
    phase: number;
    freq: number;
    glideTimer: number;
    flapping: boolean;
    blend: number; // 0 = pure glide, 1 = full flap
    flapCount: number;
    flapTarget: number;
    seed: number;
    // Stateful steering (P1): integrated position/velocity chasing a moving
    // formation slot on the leader's circuit, with separation + alignment.
    px: number;
    py: number;
    pz: number;
    vx: number;
    vy: number;
    vz: number;
    head: number;
    bankCur: number;
    pitchCur: number;
  }

  // The sculpted crane is ~4.1 m in wingspan (1.7× a real red-crowned crane);
  // 0.56 brings the lead bird to ~2.3 m span (~1.0 m body) — true-to-life scale.
  const CRANE_SCALE = 0.56;
  const craneSpecs = [
    // Lead crane + spacious V-echelon formation so every bird reads with a clean silhouette
    { leadLag: 0.0, latOffset: 0.0, altOffset: 0.45, scale: 1.04, freq: 1.12, phase: 0.0, seed: 1.1 },
    { leadLag: -0.24, latOffset: 2.8, altOffset: 1.45, scale: 0.96, freq: 1.18, phase: 2.1, seed: 2.3 },
    { leadLag: -0.36, latOffset: -2.2, altOffset: -0.85, scale: 0.92, freq: 1.22, phase: 3.8, seed: 3.7 },
    { leadLag: -0.62, latOffset: 4.6, altOffset: 0.15, scale: 0.86, freq: 1.26, phase: 5.1, seed: 5.2 },
  ];

  // Smooth broad soaring curve over both islands (not behind them).
  function leaderPosAt(s: number, rain: number, out: THREE.Vector3) {
    const altScale = lerp(1.0, 0.78, rain);
    const x = 16.4 + Math.sin(s) * 12.2 + Math.sin(s * 0.5 + 0.8) * 2.2;
    const z = -2.4 + Math.cos(s) * 7.4 + Math.sin(s * 2.0) * 1.2;
    const y = (11.0 + Math.sin(s * 1.0 + 0.4) * 1.15 + Math.cos(s * 2.0) * 0.45) * altScale;
    return out.set(x, y, z);
  }

  const _p0 = new THREE.Vector3();
  const _p1 = new THREE.Vector3();
  const _p2 = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _lat = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _lvA = new THREE.Vector3();
  const _lvB = new THREE.Vector3();
  const _leaderVel = new THREE.Vector3();
  // Shared perception index for crane separation/alignment (rebuilt per step).
  const craneHash = new SpatialHash(4);
  const _craneFlock: number[] = [];

  const cranes: CraneAgent[] = craneSpecs.map((spec, i) => {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const beak = new THREE.Mesh(beakGeo, bodyMat);
    beak.position.set(0, 0.104, 1.375);

    const bustleL = new THREE.Mesh(bustleGeo, darkMat);
    bustleL.position.set(-0.04, 0.05, -0.4);
    bustleL.rotation.set(0.08, 0.16, 0.2);
    const bustleR = new THREE.Mesh(bustleGeo, darkMat);
    bustleR.position.set(0.04, 0.05, -0.4);
    bustleR.rotation.set(0.08, -0.16, -0.2);
    const bustleM = new THREE.Mesh(bustleGeo, darkMat);
    bustleM.position.set(0, 0.065, -0.42);
    bustleM.scale.set(1.1, 1, 1.12);

    bodyPivot.add(body, beak, bustleL, bustleR, bustleM);

    // Sleek tucked trailing legs
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, darkMat);
      leg.position.set(s * 0.048, -0.025, -0.78);
      leg.rotation.x = -0.04;
      leg.rotation.y = s * 0.025;
      const toe = new THREE.Mesh(toeGeo, darkMat);
      toe.position.set(s * 0.058, -0.036, -1.23);
      toe.rotation.x = -0.06;
      bodyPivot.add(leg, toe);
    }

    const wingL = makeWing(-1);
    const wingR = makeWing(1);
    bodyPivot.add(wingL.shoulder, wingR.shoulder);

    root.add(bodyPivot);
    root.scale.setScalar(spec.scale * CRANE_SCALE);
    group.add(root);

    // Seed initial steering state on its formation slot (leader path + lateral
    // offset) with the leader's velocity, so frame one is already airborne.
    const initS = 3.9 + spec.leadLag;
    leaderPosAt(initS, 0, _p0);
    leaderPosAt(initS + 0.06, 0, _p1);
    leaderPosAt(initS - 0.06, 0, _p2);
    _fwd.subVectors(_p1, _p2).normalize();
    _lat.crossVectors(_fwd, _up).normalize();
    const slotX = _p0.x + _lat.x * spec.latOffset;
    const slotY = _p0.y + spec.altOffset;
    const slotZ = _p0.z + _lat.z * spec.latOffset;
    root.position.set(slotX, slotY, slotZ);
    return {
      root,
      bodyPivot,
      wingL,
      wingR,
      ...spec,
      glideTimer: 1.5 + i * 1.4,
      flapping: i % 2 === 0,
      blend: i % 2 === 0 ? 1.0 : 0.0,
      flapCount: 0,
      flapTarget: 3 + (i % 3),
      px: slotX,
      py: slotY,
      pz: slotZ,
      vx: _fwd.x * 1.05,
      vy: _fwd.y * 1.05,
      vz: _fwd.z * 1.05,
      head: Math.atan2(_fwd.x, _fwd.z),
      bankCur: 0,
      pitchCur: 0,
    };
  });

  /* ---------------- Distant horizon swallows / egrets ---------------- */
  const distWingGeo = buildFeatherBlade(0.45, 0.14, 0.08, C_SLATE, C_CHARCOAL);
  interface DistantBird {
    root: THREE.Group;
    wingL: THREE.Mesh;
    wingR: THREE.Mesh;
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    rz: number;
    s0: number;
    speed: number;
    flapFreq: number;
    ph: number;
    scale: number;
  }
  // Kept inside the visible lake bounds so they never pop at the edge of the view.
  const distantSpecs = [
    { cx: -10, cy: 12.8, cz: -26, rx: 11, rz: 5.5, s0: 0.4, speed: 0.14, flapFreq: 2.3, scale: 0.72 },
    { cx: -8.5, cy: 13.4, cz: -30, rx: 10.5, rz: 5, s0: 0.55, speed: 0.14, flapFreq: 2.6, scale: 0.65 },
    { cx: -12, cy: 12.4, cz: -34, rx: 11.5, rz: 5.5, s0: 0.28, speed: 0.135, flapFreq: 2.1, scale: 0.62 },
    { cx: 18, cy: 14.0, cz: -30, rx: 10, rz: 5, s0: 2.6, speed: 0.11, flapFreq: 1.9, scale: 0.58 },
    { cx: 20.5, cy: 13.6, cz: -35, rx: 10.5, rz: 5, s0: 2.8, speed: 0.11, flapFreq: 2.0, scale: 0.52 },
  ];
  const distantBirds: DistantBird[] = distantSpecs.map((d, i) => {
    const root = new THREE.Group();
    const wL = new THREE.Mesh(distWingGeo, distantMat);
    wL.scale.x = -1;
    const wR = new THREE.Mesh(distWingGeo, distantMat);
    root.add(wL, wR);
    root.scale.setScalar(d.scale);
    group.add(root);
    return { root, wingL: wL, wingR: wR, ph: i * 1.4, ...d };
  });

  // Start flock parameter right near the iconic upper-right showcase frame
  let flockS = 3.9;
  const leaderPos = new THREE.Vector3(16.4, 11, -2.4);

  /* ---------------- Asymmetric crane flap helper ---------------- */
  // Returns { shoulderRoll, wristFold, primaryFlex, bodyLift, sweep }
  function craneKinematics(phase: number, blend: number, time: number, seed: number) {
    // Asymmetric stroke: ~58% slow powerful downstroke, ~42% slightly quicker tucked upstroke
    const u = ((phase % TAU) + TAU) % TAU;
    const t = u / TAU;
    let stroke: number; // +1 top of stroke, -1 bottom of stroke
    let upstroke: number; // 0 during downstroke, 1 during upstroke
    if (t < 0.58) {
      const k = t / 0.58;
      stroke = Math.cos(k * Math.PI);
      upstroke = 0.0;
    } else {
      const k = (t - 0.58) / 0.42;
      stroke = -Math.cos(k * Math.PI);
      upstroke = Math.sin(k * Math.PI);
    }

    // Delayed outer wing wave (~0.85 rad behind shoulder)
    const outerU = (((phase - 0.85) % TAU) + TAU) % TAU;
    const outerStroke = Math.cos(outerU);

    // Subtle soaring dihedral when gliding (wings gently arched upward in a calm V)
    const thermalBob = Math.sin(time * 0.9 + seed) * 0.035;
    const glideShoulder = 0.14 + thermalBob;
    const glideWrist = -0.1 + Math.cos(time * 0.7 + seed * 1.3) * 0.025;

    // Active flapping stroke angles (regal wide crane arc)
    const flapShoulder = stroke * 0.52 + 0.06;
    const flapWrist = outerStroke * 0.44 - upstroke * 0.34 - 0.04;

    const shoulderRoll = lerp(glideShoulder, flapShoulder, blend);
    const wristFold = lerp(glideWrist, flapWrist, blend);
    const primaryFlex = lerp(0.14, 0.06 + Math.max(0, -Math.sin(outerU)) * 0.24, blend);
    // Body lifts slightly on downstroke thrust
    const bodyLift = lerp(0.0, -stroke * 0.085, blend);
    // Gentle forward/aft wing sweep
    const sweep = lerp(-0.04, Math.sin(u) * 0.09, blend);

    return { shoulderRoll, wristFold, primaryFlex, bodyLift, sweep };
  }

  // Player "call" state: for ~6 s the flock's soaring circuit biases toward
  // the caller's point and dips lower, then eases back onto its loop.
  let callT = 10;
  let callPX = 16.4;
  let callPZ = 2;
  function callToward(x: number, z: number) {
    callT = 0;
    callPX = x;
    callPZ = z;
  }

  function update(env: BirdsEnv) {
    const { time, dt, wind, rain, night } = env;
    callT += dt;
    const callEnv = callT < 6 ? smoothstep(0, 0.8, callT) * (1 - smoothstep(3.8, 6, callT)) : 0;

    // Update shared feather shader lighting uniforms
    (sharedUniforms.uLightDir.value as THREE.Vector3).copy(env.lightDir);
    (sharedUniforms.uLightColor.value as THREE.Color).copy(env.lightColor);
    sharedUniforms.uLightInt.value = env.lightIntensity;
    (sharedUniforms.uSkyTop.value as THREE.Color).copy(env.skyTop);
    (sharedUniforms.uSkyHorizon.value as THREE.Color).copy(env.skyHorizon);
    (sharedUniforms.uGroundColor.value as THREE.Color).copy(env.hemiGround);
    (sharedUniforms.uFogColor.value as THREE.Color).copy(env.fogColor);
    sharedUniforms.uFogDensity.value = env.fogDensity;
    sharedUniforms.uNight.value = night;

    // Cranes fade out softly as deep night falls (instead of a hard cut).
    const roostFade = 1.0 - smoothstep(0.55, 0.92, night);
    sharedUniforms.uFade.value = roostFade;
    // At dusk the flock climbs and flies off toward the far ridge while it fades.
    const roostFly = smoothstep(0.42, 0.82, night);
    const roostDX = roostFly * 26;
    const roostDY = roostFly * 16;
    const roostDZ = roostFly * 20;
    if (roostFade <= 0.01) {
      for (const d of distantBirds) d.root.visible = false;
      return;
    }
    // Winter: fewer distant birds (the far pair has migrated/wintered away).
    const winter = env.seasonW ? env.seasonW[3] : 0;
    for (let di = 0; di < distantBirds.length; di++) {
      distantBirds[di].root.visible = di < 3 || winter < 0.65;
    }

    // Flock advances smoothly along soaring curve; slightly brisker in wind/rain
    // (and when called toward the player); in winter they fly lower and a bit faster.
    const speed = 0.072 * (1.0 + (wind - 1.0) * 0.22 + rain * 0.35 + callEnv * 0.4 + winter * 0.12);
    flockS += dt * speed;

    // Offset of the soaring circuit toward the caller's side of the garden.
    let callOX = 0;
    let callOY = 0;
    let callOZ = 0;
    if (callEnv > 0.001) {
      const cdx = callPX - 16.4;
      const cdz = callPZ + 2.4;
      const cdl = Math.hypot(cdx, cdz) || 1;
      const bias = Math.min(cdl, 10) * 0.5;
      callOX = (cdx / cdl) * bias * callEnv;
      callOZ = (cdz / cdl) * bias * callEnv;
      callOY = -1.7 * callEnv;
    }

    // Leader velocity along the circuit (chase feed-forward for the flock).
    const altRain = clamp(rain + winter * 0.45, 0, 1);
    leaderPosAt(flockS + 0.06, altRain, _lvA);
    leaderPosAt(flockS - 0.06, altRain, _lvB);
    _leaderVel.subVectors(_lvA, _lvB).multiplyScalar(speed / 0.12);
    const leaderSpeed = _leaderVel.length();

    craneHash.clear();
    for (let i = 0; i < cranes.length; i++) craneHash.insert(i, cranes[i].px, cranes[i].py, cranes[i].pz);

    for (const c of cranes) {
      // --- Flap / glide state machine ---
      if (rain > 0.35) {
        // In noticeable rain, cranes beat wings more steadily to hold altitude
        c.flapping = true;
      } else if (c.flapping) {
        const prevTurn = Math.floor(c.phase / TAU);
        c.phase += dt * TAU * c.freq * (1.0 + rain * 0.18);
        const curTurn = Math.floor(c.phase / TAU);
        if (curTurn > prevTurn) {
          c.flapCount++;
          if (c.flapCount >= c.flapTarget) {
            c.flapping = false;
            c.flapCount = 0;
            c.glideTimer = 3.6 + (Math.sin(time * 0.37 + c.seed * 3.1) * 0.5 + 0.5) * 4.4;
          }
        }
      } else {
        c.glideTimer -= dt;
        // Slowly drift phase gently during glide so next downstroke starts cleanly
        if (c.glideTimer <= 0) {
          c.flapping = true;
          c.flapTarget = 3 + Math.floor((Math.sin(time * 1.1 + c.seed) * 0.5 + 0.5) * 3.5);
        }
      }
      if (rain > 0.35) c.phase += dt * TAU * c.freq * 1.12;

      const targetBlend = c.flapping ? 1.0 : 0.0;
      c.blend += (targetBlend - c.blend) * (1.0 - Math.exp(-dt * (c.flapping ? 4.2 : 2.1)));

      // --- Steering: chase a moving formation slot on the leader's circuit ---
      const s = flockS + c.leadLag;
      leaderPosAt(s, altRain, _p0);
      leaderPosAt(s + 0.06, altRain, _p1);
      leaderPosAt(s - 0.06, altRain, _p2);
      _fwd.subVectors(_p1, _p2).normalize();
      _lat.crossVectors(_fwd, _up).normalize();

      const weaveLat = Math.sin(time * 0.28 + c.seed * 1.7) * 0.48;
      const weaveAlt = Math.sin(time * 0.36 + c.seed * 2.1) * 0.24;
      const tx = _p0.x + _lat.x * (c.latOffset + weaveLat) + roostDX + callOX;
      const ty = _p0.y + c.altOffset + weaveAlt + roostDY + callOY;
      const tz = _p0.z + _lat.z * (c.latOffset + weaveLat) + roostDZ + callOZ;

      const dtC = Math.min(dt, 0.05);
      let ax = 0;
      let ay = 0;
      let az = 0;
      // Seek the slot: velocity matching toward it + leader-velocity feed-forward.
      {
        const dx = tx - c.px;
        const dy = ty - c.py;
        const dz = tz - c.pz;
        const d = Math.hypot(dx, dy, dz);
        if (d > 0.05) {
          const sp = Math.min(d * 1.1, leaderSpeed * 1.5 + 0.5);
          const gx = (dx / d) * sp + _leaderVel.x * 0.55;
          const gy = (dy / d) * sp + _leaderVel.y * 0.55;
          const gz = (dz / d) * sp + _leaderVel.z * 0.55;
          ax += (gx - c.vx) * 1.35;
          ay += (gy - c.vy) * 1.35;
          az += (gz - c.vz) * 1.35;
        }
      }
      // Separation + alignment with the other cranes (spatial-hash perception).
      {
        let avgVx = 0;
        let avgVy = 0;
        let avgVz = 0;
        let avgN = 0;
        craneHash.queryRadius(c.px, c.py, c.pz, 14, _craneFlock);
        for (const oi of _craneFlock) {
          const o = cranes[oi];
          if (!o || o === c) continue;
          const dx = c.px - o.px;
          const dy = c.py - o.py;
          const dz = c.pz - o.pz;
          const d = Math.hypot(dx, dy, dz);
          if (d < 3.0 && d > 0.03) {
            const k = (1 - d / 3.0) * 2.2;
            ax += (dx / d) * k;
            ay += (dy / d) * k;
            az += (dz / d) * k;
          }
          avgVx += o.vx;
          avgVy += o.vy;
          avgVz += o.vz;
          avgN++;
        }
        if (avgN > 0) {
          ax += (avgVx / avgN - c.vx) * 0.35;
          ay += (avgVy / avgN - c.vy) * 0.35;
          az += (avgVz / avgN - c.vz) * 0.35;
        }
      }
      // Integrate: accel → velocity (light air drag) → position; clamp speed band.
      c.vx += ax * dtC;
      c.vy += ay * dtC;
      c.vz += az * dtC;
      const dragB = Math.exp(-0.35 * dtC);
      c.vx *= dragB;
      c.vy *= dragB;
      c.vz *= dragB;
      let spdB = Math.hypot(c.vx, c.vy, c.vz);
      const maxSpdB = leaderSpeed * 1.9 + 1.0;
      if (spdB > maxSpdB && spdB > 1e-4) {
        c.vx *= maxSpdB / spdB;
        c.vy *= maxSpdB / spdB;
        c.vz *= maxSpdB / spdB;
        spdB = maxSpdB;
      }
      const minSpdB = leaderSpeed * 0.45;
      if (spdB < minSpdB) {
        if (spdB > 1e-4) {
          c.vx *= minSpdB / spdB;
          c.vy *= minSpdB / spdB;
          c.vz *= minSpdB / spdB;
        } else {
          c.vx = _fwd.x * minSpdB;
          c.vy = _fwd.y * minSpdB;
          c.vz = _fwd.z * minSpdB;
        }
        spdB = minSpdB;
      }
      c.px += c.vx * dtC;
      c.py += c.vy * dtC;
      c.pz += c.vz * dtC;

      // Heading follows velocity (falls back to the circuit tangent when slow).
      {
        const targ = spdB > 0.2 ? Math.atan2(c.vx, c.vz) : Math.atan2(_fwd.x, _fwd.z);
        let dh = targ - c.head;
        while (dh > Math.PI) dh -= TAU;
        while (dh < -Math.PI) dh += TAU;
        c.head += dh * (1.0 - Math.exp(-dtC * 3.2));
      }
      const heading = c.head;
      const targetPitch = -clamp(Math.atan2(c.vy, Math.max(1e-4, Math.hypot(c.vx, c.vz))), -0.26, 0.26) * 0.65;

      // Curvature estimate for natural inward banking during turns
      const h1 = Math.atan2(_p1.x - _p0.x, _p1.z - _p0.z);
      const h2 = Math.atan2(_p0.x - _p2.x, _p0.z - _p2.z);
      let dHeading = h1 - h2;
      while (dHeading > Math.PI) dHeading -= TAU;
      while (dHeading < -Math.PI) dHeading += TAU;
      const targetBank = clamp(-dHeading * 4.4, -0.42, 0.42) + Math.sin(time * 0.44 + c.seed) * 0.045;

      c.bankCur += (targetBank - c.bankCur) * (1.0 - Math.exp(-dt * 3.2));
      c.pitchCur += (targetPitch - c.pitchCur) * (1.0 - Math.exp(-dt * 3.0));

      const k = craneKinematics(c.phase, c.blend, time, c.seed);

      c.root.position.set(c.px, c.py + k.bodyLift, c.pz);
      c.root.rotation.set(c.pitchCur, heading, c.bankCur);

      // Subtle body pitch counter-bob during vigorous flapping
      c.bodyPivot.rotation.x = lerp(0.0, Math.sin(c.phase) * 0.055, c.blend);

      // Apply articulated wing rotations (left wing mirrors right wing signs)
      for (const w of [c.wingL, c.wingR]) {
        const sgn = w.sign;
        w.shoulder.rotation.z = sgn * k.shoulderRoll;
        w.shoulder.rotation.y = sgn * k.sweep;
        w.shoulder.rotation.x = lerp(0.02, Math.sin(c.phase) * 0.08, c.blend);
        w.wrist.rotation.z = sgn * k.wristFold;
        w.wrist.rotation.y = sgn * (-0.06 + (c.blend > 0.1 ? -0.05 : 0));

        for (let f = 0; f < w.fingers.length; f++) {
          // Outer primary tips curl upward subtly more under lift load
          const tipWeight = 0.65 + (5 - f) * 0.14;
          w.fingers[f].rotation.z = sgn * (k.primaryFlex * tipWeight);
        }
      }
    }
    // Track the lead crane's world position for spatial audio calls.
    leaderPos.copy(cranes[0].root.position);

    // Distant horizon birds: graceful tiny gliding arcs
    for (const d of distantBirds) {
      const th = d.s0 + d.speed * time;
      const x = d.cx + Math.cos(th) * d.rx;
      const z = d.cz + Math.sin(th) * d.rz;
      const y = d.cy + Math.sin(time * 0.35 + d.ph) * 0.85;
      const dx = -Math.sin(th) * d.rx;
      const dz = Math.cos(th) * d.rz;
      d.root.position.set(x + roostDX * 0.45, y + roostDY * 0.45, z + roostDZ * 0.45);
      d.root.rotation.set(0.0, Math.atan2(dx, dz), Math.sin(time * 0.4 + d.ph) * 0.14);

      const glide = smoothstep(0.25, 0.72, Math.sin(time * 0.34 + d.ph));
      const beat = Math.sin(time * TAU * d.flapFreq + d.ph) * 0.56 * (1.0 - glide * 0.86) + 0.14;
      d.wingL.rotation.z = -beat;
      d.wingR.rotation.z = beat;
    }
  }

  function dispose() {
    bodyGeo.dispose();
    beakGeo.dispose();
    bustleGeo.dispose();
    legGeo.dispose();
    toeGeo.dispose();
    innerWingGeo.dispose();
    outerWingGeo.dispose();
    primaryGeos.forEach((g) => g.dispose());
    distWingGeo.dispose();
    bodyMat.dispose();
    wingMat.dispose();
    darkMat.dispose();
    distantMat.dispose();
  }

  /* Sim snapshot/restore (P1): integrated crane agents + flock/call state.
     Distant horizon birds are pure functions of time, so restoring the
     clock restores them implicitly. */
  const snapshot = (): BirdsSnapshot => ({
    flockS,
    callT,
    callPX,
    callPZ,
    cranes: cranes.map((c) => ({
      px: c.px, py: c.py, pz: c.pz, vx: c.vx, vy: c.vy, vz: c.vz, head: c.head,
      phase: c.phase, blend: c.blend, flapping: c.flapping,
      glideTimer: c.glideTimer, flapCount: c.flapCount, flapTarget: c.flapTarget,
      bankCur: c.bankCur, pitchCur: c.pitchCur,
    })),
  });

  const restoreSnapshot = (s: BirdsSnapshot): void => {
    if (!s) return;
    flockS = s.flockS;
    callT = s.callT;
    callPX = s.callPX;
    callPZ = s.callPZ;
    s.cranes.forEach((st, i) => {
      const c = cranes[i];
      if (!c) return;
      c.px = st.px; c.py = st.py; c.pz = st.pz;
      c.vx = st.vx; c.vy = st.vy; c.vz = st.vz; c.head = st.head;
      c.phase = st.phase; c.blend = st.blend; c.flapping = st.flapping;
      c.glideTimer = st.glideTimer; c.flapCount = st.flapCount; c.flapTarget = st.flapTarget;
      c.bankCur = st.bankCur; c.pitchCur = st.pitchCur;
      c.root.position.set(c.px, c.py, c.pz);
      c.root.rotation.set(c.pitchCur, c.head, c.bankCur);
    });
  };

  return { group, leaderPos, callToward, snapshot, restoreSnapshot, update, dispose };
}
