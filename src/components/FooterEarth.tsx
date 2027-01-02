import { useEffect, useRef } from "react";
import landData from "@/data/earth-land.json";

type Ring = number[][];
type Polygon = Ring[];
const LAND = landData as unknown as Polygon[];

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const MAP_W = 720;
const MAP_H = 360;

const LITTLE_ENDIAN = (() => {
  const buf = new ArrayBuffer(4);
  new Uint32Array(buf)[0] = 0x11223344;
  return new Uint8Array(buf)[0] === 0x44;
})();

function pack([r, g, b]: number[]) {
  return LITTLE_ENDIAN ? ((0xff000000 | (b << 16) | (g << 8) | r) >>> 0) : (((r << 24) | (g << 16) | (b << 8) | 255) >>> 0);
}

/** Builds the satellite's orbit keyframes: a tilted ellipse that dips behind the horizon. */
function orbitKeyframes(width: number, height: number, footerWidth: number): Keyframe[] {
  const radius = 0.68 * width;
  const centerY = height + Math.sqrt(radius * radius - (width * width) / 4);
  return Array.from({ length: 97 }, (_, i) => {
    const angle = (i / 96) * Math.PI * 2 - 0.8;
    const cos = Math.cos(angle);
    const x = Math.sin(angle) * Math.min(width, footerWidth) * 0.34;
    const y = height * (0.27 + 0.09 * Math.sin(angle) - 0.15 * cos);
    const horizon = centerY - Math.sqrt(radius * radius - x * x);
    const opacity = cos >= 0 ? 1 : Math.max(0, Math.min(1, (horizon - y - 6) / 18));
    return {
      offset: i / 96,
      transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${-18 + 14 * Math.sin(angle)}deg) scale(${0.88 + 0.12 * cos})`,
      opacity,
    };
  });
}

export function FooterEarth() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const satelliteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const footer = canvas.closest("footer");
    const ctx = canvas.getContext("2d");

    // Rasterise the land polygons into an equirectangular mask once.
    const map = document.createElement("canvas");
    map.width = MAP_W;
    map.height = MAP_H;
    const mapCtx = map.getContext("2d", { willReadFrequently: true });
    if (!ctx || !mapCtx) return;
    mapCtx.fillStyle = "white";
    for (const polygon of LAND) {
      mapCtx.beginPath();
      for (const ring of polygon) {
        ring.forEach(([lon, lat], i) => {
          const x = ((lon + 180) / 360) * MAP_W;
          const y = ((90 - lat) / 180) * MAP_H;
          if (i === 0) mapCtx.moveTo(x, y);
          else mapCtx.lineTo(x, y);
        });
        mapCtx.closePath();
      }
      mapCtx.fill("evenodd");
    }
    const landMask = mapCtx.getImageData(0, 0, MAP_W, MAP_H).data;

    const readColor = (name: string) =>
      pack(getComputedStyle(canvas).getPropertyValue(`--footer-earth-${name}`).trim().split(/\s+/).map(Number));
    const DEEP = readColor("deep");
    const OCEAN = readColor("ocean");
    const LIGHT = readColor("light");
    const CLOUD = readColor("cloud");

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let orbit: Animation | null = null;
    let rafId = 0;
    let visible = false;
    let lastTs = 0;
    let elapsed = 0;
    let imageData: ImageData | null = null;
    let pixels: Uint32Array | null = null;
    let count = 0;

    let idx = new Int32Array(0);
    let lon = new Float32Array(0);
    let cloudA = new Float32Array(0);
    let cloudB = new Float32Array(0);
    let cloudC = new Float32Array(0);
    let cloudD = new Float32Array(0);
    let landShimmer = new Float32Array(0);
    let rowOffset = new Int32Array(0);
    let shade = new Float32Array(0);
    let bayer = new Float32Array(0);
    let edge = new Float32Array(0);

    const syncOrbit = () => {
      if (!orbit) return;
      if (reducedMotion.matches) {
        orbit.pause();
        orbit.currentTime = 0;
      } else if (visible && !document.hidden) {
        orbit.play();
      } else {
        orbit.pause();
      }
    };

    const INV_TWO_PI = 1 / (2 * Math.PI);

    const render = () => {
      if (canvas.width <= 1 || canvas.height <= 1 || !imageData || !pixels) return;
      pixels.fill(0);
      const rotation = 0.1 + 18e-6 * elapsed;
      for (let i = 0; i < count; i++) {
        const l = lon[i] + rotation;
        const column = Math.floor(((l * INV_TWO_PI + 1.5) % 1) * MAP_W);
        const isLand = landMask[(rowOffset[i] + column) * 4 + 3] > 0;
        const cloud =
          Math.sin(14 * l + cloudA[i]) +
          0.65 * Math.sin(cloudB[i] + 5 * l) +
          0.3 * Math.sin(31 * l - cloudC[i]) +
          0.16 * Math.sin(71 * l + cloudD[i]);
        const sh = shade[i];
        const shimmer = Math.sin(24 * l) * landShimmer[i];
        const brightness = Math.min(
          0.99,
          0.8 * sh + ((isLand ? 0.12 + shimmer : 0) + Math.max(0, Math.min(0.12, (cloud - 0.8) * 0.12))),
        );
        const threshold = bayer[i];
        if (threshold > edge[i] * Math.min(1, 0.48 + 0.75 * brightness)) continue;
        const level = Math.floor(3 * brightness + threshold);
        const tone =
          cloud > 1.5 && sh > 0.58 ? 3 : isLand ? Math.min(2, Math.max(1, level + 1)) : Math.min(1, level);
        pixels[idx[i]] = tone === 0 ? DEEP : tone === 1 ? OCEAN : tone === 2 ? LIGHT : CLOUD;
      }
      ctx.putImageData(imageData, 0, 0);
    };

    const precompute = (width: number, height: number) => {
      const radius = 0.68 * width;
      const centerY = height + Math.sqrt(radius * radius - (width * width) / 4);
      const centerX = width / 2;
      const total = width * height;
      const nIdx = new Int32Array(total);
      const nLon = new Float32Array(total);
      const nA = new Float32Array(total);
      const nB = new Float32Array(total);
      const nC = new Float32Array(total);
      const nD = new Float32Array(total);
      const nShimmer = new Float32Array(total);
      const nRow = new Int32Array(total);
      const nShade = new Float32Array(total);
      const nBayer = new Float32Array(total);
      const nEdge = new Float32Array(total);
      let n = 0;
      for (let y = 0; y < height; y++) {
        const ny = (centerY - y) / radius;
        const ny2 = ny * ny;
        const bayerRow = (3 & y) * 4;
        const rowBase = y * width;
        for (let x = 0; x < width; x++) {
          const nx = (x - centerX) / radius;
          const d2 = nx * nx + ny2;
          if (d2 >= 1) continue;
          const nz = Math.sqrt(1 - d2);
          const lat = Math.asin(0.66 * ny - 0.75 * nz);
          const lng = Math.atan2(nx, 0.75 * ny + 0.66 * nz);
          const row = Math.min(MAP_H - 1, Math.floor((0.5 - lat / Math.PI) * MAP_H));
          nIdx[n] = rowBase + x;
          nLon[n] = lng;
          nA[n] = 1.7 * Math.sin(17 * lat);
          nB[n] = 36 * lat;
          nC[n] = 23 * lat;
          nD[n] = 53 * lat;
          nShimmer[n] = 0.05 * Math.sin(29 * lat);
          nRow[n] = row * MAP_W;
          nShade[n] = Math.max(0, Math.min(1, 0.22 + 0.4 * nx + 0.06 * ny + 0.4 * nz));
          nBayer[n] = (BAYER[bayerRow + (3 & x)] + 0.5) / 16;
          nEdge[n] = Math.min(1, 3.5 * nz);
          n++;
        }
      }
      count = n;
      idx = nIdx.subarray(0, n);
      lon = nLon.subarray(0, n);
      cloudA = nA.subarray(0, n);
      cloudB = nB.subarray(0, n);
      cloudC = nC.subarray(0, n);
      cloudD = nD.subarray(0, n);
      landShimmer = nShimmer.subarray(0, n);
      rowOffset = nRow.subarray(0, n);
      shade = nShade.subarray(0, n);
      bayer = nBayer.subarray(0, n);
      edge = nEdge.subarray(0, n);
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width / 2));
      const height = Math.max(1, Math.round(rect.height / 2));
      if (!imageData || canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        imageData = ctx.createImageData(width, height);
        pixels = new Uint32Array(imageData.data.buffer);
        precompute(width, height);
      }
      const previousTime = (orbit?.currentTime as number | null) ?? 0;
      orbit?.cancel();
      const satellite = satelliteRef.current;
      if (satellite) {
        orbit = satellite.animate(orbitKeyframes(rect.width, rect.height, footer?.clientWidth ?? rect.width), {
          duration: 32000,
          iterations: Infinity,
          easing: "linear",
        });
        orbit.currentTime = previousTime;
      }
      syncOrbit();
      render();
    };

    const frame = (ts: number) => {
      if (!visible || document.hidden || reducedMotion.matches) {
        rafId = 0;
        lastTs = 0;
        return;
      }
      if (ts - lastTs >= 80) {
        if (lastTs) elapsed += Math.min(ts - lastTs, 100);
        lastTs = ts;
        render();
      }
      rafId = requestAnimationFrame(frame);
    };

    const sync = () => {
      syncOrbit();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      lastTs = 0;
      if (!visible || document.hidden || reducedMotion.matches) render();
      else rafId = requestAnimationFrame(frame);
    };

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    if (footer) resizeObserver.observe(footer);
    intersection.observe(canvas);
    reducedMotion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    resize();

    return () => {
      orbit?.cancel();
      cancelAnimationFrame(rafId);
      intersection.disconnect();
      resizeObserver.disconnect();
      reducedMotion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <>
      <div
        ref={satelliteRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 h-9 w-12"
        style={{ transform: "translate(-120px, 12px) rotate(-28deg)" }}
      >
        <svg viewBox="0 0 64 48" className="h-full w-full" fill="none">
          <g stroke="rgb(var(--footer-earth-deep))" strokeWidth="1.4" strokeLinejoin="round">
            <path d="M21 26h23" />
            <path d="m3 19 17-3 3 17-17 3zm38-6 17-3 3 17-17 3z" fill="rgb(var(--footer-earth-ocean))" />
            <path d="m5 21 13-2 2 12-13 2zm38-6 13-2 2 12-13 2z" fill="rgb(var(--footer-earth-light))" />
            <path
              d="m10 20 2 12m2-13 2 12M6 25l13-2M7 29l13-2m27-13 2 12m2-13 2 12m-9-7 13-2m-12 6 13-2"
              stroke="rgb(var(--footer-earth-ocean))"
              strokeWidth="1"
            />
            <path d="m24 19 10-2 7 7-2 13-11 2-6-7z" fill="var(--muted)" />
            <path d="m24 19 7 7 10-2-7-7z" fill="rgb(var(--footer-earth-cloud))" />
            <path d="m31 26 10-2-2 13-11 2z" fill="rgb(var(--footer-earth-light))" />
            <path d="m31 26-3 13m4-22 1-6" />
            <path d="m26 8 13-2c0 5-3 8-6 8s-6-2-7-6Z" fill="rgb(var(--footer-earth-cloud))" />
            <path d="m33 9 3-6m-1 0h2" strokeLinecap="round" />
          </g>
          <path d="M25 27h2v2h-2zm1 5h2v2h-2zm7-3h2v2h-2zm2 4h2v2h-2z" fill="rgb(var(--footer-earth-ocean))" opacity="0.65" />
        </svg>
      </div>
      <canvas ref={canvasRef} aria-hidden="true" className="block h-full w-full" style={{ imageRendering: "pixelated" }} />
    </>
  );
}
