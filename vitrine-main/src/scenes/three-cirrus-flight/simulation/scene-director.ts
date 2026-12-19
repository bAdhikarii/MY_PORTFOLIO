import * as THREE from 'three/webgpu';
import type { FlightAudioController } from '../audio/flight-audio';
import {
  CAMERA_MODE_BY_SHOT,
  CRUISE_ALTITUDE_METERS,
  DEFAULT_CIRRUS_PARAMS,
} from '../config/constants';
import { getRadioStation, RADIO_STATIONS } from '../config/radio.catalog';
import { TIME_OF_DAY_PRESETS, WEATHER_OPTIONS } from '../config/weather.presets';
import type {
  AtmosphereCloudsHandle,
  CirrusParams,
  CirrusSceneHandle,
  CirrusStageMetrics,
  CreateCirrusSceneCallbacks,
  FlightDynamicsHandle,
  FlightTelemetry,
  RadioStationId,
  TerrainWorldHandle,
  WeatherPreset,
} from '../types';

function isValidRadioStation(stationId: string): stationId is RadioStationId {
  return RADIO_STATIONS.some((s) => s.id === stationId);
}

export interface SceneDirectorState {
  currentRadioStation: RadioStationId;
  currentRadioVolume: number;
  cloudsVisible: boolean;
  weatherFxVisible: boolean;
  lastElapsed: number;
  emaFps: number;
  lastTelemetry: FlightTelemetry;
}

export interface SceneDirectorActions extends CirrusSceneHandle {
  cycleWeather(): void;
  cycleTimeOfDay(): void;
  cycleRadio(): void;
}

export function createSceneDirector(deps: {
  params: CirrusParams;
  state: SceneDirectorState;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  isWebGPU: boolean;
  readyMs: number;
  atmosphere: AtmosphereCloudsHandle;
  terrain: TerrainWorldHandle;
  flightDynamics: FlightDynamicsHandle;
  audio: FlightAudioController;
  callbacks?: CreateCirrusSceneCallbacks;
  stepSimulation: (dt: number, elapsed: number) => void;
}): SceneDirectorActions {
  const {
    params,
    state,
    camera,
    renderer,
    isWebGPU,
    readyMs,
    atmosphere,
    terrain,
    flightDynamics,
    audio,
    callbacks,
    stepSimulation,
  } = deps;

  const syncParams = (patch: Partial<CirrusParams>) => {
    Object.assign(params, patch);
    callbacks?.onParamsSync?.(patch);
  };

  const setShot = (shotId: number) => {
    const mode = CAMERA_MODE_BY_SHOT[shotId];
    if (!mode) return;
    syncParams({ cameraMode: mode });
    flightDynamics.setCameraMode(mode);
    atmosphere.resetTemporalHistory?.();
    stepSimulation(0, state.lastElapsed);
  };

  const setWeather = (weather: WeatherPreset) => {
    syncParams({ weather });
    atmosphere.resetTemporalHistory?.();
    for (let i = 0; i < 6; i += 1) {
      atmosphere.update({
        dt: 0.45,
        elapsed: state.lastElapsed,
        camera,
        aircraftPos: flightDynamics.aircraftPosition,
        aircraftVel: flightDynamics.aircraftVelocity,
        cameraMode: params.cameraMode,
        weather: params.weather,
        sunElevation: params.sunElevation,
        sunAzimuth: params.sunAzimuth,
        cloudCoverage: params.cloudCoverage,
        cloudsVisible: state.cloudsVisible,
        weatherFxVisible: state.weatherFxVisible,
      });
    }
    stepSimulation(0, state.lastElapsed);
  };

  const setTimeOfDay = (sunElevation: number, sunAzimuth?: number) => {
    const patch: Partial<CirrusParams> = {
      sunElevation: THREE.MathUtils.clamp(sunElevation, 1.5, 65),
    };
    if (sunAzimuth !== undefined && Number.isFinite(sunAzimuth)) {
      patch.sunAzimuth = ((sunAzimuth % 360) + 360) % 360;
    }
    syncParams(patch);
    stepSimulation(0, state.lastElapsed);
  };

  const setCloudCoverage = (coverage: number) => {
    syncParams({ cloudCoverage: THREE.MathUtils.clamp(coverage, 0.05, 0.95) });
    stepSimulation(0, state.lastElapsed);
  };

  const setAutopilot = (enabled: boolean) => {
    syncParams({ autopilot: Boolean(enabled) });
    flightDynamics.setAutopilot(Boolean(enabled));
  };

  const setFlaps = (flaps: number) => {
    const clamped = THREE.MathUtils.clamp(flaps, 0, 1);
    syncParams({ flaps: clamped });
    flightDynamics.setFlaps(clamped);
  };

  const setCockpitLook = (yawDeg: number, pitchDeg: number) => {
    if (params.cameraMode !== 'cockpit') {
      syncParams({ cameraMode: 'cockpit' });
      flightDynamics.setCameraMode('cockpit');
      atmosphere.resetTemporalHistory?.();
    }
    flightDynamics.setCockpitLook(yawDeg, pitchDeg);
    stepSimulation(0, state.lastElapsed);
  };

  const setRadio = (stationId: RadioStationId) => {
    if (!isValidRadioStation(stationId)) return;
    state.currentRadioStation = stationId;
    syncParams({ radioStation: stationId });
    audio.setRadioStation?.(stationId);
  };

  const setRadioVolume = (volume: number) => {
    const clamped = THREE.MathUtils.clamp(volume, 0, 1);
    state.currentRadioVolume = clamped;
    syncParams({ radioVolume: clamped });
    audio.setRadioVolume?.(clamped);
  };

  const cycleWeather = () => {
    const curIdx = WEATHER_OPTIONS.findIndex((opt) => opt.id === params.weather);
    const next = WEATHER_OPTIONS[(curIdx + 1) % WEATHER_OPTIONS.length] ?? WEATHER_OPTIONS[0];
    if (!next) return;
    setWeather(next.id);
    callbacks?.onCockpitToast?.({ tag: 'WX', label: next.label, detail: next.tag });
  };

  const cycleTimeOfDay = () => {
    let closestIdx = 0;
    let closestErr = Number.POSITIVE_INFINITY;
    for (let i = 0; i < TIME_OF_DAY_PRESETS.length; i += 1) {
      const preset = TIME_OF_DAY_PRESETS[i];
      if (!preset) continue;
      const err =
        Math.abs(params.sunElevation - preset.sunElevation) * 3 +
        Math.abs(params.sunAzimuth - preset.sunAzimuth) * 0.2;
      if (err < closestErr) {
        closestErr = err;
        closestIdx = i;
      }
    }
    const next =
      TIME_OF_DAY_PRESETS[(closestIdx + 1) % TIME_OF_DAY_PRESETS.length] ?? TIME_OF_DAY_PRESETS[0];
    if (!next) return;
    setTimeOfDay(next.sunElevation, next.sunAzimuth);
    callbacks?.onCockpitToast?.({
      tag: 'SKY',
      label: next.label,
      detail: `${next.sunElevation}° SUN`,
    });
  };

  const cycleRadio = () => {
    const curIdx = RADIO_STATIONS.findIndex((s) => s.id === state.currentRadioStation);
    const next = RADIO_STATIONS[(curIdx + 1) % RADIO_STATIONS.length] ?? RADIO_STATIONS[0];
    setRadio(next.id);
    const spec = getRadioStation(next.id);
    callbacks?.onCockpitToast?.({
      tag: `COM1 ${spec.freqMhz}`,
      label: spec.label,
      detail: spec.callsign,
    });
  };

  const reset = () => {
    state.currentRadioStation = DEFAULT_CIRRUS_PARAMS.radioStation;
    state.currentRadioVolume = DEFAULT_CIRRUS_PARAMS.radioVolume;
    audio.setRadioStation?.(state.currentRadioStation);
    audio.setRadioVolume?.(state.currentRadioVolume);
    syncParams({ ...DEFAULT_CIRRUS_PARAMS });
    flightDynamics.reset();
    atmosphere.resetTemporalHistory?.();
    setWeather(DEFAULT_CIRRUS_PARAMS.weather);
  };

  const getMetrics = (): CirrusStageMetrics => ({
    fps: Math.round(state.emaFps * 10) / 10,
    drawCalls: renderer.info.render.drawCalls ?? renderer.info.render.calls ?? 0,
    triangles: renderer.info.render.triangles ?? 0,
    isWebGPU,
    readyMs,
    weather: params.weather,
    cameraMode: params.cameraMode,
    region: state.lastTelemetry.region,
    cruiseAltitudeMeters: CRUISE_ALTITUDE_METERS,
    autopilot: params.autopilot,
    telemetry: { ...state.lastTelemetry },
    tileStats: terrain.getTileStats(),
  });

  return {
    applyParams: (nextParams) => {
      Object.assign(params, nextParams);
      stepSimulation(0, state.lastElapsed);
    },
    setShot,
    setWeather,
    setTimeOfDay,
    setCloudCoverage,
    setAutopilot,
    setFlaps,
    setCockpitLook,
    setRadio,
    setRadioVolume,
    cycleWeather,
    cycleTimeOfDay,
    cycleRadio,
    getTelemetry: () => ({ ...state.lastTelemetry }),
    getMetrics,
    reset,
  };
}

