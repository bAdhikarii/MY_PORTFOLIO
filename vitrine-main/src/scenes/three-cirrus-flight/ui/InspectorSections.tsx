import { Button } from '@ui-sdk/react/button';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { CAMERA_SHOTS } from '../config/constants';
import { getRadioStation, RADIO_STATIONS } from '../config/radio.catalog';
import { TIME_OF_DAY_PRESETS, WEATHER_OPTIONS } from '../config/weather.presets';
import type {
  CameraMode,
  FlightTelemetry,
  RadioStationId,
  TimeOfDayPresetId,
  WeatherPreset,
} from '../types';

export function resolveClosestTimePreset(
  sunElevation: number,
  sunAzimuth: number,
): TimeOfDayPresetId {
  let closest = TIME_OF_DAY_PRESETS[0];
  let bestErr = Number.POSITIVE_INFINITY;
  for (const preset of TIME_OF_DAY_PRESETS) {
    const err =
      Math.abs(sunElevation - preset.sunElevation) * 3 +
      Math.abs(sunAzimuth - preset.sunAzimuth) * 0.2;
    if (err < bestErr) {
      bestErr = err;
      closest = preset;
    }
  }
  return closest?.id ?? 'sunset';
}

export function WeatherRegimeSection({
  activeWeather,
  onSelectWeather,
}: {
  activeWeather: WeatherPreset;
  onSelectWeather: (weather: WeatherPreset) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 pt-1">
      {WEATHER_OPTIONS.map((opt) => {
        const isActive = opt.id === activeWeather;
        const isAlert = opt.id === 'imc-storm';
        return (
          <Button
            key={opt.id}
            onClick={() => onSelectWeather(opt.id)}
            className={
              isActive
                ? isAlert
                  ? 'flex cursor-pointer items-center justify-between rounded-lg border border-amber-400/55 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 transition-colors hover:border-amber-400/75 hover:bg-amber-500/28'
                  : 'flex cursor-pointer items-center justify-between rounded-lg border border-sky-400/45 bg-sky-500/18 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 transition-colors hover:border-sky-400/65 hover:bg-sky-500/25'
                : 'flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white'
            }
          >
            <span className="truncate">{opt.label}</span>
            <span className="font-mono text-[9px] opacity-70">{opt.tag}</span>
          </Button>
        );
      })}
    </div>
  );
}

export function TimeOfDaySection({
  sunElevation,
  sunAzimuth,
  onSelectTimeOfDay,
}: {
  sunElevation: number;
  sunAzimuth: number;
  onSelectTimeOfDay: (sunElevation: number, sunAzimuth: number) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-1.5 pt-1">
      {TIME_OF_DAY_PRESETS.map((preset) => {
        const isActive =
          Math.abs(sunElevation - preset.sunElevation) <= 1.2 &&
          Math.abs(sunAzimuth - preset.sunAzimuth) <= 10;
        return (
          <Button
            key={preset.id}
            onClick={() => onSelectTimeOfDay(preset.sunElevation, preset.sunAzimuth)}
            className={
              isActive
                ? 'flex cursor-pointer items-center justify-center rounded-lg border border-amber-400/50 bg-amber-500/20 px-2 py-1.5 text-[11px] font-medium text-amber-100 transition-colors hover:border-amber-400/70 hover:bg-amber-500/28'
                : 'flex cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white'
            }
          >
            {preset.label}
          </Button>
        );
      })}
    </div>
  );
}

