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

*End of analysis. No code was changed for this document.*
