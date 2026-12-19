import type * as THREE from 'three/webgpu';
import { finishTexture, makeCanvas } from './canvas-utils';

/** Rich multi-room Tokyo upper-floor window interior texture with blinds, fluorescent bars, silhouettes & reflection */
export function createTokyoWindowInteriorTexture(
  variant: 'office' | 'izakaya' | 'bar' | 'residential',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 512, 512);

  const floors = 4;
  const bays = 4;
  const fh = 512 / floors;
  const bw = 512 / bays;

  for (let f = 0; f < floors; f++) {
    const fy = f * fh;
    for (let b = 0; b < bays; b++) {
      const bx = b * bw;
      const s1 = Math.abs(Math.sin(f * 19.7 + b * 43.1 + variant.length * 11.3) * 43758.5453) % 1;
      const s2 = Math.abs(Math.cos(f * 31.3 + b * 23.9 + variant.length * 7.1) * 19283.123) % 1;
      const litChance =
        variant === 'office'
          ? 0.62
          : variant === 'izakaya'
            ? 0.72
            : variant === 'bar'
              ? 0.56
              : 0.48;
      const lit = s1 < litChance;

      const padX = 8;
      const padTop = 10;
      const padBot = 10;
      const wx = bx + padX;
      const wy = fy + padTop;
      const ww = bw - padX * 2;
      const wh = fh - padTop - padBot;

      if (lit) {
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        if (variant === 'izakaya' || (variant === 'residential' && s2 > 0.35)) {
          g.addColorStop(0, '#ffe8be');
          g.addColorStop(0.38, '#cc8d4c');
          g.addColorStop(0.78, '#5a361e');
          g.addColorStop(1, '#22140c');
        } else if (variant === 'bar') {
          if (s2 > 0.5) {
            g.addColorStop(0, '#ffc4de');
            g.addColorStop(0.42, '#9c3664');
            g.addColorStop(0.82, '#3a1428');
            g.addColorStop(1, '#180912');
          } else {
            g.addColorStop(0, '#ffe0a8');
            g.addColorStop(0.45, '#b8682c');
            g.addColorStop(0.85, '#422212');
            g.addColorStop(1, '#1a0e08');
          }
        } else {
          if (s2 > 0.55) {
            g.addColorStop(0, '#e6f6ff');
            g.addColorStop(0.42, '#86b6d4');
            g.addColorStop(0.82, '#314c64');
            g.addColorStop(1, '#14202c');
          } else {
            g.addColorStop(0, '#fff2d6');
            g.addColorStop(0.45, '#cfa06a');
            g.addColorStop(0.82, '#5a402a');
            g.addColorStop(1, '#201610');
          }
        }
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);

        // Interior depth: ceiling fluorescent fixture or warm pendant lamp
        if (variant === 'office') {
          ctx.fillStyle = 'rgba(255,254,248,0.85)';
          ctx.fillRect(wx + 12, wy + 7, ww - 24, 5);
          ctx.fillStyle = 'rgba(255,254,248,0.45)';
          ctx.fillRect(wx + 20, wy + 20, ww - 40, 3);
        } else {
          const lx = wx + ww * (0.3 + s2 * 0.4);
          const rad = ctx.createRadialGradient(lx, wy + 22, 2, lx, wy + 22, 34);
          rad.addColorStop(0, 'rgba(255,244,210,0.92)');
          rad.addColorStop(1, 'rgba(255,180,90,0)');
          ctx.fillStyle = rad;
          ctx.fillRect(wx, wy, ww, wh * 0.7);
        }

        // Venetian blinds or shoji lattice bars
        if (s2 > 0.62) {
          ctx.fillStyle = 'rgba(14,18,24,0.48)';
          for (let by = wy + 6; by < wy + wh * (0.38 + s1 * 0.25); by += 6) {
            ctx.fillRect(wx + 2, by, ww - 4, 2.5);
          }
        }

        // Interior room furniture / desk / shelf / counter silhouettes
        ctx.fillStyle = 'rgba(12,14,20,0.52)';
        ctx.fillRect(wx + 6, wy + wh * 0.68, ww * (0.35 + s1 * 0.45), wh * 0.32);
        if (s2 < 0.45) {
          ctx.fillRect(wx + ww * 0.62, wy + wh * 0.42, ww * 0.26, wh * 0.58);
        }
      } else {
        // Dark reflective glass with subtle midnight city reflection & faint interior ceiling line
        const dg = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        dg.addColorStop(0, '#182436');
        dg.addColorStop(0.55, '#0e1522');
        dg.addColorStop(1, '#080c14');
        ctx.fillStyle = dg;
        ctx.fillRect(wx, wy, ww, wh);
        // Diagonal subtle cyan/magenta neon city reflection streak on glass
        ctx.fillStyle = s2 > 0.5 ? 'rgba(64, 185, 240, 0.10)' : 'rgba(230, 80, 150, 0.08)';
        ctx.beginPath();
        ctx.moveTo(wx + 4, wy + 6);
        ctx.lineTo(wx + ww * 0.48, wy + 6);
        ctx.lineTo(wx + ww * 0.22, wy + wh - 6);
        ctx.lineTo(wx + 4, wy + wh - 6);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp dark aluminum inner sash & horizontal transom
      ctx.strokeStyle = '#121822';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.fillStyle = '#101620';
      ctx.fillRect(wx + ww * 0.5 - 1.5, wy, 3, wh);
      ctx.fillRect(wx, wy + wh * 0.28, ww, 2.5);
    }
  }
  return finishTexture(canvas, true, true, 1, 1);
}

