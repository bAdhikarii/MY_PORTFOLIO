import * as THREE from "three";
import { ESTATE, PAVILION, STAIR, stairLocal, I1_DOCK_BASE, I1_DOCK_ROT, I1_DOCK_LEN } from "./config";
import { clamp } from "./utils";
import { islandHeight, canPlant } from "./terrain";
import { estateHeight, estateWalkHeight, canPlantEstate } from "./estate";

/**
 * Unified terrain field (Part 6 P0 step 4): ONE world-space API over both
 * islands plus the shared structure registry (piers, bridge).
 *
 * Before this module the same knowledge lived in three places: `terrain.ts`
 * (`islandHeight`/`canPlant`), `estate.ts` (`estateHeight` estate-LOCAL,
 * `estateWalkHeight`, `canPlantEstate`) and `keeper.ts` (`surfaceHeightAt`
 * re-deriving bridge/piers/pavilion/stair checks from raw constants). The
 * landmark constants (dock transforms, bridge span) and the walk-height
 * composition now live here exactly once; `keeper.ts` imports them.
 *
 * Coordinate conventions (unchanged from the originals):
 *  - `islandHeight(x, z)` — Island-1 local == world (island centred origin).
 *  - `estateHeight(x, z)` / `estateWalkHeight(x, z)` / `canPlantEstate(x, z)`
 *    — estate-LOCAL (origin at ESTATE.x/z). The dispatchers below convert.
 *  - Everything exported here takes WORLD coordinates.
 */

/* ------------------------------------------------------------------ */
/*  Shared structure geometry (single source of truth)                */
/* ------------------------------------------------------------------ */

// Estate main pier (matches estate.ts dock group at EST_STAIR.bx - 0.15, bz + 0.15
// with rotation atan2(-2.2, 3.6); keeper's DOCK_POS was ESTATE.x - 6.3 / z + 8.3).
export const DOCK_POS = { x: ESTATE.x - 6.3, y: 0.34, z: ESTATE.z + 8.3 };
export const DOCK_ROT = Math.atan2(-2.2, 3.6);
export const dockToWorld = (lx: number, ly: number, lz: number) => ({
  x: DOCK_POS.x + lx * Math.cos(DOCK_ROT) + lz * Math.sin(DOCK_ROT),
  y: DOCK_POS.y + ly,
  z: DOCK_POS.z - lx * Math.sin(DOCK_ROT) + lz * Math.cos(DOCK_ROT),
});

// Moon bridge span (keeper walkway + boat collision both read this).
export const BRIDGE_A = new THREE.Vector2(10.55, -2.35);
export const BRIDGE_B = new THREE.Vector2(17.45, -5.85);
export const BRIDGE_END_Y = 0.62;
export const BRIDGE_PEAK_Y = 2.45;
export const BRIDGE_HALF_W = 0.88;
export const bridgeArchY = (t: number) =>
  BRIDGE_END_Y + (BRIDGE_PEAK_Y - BRIDGE_END_Y) * Math.sin(t * Math.PI) + 0.0425;

// Island-1 boat dock constants live in config.ts (shared with terrain.ts
// planting exclusions); re-exported here for existing importers.
export { I1_DOCK_BASE, I1_DOCK_ROT, I1_DOCK_LEN };
export const i1DockToWorld = (lx: number, ly: number, lz: number) => ({
  x: I1_DOCK_BASE.x + lx * Math.cos(I1_DOCK_ROT) + lz * Math.sin(I1_DOCK_ROT),
  y: 0.34 + ly,
  z: I1_DOCK_BASE.z - lx * Math.sin(I1_DOCK_ROT) + lz * Math.cos(I1_DOCK_ROT),
});

// Island-2 second fishing dock — back (north) shore (31.7, -16.7).
export const DOCK2_BASE = { x: 31.7, z: -16.7 };
export const DOCK2_ROT = Math.PI;
export const DOCK2_LEN = 4.2;
export const dock2ToWorld = (lx: number, ly: number, lz: number) => ({
  x: DOCK2_BASE.x + lx * Math.cos(DOCK2_ROT) + lz * Math.sin(DOCK2_ROT),
  y: 0.34 + ly,
  z: DOCK2_BASE.z - lx * Math.sin(DOCK2_ROT) + lz * Math.cos(DOCK2_ROT),
});

/** Pier rectangles for hull collision: [centreX, centreZ, yaw, halfWidth, length],
 *  local +z from shore end to open-water end. */
export const PIER_RECTS: readonly (readonly [number, number, number, number, number])[] = [
  [DOCK_POS.x, DOCK_POS.z, DOCK_ROT, 0.82, 5.25],
  [I1_DOCK_BASE.x, I1_DOCK_BASE.z, I1_DOCK_ROT, 0.82, I1_DOCK_LEN],
  [DOCK2_BASE.x, DOCK2_BASE.z, DOCK2_ROT, 0.82, DOCK2_LEN],
];

