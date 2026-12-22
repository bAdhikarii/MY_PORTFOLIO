# Performance analysis — how fast/smooth is the scene, and remaining gaps

> **Companion doc:** `optimize.md` holds rounds 1–2 (G1–G18, its §9) and
> the Round 5 audit (2026-12-22, its §12). This file holds rounds 2–4
> (G19–G38, §8/§10/§11). Read both together; §12 of `optimize.md` is the
> current remaining-gaps ranking at HEAD `41568f3`.

> **Date:** 2026-12-22 · **Codebase:** branch `arena/d0376fb1-my-portfolio` @ `830713e`
> Supersedes the estimates in `optimize.md` §1–2 with measured geometry
> numbers. `optimize.md` §9 tracks what was already implemented; this
> document is the *next* layer of gaps found after those landed.

## Method and honesty box

- **Measured (exact):** triangles / vertices / meshes / attribute bytes were
  obtained by executing the real app script (vendored three.js + all
  builders) in a Node VM with a fake DOM/WebGL2 shim and traversing the
  live scene graph. GPU-memory and per-view submission figures below are
  arithmetic on those exact counts.
- **Measured (proportions only):** builder startup timings from the same
  VM run. Absolute VM milliseconds are *not* browser times (the VM run is
  roughly an order of magnitude slower); only the *shares* are meaningful.
- **Not measured:** actual FPS. This sandbox has no browser/GPU. Every
  FPS statement below is labelled an estimate with its reasoning, and §7
  gives a protocol to measure on a real device. Do not quote the estimates
  as measurements.

---

## 1. Verdict: speed and smoothness

### 1.1 Load speed (first frame)

Startup is 100% synchronous JavaScript geometry generation on the main
thread — island 1 builders, island 2 builders, bridge, then interaction
registration — before the first frame (owner-requested in `830713e`; the
plain blue `#365d7c` page background shows meanwhile). VM proportions of
top-level script time (70.1 s in the VM; browser will be far less):

| Phase | VM time | Share |
|---|---:|---:|
| Island-1 terrain `N1` + monument `wm` (cumulative to after `D0`) | 25.9 s | 37% |
| Island-1 tree `Am` | +1.5 s | 2% |
| Island-1 planting `Cm` | +1.6 s | 2% |
| Island 2 (`createSecondIsland`) | +37.3 s | 53% |
| Bridge | +0.02 s | 0% |
| Everything after (interaction hash registration `Im`, UI, audio object) | ~3.4 s | 5% |

Browser estimate (low confidence, inferred from the previously observed
"island 2 builds a few seconds after island 1" and the 53:41 island-2 :
island-1 ratio): first frame in roughly **4–8 s on a desktop**, longer on
phones. This needs real measurement (§7) more than any other number here.

### 1.2 Frame smoothness (estimates, not measurements)

The scene is **vertex-bound first, fragment-bound second**:

- ~4.66M triangles exist; a typical framed view submits **~1.7–2.3M tris**
  into the main pass (whole-mesh island-1 tree/terrain always submitted
  when island 1 is framed; island-2 chunks cull per-cell). Zooming out to
  frame both islands submits close to the full **4.66M**.
- The reflection pass re-renders the whole visible scene every **109 ms**
  at 0.88× scene resolution (high tier) — see §4.2. That makes every
  ~7th frame at 60 fps cost roughly 1.8× a normal frame. On a GPU whose
  normal frame is ~10 ms this is invisible; on a ~16 ms GPU it produces
  periodic judder even though the *average* fps looks fine.
- Fragment side: main pass renders into a supersampled MSAA-4 target
  (1.42× linear at DPR 1 on high tier → ~2× the pixels of the canvas),
  then DOF (24 taps) + mist composite (5 steps). Heavy but standard for
  this look.

| Device class | Likely behaviour (estimate) |
|---|---|
| Desktop, discrete GPU | 60 fps in default and pavilion views; the both-islands zoom-out is the worst case |
| Desktop, integrated (Intel-class) | High tier is forced for all non-touch devices with no desktop adaptive resolution (§5, G13) — expect 30–50 fps wide shots |
| Phone (standard tier + touch adaptive DPR) | Close views likely 45–60; wide views dip. Vertex load, not pixels, is the limiter |

### 1.3 Memory — the quiet risk

Geometry attributes total **~400 MB** of GPU buffers (§2). Render
targets add roughly **320 MB on desktop high tier at 1080p/DPR 1**
(the MSAA-4 scene target alone is ~134 MB of multisampled
color+depth buffers plus its resolved copies; shadow 4096² depth is
67 MB), rising to **~620 MB at DPR 2** (scene target capped by the
8.39M-pixel limit) — i.e. **0.7–1.0 GB total GPU memory** on desktop
high. Phones (standard tier) are gentler on RTs (~90 MB) but still
upload ~350 MB of geometry (grass at 0.6 scale). On low-memory
Android devices this is the most likely cause of tab kills / context
loss, ahead of fps.

### 1.4 Input smoothness — mostly good

Picking is a spatial-hash DDA (`Im.pick`, cell 0.32, ≤136 steps) — cheap.
Brush interaction reuses it ≤4× per pointermove. Click-spawned plants
are small, capped at 38 live meshes, and reuse the cached shader program.
Two real hitch sources: shadow re-renders during the growth animation
(§4.3) and adaptive-resolution RT reallocations on touch (§5, G7).

---

## 2. Measured scene inventory (exact)

Scene totals: **4,657,882 tris · 5,719,972 verts · 119 meshes · 91 top-level
children.** Draw calls are *not* a problem — merged/chunked builders keep
a full pass at ≤119 submissions before culling.

| Mesh | Tris | Verts | GPU bytes (corrected¹) | Notes |
|---|---:|---:|---:|---|
| Island-1 tree `U0` (`Am`) | 1,001,656 | 901,224 | 66.5 MB | Whole mesh; bounding sphere r≈9.6 |
| Island-1 planting `I0` (`Cm`) | 356,740 | 462,146 | 32.3 MB | Whole mesh; sphere r≈10.4 |
| Island-1 terrain `P0` (`N1`) | 183,590 | 406,598 | 26.9 MB | Whole mesh; sphere r≈12.5 |
| Island-1 monument `D0` (`wm`) | 118,746 | 146,582 | 10.3 MB | Whole mesh; sphere r≈4.0 |
| **Island 1 named subtotal** | **1,660,732** | **1,916,550** | **~136 MB** | |
| Island 2 (all chunks) + bridge + scatter group | 2,912,426 | 3,787,777 | ~252 MB | 80 top-level children, per-cell culling |
| Birds (3, group) | 17,532 | — | ~2.9 MB | Posed by 3 path evaluations/bird/frame |
| Rain instanced quads (×3 meshes sharing one geometry) | 21,800/pass when raining (50,600 in rain at far focus) | — | 0.5 MB | `frustumCulled=false`, visible only in rain |
| Fireflies/petals (Points) | 1,700 points | 1,700 | ~0.04 MB | One draw |

