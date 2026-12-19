import { useSceneInspector } from '@engine/core/inspector';
import { useSceneRuntime } from '@engine/core/SceneContext';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CIRRUS_PARAMS } from './config/constants';
import { createCirrusFlightScene } from './scene';
import type {
  CameraMode,
  CirrusParams,
  CirrusSceneInternalHandle,
  CockpitToastEvent,
  FlightTelemetry,
  RadioStationId,
  WeatherPreset,
} from './types';
import {
  CIRRUS_INSPECTOR_PRESETS,
  CIRRUS_INSPECTOR_SECTIONS,
  useCirrusInspectorExtensions,
} from './ui/CirrusInspectorConfig';
import { CockpitToast } from './ui/CockpitToast';
import { FlightInstrumentDock } from './ui/FlightInstrumentDock';

export default function ThreeCirrusFlightPage() {
  const { viewportControls, inspectorStore } = useSceneRuntime();
  const handleRef = useRef<CirrusSceneInternalHandle | null>(null);
  const [activeCameraMode, setActiveCameraMode] = useState<CameraMode>(
    DEFAULT_CIRRUS_PARAMS.cameraMode,
  );
  const [activeWeather, setActiveWeather] = useState<WeatherPreset>(DEFAULT_CIRRUS_PARAMS.weather);
  const [activeSunElevation, setActiveSunElevation] = useState<number>(
    DEFAULT_CIRRUS_PARAMS.sunElevation,
  );
  const [activeSunAzimuth, setActiveSunAzimuth] = useState<number>(
    DEFAULT_CIRRUS_PARAMS.sunAzimuth,
  );
  const [activeRadioStation, setActiveRadioStation] = useState<RadioStationId>(
    DEFAULT_CIRRUS_PARAMS.radioStation,
  );
  const [activeRadioVolume, setActiveRadioVolume] = useState<number>(
    DEFAULT_CIRRUS_PARAMS.radioVolume,
  );
  const [cockpitToast, setCockpitToast] = useState<CockpitToastEvent | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [telemetry, setTelemetry] = useState<FlightTelemetry | null>(null);
  const [dockExpanded, setDockExpanded] = useState(false);

  const isCleanMode =
    typeof window !== 'undefined' &&
    (() => {
      const q = new URLSearchParams(window.location.search);
      return q.get('clean') === '1' || q.get('hud') === '0' || q.has('clean');
    })();
  const [hudVisible, setHudVisible] = useState(!isCleanMode);

  useEffect(() => {
    if (isCleanMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === 'h') setHudVisible((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCleanMode]);

  const showCockpitToast = useCallback(
    (toast: CockpitToastEvent) => {
      if (isCleanMode) return;
      setCockpitToast(toast);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setCockpitToast(null);
        toastTimerRef.current = null;
      }, 1800);
    },
    [isCleanMode],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const inspectorExtensions = useCirrusInspectorExtensions({
    activeWeather,
    activeSunElevation,
    activeSunAzimuth,
    activeCameraMode,
    activeRadioStation,
    activeRadioVolume,
    telemetry,
    handleRef,
  });

  const params = useSceneInspector<CirrusParams>({
    title: 'Cirrus SR22T G7',
    defaults: DEFAULT_CIRRUS_PARAMS,
    presets: CIRRUS_INSPECTOR_PRESETS,
    sections: CIRRUS_INSPECTOR_SECTIONS,
    extensions: inspectorExtensions,
    onChange: (key, value) => {
      if (key === 'cameraMode') setActiveCameraMode(value as CameraMode);
      else if (key === 'weather') setActiveWeather(value as WeatherPreset);
      else if (key === 'sunElevation') setActiveSunElevation(value as number);
      else if (key === 'sunAzimuth') setActiveSunAzimuth(value as number);
      else if (key === 'radioStation') setActiveRadioStation(value as RadioStationId);
      else if (key === 'radioVolume') setActiveRadioVolume(value as number);
    },
  });

  useEffect(() => {
    return viewportControls.registerDirectorActions({
      setLayerVisible: (id: string, visible: boolean) =>
        viewportControls.setLayerVisible(id, visible),
      setShot: (shotId: number) => handleRef.current?.setShot(shotId),
      setWeather: (weather: WeatherPreset) => handleRef.current?.setWeather(weather),
      setTimeOfDay: (sunElevation: number, sunAzimuth?: number) =>
        handleRef.current?.setTimeOfDay(sunElevation, sunAzimuth),
      setCloudCoverage: (coverage: number) => handleRef.current?.setCloudCoverage(coverage),
      setAutopilot: (enabled: boolean) => handleRef.current?.setAutopilot(enabled),
      setFlaps: (flaps: number) => handleRef.current?.setFlaps(flaps),
      setCockpitLook: (yawDeg: number, pitchDeg: number) =>
        handleRef.current?.setCockpitLook(yawDeg, pitchDeg),
      setRadio: (stationId: RadioStationId) => handleRef.current?.setRadio(stationId),
      setRadioVolume: (volume: number) => handleRef.current?.setRadioVolume(volume),
      getTelemetry: () => handleRef.current?.getTelemetry(),
      getMetrics: () => handleRef.current?.getMetrics(),
      reset: () => handleRef.current?.reset(),
    });
  }, [viewportControls]);

  const setup = useCallback(
    async (ctx: ThreeWebGPUContext) => {
      const handle = await createCirrusFlightScene(ctx, params, viewportControls, {
        onParamsSync: (patch) => {
          if (patch.cameraMode !== undefined) setActiveCameraMode(patch.cameraMode);
          if (patch.weather !== undefined) setActiveWeather(patch.weather);
          if (patch.sunElevation !== undefined) setActiveSunElevation(patch.sunElevation);
          if (patch.sunAzimuth !== undefined) setActiveSunAzimuth(patch.sunAzimuth);
          if (patch.radioStation !== undefined) setActiveRadioStation(patch.radioStation);
          if (patch.radioVolume !== undefined) setActiveRadioVolume(patch.radioVolume);
          inspectorStore.notifyMutation();
        },
        onTelemetry: setTelemetry,
        onCockpitToast: showCockpitToast,
      });
      handleRef.current = handle;
      return handle.controller;
    },
    [inspectorStore, params, showCockpitToast, viewportControls],
  );

  return (
    <>
      <ThreeWebGPUViewport
        setup={setup}
        cameraFov={48}
        cameraNear={0.15}
        cameraFar={360000}
        toneMappingExposure={1.0}
      />
      {!isCleanMode && hudVisible && activeCameraMode !== 'cockpit' && (
        <FlightInstrumentDock
          telemetry={telemetry}
          activeWeather={activeWeather}
          sunElevation={activeSunElevation}
          sunAzimuth={activeSunAzimuth}
          activeRadioStation={activeRadioStation}
          expanded={dockExpanded}
          onExpandedChange={setDockExpanded}
          onSelectWeather={(weather) => handleRef.current?.setWeather(weather)}
          onSelectTimeOfDay={(elev, azim) => handleRef.current?.setTimeOfDay(elev, azim)}
          onCycleRadio={() => handleRef.current?.cycleRadio()}
          onEnterCockpit={() => {
            setDockExpanded(false);
            handleRef.current?.setShot(2);
            showCockpitToast({ tag: 'CAM 2', label: 'G7 Cockpit', detail: 'Press 1 for External' });
          }}
        />
      )}
      {!isCleanMode && cockpitToast && (
        <CockpitToast
          toast={cockpitToast}
          raised={dockExpanded && activeCameraMode !== 'cockpit'}
        />
      )}
    </>
  );
}
