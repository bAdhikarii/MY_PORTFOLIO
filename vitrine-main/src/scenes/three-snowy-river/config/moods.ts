import * as THREE from 'three/webgpu';
import type { ActiveMoodPalette, MoodPalette, RiverMoodId } from '../types';

export const MOOD_PALETTES: Record<RiverMoodId, MoodPalette> = {
  'moonlit-night': {
    label: 'Moonlit Cove',
    bgInner: new THREE.Color('#233a4a'),
    bgOuter: new THREE.Color('#101d28'),
    keyColor: new THREE.Color('#cfe4ff'),
    keyIntensity: 2.38,
    rimColor: new THREE.Color('#86b8f0'),
    rimIntensity: 0.92,
    fillColor: new THREE.Color('#5a80a8'),
    fillGround: new THREE.Color('#142430'),
    fillIntensity: 0.58,
    envIntensity: 0.36,
    snowTint: new THREE.Color('#dae7f5'),
    lanternColor: new THREE.Color('#ffa23c'),
    lanternBoost: 1.55,
    waterShallow: new THREE.Color('#188a82'),
    waterDeep: new THREE.Color('#041c24'),
    waterTint: new THREE.Color('#0e3a48'),
    reflectionGain: 1.06,
    exposure: 1.04,
  },
  'indigo-twilight': {
    label: 'Indigo Twilight',
    bgInner: new THREE.Color('#1b2b42'),
    bgOuter: new THREE.Color('#0b1220'),
    keyColor: new THREE.Color('#b6d2f2'),
    keyIntensity: 1.85,
    rimColor: new THREE.Color('#7ca6db'),
    rimIntensity: 0.72,
    fillColor: new THREE.Color('#526f96'),
    fillGround: new THREE.Color('#0c1320'),
    fillIntensity: 0.36,
    envIntensity: 0.28,
    snowTint: new THREE.Color('#d2deeb'),
    lanternColor: new THREE.Color('#ffa23c'),
    lanternBoost: 1.25,
    waterShallow: new THREE.Color('#1a6478'),
    waterDeep: new THREE.Color('#051628'),
    waterTint: new THREE.Color('#0f304a'),
    reflectionGain: 1.06,
    exposure: 1.04,
  },
  'xuan-mist': {
    label: 'Xuan-Paper Dawn',
    bgInner: new THREE.Color('#dae1e8'),
    bgOuter: new THREE.Color('#a6b4c2'),
    keyColor: new THREE.Color('#eef2f6'),
    keyIntensity: 1.95,
    rimColor: new THREE.Color('#b8c8d9'),
    rimIntensity: 0.58,
    fillColor: new THREE.Color('#cfd8e0'),
    fillGround: new THREE.Color('#4a545c'),
    fillIntensity: 0.68,
    envIntensity: 0.36,
    snowTint: new THREE.Color('#edf1f5'),
    lanternColor: new THREE.Color('#f4832b'),
    lanternBoost: 0.95,
    waterShallow: new THREE.Color('#2c7d86'),
    waterDeep: new THREE.Color('#0b2430'),
    waterTint: new THREE.Color('#1d4454'),
    reflectionGain: 0.96,
    exposure: 0.94,
  },
  'winter-dawn': {
    label: 'Winter Dawn',
    bgInner: new THREE.Color('#26202e'),
    bgOuter: new THREE.Color('#0f0f19'),
    keyColor: new THREE.Color('#f5c99f'),
    keyIntensity: 1.9,
    rimColor: new THREE.Color('#7aa2d0'),
    rimIntensity: 0.72,
    fillColor: new THREE.Color('#8a776d'),
    fillGround: new THREE.Color('#12131d'),
    fillIntensity: 0.36,
    envIntensity: 0.26,
    snowTint: new THREE.Color('#eadcd0'),
    lanternColor: new THREE.Color('#ff9a36'),
    lanternBoost: 1.15,
    waterShallow: new THREE.Color('#247682'),
    waterDeep: new THREE.Color('#071a28'),
    waterTint: new THREE.Color('#183648'),
    reflectionGain: 1.04,
    exposure: 1.02,
  },
};

export function cloneMoodPalette(mood: RiverMoodId): ActiveMoodPalette {
  const pal = MOOD_PALETTES[mood];
  return {
    bgInner: pal.bgInner.clone(),
    bgOuter: pal.bgOuter.clone(),
    keyColor: pal.keyColor.clone(),
    keyIntensity: pal.keyIntensity,
    rimColor: pal.rimColor.clone(),
    rimIntensity: pal.rimIntensity,
    fillColor: pal.fillColor.clone(),
    fillGround: pal.fillGround.clone(),
    fillIntensity: pal.fillIntensity,
    envIntensity: pal.envIntensity,
    snowTint: pal.snowTint.clone(),
    lanternColor: pal.lanternColor.clone(),
    lanternBoost: pal.lanternBoost,
    waterShallow: pal.waterShallow.clone(),
    waterDeep: pal.waterDeep.clone(),
    waterTint: pal.waterTint.clone(),
    reflectionGain: pal.reflectionGain,
    exposure: pal.exposure,
  };
}

export function lerpMoodPalette(
  active: ActiveMoodPalette,
  target: MoodPalette,
  alpha: number,
): void {
  active.bgInner.lerp(target.bgInner, alpha);
  active.bgOuter.lerp(target.bgOuter, alpha);
  active.keyColor.lerp(target.keyColor, alpha);
  active.rimColor.lerp(target.rimColor, alpha);
  active.fillColor.lerp(target.fillColor, alpha);
  active.fillGround.lerp(target.fillGround, alpha);
  active.snowTint.lerp(target.snowTint, alpha);
  active.lanternColor.lerp(target.lanternColor, alpha);
  active.waterShallow.lerp(target.waterShallow, alpha);
  active.waterDeep.lerp(target.waterDeep, alpha);
  active.waterTint.lerp(target.waterTint, alpha);

  active.keyIntensity += (target.keyIntensity - active.keyIntensity) * alpha;
  active.rimIntensity += (target.rimIntensity - active.rimIntensity) * alpha;
  active.fillIntensity += (target.fillIntensity - active.fillIntensity) * alpha;
  active.envIntensity += (target.envIntensity - active.envIntensity) * alpha;
  active.lanternBoost += (target.lanternBoost - active.lanternBoost) * alpha;
  active.reflectionGain += (target.reflectionGain - active.reflectionGain) * alpha;
  active.exposure += (target.exposure - active.exposure) * alpha;
}
