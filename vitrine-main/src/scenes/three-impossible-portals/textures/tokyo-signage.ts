import type * as THREE from 'three/webgpu';
import { finishTexture, makeCanvas } from './canvas-utils';

export function createTokyoCurtainWallTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024);
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(0, 0, 1024, 1024);
  const floors = 8;
  const bays = 10;
  const fh = 1024 / floors;
  const bw = 1024 / bays;

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    // Textured concrete/aluminum spandrel panel with subtle rain drip streaks
    const spGrad = ctx.createLinearGradient(0, fy, 0, fy + fh * 0.28);
    spGrad.addColorStop(0, '#1d2430');
    spGrad.addColorStop(0.5, '#151b24');
    spGrad.addColorStop(1, '#10151d');
    ctx.fillStyle = spGrad;
    ctx.fillRect(0, fy, 1024, fh * 0.28);

    for (let b = 0; b < bays; b++) {
      const bx = b * bw;
      const rand = Math.abs(Math.sin(f * 17.3 + b * 31.7) * 43758.5453) % 1;
      const rand2 = Math.abs(Math.cos(f * 41.1 + b * 19.9) * 19283.123) % 1;
      const lit = f >= floors - 2 ? rand > 0.16 : rand > 0.36;
      const wy = fy + fh * 0.28;
      const wh = fh * 0.68;

      if (lit) {
        const warm = rand2 > 0.44;
        const g = ctx.createLinearGradient(bx, wy, bx, wy + wh);
        if (warm) {
          g.addColorStop(0, '#fff0cc');
          g.addColorStop(0.45, '#d6a468');
          g.addColorStop(0.85, '#684a32');
          g.addColorStop(1, '#2a1d14');
        } else {
          g.addColorStop(0, '#d8f0ff');
          g.addColorStop(0.45, '#6ea2c8');
          g.addColorStop(0.85, '#2b445a');
          g.addColorStop(1, '#14202c');
        }
        ctx.fillStyle = g;
      } else {
        const darkG = ctx.createLinearGradient(bx, wy, bx, wy + wh);
        darkG.addColorStop(0, '#18212e');
        darkG.addColorStop(1, '#0c1118');
        ctx.fillStyle = darkG;
      }
      ctx.fillRect(bx + 5, wy + 2, bw - 10, wh - 4);

      // Venetian blinds / interior room ceiling light bars & desk silhouettes
      if (lit) {
        ctx.fillStyle = 'rgba(255,252,244,0.78)';
        ctx.fillRect(bx + 14, wy + 6, bw - 28, 5);
        if (rand2 > 0.68) {
          // Drawn half-blinds
          ctx.fillStyle = 'rgba(18,22,30,0.42)';
          for (let by = wy + 10; by < wy + wh * 0.46; by += 6) {
            ctx.fillRect(bx + 6, by, bw - 12, 2.5);
          }
        }
        // Subtle interior furniture/shelf silhouette at bottom
        ctx.fillStyle = 'rgba(16,18,24,0.38)';
        ctx.fillRect(bx + 10, wy + wh * 0.72, (bw - 20) * (0.4 + rand * 0.5), wh * 0.24);
      } else {
        // Subtle neon sky reflection streak across dark glass
        ctx.fillStyle = 'rgba(84,158,210,0.08)';
        ctx.fillRect(bx + 8, wy + 6, bw * 0.28, wh - 12);
      }
      // Subtle recessed sash bar
      ctx.fillStyle = '#0c1016';
      ctx.fillRect(bx + bw * 0.5 - 1.5, wy, 3, wh);
    }
  }
  ctx.fillStyle = '#0a0e14';
  for (let b = 0; b <= bays; b++) ctx.fillRect(b * bw - 4, 0, 8, 1024);
  return finishTexture(canvas, true, true, 1.8, 1.4);
}

