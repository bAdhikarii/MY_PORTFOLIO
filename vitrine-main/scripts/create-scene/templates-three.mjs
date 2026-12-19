function buildThreeWebGpuTemplates({ title, preset }) {
  const constantsContent =
    preset === 'studio'
      ? `import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  roughness: number;
  accentColor: string;
}

export const DEFAULT_PARAMS: SceneParams = {
  roughness: 0.24,
  accentColor: '#5ca4ff',
};
`
      : `import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  sunElevation: number;
  fogDensity: number;
}

export const DEFAULT_PARAMS: SceneParams = {
  sunElevation: 24,
  fogDensity: 0.0045,
};
`;

  const sceneContent =
    preset === 'studio'
      ? `import {
  createAtmosphericBackdropNode,
  createProceduralSkyPMREM,
} from '@engine/three/atmosphere';
import type { ThreeWebGPUContext, ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import type { SceneParams } from './config/constants';

export function createScene(
  ctx: ThreeWebGPUContext,
  params: SceneParams,
): ThreeWebGPUController {
  const { scene, camera, canvas, renderer, disposables } = ctx;

  scene.backgroundNode = createAtmosphericBackdropNode('#16202e', '#0a0f18');
  scene.environment = createProceduralSkyPMREM(renderer, disposables, { preset: 'studio' });
  scene.environmentIntensity = 0.85;
  camera.position.set(0, 1.6, 5.2);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  disposables.track(controls);

  const keyLight = new THREE.DirectionalLight(0xdcebff, 2.8);
  keyLight.position.set(4, 6, 4);
  scene.add(keyLight, new THREE.HemisphereLight(0xaec8ea, 0x1a1e26, 0.45));

  const material = new THREE.MeshStandardNodeMaterial({
    color: params.accentColor,
    metalness: 0.55,
    roughness: params.roughness,
  });

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), material);
  mesh.position.y = 0.7;
  scene.add(mesh);

  return {
    reset() {
      camera.position.set(0, 1.6, 5.2);
      controls.target.set(0, 0.7, 0);
      controls.update();
    },
    update() {
      material.roughness = params.roughness;
      material.color.set(params.accentColor);
      controls.update();
    },
  };
}
`
      : `import { createProceduralSkyPMREM } from '@engine/three/atmosphere';
import type { ThreeWebGPUContext, ThreeWebGPUController } from '@engine/three/ThreeWebGPUViewport';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three/webgpu';
import type { SceneParams } from './config/constants';

export function createScene(
  ctx: ThreeWebGPUContext,
  params: SceneParams,
): ThreeWebGPUController {
  const { scene, camera, canvas, renderer, disposables } = ctx;

  const fog = new THREE.FogExp2('#9fbcd6', params.fogDensity);
  scene.background = new THREE.Color('#8cb0d4');
  scene.fog = fog;
  scene.environment = createProceduralSkyPMREM(renderer, disposables, { preset: 'autumn' });
  scene.environmentIntensity = 0.75;

  camera.position.set(0, 1.65, 8);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(0, 1.5, 0);
  controls.update();
  disposables.track(controls);

  const sun = new THREE.DirectionalLight(0xfff0d4, 3.0);
  const hemi = new THREE.HemisphereLight(0xb8d4f0, 0x3b3832, 0.55);
  scene.add(sun, hemi);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardNodeMaterial({ color: '#4d524c', roughness: 0.92, metalness: 0.0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const updateSun = (elevationDeg: number) => {
    const rad = THREE.MathUtils.degToRad(elevationDeg);
    sun.position.set(Math.cos(rad) * 28, Math.sin(rad) * 28, -18);
  };
  updateSun(params.sunElevation);

  return {
    reset() {
      camera.position.set(0, 1.65, 8);
      controls.target.set(0, 1.5, 0);
      controls.update();
    },
    update() {
      updateSun(params.sunElevation);
      fog.density = params.fogDensity;
      controls.update();
    },
  };
}
`;

  const indexContent =
    preset === 'studio'
      ? `import { useSceneInspector } from '@engine/core/inspector';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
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
        title: 'Surface',
        controls: [
          { type: 'slider', key: 'roughness', label: 'Roughness', min: 0.04, max: 1, step: 0.01 },
          { type: 'color', key: 'accentColor', label: 'Surface tint', swatches: ['#5ca4ff', '#6ee7b7', '#f28c63'] },
        ],
      },
    ],
  });

  const setup = useCallback((ctx: ThreeWebGPUContext) => createScene(ctx, params), [params]);

  return <ThreeWebGPUViewport setup={setup} />;
}
`
      : `import { useSceneInspector } from '@engine/core/inspector';
import { type ThreeWebGPUContext, ThreeWebGPUViewport } from '@engine/three/ThreeWebGPUViewport';
import { useCallback } from 'react';
import { DEFAULT_PARAMS, type SceneParams } from './config/constants';
import { createScene } from './scene';

export default function ScenePage() {
  const params = useSceneInspector<SceneParams>({
    title: '${title}',
    defaults: DEFAULT_PARAMS,
    sections: [
      {
        id: 'atmosphere',
        title: 'Atmosphere',
        controls: [
          { type: 'slider', key: 'sunElevation', label: 'Sun elevation', min: 4, max: 75, step: 1, unit: '°' },
          { type: 'slider', key: 'fogDensity', label: 'Horizon haze', min: 0, max: 0.02, step: 0.0005 },
        ],
      },
    ],
  });

  const setup = useCallback((ctx: ThreeWebGPUContext) => createScene(ctx, params), [params]);

  return <ThreeWebGPUViewport setup={setup} />;
}
`;

  return {
    'config/constants.ts': constantsContent,
    'scene.ts': sceneContent,
    'index.tsx': indexContent,
  };
}