¹ The island-1 builders use one interleaved buffer for
`position/normal/pigment/traits` (12 floats/vert); naive per-attribute
summation counts it 4×. Figures above count it once:
`interleaved(48B) + origin(12B) + flex(4B) + index(~13B)/vert`.
Island-2 chunks are de-interleaved (60B/vert, counted directly).
Naive summed total would read 655 MB; the true uploaded figure is
**~400 MB**.

Where island 2's 2.91M tris go (derived from builder call counts; the
probe chunks sum exactly to the aggregate):

- **Mirrored island-1 tree copy: 1,001,656 tris** — `copyGardenMesh(tree, …)`
  clones `U0`'s geometry verbatim (35% of island 2). Two copies of the
  same 1M-tri tree exist in GPU memory (~133 MB combined).
- **Grass: ~1.00M tris / 1.67M verts** — 333,690 blades × (`Rm` = 5 verts,
  quad+tri = 3 tris). 44% of island-2 vertices.
- Terrain, house compound, extra props, bridge: the remaining ~0.9M tris
  (bridge alone is 13,564 tris, one mesh).

Vertex efficiency scene-wide: 5.72M verts / 4.66M tris ≈ 1.23 — builders
append per-primitive vertices (e.g. a box emits 24 verts for 12 tris), and
chunk-boundary verts are duplicated into every chunk they touch.

---

## 3. Startup anatomy (where the seconds go)

1. **`I1` marching-cubes rock field (inside `N1`, island-1 terrain):**
   a 40×68×54 = 146,880-cell grid; every cell evaluates the `fi()` field
   (~19 ellipsoid terms + 4 value-noise octaves), and every surface cell
   evaluates it 6 more times for the gradient. This is very likely the
   largest single cost inside the 37% "terrain + monument" share.
2. **`createSecondIsland` (53%):** terrain+house builders, 155k grass
   attempts (55.6k accepted tufts × 6 blades), the 901k-vertex tree clone
   transform (`copyGardenMesh`: per-vertex `getX/setX` loops over
   position+origin, then `enlargeIsland` loops again, then normal flip
   loop), and `addChunked` per builder (see G1).
3. **`Im` interaction registration (~5% tail):** iterates all 1.66M
   island-1 triangles, inserting each into every 0.32-cell its bounding
   box overlaps (`Map` of arrays) — startup CPU *and* retained memory
   (the hash lives for the app's lifetime, island 1 only).
4. `wn.tube` clone churn: per ring vertex it clones the spine point and
   basis vectors (`t.clone()`, `f.clone().cross(u)`, `o.clone()…`). Pure
   startup GC pressure across hundreds of thousands of tube calls.

Script parse/eval is small by comparison: `index.html` 855 KB root
(1,048 KB as built `dist/`, the difference being the React bootstrap —
`App` renders `null`, §5 G19).

---

## 4. Per-frame pipeline (`Wt` in `hm`)

Every drawn frame, in order:

| # | Pass | Target | Frequency | Cost driver |
|---|---|---|---|---|
| 1 | Fish/pool scene (1 instanced mesh, 22 fish) | `m`, full scene res (desktop) | every frame | Trivial tris; full-res RT clear/fill |
| 2 | Foreground bank branches (2 meshes, ~47k tris) | `h`, 0.59× canvas + mipmap generation | every frame | RT + mip chain bandwidth |
| 3 | Shadow depth (whole scene, override material) | `o`, 4096² high / 2048² standard | on sun/season/growth change (dead-banded) | Whole-scene vertex submission |
| 4 | Roofline depth (rain only) | 1024² top-down | on rain-state change | Skipped when dry ✓ |
| 5 | Reflection (whole scene, mirrored camera) | `u`, 0.88× scene res high / 0.65× standard (×0.5 handheld) | every 109 ms of scene time | **Whole visible scene again** |
| 6 | Main scene | `f`, supersampled (1.42× linear @DPR1 high), MSAA 4 | every frame | ~2M tris + mega-shader fragments |
| 7 | DOF/bank composite (`j1`) | `z` (2 RTs, ~0.5× canvas) | every frame | 24 taps high / 12 standard per pixel |
| 8 | Final composite (`$1`, incl. lake mist) | canvas | every frame | 5-step mist march (3 on standard/handheld) |

Effective vertex load ≈ main ×1.0 + reflection ×~0.15 (at 60 fps) +
shadow amortised ≈ **1.15× the framed triangle count per frame**, but
concentrated: reflection frames cost ~1.8× a normal frame (§1.2). The
mega fragment shader additionally evaluates, per fragment: procedural
`field/multi` noise octaves, a detail-noise texture sample, shadow
lookup, and a 30-lamp loop (distance + branch per lamp; the expensive
`exp` falloff is already skipped beyond 6 units by `d2l<36`, and daytime
waste is removable — G4).

Per-frame JS is *not* a bottleneck: camera lerp, sun/clock maths, bird
paths (9 evaluations of `ro()`), fish steering (scratch vectors, no
allocations except 88 small `slice` copies in `syncFish`), stem-flex
integration for touched plants only, audio `mix()` throttled to ~8 Hz.
Estimated well under 1–2 ms/frame on desktop.

---

## 5. Remaining optimization gaps

Ordered by value. **G-items marked lossless** keep pixels bit-identical
under the owner's "visual change must not affect the scene" rule — do
those first. **Near-lossless** items change something a screenshot-diff
gate must approve. Effort/risk are honest guesses.

### Lossless (same pixels, same math)

- **G1 — `addChunked` clone-per-bucket (startup).** For every chunk it
  calls `geometry.clone()` on the *entire* source geometry (all
  attributes + index copied), then deletes every attribute and writes
  fresh de-interleaved ones. The house (~0.6M tris) pays a full-geometry
  copy per bucket (dozens of buckets). Replace `clone()` with a fresh
  `BufferGeometry` and write attributes directly from the source arrays
  (avoiding per-component `getComponent` calls too). Output is identical
  by construction. *Expected: large startup allocation/copy reduction.*
- **G2 — Accessor loops in `copyGardenMesh` / `enlargeIsland`.**
  ~4.5M `getX/setXYZ` calls over the 901k-vertex tree copy (×2 attrs,
  then again in `enlargeIsland`). Direct typed-array indexing writes the
  same floats. *Expected: startup −seconds in VM terms; real but
  smaller in browser.*
- **G3 — `syncFish` slice allocations.** `me.slice(k*4, k*4+4)` allocates
  88 tiny arrays/frame. Copy the 4 floats by index. Trivial, free.
- **G4 — Lamp loop daytime early-out.** Hoist `if(lamp > 0.001)` around
  the 30-iteration loop. At day `lamp==0` makes every term contribute
  exactly 0, so output is identical; daytime fragments skip 30
  distance+branch iterations at supersampled resolution.
- **G5 — `wn.tube` scratch vectors (startup).** Replace per-vertex
  `clone()` calls with reused temporaries, keeping the arithmetic order
  identical. *Risk: medium — minified vendor code, needs the Node
  harness to byte-verify geometry before/after (we have that tooling).*
- **G6 — `Im` hash as typed-array CSR (startup + retained memory).**
  Rebuild the pick hash as a counting-sort layout (`Int32Array` of tri
  ids + cell offsets) with identical cell→tri membership; the DDA pick
  then reads flat arrays. Also removes per-cell JS array overhead held
  for the app's lifetime. *Effort: medium; pick results must match
  exactly — unit-testable against the current implementation.*
- **G7 — Adaptive-resolution RT reallocations (touch smoothness).**
  Each adaptive step calls `$()`, which `setSize`s six render targets;
  three.js reallocates each framebuffer on size change → periodic GPU
  hitches while adapting. Allocate RTs at the maximum (scale 1.0) size
  once and render with a scaled viewport/pattern, or quantise steps so
  reallocations are rare. *Visuals unchanged at any given scale.*
  **Mitigated 2026-12-22 (Round 5):** steps quantised to
  {1.0, 0.85, 0.7, 0.6} with 240-frame holds (was ±0.1 steps every
  90–150 frames) — at most three reallocation bursts per descent
  instead of up to four every ~1.5 s. **Timing fix (2026-12-22):**
  frame-count cooldowns assumed ~60 fps — at 5 fps the first step
  took ~9 s. Steps are now wall-clock gated (≥2.5 s and ≥12 samples
  between evaluations, per-frame contribution capped at 100 ms).
  The viewport-scissor variant remains open (needs `$1`/`j1` ratio
  handling surgery).
- **G8 — `I1` field evaluation pruning (startup).** `fi()` evaluates all
  ~19 ellipsoid terms for all 146,880 grid points. Cheap bounding
  rejection per term could skip most `sqrt`/noise work — but the `Ui`
  smoothing uses out-of-range values, so exact-float equivalence needs
  care/proof. *Flagged lossless-only-if-proven; otherwise promotion to
  near-lossless with screenshot diff.*

### Near-lossless (screenshot-diff approval required)

- **G9 — Reflection resolution & cadence (smoothness).** Desktop high
  renders reflections at 0.88× the *supersampled* scene res (≈1.25×
  canvas linear, ≈1.56× canvas pixels at DPR 1) every 109 ms. The
  reflection is only ever seen through animated water normals, mist and
  DOF. Matching standard tier's 0.65 factor (or halving on desktop too)
  would cut the periodic 1.8×-frame spikes (G9 is the single biggest
  *smoothness* item for weak GPUs). Approval needed: water highlight
  sharpness in close-ups is the thing to diff. **Cadence since
  lengthened:** 109 ms → 150 ms desktop / 220 ms handheld (Round
  5/6); reflection content is seen through animated normals, mist
  and DOF, and stills at both cadences are indistinguishable.
- **G10 — MSAA 4 + supersampling double-AA (high tier).** Scene target
  `f` uses 4 samples *and* 1.42× linear supersampling at DPR 1.
  Dropping to 2 samples (or 0) saves resolve bandwidth and roughly
  halves the scene target's multisample buffers (~134 MB at 1080p/DPR 1,
  ~265 MB at DPR 2); at 1.42× supersample the edge difference should be
  minimal. Diff rooflines/leaf edges at 100%.
  **Implemented 2026-12-22 (Round 5/6):** MSAA 4→2 done in Batch B;
  supersample 1.42× → 1.25× linear (DPR-1 desktops only; retina
  unaffected), screenshot-gated clean at noon/dusk.
