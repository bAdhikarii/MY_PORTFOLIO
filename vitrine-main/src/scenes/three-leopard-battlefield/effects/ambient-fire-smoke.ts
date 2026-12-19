import type { DisposableBag } from '@engine/core/disposable';
import { createVolumetricMistCloud } from '@engine/three/atmosphere';
import {
  abs,
  clamp,
  float,
  instancedBufferAttribute,
  instancedDynamicBufferAttribute,
  length,
  mix,
  mx_fractal_noise_float,
  pow,
  sin,
  smoothstep,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { DRUM_X, DRUM_Z, SIDEWALK_Y } from '../config/constants';
import type { LeopardBattlefieldParams, SceneSharedUniforms } from '../types';

interface FlamePlaneSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  rotY: number;
  phase: number;
  baseScale: number;
}

interface FireSmokeWispSpec {
  originX: number;
  originY: number;
  originZ: number;
  phase: number;
}

export interface AmbientFireSmokeHandle {
  setFireVisible: (visible: boolean) => void;
  setSmokeVisible: (visible: boolean) => void;
  update: (
    elapsed: number,
    params: LeopardBattlefieldParams,
    blastWind: number,
    fireVisMul: number,
    drumFlicker: number,
  ) => void;
}

export function createAmbientFireAndSmoke(
  scene: THREE.Scene,
  drumY: number,
  uniforms: SceneSharedUniforms,
  disposables: DisposableBag,
): AmbientFireSmokeHandle {
  const { uTime, uFireStrength, uMuzzlePos, uMuzzleFlash, uExplPos, uExplFlash } = uniforms;

  const flameSpecs: FlamePlaneSpec[] = [];
  const flamePhases: number[] = [];
  for (let i = 0; i < 4; i++) {
    flameSpecs.push({
      baseX: DRUM_X,
      baseY: drumY + 0.72,
      baseZ: DRUM_Z,
      rotY: (i / 4) * Math.PI,
      phase: i * 1.4,
      baseScale: 0.92 * (0.85 + (i % 2) * 0.22),
    });
    flamePhases.push(i * 1.7 + 0.4);
  }
  for (let i = 0; i < 3; i++) {
    flameSpecs.push({
      baseX: -3.42,
      baseY: SIDEWALK_Y + 0.12,
      baseZ: -3.22,
      rotY: (i / 3) * Math.PI + 0.35,
      phase: 6 + i * 1.9,
      baseScale: 0.82,
    });
    flamePhases.push(8.2 + i * 2.1);
  }

  const flamePhaseAttr = new THREE.InstancedBufferAttribute(new Float32Array(flamePhases), 1);
  const flameMat = disposables.track(
    new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  {
    const phaseOffset = instancedBufferAttribute<'float'>(flamePhaseAttr, 'float');
    const vUv = uv();
    const xCentered = vUv.x.sub(0.5).mul(2.0);
    const yNorm = vUv.y;
    const t = uTime.mul(4.8).add(phaseOffset);
    const sway = sin(yNorm.mul(5.5).sub(t)).mul(0.24).mul(yNorm);
    const turb = mx_fractal_noise_float(
      vec3(vUv.x.mul(3.4).add(sway), vUv.y.mul(4.2).sub(uTime.mul(3.6)), phaseOffset),
      2,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);

    const taper = mix(float(0.85), float(0.08), pow(yNorm, float(0.85)));
    const shape = smoothstep(taper, float(0.0), abs(xCentered.add(sway)));
    const vertEnv = smoothstep(float(0.0), float(0.18), yNorm).mul(
      smoothstep(float(0.28), float(1.0), yNorm).oneMinus(),
    );
    const intensity = clamp(shape.mul(vertEnv).mul(turb.mul(1.35).add(0.35)), float(0), float(1));

    const coreCol = mix(
      vec3(2.4, 0.42, 0.04),
      vec3(4.2, 2.5, 0.85),
      smoothstep(float(0.42), float(0.92), intensity.mul(float(1.0).sub(yNorm.mul(0.55)))),
    );
    flameMat.colorNode = coreCol.mul(uFireStrength);
    flameMat.opacityNode = intensity.mul(0.92);
  }

  const flameGeo = disposables.track(new THREE.PlaneGeometry(0.62, 1.05, 1, 1));
  flameGeo.translate(0, 0.52, 0);
  const flameMesh = new THREE.InstancedMesh(flameGeo, flameMat, flameSpecs.length);
  flameMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flameMesh.frustumCulled = false;
  flameMesh.renderOrder = 12;
  scene.add(flameMesh);

  // Halved mist layers (12 -> 6) with balanced opacity to cut transparent 3D noise overdraw in half.
  const fireSmokeCloud = createVolumetricMistCloud(disposables, {
    size: [5.4, 2.3, 4.8],
    layers: 6,
    color: '#232832',
    scatterColor: '#ff7d2e',
    scatterIntensity: 0.58,
    scatterOrigin: [DRUM_X, drumY + 1.1, DRUM_Z],
    scatterRadius: 4.5,
    opacity: 0.24,
    noiseScale: 0.82,
    drift: [0.22, 0.15, 0.08],
  });
  fireSmokeCloud.mesh.position.set(0.15, 1.85, -1.55);
  scene.add(fireSmokeCloud.mesh);

  const WISP_COUNT = 10;
  const wispSpecs: FireSmokeWispSpec[] = [];
  for (let i = 0; i < WISP_COUNT; i++) {
    const isDrumSmoke = i < 6;
    wispSpecs.push({
      originX: isDrumSmoke ? DRUM_X : -3.42,
      originY: isDrumSmoke ? drumY + 0.92 : SIDEWALK_Y + 0.35,
      originZ: isDrumSmoke ? DRUM_Z : -3.22,
      phase: isDrumSmoke ? i / 6 : (i - 6) / 4,
    });
  }

  const wispPosScaleArray = new Float32Array(WISP_COUNT * 4);
  const wispStateArray = new Float32Array(WISP_COUNT * 2);
  const wispPosScaleAttr = new THREE.InstancedBufferAttribute(wispPosScaleArray, 4);
  const wispStateAttr = new THREE.InstancedBufferAttribute(wispStateArray, 2);
  wispPosScaleAttr.setUsage(THREE.DynamicDrawUsage);
  wispStateAttr.setUsage(THREE.DynamicDrawUsage);

  const wispMat = disposables.track(
    new THREE.SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const ps = instancedDynamicBufferAttribute<'vec4'>(wispPosScaleAttr, 'vec4');
    const st = instancedDynamicBufferAttribute<'vec2'>(wispStateAttr, 'vec2');
    const d = length(uv().sub(0.5)).mul(2.0);
    const soft = pow(clamp(float(1.0).sub(d), float(0), float(1)), float(2.1));
    wispMat.positionNode = ps.xyz;
    wispMat.scaleNode = ps.w;
    wispMat.colorNode = mix(vec3(0.11, 0.12, 0.14), vec3(0.68, 0.28, 0.08), st.y);
    wispMat.opacityNode = soft.mul(st.x);
  }
  const wispSprites = new THREE.Sprite(wispMat);
  wispSprites.count = WISP_COUNT;
  wispSprites.frustumCulled = false;
  wispSprites.renderOrder = 10;
  scene.add(wispSprites);

  const flameDummy = new THREE.Object3D();

  const setFireVisible = (visible: boolean) => {
    flameMesh.visible = visible;
  };

  const setSmokeVisible = (visible: boolean) => {
    fireSmokeCloud.mesh.visible = visible;
    wispSprites.visible = visible;
  };

  const update = (
    elapsed: number,
    params: LeopardBattlefieldParams,
    blastWind: number,
    fireVisMul: number,
    drumFlicker: number,
  ) => {
    fireSmokeCloud.update(elapsed);
    const activeFlash = Math.max(uMuzzleFlash.value, uExplFlash.value);
    if (activeFlash > 0.04) {
      const flashOrigin =
        uMuzzleFlash.value >= uExplFlash.value ? uMuzzlePos.value : uExplPos.value;
      fireSmokeCloud.setScatterFlash(
        0.58 * params.fireIntensity * fireVisMul + activeFlash * 1.35,
        uMuzzleFlash.value >= uExplFlash.value ? '#ffc472' : '#ff7b2a',
        [flashOrigin.x, flashOrigin.y, flashOrigin.z],
      );
    } else {
      fireSmokeCloud.setScatterFlash(
        (0.54 + drumFlicker * 0.18) * params.fireIntensity * fireVisMul,
        '#ff7d2e',
        [DRUM_X, drumY + 1.1, DRUM_Z],
      );
    }

    if (flameMesh.visible) {
      for (const [idx, fp] of flameSpecs.entries()) {
        const flick = 0.88 + Math.sin(elapsed * 10.5 + fp.phase) * 0.14 + blastWind * 0.22;
        flameDummy.position.set(fp.baseX, fp.baseY, fp.baseZ);
        flameDummy.rotation.set(
          0,
          fp.rotY,
          Math.sin(elapsed * 9.0 + fp.phase) * 0.08 + blastWind * 0.34,
        );
        flameDummy.scale.set(
          fp.baseScale * (0.94 + Math.cos(elapsed * 8.2 + fp.phase) * 0.08 + blastWind * 0.18),
          fp.baseScale * flick,
          1,
        );
        flameDummy.updateMatrix();
        flameMesh.setMatrixAt(idx, flameDummy.matrix);
      }
      flameMesh.instanceMatrix.needsUpdate = true;
    }

    if (wispSprites.visible) {
      for (const [idx, sw] of wispSpecs.entries()) {
        const cycle = (elapsed * 0.28 + sw.phase) % 1;
        const lift = cycle * 2.85;
        const driftX = cycle * 1.25 + Math.sin(elapsed * 1.2 + sw.phase * 6.28) * 0.18;
        const driftZ = cycle * 0.42 + Math.cos(elapsed * 1.1 + sw.phase * 5.0) * 0.16;
        const sc = 0.48 + cycle * 1.45;
        const o4 = idx * 4;
        wispPosScaleArray[o4] = sw.originX + driftX;
        wispPosScaleArray[o4 + 1] = sw.originY + lift;
        wispPosScaleArray[o4 + 2] = sw.originZ + driftZ;
        wispPosScaleArray[o4 + 3] = sc;
        const o2 = idx * 2;
        wispStateArray[o2] = Math.sin(cycle * Math.PI) * 0.26 * (1 - cycle * 0.35);
        wispStateArray[o2 + 1] = Math.max(0, 1 - cycle * 2.4) * 0.52 * params.fireIntensity;
      }
      wispPosScaleAttr.needsUpdate = true;
      wispStateAttr.needsUpdate = true;
    }
  };

  return { setFireVisible, setSmokeVisible, update };
}
