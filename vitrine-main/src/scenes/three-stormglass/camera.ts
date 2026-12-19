import type { SceneRuntimeContextValue } from '@engine/core/SceneContext';
import { computeResponsiveFov, type ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import * as THREE from 'three/webgpu';
import type { SceneParams, Point } from './config/constants';
import { cameraMenu, SHOTS } from './config/shots';
import { flyCamera } from './drone';
import { walkCamera } from './walk';

const shortcuts = new Map(
  cameraMenu.map(({ shortcut, number }) => [
    (/^[0-9]$/.test(shortcut) ? 'Digit' : 'Key') + shortcut,
    number,
  ]),
);

export function setUpCamera(
  ctx: ThreeWebGPUContext,
  params: SceneParams,
  runtime: SceneRuntimeContextValue,
  reefs: THREE.Object3D,
  onViewChange: (view: number | null) => void,
  follow?: (anchor: THREE.Vector3, offset: THREE.Vector3) => void,
) {
  const { camera, canvas, disposables } = ctx;
  const walking = walkCamera(camera);
  const drone = flyCamera(camera, reefs);
  const pilot = () => (drone.active() ? drone : walking);
  const interruptOrbit = () => {
    if (params.orbit) {
      params.orbit = false;
      runtime.inspectorStore.notifyMutation();
    }
  };
  const startWalk = () => {
    interruptOrbit();
    const motion = SHOTS[shot - 1]?.motion;
    if (drone.active() || (!override && (motion === 'swell' || motion === 'shore'))) setShot(1);
    if (!walking.active()) {
      fov = currentField;
      walking.start();
      override = false;
      shot = 1;
      onViewChange(shot);
    }
  };
  const inset = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const home = new THREE.Vector3();
  const target = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const clamp = THREE.MathUtils.clamp;
  const focus = new THREE.Vector2(3, 2.4);
  let shot = 1;
  let drift = 0;
  let angle = 0;
  let rise = 0;
  let fov = 55;
  let currentField = 55;
  const eyeFocus = new THREE.Vector2();
  let zoom = 1;
  const fingers = new Map<number, THREE.Vector2>();
  const anchor = new THREE.Vector2();
  let thumb: number | null = null;
  const fingerSpan = () => {
    const [a, b] = fingers.values();
    return a && b ? a.distanceTo(b) : 0;
  };
  const smooth = THREE.MathUtils.smoothstep;
  const approach = (azimuth: number, center: number, width: number) =>
    1 - smooth(Math.acos(clamp(Math.cos(azimuth - center), -1, 1)), width * 0.46, width);
  let override = false;
  const position = (eye: Point, aim: Point, field = fov) => {
    walking.stop();
    drone.stop();
    thumb = null;
    home.fromArray(eye);
    target.fromArray(aim);
    fov = field;
    zoom = 1;
    rise = angle = drift = 0;
  };
  const setCamera = (eye: Point, aim: Point, field = fov) => {
    position(eye, aim, field);
    if (!override) onViewChange(null);
    override = true;
  };
  const setShot = (number: number) => {
    const id = number === 0 ? 10 : number;
    const cut = SHOTS[id - 1];
    if (!cut) return;
    shot = id;
    position(cut.eye, cut.aim, cut.fov);
    onViewChange(shot);
    override = false;
    if (cut.motion === 'walk' || cut.motion === 'drone' || cut.motion === 'gallery') {
      currentField = fov = frameShot(0);
      eyeFocus.copy(focus);
      if (cut.motion === 'drone') drone.start();
      else walking.start(cut.motion === 'gallery');
    }
  };
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  disposables.listen(canvas, 'pointerdown', (e) => {
    if (e.button !== 0 || fingers.size >= 2) return;
    if (pilot().active()) interruptOrbit();
    if (
      pilot().active() &&
      e.pointerType === 'touch' &&
      thumb === null &&
      e.offsetX < canvas.clientWidth / 2 &&
      e.offsetY > canvas.clientHeight / 2
    ) {
      thumb = e.pointerId;
      anchor.set(e.clientX, e.clientY);
    }
    fingers.set(e.pointerId, new THREE.Vector2(e.clientX, e.clientY));
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  const releasePointer = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (thumb === e.pointerId) {
      thumb = null;
      pilot().steer(0, 0);
    }
    if (fingers.size === 0) canvas.style.cursor = 'grab';
  };
  disposables.listen(canvas, 'lostpointercapture', releasePointer);
  disposables.listen(canvas, 'pointerup', releasePointer);
  disposables.listen(canvas, 'pointercancel', releasePointer);
  disposables.listen(canvas, 'pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const span = fingerSpan();
    const dx = e.clientX - finger.x,
      dy = e.clientY - finger.y;
    finger.set(e.clientX, e.clientY);
    if (e.pointerId === thumb) {
      pilot().steer(finger.x - anchor.x, finger.y - anchor.y);
      return;
    }
    if (fingers.size === 2 && thumb === null) {
      if (drone.active()) drone.elevate((-dy * 41) / Math.max(300, canvas.clientHeight));
      if (span > 3) zoom = clamp((zoom * span) / Math.max(fingerSpan(), 3), 0.42, 1.35);
      return;
    }
    const scale = (2.2 * zoom) / Math.max(300, canvas.clientHeight);
    if (pilot().active()) {
      pilot().look(dx * scale, dy * scale);
      return;
    }
    angle -= dx * scale;
    rise = clamp(rise + dy * scale, -1, 1);
  });
  disposables.listen(
    canvas,
    'wheel',
    (e) => {
      e.preventDefault();
      zoom = clamp(zoom * Math.exp(e.deltaY * 0.00091), 0.42, 1.35);
    },
    { passive: false },
  );
  disposables.listen(canvas, 'dblclick', () => setShot((shot % SHOTS.length) + 1));
  disposables.listen(window, 'blur', () => {
    thumb = null;
    fingers.clear();
    canvas.style.cursor = 'grab';
    pilot().release();
  });
  disposables.listen(window, 'keyup', (e) => pilot().keyUp(e.code));
  disposables.listen(window, 'keydown', (e) => {
    if (
      e.repeat ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      (e.target instanceof Element &&
        e.target.closest('input,textarea,[contenteditable],[role="slider"]'))
    )
      return;
    if (drone.active() && /^(Key[WASDQE]|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      interruptOrbit();
      drone.keyDown(e.code);
    } else if (/^Key[WASD]$/.test(e.code)) {
      startWalk();
      walking.keyDown(e.code);
    } else if (e.key === 'Shift') {
      pilot().keyDown(e.code);
    } else if (e.code === 'KeyL' || e.code === 'KeyB') {
      const key = e.code === 'KeyL' ? 'lamp' : 'drive';
      params[key] = !params[key];
      runtime.inspectorStore.notifyMutation();
    } else {
      const view = shortcuts.get(e.code);
      if (view !== undefined) setShot(view);
    }
  });
  const frameShot = (dt: number) => {
    const cut = SHOTS[shot - 1]!;
    const orbiting = cut.motion === 'revolve' && !override;
    if (params.orbit && !override && fingers.size === 0) {
      if (orbiting) angle += dt * 0.072;
      else drift += dt * 0.29;
    }
    const excursion = Math.sin(drift);
    const height = shot === 5 ? 1.12 : 0.42;
    const portrait = clamp((1.15 - camera.aspect) / 0.5, 0, 1);
    camera.position.copy(home);
    p.copy(target);
    const vertical = override ? undefined : cut.portrait;
    if (vertical && portrait > 0) {
      p.lerp(inset.fromArray(vertical.aim), portrait);
      camera.position.lerp(inset.fromArray(vertical.eye), portrait);
    }
    const afloat = cut.motion === 'swell' && !override;
    const offshore = afloat || (cut.motion === 'shore' && !override);
    if (afloat && follow) {
      follow(home, offset);
      camera.position.add(offset);
      p.add(offset);
    }
    if (orbiting) {
      p.applyAxisAngle(yAxis, angle);
      camera.position.applyAxisAngle(yAxis, angle);
      camera.position.y = clamp(camera.position.y + rise * height, 0.28, 3.32);
      const az = Math.atan2(camera.position.x, camera.position.z);
      let limit = 3.62;
      const desk = approach(az, 1.115, 0.537);
      if (shot === 5) camera.position.y = Math.max(camera.position.y, 1.64 * desk);
      if (shot === 3) {
        const rails = Math.max(approach(az, -0.858, 0.18), approach(az, -1.332, 0.18));
        limit = 2.11 - Math.max(0.51 * desk, 0.34 * rails);
      }
      const radius = Math.hypot(camera.position.x, camera.position.z);
      if (radius > limit) {
        camera.position.x *= limit / radius;
        camera.position.z *= limit / radius;
      }
      p.y -= rise * 0.24;
    } else if (cut.motion === 'macro' && !override) {
      angle = clamp(angle, -0.53, 0.53);
      camera.position
        .sub(p)
        .applyAxisAngle(yAxis, angle + excursion * 0.19)
        .add(p);
      camera.position.y += rise * 0.127;
    } else {
      p.sub(camera.position)
        .applyAxisAngle(yAxis, angle + excursion * 0.074)
        .add(camera.position);
      p.y += rise * (offshore ? 0.78 * camera.position.distanceTo(p) : 0.94);
    }
    camera.lookAt(p);
    const center = camera.position.distanceTo(p);
    const distance = override ? center : (cut.focusDistance ?? center + (cut.focusOffset ?? 0));
    focus.set(Math.max(0.25, distance), cut.aperture / (zoom * zoom));
    return vertical ? THREE.MathUtils.lerp(fov, vertical.fov, portrait) : fov;
  };
  setShot(1);
  const getCamera = () => ({
    eye: camera.position.toArray(),
    aim: camera.getWorldDirection(p).multiplyScalar(focus.x).add(camera.position).toArray(),
    fov: camera.fov,
    onFoot: walking.active(),
    airborne: drone.active(),
  });
  return {
    setShot,
    setCamera,
    startWalk,
    getCamera,
    focus,
    update(dt: number) {
      if (pilot().active()) {
        pilot().move(dt, eyeFocus, params.orbit && fingers.size === 0);
        focus.set(eyeFocus.x, eyeFocus.y / (zoom * zoom));
        currentField = fov;
      } else {
        currentField = frameShot(dt);
        eyeFocus.set(focus.x, focus.y * zoom * zoom);
      }
      if (!params.depthOfField) focus.y = 0;
      const desired = clamp(computeResponsiveFov(currentField, camera.aspect) * zoom, 16, 112);
      if (camera.fov !== desired) {
        camera.fov = desired;
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
    },
  };
}
