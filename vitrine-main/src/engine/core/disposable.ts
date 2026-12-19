export type CleanupFn = () => void;

/**
 * Deterministic LIFO resource disposer for graphics scenes.
 * Guarantees that every listener, observer, RAF loop, and GPU object
 * is torn down even if one disposer throws.
 */
export class DisposableBag {
  private readonly cleanups: CleanupFn[] = [];
  private disposed = false;

  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Register an arbitrary cleanup callback. Runs immediately if already disposed. */
  add(cleanup: CleanupFn): CleanupFn {
    if (this.disposed) {
      cleanup();
      return () => {};
    }
    this.cleanups.push(cleanup);
    return cleanup;
  }

  /** Register any object with a `.dispose()` method (e.g. Three.js resources, Tweakpane). */
  track<T extends { dispose: () => void }>(resource: T): T {
    this.add(() => resource.dispose());
    return resource;
  }

  /** Attach an event listener and automatically remove it on dispose. */
  listen<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    listener: (ev: WindowEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  listen<K extends keyof DocumentEventMap>(
    target: Document,
    type: K,
    listener: (ev: DocumentEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    listener: (ev: HTMLElementEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;
  listen(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void;
  listen(
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void {
    target.addEventListener(type, listener, options);
    this.add(() => target.removeEventListener(type, listener, options));
  }

  /** Run all registered cleanups in reverse registration order (LIFO). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (let i = this.cleanups.length - 1; i >= 0; i -= 1) {
      const fn = this.cleanups[i];
      if (!fn) continue;
      try {
        fn();
      } catch (error) {
        console.error('[DisposableBag] Cleanup error:', error);
      }
    }
    this.cleanups.length = 0;
  }
}