/** Detailed ground-floor Japanese storefront interior texture (ramen, izakaya, konbini, retro cafe) */
export function createTokyoStorefrontInteriorTexture(
  style: 'ramen' | 'izakaya' | 'konbini' | 'cafe',
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  if (style === 'konbini') {
    bg.addColorStop(0, '#e8f4ff');
    bg.addColorStop(0.55, '#bdd6e8');
    bg.addColorStop(1, '#4e6274');
  } else if (style === 'ramen') {
    bg.addColorStop(0, '#442210');
    bg.addColorStop(0.45, '#8a4c22');
    bg.addColorStop(1, '#261208');
  } else if (style === 'izakaya') {
    bg.addColorStop(0, '#361a0e');
    bg.addColorStop(0.5, '#723a1c');
    bg.addColorStop(1, '#1e0e08');
  } else {
    bg.addColorStop(0, '#142636');
    bg.addColorStop(0.5, '#2b4d62');
    bg.addColorStop(1, '#0e1922');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  if (style === 'konbini') {
    // Iconic Japanese convenience store bright ceiling LED strips + stocked beverage/snack aisles
    ctx.fillStyle = '#ffffff';
    for (let x = 24; x < 488; x += 116) ctx.fillRect(x, 10, 88, 10);
    // Colorful product shelves
    const rowCols = ['#e04038', '#2a90e0', '#38b464', '#f0aa24', '#e86898', '#ffffff'];
    for (let row = 0; row < 4; row++) {
      const sy = 56 + row * 40;
      ctx.fillStyle = '#d4dde6';
      ctx.fillRect(16, sy + 28, 480, 5);
      for (let col = 0; col < 22; col++) {
        ctx.fillStyle = rowCols[(row * 7 + col * 3) % rowCols.length] ?? '#e04038';
        ctx.fillRect(22 + col * 21, sy + 4, 15, 24);
      }
    }
    // Classic Japanese konbini tri-stripe fascia header (green/white/orange)
    ctx.fillStyle = '#149854';
    ctx.fillRect(0, 0, 512, 16);
    ctx.fillStyle = '#f48220';
    ctx.fillRect(0, 16, 512, 8);
  } else {
    // Warm hanging pendant lights illuminating timber interior counter & menu plaques
    for (let i = 0; i < 4; i++) {
      const cx = 68 + i * 124;
      const rad = ctx.createRadialGradient(cx, 64, 5, cx, 64, 82);
      rad.addColorStop(0, style === 'cafe' ? 'rgba(210,238,255,0.92)' : 'rgba(255,218,142,0.92)');
      rad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(cx - 82, 0, 164, 150);
      // Hanging lamp shade silhouette
      ctx.fillStyle = '#18120e';
      ctx.fillRect(cx - 2, 0, 4, 34);
      ctx.beginPath();
      ctx.moveTo(cx - 18, 48);
      ctx.lineTo(cx + 18, 48);
      ctx.lineTo(cx + 10, 32);
      ctx.lineTo(cx - 10, 32);
      ctx.closePath();
      ctx.fill();
    }

    // Wooden menu strips (`お品書き` wall plaques) along back wall
    for (let i = 0; i < 11; i++) {
      ctx.fillStyle = i % 3 === 0 ? '#f0dfbe' : '#d6ba88';
      ctx.fillRect(28 + i * 42, 74, 24, 58);
      ctx.fillStyle = '#241810';
      ctx.fillRect(36 + i * 42, 82, 6, 40);
    }

    // Warm illuminated timber counter bar + glowing interior floor/sliding-door wood slats (`格子戸`)
    const lowerGrad = ctx.createLinearGradient(0, 168, 0, 256);
    if (style === 'cafe') {
      lowerGrad.addColorStop(0, '#3a6278');
      lowerGrad.addColorStop(0.2, '#244052');
      lowerGrad.addColorStop(1, '#162836');
    } else {
      lowerGrad.addColorStop(0, '#a86934');
      lowerGrad.addColorStop(0.14, '#7a4520');
      lowerGrad.addColorStop(0.55, '#5e3216');
      lowerGrad.addColorStop(1, '#3b1e0e');
    }
    ctx.fillStyle = lowerGrad;
    ctx.fillRect(0, 168, 512, 88);

    // Warm backlit shoji/frosted glass lower sliding door panels & vertical cedar lattice (`腰板格子`)
    for (let x = 22; x < 490; x += 48) {
      ctx.fillStyle = style === 'cafe' ? 'rgba(150,210,242,0.34)' : 'rgba(255,198,118,0.38)';
      ctx.fillRect(x, 180, 32, 60);
      ctx.fillStyle = 'rgba(28,14,8,0.55)';
      ctx.fillRect(x + 15, 180, 3, 60);
    }
    // Bright wood counter top highlight strip
    ctx.fillStyle = style === 'cafe' ? '#6ea2bc' : '#d6904c';
    ctx.fillRect(0, 166, 512, 7);
    // Warm timber lattice wood slats (`格子戸`) on left/right wings
    ctx.fillStyle = 'rgba(28,16,10,0.52)';
    for (let x = 14; x < 118; x += 14) ctx.fillRect(x, 12, 5, 232);
    for (let x = 394; x < 504; x += 14) ctx.fillRect(x, 12, 5, 232);
  }

  // Outer storefront frame & sliding door muntins
  ctx.fillStyle = '#12161e';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 246, 512, 10);
  for (const x of [0, 128, 256, 384, 504]) {
    ctx.fillRect(Math.max(0, x - 4), 0, 8, 256);
  }
  return finishTexture(canvas, true, false);
}
