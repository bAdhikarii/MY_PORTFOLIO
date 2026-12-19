export function buildMetaTemplate({ id, title, engine, mode, backend, preset, today }) {
  return `import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: '${id}',
  title: '${title}',
  subtitle: 'New ${engine === 'three' ? 'Three.js' : 'PixiJS 3D'} ${backend.toUpperCase()} experiment.',
  backdropColor: '${preset === 'world' && engine === 'three' && backend === 'webgpu' ? '#162436' : '#0e141e'}',
  engine: '${engine}',
  integration: '${mode}',
  backend: '${backend}',
  status: 'experimental',
  tags: ['${engine === 'three' ? 'Three.js' : '@pixi/3d'}', '${backend.toUpperCase()}', '${mode === 'imperative' ? 'Imperative' : 'Declarative'}'],
  createdAt: '${today}',
  controlsHint: 'Drag to orbit · Space pause · R reset · C inspector · H hide HUD',
  prompt: 'Describe the core visual concept, lighting mood, and interactive controls for ${title}.',
};
`;
}
