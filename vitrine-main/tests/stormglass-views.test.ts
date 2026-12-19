import { DisposableBag } from '@engine/core/disposable';
import { InspectorRegistryStore } from '@engine/core/inspector';
import type { SceneRuntimeContextValue } from '@engine/core/SceneContext';
import type { ThreeWebGPUContext } from '@engine/three/ThreeWebGPUViewport';
import { setUpCamera } from '@scenes/three-stormglass/camera';
import { DEFAULT_PARAMS } from '@scenes/three-stormglass/config/constants';
import { cameraMenu } from '@scenes/three-stormglass/config/shots';
import { Group, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { expect, it, vi } from 'vitest';

class TestCanvas extends EventTarget {
  style = {};
}

it('keeps the camera menu in sync across shortcuts, direct cuts and walk takeovers', () => {
  const changes: Array<number | null> = [];
  const canvas = new TestCanvas();
  const disposables = new DisposableBag();
  const camera = new PerspectiveCamera(50, 16 / 9);
  const keyboard = new EventTarget();
  vi.stubGlobal('window', keyboard);
  vi.stubGlobal('Element', TestCanvas);
  try {
    const heave = new Vector3(0.23, -1.64, 0.82);
    const nav = setUpCamera(
      { camera, canvas, disposables } as ThreeWebGPUContext,
      { ...DEFAULT_PARAMS },
      { inspectorStore: new InspectorRegistryStore() } as SceneRuntimeContextValue,
      new Group(),
      (id) => changes.push(id),
      (_, offset) => offset.copy(heave),
    );
    expect(changes).toEqual([1]);
    const press = (code: string) =>
      keyboard.dispatchEvent(Object.assign(new Event('keydown'), { code }));
    for (const view of cameraMenu) {
      press((/^[0-9]$/.test(view.shortcut) ? 'Digit' : 'Key') + view.shortcut);
      expect(changes.at(-1)).toBe(view.number);
      expect(nav.getCamera().airborne).toBe(view.motion === 'drone');
    }
    press('KeyO');
    nav.update(0);
    const afloat = camera.position.clone();
    const horizon = camera.quaternion.clone();
    heave.y += 1;
    nav.update(1 / 60);
    expect(camera.position.y).toBeCloseTo(afloat.y + 1, 6);
    expect(camera.quaternion.angleTo(horizon)).toBeLessThan(1e-6);
    press('KeyW');
    nav.update(0);
    expect(nav.getCamera().onFoot).toBe(true);
    expect(camera.position.length()).toBeLessThan(5);
    press('KeyT');
    nav.update(0);
    const ledge = camera.position.clone();
    heave.y -= 2;
    nav.update(1 / 60);
    expect(ledge.y).toBeLessThan(0);
    expect(camera.position.distanceTo(ledge)).toBeLessThan(1e-7);
    press('KeyW');
    nav.update(0);
    expect(nav.getCamera().onFoot).toBe(true);
    expect(camera.position.length()).toBeLessThan(5);
    nav.setShot(0);
    canvas.dispatchEvent(new Event('dblclick'));
    press('KeyW');
    expect(changes.slice(-2)).toEqual([10, 11]);
    nav.setShot(7);
    nav.update(0);
    const eye = camera.position.clone();
    press('KeyW');
    nav.update(0);
    expect(camera.position.distanceTo(eye)).toBeLessThan(1e-7);
    nav.setCamera([0, 2, 3], [0, 2, 0]);
    nav.setCamera([0, 2, 4], [0, 2, 0]);
    nav.startWalk();
    expect(changes.slice(-4)).toEqual([7, 1, null, 1]);
    disposables.dispose();
    press('Digit0');
    expect(changes.at(-1)).toBe(1);
  } finally {
    disposables.dispose();
    vi.unstubAllGlobals();
  }
});
