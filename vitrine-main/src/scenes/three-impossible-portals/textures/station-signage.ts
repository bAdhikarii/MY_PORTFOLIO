import type * as THREE from 'three/webgpu';
import { finishTexture, makeCanvas } from './canvas-utils';

export function createStationSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 192);
  const bg = ctx.createRadialGradient(256, 96, 20, 256, 96, 290);
  bg.addColorStop(0, '#fff9eb');
  bg.addColorStop(0.75, '#f2e8d2');
  bg.addColorStop(1, '#d8cdb4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#1b222a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 184);

  ctx.fillStyle = '#188a52';
  ctx.fillRect(14, 118, 484, 22);
  ctx.fillStyle = '#fff9eb';
  ctx.beginPath();
  ctx.moveTo(22, 129);
  ctx.lineTo(38, 121);
  ctx.lineTo(38, 137);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(490, 129);
  ctx.lineTo(474, 121);
  ctx.lineTo(474, 137);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#14181e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 54px "Hiragino Sans", "Noto Sans JP", sans-serif';
  ctx.fillText('未 知 駅', 256, 52);
  ctx.fillStyle = '#38424d';
  ctx.font = '700 16px "Hiragino Sans", system-ui, sans-serif';
  ctx.fillText('みちえき  ·  MICHI STATION', 256, 98);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#14181e';
  ctx.font = '800 22px "Hiragino Sans", sans-serif';
  ctx.fillText('← 東京', 22, 162);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#4a5562';
  ctx.fillText('TOKYO', 98, 163);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#14181e';
  ctx.font = '800 22px "Hiragino Sans", sans-serif';
  ctx.fillText('京都 →', 490, 162);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#4a5562';
  ctx.fillText('KYOTO', 414, 163);

  return finishTexture(canvas, true, false);
}

export function createTimetableTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 384);
  ctx.fillStyle = '#f5eedc';
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = '#172638';
  ctx.fillRect(10, 10, 236, 44);
  ctx.fillStyle = '#fff8ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 22px "Hiragino Sans", sans-serif';
  ctx.fillText('時刻表  TIMETABLE', 128, 32);

  ctx.strokeStyle = '#188a52';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(34, 78);
  ctx.lineTo(222, 78);
  ctx.stroke();

  for (const [sx, col, label] of [
    [34, '#00a8e8', '東京'],
    [128, '#188a52', '未知'],
    [222, '#c92a1d', '京都'],
  ] as const) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(sx, 78, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a2028';
    ctx.font = '700 12px "Hiragino Sans", sans-serif';
    ctx.fillText(label, sx, 98);
  }

  ctx.textAlign = 'left';
  for (let i = 0; i < 8; i++) {
    const ry = 120 + i * 30;
    ctx.fillStyle = i % 2 === 0 ? '#eae2cc' : '#f5eedc';
    ctx.fillRect(12, ry, 232, 26);
    ctx.fillStyle = '#1c242e';
    ctx.font = '800 15px monospace';
    ctx.fillText(String(16 + i).padStart(2, '0'), 20, ry + 14);
    ctx.fillStyle = '#c82820';
    ctx.font = '700 14px monospace';
    ctx.fillText('05  24', 58, ry + 14);
    ctx.fillStyle = '#204a84';
    ctx.fillText('38  52', 132, ry + 14);
  }
  ctx.strokeStyle = '#9aa0a6';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 236, 364);
  return finishTexture(canvas, true, false);
}

export function createStationClockFaceTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  const c = 128;
  ctx.fillStyle = '#f8f2e4';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#14181e';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const major = i % 3 === 0;
    ctx.lineWidth = major ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * (major ? 80 : 90), c + Math.sin(a) * (major ? 80 : 90));
    ctx.lineTo(c + Math.cos(a) * 110, c + Math.sin(a) * 110);
    ctx.stroke();
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c - 12, c - 64);
  ctx.stroke();

  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(c, c);
  ctx.lineTo(c - 72, c + 36);
  ctx.stroke();

  ctx.fillStyle = '#c92a1d';
  ctx.beginPath();
  ctx.arc(c, c, 7, 0, Math.PI * 2);
  ctx.fill();
  return finishTexture(canvas, true, false);
}

