function buildPixiImperativeTemplates({ title }) {
  const constantsContent = `import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  spinSpeed: number;
  roughness: number;
  bloomIntensity: number;
}

export const DEFAULT_PARAMS: SceneParams = {
  spinSpeed: 0.6,
  roughness: 0.18,
  bloomIntensity: 0.85,
};
`;

  const sceneContent = `import type { PixiSceneContext, PixiSceneController } from '@engine/pixi/PixiViewport';
import {
  AmbientLight,
  DirectionalLight,
  Material3D,
  Mesh3D,
  TorusKnotGeometry,
  View3D,
} from '@pixi/3d';
import { BloomEffect, OrbitCamera } from '@pixi/3d/extras';
import type { SceneParams } from './config/constants';

export function createScene(ctx: PixiSceneContext, params: SceneParams): PixiSceneController {
  const { app } = ctx;

  const bloom = new BloomEffect({ intensity: params.bloomIntensity, threshold: 0.8 });
  const view = new View3D({
    width: Math.max(app.screen.width, 1),
    height: Math.max(app.screen.height, 1),
    toneMapping: 'aces',
    environment: { skyColor: 0x8cc2ff, groundColor: 0x15131c },
    passes: [bloom],
  });
  view.camera.position.set(0, 1.4, 5.2);
  view.camera.lookAt({ x: 0, y: 0, z: 0 });

  const orbit = new OrbitCamera({ view, autoUpdate: false });
  app.stage.addChild(view);

  const sun = new DirectionalLight({ color: 0xf0f6ff, intensity: 3 });
  sun.position.set(4, 6, 4);
  sun.lookAt({ x: 0, y: 0, z: 0 });
  view.root.addChild(new AmbientLight({ intensity: 0.3 }), sun);

  const material = new Material3D({ baseColor: 0xf28c63, metallic: 0.85, roughness: params.roughness });
  const mesh = new Mesh3D({
    geometry: new TorusKnotGeometry({ radius: 1.0, tube: 0.3, tubularSegments: 160, radialSegments: 28 }),
    material,
  });
  view.root.addChild(mesh);

  return {
    resize(nextW, nextH) {
      view.setSize(Math.max(nextW, 1), Math.max(nextH, 1));
    },
    reset() {
      view.camera.position.set(0, 1.4, 5.2);
      view.camera.lookAt({ x: 0, y: 0, z: 0 });
    },
    update(dt) {
      orbit.update();
      mesh.rotation.y += dt * params.spinSpeed;
      material.roughness = params.roughness;
      bloom.intensity = params.bloomIntensity;
    },
    dispose() {
      orbit.destroy();
      app.stage.removeChild(view);
      view.destroy({ children: true });
    },
  };
}
`;

  const indexContent = `import { useSceneInspector } from '@engine/core/inspector';
import { type PixiSceneContext, PixiViewport } from '@engine/pixi/PixiViewport';
import { useCallback } from 'react';
import { DEFAULT_PARAMS, type SceneParams } from './config/constants';
import { createScene } from './scene';

export default function ScenePage() {
  const params = useSceneInspector<SceneParams>({
    title: '${title}',
    defaults: DEFAULT_PARAMS,
    sections: [
      {
        id: 'surface',
        title: 'PBR & Bloom',
        controls: [
          { type: 'slider', key: 'spinSpeed', label: 'Spin speed', min: 0, max: 3, step: 0.05, unit: '×' },
          { type: 'slider', key: 'roughness', label: 'Roughness', min: 0.05, max: 0.9, step: 0.01 },
          { type: 'slider', key: 'bloomIntensity', label: 'Bloom', min: 0, max: 2.2, step: 0.05 },
        ],
      },
    ],
  });

  const setup = useCallback((ctx: PixiSceneContext) => createScene(ctx, params), [params]);

  return <PixiViewport setup={setup} preference="webgpu" />;
}
`;

  return {
    'config/constants.ts': constantsContent,
    'scene.ts': sceneContent,
    'index.tsx': indexContent,
  };
}

function buildPixiDeclarativeTemplates({ title }) {
  const constantsContent = `import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  speed: number;
}

export const DEFAULT_PARAMS: SceneParams = {
  speed: 0.9,
};
`;

  const indexContent = `import { useSceneInspector } from '@engine/core/inspector';
import { PixiReactViewport } from '@engine/pixi/PixiReactViewport';
import { extend, useTick } from '@pixi/react';
import { Graphics } from 'pixi.js';
import { useCallback, useRef } from 'react';
import { DEFAULT_PARAMS, type SceneParams } from './config/constants';

extend({ Graphics });

function KineticRing({ params }: { params: SceneParams }) {
  const ringRef = useRef<Graphics | null>(null);

  const draw = useCallback((g: Graphics) => {
    g.clear();
    g.rect(-60, -60, 120, 120).stroke({ width: 2, color: 0xf28c63 });
  }, []);

  useTick((ticker) => {
    if (ringRef.current) {
      ringRef.current.rotation += (ticker.deltaMS / 1000) * params.speed;
      ringRef.current.x = window.innerWidth * 0.5;
      ringRef.current.y = window.innerHeight * 0.5;
    }
  });

  return <pixiGraphics ref={ringRef} draw={draw} />;
}

export default function ScenePage() {
  const params = useSceneInspector<SceneParams>({
    title: '${title}',
    defaults: DEFAULT_PARAMS,
    sections: [
      {
        id: 'motion',
        title: 'Motion',
        controls: [{ type: 'slider', key: 'speed', label: 'Rotation speed', min: 0, max: 4, step: 0.05 }],
      },
    ],
  });

  return (
    <PixiReactViewport>
      <KineticRing params={params} />
    </PixiReactViewport>
  );
}
`;

  return {
    'config/constants.ts': constantsContent,
    'index.tsx': indexContent,
  };
}

export function buildPixiTemplates({ mode, title }) {
  if (mode === 'imperative') {
    return buildPixiImperativeTemplates({ title });
  }
  return buildPixiDeclarativeTemplates({ title });
}
