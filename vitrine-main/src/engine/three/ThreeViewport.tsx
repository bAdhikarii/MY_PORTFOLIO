import { DisposableBag } from '@engine/core/disposable';
import { useSceneRuntime } from '@engine/core/SceneContext';
import type { TelemetryFrameStats } from '@engine/core/telemetry';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { disposeThreeRuntime } from './dispose';

export interface ThreeSceneContext {
  readonly container: HTMLDivElement;
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly disposables: DisposableBag;
  readonly setTelemetryExtra: (
    extra: Pick<TelemetryFrameStats, 'entities' | 'entityLabel'>,
  ) => void;
  getSize: () => { width: number; height: number; dpr: number };
}

export interface ThreeSceneController {
  /** Called once per animation frame with scaled deltaSeconds and elapsedSeconds. */
  update?: (dt: number, elapsed: number) => void;
  /** Optional custom render pass (e.g. EffectComposer / MRT). Defaults to renderer.render(scene, camera). */
  render?: (dt: number, elapsed: number) => void;
  /** Called when the viewport resizes. Camera aspect & renderer size are already updated. */
  resize?: (width: number, height: number, dpr: number) => void;
  /** Called when user triggers Reset (R or Inspector button). */
  reset?: () => void;
  /** Custom cleanup invoked before automatic scene/renderer disposal. */
  dispose?: () => void;
}

export type ThreeSceneFactory = (
  ctx: ThreeSceneContext,
) => ThreeSceneController | Promise<ThreeSceneController>;

export interface ThreeViewportProps {
  setup: ThreeSceneFactory;
  maxDpr?: number;
  antialias?: boolean;
  alpha?: boolean;
  toneMapping?: THREE.ToneMapping;
  toneMappingExposure?: number;
  cameraFov?: number;
  cameraNear?: number;
  cameraFar?: number;
  pauseWhenHidden?: boolean;
  className?: string;
}

/**
 * React 19 StrictMode-safe imperative host for high-performance Three.js WebGL2 scenes.
 * Integrates universal pause, time-scale, dynamic DPR, PNG snapshot capture,
 * context-loss recovery, telemetry reporting, and deterministic GPU disposal.
 */
export function ThreeViewport({
  setup,
  maxDpr = 2,
  antialias = true,
  alpha = false,
  toneMapping = THREE.ACESFilmicToneMapping,
  toneMappingExposure = 1.0,
  cameraFov = 48,
  cameraNear = 0.1,
  cameraFar = 500,
  pauseWhenHidden = true,
  className = 'h-full w-full',
}: ThreeViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const setupRef = useRef(setup);
  setupRef.current = setup;

  const { telemetry, viewportControls } = useSceneRuntime();
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let hiddenPaused = false;
    let controller: ThreeSceneController | null = null;
    let extraTelemetry: Pick<TelemetryFrameStats, 'entities' | 'entityLabel'> = {};

    const disposables = new DisposableBag();

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const getDpr = () => viewportControls.resolveDpr(maxDpr);

    const renderer = new THREE.WebGLRenderer({
      antialias,
      alpha,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });

    renderer.setPixelRatio(getDpr());
    renderer.setSize(width, height, false);
    renderer.toneMapping = toneMapping;
    renderer.toneMappingExposure = toneMappingExposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.info.autoReset = false;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(cameraFov, width / height, cameraNear, cameraFar);
    camera.position.set(0, 3, 10);

    const backendLabel = renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1';
    telemetry.reset();
    telemetry.setBackend(backendLabel);

    let currentWidth = width;
    let currentHeight = height;

    const handleResize = () => {
      if (disposed) return;
      const nextW = Math.max(container.clientWidth, 1);
      const nextH = Math.max(container.clientHeight, 1);
      const dpr = getDpr();
      currentWidth = nextW;
      currentHeight = nextH;

      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(nextW, nextH, false);
      controller?.resize?.(nextW, nextH, dpr);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    disposables.add(() => resizeObserver.disconnect());

    let lastDprMode = viewportControls.state.dprMode;
    disposables.add(
      viewportControls.subscribe(() => {
        if (viewportControls.state.dprMode !== lastDprMode) {
          lastDprMode = viewportControls.state.dprMode;
          handleResize();
        }
      }),
    );

    disposables.listen(
      canvas,
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        hiddenPaused = true;
        setContextLost(true);
      },
      false,
    );

    disposables.listen(
      canvas,
      'webglcontextrestored',
      () => {
        hiddenPaused = false;
        setContextLost(false);
      },
      false,
    );

    if (pauseWhenHidden) {
      disposables.listen(document, 'visibilitychange', () => {
        hiddenPaused = document.visibilityState !== 'visible';
      });
    }

    const ctx: ThreeSceneContext = {
      container,
      canvas,
      renderer,
      scene,
      camera,
      disposables,
      setTelemetryExtra: (extra) => {
        extraTelemetry = extra;
      },
      getSize: () => ({ width: currentWidth, height: currentHeight, dpr: getDpr() }),
    };

    let lastTime = performance.now();
    let elapsed = 0;

    disposables.add(viewportControls.registerCanvasProvider(() => canvas));

    disposables.add(
      viewportControls.registerCaptureHandler(() => {
        if (disposed) return null;
        if (controller?.render) {
          controller.render(0, elapsed);
        } else {
          renderer.render(scene, camera);
        }
        return canvas.toDataURL('image/png');
      }),
    );

    const tick = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(tick);

      const rawDeltaMs = now - lastTime;
      lastTime = now;
      if (hiddenPaused) return;

      const vp = viewportControls.state;
      const dt = vp.paused ? 0 : Math.min(rawDeltaMs / 1000, 0.1) * vp.timeScale;
      elapsed += dt;

      renderer.info.reset();
      controller?.update?.(dt, elapsed);

      if (controller?.render) {
        controller.render(dt, elapsed);
      } else {
        renderer.render(scene, camera);
      }

      telemetry.recordFrame(rawDeltaMs, {
        backend: backendLabel,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        entities: extraTelemetry.entities,
        entityLabel: extraTelemetry.entityLabel,
      });
    };

    Promise.resolve(setupRef.current(ctx))
      .then((ctrl) => {
        if (disposed) {
          ctrl?.dispose?.();
          return;
        }
        controller = ctrl;
        if (controller.reset) {
          disposables.add(viewportControls.registerResetHandler(controller.reset));
        }
        controller.resize?.(currentWidth, currentHeight, getDpr());
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      })
      .catch((error) => {
        console.error('[ThreeViewport] Failed to initialize scene:', error);
      });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      try {
        controller?.dispose?.();
      } catch (error) {
        console.error('[ThreeViewport] Controller dispose error:', error);
      }
      disposables.dispose();
      disposeThreeRuntime(scene, renderer);
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [
    alpha,
    antialias,
    cameraFar,
    cameraFov,
    cameraNear,
    maxDpr,
    pauseWhenHidden,
    telemetry,
    toneMapping,
    toneMappingExposure,
    viewportControls,
  ]);

  return (
    <div ref={containerRef} className={`relative overflow-hidden ${className}`}>
      {contextLost && (
        <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-[#0a0b0e]/85 backdrop-blur-sm">
          <div className="max-w-sm rounded-xl border border-white/[0.09] bg-[#0c0e14] p-5 text-sm">
            <p className="font-medium text-[#eceff4]">WebGL context lost</p>
            <p className="mt-1.5 text-[#8f98a8]">
              The GPU reset the rendering context. Wait a moment for automatic recovery or reload
              the scene.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