export function CabinRadioSection({
  activeStation,
  volume,
  onSelectStation,
  onVolumeChange,
}: {
  activeStation: RadioStationId;
  volume: number;
  onSelectStation: (stationId: RadioStationId) => void;
  onVolumeChange: (volume: number) => void;
}) {
  const activeSpec = getRadioStation(activeStation);
  const volumePct = Math.round(volume * 100);

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex items-center justify-between text-[11px] text-[#848e9f]">
        <span>COM1 · Press B to cycle</span>
        <span
          className={
            activeStation === 'off' ? 'font-mono text-[#7c8799]' : 'font-mono text-emerald-300'
          }
        >
          {activeSpec.freqMhz} {activeSpec.callsign}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-1">
        {RADIO_STATIONS.map((station) => {
          const isActive = station.id === activeStation;
          return (
            <Button
              key={station.id}
              onClick={() => onSelectStation(station.id)}
              className={
                isActive
                  ? 'flex cursor-pointer items-center justify-between rounded-lg border border-emerald-400/45 bg-emerald-500/16 px-2.5 py-1.5 text-[11px] font-medium text-emerald-100 transition-colors hover:border-emerald-400/65 hover:bg-emerald-500/24'
                  : 'flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white'
              }
            >
              <span className="truncate">{station.label}</span>
              <span className="ml-2 shrink-0 font-mono text-[9.5px] opacity-75">
                {station.freqMhz} · {station.genre}
              </span>
            </Button>
          );
        })}
      </div>

      <div className="pt-0.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#848e9f]">
          <span>Cabin radio volume</span>
          <span className="font-mono text-[#dce2ec]">{volumePct}%</span>
        </div>
        <Slider
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onValueChange={(next) => {
            const v = Array.isArray(next) ? (next[0] ?? volume) : next;
            onVolumeChange(v);
          }}
          aria-label="Cabin radio volume"
        >
          <SliderControl className="relative flex h-5 w-full cursor-pointer items-center touch-none">
            <SliderTrack className="relative h-1 w-full rounded-full bg-white/[0.12]">
              <SliderIndicator className="h-full rounded-full bg-emerald-400/80" />
              <SliderThumb className="block h-3.5 w-3.5 rounded-full border border-white/60 bg-white shadow-sm" />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </div>
    </div>
  );
}

export function CameraShotsSection({
  activeMode,
  onSelectShot,
}: {
  activeMode: CameraMode;
  onSelectShot: (shotId: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 pt-1">
      {CAMERA_SHOTS.map((shot) => {
        const isActive = shot.mode === activeMode;
        return (
          <Button
            key={shot.id}
            onClick={() => onSelectShot(shot.id)}
            className={
              isActive
                ? 'flex cursor-pointer items-center justify-between rounded-lg border border-sky-400/45 bg-sky-500/18 px-2.5 py-1.5 text-[11px] font-medium text-sky-100 transition-colors hover:border-sky-400/65 hover:bg-sky-500/25'
                : 'flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white'
            }
          >
            <span className="truncate">{shot.label}</span>
            <span className="font-mono text-[9.5px] opacity-70">{shot.id}</span>
          </Button>
        );
      })}
    </div>
  );
}

export function FlightTelemetrySection({ telemetry }: { telemetry: FlightTelemetry | null }) {
  if (!telemetry) {
    return (
      <div className="pt-1 text-[11px] text-[#7c8799]">
        Initializing Garmin G1000 flight telemetry...
      </div>
    );
  }

  const hdg = String(((Math.round(telemetry.headingDeg) % 360) + 360) % 360 || 360).padStart(
    3,
    '0',
  );
  const bankSign = telemetry.rollDeg > 0.5 ? 'R' : telemetry.rollDeg < -0.5 ? 'L' : '';
  const bankStr = `${bankSign}${Math.abs(Math.round(telemetry.rollDeg))}°`;
  const flStr = `FL${Math.round(telemetry.altFt / 100)}`;

  const rows: readonly [string, string][] = [
    ['IAS / TAS', `${Math.round(telemetry.iasKt)} / ${Math.round(telemetry.tasKt)} kt`],
    ['ALT / AGL', `${flStr} · ${Math.round(telemetry.aglFt).toLocaleString()} AGL`],
    ['HDG / BANK', `${hdg}° · ${bankStr}`],
    ['WPT / OAT', `${telemetry.activeWaypoint} · ${Math.round(telemetry.oatC)}°C`],
    ['RPM / THR', `${Math.round(telemetry.rpm)} · ${Math.round(telemetry.throttle * 100)}%`],
  ];

  return (
    <div className="space-y-1 pt-1 font-mono text-[10.5px]">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex items-center justify-between rounded-md bg-white/[0.025] px-2 py-1"
        >
          <span className="text-[#7e8a9e]">{label}</span>
          <span className="text-[#dce4f0]">{value}</span>
        </div>
      ))}
    </div>
  );
}
