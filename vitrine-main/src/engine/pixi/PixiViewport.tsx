import { DisposableBag } from '@engine/core/disposable';
import { useSceneRuntime } from '@engine/core/SceneContext';
import type { TelemetryFrameStats } from '@engine/core/telemetry';
import { Application, type ApplicationOptions, RendererType } from 'pixi.js';
import { useEffect, useRef } from 'react';

export interface PixiSceneContext {
  readonly app: Application;
  readonly container: HTMLDivElement;
  readonly disposables: DisposableBag;
  readonly backend: 'WebGPU' | 'WebGL2' | 'Canvas';
  readonly setTelemetryExtra: (
    extra: Pick<TelemetryFrameStats, 'entities' | 'entityLabel'>,
  ) => void;
}

export interface PixiSceneController {
  /** Called every PixiJS ticker frame with scaled deltaSeconds and elapsedSeconds. */
  update?: (dt: number, elapsed: number) => void;
  /** Called whenever the viewport resizes. */
  resize?: (width: number, height: number) => void;
  /** Called when user triggers Reset (R or Inspector button). */
  reset?: () => void;
  /** Optional teardown called before Pixi Application.destroy(). */
  dispose?: () => void;
}

export type PixiSceneFactory = (
  ctx: PixiSceneContext,
) => PixiSceneController | Promise<PixiSceneController>;

export interface PixiViewportProps {
  setup: PixiSceneFactory;
  /** Defaults to 'webgpu' — PixiJS v8 automatically falls back to WebGL2 when WebGPU is unavailable. */
  preference?: 'webgpu' | 'webgl';
  background?: number | string;
  backgroundAlpha?: number;
  antialias?: boolean;
  maxResolution?: number;
  appOptions?: Partial<ApplicationOptions>;
  className?: string;
}

function resolveBackendName(rendererType: RendererType): 'WebGPU' | 'WebGL2' | 'Canvas' {
  if (rendererType === RendererType.WEBGPU) return 'WebGPU';
  if (rendererType === RendererType.WEBGL) return 'WebGL2';
  return 'Canvas';
}

/**
 * React 19 StrictMode-safe imperative host for PixiJS v8 (2D & @pixi/3d WebGPU/WebGL2) scenes.
 * Serializes async `app.init()` with unmount teardown and integrates universal
 * pause, time-scale, dynamic resolution, reset, and PNG capture controls.
 */
export function PixiViewport({
  setup,
  preference = 'webgpu',
  background = 0x0a0b0e,
  backgroundAlpha = 1,
  antialias = true,
  maxResolution = 2,
  appOptions,
  className = 'h-full w-full',
}: PixiViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const setupRef = useRef(setup);
  setupRef.current = setup;

  const { telemetry, viewportControls } = useSceneRuntime();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let initialized = false;
    let controller: PixiSceneController | null = null;
    let extraTelemetry: Pick<TelemetryFrameStats, 'entities' | 'entityLabel'> = {};

    const disposables = new DisposableBag();
    const app = new Application();

    telemetry.reset();

    const initPromise = app
      .init({
        preference,
        background,
        backgroundAlpha,
        antialias,
        autoDensity: true,
        resolution: viewportControls.resolveDpr(maxResolution),
        resizeTo: container,
        powerPreference: 'high-performance',
        ...appOptions,
      })
      .then(async () => {
        initialized = true;
        if (cancelled) return;

        const canvas = app.canvas;
        canvas.style.display = 'block';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        container.appendChild(canvas);

        const backend = resolveBackendName(app.renderer.type);
        telemetry.setBackend(backend);

        const ctx: PixiSceneContext = {
          app,
          container,
          disposables,
          backend,
          setTelemetryExtra: (extra) => {
            extraTelemetry = extra;
          },
        };

        const ctrl = await setupRef.current(ctx);
        if (cancelled) {
          ctrl?.dispose?.();
          return;
        }

        controller = ctrl;
        controller.resize?.(app.screen.width, app.screen.height);

        if (controller.reset) {
          disposables.add(viewportControls.registerResetHandler(controller.reset));
        }

        disposables.add(viewportControls.registerCanvasProvider(() => app.canvas));

        disposables.add(
          viewportControls.registerCaptureHandler(async () => {
            if (cancelled || !initialized) return null;
            try {
              return await app.renderer.extract.base64(app.stage);
            } catch {
              app.render();
              return app.canvas.toDataURL('image/png');
            }
          }),
        );

        let lastDprMode = viewportControls.state.dprMode;
        disposables.add(
          viewportControls.subscribe(() => {
            if (cancelled || viewportControls.state.dprMode === lastDprMode) return;
            lastDprMode = viewportControls.state.dprMode;
            const nextRes = viewportControls.resolveDpr(maxResolution);
            app.renderer.resolution = nextRes;
            app.resize();
            controller?.resize?.(app.screen.width, app.screen.height);
          }),
        );

        const resizeObserver = new ResizeObserver(() => {
          if (cancelled) return;
          app.resize();
          controller?.resize?.(app.screen.width, app.screen.height);
        });
        resizeObserver.observe(container);
        disposables.add(() => resizeObserver.disconnect());

        let elapsed = 0;
        const onTick = () => {
          if (cancelled) return;
          const deltaMs = app.ticker.deltaMS;
          const vp = viewportControls.state;
          const dt = vp.paused ? 0 : Math.min(deltaMs / 1000, 0.1) * vp.timeScale;
          elapsed += dt;

          controller?.update?.(dt, elapsed);

          telemetry.recordFrame(deltaMs, {
            backend,
            entities: extraTelemetry.entities,
            entityLabel: extraTelemetry.entityLabel,
          });
        };

        app.ticker.add(onTick);
        disposables.add(() => {
          if (app.ticker) {
            app.ticker.remove(onTick);
          }
        });
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('[PixiViewport] Failed to initialize PixiJS v8:', error);
        }
      });

    return () => {
      cancelled = true;
      const teardown = () => {
        try {
          controller?.dispose?.();
        } catch (error) {
          console.error('[PixiViewport] Controller dispose error:', error);
        }
        disposables.dispose();
        if (initialized) {
          app.destroy(
            { removeView: true },
            {
              children: true,
              texture: true,
              textureSource: true,
              context: false,
            },
          );
        }
      };

      // Wait for async init to settle before destroying to prevent Pixi v8 race errors.
      void initPromise.finally(teardown);
    };
  }, [
    antialias,
    appOptions,
    background,
    backgroundAlpha,
    maxResolution,
    preference,
    telemetry,
    viewportControls,
  ]);

  return <div ref={containerRef} className={`relative overflow-hidden ${className}`} />;
}
