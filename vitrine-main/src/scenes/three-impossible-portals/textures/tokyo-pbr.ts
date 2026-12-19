import type * as THREE from 'three/webgpu';
import {
  buildPBR,
  clamp,
  finishTexture,
  hash2,
  makeCanvas,
  type ThreePBRMaps,
  tileFbm,
  tileNoise,
} from './canvas-utils';

export function createTokyoCrosswalkRoadPBR(): ThreePBRMaps {
  return buildPBR(512, 2.6, 2.5, 2.5, (u, v) => {
    const coarse = tileFbm(u, v, 18, 18, 4);
    const fine = tileNoise(u, v, 128, 128);
    const aggregate = coarse * 0.65 + fine * 0.35;
    const dampPatch = clamp((tileFbm(u + 0.17, v + 0.43, 4, 4, 4) - 0.42) * 3.4, 0, 1);
    const tarCrack =
      Math.abs(tileFbm(u * 1.3 + 0.21, v * 1.3 + 0.57, 6, 6, 4) - 0.5) < 0.0085 && coarse > 0.42;
    const seamDark = tarCrack ? 0.48 : 1.0;
    const base = (26 + aggregate * 24) * (1 - dampPatch * 0.34) * seamDark;
    return {
      r: base * 0.98,
      g: base * 1.01,
      b: base * 1.07,
      h: tarCrack ? 0.12 : 0.35 + aggregate * 0.55,
      rough: clamp(tarCrack ? 0.34 : 0.78 - dampPatch * 0.52 + (1 - coarse) * 0.1, 0.14, 0.92),
    };
  });
}

/** Authentic Japanese exterior ceramic cladding tile PBR (`外壁タイル`) with mortar seams & rain streaks */
export function createJapaneseCeramicTilePBR(
  tone: 'ivory' | 'charcoal' | 'terracotta',
): ThreePBRMaps {
  const palette =
    tone === 'ivory'
      ? { r: 146, g: 142, b: 134, grout: 0.42 }
      : tone === 'terracotta'
        ? { r: 108, g: 64, b: 50, grout: 0.38 }
        : { r: 58, g: 64, b: 74, grout: 0.36 };
  return buildPBR(512, 2.6, 2.0, 4.0, (u, v) => {
    const cols = 8;
    const rows = 20;
    const rowIdx = Math.floor(v * rows);
    const stagger = (rowIdx % 2) * 0.5;
    const tx = (u * cols + stagger) % 1;
    const ty = (v * rows) % 1;
    const isGrout = tx < 0.045 || tx > 0.955 || ty < 0.09 || ty > 0.91;

    const tileId = hash2(Math.floor(u * cols + stagger), rowIdx, cols, rows);
    const grime = tileFbm(u, v, 5, 3, 4);
    const drip = tileFbm(u * 2.2, v * 0.45, 16, 4, 3);
    const micro = tileNoise(u, v, 96, 96);

    const tileVar = 0.84 + tileId * 0.26;
    const stain = 1.0 - clamp((drip - 0.54) * 1.4, 0, 0.32) - (1 - grime) * 0.12;
    const shade = (isGrout ? palette.grout : tileVar) * stain * (0.94 + micro * 0.12);

    return {
      r: palette.r * shade,
      g: palette.g * shade,
      b: palette.b * shade,
      h: isGrout ? 0.12 : 0.68 + tileId * 0.14 + micro * 0.08,
      rough: clamp(isGrout ? 0.92 : 0.48 + (1 - grime) * 0.24 - tileId * 0.08, 0.26, 0.94),
    };
  });
}

/** Authentic Japanese architectural cast-in-place concrete PBR (`打ち放しコンクリート`) with formwork seams & P-cone holes */
export function createCastConcreteFacadePBR(): ThreePBRMaps {
  return buildPBR(512, 2.4, 1.5, 3.0, (u, v) => {
    const px = (u * 3) % 1;
    const py = (v * 6) % 1;
    const isSeam = px < 0.014 || px > 0.986 || py < 0.022 || py > 0.978;

    // Formwork P-cone tie-rod indentations (`Pコン穴`)
    const holeDx = Math.min(Math.abs(px - 0.25), Math.abs(px - 0.75));
    const holeDy = Math.abs(py - 0.5);
    const holeDist = Math.hypot(holeDx, holeDy * 0.5);
    const isCone = holeDist < 0.032;

    const concrete = tileFbm(u, v, 8, 12, 4);
    const rainStreak = tileFbm(u * 3.0, v * 0.35, 18, 4, 3);
    const fine = tileNoise(u, v, 128, 128);
    const streakDark = 1.0 - clamp((rainStreak - 0.52) * 1.5, 0, 0.32);
    const shade =
      (78 + concrete * 32 + fine * 10) * streakDark * (isSeam ? 0.36 : isCone ? 0.44 : 1.0);

    return {
      r: shade * 0.96,
      g: shade * 0.99,
      b: shade * 1.05,
      h: isSeam ? 0.1 : isCone ? 0.18 : 0.54 + concrete * 0.26 + fine * 0.12,
      rough: clamp(
        isSeam ? 0.94 : 0.72 - (rainStreak > 0.6 ? 0.22 : 0) + (1 - concrete) * 0.14,
        0.36,
        0.95,
      ),
    };
  });
}

/** Realistic striped fabric / corrugated shop awning canvas texture with rain-darkened eave */
export function createStripedAwningTexture(
  baseHex: string,
  stripeHex: string,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = stripeHex;
  for (let x = 0; x < 256; x += 32) {
    ctx.fillRect(x, 0, 14, 256);
  }
  // Subtle fabric weave & wet grime darkening along outer drip edge
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(0,0,0,0.28)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.44)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finishTexture(canvas, true, true, 2, 1);
}
