import type { ColorControlSpec, Vec2ControlSpec, Vec2Value } from '@engine/core/inspector';
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from '@ui-sdk/react/color-picker';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { Pipette } from 'lucide-react';
import { useRef, useState } from 'react';
import { clampNumber, snapNumberStep } from './PrecisionControls';

interface PrecisionColorProps {
  spec: ColorControlSpec;
  value: string;
  onChange: (next: string) => void;
}

export function PrecisionColor({ spec, value, onChange }: PrecisionColorProps) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="truncate text-[11.5px] font-medium text-[#98a2b3]">{spec.label}</span>

      <div className="flex shrink-0 items-center gap-1.5">
        {spec.swatches?.map((swatch) => {
          const active = swatch.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={swatch}
              type="button"
              onClick={() => onChange(swatch)}
              aria-label={`Select color ${swatch}`}
              className={`h-3.5 w-3.5 cursor-pointer rounded-full border transition-transform duration-150 hover:scale-110 ${
                active ? 'scale-110 border-white' : 'border-white/20'
              }`}
              style={{ backgroundColor: swatch }}
            />
          );
        })}

        <Popover>
          <PopoverTrigger
            aria-label={`Edit ${spec.label}`}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/[0.09] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-[#dce2ec] transition-colors hover:border-white/20 hover:bg-white/[0.06] data-open:border-white/30"
          >
            <span
              className="h-2.5 w-2.5 rounded-[3px] border border-white/25"
              style={{ backgroundColor: value }}
            />
            <span>{value.toUpperCase()}</span>
          </PopoverTrigger>

          <PopoverContent
            side="left"
            align="center"
            sideOffset={12}
            aria-label={`${spec.label} color picker`}
            className="z-50 w-[236px] rounded-xl border border-white/[0.1] bg-[#0b0d12]/96 p-3 shadow-[0_24px_56px_rgba(0,0,0,0.78)] backdrop-blur-2xl"
          >
            <ColorPicker
              aria-label={spec.label}
              value={value}
              space="hsv"
              format="hex"
              onValueChange={(next) => {
                if (typeof next === 'string' && next.startsWith('#')) {
                  onChange(next);
                }
              }}
              className="space-y-2.5"
            >
              <ColorPickerArea className="h-32 w-full cursor-crosshair overflow-hidden rounded-lg border border-white/[0.1]">
                <ColorPickerAreaThumb className="h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_1px_6px_rgba(0,0,0,0.85)]" />
              </ColorPickerArea>

              <ColorPickerSlider
                channel="hue"
                className="h-2.5 w-full cursor-pointer rounded-full border border-white/[0.1]"
              >
                <ColorPickerSliderThumb className="h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_1px_6px_rgba(0,0,0,0.85)]" />
              </ColorPickerSlider>

              <div className="flex items-center gap-1.5">
                <ColorPickerInput
                  aria-label="Hex value"
                  className="w-full rounded-md border border-white/[0.09] bg-black/50 px-2 py-1 font-mono text-[11px] uppercase text-[#eef1f6] focus:border-white/30 focus:outline-none"
                />
                <ColorPickerEyeDropper
                  aria-label="Pick color from screen"
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-white/[0.09] bg-white/[0.04] text-[#9aa4b4] transition-colors hover:bg-white/[0.1] hover:text-white"
                >
                  <Pipette className="h-3.5 w-3.5" />
                </ColorPickerEyeDropper>
              </div>

              {spec.swatches && spec.swatches.length > 0 && (
                <ColorPickerSwatches className="flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-2">
                  {spec.swatches.map((swatch) => (
                    <ColorPickerSwatchItem
                      key={swatch}
                      value={swatch}
                      className="h-5 w-5 cursor-pointer rounded-md border border-white/15 transition-transform hover:scale-105 data-selected:border-white"
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </ColorPickerSwatches>
              )}
            </ColorPicker>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

interface PrecisionVec2PadProps {
  spec: Vec2ControlSpec;
  value: Vec2Value;
  defaultValue: Vec2Value;
  accentColor: string;
  onChange: (next: Vec2Value) => void;
}

export function PrecisionVec2Pad({
  spec,
  value,
  defaultValue,
  accentColor,
  onChange,
}: PrecisionVec2PadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const step = spec.step ?? 0.05;

  const rx = clampNumber((value.x - spec.minX) / Math.max(spec.maxX - spec.minX, 1e-6), 0, 1);
  const ry = clampNumber((value.y - spec.minY) / Math.max(spec.maxY - spec.minY, 1e-6), 0, 1);

  const updatePoint = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = clampNumber((clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
    const ny = clampNumber(1 - (clientY - rect.top) / Math.max(rect.height, 1), 0, 1);

    const x = clampNumber(
      snapNumberStep(spec.minX + nx * (spec.maxX - spec.minX), spec.minX, step),
      spec.minX,
      spec.maxX,
    );
    const y = clampNumber(
      snapNumberStep(spec.minY + ny * (spec.maxY - spec.minY), spec.minY, step),
      spec.minY,
      spec.maxY,
    );
    onChange({ x, y });
  };

  return (
    <div className="select-none py-1.5">
      <div className="mb-1.5 flex h-5 items-center justify-between">
        <span className="text-[11.5px] font-medium text-[#98a2b3]">{spec.label}</span>
        <span className="font-mono text-[10px] text-[#7c8596] tabular-nums">
          {spec.xLabel ?? 'X'} {value.x.toFixed(2)} · {spec.yLabel ?? 'Y'} {value.y.toFixed(2)}
        </span>
      </div>

      <div
        ref={padRef}
        role="application"
        aria-label={spec.label}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          updatePoint(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (!dragging) return;
          updatePoint(event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          setDragging(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onDoubleClick={() => onChange(defaultValue)}
        className="relative h-20 w-full cursor-crosshair overflow-hidden rounded-lg border border-white/[0.08] bg-black/45 touch-none"
      >
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/[0.06]" />
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.06]" />
        <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/[0.05]" />

        <div
          className="pointer-events-none absolute inset-y-0 w-px opacity-35"
          style={{ left: `${rx * 100}%`, backgroundColor: accentColor }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 h-px opacity-35"
          style={{ top: `${(1 - ry) * 100}%`, backgroundColor: accentColor }}
        />

        <div
          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white"
          style={{
            left: `${rx * 100}%`,
            top: `${(1 - ry) * 100}%`,
            backgroundColor: accentColor,
            boxShadow: `0 0 10px ${accentColor}`,
          }}
        />
      </div>
    </div>
  );
}
