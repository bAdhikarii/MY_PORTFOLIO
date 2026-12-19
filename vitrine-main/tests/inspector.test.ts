import type { SceneMeta } from '@app/scene-types';
import {
  InspectorRegistryStore,
  type RegisteredInspector,
  type SceneInspectorDefinition,
  useInspectorState,
  useSceneInspector,
} from '@engine/core/inspector';
import { SceneRuntimeContext, type SceneRuntimeContextValue } from '@engine/core/SceneContext';
import { TelemetryStore } from '@engine/core/telemetry';
import { ViewportControlStore } from '@engine/core/viewport-controls';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

function createStubInspector(title: string): RegisteredInspector {
  const defaults = { exposure: 1.0, fog: true };
  const values: Record<string, number | boolean | string | { x: number; y: number }> = {
    ...defaults,
  };
  return {
    title,
    defaults,
    presets: [],
    sections: [
      {
        id: 'lighting',
        title: 'Lighting',
        controls: [
          { type: 'slider', key: 'exposure', label: 'Exposure', min: 0, max: 3 },
          { type: 'toggle', key: 'fog', label: 'Fog' },
        ],
      },
    ],
    extensions: [],
    values,
    setValue: (key, value) => {
      values[key] = value;
    },
    applyPreset: (preset) => {
      for (const [k, v] of Object.entries(preset.values)) {
        if (v !== undefined) values[k] = v;
      }
    },
    resetSection: () => {
      Object.assign(values, defaults);
    },
    resetAll: () => {
      Object.assign(values, defaults);
    },
    isKeyModified: (key) => values[key] !== defaults[key as keyof typeof defaults],
    isSectionModified: () => values.exposure !== defaults.exposure || values.fog !== defaults.fog,
    isAnyModified: () => values.exposure !== defaults.exposure || values.fog !== defaults.fog,
    activePresetId: () => null,
  };
}

const STUB_META: SceneMeta = {
  id: 'test-scene',
  title: 'Test Scene',
  subtitle: 'Unit test scene fixture',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  category: 'shaders',
  tags: ['test'],
  prompt: 'Test prompt',
  previewPoster: '/previews/test.webp',
  previewVideo: '/previews/test.mp4',
  createdAt: '2026-01-01',
};

describe('InspectorRegistryStore', () => {
  it('starts empty at version 0', () => {
    const store = new InspectorRegistryStore();
    expect(store.getActive()).toBeNull();
    expect(store.getVersion()).toBe(0);
  });

  it('registers, notifies subscribers, and cleans up on unregister', () => {
    const store = new InspectorRegistryStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const inspector = createStubInspector('Scene A');
    const unregister = store.register(inspector);

    expect(store.getActive()).toBe(inspector);
    expect(store.getVersion()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    store.notifyMutation();
    expect(store.getVersion()).toBe(2);
    expect(listener).toHaveBeenCalledTimes(2);

    unregister();
    expect(store.getActive()).toBeNull();
    expect(store.getVersion()).toBe(3);
    expect(listener).toHaveBeenCalledTimes(3);

    // Repeated unregister calls are no-ops.
    unregister();
    expect(store.getVersion()).toBe(3);
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    store.notifyMutation();
    expect(store.getVersion()).toBe(4);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('ignores stale unregister callbacks after a newer inspector replaces the active one', () => {
    const store = new InspectorRegistryStore();
    const listener = vi.fn();
    store.subscribe(listener);

    const inspectorA = createStubInspector('Scene A');
    const inspectorB = createStubInspector('Scene B');

    const unregisterA = store.register(inspectorA);
    const unregisterB = store.register(inspectorB);

    expect(store.getActive()).toBe(inspectorB);
    expect(store.getVersion()).toBe(2);

    // Unmounting A after B mounted must not clear B or bump version.
    unregisterA();
    expect(store.getActive()).toBe(inspectorB);
    expect(store.getVersion()).toBe(2);
    expect(listener).toHaveBeenCalledTimes(2);

    unregisterB();
    expect(store.getActive()).toBeNull();
    expect(store.getVersion()).toBe(3);
  });

  it('supports multiple independent subscribers', () => {
    const store = new InspectorRegistryStore();
    const first = vi.fn();
    const second = vi.fn();

    const unsubFirst = store.subscribe(first);
    const unsubSecond = store.subscribe(second);

    store.notifyMutation();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    unsubFirst();
    store.notifyMutation();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);

    unsubSecond();
    store.notifyMutation();
    expect(second).toHaveBeenCalledTimes(2);
  });
});

describe('inspector React hooks (SSR snapshot invariants)', () => {
  it('clones defaults including Vec2 values without mutating the definition', () => {
    const inspectorStore = new InspectorRegistryStore();
    const runtime: SceneRuntimeContextValue = {
      meta: STUB_META,
      telemetry: new TelemetryStore(),
      viewportControls: new ViewportControlStore(),
      inspectorStore,
    };

    const definition: SceneInspectorDefinition<{
      speed: number;
      wind: { x: number; y: number };
    }> = {
      defaults: { speed: 1.5, wind: { x: 2, y: -3 } },
      sections: [
        {
          id: 'motion',
          title: 'Motion',
          controls: [
            { type: 'slider', key: 'speed', label: 'Speed', min: 0, max: 5 },
            {
              type: 'vec2',
              key: 'wind',
              label: 'Wind',
              minX: -10,
              maxX: 10,
              minY: -10,
              maxY: 10,
            },
          ],
        },
      ],
    };

    let captured: { speed: number; wind: { x: number; y: number } } | null = null;

    function Probe() {
      captured = useSceneInspector(definition);
      return null;
    }

    renderToStaticMarkup(
      createElement(SceneRuntimeContext.Provider, { value: runtime }, createElement(Probe)),
    );

    expect(captured).not.toBeNull();
    expect(captured).toEqual({ speed: 1.5, wind: { x: 2, y: -3 } });
    expect(captured).not.toBe(definition.defaults);
    expect(captured!.wind).not.toBe(definition.defaults.wind);

    captured!.wind.x = 99;
    expect(definition.defaults.wind.x).toBe(2);
  });

  it('exposes the current inspector and version snapshot via useInspectorState', () => {
    const store = new InspectorRegistryStore();
    const stub = createStubInspector('Snapshot Scene');
    store.register(stub);
    store.notifyMutation();

    let snapshot: { inspector: RegisteredInspector | null; version: number } | null = null;

    function StateProbe() {
      snapshot = useInspectorState(store);
      return null;
    }

    renderToStaticMarkup(createElement(StateProbe));

    expect(snapshot).toEqual({ inspector: stub, version: 2 });
  });
});
