import { computeResponsiveFov } from '@engine/three/ThreeWebGPUViewport';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import { PORTAL_SHOTS } from '../config/shots';
import type { PortalRealmId, PortalShotSpec, ThreeImpossiblePortalsParams } from '../types';

export interface PortalCameraRigHandle {
  controls: OrbitControls;
  portalCam: THREE.PerspectiveCamera;
  getActiveRealm: () => PortalRealmId;
  setShot: (shotId: number) => void;
  setCameraImmediate: (pos: [number, number, number], target: [number, number, number]) => void;
  stepThroughPortal: (realm: PortalRealmId) => void;
  updateCamera: (clampedDt: number) => void;
  renderPortalPass: (
    destScene: THREE.Scene,
    rt: THREE.RenderTarget,
    entryObj: THREE.Object3D,
    exitObj: THREE.Object3D,
    hideOnRender?: THREE.Object3D[],
    horizonLevel?: boolean,
  ) => void;
}

export function createPortalCameraRig(
  renderer: THREE.WebGPURenderer,
  camera: THREE.PerspectiveCamera,
  canvas: HTMLCanvasElement,
  params: ThreeImpossiblePortalsParams,
  disposables: (() => void)[],
): PortalCameraRigHandle {
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.minDistance = 1.6;
  controls.maxDistance = 42.0;
  controls.maxPolarAngle = Math.PI * 0.495;
  disposables.push(() => controls.dispose());

  let activeRealm: PortalRealmId = 'station';

  let camAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    t: number;
    duration: number;
  } | null = null;

  const setCameraImmediate = (pos: [number, number, number], target: [number, number, number]) => {
    camAnim = null;
    camera.position.set(pos[0], pos[1], pos[2]);
    controls.target.set(target[0], target[1], target[2]);
    camera.lookAt(controls.target);
    controls.update();
  };

  const glideCameraTo = (
    pos: [number, number, number],
    target: [number, number, number],
    duration = 0.95,
  ) => {
    camAnim = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(pos[0], pos[1], pos[2]),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(target[0], target[1], target[2]),
      t: 0,
      duration,
    };
  };

  const getShotSpec = (shotId: number): PortalShotSpec =>
    PORTAL_SHOTS.find((s) => s.id === shotId) ??
    PORTAL_SHOTS[0] ?? {
      id: 1,
      label: 'Tokyo Platform',
      position: [-15.8, 9.6, 17.6],
      target: [-0.2, 1.05, -0.15],
    };

  const syncResponsiveFov = () => {
    const targetFov = computeResponsiveFov(26, camera.aspect);
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  };

  const stepThroughPortal = (_realm: PortalRealmId) => {
    activeRealm = 'station';
    syncResponsiveFov();
  };

  const setShot = (shotId: number) => {
    const shot = getShotSpec(shotId);
    activeRealm = 'station';
    syncResponsiveFov();
    params.turntable = Boolean(shot.turntable);
    setCameraImmediate(shot.position, shot.target);
  };

  const urlParams = new URLSearchParams(window.location.search);
  const initialShot = Number(urlParams.get('shot') || '1');
  setShot(Number.isFinite(initialShot) && initialShot >= 1 && initialShot <= 4 ? initialShot : 1);

  const onPointerDown = () => {
    camAnim = null;
    if (params.turntable) params.turntable = false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
      const shot = getShotSpec(Number(e.key));
      activeRealm = 'station';
      syncResponsiveFov();
      params.turntable = Boolean(shot.turntable);
      glideCameraTo(shot.position, shot.target);
    }
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onKeyDown);
  disposables.push(() => {
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onKeyDown);
  });

  const portalCam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
  const invEntryMat = new THREE.Matrix4();
  const exitWorldMat = new THREE.Matrix4();
  const horizonPitchMat = new THREE.Matrix4();
  const virtualWorldMat = new THREE.Matrix4();
  const localCamTmp = new THREE.Vector3();

  const renderPortalPass = (
    destScene: THREE.Scene,
    rt: THREE.RenderTarget,
    entryObj: THREE.Object3D,
    exitObj: THREE.Object3D,
    hideOnRender?: THREE.Object3D[],
    horizonLevel = false,
  ) => {
    entryObj.updateMatrixWorld(true);
    exitObj.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);

    // Horizon-leveled rigid portal transform via scratch matrices so return passes never mutate entry/exit nodes.
    exitWorldMat.copy(exitObj.matrixWorld);
    if (horizonLevel) {
      localCamTmp.copy(camera.position);
      entryObj.worldToLocal(localCamTmp);
      const horizDist = Math.max(0.5, Math.hypot(localCamTmp.x, localCamTmp.z));
      const cosAzimuth = Math.max(0, localCamTmp.z / horizDist);
      const elevAngle = Math.atan2(localCamTmp.y, horizDist);
      const pitchComp = Math.max(0, Math.min(0.46, elevAngle * 0.92 * cosAzimuth));
      horizonPitchMat.makeRotationX(pitchComp);
      horizonPitchMat.elements[13] = -Math.sin(pitchComp) * 0.22;
      exitWorldMat.multiply(horizonPitchMat);
    }

    invEntryMat.copy(entryObj.matrixWorld).invert();
    virtualWorldMat.copy(exitWorldMat).multiply(invEntryMat).multiply(camera.matrixWorld);

    portalCam.fov = camera.fov;
    portalCam.aspect = camera.aspect;
    portalCam.near = camera.near;
    portalCam.far = camera.far;
    virtualWorldMat.decompose(portalCam.position, portalCam.quaternion, portalCam.scale);
    portalCam.updateMatrixWorld(true);
    portalCam.updateProjectionMatrix();

    if (hideOnRender) {
      for (const o of hideOnRender) o.visible = false;
    }
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(destScene, portalCam);
    renderer.setRenderTarget(null);
    if (hideOnRender) {
      for (const o of hideOnRender) o.visible = true;
    }
  };

  const updateCamera = (clampedDt: number) => {
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + clampedDt / camAnim.duration);
      const s = camAnim.t * camAnim.t * (3 - 2 * camAnim.t);
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, s);
      controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, s);
      if (camAnim.t >= 1) camAnim = null;
    } else if (params.turntable && activeRealm === 'station') {
      const offset = camera.position.clone().sub(controls.target);
      const angle = clampedDt * 0.28;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const nx = offset.x * cosA - offset.z * sinA;
      const nz = offset.x * sinA + offset.z * cosA;
      camera.position.set(controls.target.x + nx, camera.position.y, controls.target.z + nz);
    }
    controls.update();
  };

  return {
    controls,
    portalCam,
    getActiveRealm: () => activeRealm,
    setShot,
    setCameraImmediate,
    stepThroughPortal,
    updateCamera,
    renderPortalPass,
  };
}
