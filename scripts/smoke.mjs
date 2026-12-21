/**
 * Smoke tests (no framework): the pure math the scene leans on.
 * Run with: npm run smoke
 *
 * Covers:
 *  - clamp / smoothstep contracts (utils.ts) used across garden/*.ts
 *  - mulberry32 determinism (same seed → same stream; world layout relies on it)
 *  - Rng range/int bounds
 *  - growthCurve formula contract (mirrors flora.ts / blooms.ts / lilies.ts /
 *    estate.ts — smoothstep(0,1,(g*1.7-order)/0.55 clamped))
 *  - arm IK law-of-cosines contract (mirrors keeper.ts solveArmIK core:
 *    elbow bend → 0 at full reach, > 0.8 rad at half reach)
 */
import { clamp, smoothstep, mulberry32, Rng } from "../src/garden/utils.ts";

let pass = 0;
let fail = 0;
function ok(cond, label) {
  if (cond) {
    pass++;
    console.log("  ok  " + label);
  } else {
    fail++;
    console.log("  FAIL " + label);
  }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/* clamp */
ok(clamp(5, 0, 1) === 1, "clamp above max");
ok(clamp(-2, 0, 1) === 0, "clamp below min");
ok(clamp(0.5, 0, 1) === 0.5, "clamp in range");

/* smoothstep (GLSL-identical), incl. reversed edges used for night proxies */
ok(near(smoothstep(0, 1, 0), 0), "smoothstep 0");
ok(near(smoothstep(0, 1, 1), 1), "smoothstep 1");
ok(near(smoothstep(0, 1, 0.5), 0.5), "smoothstep midpoint");
ok(smoothstep(0, 1, 0.25) < smoothstep(0, 1, 0.5) && smoothstep(0, 1, 0.5) < smoothstep(0, 1, 0.75), "smoothstep monotonic");
ok(near(smoothstep(0.75, 0.15, 0.15), 1) && near(smoothstep(0.75, 0.15, 0.75), 0), "smoothstep reversed edges");

/* RNG determinism */
{
  const a = mulberry32(42);
  const b = mulberry32(42);
  let same = true;
  let inRange = true;
  for (let i = 0; i < 16; i++) {
    const va = a();
    if (va !== b()) same = false;
    if (!(va >= 0 && va < 1)) inRange = false;
  }
  ok(same, "mulberry32 deterministic for fixed seed");
  ok(inRange, "mulberry32 outputs in [0,1)");
  const c = mulberry32(43);
  const d = mulberry32(42);
  ok(c() !== d(), "mulberry32 differs across seeds");

  const r1 = new Rng(9090);
  const r2 = new Rng(9090);
  let sameR = true;
  let bounds = true;
  for (let i = 0; i < 32; i++) {
    const v1 = r1.range(-3, 7);
    const v2 = r2.range(-3, 7);
    if (v1 !== v2) sameR = false;
    if (!(v1 >= -3 && v1 <= 7)) bounds = false;
    const iv = r1.int(2, 5);
    const iv2 = r2.int(2, 5);
    if (iv !== iv2) sameR = false;
    if (!(iv >= 2 && iv <= 5 && Number.isInteger(iv))) bounds = false;
  }
  ok(sameR, "Rng streams match for fixed seed");
  ok(bounds, "Rng range/int within bounds");
}

/* growthCurve contract (formula mirrored from flora.ts growthCurve) */
{
  const growthCurve = (g, order) => smoothstep(0, 1, clamp((g * 1.7 - order) / 0.55, 0, 1));
  ok(near(growthCurve(0, 0.5), 0), "growthCurve dormant at g=0");
  ok(near(growthCurve(1, 0), 1), "growthCurve full at g=1, order=0");
  ok(near(growthCurve(1, 0.9), 1), "growthCurve full at g=1 even for late order");
  ok(growthCurve(0.3, 0.8) < growthCurve(0.6, 0.8) && growthCurve(0.6, 0.8) < growthCurve(0.9, 0.8), "growthCurve monotonic in g");
  ok(growthCurve(0.5, 0.1) > growthCurve(0.5, 0.8), "growthCurve earlier for small order");
}

/* Arm IK law-of-cosines contract (mirrors keeper.ts solveArmIK core) */
{
  const elbowBend = (upper, lower, dist) => {
    const maxReach = (upper + lower) * 0.985;
    const d = clamp(dist, 0.14, maxReach);
    const cosElbow = clamp((upper * upper + lower * lower - d * d) / (2 * upper * lower), -1, 1);
    return Math.PI - Math.acos(cosElbow);
  };
  const U = 0.2598; // measured GLB upper arm (Element #8)
  const L = 0.2296; // measured GLB forearm
  // Keeper clamps reach to 98.5%, so bend bottoms out around ~0.35 rad (never locked straight).
  const bendFull = elbowBend(U, L, 5);
  ok(bendFull > 0.15 && bendFull < 0.45, "IK near-straight (not locked) at clamped full reach");
  ok(elbowBend(U, L, 0.25) > 0.8, "IK bends strongly at half reach");
  ok(elbowBend(U, L, 0.45) < elbowBend(U, L, 0.25), "IK bend decreases toward reach");
}

console.log(`\nsmoke: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