- **G11 — Shadow cadence during growth/season animation.** While the
  growth animation runs (~12.7 s after clicking the tree, or a season
  change), a whole-scene 4096² depth pass fires every 84 ms. Throttling
  to ~200 ms changes shadow motion during an already-soft transition;
  growth itself is a `smoothstep`, so 200 ms steps are unlikely to be
  perceptible. (Static-scene deadbands already prevent steady-state
  shadow renders.)
- **G12 — Extend distance grass collapse to the high tier.** Vertex
  collapse (`grassCull`, 24–40 u band) is standard-tier only; desktop
  high submits all ~1.0M grass tris of island 2 even from island 1's
  camera (where they're off-screen but sphere-culled anyway) — the real
  win is the zoomed-out both-islands framing. Parameterise the band per
  tier (e.g. 60–110 u on high) rather than a hard threshold. Blades at
  100 u+ subtend a few px under the 18° lens; still, diff the wide shot.
- **G13 — Desktop adaptive resolution.** `adp` runs only on coarse
  pointers. Integrated-GPU laptops/no-touch devices are exactly the
  class that needs it and currently get fixed high tier. Resolution
  shifts are visible when they happen — needs owner approval; hysteresis
  already exists in the touch controller.
  **Implemented 2026-12-22 (Round 5, owner-approved mobile pass):**
  the `U` (coarse-pointer) gate in `Wt` was removed — `adp` now runs
  on all pointers with the same thresholds/cooldowns; 60/120 Hz
  desktops at target are untouched, only sustained >18.2 ms averages
  step DPR down (floor 0.6). See G30 note for the handheld fps cap
  shipped alongside.

### Structural (bigger wins, more surgery)

- **G14 — Vertex welding for island-2 meshes (memory + vertex cost).**
  Island-2 geometries are not interaction-registered (no `flex`), so
  they are safe to weld: merge exact-duplicate vertices (all attributes
  equal) before/after chunking. Builders emit many duplicates (box
  corners ×6 faces, ball poles/seams, grass blade bases). *First step is
  a measurement*: count unique tuples per mesh in Node to size the win
  (guess 10–30% of island-2 verts). Island-1 meshes must **not** be
  welded this way — `Im` stems reference contiguous vertex ranges.
- **G15 — Chunk island-1 meshes like island 2 (submission cost).**
  `U0` (1.0M tris) is submitted whole whenever its sphere intersects —
  e.g. zoomed on the hall with the canopy half off-screen. Cell-chunking
  `U0/I0/P0` would cull the off-screen parts, at the cost of boundary
  vertex duplication and reworking `Im` registration/pick identity
  (`M.mesh === U0` checks). Gains are framing-dependent; default view
  frames the whole tree, so ≈0 there.
- **G16 — One tree, not two (memory).** Island 2's tree is a verbatim
  geometry clone of island 1's (1.0M tris, ~66 MB) with baked mirror
  transform. Sharing one geometry needs a shader-side mirror flag
  (DoubleSide material already tolerates the winding flip; normals need
  the x-flip the clone currently bakes). Saves ~66 MB GPU and the clone
  startup cost (G2). *Risk: touches the shared garden vertex shader.*
- **G17 — React bootstrap removal (startup, deployment-dependent).**
  Built `dist/index.html` is 1,048 KB vs the 855 KB root file: the
  ~193 KB difference is ReactDOM + runtime for an `App` that returns
  `null`. If the root `index.html` is the deployed artifact, the React
  module is pure parse/exec overhead. Small next to builder seconds;
  only worth it if hosting stays single-file-static.
- **G18 — Attribute diet (memory/bandwidth, P2).** 60B/vert × 5.72M
  verts is read by the vertex shader every pass. Candidates: pack
  `traits` (kind/delay/wind — small ranges) into a half/byte attribute;
  drop `pigment` precision to half float. Position cannot be halved
  losslessly (world coords to ~±45 u ⇒ ~3 cm steps). Each change risks
  shader-visible precision differences — screenshot gate mandatory.

### Checked and already fine (don't regress)

- Draw calls ≤119/pass; fish instanced (1 draw); rain instanced; fireflies
  are a single Points draw; birds are 6 small meshes.
- Spatial-hash picking (no brute-force raycast over 1.66M tris).
- Shadow/reflection/roofline passes are amortised, not per-frame.
- Partial (`addUpdateRange`) flex-attribute uploads for touched plants.
- Pause mode stops the rAF loop entirely; audio mixing is throttled.
- Bank RT *does* need its mipmaps (`textureLod(…, bankLod)` with
  `bankLod > 0` in `j1`) — not a gap.
- Touch adaptive resolution + half-rate pools/reflections on handheld.

---

## 6. Bottom-line ranking

| Rank | Item | Type | Expected effect | Effort/risk |
|---|---|---|---|---|
| 1 | G9 reflection res/cadence | near-lossless | Removes periodic 1.8× frame spikes — the main smoothness threat on weak GPUs | Small change, needs diff approval |
| 2 | G1 + G2 chunk/clone + accessor loops | lossless | Startup main-thread time ↓ (chunking portion) | Small, byte-verifiable |
| 3 | G14 island-2 vertex welding | lossless (exact dupes) | Geometry memory + vertex cost ↓ 10–30% of island 2 (measure first) | Medium |
| 4 | G6 CSR pick hash | lossless | Startup + retained memory ↓ | Medium, testable |
| 5 | G4 lamp early-out, G3 slice copies | lossless | Daytime fragment + per-frame JS ↓ | Trivial |
| 6 | G10 MSAA 4→2/0 | near-lossless | Bandwidth + memory ↓↓ on desktop high | Trivial, diff roofline edges |
| 7 | G11 growth shadow throttle | near-lossless | Removes hitch during growth animation | Trivial |
| 8 | G16 shared tree geometry | structural | −66 MB GPU, startup clone gone | Medium (shader) |
| 9 | G12 high-tier grass band, G13 desktop adaptive | near-lossless | Weak-device wide-shot fps ↑ | Needs wide-shot diffs |
| 10 | G15 chunk island 1, G17 React, G18 attributes | structural | Situational / small / risky | Defer |

## 7. How to measure for real (needs a browser — not available here)

1. Add a dev-only `?perf=1` hook exposing `window.__isle = { renderer, scene }`
   plus `performance.mark` timings around each synchronous builder
   (`Sa(N1)`, `Sa(wm)`, `Sa(Am)`, `Sa(Cm)`, `createSecondIsland`,
   bridge, `Im` registration). Zero visual impact; turns §1.1/§3
   estimates into numbers per device.
2. Chrome DevTools → Rendering → FPS meter + a Performance profile over:
   initial load, default view idle 10 s, pavilion view (`?view=pavilion`),
   full zoom-out, tree-click growth animation, season change.
3. `renderer.info.render` (triangles/calls per frame) at each framing to
   replace §1.2's submitted-tri estimates.
4. For any near-lossless item above: screenshot the four framings at
   100% before/after and diff (48-bit or amplified diff), especially
   water close-up (G9), rooflines (G10), wide shot (G12/G13).

---

## 8. Implementation status — deep optimization pass (2026-12-22)

Implemented on branch `arena/d0376fb1-my-portfolio` in two commits:
Batch A `a782547` (lossless, geometry checksums verified identical
for all 117 meshes) and Batch B (near-lossless settings below).

**Done, lossless (Batch A):**
- G1 `addChunked`: fresh geometry per chunk (no per-bucket whole-mesh
  `clone()`), direct stride-aware array copies, `index.array` reads.
- G2 `mapXYZ` direct typed-array transforms in `enlargeIsland` /
  `copyGardenMesh` (same float arithmetic, interleaved-aware).
- G5 scratch vectors in `wn.tube/leaf/ball/face` and `Rm` (no
  per-vertex `clone()` chains; alias expressions verbatim).
- G3 `syncFish` direct float copies (no per-frame `slice` allocs).
- G4 `if(lamp>0.)` guard on the 30-lamp loop (daytime-exact).

**Done, near-lossless (Batch B) — visual diffs to spot-check:**
- G9 reflection mirror factors: high `.88 → .65`, ultra `1 → .8`
  (standard was already `.65`). Cuts the periodic ~1.8× reflection
  frames; water reflections are seen through ripple/mist/DOF.
- G10 scene render target MSAA 4 → 2 samples (supersampling retained).
- G11 growth/season shadow re-render throttle 84 ms → 200 ms.
- G12 grass distance collapse extended to high/ultra with a wider
  70–120 u band (standard keeps 24–40 u; value 2 = high band).
- Pool (fish) render target half-res on desktop too (print quality
  keeps full res).

**Measured and rejected:**
- G14 vertex welding: island-2 meshes contain only **0.18%**
  exact-duplicate vertices (hash-counted over 3,787,777 verts) —
  builders already share via indices; nothing to gain.

**Deferred, with reasons:**
- G6 CSR pick hash: registration sits in the ~5% startup tail;
  rewrite must preserve dynamic plant register/unregister — risk
  outweighs current evidence of pain.
- G7 adaptive-resize RT reallocation: real but small on touch
  (steps are cooldown-gated); proper fix needs viewport-scaled
  blitting inside the minified renderer.
- G8 `I1` field pruning: smoothing terms make exact-float
  equivalence unproven; revisit only with a max-abs-diff gate.
- G13 desktop adaptive resolution: visible resolution shifts and
  vsync-quantised frame times make the touch thresholds unsuitable
  as-is for desktop.
- G15 chunking island 1 / G16 shared tree geometry: both collide
  with interaction `flex` vertex ranges (G15) or the shadow-pass
  override material ignoring per-mesh uniforms (G16). Structural
  work, needs its own careful pass.
- G17 React bootstrap (~193 KB built delta): deployment decision.
- G18 attribute packing: precision risk for marginal bandwidth.

**Validation for this pass:** per-mesh raw+soup FNV checksums
identical before/after Batch A (all 117 meshes); `node --check`
clean; `build-isle.py` + `vite build` clean; Node shim desktop and
touch paths complete (startup includes both islands synchronously,
frames run clean); served page contains all new settings. Still no
browser/GPU in the sandbox — Batch B visuals (water reflections,
MSAA edges, wide-shot grass) need the §7 screenshot protocol on a
real device.

---

## 9. Round 2 — scene architecture verdict + new gaps (G19–G25)

### 9.1 Are the islands separate scenes/components, or one scene?

**One single scene.** There is no per-island `Scene`, `Group`, layer,
or component boundary. Evidence from the current code:

- `hm()` creates exactly one main `Scene` (`r`, aliased `j2`), one
  `PerspectiveCamera` (18° FOV), and one renderer. Everything island
  related is a flat child of that scene: island 1 as four whole meshes
  (`P0` terrain, `D0` monument, `U0` tree, `I0` planting via
  `j2.add(P0,D0,U0,I0)`), island 2 as ~79 chunk meshes added flat by
  `addChunked`'s `scene.add(chunk)` plus the bridge mesh
  (`j2.add(createIslandBridge(...))`). No grouping node per island.
- Vertices are **world-space baked** (island 2 is authored at its
  world offset x≈+20.8 inside the geometry, then enlarged about its
  centre); object transforms carry no island placement.
- One shared garden `ShaderMaterial` (`$2`) and one shared uniforms
  object (sun, lamps, season, wind) serve both islands and the bridge.
  The water plane is a single 2200×2200 quad spanning both islands.
  Fog/mist are resolved once in the fullscreen composite.
- Layers are used for *utility* filtering only, identically for both
  islands: island geometry is all layer 0; rain/splash/fireflies are
  layer 1; birds and interaction-spawned plants are layer 2. Cameras:
  main sees 0+1+2, reflection 0+2, shadow 0.
- The only other `Scene` objects are utility pass scenes, not islands:
  the fish pool scene (`nm`) and the foreground-bank scene (`q1`),
  each rendered to a render target per frame.
- Interaction is asymmetric by registration, not by scene structure:
  the pick hash registers only island 1's four meshes (plus spawned
  plants); island-2 clicks fall through to the water plane
  (ripples/fish-attract still work there).

