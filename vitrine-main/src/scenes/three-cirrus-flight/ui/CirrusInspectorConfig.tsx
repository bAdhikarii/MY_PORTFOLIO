import type { RefObject } from 'react';
import type {
  InspectorExtensionSpec,
  InspectorPresetSpec,
  InspectorSectionSpec,
} from '@engine/core/inspector';
import type {
  CameraMode,
  CirrusParams,
  CirrusSceneInternalHandle,
  FlightTelemetry,
  RadioStationId,
  WeatherPreset,
} from '../types';
import {
  CabinRadioSection,
  CameraShotsSection,
  FlightTelemetrySection,
  TimeOfDaySection,
  WeatherRegimeSection,
} from './InspectorSections';

export const CIRRUS_INSPECTOR_PRESETS: InspectorPresetSpec<CirrusParams>[] = [
  {
    id: 'golden-cumulus',
    label: 'Golden Cumulus',
    values: {
      weather: 'golden-cumulus',
      sunElevation: 16,
      sunAzimuth: 222,
      cloudCoverage: 0.58,
      autopilot: true,
    },
  },
  {
    id: 'clear-alpine',
    label: 'Clear Alpine',
    values: {
      weather: 'clear-alpine',
      sunElevation: 34,
      sunAzimuth: 196,
      cloudCoverage: 0.24,
      autopilot: true,
    },
  },
  {
    id: 'overcast-rain',
    label: 'Overcast Rain',
    values: {
      weather: 'overcast-rain',
      sunElevation: 19,
      sunAzimuth: 208,
      cloudCoverage: 0.84,
      autopilot: true,
    },
  },
  {
    id: 'thunderstorm',
    label: 'Thunderstorm',
    values: {
      weather: 'thunderstorm',
      sunElevation: 12,
      sunAzimuth: 228,
      cloudCoverage: 0.92,
      autopilot: true,
    },
  },
  {
    id: 'imc-storm',
    label: 'IMC Blind',
    values: {
      weather: 'imc-storm',
      sunElevation: 14,
      sunAzimuth: 224,
      cloudCoverage: 0.95,
      autopilot: true,
    },
  },
];

export const CIRRUS_INSPECTOR_SECTIONS: InspectorSectionSpec<keyof CirrusParams & string>[] = [
  {
    id: 'atmosphere',
    title: 'Sun & Cloud Density',
    controls: [
      {
        type: 'slider',
        key: 'sunElevation',
        label: 'Sun elevation',
        min: 1.5,
        max: 65,
        step: 0.5,
        unit: '°',
      },
      {
        type: 'slider',
        key: 'sunAzimuth',
        label: 'Sun azimuth',
        min: 0,
        max: 360,
        step: 1,
        unit: '°',
      },
      {
        type: 'slider',
        key: 'cloudCoverage',
        label: 'Cloud coverage',
        min: 0.05,
        max: 0.95,
        step: 0.02,
      },
    ],
  },
  {
    id: 'flight-deck',
    title: 'Flight Deck & Autopilot',
    controls: [
      {
        type: 'toggle',
        key: 'autopilot',
        label: 'Grand Tour Autopilot (P)',
        hint: 'Tap A/D to trim a turn, hold to bank, release to level. Q/E applies rudder. W/S adjusts speed.',
      },
      {
        type: 'slider',
        key: 'flaps',
        label: 'Flaps (G)',
        min: 0,
        max: 1,
        step: 0.5,
      },
    ],
  },
];

export function useCirrusInspectorExtensions(state: {
  activeWeather: WeatherPreset;
  activeSunElevation: number;
  activeSunAzimuth: number;
  activeCameraMode: CameraMode;
  activeRadioStation: RadioStationId;
  activeRadioVolume: number;
  telemetry: FlightTelemetry | null;
  handleRef: RefObject<CirrusSceneInternalHandle | null>;
}): InspectorExtensionSpec[] {
  const { handleRef } = state;
  return [
    {
      id: 'weather-regime',
      title: 'Weather Regime',
      placement: 'section',
      defaultOpen: true,
      render: () => (
        <WeatherRegimeSection
          activeWeather={state.activeWeather}
          onSelectWeather={(weather) => handleRef.current?.setWeather(weather)}
        />
      ),
    },
    {
      id: 'time-of-day',
      title: 'Time of Day',
      placement: 'section',
      defaultOpen: true,
      render: () => (
        <TimeOfDaySection
          sunElevation={state.activeSunElevation}
          sunAzimuth={state.activeSunAzimuth}
          onSelectTimeOfDay={(elev, azim) => handleRef.current?.setTimeOfDay(elev, azim)}
        />
      ),
    },
    {
      id: 'camera-shots',
      title: 'Camera Views',
      placement: 'section',
      defaultOpen: true,
      render: () => (
        <CameraShotsSection
          activeMode={state.activeCameraMode}
          onSelectShot={(shotId) => handleRef.current?.setShot(shotId)}
        />
      ),
    },
    {
      id: 'cabin-radio',
      title: 'Cabin Radio',
      placement: 'section',
      defaultOpen: false,
      render: () => (
        <CabinRadioSection
          activeStation={state.activeRadioStation}
          volume={state.activeRadioVolume}
          onSelectStation={(stationId) => handleRef.current?.setRadio(stationId)}
          onVolumeChange={(vol) => handleRef.current?.setRadioVolume(vol)}
        />
      ),
    },
    {
      id: 'flight-telemetry',
      title: 'G1000 Telemetry',
      placement: 'section',
      defaultOpen: false,
      render: () => <FlightTelemetrySection telemetry={state.telemetry} />,
    },
  ];
}
