import * as THREE from "three";
import { Rng, TAU, clamp, makeTexture } from "./utils";

/**
 * Procedural PBR-style CanvasTexture set for realistic architecture, wood,
 * stone masonry, slate roof tiles, shoji lattice screens, clinker boat hulls,
 * and veined lily pads. Zero external assets required.
 */

export interface TexturePack {
  plaster: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  timber: THREE.CanvasTexture;
  timberLight: THREE.CanvasTexture;
  timberBump: THREE.CanvasTexture;
  stone: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  shoji: THREE.CanvasTexture;
  boatWood: THREE.CanvasTexture;
  dockPlank: THREE.CanvasTexture;
  padVeined: THREE.CanvasTexture;
}

let cached: TexturePack | null = null;

function buildPlaster(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const map = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      const rng = new Rng(101);
      ctx.fillStyle = "#ece3cf";
      ctx.fillRect(0, 0, w, h);

      // Subtle lime trowel sweeps
      for (let i = 0; i < 110; i++) {
        const x = rng.range(0, w);
        const y = rng.range(0, h);
        const rx = rng.range(16, 48);
        const ry = rng.range(8, 22);
        const shade = rng.range(-12, 10) | 0;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rng.range(-0.5, 0.5));
        ctx.fillStyle = `rgba(${232 + shade}, ${222 + shade}, ${201 + shade}, 0.24)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      // Vertical damp/weathering wash near base & faint rain streaks
      const baseWash = ctx.createLinearGradient(0, h * 0.65, 0, h);
      baseWash.addColorStop(0, "rgba(110, 106, 86, 0)");
      baseWash.addColorStop(1, "rgba(92, 92, 72, 0.22)");
      ctx.fillStyle = baseWash;
      ctx.fillRect(0, h * 0.65, w, h * 0.35);

      for (let i = 0; i < 18; i++) {
        const x = rng.range(0, w);
        const g = ctx.createLinearGradient(x, 0, x, rng.range(40, 130));
        g.addColorStop(0, "rgba(128,118,98,0.12)");
        g.addColorStop(1, "rgba(128,118,98,0)");
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, rng.range(2, 6), 130);
      }

      // Fine mineral speckle
      for (let i = 0; i < 2400; i++) {
        const v = rng.range(185, 245) | 0;
        ctx.fillStyle = `rgba(${v},${v - 7},${v - 19},0.16)`;
        ctx.fillRect(rng.range(0, w), rng.range(0, h), 1.5, 1.5);
      }
    },
    { repeat: [2, 1.5] }
  );

  const bump = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      const rng = new Rng(102);
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const v = clamp(128 + rng.range(-36, 36), 0, 255) | 0;
        ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
        ctx.beginPath();
        ctx.ellipse(rng.range(0, w), rng.range(0, h), rng.range(6, 26), rng.range(4, 14), rng.range(-1, 1), 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 2800; i++) {
        const v = clamp(128 + rng.range(-28, 28), 0, 255) | 0;
        ctx.fillStyle = `rgba(${v},${v},${v},0.25)`;
        ctx.fillRect(rng.range(0, w), rng.range(0, h), 1.5, 1.5);
      }
    },
    { srgb: false, repeat: [2, 1.5] }
  );

  return { map, bump };
}

function buildWood(seed: number, baseHex: [number, number, number], grainDelta: number, planks = 6, repeat: [number, number] = [1, 1]) {
  return makeTexture(
    256,
    256,
    (ctx, w, h) => {
      const rng = new Rng(seed);
      const [br, bg, bb] = baseHex;
      ctx.fillStyle = `rgb(${br},${bg},${bb})`;
      ctx.fillRect(0, 0, w, h);

      const plankH = h / planks;
      for (let p = 0; p < planks; p++) {
        const y0 = p * plankH;
        const pShift = rng.range(-12, 12) | 0;
        ctx.fillStyle = `rgb(${clamp(br + pShift, 0, 255)},${clamp(bg + pShift * 0.85, 0, 255)},${clamp(bb + pShift * 0.7, 0, 255)})`;
        ctx.fillRect(0, y0, w, plankH);

        // Long fibrous wood grain waves
        for (let i = 0; i < 36; i++) {
          const gy = y0 + rng.range(1, plankH - 1);
          const d = rng.range(-grainDelta, grainDelta);
          ctx.strokeStyle = `rgba(${clamp(br + d, 0, 255)},${clamp(bg + d * 0.9, 0, 255)},${clamp(bb + d * 0.8, 0, 255)},${rng.range(0.18, 0.48).toFixed(2)})`;
          ctx.lineWidth = rng.range(0.8, 2.2);
          ctx.beginPath();
          ctx.moveTo(0, gy);
          const amp = rng.range(-2.5, 2.5);
          ctx.bezierCurveTo(w * 0.33, gy + amp, w * 0.66, gy - amp * 0.8, w, gy);
          ctx.stroke();
        }

        // Occasional knot
        if (rng.next() > 0.55) {
          const kx = rng.range(24, w - 24);
          const ky = y0 + plankH * rng.range(0.28, 0.72);
          ctx.fillStyle = `rgba(${Math.max(0, br - 34)},${Math.max(0, bg - 26)},${Math.max(0, bb - 20)},0.48)`;
          ctx.beginPath();
          ctx.ellipse(kx, ky, rng.range(5, 11), rng.range(2.5, 5), 0, 0, TAU);
          ctx.fill();
        }

        // Plank seam shadow
        ctx.fillStyle = `rgba(${Math.max(0, br - 48)},${Math.max(0, bg - 42)},${Math.max(0, bb - 36)},0.65)`;
        ctx.fillRect(0, y0, w, 1.8);
        ctx.fillStyle = `rgba(${Math.min(255, br + 22)},${Math.min(255, bg + 18)},${Math.min(255, bb + 14)},0.18)`;
        ctx.fillRect(0, y0 + 1.8, w, 1.2);
      }
    },
    { repeat }
  );
}

function buildStone(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const layout = (ctx: CanvasRenderingContext2D, w: number, h: number, bump: boolean) => {
    const rng = new Rng(303);
    // Deep mortar
    ctx.fillStyle = bump ? "#2c2c2c" : "#4e514f";
    ctx.fillRect(0, 0, w, h);

    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -(r % 2) * rng.range(18, 34);
      const y = r * rh;
      while (x < w + 8) {
        const bw = rng.range(42, 74);
        const pad = 2.6;
        const shade = rng.range(-18, 22) | 0;
        if (bump) {
          const v = clamp(185 + shade, 110, 240) | 0;
          ctx.fillStyle = `rgb(${v},${v},${v})`;
        } else {
          const moss = r >= rows - 2 ? rng.range(0.1, 0.36) : rng.range(0, 0.12);
          const cr = clamp(128 + shade + rng.range(-8, 10) - moss * 30, 50, 210) | 0;
          const cg = clamp(130 + shade + rng.range(-6, 8) + moss * 18, 55, 215) | 0;
          const cb = clamp(127 + shade + rng.range(-8, 6) - moss * 34, 48, 208) | 0;
          ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
        }
        ctx.beginPath();
        ctx.roundRect(x + pad, y + pad, bw - pad * 2, rh - pad * 2, 4);
        ctx.fill();

        // Mineral speckle
        for (let s = 0; s < 16; s++) {
          const sv = rng.range(-25, 25) | 0;
          ctx.fillStyle = bump
            ? `rgba(${clamp(160 + sv, 60, 240)},${clamp(160 + sv, 60, 240)},${clamp(160 + sv, 60, 240)},0.26)`
            : `rgba(${clamp(120 + sv, 40, 220)},${clamp(122 + sv, 40, 220)},${clamp(118 + sv, 40, 215)},0.22)`;
          ctx.fillRect(x + pad + rng.range(2, Math.max(3, bw - 8)), y + pad + rng.range(2, rh - 8), 2.5, 2);
        }
        x += bw;
      }
    }
  };
  return {
    map: makeTexture(256, 256, (ctx, w, h) => layout(ctx, w, h, false), { repeat: [2, 1.5] }),
    bump: makeTexture(256, 256, (ctx, w, h) => layout(ctx, w, h, true), { srgb: false, repeat: [2, 1.5] }),
  };
}

function buildRoofTile(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const draw = (ctx: CanvasRenderingContext2D, w: number, h: number, bump: boolean) => {
    const rng = new Rng(505);
    const cols = 12;
    const rows = 8;
    const cw = w / cols;
    const rh = h / rows;

    ctx.fillStyle = bump ? "#262626" : "#213042";
    ctx.fillRect(0, 0, w, h);

    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const vShift = rng.range(-10, 10);
        const g = ctx.createLinearGradient(x, y, x + cw, y);
        if (bump) {
          g.addColorStop(0.0, "#404040");
          g.addColorStop(0.28, "#d4d4d4");
          g.addColorStop(0.5, "#f0f0f0");
          g.addColorStop(0.76, "#c2c2c2");
          g.addColorStop(1.0, "#353535");
        } else {
          g.addColorStop(0.0, `rgb(${clamp(26 + vShift, 10, 80)},${clamp(38 + vShift, 18, 95)},${clamp(54 + vShift, 26, 120)})`);
          g.addColorStop(0.32, `rgb(${clamp(56 + vShift, 24, 110)},${clamp(76 + vShift, 34, 132)},${clamp(98 + vShift, 48, 160)})`);
          g.addColorStop(0.55, `rgb(${clamp(64 + vShift, 28, 118)},${clamp(84 + vShift, 40, 140)},${clamp(108 + vShift, 52, 168)})`);
          g.addColorStop(0.84, `rgb(${clamp(38 + vShift, 16, 90)},${clamp(52 + vShift, 24, 108)},${clamp(70 + vShift, 34, 135)})`);
          g.addColorStop(1.0, `rgb(${clamp(20 + vShift, 10, 70)},${clamp(30 + vShift, 14, 86)},${clamp(44 + vShift, 20, 108)})`);
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, y + 1, cw, rh - 1.5);

        // Course lip shadow at bottom of each overlapping tile
        ctx.fillStyle = bump ? "rgba(0,0,0,0.65)" : "rgba(10,16,26,0.58)";
        ctx.fillRect(x, y + rh - 4.2, cw, 4.2);
        // Subtle sunlit ceramic lip highlight
        ctx.fillStyle = bump ? "rgba(255,255,255,0.4)" : "rgba(170,194,218,0.16)";
        ctx.fillRect(x + cw * 0.14, y + rh - 6.2, cw * 0.72, 2.0);
      }
    }
  };
  return {
    map: makeTexture(256, 256, (ctx, w, h) => draw(ctx, w, h, false), { repeat: [2.5, 1.5] }),
    bump: makeTexture(256, 256, (ctx, w, h) => draw(ctx, w, h, true), { srgb: false, repeat: [2.5, 1.5] }),
  };
}

function buildShoji() {
  return makeTexture(256, 256, (ctx, w, h) => {
    const rng = new Rng(707);
    // Warm fibrous washi paper gradient (brighter inside center hearth glow)
    const g = ctx.createRadialGradient(w * 0.5, h * 0.58, 12, w * 0.5, h * 0.5, w * 0.72);
    g.addColorStop(0, "#fff2cf");
    g.addColorStop(0.55, "#f3dfb5");
    g.addColorStop(1, "#cfb790");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle rice-paper fibers
    ctx.strokeStyle = "rgba(255,248,230,0.28)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 140; i++) {
      const x = rng.range(0, w);
      const y = rng.range(0, h);
      const a = rng.range(0, TAU);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * rng.range(4, 16), y + Math.sin(a) * rng.range(4, 16));
      ctx.stroke();
    }

    // Soft interior silhouette hint (vase/table/folding screen shadow inside)
    ctx.fillStyle = "rgba(92, 62, 40, 0.14)";
    ctx.fillRect(w * 0.18, h * 0.68, w * 0.64, h * 0.32);
    ctx.beginPath();
    ctx.ellipse(w * 0.72, h * 0.58, 18, 28, 0, 0, TAU);
    ctx.fill();

    // Fine cedar kumiko lattice bars
    ctx.fillStyle = "#482e22";
    const cols = 4;
    const rows = 5;
    for (let c = 1; c < cols; c++) ctx.fillRect((c / cols) * w - 2.5, 0, 5, h);
    for (let r = 1; r < rows; r++) ctx.fillRect(0, (r / rows) * h - 2.5, w, 5);
    // Outer frame border
    ctx.strokeStyle = "#3c251a";
    ctx.lineWidth = 12;
    ctx.strokeRect(0, 0, w, h);
  });
}

function buildPadVeined() {
  return makeTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.72, "rgba(232,242,224,1)");
    grad.addColorStop(1, "rgba(186,208,176,1)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(116,142,92,0.82)";
    ctx.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.18;
      ctx.lineWidth = 1.6 + (i % 3) * 0.6;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 5, 64 + Math.sin(a) * 5);
      const mid = a + Math.sin(i * 2.1) * 0.12;
      ctx.quadraticCurveTo(64 + Math.cos(mid) * 34, 64 + Math.sin(mid) * 34, 64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
      ctx.stroke();
    }
    const rng = new Rng(779);
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = `rgba(110,136,84,${rng.range(0.06, 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(rng.range(8, 120), rng.range(8, 120), rng.range(2, 6), 0, TAU);
      ctx.fill();
    }
  });
}

export function getTexturePack(): TexturePack {
  if (cached) return cached;
  const plaster = buildPlaster();
  const stone = buildStone();
  const roof = buildRoofTile();
  cached = {
    plaster: plaster.map,
    plasterBump: plaster.bump,
    timber: buildWood(201, [78, 50, 36], 18, 4, [1, 1]),
    timberLight: buildWood(202, [126, 86, 58], 20, 6, [1.5, 1]),
    timberBump: buildWood(203, [128, 128, 128], 42, 6, [1.5, 1]),
    stone: stone.map,
    stoneBump: stone.bump,
    roofTile: roof.map,
    roofTileBump: roof.bump,
    shoji: buildShoji(),
    boatWood: buildWood(401, [118, 68, 44], 24, 8, [2, 1]),
    dockPlank: buildWood(402, [122, 92, 68], 26, 6, [2, 2]),
    padVeined: buildPadVeined(),
  };
  cached.timberBump.colorSpace = THREE.NoColorSpace;
  return cached;
}
