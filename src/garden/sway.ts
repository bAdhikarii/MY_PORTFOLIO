import * as THREE from "three";

/**
 * Shared grass wind-sway shader injection (P0 de-duplication).
 *
 * Island-1 (`flora.ts`) and estate (`estate.ts`) grass previously carried two
 * near-identical `onBeforeCompile` injectors differing only in a few tuning
 * constants. This installs the same program from one parameterized builder:
 * gust front travelling along the wind, per-blade phase from instance origin,
 * pointer-brush fold, and night droop. Per-site constants pass through
 * `GrassSwayOptions` so each island keeps its exact previous motion; the
 * estate grass additionally gains the night droop (Element #11 parity).
 */
export interface GrassSwayUniforms {
  uTime: { value: number };
  uWind: { value: number };
  uWindX: { value: number };
  uWindZ: { value: number };
  uBrushPos: { value: THREE.Vector3 };
  uBrushStr: { value: number };
  uDaylight: { value: number };
}

export interface GrassSwayOptions {
  /** Second gust harmonic frequency (rad/s-ish phase rate). */
  freq2: number;
  /** Phase multiplier for the second gust harmonic. */
  phaseMul: number;
  /** Vertical phase frequency along the blade. */
  posYFreq: number;
  /** Include the small second term in the gw2 harmonic (Island-1 only). */
  gw2Second: boolean;
  /** Sway amplitude coefficient. */
  coeff: number;
  /** Unique shader program cache key for this variant. */
  cacheKey: string;
}

export function createGrassSwayUniforms(): GrassSwayUniforms {
  return {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uWindX: { value: 1 },
    uWindZ: { value: 0 },
    uBrushPos: { value: new THREE.Vector3() },
    uBrushStr: { value: 0 },
    uDaylight: { value: 1 },
  };
}

export function installGrassSway(mat: THREE.Material, u: GrassSwayUniforms, o: GrassSwayOptions): void {
  const gw2Extra = o.gw2Second ? " + sin(uTime * 2.4 + gph * 2.1) * 0.2" : "";
  mat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uTime = u.uTime;
    shader.uniforms.uWind = u.uWind;
    shader.uniforms.uWindX = u.uWindX;
    shader.uniforms.uWindZ = u.uWindZ;
    shader.uniforms.uBrushPos = u.uBrushPos;
    shader.uniforms.uBrushStr = u.uBrushStr;
    shader.uniforms.uDaylight = u.uDaylight;
    shader.vertexShader =
      "uniform float uTime;\nuniform float uWind;\nuniform float uWindX;\nuniform float uWindZ;\nuniform vec3 uBrushPos;\nuniform float uBrushStr;\nuniform float uDaylight;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 gOrigin = instanceMatrix[3].xyz;
          float gph = dot(gOrigin.xz, vec2(0.29, 0.17)) - dot(gOrigin.xz, vec2(uWindX, uWindZ)) * 0.16;
          float gw = sin(uTime * 1.7 + gph) * 0.6 + sin(uTime * ${o.freq2} + gph * ${o.phaseMul} + position.y * ${o.posYFreq}) * 0.32;
          float gw2 = sin(uTime * 1.35 + gph * 0.7) * 0.5${gw2Extra};
          float wgt = position.y * position.y;
          transformed.x += (gw * uWindX + gw2 * uWindZ * 0.7) * uWind * ${o.coeff} * wgt;
          transformed.z += (gw * uWindZ - gw2 * uWindX * 0.7) * uWind * ${o.coeff} * wgt;
          // Pointer brush: blades near the cursor fold away from it.
          vec3 bOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec2 bDir = bOrigin.xz - uBrushPos.xz;
          float bDist = length(bDir);
          float bFall = exp(-bDist * bDist * 1.4) * uBrushStr;
          vec2 bMove = (bDist > 0.001 ? bDir / bDist : vec2(1.0, 0.0)) * bFall * 0.35 * wgt;
          transformed.x += bMove.x;
          transformed.z += bMove.y;
          // Night droop: blades slump slightly as light fades.
          float nightOpenG = smoothstep(0.02, 0.4, uDaylight);
          transformed.y *= mix(0.8, 1.0, nightOpenG);
        #endif
        `
      );
  };
  mat.customProgramCacheKey = () => o.cacheKey;
}