Consequences (why this matters for optimization):

1. **Culling granularity asymmetry is the structural debt.** Island 2
   culls per XZ-cell chunk; island 1's tree (1.0M tris) and planting
   (357k) submit whole whenever their bounding sphere intersects the
   frustum — e.g. zoomed on the hall, the full tree is submitted even
   if half is off-screen. Splitting islands into layers/groups would
   *not* help: both islands are legitimately visible in the same main
   pass, and frustum culling already skips the far island per-mesh.
   The lever remains chunking island 1 (G15), blocked by `flex`
   vertex-range coupling in the pick system.
2. **Every pass traverses both islands.** Shadow (rare) and reflection
   (every 109 ms) submit per-mesh by frustum intersection — island 2
   chunks cull well, island 1 whole meshes do not.
3. **One shadow frustum serves both islands** (38 u ortho box, §G23).
4. Positives of the single-scene design: one material/program for all
   terrain+vegetation architecture, 119 meshes total, minimal state
   changes, and coherent water/reflection/fog with zero cross-scene
   plumbing. A per-island scene split would buy nothing measurable.

### 9.2 New gaps found in round 2

- **G19 — Resize-drag render-target reallocation storm.** `window`
  resize calls `ii.resize` (`$()`) directly with no coalescing.
  three's `setSize` is dimension-guarded (unchanged sizes are free),
  but during a window drag every event has new dimensions, disposing
  and reallocating the shadow (4096²), MSAA scene, pool, bank,
  reflection and DOF targets continuously — the MSAA scene buffers
  (~134–265 MB) are the expensive part. Fix: coalesce/debounce
  `$()` to ~100 ms after the last resize (canvas is CSS-stretched
  meanwhile, so the drag shows a temporary stretch, then settles at
  full quality). Same treatment would also tame adaptive-step
  reallocations on touch (G7).
