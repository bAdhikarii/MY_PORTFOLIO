import type { DisposableBag } from '@engine/core/disposable';
import { SoundscapeController } from '@engine/core/soundscape';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { pass } from 'three/tsl';
import * as THREE from 'three/webgpu';
import { MOOD_PALETTES } from '../config/moods';
import { slabSignedDistance } from '../geometry/slab-math';
import type { RiverMoodId } from '../types';

export interface SceneInteractionsCallbacks {
  getWaterFill: () => number;
  getWaterPlane: () => THREE.Plane;
  heroBoatHitProxy: THREE.Object3D;
  pineHitProxies: THREE.Object3D[];
  onSetWaterTarget: (enabled: boolean) => void;
  onSetSnowVisible: (visible: boolean) => void;
  onSetLanternsVisible: (visible: boolean) => void;
  onSetWildlifeVisible: (visible: boolean) => void;
  onPulseLantern: () => void;
  onTriggerTreeSnowfall: (treeIdx: number) => void;
  onWaterClick: (x: number, z: number) => void;
  onSetShot: (shotId: number) => void;
  onSetMood: (mood: RiverMoodId) => void;
  onCycleMood: () => void;
}

export interface AudioPipelineAndInteractions {
  renderPipeline: THREE.RenderPipeline;
  soundscape: SoundscapeController;
  dispose: () => void;
}

export function createAudioPipelineAndInteractions(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  renderer: THREE.WebGPURenderer,
  disposables: DisposableBag,
  viewportControls: ViewportControlStore | undefined,
  callbacks: SceneInteractionsCallbacks,
): AudioPipelineAndInteractions {
  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode('output');
  const bloomPass = bloom(scenePassColor, 0.28, 0.42, 1.52);
  renderPipeline.outputNode = scenePassColor.add(bloomPass);

  const soundscape = new SoundscapeController();
  soundscape.addAmbientLayer('winter-wind', 'winterWind', { gain: 0.26, pan: -0.22 });
  soundscape.addAmbientLayer('river-lap', 'riverLap', { gain: 0.3, pan: 0.25 });
  soundscape.addAmbientLayer('water-surge', 'oceanLap', { gain: 0.0, pan: 0.14, filterHz: 620 });
  soundscape.addAmbientLayer('hearth-crackle', 'fireCrackle', { gain: 0.2, pan: -0.34 });
  disposables.add(() => soundscape.dispose());

  if (viewportControls) {
    disposables.add(viewportControls.registerSoundscape(soundscape));
    disposables.add(
      viewportControls.registerLayerToggles([
        {
          id: 'water',
          label: 'Water',
          visible: true,
          onChange: (visible) => callbacks.onSetWaterTarget(visible),
        },
        {
          id: 'snow',
          label: 'Snow',
          visible: true,
          onChange: (visible) => callbacks.onSetSnowVisible(visible),
        },
        {
          id: 'lanterns',
          label: 'Lanterns',
          visible: true,
          onChange: (visible) => callbacks.onSetLanternsVisible(visible),
        },
        {
          id: 'wildlife',
          label: 'Wildlife',
          visible: true,
          onChange: (visible) => callbacks.onSetWildlifeVisible(visible),
        },
      ]),
    );
  }

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerDownTime = 0;

  const onPointerDown = (event: PointerEvent) => {
    pointerDownX = event.clientX;
    pointerDownY = event.clientY;
    pointerDownTime = performance.now();
  };

  const onPointerUp = (event: PointerEvent) => {
    const moveDist = Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY);
    const pressMs = performance.now() - pointerDownTime;
    if (moveDist > 7 || pressMs > 360) return;

    const rect = canvas.getBoundingClientRect();
    pointerNdc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerNdc, camera);

    if (raycaster.intersectObject(callbacks.heroBoatHitProxy, false).length > 0) {
      callbacks.onPulseLantern();
      return;
    }

    const pineHits = raycaster.intersectObjects(callbacks.pineHitProxies, false);
    if (pineHits.length > 0) {
      const hitIdx = pineHits[0]?.object.userData.pineTreeIndex as number | undefined;
      if (typeof hitIdx === 'number') {
        callbacks.onTriggerTreeSnowfall(hitIdx);
        return;
      }
    }

    if (
      callbacks.getWaterFill() > 0.25 &&
      raycaster.ray.intersectPlane(callbacks.getWaterPlane(), hitPoint)
    ) {
      if (slabSignedDistance(hitPoint.x, hitPoint.z) < -0.05) {
        callbacks.onWaterClick(hitPoint.x, hitPoint.z);
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === '1' || event.key === '2' || event.key === '3' || event.key === '4') {
      callbacks.onSetShot(Number(event.key));
    } else if (event.key.toLowerCase() === 'c') {
      callbacks.onCycleMood();
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
  canvas.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('keydown', onKeyDown);

  const searchParams = new URLSearchParams(window.location.search);
  const queryMood = searchParams.get('mood') as RiverMoodId | null;
  if (queryMood && queryMood in MOOD_PALETTES) {
    callbacks.onSetMood(queryMood);
  }
  const queryShot = Number(searchParams.get('shot'));
  if (queryShot >= 1 && queryShot <= 4) {
    callbacks.onSetShot(queryShot);
  }

  const dispose = () => {
    renderPipeline.dispose();
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
  };

  return {
    renderPipeline,
    soundscape,
    dispose,
  };
}
