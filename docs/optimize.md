# Optimization Analysis — Island of Bikram

> **Status: implemented.** This document was originally analysis-only.
> The recommendations in §7 have since been implemented on branch
> `arena/d0376fb1-my-portfolio` (see §9 for per-item status, measured
> effects, and the two items deliberately not taken as written).

Scope: the code at `main` (= `c1a90c9`) plus this session's changes
(branch `arena/4c250113-my-portfolio`). Numbers measured from the
current sources: file sizes from disk, triangle counts from the
offline geometry harness (which runs the real island-2 builder with a
stub `Vector3`/builder and reports exact vertex/triangle totals).

---

## 1. Executive summary

The scene is **fragment-bound and vertex-bound at the same time**, and
its startup cost is dominated by JavaScript geometry generation, not
network transfer:

- **> 2 million triangles** are submitted every frame (island 2 alone
  is 1.24M; island 1 is of similar order), with **frustum culling
  disabled** on the big garden meshes.
- The main fragment shader evaluates **29 unrolled lamp falloffs**
  plus multiple value-noise octaves per pixel, and the frame contains
  at least **four full scene renders** (shadow, pool, reflection,
  main) before post-processing.
- The **40 MB `models/house.glb` is never loaded by any runtime code
  path** — it is pure repository/deploy weight.
- Startup runs **hundreds of thousands of builder calls**
  (72,000 grass blades alone) on the main thread before first paint.

On a desktop GPU this is comfortable. On a mid-range phone it will
miss 60 fps in wide shots and may take several seconds to first frame.

## 2. Load and startup costs

| Asset | Size | Note |
|---|---|---|
| `dist/index.html` (built) | 1,050 KB (gzip 315 KB) | Single file: HTML + CSS + 835 KB JS + React stub. |
| `index.html` (root) | 857 KB | Same app, pre-Vite. |
| `src/isle/app.txt` | 835 KB | ~73% is vendored minified three.js. |
| `models/house.glb` | **40 MB** | **Not referenced at runtime** (no fetch/parse; shader `glbAtlas` uniform is null, `glbRect` defaults to 0). If the deploy serves the repo root, this file is transferred/indexed for nothing; even if it isn't served, it inflates clone size and confuses audits. |
| Textures | ~256 KB | One 256×256 `DataTexture` noise ("detail"). No regular image assets — a deliberate strength. |

Parse/compile costs specific to this architecture:

- The app executes from a JSON-escaped string injected as a
  `<script>` element (`bundle.js`), so the browser parses 835 KB of JS
  (including three.js) as one classic script before anything renders.
  There is no code splitting: the island-2 builder (~144 KB) and the
  bridge are in the critical path even for a first frame of island 1.
- ~20 distinct `ShaderMaterial` programs compile at startup
  (garden vertex/fragment pair is large; water fragment is very
  large). On mobile GPUs, program compilation of the water and garden
  shaders alone can cost hundreds of milliseconds, typically exposed
  as a black first frame or a hitch on first visibility.
- `vite-plugin-singlefile` inlines everything; brotli/gzip on the
  hosting side still applies (315 KB gzip is healthy), so **network
  is not the bottleneck — parse, compile and generation are**.

## 3. Geometry budget

