import { useLayoutEffect, useRef } from "react";

/**
 * ASCII-style animated sky header.
 * The whole scene is drawn with monospace glyphs on a canvas:
 *  - a vertical gradient + glowing sun (static layer, rebuilt on resize / theme change)
 *  - parallax clouds drifting across the sky
 *  - twinkling stars in dark mode
 *  - the sun brightens when the pointer moves over the header
 */

const CELL = 5; // px per glyph cell
const FRAME_MS = 1000 / 24;
const SKY_RAMP = " .:-=+*#%@";
const CLOUD_RAMP = ".'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";

type RGB = [number, number, number];

interface Puff {
  x: number;
  y: number;
  r: number;
}
interface Cloud {
  seed: number;
  width: number;
  depth: number;
  base: number;
  puffs: Puff[];
}

function hash(a: number, b: number, c: number) {
  const n = 43758.5453 * Math.sin(127.1 * a + 311.7 * b + 74.7 * c);
  return n - Math.floor(n);
}
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRGB = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function readRGB(el: HTMLElement, name: string, fallback: RGB): RGB {
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  const parts = raw.split(/\s+/).map(Number);
  return parts.length === 3 && parts.every((n) => !Number.isNaN(n)) ? (parts as RGB) : fallback;
}

function makeCloud(seed: number, width: number, depth: number, base: number): Cloud {
  const r = width * (0.24 + 0.08 * hash(seed, 1, 1));
  const n = 6 + Math.floor(3 * hash(seed, 2, 2));
  const puffs: Puff[] = [];
  for (let a = 0; a < n; a++) {
    const f = a / (n - 1);
    const rr = r * (0.32 + 0.38 * Math.sin(Math.PI * f) + 0.22 * hash(seed, a, 3));
    puffs.push({ x: (f - 0.5) * width * 0.82, y: -rr * 0.5, r: rr });
  }
  const cx = (hash(seed, 0, 7) - 0.5) * width * 0.3;
  const k = 3 + Math.floor(3 * hash(seed, 1, 7));
  for (let a = 0; a < k; a++) {
    const rr = r * (0.3 + 0.22 * hash(seed, a, 4));
    const x = cx + (hash(seed, a, 5) - 0.5) * width * 0.42;
    const c = 1 - Math.abs(x - cx) / (0.3 * width);
    puffs.push({ x, y: -r * (0.55 + 0.45 * c + 0.15 * hash(seed, a, 6)), r: rr });
  }
  return { seed, width, depth, base, puffs };
}

interface Props {
  dark: boolean;
  calm?: boolean;
  className?: string;
}

