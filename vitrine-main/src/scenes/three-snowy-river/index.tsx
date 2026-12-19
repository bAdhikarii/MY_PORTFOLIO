import { useSceneInspector } from '@engine/core/inspector';
import { useSceneRuntime } from '@engine/core/SceneContext';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { useCallback, useEffect, useRef } from 'react';
import { DEFAULT_SNOWY_RIVER_PARAMS } from './config/constants';
import { SNOWY_RIVER_PRESETS, SNOWY_RIVER_SECTIONS } from './config/shots';
import { createSnowyRiverScene } from './scene';
import type { RiverMoodId, SnowyRiverParams, SnowyRiverSceneHandle } from './types';
import { CameraShotsSection } from './ui/CameraShotsSection';

export default function ThreeSnowyRiverPage() {
  const { viewportControls } = useSceneRuntime();
  const handleRef = useRef<SnowyRiverSceneHandle | null>(null);

  const params = useSceneInspector<SnowyRiverParams>({
    title: 'Snowy River',
    defaults: DEFAULT_SNOWY_RIVER_PARAMS,
    presets: SNOWY_RIVER_PRESETS,
    sections: SNOWY_RIVER_SECTIONS,
    extensions: [
      {
        id: 'shots',
        title: 'Camera Shots',
        placement: 'section',
        defaultOpen: true,
        render: () => (
          <CameraShotsSection onSelectShot={(shotId) => handleRef.current?.setShot(shotId)} />
        ),
      },
    ],
  });

  useEffect(() => {
    return viewportControls.registerDirectorActions({
      setShot: (shotId: number) => handleRef.current?.setShot(shotId),
      setMood: (mood: RiverMoodId) => handleRef.current?.setMood(mood),
      cycleMood: () => handleRef.current?.cycleMood(),
      triggerRipple: (x?: number, z?: number, strength?: number) =>
        handleRef.current?.triggerRipple(x, z, strength),
      pulseLantern: () => handleRef.current?.pulseLantern(),
      triggerTreeSnowfall: (treeIdx?: number) => handleRef.current?.triggerTreeSnowfall(treeIdx),
      launchHeron: () => handleRef.current?.launchHeron(),
      setWaterEnabled: (enabled: boolean) => handleRef.current?.setWaterEnabled(enabled),
      setParticlesVisible: (visible: boolean) => handleRef.current?.setParticlesVisible(visible),
      getWaterFill: () => handleRef.current?.getWaterFill() ?? 1,
    });
  }, [viewportControls]);

  const setup = useCallback(
    async (ctx: ThreeWebGPUContext) => {
      const handle = await createSnowyRiverScene(ctx, params, viewportControls);
      handleRef.current = handle;
      return handle.controller;
    },
    [params, viewportControls],
  );

  return <ThreeWebGPUViewport setup={setup} cameraFov={26} />;
}