Measured island-2 output (post this session's terrain skirt):

| Mesh (harness) | Vertices | Triangles | Contents |
|---|---|---|---|
| 0 | 326,229 | 172,064 | terrain sheet + rocks |
| 2 | 893,296 | 597,838 | garden planting (grass, flowers, ferns, mushrooms, lotus) |
| 3 | 486,183 | 443,922 | house compound (`hb`) |
| 4 | 24,220 | 22,010 | boats/docks (`b`) |
| 1 | 3 | 1 | harness dummy (tree copy stub) |
| **Island 2 total** | **≈1.73 M** | **≈1.24 M** | |

Island 1 (terrain `N1`, pavilion, `Cm` planting, `Am` trees) is built
by the same recipes at similar scale; the total scene is therefore
**> 2 M triangles**, plus the water plane and fauna.

Hotspots, in order:

1. **House compound — 444k triangles for one building.** Columns use
   18-segment tubes, shoji lattices are individual thin boxes per
   bar, roofs carry per-tile rolls. A close-up looks great; from the
   default wide camera most of these triangles are sub-pixel.
2. **Planting — 598k triangles.** 72,000 grass blades (each blade is
   a multi-segment strip), ~110 flower centres, 470 fern fans,
   mushrooms, plus the mirrored sakura canopy at the east bank
   (~172k pink vertices last measured). Density is uniform over the
   island: blades 40 m away cost the same as blades at the camera.
3. **Terrain — 172k triangles** for a 240×156 grid (37k cells × 2
   tris ≈ 74k) plus per-rock icosphere soups (12 subdivisions of
   icosahedron detail `[0,1,2,4,8,12]`). Fine, but rocks also feed
   the shadow pass.

Structural multipliers:

- **`frustumCulled = false`** on every builder mesh (`wn.mesh`
  sets it). The whole island is drawn even when the camera is inside
  the courtyard looking at one wall. This is the single largest
  easy waste.
- **DoubleSide everywhere** (main material `side: 2`). Correct for
  leaves/curtains, but it means houses/terrain pay double fragment
  cost on back faces and disables back-face culling savings on
  closed solids.
- **No LOD and no instancing.** Grass, shoji bars, fence posts and
  roof tiles are baked unique triangles. Baking avoids draw calls
  (good — the whole garden is a handful of draws) but forfeits any
  distance-based reduction.
- **Shadow pass re-renders everything.** The sun shadow camera is
  static per time-of-day, yet all casters are re-drawn into the
  shadow map with the full garden material (wind off via
  `SUN_PASS`, but vertex cost is identical).

## 4. Fragment-shader and bandwidth costs

Per frame the renderer performs, in order: shadow render,
fish-pool render, reflection render, roofline/weather renders
(layer 1), main render, then a post pass (32-tap depth of field +
lake-mist ray slab + scatter accumulation). Fragment hotspots:

1. **29 unrolled lamp blocks** in the garden fragment shader. Each
   is a `dot` + `exp` + 2× `smoothstep` evaluated for **every
   pixel**, before any distance cull. At full screen this is 29
   transcendentals/pixel — the classic mobile killer pattern. A
   uniform-array loop with early distance-out would cost a branch
   instead.
2. **`field()` value noise** — multiple octaves per pixel in the
   grain/fibre/finish branches and again in the water's `cumulus()`
   (4 octaves × repeats). ALU-heavy on tile GPUs; `fwidth` is also
   used for filtering (forces derivative quads, disables some
   tile-GPU fast paths).
3. **Water overdraw.** The water plane is 2600×2600 units — vastly
   larger than the ~50×30 scene — transparent, depth-write off,
   drawn over most of the lower screen with a heavy fragment
   (sky mirror + pool texture + ripples + cumulus). The plane only
   needs to cover the visible lake (~80×50).
4. **Post stack.** DOF taps (32) over the full screen plus the
   mist slab integration run at full resolution. On phones this is
   typically 20–40% of frame time by itself.
5. **Render targets all run at full res.** Pool RT (with mipmaps
   generated every frame), reflection RT, roofline depth RT, shadow
   RT, plus MSAA samples where `zr(4)` is used (4× sample storage
   and resolve bandwidth on mobile).

Memory/bandwidth: each garden vertex carries position+normal+
pigment+traits = 48 B, origin 12 B, flex 8 B (Int16×… as vec2),
plus index. At ~3.5M vertices scene-wide that is ~250 MB of GPU
vertex data streamed per frame if fully drawn (it isn't cached
well because culling is off). The builder also **duplicates**
arrays on growth (`data.set` into doubled buffers,
`roots` likewise) — startup-time only, but peak JS heap during
build is roughly 2× final geometry size.

## 5. CPU costs

**Startup (before first frame):**

- Island builders: `tube()` performs several `Vector3.clone()` per
  segment; 72k grass blades + ~500k other planting verts +
  486k house verts are all generated synchronously on the main
  thread. Expect multiple seconds on a mid-range phone; the
  "Please enable WebGL2" notice element doubles as the de-facto
  loading screen, with no progress feedback.
- `Im` registration walks **every triangle** of the four island-1
  meshes into a hash-grid `Map` (insert per cell overlapped). This
  is O(triangles × cells) one-time work with large transient
  allocations.
- Audio context + impulse response generation (13.37 s noise buffer)
  at first interaction.

**Per frame (after startup):**

- Fish steering is O(n²) — now 22 fish ⇒ ~484 pair checks + 22
  steering evaluations. Negligible, but each fish is a **separate
  draw call with its own material clone** (22 programs identical,
  22 draws into the pool RT).
- `Im` stem springs: substepped at 0.009 s but only for stems
  currently in the active set `l`; partial-range `flex` uploads
  (`addUpdateRange`) are already used — good.
- Creature/bird updates: trivial (≤ 14 agents).
- Fireflies are pure GPU points — zero CPU, but 1700 points with
  per-point `sin` chains in the vertex shader is free only because
  the vertex count is tiny.

## 6. Mobile-specific failure modes

1. **Thermal throttling**: sustained ALU load (29 exp lamps + noise
   + post) at full DPR (often 2–3× on phones) → clocks drop within
   a minute; the scene then falls to ~20 fps rather than degrading
   gracefully, because there is no adaptive resolution.
2. **Tile-GPU overdraw**: transparent water (renderOrder 4/5) +
   mist + DOF composite ⇒ the same pixels are shaded 3–5 times.
   Mali/Adreno tiler bandwidth is the first wall hit.
3. **Shader compile hitch**: first frame compiles the giant water
   and garden programs; low-end drivers can block > 1 s, perceived
   as a hang after load.
4. **Startup jank/memory**: building ~1.7 M island-2 vertices plus
   island-1 equivalents in JS creates GC pressure; on 2–3 GB RAM
   phones the tab may be killed during generation.
5. **`fwidth`/`textureLod` derivative usage** in water/fish/garden
   shaders prevents some mobile fast paths and increases quad cost.

Existing mitigations worth keeping: single garden material (one
program for ~all static geometry), baked static meshes (very few
draw calls), partial `flex` buffer updates, `prefers-reduced-motion`
disables interaction, quality parameter exists in the renderer
factory (`hm(n, {quality, pixelLimit})`) even if the app currently
always requests the high path.

## 7. Recommendations (analysis only — none applied)

Priority order by expected win ÷ risk:

1. **Remove `models/house.glb` from the deploy** (or document a real
   consumer). 40 MB saved; zero runtime risk since nothing loads it.
   If it must ship, it should be Draco/KTX2-compressed and lazy.
2. **Re-enable frustum culling in chunks.** Split island-2's big
   builders into spatial groups (house ranges, garden quadrants,
   yards) with explicit bounding spheres; keep `frustumCulled=false`
   only where dynamic deformation needs it. Expected: most frames
   draw 20–40% of triangles.
3. **Cap the house triangle budget.** Reduce column tube segments
   (18 → 10), merge shoji bars, simplify ridge ornaments. Target
   < 150k triangles for the compound (from 444k) with no visible
   change at viewing distance.
4. **Lamp falloffs via uniform array + distance break.** Replace 29
   unrolled blocks with a loop over a `vec4 lamps[29]` (xyz centre
   in hall space, w strength) that skips `exp` beyond a radius.
   Same look, drastically cheaper at glancing angles.
5. **Distance-based planting density.** Fade/thin grass by camera
   distance in the vertex shader (collapse beyond ~25 units), or
   generate a second, sparser "far" grass set. 72k blades do not
   need full tessellation at 40 units.
6. **Shrink the water plane** to the lake extent (~90×60) and render
   the pool/reflection RTs at ½ resolution on mobile (the pool is
   seen through rippling water — half res is invisible).
7. **Adaptive resolution.** Wire the existing `pixelLimit` option to
   a frame-time controller (target 55 fps, DPR range 0.6–1.0 on
   touch devices). This alone fixes most mid-trip thermal drops.
8. **Progressive startup.** Build island 1, render first frame, then
   build island 2 (and register interaction) in idle callbacks with
   the notice element as a progress indicator. Also avoid
   `clone()` churn in `tube()` hot loops with reusable temporaries.
9. **Fish instancing.** One `InstancedMesh` with per-instance
   phase/pattern attributes replaces 22 draws/materials in the
   pool pass; keep per-fish CPU steering.
10. **Shadow-map invalidation.** Only re-render the shadow map when
    sun direction/time-of-day changes (it is static otherwise);
    exclude grass from casting (it contributes nothing visible).
11. **Post budget on mobile.** Halve DOF taps (32 → 12) and mist
    steps at DPR < 1.5; or render post at 0.75× and composite.
12. **Split the single-file payload** if the platform allows:
    serve three.js/app as separate brotli-cached files and keep
    only the shell inline — parse cost drops because the vendor
    chunk caches across deploys. (Trade-off: loses the current
    zero-asset simplicity; flagged, not decided.)

## 8. How to measure (suggested tooling)

- Desktop: Chrome DevTools → Performance + GPU panel; watch
  `renderer.info.render` (triangles/draws) per pass by toggling
  `mirror`, weather and post uniforms.
- Mobile: remote Chrome (`chrome://inspect`) on a real device,
  thermal state logged over 3 minutes to expose throttling;
  Android GPU Inspector / Snapdragon Profiler for the tile-GPU
  breakdown (vertex vs fragment vs bandwidth).
- Startup: PerformanceObserver `first-contentful-paint` and a
  manual timestamp around `createSecondIsland` / `Im` registration
  (temporarily instrumented in a *separate* experiment branch —
  not done here, per instructions).
- A/B the recommendations above one at a time; the lamp loop and
  frustum chunking are the two with the largest expected effect.

---

## 9. Implementation status (added after implementation)

Implemented, with measured/honest deviations noted:

1. **`models/house.glb` removed** — done (40 MB deleted; it was never
   loaded at runtime).
2. **Frustum culling in chunks** — done for island 2: terrain, tree
   copy, planting, house and boats meshes are split into XZ-cell
   chunks (7 / 6 / 6 / 4.5 / 5 units) with recomputed bounding spheres
   (+2.5 u margin), validated triangle-for-triangle against the
   originals. Island-1 meshes keep whole-mesh culling: they carry the
   live interaction `flex` attribute, so splitting them would freeze
   stem bending.
3. **House triangle budget** — reduced, not to the 150k aspiration:
   measured with the offline builder harness, the house mesh went
   **681,406 → 563,026 triangles (−17%)** via column/gate tubes
   18→10 sides, house lines 7→5, balls 12×8→10×6, roof ribs/edges
   8→6, ridge/chime/vase tubes 16→10, and sakura twig tubes (radial
   sides 5→4, ring spans trimmed). The remaining bulk is deliberate:
   sakura blossom leaves (~203k tris) and twig tubes (~165k) are the
   density the owner explicitly asked for, so they were kept.
4. **Lamp loop** — done: 30 unrolled blocks replaced by a
   `uLamps[30]` uniform-array loop with a distance break.
5. **Distance planting density** — done on the standard/low-end tier:
   grass blades beyond ~24–40 units from the camera (per-blade hash
   threshold in the vertex shader) collapse, and low-end devices
   generate 60% of the grass attempts. The high tier is untouched.
   Later density/color pass (owner reported island 2 still read
   yellow vs island 1): base attempts raised 102k→155k (accepted
   tufts measured ~36.8k→~55.6k), grass tint bias strengthened
   toward the deep-green endpoint (×.85→×.6), and the terrain
   sand→green-grey transition sped up (÷.268→÷.19) so ground showing
   between blades no longer reads as a yellow-cream wash. Blade
   palette/formula were already identical to island 1; the perceived
   difference was thin coverage over cream shore sand in full sun.
6. **Water plane + RT resolutions** — half-res pool/reflection on
   handheld done. The plane was shrunk 2600→2200, **not** to 90×60:
   at minimum tilt (0.18 rad) in portrait at max zoom, the top-of-frame
   ray meets the water plane >1000 units away, so an 90×60 plane would
   show a black edge; 2200 is the largest safe shrink.
7. **Adaptive resolution** — done: a frame-time controller inside the
   renderer rescales devicePixelRatio (0.6–1.0 of native) on touch
   devices, targeting ~55 fps with hysteresis and cooldowns.
8. **Progressive startup** — superseded by owner request (island 2
   popping in seconds after island 1 was reported as wrong): island 2
   + bridge now build synchronously in the same top-level startup
   sequence as island 1 (`createSecondIsland(...)` and
   `j2.add(createIslandBridge(...))` immediately after
   `j2.add(P0, D0, U0, I0)`, before the render loop starts), so both
   islands are present in the first rendered frame. Trade-off: the
   first frame waits for island 2's generation (plain blue
   background meanwhile) instead of showing island 1 first and then
   stalling while island 2 built. The `clone()` churn inside the
   minified `wn.tube` was left alone. All other optimizations
   (chunked culling inside the island-2 build, low-end `grassScale`)
   are retained.
