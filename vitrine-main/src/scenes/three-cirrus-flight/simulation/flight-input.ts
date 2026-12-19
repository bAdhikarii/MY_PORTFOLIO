import { CAMERA_MODE_BY_SHOT } from '../config/constants';
import type { CameraMode } from '../types';

export interface FlightInputBindings {
  sampleKeys(dt: number): ReadonlySet<string>;
  clear(): void;
  dispose(): void;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable ||
    target.closest('dialog[open], [contenteditable=""], [contenteditable="true"]') !== null
  );
}

export function bindFlightInputListeners(params: {
  domElement: HTMLElement;
  isPaused: () => boolean;
  isDisposed: () => boolean;
  getCameraMode: () => CameraMode;
  onSelectCameraMode: (mode: CameraMode) => void;
  onToggleAutopilot: () => void;
  onCycleFlaps: () => void;
  onPointerDrag: (dx: number, dy: number) => void;
  onWheelZoom: (deltaY: number) => void;
}): FlightInputBindings {
  const {
    domElement,
    isPaused,
    isDisposed,
    getCameraMode,
    onSelectCameraMode,
    onToggleAutopilot,
    onCycleFlaps,
    onPointerDrag,
    onWheelZoom,
  } = params;

  const keysDown = new Set<string>();
  const pending = new Set<string>();

  // A press and release can both arrive between two rendered frames.
  const sampleKeys = (dt: number): ReadonlySet<string> => {
    if (dt <= 0 && isPaused()) {
      keysDown.clear();
      pending.clear();
    }
    if (!pending.size || dt <= 0) return keysDown;
    const sampled = new Set([...keysDown, ...pending]);
    pending.clear();
    return sampled;
  };
  let isDragging = false;
  let activePointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (isDisposed() || isTypingTarget(event.target)) return;
    if (event.defaultPrevented || event.metaKey || event.altKey) return;

    const code = event.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      event.preventDefault();
    }

    if (event.repeat) return;
    if (
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'KeyQ' ||
      code === 'KeyE'
    ) {
      if (isPaused()) return;
      pending.add(code);
    }
    keysDown.add(code);

    if (code.startsWith('Digit')) {
      const digit = Number(code.slice(5));
      const mode = CAMERA_MODE_BY_SHOT[digit];
      if (mode) onSelectCameraMode(mode);
      return;
    }

    if (code === 'KeyP') {
      onToggleAutopilot();
      return;
    }

    if (code === 'KeyG') {
      onCycleFlaps();
    }
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    keysDown.delete(event.code);
  };

  const onWindowBlur = (): void => {
    keysDown.clear();
    pending.clear();
    isDragging = false;
    activePointerId = null;
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (isDisposed() || event.button !== 0) return;
    isDragging = true;
    activePointerId = event.pointerId;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    try {
      domElement.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events without pointer capture
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (
      isDisposed() ||
      !isDragging ||
      (activePointerId !== null && event.pointerId !== activePointerId)
    ) {
      return;
    }
    const dx = event.clientX - lastPointerX;
    const dy = event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    onPointerDrag(dx, dy);
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (activePointerId !== null && event.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = null;
    try {
      domElement.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if not captured
    }
  };

  const onWheel = (event: WheelEvent): void => {
    if (isDisposed() || getCameraMode() === 'cockpit') return;
    event.preventDefault();
    onWheelZoom(event.deltaY);
  };

  const onFocus = (event: FocusEvent) => {
    if (isTypingTarget(event.target)) onWindowBlur();
  };
  window.addEventListener('focusin', onFocus);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  domElement.addEventListener('pointerdown', onPointerDown);
  domElement.addEventListener('pointermove', onPointerMove);
  domElement.addEventListener('pointerup', onPointerUp);
  domElement.addEventListener('pointercancel', onPointerUp);
  domElement.addEventListener('wheel', onWheel, { passive: false });

  return {
    sampleKeys,
    clear: onWindowBlur,
    dispose: () => {
      onWindowBlur();
      window.removeEventListener('focusin', onFocus);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerup', onPointerUp);
      domElement.removeEventListener('pointercancel', onPointerUp);
      domElement.removeEventListener('wheel', onWheel);
    },
  };
}
