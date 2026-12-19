import * as THREE from 'three/webgpu';

export interface ThreePBRMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, hi));
}

export function hash2(ix: number, iy: number, px: number, py: number): number {
  const x = ((ix % px) + px) % px;
  const y = ((iy % py) + py) % py;
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function tileNoise(u: number, v: number, fx: number, fy: number): number {
  const x = u * fx;
  const y = v * fy;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, fx, fy);
  const b = hash2(x0 + 1, y0, fx, fy);
  const c = hash2(x0, y0 + 1, fx, fy);
  const d = hash2(x0 + 1, y0 + 1, fx, fy);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

export function tileFbm(u: number, v: number, fx: number, fy: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let mx = fx;
  let my = fy;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, mx, my) * amp;
    norm += amp;
    amp *= 0.5;
    mx *= 2;
    my *= 2;
  }
  return sum / norm;
}

export function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

export function finishTexture(
  canvas: HTMLCanvasElement,
  srgb: boolean,
  repeat = false,
  rx = 1,
  ry = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeat) tex.repeat.set(rx, ry);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface PixelSample {
  r: number;
  g: number;
  b: number;
  h: number;
  rough: number;
}

export function buildPBR(
  size: number,
  normalStrength: number,
  rx: number,
  ry: number,
  fn: (u: number, v: number) => PixelSample,
): ThreePBRMaps {
  const [cCol, ctxCol] = makeCanvas(size);
  const [cNrm, ctxNrm] = makeCanvas(size);
  const [cRgh, ctxRgh] = makeCanvas(size);

  const imgCol = ctxCol.createImageData(size, size);
  const imgNrm = ctxNrm.createImageData(size, size);
  const imgRgh = ctxRgh.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const s = fn(u, v);
      const i = y * size + x;
      const p = i * 4;
      imgCol.data[p] = clamp(Math.round(s.r), 0, 255);
      imgCol.data[p + 1] = clamp(Math.round(s.g), 0, 255);
      imgCol.data[p + 2] = clamp(Math.round(s.b), 0, 255);
      imgCol.data[p + 3] = 255;

      const rv = clamp(Math.round(s.rough * 255), 0, 255);
      imgRgh.data[p] = rv;
      imgRgh.data[p + 1] = rv;
      imgRgh.data[p + 2] = rv;
      imgRgh.data[p + 3] = 255;

      heights[i] = s.h;
    }
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = ((heights[y * size + xp] ?? 0) - (heights[y * size + xm] ?? 0)) * normalStrength;
      const dy = ((heights[yp * size + x] ?? 0) - (heights[ym * size + x] ?? 0)) * normalStrength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const p = (y * size + x) * 4;
      imgNrm.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      imgNrm.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      imgNrm.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      imgNrm.data[p + 3] = 255;
    }
  }

  ctxCol.putImageData(imgCol, 0, 0);
  ctxNrm.putImageData(imgNrm, 0, 0);
  ctxRgh.putImageData(imgRgh, 0, 0);

  const map = finishTexture(cCol, true, true, rx, ry);
  const normalMap = finishTexture(cNrm, false, true, rx, ry);
  const roughnessMap = finishTexture(cRgh, false, true, rx, ry);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