export function createFlightSyncCallbacks(
  params: CirrusParams,
  callbacks?: CreateCirrusSceneCallbacks,
) {
  return {
    onCameraModeChange: (mode: CirrusParams['cameraMode']) => {
      if (params.cameraMode !== mode) {
        params.cameraMode = mode;
        callbacks?.onParamsSync?.({ cameraMode: mode });
      }
    },
    onAutopilotChange: (enabled: boolean) => {
      if (params.autopilot !== enabled) {
        params.autopilot = enabled;
        callbacks?.onParamsSync?.({ autopilot: enabled });
      }
    },
    onFlapsChange: (flaps: number) => {
      if (Math.abs(params.flaps - flaps) > 0.001) {
        params.flaps = flaps;
        callbacks?.onParamsSync?.({ flaps });
      }
    },
  };
}

export function buildCirrusLayerToggles(deps: {
  aircraftGroup: THREE.Group;
  state: SceneDirectorState;
  atmosphere: AtmosphereCloudsHandle;
  terrain: TerrainWorldHandle;
}) {
  const { aircraftGroup, state, atmosphere, terrain } = deps;
  return [
    {
      id: 'aircraft',
      label: 'Aircraft',
      visible: true,
      onChange: (visible: boolean) => {
        aircraftGroup.visible = visible;
      },
    },
    {
      id: 'clouds',
      label: 'Volumetric Clouds',
      visible: true,
      onChange: (visible: boolean) => {
        state.cloudsVisible = visible;
        atmosphere.resetTemporalHistory?.();
      },
    },
    {
      id: 'terrain',
      label: 'Real-Earth Terrain',
      visible: true,
      onChange: (visible: boolean) => terrain.setTerrainVisible(visible),
    },
    {
      id: 'ocean',
      label: 'Endless Ocean',
      visible: true,
      onChange: (visible: boolean) => terrain.setOceanVisible?.(visible),
    },
    {
      id: 'weatherFx',
      label: 'Weather FX',
      visible: true,
      onChange: (visible: boolean) => {
        state.weatherFxVisible = visible;
      },
    },
  ];
}
