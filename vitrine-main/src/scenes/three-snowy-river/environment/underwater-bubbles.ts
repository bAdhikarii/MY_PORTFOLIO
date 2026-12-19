import type { DisposableBag } from '@engine/core/disposable';
import {
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalize,
  normalWorld,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { SharedRiverUniforms } from '../types';
import type { RiverWaterState } from './river-water';

interface UnderwaterBubble {
  active: boolean;
  delay: number;
  originX: number;
  originZ: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  riseSpeed: number;
  wobblePhase: number;
  wobbleFreq: number;
  wobbleAmp: number;
  popStrength: number;
}

interface BubblePopRing {
  active: boolean;
  age: number;
  maxAge: number;
  startRadius: number;
  endRadius: number;
  mesh: THREE.Mesh;
  uAlpha: THREE.UniformNode<'float'>;
}

interface RiverbedBubbleVent {
  x: number;
  z: number;
  startY: number;
  cooldown: number;
  minInterval: number;
  maxInterval: number;
  minCount: number;
  maxCount: number;
}

export interface UnderwaterBubblesSystem {
  spawnBubbleChain: (
    x: number,
    startY: number,
    z: number,
    count: number,
    spread?: number,
    baseRadius?: number,
  ) => void;
  update: (simDt: number, elapsed: number, waterState: RiverWaterState) => void;
}

export function createUnderwaterBubblesSystem(
  waterLayerGroup: THREE.Group,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
  getWaterState: () => RiverWaterState,
): UnderwaterBubblesSystem {
  const {
    uLanternColor,
    uLanternPos,
    uPierLanternPos,
    uLanternStrength,
    uWaterLevel,
    uWaterShallow,
    bubbleRippleUniforms,
  } = uniforms;

  const BUBBLE_POOL_SIZE = 44;
  const bubbleGeo = disposables.track(new THREE.SphereGeometry(1, 12, 10));
  const bubbleMat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const wp = positionWorld;
    const nw = normalize(normalWorld);
    const viewDirB = normalize(cameraPosition.sub(wp));
    const ndotv = clamp(dot(nw, viewDirB), float(0.0), float(1.0));
    const fresnelB = pow(float(1.0).sub(ndotv), float(2.15));

    const moonDirB = normalize(vec3(-7.5, 12.6, 7.2));
    const halfMoonB = normalize(moonDirB.add(viewDirB));
    const moonSpecB = pow(max(dot(nw, halfMoonB), float(0.0)), float(42.0));

    const l1B = exp(length(wp.sub(uLanternPos)).mul(-0.46));
    const l2B = exp(length(wp.sub(uPierLanternPos)).mul(-0.5));
    const warmCatchB = clamp(l1B.add(l2B.mul(0.85)).mul(uLanternStrength), float(0.0), float(1.0));
    const depthFadeB = exp(max(uWaterLevel.sub(wp.y), float(0.0)).negate().mul(0.48));

    const baseBubbleCol = mix(
      uWaterShallow.mul(1.38),
      vec3(0.86, 0.97, 0.99),
      clamp(fresnelB.mul(0.84).add(0.28), float(0.0), float(1.0)),
    );
    bubbleMat.colorNode = mix(baseBubbleCol, uLanternColor.mul(1.32), warmCatchB.mul(0.4))
      .mul(mix(float(0.72), float(1.16), depthFadeB))
      .add(vec3(0.96, 0.99, 1.0).mul(moonSpecB).mul(0.92));

    bubbleMat.opacityNode = clamp(
      float(0.2)
        .add(fresnelB.mul(0.7))
        .add(moonSpecB.mul(0.45))
        .mul(mix(float(0.68), float(1.0), depthFadeB)),
      float(0.18),
      float(0.92),
    );
  }

  const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, BUBBLE_POOL_SIZE);
  bubbleMesh.frustumCulled = false;
  bubbleMesh.renderOrder = 1;
  disposables.add(() => bubbleMesh.dispose());
  const bubbleDummy = new THREE.Object3D();
  bubbleDummy.scale.setScalar(0);
  bubbleDummy.updateMatrix();
  for (let i = 0; i < BUBBLE_POOL_SIZE; i++) {
    bubbleMesh.setMatrixAt(i, bubbleDummy.matrix);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;
  waterLayerGroup.add(bubbleMesh);

  const underwaterBubbles: UnderwaterBubble[] = Array.from({ length: BUBBLE_POOL_SIZE }, () => ({
    active: false,
    delay: 0,
    originX: 0,
    originZ: 0,
    x: 0,
    y: -5,
    z: 0,
    radius: 0.018,
    riseSpeed: 0.42,
    wobblePhase: 0,
    wobbleFreq: 3.4,
    wobbleAmp: 0.022,
    popStrength: 0.7,
  }));
  let bubbleCursor = 0;

  const BUBBLE_POP_POOL_SIZE = 12;
  const popRingGeo = disposables.track(new THREE.PlaneGeometry(2, 2));
  popRingGeo.rotateX(-Math.PI / 2);
  const bubblePopRings: BubblePopRing[] = Array.from({ length: BUBBLE_POP_POOL_SIZE }, () => {
    const uAlpha = uniform(0);
    const mat = disposables.track(
      new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
      }),
    );
    const wp = positionWorld;
    const pCentered = uv().sub(0.5).mul(2.0);
    const rNorm = length(pCentered);
    const outerCrest = exp(pow(rNorm.sub(0.76).div(0.085), float(2.0)).negate());
    const innerEcho = exp(pow(rNorm.sub(0.48).div(0.095), float(2.0)).negate()).mul(0.36);
    const edgeFade = smoothstep(float(0.86), float(1.0), rNorm).oneMinus();
    const radialWave = outerCrest.add(innerEcho).mul(edgeFade);

    const l1 = exp(length(wp.sub(uLanternPos)).mul(-0.48));
    const l2 = exp(length(wp.sub(uPierLanternPos)).mul(-0.52));
    const warm = clamp(l1.add(l2.mul(0.8)).mul(uLanternStrength), float(0.0), float(1.0));
    mat.colorNode = mix(vec3(0.74, 0.94, 0.98), uLanternColor.mul(1.26), warm.mul(0.52));
    mat.opacityNode = radialWave.mul(uAlpha);
    const mesh = new THREE.Mesh(popRingGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 5;
    waterLayerGroup.add(mesh);
    return {
      active: false,
      age: 0,
      maxAge: 0.56,
      startRadius: 0.022,
      endRadius: 0.135,
      mesh,
      uAlpha,
    };
  });

  let bubbleRippleCursor = 0;
  let bubblePopCursor = 0;
  let lastPopRingTime = -10;

  const riverbedBubbleVents: RiverbedBubbleVent[] = [
    {
      x: 4.02,
      z: 3.82,
      startY: -1.12,
      cooldown: 0.45,
      minInterval: 4.4,
      maxInterval: 7.8,
      minCount: 3,
      maxCount: 5,
    },
    {
      x: -0.32,
      z: 2.38,
      startY: -0.96,
      cooldown: 1.85,
      minInterval: 5.0,
      maxInterval: 8.6,
      minCount: 3,
      maxCount: 4,
    },
    {
      x: 1.42,
      z: 5.38,
      startY: -1.35,
      cooldown: 3.1,
      minInterval: 5.2,
      maxInterval: 9.2,
      minCount: 3,
      maxCount: 5,
    },
    {
      x: -2.08,
      z: 4.18,
      startY: -1.18,
      cooldown: 4.4,
      minInterval: 5.8,
      maxInterval: 9.8,
      minCount: 2,
      maxCount: 4,
    },
    {
      x: 0.85,
      z: 1.72,
      startY: -0.84,
      cooldown: 5.7,
      minInterval: 5.5,
      maxInterval: 9.4,
      minCount: 2,
      maxCount: 4,
    },
  ];

  const triggerBubbleRipple = (x: number, z: number, elapsed: number, strength = 0.72) => {
    const slot = bubbleRippleUniforms[bubbleRippleCursor % bubbleRippleUniforms.length];
    bubbleRippleCursor += 1;
    slot?.value.set(x, z, elapsed, strength);
  };

  const spawnBubblePopRing = (
    x: number,
    z: number,
    radius: number,
    strength: number,
    elapsed: number,
    waterState: RiverWaterState,
  ) => {
    triggerBubbleRipple(x, z, elapsed, strength);
    if (elapsed - lastPopRingTime < 0.11 || waterState.waterFill < 0.2) return;
    lastPopRingTime = elapsed;
    const ring = bubblePopRings[bubblePopCursor % BUBBLE_POP_POOL_SIZE];
    bubblePopCursor += 1;
    if (!ring) return;
    ring.active = true;
    ring.age = 0;
    ring.maxAge = 0.52 + Math.random() * 0.18;
    ring.startRadius = Math.max(0.024, radius * 1.45);
    ring.endRadius = 0.115 + radius * 2.4;
    ring.mesh.position.set(x, waterState.currentWaterY + 0.004, z);
    ring.mesh.scale.setScalar(ring.startRadius);
    ring.mesh.visible = true;
    ring.uAlpha.value = 0.24;
  };

  const spawnBubbleChain = (
    x: number,
    startY: number,
    z: number,
    count: number,
    spread = 0.045,
    baseRadius = 0.016,
  ) => {
    const { waterFill, currentWaterY } = getWaterState();
    if (waterFill < 0.45) return;
    const clampedY = Math.min(currentWaterY - 0.055, startY);
    if (clampedY >= currentWaterY - 0.04) return;
    for (let i = 0; i < count; i++) {
      const b = underwaterBubbles[bubbleCursor % BUBBLE_POOL_SIZE];
      bubbleCursor += 1;
      if (!b) continue;
      const jitterX = (Math.random() - 0.5) * spread * 2;
      const jitterZ = (Math.random() - 0.5) * spread * 2;
      const r = baseRadius * (0.72 + Math.random() * 0.68);
      b.active = true;
      b.delay = i * (0.14 + Math.random() * 0.14);
      b.originX = x + jitterX;
      b.originZ = z + jitterZ;
      b.x = b.originX;
      b.y = clampedY - i * 0.018;
      b.z = b.originZ;
      b.radius = r;
      b.riseSpeed = 0.34 + r * 6.5 + Math.random() * 0.08;
      b.wobblePhase = Math.random() * Math.PI * 2;
      b.wobbleFreq = 2.8 + Math.random() * 1.8;
      b.wobbleAmp = 0.015 + Math.random() * 0.016;
      b.popStrength = i === 0 ? 0.78 : 0.46;
    }
  };

  const update = (simDt: number, elapsed: number, waterState: RiverWaterState) => {
    const { waterFill, currentWaterY } = waterState;

    if (simDt > 0 && waterFill > 0.55) {
      for (const vent of riverbedBubbleVents) {
        vent.cooldown -= simDt;
        if (vent.cooldown <= 0) {
          vent.cooldown = vent.minInterval + Math.random() * (vent.maxInterval - vent.minInterval);
          const cnt =
            vent.minCount + Math.floor(Math.random() * (vent.maxCount - vent.minCount + 1));
          spawnBubbleChain(vent.x, vent.startY, vent.z, cnt, 0.05, 0.017);
        }
      }
    }

    let bubblesDirty = false;
    for (let i = 0; i < BUBBLE_POOL_SIZE; i++) {
      const b = underwaterBubbles[i];
      if (!b?.active) continue;
      bubblesDirty = true;
      if (b.delay > 0) {
        if (simDt > 0) b.delay = Math.max(0, b.delay - simDt);
        bubbleDummy.scale.setScalar(0);
        bubbleDummy.updateMatrix();
        bubbleMesh.setMatrixAt(i, bubbleDummy.matrix);
        continue;
      }
      if (simDt > 0) {
        b.y += b.riseSpeed * simDt;
        b.wobblePhase += b.wobbleFreq * simDt;
        b.x = b.originX + Math.sin(b.wobblePhase) * b.wobbleAmp;
        b.z = b.originZ + Math.cos(b.wobblePhase * 0.86) * b.wobbleAmp;
      }
      if (waterFill < 0.08 || (simDt > 0 && b.y >= currentWaterY - 0.008)) {
        b.active = false;
        if (waterFill > 0.25) {
          spawnBubblePopRing(b.x, b.z, b.radius, b.popStrength, elapsed, waterState);
        }
        bubbleDummy.scale.setScalar(0);
      } else {
        const squash = Math.sin(b.wobblePhase * 1.9) * 0.09;
        const pressureGrow = 1 + Math.max(0, 1 + b.y * 0.45) * 0.12;
        const rx = b.radius * pressureGrow * (1.07 - squash * 0.5);
        const ry = b.radius * pressureGrow * (0.86 + squash);
        bubbleDummy.position.set(b.x, b.y, b.z);
        bubbleDummy.rotation.set(0, 0, 0);
        bubbleDummy.scale.set(rx, ry, rx);
      }
      bubbleDummy.updateMatrix();
      bubbleMesh.setMatrixAt(i, bubbleDummy.matrix);
    }
    if (bubblesDirty) {
      bubbleMesh.instanceMatrix.needsUpdate = true;
    }

    for (const ring of bubblePopRings) {
      if (!ring.active) continue;
      if (simDt > 0) {
        ring.age += simDt;
      }
      if (ring.age >= ring.maxAge) {
        ring.active = false;
        ring.mesh.visible = false;
        ring.uAlpha.value = 0;
      } else {
        const t = ring.age / ring.maxAge;
        const easeOut = 1 - (1 - t) * (1 - t);
        ring.mesh.position.y = currentWaterY + 0.004;
        const r = ring.startRadius + (ring.endRadius - ring.startRadius) * easeOut;
        ring.mesh.scale.setScalar(r);
        ring.uAlpha.value =
          Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5) *
          (1 - t) ** 1.75 *
          0.24 *
          THREE.MathUtils.smoothstep(waterFill, 0.12, 0.35);
      }
    }
  };

  return {
    spawnBubbleChain,
    update,
  };
}