- **G20 — Shader program compile hitches (incl. first rain).** The
  app never calls `renderer.compile()`. The ~10 programs (garden,
  sun-pass, water, fish, bank, DOF, composite, birds) compile during
  the first `Wt` frame — absorbed by the load screen — but the rain
  programs (splash `rm/sm`, streaks `am/om`, roof-splash points `lm`)
  only compile when rain first becomes visible, mid-session. Fix:
  warm up with `renderer.compile(scene, cam)` for the main, pool and
  bank scenes at startup (before rain meshes are first hidden —
  `compile()` uses `traverseVisible`, and at build time they are
  still visible). Moves ~100–400 ms of compile into the blue-screen
  startup the user already waits through. Lossless.
- **G21 — Brush picking runs synchronously per pointermove.** The
  hover-brush handler (`Im.brush`) executes up to 4 spatial-hash
  picks per event, on every `pointermove` over island 1 (high-poll
  mice in dense canopy cells are the worst case) before the event
  returns. Fix: store the latest position and process once per
  animation frame inside `Im.update` (already called every frame);
  interaction latency grows by at most one frame. Behavioural
  equivalence is subtle (speed `z` derives from event timestamps —
  recompute from frame delta), so screenshot/feel-check advised.
- **G22 — `el.leaf` (DetailedBuilder) clone churn remains.** Batch A
  scratch-optimized `wn.leaf`, but `el` overrides `leaf()` with its
  own clone-heavy version (`e.clone().cross(i)`, `i.clone()`,
  `e.clone()` per leaf). Island 1's tree is built with `el`, as is
  island 2's garden (kind-6 fans/flowers). Same scratch treatment,
  geometry-checksum verifiable. Startup-only gain.
- **G23 — Shadow frustum economics (observation, screenshot-gated).**
  The single 38×38 u ortho shadow box (sun at 21 u, aimed at origin)
  spans both islands plus the lake gap between them (~15–20% of
  texels fall on water/bridge), and at some sun angles island 2's
  east tree/house edge falls outside the box (those fragments render
  unshadowed and chunks cull out of the shadow pass). Recentering or
  resizing the box trades coverage against texel density — any
  change is a visual change; only pursue with before/after shadow
  screenshots at several sun angles.
- **G24 — Mixed-kind vertex divergence (structural, deferred).**
  Merged builder meshes mix kinds in one draw (e.g. island-2 house:
  kind-0 timber/stone, kind-3 trunk, kind-4 sakura leaves). The
  vertex shader's per-kind branches (wind, grass collapse) then
  execute both paths for mixed warps. Splitting meshes by kind
  would remove divergence but multiplies draw calls and reworks
  chunking/builders; expected gain is GPU-architecture-dependent
  and unmeasured. Deferred.
- **G25 — Chunk-boundary vertex duplication (measure-first, minor).**
  Tri-centroid chunking duplicates shared vertices into every chunk
  a triangle touches. Island-2 chunk verts (3.79M) exceed the
  builders' emitted verts by an unmeasured factor (welding across
  chunks is impossible by construction). Only worth quantifying if
  G15 (chunking island 1) is ever attempted.
  **Measured + fixed 2026-12-22 (Round 5):** in-page FNV position
  census over island-2 chunk geometries: 2.87M stored verts vs
  2.53M within-mesh uniques (11.9% position duplicates incl.
  boundary copies; full-tuple weldable ≈0.18% per G14 — welding
  remains a dead end, but the copies were the waste). `addChunked`
  now shares source attribute buffers across chunks with
  partitioned indices (boundary verts stored once, startup copies
  gone); screenshot gate clean, probe totals unchanged.
  **Island-1 render chunking landed 2026-12-22 (PC smoothness
  pass):** P0/D0/U0/I0 render as shared-attribute index-partitioned
  chunks (registration keeps whole-mesh data refs, so pick slots
  and `flex` semantics are untouched), with kind-5 grass split into
  distance-culled chunks. Measured on Intel iGPU: 9.4 → 47.2 fps
  avg in the default view across the whole PC pass.

