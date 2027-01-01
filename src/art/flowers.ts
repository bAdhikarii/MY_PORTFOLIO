import { INKS, type Ink, type Ramp, type Theme } from "./ink";

type Ctx = CanvasRenderingContext2D;
export const FLOWER_SIZE: [number, number] = [300, 560];

/** One petal growing from (x, y) along `angle`, shaded from throat to tip, with veins. */
export function petal(
  c: Ctx, x: number, y: number, angle: number, len: number, wide: number, ramp: Ramp,
  { from = 1, to = 5, veins = 7, notch = 0 } = {},
) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  const shape = new Path2D();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(len * 0.18, -wide * 0.55, len * 0.62, -wide * 0.72, len * 0.9, -wide * 0.36);
  shape.quadraticCurveTo(len * 1.04, -wide * 0.12, len * (1 - notch), 0);
  shape.quadraticCurveTo(len * 1.04, wide * 0.12, len * 0.9, wide * 0.36);
  shape.bezierCurveTo(len * 0.62, wide * 0.72, len * 0.18, wide * 0.55, 0, 0);
  const g = c.createLinearGradient(0, -wide * 0.3, len, wide * 0.25);
  g.addColorStop(0, ramp[from]);
  g.addColorStop(0.45, ramp[Math.round((from + to) / 2)]);
  g.addColorStop(1, ramp[to]);
  c.fillStyle = g;
  c.fill(shape);
  c.clip(shape);
  c.lineCap = "round";
  c.strokeStyle = ramp[Math.max(0, from)];
  for (let i = 0; i < veins; i++) {
    const s = veins === 1 ? 0 : (i / (veins - 1)) * 2 - 1;
    c.globalAlpha = 0.6;
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(len * 0.05, 0);
    c.quadraticCurveTo(len * 0.4, s * wide * 0.56, len * (0.9 - Math.abs(s) * 0.14), s * wide * 0.46);
    c.stroke();
  }
  c.restore();
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.strokeStyle = ramp[0];
  c.lineWidth = 1.2;
  c.stroke(shape);
  c.restore();
}

export function leaf(c: Ctx, x: number, y: number, angle: number, len: number, ramp: Ramp) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  const w = len * 0.27;
  for (const side of [-1, 1]) {
    const half = new Path2D();
    half.moveTo(0, 0);
    half.bezierCurveTo(len * 0.25, side * w, len * 0.65, side * w, len, 0);
    half.closePath();
    const g = c.createLinearGradient(0, 0, len * 0.8, side * w);
    g.addColorStop(0, ramp[1]);
    g.addColorStop(1, ramp[side < 0 ? 4 : 3]);
    c.fillStyle = g;
    c.fill(half);
    c.strokeStyle = ramp[1];
    c.lineWidth = 0.9;
    for (let i = 1; i < 7; i++) {
      const p = i / 7.5;
      c.beginPath();
      c.moveTo(len * p, 0);
      c.lineTo(len * (p + 0.13), side * w * 0.66 * Math.sin(Math.PI * Math.min(1, p + 0.12)));
      c.stroke();
    }
    c.strokeStyle = ramp[0];
    c.lineWidth = 1;
    c.stroke(half);
  }
  c.restore();
}

function stem(c: Ctx, x0: number, y0: number, x1: number, y1: number, ramp: Ramp) {
  const mx = x0 + (x1 - x0) * 0.22;
  const my = (y0 + y1) / 2;
  for (const [w, col, dx] of [[11, ramp[0], 0], [8.5, ramp[2], 0], [2.6, ramp[4], -1.8]] as const) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x0 + dx, y0);
    c.quadraticCurveTo(mx + dx, my, x1 + dx, y1);
    c.stroke();
  }
}

function bead(c: Ctx, x: number, y: number, r: number, ramp: Ramp) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, ramp[5]);
  g.addColorStop(0.5, ramp[4]);
  g.addColorStop(1, ramp[1]);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

const TAU = Math.PI * 2;

