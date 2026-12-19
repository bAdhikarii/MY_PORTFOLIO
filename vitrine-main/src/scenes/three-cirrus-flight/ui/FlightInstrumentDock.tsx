import { Button } from '@ui-sdk/react/button';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Separator } from '@ui-sdk/react/separator';
import { ChevronUp, Gauge, Radio } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { CRUISE_FLIGHT_LEVEL } from '../config/constants';
import { getRadioStation } from '../config/radio.catalog';
import { TIME_OF_DAY_PRESETS, WEATHER_OPTIONS } from '../config/weather.presets';
import type { FlightTelemetry, RadioStationId, TimeOfDayPresetId, WeatherPreset } from '../types';
import { AttitudeIndicator } from './AttitudeIndicator';
import { resolveClosestTimePreset } from './InspectorSections';

const WEATHER_SHORT_LABELS: Record<WeatherPreset, string> = {
  'golden-cumulus': 'Golden',
  'clear-alpine': 'Clear',
  'overcast-rain': 'Rain',
  thunderstorm: 'Storm',
  'imc-storm': 'IMC Blind',
};

export interface FlightInstrumentDockProps {
  telemetry: FlightTelemetry | null;
  activeWeather: WeatherPreset;
  sunElevation: number;
  sunAzimuth: number;
  activeRadioStation: RadioStationId;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onSelectWeather: (weather: WeatherPreset) => void;
  onSelectTimeOfDay: (sunElevation: number, sunAzimuth: number) => void;
  onCycleRadio: () => void;
  onEnterCockpit: () => void;
}

