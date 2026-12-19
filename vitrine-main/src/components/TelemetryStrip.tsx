import { type TelemetryStore, useTelemetrySnapshot } from '@engine/core/telemetry';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { TelemetrySparkline } from './inspector/TelemetrySparkline';

interface TelemetryStripProps {
  store: TelemetryStore;
  accentColor: string;
}

function formatCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString();
}

/**
 * Self-contained translucent glass telemetry bar — readable on any light or dark 3D backdrop
 * without darkening or tinting the underlying canvas.
 * Click to expand the live 60-frame oscilloscope & GPU diagnostics popover.
 */
export function TelemetryStrip({ store, accentColor }: TelemetryStripProps) {
  const snap = useTelemetrySnapshot(store);

  const dotColor =
    snap.fps >= 55
      ? 'bg-[#4fd19b]'
      : snap.fps >= 30
        ? 'bg-[#f0b857]'
        : snap.fps > 0
          ? 'bg-[#f28c63]'
          : 'bg-[#5f6776]';

  const isWebGpu = snap.backend.toLowerCase().includes('webgpu');

  return (
    <Popover>
      <PopoverTrigger
        aria-label="Open performance diagnostics"
        className="pointer-events-auto group flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.12] bg-[#0b0e14]/74 px-3 py-1.5 font-mono text-[11px] tracking-tight text-[#d6dce8] shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-sm transition-colors hover:border-white/[0.2] hover:bg-[#0b0e14]/84 hover:text-white focus-visible:outline-1 focus-visible:outline-white/30 sm:gap-3 sm:px-3.5"
      >
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
          <span className="font-medium text-[#f4f7fc] tabular-nums">
            {snap.fps > 0 ? snap.fps : '--'}
          </span>
          <span className="text-[10px] text-[#9aa4b6]">fps</span>
        </span>

        <span className="hidden text-[#b4becf] tabular-nums sm:inline">
          {snap.frameTimeMs > 0 ? `${snap.frameTimeMs.toFixed(1)}ms` : '--'}
        </span>

        <span className="h-2.5 w-px bg-white/[0.16]" />

        <span className={isWebGpu ? 'text-[#7be3b8]' : 'text-[#9cc6ff]'}>
          <span className="sm:hidden">{isWebGpu ? 'WebGPU' : 'WebGL2'}</span>
          <span className="hidden sm:inline">{snap.backend}</span>
        </span>

        {snap.entities !== null && (
          <>
            <span className="hidden h-2.5 w-px bg-white/[0.16] sm:inline-block" />
            <span className="hidden text-[#b4becf] tabular-nums sm:inline">
              <span className="text-[#f0f4fa]">{formatCompact(snap.entities)}</span>{' '}
              {snap.entityLabel}
            </span>
          </>
        )}
      </PopoverTrigger>

      <PopoverContent
        side="top"
        align="start"
        sideOffset={10}
        aria-label="Live GPU Telemetry"
        className="pointer-events-auto z-40 w-[min(300px,calc(100vw-1.5rem))] rounded-2xl border border-white/[0.12] bg-[#0b0e14]/82 p-3 shadow-[0_16px_44px_rgba(0,0,0,0.42)] backdrop-blur-xl backdrop-saturate-150"
      >
        <TelemetrySparkline store={store} accentColor={accentColor} />
      </PopoverContent>
    </Popover>
  );
}
