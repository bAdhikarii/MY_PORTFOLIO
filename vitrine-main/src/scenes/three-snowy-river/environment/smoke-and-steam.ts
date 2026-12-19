import type { DisposableBag } from '@engine/core/disposable';
import {
  clamp,
  cos,
  exp,
  float,
  length,
  mix,
  mx_fractal_noise_float,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { SharedRiverUniforms } from '../types';

export interface SmokeAndSteamSystem {
  smokeLayerGroup: THREE.Group;
  update: (
    elapsed: number,
    worldSteamOrigin: THREE.Vector3,
    worldChimneyTop: THREE.Vector3,
    windVec: THREE.Vector3,
  ) => void;
}

export function createSmokeAndSteamSystem(
  scene: THREE.Scene,
  uniforms: SharedRiverUniforms,
  disposables: DisposableBag,
): SmokeAndSteamSystem {
  const { uTime, uMistDensity, uLanternColor, uLanternStrength } = uniforms;

  const smokeLayerGroup = new THREE.Group();
  scene.add(smokeLayerGroup);

  const steamWisps: {
    sprite: THREE.Sprite;
    phase: number;
    uOpacity: ReturnType<typeof uniform>;
  }[] = [];
  for (let i = 0; i < 6; i++) {
    const uSteamOp = uniform(0.24);
    const wispMat = disposables.track(
      new THREE.SpriteNodeMaterial({
        transparent: true,
        depthWrite: false,
      }),
    );
    const p = uv();
    const d = length(p.sub(0.5)).mul(2);
    const soft = pow(clamp(float(1.0).sub(d), float(0), float(1)), float(2.2));
    wispMat.colorNode = vec3(0.96, 0.9, 0.8);
    wispMat.opacityNode = soft.mul(uSteamOp).mul(uMistDensity);

    const sp = new THREE.Sprite(wispMat);
    sp.scale.set(0.15, 0.15, 1);
    sp.renderOrder = 10;
    smokeLayerGroup.add(sp);
    steamWisps.push({ sprite: sp, phase: i / 6, uOpacity: uSteamOp });
  }

  const CHIMNEY_SMOKE_COUNT = 14;
  const chimneySmokeWisps: {
    sprite: THREE.Sprite;
    phase: number;
    seed: number;
    uOpacity: ReturnType<typeof uniform>;
    uLife: ReturnType<typeof uniform>;
  }[] = [];
  for (let i = 0; i < CHIMNEY_SMOKE_COUNT; i++) {
    const uSmokeOp = uniform(0.16);
    const uSmokeLife = uniform(0.0);
    // Keep per-wisp seed and spin rate as uniforms so all 14 wisps share one compiled WGSL pipeline.
    const puffSeed = uniform(i * 7.31 + 1.4);
    const rotRate = uniform(i % 2 === 0 ? 1.45 : -1.35);
    const smokeMat = disposables.track(
      new THREE.SpriteNodeMaterial({
        transparent: true,
        depthWrite: false,
      }),
    );
    const centered = uv().sub(0.5);
    const rotAng = puffSeed.mul(0.85).add(uSmokeLife.mul(rotRate));
    const rc = cos(rotAng);
    const rs = sin(rotAng);
    const rotP = vec2(
      centered.x.mul(rc).sub(centered.y.mul(rs)),
      centered.x.mul(rs).add(centered.y.mul(rc)),
    );
    const warpX = sin(rotP.y.mul(7.2).sub(uTime.mul(1.1)).add(puffSeed)).mul(0.09);
    const warpY = cos(rotP.x.mul(6.8).add(uTime.mul(0.9)).sub(puffSeed)).mul(0.09);
    const warpedP = rotP.add(vec2(warpX, warpY));
    const radial = length(warpedP).mul(2.0);
    const fbmDensity = mx_fractal_noise_float(
      vec3(
        warpedP.x.mul(4.8).add(puffSeed),
        warpedP.y.mul(4.8).sub(uTime.mul(0.55)),
        uSmokeLife.mul(1.8).add(puffSeed.mul(0.2)),
      ),
      2,
      2.05,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const edgeMask = smoothstep(float(0.14), float(1.0), radial).oneMinus();
    const erosion = smoothstep(
      mix(float(0.24), float(0.48), uSmokeLife),
      float(0.82),
      fbmDensity.mul(edgeMask).add(edgeMask.mul(0.38)),
    );
    const warmBase = exp(uSmokeLife.mul(-5.2));
    const litShade = mix(
      vec3(0.44, 0.5, 0.58),
      vec3(0.84, 0.89, 0.96),
      clamp(fbmDensity.mul(1.15), float(0), float(1)),
    );
    smokeMat.colorNode = mix(
      litShade,
      uLanternColor.mul(0.85),
      warmBase.mul(0.26).mul(uLanternStrength),
    );
    smokeMat.opacityNode = edgeMask.mul(erosion).mul(uSmokeOp);

    const sp = new THREE.Sprite(smokeMat);
    sp.scale.set(0.16, 0.16, 1);
    sp.renderOrder = 11;
    smokeLayerGroup.add(sp);
    chimneySmokeWisps.push({
      sprite: sp,
      phase: i / CHIMNEY_SMOKE_COUNT,
      seed: i * 1.97 + 0.6,
      uOpacity: uSmokeOp,
      uLife: uSmokeLife,
    });
  }

  const update = (
    elapsed: number,
    worldSteamOrigin: THREE.Vector3,
    worldChimneyTop: THREE.Vector3,
    windVec: THREE.Vector3,
  ) => {
    for (const wisp of steamWisps) {
      const life = (elapsed * 0.42 + wisp.phase) % 1;
      const rise = life * 0.46;
      const driftX = Math.sin(elapsed * 1.4 + wisp.phase * 6.28) * 0.055 * life;
      const driftZ = Math.cos(elapsed * 1.1 + wisp.phase * 6.28) * 0.045 * life;
      wisp.sprite.position.set(
        worldSteamOrigin.x + driftX,
        worldSteamOrigin.y + rise,
        worldSteamOrigin.z + driftZ,
      );
      const sc = 0.09 + life * 0.2;
      wisp.sprite.scale.set(sc, sc, 1);
      wisp.uOpacity.value = Math.sin(life * Math.PI) * 0.36;
    }

    for (const wisp of chimneySmokeWisps) {
      const life = (elapsed * 0.165 + wisp.phase) % 1;
      const rise = life ** 0.84 * 2.28;
      const bend = life * life;
      const curlAmp = 0.035 + life * 0.24;
      const curlAngle = elapsed * 1.15 + wisp.seed * 2.4 + life * 4.4;
      const windDriftX = (windVec.x * 1.45 + 0.46) * bend + Math.cos(curlAngle) * curlAmp;
      const windDriftZ = (windVec.z * 1.45 - 0.18) * bend + Math.sin(curlAngle) * curlAmp;
      wisp.sprite.position.set(
        worldChimneyTop.x + windDriftX,
        worldChimneyTop.y + 0.03 + rise,
        worldChimneyTop.z + windDriftZ,
      );
      const sc = 0.15 + life ** 0.76 * 0.86;
      wisp.sprite.scale.set(sc * (0.95 + Math.sin(wisp.seed) * 0.12), sc * 1.08, 1);
      wisp.uLife.value = life;
      const fadeIn = Math.min(1, life * 6.5);
      const fadeOut = (1 - life) ** 1.4;
      wisp.uOpacity.value = fadeIn * fadeOut * 0.3;
    }
  };

  return { smokeLayerGroup, update };
}