### 9.3 Checked in round 2 and already fine

- `powerPreference:"high-performance"` **is** already requested: an
  early probe creates the WebGL2 context with it (non-embed mode)
  before `hm()` reuses it. Hybrid-GPU laptops get the dGPU.
- Render-target `setSize` is dimension-guarded in three r180 —
  unchanged sizes cost nothing (the G19 issue is *changing* sizes
  in a storm, not redundant calls).
- Fragment noise (`field`/`grain`/`speckle`) is load-bearing for
  nearly every material-kind branch in `B1` — no lazy-evaluation win
  available there.
- Layer filtering per pass is already correct: shadow sees layer 0
  only (no rain/plants cast), reflection sees 0+2 (rain/fireflies
  excluded), main sees all.
- `el` (DetailedBuilder) adds no wasted `flex` attribute — `flex`
  exists only on interaction-registered island-1 meshes and spawned
  plants.
- Per-frame CPU smalls are clean: sun/clock maths (`O2/Y2`) is
  trig-only with one object spread per frame; the UI clock writes
  `textContent` only when the minute changes; fish/bird updates are
  scratch-vector based; audio mixing is throttled.
- The reflection cadence (109 ms) could stay as-is now that Batch B
  cut its resolution; further cadence changes trade visible water
  judder for the spikes already removed.

**Round-2 implementation (2026-12-22, G19–G22):** implemented and
validated (geometry checksums identical to baseline for all 117
meshes; Node shim desktop + touch paths clean; served page
verified). G20: `renderer.compile()` warmup for main/pool/bank/
post scenes at the end of `hm()` (rain materials still visible at
that point, so first-rain compiles; cost moved into startup).
G19: external `resize()` debounced 90 ms (internal `\$()` calls
from quality/adaptive paths unchanged; canvas CSS-stretches
briefly during a drag, then settles at full size). G21: brush
records latest pointer position and processes one segment per
frame inside `Im.update` (latency ≤1 frame; speed still derived
from event timestamps). G22: `el.leaf` uses per-builder scratch
vectors (`this._lsc`) instead of per-leaf clones. G23–G25 remain
observations/deferred per above.

---

## 10. Round 3 — shader op accounting, budgets, gaps G26–G33

### 10.1 Shader cost accounting (read from source, 2026-12-22)

Common chunk `cc`: `field()` = 1 detail-texture fetch;
`multi()` = 5 `field` fetches (weighted octaves 1×–17×);
`shadowAt()` = 9 fetches (3×3 PCF) with an early-out returning 1.0
outside the shadow frustum.

**Vertex `uc` (per vertex, main/reflection passes):** sway (2 sin),
wind (2 sin), showers (1 sin), gust `exp` are computed for *every*
vertex under `#ifndef SUN_PASS` — including kind 0 (house stone/
timber/slate), kind 1 (lakebed), kind 2 (rocks) and kind 3 (trunks),
which then discard all of them. Only kinds 4/5/6 and kind-0
chime/cloth (`traits.z` 5/6) consume sway/wind/breeze. Roughly half
of submitted vertices pay ~5 sin + 1 exp for nothing (see G26).

**Fragment `B1` (per fragment, by kind):**

| Fragments | Fetches before kind branches | Extra in branch |
|---|---|---|
| all kinds | shape 1 + speckle 1 + grain 5 | — |
| k=2 rocks | (uses all) | h, strata, ridge, detailRock×2 multis ≈ 25 fetches + 12-iter moss loop (mostly `continue`) |
| k=0 finish 2 (tile) | shape/speckle used in normal perturb | kiln multi 5 + glaze 1 |
| k=0 finish 3 (stone) | all used | lime 3 multis (15) + grains 1 + occlusion math (~10 smoothstep/length) |
| k=0 finish 4/5 (slate/metal) | shape **unused**, speckle **unused** | grain only |
| k=0 finish 6 (atlas) | shape/speckle **unused** | grain only |
| k=0 timber (else) | speckle **unused** | timber multi 5 + varnish 1 |
| k=3 trunk | shape **unused** | furrow multi 5 |
| k=4 canopy | speckle unused unless snow | snow: 4 textureLod replacing field/multi |
| k=5 grass / k=6 flowers / k=8 fans | shape+speckle unused unless snow | — |
| all kinds | `shadowAt` 9 fetches (early-out outside shadow box) | `spec` pow wasted for k=0; `back` pow wasted for non-veg |

**Water `im` (per water fragment, ~40% of main-pass pixels in
typical framings):** waves 6 fetches, `cumulus()` 6 fetches ×2
calls (cloud + cirrus) = 12, `shadowAt` 9 (early-out off-island),
reflection + pool samples, 3 pow lobes, `mirrorLight` ×2 (early-out
when `amount<.0002`). ≈29 fetches/water fragment at supersampled
resolution — water is plausibly the single most expensive fragment
surface in lake views. The 8-slot ripple loop is uniform-gated
(skipped when no ripple is fresh).

**Composite `$1` (per canvas pixel):** `resolveScene` 4 taps when
supersampled (`sourceRatio>1`), scatter + depth + nearBank reads,
and when mist coverage > 0 (fog, dawn, dusk — i.e. most non-midday
hours): `mistSteps` (5 desktop / 3 standard) × 3 `hazeNoise`
fetches + exp/smoothsteps. Clear-midday early-out exists.

**Bank RT mipmaps:** three r180 calls `updateRenderTargetMipmap`
after *every* render into a target, so the bank chain
(`generateMipmaps=true`, sampled via `textureLod(…, bankLod)`) is
regenerated each frame: ≈1.33× bank texels of extra traffic
(≈7.7 MB/frame at 1080p high). Real but small (G29).

### 10.2 Memory and bandwidth budgets (computed from `O1` tiers)

Corrects §1.3/§9: the shadow RT also allocates a *color* attachment
that the depth-only override material never writes — three always
allocates it. **Correction (2026-12-22 audit):** the app already sets
that colour texture to RED8 (`o.texture.format = 1028` in `hm()`), so
at 4096² it costs 16.7 MB, not the 67 MB RGBA figure previously
assumed here (depth DEPTH_COMPONENT24 is the other 67 MB). Post-Batch-B
factors (MSAA 2, mirror .65) used.

