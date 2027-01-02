import { useEffect, useRef } from "react";

/**
 * Pixel-art fluid banner. Renders a dithered, slowly-drifting liquid surface
 * (with foam, a sun disc and a pointer-reactive ripple) at 1/3 resolution into
 * an ImageData buffer and lets CSS upscale it with `image-rendering: pixelated`.
 */

const BAYER = new Float32Array([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16));
const GAMMA_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) GAMMA_LUT[i] = Math.pow(i / 255, 1.35);
const SUN_LUT = new Float32Array(128);
for (let i = 0; i < 128; i++) SUN_LUT[i] = Math.pow(i / 127, 1.4);

const LITTLE_ENDIAN = (() => {
  const buf = new ArrayBuffer(4);
  new Uint32Array(buf)[0] = 0x11223344;
  return new Uint8Array(buf)[0] === 0x44;
})();

function pack([r, g, b]: number[]) {
  return LITTLE_ENDIAN ? ((0xff000000 | (b << 16) | (g << 8) | r) >>> 0) : (((r << 24) | (g << 16) | (b << 8) | 255) >>> 0);
}

const LIGHT_PALETTE = new Uint32Array([
  pack([30, 39, 54]),
  pack([19, 54, 103]),
  pack([35, 112, 190]),
  pack([142, 196, 232]),
  pack([216, 118, 82]),
]);
const DARK_PALETTE = new Uint32Array([
  pack([28, 42, 66]),
  pack([38, 88, 156]),
  pack([84, 156, 232]),
  pack([184, 224, 250]),
  pack([235, 148, 104]),
]);

function hash1(x: number) {
  const v = 43758.5453123 * Math.sin(127.1 * x + 311.7);
  return v - Math.floor(v);
}
function hash2(x: number, y: number) {
  const v = 43758.5453123 * Math.sin(127.1 * x + 311.7 * y);
  return v - Math.floor(v);
}
function smooth(t: number) {
  return t * t * (3 - 2 * t);
}
function noise1(x: number) {
  const i = Math.floor(x);
  const f = smooth(x - i);
  return hash1(i) + (hash1(i + 1) - hash1(i)) * f;
}
function ridge(x: number) {
  const v = 1 - Math.abs(2 * noise1(x) - 1);
  return v * v * v;
}

