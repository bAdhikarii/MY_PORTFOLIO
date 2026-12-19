import type { DisposableBag } from '@engine/core/disposable';
import { createAtmosphericBackdropNode, createProceduralSkyPMREM } from '@engine/three/atmosphere';
import * as THREE from 'three/webgpu';
import { DRUM_X, DRUM_Z } from '../config/constants';
import type { LeopardBattlefieldParams } from '../types';

interface ImpactLightSlot {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  peakIntensity: number;
}

export interface BattlefieldLightingHandle {
  readonly streetlampLight: THREE.PointLight;
  readonly streetlampSpot: THREE.SpotLight;
  readonly muzzleLight: THREE.PointLight;
  readonly explosionLight: THREE.PointLight;
  triggerImpactLight: (
    pos: THREE.Vector3,
    intensity: number,
    duration: number,
    hex?: string,
  ) => void;
  update: (
    dt: number,
    elapsed: number,
    params: LeopardBattlefieldParams,
    fireVisMul: number,
  ) => number;
}

export function setupEnvironmentAndBackdrop(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  disposables: DisposableBag,
): void {
  scene.background = new THREE.Color('#1a2330');
  scene.backgroundNode = createAtmosphericBackdropNode('#2f3f54', '#151d29');
  scene.fog = null;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const envTex = createProceduralSkyPMREM(renderer, disposables, {
    preset: 'nocturnal',
    zenithColor: '#0c192c',
    horizonColor: '#20324a',
    nadirColor: '#060a10',
    keyColor: '#a8ccf8',
    keyDirection: [0.52, 0.74, 0.42],
    keyIntensity: 5.8,
    warmBounceColor: '#ff8e3a',
    warmBounceDirection: [0.48, 0.18, -0.32],
    warmBounceIntensity: 3.6,
    rimColor: '#6fa4e4',
    rimDirection: [-0.55, 0.56, -0.58],
    rimIntensity: 3.8,
  });
  scene.environment = envTex;
  scene.environmentIntensity = 0.52;
  disposables.add(() => {
    scene.environment = null;
  });
}

export function createBattlefieldLighting(scene: THREE.Scene): BattlefieldLightingHandle {
  const moonLight = new THREE.DirectionalLight('#bedaff', 2.35);
  moonLight.position.set(12.0, 17.0, 9.5);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 46;
  const sBound = 9.4;
  moonLight.shadow.camera.left = -sBound;
  moonLight.shadow.camera.right = sBound;
  moonLight.shadow.camera.top = sBound;
  moonLight.shadow.camera.bottom = -sBound;
  moonLight.shadow.bias = -0.00045;
  moonLight.shadow.normalBias = 0.028;
  scene.add(moonLight);

  const rimLight = new THREE.DirectionalLight('#7db0ee', 1.38);
  rimLight.position.set(-9.0, 11.5, -8.0);
  scene.add(rimLight);

  const cutawayFill = new THREE.DirectionalLight('#a8c4e0', 1.55);
  cutawayFill.position.set(10.5, -2.4, 12.0);
  scene.add(cutawayFill);

  const hemiLight = new THREE.HemisphereLight('#5478a6', '#222b38', 0.88);
  scene.add(hemiLight);

  const heroTankSpot = new THREE.SpotLight('#cfe2ff', 6.5, 19.0, Math.PI * 0.18, 0.85, 1.35);
  heroTankSpot.position.set(4.8, 9.2, 5.4);
  heroTankSpot.target.position.set(-0.25, 1.28, 0.15);
  scene.add(heroTankSpot);
  scene.add(heroTankSpot.target);

  // Shadow-free to avoid 6-face per-frame cube shadow passes.
  const drumFireLight = new THREE.PointLight('#ff7624', 9.2, 10.5, 1.8);
  drumFireLight.position.set(DRUM_X, 1.36, DRUM_Z);
  drumFireLight.castShadow = false;
  scene.add(drumFireLight);

  const ruinGlowLight = new THREE.PointLight('#ff5a16', 4.2, 7.6, 1.95);
  ruinGlowLight.position.set(-3.25, 0.88, -3.05);
  scene.add(ruinGlowLight);

  const streetlampLight = new THREE.PointLight('#ffa036', 4.2, 5.8, 1.85);
  streetlampLight.position.set(4.55, 2.25, -2.55);
  scene.add(streetlampLight);

  const streetlampSpot = new THREE.SpotLight('#ff942e', 28.0, 13.5, Math.PI * 0.3, 0.72, 1.45);
  streetlampSpot.position.set(4.55, 2.25, -2.55);
  streetlampSpot.target.position.set(2.65, 0.0, -1.05);
  scene.add(streetlampSpot);
  scene.add(streetlampSpot.target);

  const muzzleLight = new THREE.PointLight('#ffc46e', 0, 28, 1.45);
  scene.add(muzzleLight);

  const explosionLight = new THREE.PointLight('#ff7e24', 0, 15, 2.0);
  scene.add(explosionLight);

  const impactLights: ImpactLightSlot[] = [];
  const impactLight = new THREE.PointLight('#ffae42', 0, 8.5, 1.75);
  scene.add(impactLight);
  impactLights.push({ light: impactLight, life: 0, maxLife: 0.16, peakIntensity: 18 });
  let impactLightCursor = 0;

  const triggerImpactLight = (
    pos: THREE.Vector3,
    intensity: number,
    duration: number,
    hex = '#ffae42',
  ) => {
    const slot = impactLights[impactLightCursor % impactLights.length];
    if (!slot) return;
    impactLightCursor += 1;
    slot.light.position.copy(pos);
    slot.light.color.set(hex);
    slot.peakIntensity = intensity;
    slot.maxLife = duration;
    slot.life = duration;
    slot.light.intensity = intensity;
  };

  const update = (
    dt: number,
    elapsed: number,
    params: LeopardBattlefieldParams,
    fireVisMul: number,
  ): number => {
    moonLight.intensity = 2.35 * params.moonlight;
    heroTankSpot.intensity = 6.5 * Math.max(0.65, params.moonlight);

    const f1 =
      Math.sin(elapsed * 11.3) * 0.16 +
      Math.cos(elapsed * 18.7) * 0.11 +
      Math.sin(elapsed * 5.2) * 0.09;
    drumFireLight.intensity = (10.5 + f1 * 3.4) * params.fireIntensity * fireVisMul;
    drumFireLight.position.x = DRUM_X + Math.sin(elapsed * 9.2) * 0.05;
    drumFireLight.position.z = DRUM_Z + Math.cos(elapsed * 7.8) * 0.05;

    const f2 = Math.sin(elapsed * 7.6 + 1.4) * 0.18 + Math.cos(elapsed * 13.1) * 0.12;
    ruinGlowLight.intensity = (4.4 + f2 * 1.8) * params.fireIntensity * fireVisMul;

    for (const slot of impactLights) {
      if (slot.life > 0) {
        slot.life = Math.max(0, slot.life - dt);
        const f = slot.life / slot.maxLife;
        slot.light.intensity = slot.peakIntensity * f * f;
      } else {
        slot.light.intensity = 0;
      }
    }

    return f1;
  };

  return {
    streetlampLight,
    streetlampSpot,
    muzzleLight,
    explosionLight,
    triggerImpactLight,
    update,
  };
}