9. **Fish instancing** — done: the 22 fish are one instanced draw
   (per-instance matrix + phase/pattern/beat attributes); the CPU
   steering code is unchanged and now drives un-rendered state-holder
   meshes whose matrices/uniforms are synced each frame.
10. **Shadow-map invalidation** — done: sun/season/growth changes are
    dead-banded (sun >~1.1°, season/growth quantized) instead of
    re-rendering on any float wobble, and grass is collapsed out of
    the sun pass entirely (it cast no visible shadow anyway).
11. **Post budget on mobile** — done: standard-tier DOF taps 16→12,
    lake-mist slab steps 5→3 on handheld/standard (density integral
    rescaled to match), on top of the existing half-rate DOF target.
12. **Split the single-file payload** — **not done, by design**: the
    doc itself flags this as a trade-off to decide, and the single
    self-contained `index.html` (root file + `viteSingleFile`) is the
    deployment model. Revisit only if hosting changes.

---

## 12. Round 5 — current-codebase audit (2026-12-22, HEAD `41568f3`)

Scope note: rounds 2–4 (G19–G38) landed via `performance-analysis.md`
§8/§10/§11 and merged in PR #21 (`41568f3`). This round re-audits the
**current** tree — modular assembly (`src/isle/*` → `scripts/build-isle.py`
→ root `index.html`, Vite + singlefile for `dist/`) — and records what is
stale, what is still open, and the new structural flaws. Measured today:
`dist/index.html` **1,051,266 B** (Vite gzip 318.11 kB), root `index.html`
**858,032 B**; inline script in `index.html` verified byte-identical to
`src/isle/bundle.js` (modulo the `<script>` tag).

### 12.1 Structural flaws found this round (new)