| Budget | Phone standard (390×844, DPR3→2) | Laptop high (1920×1080, DPR1) | Retina high (DPR2, pixel-capped) |
|---|---:|---:|---:|
| Canvas framebuffer | 10.5 MB | 16.6 MB | 66 MB |
| Scene RT `f` (MSAA2 + resolved + depthTex) | 31.6 MB | 100 MB | 199 MB |
| Shadow RT `o` (RED8 color+depth, 2048²/4096²) | 20.9 MB | 84 MB | 84 MB |
| Reflection `u` | 1.1 MB | 14.1 MB | 28 MB |
| Pool `m` (half) | 2.6 MB | 8.4 MB | 16.6 MB |
| Bank `h` (+mips) | 2.5 MB | 7.7 MB | 30.8 MB |
| DOF `z` ×2 | 2.1 MB | 4.1 MB | 8.2 MB |
| **RT total** | **~71 MB** | **~235 MB** | **~433 MB** |
| Geometry attributes | ~352 MB (grass ×0.6) | ~400 MB | ~400 MB |
| **GPU total** | **~0.42 GB** | **~0.64 GB** | **~0.83 GB** |

Bandwidth (laptop high, island-1 view, ~2.2M verts submitted):
vertex-attribute reads ≈132 MB/frame main pass (working set
≫ vertex cache, so mostly DRAM) + reflection amortised ≈1.1 GB/s
at 60 fps; RT writes/reads (MSAA scene + resolve + post reads)
≈170 MB/frame. Total ≈18 GB/s at 60 fps — trivial for discrete
GPUs, ~30% of a typical integrated/mobile shared-memory budget.

### 10.3 New gaps G26–G33

- **G26 — Gate `uc` wind computation by kind (lossless).** Compute
  sway/wind/breeze/showers only for kinds 4/5/6 and kind-0
  chime/cloth (`traits.z` 5/6); other kinds discard them today.
  Saves ~5 sin + 1 exp ≈ 6 SFU ops on roughly half of submitted
  vertices. Identical outputs (values are unused where gated).
- **G27 — Gate `B1` `shape`/`speckle` fetches by kind/finish
  (lossless).** `shape` unused for k=1/3/5/6/8 (non-snow) and
  k=0 finishes 4/5/6; `speckle` unused for k=4/5/6/8 (non-snow)
  and k=0 finishes 4/5/6/timber-else. Gate the two `field()`
  fetches behind those conditions (snow-inclusive), moving the
  pure `finish=floor(vData.z+.5)` computation up. Saves 1–2
  detail fetches/fragment over grass, canopy, slate, timber and
  trunk pixels. Needs the usual shader-diff care (no GPU here to
  eyeball), but expressions are unchanged where used.
- **G28 — Gate `B1` `spec`/`back` pows (lossless).** `spec` (pow)
  is computed for all fragments but k=0 uses its own polish pow;
  `back` (pow3) is only consumed by the veg branch. Ternary-gate
  both. Saves 1–2 pow/fragment for house/terrain/monument pixels.
- **G29 — Bank mipmaps regenerated per frame (minor,
  near-lossless).** ≈1.33× bank texels/frame of generateMipmap
  traffic. Options: drop to linear minification (sampling uses a
  resize-static `bankLod`, usually <1, for blurred foreground
  branches — screenshot-gate), or leave as-is. Quantified small.
  **Implemented 2026-12-22 (Round 5):** mipmaps disabled
  (`generateMipmaps=false` + Linear minification) on the bank,
  shadow-colour, pool and DOF (scatter/nearBank) targets. Bank blur
  is tap-driven in `j1` (`textureLod(..., bankLod≈1)` now resolves to
  base level; tap spread unchanged), the shadow colour texture is
  never sampled, scatter/nearBank are magnification-only in `$1`,
  and the pool is a single warped plain lookup. Scene (`f`) and
  reflection (`u`) targets keep mipmaps — post-pass minification
  filtering and roughness `textureLod` respectively. Screenshot gate
  (noon/dusk): foreground corners remain soft, no incomplete-texture
  artifacts; probe programs 25→22.
- **G30 — Uncapped rAF on 120 Hz panels (power).** Touch adaptive
  resolution lowers DPR but the loop still renders at panel rate
  when the GPU allows (fps cap exists only in preview mode).
  A 60 fps cap on handhelds would save battery/thermals at the
  cost of 120 Hz smoothness — owner decision, not a silent change.
  **Implemented 2026-12-22 (Round 5, owner-approved):** handhelds now
  default to the existing `Zr` leaky-bucket cap at 60 fps (explicit
  `__isleOptions.fps` / `isleConfigure({fps})` still overrides);
  desktop remains uncapped. First-visit handhelds also default to
  `standard` quality and a 2.4Mpx budget (`optimize.md` §12.4).
- **G31 — Shadow RT color attachment (memory observation).**
  Allocated and cleared but never written (depth-only override).
  **Corrected 2026-12-22:** the colour texture is RED8 (the app sets
  `format=1028` in `hm()`), so the waste at 4096² is 16.7 MB, not
  67 MB (§10.2 table corrected). An in-page probe verified a 1×1
  colour-texture replacement yields a complete FBO and bit-identical
  pixels on ANGLE/SwiftShader, but mismatched-attachment completeness
  is driver-dependent (native GL/WebKit may report incomplete and
  silently drop shadows) — 16.7 MB does not justify the risk.
  Closed as measured-and-rejected; revisit only if high-tier memory
  pressure demands riskier surgery (true depth-only FBO plumbing).
- **G32 — Water fragment cost is structural (observation).**
  ~29 fetches/water-fragment at supersampled res (§10.1). The
  lossless levers (early-outs) already exist; further cuts
  (cumulus octaves, mirrorLight lobes) are visual-change
  territory requiring screenshot gates. **Round-5 audit
  (2026-12-22):** sky-dome-into-reflection shortcut checked and
  rejected — no dome renders into the reflection RT (mirror far
  1200; sky is synthesized procedurally in `im` before the reflection
  sample, and open-water refl.a≈0 makes it load-bearing);
  `cumulus()` has no exact-zero gate. No further lossless lever;
  remains visual-gated.
- **G33 — Grass hash SFU on all tiers (micro).** Batch B extended
  distance-collapse to high/ultra, so `distance()` (sqrt) +
  `fract(sin(dot))` now run per grass vertex everywhere
  (~1.7M island-2 grass verts when submitted). Cheaper hashes
  change *which* blades collapse — statistically identical
  thinning, different pattern: screenshot-gate if pursued.

### 10.4 Checked in round 3 and already fine

- Fish steering: scratch vectors, no per-frame allocations
  (22×21 separation loop is trivial CPU).
- `second-island.js` clone sites exhausted (only the necessary
  tree-copy clone remains).
- Water ripple loop uniform-gated; `$1` mist early-out at clear
  midday; `shadowAt` outside-frustum early-out; B1 underwater
  `discard` precedes all noise work.
- `Y2/O2` sun/climate per frame: trig + one object spread — fine.
- Chunk-boundary duplication (G25) and mixed-kind divergence
  (G24) remain measure-first/deferred as recorded in §9.

