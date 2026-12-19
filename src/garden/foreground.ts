import { Rng, clamp } from "./utils";

/**
 * Soft, out-of-focus leaves framing the bottom corners of the view. They are
 * painted once into sprites (blur baked in) and composited each frame on a 2D
 * canvas above the WebGL layer, with a slow sway and slight mouse parallax.
 */

function drawLeaf(ctx: CanvasRenderingContext2D, len: number, wid: number, fat = 0.36) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(wid * 1.2, -len * 0.2, wid * 1.5, -len * 0.62, 0, -len);
  ctx.bezierCurveTo(-wid * 1.5, -len * 0.62, -wid * 1.2, -len * 0.2, 0, 0);
  ctx.closePath();
  void fat;
}

function makeCluster(seed: number, side: -1 | 1, far: boolean) {
  const W = 1000;
  const H = 760;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d")!;
  const rng = new Rng(seed);
  const rootX = side < 0 ? W * 0.0 : W * 1.0;
  const rootY = H * 1.02;
  const dir = side < 0 ? 1 : -1;

  // Keep corner darkening softly anchored outside the screen edge without
  // filling straight up to the top/side canvas boundaries.
  const mass = ctx.createRadialGradient(rootX + dir * W * 0.04, H * 0.95, 10, rootX + dir * W * 0.06, H * 0.98, H * 0.48);
  mass.addColorStop(0, "rgba(18,28,16,0.58)");
  mass.addColorStop(0.58, "rgba(22,32,18,0.22)");
  mass.addColorStop(1, "rgba(22,32,18,0)");
  ctx.fillStyle = mass;
  ctx.fillRect(0, 0, W, H);

  const layers = far
    ? [
        { n: 22, blur: 32, len: [0.26, 0.44], sat: 16, light: [11, 17], alpha: 0.82 },
        { n: 20, blur: 25, len: [0.22, 0.4], sat: 20, light: [14, 21], alpha: 0.84 },
        { n: 14, blur: 17, len: [0.2, 0.32], sat: 22, light: [17, 25], alpha: 0.74 },
      ]
    : [
        { n: 22, blur: 29, len: [0.26, 0.48], sat: 17, light: [9, 15], alpha: 0.86 },
        { n: 22, blur: 20, len: [0.22, 0.42], sat: 21, light: [12, 19], alpha: 0.88 },
        { n: 18, blur: 12, len: [0.18, 0.36], sat: 24, light: [15, 24], alpha: 0.82 },
      ];

  for (const L of layers) {
    for (let i = 0; i < L.n; i++) {
      // fan out from the corner, from the bottom edge up to ~65 degrees
      const spread = side < 0 ? rng.range(-0.04, 1.0) : rng.range(-1.0, 0.04);
      const ang = -Math.PI / 2 + spread;
      const len = H * rng.range(L.len[0], L.len[1]);
      const wid = len * rng.range(0.17, 0.3);
      const hue = rng.range(78, 104);
      const sat = L.sat + rng.range(-5, 6);
      const light = rng.range(L.light[0], L.light[1]);
      const px = rootX + Math.cos(ang) * len * rng.range(0.2, 0.62) - dir * 12;
      const py = rootY + Math.sin(ang) * len * rng.range(0.0, 0.22);
      ctx.save();
      ctx.filter = `blur(${L.blur + rng.range(-2, 2)}px)`;
      ctx.globalAlpha = L.alpha * rng.range(0.78, 1);
      ctx.translate(px, py);
      ctx.rotate(ang + Math.PI / 2 + rng.range(-0.5, 0.5));
      const g = ctx.createLinearGradient(0, 0, 0, -len);
      g.addColorStop(0, `hsl(${hue - 9} ${sat - 6}% ${light - 6}%)`);
      g.addColorStop(0.55, `hsl(${hue} ${sat}% ${light + 2}%)`);
      g.addColorStop(1, `hsl(${hue + 8} ${sat + 2}% ${light + 11}%)`);
      ctx.fillStyle = g;
      drawLeaf(ctx, len, wid);
      ctx.fill();
      ctx.restore();
    }
  }
  return cv;
}

export class Foreground {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private left: HTMLCanvasElement;
  private right: HTMLCanvasElement;
  private w = 1;
  private h = 1;
  private coarse: boolean;

  constructor(canvas: HTMLCanvasElement, coarse: boolean) {
    this.canvas = canvas;
    this.coarse = coarse;
    this.ctx = canvas.getContext("2d")!;
    this.left = makeCluster(7, -1, false);
    this.right = makeCluster(23, 1, true);
  }

  resize(w: number, h: number) {
    this.w = Math.max(1, Math.floor(w));
    this.h = Math.max(1, Math.floor(h));
    if (this.canvas.width !== this.w || this.canvas.height !== this.h) {
      this.canvas.width = this.w;
      this.canvas.height = this.h;
    }
  }

  update(time: number, pointerX: number, pointerY: number) {
    const { ctx, w, h } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const aspect = w / h;
    const wide = aspect > 1.1;
    const leftH = this.coarse ? Math.min(h * 0.36, w * 0.78) : clamp(h * (wide ? 0.56 : 0.46), 220, 560);
    const rightH = this.coarse ? leftH * 0.86 : leftH * (wide ? 0.98 : 0.8);
    const parX = pointerX * w * 0.006;
    const parY = pointerY * h * 0.003;

    const drawCluster = (
      sprite: HTMLCanvasElement,
      side: -1 | 1,
      dh: number,
      sway: number,
      par: number,
      rootXNorm: number,
      alpha: number
    ) => {
      const s = dh / sprite.height;
      // Push anchor slightly beyond the viewport edges so the blurred sprite
      // rectangle never draws a visible vertical seam over the lake corners.
      const anchorX = side < 0 ? -w * 0.03 + par : w * 1.03 + par;
      const anchorY = h * 1.085 + parY;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(anchorX, anchorY);
      ctx.rotate(sway);
      ctx.drawImage(sprite, -sprite.width * rootXNorm * s, -sprite.height * 0.975 * s, sprite.width * s, sprite.height * s);
      ctx.restore();
    };

    drawCluster(this.left, -1, leftH, Math.sin(time * 0.42) * 0.012 + Math.sin(time * 0.9) * 0.003, parX, 0.0, 1);
    drawCluster(this.right, 1, rightH, Math.sin(time * 0.37 + 1.7) * 0.01 + Math.sin(time * 0.8 + 0.6) * 0.003, parX * 0.8, 1.0, 0.92);

    // low, very blurred bush along the bottom centre on wide screens
    if (wide && h > 460) {
      const dh = leftH * 0.66;
      const s = dh / this.left.height;
      ctx.save();
      ctx.globalAlpha = 0.26;
      ctx.translate(w * 0.52 - parX * 0.5, h * 1.09 + parY);
      ctx.scale(-1, 1);
      ctx.rotate(Math.sin(time * 0.3 + 2.2) * 0.006);
      ctx.filter = "blur(8px)";
      ctx.drawImage(this.left, -this.left.width * 0.53 * s, -this.left.height * 0.97 * s, this.left.width * s, this.left.height * s);
      ctx.restore();
    }
  }
}
