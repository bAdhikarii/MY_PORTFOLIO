import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uv,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createIzakayaLanternTexture, createTokyoSkylineTexture } from '../../textures';
import type { HeroGeometryMap, TrackDisposable } from '../../types';
import type { TokyoArchitectureKit } from './architecture-kit';
import {
  buildTokyoProjectingSign,
  buildTokyoSkylineTower,
  type ProjectingNeonSignSpec,
  type SkylineTowerSpec,
} from './signs-and-towers';

export interface TokyoNeonAndSkylineResult {
  lanterns: { group: THREE.Group; phase: number }[];
  mistVeil: THREE.Mesh;
  skyWrap: THREE.Mesh;
  skyCap: THREE.Mesh;
}

export function addTokyoNeonAndSkyline(
  streetGroup: THREE.Group,
  heroGeos: HeroGeometryMap,
  archKit: TokyoArchitectureKit,
  track: TrackDisposable,
): TokyoNeonAndSkylineResult {
  const darkSteelMat = archKit.darkSteelMat;
  const lanternTex = track(createIzakayaLanternTexture());
  const skylineTex = track(createTokyoSkylineTexture());

  // 6. Multi-Tier Projecting Neon Kanji Signboards (`袖看板`) on 3D Steel Truss Brackets!
  //    Mounted cleanly above shop awnings (`y >= 4.25`) so brackets bolt straight into 2F+ facade masonry!
  const neonSpecs: ProjectingNeonSignSpec[] = [
    // Approach street multi-tier vertical signs
    {
      chars: ['ラ', 'ー', 'メ', 'ン'],
      bg: '#28060c',
      fg: '#ffede0',
      border: '#ff3658',
      vertical: true,
      pos: [-4.22, 4.35, -3.9],
      size: [0.76, 1.92],
      emissiveGain: 1.65,
      anchorDir: -1,
    },
    {
      chars: ['居', '酒', '屋'],
      bg: '#2e0e04',
      fg: '#fff2cf',
      border: '#ff8a24',
      vertical: true,
      pos: [4.22, 4.35, -4.1],
      size: [0.76, 1.92],
      emissiveGain: 1.65,
      anchorDir: 1,
    },
    {
      chars: ['新', '宿'],
      bg: '#061a2a',
      fg: '#dffcff',
      border: '#2ae4ff',
      vertical: true,
      pos: [-4.22, 4.45, -8.4],
      size: [0.78, 1.92],
      emissiveGain: 1.72,
      anchorDir: -1,
    },
    {
      chars: ['新', '宿', '横', '丁'],
      bg: '#061a2a',
      fg: '#dffcff',
      border: '#2ae4ff',
      vertical: true,
      pos: [-4.45, 6.2, -8.8],
      size: [0.94, 2.9],
      emissiveGain: 1.78,
      anchorDir: -1,
    },
    {
      chars: ['喫', '茶', '24H'],
      bg: '#1c0524',
      fg: '#ffe4ff',
      border: '#f044ff',
      vertical: true,
      pos: [4.45, 6.0, -9.2],
      size: [0.9, 2.75],
      emissiveGain: 1.72,
      anchorDir: 1,
    },
    {
      chars: ['ホ', 'テ', 'ル'],
      bg: '#260818',
      fg: '#ffe8f5',
      border: '#ff4898',
      vertical: true,
      pos: [-4.42, 11.4, -9.0],
      size: [0.92, 3.1],
      emissiveGain: 1.6,
      anchorDir: -1,
    },
    {
      chars: ['S', 'E', 'I', 'B', 'U'],
      bg: '#08182e',
      fg: '#e8f7ff',
      border: '#44a8ff',
      vertical: true,
      pos: [-4.42, 8.2, -14.8],
      size: [0.96, 3.2],
      emissiveGain: 1.65,
      anchorDir: -1,
    },
    {
      chars: ['カ', 'ラ', 'オ', 'ケ'],
      bg: '#280418',
      fg: '#ffeaf5',
      border: '#ff2f92',
      vertical: true,
      pos: [4.42, 7.8, -14.8],
      size: [0.92, 3.0],
      emissiveGain: 1.7,
      anchorDir: 1,
    },
    {
      chars: ['薬', '局'],
      bg: '#062616',
      fg: '#e4fff0',
      border: '#32e88c',
      vertical: true,
      pos: [4.38, 12.2, -9.0],
      size: [0.88, 2.5],
      emissiveGain: 1.55,
      anchorDir: 1,
    },
    // T-Junction Far Commercial Row signs (spanning left & right wings!)
    {
      chars: ['新宿', 'クロス'],
      bg: '#071c28',
      fg: '#d8f8ff',
      border: '#2ad8ff',
      vertical: false,
      pos: [0, 3.85, -27.38],
      size: [3.2, 0.78],
      emissiveGain: 1.38,
      anchorDir: 'backZ',
    },
    {
      chars: ['渋', '谷', '音', '楽'],
      bg: '#26081a',
      fg: '#ffe6f6',
      border: '#ff42a6',
      vertical: true,
      pos: [-4.65, 6.4, -27.2],
      size: [0.88, 3.25],
      emissiveGain: 1.58,
      anchorDir: 'backZ',
    },
    {
      chars: ['電', '器', '街'],
      bg: '#071e2b',
      fg: '#ddfaff',
      border: '#34e0ff',
      vertical: true,
      pos: [4.65, 6.2, -27.2],
      size: [0.86, 2.95],
      emissiveGain: 1.58,
      anchorDir: 'backZ',
    },
    {
      chars: ['ゲ', 'ー', 'ム', '館'],
      bg: '#24081c',
      fg: '#ffe6fa',
      border: '#ff48b0',
      vertical: true,
      pos: [-10.4, 7.6, -27.2],
      size: [0.92, 3.4],
      emissiveGain: 1.62,
      anchorDir: 'backZ',
    },
    {
      chars: ['寿', '司', '処'],
      bg: '#2b1206',
      fg: '#fff2d8',
      border: '#ff9632',
      vertical: true,
      pos: [10.4, 7.4, -27.2],
      size: [0.9, 3.1],
      emissiveGain: 1.58,
      anchorDir: 'backZ',
    },
    {
      chars: ['東', '京', 'マ', 'ー', 'ト'],
      bg: '#082230',
      fg: '#e0faff',
      border: '#38e4ff',
      vertical: true,
      pos: [-16.6, 8.2, -27.2],
      size: [0.94, 3.6],
      emissiveGain: 1.55,
      anchorDir: 'backZ',
    },
    {
      chars: ['B', 'A', 'R', '24'],
      bg: '#280614',
      fg: '#ffe8f0',
      border: '#ff3678',
      vertical: true,
      pos: [16.6, 8.0, -27.2],
      size: [0.9, 3.3],
      emissiveGain: 1.55,
      anchorDir: 'backZ',
    },
    {
      chars: ['喫', '茶', '店'],
      bg: '#08241c',
      fg: '#e0fff6',
      border: '#36e8a4',
      vertical: true,
      pos: [-23.4, 7.2, -27.2],
      size: [0.9, 3.2],
      emissiveGain: 1.48,
      anchorDir: 'backZ',
    },
    {
      chars: ['焼', '肉', '亭'],
      bg: '#2c0a06',
      fg: '#fff0dc',
      border: '#ff5c28',
      vertical: true,
      pos: [23.4, 7.2, -27.2],
      size: [0.9, 3.2],
      emissiveGain: 1.48,
      anchorDir: 'backZ',
    },
    // Near cross-avenue wing projecting signs (visible when orbiting sharply left/right!)
    {
      chars: ['酒', '処'],
      bg: '#2a0c06',
      fg: '#fff2dc',
      border: '#ff8a28',
      vertical: true,
      pos: [-14.2, 6.2, -14.7],
      size: [0.88, 2.7],
      emissiveGain: 1.55,
      anchorDir: 'frontZ',
    },
    {
      chars: ['音', '楽', '館'],
      bg: '#081a2c',
      fg: '#dff8ff',
      border: '#36dcff',
      vertical: true,
      pos: [14.2, 6.4, -14.7],
      size: [0.88, 2.9],
      emissiveGain: 1.55,
      anchorDir: 'frontZ',
    },
  ];

  neonSpecs.forEach((spec, idx) => {
    streetGroup.add(buildTokyoProjectingSign(archKit, spec, idx));
  });

  // 7. Sculpted Bamboo-Ribbed Swaying Red Izakaya Paper Lanterns (`提灯` — Blender corrugated chōchin!)
  const lanternCapGeo = track(new THREE.CylinderGeometry(0.106, 0.106, 0.048, 16));
  const lanternCordGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6));
  const lanternMat = track(
    new THREE.MeshStandardNodeMaterial({
      roughness: 0.62,
      metalness: 0.02,
    }),
  );
  {
    // Warm inner candle core glow + crisp dark corrugated horizontal bamboo ribs + lacquered collar fade!
    const lp = positionLocal;
    const nw = normalize(normalWorld);
    const vd = normalize(cameraPosition.sub(positionWorld));
    const centerGlow = pow(clamp(dot(nw, vd), float(0.0), float(1.0)), float(1.35));
    const vNorm = clamp(lp.y.negate().div(float(0.5)), float(0.0), float(1.0));
    const endShade = smoothstep(float(0.02), float(0.18), vNorm).mul(
      smoothstep(float(0.82), float(0.98), vNorm).oneMinus(),
    );
    const ribLines = smoothstep(float(0.78), float(0.96), abs(sin(vNorm.mul(Math.PI * 10.0))));
    const texCol = texture(lanternTex, uv()).rgb;
    const paperCol = mix(vec3(0.42, 0.055, 0.03), vec3(0.92, 0.22, 0.08), centerGlow)
      .mul(mix(float(0.55), float(1.0), texCol.r))
      .mul(float(1.0).sub(ribLines.mul(0.42)))
      .mul(mix(float(0.22), float(1.0), endShade));
    const coreEmissive = mix(vec3(0.45, 0.05, 0.015), vec3(1.15, 0.38, 0.08), centerGlow)
      .mul(float(1.0).sub(ribLines.mul(0.55)))
      .mul(endShade);
    lanternMat.colorNode = paperCol;
    lanternMat.emissiveNode = coreEmissive;
  }
  const wireGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 9.6, 8));
  const lanterns: { group: THREE.Group; phase: number }[] = [];

  const spawnLantern = (lx: number, ly: number, lz: number, phase: number) => {
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    const cord = new THREE.Mesh(lanternCordGeo, darkSteelMat);
    cord.position.y = 0.05;
    lg.add(cord);
    const body = new THREE.Mesh(heroGeos.izakaya_lantern, lanternMat);
    lg.add(body);
    const capT = new THREE.Mesh(lanternCapGeo, darkSteelMat);
    capT.position.y = -0.02;
    lg.add(capT);
    const capB = new THREE.Mesh(lanternCapGeo, darkSteelMat);
    capB.position.y = -0.49;
    lg.add(capB);
    streetGroup.add(lg);
    lanterns.push({ group: lg, phase });
  };

  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      spawnLantern(side * 4.42, 2.74, -2.6 - i * 2.2, side * 1.4 + i * 0.75);
    }
  }
  for (const lz of [-7.6, -13.2]) {
    const wire = new THREE.Mesh(wireGeo, darkSteelMat);
    wire.rotation.z = Math.PI / 2;
    wire.position.set(0, 4.35, lz);
    streetGroup.add(wire);
    for (const i of [-3, -2, -1, 1, 2, 3]) {
      const lx = i * 1.16;
      const sag = (1 - (i / 3.4) ** 2) * 0.24;
      spawnLantern(lx, 4.32 - sag, lz, lz * 0.7 + i * 0.85);
    }
  }

  // 8. Dense Multi-Depth 3D Tokyo Skyline Skyscraper Forest (38 Articulated Towers!)
  //    Spanning wide left/right (`x ∈ [-64, +64]`), deep behind T-junction (`z ∈ [-37, -68]`),
  //    AND rising behind approach wings (`|x| = 18..48`) so NO oblique angle EVER sees a cutoff!
  const distantTowerSpecs: readonly SkylineTowerSpec[] = [
    // Mid-depth skyline ring (`z = -37..-42`)
    { x: -56.0, z: -39.0, w: 7.4, h: 30.0, d: 6.4, crownHex: '#38e4ff', style: 'stepped' },
    { x: -45.5, z: -38.5, w: 6.8, h: 34.0, d: 6.0, crownHex: '#ff4898', style: 'glass' },
    { x: -35.5, z: -39.5, w: 6.6, h: 28.5, d: 5.8, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: -26.0, z: -38.0, w: 6.2, h: 33.0, d: 5.6, crownHex: '#48e6ff', style: 'stepped' },
    { x: -17.5, z: -39.2, w: 6.0, h: 29.0, d: 5.4, crownHex: '#ff4898', style: 'cylinder' },
    { x: -9.8, z: -37.2, w: 5.6, h: 28.0, d: 5.2, crownHex: '#ff4898', style: 'glass' },
    { x: -3.2, z: -39.5, w: 5.4, h: 34.0, d: 5.2, crownHex: '#3ae6ff', style: 'stepped' },
    { x: 3.4, z: -37.4, w: 5.4, h: 31.0, d: 5.2, crownHex: '#48e6ff', style: 'glass', rotY: -0.05 },
    { x: 10.2, z: -38.6, w: 5.8, h: 28.5, d: 5.2, crownHex: '#ff6438', style: 'darkConcrete' },
    { x: 18.0, z: -38.8, w: 6.0, h: 33.5, d: 5.6, crownHex: '#38e4ff', style: 'cylinder' },
    { x: 26.8, z: -38.2, w: 6.4, h: 30.0, d: 5.8, crownHex: '#ff4898', style: 'stepped' },
    { x: 36.2, z: -39.4, w: 6.8, h: 35.0, d: 6.0, crownHex: '#48e6ff', style: 'glass' },
    { x: 46.2, z: -38.5, w: 7.0, h: 29.5, d: 6.2, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: 56.5, z: -39.2, w: 7.4, h: 32.0, d: 6.4, crownHex: '#ff4898', style: 'stepped' },
    // Deep metropolitan skyline ring (`z = -48..-56`)
    { x: -62.0, z: -50.0, w: 8.6, h: 42.0, d: 7.2, crownHex: '#48e6ff', style: 'glass' },
    { x: -49.0, z: -51.5, w: 8.2, h: 46.0, d: 7.0, crownHex: '#38e4ff', style: 'stepped' },
    { x: -36.5, z: -50.2, w: 7.8, h: 40.0, d: 6.8, crownHex: '#ff4898', style: 'darkConcrete' },
    { x: -24.5, z: -52.0, w: 7.4, h: 48.0, d: 6.8, crownHex: '#48e6ff', style: 'stepped' },
    { x: -13.0, z: -50.5, w: 7.2, h: 44.0, d: 6.6, crownHex: '#ffb448', style: 'glass' },
    { x: -1.5, z: -53.0, w: 7.6, h: 52.0, d: 7.0, crownHex: '#38e4ff', style: 'stepped' },
    { x: 11.0, z: -50.8, w: 7.4, h: 45.0, d: 6.6, crownHex: '#ff4898', style: 'glass' },
    { x: 23.0, z: -52.2, w: 7.8, h: 49.0, d: 6.8, crownHex: '#48e6ff', style: 'stepped' },
    { x: 35.5, z: -50.4, w: 8.0, h: 41.0, d: 6.8, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: 48.5, z: -51.8, w: 8.4, h: 47.0, d: 7.0, crownHex: '#ff4898', style: 'stepped' },
    { x: 61.5, z: -50.2, w: 8.6, h: 42.0, d: 7.2, crownHex: '#38e4ff', style: 'glass' },
    // Far hazy Shinjuku supertall silhouettes (`z = -62..-68`)
    { x: -42.0, z: -64.0, w: 9.5, h: 56.0, d: 8.2, crownHex: '#38e4ff', style: 'stepped' },
    { x: -21.0, z: -65.5, w: 9.2, h: 60.0, d: 8.2, crownHex: '#ff4898', style: 'glass' },
    { x: 4.5, z: -66.0, w: 9.6, h: 62.0, d: 8.4, crownHex: '#48e6ff', style: 'stepped' },
    { x: 26.0, z: -64.5, w: 9.2, h: 58.0, d: 8.2, crownHex: '#ffb448', style: 'glass' },
    { x: 46.0, z: -63.5, w: 9.5, h: 55.0, d: 8.2, crownHex: '#38e4ff', style: 'stepped' },
    // Left & Right flank skyline towers rising behind the approach street buildings (`|x| = 18..50, z <= -6.0`)
    { x: -18.5, z: -7.5, w: 6.4, h: 27.0, d: 6.2, crownHex: '#38e4ff', style: 'glass' },
    { x: -28.0, z: -8.0, w: 7.0, h: 33.0, d: 6.8, crownHex: '#ff4898', style: 'stepped' },
    { x: -39.5, z: -9.5, w: 7.6, h: 36.0, d: 7.2, crownHex: '#48e6ff', style: 'darkConcrete' },
    { x: -50.0, z: -13.5, w: 8.0, h: 38.0, d: 7.2, crownHex: '#ffb448', style: 'glass' },
    { x: 18.5, z: -7.5, w: 6.4, h: 28.0, d: 6.2, crownHex: '#ff4898', style: 'glass' },
    { x: 28.0, z: -8.0, w: 7.0, h: 34.0, d: 6.8, crownHex: '#38e4ff', style: 'stepped' },
    { x: 39.5, z: -9.5, w: 7.6, h: 35.0, d: 7.2, crownHex: '#ffb448', style: 'darkConcrete' },
    { x: 50.0, z: -13.5, w: 8.0, h: 39.0, d: 7.2, crownHex: '#48e6ff', style: 'glass' },
  ];

  for (const [tIdx, spec] of distantTowerSpecs.entries()) {
    streetGroup.add(buildTokyoSkylineTower(archKit, spec, tIdx));
  }

  // Curved nocturnal atmospheric mist veil wrapping seamlessly across the mid-skyline horizon!
  const mistMat = track(
    new THREE.MeshBasicNodeMaterial({
      color: '#112240',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  {
    const v = uv().y;
    const hFade = smoothstep(float(0.0), float(0.28), v).mul(
      smoothstep(float(0.22), float(1.0), v).oneMinus(),
    );
    mistMat.opacityNode = hFade.mul(0.24);
  }
  const mistVeil = new THREE.Mesh(
    track(new THREE.CylinderGeometry(44, 44, 28, 36, 1, true, Math.PI * 0.55, Math.PI * 0.9)),
    mistMat,
  );
  mistVeil.position.set(0, 11.0, -4.0);
  mistVeil.renderOrder = 8;
  streetGroup.add(mistVeil);

  // Seamless Wide Forward-Hemisphere Cylindrical Nocturnal Tokyo Skyline + Overhead Midnight Sky Cap!
  // Wraps 195° cleanly in z <= 0 so it NEVER crosses behind portalCam in z > 0 while eliminating ALL horizon cutoffs!
  const skyWrapGeo = track(
    new THREE.CylinderGeometry(86, 86, 84, 48, 1, true, Math.PI * 0.46, Math.PI * 1.08),
  );
  const skyWrapMat = track(
    new THREE.MeshBasicMaterial({
      map: skylineTex,
      fog: false,
      side: THREE.BackSide,
    }),
  );
  const skyWrap = new THREE.Mesh(skyWrapGeo, skyWrapMat);
  skyWrap.position.set(0, 26.0, -2.0);
  streetGroup.add(skyWrap);

  const skyCapMat = track(
    new THREE.MeshBasicMaterial({ color: '#02040a', fog: false, side: THREE.DoubleSide }),
  );
  const skyCap = new THREE.Mesh(track(new THREE.CircleGeometry(88, 32)), skyCapMat);
  skyCap.rotation.x = Math.PI / 2;
  skyCap.position.set(0, 66.5, -4.0);
  streetGroup.add(skyCap);

  return { lanterns, mistVeil, skyWrap, skyCap };
}