export function createTokyoBillboardTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  // Rich deep midnight-indigo & electric cyan/magenta Tokyo digital cinema billboard (ZERO white blowout!)
  const bg = ctx.createLinearGradient(0, 0, 1024, 512);
  bg.addColorStop(0, '#071226');
  bg.addColorStop(0.45, '#112548');
  bg.addColorStop(0.78, '#28133a');
  bg.addColorStop(1, '#12081e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Glowing geometric Tokyo metro art circles & diagonal neon accent bars
  const rad = ctx.createRadialGradient(740, 230, 18, 740, 230, 260);
  rad.addColorStop(0, 'rgba(255, 62, 138, 0.85)');
  rad.addColorStop(0.45, 'rgba(56, 212, 255, 0.35)');
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp glowing cyan frame border
  ctx.strokeStyle = '#36e0ff';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 988, 476);

  // Subtle LED pixel scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < 512; y += 6) ctx.fillRect(0, y, 1024, 2);

  // Centered, unclipped typography well inside margins!
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#38e8ff';
  ctx.font = '800 32px system-ui, sans-serif';
  ctx.fillText('TOKYO MIDNIGHT VISION · 00:42', 512, 118);

  ctx.fillStyle = '#f4fbff';
  ctx.shadowColor = '#28c8f0';
  ctx.shadowBlur = 16;
  ctx.font = '900 100px "Hiragino Sans", sans-serif';
  ctx.fillText('渋谷 クロス', 512, 248);

  ctx.shadowColor = '#ff3898';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ff88c0';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText('SHIBUYA CROSSING', 512, 372);
  ctx.shadowBlur = 0;

  return finishTexture(canvas, true, false);
}

export function createTokyoNeonSignTexture(
  chars: readonly string[],
  bgHex: string,
  fgHex: string,
  borderHex: string,
  vertical = true,
): THREE.CanvasTexture {
  const w = vertical ? 160 : 512;
  const h = vertical ? 448 : 144;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = fgHex;
  ctx.shadowColor = borderHex;
  ctx.shadowBlur = 14;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (vertical) {
    const step = (h - 56) / chars.length;
    ctx.font = `900 ${Math.min(82, Math.floor(step * 0.78))}px "Hiragino Sans", sans-serif`;
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, w * 0.5, 28 + (idx + 0.5) * step);
    });
  } else {
    ctx.font = '900 72px "Hiragino Sans", sans-serif';
    ctx.fillText(chars.join('  '), w * 0.5, h * 0.52);
  }
  return finishTexture(canvas, true, false);
}

export function createVendingMachineTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 448);
  ctx.fillStyle = '#dce6f2';
  ctx.fillRect(0, 0, 256, 448);
  ctx.fillStyle = '#182436';
  ctx.fillRect(10, 10, 236, 428);
  ctx.fillStyle = '#f2f7ff';
  ctx.fillRect(18, 20, 220, 240);
  const colors = ['#d82820', '#1878d8', '#1ca858', '#f2a418', '#e64278', '#22b8cf'];
  for (let row = 0; row < 3; row++) {
    const sy = 36 + row * 78;
    ctx.fillStyle = row === 2 ? '#d82820' : '#1b78d6';
    ctx.fillRect(24, sy + 52, 208, 14);
    for (let col = 0; col < 6; col++) {
      ctx.fillStyle = colors[(row * 6 + col) % colors.length] ?? '#d82820';
      ctx.fillRect(30 + col * 33, sy + 6, 22, 42);
    }
  }
  ctx.fillStyle = '#0e141c';
  ctx.fillRect(26, 332, 204, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px "Hiragino Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('つめたい · あったか', 128, 300);
  return finishTexture(canvas, true, false);
}

export function createIzakayaLanternTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#b81a14');
  g.addColorStop(0.5, '#ff4824');
  g.addColorStop(1, '#a81612');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(40,8,4,0.45)';
  ctx.lineWidth = 4;
  for (let y = 24; y < 256; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff5e4';
  ctx.font = '900 58px "Hiragino Sans", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('酒', 128, 128);
  return finishTexture(canvas, true, false);
}

export function createTokyoStorefrontTexture(warm: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  if (warm) {
    bg.addColorStop(0, '#2e1a10');
    bg.addColorStop(0.55, '#59331c');
    bg.addColorStop(1, '#26140c');
  } else {
    bg.addColorStop(0, '#102432');
    bg.addColorStop(0.55, '#1d4558');
    bg.addColorStop(1, '#0e1d28');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  for (let i = 0; i < 4; i++) {
    const cx = 64 + i * 128;
    const rad = ctx.createRadialGradient(cx, 88, 6, cx, 88, 72);
    rad.addColorStop(0, warm ? 'rgba(255,205,130,0.85)' : 'rgba(155,228,255,0.75)');
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(cx - 72, 16, 144, 150);
  }

  ctx.fillStyle = '#18100c';
  ctx.fillRect(0, 178, 512, 78);
  ctx.fillStyle = warm ? '#784824' : '#2d5268';
  ctx.fillRect(14, 172, 484, 10);

  const norenColor = warm ? '#82201c' : '#183652';
  for (let i = 0; i < 6; i++) {
    const nx = 18 + i * 82;
    ctx.fillStyle = norenColor;
    ctx.fillRect(nx, 14, 72, 66);
    ctx.strokeStyle = 'rgba(255,235,205,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(nx + 4, 18, 64, 58);
  }

  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 242, 512, 14);
  ctx.fillRect(0, 84, 512, 8);
  for (let x = 0; x <= 512; x += 128) {
    ctx.fillRect(Math.max(0, x - 6), 0, 12, 256);
  }

  return finishTexture(canvas, true, false);
}

