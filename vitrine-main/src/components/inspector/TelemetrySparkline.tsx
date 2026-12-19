import { type TelemetryStore, useTelemetrySnapshot } from '@engine/core/telemetry';

interface TelemetrySparklineProps {
  store: TelemetryStore;
  accentColor: string;
}

function formatCompact(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString();
}

export function TelemetrySparkline({ store, accentColor }: TelemetrySparklineProps) {
  const snap = useTelemetrySnapshot(store);

  const width = 264;
  const height = 56;
  const maxMs = 26;
  const samples = snap.frameHistory;

  const points: string[] = [];
  if (samples.length > 1) {
    const stepX = width / (samples.length - 1);
    for (let i = 0; i < samples.length; i += 1) {
      const ms = Math.min(samples[i] ?? 0, maxMs);
      const x = i * stepX;
      const y = height - (ms / maxMs) * (height - 8) - 4;
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
  }

  const linePath = points.length > 1 ? `M ${points.join(' L ')}` : '';
  const areaPath = points.length > 1 ? `${linePath} L ${width},${height} L 0,${height} Z` : '';

  const y60 = height - (16.67 / maxMs) * (height - 8) - 4;
  const y120 = height - (8.33 / maxMs) * (height - 8) - 4;

  const isWebGpu = snap.backend.toLowerCase().includes('webgpu');
  const fpsTone =
    snap.fps >= 55
      ? 'text-[#6ee7b7]'
      : snap.fps >= 30
        ? 'text-[#fbbf24]'
        : snap.fps > 0
          ? 'text-[#fb7185]'
          : 'text-[#6b7280]';

  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/35 p-3">
      {/* Top readout */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span
            className={`font-mono text-xl font-semibold tracking-tight tabular-nums ${fpsTone}`}
          >
            {snap.fps > 0 ? snap.fps : '--'}
          </span>
          <span className="font-mono text-[10px] text-[#7c8596]">fps</span>
          <span className="font-mono text-[11px] text-[#9aa4b4] tabular-nums">
            {snap.frameTimeMs > 0 ? `${snap.frameTimeMs.toFixed(1)}ms` : '--'}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
            isWebGpu
              ? 'border-[#4fd19b]/35 bg-[#4fd19b]/10 text-[#7be3b8]'
              : 'border-[#5ca4ff]/30 bg-[#5ca4ff]/10 text-[#9cc6ff]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${isWebGpu ? 'bg-[#4fd19b]' : 'bg-[#5ca4ff]'}`}
          />
          {snap.backend}
        </span>
      </div>

      {/* Live 60-frame oscilloscope */}
      <div className="relative mt-2.5 overflow-hidden rounded-lg border border-white/[0.05] bg-[#07080b]/80">
        <svg viewBox={`0 0 ${width} ${height}`} className="block h-14 w-full" aria-hidden="true">
          <defs>
            <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {/* Reference frame-budget lines */}
          <line
            x1="0"
            y1={y60}
            x2={width}
            y2={y60}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="2 3"
          />
          <line
            x1="0"
            y1={y120}
            x2={width}
            y2={y120}
            stroke="rgba(79,209,155,0.16)"
            strokeDasharray="2 3"
          />
          {areaPath && <path d={areaPath} fill="url(#spark-fill)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
        <div className="pointer-events-none absolute top-1 right-1.5 font-mono text-[9px] text-[#565f70]">
          p95 {snap.p95FrameTimeMs > 0 ? `${snap.p95FrameTimeMs.toFixed(1)}ms` : '--'}
        </div>
      </div>

      {/* Compact metric tiles */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono text-[10px]">
        <MetricCell label="Draws" value={snap.drawCalls !== null ? String(snap.drawCalls) : '—'} />
        <MetricCell
          label={snap.entities !== null ? snap.entityLabel : 'Tris'}
          value={
            snap.entities !== null
              ? formatCompact(snap.entities)
              : snap.triangles !== null
                ? formatCompact(snap.triangles)
                : '—'
          }
        />
        <MetricCell
          label="Heap"
          value={snap.memoryMb !== null ? `${snap.memoryMb.toFixed(0)} MB` : '—'}
        />
      </div>
    </div>
  );
}

function MetricCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/[0.05] bg-white/[0.025] px-2 py-1.5">
      <div className="truncate text-[9px] text-[#6d7687]">{label}</div>
      <div className="mt-0.5 truncate text-[11px] font-medium text-[#e6eaf2] tabular-nums">
        {value}
      </div>
    </div>
  );
}
