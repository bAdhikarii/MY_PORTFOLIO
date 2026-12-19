import type {
  ActionControlSpec,
  SegmentedControlSpec,
  SliderControlSpec,
  ToggleControlSpec,
} from '@engine/core/inspector';
import { Button } from '@ui-sdk/react/button';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { type PointerEvent as ReactPointerEvent, useRef, useState } from 'react';

export function clampNumber(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function snapNumberStep(value: number, min: number, step: number): number {
  const snapped = Math.round((value - min) / step) * step + min;
  const decimals = Math.max(0, (step.toString().split('.')[1] ?? '').length);
  return Number(snapped.toFixed(decimals));
}

function formatNumber(value: number, step: number, precision?: number): string {
  const decimals =
    precision !== undefined ? precision : Math.min(4, (step.toString().split('.')[1] ?? '').length);
  return value.toFixed(decimals);
}

interface PrecisionSliderProps {
  spec: SliderControlSpec;
  value: number;
  defaultValue: number;
  modified: boolean;
  accentColor: string;
  onChange: (next: number) => void;
}

export function PrecisionSlider({
  spec,
  value,
  defaultValue,
  modified,
  accentColor,
  onChange,
}: PrecisionSliderProps) {
  const [scrubbing, setScrubbing] = useState(false);
  const scrubStartRef = useRef<{ x: number; startVal: number } | null>(null);
  const step = spec.step ?? (spec.max - spec.min) / 100;

  const handleReadoutDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.detail >= 2) {
      onChange(defaultValue);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubStartRef.current = { x: event.clientX, startVal: value };
    setScrubbing(true);
  };

  const handleReadoutMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = scrubStartRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const span = spec.max - spec.min;
    const sensitivity = event.shiftKey ? 0.0008 : 0.0045;
    const activeStep = event.shiftKey ? step * 0.1 : step;
    const next = clampNumber(
      snapNumberStep(start.startVal + dx * span * sensitivity, spec.min, activeStep),
      spec.min,
      spec.max,
    );
    onChange(next);
  };

  const handleReadoutUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    scrubStartRef.current = null;
    setScrubbing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className="group select-none py-1.5">
      <div className="mb-1 flex h-5 items-center justify-between gap-2">
        <button
          type="button"
          onDoubleClick={() => onChange(defaultValue)}
          className="cursor-default truncate text-left text-[11.5px] font-medium text-[#98a2b3] transition-colors group-hover:text-[#dde3ed]"
        >
          {spec.label}
        </button>

        <button
          type="button"
          onPointerDown={handleReadoutDown}
          onPointerMove={handleReadoutMove}
          onPointerUp={handleReadoutUp}
          onPointerCancel={handleReadoutUp}
          className={`cursor-ew-resize rounded px-1 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
            scrubbing ? 'bg-white/[0.12] text-white' : 'hover:bg-white/[0.06]'
          }`}
          style={{ color: scrubbing ? '#ffffff' : modified ? accentColor : '#d5dce8' }}
        >
          {formatNumber(value, step, spec.precision)}
          {spec.unit && <span className="ml-0.5 text-[#666f80]">{spec.unit}</span>}
        </button>
      </div>

      <Slider
        value={value}
        min={spec.min}
        max={spec.max}
        step={step}
        largeStep={step * 10}
        onValueChange={(next) => {
          if (typeof next === 'number') onChange(next);
        }}
        className="w-full"
      >
        <SliderControl
          onDoubleClick={() => onChange(defaultValue)}
          className="relative flex h-7 w-full cursor-pointer items-center touch-none md:h-4"
        >
          <SliderTrack className="relative h-[3px] w-full rounded-full bg-white/[0.12] md:h-[2px] md:bg-white/[0.1]">
            <SliderIndicator
              className="h-full rounded-full"
              style={{
                background: `linear-gradient(90deg, ${accentColor}70 0%, ${accentColor} 100%)`,
              }}
            />
            <SliderThumb
              aria-label={spec.label}
              className="h-4 w-4 rounded-full bg-[#f4f7fc] shadow-[0_0_0_2px_rgba(9,11,16,0.9),0_1px_5px_rgba(0,0,0,0.7)] transition-transform duration-150 group-hover:scale-110 data-dragging:scale-125 md:h-[11px] md:w-[11px]"
            />
          </SliderTrack>
        </SliderControl>
      </Slider>
    </div>
  );
}

interface PrecisionToggleProps {
  spec: ToggleControlSpec;
  value: boolean;
  accentColor: string;
  onChange: (next: boolean) => void;
}

export function PrecisionToggle({ spec, value, accentColor, onChange }: PrecisionToggleProps) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 md:py-1.5">
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-[#a4aebf] md:text-[11.5px]">{spec.label}</div>
        {spec.hint && <div className="mt-0.5 text-[10px] text-[#606878]">{spec.hint}</div>}
      </div>

      <Switch
        checked={value}
        onCheckedChange={onChange}
        aria-label={spec.label}
        className="relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.06] transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-white/40 md:h-[18px] md:w-8"
        style={
          value
            ? { backgroundColor: `${accentColor}48`, borderColor: `${accentColor}99` }
            : undefined
        }
      >
        <SwitchThumb
          className="pointer-events-none block h-4 w-4 translate-x-[2px] rounded-full bg-[#8690a2] transition-transform duration-150 data-checked:translate-x-[20px] data-checked:bg-white md:h-3 md:w-3 md:data-checked:translate-x-[16px]"
          style={value ? { boxShadow: `0 0 8px ${accentColor}` } : undefined}
        />
      </Switch>
    </div>
  );
}

interface PrecisionSegmentedProps {
  spec: SegmentedControlSpec;
  value: string;
  onChange: (next: string) => void;
}

export function PrecisionSegmented({ spec, value, onChange }: PrecisionSegmentedProps) {
  return (
    <div className="py-1.5">
      <div className="mb-1.5 text-[11.5px] font-medium text-[#98a2b3]">{spec.label}</div>
      <SegmentedControl
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        aria-label={spec.label}
        className="grid w-full grid-flow-col auto-cols-fr rounded-lg border border-white/[0.07] bg-black/40 p-0.5"
      >
        <SegmentedControlIndicator className="rounded-[6px] bg-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]" />
        {spec.options.map((opt) => (
          <SegmentedControlItem
            key={opt.value}
            value={opt.value}
            className="relative z-10 cursor-pointer rounded-[6px] px-2 py-1 text-center text-[11px] font-medium text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-checked:text-white"
          >
            {opt.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

interface PrecisionActionProps {
  spec: ActionControlSpec;
  accentColor: string;
}

export function PrecisionAction({ spec, accentColor }: PrecisionActionProps) {
  const isAccent = spec.tone === 'accent';
  return (
    <Button
      onClick={spec.onClick}
      className={`mt-1.5 flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors active:scale-[0.99] ${
        isAccent
          ? 'text-white'
          : 'border-white/[0.09] bg-white/[0.03] text-[#d8dee9] hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white'
      }`}
      style={
        isAccent
          ? {
              borderColor: `${accentColor}66`,
              backgroundColor: `${accentColor}22`,
            }
          : undefined
      }
    >
      <span>{spec.label}</span>
      {spec.hint && <span className="font-mono text-[10px] text-[#6d7687]">{spec.hint}</span>}
    </Button>
  );
}
