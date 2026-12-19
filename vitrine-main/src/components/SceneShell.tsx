import type { RegisteredScene } from '@app/scene-types';
import { useIsCompactViewport } from '@app/use-media-query';
import { InspectorRegistryStore } from '@engine/core/inspector';
import { SceneHudTarget, SceneRuntimeContext } from '@engine/core/SceneContext';
import { TelemetryStore } from '@engine/core/telemetry';
import { useViewportControls, ViewportControlStore } from '@engine/core/viewport-controls';
import { Suspense, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { StudioInspector } from './inspector/StudioInspector';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { SceneOverlays } from './shell/SceneOverlays';
import { SceneTopBar } from './shell/SceneTopBar';
import { useStageBridge } from './shell/use-stage-bridge';

interface SceneShellProps {
  scene: RegisteredScene;
}

export function SceneShell({ scene }: SceneShellProps) {
  const { meta, Component } = scene;
  const navigate = useNavigate();
  const location = useLocation();

  const cleanCaptureMode = useMemo(() => {
    const query = new URLSearchParams(location.search);
    return query.get('clean') === '1' || query.get('hud') === '0';
  }, [location.search]);

  const telemetry = useMemo(() => new TelemetryStore(), []);
  const viewportControls = useMemo(() => new ViewportControlStore(), []);
  const inspectorStore = useMemo(() => new InspectorRegistryStore(), []);
  const vpState = useViewportControls(viewportControls);
  const isProgressiveLoading = vpState.loadingProgress !== null && vpState.loadingProgress < 1;
  const loadingPct = Math.round((vpState.loadingProgress ?? 0) * 100);

  const isCompact = useIsCompactViewport();
  const [controlsOpen, setControlsOpen] = useState(
    cleanCaptureMode ? false : (meta.inspectorDefaultOpen ?? false),
  );
  const [hudVisible, setHudVisible] = useState(!cleanCaptureMode);
  const [hintVisible, setHintVisible] = useState(!cleanCaptureMode);
  const [hudTarget, setHudTarget] = useState<HTMLDivElement | null>(null);

  const { isFullscreen, toggleFullscreen } = useStageBridge({
    meta,
    viewportControls,
    setHudVisible,
    setControlsOpen,
    setHintVisible,
  });

  const accentColor = meta.engine === 'three' ? '#5ca4ff' : '#f28c63';
  const engineLabel = meta.engine === 'three' ? 'Three.js' : 'PixiJS';
  const stageBackdrop = meta.backdropColor ?? '#0b0e14';

  const contextValue = useMemo(
    () => ({
      meta,
      telemetry,
      viewportControls,
      inspectorStore,
    }),
    [meta, telemetry, viewportControls, inspectorStore],
  );

  return (
    <SceneRuntimeContext.Provider value={contextValue}>
      <div className="scene-stage" style={{ backgroundColor: stageBackdrop }}>
        <SceneErrorBoundary sceneTitle={meta.title}>
          <Suspense
            fallback={
              <div
                className="flex h-full w-full items-center justify-center"
                style={{ backgroundColor: stageBackdrop }}
              >
                <div className="flex items-center gap-2.5 text-xs text-[#8f98a8]">
                  <span
                    className="h-1.5 w-1.5 animate-pulse rounded-full"
                    style={{ backgroundColor: accentColor }}
                  />
                  <span>Initializing {engineLabel} WebGPU viewport...</span>
                </div>
              </div>
            }
          >
            <SceneHudTarget.Provider value={hudTarget}>
              <Component />
            </SceneHudTarget.Provider>
          </Suspense>
        </SceneErrorBoundary>

        <div className="pointer-events-none fixed top-[max(0.75rem,env(safe-area-inset-top))] right-3 left-3 z-20 flex items-start gap-3">
          <SceneTopBar
            meta={meta}
            accentColor={accentColor}
            hudVisible={hudVisible}
            isCompact={isCompact}
            controlsOpen={controlsOpen}
            vpState={vpState}
            viewportControls={viewportControls}
            onSelectScene={(id) => void navigate(`/scenes/${id}`)}
            onGoHome={() => void navigate('/')}
            onToggleControls={() => setControlsOpen((prev) => !prev)}
            onHudMount={!cleanCaptureMode && !isProgressiveLoading ? setHudTarget : null}
          />

          <StudioInspector
            open={controlsOpen}
            hudVisible={hudVisible}
            isFullscreen={isFullscreen}
            onToggleOpen={() => setControlsOpen((prev) => !prev)}
            onHideHud={() => setHudVisible(false)}
            onToggleFullscreen={toggleFullscreen}
          />
        </div>

        <SceneOverlays
          meta={meta}
          accentColor={accentColor}
          telemetry={telemetry}
          cleanCaptureMode={cleanCaptureMode}
          isProgressiveLoading={isProgressiveLoading}
          loadingPct={loadingPct}
          hudVisible={hudVisible}
          hintVisible={hintVisible}
          isCompact={isCompact}
          controlsOpen={controlsOpen}
          onRestoreHud={() => setHudVisible(true)}
        />
      </div>
    </SceneRuntimeContext.Provider>
  );
}
