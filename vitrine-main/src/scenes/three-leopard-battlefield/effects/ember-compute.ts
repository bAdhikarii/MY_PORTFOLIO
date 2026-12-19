import type { DisposableBag } from '@engine/core/disposable';
import {
  abs,
  cameraPosition,
  cos,
  Fn,
  float,
  hash,
  instancedArray,
  instanceIndex,
  length,
  mix,
  sin,
  smoothstep,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import {
  DRUM_X,
  DRUM_Z,
  EMBER_PARTICLE_COUNT,
  SLAB_HALF_X,
  SLAB_HALF_Z,
} from '../config/constants';
import type { SceneSharedUniforms } from '../types';

export interface EmberComputeHandle {
  setVisible: (visible: boolean) => void;
  update: (dt: number, active: boolean) => void;
}

export function createEmberComputeSystem(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): EmberComputeHandle {
  const { uTime, uDt, uFireStrength } = uniforms;

  const emberPosBuffer = instancedArray(EMBER_PARTICLE_COUNT, 'vec4');
  const emberSeedBuffer = instancedArray(EMBER_PARTICLE_COUNT, 'vec3');

  const computeEmbersInit = Fn(() => {
    const pos = emberPosBuffer.element(instanceIndex);
    const seed = emberSeedBuffer.element(instanceIndex);
    const h1 = hash(instanceIndex);
    const h2 = hash(instanceIndex.add(91813));
    const h3 = hash(instanceIndex.add(213491));
    const h4 = hash(instanceIndex.add(374921));

    const isDrumEmber = h4.lessThan(float(0.32));
    const isRuinEmber = h4.greaterThanEqual(float(0.32)).and(h4.lessThan(float(0.58)));

    const spreadAngle = h1.mul(6.28318);
    const spreadRad = h2.mul(0.85);
    const drumX0 = float(DRUM_X).add(cos(spreadAngle).mul(spreadRad));
    const drumZ0 = float(DRUM_Z).add(sin(spreadAngle).mul(spreadRad));
    const ruinX0 = float(-3.42).add(cos(spreadAngle).mul(spreadRad.mul(1.8)));
    const ruinZ0 = float(-3.22).add(sin(spreadAngle).mul(spreadRad.mul(1.8)));

    const wideX = h1.sub(0.5).mul(11.4);
    const wideZ = h2.sub(0.5).mul(11.0);
    const y = h3.mul(5.2).add(0.15);

    const x = isDrumEmber.select(drumX0, isRuinEmber.select(ruinX0, wideX));
    const z = isDrumEmber.select(drumZ0, isRuinEmber.select(ruinZ0, wideZ));

    pos.assign(vec4(x, y, z, h4));
    seed.assign(
      vec3(h1.mul(6.28318), float(0.45).add(h2.mul(0.95)), float(0.48).add(h3.mul(0.88))),
    );
  })().compute(EMBER_PARTICLE_COUNT);

  const computeEmbersUpdate = Fn(() => {
    const pos = emberPosBuffer.element(instanceIndex);
    const seed = emberSeedBuffer.element(instanceIndex);
    const dt = uDt;
    const phase = seed.x;
    const spd = seed.y;
    const kind = pos.w;

    const isEmber = kind.lessThan(float(0.58));
    const riseVel = isEmber.select(float(0.76).mul(spd), float(0.22).mul(spd));
    const windDriftX = float(0.74).add(pos.y.mul(0.22));
    const windDriftZ = float(0.26).sub(pos.y.mul(0.08));
    const swirlX = sin(uTime.mul(1.6).add(pos.y.mul(1.5)).add(phase))
      .mul(0.56)
      .add(windDriftX);
    const swirlZ = cos(uTime.mul(1.3).add(pos.x.mul(1.1)).add(phase.mul(1.4)))
      .mul(0.52)
      .add(windDriftZ);

    const nx = pos.x.add(swirlX.mul(dt));
    const ny = pos.y.add(riseVel.mul(dt));
    const nz = pos.z.add(swirlZ.mul(dt));

    const wrapped = ny.greaterThan(float(4.8)).or(abs(nx).greaterThan(float(SLAB_HALF_X - 0.3)));
    const h1 = sin(phase.mul(12.9898).add(uTime.mul(7.3)))
      .mul(0.5)
      .add(0.5);
    const h2 = cos(phase.mul(78.233).sub(uTime.mul(11.1)))
      .mul(0.5)
      .add(0.5);
    const a = h1.mul(6.28318);
    const r = h2.mul(0.38);

    const isDrum = kind.lessThan(float(0.32));
    const rx = isDrum.select(
      float(DRUM_X).add(cos(a).mul(r)),
      isEmber.select(float(-3.42).add(cos(a).mul(r.mul(2.1))), h1.sub(0.5).mul(11.4)),
    );
    const rz = isDrum.select(
      float(DRUM_Z).add(sin(a).mul(r)),
      isEmber.select(float(-3.22).add(sin(a).mul(r.mul(2.1))), h2.sub(0.5).mul(11.0)),
    );
    const ry = isDrum.select(float(0.86), float(0.24));

    const outX = wrapped.select(rx, nx);
    const outY = wrapped.select(ry, ny);
    const outZ = wrapped.select(rz, nz);
    pos.assign(vec4(outX, outY, outZ, kind));
  })().compute(EMBER_PARTICLE_COUNT);

  const emberMat = disposables.track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  {
    const p4 = emberPosBuffer.element(instanceIndex);
    const p = p4.xyz;
    const kind = p4.w;
    const s = emberSeedBuffer.element(instanceIndex);

    const radial = length(uv().sub(0.5)).mul(2.0);
    const disc = smoothstep(float(0.12), float(1.0), radial).oneMinus();
    const isEmber = kind.lessThan(float(0.58));

    const fadeX = smoothstep(float(SLAB_HALF_X - 0.2), float(SLAB_HALF_X - 1.9), abs(p.x));
    const fadeZ = smoothstep(float(SLAB_HALF_Z - 0.2), float(SLAB_HALF_Z - 1.9), abs(p.z));
    const fadeY = smoothstep(float(0.12), float(0.52), p.y).mul(
      smoothstep(float(2.85), float(5.35), p.y).oneMinus(),
    );
    const camNearFade = smoothstep(float(1.6), float(4.2), length(cameraPosition.sub(p)));

    const vis = mix(float(0.48), float(1.0), hash(instanceIndex.add(7321)));

    const heightCool = smoothstep(float(0.85), float(3.8), p.y);
    const flicker = sin(uTime.mul(8.5).add(s.x.mul(5.0)))
      .mul(0.32)
      .add(0.78);
    const hotEmber = vec3(4.2, 1.35, 0.16);
    const coolCrimson = vec3(1.85, 0.24, 0.04);
    const emberCol = mix(hotEmber, coolCrimson, heightCool).mul(flicker).mul(uFireStrength);
    const ashCol = vec3(0.32, 0.36, 0.42);

    emberMat.positionNode = p;
    emberMat.scaleNode = s.z.mul(isEmber.select(float(0.03), float(0.032)));
    emberMat.colorNode = isEmber.select(emberCol, ashCol);
    emberMat.opacityNode = disc
      .mul(fadeX)
      .mul(fadeZ)
      .mul(fadeY)
      .mul(camNearFade)
      .mul(vis)
      .mul(isEmber.select(float(0.88), float(0.24)));
  }

  const emberSprites = new THREE.Sprite(emberMat);
  emberSprites.count = EMBER_PARTICLE_COUNT;
  emberSprites.frustumCulled = false;
  emberSprites.renderOrder = 16;
  scene.add(emberSprites);

  renderer.compute(computeEmbersInit);

  return {
    setVisible: (visible) => {
      emberSprites.visible = visible;
    },
    update: (dt, active) => {
      if (dt > 0 && active) {
        renderer.compute(computeEmbersUpdate);
      }
    },
  };
}
