import type { DisposableBag } from '@engine/core/disposable';
import { computeResponsiveFov } from '@engine/three/ThreeWebGPUViewport';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import { CAMERA_SHOTS } from '../config/shots';
import {
  SLAB_CENTER_Z,
  SLAB_HALF_X,
  SLAB_HALF_Z,
  sampleTerrainHeight,
  slabSignedDistance,
  WATER_Y,
} from '../geometry/slab-math';
import type { CameraShotSpec } from '../types';

export interface CameraControllerSystem {
  controls: OrbitControls;
  setShot: (shotId: number) => void;
  setAutoDrift: (enabled: boolean) => void;
  getActiveShot: () => number;
  update: () => void;
  dispose: () => void;
}

export function createCameraController(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  disposables: DisposableBag,
  initialAutoDrift: boolean,
): CameraControllerSystem {
  camera.fov = computeResponsiveFov(26, camera.aspect);
  camera.near = 0.2;
  camera.far = 160;
  camera.updateProjectionMatrix();

  const initialShot: CameraShotSpec = CAMERA_SHOTS[0] ?? {
    id: 1,
    label: 'Isometric Vignette',
    position: [18.4, 15.8, 22.4],
    target: [-0.05, 0.45, 1.45],
  };
  camera.position.set(...initialShot.position);
  camera.lookAt(...initialShot.target);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.target.set(...initialShot.target);
  controls.minDistance = 4.6;
  controls.maxDistance = 44.0;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI * 0.482;
  controls.enablePan = true;
  controls.panSpeed = 0.55;
  controls.update();
  disposables.track(controls);

  let activeShotId = 1;
  let transitionActive = false;
  const desiredCamPos = new THREE.Vector3(...initialShot.position);
  const desiredTarget = new THREE.Vector3(...initialShot.target);
  let cinemaDriftEnabled = initialAutoDrift;
  let cinemaOrbitAngle = Math.atan2(
    initialShot.position[0] - initialShot.target[0],
    initialShot.position[2] - initialShot.target[2],
  );

  const onUserControlStart = () => {
    transitionActive = false;
    cinemaDriftEnabled = false;
  };
  controls.addEventListener('start', onUserControlStart);

  const setShot = (shotId: number) => {
    const spec = CAMERA_SHOTS.find((s) => s.id === shotId);
    if (!spec) return;
    activeShotId = spec.id;
    desiredCamPos.set(...spec.position);
    desiredTarget.set(...spec.target);
    cinemaDriftEnabled = Boolean(spec.drift);
    if (spec.drift) {
      cinemaOrbitAngle = Math.atan2(
        spec.position[0] - spec.target[0],
        spec.position[2] - spec.target[2],
      );
    }
    transitionActive = true;
  };

  const setAutoDrift = (enabled: boolean) => {
    cinemaDriftEnabled = enabled;
  };

  const update = () => {
    if (cinemaDriftEnabled) {
      cinemaOrbitAngle += 0.0024;
      const radius = 27.6;
      desiredCamPos.set(
        Math.sin(cinemaOrbitAngle) * radius,
        15.4 + Math.sin(cinemaOrbitAngle * 0.8) * 0.9,
        SLAB_CENTER_Z + Math.cos(cinemaOrbitAngle) * radius,
      );
      desiredTarget.set(-0.05, 0.45, 1.45);
      const driftLerp = 1 - Math.exp(-0.016 * 2.2);
      camera.position.lerp(desiredCamPos, driftLerp);
      controls.target.lerp(desiredTarget, driftLerp);
    } else if (transitionActive) {
      const camLerp = 1 - Math.exp(-0.016 * 4.8);
      camera.position.lerp(desiredCamPos, camLerp);
      controls.target.lerp(desiredTarget, camLerp);
      if (
        camera.position.distanceTo(desiredCamPos) < 0.03 &&
        controls.target.distanceTo(desiredTarget) < 0.025
      ) {
        transitionActive = false;
      }
    }
    controls.update();

    // Prevent orbit/zoom from clipping below the water surface or snow terrain.
    const camInSlab = slabSignedDistance(camera.position.x, camera.position.z) < 1.2;
    const camTerrainH = camInSlab
      ? sampleTerrainHeight(
          THREE.MathUtils.clamp(camera.position.x, -SLAB_HALF_X, SLAB_HALF_X),
          THREE.MathUtils.clamp(
            camera.position.z,
            SLAB_CENTER_Z - SLAB_HALF_Z,
            SLAB_CENTER_Z + SLAB_HALF_Z,
          ),
        )
      : WATER_Y;
    const minCamY = Math.max(WATER_Y + 0.52, camTerrainH + 0.46);
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
      controls.update();
    }
    if (controls.target.y < -0.65) {
      controls.target.y = -0.65;
      controls.update();
    }
  };

  const dispose = () => {
    controls.removeEventListener('start', onUserControlStart);
  };

  return {
    controls,
    setShot,
    setAutoDrift,
    getActiveShot: () => activeShotId,
    update,
    dispose,
  };
}
