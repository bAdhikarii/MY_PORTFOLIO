import type * as THREE from 'three/webgpu';
import {
  buildPBR,
  clamp,
  finishTexture,
  makeCanvas,
  type ThreePBRMaps,
  tileFbm,
} from './canvas-utils';

export function createVermilionLacquerPBR(): ThreePBRMaps {
  return buildPBR(512, 2.2, 1, 2, (u, v) => {
    const grain = tileFbm(u, v, 5, 48, 4);
    const wear = tileFbm(u, v, 9, 9, 3);
    const weather = tileFbm(u + 0.37, v + 0.21, 4, 12, 3);
    const k = 0.72 + grain * 0.22 - (1 - weather) * 0.08;
    return {
      r: clamp(188 * k, 104, 206),
      g: clamp(40 * k + wear * 7, 20, 62),
      b: clamp(22 * k, 12, 36),
      h: grain * 0.65 + wear * 0.35,
      rough: clamp(0.64 + (1 - wear) * 0.24 + (1 - grain) * 0.08, 0.56, 0.94),
    };
  });
}

export function createMossyStonePBR(): ThreePBRMaps {
  return buildPBR(512, 2.8, 2, 4, (u, v) => {
    const rock = tileFbm(u, v, 14, 14, 4);
    const moss = clamp((tileFbm(u + 0.31, v + 0.19, 6, 6, 4) - 0.54) * 3.8, 0, 1);
    const base = 78 + rock * 48;
    return {
      r: base * (1 - moss * 0.48) + moss * 46,
      g: base * (1 - moss * 0.22) + moss * 82,
      b: base * (1 - moss * 0.58) + moss * 30,
      h: rock * 0.8 + moss * 0.2,
      rough: clamp(0.84 - rock * 0.14 + moss * 0.12, 0.56, 0.96),
    };
  });
}

export function createShrinePlaqueTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(160, 224);
  ctx.fillStyle = '#121216';
  ctx.fillRect(0, 0, 160, 224);
  ctx.strokeStyle = '#d4a644';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 144, 208);
  ctx.fillStyle = '#f2c85b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 72px "Hiragino Mincho ProN", serif';
  ctx.fillText('稲', 80, 74);
  ctx.fillText('荷', 80, 154);
  return finishTexture(canvas, true, false);
}

export function createMapleLeafTexture(variant: 'crimson' | 'gold'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(64, 68);
  const grad = ctx.createRadialGradient(0, -6, 6, 0, -6, 56);
  if (variant === 'crimson') {
    grad.addColorStop(0, '#ff6a30');
    grad.addColorStop(0.55, '#d82616');
    grad.addColorStop(1, '#84100a');
  } else {
    grad.addColorStop(0, '#ffe066');
    grad.addColorStop(0.55, '#f0941a');
    grad.addColorStop(1, '#b64a0c');
  }
  ctx.strokeStyle = variant === 'crimson' ? '#6c1810' : '#7e3b10';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(0, 44);
  ctx.stroke();

  const lobes: readonly [number, number, number][] = [
    [-1.42, 34, 9.5],
    [-0.72, 48, 12.5],
    [0.0, 56, 14.0],
    [0.72, 48, 12.5],
    [1.42, 34, 9.5],
  ];
  ctx.fillStyle = grad;
  for (const [ang, len, hw] of lobes) {
    ctx.save();
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.quadraticCurveTo(-hw, -len * 0.45, 0, -len);
    ctx.quadraticCurveTo(hw, -len * 0.45, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  return finishTexture(canvas, true, false);
}

export function createMapleCanopyClusterTexture(
  variant: 'crimson' | 'orange' | 'gold',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = Math.sqrt((i + 0.5) / 42) * 102;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 128 + Math.sin(ang) * rad;
    const sc = 0.28 + ((i * 17) % 10) * 0.028;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang * 1.7);
    ctx.scale(sc, sc);
    ctx.fillStyle =
      variant === 'crimson'
        ? i % 3 === 0
          ? '#ff5824'
          : i % 3 === 1
            ? '#d82214'
            : '#9c120a'
        : variant === 'orange'
          ? i % 3 === 0
            ? '#ff8624'
            : i % 3 === 1
              ? '#e44e14'
              : '#b82e0e'
          : i % 3 === 0
            ? '#ffe05c'
            : i % 3 === 1
              ? '#f09418'
              : '#d25814';
    for (const [la, len, hw] of [
      [-1.35, 34, 10],
      [-0.68, 46, 12],
      [0, 54, 14],
      [0.68, 46, 12],
      [1.35, 34, 10],
    ] as const) {
      ctx.save();
      ctx.rotate(la);
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(-hw, -len * 0.45, 0, -len);
      ctx.quadraticCurveTo(hw, -len * 0.45, 0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  return finishTexture(canvas, true, false);
}

/** Delicate sunlit Kyoto bamboo leaf spray cluster texture */
export function createBambooLeafClusterTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 34; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const rad = Math.sqrt((i + 0.5) / 34) * 86;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 128 + Math.sin(ang) * rad;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang + ((i % 3) - 1) * 0.45);
    ctx.fillStyle = i % 3 === 0 ? '#6a9644' : i % 3 === 1 ? '#4d7830' : '#385c22';
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.quadraticCurveTo(0, -6.5, 28, 0);
    ctx.quadraticCurveTo(0, 6.5, -26, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  return finishTexture(canvas, true, false);
}

/** Feathery pinnate Japanese woodland fern frond texture (alpha cutout) */
export function createFernFrondTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  // Central stem (rachis)
  ctx.strokeStyle = '#3c6222';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 248);
  ctx.lineTo(64, 14);
  ctx.stroke();

  // Paired feathery leaflets (pinnae) tapering cleanly toward the frond tip
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const y = 232 - t * 212;
    const envelope = Math.sin(t * Math.PI * 0.88 + 0.18) * (1 - t * 0.25);
    const len = 52 * envelope;
    const width = 7.5 * (0.65 + envelope * 0.35);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(64, y);
      ctx.rotate(side * (-0.34 - t * 0.14));
      ctx.fillStyle = i % 2 === 0 ? '#3f6e24' : '#2d541a';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * len * 0.52, -width, side * len, -width * 0.15);
      ctx.quadraticCurveTo(side * len * 0.52, width * 0.72, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  return finishTexture(canvas, true, false);
}