/** Four original blooms, one per model. `v` leans and scales the copies that stand behind. */
export function drawFlower(c: Ctx, ink: Ink, theme: Theme, v = 0) {
  const set = INKS[theme];
  const { green, amber, blue, pink, red } = set;
  const hx = 165 + v * 7;
  const hy = 135 + v * 9;
  stem(c, 122, 575, hx, hy, green);
  const at = (t: number): [number, number] => {
    const mx = 122 + (hx - 122) * 0.22;
    const my = (575 + hy) / 2;
    const u = 1 - t;
    return [u * u * 122 + 2 * u * t * mx + t * t * hx, u * u * 575 + 2 * u * t * my + t * t * hy];
  };
  const leaves: [number, number, number][] = [
    [0.1, -2.45, 116], [0.2, -0.7, 108], [0.36, -2.3, 82], [0.48, -0.85, 76],
  ];
  leaves.forEach(([t, a, l]) => leaf(c, ...at(t), a, l, green));

  if (ink === "red") {
    // A hibiscus: five broad ruffled petals and a long beaded stamen.
    for (let i = 0; i < 5; i++) petal(c, hx, hy, (i / 5) * TAU - 0.95, 112, 112, red, { from: 1, to: i % 2 ? 4 : 5, veins: 11, notch: 0.05 });
    for (let i = 0; i < 5; i++) petal(c, hx, hy, (i / 5) * TAU - 0.95, 46, 26, blue, { from: 0, to: 2, veins: 0 });
    c.strokeStyle = amber[3];
    c.lineWidth = 7;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(hx, hy);
    c.quadraticCurveTo(hx + 22, hy - 14, hx + 44, hy - 50);
    c.stroke();
    for (let i = 0; i < 9; i++) bead(c, hx + 24 + (i % 3) * 10 + i, hy - 20 - i * 4.4, 5.4, amber);
    bead(c, hx, hy, 12, amber);
  } else if (ink === "amber") {
    // A marigold: rings of small frilled petals, tightening inward.
    for (let ring = 0; ring < 6; ring++) {
      const n = 20 - ring * 2;
      const r = 100 - ring * 16;
      for (let i = 0; i < n; i++)
        petal(c, hx, hy, (i / n) * TAU + ring * 0.21, r, 34 - ring * 2.5, amber, { from: ring > 3 ? 2 : 1, to: ring % 2 ? 4 : 5 - (ring > 3 ? 1 : 0), veins: 3, notch: 0.09 });
    }
    bead(c, hx, hy, 9, amber);
  } else if (ink === "pink") {
    // A lotus seen from the side: back petals first, then the cup.
    const base = hy + 48;
    const fan = (n: number, half: number, len: number, wide: number, to: number) => {
      const order = [...Array(n).keys()].sort((a, b) => Math.abs(b - (n - 1) / 2) - Math.abs(a - (n - 1) / 2));
      order.forEach((i) => petal(c, hx, base, -Math.PI / 2 + ((i / (n - 1)) * 2 - 1) * half, len, wide, pink, { from: 2, to, veins: 7 }));
    };
    fan(8, 1.42, 122, 52, 4);
    fan(6, 1.12, 124, 56, 5);
    fan(5, 0.78, 112, 58, 5);
    for (let i = 0; i < 6; i++) bead(c, hx - 15 + i * 6, base - 9 + Math.abs(i - 2.5) * 1.5, 4, amber);
  } else {
    // A Himalayan poppy: silky overlapping petals around a thick gold centre.
    const main = set[ink];
    for (let i = 0; i < 7; i++) petal(c, hx, hy, (i / 7) * TAU + 0.3, 104, 92, main, { from: 2, to: 5, veins: 9, notch: 0.03 });
    for (let i = 0; i < 5; i++) petal(c, hx, hy, (i / 5) * TAU - 0.2, 74, 74, main, { from: 1, to: 5, veins: 7 });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const r = 5 + Math.sqrt(i) * 5.4;
      bead(c, hx + Math.cos(a) * r, hy + Math.sin(a) * r, 4.6, amber);
    }
    bead(c, hx, hy, 9, green);
  }
}

export const flowerPalette = (ink: Ink, theme: Theme) => {
  const s = INKS[theme];
  return [...s[ink], ...s.green, ...s.amber.slice(1), ...(ink === "red" ? s.blue.slice(0, 3) : [])];
};