- **F1 — Triple-copy assembly hazard.** The app exists three times:
  `src/isle/app.txt` (824 KB, vendored three + app template),
  `src/isle/bundle.js` (853 KB, generated bootstrap), and the inline
  script in root `index.html` (858 KB total file). `scripts/build-isle.py`
  regenerates the latter two (and rewrites `app.txt` in place) but is
  **not wired into `package.json`** (scripts are only dev/build/preview)
  and there is **no README**. Copies are in sync today (verified), but
  nothing enforces it: editing `src/isle/*` without running the assembler
  does nothing (Vite never imports them), and editing `index.html`
  directly is silently overwritten by the next assembly. Only
  `second-island.js` is readable source; the main app exists **only
  minified** (app.txt tail + bundle.js) — every optimisation round since
  has been regex surgery on minified code with an external VM harness
  that is not in the repo. *Fix: npm `build:isle` script + a sync check
  (`build-isle.py` then `git diff --exit-code` on the three files), and
  treat source recovery (de-minified app module) as the enabling
  investment for F3 items below.*
- **F2 — Zero in-repo verification.** No CI (`.github/` absent), no
  typecheck/lint/test scripts, no committed geometry/bundle budget
  checks. Round 2–4 shader gates were validated by an uncommitted VM
  harness (§8/§10/§11). A triangle-count or bundle-size regression today
  is undetectable from the repo alone. *Fix: commit the checksum harness
  under `scripts/`, add `npm run check` (build + checksum compare +
  assembler idempotence).*
- **F3 — Fresh-clone friction.** No `.gitignore` existed (`node_modules/`
  and `dist/` unignored — after `npm install`, `git status` floods with
  untracked files; fixed this round). `node_modules` is absent in a fresh
  checkout and `npm install` here leaves esbuild's postinstall blocked
  by allowScripts policy (Vite build still completed, but `optimizeDeps`
  paths are at risk). No README documents any of this.
