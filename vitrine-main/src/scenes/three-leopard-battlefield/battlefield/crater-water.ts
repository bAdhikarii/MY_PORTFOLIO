import type { DisposableBag } from '@engine/core/disposable';
import {
  createChromaticCausticsNode,
  createVolumetricWaterSurface,
} from '@engine/three/volumetric-water';
import { attribute, exp, float, mix, positionWorld, texture, vec2, vec3 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { extractGlbGeometry } from '../assets';
import { PUDDLE_Y, SHELL_CRATERS } from '../config/constants';
import { randomRange } from '../config/math-utils';
import type { LoadedBattlefieldAssets, SceneSharedUniforms } from '../types';
import { createCraterPuddleGeometry } from './terrain-geometry';

export interface CraterWaterHandle {
  readonly mesh: THREE.Mesh;
  triggerRipple: (x: number, z: number, strength: number) => void;
  update: (dt: number, elapsed: number) => void;
  setVisible: (visible: boolean) => void;
}

export function createCraterWaterSystem(
  scene: THREE.Scene,
  assets: LoadedBattlefieldAssets,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): CraterWaterHandle {
  const { loadedGlb, concretePBR } = assets;
  const { uTime } = uniforms;

  const craterWater = createVolumetricWaterSurface(disposables, {
    geometry: createCraterPuddleGeometry(),
    geometryOrientation: 'xy',
    waterY: PUDDLE_Y,
    bedY: PUDDLE_Y - 0.28,
    bedHeightNode: (wp) => {
      let bedY: THREE.Node<'float'> = float(PUDDLE_Y - 0.04);
      for (const c of SHELL_CRATERS) {
        const d2 = wp.x
          .sub(c.x)
          .mul(wp.x.sub(c.x))
          .add(wp.z.sub(c.z).mul(wp.z.sub(c.z)));
        const r2 = float(c.radius * c.radius);
        const bowl = exp(d2.div(r2).mul(-2.8)).mul(c.depth);
        bedY = bedY.sub(bowl);
      }
      return bedY;
    },
    shallowColor: '#0f1f2e',
    deepColor: '#03080e',
    absorptionDepth: 0.18,
    foamColor: '#0c141c',
    foamIntensity: 0.0,
    waveAmplitude: 0.0016,
    waveFrequency: 4.6,
    waveSpeed: 0.52,
    // Disable full-scene planar reflection pass for small shell-crater puddles to halve draw/shader cost.
    enableReflection: false,
    reflectionResolutionScale: 0.5,
    reflectionGain: 0.62,
    reflectionDistortion: 0.005,
    shallowOpacity: 0.62,
    deepOpacity: 0.92,
    keyLightDir: [0.52, 0.78, 0.38],
    keySpecularColor: '#8eb4de',
    keySpecularIntensity: 0.28,
    rippleSlots: 4,
  });
  craterWater.mesh.name = 'RainwaterCraterMirror';
  craterWater.mesh.rotation.x = -Math.PI / 2;
  craterWater.mesh.position.y = PUDDLE_Y;
  craterWater.mesh.renderOrder = 2;
  scene.add(craterWater.mesh);

  const submergedRubbleGeo = extractGlbGeometry(loadedGlb, 'CraterSubmergedRubble');
  const submergedCasingGeo = extractGlbGeometry(loadedGlb, 'CraterBrassCasings');

  const submergedRubbleMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.46, metalness: 0.06 }),
  );
  {
    const wp = positionWorld;
    const ao = attribute('aAo', 'float');
    const cTex = texture(concretePBR.map, vec2(wp.x, wp.z).mul(1.2)).rgb;
    const caustic = createChromaticCausticsNode(uTime, wp, PUDDLE_Y, {
      scale: 2.6,
      speed: 0.52,
      maxDepth: 0.85,
      sharpness: 5.2,
      dispersion: 0.006,
      verticalFloor: 0.08,
    });
    submergedRubbleMat.colorNode = cTex
      .mul(vec3(0.26, 0.3, 0.34))
      .mul(mix(float(0.42), float(1.04), ao))
      .add(caustic.mul(vec3(0.42, 0.72, 0.85)).mul(0.38));
  }

  const submergedBrassMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({ roughness: 0.36, metalness: 0.78 }),
  );
  {
    const wp = positionWorld;
    const ao = attribute('aAo', 'float');
    const caustic = createChromaticCausticsNode(uTime, wp, PUDDLE_Y, {
      scale: 2.8,
      speed: 0.52,
      maxDepth: 0.85,
      sharpness: 5.0,
      dispersion: 0.005,
      verticalFloor: 0.12,
    });
    submergedBrassMat.colorNode = vec3(0.56, 0.42, 0.16)
      .mul(mix(float(0.45), float(1.05), ao))
      .add(caustic.mul(vec3(0.75, 0.68, 0.42)).mul(0.34));
  }

  for (const [cx, cy, cz, ry, sc] of [
    [2.1, -0.24, 2.55, 0.35, 1.05],
    [-2.75, -0.2, 2.95, 1.85, 0.88],
  ] as const) {
    const rb = new THREE.Mesh(submergedRubbleGeo, submergedRubbleMat);
    rb.position.set(cx, cy, cz);
    rb.rotation.y = ry;
    rb.scale.setScalar(sc);
    rb.receiveShadow = true;
    scene.add(rb);

    const cs = new THREE.Mesh(submergedCasingGeo, submergedBrassMat);
    cs.position.set(cx, cy + 0.01, cz);
    cs.rotation.y = ry;
    cs.scale.setScalar(sc);
    scene.add(cs);
  }

  let nextAmbientRippleTimer = 1.4;

  const update = (dt: number, elapsed: number) => {
    nextAmbientRippleTimer -= dt;
    if (nextAmbientRippleTimer <= 0) {
      const c = SHELL_CRATERS[Math.floor(Math.random() * SHELL_CRATERS.length)];
      if (c) {
        craterWater.triggerRipple(
          c.x + randomRange(-c.radius * 0.35, c.radius * 0.35),
          c.z + randomRange(-c.radius * 0.35, c.radius * 0.35),
          0.42,
        );
      }
      nextAmbientRippleTimer = randomRange(1.4, 2.5);
    }
    craterWater.update(elapsed);
  };

  return {
    mesh: craterWater.mesh,
    triggerRipple: (x, z, strength) => craterWater.triggerRipple(x, z, strength),
    update,
    setVisible: (visible) => {
      craterWater.mesh.visible = visible;
    },
  };
}
