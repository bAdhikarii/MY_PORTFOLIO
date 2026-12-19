import type { DisposableBag } from '@engine/core/disposable';
import { computeResponsiveFov } from '@engine/three/ThreeWebGPUViewport';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import { sampleStreetHeight } from '../battlefield/terrain-geometry';
import { SLAB_HALF_X, SLAB_HALF_Z } from '../config/constants';
import { CAMERA_SHOTS } from '../config/shots';

export interface CameraControllerHandle {
  readonly controls: OrbitControls;
  setShot: (shotId: number) => void;
  addShake: (amount: number) => void;
  update: (rawDt: number, elapsed: number, autoOrbit: boolean) => void;
  reset: () => void;
}

export function createCameraController(
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  disposables: DisposableBag,
): CameraControllerHandle {
  const initialShot = CAMERA_SHOTS[0] ?? {
    id: 1,
    label: 'Isometric Vignette',
    position: [22.2, 17.2, 24.2] as const,
    target: [-0.25, 0.8, 0.15] as const,
  };

  camera.fov = computeResponsiveFov(26, camera.aspect);
  camera.near = 0.2;
  camera.far = 160;
  camera.position.set(...initialShot.position);
  camera.updateProjectionMatrix();

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.target.set(...initialShot.target);
  controls.minDistance = 4.4;
  controls.maxDistance = 46;
  // Strictly <= 0.485*PI (paired with per-frame Y floor clamp) so camera never clips underground.
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minPolarAngle = 0.12;
  controls.update();
  disposables.add(() => controls.dispose());

  let camAnimT = 1;
  const camStartPos = new THREE.Vector3();
  const camEndPos = new THREE.Vector3();
  const camStartTarget = new THREE.Vector3();
  const camEndTarget = new THREE.Vector3();
  let camShakeAmp = 0;
  const camShakePrevOffset = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  const enforceCameraFloor = () => {
    const cx = Math.max(-SLAB_HALF_X, Math.min(SLAB_HALF_X, camera.position.x));
    const cz = Math.max(-SLAB_HALF_Z, Math.min(SLAB_HALF_Z, camera.position.z));
    const floorY = Math.max(0.0, sampleStreetHeight(cx, cz)) + 0.52;
    if (camera.position.y < floorY) {
      camera.position.y = floorY;
    }
  };

  const setShot = (shotId: number) => {
    const shot = CAMERA_SHOTS.find((s) => s.id === shotId);
    if (!shot) return;
    camStartPos.copy(camera.position);
    camEndPos.set(...shot.position);
    camStartTarget.copy(controls.target);
    camEndTarget.set(...shot.target);
    camAnimT = 0;
  };

  const addShake = (amount: number) => {
    camShakeAmp = Math.min(0.28, camShakeAmp + amount);
  };

  const update = (rawDt: number, elapsed: number, autoOrbit: boolean) => {
    camera.position.sub(camShakePrevOffset);
    controls.target.sub(camShakePrevOffset);
    camShakePrevOffset.set(0, 0, 0);

    if (camAnimT < 1) {
      camAnimT = Math.min(1, camAnimT + rawDt * 1.55);
      const eT = 1 - (1 - camAnimT) ** 3;
      camera.position.lerpVectors(camStartPos, camEndPos, eT);
      controls.target.lerpVectors(camStartTarget, camEndTarget, eT);
    } else if (autoOrbit) {
      const ang = rawDt * 0.14;
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(upAxis, ang);
      camera.position.copy(controls.target).add(offset);
    }
    if (controls.target.y < 0.35) {
      controls.target.y = 0.35;
    }
    controls.update();
    enforceCameraFloor();

    if (camShakeAmp > 0.001) {
      camShakeAmp *= Math.exp(-rawDt * 8.5);
      camShakePrevOffset.set(
        Math.sin(elapsed * 58.0) * camShakeAmp,
        Math.cos(elapsed * 74.0) * camShakeAmp * 0.85,
        Math.sin(elapsed * 49.0 + 1.3) * camShakeAmp * 0.7,
      );
      camera.position.add(camShakePrevOffset);
      controls.target.add(camShakePrevOffset);
      enforceCameraFloor();
    }
  };

  const reset = () => {
    setShot(1);
  };

  return { controls, setShot, addShake, update, reset };
}
