import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: 'three-cirrus-flight',
  title: 'Cirrus SR22T G7 — Real-Earth Flight',
  siteName: 'Felix Yang',
  category: 'Flight simulator',
  backdropColor: '#102038',
  subtitle: 'Fly a Cirrus above the Swiss Alps and out over an endless ocean.',
  previewVideo: '/previews/three-cirrus-flight.webm',
  previewPoster: '/previews/three-cirrus-flight.webp',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  createdAt: '2026-12-10',
  inspectorDefaultOpen: false,
  tags: ['Flight Sim', 'Real Earth', 'Weather'],
  prompt:
    'Build a WebGPU flight demo with a Cirrus SR22T G7 cruising at 12,000 m over a Swiss Alps landscape surrounded by open water. Stream satellite imagery and elevation around Jungfrau, fly a local sightseeing circuit, and allow manual departure in any direction over continuous ocean. Render volumetric clouds, changing weather, five cameras, and working cockpit displays.',
  controlsHint: 'A/D bank · W/S speed · 1–5 views · Drag look',
  notes:
    'This simulated Alpine island combines real elevation and imagery from AWS Terrain Tiles and Esri World Imagery with a fictional coast. Follow the local circuit or bank to take control and fly offshore.',
};
