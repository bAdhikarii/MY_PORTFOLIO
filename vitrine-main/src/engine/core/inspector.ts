import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import { useSceneRuntime } from './SceneContext';

export interface Vec2Value {
  x: number;
  y: number;
}

export type ParamPrimitive = number | boolean | string | Vec2Value;
export type ParamRecord = Record<string, ParamPrimitive>;

export interface SliderControlSpec<K extends string = string> {
  readonly type: 'slider';
  readonly key: K;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly unit?: string;
  readonly precision?: number;
}

export interface ToggleControlSpec<K extends string = string> {
  readonly type: 'toggle';
  readonly key: K;
  readonly label: string;
  readonly hint?: string;
}

export interface SegmentedOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
}

export interface SegmentedControlSpec<K extends string = string> {
  readonly type: 'segmented';
  readonly key: K;
  readonly label: string;
  readonly options: readonly SegmentedOption[];
}

export interface ColorControlSpec<K extends string = string> {
  readonly type: 'color';
  readonly key: K;
  readonly label: string;
  readonly swatches?: readonly string[];
}

export interface Vec2ControlSpec<K extends string = string> {
  readonly type: 'vec2';
  readonly key: K;
  readonly label: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly step?: number;
  readonly xLabel?: string;
  readonly yLabel?: string;
}

export interface ActionControlSpec {
  readonly type: 'action';
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly tone?: 'default' | 'accent';
  readonly onClick: () => void;
}

export type InspectorControlSpec<K extends string = string> =
  | SliderControlSpec<K>
  | ToggleControlSpec<K>
  | SegmentedControlSpec<K>
  | ColorControlSpec<K>
  | Vec2ControlSpec<K>
  | ActionControlSpec;

export interface InspectorSectionSpec<K extends string = string> {
  readonly id: string;
  readonly title: string;
  readonly defaultOpen?: boolean;
  readonly controls: readonly InspectorControlSpec<K>[];
}

export interface InspectorPresetSpec<T extends ParamRecord = ParamRecord> {
  readonly id: string;
  readonly label: string;
  readonly values: Partial<T>;
}

export interface InspectorExtensionSpec {
  readonly id: string;
  readonly title: string;
  /**
   * - 'section': mounts as a collapsible custom section inside the main Scene tab.
   * - 'tab': adds a dedicated tab in the Studio Inspector header.
   */
  readonly placement: 'section' | 'tab';
  readonly defaultOpen?: boolean;
  readonly render: () => ReactNode;
}

export interface SceneInspectorDefinition<T extends ParamRecord = ParamRecord> {
  readonly title?: string;
  readonly defaults: T;
  readonly presets?: readonly InspectorPresetSpec<T>[];
  readonly sections: readonly InspectorSectionSpec<Extract<keyof T, string>>[];
  readonly extensions?: readonly InspectorExtensionSpec[];
  readonly onChange?: (
    key: Extract<keyof T, string>,
    value: T[Extract<keyof T, string>],
    all: T,
  ) => void;
}

export interface RegisteredInspector {
  readonly title: string;
  readonly defaults: ParamRecord;
  readonly presets: readonly InspectorPresetSpec<ParamRecord>[];
  readonly sections: readonly InspectorSectionSpec<string>[];
  readonly extensions: readonly InspectorExtensionSpec[];
  readonly values: ParamRecord;
  readonly setValue: (key: string, value: ParamPrimitive) => void;
  readonly applyPreset: (preset: InspectorPresetSpec<ParamRecord>) => void;
  readonly resetSection: (sectionId: string) => void;
  readonly resetAll: () => void;
  readonly isKeyModified: (key: string) => boolean;
  readonly isSectionModified: (sectionId: string) => boolean;
  readonly isAnyModified: () => boolean;
  readonly activePresetId: () => string | null;
}

function cloneParamValue<V extends ParamPrimitive>(value: V): V {
  if (typeof value === 'object' && value !== null) {
    return { x: value.x, y: value.y } as V;
  }
  return value;
}

function cloneRecord<T extends ParamRecord>(record: T): T {
  const out = {} as T;
  for (const key of Object.keys(record) as Array<keyof T>) {
    out[key] = cloneParamValue(record[key]);
  }
  return out;
}

function valuesEqual(a: ParamPrimitive | undefined, b: ParamPrimitive | undefined): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 1e-5;
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return Math.abs(a.x - b.x) < 1e-5 && Math.abs(a.y - b.y) < 1e-5;
  }
  return false;
}

/**
 * Central bridge connecting a scene's live mutable parameters to the Studio Inspector UI.
 * Scene render loops read `values` directly without any React re-render overhead.
 */
