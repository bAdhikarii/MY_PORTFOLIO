import type { DisposableBag } from '@engine/core/disposable';
import {
  clamp,
  float,
  instancedDynamicBufferAttribute,
  length,
  mix,
  pow,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { sampleStreetHeight } from '../battlefield/terrain-geometry';
import { randomRange } from '../config/math-utils';
import type { SceneSharedUniforms } from '../types';

const SMOKE_PUFF_COUNT = 104;

interface MuzzleSmokePuff {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
  growRate: number;
  riseRate: number;
  peakOpacity: number;
  initWarmth: number;
  coolRate: number;
  dustMix: number;
  seed: number;
}

export interface SmokePuffsHandle {
  spawnTankShockDust: (
    tankPos: THREE.Vector3,
    awayX: number,
    awayZ: number,
    invD: number,
    showSmoke: boolean,
  ) => void;
  spawnArtilleryPlumes: (impactPos: THREE.Vector3, showSmoke: boolean) => void;
  spawnMuzzleSmokePlumes: (
    muzzlePos: THREE.Vector3,
    muzzleDir: THREE.Vector3,
    shockX: number,
    shockY: number,
    shockZ: number,
    showSmoke: boolean,
  ) => void;
  hideAll: () => void;
  update: (dt: number, blastWind: number, showSmoke: boolean) => void;
}

/**
 * Tileable 2D value-noise FBM packed into RGBA (R=billow, G=warpX, B=warpY, A=detail)
 * so 104 overlapping smoke sprites sample a single 128x128 texture instead of 9 octaves of 3D noise.
 */
function createSmokeNoiseTexture(disposables: DisposableBag): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const hash2 = (ix: number, iy: number, seed: number) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };
  const tileNoise = (u: number, v: number, freq: number, seed: number) => {
    const x = u * freq;
    const y = v * freq;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const ix0 = ((x0 % freq) + freq) % freq;
    const iy0 = ((y0 % freq) + freq) % freq;
    const ix1 = (ix0 + 1) % freq;
    const iy1 = (iy0 + 1) % freq;
    const a = hash2(ix0, iy0, seed);
    const b = hash2(ix1, iy0, seed);
    const c = hash2(ix0, iy1, seed);
    const d = hash2(ix1, iy1, seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const fbm = (u: number, v: number, baseFreq: number, seed: number) =>
    tileNoise(u, v, baseFreq, seed) * 0.56 +
    tileNoise(u, v, baseFreq * 2, seed + 19.3) * 0.29 +
    tileNoise(u, v, baseFreq * 4, seed + 47.1) * 0.15;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(fbm(u, v, 5, 1.3) * 255);
      data[idx + 1] = Math.round(fbm(u, v, 4, 17.7) * 255);
      data[idx + 2] = Math.round(fbm(u, v, 4, 33.1) * 255);
      data[idx + 3] = Math.round(fbm(u, v, 8, 59.9) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return disposables.track(tex);
}

export function createSmokePuffsSystem(
  scene: THREE.Scene,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): SmokePuffsHandle {
  const { uTime } = uniforms;
  const smokeNoiseTex = createSmokeNoiseTexture(disposables);

  const posScaleArray = new Float32Array(SMOKE_PUFF_COUNT * 4);
  const stateArray = new Float32Array(SMOKE_PUFF_COUNT * 4);
  const posScaleAttr = new THREE.InstancedBufferAttribute(posScaleArray, 4);
  const stateAttr = new THREE.InstancedBufferAttribute(stateArray, 4);
  posScaleAttr.setUsage(THREE.DynamicDrawUsage);
  stateAttr.setUsage(THREE.DynamicDrawUsage);

  const smokePuffs: MuzzleSmokePuff[] = [];
  for (let i = 0; i < SMOKE_PUFF_COUNT; i++) {
    const seed = ((i * 0.6180339) % 1) * 10.0;
    stateArray[i * 4 + 3] = seed;
    smokePuffs.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1.8,
      baseScale: 0.7,
      growRate: 2.6,
      riseRate: 0.52,
      peakOpacity: 0.72,
      initWarmth: 0.8,
      coolRate: 2.4,
      dustMix: 0,
      seed,
    });
  }
  posScaleAttr.needsUpdate = true;
  stateAttr.needsUpdate = true;

  // Single shared SpriteNodeMaterial compiles once during precompileSceneAsync (1 pipeline, 1 draw call).
  const smMat = disposables.track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const instPosScale = instancedDynamicBufferAttribute<'vec4'>(posScaleAttr, 'vec4');
    const instState = instancedDynamicBufferAttribute<'vec4'>(stateAttr, 'vec4');
    const uOp = instState.x;
    const uWarm = instState.y;
    const uDust = instState.z;
    const seedF = instState.w;

    const spUv = uv();
    const uvWarp = vec2(
      spUv.x.add(seedF.mul(0.37)).add(uTime.mul(0.06)),
      spUv.y.sub(seedF.mul(0.29)).sub(uTime.mul(0.08)),
    );
    const warpSample = texture(smokeNoiseTex, uvWarp);
    const warpVec = vec2(warpSample.g, warpSample.b).sub(0.5).mul(2.0);
    const pCentered = spUv.sub(0.5).mul(2.0).add(warpVec.mul(0.36));
    const dWarp = length(pCentered);

    const uvBillow = vec2(
      spUv.x.mul(1.15).add(warpVec.x.mul(0.22)).add(seedF.mul(0.23)),
      spUv.y.mul(1.15).add(warpVec.y.mul(0.22)).sub(uTime.mul(0.11)),
    );
    const billowSample = texture(smokeNoiseTex, uvBillow);
    const billow = mix(billowSample.r, billowSample.a, float(0.35));

    const raggedEdge = smoothstep(
      float(0.18),
      float(1.04),
      dWarp.add(billow.sub(0.5).mul(0.46)),
    ).oneMinus();
    const density = clamp(
      pow(raggedEdge, float(1.25)).mul(billow.mul(0.65).add(0.55)),
      float(0),
      float(1),
    );

    const coreMask = smoothstep(float(0.14), float(0.78), dWarp)
      .oneMinus()
      .mul(billow.mul(0.55).add(0.55));
    const localHeat = clamp(uWarm.mul(coreMask.mul(1.28).add(0.12)), float(0), float(1));

    const sootCol = mix(vec3(0.055, 0.058, 0.066), vec3(0.14, 0.145, 0.16), billow);
    const dustCol = mix(vec3(0.24, 0.22, 0.19), vec3(0.46, 0.41, 0.35), billow);
    const baseCloud = mix(sootCol, dustCol, uDust);

    const deepFlame = vec3(3.4, 0.72, 0.08);
    const brightFire = vec3(6.8, 2.95, 0.55);
    const whiteCore = vec3(10.2, 7.2, 2.8);

    const fireCol = mix(
      mix(baseCloud, deepFlame, smoothstep(float(0.14), float(0.48), localHeat)),
      mix(brightFire, whiteCore, smoothstep(float(0.74), float(0.98), localHeat)),
      smoothstep(float(0.44), float(0.84), localHeat),
    );

    smMat.positionNode = instPosScale.xyz;
    smMat.scaleNode = instPosScale.w;
    smMat.colorNode = fireCol;
    smMat.opacityNode = clamp(density.mul(uOp), float(0), float(0.96));
  }

  const smokeSprite = new THREE.Sprite(smMat);
  smokeSprite.count = SMOKE_PUFF_COUNT;
  smokeSprite.frustumCulled = false;
  smokeSprite.renderOrder = 11;
  scene.add(smokeSprite);

  let smokeCursor = 0;

  const allocPuff = (): { puff: MuzzleSmokePuff; idx: number } | null => {
    const idx = smokeCursor % SMOKE_PUFF_COUNT;
    const puff = smokePuffs[idx];
    if (!puff) return null;
    smokeCursor += 1;
    return { puff, idx };
  };

  const writeSlot = (
    idx: number,
    x: number,
    y: number,
    z: number,
    scale: number,
    op: number,
    warm: number,
    dust: number,
  ) => {
    const o = idx * 4;
    posScaleArray[o] = x;
    posScaleArray[o + 1] = y;
    posScaleArray[o + 2] = z;
    posScaleArray[o + 3] = scale;
    stateArray[o] = op;
    stateArray[o + 1] = warm;
    stateArray[o + 2] = dust;
  };

  const spawnPuff = (
    showSmoke: boolean,
    cfg: {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      maxLife: number;
      baseScale: number;
      growRate: number;
      riseRate: number;
      peakOpacity: number;
      initWarmth: number;
      coolRate: number;
      dustMix: number;
    },
  ) => {
    const slot = allocPuff();
    if (!slot) return;
    const { puff, idx } = slot;
    puff.active = true;
    puff.pos.set(cfg.x, cfg.y, cfg.z);
    puff.vel.set(cfg.vx, cfg.vy, cfg.vz);
    puff.maxLife = cfg.maxLife;
    puff.life = cfg.maxLife;
    puff.baseScale = cfg.baseScale;
    puff.growRate = cfg.growRate;
    puff.riseRate = cfg.riseRate;
    puff.peakOpacity = cfg.peakOpacity;
    puff.initWarmth = cfg.initWarmth;
    puff.coolRate = cfg.coolRate;
    puff.dustMix = cfg.dustMix;
    writeSlot(
      idx,
      cfg.x,
      cfg.y,
      cfg.z,
      showSmoke ? cfg.baseScale * 0.62 : 0,
      0,
      cfg.initWarmth,
      cfg.dustMix,
    );
  };

  const spawnTankShockDust = (
    tankPos: THREE.Vector3,
    awayX: number,
    awayZ: number,
    invD: number,
    showSmoke: boolean,
  ) => {
    for (let di = 0; di < 7; di++) {
      const tAng = (di / 7) * Math.PI * 2 + randomRange(-0.25, 0.25);
      const rx = tankPos.x + Math.cos(tAng) * randomRange(1.15, 1.95);
      const rz = tankPos.z + Math.sin(tAng) * randomRange(1.25, 2.25);
      spawnPuff(showSmoke, {
        x: rx,
        y: sampleStreetHeight(rx, rz) + randomRange(0.18, 0.78),
        z: rz,
        vx: Math.cos(tAng) * randomRange(0.45, 1.35) + awayX * invD * 0.65,
        vy: randomRange(0.32, 0.95),
        vz: Math.sin(tAng) * randomRange(0.45, 1.35) + awayZ * invD * 0.65,
        maxLife: randomRange(0.95, 1.65),
        baseScale: randomRange(0.42, 0.78),
        growRate: randomRange(1.6, 2.3),
        riseRate: 0.26,
        peakOpacity: randomRange(0.28, 0.44),
        initWarmth: 0.08,
        coolRate: 3.5,
        dustMix: 1.0,
      });
    }
    posScaleAttr.needsUpdate = true;
    stateAttr.needsUpdate = true;
  };

  const spawnArtilleryPlumes = (impactPos: THREE.Vector3, showSmoke: boolean) => {
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = randomRange(0.04, 0.68);
      spawnPuff(showSmoke, {
        x: impactPos.x + Math.cos(ang) * rad,
        y: impactPos.y + randomRange(0.16, 0.92),
        z: impactPos.z + Math.sin(ang) * rad,
        vx: Math.cos(ang) * randomRange(0.45, 2.15),
        vy: randomRange(2.4, 5.8),
        vz: Math.sin(ang) * randomRange(0.45, 2.15),
        maxLife: randomRange(2.1, 3.4),
        baseScale: randomRange(1.05, 1.85),
        growRate: randomRange(2.2, 3.2),
        riseRate: randomRange(0.65, 1.15),
        peakOpacity: randomRange(0.82, 0.94),
        initWarmth: randomRange(0.95, 1.25),
        coolRate: randomRange(2.8, 4.1),
        dustMix: 0.0,
      });
    }

    for (let i = 0; i < 14; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = randomRange(0.18, 0.95);
      spawnPuff(showSmoke, {
        x: impactPos.x + Math.cos(ang) * rad,
        y: impactPos.y + randomRange(0.55, 1.45),
        z: impactPos.z + Math.sin(ang) * rad,
        vx: Math.cos(ang) * randomRange(0.6, 1.9),
        vy: randomRange(1.8, 4.2),
        vz: Math.sin(ang) * randomRange(0.6, 1.9),
        maxLife: randomRange(2.6, 4.1),
        baseScale: randomRange(1.1, 1.75),
        growRate: randomRange(2.5, 3.5),
        riseRate: randomRange(0.55, 0.95),
        peakOpacity: randomRange(0.64, 0.82),
        initWarmth: randomRange(0.22, 0.48),
        coolRate: randomRange(3.2, 4.5),
        dustMix: 0.0,
      });
    }

    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + randomRange(-0.38, 0.38);
      const speed = randomRange(2.4, 5.4);
      const rad = randomRange(0.25, 0.85);
      spawnPuff(showSmoke, {
        x: impactPos.x + Math.cos(ang) * rad,
        y: impactPos.y + randomRange(0.1, 0.34),
        z: impactPos.z + Math.sin(ang) * rad,
        vx: Math.cos(ang) * speed,
        vy: randomRange(0.28, 1.05),
        vz: Math.sin(ang) * speed,
        maxLife: randomRange(1.25, 2.25),
        baseScale: randomRange(0.75, 1.38),
        growRate: randomRange(2.1, 3.1),
        riseRate: 0.24,
        peakOpacity: randomRange(0.46, 0.64),
        initWarmth: randomRange(0.18, 0.42),
        coolRate: 3.8,
        dustMix: 1.0,
      });
    }
    posScaleAttr.needsUpdate = true;
    stateAttr.needsUpdate = true;
  };

  const spawnMuzzleSmokePlumes = (
    muzzlePos: THREE.Vector3,
    muzzleDir: THREE.Vector3,
    shockX: number,
    shockY: number,
    shockZ: number,
    showSmoke: boolean,
  ) => {
    for (let i = 0; i < 22; i++) {
      const isCrown = i < 8;
      const dist = isCrown ? randomRange(0.15, 0.95) : randomRange(0.7, 2.4);
      const spd = isCrown ? randomRange(1.8, 4.6) : randomRange(3.2, 7.6);
      spawnPuff(showSmoke, {
        x: muzzlePos.x + muzzleDir.x * dist,
        y: muzzlePos.y + muzzleDir.y * dist,
        z: muzzlePos.z + muzzleDir.z * dist,
        vx: muzzleDir.x * spd + randomRange(-2.4, 2.4),
        vy: muzzleDir.y * spd + randomRange(0.25, 1.95),
        vz: muzzleDir.z * spd + randomRange(-2.4, 2.4),
        maxLife: randomRange(1.55, 2.95),
        baseScale: isCrown ? randomRange(0.85, 1.45) : randomRange(0.78, 1.58),
        growRate: randomRange(2.3, 3.2),
        riseRate: 0.58,
        peakOpacity: isCrown ? 0.82 : 0.64,
        initWarmth: isCrown ? randomRange(0.85, 1.15) : randomRange(0.35, 0.68),
        coolRate: randomRange(3.0, 4.2),
        dustMix: 0.0,
      });
    }

    const sideX = -muzzleDir.z;
    const sideZ = muzzleDir.x;
    for (let i = 0; i < 18; i++) {
      const lateral = randomRange(-1.15, 1.15);
      const fwd = randomRange(0.2, 1.65);
      const blastSpd = randomRange(2.6, 5.8);
      const dirWeight = 0.72 + Math.random() * 0.45;
      spawnPuff(showSmoke, {
        x: shockX + muzzleDir.x * fwd * 0.5 + sideX * lateral * 0.45,
        y: shockY + randomRange(0.08, 0.28),
        z: shockZ + muzzleDir.z * fwd * 0.5 + sideZ * lateral * 0.45,
        vx: (muzzleDir.x * dirWeight + sideX * lateral * 0.92) * blastSpd,
        vy: randomRange(0.24, 0.98),
        vz: (muzzleDir.z * dirWeight + sideZ * lateral * 0.92) * blastSpd,
        maxLife: randomRange(1.15, 2.15),
        baseScale: randomRange(0.75, 1.42),
        growRate: randomRange(2.0, 2.9),
        riseRate: 0.22,
        peakOpacity: randomRange(0.45, 0.62),
        initWarmth: randomRange(0.18, 0.45),
        coolRate: 3.8,
        dustMix: 1.0,
      });
    }
    posScaleAttr.needsUpdate = true;
    stateAttr.needsUpdate = true;
  };

  const hideAll = () => {
    smokeSprite.visible = false;
  };

  const update = (dt: number, blastWind: number, showSmoke: boolean) => {
    smokeSprite.visible = showSmoke;
    let dirty = false;
    for (let i = 0; i < SMOKE_PUFF_COUNT; i++) {
      const puff = smokePuffs[i];
      if (!puff?.active) continue;
      dirty = true;
      puff.life -= dt;
      if (puff.life <= 0) {
        puff.active = false;
        writeSlot(i, 0, -100, 0, 0, 0, 0, 0);
        continue;
      }
      const p = 1.0 - puff.life / puff.maxLife;
      puff.vel.multiplyScalar(1 - 1.45 * dt);
      puff.vel.y += puff.riseRate * dt;
      puff.vel.x += (0.32 + blastWind * 0.55) * dt;
      puff.pos.addScaledVector(puff.vel, dt);
      const sc = puff.baseScale * (0.62 + p * puff.growRate);
      const env = Math.min(1.0, p * 8.5) * (1.0 - p) ** 1.15;
      const op = env * puff.peakOpacity;
      const warm = Math.max(0, puff.initWarmth - p * puff.coolRate);
      writeSlot(i, puff.pos.x, puff.pos.y, puff.pos.z, sc, op, warm, puff.dustMix);
    }
    if (dirty) {
      posScaleAttr.needsUpdate = true;
      stateAttr.needsUpdate = true;
    }
  };

  return {
    spawnTankShockDust,
    spawnArtilleryPlumes,
    spawnMuzzleSmokePlumes,
    hideAll,
    update,
  };
}
