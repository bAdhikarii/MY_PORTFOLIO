import { useSceneRuntime } from '@engine/core/SceneContext';
import { Application as PixiReactApplication, useApplication, useTick } from '@pixi/react';
import { RendererType } from 'pixi.js';
import { type ComponentProps, type ReactNode, useEffect, useRef } from 'react';

interface PixiReactTelemetryBridgeProps {
  entities?: number | null;
  entityLabel?: string;
}

function PixiReactTelemetryBridge({
  entities = null,
  entityLabel = 'display objects',
}: PixiReactTelemetryBridgeProps) {
  const { app } = useApplication();
  const { telemetry } = useSceneRuntime();

  useEffect(() => {
    telemetry.reset();
    if (!app.renderer) return;
    const label =
      app.renderer.type === RendererType.WEBGPU ? 'WebGPU (@pixi/react)' : 'WebGL2 (@pixi/react)';
    telemetry.setBackend(label);
  }, [app, telemetry]);

  useTick((ticker) => {
    const label =
      app.renderer?.type === RendererType.WEBGPU ? 'WebGPU (@pixi/react)' : 'WebGL2 (@pixi/react)';
    telemetry.recordFrame(ticker.deltaMS, {
      backend: label,
      entities,
      entityLabel,
    });
  });

  return null;
}

export interface PixiReactViewportProps extends Omit<
  ComponentProps<typeof PixiReactApplication>,
  'children' | 'resizeTo'
> {
  children: ReactNode;
  entities?: number | null;
  entityLabel?: string;
  className?: string;
}

/**
 * Standardized @pixi/react v8 declarative canvas host integrated with
 * our shared TelemetryStore and responsive container sizing.
 */
export function PixiReactViewport({
  children,
  entities,
  entityLabel,
  className = 'h-full w-full',
  background = 0x0a0b0e,
  antialias = true,
  preference = 'webgpu',
  ...rest
}: PixiReactViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  return (
    <div ref={containerRef} className={`relative overflow-hidden ${className}`}>
      <PixiReactApplication
        resizeTo={containerRef}
        background={background}
        antialias={antialias}
        autoDensity
        resolution={Math.min(window.devicePixelRatio || 1, 2)}
        preference={preference}
        {...rest}
      >
        <PixiReactTelemetryBridge entities={entities} entityLabel={entityLabel} />
        {children}
      </PixiReactApplication>
    </div>
  );
}
