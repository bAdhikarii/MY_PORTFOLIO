import { createFastVoronoi2DCausticsNode } from '@engine/three/volumetric-water';
import { abs, type positionWorld, pow, texture, uniform, vec2, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { WATER_Y } from '../geometry/slab-math';
import type { ActiveMoodPalette, SharedRiverUniforms, SnowyRiverParams } from '../types';

export function createSharedRiverUniforms(
  activePalette: ActiveMoodPalette,
  params: SnowyRiverParams,
) {
  const ripple0 = uniform(new THREE.Vector4(4.2, 3.65, -20, 0));
  const ripple1 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const ripple2 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const ripple3 = uniform(new THREE.Vector4(0, 0, -20, 0));

  const bubbleRipple0 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const bubbleRipple1 = uniform(new THREE.Vector4(0, 0, -20, 0));
  const bubbleRipple2 = uniform(new THREE.Vector4(0, 0, -20, 0));

  return {
    uTime: uniform(0),
    uDt: uniform(0.016),
    uSnowTint: uniform(activePalette.snowTint.clone()),
    uSnowCoverage: uniform(params.snowCoverage),
    uMistDensity: uniform(params.mistDensity),
    uSnowSpeed: uniform(params.snowSpeed),
    uLanternColor: uniform(activePalette.lanternColor.clone()),
    uLanternPos: uniform(new THREE.Vector3(0.7, 0.78, 0.85)),
    uPierLanternPos: uniform(new THREE.Vector3(-1.05, 1.32, 0.52)),
    uCottageLightPos: uniform(new THREE.Vector3(-3.35, 1.05, -1.22)),
    uLanternStrength: uniform(params.lanternGlow * activePalette.lanternBoost),
    uWaterShallow: uniform(activePalette.waterShallow.clone()),
    uWaterDeep: uniform(activePalette.waterDeep.clone()),
    uWaterTint: uniform(activePalette.waterTint.clone()),
    uReflectionGain: uniform(activePalette.reflectionGain),
    uWindVec: uniform(new THREE.Vector3(params.windBias.x * 1.35, -0.58, params.windBias.y * 1.35)),
    uFloatPos: uniform(new THREE.Vector2(4.2, 3.65)),
    uBoatCenter: uniform(new THREE.Vector2(2.05, 1.85)),
    uWaterLevel: uniform(WATER_Y),
    uWaterFill: uniform(1.0),
    uWetHighWater: uniform(WATER_Y + 0.24),
    uWaterSurge: uniform(0.0),
    uBobberActive: uniform(1.0),
    uBoatInWater: uniform(1.0),
    rippleUniforms: [ripple0, ripple1, ripple2, ripple3] as const,
    bubbleRippleUniforms: [bubbleRipple0, bubbleRipple1, bubbleRipple2] as const,
  };
}

/** World-space triplanar projection for seamless rock and cutaway soil shading. */
export function sampleTriplanar(
  tex: THREE.Texture,
  wp: typeof positionWorld,
  nw: THREE.Node<'vec3'>,
  scale: number,
) {
  const blend = pow(abs(nw), vec3(4.0, 4.0, 4.0));
  const w = blend.div(blend.x.add(blend.y).add(blend.z).add(0.0001));
  const tx = texture(tex, vec2(wp.z, wp.y).mul(scale)).rgb;
  const ty = texture(tex, vec2(wp.x, wp.z).mul(scale)).rgb;
  const tz = texture(tex, vec2(wp.x, wp.y).mul(scale)).rgb;
  return tx.mul(w.x).add(ty.mul(w.y)).add(tz.mul(w.z));
}

export function createFastCausticFiligree(
  uTime: SharedRiverUniforms['uTime'],
  wp: THREE.Node<'vec3'>,
  nw: THREE.Node<'vec3'>,
  waterLevelNode: THREE.Node<'float'>,
  scale = 2.05,
  maxDepth = 2.35,
  verticalFloor = 0.06,
) {
  return createFastVoronoi2DCausticsNode(uTime, wp, waterLevelNode, {
    scale,
    speed: 0.68,
    surfaceFade: 0.05,
    maxDepth,
    sharpness: 5.4,
    lightDir: [-0.38, 0.88, 0.28],
    normalNode: nw,
    verticalFloor,
  });
}
