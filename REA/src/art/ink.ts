/** The print engine: draw in ordinary canvas colours, then snap to a few inks with an ordered dither. */
export type Ink = "blue" | "red" | "green" | "amber" | "pink";
export type Ramp = readonly string[];
export type Theme = "light" | "dark";

// Each ramp runs dark to light.
export const INKS: Record<Theme, Record<Ink, Ramp>> = {
  light: {
    blue: ["#0c1246", "#1c2870", "#374898", "#6878b8", "#a9b4de", "#e3e8f7"],
    red: ["#5e0822", "#9c1032", "#d01f42", "#e94f69", "#f79dab", "#fde3e6"],
    green: ["#0b3a2b", "#12563f", "#25805d", "#5cab84", "#a3d2b5", "#e6f4ea"],
    amber: ["#5b2707", "#8b420d", "#c06a1a", "#e4993a", "#f6c878", "#fdeecb"],
    pink: ["#570d28", "#8d1d45", "#c93f67", "#ea7b95", "#f8b6c2", "#fde9eb"],
  },
  dark: {
    blue: ["#1b2a66", "#2f48a4", "#5272da", "#8ba6fa", "#c2d1ff", "#f2f5ff"],
    red: ["#5a0f28", "#a3173b", "#ec3059", "#ff6d88", "#ffb3c1", "#ffeef0"],
    green: ["#0f3d2f", "#1c6249", "#3c9a73", "#7ccaa1", "#b9ecce", "#effcf3"],
    amber: ["#532a0c", "#8d4c14", "#cf7f26", "#f4b04b", "#ffdb96", "#fff6e0"],
    pink: ["#4e1228", "#90294c", "#dd537b", "#ff93aa", "#ffc6d1", "#fff0f2"],
  },
};

export const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

export const currentTheme = (): Theme =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Ordered threshold matrix, side n (a power of two), values in (0, 1). */
export function bayer(n: number) {
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let v = 0;
      for (let b = n >> 1, w = 1; b; b >>= 1, w *= 4) v += w * ((x & b ? 2 : 0) ^ (y & b ? 3 : 0));
      out[y * n + x] = (v + 0.5) / (n * n);
    }
  return out;
}
const B4 = bayer(4);

const tables = new Map<string, { colours: [number, number, number][]; lut: Int16Array }>();

export function press(ctx: CanvasRenderingContext2D, palette: readonly string[], spread = 46) {
  const { width: w, height: h } = ctx.canvas;
  if (!w || !h) return;
  const key = palette.join();
  let table = tables.get(key);
  if (!table) {
    table = { colours: palette.map(rgb), lut: new Int16Array(32768).fill(-1) };
    tables.set(key, table);
  }
  const { colours, lut } = table;
  const image = ctx.getImageData(0, 0, w, h);
  const d = image.data;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const a = d[i + 3];
      if (!a) continue;
      const t = B4[(y & 3) * 4 + (x & 3)];
      // Reversed against the colour threshold, so ink that fades out goes lighter, not darker.
      if (a / 255 < 1 - t) {
        d[i + 3] = 0;
        continue;
      }
      const o = (t - 0.5) * spread;
      const r = Math.max(0, Math.min(255, d[i] + o)) >> 3;
      const g = Math.max(0, Math.min(255, d[i + 1] + o)) >> 3;
      const b = Math.max(0, Math.min(255, d[i + 2] + o)) >> 3;
      const k = (r << 10) | (g << 5) | b;
      let hit = lut[k];
      if (hit < 0) {
        let best = Infinity;
        hit = 0;
        for (let c = 0; c < colours.length; c++) {
          const dr = colours[c][0] - r * 8 - 4;
          const dg = colours[c][1] - g * 8 - 4;
          const db = colours[c][2] - b * 8 - 4;
          const e = dr * dr * 0.3 + dg * dg * 0.55 + db * db * 0.15;
          if (e < best) {
            best = e;
            hit = c;
          }
        }
        lut[k] = hit;
      }
      d[i] = colours[hit][0];
      d[i + 1] = colours[hit][1];
      d[i + 2] = colours[hit][2];
      d[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
}

/** Size a canvas to its box, draw in design units, then print it. */
export function print(
  canvas: HTMLCanvasElement,
  size: [number, number],
  palette: readonly string[],
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const w = Math.round(canvas.clientWidth);
  const h = Math.round(canvas.clientHeight);
  if (!w || !h) return;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const k = Math.min(w / size[0], h / size[1]);
  ctx.setTransform(k, 0, 0, k, (w - size[0] * k) / 2, (h - size[1] * k) / 2);
  draw(ctx);
  press(ctx, palette);
}