**Round-3 implementation (2026-12-22, G26–G28):** implemented and
validated (all 117 mesh geometry checksums identical to baseline —
raw/soup aggregates unchanged on desktop and touch; Node shim
clean; `node --check` on app + bundle; Vite build clean; served
page markers verified). Shader-only change; expressions are
verbatim where values are used, gates skip only computations the
consuming branches discard. G26 (`uc`): sway/wind/breeze are
initialised to 0 and computed only for kinds 4/5/6 and kind-0
chime/cloth (`traits.z` 5/6) — the only consumers. G27 (`B1`):
`finish` moved above the noise fetches (pure expression, single
declaration); `shape` fetched only when snow > 0 (drift, all
kinds), k=4, k=2, or k=0 with finish ∉ {4,5,6} (covers the
finish-2 normal perturb and the timber else-branch; k=1/5/8 only
ever saw the overwritten `autumn` value); `speckle` fetched only
for k=1/2/3, k=0 finishes 2/3, or snow > 0 with k≠4 (k=4 snow
overwrites it via `textureLod`); `grain`'s 5-fetch `multi` is also
skipped in exactly that k=4-snow case where it is overwritten
before any use. G28 (`B1`): `back` pow computed only for veg
kinds; `spec` pow computed only when veg or k≠0 (k=0 uses its own
polish pow; `H` stays unconditional for that pow). Coverage was
audited exhaustively over kind × finish × snow against every
grep-verified use site. Caveat, unchanged from §7: no GPU/browser
in the sandbox, so on-driver shader compile and a visual
screenshot check remain owner-side; the varying-branched texture
fetches follow the pattern already used throughout `B1`
(`multi` inside the k=2/k=0 branches). G29–G33 remain
observations/deferred per above.

---

## 11. Round 4 — water/composite gates (G34–G38)

Read `im` (water, 164 lines), `$1` (composite, 141 lines) and the
remaining app shaders (`rm`/`sm` rain+splash, `am`/`om` snowfall,
`H1`/`W1` bird, `J1`/`Q1` fish) line by line, hunting the same
class as G26–G28: computations whose result is multiplied by an
exact zero, or consumed only under a condition that never holds
for those fragments. All gates below use exact-zero tests
(`!=0.` / `==0.`), so they are identities for any input sign —
values are bit-identical wherever the gated quantity is used.

### 11.1 Gates implemented (G34–G38)

- **G34 — `B1` film pows gated by `waterFilm`.** `reflect` + two
  `pow` (3 and 5) ran for every fragment, but the result is only
  consumed as `waterFilm*film*…`. In dry weather
  (`rain==0 && weatherFilm.z==0`, the common case) `waterFilm` is
  exactly 0 and both pows were discarded. `rim`/`film` now
  compute only under `waterFilm!=0.`.
- **G35 — `B1` `shadowAt` gated by `lumens.w`.** The 9-tap PCF ran
  unconditionally, but `sunlit` is scaled by `lumens.w`
  (`power*fade`, line 209 in the pre-Round-4 numbering) before
  every use, and there is no use in between. When
  `lumens.w==0` (moonless-night presets; the JS shadow-growth
  path already special-cases `lumens.w≤1e-4`), the scaled result
  is 0 regardless of the PCF value.
- **G36 — `im` exact-zero multipliers.** (a) Both `mirrorLight`
  calls are skipped when `material==0` (cloudCover ≥ .99) or
  `lumens.z==0`: `amount` carries both factors, so the function
  provably returned `vec3(0)`. (b) The star field fetch is also
  gated by `material!=0.&&coast<1.` (its term carries both
  factors). (c) Solar/lunar lobe pows (18/23) compute only under
  `lumens.z!=0.` — both consumers multiply by `lumens.z`.
  (d) Caustic pows (12/9) compute only when
  `carp.a!=0.&&lumens.w!=0.&&cloudCover!=1.` — `caustic` only
  modulates `carp.rgb`, whose sole consumer is a mix weighted by
  `carp.a`, and the other two factors are explicit multipliers.
- **G37 — `im` `shadowAt` gated by consumer intersection.** The
  9-tap PCF result feeds exactly three consumers: the sky shade
  (× `coast*(1-cloudCover)*lumens.w`), the carp visibility
  (× `carp.a` in the mix), and the spec term (× `spec`). It is now
  fetched only when *not* all three are nullified
  (`coast==0||cloudCover==1||lumens.w==0` **and** `spec==0` **and**
  `carp.a==0` ⇒ skip, default 1). To test `spec`/`carp.a` the
  pool sample and spec smoothstep moved above the shadow test —
  a pure statement reorder inside uniform control flow (implicit
  texture derivatives unchanged). Open-lake water with no fish in
  the pixel and a zero spec term is the common skip case.
- **G38 — `$1` composite.** (a) `lakeMist` integration loop
  (3 fetches/step) runs only when `span>0` — density enters only
  as `density*span`, while the distant term is independent.
  (b) Dusk/moon glow pows (6/7) and the `normalize(ray)` compute
  only under `lumens.z!=0.` (and per-glow `lumens.x/y!=0.`) —
  the sum is multiplied by `lumens.z`. (c) The sun-shaft
  `exp`/pows compute only under `lumens.w!=0.` — its sole
  consumer carries that factor.

### 11.2 Checked in round 4 and already fine / left alone

- Rain/snow particle vertex shaders (`rm`, `am`) already early-out
  collapsed vertices when `strength<.001`; splash/snow fragments
  are tiny.
- `cumulus()` (12 fetches across two calls) has no exact-zero
  lever: `cirrus` offsets the `cloud` UVs and both feed
  `puff`/`silky`, whose sky-mix weight is bounded away from 0.
  Cutting octaves would be a visual change (G32 territory).
- `scatter` fetch in `$1` is multiplied by `.2304+.1696*night`
  (never 0); `nearBank` bokeh feeds `c*(1-a)+rgb` unconditionally;
  mist/AO/blur loops are already coverage/focus gated.
- Fish fragment `Q1` computes a 4-trig `marking` even for
  `fin.x==1` fragments that overwrite it — but the pool renders
  at half resolution over a small screen area, so the saving is
  negligible; left alone to keep the diff focused.
- `B1` lamp loop (30 × dot, `exp` only within 6u) and rock moss
  loop (12 × uniform branch) have no shader-local exact-zero
  lever without new JS uniforms or spatial partitioning; the
  moss bodies are already uniform-branched per iteration.

### 11.3 Implementation status (2026-12-22, G34–G38)

Implemented with the gates above; expressions verbatim where
values are used. Validation: exhaustive grep of every consumer
of `shadow`/`carp`/`spec`/`caustic`/`sunlit`/`film`/`shaft`/
`span`/glow terms; a 200k-case randomized numeric audit of the
`im` consumer expressions (structured exact zeros; gated vs
original outputs identical in all cases); geometry checksums
identical to baseline for all 117 meshes on desktop and touch;
`node --check` clean; Vite build clean
(1,051.24 kB / gzip 318.08 kB); served-page markers verified.
Same §7 caveat: no GPU/browser in the sandbox — on-driver shader
compile and a visual pass (night water, overcast lake, rain film
on stone, dawn mist) remain owner-side.
