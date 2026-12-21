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
 * Per-species seasonal openness weights for flowerAmount (spring/summer/autumn).
 * The old code used one shared "flowerAmt" for every species, so tulips and
 * blossom shrubs still bloomed ~32 % in autumn; each species now peaks in its
 * own season and fades out of bloom in winter (seasonW[3] is ignored = 0).
 */
export const FLOWER_PHENOLOGY = {
  tulip: { spring: 1.0, summer: 0.55, autumn: 0.08 },
  daisy: { spring: 0.85, summer: 1.0, autumn: 0.3 },
  blossom: { spring: 1.0, summer: 0.55, autumn: 0.12 },
  wildflower: { spring: 0.95, summer: 0.9, autumn: 0.28 },
  lotus: { spring: 1.0, summer: 0.95, autumn: 0.45 },
  cherry: { spring: 1.0, summer: 0.38, autumn: 0.06 },
} as const;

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
