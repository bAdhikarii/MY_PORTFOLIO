import type {
  FlightTelemetry,
  G1000AvionicsHandle,
  RadioPlaybackState,
  RadioStationId,
  SatelliteMapSource,
} from '../types';
import {
  buildFallbackTopoCanvas,
  computeActiveNavSolution,
  createScreenCanvas,
  UPDATE_INTERVAL_SEC,
} from './canvas-primitives';
import { renderMfd } from './mfd-renderer';
import { renderPfd } from './pfd-renderer';

export interface CreateG1000AvionicsOptions {
  /** Optional real-DEM height sampler used for fallback hypsometric topo before satellite atlas arrives. */
  sampleElevation?: (x: number, z: number) => number;
  /** Optional initial satellite base atlas source. */
  initialSatelliteMapSource?: SatelliteMapSource | null;
}

export function createG1000Avionics(options: CreateG1000AvionicsOptions = {}): G1000AvionicsHandle {
  const pfd = createScreenCanvas();
  const mfd = createScreenCanvas();
  let fallbackTopoCanvas: HTMLCanvasElement | null = null;
  const getFallbackTopoCanvas = (): HTMLCanvasElement => {
    if (!fallbackTopoCanvas) {
      fallbackTopoCanvas = buildFallbackTopoCanvas(options.sampleElevation);
    }
    return fallbackTopoCanvas;
  };

  let satelliteMapSource: SatelliteMapSource | null = options.initialSatelliteMapSource ?? null;
  let forceRedraw = true;
  let accumulator = 0;
  let hasRenderedOnce = false;
  let wasCockpitView = false;
  let disposed = false;

  let lastRadioStation: RadioStationId | undefined;
  let lastRadioState: RadioPlaybackState | undefined;

  function setSatelliteMapSource(source: SatelliteMapSource): void {
    if (disposed) return;
    satelliteMapSource = source;
    forceRedraw = true;
  }

  function update(
    dt: number,
    elapsed: number,
    telemetry: FlightTelemetry,
    isCockpitView = true,
  ): void {
    if (disposed) return;

    if (isCockpitView && !wasCockpitView) {
      forceRedraw = true;
    }
    wasCockpitView = isCockpitView;

    if (telemetry.radioStation !== lastRadioStation || telemetry.radioState !== lastRadioState) {
      lastRadioStation = telemetry.radioStation;
      lastRadioState = telemetry.radioState;
      forceRedraw = true;
    }

    const interval = isCockpitView ? UPDATE_INTERVAL_SEC : 1.0;
    accumulator += Math.max(0, dt);
    if (hasRenderedOnce && !forceRedraw && accumulator < interval) return;
    accumulator = accumulator % interval;
    hasRenderedOnce = true;
    forceRedraw = false;

    const nav = computeActiveNavSolution(telemetry);
    renderPfd(pfd.ctx, elapsed, telemetry, nav);
    pfd.texture.needsUpdate = true;
    renderMfd(mfd.ctx, elapsed, telemetry, nav, satelliteMapSource, getFallbackTopoCanvas);
    mfd.texture.needsUpdate = true;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    satelliteMapSource = null;
    pfd.texture.dispose();
    mfd.texture.dispose();
    pfd.canvas.width = 0;
    pfd.canvas.height = 0;
    mfd.canvas.width = 0;
    mfd.canvas.height = 0;
    if (fallbackTopoCanvas) {
      fallbackTopoCanvas.width = 0;
      fallbackTopoCanvas.height = 0;
      fallbackTopoCanvas = null;
    }
  }

  return {
    pfdTexture: pfd.texture,
    mfdTexture: mfd.texture,
    setSatelliteMapSource,
    update,
    dispose,
  };
}
