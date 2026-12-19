import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindFlightInputListeners } from '@scenes/three-cirrus-flight/simulation/flight-input';

function controls() {
  class FocusTarget extends EventTarget {
    tagName = 'BODY';
    closest() {
      return null;
    }
  }
  const events = new FocusTarget();
  let paused = false;
  vi.stubGlobal('window', events);
  vi.stubGlobal('HTMLElement', FocusTarget);
  const input = bindFlightInputListeners({
    domElement: new EventTarget() as HTMLElement,
    isDisposed: () => false,
    isPaused: () => paused,
    getCameraMode: () => 'chase',
    onSelectCameraMode: vi.fn(),
    onToggleAutopilot: vi.fn(),
    onCycleFlaps: vi.fn(),
    onPointerDrag: vi.fn(),
    onWheelZoom: vi.fn(),
  });
  const key = (type: 'keydown' | 'keyup', code: string, repeat = false) =>
    events.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat }));
  return {
    input,
    key,
    events,
    pause: (active: boolean) => {
      paused = active;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('flight input sampling', () => {
  it('keeps a short tap for one simulation step even across a zero-time redraw', () => {
    const { input, key } = controls();
    key('keydown', 'KeyD');
    key('keyup', 'KeyD');
    input.sampleKeys(0);
    expect(input.sampleKeys(1 / 30).has('KeyD')).toBe(true);
    expect(input.sampleKeys(1 / 30).size).toBe(0);
    input.dispose();
  });
  it('discards queued turns when focus moves into a text field', () => {
    const { input, key, events } = controls();
    key('keydown', 'KeyD');
    events.tagName = 'INPUT';
    events.dispatchEvent(new Event('focusin'));
    key('keydown', 'KeyA');
    events.tagName = 'BODY';
    expect(input.sampleKeys(1 / 60).size).toBe(0);
    input.dispose();
  });
  it('does not replay a paused tap or a held key after leaving the window', () => {
    const { input, key, events, pause } = controls();
    key('keydown', 'KeyA');
    pause(true);
    input.sampleKeys(0);
    key('keydown', 'KeyE');
    key('keyup', 'KeyE');
    pause(false);
    expect(input.sampleKeys(1 / 30).size).toBe(0);
    key('keydown', 'ArrowLeft');
    events.dispatchEvent(new Event('blur'));
    key('keydown', 'ArrowLeft', true);
    expect(input.sampleKeys(1 / 30).size).toBe(0);
    key('keydown', 'KeyQ');
    input.clear();
    expect(input.sampleKeys(1 / 30).size).toBe(0);
    input.dispose();
    key('keydown', 'KeyD');
    expect(input.sampleKeys(1 / 30).size).toBe(0);
  });
});
