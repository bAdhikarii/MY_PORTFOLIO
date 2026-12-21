import { Rng, TAU } from "./utils";

/**
 * Shared aquatic placement (P0 de-duplication).
 *
 * The Island-1 ring (`terrain.ts`) and estate cove (`estate.ts`) lily-pad
 * scatters were near-identical copy-paste (annulus around the island edge,
 * stair-avoid shift, then size/phase/rotation draws). One helper now serves
 * both with identical RNG draw order (theta, er, size, phase, rot) so the
 * existing layouts are reproduced exactly. The Island-1 *colony* in
 * `lilies.ts` (raymarched shoreline anchors) intentionally stays separate —
 * it is the richer system the rings will converge onto in P1.
 */
export interface PadAnchor {
  x: number;
  z: number;
  s: number;
  ph: number;
  rot: number;
}

export interface RingPadOptions {
  rx: number;
  rz: number;
  /** Island edge multiplier at angle th (terrain.edgeAt / estate.estateEdge). */
  edge: (th: number) => number;
  count: number;
  erMin: number;
  erMax: number;
  sMin: number;
  sMax: number;
  /** Keep pads off a landing/stair: if within r of (x,z), shift z by dz. */
  avoid?: { x: number; z: number; r: number; dz: number };
}

export function scatterRingPads(rng: Rng, o: RingPadOptions): PadAnchor[] {
  const out: PadAnchor[] = [];
  for (let i = 0; i < o.count; i++) {
    const th = rng.range(0, TAU);
    const er = rng.range(o.erMin, o.erMax);
    const e = o.edge(th);
    const x = Math.cos(th) * o.rx * e * er;
    let z = Math.sin(th) * o.rz * e * er;
    if (o.avoid && Math.hypot(x - o.avoid.x, z - o.avoid.z) < o.avoid.r) z += o.avoid.dz;
    out.push({ x, z, s: rng.range(o.sMin, o.sMax), ph: rng.range(0, TAU), rot: rng.range(0, TAU) });
  }
  return out;
}