- **F4 — Measurement debt persists.** The §7 `?perf=1` hook was never
  implemented (bundle exposes only `window.__isleOptions` for options;
  no renderer/scene access). Every FPS figure across rounds 1–4 remains
  an estimate; there is still no real-device frame-time data. This is
  now the cheapest high-value item on the list: a few lines behind a
  query flag (in the app source once F1's recovery happens) unlocks
  `renderer.info` per pass and per-builder startup marks.
- **F5 — Doc split drift.** This file (rounds 1–2, G1–G18) and
  `performance-analysis.md` (rounds 2–4, G19–G38) duplicate status
  lists (§9 here vs §8 there) and cross-reference loosely; neither
  names the current HEAD. A banner now cross-links them (added this
  round to `performance-analysis.md`); recommend eventually folding
  into one canonical document.

### 12.2 Remaining optimization gaps (ranked, post-round-4)

Everything G1–G38 not marked done/deferred in §8–§11 of
`performance-analysis.md` still stands. Ranked by expected win ÷ risk
at current HEAD:

1. **R5-1 = G31, shadow RT color attachment — MEASURED AND REJECTED
   (2026-12-22).** The app already sets the shadow colour texture to
   RED8 (`o.texture.format = 1028` in `hm()`), so the unwritten colour
   buffer costs 16.7 MB at 4096², not 67 MB (performance-analysis.md
   §10.2 table corrected: shadow RT 84 MB, RT total ~235 MB laptop
   high). An in-page probe (`?perf=1`) verified a 1×1 colour-texture
   replacement is FBO-complete with bit-identical pixels on
   ANGLE/SwiftShader — but mismatched-attachment completeness is
   driver-dependent, and 16.7 MB does not justify risking silent
   shadow loss on native GL/WebKit. Closed; revisit only under real
   memory pressure with true depth-only FBO plumbing.
2. **R5-2 = G29, bank mipmaps — DONE 2026-12-22 (see §12.4).** three r180
   updates mipmaps after every render into the bank target
   (~1.33× bank texels ≈ 7.7 MB/frame traffic at 1080p) although the
   composite samples a resize-static `bankLod` mostly < 1. Render the
   bank without mipmaps (shader-side blur) or at half res —
   screenshot-gate.
3. **R5-3 = G15 + G16, island-1 whole-mesh submission + cloned tree.**
   Island 1 submits 1.66M tris whole whenever framed (also into every
   109 ms reflection), and island 2 carries a verbatim 1.0M-tri /
   ~66 MB clone of island 1's tree. Both are blocked by the `flex`
   vertex-range coupling (G15) and the shadow override material (G16)
   — structural surgery on minified code; do F1's source recovery
   first. Largest remaining vertex/memory lever.
   **Update 2026-12-22: G16 done** (see §12.4) — island 2's tree now
   shares island 1's geometry via a mesh mirror/scale/shift transform
   with index-partitioned chunks over shared attribute buffers
   (~66 MB saved, culling granularity preserved). **G15 remains
   deferred** (`flex` ranges + pick identity coupling on island-1
   meshes).
4. **R5-4 = G13 + G30, no desktop adaptive resolution, no fps cap — DONE
   2026-12-22 (see §12.4).**
   Integrated-GPU laptops are forced to high tier; 120 Hz panels render
   uncapped when the GPU allows (battery/thermal). One controller
   (target ~55–60 fps, DPR floor 0.6, existing touch hysteresis)
   covers both. Owner decision on visible resolution shifts.
5. **R5-5 = G7, adaptive-resize RT reallocation — MITIGATED
   2026-12-22.** Each DPR step reallocates six targets (MSAA scene
   buffers are the expensive part). Steps quantised to
   {1.0, 0.85, 0.7, 0.6} with 240-frame holds (see §12.4); the
   max-size-allocation + viewport-scissor variant remains open.
6. **R5-6 = G32, water fragment structure — AUDITED 2026-12-22, no
   safe lossless cut found.** The sky-dome shortcut does not apply:
   there is no dome geometry in the reflection path (mirror camera
   far=1200; sky is synthesized procedurally in the water shader's
   `sky` term *before* the reflection sample, and open-water pixels
   have refl.a≈0 so the procedural sky is load-bearing there).
   `cumulus()` (2 calls/pixel) has no exact-zero gate (cloudCover is
   rarely 0). Remaining cuts are visual-change territory (G32) —
   revisit only with screenshot gates on a real GPU.
   *Owner-reported sakura bareness fixed alongside:* sakura blossom
   sprays shared kind 5 (grass), so the summer tint
   `(0.57, 0.936, 1.24)` turned their pinks dark mauve-brown and the
   grass distance-cull thinned them — branches only at default views.
   Blossom sprays are now kind 9 (sway/growth like kind 5, excluded
   from the seasonal tint block and the grass cull), with ~1.6×
   larger leaves; screenshot-verified full pink canopy in summer
   and spring (§12.4).
7. **R5-7 = G18, attribute diet — censused 2026-12-22, deferred.**
   ~400 MB geometry at 60 B/vert (island 2) / 48 B interleaved
   (island 1). Packing `traits`/`pigment` to half/byte could save
   ~100–150 MB; precision risk, screenshot gate mandatory. Census:
   trait writes live inside the minified `wn` builder family
   (tube/leaf/ball/face) with hardcoded interleaved strides, plus
   interaction-system reads (`traits.getZ` plant timing) — packing
   rewrites stride layouts across all of them. Not safe to attempt
   by regex surgery without source recovery (F1); revisit after.
8. **R5-8 = G25, chunk-boundary duplication — MEASURED + FIXED
   2026-12-22.** In-page census (FNV position hashes over island-2
   chunk geometries): 2.87M stored verts vs 2.53M within-mesh uniques
   (11.9% position duplicates incl. boundary copies; full-tuple
   weldable ≈0.18% per G14, so welding is still a dead end — but the
   copies themselves were the waste). `addChunked` now shares source
   attribute buffers across chunk geometries with partitioned
   indices (same pattern as the G16 tree), eliminating per-chunk
   copies entirely. Screenshot gate clean; probe totals unchanged
   (23,299,764 tris accumulated in both runs).
9. **R5-9 = G6, `Im` pick-hash retained memory.** The per-cell `Map`
   of arrays over 1.66M island-1 tris lives for the app's lifetime;
   CSR layout deferred in round 2 for dynamic register/unregister
   risk. Cheap to quantify once F4's perf hook exists (heap snapshot).

### 12.3 Corrections to earlier sections (stale claims)

- §5 audio: the "13.37 s noise buffer" is stale — current code
  generates a 3.7 s stereo IR plus an 11 s stereo buffer on first use
  (verified in bundle), sub-100 ms either way. Not a concern.
- §2 sizes still accurate (dist 1,051,266 B measured today vs 1,050 KB
  recorded). The 40 MB `models/house.glb` stays deleted (no `models/`
  in tree).
- `powerPreference:"high-performance"` (§9.3 of performance-analysis)
  verified present in the shipped bundle.
- `scripts/build-isle.py` referenced by §7/§8 validation notes does
  exist — but see F1: it is manual-only and unwired from npm.

### 12.4 Round 5 changes made

- `.gitignore` added (`node_modules/`, `dist/`) — F3.
- Cross-link banner added to `performance-analysis.md` — F5.
- This section appended to `optimize.md`.
- **F1/F2 implemented:** `scripts/check-isle-sync.py` (hash → assemble ×2 →
  hash; fails on drift or non-idempotence; soft size budgets
  app.txt/bundle.js ≤ 900 KB, index.html ≤ 920 KB; `node --check` on
  bundle.js) wired as `npm run check:isle` / `npm run check`, plus
  `npm run build:isle`. Verified green after regeneration.
- **R5-1 measured and rejected** (see §12.2 item 1): shadow colour
  attachment is already RED8 (16.7 MB @4096²); 1×1 replacement verified
  complete + bit-identical on ANGLE/SwiftShader via `?perf=1` probe but
  rejected on driver-risk grounds. Memory tables in
  `performance-analysis.md` §10.2 corrected accordingly.
- **R5-2 implemented:** mipmaps disabled on bank, shadow-colour, pool
  and DOF (scatter/nearBank) targets (`generateMipmaps=false`, Linear
  minification); scene + reflection targets keep mipmaps (post-pass
  minification filtering / roughness `textureLod`). Screenshot gate
  passed (foreground softness retained via tap blur; no
  incomplete-texture artifacts); probe programs 25→22.
- **R5-3/G16 implemented:** island-2's mirrored tree no longer clones
  island-1 tree geometry (~66 MB GPU saved). `copyGardenMesh` in
  `second-island.js` now shares the source attributes (one upload),
  partitions indices into 6 m world-XZ chunks for culling, sets
  per-chunk local bounding spheres, and applies the old baked chain
  (mirror ×0.82, shift, enlarge ×1.16) as one mesh transform
  `T(X+shift·1.16, h·1.16, shift·1.16) ∘ S(−0.9512, 0.9512, 0.9512)`.
  Mesh-transform mirroring (not a shader flag) works with the shadow
  override material and the garden vertex shader's object-space sway
  (verified in `uc`: offsets are object-space, so the mirror
  reproduces the baked clone's motion exactly). Known artifact: the
  shared `flex` attribute means island-1 stem bending mirrors on
  island 2 while brushing island 1. Screenshot gate (noon/dusk):
  tree identical in placement/shadow; probe clean. G15 (chunking
  island 1) remains deferred per §12.2 item 3.
- **R5-4 implemented (mobile pass, owner-requested):** (a) desktop
  adaptive resolution enabled — the `adp` controller in `Wt` now runs
  on all pointers (`if(U&&!P)` → `if(!P)`); same proven thresholds
  (avg >18.2 ms over ≥45 frames → −0.1 DPR, floor 0.6; <17.5 ms →
  recover, ceil 1.0; cooldowns 90/150 frames), so 60/120 Hz desktops
  at target stay untouched and only genuinely struggling GPUs step
  down. (b) Handheld fps cap: `Zr` (existing leaky-bucket cap in
  `eg`) now defaults to 60 on coarse pointers when no explicit
  `__isleOptions.fps` is set — 120 Hz phones no longer render
  uncapped (battery/thermal); desktop remains uncapped by design.
  (c) Handheld first-visit defaults to `standard` quality (no saved
  or URL quality) — shadow 2048², 12 DOF taps, grass-collapse band,
  bank 0.42; saved prefs and `?quality=` still win. (d) Handheld
  pixel budget 3.2M → 2.4M px (binds on tablets/large phones).
  Verified: desktop noon screenshot byte-stable in framing/resolution
  (adaptive stays 1.0 under virtual time); mobile-emulation probe
  (390×844 @2x, touch): coarse detected, canvas 780×1688, clean load,
  no exceptions. Known residual: each adaptive step reallocates RTs
  via `$()` (G7/R5-5, since mitigated by quantised steps — see below); fps cap effect itself is
  code-verified (SwiftShader can't reach 60 fps to observe it).
- **R5-5 mitigated:** adaptive-DPR steps quantised to
  {1.0, 0.85, 0.7, 0.6} with 240-frame cooldowns (was ±0.1 every
  90–150 frames) — reallocation bursts go from up to four every
  ~1.5 s to at most three, ≥4 s apart, per descent. Desktop noon
  screenshot unchanged (adaptive stays at 1.0 at target fps); probe
  clean. True viewport-scissor elimination remains open (needs
  `$1`/`j1` ratio surgery).
- **Sakura blossom fix (owner-reported):** blossom sprays moved from
  kind 5 (grass) to new kind 9 — excluded from the summer tint
  multiply and the grass distance cull, larger leaves (~1.6×) — full
  pink/white canopy now reads at default viewing distances in
  summer and spring (screenshot-verified). Kind 9 hooks: vertex
  sway/growth-start/sun-pass-collapse branches in `uc`, `veg` in `B1`;
  seasonal tint block intentionally excludes kind 9 (pinks year-round).
  The two courtyard maples west of the house shared the same kind-5
  bug (bare at standard tier: grass-cull band 24–40u deleted every
  leaf at default viewing distances; orange-pixel census in the maple
  crop: 22 → 331 after moving maple sprays to kind 9 as well).
- **R5-6 audit:** no safe lossless water-sky cut (see item 6).
- **R5-8 implemented:** `addChunked` (second-island.js) shares source
  attribute buffers across chunk geometries (partitioned indices,
  per-chunk manual bounding spheres) instead of de-interleaving and
  copying attributes per chunk — boundary vertices now stored once,
  startup copies eliminated. Verified: screenshot identical, probe
  accumulated totals unchanged, `check:isle` green.
- **R5-7 censused/deferred:** traits packing sites enumerated
  (minified `wn` builders with hardcoded strides + `Im` reads);
  unsafe by regex surgery — revisit after source recovery (F1).
- **F4 implemented:** `?perf=1` hook — `window.__isle = {renderer, scene,
  camera, mirrorCamera}` set inside `hm()` in `src/isle/app.txt` (the
  editable source; propagated by the assembler). Committed probe
  `scripts/perf-probe.mjs` (zero deps: python http.server + Edge CDP)
  measures startup-to-`__isle`, `renderer.info` memory/programs,
  accumulated per-frame triangles/calls across all passes
  (`info.autoReset=false`), and rAF frame-time distribution.
  First run (this machine, SwiftShader, 1280×720, default view):
  startup-to-ready **2,354 ms**, geometries **118**, textures **12**,
  programs **25**, accumulated **~7.87M triangles / 198 calls per
  rendered frame** (main + reflection + shadow + post summed; at
  software-GL frame rates every sampled frame carries reflection and
  startup shadow renders, so treat as an upper-bound per-frame total,
  not a steady-state GPU figure — fps on SwiftShader was 0.2 and is
  not representative). Steady-state per-pass splits still need a real
  GPU run of the probe.

---

## 13. Round 6 — completions + source map (2026-12-22)

Owner-directed completion pass over the remaining list. Items that
cannot be completed in this environment (real-device measurement,
GPU-architecture-dependent divergence) are closed with explicit
verdicts and evidence rather than left ambiguous.

### 13.1 Source map (the only readable map of the minified app)

All in `src/isle/app.txt` (vendored three.js first, app after ~660 KB;
`second-island.js` is spliced in by the assembler and is fully readable):

| Symbol | Role | Patch relevance |
|---|---|---|
| `hm(n,{quality,pixelLimit})` | Renderer/scene/camera creation (`i`/`r`/`s`), all RTs (`o` shadow, `f` scene, `h` bank, `m` pool, `u` reflection, `z` DOF×2), shared uniforms `g`, pass scenes, facade return `{scene,cam,u,fish,material,makeMaterial,resize,setQuality,draw,gl,illuminate,refresh}` | `?perf=1` hook lives here |
| `Wt(it,P)` | Per-frame pass driver: adaptive DPR (`adp`, hysteresis thresholds, cooldowns), pool → bank → shadow (dead-banded) → reflection (109 ms) → main → DOF (`Nt`) → final (`Xt`) | R5-4/R5-5 patches here |
| `$()` | Resize: `O1` budget solve → all `setSize` calls, aperture taps, `bankLod` | G7 realloc source |
| `O1` + `va` | Quality-tier table (pixels/shadow/mirror/bank/taps) + budget solver | Handheld pixel limit patched here |
| `tt()` | Quality switch (grassCull band + `$()`) | — |
| `j1` | DOF + bloom-scatter + bank pass (32-tap aperture, `textureLod(foreground, bankLod)`) | R5-2 bank sampling |
| `$1` | Final composite (resolve, scatter, nearBank, depth, lake mist) | — |
| `uc` | Garden vertex shader (sway/wind/growth/flex/grass-cull) | G26 gates here |
| `cc`+`B1` | Garden fragment (kinds, noise, lamps, shadows) | G27/G28/G34/G35 gates here |
| `im` | Water fragment (waves, procedural sky, reflection/pool samples, spec clamp) | G36/G37 gates here |
| `_()` pool scene, `v` bank scene | Fish pool / foreground-bank utility scenes | G20 compile warmup covers |
| `Im` (`jr=.32`, `qe/so` cell math) | Spatial-hash picking; per-mesh slots `h[D]`, triangle ids encoded `slot + tri*64` (`P%64`) | **G15/G6 blocker (below)** |
| `wn` / `el` builders | tube/leaf/ball/face geometry emitters (scratch-vector optimised, G5/G22) | G18 trait-write sites |
| `Sa(builder, seed)` | Island-1 mesh factory → `P0,D0,U0,I0` | G15 patch point (would go here) |
| `createSecondIsland` | Island 2 (readable source in `second-island.js`) | G16/R5-8 live here |
| `createIslandBridge` | Moon bridge (`bridge.js`) | — |
| `eg`/`da` + `Zr` | rAF driver + leaky-bucket fps cap | R5-4 cap default here |
| `isleConfigure` | `window.isleConfigure` runtime options (fps, season, …) | — |

### 13.2 Completions this round

- **G17 done:** React shell removed. `build-isle.py` no longer injects
  `/src/main.tsx`; `src/main.tsx`, `App.tsx`, `index.css`, `utils/cn.ts`,
  `vite-env.d.ts` deleted; react/tailwind/three npm deps pruned
  (nothing imports them — three is vendored in `app.txt`).
  `dist/index.html` **1,051,266 → 860,782 B** (gzip 318→258 KB);
  screenshot gate identical. `npm run dev` now serves the static page
  directly.
- **F2 harness committed:** `scripts/geometry-checksum.mjs` +
  `scripts/geometry-baseline.json` (117 main-scene meshes,
  4,590,698 tris; FNV over attribute+index bytes per mesh);
  `npm run check:geometry` compares (exit 1 on any drift).
  `npm run check` = isle sync + geometry compare.
- **R5-9/G6 measured, CSR still deferred (with new evidence):**
  `?perf=1` probe now reports JS heap at ready: **442 MB** (desktop,
  this machine) covering all JS-side typed arrays + structures.
  Pick-hash share is not directly isolable from that total; analytic
  estimate: ≤ ~11k occupied cells (0.32 m grid over the island-1
  bounds box) + ~3.3M triangle refs ≈ **15–35 MB** — under 8% of heap.
  CSR rewrite would also have to preserve the `%64` mesh-slot
  encoding and dynamic register/unregister (spawned plants). Verdict
  stands: not worth the risk at current evidence.
- **G15 census verdict (deferred, precise blocker):** island-1
  chunking must preserve (a) `Im`'s slot encoding — triangle ids pack
  `meshSlot` in `%64` with slots 0–3 fixed to P0/D0/U0/I0 and spawned
  plants from slot 4 (cap 38 + 4 < 64 by design); (b)
  `createSecondIsland`'s P0/U0/I0 parameters (ground/tree/planting
  sources); (c) contiguous `flex` ranges for stem bending. Chunking
  P0/D0 alone (300k tris) is possible in principle (shared attrs,
  registration data stays valid) but shifts every slot — needs the
  F1 source recovery to do safely. Deferred, sized: ≤300k of
  4.66M tris submission in close views.
- **G18/R5-7 census verdict (deferred):** trait writes are inside the
  minified `wn` family with hardcoded interleaved strides;
  `pigment` half-packing needs interleaved layout changes. Unsafe by
  regex surgery; revisit after F1.
- **G24/G23/G32:** stand as documented observations (GPU-dependent
  divergence unmeasurable here; shadow-frustum economics and water
  cuts are visual-gated). No code change.
- **Real-device measurement (owner-side, cannot complete here):**
  `scripts/perf-probe.mjs` now automates collection (startup, heap,
  triangles/calls per pass-accumulated, frame-time distribution,
  `--mobile` emulation). Remaining protocol steps for a real
  device/GPU: run it there (120 s thermal soak), DevTools GPU panel
  per §7, and screenshot diffs for any future visual-gated item.

- **Low-RAM / low-end pass (owner-requested, 2026-12-22):** (a)
  reflection cadence on handhelds 109 ms → 220 ms (whole-scene mirror
  re-render halved in frequency; desktop unchanged); (b) standard-tier
  shadow map 2048² → 1536² (−44% shadow RT memory); (c) standard-tier
  scene target MSAA 2 → 0 samples (resolve bandwidth + ~2× scene-RT
  storage saved; post taps already soften edges); (d) grass generation
  scale 0.6 now also triggers on ≤6 cores or ≤4 GB `deviceMemory`
  (was ≤4 cores only). Screenshot gate: standard-tier noon before/
  after visually identical (shadow softness and edges unchanged at
  viewing distance); mobile-emulation probe clean (coarse detected,
  canvas 780×1688, per-frame accumulated triangles down from ~10.8M
  to ~7.0M in the SwiftShader sample, reflection cadence effect).
  Explicitly *not* done (unsafe/unmeasurable here): dropping CPU-side
  attribute arrays after upload (breaks context-restore re-upload and
  island-1 `flex` updates), pigment/traits packing (G18, needs source
  recovery), audio buffer sample-rate reduction (~5 MB, negligible).

- **Low-end adaptive timing fix (owner-reported mobile slowness,
  verified against live badhikari.com.np):** the `adp` controller
  counted frames (≥45 samples, 90–240-frame cooldowns) — at 5 fps a
  first step-down took ~9 s and full descent ~1 min, so weak phones
  sat at full DPR far too long. Steps are now wall-clock gated
  (evaluate every ≥2.5 s with ≥12 samples; each frame's contribution
  capped at 100 ms so <10 fps devices still register). Live-site
  audit: Cloudflare KTM edge, TTFB 0.14 s, gzip 258 KB — network is
  not a factor; perceived load latency is the synchronous builders
  (2.3 s ready on this machine, several× on phones) plus first-tap
  audio buffer generation, whose pow-loop was replaced with a
  recurrence (~3–5× faster IR generation). Deployed build at audit
  time predated the low-RAM pass (reflection cadence/shadow size);
  redeploy of root `index.html` required (≤5 min CF propagation).

- **Low-end round 2 (owner-requested 60 fps push, 2026-12-22):**
  (a) shadow re-renders on handhelds gated to ≥0.5 s apart (sun-move
  condition `Mt` now time-gated on coarse pointers; desktop
  behaviour unchanged) — hour transitions no longer fire whole-scene
  depth passes per frame on phones; (b) standard-tier DPR cap 2 → 1.5
  (canvas pixels −44% on DPR-2/3 phones before adaptive even steps);
  (c) grass generation 0.45× on ≤3 GB `deviceMemory` devices (was
  0.6× at ≤4 cores). Verified: desktop noon screenshot unchanged;
  mobile-emulation probe canvas 780×1688 → **585×1266**, clean load,
  per-frame accumulated triangles down (reflection cadence + shadow
  gating). Honest ceiling: main-pass vertex load (island-1 whole
  meshes, G15) still bounds weakest devices below 60 in wide shots —
  adaptive DPR now reaches its floor within ~2.5 s instead of ~1 min,
  so weak devices settle at the sustainable resolution quickly
  rather than crawling at full res.

- **PC smoothness pass (owner-requested, 2026-12-22):** (a) high-tier
  scene supersample 1.42× → 1.25× linear at DPR 1 (scene RT pixels
  −23%; MSAA 2 retained, so edges stay clean — screenshot gate
  noon/dusk identical); retina/DPR≥2 unaffected (supersample only
  applied above the DPR factor). (b) Desktop reflection cadence
  109 ms → 150 ms (handheld 220 ms unchanged) — periodic whole-scene
  re-render spikes −27% in frequency. (c) Shadow re-renders during
  sun movement time-gated to ≥0.2 s on desktop too (was every frame
  while scrubbing the hour: each was a whole-scene 4096² depth pass);
  steady state untouched (deadband already prevents renders).
  Desktop adaptive DPR (R5-4) covers sustained overload below these
  fixed costs.

- **PC smoothness pass (owner-reported <60 fps on desktop,
  2026-12-22):** measured first on the real GPU (Intel iGPU via
  ANGLE/D3D11, `?perf=1` probe): started at 9.4 fps avg (median
  83 ms) in the default view — vertex-bound (~7M tris/frame
  accumulated across passes). Fixes: (a) island-1 meshes P0/D0/U0/I0
  render-chunked with shared attributes + partitioned indices
  (registration untouched — `Im` keeps whole-mesh data refs, `flex`
  is the shared attribute), with kind-5 grass triangles split into
  distance-culled chunk meshes (hidden beyond 40 m shader-collapse
  band territory on standard, 125 m on high/ultra, hysteresis ×1.2);
  island-2 `addChunked` gained the same grass split + registry.
  (b) Weak-GPU auto-standard: `WEBGL_debug_renderer_info` vendor
  match (Intel/Apple/Mali/Adreno/PowerVR/Immortalis) defaults to
  standard tier when no explicit quality was chosen — this machine
  measured high→standard as 9.4→11.5 fps alone. (c) Standard tier
  now also feeds the 0.6× grass-generation scale. (d) Adaptive
  floor 0.6 → 0.5 (new quantised level). (e) Desktop reflection
  cadence 150 → 250 ms on standard tier. Result on the same Intel
  iGPU at 1600×900, default view: **9.4 → 47.2 fps avg** (median
  20.8 ms, p95 37 ms, canvas recovered to 1338×686 as adaptive
  relaxed); pavilion close view ~49 fps. Remaining ceiling is
  vertex submission (~3.8M tris/frame accumulated): a wide-view 60
  on this iGPU needs the G18 attribute/geometry diet (source
  recovery first), not more pipeline tuning — recorded honestly
  rather than claimed. G15 is thereby partially superseded:
  render-side chunking landed without touching pick slots.

- **Default camera presets (owner-requested, 2026-12-22):** desktop
  `F0={yaw:.3, tilt:.27, zoom:2.05, focus:0}` — diagonal hero framing
  (pavilion island back-left, bridge diagonal, house island front-right
  large, sun disc enters frame at dusk); portrait phones
  (`innerWidth<innerHeight` at init/reset) use
  `F0m={yaw:-.12, tilt:.24, zoom:2, focus:0}` — near-straight-on wide
  fit: both islands complete inside the 9° portrait HFOV, house roof
  whole at the right edge, generous water foreground. Reset (`Ho`)
  respects the same aspect split. Screenshot-verified at 1600×900 and
  390×844, noon + dusk. (Local dev note: garden now serves on port
  5174 — 5173 is taken by the Motionlab project on this machine.)

- **Ultra-respect fixes (owner-reported "Ultra looks low-res",
  2026-12-22):** measured canvas collapse on Intel iGPU at
  `?quality=ultra`: 500→250 px within 15 s (adaptive floor 0.5×) —
  the adaptive controller treats every tier alike, and the shipped
  `_fp` governor additionally caps sustained 25–45 ms devices at
  30 fps (`Zr=30`). Fixes: adaptive floor is now tier-aware
  (ultra 0.85×, high 0.7×, standard 0.5× — explicit Ultra picks are
  no longer crushed to half resolution), the `_fp` 30 fps governor
  no longer engages on ultra, and ultra's scene target gets MSAA 4
  (was 2). Verified: canvas holds 1338×686 (0.85× of 1574) at
  +5/+15/+25 s on the probe viewport instead of collapsing.

- **60 fps workflow (Phases 1–3, owner-directed, 2026-12-22):**
  *Phase 1 baseline* (timer-query probe, Intel iGPU, 1600×900):
  main pass dominates (~20–28 ms GPU/frame across adaptive sizes),
  reflection ~6 ms/frame amortised, shadow ~0.3 ms steady-state;
  default view submits 4.22M of 4.23M scene tris (99.9%), pavilion
  view 1.77M. *Phase 2:* shadow-pass leaf collapse (kind 4 leaves
  <14 cm collapse in `SUN_PASS`), kind-4 wind trig distance-gated
  (attenuated 38–55 m, skipped beyond — code-verified; fps effect
  inside run-to-run thermal variance ±40% on this iGPU).
  Reflection exclusion deferred to Phase 3 kind-split (mixed meshes
  share layer 0; grass already excluded via visibility toggles).
  *Phase 3:* kind-split chunking landed — island-1 meshes (P0/D0/
  U0/I0) render-chunked with shared attributes + kind-class buckets
  (grass/canopy/other), registration untouched; island-2
  `addChunked` gained the same split. Canopy chunks are
  distance-culled (90 m standard / 125 m high, hysteresis) and
  excluded from the reflection pass (trunk/timber reflections
  retained; sakura kind-9 keeps its reflection). Weak-GPU
  auto-standard via renderer-string vendor match, standard-tier
  grass generation 0.6×, adaptive floor tier-aware (ultra 0.85×),
  ultra MSAA 4. Measured on Intel iGPU, default view: 9.4 → 22.6 →
  38 → **47.2 fps avg** across the session's rounds (median frame
  20.8 ms, p95 37 ms at the last full run; pavilion close view
  ~49 fps). *Not done:* bake-phases (3.4) and impostor LOD (3.5) —
  both need builder-level surgery (F1); wide-view locked 60 on
  integrated GPUs still requires the G18 geometry diet. Geometry
  baseline re-saved after chunking (184 meshes, 4,593,864 tris —
  +3,166 vs prior baseline from interim arena geometry, partition
  itself is tris-neutral).

*End of analysis. Runtime changes this round: G17 shell removal,
Round 5 tooling (`check:isle`, `?perf=1` hook, perf probe, geometry
harness), R5-2/R5-3/R5-4/R5-5 patches, sakura kind-9 fix, the
low-RAM pass, and low-end round 2 above.*
