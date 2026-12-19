import { withBaseUrl } from '@app/paths';
import type { SceneMeta } from '@app/scene-types';
import { useMediaQuery } from '@app/use-media-query';
import type { TelemetryStore } from '@engine/core/telemetry';
import { Button } from '@ui-sdk/react/button';
import { Eye } from 'lucide-react';
import { TelemetryStrip } from '../TelemetryStrip';

interface SceneOverlaysProps {
  meta: SceneMeta;
  accentColor: string;
  telemetry: TelemetryStore;
  cleanCaptureMode: boolean;
  isProgressiveLoading: boolean;
  loadingPct: number;
  hudVisible: boolean;
  hintVisible: boolean;
  isCompact: boolean;
  controlsOpen: boolean;
  onRestoreHud: () => void;
}

export function SceneOverlays({
  meta,
  accentColor,
  telemetry,
  cleanCaptureMode,
  isProgressiveLoading,
  loadingPct,
  hudVisible,
  hintVisible,
  isCompact,
  controlsOpen,
  onRestoreHud,
}: SceneOverlaysProps) {
  const touch = useMediaQuery('(pointer: coarse)');
  const defaultHint = isCompact
    ? '1 finger orbit · Pinch zoom'
    : (meta.controlsHint ?? 'Drag to orbit · Scroll to zoom');
  return (
    <>
      {!cleanCaptureMode && (
        <div
          aria-hidden={!isProgressiveLoading}
          className={`pointer-events-none fixed inset-0 z-15 flex items-center justify-center transition-opacity duration-500 ${
            isProgressiveLoading ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {meta.previewPoster && isProgressiveLoading && (
            <img
              src={withBaseUrl(meta.previewPoster)}
              alt=""
              className="h-full w-full scale-[1.02] object-cover opacity-55 blur-[2px]"
            />
          )}
          <div className="absolute flex flex-col items-center gap-2 rounded-full border border-white/[0.12] bg-[#0b0e14]/82 px-4 py-2 shadow-[0_12px_36px_rgba(0,0,0,0.42)] backdrop-blur-sm">
            <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.04em] text-[#dce3ef]">
              <span
                className="h-1.5 w-1.5 animate-pulse rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              <span>Loading {loadingPct}%</span>
            </div>
            <div className="h-[2px] w-28 overflow-hidden rounded-full bg-white/[0.12]">
              <div
                className="h-full rounded-full transition-[width] duration-150"
                style={{
                  width: `${loadingPct}%`,
                  backgroundColor: accentColor,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {!hudVisible && !cleanCaptureMode && (
        <Button
          onClick={onRestoreHud}
          aria-label="Restore HUD"
          className="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-30 flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0b0e14]/78 px-3.5 text-[11.5px] font-medium text-[#d6dce8] shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-sm transition-colors hover:border-white/25 hover:bg-[#0b0e14]/88 hover:text-white md:h-auto md:px-3 md:py-1.5 md:text-[11px]"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>HUD</span>
        </Button>
      )}

      <div className="pointer-events-none fixed right-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-20 flex flex-wrap-reverse items-end gap-x-3 gap-y-2">
        <div
          inert={!hudVisible || (isCompact && controlsOpen)}
          className={`transition-opacity duration-200 ${
            hudVisible && !(isCompact && controlsOpen) ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <TelemetryStrip store={telemetry} accentColor={accentColor} />
        </div>

        <div
          aria-hidden="true"
          className={`ml-auto max-w-full truncate rounded-full border border-white/[0.1] bg-[#0b0e14]/74 px-3 py-1.5 font-mono text-[10px] tracking-wide text-[#c8d0de] shadow-[0_8px_24px_rgba(0,0,0,0.24)] backdrop-blur-sm transition-opacity duration-700 md:text-[10.5px] ${
            hintVisible && hudVisible && !controlsOpen ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {(touch || isCompact ? meta.compactControlsHint : undefined) ?? defaultHint}
        </div>
      </div>
    </>
  );
}