export function HeroFluidDither({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let palette: Uint32Array | null = null;
    let cols = 0;
    let rows = 0;
    let cssWidth = 0;
    let cssLeft = 0;
    let imageData: ImageData | null = null;
    let pixels: Uint32Array | null = null;

    // per-column buffers
    let surfaceY = new Float32Array(0);
    let invSurfaceY = new Float32Array(0);
    let foam = new Float32Array(0);
    let swell = new Float32Array(0);
    let invFoamH = new Float32Array(0);
    let maxRowForCol = new Int32Array(0);
    let colOffset = new Float32Array(0);
    let n1ColIdx = new Int32Array(0);
    let n1ColFrac = new Float32Array(0);
    let n2ColIdx = new Int32Array(0);
    let n2ColFrac = new Float32Array(0);
    let colPx = new Float32Array(0);
    // per-row buffers
    let n1RowIdx = new Int32Array(0);
    let n1RowFrac = new Float32Array(0);
    let n2RowIdx = new Int32Array(0);
    let n2RowFrac = new Float32Array(0);
    let rowT = new Float32Array(0);
    let rowPx = new Float32Array(0);
    // noise grids
    const grid1 = new Float32Array(96);
    const grid2 = new Float32Array(336);

    let rafId = 0;
    let paletteDirty = false;
    let visible = true;
    let time = 0;
    let reveal = reducedMotion.matches ? 0.65 : 0;
    let lastTs = 0;
    let lastRenderTs = 0;
    let renderCost = 0;
    let pointerX = -1;
    let pointerInfluence = 0;
    let timeoutId = 0;

    const render = (t: number) => {
      if (cols <= 1 || rows <= 1 || !imageData || !pixels) return;
      if (!palette || paletteDirty) {
        palette = document.documentElement.classList.contains("dark") ? DARK_PALETTE : LIGHT_PALETTE;
        paletteDirty = false;
      }
      pixels.fill(0);
      const tt = t + 14.2;
      const colsMinus1 = Math.max(1, cols - 1);
      const revealP = Math.max(0, Math.min(1, reveal / 0.65));
      const revealed = revealP >= 1;
      const revealThreshold = 1.28 * (0.14 + 0.86 * (1 - (1 - revealP) * (1 - revealP) * (1 - revealP)));

      const g1x = 0.048 * tt;
      const g1y = -(0.032 * tt);
      const g2x = -(0.065 * tt) + 11.4;
      const g2y = 0.04 * tt;
      const g1x0 = Math.floor(g1x);
      const g1y0 = Math.floor(g1y);
      const g1w = Math.floor(7.4 + g1x) - g1x0 + 2;
      const g1h = Math.floor(3.8 + g1y) - g1y0 + 2;
      for (let y = 0; y < g1h; y++) {
        const gy = g1y0 + y;
        const base = y * g1w;
        for (let x = 0; x < g1w; x++) grid1[base + x] = hash2(g1x0 + x, gy);
      }
      const g2x0 = Math.floor(g2x);
      const g2y0 = Math.floor(g2y);
      const g2w = Math.floor(17.5 + g2x) - g2x0 + 2;
      const g2h = Math.floor(8.2 + g2y) - g2y0 + 2;
      for (let y = 0; y < g2h; y++) {
        const gy = g2y0 + y;
        const base = y * g2w;
        for (let x = 0; x < g2w; x++) grid2[base + x] = hash2(g2x0 + x, gy);
      }

      let maxRow = 0;
      const pointerActive = pointerInfluence > 0.005;
      const p1 = 0.055 * tt;
      const p2 = -(0.042 * tt) + 19.3;
      const p3 = 0.08 * tt + 4.7;
      const p4 = -(0.1 * tt) + 31.2;
      const p5 = 0.13 * tt + 7.1;
      const p6 = -(0.35 * tt) + 2.3;

      for (let c = 0; c < cols; c++) {
        const u = c / colsMinus1;
        const broad = noise1(3.1 * u + p1);
        const dip = Math.pow(noise1(5.6 * u + p2), 1.75);
        const crest1 = ridge(8.2 * u + p3);
        const crest2 = ridge(19.4 * u + p4);
        let s =
          0.55 + (broad - 0.5) * 0.28 - 0.29 * dip + 0.27 * crest1 + 0.17 * crest2 + (noise1(44 * u + p5) - 0.5) * 0.095;
        let rippleFoam = 0;
        if (pointerActive) {
          const d = u - pointerX;
          const falloff = Math.exp(-(d * d) / 0.018);
          s += (ridge(14 * u + p6) - 0.35) * 0.16 * falloff * pointerInfluence;
          rippleFoam = falloff * pointerInfluence * 0.25;
        }
        const foamAmt = Math.min(1, 0.85 * crest1 + 0.65 * crest2 + rippleFoam);
        const sy = (s < 0.14 ? 0.14 : s > 0.94 ? 0.94 : s) * rows;
        const foamH = 4.5 + 5 * foamAmt;
        const lastRow = Math.min(rows - 1, Math.ceil(sy + foamH));
        if (lastRow > maxRow) maxRow = lastRow;
        surfaceY[c] = sy;
        invSurfaceY[c] = 1 / (sy > 1 ? sy : 1);
        foam[c] = foamAmt;
        swell[c] = dip;
        invFoamH[c] = 1 / foamH;
        maxRowForCol[c] = lastRow;
        const a = 7.4 * u + g1x;
        const ai = Math.floor(a);
        n1ColIdx[c] = ai - g1x0;
        n1ColFrac[c] = smooth(a - ai);
        const b = 17.5 * u + g2x;
        const bi = Math.floor(b);
        n2ColIdx[c] = bi - g2x0;
        n2ColFrac[c] = smooth(b - bi);
      }

      for (let r = 0; r <= maxRow; r++) {
        const v = rowT[r];
        const a = 3.8 * v + g1y;
        const ai = Math.floor(a);
        n1RowIdx[r] = (ai - g1y0) * g1w;
        n1RowFrac[r] = smooth(a - ai);
        const b = 8.2 * v + g2y;
        const bi = Math.floor(b);
        n2RowIdx[r] = (bi - g2y0) * g2w;
        n2RowFrac[r] = smooth(b - bi);
      }

      const c0 = palette[0];
      const c1 = palette[1];
      const c2 = palette[2];
      const c3 = palette[3];
      const accent = palette[4];

      for (let r = 0; r <= maxRow; r++) {
        const v = rowT[r];
        const py = rowPx[r];
        const inSunBand = py < 74;
        const sunDy = inSunBand ? (py - 36) / 30 : 0;
        const sunDy2 = sunDy * sunDy;
        const topHaze = v < 1 / 2.6 ? (1 - 2.6 * v) * 0.24 : 0;
        const r1 = n1RowIdx[r];
        const r1b = r1 + g1w;
        const f1y = n1RowFrac[r];
        const r2 = n2RowIdx[r];
        const r2b = r2 + g2w;
        const f2y = n2RowFrac[r];
        const bayerRow = (3 & r) * 4;
        const bayerRow2 = ((r + 2) & 3) * 4;
        const rowBase = r * cols;

        for (let c = 0; c < cols; c++) {
          if (r > maxRowForCol[c]) continue;
          let gate = 1;
          if (!revealed) {
            gate = (revealThreshold - 0.95 * v + colOffset[c]) * 2.4;
            if (gate <= 0) continue;
            if (gate > 1) gate = 1;
          }
          const i1 = n1ColIdx[c];
          const f1x = n1ColFrac[c];
          const a00 = grid1[r1 + i1];
          const a10 = grid1[r1 + i1 + 1];
          const a01 = grid1[r1b + i1];
          const nA = a00 + (a10 - a00) * f1x + (a01 - a00) * f1y + (a00 - a10 - a01 + grid1[r1b + i1 + 1]) * f1x * f1y;
          const i2 = n2ColIdx[c];
          const f2x = n2ColFrac[c];
          const b00 = grid2[r2 + i2];
          const b10 = grid2[r2 + i2 + 1];
          const b01 = grid2[r2b + i2];
          const nB = b00 + (b10 - b00) * f2x + (b01 - b00) * f2y + (b00 - b10 - b01 + grid2[r2b + i2 + 1]) * f2x * f2y;
          const nMix = 0.66 * nA + 0.34 * nB;

          let sun = 0;
          if (inSunBand) {
            const px = colPx[c];
            if (px < 94) {
              const dx = (1 / 38) * (px - 46);
              const d = dx * dx + sunDy2 + (nB - 0.5) * 0.28;
              if (d < 1.35) {
                const k = 1 - (1 / 1.35) * d;
                if (k > 0) sun = 1.15 * SUN_LUT[k >= 1 ? 127 : (127 * k) | 0];
              }
            }
          }

          const sy = surfaceY[c];
          const foamAmt = foam[c];
          const below = r - sy;
          const threshold = BAYER[bayerRow + (3 & c)];
          let lit = false;
          let depth = 1;
          if (below <= 0) {
            depth = r * invSurfaceY[c];
            if (depth < 0) depth = 0;
            else if (depth > 1) depth = 1;
            let lum =
              0.26 +
              (1 - depth) * 0.32 +
              0.32 * foamAmt * depth -
              0.14 * swell[c] +
              topHaze +
              (nB - 0.5) * 0.36 -
              (nMix < 0.42 ? (0.42 - nMix) * 2.05 : 0) -
              sun;
            if (lum < 0) lum = 0;
            else if (lum > 0.95) lum = 0.95;
            lit = lum * gate > threshold;
          } else {
            const fade = 1 - below * invFoamH[c];
            if (fade > 0) {
              const lum = fade * fade * (0.38 + 0.44 * foamAmt) * (0.35 + 0.95 * nB) - sun;
              lit = lum > 0 && lum * gate > threshold;
            }
          }
          if (!lit) continue;

          const threshold2 = BAYER[bayerRow2 + ((c + 1) & 3)];
          const sparkle = foamAmt > 0.36 ? (foamAmt - 0.36) * 1.45 : 0;
          let color: number;
          if ((sparkle > 0 ? sparkle * GAMMA_LUT[(255 * depth) | 0] : 0) + 0.32 * +(below > 0 && foamAmt > 0.48) > threshold2) {
            color = accent;
          } else {
            let shade = 0.68 * depth + (1 - nMix) * 0.22 + (nA - 0.5) * 0.26;
            if (shade < 0) shade = 0;
            else if (shade > 1) shade = 1;
            const scaled = 3 * shade;
            const level = scaled >= 2 ? 2 : scaled | 0;
            const idx = level + +(scaled - level > threshold2);
            color = idx === 0 ? c0 : idx === 1 ? c1 : idx === 2 ? c2 : c3;
          }
          pixels[rowBase + c] = color;
        }
      }
      ctx.putImageData(imageData, 0, 0);
    };

    const stop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = 0;
      }
      lastTs = 0;
      lastRenderTs = 0;
    };

    const frame = (ts: number) => {
      rafId = 0;
      if (!visible || document.hidden || reducedMotion.matches) {
        lastTs = 0;
        lastRenderTs = 0;
        return;
      }
      const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
      lastTs = ts;
      time += dt;
      if (reveal < 0.65) reveal = Math.min(0.65, reveal + dt);
      pointerInfluence =
        pointerX < 0 ? Math.max(0, pointerInfluence - 1.6 * dt) : Math.min(1, pointerInfluence + 2.4 * dt);
      const interactive = pointerX >= 0 || pointerInfluence > 0.005;
      const revealing = reveal < 0.65;
      const minInterval = interactive ? 0 : revealing ? 32 : 66;
      const interval = renderCost > 10 ? Math.max(minInterval, 2.5 * renderCost) : minInterval;
      if (!lastRenderTs || ts - lastRenderTs >= interval) {
        lastRenderTs = ts;
        const start = performance.now();
        render(time);
        renderCost = performance.now() - start;
      }
      if (interactive || revealing) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        timeoutId = window.setTimeout(() => {
          timeoutId = 0;
          if (visible && !document.hidden && !reducedMotion.matches && !rafId) {
            rafId = window.requestAnimationFrame(frame);
          }
        }, interval);
      }
    };

    const wake = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = 0;
        if (visible && !document.hidden && !reducedMotion.matches && !rafId) {
          rafId = window.requestAnimationFrame(frame);
        }
      }
    };

    const sync = () => {
      if (reducedMotion.matches) {
        stop();
        pointerInfluence = 0;
        reveal = 0.65;
        if (!rafId) {
          rafId = window.requestAnimationFrame(() => {
            rafId = 0;
            render(time);
          });
        }
        return;
      }
      if (!visible || document.hidden || rafId || timeoutId) {
        if (!visible || document.hidden) stop();
      } else {
        lastTs = 0;
        rafId = window.requestAnimationFrame(frame);
      }
    };

    const onPointerEnter = () => {
      const rect = canvas.getBoundingClientRect();
      cssLeft = rect.left;
      cssWidth = rect.width;
      wake();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (reducedMotion.matches || event.pointerType !== "mouse") return;
      if (cssWidth <= 0) {
        const rect = canvas.getBoundingClientRect();
        cssLeft = rect.left;
        cssWidth = rect.width;
      }
      if (cssWidth <= 0) return;
      pointerX = Math.max(0, Math.min(1, (event.clientX - cssLeft) / cssWidth));
      wake();
    };
    const onPointerLeave = () => {
      pointerX = -1;
    };

    const allocate = (newCols: number, newRows: number) => {
      if (surfaceY.length !== newCols) {
        surfaceY = new Float32Array(newCols);
        invSurfaceY = new Float32Array(newCols);
        foam = new Float32Array(newCols);
        swell = new Float32Array(newCols);
        invFoamH = new Float32Array(newCols);
        maxRowForCol = new Int32Array(newCols);
        colOffset = new Float32Array(newCols);
        n1ColIdx = new Int32Array(newCols);
        n1ColFrac = new Float32Array(newCols);
        n2ColIdx = new Int32Array(newCols);
        n2ColFrac = new Float32Array(newCols);
        colPx = new Float32Array(newCols);
        const denom = Math.max(1, newCols - 1);
        for (let c = 0; c < newCols; c++) {
          const u = c / denom;
          colOffset[c] = (noise1(14 * u + 3.7) - 0.5) * 0.22;
          colPx[c] = (c + 0.5) * 3;
        }
      }
      if (rowT.length !== newRows) {
        n1RowIdx = new Int32Array(newRows);
        n1RowFrac = new Float32Array(newRows);
        n2RowIdx = new Int32Array(newRows);
        n2RowFrac = new Float32Array(newRows);
        rowT = new Float32Array(newRows);
        rowPx = new Float32Array(newRows);
        const denom = Math.max(1, newRows - 1);
        for (let r = 0; r < newRows; r++) {
          rowT[r] = r / denom;
          rowPx[r] = (r + 0.5) * 3;
        }
      }
    };

    const resize = (width: number, height: number) => {
      cssWidth = width;
      const newCols = Math.max(1, Math.ceil(width / 3));
      const newRows = Math.max(1, Math.ceil(height / 3));
      if (newCols === cols && newRows === rows && imageData) return;
      cols = newCols;
      rows = newRows;
      canvas.width = newCols;
      canvas.height = newRows;
      imageData = ctx.createImageData(newCols, newRows);
      pixels = new Uint32Array(imageData.data.buffer);
      allocate(newCols, newRows);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width <= 0 || height <= 0) return;
      resize(width, height);
      if (reducedMotion.matches || !rafId) sync();
    });
    resizeObserver.observe(canvas);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
        sync();
      },
      { threshold: 0 },
    );
    intersectionObserver.observe(canvas);

    const mutationObserver = new MutationObserver(() => {
      paletteDirty = true;
      if (reducedMotion.matches && !rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          render(time);
        });
      }
    });
    mutationObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const onVisibility = () => sync();
    const onMotionChange = () => sync();

    canvas.addEventListener("pointerenter", onPointerEnter);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("pointercancel", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibility);
    reducedMotion.addEventListener("change", onMotionChange);

    return () => {
      stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      mutationObserver.disconnect();
      canvas.removeEventListener("pointerenter", onPointerEnter);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("pointercancel", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      reducedMotion.removeEventListener("change", onMotionChange);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}