export default function Sky({ dark, calm = false, className = "" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // useLayoutEffect ensures the sky redraws synchronously inside View Transitions
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Offscreen layer for the static sky gradient + sun glow
    const bgCanvas = document.createElement("canvas");
    const bgCtx = bgCanvas.getContext("2d")!;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sun = { x: 0, y: 0, r: 0 };
    const pointer = { x: 0, y: 0, power: 0, target: 0 };
    let W = 0;
    let H = 0;
    let cols = 0;
    let rows = 0;
    let clouds: Cloud[] = [];
    let running = false;
    let raf = 0;
    let lastDraw = 0;
    let visible = true;

    const sunColor: RGB = dark ? [190, 205, 255] : [255, 228, 160];

    const layout = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      // The canvas can be display:none (for example while the contact page is open),
      // in which case it measures 0x0 and drawing must be skipped.
      if (!W || !H) return;
      cols = Math.ceil(W / CELL);
      rows = Math.ceil(H / CELL);
      const font = `600 7px ${getComputedStyle(canvas).fontFamily}`;
      for (const [c, cx] of [
        [canvas, ctx],
        [bgCanvas, bgCtx],
      ] as const) {
        c.width = W * dpr;
        c.height = H * dpr;
        cx.setTransform(dpr, 0, 0, dpr, 0, 0);
        cx.font = font;
        cx.textAlign = "center";
        cx.textBaseline = "middle";
      }

      sun.x = W * (calm ? 0.12 : 0.84);
      sun.y = H * 0.3;
      sun.r = Math.min(25, 0.145 * H);

      // Build clouds (near = larger + faster, far = smaller + slower)
      clouds = [];
      const count = Math.ceil(W / 230) + 2;
      for (let i = 0; i < count; i++) {
        if (calm && i % 2) continue;
        const depth = calm || i % 3 === 0 ? 0.55 : 1;
        const width = (130 + 110 * hash(i, 9, 9)) * depth * Math.min(1, H / 160);
        const base = H * (depth < 1 ? 0.35 + 0.15 * hash(i, 8, 8) : 0.6 + 0.3 * hash(i, 7, 7));
        clouds.push(makeCloud(i, width, depth, base));
      }
      clouds.sort((a, b) => a.depth - b.depth);

      drawBackground();
      drawFrame(performance.now());
    };

    const drawBackground = () => {
      // Theme-aware palette: light reads the CSS tokens, dark uses the
      // glyph colors sampled from the original site.
      const skyMid: RGB = dark ? [44, 62, 112] : readRGB(canvas, "--sky-mid", [128, 176, 222]);
      const skyLow: RGB = dark ? [96, 110, 168] : readRGB(canvas, "--sky-low", [222, 232, 240]);
      const skyTop: RGB = readRGB(canvas, "--sky-top", dark ? [5, 8, 20] : [58, 118, 186]);

      bgCtx.clearRect(0, 0, W, H);
      // base gradient fill (soft, behind the glyphs)
      const grad = bgCtx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, `rgb(${skyTop.map(Math.round).join(",")})`);
      grad.addColorStop(1, `rgb(${skyLow.map(Math.round).join(",")})`);
      bgCtx.globalAlpha = dark ? 0.35 : 0.25;
      bgCtx.fillStyle = grad;
      bgCtx.fillRect(0, 0, W, H);
      bgCtx.globalAlpha = 1;

      const sunAt = (x: number, y: number) => Math.max(0, 1 - Math.hypot(x - sun.x, y - sun.y) / (6 * sun.r)) ** 2;
      for (let row = 0; row < rows; row++) {
        const t = row / Math.max(1, rows - 1);
        for (let col = 0; col < cols; col++) {
          const x = (col + 0.5) * CELL;
          const y = (row + 0.5) * CELL;
          const glow = sunAt(x, y);
          let m = 0.12 + t ** 1.5 * 0.85 + 0.9 * glow + (hash(col, row, 21) - 0.5) * 0.2;
          m = clamp(m) * (dark ? 0.8 : 1);
          const idx = Math.floor(m * SKY_RAMP.length);
          if (idx <= 0) continue;
          const base = lerpRGB(skyMid, skyLow, t);
          const c = lerpRGB(base, sunColor, clamp(1.6 * glow));
          bgCtx.fillStyle = `rgba(${c.map(Math.round).join(",")},${(0.25 + 0.55 * m).toFixed(3)})`;
          bgCtx.fillText(SKY_RAMP[Math.min(idx, SKY_RAMP.length - 1)], x, y);
        }
      }
    };

    const drawFrame = (now: number) => {
      if (!W || !H) return;
      const secs = now / 1000;
      pointer.power += (pointer.target - pointer.power) * 0.1;
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(bgCanvas, 0, 0, W, H);

      // Cloud occupancy grid (value = density, plus shade)
      const occ = new Float32Array(cols * rows);
      const cloudShade = new Float32Array(cols * rows);
      const span = W + 240;
      const cloudX = clouds.map((c) => ((hash(c.seed, 3, 3) * span + 4 * secs * c.depth) % span) - 120);
      const cloudHi: RGB = dark ? [190, 205, 255] : [255, 250, 240];
      const cloudLo: RGB = dark ? [58, 70, 108] : [138, 160, 192];

      for (let row = 0; row < rows; row++) {
        const y = (row + 0.5) * CELL;
        for (let col = 0; col < cols; col++) {
          const x = (col + 0.5) * CELL;
          let best = 0;
          let shade = 0;
          let bestDepth = -1;
          clouds.forEach((cl, i) => {
            if (y > cl.base + 3) return;
            const cx = cloudX[i];
            if (x < cx - 0.6 * cl.width || x > cx + 0.6 * cl.width) return;
            let r = 0;
            let second = 0;
            let hit: Puff | null = null;
            for (const p of cl.puffs) {
              const d = 1 - Math.hypot(x - cx - p.x, y - cl.base - p.y) / p.r;
              if (d > r) {
                second = r;
                r = d;
                hit = p;
              } else if (d > second) second = d;
            }
            if (!hit) return;
            const edge = second > 0 ? Math.max(0, 1 - (r - second) / 0.12) : 0;
            r += (hash(0.09 * x, 0.09 * y, 0.15 * secs + cl.seed) - 0.5) * 0.22;
            r *= Math.min(1, (cl.base + 3 - y) / 6);
            if (r <= 0) return;
            // Nearer clouds (larger depth) win the cell
            if (cl.depth < bestDepth) return;
            const hx = (x - cx - hit.x) / hit.r;
            const hy = (y - cl.base - hit.y) / hit.r;
            best = r;
            bestDepth = cl.depth;
            shade = clamp(0.6 + 0.3 * hx - 0.6 * hy - 0.35 * edge - 0.3 * Math.max(0, 1 - (cl.base - y) / (0.12 * cl.width)));
          });
          if (best > 0) {
            occ[row * cols + col] = best;
            cloudShade[row * cols + col] = shade;
          }
        }
      }

      // Sun (hidden behind clouds) — brightens with pointer proximity
      const sunPower = 1 + 0.3 * pointer.power;
      for (let row = 0; row < rows; row++) {
        const y = (row + 0.5) * CELL;
        for (let col = 0; col < cols; col++) {
          const x = (col + 0.5) * CELL;
          const i = row * cols + col;
          if (occ[i] > 0) continue;
          const d = Math.hypot(x - sun.x, y - sun.y) / sun.r;
          if (d >= 1.15) continue;
          const intensity = clamp((1 - d) * 0.9 * sunPower + 0.05);
          const idx = Math.floor(intensity * CLOUD_RAMP.length);
          if (idx <= 0) continue;
          const c: RGB = dark ? [118, 112, 98] : [255, 112, 0];
          const hi: RGB = dark ? [255, 251, 234] : [255, 240, 160];
          const col3 = lerpRGB(c, hi, clamp(intensity));
          ctx.fillStyle = `rgba(${col3.map(Math.round).join(",")},${clamp(intensity * 0.95).toFixed(3)})`;
          ctx.fillText(CLOUD_RAMP[Math.min(idx, CLOUD_RAMP.length - 1)], x, y);
        }
      }

      // Cloud glyphs
      for (let row = 0; row < rows; row++) {
        const y = (row + 0.5) * CELL;
        for (let col = 0; col < cols; col++) {
          const i = row * cols + col;
          if (occ[i] <= 0) continue;
          const shade = cloudShade[i];
          const lit = lerpRGB(cloudLo, cloudHi, shade);
          const idx = Math.floor(clamp(shade * occ[i] * 1.4) * CLOUD_RAMP.length);
          ctx.fillStyle = `rgba(${lit.map(Math.round).join(",")},${clamp(occ[i] * (dark ? 0.8 : 1)).toFixed(3)})`;
          ctx.fillText(CLOUD_RAMP[Math.min(idx, CLOUD_RAMP.length - 1)], (col + 0.5) * CELL, y);
        }
      }

      // Stars (dark mode only)
      if (dark) {
        for (let row = 0; row < rows * 0.8; row++) {
          const y = (row + 0.5) * CELL;
          for (let col = 0; col < cols; col++) {
            const i = row * cols + col;
            if (occ[i] > 0) continue;
            if (hash(col, row, 7) <= 0.982) continue;
            const twinkle = Math.sin(1.6 * secs + 20 * hash(row, col, 3));
            const br = hash(col, row, 9);
            ctx.fillStyle = `rgba(230,236,255,${((0.25 + 0.55 * br) * (0.75 + 0.25 * twinkle)).toFixed(3)})`;
            ctx.fillText(br > 0.88 ? "+" : br > 0.55 ? "*" : ".", (col + 0.5) * CELL, y);
          }
        }
      }
    };

    const loop = (t: number) => {
      raf = 0;
      if (!running || !visible) return;
      if (t - lastDraw >= FRAME_MS) {
        lastDraw = t;
        drawFrame(t);
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (reduce || raf) return;
      running = true;
      raf = requestAnimationFrame(loop);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.target = 1;
    };
    const onLeave = () => {
      pointer.target = 0;
    };

    layout();
    canvas.dataset.ready = "";
    document.documentElement.classList.add("sky-ready");

    const ro = new ResizeObserver(() => layout());
    ro.observe(canvas);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);

    if (!reduce) {
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerleave", onLeave);
      running = true;
      start();
    }

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, [dark, calm]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`sky block w-full font-mono opacity-0 transition-opacity duration-300 data-[ready]:opacity-100 ${className}`}
    />
  );
}
