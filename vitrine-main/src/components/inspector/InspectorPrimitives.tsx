import type { InspectorControlSpec, RegisteredInspector, Vec2Value } from '@engine/core/inspector';
import { Button } from '@ui-sdk/react/button';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { ChevronDown, RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  PrecisionAction,
  PrecisionSegmented,
  PrecisionSlider,
  PrecisionToggle,
} from './PrecisionControls';
import { PrecisionColor, PrecisionVec2Pad } from './SpatialColorControls';

export function ShortcutRow({ label, keys }: { label: string; keys: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[9.5px] text-[#dce2ec]">
        {keys}
      </kbd>
    </div>
  );
}

interface FlatCollapsibleSectionProps {
  title: string;
  defaultOpen: boolean;
  modified: boolean;
  onReset?: () => void;
  children: ReactNode;
}

/**
 * Fixed-height 28px section header with a permanently reserved 24×24 Reset slot
 * so modifying values never introduces vertical or horizontal layout shift.
 */
export function FlatCollapsibleSection({
  title,
  defaultOpen,
  modified,
  onReset,
  children,
}: FlatCollapsibleSectionProps) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="py-2">
      <div className="flex h-7 items-center justify-between gap-2">
        <CollapsibleTrigger className="group flex flex-1 cursor-pointer items-center gap-1.5 text-left outline-none">
          <ChevronDown className="h-3 w-3 shrink-0 text-[#666f80] transition-transform duration-150 group-data-closed:-rotate-90" />
          <span className="truncate text-[11px] font-semibold tracking-[0.01em] text-[#cfd6e3] transition-colors group-hover:text-white">
            {title}
          </span>
        </CollapsibleTrigger>

        {onReset && (
          <Button
            onClick={onReset}
            disabled={!modified}
            aria-label={`Reset ${title}`}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#758094] transition-all duration-150 ${
              modified
                ? 'cursor-pointer opacity-100 hover:bg-white/[0.07] hover:text-white'
                : 'pointer-events-none scale-90 opacity-0'
            }`}
          >
            <RotateCcw className="h-3 w-3" />
          </Button>
        )}
      </div>

      <CollapsiblePanel>
        <div className="space-y-0.5 pt-1.5">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

export function ControlRenderer({
  control,
  inspector,
  accentColor,
}: {
  control: InspectorControlSpec;
  inspector: RegisteredInspector;
  accentColor: string;
}) {
  if (control.type === 'action') {
    return <PrecisionAction spec={control} accentColor={accentColor} />;
  }

  const rawValue = inspector.values[control.key];
  const rawDefault = inspector.defaults[control.key];

  if (control.type === 'slider') {
    return (
      <PrecisionSlider
        spec={control}
        value={typeof rawValue === 'number' ? rawValue : control.min}
        defaultValue={typeof rawDefault === 'number' ? rawDefault : control.min}
        modified={inspector.isKeyModified(control.key)}
        accentColor={accentColor}
        onChange={(next) => inspector.setValue(control.key, next)}
      />
    );
  }

  if (control.type === 'toggle') {
    return (
      <PrecisionToggle
        spec={control}
        value={Boolean(rawValue)}
        accentColor={accentColor}
        onChange={(next) => inspector.setValue(control.key, next)}
      />
    );
  }

  if (control.type === 'segmented') {
    return (
      <PrecisionSegmented
        spec={control}
        value={typeof rawValue === 'string' ? rawValue : (control.options[0]?.value ?? '')}
        onChange={(next) => inspector.setValue(control.key, next)}
      />
    );
  }

  if (control.type === 'color') {
    return (
      <PrecisionColor
        spec={control}
        value={typeof rawValue === 'string' ? rawValue : '#ffffff'}
        onChange={(next) => inspector.setValue(control.key, next)}
      />
    );
  }

  if (control.type === 'vec2') {
    const vecVal: Vec2Value =
      typeof rawValue === 'object' && rawValue !== null ? rawValue : { x: 0, y: 0 };
    const vecDef: Vec2Value =
      typeof rawDefault === 'object' && rawDefault !== null ? rawDefault : { x: 0, y: 0 };
    return (
      <PrecisionVec2Pad
        spec={control}
        value={vecVal}
        defaultValue={vecDef}
        accentColor={accentColor}
        onChange={(next) => inspector.setValue(control.key, next)}
      />
    );
  }

  return null;
}
