import type { DisposableBag } from '@engine/core/disposable';
import type { SoundscapeController } from '@engine/core/soundscape';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import * as THREE from 'three/webgpu';
import type { LayerVisibilityState } from './types';

export interface SceneInteractionBindings {
  readonly canvas: HTMLCanvasElement;
  readonly camera: THREE.PerspectiveCamera;
  readonly turretArmorMesh: THREE.Mesh;
  readonly hullMesh: THREE.Mesh;
  readonly gunMesh: THREE.Mesh;
  readonly streetMesh: THREE.Mesh;
  readonly spawnIncomingRicochet: (
    heavy: boolean,
    explicitWorldHit?: THREE.Vector3,
    explicitWorldNormal?: THREE.Vector3,
    explicitOnTurret?: boolean,
    allowScorch?: boolean,
  ) => void;
  readonly fireMainGun: (targetWorld?: THREE.Vector3) => void;
  readonly triggerApRicochet: () => void;
  readonly triggerArtilleryStrike: () => void;
  readonly setShot: (shotId: number) => void;
  readonly toggleBulletTime: () => void;
}

export function bindSceneInteractions(
  bindings: SceneInteractionBindings,
  disposables: DisposableBag,
): void {
  const {
    canvas,
    camera,
    turretArmorMesh,
    hullMesh,
    gunMesh,
    streetMesh,
    spawnIncomingRicochet,
    fireMainGun,
    triggerApRicochet,
    triggerArtilleryStrike,
    setShot,
    toggleBulletTime,
  } = bindings;

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let downMs = 0;

  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX;
    downY = e.clientY;
    downMs = performance.now();
  };

  const onPointerUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    const held = performance.now() - downMs;
    if (moved > 7 || held > 380) return;

    const rect = canvas.getBoundingClientRect();
    pointerNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointerNdc, camera);

    const tankHits = raycaster.intersectObjects([turretArmorMesh, hullMesh, gunMesh], false);
    const firstTankHit = tankHits[0];
    if (firstTankHit) {
      const worldN = firstTankHit.face
        ? firstTankHit.face.normal
            .clone()
            .transformDirection(firstTankHit.object.matrixWorld)
            .normalize()
        : new THREE.Vector3(0, 1, 0);
      const isGunBarrelHit = firstTankHit.object === gunMesh;
      spawnIncomingRicochet(
        e.shiftKey || Math.random() < 0.35,
        firstTankHit.point,
        worldN,
        firstTankHit.object !== hullMesh,
        !isGunBarrelHit,
      );
      return;
    }

    const streetHits = raycaster.intersectObject(streetMesh, false);
    const firstStreetHit = streetHits[0];
    if (firstStreetHit) {
      fireMainGun(firstStreetHit.point);
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key >= '1' && e.key <= '4') {
      setShot(Number(e.key));
    } else if (e.key === 'e' || e.key === 'E') {
      fireMainGun();
    } else if (e.key === 'q' || e.key === 'Q') {
      triggerApRicochet();
    } else if (e.key === 'b' || e.key === 'B') {
      triggerArtilleryStrike();
    } else if (e.code === 'Space') {
      e.preventDefault();
      toggleBulletTime();
    }
  };

  disposables.listen(canvas, 'pointerdown', onPointerDown);
  disposables.listen(canvas, 'pointerup', onPointerUp);
  disposables.listen(window, 'keydown', onKeyDown);
}

export interface LayerToggleTargets {
  readonly layerState: LayerVisibilityState;
  readonly soundscape: SoundscapeController;
  readonly setFireLayerVisible: (visible: boolean) => void;
  readonly setTracersLayerVisible: (visible: boolean) => void;
  readonly setSmokeLayerVisible: (visible: boolean) => void;
  readonly setCratersVisible: (visible: boolean) => void;
  readonly setLightConeVisible: (visible: boolean) => void;
}

export function registerSceneLayerToggles(
  viewportControls: ViewportControlStore | undefined,
  targets: LayerToggleTargets,
  disposables: DisposableBag,
): void {
  if (!viewportControls) return;
  const {
    layerState,
    soundscape,
    setFireLayerVisible,
    setTracersLayerVisible,
    setSmokeLayerVisible,
    setCratersVisible,
    setLightConeVisible,
  } = targets;

  disposables.add(
    viewportControls.registerLayerToggles([
      {
        id: 'fire',
        label: 'Fire',
        visible: true,
        onChange: (visible) => {
          layerState.fire = visible;
          setFireLayerVisible(visible);
          soundscape.setLayerGain('fire', visible ? 0.28 : 0.0, 0.22);
        },
      },
      {
        id: 'tracers',
        label: 'Tracers',
        visible: true,
        onChange: (visible) => {
          layerState.tracers = visible;
          setTracersLayerVisible(visible);
        },
      },
      {
        id: 'smoke',
        label: 'Smoke',
        visible: true,
        onChange: (visible) => {
          layerState.smoke = visible;
          setSmokeLayerVisible(visible);
        },
      },
      {
        id: 'craters',
        label: 'Craters',
        visible: true,
        onChange: (visible) => {
          layerState.craters = visible;
          setCratersVisible(visible);
        },
      },
      {
        id: 'light-cone',
        label: 'Light Cone',
        visible: true,
        onChange: (visible) => {
          layerState.lightCone = visible;
          setLightConeVisible(visible);
        },
      },
    ]),
  );
}
