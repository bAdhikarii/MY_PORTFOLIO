import * as THREE from 'three/webgpu';
import type { CameraMode } from '../types';

const DEG_TO_RAD = Math.PI / 180;
const CAMERA_FAR_CLIP = 360000;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface CameraRigUpdateInput {
  camera: THREE.PerspectiveCamera;
  cameraMode: CameraMode;
  dt: number;
  elapsed: number;
  turbScale: number;
  inCloud: number;
  aircraftPosition: THREE.Vector3;
  aircraftQuaternion: THREE.Quaternion;
  pilotEyeLocal: THREE.Vector3;
  yawRad: number;
  pitchRad: number;
  bankRightRad: number;
  gLoadSmoothed: number;
  throttle: number;
  sampleTurbulence: (t: number, phase: number) => number;
  sampleElevation: (x: number, z: number) => number;
}

export interface CameraRigHandle {
  resetForRegion(yawRad: number): void;
  onCameraModeChanged(mode: CameraMode): void;
  setCockpitLook(yawDeg: number, pitchDeg: number): void;
  applyPointerDrag(mode: CameraMode, dx: number, dy: number): void;
  applyWheelZoom(mode: CameraMode, deltaY: number): void;
  update(input: CameraRigUpdateInput): void;
}

export function createCameraRig(): CameraRigHandle {
  let orbitYawOffset = 0;
  let orbitPitchOffset = 0;
  let orbitZoomScale = 1.0;

  let cockpitYawRad = 0;
  let cockpitPitchRad = -6.4 * DEG_TO_RAD;
  let cockpitTargetYawRad = cockpitYawRad;
  let cockpitTargetPitchRad = cockpitPitchRad;

  let smoothChaseYaw = 0;
  let smoothChaseBank = 0;
  let cameraInitialized = false;

  const smoothCamOffset = new THREE.Vector3();
  const smoothTargetOffset = new THREE.Vector3();
  const headInertiaLocal = new THREE.Vector3();

  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const tmpVecC = new THREE.Vector3();
  const tmpQuatA = new THREE.Quaternion();
  const tmpEulerA = new THREE.Euler(0, 0, 0, 'YXZ');

  function resetForRegion(yawRad: number): void {
    smoothChaseYaw = yawRad;
    smoothChaseBank = 0;
    orbitYawOffset = 0;
    orbitPitchOffset = 0;
    orbitZoomScale = 1.0;
    cameraInitialized = false;
  }

  function onCameraModeChanged(mode: CameraMode): void {
    orbitYawOffset = 0;
    orbitPitchOffset = 0;
    orbitZoomScale = 1.0;
    if (mode === 'cockpit') {
      cockpitTargetYawRad = 0;
      cockpitTargetPitchRad = -6.4 * DEG_TO_RAD;
      cockpitYawRad = cockpitTargetYawRad;
      cockpitPitchRad = cockpitTargetPitchRad;
    }
    cameraInitialized = false;
  }

  function setCockpitLook(yawDeg: number, pitchDeg: number): void {
    cockpitTargetYawRad = clamp(yawDeg, -78, 78) * DEG_TO_RAD;
    cockpitTargetPitchRad = clamp(pitchDeg, -34, 38) * DEG_TO_RAD;
    cockpitYawRad = cockpitTargetYawRad;
    cockpitPitchRad = cockpitTargetPitchRad;
  }

  function applyPointerDrag(mode: CameraMode, dx: number, dy: number): void {
    if (mode === 'cockpit') {
      cockpitTargetYawRad = clamp(
        cockpitTargetYawRad + dx * 0.0042,
        -78 * DEG_TO_RAD,
        78 * DEG_TO_RAD,
      );
      cockpitTargetPitchRad = clamp(
        cockpitTargetPitchRad - dy * 0.0036,
        -34 * DEG_TO_RAD,
        38 * DEG_TO_RAD,
      );
    } else {
      orbitYawOffset = wrapAngleRad(orbitYawOffset - dx * 0.0055);
      orbitPitchOffset = clamp(orbitPitchOffset + dy * 0.0042, -0.45, 0.85);
    }
  }

  function applyWheelZoom(mode: CameraMode, deltaY: number): void {
    if (mode === 'cockpit') return;
    const factor = Math.exp(deltaY * 0.0011);
    orbitZoomScale = clamp(orbitZoomScale * factor, 0.62, 2.15);
  }

  function update(input: CameraRigUpdateInput): void {
    const {
      camera,
      cameraMode,
      dt,
      elapsed,
      turbScale,
      inCloud,
      aircraftPosition,
      aircraftQuaternion,
      pilotEyeLocal,
      yawRad,
      pitchRad,
      bankRightRad,
      gLoadSmoothed,
      throttle,
      sampleTurbulence,
      sampleElevation,
    } = input;

    const snap = !cameraInitialized || dt <= 0;
    const dampRate = 6.5;

    tmpForward.set(0, 0, -1).applyQuaternion(aircraftQuaternion).normalize();
    tmpRight.set(1, 0, 0).applyQuaternion(aircraftQuaternion).normalize();
    tmpUp.set(0, 1, 0).applyQuaternion(aircraftQuaternion).normalize();

    if (cameraMode === 'cockpit') {
      cockpitYawRad = snap ? cockpitTargetYawRad : damp(cockpitYawRad, cockpitTargetYawRad, 14, dt);
      cockpitPitchRad = snap
        ? cockpitTargetPitchRad
        : damp(cockpitPitchRad, cockpitTargetPitchRad, 14, dt);

      const shakeAmp = (turbScale * 0.52 + inCloud * 0.44) * 0.0075;
      const gDip = clamp((gLoadSmoothed - 1.0) * -0.016, -0.022, 0.012);
      const targetHeadX = sampleTurbulence(elapsed * 2.1, 1.3) * shakeAmp;
      const targetHeadY = gDip + sampleTurbulence(elapsed * 2.4, 4.7) * shakeAmp;
      const targetHeadZ = clamp((throttle - 0.78) * 0.008, -0.008, 0.008);

      headInertiaLocal.x = snap ? targetHeadX : damp(headInertiaLocal.x, targetHeadX, 10, dt);
      headInertiaLocal.y = snap ? targetHeadY : damp(headInertiaLocal.y, targetHeadY, 10, dt);
      headInertiaLocal.z = snap ? targetHeadZ : damp(headInertiaLocal.z, targetHeadZ, 10, dt);

      tmpVecA.copy(pilotEyeLocal).add(headInertiaLocal).applyQuaternion(aircraftQuaternion);
      camera.position.copy(aircraftPosition).add(tmpVecA);

      tmpEulerA.set(cockpitPitchRad, -cockpitYawRad, 0, 'YXZ');
      tmpQuatA.setFromEuler(tmpEulerA);
      camera.quaternion.copy(aircraftQuaternion).multiply(tmpQuatA);

      if (
        Math.abs(camera.fov - 60) > 0.05 ||
        Math.abs(camera.near - 0.08) > 0.005 ||
        Math.abs(camera.far - CAMERA_FAR_CLIP) > 100
      ) {
        camera.fov = 60;
        camera.near = 0.08;
        camera.far = CAMERA_FAR_CLIP;
        camera.updateProjectionMatrix();
      }
      cameraInitialized = true;
      return;
    }

    let targetFov = 46;
    const desiredOffset = tmpVecA;
    const desiredTargetOffset = tmpVecB;

    if (cameraMode === 'chase') {
      targetFov = 46;
      if (snap) {
        smoothChaseYaw = yawRad;
        smoothChaseBank = bankRightRad;
      } else {
        const yawDiff = wrapAngleRad(yawRad - smoothChaseYaw);
        smoothChaseYaw = wrapAngleRad(smoothChaseYaw + yawDiff * (1 - Math.exp(-4.2 * dt)));
        smoothChaseBank = damp(smoothChaseBank, bankRightRad, 4.2, dt);
      }

      tmpEulerA.set(
        pitchRad * 0.3,
        smoothChaseYaw + orbitYawOffset,
        -smoothChaseBank * 0.26,
        'YXZ',
      );
      tmpQuatA.setFromEuler(tmpEulerA);

      const baseLen = Math.hypot(5.6, 3.05, 14.2);
      const baseDist = baseLen * orbitZoomScale;
      const baseAz = Math.atan2(-5.6, 14.2);
      const baseEl = clamp(Math.asin(3.05 / baseLen) + orbitPitchOffset, -0.35, 0.92);

      const cosEl = Math.cos(baseEl);
      desiredOffset
        .set(
          Math.sin(baseAz) * cosEl * baseDist,
          Math.sin(baseEl) * baseDist,
          Math.cos(baseAz) * cosEl * baseDist,
        )
        .applyQuaternion(tmpQuatA);

      desiredTargetOffset.set(0.8, -0.55, -5.2).applyQuaternion(tmpQuatA);
    } else if (cameraMode === 'wing') {
      targetFov = 50;
      desiredOffset
        .set(-7.95 * orbitZoomScale, 1.32 + orbitPitchOffset * 2.2, 2.35 + orbitYawOffset * 2.6)
        .applyQuaternion(aircraftQuaternion);

      desiredTargetOffset.set(0.9, -0.15, -3.6).applyQuaternion(aircraftQuaternion);
    } else if (cameraMode === 'airToAir') {
      targetFov = 34;
      const driftX = Math.sin(elapsed * 0.41) * 0.28;
      const driftY = Math.sin(elapsed * 0.57 + 1.1) * 0.16;
      const driftZ = Math.cos(elapsed * 0.33) * 0.24;

      tmpEulerA.set(0, yawRad + orbitYawOffset, 0, 'YXZ');
      tmpQuatA.setFromEuler(tmpEulerA);

      desiredOffset
        .set(
          (8.2 + driftX) * orbitZoomScale,
          (1.72 + driftY + orbitPitchOffset * 4.2) * orbitZoomScale,
          (-11.1 + driftZ) * orbitZoomScale,
        )
        .applyQuaternion(tmpQuatA);

      desiredTargetOffset.set(-0.12, 0.06, 0.25).applyQuaternion(aircraftQuaternion);
    } else {
      targetFov = 54;
      tmpEulerA.set(0, yawRad + orbitYawOffset, 0, 'YXZ');
      tmpQuatA.setFromEuler(tmpEulerA);

      desiredOffset
        .set(
          11.2 * orbitZoomScale,
          (4.9 + orbitPitchOffset * 6.5) * orbitZoomScale,
          20.6 * orbitZoomScale,
        )
        .applyQuaternion(tmpQuatA);

      desiredTargetOffset.set(-1.6, -4.6, -16.5).applyQuaternion(tmpQuatA);
    }

    if (snap) {
      smoothCamOffset.copy(desiredOffset);
      smoothTargetOffset.copy(desiredTargetOffset);
    } else {
      const offsetLambda = cameraMode === 'wing' || cameraMode === 'airToAir' ? 24 : dampRate * 1.4;
      const alpha = 1 - Math.exp(-offsetLambda * dt);
      smoothCamOffset.lerp(desiredOffset, alpha);
      smoothTargetOffset.lerp(desiredTargetOffset, alpha);
    }

    tmpVecC.copy(aircraftPosition).add(smoothCamOffset);
    const camGround = Math.max(0, sampleElevation(tmpVecC.x, tmpVecC.z));
    if (tmpVecC.y < camGround + 6.0) {
      tmpVecC.y = camGround + 6.0;
    }

    camera.position.copy(tmpVecC);
    if (cameraMode === 'wing') {
      camera.up.copy(WORLD_UP).lerp(tmpUp, 0.65).normalize();
    } else {
      camera.up.copy(WORLD_UP);
    }
    tmpVecC.copy(aircraftPosition).add(smoothTargetOffset);
    camera.lookAt(tmpVecC);

    if (
      Math.abs(camera.fov - targetFov) > 0.05 ||
      Math.abs(camera.near - 1.2) > 0.005 ||
      Math.abs(camera.far - CAMERA_FAR_CLIP) > 100
    ) {
      camera.fov = targetFov;
      camera.near = 1.2;
      camera.far = CAMERA_FAR_CLIP;
      camera.updateProjectionMatrix();
    }
    cameraInitialized = true;
  }

  return {
    resetForRegion,
    onCameraModeChanged,
    setCockpitLook,
    applyPointerDrag,
    applyWheelZoom,
    update,
  };
}
