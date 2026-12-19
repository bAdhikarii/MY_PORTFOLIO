import type { SceneRuntimeContextValue } from '@engine/core/SceneContext';
import { loadCompressedGLB } from '@engine/three/asset-loader';
import type { ThreeWebGPUContext, ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import { positionWorld, vec2 } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { setUpCamera } from './camera';
import {
  CAMERA_ONLY,
  REFLECTION_ONLY,
  ASSETS,
  DEFAULT_PARAMS,
  type SceneParams,
  START_ANGLE,
} from './config/constants';
import { createLighting } from './lighting';
import { loadHeadland } from './headland';
import { createSea } from './sea';
import { listen } from './location-sound';
import { weather } from './rain';
import { photography } from './exposure';
import { varnish } from './deck';
import { makeOptic } from './optic';
import { finishIronwork } from './metal';

export async function createScene(
  ctx: ThreeWebGPUContext,
  params: SceneParams,
  runtime: SceneRuntimeContextValue,
  onViewChange: (view: number | null) => void,
): Promise<ThreeWebGPUController> {
  const { scene, renderer, disposables } = ctx;
  const { viewportControls: controls } = runtime;
  controls.setRenderBudget({ pixels: 2_850_000, minDpr: 0.85, maxDpr: 2 });
  controls.setLoadingProgress(0.05);
  disposables.add(() => {
    controls.setLoadingProgress(null);
    controls.setRenderBudget(undefined);
  });
  const [asset, lighting, shore] = await Promise.all([
    loadCompressedGLB(`${ASSETS}/lantern.glb`, disposables, (r) =>
      controls.setLoadingProgress(0.05 + 0.63 * r),
    ),
    createLighting(ctx),
    loadHeadland(ctx),
  ]);
  if (disposables.isDisposed) return {};
  controls.setLoadingProgress(0.73);
  const reflected = new Set<string>();
  for (const obj of asset.scene.children) {
    if (obj.name.endsWith('_Mirror')) {
      reflected.add(obj.name.slice(0, -7));
      obj.layers.set(REFLECTION_ONLY);
    }
  }
  const rotor = new THREE.Group();
  rotor.name = 'Fresnel';
  scene.add(asset.scene, rotor);
  for (const obj of asset.scene.children.filter((child) => child.name.startsWith('Rotor_')))
    rotor.add(obj);
  const base = new THREE.MeshBasicNodeMaterial();
  base.colorNode = lighting.timber.sample(positionWorld.xz.div(vec2(2.368, 1.184))).rgb.mul(0.32);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3.96, 112), base);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  rotor.visible = false;
  lighting.captureSun();
  finishIronwork(asset.scene, lighting);
  const ocean = createSea(ctx, lighting, shore);
  const nav = setUpCamera(ctx, params, runtime, shore.reefs, onViewChange, ocean.follow);
  ocean.update();
  ocean.particles(false);
  lighting.captureRoom();
  ocean.particles(true);
  rotor.visible = true;
  for (const group of [asset.scene, rotor]) {
    for (const obj of group.children) {
      if (!reflected.has(obj.name)) continue;
      obj.layers.disable(0);
      obj.layers.enable(CAMERA_ONLY);
    }
  }
  const pinion = new THREE.Group();
  pinion.name = 'Drive pinion';
  pinion.position.set(Math.sin(-Math.PI / 3) * 0.771, 0.799, 0.771 * 0.5);
  scene.add(pinion);
  for (const obj of asset.scene.children.filter((child) => child.name.startsWith('Pinion_')))
    pinion.attach(obj);
  finishIronwork(rotor, lighting);
  ctx.camera.layers.enable(CAMERA_ONLY);
  rotor.add(...makeOptic(lighting));
  varnish(ctx, floor, lighting);
  const setRainVisible = weather(ctx, lighting);
  const setParticlesVisible = (value: boolean) => {
    setRainVisible(value);
    ocean.particles(value);
  };
  const audio = listen(ctx, runtime, params, ocean.readSurf);
  let time = 0;
  let skyTime = 0;
  let bearing = START_ANGLE;
  const heading = () => bearing + THREE.MathUtils.degToRad(params.trim);
  const setBearing = (radians: number) => {
    bearing = radians - THREE.MathUtils.degToRad(params.trim);
  };
  function setPreset(id: string) {
    const inspector = runtime.inspectorStore.getActive();
    const preset = inspector?.presets.find((entry) => entry.id === id);
    if (preset) inspector?.applyPreset(preset);
    return Boolean(preset);
  }
  const query = new URLSearchParams(window.location.search);
  const initialPreset = query.get('preset');
  if (initialPreset) setPreset(initialPreset);
  const shot = query.get('shot');
  if (shot) nav.setShot(Number(shot));
  function reset() {
    Object.assign(params, DEFAULT_PARAMS);
    runtime.inspectorStore.notifyMutation();
    setParticlesVisible(true);
    ocean.reset();
    time = 0;
    skyTime = 0;
    bearing = START_ANGLE;
    nav.setShot(1);
  }
  disposables.add(
    controls.registerDirectorActions({
      setShot: nav.setShot,
      setCamera: nav.setCamera,
      setBearing,
      startWalk: nav.startWalk,
      getCamera: nav.getCamera,
      setLamp: (on: boolean) => {
        params.lamp = on;
        runtime.inspectorStore.notifyMutation();
      },
      getBearing: heading,
      setDrive: (enabled: boolean) => {
        params.drive = enabled;
        runtime.inspectorStore.notifyMutation();
      },
      setParticlesVisible,
      setDepthOfField: (enabled: boolean) => {
        params.depthOfField = enabled;
        runtime.inspectorStore.notifyMutation();
      },
      setPreset,
      setWaveGrid: (percent: number) => {
        if (Number.isFinite(percent)) {
          params.waveGrid = THREE.MathUtils.clamp(percent, 0, 100);
          runtime.inspectorStore.notifyMutation();
        }
        return params.waveGrid;
      },
      setSeaState: (value: number) => {
        if (Number.isFinite(value)) {
          params.wind = THREE.MathUtils.clamp(value, 0.06, 1.45);
          runtime.inspectorStore.notifyMutation();
        }
        return params.wind;
      },
      setCloudSpeed: (speed: number) => {
        if (Number.isFinite(speed)) {
          params.cloudSpeed = THREE.MathUtils.clamp(speed, 0, 3);
          runtime.inspectorStore.notifyMutation();
        }
        return params.cloudSpeed;
      },
      setWeather: (rain: number, mist: number) => {
        params.rain = rain;
        params.mist = mist;
        runtime.inspectorStore.notifyMutation();
      },
    }),
  );
  controls.setLoadingProgress(null);
  return {
    reset,
    render: photography(ctx, lighting, nav.focus, params, shore.bed),
    update(dt) {
      time += dt;
      if (params.drive) bearing += (dt * 2 * Math.PI) / params.seconds;
      const angle = heading();
      rotor.rotation.y = angle;
      // Preload the driving flank without removing clearance at the root.
      pinion.rotation.y = -9 * angle - 0.00016 / 0.0771;
      lighting.motion.value.set(angle, time, params.lamp ? params.gain : 0, params.rain);
      lighting.light.value.set(
        params.daylight,
        params.mist,
        params.practicals ? 1 : 0,
        THREE.MathUtils.smoothstep(params.daylight, 0.055, 0.86),
      );
      lighting.wind.value = params.wind;
      nav.update(dt);
      const elevated = THREE.MathUtils.smoothstep(ctx.camera.position.length(), 5, 14);
      renderer.toneMappingExposure =
        2 ** (params.exposure + 0.55 * elevated * (1 - lighting.light.value.w));
      ocean.grid.value = params.waveGrid / 100;
      skyTime += dt * params.cloudSpeed;
      lighting.front.advance(skyTime, params.rain, params.wind, params.daylight);
      lighting.captureSun(lighting.front.axis);
      ocean.update();
      audio(dt, time, angle);
    },
  };
}
