import type { SceneRuntimeContextValue } from '@engine/core/SceneContext';
import { SoundscapeController } from '@engine/core/soundscape';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import * as THREE from 'three/webgpu';
import { EYE_LEVEL, type SceneParams, START_ANGLE } from './config/constants';

export function listen(
  ctx: ThreeWebGPUContext,
  runtime: SceneRuntimeContextValue,
  params: SceneParams,
  readSurf: () => Promise<number[]>,
) {
  const { camera, disposables } = ctx;
  const sound = new SoundscapeController();
  sound.setVolume(0.93);
  for (const [i, pan] of [-0.77, 0.77].entries()) {
    sound.addAmbientLayer('surf' + i, 'oceanLap', { gain: 0.147, pan, filterHz: 359 });
    sound.addAmbientLayer('wash' + i, 'rainHiss', { gain: 0, pan, filterHz: 1133 });
  }
  sound.addAmbientLayer('wind', 'winterWind', { gain: 0.144, pan: -0.56, filterHz: 512 });
  sound.addAmbientLayer('rain', 'rainHiss', { gain: 0.18, pan: 0.03, filterHz: 1960 });
  sound.addAmbientLayer('ballast', 'urbanHum', { gain: 0.06, pan: -0.16, filterHz: 128 });
  disposables.add(() => sound.dispose());
  disposables.add(runtime.viewportControls.registerSoundscape(sound));
  const tooth = (heading: number) => Math.floor((heading * 90) / Math.PI);
  let previous = tooth(START_ANGLE);
  let running = params.drive;
  const gearbox = new THREE.Vector3(-0.668, 0.799, 0.386);
  const toGear = new THREE.Vector3();
  const right = new THREE.Vector3();
  let next = 0;
  let pending = false;
  let meter = [0, 0, 0, 0];
  let lastSample = -1;
  return (dt: number, t: number, bearing: number) => {
    const gear = tooth(bearing);
    const range = Math.hypot(camera.position.x, camera.position.y - EYE_LEVEL, camera.position.z);
    const away = THREE.MathUtils.smoothstep(range, 4.34, 15.3);
    if (dt > 0 && (running !== params.drive || (params.drive && Math.abs(gear - previous) === 1))) {
      const distance = toGear.subVectors(gearbox, camera.position).length();
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      const pan = toGear.normalize().dot(right);
      const latched = running !== params.drive;
      // Drive the filtered contact transient from tooth crossings, never a metronome.
      sound.playEffect('fireCrack', {
        pan,
        pitch: latched ? 0.298 : 0.411 + 0.049 * (gear & 1),
        gain: (1 - away) * Math.min(1.41, (latched ? 2.85 : 1.4) / (1 + distance * 0.613)),
      });
    }
    running = params.drive;
    previous = gear;
    if (t < next && next - t <= 0.06) return;
    next = t + 0.05;
    const close = THREE.MathUtils.smoothstep(
      Math.hypot(camera.position.x, camera.position.z),
      1.62,
      3.61,
    );
    if (!sound.muted && sound.ready && !pending && (t < lastSample || t - lastSample >= 0.08)) {
      lastSample = t;
      pending = true;
      void readSurf()
        .then((levels) => {
          meter = levels;
        })
        .catch(() => {
          meter = [0, 0, 0, 0];
        })
        .finally(() => {
          pending = false;
        });
    }
    const gust = 0.91 + 0.11 * Math.sin(0.59 * t) + 0.075 * Math.cos(0.89 * t);
    const open = THREE.MathUtils.smoothstep(range, 3.79, 4.17);
    for (let i = 0; i < 2; i++) {
      const punch = 1 - Math.exp(-0.177 * meter[i]!);
      const foam = 1 - Math.exp(-0.193 * meter[i + 2]!);
      sound.setLayerGain(
        'surf' + i,
        (0.133 * params.wind + 0.668 * punch) * (0.69 + 0.42 * close + 0.48 * open),
        0.185,
      );
      sound.setLayerGain('wash' + i, foam * (0.09 + 0.11 * close + 0.238 * open), 0.44);
    }
    sound.setLayerGain(
      'wind',
      gust *
        (0.252 * params.wind + 0.083 * params.rain) *
        (0.71 + 0.29 * close + 0.19 * open + 0.29 * away),
    );
    sound.setLayerGain(
      'rain',
      Math.sqrt(params.rain) * (0.304 + 0.235 * close) * gust * (1 - 0.61 * away),
    );
    sound.setLayerGain(
      'ballast',
      params.lamp ? 0.186 * Math.sqrt(params.gain) * (1 - 0.52 * close) * (1 - away) : 0,
    );
  };
}
