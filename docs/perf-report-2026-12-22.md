# Performance report — Island of Bikram (2026-12-22)

Fresh measurement of the current working tree (including the uncommitted
default-camera preset change), on this machine's **real GPU**:
`ANGLE (Intel(R) Graphics 0x7D67, Direct3D11)` — integrated Intel graphics.
Window 1476×1090 CSS px @ DPR 1.25, default view, `?perf=1` hook.
Previous rounds (G1–G38, R5, Round 6) are in `optimize.md` and
`performance-analysis.md`; this report shows where things stand now.

## 1. Headline numbers

| Metric | Value | Verdict |
|---|---|---|
| Transfer size | ~860 KB single file, ~258 KB gzip | Fine: the network is not the problem |
| `domInteractive` / first paint | **2,179 ms / 2,600 ms** | Blank blue screen until the whole scene is built |
| JS heap at ready | 367 MB | High but stable (no growth over time) |
| Scene | 4.19M triangles, 165 meshes, 22 programs | — |
| Per frame (all passes) | ~4.0M triangles, ~165 draw calls | — |
| FPS, first 10 s | **22.5 avg**, median 41.6 ms, p95 70.9 ms | Well below 60 |
| FPS after a few minutes | 6–12 (heap/geometry flat) | Thermal/power throttling or unfocused window; not a leak |
| Canvas buffer | 923×681 (adaptive DPR already at its floor) | Resolution has nothing left to give |

## 2. The bottleneck: vertex load, not pixels or CPU

Controlled experiments in the live page:

| Experiment | FPS | Change |
|---|---|---|
| Baseline | 12.3 | — |
| Hide the largest meshes (−50% triangles) | **19.8** | **+61%** |
| Halve render resolution (923×681 → 461×340) | 6.3 → 5.5 | **none** |

CPU time per `renderer.render` call was about 0.4 ms. **The frame is limited by
GPU vertex throughput.** Lowering resolution (adaptive DPR, post taps,
MSAA) can no longer help this device. Only drawing fewer vertices will.

Per-pass breakdown (120 frames):

| Pass | Target | Triangles | Draws | Frequency |
|---|---|---|---|---|
| Main scene | 923×681 + depth | **3.36M** | 136 | every frame |
| Reflection (mirror) | 600×443 | **3.36M** | 134 | ~1 frame in 6 (250 ms cadence) |
| Shadow (ortho) | 388×287 | 47k | 2 | every frame (cheap) |
| Pool / bank | 462×341 | 34k | 1 | 2× per frame |
| Final composite | screen | 2 | 1 | every frame |

- The **reflection pass re-draws the full 3.36M-triangle scene** into a small
  target. That doubles the cost of that frame, which is why p95 (71 ms) is
  ~1.7× the median: this is the visible stutter.
- The new **default camera preset frames both islands completely**, so the
  frustum chunking from earlier rounds culls almost nothing in the hero view.
  The earlier 47 fps figure (Round 6) was measured with the old preset. Part
  of today's drop may come from the framing change (hypothesis, not yet
  A/B-tested).

## 3. Loading

The app runs as one inline classic script that builds all geometry
synchronously (both islands, ~4.2M triangles). The browser cannot paint
anything until that finishes: **2.6 s of blank blue on this machine, and
several times longer on phones**, with no progress feedback. The geometry is
generated from fixed seeds, so it is identical on every visit, yet it is
rebuilt from scratch each time.

## 4. Recommendations (ranked by win ÷ risk)

### Quick wins (small, safe changes)

1. **Paint a loading screen first.** Add a lightweight title/spinner to
   `body.html` and start the bundle after one frame
   (`requestAnimationFrame(() => setTimeout(run))`). The page then shows
   something at ~100 ms instead of 2.6 s. Load time is unchanged, but the
   wait feels much shorter.
2. **Cheaper reflection pass.** Put grass and small planting chunks on a
   separate `Layers` channel that the mirror camera does not render. Blades
   are invisible in a rippled 600 px reflection. Expected effect: the
   reflection frame drops from 3.36M to roughly 1–1.5M triangles, and the
   p95 spikes shrink.
3. **A/B the new hero camera preset** against the old one with the probe. If
   it costs a lot, a slightly tighter zoom lets chunk culling work again.
4. **Stable frame pacing on weak GPUs.** When adaptive DPR sits at its floor
   and the average frame time stays above 25 ms, cap at 30 fps. A steady
   30 fps feels smoother than jitter between 20 and 45 fps, and it reduces
   thermal throttling (the 22 → 6 fps decay seen above).