export function createNewspaperTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512);
  ctx.fillStyle = '#e0d8c6';
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = '#1d2228';
  ctx.fillRect(24, 24, 464, 52);
  ctx.fillStyle = '#f2ead8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 32px "Hiragino Sans", sans-serif';
  ctx.fillText('未 知 夕 刊  ·  EVENING', 256, 50);

  ctx.fillStyle = '#38404a';
  ctx.fillRect(268, 114, 218, 148);
  ctx.fillStyle = '#7c8692';
  ctx.fillRect(278, 126, 198, 92);
  ctx.fillStyle = '#188a52';
  ctx.fillRect(278, 174, 198, 14);

  ctx.fillStyle = '#484e56';
  for (let y = 114; y < 476; y += 14) {
    ctx.fillRect(28, y, 218, 6);
    if (y > 276) ctx.fillRect(268, y, 218, 6);
  }
  return finishTexture(canvas, true, false);
}

export function createTrainApproachingTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 112);
  ctx.fillStyle = '#12161c';
  ctx.fillRect(0, 0, 256, 112);
  ctx.strokeStyle = '#38424d';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 104);
  ctx.fillStyle = '#1c242e';
  ctx.fillRect(14, 14, 228, 84);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffaa28';
  ctx.font = '800 24px "Hiragino Sans", sans-serif';
  ctx.fillText('電車がまいります', 128, 44);
  ctx.fillStyle = '#ffd078';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('TRAIN APPROACHING', 128, 76);
  return finishTexture(canvas, true, false);
}

export function createExitSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 112);
  ctx.fillStyle = '#0e8f4e';
  ctx.fillRect(0, 0, 256, 112);
  ctx.strokeStyle = '#d8ffe8';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 246, 102);

  ctx.fillStyle = '#f2fff8';
  ctx.beginPath();
  ctx.arc(52, 32, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2fff8';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(52, 43);
  ctx.lineTo(44, 68);
  ctx.lineTo(30, 88);
  ctx.moveTo(46, 66);
  ctx.lineTo(66, 86);
  ctx.moveTo(49, 48);
  ctx.lineTo(68, 56);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '900 40px "Hiragino Sans", sans-serif';
  ctx.fillText('出口', 96, 44);
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('EXIT →', 98, 84);
  return finishTexture(canvas, true, false);
}

export function createWetFloorSignTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 384);
  ctx.fillStyle = '#e5b81a';
  ctx.fillRect(0, 0, 256, 384);
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(88, 22, 80, 22);
  ctx.strokeStyle = '#181a1f';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(128, 76);
  ctx.lineTo(206, 206);
  ctx.lineTo(50, 206);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#14161a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 38px "Hiragino Sans", sans-serif';
  ctx.fillText('足元注意', 128, 260);
  ctx.fillStyle = '#181a1f';
  ctx.fillRect(28, 294, 200, 40);
  ctx.fillStyle = '#f2cc30';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('WET FLOOR', 128, 315);
  return finishTexture(canvas, true, false);
}

export function createHazardStripesTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256);
  ctx.fillStyle = '#d4a017';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#181a1f';
  for (let i = -256; i < 512; i += 72) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 36, 0);
    ctx.lineTo(i + 36 - 256, 256);
    ctx.lineTo(i - 256, 256);
    ctx.closePath();
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(18,20,24,0.12)');
  g.addColorStop(1, 'rgba(12,14,16,0.58)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finishTexture(canvas, true, true, 1, 1);
}

export function createTrainDestTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#0d1116';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#168a4e';
  ctx.fillRect(6, 6, 70, 52);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 22px "Hiragino Sans", sans-serif';
  ctx.fillText('快速', 41, 33);
  ctx.fillStyle = '#ffbc42';
  ctx.font = '800 26px "Hiragino Sans", sans-serif';
  ctx.fillText('東京 ↔ 京都', 166, 33);
  return finishTexture(canvas, true, false);
}