/** Structure registry: walkable/collidable landmarks other systems query. */
export const STRUCTURES = {
  bridge: { a: BRIDGE_A, b: BRIDGE_B, halfW: BRIDGE_HALF_W, endY: BRIDGE_END_Y, peakY: BRIDGE_PEAK_Y },
  piers: PIER_RECTS,
} as const;

/* ------------------------------------------------------------------ */
/*  Unified height / planting queries (world coordinates)             */
/* ------------------------------------------------------------------ */

function estateNorm(x: number, z: number): number {
  return Math.hypot((x - ESTATE.x) / ESTATE.rx, (z - ESTATE.z) / ESTATE.rz);
}

/** Raw terrain height at a world point (dispatches to the owning island). */
export function heightAt(x: number, z: number): number {
  if (estateNorm(x, z) < 1.48) return estateHeight(x - ESTATE.x, z - ESTATE.z);
  return islandHeight(x, z);
}

/**
 * Exact walkable height at a world point — bridge arch deck, both fishing
 * piers, pavilion floor, Island-2 discrete stairs/veranda (estateWalkHeight),
 * Island-1 discrete stair treads, else terrain. (Moved verbatim from
 * keeper.ts `surfaceHeightAt`.)
 */
export function walkHeightAt(x: number, z: number): number {
  // 1. Check Moon Bridge arch plank deck
  const abx = BRIDGE_B.x - BRIDGE_A.x;
  const abz = BRIDGE_B.y - BRIDGE_A.y;
  const abLen2 = abx * abx + abz * abz;
  const bt = ((x - BRIDGE_A.x) * abx + (z - BRIDGE_A.y) * abz) / abLen2;
  if (bt >= -0.02 && bt <= 1.02) {
    const px = BRIDGE_A.x + abx * clamp(bt, 0, 1);
    const pz = BRIDGE_A.y + abz * clamp(bt, 0, 1);
    if (Math.hypot(x - px, z - pz) <= BRIDGE_HALF_W + 0.12) {
      return bridgeArchY(clamp(bt, 0, 1));
    }
  }
  // 2. Check Island 1 Boat Dock & Island 2 2nd Fishing Dock flat wooden planks!
  {
    const dx1 = x - I1_DOCK_BASE.x;
    const dz1 = z - I1_DOCK_BASE.z;
    const lx1 = dx1 * Math.cos(I1_DOCK_ROT) - dz1 * Math.sin(I1_DOCK_ROT);
    const lz1 = dx1 * Math.sin(I1_DOCK_ROT) + dz1 * Math.cos(I1_DOCK_ROT);
    if (Math.abs(lx1) <= 0.85 && lz1 >= -0.25 && lz1 <= I1_DOCK_LEN + 0.1) return 0.395;

    const dx2 = x - DOCK2_BASE.x;
    const dz2 = z - DOCK2_BASE.z;
    const lx2 = dx2 * Math.cos(DOCK2_ROT) - dz2 * Math.sin(DOCK2_ROT);
    const lz2 = dx2 * Math.sin(DOCK2_ROT) + dz2 * Math.cos(DOCK2_ROT);
    if (Math.abs(lx2) <= 0.85 && lz2 >= -0.25 && lz2 <= DOCK2_LEN + 0.1) return 0.395;
  }
  // 3. Check Pavilion octagonal floor
  if (Math.hypot(x - PAVILION.x, z - PAVILION.z) < 1.85) {
    return PAVILION.y + 0.035;
  }
  // 3. Check Island 2 exact walk height (discrete 12 stone steps, pier planks, veranda & terrain!)
  if (estateNorm(x, z) < 1.48) {
    return estateWalkHeight(x - ESTATE.x, z - ESTATE.z);
  }
  // 4. Island 1 discrete 9-step stone stair treads (no sinking!) + sculpted terrain
  const stI1 = stairLocal(x, z);
  if (stI1.t >= -0.02 && stI1.t <= 1.02 && stI1.d <= STAIR.width * 0.5 + 0.14) {
    const idx = Math.min(STAIR.steps - 1, Math.max(0, Math.floor(clamp(stI1.t, 0, 0.9999) * STAIR.steps)));
    const stepH = (STAIR.top - STAIR.bottom) / STAIR.steps;
    return STAIR.top - (idx + 1) * stepH + 0.04;
  }
  return Math.max(0.05, islandHeight(x, z));
}

/** Planting eligibility at a world point (dispatches to the owning island). */
export function canPlantAt(x: number, z: number, margin = 0.25): boolean {
  if (estateNorm(x, z) < 1.48) return canPlantEstate(x - ESTATE.x, z - ESTATE.z, margin);
  return canPlant(x, z, margin);
}