export function createKyotoSkyTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(2048, 1024);
  // Warm golden-autumn Kyoto late afternoon sky seamlessly wrapping 360° around forested Mount Inari!
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0.0, '#4f7ba8');
  g.addColorStop(0.32, '#8faab8');
  g.addColorStop(0.56, '#d9b584');
  g.addColorStop(0.78, '#c68a52');
  g.addColorStop(1.0, '#6e4c2e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2048, 1024);

  // Soft golden afternoon sun haze glow
  const sunGlow = ctx.createRadialGradient(1320, 420, 30, 1320, 420, 520);
  sunGlow.addColorStop(0, 'rgba(255, 234, 182, 0.52)');
  sunGlow.addColorStop(0.45, 'rgba(255, 198, 128, 0.22)');
  sunGlow.addColorStop(1, 'rgba(255, 180, 110, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 2048, 1024);

  // 4 periodic seamless misty forested Kyoto mountain ridge layers (cedar & autumn maple patchwork!)
  const layers: readonly [number, number, number, string, string][] = [
    [520, 62, 2, 'rgba(104, 78, 66, 0.45)', 'rgba(182, 112, 68, 0.22)'],
    [600, 52, 3, 'rgba(78, 62, 50, 0.68)', 'rgba(176, 86, 44, 0.32)'],
    [685, 44, 5, 'rgba(54, 52, 38, 0.86)', 'rgba(158, 62, 28, 0.42)'],
    [770, 34, 7, 'rgba(34, 42, 26, 0.96)', 'rgba(128, 46, 20, 0.48)'],
  ];

  for (const [li, [baseY, amp, freq, col, autumnTint]] of layers.entries()) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, 1024);
    for (let x = 0; x <= 2048; x += 16) {
      const th = (x / 2048) * Math.PI * 2;
      const ridge =
        Math.sin(th * freq + li * 1.4) * amp +
        Math.cos(th * (freq * 2 + 1) - li * 0.9) * (amp * 0.42) +
        Math.sin(th * (freq * 4) + li * 2.3) * (amp * 0.14);
      ctx.lineTo(x, baseY - ridge);
    }
    ctx.lineTo(2048, 1024);
    ctx.closePath();
    ctx.fill();

    // Subtle crimson/amber autumn tree-crown mottling dappled across each wooded mountain ridge
    ctx.fillStyle = autumnTint;
    for (let i = 0; i < 64; i++) {
      const px = (i * 197 + li * 83) % 2048;
      const th = (px / 2048) * Math.PI * 2;
      const ridge =
        Math.sin(th * freq + li * 1.4) * amp +
        Math.cos(th * (freq * 2 + 1) - li * 0.9) * (amp * 0.42);
      const py = baseY - ridge + 18 + ((i * 53 + li * 29) % 72);
      const r = 14 + (i % 5) * 9;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft warm golden valley mist band between ridge layers
    const mistG = ctx.createLinearGradient(0, baseY + 12, 0, baseY + 110);
    mistG.addColorStop(0, 'rgba(222, 168, 110, 0.24)');
    mistG.addColorStop(1, 'rgba(222, 168, 110, 0)');
    ctx.fillStyle = mistG;
    ctx.fillRect(0, baseY + 12, 2048, 98);
  }
  return finishTexture(canvas, true, true, 1, 1);
}
