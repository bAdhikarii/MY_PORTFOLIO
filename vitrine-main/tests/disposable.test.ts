import { DisposableBag } from '@engine/core/disposable';
import { describe, expect, it, vi } from 'vitest';

describe('DisposableBag', () => {
  it('runs registered cleanups and tracked disposables in LIFO order', () => {
    const bag = new DisposableBag();
    const order: string[] = [];

    expect(bag.isDisposed).toBe(false);

    const first = vi.fn(() => order.push('first'));
    const returned = bag.add(first);
    expect(returned).toBe(first);

    const resource = {
      id: 'mesh-1',
      dispose: vi.fn(() => order.push('resource')),
    };
    expect(bag.track(resource)).toBe(resource);

    bag.add(() => order.push('last'));

    bag.dispose();

    expect(bag.isDisposed).toBe(true);
    expect(order).toEqual(['last', 'resource', 'first']);
    expect(first).toHaveBeenCalledTimes(1);
    expect(resource.dispose).toHaveBeenCalledTimes(1);
  });

  it('is idempotent across repeated dispose() calls', () => {
    const bag = new DisposableBag();
    const cleanup = vi.fn();
    const resource = { dispose: vi.fn() };

    bag.add(cleanup);
    bag.track(resource);

    bag.dispose();
    bag.dispose();
    bag.dispose();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(resource.dispose).toHaveBeenCalledTimes(1);
  });

  it('immediately disposes callbacks and resources added after dispose()', () => {
    const bag = new DisposableBag();
    bag.dispose();

    const lateCleanup = vi.fn();
    const returned = bag.add(lateCleanup);
    expect(lateCleanup).toHaveBeenCalledTimes(1);
    expect(returned).not.toBe(lateCleanup);

    const lateResource = { dispose: vi.fn() };
    expect(bag.track(lateResource)).toBe(lateResource);
    expect(lateResource.dispose).toHaveBeenCalledTimes(1);
  });

  it('continues running remaining cleanups when a cleanup throws', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const bag = new DisposableBag();
      const order: string[] = [];

      bag.add(() => order.push('bottom'));
      bag.add(() => {
        order.push('throwing');
        throw new Error('boom');
      });
      bag.add(() => order.push('top'));

      expect(() => bag.dispose()).not.toThrow();
      expect(bag.isDisposed).toBe(true);
      expect(order).toEqual(['top', 'throwing', 'bottom']);
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('binds and automatically removes EventTarget listeners on dispose()', () => {
    const bag = new DisposableBag();
    const target = new EventTarget();
    const onPing = vi.fn();

    bag.listen(target, 'ping', onPing);

    target.dispatchEvent(new Event('ping'));
    expect(onPing).toHaveBeenCalledTimes(1);

    bag.dispose();

    target.dispatchEvent(new Event('ping'));
    expect(onPing).toHaveBeenCalledTimes(1);
  });
});
