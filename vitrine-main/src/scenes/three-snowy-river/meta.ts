import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: 'three-snowy-river',
  title: 'Solitary Angler on Snowy River',
  category: 'Winter ink vignette',
  subtitle: 'A panda angler adrift on crystal winter water beside a lantern-lit cottage.',
  previewVideo: '/previews/three-snowy-river.webm',
  previewPoster: '/previews/three-snowy-river.webp',
  backdropColor: '#162634',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  createdAt: '2026-12-05',
  inspectorDefaultOpen: false,
  tags: ['Nature', 'Weather', 'Particles'],
  prompt:
    'Build a floating 12.6m × 12.2m crisp square winter river cove cutaway diorama in Three.js WebGPU + TSL suspended against a moonlit slate-teal atmospheric backdrop with a 26° telephoto lens, Blender-sculpted asymmetric snow-laden spruce pines with alpha-cutout needle boughs, chiseled stratified granite cliffs, frosted shoreline moss & ferns, a 5-layer alpine geological cutaway with dangling woodland soil roots, and a warm lantern-lit Jiangnan cottage with individual clay pantiles, grounded stone stoop steps, and curling fBM chimney woodsmoke. Pair a 2.1m-deep cutaway glass winter river volume (glowing meniscus, luminous 90° corner refraction edge, natural cold-river Beer-Lambert turbidity & depth absorption, underwater volumetric God rays, and nocturnal Voronoi caustic filigree over natural river cobbles, pebble shoals, sunken driftwood, and riverweeds) with 1:1 TSL reflector() surface optics, swimming koi, a treetop-perched and gliding night heron flock, a procedural winter soundscape, a giant panda angler in a clinker wooden skiff, and 65k GPU compute snowfall.',
  controlsHint:
    'Drag 360° · Click water for ripples · Click pine trees for snow cascade · Click boat/lantern · 1–4 shots · C mood · M sound · Space freeze',
  notes:
    'A flagship Blender 5.3 + Three.js WebGPU + TSL floating winter river cove cutaway diorama with WebP PBR materials, photographic RGBA alpha-cutout pine boughs and woodland ferns, and baked hemisphere AO. Features a 5-horizon alpine geological soil cutaway block with earthy branching woodland roots, a 2.1m-deep glass cutaway winter river volume with glowing top meniscus, luminous 90° corner refraction edge, underwater volumetric God rays, softly turbid Beer-Lambert winter depth absorption, and nocturnal Voronoi caustics across organic river cobbles, sunken driftwood & swaying riverweeds, a Jiangnan snowy cottage with individual curved clay tiles, solid stepped stone plinth, glowing Chinese lattice windows & curling fBM chimney woodsmoke, 7 asymmetric heavily snow-laden Blender spruce pines with elastic spring shudder when the treetop-perched Night Heron launches, 1:1 TSL reflector() water with 6 swimming koi & underwater bait, procedural Web Audio winter soundscape, a sculpted giant panda angler in a clinker skiff, and 65,536 GPU compute snowflakes.',
};
