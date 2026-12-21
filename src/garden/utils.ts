import * as THREE from "three";

export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a), 0, 1);

/** Classic smoothstep, identical to GLSL smoothstep(a, b, x). */
export function smoothstep(a: number, b: number, x: number) {
  if (a === b) return x < a ? 0 : 1;
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smoother(t: number) {
  t = clamp(t, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  private a: number;
  constructor(seed = 1) {
    this.a = seed >>> 0;
  }
  next() {
    // Identical math to mulberry32(seed) above (sequence-compatible), but the
    // state lives on the instance so it can be snapshotted and forked.
    let a = this.a | 0;
    a = (a + 0x6d2b79f5) | 0;
    this.a = a;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Serializable RNG state (snapshot / restore / reseeding). */
  getState() {
    return this.a >>> 0;
  }
  setState(s: number) {
    this.a = s >>> 0;
  }
  /** Independent child stream derived from this stream's current state + name. */
  fork(name: string) {
    let h = (this.a >>> 0) ^ 0x9e3779b9;
    for (let i = 0; i < name.length; i++) {
      h = Math.imul(h ^ name.charCodeAt(i), 0x01000193) >>> 0;
      h ^= h >>> 13;
    }
    return new Rng(h);
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number) {
    return Math.floor(this.range(a, b + 1));
  }
  pick<T>(arr: T[]): T {
    return arr[Math.min(arr.length - 1, Math.floor(this.next() * arr.length))];
  }
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }
  unit(target = new THREE.Vector3()) {
    const u = this.range(-1, 1);
    const th = this.range(0, TAU);
    const s = Math.sqrt(1 - u * u);
    return target.set(s * Math.cos(th), u, s * Math.sin(th));
  }
}

/* ------------------------------------------------------------------ */
/*  Deterministic value noise (CPU side, used for terrain & rocks)     */
/* ------------------------------------------------------------------ */

function ihash(x: number, y: number, z: number) {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 668265263) ^
    Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function noise2(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = ihash(ix, iy, 0);
  const b = ihash(ix + 1, iy, 0);
  const c = ihash(ix, iy + 1, 0);
  const d = ihash(ix + 1, iy + 1, 0);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

export function noise3(x: number, y: number, z: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const n000 = ihash(ix, iy, iz);
  const n100 = ihash(ix + 1, iy, iz);
  const n010 = ihash(ix, iy + 1, iz);
  const n110 = ihash(ix + 1, iy + 1, iz);
  const n001 = ihash(ix, iy, iz + 1);
  const n101 = ihash(ix + 1, iy, iz + 1);
  const n011 = ihash(ix, iy + 1, iz + 1);
  const n111 = ihash(ix + 1, iy + 1, iz + 1);
  return lerp(
    lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy),
    lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy),
    uz
  );
}

/** Fractal noise, returns 0..1 (mean 0.5). */
export function fbm2(x: number, y: number, oct = 4) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise2(x * freq + i * 13.71, y * freq - i * 7.37);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

export function fbm3(x: number, y: number, z: number, oct = 3) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise3(x * freq + i * 5.1, y * freq + i * 2.3, z * freq - i * 3.7);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/* ------------------------------------------------------------------ */
/*  Canvas helpers                                                     */
/* ------------------------------------------------------------------ */

export function makeTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { srgb?: boolean; repeat?: [number, number] } = {}
) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/** Broadleaf, drawn white so instance colors can tint it. */
export function leafTexture() {
  return makeTexture(128, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, "#9fae84");
    g.addColorStop(0.35, "#dbe6bc");
    g.addColorStop(0.8, "#f6f9e4");
    g.addColorStop(1, "#ffffff");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.985);
    ctx.bezierCurveTo(w * 0.98, h * 0.78, w * 1.0, h * 0.38, w * 0.52, h * 0.02);
    ctx.bezierCurveTo(w * 0.04, h * 0.4, w * 0.03, h * 0.8, w * 0.5, h * 0.985);
    ctx.closePath();
    ctx.fill();

    // mid vein + side veins
    ctx.strokeStyle = "rgba(95,110,60,0.42)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.97);
    ctx.quadraticCurveTo(w * 0.44, h * 0.5, w * 0.52, h * 0.04);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      const y = h * (0.16 + i * 0.1);
      const spread = w * 0.3 * Math.sin(Math.PI * (0.2 + i * 0.1));
      ctx.beginPath();
      ctx.moveTo(w * 0.5, y);
      ctx.quadraticCurveTo(w * 0.5 + spread * 0.5, y - h * 0.035, w * 0.5 + spread, y - h * 0.085);
      ctx.moveTo(w * 0.5, y);
      ctx.quadraticCurveTo(w * 0.5 - spread * 0.5, y - h * 0.035, w * 0.5 - spread, y - h * 0.085);
      ctx.stroke();
    }
    // little stem
    ctx.strokeStyle = "#8b9a6e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h);
    ctx.lineTo(w * 0.5, h * 0.94);
    ctx.stroke();
  });
}

/** Long grass blade, white gradient for tinting. */
export function bladeTexture() {
  return makeTexture(64, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, "#7c8763");
    g.addColorStop(0.45, "#cfd8b8");
    g.addColorStop(1, "#ffffff");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w * 0.28, h);
    ctx.quadraticCurveTo(w * 0.22, h * 0.5, w * 0.55, 2);
    ctx.quadraticCurveTo(w * 0.66, h * 0.55, w * 0.72, h);
    ctx.closePath();
    ctx.fill();
  });
}

export function softCircleTexture(power = 1.8) {
  return makeTexture(96, 96, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.28, "rgba(255,255,255,0.85)");
    g.addColorStop(0.62, "rgba(255,255,255,0.22)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (power !== 1.8) {
      // reserved for extra softness variants
    }
  });
}

export function petalTexture() {
  return makeTexture(96, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((i / 5) * TAU);
      ctx.beginPath();
      ctx.ellipse(0, -w * 0.2, w * 0.13, w * 0.24, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.07, 0, TAU);
    ctx.fill();
  });
}

export function leafFallTexture() {
  return makeTexture(96, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.94);
    ctx.bezierCurveTo(w * 0.95, h * 0.7, w * 0.93, h * 0.25, w * 0.52, h * 0.06);
    ctx.bezierCurveTo(w * 0.1, h * 0.28, w * 0.07, h * 0.72, w * 0.5, h * 0.94);
    ctx.fill();
  });
}

export function rainTexture() {
  return makeTexture(32, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.35, "rgba(255,255,255,0.55)");
    g.addColorStop(0.9, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(w * 0.42, 0, w * 0.16, h);
  });
}

export function snowTexture() {
  return makeTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.85)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Simple plane helper anchored with its base at the origin, pointing +Y. */
export function bladeGeometry(width: number, height: number, segments = 3) {
  const g = new THREE.PlaneGeometry(width, height, 1, segments);
  g.translate(0, height * 0.5, 0);
  return g;
}

/** Free a whole subtree's GPU resources. */
export function disposeObject(root: THREE.Object3D) {
  root.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose?.();
    const m = o.material;
    if (m) {
      if (Array.isArray(m)) m.forEach((x: any) => { x.map?.dispose?.(); x.dispose?.(); });
      else { m.map?.dispose?.(); m.dispose?.(); }
    }
  });
}