export class InspectorRegistryStore {
  private active: RegisteredInspector | null = null;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  register(inspector: RegisteredInspector): () => void {
    this.active = inspector;
    this.bump();
    return () => {
      if (this.active === inspector) {
        this.active = null;
        this.bump();
      }
    };
  }

  notifyMutation(): void {
    this.bump();
  }

  getActive(): RegisteredInspector | null {
    return this.active;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  private bump(): void {
    this.version += 1;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export function useInspectorState(store: InspectorRegistryStore): {
  inspector: RegisteredInspector | null;
  version: number;
} {
  const version = useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  return { inspector: store.getActive(), version };
}

/**
 * Registers a typed, craft-grade control schema (and optional custom extension panels)
 * into the active SceneShell's Studio Inspector.
 *
 * Returns a stable mutable `values` object that can be read directly inside 60-120fps
 * render loops (`update` / `useFrame`) with zero allocations and zero React re-renders.
 */
export function useSceneInspector<T extends ParamRecord>(
  definition: SceneInspectorDefinition<T>,
): T {
  const { inspectorStore, meta } = useSceneRuntime();

  const valuesRef = useRef<T | null>(null);
  if (valuesRef.current === null) {
    valuesRef.current = cloneRecord(definition.defaults);
  }

  const defRef = useRef(definition);
  defRef.current = definition;

  useEffect(() => {
    const values = valuesRef.current;
    if (!values) return;

    const defaults = cloneRecord(defRef.current.defaults);

    const setValue = (key: string, nextValue: ParamPrimitive) => {
      const cloned = cloneParamValue(nextValue);
      (values as ParamRecord)[key] = cloned;
      defRef.current.onChange?.(
        key as Extract<keyof T, string>,
        cloned as T[Extract<keyof T, string>],
        values,
      );
      inspectorStore.notifyMutation();
    };

    const applyPreset = (preset: InspectorPresetSpec<ParamRecord>) => {
      for (const [k, v] of Object.entries(preset.values)) {
        if (v === undefined) continue;
        const cloned = cloneParamValue(v);
        (values as ParamRecord)[k] = cloned;
        defRef.current.onChange?.(
          k as Extract<keyof T, string>,
          cloned as T[Extract<keyof T, string>],
          values,
        );
      }
      inspectorStore.notifyMutation();
    };

    const resetSection = (sectionId: string) => {
      const section = defRef.current.sections.find((s) => s.id === sectionId);
      if (!section) return;
      for (const control of section.controls) {
        if (control.type === 'action') continue;
        const defVal = defaults[control.key as keyof T];
        if (defVal === undefined) continue;
        const cloned = cloneParamValue(defVal);
        (values as ParamRecord)[control.key] = cloned;
        defRef.current.onChange?.(
          control.key as Extract<keyof T, string>,
          cloned as T[Extract<keyof T, string>],
          values,
        );
      }
      inspectorStore.notifyMutation();
    };

    const resetAll = () => {
      for (const key of Object.keys(defaults)) {
        const defVal = defaults[key as keyof T];
        if (defVal === undefined) continue;
        const cloned = cloneParamValue(defVal);
        (values as ParamRecord)[key] = cloned;
        defRef.current.onChange?.(
          key as Extract<keyof T, string>,
          cloned as T[Extract<keyof T, string>],
          values,
        );
      }
      inspectorStore.notifyMutation();
    };

    const isKeyModified = (key: string) => !valuesEqual(values[key], defaults[key]);

    const isSectionModified = (sectionId: string) => {
      const section = defRef.current.sections.find((s) => s.id === sectionId);
      if (!section) return false;
      return section.controls.some((c) => c.type !== 'action' && isKeyModified(c.key));
    };

    const isAnyModified = () => Object.keys(defaults).some((key) => isKeyModified(key));

    const activePresetId = () => {
      const presets = defRef.current.presets ?? [];
      for (const preset of presets) {
        const entries = Object.entries(preset.values);
        if (entries.length === 0) continue;
        const matches = entries.every(([k, v]) => v === undefined || valuesEqual(values[k], v));
        if (matches) return preset.id;
      }
      return null;
    };

    const registered: RegisteredInspector = {
      title: defRef.current.title ?? meta.title,
      defaults,
      presets: (defRef.current.presets ?? []) as readonly InspectorPresetSpec<ParamRecord>[],
      sections: defRef.current.sections as readonly InspectorSectionSpec<string>[],
      extensions: defRef.current.extensions ?? [],
      values,
      setValue,
      applyPreset,
      resetSection,
      resetAll,
      isKeyModified,
      isSectionModified,
      isAnyModified,
      activePresetId,
    };

    return inspectorStore.register(registered);
  }, [inspectorStore, meta.title]);

  return valuesRef.current;
}
