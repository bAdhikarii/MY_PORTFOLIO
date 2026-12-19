import { useSceneInspector } from '@engine/core/inspector';
import { SceneHud, useSceneRuntime } from '@engine/core/SceneContext';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { useCallback, useState } from 'react';
import { AgXToneMapping } from 'three/webgpu';
import { NEAR, FAR, DEFAULT_PARAMS, type SceneParams } from './config/constants';
import { cameraMenu } from './config/shots';
import { createScene } from './scene';
import { CameraSwitcher } from './ui/CameraSwitcher';

export default function Stormglass() {
  const runtime = useSceneRuntime();
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const [failure, setFailure] = useState('');
  const [view, setView] = useState<number | null>(1);
  const selectView = (number: number) => {
    const shot = runtime.viewportControls.getDirectorActions().setShot as
      | ((n: number) => void)
      | undefined;
    shot?.(number);
  };
  const params = useSceneInspector<SceneParams>({
    title: 'Stormglass',
    defaults: DEFAULT_PARAMS,
    presets: [
      { id: 'sun', label: 'Sunbreak', values: { ...DEFAULT_PARAMS } },
      {
        id: 'squall',
        label: 'Squall',
        values: {
          wind: 1.34,
          cloudSpeed: 1.39,
          rain: 1.5,
          daylight: 0.432,
          exposure: 0.08,
          mist: 1.32,
          drive: true,
          lamp: true,
          practicals: true,
        },
      },
      {
        id: 'watch',
        label: 'Night watch',
        values: {
          wind: 0.87,
          cloudSpeed: 0.82,
          rain: 0.65,
          daylight: 0.075,
          exposure: 0.47,
          mist: 0.715,
          drive: true,
          lamp: true,
          practicals: true,
        },
      },
      {
        id: 'dark',
        label: 'Inspection',
        values: {
          daylight: 1.2,
          exposure: 0,
          drive: false,
          lamp: false,
          wind: 0.37,
          cloudSpeed: 0.57,
          rain: 0,
          mist: 0.1,
          practicals: false,
        },
      },
    ],
    sections: [
      {
        id: 'apparatus',
        title: 'Fresnel optic',
        controls: [
          { type: 'toggle', key: 'lamp', label: 'Main lamp', hint: 'L' },
          { type: 'toggle', key: 'drive', label: 'Clockwork', hint: 'B' },
          {
            type: 'slider',
            key: 'seconds',
            label: 'One revolution',
            min: 32,
            max: 180,
            step: 2,
            unit: 's',
          },
          {
            type: 'slider',
            key: 'trim',
            label: 'Lens trim',
            min: -30,
            max: 30,
            step: 0.25,
            unit: '°',
          },
          {
            type: 'slider',
            key: 'gain',
            label: 'Lamp power',
            min: 0.1,
            max: 2,
            step: 0.05,
            unit: '×',
          },
          { type: 'toggle', key: 'practicals', label: 'Work lights' },
        ],
      },
      {
        id: 'weather',
        title: 'Weather & light',
        controls: [
          {
            type: 'slider',
            key: 'wind',
            label: 'Sea state',
            min: 0.06,
            max: 1.45,
            step: 0.01,
            unit: '×',
          },
          {
            type: 'slider',
            key: 'waveGrid',
            label: '1 m wave grid',
            min: 0,
            max: 100,
            step: 1,
            unit: '%',
          },
          {
            type: 'slider',
            key: 'cloudSpeed',
            label: 'Cloud drift',
            min: 0,
            max: 3,
            step: 0.05,
            unit: '×',
          },
          { type: 'slider', key: 'rain', label: 'Rain', min: 0, max: 1.6, step: 0.04 },
          { type: 'slider', key: 'mist', label: 'Salt mist', min: 0, max: 2, step: 0.04 },
          { type: 'slider', key: 'daylight', label: 'Daylight', min: 0.02, max: 1.6, step: 0.02 },
          {
            type: 'slider',
            key: 'exposure',
            label: 'Exposure',
            min: -2,
            max: 2,
            step: 0.05,
            unit: ' EV',
          },
        ],
      },
      {
        id: 'cameras',
        title: 'Camera',
        controls: [
          { type: 'toggle', key: 'depthOfField', label: 'Depth of field' },
          { type: 'toggle', key: 'orbit', label: 'Slow orbit' },
          {
            type: 'action',
            id: 'walk',
            label: touch ? 'Walk' : 'Explore on foot',
            hint: touch ? 'Lower left moves · Right looks' : 'WASD · Shift crouches',
            onClick: () => {
              const walk = runtime.viewportControls.getDirectorActions().startWalk as
                | (() => void)
                | undefined;
              walk?.();
            },
          },
          ...cameraMenu.map(({ label, motion, number, shortcut }) => ({
            type: 'action' as const,
            id: 'shot-' + (number - 1),
            label,
            hint:
              motion === 'drone'
                ? touch
                  ? 'Two fingers up / down'
                  : '0 · WASD · Q / E altitude'
                : shortcut,
            onClick: () => selectView(number),
          })),
        ],
      },
    ],
  });

  const setup = useCallback(
    async (ctx: ThreeWebGPUContext) => {
      if (!ctx.isWebGPU) {
        setFailure(
          'Stormglass needs WebGPU. Open this scene in a browser with hardware acceleration enabled.',
        );
        return {};
      }
      try {
        return await createScene(ctx, params, runtime, setView);
      } catch (error) {
        if (!ctx.disposables.isDisposed) {
          setFailure('The lantern room could not load. Check the connection and reload the page.');
          console.error('[Stormglass]', error);
        }
        return {};
      }
    },
    [params, runtime],
  );

  if (failure)
    return (
      <output className="grid h-full place-items-center p-8 text-sm text-white">{failure}</output>
    );
  return (
    <>
      <ThreeWebGPUViewport
        setup={setup}
        cameraNear={NEAR}
        cameraFar={FAR}
        maxDpr={2}
        antialias={false}
        cameraFov={55}
        toneMapping={AgXToneMapping}
      />
      <SceneHud>
        <CameraSwitcher active={view} onSelect={selectView} />
      </SceneHud>
    </>
  );
}
