import type { DisposableBag } from '@engine/core/disposable';
import type * as THREE from 'three/webgpu';
import { configureTexture, createCanvas, hash2 } from './kernel';

export function createLanternPaperTex(disposables: DisposableBag): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#8c3b0f');
  grad.addColorStop(0.18, '#e87e24');
  grad.addColorStop(0.48, '#fff4c8');
  grad.addColorStop(0.62, '#ffd578');
  grad.addColorStop(0.84, '#d96e1c');
  grad.addColorStop(1, '#84360d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1800; i++) {
    const x = hash2(i, 1.3) * size;
    const y = hash2(i, 7.9) * size;
    const len = 3 + hash2(i, 5.1) * 11;
    const ang = hash2(i, 2.7) * Math.PI * 2;
    ctx.strokeStyle = `rgba(145, 68, 20, ${0.05 + hash2(i, 3.1) * 0.1})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(42, 22, 12, 0.42)';
  ctx.fillStyle = 'rgba(42, 22, 12, 0.36)';
  for (let p = 0; p < 6; p++) {
    const cx = ((p + 0.5) / 6) * size;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 10, size * 0.82);
    ctx.quadraticCurveTo(cx + 4, size * 0.52, cx + 10, size * 0.24);
    ctx.stroke();

    const leafAnchors: [number, number, number][] = [
      [cx - 2, size * 0.62, -0.55],
      [cx + 3, size * 0.54, 0.48],
      [cx + 6, size * 0.4, -0.45],
      [cx + 8, size * 0.34, 0.52],
    ];
    for (const [lx, ly, rot] of leafAnchors) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(9, 0, 11, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();

  ctx.fillStyle = '#1b0f09';
  for (let i = 0; i < 6; i++) {
    const x = Math.round((i / 6) * size);
    ctx.fillRect(x - 4, 0, 8, size);
  }
  for (const frac of [0.05, 0.21, 0.79, 0.95]) {
    ctx.fillRect(0, Math.round(frac * size) - 3, size, 6);
  }

  return configureTexture(canvas, disposables, true, 1, 1);
}

export function createCottageWindowTex(disposables: DisposableBag): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size);

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.56,
    12,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  );
  grad.addColorStop(0, '#fff3c4');
  grad.addColorStop(0.38, '#ffbe58');
  grad.addColorStop(0.78, '#d97220');
  grad.addColorStop(1, '#7a340e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 4.1) * size;
    const y = hash2(i, 9.3) * size;
    const len = 3 + hash2(i, 2.5) * 9;
    const ang = hash2(i, 6.7) * Math.PI * 2;
    ctx.strokeStyle = `rgba(130, 56, 16, ${0.06 + hash2(i, 1.9) * 0.09})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  return configureTexture(canvas, disposables, true, 1, 1);
}

export function createFerrySignboardTex(disposables: DisposableBag): THREE.CanvasTexture {
  const w = 512;
  const h = 224;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#3a2a1e');
  bg.addColorStop(0.5, '#4c3827');
  bg.addColorStop(1, '#312319');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 460; i++) {
    const y = hash2(i, 3.7) * h;
    const x = hash2(i, 8.1) * w * 0.4;
    const len = 80 + hash2(i, 5.3) * 380;
    ctx.strokeStyle =
      i % 2 === 0
        ? `rgba(24, 15, 9, ${0.14 + hash2(i, 2.1) * 0.16})`
        : `rgba(116, 88, 62, ${0.08 + hash2(i, 6.4) * 0.1})`;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (hash2(i, 1.9) - 0.5) * 4);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(18, 12, 8, 0.54)';
  ctx.fillRect(0, Math.round(h * 0.52), w, 3);

  for (const [kx, ky, krx, kry] of [
    [118, 68, 18, 8],
    [364, 156, 22, 9],
    [258, 84, 12, 5],
  ] as const) {
    ctx.save();
    ctx.translate(kx, ky);
    ctx.strokeStyle = 'rgba(20, 12, 7, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, krx, kry, 0.08, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(26, 16, 10, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, krx * 0.42, kry * 0.42, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(18, 11, 7, 0.46)';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, w - 32, h - 32);
  ctx.strokeStyle = 'rgba(128, 98, 70, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  for (let i = 0; i < 160; i++) {
    const x = hash2(i, 11.3) * w;
    const y = hash2(i, 17.9) * h;
    ctx.fillStyle = `rgba(46, 34, 24, ${0.14 + hash2(i, 4.7) * 0.24})`;
    ctx.fillRect(x, y, 2 + (i % 6), 1.5);
  }
  const frost = ctx.createLinearGradient(0, 0, 0, 34);
  frost.addColorStop(0, 'rgba(210, 224, 238, 0.36)');
  frost.addColorStop(1, 'rgba(210, 224, 238, 0)');
  ctx.fillStyle = frost;
  ctx.fillRect(0, 0, w, 34);

  return configureTexture(canvas, disposables, true, 1, 1);
}
