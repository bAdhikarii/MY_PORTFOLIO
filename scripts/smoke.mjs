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
import { SpatialHash, shouldPerceive } from "../src/garden/spatial.ts";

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

/* Golden sequences (pre-refactor values — Rng refactor must stay compatible) */
{
  const g1 = mulberry32(1);
  ok(g1() === 0.6270739405881613 && g1() === 0.002735721180215478 && g1() === 0.5274470399599522, "mulberry32(1) golden sequence");
  const g42 = mulberry32(42);
  ok(g42() === 0.6011037519201636, "mulberry32(42) golden first value");
  const gr = new Rng(9090);
  ok(gr.next() === 0.8424345797393471, "Rng(9090) matches mulberry32 golden value");
}

/* Rng state snapshot/restore + fork */
{
  const r = new Rng(7);
  r.next();
  r.next();
  const st = r.getState();
  const a = r.next();
  r.setState(st);
  ok(r.next() === a, "Rng setState rewinds the stream exactly");

  const parent = new Rng(99);
  const f1 = parent.fork("rain");
  const f2 = new Rng(99).fork("rain");
  ok(f1.next() === f2.next() && f1.next() === f2.next(), "fork determinism for same parent+name");
  const f3 = new Rng(99).fork("fauna");
  const f4 = new Rng(99).fork("rain");
  ok(f3.next() !== f4.next(), "fork differs by name");
  // Forking must not advance the parent stream.
  const p1 = new Rng(5);
  const first = p1.next();
  const p2 = new Rng(5);
  p2.fork("x");
  ok(p2.next() === first, "fork does not advance parent");
}

/* SpatialHash perception index (Part 6 P1) */
{
  const h = new SpatialHash(2);
  h.insert(0, 0, 0, 0);
  h.insert(1, 1, 0, 0);
  h.insert(2, 10, 5, 10);
  h.insert(3, 0.5, 9, 0.2);
  const near2 = h.queryRadius(0, 0, 0, 1.6).sort();
  ok(JSON.stringify(near2) === "[0,1]", "queryRadius (3D) finds only in-range ids");
  // XZ query ignores height: id 3 (y=9) is within XZ range of origin.
  const xz = h.queryXZRadius(0, 0, 1.6).sort();
  ok(JSON.stringify(xz) === "[0,1,3]", "queryXZRadius ignores y");
  ok(h.nearestXZ(9, 9, 5) === 2, "nearestXZ finds closest within maxR");
  ok(h.nearestXZ(50, 50, 5) === -1, "nearestXZ returns -1 when nothing within maxR");
  // Cell-boundary crossing: point just across a cell edge still found.
  h.clear();
  h.insert(7, 1.99, 0, 0);
  ok(h.queryRadius(2.01, 0, 0, 0.5).includes(7), "query spans cell boundaries");
  ok(h.size === 1, "clear() empties then insert repopulates");
  h.clear();
  ok(h.size === 0 && h.queryRadius(0, 0, 0, 5).length === 0, "clear() empties the hash");

  // Staggered perception gate: period 4, four agents hit distinct steps.
  const hits = new Set();
  let staggered = true;
  for (let a = 0; a < 4; a++) {
    let count = 0;
    for (let s = 0; s < 8; s++) if (shouldPerceive(s, a, 4)) { count++; hits.add(s % 4); }
    if (count !== 2) staggered = false;
  }
  ok(staggered && hits.size === 4, "shouldPerceive staggers agents across the period");
  ok(shouldPerceive(3, 0, 1) === true, "shouldPerceive period 1 always true");
}

console.log(`\nsmoke: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
