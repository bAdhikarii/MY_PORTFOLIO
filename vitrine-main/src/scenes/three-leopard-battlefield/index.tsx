import { useSceneInspector } from '@engine/core/inspector';
import { useSceneRuntime } from '@engine/core/SceneContext';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { useCallback, useEffect, useRef } from 'react';
import { DEFAULT_LEOPARD_PARAMS } from './config/constants';
import { createLeopardBattlefieldScene } from './scene';
import type { LeopardBattlefieldHandle, LeopardBattlefieldParams } from './types';
import { CameraShotsSection } from './ui/CameraShotsSection';
import { CombatActionsSection } from './ui/CombatActionsSection';

export default function ThreeLeopardBattlefieldPage() {
  const { viewportControls } = useSceneRuntime();
  const handleRef = useRef<LeopardBattlefieldHandle | null>(null);

  const params = useSceneInspector<LeopardBattlefieldParams>({
    title: 'Leopard 2A7V',
    defaults: DEFAULT_LEOPARD_PARAMS,
    presets: [
      {
        id: 'night-firefight',
        label: 'Night Firefight',
        values: {
          combatTempo: 1.0,
          fireIntensity: 1.15,
          moonlight: 1.05,
          bloomStrength: 0.44,
          autoCombat: true,
        },
      },
      {
        id: 'heavy-barrage',
        label: 'Heavy Barrage',
        values: {
          combatTempo: 1.75,
          fireIntensity: 1.45,
          moonlight: 0.9,
          bloomStrength: 0.56,
          autoCombat: true,
        },
      },
      {
        id: 'moonlit-recon',
        label: 'Moonlit Recon',
        values: {
          combatTempo: 0.55,
          fireIntensity: 0.85,
          moonlight: 1.4,
          bloomStrength: 0.34,
          autoCombat: true,
        },
      },
    ],
    sections: [
      {
        id: 'combat',
        title: 'Battlefield Simulation',
        controls: [
          {
            type: 'slider',
            key: 'combatTempo',
            label: 'Engagement tempo',
            min: 0.25,
            max: 2.2,
            step: 0.05,
            unit: '×',
          },
          {
            type: 'toggle',
            key: 'autoCombat',
            label: 'Autonomous firing & ricochets',
          },
          {
            type: 'toggle',
            key: 'autoOrbit',
            label: 'Isometric turntable',
          },
        ],
      },
      {
        id: 'lighting',
        title: 'Chiaroscuro Lighting',
        controls: [
          {
            type: 'slider',
            key: 'fireIntensity',
            label: 'Barrel & ruin fire',
            min: 0.2,
            max: 2.2,
            step: 0.05,
            unit: '×',
          },
          {
            type: 'slider',
            key: 'moonlight',
            label: 'Steel moonlight',
            min: 0.3,
            max: 2.2,
            step: 0.05,
            unit: '×',
          },
          {
            type: 'slider',
            key: 'bloomStrength',
            label: 'HDR muzzle bloom',
            min: 0.0,
            max: 0.9,
            step: 0.02,
          },
        ],
      },
    ],
    extensions: [
      {
        id: 'combat-actions',
        title: 'Tactical Triggers',
        placement: 'section',
        defaultOpen: true,
        render: () => (
          <CombatActionsSection
            onFireMainGun={() => handleRef.current?.fireMainGun()}
            onTriggerAp={() => handleRef.current?.triggerApRicochet()}
            onTriggerBurst={() => handleRef.current?.triggerTracerBurst(5)}
            onTriggerArtillery={() => handleRef.current?.triggerArtilleryStrike()}
            onToggleBulletTime={() => handleRef.current?.toggleBulletTime()}
          />
        ),
      },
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
      setParticlesVisible: (visible: boolean) => handleRef.current?.setParticlesVisible(visible),
      fireMainGun: () => handleRef.current?.fireMainGun(),
      triggerApRicochet: () => handleRef.current?.triggerApRicochet(),
      triggerTracerBurst: (count?: number) => handleRef.current?.triggerTracerBurst(count),
      triggerArtilleryStrike: () => handleRef.current?.triggerArtilleryStrike(),
      toggleBulletTime: () => handleRef.current?.toggleBulletTime(),
    });
  }, [viewportControls]);

  const setup = useCallback(
    async (ctx: ThreeWebGPUContext) => {
      const handle = await createLeopardBattlefieldScene(ctx, params, viewportControls);
      handleRef.current = handle;
      return handle.controller;
    },
    [params, viewportControls],
  );

  return <ThreeWebGPUViewport setup={setup} cameraFov={26} />;
}