function buildThreeWebGlTemplates({ title }) {
  const constantsContent = `import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  rotationSpeed: number;
}

export const DEFAULT_PARAMS: SceneParams = {
  rotationSpeed: 0.6,
};
`;

  const sceneContent = `import type { ThreeSceneContext, ThreeSceneController } from '@engine/three/ThreeViewport';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SceneParams } from './config/constants';

export function createScene(ctx: ThreeSceneContext, params: SceneParams): ThreeSceneController {
  const { scene, camera, canvas, disposables } = ctx;

  scene.background = new THREE.Color('#0a0b0e');
  camera.position.set(0, 2.2, 5.5);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  disposables.track(controls);

  const keyLight = new THREE.DirectionalLight(0xd8e8ff, 2.2);
  keyLight.position.set(4, 6, 4);
  scene.add(keyLight, new THREE.AmbientLight(0xffffff, 0.35));

  const mesh = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.1, 0.32, 180, 32),
    new THREE.MeshStandardMaterial({ color: '#5ca4ff', metalness: 0.55, roughness: 0.2 }),
  );
  scene.add(mesh);

  return {
    reset() {
      camera.position.set(0, 2.2, 5.5);
      controls.target.set(0, 0, 0);
      controls.update();
    },
    update(dt) {
      mesh.rotation.y += dt * params.rotationSpeed;
      controls.update();
    },
  };
}
`;

  const indexContent = `import { useSceneInspector } from '@engine/core/inspector';
import { type ThreeSceneContext, ThreeViewport } from '@engine/three/ThreeViewport';
import { useCallback } from 'react';
import { DEFAULT_PARAMS, type SceneParams } from './config/constants';
import { createScene } from './scene';

export default function ScenePage() {
  const params = useSceneInspector<SceneParams>({
    title: '${title}',
    defaults: DEFAULT_PARAMS,
    sections: [
      {
        id: 'motion',
        title: 'Kinematics',
        controls: [
          { type: 'slider', key: 'rotationSpeed', label: 'Spin speed', min: 0, max: 3, step: 0.05, unit: '×' },
        ],
      },
    ],
  });

  const setup = useCallback((ctx: ThreeSceneContext) => createScene(ctx, params), [params]);

  return <ThreeViewport setup={setup} />;
}
`;

  return {
    'config/constants.ts': constantsContent,
    'scene.ts': sceneContent,
    'index.tsx': indexContent,
  };
}

function buildThreeDeclarativeTemplates({ title }) {
  const constantsContent = `import type { ParamRecord } from '@engine/core/inspector';

export interface SceneParams extends ParamRecord {
  rotationSpeed: number;
}

export const DEFAULT_PARAMS: SceneParams = {
  rotationSpeed: 0.6,
};
`;

  const indexContent = `import { useSceneInspector } from '@engine/core/inspector';
import { useSceneRuntime } from '@engine/core/SceneContext';
import { R3FViewport } from '@engine/three/R3FViewport';
import { OrbitControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type * as THREE from 'three';
import { DEFAULT_PARAMS, type SceneParams } from './config/constants';

function Subject({ params }: { params: SceneParams }) {
  const { viewportControls } = useSceneRuntime();
  const meshRef = useRef<THREE.Mesh | null>(null);

  useFrame((_, delta) => {
    const vp = viewportControls.state;
    const dt = vp.paused ? 0 : Math.min(delta, 0.1) * vp.timeScale;
    if (meshRef.current) {
      meshRef.current.rotation.y += dt * params.rotationSpeed;
    }
  });

  return (
    <>
      <color attach="background" args={['#0a0b0e']} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[4, 6, 4]} intensity={2} />
      <mesh ref={meshRef}>
        <torusKnotGeometry args={[1.1, 0.32, 180, 32]} />
        <meshStandardMaterial color="#5ca4ff" metalness={0.55} roughness={0.2} />
      </mesh>
      <OrbitControls enableDamping />
    </>
  );
}

export default function ScenePage() {
  const params = useSceneInspector<SceneParams>({
    title: '${title}',
    defaults: DEFAULT_PARAMS,
    sections: [
      {
        id: 'motion',
        title: 'Kinematics',
        controls: [
          { type: 'slider', key: 'rotationSpeed', label: 'Spin speed', min: 0, max: 3, step: 0.05, unit: '×' },
        ],
      },
    ],
  });

  return (
    <R3FViewport camera={{ position: [0, 2, 5.5], fov: 45 }}>
      <Subject params={params} />
    </R3FViewport>
  );
}
`;

  return {
    'config/constants.ts': constantsContent,
    'index.tsx': indexContent,
  };
}

export function buildThreeTemplates({ mode, backend, preset, title }) {
  if (mode === 'imperative' && backend === 'webgpu') {
    return buildThreeWebGpuTemplates({ title, preset });
  }
  if (mode === 'imperative') {
    return buildThreeWebGlTemplates({ title });
  }
  return buildThreeDeclarativeTemplates({ title });
}
