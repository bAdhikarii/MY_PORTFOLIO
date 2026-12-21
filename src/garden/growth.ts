import { clamp, smoothstep } from "./utils";

/**
 * Shared plant-growth math (P0 de-duplication).
 *
 * This exact growth curve previously existed as four identical local copies
 * (flora.ts, blooms.ts, estate.ts, lilies.ts) and the flower-amount formula as
 * three identical copies plus one lilies variant. One implementation now,
 * parameterized where the sites genuinely differed.
 */

/** Per-instance growth envelope: smoothstep ramp as the global regrow value passes the instance's order threshold. */
export function growthCurve(g: number, order: number): number {
  return smoothstep(0, 1, clamp((g * 1.7 - order) / 0.55, 0, 1));
}

export interface FlowerWeights {
  spring?: number;
  summer?: number;
  autumn?: number;
}

/**
 * Seasonal flower openness 0..1.
 * Defaults are the common flora/blooms/estate weights (1.0 / 0.82 / 0.32,
 * growth window 0.25–0.9). Lilies pass their own weights (1.0 / 0.95 / 0.45,
 * window 0.2–0.85). `nightOpen` (blooms, Element #11) folds blooms at night.
 */
export function flowerAmount(
  seasonW: number[],
  growth: number,
  weights: FlowerWeights = {},
  g0 = 0.25,
  g1 = 0.9,
  nightOpen = 1
): number {
  return (
    (seasonW[0] * (weights.spring ?? 1.0) +
      seasonW[1] * (weights.summer ?? 0.82) +
      seasonW[2] * (weights.autumn ?? 0.32)) *
    smoothstep(g0, g1, growth) *
    nightOpen
  );
}
