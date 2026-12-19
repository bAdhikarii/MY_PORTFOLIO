import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: 'three-stormglass',
  title: 'Stormglass',
  siteName: 'Felix Yang',
  category: 'Lantern room',
  subtitle: 'Keep the light turning as a squall clears over Rook Head.',
  backdropColor: '#121c22',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  previewVideo: '/previews/three-stormglass.webm',
  previewPoster: '/previews/three-stormglass.webp',
  createdAt: '2026-12-17',
  inspectorDefaultOpen: false,
  tags: ['Fresnel lens', 'Weather', 'WebGPU'],
  controlsHint: 'Drag to look · WASD walk · T tower base · C controls',
  compactControlsHint: 'Drag to look · Pinch to zoom',
  prompt:
    'Build a walk-around view of a North Atlantic lighthouse in WebGPU. Set six revolving Fresnel panels above a worn green pedestal, refract the brass cage and wet windows through individual glass prisms, and sweep the beam through salt mist across a keeper’s chart desk. Model a fractured headland, let waves spill over low ledges and burst into spray, and leave dark wet marks on the rock and tower masonry as the water drains. Draw a low bank of storm clouds over windblown rain, cast its moving shadow across wet boards and water, and let moonlight catch the wave crests between showers. Give the keeper a steady first-person view and let visitors fly a drone around the copper-roofed tower. Let visitors adjust the storm, brake the drive, and switch off the lamp.',
  notes:
    'Rook Head is a fictional light station. Its six glass panels share one rotating frame. Press T to watch a wave climb the rocks below the tower. Look for the wet line after the foam drains away. Press O to ride the swell, 0 to fly over the reefs, or G to step onto the gallery. Open the weather controls to compare Squall and Night watch. Follow the moonlight across the crests as clouds roll past.',
};
