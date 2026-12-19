import type { SceneMeta } from '@app/scene-types';

export const meta: SceneMeta = {
  id: 'three-leopard-battlefield',
  title: 'Leopard 2A7V — Urban Combat',
  category: 'Nocturnal diorama',
  backdropColor: '#1a2330',
  subtitle: 'Nocturnal intersection alive with ricochets, 120mm recoil, and sodium glow.',
  previewVideo: '/previews/three-leopard-battlefield.webm',
  previewPoster: '/previews/three-leopard-battlefield.webp',
  engine: 'three',
  integration: 'imperative',
  backend: 'webgpu',
  status: 'stable',
  createdAt: '2026-12-07',
  inspectorDefaultOpen: false,
  tags: ['Urban', 'Action', 'Particles'],
  prompt:
    'Build a floating 12.6m × 12.2m isometric urban-combat cutaway diorama in Three.js WebGPU + TSL against a storm-slate radial studio backdrop with a 26° telephoto lens and a 5-layer European municipal civil-engineering cutaway (asphalt & sidewalk crust, lean-mix concrete sub-slab, crushed limestone gravel sub-base, sandy-clay/brick-rubble utility trench with exposed cast-iron sewer & conduit pipes, and fractured slate bedrock). Load a Blender 5.3 Draco GLB Leopard 2A7V MBT with baked AO/edge-wear curvature and WebP PBR textures on mud-rutted, rain-cracked asphalt with optical chromatic-caustic rainwater craters over submerged rubble and gleaming brass shell casings, flanked by a jagged shattered corner brick ruin with conical masonry talus rubble, twisted rebar, and cracked-sidewalk weeds, Jersey barriers, barbed wire, Czech hedgehogs, a burning oil drum, and a bent streetlamp casting a volumetric sodium light cone. Animate grazing MG/AP shell ricochets with spark showers, autonomous PERI R17 scanning, laser lock, 120mm L/55 cannon recoil with directional dust/muzzle blast, periodic artillery fireballs, and procedural Web Audio combat soundscape.',
  controlsHint:
    'Drag 360° · Click tank armor for ricochet · Click street to slew & fire · E fire 120mm · Q heavy AP bounce · B artillery · 1–4 shots · Space bullet-time',
  notes:
    'A photorealistic nocturnal floating urban combat cutaway diorama in Three.js WebGPU + TSL with Blender 5.3 Draco-compressed GLB geometry (baked 32-ray AO + chipped-metal edge-wear curvature) and WebP PBR texture sets. Features a 5-layer European municipal civil-engineering cutaway with protruding cast-iron sewer/stormwater conduits, continuous incoming MG/autocannon tracer ricochets and heavy APFSDS shell deflections off the Leopard 2A7V Arrowhead composite turret cheeks, autonomous PERI R17 scanning + EMES-15 laser rangefinder + 120mm L/55 firing with hydraulic recoil and torsion-bar suspension rocking, periodic artillery fireballs, optical volumetric rainwater shell craters with Voronoi caustics over submerged concrete & gleaming spent 120mm brass casings, jagged shattered corner masonry with conical fallen brick heaps and cracked-sidewalk urban weeds, volumetric sodium streetlamp shaft & fire-scattered smoke mist, 1,024 bounded GPU compute embers, interactive Web Audio soundscape, and inspector layer toggles.',
};