### Bigger levers (the real path to 60 fps on integrated GPUs)

5. **Vegetation LOD.** Sakura canopies, planting and grass make up most of
   the 3.36M triangles. Use decimated or impostor versions beyond ~25 m, and
   draw grass as an `InstancedMesh` of a few blade shapes instead of baked
   unique triangles. Target: main pass ≤ 1.5M triangles in the hero view.
6. **Cache the generated geometry.** Generation is deterministic, so store the
   typed arrays in IndexedDB or the Cache API, keyed by a build hash. Repeat
   visits would skip the ~2 s build entirely.
7. **Build in a Web Worker.** Generate geometry off the main thread and
   transfer the `ArrayBuffer`s. The page stays responsive and animated while
   loading.
8. **Vertex attribute diet (G18).** Pack `traits`/`pigment` into half/byte
   formats (60 → ~32 B/vertex). Vertex fetch bandwidth is the limit on
   integrated GPUs, so this applies directly.

### Enabler

9. **Recover readable source for the app.** Items 5–8 touch the minified
   `wn`/`Sa`/`hm` code in `app.txt`. Every past round deferred them for
   that reason. De-minifying it into modules (with the geometry checksum
   harness as the safety net) unblocks all of them.

## 5. Already in good shape (keep it)

Single shared garden material, few draw calls, chunked frustum culling,
adaptive DPR with quantized steps, a dead-banded shadow map, instanced fish,
half-resolution pool/reflection on handhelds, a 60 fps cap on phones, weak-GPU
auto-standard tier, no texture downloads, a 258 KB gzip payload, and no
memory leak over time.

## 6. How this was measured

Served the repo root with `python -m http.server`, opened `/?perf=1` in the
Claude desktop browser pane (Chromium, real GPU), and read numbers from
`window.__isle.renderer.info` plus `requestAnimationFrame` deltas. The
per-pass split comes from wrapping `renderer.render`. Headless
`scripts/perf-probe.mjs` falls back to software GL here (500×320 canvas,
8 fps), so its frame times are not representative on this machine.

## 7. Quick wins applied (2026-12-22)

| # | Change | Where | Measured result |
|---|---|---|---|
| 1 | **Loading screen first.** `#loading` title plus a compositor-animated bar. The scene build is deferred until after one presented frame (`requestAnimationFrame → setTimeout`) and fades out on `body[data-ready]` (pure CSS). | `body.html`, `style.css`, `build-isle.py` | First paint **2,600 → 348 ms**, `domInteractive` 2,179 → 118 ms. Total build time unchanged. |
| 2 | **Tier-gated reflection.** On Standard/High, the mirror pass hides the kind-5 chunks (grass blades plus small plants: ferns, flowers). Ultra (and print) keep them in reflections. | `app.txt`: `_rgh()` around the mirror `render` in `Wt` | High: mirror pass 4.59M → **3.36M triangles (−27%)**. Standard default view: no change, because grass is already distance-culled there (0 of 833k visible); the saving applies in close views. Screenshot: trees, house and sakura still reflect normally. |
| 3 | **Camera preset A/B.** | measurement only | Old and new default views both draw ~3.36M triangles at the same fps. The new preset is **not** a cost factor and was kept. |
| 4 | **30 fps pacing.** After 12 s, if rendered frames average 25–45 ms (22–40 fps) over a 4 s window, cap at 30 fps. Every 20 s, lift the cap for 4 s to probe whether the device has recovered. Disabled when `isleConfigure({fps})`/URL fps or capture mode is set. While capped, adaptive DPR judges against a 36 ms budget instead of 18.2 ms. | `app.txt`: `_fp()` in `eg`, thresholds in `Wt` | Engages at ~15 s on this iGPU at Standard (fps ~24–26). It helps most on devices hovering around 30–40 fps. |

Checks: `npm run check:isle` passes (sync, idempotent, `node --check`).
`check:geometry` reports a mismatch that **predates these changes**: the
committed code fails identically, because the baseline was saved before the
Round 6 island-1 chunking (same 4,590,698 triangles, different mesh split).
Re-save with `node scripts/geometry-checksum.mjs --save` once you accept it.

Note on frame rates: fps on this machine varied from ~24 down to ~10 across
the session with identical scenes, which points to thermal/power throttling
of the iGPU. Compare numbers only within one run.

The remaining path to 60 fps is the geometry itself (§4 items 5–9). Trees,
sakura canopies and the house make up the ~3.36M triangles left in the
default view.