export function createTokyoSkylineTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(2048, 1024);
  // Seamless panoramic rainy Tokyo midnight sky with soft distant neon city light pollution dome!
  const sky = ctx.createLinearGradient(0, 0, 0, 1024);
  sky.addColorStop(0.0, '#02040a');
  sky.addColorStop(0.32, '#060c1a');
  sky.addColorStop(0.62, '#101d38');
  sky.addColorStop(0.84, '#1f1b38');
  sky.addColorStop(1.0, '#281d38');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 2048, 1024);

  // Periodic soft atmospheric neon city-glow domes wrapping seamlessly across the horizon
  for (const [gx, gy, gr, col] of [
    [320, 820, 440, 'rgba(38, 175, 255, 0.24)'],
    [820, 840, 420, 'rgba(255, 62, 148, 0.20)'],
    [1340, 820, 460, 'rgba(42, 185, 255, 0.22)'],
    [1820, 840, 380, 'rgba(255, 118, 56, 0.16)'],
  ] as const) {
    const g = ctx.createRadialGradient(gx, gy, 30, gx, gy, gr);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2048, 1024);
  }

  // 3 deep atmospheric layers of dense panoramic Tokyo skyscrapers (seamless wrap!)
  const layers = [
    {
      count: 46,
      minH: 290,
      maxH: 600,
      fill: '#0c1428',
      winAlpha: 0.26,
      haze: 'rgba(14,24,48,0.48)',
    },
    {
      count: 38,
      minH: 210,
      maxH: 500,
      fill: '#091020',
      winAlpha: 0.45,
      haze: 'rgba(11,20,38,0.30)',
    },
    { count: 30, minH: 145, maxH: 390, fill: '#060a13', winAlpha: 0.68, haze: 'rgba(0,0,0,0)' },
  ];

  for (const [li, layer] of layers.entries()) {
    const step = 2048 / layer.count;
    for (let i = 0; i < layer.count; i++) {
      const seed = (li + 1) * 73 + i * 31;
      const bw = step * (0.76 + ((seed * 17) % 10) * 0.05);
      const bh = layer.minH + ((seed * 67) % (layer.maxH - layer.minH));
      const bx = i * step + (((seed * 13) % 10) - 5) * 2.2;
      const by = 1024 - bh;

      ctx.fillStyle = layer.fill;
      ctx.fillRect(bx, by, bw, bh);

      // Mechanical penthouse + spire antenna + red aviation warning beacon
      ctx.fillRect(bx + bw * 0.18, by - 14, bw * 0.64, 14);
      if (bh > 390) {
        ctx.fillStyle = '#24324c';
        ctx.fillRect(bx + bw * 0.5 - 1.5, by - 54, 3, 40);
        ctx.fillStyle = '#ff2838';
        ctx.beginPath();
        ctx.arc(bx + bw * 0.5, by - 56, 3.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine horizontal architectural office-floor strip lighting
      for (let wy = by + 12; wy < 1012; wy += 9) {
        const floorSeed = (wy * 13 + seed) % 19;
        if (floorSeed < 6) continue;
        const warm = floorSeed % 3 === 0;
        ctx.fillStyle = warm
          ? `rgba(255, 224, 168, ${layer.winAlpha * 0.72})`
          : `rgba(154, 214, 255, ${layer.winAlpha * 0.68})`;
        for (let wx = bx + 5; wx < bx + bw - 8; wx += 8) {
          if ((wx * 7 + wy * 11 + seed) % 7 > 2) {
            ctx.fillRect(wx, wy, 5, 2.5);
          }
        }
      }
    }
    if (layer.haze !== 'rgba(0,0,0,0)') {
      ctx.fillStyle = layer.haze;
      ctx.fillRect(0, 400, 2048, 624);
    }
  }
  return finishTexture(canvas, true, true, 1, 1);
}
