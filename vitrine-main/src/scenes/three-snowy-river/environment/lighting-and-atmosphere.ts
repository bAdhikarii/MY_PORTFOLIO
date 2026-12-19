import type { DisposableBag } from '@engine/core/disposable';
import { createAtmosphericBackdrop, createProceduralSkyPMREM } from '@engine/three/atmosphere';
import * as THREE from 'three/webgpu';
import { MOOD_ORDER } from '../config/constants';
import { cloneMoodPalette, lerpMoodPalette, MOOD_PALETTES } from '../config/moods';
import type { ActiveMoodPalette, RiverMoodId, SharedRiverUniforms } from '../types';

export interface LightingAtmosphereSystem {
  activePalette: ActiveMoodPalette;
  getTargetMood: () => RiverMoodId;
  setMood: (mood: RiverMoodId) => void;
  cycleMood: () => RiverMoodId;
  update: (
    dt: number,
    uniforms: SharedRiverUniforms,
    setAquariumColors: (shallow: THREE.Color, deep: THREE.Color) => void,
  ) => void;
}

export function createLightingAndAtmosphere(
  scene: THREE.Scene,
  renderer: THREE.WebGPURenderer,
  disposables: DisposableBag,
  initialMood: RiverMoodId,
): LightingAtmosphereSystem {
  let targetMood: RiverMoodId = initialMood;
  const activePalette = cloneMoodPalette(targetMood);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = activePalette.exposure;

  const skyEnvTex = createProceduralSkyPMREM(renderer, disposables, {
    preset: 'moonlit',
    keyDirection: [-0.52, 0.76, 0.4],
    warmBounceColor: '#ffa147',
    warmBounceDirection: [0.55, 0.14, 0.52],
    warmBounceIntensity: 3.6,
    rimColor: '#6b9ee8',
    rimDirection: [0.62, 0.44, -0.66],
    rimIntensity: 3.2,
  });
  scene.environment = skyEnvTex;
  scene.environmentIntensity = activePalette.envIntensity;
  disposables.add(() => {
    scene.environment = null;
  });

  const backdrop = createAtmosphericBackdrop(activePalette.bgInner, activePalette.bgOuter, {
    center: [0.5, 0.46],
    radius: 0.96,
    exponent: 1.18,
  });
  scene.background = null;
  scene.backgroundNode = backdrop.node;
  scene.fog = null;

  const hemiLight = new THREE.HemisphereLight(
    activePalette.fillColor,
    activePalette.fillGround,
    activePalette.fillIntensity,
  );
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(activePalette.keyColor, activePalette.keyIntensity);
  keyLight.position.set(-7.5, 12.6, 7.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1536, 1536);
  keyLight.shadow.camera.near = 2.0;
  keyLight.shadow.camera.far = 34.0;
  keyLight.shadow.camera.left = -8.6;
  keyLight.shadow.camera.right = 8.6;
  keyLight.shadow.camera.top = 8.6;
  keyLight.shadow.camera.bottom = -8.6;
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.016;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(activePalette.rimColor, activePalette.rimIntensity);
  rimLight.position.set(8.5, 7.2, -9.5);
  scene.add(rimLight);

  // Low-angle cutaway fill lights so O/A/B/C soil horizons, cobbles & roots stay legible at all orbits.
  const geoFrontFill = new THREE.DirectionalLight('#b2c8dc', 1.48);
  geoFrontFill.position.set(11.5, -2.4, 10.5);
  scene.add(geoFrontFill);

  const geoSideFill = new THREE.DirectionalLight('#9ab2c8', 1.02);
  geoSideFill.position.set(-10.5, -2.2, 8.5);
  scene.add(geoSideFill);

  const setMood = (mood: RiverMoodId) => {
    if (!(mood in MOOD_PALETTES)) return;
    targetMood = mood;
  };

  const cycleMood = (): RiverMoodId => {
    const idx = MOOD_ORDER.indexOf(targetMood);
    const next = MOOD_ORDER[(idx + 1) % MOOD_ORDER.length] ?? 'moonlit-night';
    setMood(next);
    return next;
  };

  const update = (
    dt: number,
    uniforms: SharedRiverUniforms,
    setAquariumColors: (shallow: THREE.Color, deep: THREE.Color) => void,
  ) => {
    const moodTarget = MOOD_PALETTES[targetMood];
    const colorLerp = 1 - Math.exp(-Math.max(Math.min(dt, 0.05), 0.016) * 3.4);
    lerpMoodPalette(activePalette, moodTarget, colorLerp);

    uniforms.uSnowTint.value.copy(activePalette.snowTint);
    uniforms.uLanternColor.value.copy(activePalette.lanternColor);
    uniforms.uWaterShallow.value.copy(activePalette.waterShallow);
    uniforms.uWaterDeep.value.copy(activePalette.waterDeep);
    uniforms.uWaterTint.value.copy(activePalette.waterTint);
    uniforms.uReflectionGain.value = activePalette.reflectionGain;

    backdrop.setColors(activePalette.bgInner, activePalette.bgOuter);
    setAquariumColors(activePalette.waterShallow, activePalette.waterDeep);
    keyLight.color.copy(activePalette.keyColor);
    keyLight.intensity = activePalette.keyIntensity;
    rimLight.color.copy(activePalette.rimColor);
    rimLight.intensity = activePalette.rimIntensity;
    hemiLight.color.copy(activePalette.fillColor);
    hemiLight.groundColor.copy(activePalette.fillGround);
    hemiLight.intensity = activePalette.fillIntensity;
    scene.environmentIntensity = activePalette.envIntensity;
    renderer.toneMappingExposure = activePalette.exposure;
  };

  return {
    activePalette,
    getTargetMood: () => targetMood,
    setMood,
    cycleMood,
    update,
  };
}
