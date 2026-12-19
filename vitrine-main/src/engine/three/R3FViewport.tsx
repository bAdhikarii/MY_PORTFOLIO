import { useSceneRuntime } from '@engine/core/SceneContext';
import { useViewportControls } from '@engine/core/viewport-controls';
import { Canvas, type CanvasProps, useFrame, useThree } from '@react-three/fiber';
import { type ReactNode, useEffect, useRef } from 'react';
import * as THREE from 'three';

interface R3FRuntimeBridgeProps {
  entities?: number | null;
  entityLabel?: string;
}

function R3FRuntimeBridge({ entities = null, entityLabel = 'meshes' }: R3FRuntimeBridgeProps) {
  const { gl, scene, camera } = useThree();
  const { telemetry, viewportControls } = useSceneRuntime();
  const lastNowRef = useRef<number | null>(null);

  useEffect(() => {
    telemetry.reset();
    telemetry.setBackend(gl.capabilities.isWebGL2 ? 'WebGL2 (R3F)' : 'WebGL1 (R3F)');

    return viewportControls.registerCaptureHandler(() => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    });
  }, [camera, gl, scene, telemetry, viewportControls]);

  useFrame(() => {
    const now = performance.now();
    const deltaMs = lastNowRef.current === null ? 16.67 : now - lastNowRef.current;
    lastNowRef.current = now;

    telemetry.recordFrame(deltaMs, {
      backend: gl.capabilities.isWebGL2 ? 'WebGL2 (R3F)' : 'WebGL1 (R3F)',
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      entities,
      entityLabel,
    });
  });

  return null;
}

export interface R3FViewportProps extends Omit<CanvasProps, 'children'> {
  children: ReactNode;
  entities?: number | null;
  entityLabel?: string;
}

/**
 * Standardized @react-three/fiber v9 canvas host wired with ACES tone mapping,
 * live DPR control, PNG capture, and TelemetryStore reporting.
 */
export function R3FViewport({
  children,
  entities,
  entityLabel,
  dpr,
  gl,
  className = 'h-full w-full',
  ...rest
}: R3FViewportProps) {
  const { viewportControls } = useSceneRuntime();
  const vpState = useViewportControls(viewportControls);
  const resolvedDpr: CanvasProps['dpr'] =
    dpr ?? (vpState.dprMode === 'auto' ? [1, 2] : Number(vpState.dprMode));

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <Canvas
        dpr={resolvedDpr}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
          ...(typeof gl === 'object' && gl !== null ? gl : {}),
        }}
        {...rest}
      >
        <R3FRuntimeBridge entities={entities} entityLabel={entityLabel} />
        {children}
      </Canvas>
    </div>
  );
}
