import type { DisposableBag } from '@engine/core/disposable';
import {
  createVolumetricLightShafts,
  type VolumetricLightShaftHandle,
} from '@engine/three/atmosphere';
import {
  abs,
  cameraPosition,
  clamp,
  exp,
  Fn,
  float,
  floor,
  fract,
  hash,
  instancedArray,
  instanceIndex,
  length,
  pow,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { RAIN_COUNT, SPLASH_COUNT } from '../config/constants';
import type { FloatUniformNode, TrackDisposable } from '../types';
import type { StationPlatformBaseMaterials } from './platform-materials';

export interface StationLightingAndRainHandle {
  canopyShafts: VolumetricLightShaftHandle[];
  rainSprites: THREE.Sprite;
  splashSprites: THREE.Sprite;
  uRainDt: FloatUniformNode;
  computeRainUpdate: THREE.ComputeNode;
}

export function addStationLightingAndRain(
  renderer: THREE.WebGPURenderer,
  stationScene: THREE.Scene,
  baseMats: StationPlatformBaseMaterials,
  track: TrackDisposable,
  bag: DisposableBag,
): StationLightingAndRainHandle {
  const { uTime, uRainStrength, uTokyoSpillPos, uKyotoSpillPos } = baseMats;

  // =========================================================================
  // 6. Midnight Station Atmospheric Lighting Rig + Volumetric Canopy Lamp Cones
  // =========================================================================
  const stationHemi = new THREE.HemisphereLight('#476792', '#17202c', 0.92);
  stationScene.add(stationHemi);

  // Cool silver-blue midnight moon key casting crisp long shadows across platform & doorway
  const moonKey = new THREE.DirectionalLight('#b8d6fa', 2.25);
  moonKey.position.set(-10.5, 14.5, 8.5);
  moonKey.target.position.set(0.5, 0.0, -0.5);
  moonKey.castShadow = true;
  moonKey.shadow.mapSize.set(2048, 2048);
  moonKey.shadow.camera.near = 2;
  moonKey.shadow.camera.far = 36;
  moonKey.shadow.camera.left = -10.5;
  moonKey.shadow.camera.right = 10.5;
  moonKey.shadow.camera.top = 10.5;
  moonKey.shadow.camera.bottom = -10.5;
  moonKey.shadow.bias = -0.0005;
  stationScene.add(moonKey);
  stationScene.add(moonKey.target);

  // Cool-indigo back rim + gentle underside cutaway bounce so torn soil, iron pipes & 220 dangling roots read richly!
  const moonRim = new THREE.DirectionalLight('#648ec4', 0.95);
  moonRim.position.set(9.5, 7.5, -11.5);
  stationScene.add(moonRim);

  const cutawayBounce = new THREE.DirectionalLight('#9ab6d8', 1.24);
  cutawayBounce.position.set(-9.0, -3.2, 11.5);
  stationScene.add(cutawayBounce);

  // 3 Soft volumetric warm-tungsten rain cones descending from the swaying platform canopy lamps!
  const canopyShafts = [-0.95, 1.55, 3.75].map((lx) => {
    const cone = createVolumetricLightShafts(bag, {
      shape: 'cone',
      length: 3.05,
      topRadius: 0.14,
      bottomRadius: 1.42,
      color: '#ffcf86',
      intensity: 0.16,
      fresnelPower: 2.3,
      axialFade: 1.65,
      noiseScale: 1.25,
      noiseSpeed: 0.22,
      noiseStrength: 0.45,
    });
    cone.mesh.position.set(lx, 2.74, -3.12);
    stationScene.add(cone.mesh);
    return cone;
  });

  // =========================================================================
  // 7. 4,096 Soft-Feathered WebGPU Compute Nocturnal Raindrops (Dry Under Canopy!)
  // =========================================================================
  const rainPosBuf = instancedArray(RAIN_COUNT, 'vec3');
  const rainSeedBuf = instancedArray(RAIN_COUNT, 'vec4');
  const uRainDt = uniform(0.016);

  const computeRainInit = Fn(() => {
    const idx = float(instanceIndex);
    const rx = hash(idx.add(11.3)).mul(12.6).sub(6.35);
    const ry = hash(idx.add(73.1)).mul(7.4).add(0.05);
    const rz = hash(idx.add(197.7)).mul(9.2).sub(4.6);
    rainPosBuf.element(instanceIndex).assign(vec3(rx, ry, rz));

    const speed = hash(idx.add(311.9)).mul(3.4).add(7.4);
    const len = hash(idx.add(421.3)).mul(0.28).add(0.32);
    const wind = hash(idx.add(523.7)).mul(0.45).add(0.42);
    const alphaSeed = hash(idx.add(641.1)).mul(0.55).add(0.45);
    rainSeedBuf.element(instanceIndex).assign(vec4(speed, len, wind, alphaSeed));
  })().compute(RAIN_COUNT);

  const computeRainUpdate = Fn(() => {
    const pos = rainPosBuf.element(instanceIndex);
    const seed = rainSeedBuf.element(instanceIndex);
    const nextY = pos.y.sub(seed.x.mul(uRainDt));
    const nextX = pos.x.add(seed.z.mul(uRainDt));
    const wrappedX = nextX.add(6.35).mod(12.6).add(12.6).mod(12.6).sub(6.35);
    const wrappedY = nextY.mod(7.4).add(7.4).mod(7.4).add(0.04);
    pos.assign(vec3(wrappedX, wrappedY, pos.z));
  })().compute(RAIN_COUNT);

  const rainMat = track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  {
    const p = rainPosBuf.element(instanceIndex);
    const s = rainSeedBuf.element(instanceIndex);

    // Gossamer soft-feathered raindrop streak (fades smoothly to 0 at both ends & sides — ZERO rigid sticks!)
    const u = uv().x.sub(0.5).mul(2.0);
    const v = uv().y.sub(0.5).mul(2.0);
    const radialX = exp(u.mul(u).mul(-6.8));
    const taperY = pow(clamp(float(1.0).sub(abs(v)), float(0), float(1)), float(1.85));
    const streakShape = radialX.mul(taperY);

    // Keep sheltered canopy interior strictly DRY (`x ∈ [-2.55, 5.55]`, `z ∈ [-4.55, -1.72]`, `y < 3.42`)
    const inCanopyX = smoothstep(float(-2.7), float(-2.35), p.x).mul(
      smoothstep(float(5.3), float(5.65), p.x).oneMinus(),
    );
    const inCanopyZ = smoothstep(float(-4.62), float(-4.3), p.z).mul(
      smoothstep(float(-1.92), float(-1.58), p.z).oneMinus(),
    );
    const inCanopyY = smoothstep(float(3.22), float(3.55), p.y).oneMinus();
    const canopyDryMask = float(1.0).sub(inCanopyX.mul(inCanopyZ).mul(inCanopyY));

    // Soft outer perimeter fade so surrounding pure `#000000` void stays crisp & dark
    const edgeFadeX = smoothstep(float(5.15), float(6.3), abs(p.x.add(0.08))).oneMinus();
    const edgeFadeZ = smoothstep(float(3.8), float(4.65), abs(p.z)).oneMinus();
    const edgeFadeY = smoothstep(float(0.06), float(0.42), p.y).mul(
      smoothstep(float(5.4), float(7.35), p.y).oneMinus(),
    );
    const camNearFade = smoothstep(float(2.2), float(5.6), length(cameraPosition.sub(p)));

    // Dynamic color catch from rotating Tokyo cyan doorway, Kyoto golden doorway, & warm canopy lamps!
    const toTokyo = exp(length(p.sub(uTokyoSpillPos)).mul(-0.48));
    const toKyoto = exp(length(p.sub(uKyotoSpillPos)).mul(-0.48));
    const toCanopy = exp(length(p.sub(vec3(0.85, 2.3, -2.35))).mul(-0.44));

    const baseRain = vec3(0.44, 0.58, 0.78);
    const tinted = baseRain
      .add(vec3(0.28, 0.85, 1.0).mul(toTokyo).mul(0.85))
      .add(vec3(1.0, 0.68, 0.28).mul(toKyoto).mul(0.9))
      .add(vec3(1.0, 0.8, 0.48).mul(toCanopy).mul(0.65));

    rainMat.positionNode = p;
    rainMat.scaleNode = vec2(float(0.014), s.y);
    rainMat.colorNode = tinted;
    rainMat.opacityNode = streakShape
      .mul(s.w)
      .mul(0.2)
      .mul(uRainStrength)
      .mul(canopyDryMask)
      .mul(edgeFadeX)
      .mul(edgeFadeZ)
      .mul(edgeFadeY)
      .mul(camNearFade);
  }

  const rainSprites = new THREE.Sprite(rainMat);
  rainSprites.count = RAIN_COUNT;
  rainSprites.frustumCulled = false;
  rainSprites.renderOrder = 12;
  stationScene.add(rainSprites);

  // 7b. 280 Lively GPU Ground Raindrop Micro-Splashes & Canopy Eave Drip Crowns!
  //     (Strictly outside sheltered canopy roof + dripping along the front canopy gutter eave!)
  const splashMat = track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  {
    const idx = float(instanceIndex);
    const h1 = hash(idx.mul(13.7).add(19.1));
    const h2 = hash(idx.mul(29.3).add(83.7));
    const h3 = hash(idx.mul(47.1).add(151.3));
    const h4 = hash(idx.mul(71.9).add(223.9));

    const speed = h3.mul(1.25).add(2.35);
    const cycleId = floor(uTime.mul(speed).add(h4.mul(12.0)));
    const phase = fract(uTime.mul(speed).add(h4.mul(12.0)));

    // Re-randomize splash XZ on every new impact cycle so splashes sparkle naturally everywhere!
    const rx = hash(cycleId.mul(17.3).add(idx.mul(5.1)))
      .mul(9.2)
      .sub(3.2);
    const rzRaw = hash(cycleId.mul(31.7).add(idx.mul(9.3)))
      .mul(8.9)
      .sub(4.45);
    // 22% of splashes fall right along the front canopy eave drip-line (`Z = -1.55 ± 0.14`)
    const isDripLine = h1.lessThan(float(0.22));
    const dripX = hash(cycleId.mul(23.1).add(idx.mul(3.7)))
      .mul(7.8)
      .sub(2.45);
    const dripZ = float(-1.55).add(h2.sub(0.5).mul(0.28));

    const sx = isDripLine.select(dripX, rx);
    const sz = isDripLine.select(dripZ, rzRaw);
    const sy = float(0.014).add(phase.mul(0.075)).sub(phase.mul(phase).mul(0.055));

    // Suppress any splash landing under the dry canopy roof (`X ∈ [-2.62, 5.56], Z < -1.62`)
    const inDryX = smoothstep(float(-2.68), float(-2.35), sx).mul(
      smoothstep(float(5.3), float(5.62), sx).oneMinus(),
    );
    const inDryZ = smoothstep(float(-1.82), float(-1.58), sz).oneMinus();
    const exposedMask = float(1.0).sub(inDryX.mul(inDryZ));

    // Delicate physical upward micro-droplet splash mist (ZERO floating billboard O-rings!)
    const p = uv().sub(0.5).mul(2.0);
    const dropL = exp(length(p.sub(vec2(phase.mul(-0.36), phase.mul(0.46).sub(0.32)))).mul(-11.0));
    const dropR = exp(length(p.sub(vec2(phase.mul(0.38), phase.mul(0.4).sub(0.32)))).mul(-11.0));
    const dropC = exp(length(p.sub(vec2(float(0.0), phase.mul(0.62).sub(0.28)))).mul(-12.0));
    const mistBase = exp(
      p.x
        .mul(p.x)
        .mul(-4.5)
        .sub(p.y.add(0.45).mul(p.y.add(0.45)).mul(10.0)),
    ).mul(0.42);
    const splashShape = clamp(
      mistBase.add(dropL.add(dropR).add(dropC).mul(0.55)),
      float(0),
      float(1),
    );

    const lifeEnv = smoothstep(float(0.0), float(0.14), phase).mul(
      pow(clamp(float(1.0).sub(phase), float(0), float(1)), float(1.6)),
    );

    const sPos = vec3(sx, sy, sz);
    const toTokyo = exp(
      length(sPos.sub(vec3(uTokyoSpillPos.x, float(0.3), uTokyoSpillPos.z))).mul(-0.42),
    );
    const toKyoto = exp(
      length(sPos.sub(vec3(uKyotoSpillPos.x, float(0.3), uKyotoSpillPos.z))).mul(-0.42),
    );
    const splashCol = vec3(0.64, 0.8, 0.96)
      .add(vec3(0.28, 0.85, 1.0).mul(toTokyo).mul(0.65))
      .add(vec3(1.0, 0.7, 0.32).mul(toKyoto).mul(0.75));

    const size = h2
      .mul(0.032)
      .add(0.042)
      .mul(float(0.65).add(phase.mul(0.55)));
    splashMat.positionNode = sPos;
    splashMat.scaleNode = vec2(size.mul(1.05), size.mul(0.95));
    splashMat.colorNode = splashCol;
    splashMat.opacityNode = splashShape.mul(lifeEnv).mul(exposedMask).mul(uRainStrength).mul(0.32);
  }
  const splashSprites = new THREE.Sprite(splashMat);
  splashSprites.count = SPLASH_COUNT;
  splashSprites.frustumCulled = false;
  splashSprites.renderOrder = 10;
  stationScene.add(splashSprites);

  renderer.compute(computeRainInit);

  return {
    canopyShafts,
    rainSprites,
    splashSprites,
    uRainDt,
    computeRainUpdate,
  };
}
