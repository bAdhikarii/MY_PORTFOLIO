import type { DisposableBag } from '@engine/core/disposable';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  exp,
  Fn,
  float,
  hash,
  instancedArray,
  instanceIndex,
  length,
  mix,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { SNOW_PARTICLE_COUNT } from '../config/constants';
import { sampleTerrainHeight, SLAB_CENTER_Z } from '../geometry/slab-math';
import type { ShudderableSpruceTree } from '../geometry/spruce-forest';
import type { SharedRiverUniforms } from '../types';

interface SnowCascadeParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  baseScale: number;
  life: number;
  maxLife: number;
}

export interface SnowfallSystem {
  snowLayerGroup: THREE.Group;
  spawnTreeSnowCascade: (tree: ShudderableSpruceTree, count: number, strength?: number) => void;
  update: (
    simDt: number,
    currentWaterY: number,
    windVec: THREE.Vector3,
    renderer: THREE.WebGPURenderer,
  ) => void;
}

export function createSnowfallSystem(
  scene: THREE.Scene,
  renderer: THREE.WebGPURenderer,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): SnowfallSystem {
  const {
    uTime,
    uDt,
    uSnowTint,
    uSnowSpeed,
    uLanternColor,
    uLanternPos,
    uPierLanternPos,
    uLanternStrength,
    uWindVec,
  } = uniforms;

  const snowLayerGroup = new THREE.Group();
  scene.add(snowLayerGroup);

  const CASCADE_POOL_SIZE = 400;
  const cascadeGeo = disposables.track(new THREE.IcosahedronGeometry(0.013, 0));
  const cascadeMat = disposables.track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.9,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
    }),
  );
  {
    const wp = positionWorld;
    const warm1 = exp(length(wp.sub(uLanternPos)).mul(-0.55));
    const warm2 = exp(length(wp.sub(uPierLanternPos)).mul(-0.55));
    const warm = warm1.add(warm2).mul(uLanternStrength);
    cascadeMat.colorNode = mix(
      uSnowTint.mul(1.06),
      uLanternColor.mul(1.45),
      clamp(warm.mul(0.55), float(0), float(0.65)),
    );
  }
  const cascadeMesh = new THREE.InstancedMesh(cascadeGeo, cascadeMat, CASCADE_POOL_SIZE);
  cascadeMesh.frustumCulled = false;
  const cascadeDummy = new THREE.Object3D();
  cascadeDummy.scale.setScalar(0);
  cascadeDummy.updateMatrix();
  for (let i = 0; i < CASCADE_POOL_SIZE; i++) {
    cascadeMesh.setMatrixAt(i, cascadeDummy.matrix);
  }
  cascadeMesh.instanceMatrix.needsUpdate = true;
  snowLayerGroup.add(cascadeMesh);

  const cascadeParticles: SnowCascadeParticle[] = Array.from({ length: CASCADE_POOL_SIZE }, () => ({
    active: false,
    pos: new THREE.Vector3(0, -10, 0),
    vel: new THREE.Vector3(),
    rot: new THREE.Euler(),
    rotVel: new THREE.Vector3(),
    baseScale: 1,
    life: 0,
    maxLife: 2,
  }));
  let cascadeCursor = 0;

  const spawnTreeSnowCascade = (tree: ShudderableSpruceTree, count: number, strength = 1.0) => {
    tree.shudderAmp = Math.max(tree.shudderAmp, strength);
    tree.shudderTimer = 0;
    tree.shudderAxis = (Math.random() - 0.5) * 1.4 + 0.5;

    for (let i = 0; i < count; i++) {
      const p = cascadeParticles[cascadeCursor % CASCADE_POOL_SIZE];
      cascadeCursor += 1;
      if (!p) continue;
      const isCrownBurst = i < count * 0.35;
      const hFrac = isCrownBurst ? 0.84 + Math.random() * 0.16 : 0.24 + Math.random() * 0.64;
      const maxR = isCrownBurst ? 0.42 : tree.baseRadius * (1 - hFrac * 0.72) * 0.94;
      const rad = maxR * (0.18 + Math.sqrt(Math.random()) * 0.82);
      const ang = Math.random() * Math.PI * 2;

      p.active = true;
      p.pos.set(
        (isCrownBurst ? tree.perchPointWorld.x : tree.origin.x) + Math.cos(ang) * rad,
        tree.origin.y + tree.height * hFrac,
        (isCrownBurst ? tree.perchPointWorld.z : tree.origin.z) + Math.sin(ang) * rad,
      );
      const outwardSpeed = (0.35 + Math.random() * 0.75) * strength;
      p.vel.set(
        Math.cos(ang) * outwardSpeed + (Math.random() - 0.5) * 0.35,
        0.15 + Math.random() * 0.55 * strength,
        Math.sin(ang) * outwardSpeed + (Math.random() - 0.5) * 0.35,
      );
      p.rot.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
      p.rotVel.set(
        (Math.random() - 0.5) * 5.2,
        (Math.random() - 0.5) * 5.2,
        (Math.random() - 0.5) * 5.2,
      );
      p.baseScale = 0.45 + Math.random() * 0.95;
      p.life = 0;
      p.maxLife = 2.1 + Math.random() * 1.4;
    }
  };

  const snowPosBuffer = instancedArray(SNOW_PARTICLE_COUNT, 'vec3');
  const snowSeedBuffer = instancedArray(SNOW_PARTICLE_COUNT, 'vec3');

  const computeSnowInit = Fn(() => {
    const pos = snowPosBuffer.element(instanceIndex);
    const seed = snowSeedBuffer.element(instanceIndex);
    const h1 = hash(instanceIndex);
    const h2 = hash(instanceIndex.add(104729));
    const h3 = hash(instanceIndex.add(224737));
    const h4 = hash(instanceIndex.add(350377));

    const x = h1.sub(0.5).mul(12.6);
    const y = h2.mul(6.4).add(0.04);
    const z = h3.sub(0.5).mul(12.2).add(float(SLAB_CENTER_Z));
    pos.assign(vec3(x, y, z));
    seed.assign(
      vec3(h4.mul(6.28318), float(0.52).add(h1.mul(0.82)), float(0.42).add(h2.mul(0.95))),
    );
  })().compute(SNOW_PARTICLE_COUNT);

  const computeSnowUpdate = Fn(() => {
    const pos = snowPosBuffer.element(instanceIndex);
    const seed = snowSeedBuffer.element(instanceIndex);
    const dt = uDt.mul(uSnowSpeed);
    const phase = seed.x;
    const speedMul = seed.y;

    const swirlX = sin(uTime.mul(1.05).add(pos.y.mul(0.78)).add(phase)).mul(0.32);
    const swirlZ = cos(uTime.mul(0.9).add(pos.x.mul(0.65)).add(phase.mul(1.2))).mul(0.32);

    const next = pos.add(
      vec3(uWindVec.x.add(swirlX), float(-0.74), uWindVec.z.add(swirlZ)).mul(speedMul).mul(dt),
    );
    const wrappedX = next.x.add(6.3).mod(12.6).add(12.6).mod(12.6).sub(6.3);
    const wrappedY = next.y.mod(6.4).add(6.4).mod(6.4);
    const zLocal = next.z.sub(float(SLAB_CENTER_Z));
    const wrappedZ = zLocal
      .add(6.1)
      .mod(12.2)
      .add(12.2)
      .mod(12.2)
      .sub(6.1)
      .add(float(SLAB_CENTER_Z));
    pos.assign(vec3(wrappedX, wrappedY, wrappedZ));
  })().compute(SNOW_PARTICLE_COUNT);

  const snowMat = disposables.track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const p = snowPosBuffer.element(instanceIndex);
    const s = snowSeedBuffer.element(instanceIndex);
    const radial = length(uv().sub(0.5)).mul(2);
    const discRaw = smoothstep(float(0.18), float(1.0), radial).oneMinus();
    const disc = pow(discRaw, float(1.12));

    const warm1 = exp(length(p.sub(uLanternPos)).mul(-0.72));
    const warm2 = exp(length(p.sub(uPierLanternPos)).mul(-0.76));
    const warm3 = exp(length(p.sub(vec3(-3.65, 1.35, -1.55))).mul(-0.68));
    const warmCatch = warm1.add(warm2.mul(0.92)).add(warm3.mul(0.85)).mul(uLanternStrength);

    const fadeX = smoothstep(float(4.2), float(6.25), abs(p.x)).oneMinus();
    const fadeZ = smoothstep(
      float(4.0),
      float(6.05),
      abs(p.z.sub(float(SLAB_CENTER_Z))),
    ).oneMinus();
    const fadeY = smoothstep(float(0.04), float(0.32), p.y).mul(
      smoothstep(float(3.8), float(6.2), p.y).oneMinus(),
    );
    const camDist = length(cameraPosition.sub(p));
    const camNearFade = smoothstep(float(2.2), float(5.4), camDist);
    const closeUpScale = smoothstep(float(5.0), float(16.0), camDist).mul(0.36).add(0.64);
    const closeUpAlpha = mix(
      float(0.62),
      float(0.92),
      smoothstep(float(6.5), float(16.5), camDist),
    );

    const flakeVis = smoothstep(float(0.06), float(0.32), hash(instanceIndex.add(9187)));
    const litAirBoost = mix(
      float(0.72),
      float(1.0),
      clamp(warmCatch.mul(1.15), float(0), float(1)),
    );

    snowMat.positionNode = p;
    snowMat.scaleNode = s.z
      .mul(0.038)
      .mul(closeUpScale)
      .mul(mix(float(1.0), float(1.2), clamp(warmCatch, float(0), float(1))));
    snowMat.colorNode = mix(
      uSnowTint.mul(1.12),
      uLanternColor.mul(1.42),
      clamp(warmCatch, float(0), float(0.85)),
    );
    snowMat.opacityNode = disc
      .mul(fadeX)
      .mul(fadeZ)
      .mul(fadeY)
      .mul(camNearFade)
      .mul(flakeVis)
      .mul(litAirBoost)
      .mul(closeUpAlpha);
  }

  const snowSprites = new THREE.Sprite(snowMat);
  snowSprites.count = SNOW_PARTICLE_COUNT;
  snowSprites.frustumCulled = false;
  snowSprites.renderOrder = 12;
  snowLayerGroup.add(snowSprites);

  renderer.compute(computeSnowInit);

  const update = (
    simDt: number,
    currentWaterY: number,
    windVec: THREE.Vector3,
    activeRenderer: THREE.WebGPURenderer,
  ) => {
    let cascadeDirty = false;
    for (let i = 0; i < CASCADE_POOL_SIZE; i++) {
      const p = cascadeParticles[i];
      if (!p?.active) continue;
      cascadeDirty = true;
      if (simDt > 0) {
        p.life += simDt;
        p.vel.y -= 2.35 * simDt;
        p.vel.x += (windVec.x * 0.85 - p.vel.x * 1.15) * simDt;
        p.vel.z += (windVec.z * 0.85 - p.vel.z * 1.15) * simDt;
        p.pos.addScaledVector(p.vel, simDt);
        p.rot.x += p.rotVel.x * simDt;
        p.rot.y += p.rotVel.y * simDt;
        p.rot.z += p.rotVel.z * simDt;
      }
      const floorY = Math.max(currentWaterY, sampleTerrainHeight(p.pos.x, p.pos.z));
      if (p.life >= p.maxLife || p.pos.y <= floorY - 0.02) {
        p.active = false;
        cascadeDummy.scale.setScalar(0);
      } else {
        const lifeFrac = p.life / p.maxLife;
        const fadeOut = lifeFrac > 0.68 ? 1 - (lifeFrac - 0.68) / 0.32 : 1.0;
        const sc = p.baseScale * Math.max(0, fadeOut);
        cascadeDummy.position.copy(p.pos);
        cascadeDummy.rotation.copy(p.rot);
        cascadeDummy.scale.set(sc * 1.15, sc * 0.78, sc);
      }
      cascadeDummy.updateMatrix();
      cascadeMesh.setMatrixAt(i, cascadeDummy.matrix);
    }
    if (cascadeDirty) {
      cascadeMesh.instanceMatrix.needsUpdate = true;
    }

    if (simDt > 0) {
      activeRenderer.compute(computeSnowUpdate);
    }
  };

  return {
    snowLayerGroup,
    spawnTreeSnowCascade,
    update,
  };
}
