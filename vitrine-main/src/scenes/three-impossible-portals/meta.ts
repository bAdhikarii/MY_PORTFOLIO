import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: 'three-impossible-portals',
  title: 'Impossible Portal Station',
  category: 'Spatial paradox',
  subtitle: 'A turning brass doorway bridging midnight Tokyo and sunlit autumn Kyoto.',
  previewVideo: '/previews/three-impossible-portals.webm',
  previewPoster: '/previews/three-impossible-portals.webp',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  createdAt: '2026-12-06',
  inspectorDefaultOpen: false,
  backdropColor: '#152030',
  tags: ['Urban', 'Architecture', 'Weather'],
  prompt:
    'Build a floating isometric midnight Japanese rural train platform cutaway in Three.js WebGPU + TSL suspended over a moody slate-blue radial studio backdrop with a 26° telephoto lens. Sculpt a multi-layered Japanese railway civil-engineering cross-section in Blender 5.3 (platform slab & ballast, lean concrete sub-slab, crushed gravel sub-base, sandy-clay utility backfill with protruding bolted cast-iron drainage & signal conduits, and fractured bedrock), trackside woodland ferns and damp ballast moss, chipped concrete coping, canopy gutters, and an ornate Meiji bronze-and-brass doorway exported as a Draco-compressed GLB with WebP PBR sets. Combine dry-under-canopy rain masking, volumetric tungsten canopy lamp cones, 1:1 TSL reflector() organic wet puddles with subtle rain ripples, a 2s red/green trackside signal, and a slowly rotating dual-RenderTarget doorway opening onto a rain-soaked Tokyo crossing (3D vending machines, corrugated chōchin lanterns, volumetric lamp/headlight cones & balanced flashing patrol car) and a sunlit Kyoto bamboo-maple Torii shrine (flaking vermilion Myōjin Torii, mossy stone steps, backlit autumn momiji canopies & volumetric golden God rays), paired with portal-angle-reactive spatial Web Audio.',
  controlsHint:
    'Drag 360° around the station · 1–4 exterior camera shots · M toggle spatial audio · Space freeze',
  notes:
    'A Vitrine v2 flagship floating isometric midnight rural Japanese train platform cutaway (未知駅 · Michi Station) powered by Blender 5.3 Draco GLB studio meshes, WebP PBR texture sets + alpha-cutout ferns and maple sprays, and Three.js r187 WebGPU + TSL across 3 completely isolated THREE.Scenes (100% zero cross-realm leak). Features a multi-layered civil-engineering railway cross-section with embedded granite cobbles and bolted cast-iron stormwater/signal conduits, trackside ferns and damp ballast moss, chipped concrete coping, volumetric tungsten canopy lamp cones, 1:1 TSL reflector() organic wet puddles with fine micro-ripples, 4,096 dry-under-canopy GPU compute raindrops, 2s red/green block signal, sculpted ginger-tabby cat, ornate Meiji bronze-and-brass rotating doorway with dual HDR off-axis portals into Midnight Tokyo (volumetric sodium lamp & patrol-car headlight cones, 3D vending cabinets, bamboo-ribbed chōchin lanterns, izakaya storefronts, balanced flashing police car) and Sunlit Autumn Kyoto (10 flaking-vermilion Myōjin Torii gates, mossy flagstone steps, translucent alpha-cutout momiji maple canopies, 14 sculpted Moso bamboo groves, volumetric golden God rays), and a portal-angle-reactive Web Audio soundscape crossfading midnight rain & Tokyo hum into Kyoto autumn wind and shrine furin chimes.',
};