export function FlightInstrumentDock({
  telemetry,
  activeWeather,
  sunElevation,
  sunAzimuth,
  activeRadioStation,
  expanded,
  onExpandedChange,
  onSelectWeather,
  onSelectTimeOfDay,
  onCycleRadio,
  onEnterCockpit,
}: FlightInstrumentDockProps) {
  const collapseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current !== null) {
        window.clearTimeout(collapseTimerRef.current);
      }
    };
  }, []);

  const handleMouseEnter = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    onExpandedChange(true);
  }, [onExpandedChange]);

  const handleMouseLeave = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
    }
    collapseTimerRef.current = window.setTimeout(() => {
      onExpandedChange(false);
      collapseTimerRef.current = null;
    }, 120);
  }, [onExpandedChange]);

  const tasKt = Math.round(telemetry?.tasKt ?? 213);
  const flStr = telemetry ? `FL${Math.round(telemetry.altFt / 100)}` : CRUISE_FLIGHT_LEVEL;
  const hdgNum = telemetry ? ((Math.round(telemetry.headingDeg) % 360) + 360) % 360 || 360 : 340;
  const hdgStr = `${String(hdgNum).padStart(3, '0')}°`;
  const oatStr = `${Math.round(telemetry?.oatC ?? -56)}°C`;
  const rollDeg = telemetry?.rollDeg ?? 0;
  const pitchDeg = telemetry?.pitchDeg ?? 0;

  const weatherLabel = WEATHER_SHORT_LABELS[activeWeather];
  const isStormWeather = activeWeather === 'imc-storm' || activeWeather === 'thunderstorm';
  const activeTimePresetId = resolveClosestTimePreset(sunElevation, sunAzimuth);
  const radioSpec = getRadioStation(activeRadioStation);
  const isRadioOn = activeRadioStation !== 'off';

  return (
    <section
      aria-label="External flight quick-deck"
      data-expanded={expanded ? 'true' : 'false'}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocusCapture={handleMouseEnter}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          handleMouseLeave();
        }
      }}
      className={`pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 hidden -translate-x-1/2 flex-col overflow-hidden border transition-[width,border-radius,background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] [@media(min-width:1180px)_and_(min-height:640px)]:flex ${
        expanded
          ? 'w-[544px] rounded-2xl border-white/[0.16] bg-[#080d17]/88 shadow-[0_18px_48px_rgba(0,0,0,0.5)] backdrop-blur-xl backdrop-saturate-150'
          : 'w-[304px] rounded-[17px] border-white/[0.12] bg-[#0b0e14]/74 shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-sm hover:border-white/[0.2] hover:bg-[#0b0e14]/84'
      }`}
    >
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          expanded
            ? 'pointer-events-auto grid-rows-[1fr] opacity-100'
            : 'pointer-events-none grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="w-[544px] space-y-2.5 px-3.5 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AttitudeIndicator rollDeg={rollDeg} pitchDeg={pitchDeg} size={26} showTicks />
                <div className="flex items-center gap-2 font-mono text-[11px] tracking-tight tabular-nums text-[#dce4f0]">
                  <span className="font-semibold text-white">{tasKt} KTAS</span>
                  <span className="text-white/20">·</span>
                  <span className="text-sky-200">{flStr}</span>
                  <span className="text-white/20">·</span>
                  <span className="text-[#cbd6e8]">{hdgStr}</span>
                  <span className="text-white/20">·</span>
                  <span className="text-[#95a3ba]">OAT {oatStr}</span>
                </div>
              </div>

              <Button
                type="button"
                onClick={onEnterCockpit}
                title="Enter 2024 G7 Cockpit (2)"
                className="flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/18 px-2.5 text-[11px] font-medium whitespace-nowrap text-sky-100 transition-colors hover:border-sky-400/70 hover:bg-sky-500/28 hover:text-white"
              >
                <Gauge className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span>Cockpit</span>
              </Button>
            </div>

            <Separator orientation="horizontal" className="h-px w-full bg-white/[0.1]" />

            <div className="grid grid-cols-5 gap-1.5">
              {WEATHER_OPTIONS.map((opt) => {
                const isActive = opt.id === activeWeather;
                const isAlert = opt.id === 'imc-storm' || opt.id === 'thunderstorm';
                return (
                  <Button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectWeather(opt.id)}
                    className={
                      isActive
                        ? isAlert
                          ? 'flex h-7 cursor-pointer items-center justify-center rounded-lg border border-amber-400/55 bg-amber-500/22 px-1.5 text-[11px] font-medium whitespace-nowrap text-amber-100 transition-colors hover:border-amber-400/75 hover:bg-amber-500/30'
                          : 'flex h-7 cursor-pointer items-center justify-center rounded-lg border border-sky-400/50 bg-sky-500/20 px-1.5 text-[11px] font-medium whitespace-nowrap text-sky-100 transition-colors hover:border-sky-400/70 hover:bg-sky-500/28'
                        : 'flex h-7 cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-1.5 text-[11px] font-medium whitespace-nowrap text-[#c4cedf] transition-colors hover:border-white/[0.18] hover:bg-white/[0.08] hover:text-white'
                    }
                  >
                    {WEATHER_SHORT_LABELS[opt.id]}
                  </Button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <SegmentedControl<TimeOfDayPresetId>
                key={expanded ? 'time-open' : 'time-closed'}
                value={activeTimePresetId}
                onValueChange={(nextId) => {
                  const found = TIME_OF_DAY_PRESETS.find((preset) => preset.id === nextId);
                  if (found) {
                    onSelectTimeOfDay(found.sunElevation, found.sunAzimuth);
                  }
                }}
                aria-label="Time of day"
                className="grid flex-1 grid-flow-col auto-cols-fr rounded-lg border border-white/[0.08] bg-black/45 p-0.5"
              >
                <SegmentedControlIndicator className="rounded-[6px] bg-amber-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]" />
                {TIME_OF_DAY_PRESETS.map((preset) => (
                  <SegmentedControlItem
                    key={preset.id}
                    value={preset.id}
                    className="relative z-10 cursor-pointer rounded-[6px] px-2 py-1 text-center text-[11px] font-medium text-[#8b96a9] transition-colors hover:text-[#dce4f0] data-checked:text-amber-100"
                  >
                    {preset.label}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>

              <Separator orientation="vertical" className="h-5 w-px shrink-0 bg-white/[0.12]" />

              <Button
                type="button"
                onClick={onCycleRadio}
                title="Cycle Cabin Radio (B)"
                className={
                  isRadioOn
                    ? 'flex h-7 min-w-[124px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/18 px-2.5 font-mono text-[10.5px] font-medium whitespace-nowrap text-emerald-100 transition-colors hover:border-emerald-400/70 hover:bg-emerald-500/26'
                    : 'flex h-7 min-w-[124px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[11px] font-medium whitespace-nowrap text-[#9ca8bc] transition-colors hover:border-white/[0.18] hover:bg-white/[0.08] hover:text-white'
                }
              >
                <Radio
                  className={
                    isRadioOn
                      ? 'h-3 w-3 shrink-0 text-emerald-300'
                      : 'h-3 w-3 shrink-0 text-[#7d899d]'
                  }
                />
                <span>
                  {isRadioOn ? `${radioSpec.freqMhz} ${radioSpec.callsign}` : 'Radio Off'}
                </span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          expanded
            ? 'pointer-events-none grid-rows-[0fr] opacity-0'
            : 'pointer-events-auto grid-rows-[1fr] opacity-100'
        }`}
      >
        <div className="overflow-hidden">
          <div className="flex h-[34px] w-[304px] items-center justify-between px-3 font-mono text-[11px] tracking-tight text-[#d6dce8]">
            <div className="flex items-center gap-2">
              <AttitudeIndicator rollDeg={rollDeg} pitchDeg={pitchDeg} size={18} />
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-medium text-[#f4f7fc]">{tasKt} KT</span>
                <span className="text-white/25">·</span>
                <span className="text-[#9cc6ff]">{flStr}</span>
                <span className="text-white/25">·</span>
                <span className="text-[#c5d0e3]">{hdgStr}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Separator orientation="vertical" className="h-2.5 w-px bg-white/[0.16]" />
              <span
                className={`font-sans text-[11px] font-medium whitespace-nowrap ${
                  isStormWeather ? 'text-amber-200' : 'text-[#d8e1f0]'
                }`}
              >
                {weatherLabel}
              </span>
              <ChevronUp className="h-3 w-3 shrink-0 text-[#8b96a9]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
