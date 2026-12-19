import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';

export interface ProceduralPBRMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function tileableValueNoise(u: number, v: number, periodX: number, periodY: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const x0 = ((ix % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const y0 = ((iy % periodY) + periodY) % periodY;
  const y1 = (y0 + 1) % periodY;

  const a = hash2(x0, y0);
  const b = hash2(x1, y0);
  const c = hash2(x0, y1);
  const d = hash2(x1, y1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function tileableFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves = 4,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u, v, px, py) * amp;
    norm += amp;
    px *= 2;
    py *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function clamp255(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to create 2D context for procedural PBR map');
  return [canvas, ctx];
}

export function configureTexture(
  canvas: HTMLCanvasElement,
  disposables: DisposableBag,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return disposables.track(tex);
}

/** Derives a tangent-space normal map from a tileable scalar height field using Sobel filtering. */
function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  disposables: DisposableBag,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx] ?? 0;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = clamp255((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = clamp255((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = clamp255((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, disposables, false, repeatX, repeatY);
}

export function buildPBRFromPixelKernel(
  size: number,
  normalStrength: number,
  disposables: DisposableBag,
  repeatX: number,
  repeatY: number,
  kernel: (u: number, v: number) => [number, number, number, number, number],
): ProceduralPBRMaps {
  const [albedoCanvas, albedoCtx] = createCanvas(size);
  const [roughCanvas, roughCtx] = createCanvas(size);
  const albedoImg = albedoCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const [r, g, b, h, rough] = kernel(u, v);
      const pIdx = y * size + x;
      const idx = pIdx * 4;

      albedoImg.data[idx] = clamp255(r);
      albedoImg.data[idx + 1] = clamp255(g);
      albedoImg.data[idx + 2] = clamp255(b);
      albedoImg.data[idx + 3] = 255;

      const rg = clamp255(rough * 255);
      roughImg.data[idx] = rg;
      roughImg.data[idx + 1] = rg;
      roughImg.data[idx + 2] = rg;
      roughImg.data[idx + 3] = 255;

      height[pIdx] = h;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  return {
    map: configureTexture(albedoCanvas, disposables, true, repeatX, repeatY),
    normalMap: buildNormalFromHeight(height, size, normalStrength, disposables, repeatX, repeatY),
    roughnessMap: configureTexture(roughCanvas, disposables, false, repeatX, repeatY),
  };
}
