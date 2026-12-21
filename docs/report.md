# Isle of Reverie — Merged Deep Audit: From Diorama to Living World Simulation

> **Scope:** all 22 `src/garden/*.ts` modules + `audio.ts` + keeper GLB binary. **Method:** 6 parallel deep audits + independent verification (typecheck passes; **zero tests in repo**; seeded-layout confirmed).
> **One-line verdict:** Rendering is production-grade; simulation is a presentation layer. Almost every living thing is a stateless function `f(time)` on an authored rail — the keeper is the *only* true agent. Reaching a "real-world-like simulated world" means building a simulation core **underneath** the existing renderers, not adding more shader tricks on top.

## Changelog — post-report changes (current state, 2026-12-20)

The following changes were made **after** this report was written. Where older sections below describe the pre-change state (notably the water plane size, distant islets, and Appendix A screenshot evidence), this changelog supersedes them.

- **Background mountains removed entirely (owner decision).** `src/garden/backdrop.ts` deleted — all ridge rings and the far-shore landmass are gone. Engine wiring removed from `src/garden/engine.ts` (import, creation, per-frame `backdrop.update`, dispose). The scene is now deliberately **two islands on open ocean** with a clean sky-to-water horizon.
- **Distant islets removed.** Section 8 of `src/garden/worldLife.ts` (distant misty pine islets group, incl. the earlier stepped-cylinder and mound versions) deleted, along with its header comment line. No background landmasses remain between the islands and the horizon.
- **Water plane enlarged 4400×4400 → 10000×10000 m** (`src/garden/water.ts:773`, 1×1 segments). The plane now runs past the camera far plane (3600) and fogs fully into the sky-horizon colour, so the horizon is seamless — the hard straight seam and pale mirror band from the pre-fix captures are gone.
- **Noon atmosphere deepened** (`src/garden/config.ts` NOON anchor): `skyHorizon #bcdcf0 → #a9cbe6`, `fogColor #c7dcec → #aecfe2`.
- **Verified:** `npm run typecheck` passes; production build succeeds; headless screenshots at noon / dusk / pavilion close-up (`?clean=1&clock=noon|dusk&weather=clear[&view=pavilion]`) confirm: no mountains, no grey-white mountain reflections in the water, no horizon seam, islands reflecting only themselves near their shores. Dev server: `npm run dev` → http://127.0.0.1:5173/.
- **Superseded statements below:** Part 1 water row (plane size, fixed in place), Part 2.11 (line refs), Part 4 missing-components list ("far shore/tree-line horizon" is now an intentional design choice, not a gap), Appendix A.1/A.2 row 5 (islet/mountain reflections describe the pre-fix state). All other findings (Parts 2, 3, 5, 6, 7, Appendix tasks T1–T10) remain current.

### Implemented since the audit (2026-12-20, second pass — code changes)

Started working through the report one element at a time. Details & acceptance criteria for the interactions live in **Appendix B**.

- **✅ Part 7 quick-win #1 — lily-pad frame-rate bug fixed** (`src/garden/lilies.ts` `update()`): pads were decomposing the previous matrix and accumulating `+=` drift / `*=` tilt with no `dt` (60 Hz ≠ 144 Hz spin). Now composed fresh from `padData` each frame as a bounded `f(time)` sine drift (±5 cm × wind) + per-frame tilt quaternion, matching the estate pad pattern.
- **✅ Part 7 quick-win #2 — per-frame mooring-rope rebuild removed** (`src/garden/keeper.ts` `updateDockRope`): the rope's `TubeGeometry` (10×5) is now built **once** (`dockRopeGeo`, same winding/UV/normal formula as `THREE.TubeGeometry`) and its position + normal buffers are rewritten **in place**; a prow-position dirty check skips the rewrite entirely while the moored sampan is stationary. Scratch vectors/curve hoisted; no per-call geometry allocations/disposals. Typecheck + temp build pass; house-view screenshot confirms the rope renders with no errors.
- **✅ Part 7 quick-win #3 — natural blink & damped smile** (`src/garden/avatarRig.ts`, `keeper.ts:1469`): blink is now a timed envelope — fast close (~55 ms) → short hold (30 ms) → slower open (~160 ms), smoothstep-shaped, with a deterministic ~18 % chance of a quick double-blink (previously it snapped to 1.0 in one frame and decayed exponentially). Smile weight is damped toward `pose.smile` (`1 − exp(−6.5·dt)`) with subtle asymmetry (`mouthSmile` ×0.85, `mouthSmileLeft` = weight, `mouthSmileRight` ×0.88) instead of being applied raw; keeper baseline smile lowered 0.1 → 0.02 so he no longer wears a permanent slight grin. `lerp` import removed from `avatarRig.ts`. Typecheck + temp build pass; 5 s headless CDP smoke run: 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #4 — fauna rescaled to one real-world truth:**
  - **Koi** (`fauna.ts`): `KOI_SCALE = 0.3` on top of per-fish scale 0.85–1.25 → body 0.41–0.51 m (0.59–0.74 m incl. tail), down from 1.7–2.45 m. Swim depth raised to just under the surface (base y −0.095 ± 0.03 bob, half-height ≈ 6 cm), dive −0.12, leap arc 0.92 → 0.50 m, feed rise 0.13 → 0.075 m, orbit speed ×0.62 (`KOI_SPEED`) and tail beat 4.6 → 6.2 rad/s so the smaller fish cruise at a natural pace.
  - **Swans** (`worldLife.ts`): `SWAN_SCALE = 1.7` → body ≈1.26 m (was 0.74 m), head ≈1.1 m above waterline; swan B = 0.88× that. Click proxies enlarged (`engine.ts`: radius 0.85 → 1.15, y 0.3 → 0.55).
  - **Cranes** (`birds.ts`): `CRANE_SCALE = 0.56` → lead wingspan ≈2.3 m (was ≈4.1 m), body ≈1.0 m; formation/altitude untouched.
  - **Water wakes rescaled to match** (`water.ts`): koi V-wake shrunk to ~0.95 m length / 0.05–0.24 m half-width (from 2.2 m / 0.16–0.73 m), swan V-wake grown to ~6.4 m length / 0.24–2.16 m spread (from 4.4 m / 0.18–1.4 m).
  - **Insects get real bodies** (`worldLife.ts`): butterflies now have a slim dark body + two antennae and 0.12 m wingspan (was 0.22 m bodiless planes); dragonflies have FOUR wings (fore/hind per side, hind lagging 0.55 rad), a slender abdomen, thorax, head and two compound eyes, 0.16 m span (was 0.44 m, 2 planes). Flyer animation uses a `wings[]` array; butterfly flap 19 → 24 rad/s.
  - Verified: typecheck + temp build pass; noon home-view screenshot shows realistic cranes, larger swans, appropriately small koi; CDP smoke run 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #5 — water wind unified** (`water.ts`, `engine.ts`): deleted the hardcoded `const vec2 WIND_DIR = vec2(0.357, 0.934)` and added `uniform vec2 uWindDir` (set per frame from `windDirection(time)` via `WaterEnv.windDir`), so wind-sea, capillary bands and the long swell (now `rotv(wd, 0.4)`) all follow the same slow-turning wind vector used by vegetation sway, petal drift and rain. Typecheck + temp build pass; CDP smoke run 0 exceptions / 0 console errors; noon screenshot confirms the water shader compiles and renders normally.
- **✅ Part 7 quick-win #6 — CPU wave-height twin → shared buoyancy for every floater** (`water.ts` + all floating systems):
  - `water.ts` now exports a CPU twin of the shader's `evalWindWaves`: `setWaveField(time, wind, rain, dirX, dirZ)` (engine calls it once per frame right after `evaluateAtmosphere`, using `atmo.wind`, `atmo.rain`, `windDirection(time)` — the same values that drive `uWind/uRain/uWindDir`), `waveHeightAt(x, z)` (zero-mean signed heave in metres; mirrors the swell + 5 wind-sea height octaves exactly, skips slope-only capillary bands; mean removed via `e⁻¹·I0(1)`), `sampleBuoyancy(x, z, fwdX, fwdZ, halfLen, halfBeam, out)` (4-point hull sampling → heave + forward/right slopes) and `sampleFloatSlope(x, z, radius, out)` (heave + world-axis slopes for floating discs).
  - **Sampan** (`keeper.ts`): 4-point hull sampling at (boat.x, boat.z, heading) halfLen 1.9 / halfBeam 0.55 → heave ×0.9 + pitch/roll from `atan(slope)` (clamped ±0.055 / ±0.095 rad); turn-bank, bow-squat and oar-surge terms kept.
  - **Estate skiff** (`estate.ts`): same 4-point sampling (halfLen 1.15 / halfBeam 0.45) replacing its sine bob/roll/pitch; click impulse spring kept.
  - **Swans** (`worldLife.ts`): heave from `waveHeightAt(cx, cz) × 0.9`; **floating paper lanterns**: heave + slope tilt from `sampleFloatSlope`.
  - **Lily pads (all three systems)** (`lilies.ts`, `terrain.ts`, `estate.ts`): heave ×0.8 + tilt from surface slope (`-atan(slopeZ)` on X, `+atan(slopeX)` on Z) instead of independent sines; island-1 pads keep wind lean + drift.
  - **Fishing bobber** (`keeper.ts`, all 3 fishing spots): heave from `waveHeightAt × 1.2` under the bite dip.
  - Verified: typecheck + temp build pass; CDP smoke run 0 exceptions / 0 console errors; noon screenshot shows all floaters sitting correctly at the waterline.
- **✅ Part 7 quick-win #7 — sampan physics: wind drift, real collisions, spring docking** (`keeper.ts`, `worldLife.ts`, `engine.ts`):
  - **Wind drift (comment made true):** `stepBoatPhysics` now adds a steady downwind acceleration `windDirection(envTimeNow) · 0.055 · wind` to the hull velocity (keel drag converts most of it into a slow drift along the wind); `envWind` is captured from `KeeperEnv` each frame. The `boat_drift_fish` state visibly drifts now (≈0.05 m/s at wind 1).
  - **Collisions (position correction + inward-velocity removal, restitution ≈ 0.05):** island ellipses now also kill inward normal velocity along the ellipse normal; both `PIER_RECTS` (estate pier, Island-1 pier, Island-2 back pier — oriented rectangles `[cx, cz, yaw, halfW, len]`, local +z from shore end to open-water end) use `collideBoatWithRect` (world→dock-local, shallowest-axis push-out, world normal velocity kill); the moored estate skiff (`SKIFF_RADIUS 1.35`) and the two swans (`SWAN_RADIUS 0.85`) use `collideBoatWithCircle`. Skiff state is threaded `engine → worldLife.update(..., estate.boatState) → keeper.update(skiffState, swanStates: wakeStates)` (`KeeperEnv` fields added). Hull radius `BOAT_RADIUS 0.82`; berths verify clear of the pier rects (1.72 m berth offset vs 1.64 m keep-out) and the skiff (3.6 m away).
  - **Spring docking (no teleports):** both `dock_glide` and `i1_boat_glide` now stop rowing when within 2.6 m of the berth (or after 8 s) and hand over to `springDockTo(tx, tz, heading, dt)` — critically-damped springs on position (K=9, C=6 → ω=3, ζ=1) and heading (K=12, C=7); the state advances only once the hull has actually settled (`d < 0.14 m`, speed `< 0.08 m/s`, heading error `< 0.08 rad`). The old 14 s timeout teleport snap (and the instant berth snap at `d<0.75/0.85`) is gone.
  - Verified: typecheck + temp build pass; 3-minute live headless run 0 exceptions; **800-second in-page fast-forward sim** of `keeper.update` (24 000 steps @ 1/30 s) completed two full boat trips — departed the estate dock, looped the perimeter (x 47.7 / z 1.3 → x 14.2 / z 12.4), docked exactly at the Island-1 berth (7.47, 8.43), returned and docked at the estate berth (21.14, 3.76) — 0 exceptions.
- **✅ Part 7 quick-win #8 — GLB skeleton measured at load → rig-driven IK & seat offsets + thumbs/clavicles/toes** (`avatarRig.ts`, `keeper.ts`):
  - `avatarRig.ts`: new `RigMetrics` (exported) + `getMetrics()`. After the GLB loads & scales, bone world positions are converted through `root.worldToLocal` and measured: upper/lower arm (L/R), thigh/shin (L/R), shoulder half-width, rest shoulder height, rest hip height. **Measured on the shipped 1.69 m GLB:** upper arm 0.2598 m, forearm 0.2296 m (reach 0.489 m vs the procedural 0.59 m the IK was solving for — hands were over-reaching by ~10 cm), shoulder half-width 0.151 m (vs 0.228), shoulder rest Y 1.368 m, hips rest Y 0.928 m (vs authored 0.848 → the GLB pelvis sat 8 cm above the procedural seat line).
  - `keeper.ts`: `syncRigMetrics()` (runs in `update` until the rig reports metrics) sets `rigArmUpper/rigArmLower`, the IK `shoulderOriginL/R` in torso space (`±shoulderHalfW, 0.02 + (shoulderRestY − hipsRestY)`), and `rigHipsRest`. Rowing `solveArmIK` calls now use `rigArmUpper, rigArmLower`; `applyDampedPose` passes `hipsOffsetY: hips.position.y − rigHipsRest` so the GLB pelvis lands at the authored seat height on the bench/stool/veranda. Procedural fallback constants remain in use until the GLB loads (or if it fails).
  - `avatarRig.ts` joint drive: thumbs now curl/oppose across the palm in `applyFingerCurl` (Thumb1–3, tilted axis) instead of being frozen; clavicles (`LeftShoulder/RightShoulder`) lift slightly with arm elevation in `applyPose`; toe bases (`LeftToeBase/RightToeBase`) bend through toe-off driven by ankle plantar-flexion.
  - Verified: typecheck + temp build pass; in-page GLB metrics probe returned the values above; 800 s keeper fast-forward sim **after the GLB loaded** (rig-driven IK active) 0 exceptions; live 5 s CDP smoke 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #9 — engine-driven ambience, spatial audio, agent-synced crane/bell cues** (`audio.ts`, `engine.ts`, `birds.ts`, `App.tsx`):
  - **`audio.ts`**: added `SoundPos` (world x/y/z), `setListener(px,py,pz,fx,fy,fz)` (writes `AudioListener` position/forward/up with `setTargetAtTime`, legacy fallback), `emit(node, pos, refDist)` which routes through an equal-power `PannerNode` (`distanceModel "inverse"`, refDist 5–24, max 260) when a position is given, else direct to master. All one-shots now accept an optional world position: `drip(strength, pos)`, `stone(pos)`, `chime(gainScale, pos)`, `craneCall(pos)`, `pluck(gain, low, pos)`. `setAmbience(night, wind, warm, rain, snow)` now drives the breeze bed (gain + low-pass opening by wind), the lapping-water gain (grows with wind), the rain hiss (liquid rain + faint snow whisper) and night crickets. `schedule()` no longer fires random crane calls or wind chimes (those are engine-synced now).
  - **`engine.ts`**: `GardenCallbacks` extended — `onWater(strength,x,z)`, `onStone(x,z)`, `onHall(x,y,z,gainScale)`, `onTreeShake(x,z)`, `onCrane(x,y,z)`, `onAmbience(AmbienceInfo)` and `onListener(px,py,pz,fx,fy,fz)`; every call site passes the real world position (click ripple/pebble/boat/swan/herb at the hit point, stone knock at hit point, bells at the pavilion eave, chime at `estate.chimeWorld`, keeper at his position, crane call at `birds.leaderPos`). Engine-driven ambience throttled to ~3×/s after `evaluateAtmosphere` (`night`, normalized `wind`, `rainAmt`, `snowAmt`, `warm = 1 − winter`). Auto crane call every ~20–38 s only while `daylight > 0.3 && rainAmt < 0.3 && snowAmt < 0.35`, spatialized at the real lead crane; wind-blown pavilion bell chime every ~5–11 s when `atmo.wind > 1.45` with gain rising with wind; camera listener pose pushed every frame (`camera.getWorldDirection`).
  - **`birds.ts`**: `BirdsApi.leaderPos` (world position of the lead crane, updated each frame) for spatial calls.
  - **`App.tsx`**: callbacks wired with `sp()` position helper (`audio.drip/stone/chime/pluck/craneCall(…, pos)`, `onAmbience → audio.setAmbience(…)`, `onListener → audio.setListener(…)`); removed the React-side `setWeather` and preset-derived ambience effects and the `rainLevelFor` helper (audio now follows the simulation, including the 90-min auto-weather cycle).
  - Verified: typecheck + temp build pass; in-page audio probe (fresh `GardenAudio`, `start()`, ambience + listener + all spatialized one-shots) returned `ctxState: running`, 0 exceptions; live 5 s CDP smoke 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #10 — prey-aware fishing & egret strike** (`keeper.ts`, `estate.ts`, `worldLife.ts`, `engine.ts`):
  - **Wiring:** engine passes `fauna.koiStates` into `estate.update(…, teaVisible, fauna.koiStates)` and `worldLife.update(…, estate.boatState, fauna.koiStates)` (wildLife forwards them + `attractFish` from its construction opts into the keeper env; engine wires `attractFish: (x,z) => fauna.attractAt(x,z)`). `KeeperEnv` gained `koiStates?: Vector4[]` and `attractFish?: (x,z) => void`. Prey data is one frame stale (estate/worldLife update before fauna) — fine at 60 Hz.
  - **Keeper fishing** (all 3 spots: boat drift-fish, pier, Island-2 dock): new `applyPreyBite(bite, bx, bz, time)` scans the real koi states for the distance `nd` to the bobber, scales `dip/tension/rodBend` by `clamp(1.15 − nd·0.55, 0.06, 1)` (full-strength bite only when a fish is actually at the bait; near-zero when none is near), and every 5 s calls `attractFish(bobber)` when a koi is within 12 m so nearby fish investigate the bait. Without koi data (standalone keeper) the timetable runs unscaled.
  - **Egret** (`estate.ts`): strike now requires a real koi within 2.2 m of the strike point (`ESTATE.x−1.95, ESTATE.z+8.05`) — no prey, no strike (previously a timetable dip at a fixed ripple point). On a landed strike it ripples at the prey's actual position, fires `onKoiScare(x, z, 1.35)` (engine → `fauna.scareAt`, so that koi flees), and takes a 9 s satiation cooldown (`egNextStrikeT`). The neck now tracks the nearest koi within 4.5 m (blended 0.65) before striking. `EstateApi.update` gained trailing `koiStates?`; `createEstate` opts gained `onKoiScare`.
  - Verified: typecheck + temp build pass; in-page probe — egret with a koi parked at the strike point struck **4 times in 60 s** (ripples + scares at the prey position, cooldown respected); keeper+fauna 600 s fast-forward with engine-style wiring produced **25 bait attractions**, 0 exceptions.
- **✅ Part 7 quick-win #11 — diel plant behavior + unified `daylight` night proxy** (`flora.ts`, `blooms.ts`, `lilies.ts`, `birds.ts`, `worldLife.ts`, `estate.ts`, `fauna.ts`, `engine.ts`):
  - **Plants now follow the light.** New shared `uDaylight` uniform in `flora.ts` (set every `flora.update(…, daylight)`): leaf cards fold down at night (`transformed.y × mix(0.68,1,open)`, xz × mix(0.94,1,open) — nyctinastic droop) and grass blades slump (`y × mix(0.8,1,open)`), `open = smoothstep(0.02, 0.4, daylight)`; program cache keys bumped (`isle-leaf-v2`, `isle-grass-v3`). `blooms.update(…, daylight)` threads into `paint()`: `flowerAmt ×= 0.18 + 0.82·smoothstep(0.03, 0.4, daylight)` so tulips/daisies/blossom fold to buds at night; repaint also triggers on `|daylight − lastDaylight| > 0.03`. `lilies.update(…, daylight)` → `paint(…, daylight)`: lotus petals draw inward (`ox/oz × (1−close·0.7)`), lift (`oy × (1+close·0.3)`) and narrow (`sx/sz × (1−close·0.4)`, `sy × (1+close·0.15)`) into a closed bud as `close = 1 − smoothstep(0.03, 0.4, daylight)`; same daylight-delta repaint trigger. (Terrain-ring & estate-cove lotus instances keep their build-time matrices — only Island-1 lotus closes; noted as a follow-up.)
  - **Birds gain winter behavior** (`birds.ts`): `BirdsEnv` now carries `seasonW`; winter weight flies the cranes lower (altitude via `clamp(rain + winter·0.45)`) and ~12 % faster, and the far pair of distant birds is hidden when `winter ≥ 0.65` (migrated away).
  - **Night proxy unified on `daylight`** (was a mix of `lantern`, `1 − daylight`, raw thresholds): swans' `calmRest` and `sleepTuck` now derive from `1 − daylight` / `smoothstep(0.75, 0.15, daylight)` instead of `lantern` (so they tuck at true dusk, not when lanterns happen to brighten); egret strike gate is `daylight > 0.25` (was `lantern < 0.4`) and its tuck is `smoothstep(0.35, 0.12, daylight)` (estate `update` gained a trailing `daylight?` param); koi settle 5 cm deeper at night (`y −= night·0.05`).
  - Engine passes `atmo.daylight` to flora/blooms/lilies/estate and `seasonW` to birds each frame.
  - Verified: typecheck + temp build pass; night screenshot shows tucked/moored swans and settled plants, noon pavilion close-up shows open blooms/full canopies; CDP smoke 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #12 — landed litter → soil tint → spring growth feed** (`fauna.ts`, `terrain.ts`, `estate.ts`, `engine.ts`): petals & leaves now **land and rest** instead of teleport-respawning at ground level — `groundFloorY(x,z)` (Island-1/estate terrain heights, water surface offshore) clamps them, landed particles extend life (+14 s petals / +18 s leaves), creep slowly with the wind, and expose `fauna.getLitterLevel()` (landed fraction of the 170 petal + 110 leaf pool). The engine integrates a slow `litterLevel` (τ≈4 s toward the landed fraction, decaying in spring) that (a) tints both islands' ground vertex colors toward mulch `#6b5136` under the snow layer (`terrain.paint(…, litter)`, `estate.paintSeason(…, litter)`, repaint on |Δlitter| > 0.03), (b) adds a spring growth bonus (`growthEff = growth + litter·0.22·springW`) passed to flora/blooms/lilies/estate, and (c) shortens the long-press regrow replay by up to 33 % (`dur / (1 + litter·0.5)`). The feed gesture half of #12 shipped earlier as Appendix B.1. Verified: typecheck + temp build pass; in-page autumn probe — litter fraction climbs to ~0.43 within 90 s of simulated fall; autumn screenshot shows mulch-tinted ground and resting leaves; CDP smoke 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #13 — waterfall physics: accelerating sheet, flow from wetness/season, winter freeze** (`estate.ts`, `water.ts`, `engine.ts`):
  - **Continuity thinning:** ribbon width scale now `lerp(1.12, 0.62, t)` — the sheet *narrows* as it accelerates downward (was widening 0.55→1.18); launch curve steepened to `pow(t, 2.0)·1.35` (hugs the rock at the lip, flings outward at the base, projectile-like).
  - **Accelerating shader flow:** pattern speed grows with fall distance (`accel = 1.15 + fall·2.3`, second streak layer `1.7 + fall·3.1`, v ∝ √(2gh) stylization) instead of the uniform scroll; alpha scales with flow.
  - **Flow state (`uFlow`, `uFreeze` uniforms):** estate integrates `wfFlow` toward `clamp(0.55 + wetness·0.85 + (1−winter)·0.25) × (1 − winter·0.55)` (τ≈0.8 s) and `wfFreeze` toward `smoothstep(0.55, 0.85, winter)` (τ≈2 s). Frozen: flow time crawls (`×(1−freeze·0.92)`), color mixes to a matte ice sheet carrying the same streaks, alpha becomes a solid sheet.
  - **Plunge mist is ballistic:** ease-out rise `1−exp(−3.2·age)`, wind drift grows with `age²`, particle count gated by flow fraction, opacity ∝ flow × (1−freeze·0.85).
  - **Plunge pool in `water.ts`** now scales with a new `uWaterfallFlow` uniform (`WaterEnv.waterfallFlow`, fed each frame from `estate.waterfallFlow` getter) — foam ring and churn gradient calm to ~12 % when the fall freezes or dries up.
  - Verified: typecheck + temp build pass; CDP smoke 0 exceptions / 0 console errors (shader compiles); summer-rain & winter home/house screenshots render cleanly. Note: the crag sits at the frame edge in the default views, so the freeze/flow change is subtle at this distance — orbit close to the east crag to see it.
- **✅ Part 7 quick-win #14 — particle drag integration + landing states** (`fauna.ts`, `rain.ts`, `engine.ts`): (landing states for petals/leaves shipped in #12; this pass adds the physics underneath.) Petals/leaves now integrate **velocity with air drag** instead of constant-velocity paths: horizontal velocity relaxes toward the wind drift (`k = 1−exp(−1.8·dt)` petals, `1.15·dt` leaves) and vertical velocity relaxes toward a flutter-modulated terminal fall speed (−0.30 m/s petals, −0.52 m/s leaves), so gusts ease in/out and particles accelerate naturally after a tree shake. **Snow** flakes now land on the terrain/water floor (`groundFloorY`), rest briefly (1.2–3 s), then recycle to the sky instead of wrapping at y=0.02 through the ground. **Pavilion eave drips** (`rain.ts`) carry per-drip state (`prevT`, `splashed`): the gravity fall is clamped at the terrain/water surface below each corner, and the first contact per cycle fires `onRipple` (engine → `spawnRipple`) only when the drop actually reaches the water (`floorY ≤ 0.05`), so hill landings stay silent and never spam the 8-slot ripple buffer. Verified: typecheck + temp build pass; winter & rain-pavilion screenshots render cleanly; CDP smoke 0 exceptions / 0 console errors.
- **✅ Part 7 quick-win #15 — reduced-motion keeper, keyboard greeting, first smoke tests** (`keeper.ts`, `worldLife.ts`, `engine.ts`, `App.tsx`, `scripts/smoke.mjs`): `KeeperEnv.reducedMotion` is now threaded engine → `worldLife.update(…, reducedMotion)` → keeper. When set (from the OS `prefers-reduced-motion` matchMedia via `App.tsx` INIT): breathing bob is zeroed, greeting wave amplitude drops 0.22 → 0.07 (`waveAmp` at all 4 wave sites), and `pickNextChore` biases to the seated `tea_break` chore (night/rain rules still win) so the keeper mostly stays parked on the veranda. Keyboard/UI greeting: the `E` key already called `greetKeeper` + chime — now also exposed as `GardenHandle.greet()` and a `__STAGE__.call("greet")` automation action (App actionMap). **Smoke tests added** (`npm run smoke` → `node --experimental-transform-types scripts/smoke.mjs`, first tests in the repo): 21 assertions, all passing — `clamp` bounds, `smoothstep` endpoints/midpoint/monotonicity/reversed edges, `mulberry32` determinism + range, `Rng` stream determinism + range/int bounds, the `growthCurve(g, order)` contract mirrored from `flora.ts`, and the arm-IK law-of-cosines contract mirrored from `keeper.ts solveArmIK` (using the measured GLB arm lengths from #8: near-straight ~0.35 rad at the 98.5 % clamped reach, >0.8 rad bend at half reach). Verified: typecheck + temp build pass; CDP smoke 0 exceptions / 0 console errors.

**Part 7 quick-win backlog (#1–#15) is now fully implemented.** Remaining report work is Appendix A tasks T1–T10 (post-processing pass, unified lighting/ephemeris, roofline height texture, hero reframing priorities already partly addressed by the open-ocean change) and Part 6's simulation-core architecture (P0 foundation: WorldClock/fixed-step/RNG streams; P1: EnvFields + stateful agents).
- **✅ 7 player interactions implemented** (owner-approved; see Appendix B): feed the koi, brush the world, knock bells & lanterns, shake trees & skip pebbles, call the cranes, pet the swan, water the herbs.
  - `fauna.ts`: `attractAt` (koi pellet feed), `shakeAt` (season-aware petal/leaf/snow burst pool, 64 particles).
  - `flora.ts` + `estate.ts`: `setBrush` + new grass-shader brush uniform (pointer bends blades away, springs back).
  - `worldLife.ts`: `disturbAt` (swans paddle away, insects scatter), `petSwan` (neck-turn + habituation; 3 rapid clicks spook), `callKeeperSky`, `waterHerbs`, `herbWorld`.
  - `pavilion.ts`: `ringBells` (eave-bell impulse + decay), `toggleLanterns`; roof clicks ring bells, body click still toggles focus.
  - `estate.ts`: `toggleLanterns` (all estate lanterns/windows/light), `ringChime`, `gardenLanternWorld`, `chimeWorld`; chime swing impulse.
  - `keeper.ts`: `callSky` (wave + upward gaze), `waterHerbs` (herb droplet pool + per-plant perc/grow envelope), `herbWorld`; herb plants animated from `herbPlants` list.
  - `birds.ts`: `callToward(x,z)` — crane flock banks toward the call point and descends for ~6 s fly-by.
  - `engine.ts`: pick proxies for lanterns/chime/herbs; hold-on-water (380 ms) feeds koi; sky click calls cranes; shore-rim stone click skips a pebble (4 bounces × 2 ripple rings = 8 water ripple slots); brush now works over both islands' grass/swans/insects (no longer disabled near shores); callbacks `onTreeShake` + `onCrane` (tree short-click now shakes the canopy instead of cycling the season).
- **✅ Tune after owner feedback — hover no longer scares wildlife; flee motion is smooth:** the hover brush was calling `fauna.scareAt` / `worldLife.disturbAt` on *every* mouse-move tick with the offset applied as an instant positional add re-triggered every 0.16 s (so fauna jumped when the cursor merely passed near them). Fixes: (a) `engine.brush()` now only disturbs fauna on a **deliberate fast swish** (`swish = clamp((speed − 900 px/s) / 1500, 0, 1)`); ordinary cursor travel only bends grass + faint water rings; (b) brush uses the true **ground hit** (`terrain.mesh`, `estate.terrain`) under the cursor, so grass bends at the cursor rather than at a water-plane point behind the island; (c) flee/feed/scatter offsets are **spring-damped integrated states** — koi `fx/fz/fvx/fvz` (`fauna.ts`, K=28 C=9.5), swans `swanFlee[2]` (`worldLife.ts`, K=16 C=6.4), flyers `sx/sz/svx/svz` (K=24 C=8) — so animals glide away and settle back instead of teleporting; koi dive depth, tail beat and heading now use the smoothed displacement; swans steer their heading with the smoothed offset.
  - `App.tsx`: callbacks rewired (`onTreeShake` → pluck; `onCrane` → `audio.craneCall()`); unused `seasonRef` removed. `i18n.ts` hint updated.
- **Runtime verification:** `npm run typecheck` clean; temp production build succeeds; headless Edge CDP interaction test (synthetic pointer events on the live dev server at `?clean=1&clock=noon&weather=clear`): tree shake produced visible petal burst, hold-on-water produced feed rings, swan click produced pet ring, water click ripple — **0 runtime exceptions, 0 console errors**.

---

## Part 1 — Complete inventory of living elements

| Element | Count / source | Motion type today |
|---|---|---|
| **Keeper** (human) | 1 · Wolf3D GLB, 1.69 m, 67 joints, 9,747 verts, **0 animation clips** (`keeper.ts:2670`, `avatarRig.ts`) | Stateful FSM (17 roles, 12 chores), procedural sines, 2-bone arm IK, real boat physics |
| **Tea drinker** (2nd human) | 1 · low-poly seated figure (`worldLife.ts:64-173, 785`) | `f(time)` head sway + sip cycle; fades in/out |
| **Procedural fallback body** | 1 · samue/hakama lathe mannequin (`keeper.ts:513-848`) | Hidden after GLB loads but still *drives* the GLB every frame |
| **Cranes** | 4 (`birds.ts:554`) | `s`-parameter rail + flap/glide FSM; best rig in project (airfoil wings, 6 slotted primaries/wing) |
| **Distant birds** | 5 (`birds.ts:640`) | Two feather blades, elliptical `f(time)` orbits |
| **Koi** | 10 (`fauna.ts:169`) | Fixed ellipses, tail-yaw swim, leap events |
| **Swans** | 2 (`worldLife.ts:810`) | Shared lissajous loop, forage dip, dusk neck-tuck |
| **Egret** | 1 (`estate.ts:1785`) | Rooted; scan/strike/breathe |
| **Butterflies / dragonflies** | 10 / 6 (`worldLife.ts:957`) | Textured planes, figure-8 / hover-dart `f(time)` |
| **Fireflies + dust motes** | 175 points, one shared pool (`fauna.ts:208`) | Sinusoidal wander around anchors |
| **Flora** | ~6,750 grass blades, ~25k foliage instances, willow + 48 fronds, bamboo grove, tulips ×15 beds, daisies ~580, ferns, shrubs, hero pine (`flora.ts`, `blooms.ts`, `estate.ts:1847-2173`) | Shader wind sway, seasonal repaint, manual regrow replay |
| **Aquatic plants** | **3 duplicated systems** (`lilies.ts`, `terrain.ts:541`, `estate.ts:1006`) | Independent sine bobbing; lotus = 9+7+5 petals or bud |
| **Shoreline reeds + cattails** | ~1,400 instances (`worldLife.ts:847-952`) | Wind sway shader |
| **Weather particles** | rain ~2,100 streaks + 135 splashes + 36 eave drips (`rain.ts`); petals 170 / leaves 110 / **snow 1,850** (`fauna.ts`); drift 200 (`drift.ts`) | GPU `f(time)` rain/drift; dt-integrated fauna particles |
| **Water** | 10000×10000 m flat plane, 1×1 segments (`water.ts:773`; enlarged from 4400 — see Changelog); 8 wave octaves, shore-train, caustics, wakes | Normals-only in fragment shader; geometry never moves |
| **Vehicles/props** | Sampan (keeper), moored skiff, 12 floating paper lanterns, bridge, pavilion bells, estate door/noren, tea steam, chimney smoke | Boat: kinematic velocity model; rest: springs/sines |

---

## Part 2 — Element-by-element deep gaps

### 2.1 Human — keeper (`keeper.ts`, `avatarRig.ts`, `sampan.ts`)
- **🔴 Shape/size mismatch (load-bearing):** All poses/IK are authored for the procedural body (thigh 0.41 + shin 0.38 m; arms 0.295+0.295 m, `keeper.ts:580,729`) and copied as raw angles onto the GLB (leg ≈0.90 m, arm ≈0.54 m unscaled). Rowing IK solves reach for a 0.59 m arm → hands miss oar handles by several cm (`1894,1902` vs `sampan.ts:412`); seat offset tuned for the procedural pelvis → GLB figure plausibly floats/clips bench, stool, boat seat.
- **🔴 No leg IK** despite the header claim (`keeper.ts:14-18`): feet are FK euler targets; `hL/hR` sampling only nudges hip height/knee lift (`1643-1675`). On discrete stair treads and the bridge arch feet slide, float, penetrate. Toe bases, thumbs, clavicles, wrists, eye bones — all 67-joint rig, most joints never driven.
- **🔴 Theme amputated on load:** samue, obi, gourd, pouch live only on the hidden procedural torso (`677-714`, hidden at `1408`); shipped character = stock modern RPM outfit + straw hat. Only hat/cape/hand props migrate to GLB sockets (`1071-1091`).
- **Animation:** 100% single-frequency sines + damped targets. Blink snaps shut instantly (`avatarRig.ts:326`); smile pops 0.1→0.9 in one frame, baseline 0.1 = permanent grin while rowing/working; only 6 morphs exist (blink×2, smile×3, eyesClosed unused); gaze is head-only (no eye bones — pupils are textured); breath amplitude ~0.9° is invisible at garden distance; no anticipation/follow-through; skinned hair/clothes rigid; hat rigid to head (no lag/spring — the sampan lantern at `sampan.ts:509-516` shows the pattern exists elsewhere).
- **Contact/interaction:** IK only for rowing. Broom, two-handed rod, ladle, firewood cradle, cup-to-mouth, door handle are all FK guesses; left hand never grips; grip curl is binary 0.85/0.12 identical for every prop, thumbs excluded → mitten grips. No counter-roll vs hull — buttocks break contact as boat rolls. Cast-off reverses physics with no reverse stroke. Boarding = linear lerp + fixed hop, gunwale likely clipped. Sweeping = stationary yaw oscillation, feet pivoting.
- **Behavior:** deterministic round-robin chores, fixed durations, weather re-plans only at chore boundaries (rain mid-fishing just pops the cape on, `1789`); dock-glide timeout **snap-teleports boat** (`2058,2248`); house entry slides without walk cycle, pops invisible mid-doorway; fragile `fullRoute.slice(5)` chaining (`2552`).
- **Materials:** `env.wetness` declared (`:36`) but **never read** — rain/snow never affect keeper clothes/skin; cape pops rigidly at threshold; props teleport into hands at state changes; fishing line = invisible 1 px line.
- **Perf bug:** mooring rope allocs a **new TubeGeometry every frame** while ashore (`492-511`); GLB meshes `frustumCulled=false`; forced `updateMatrixWorld(true)` + matrix clones while rowing; per-frame `new Vector3` in lantern checks.
- **Accessibility:** greeting is pointer-only; `prefers-reduced-motion` never reaches `KeeperEnv` — keeper patrols forever, no calm mode. Click proxy works even when keeper is invisibly inside the house (greeting through walls).

### 2.2 Human — tea drinker (`worldLife.ts:64-173,1181-1194`)
Sphere head, **no eyes/mouth/ears detail beyond ear spheres**, joined hair cap + bun; crossed-leg base is one scaled sphere (no leg articulation); left arm fully static, only right-arm sip animated; scale 0.92; **fades out of existence** in rain/at night (`:1182`) instead of coming indoors; no blink/breath/gaze; sips on a timetable; only reacts to keeper joining tea.

### 2.3 Cranes (`birds.ts`) — the gold standard, still flawed
- **Size:** wingspan ≈4.1 m vs. real 2.0–2.4 m (1.7× oversized). Body ~1.8 m.
- **Motion:** flap bursts 3–6 strokes, 3.6–8 s glides, forced flapping when `rain>0.35`, wrist lag, banking from path curvature — genuinely good. But: eternal soaring rail — **no landing, takeoff, wading, perching**; "roost" = fade + translate (`735-747`) and the flock clock freezes all night, resuming mid-pose at dawn; formation is rigid offsets + sine weave, never reacts to each other/weather/player; fingers flex on one axis only; legs rigid cylinders; neck/head baked into loft (no independent motion); wind = scalar speed only.
- **Materials:** custom feather shader (wrap diffuse, rim, translucency) — best in project. Night fade is smooth ✓.

### 2.4 Distant birds (`birds.ts:640-674,844-859`)
Two bare feather-blade planes — no body/head/tail/legs. **Bug:** `distantMat` created without `fade:true` (`366`) so it ignores shared `uFade` despite the `:54` comment claiming otherwise → pop-out at night while cranes dissolve. Zero weather input; fly through rain unchanged.

### 2.5 Koi (`fauna.ts`) — worst scale error in the scene 🔴
- **Inverted hierarchy:** total length **1.7–2.45 m** (1.36 m body × scale 0.85–1.25) vs. swan body 0.74 m, egret ~1 m. Koi are the pond's largest animals after cranes — 2–3× real size.
- **Shape:** deformed sphere + flat triangle fins; **no eyes, mouth, gills, barbels, pelvic/anal fins**; pectorals yaw fore-aft instead of flapping; one palette for all 10; depth locked at y ≈ −0.22 ± 0.05 forever.
- **Motion/behavior:** two perimeter ellipses only — never enter lily shallows, never shoal (6 fish on near-identical ellipses, zero neighbour interaction), never surface-feed, never hide; keep circling in snow season (only leap is snow-gated, `:433`); burst-and-glide modulates tail frequency but ellipse speed barely changes. Scare = additive positional offset that **snaps back** when the 1.4 s scare expires (no integrated velocity). Boat-speed not passed to fauna → moored sampan permanently excludes a 3.6 m bubble; slow drift = fast approach.

### 2.6 Swans (`worldLife.ts:210-260,1194-1236`)
- **Size:** body 0.74 m vs. real 1.25–1.6 m; swan B is a shrunk adult (0.88×), not a cygnet — no juvenile proportions anywhere.
- **Shape:** sphere body, folded-wing **spheres** (not feathered surfaces), tube neck, cone bill; no eyes, feet, primary feathers; flat materials (no feather shader, unlike cranes).
- **Behavior bugs:** heading computed from un-blended ellipse derivative (`1216-1218`) → dozing swans slowly rotate in place; spook "flap" rotates wing spheres about their centers — **no takeoff despite comments promising flight** (`:34,1194`); spook just speeds up along same loop instead of fleeing direction; pair phase-locked 0.62 rad forever, never interacts (no following/calling/spacing); forage dip is a timetable (`1225-1229`), not prey-seeking; no paddling feet/body roll.

### 2.7 Egret (`estate.ts:1785-1812,2438-2459`)
Rooted to one boulder forever; **no wings, tail, eyes, or toes — egg on sticks**. Best vision model in project (tracks sampan 9.5→4.2 m, neck clamp) but alert only cranes neck — never flushes into flight. Strike is a timetable (`time*0.14%1`, `:2444`) at a **hard-coded ripple point** (`:2449`), ignores actual koi positions even though fauna exports them. No rain/wind/season response; not clickable.

### 2.8 Butterflies & dragonflies (`worldLife.ts:957-1016,1265-1293`)
- Butterflies: 22 cm span (real: 3–9 cm), one unlit plane per wing, **no body/head/antennae/legs**; "rest" is mid-air hover-shrink, never lands on a flower; hard visibility cliff (`bfVis≤0.14`, `:1263`) pops whole population in moderate rain.
- Dragonflies: 44 cm span, **2 wings instead of 4**, no abdomen/thorax/eyes — two rectangles, all identical teal; stored speed `sp` never used (`1267` fixed cycle); hover heading snaps toward next dart point; no skimming, perching, oviposition, or prey targeting.
- Neither reacts to camera, boat, shadow, or clicks — you can fly through them.

### 2.9 Fireflies / motes (`fauna.ts:208-265,511-537`)
175 points; 120 anchors scattered to y=10.5 m (canopy-height fireflies). Dual-purpose pool: faint points (opacity floor 0.02) persist in heavy rain/snow/winter. No bodies/wings, no landing, no synchronous flash patterns (phase term misused as 0–1 cycle offset, `:527`), flower/petal attraction absent.

### 2.10 Plants & vegetation (`flora.ts`, `blooms.ts`, `estate.ts` flora, `lilies.ts`)
- **Static skeleton:** trunks, branches, rocks never move; only leaf cards sway in shader. Bamboo (`estate.ts:1985`) is the only trunk-level wind motion. Leaves cast **no shadows** (`flora.ts:461,478`) → no canopy dapple.
- **Attachment bugs:** lotus blooms set once in `paint()` at fixed height while pads bob per-frame → blooms detach up to ~2 cm + tilt (`lotus.ts:100`, `lilies.ts:272-319`); tulip/daisy heads use sway weight 1.0 while stems bend by y² → heads slide off stem tips (`blooms.ts:29,474`).
- **Three pad systems, three recipes** (Island-1 `lilies.ts:305-319`, terrain ring `terrain.ts:588-596`, estate `estate.ts:2461-2473`) — none samples the water. 🔴 **Bug:** Island-1 loop accumulates `_q.multiply(tiltQ)` and `+=` drift without `dt` (`lilies.ts:305-319`) → frame-rate-dependent spin/drift (60 Hz ≠ 144 Hz).
- **Phenology is species-blind:** one shared `flowerAmt` (tulips bloom 32% in autumn, `blooms.ts:605`); terrain/estate lotus rings stay visible all winter (frost-recolour only, `terrain.ts:597`, `lotus.ts:149`); pads never shrink in winter. No bud→bloom→fruit→seed→senescence stages, no cohorts ageing/dying/reseeding — `growth` is a single global 9.5 s regrow replay on long-press (`engine.ts:449,790`). Decay = scale-to-zero; falling leaves vanish at y=0.3 (`drift.ts:56`) instead of landing as litter. Herb beds: keeper waters with ladle droplets that change **no state** (`keeper.ts:2377-2385`).
- **Duplication:** identical `growthCurve` copied 4× (`flora.ts:627`, `blooms.ts:575`, `estate.ts:2184`, `lilies.ts:237`); wind-sway GLSL injected copy-pasted ≥7 times with different constants; estate re-implements terrain/rock/flora/lotus wholesale (≈2,550 lines).

### 2.11 Water (`water.ts`, 972 lines — most elaborate system)
- **🔴 Flat geometry, normals-only:** 1×1 plane (10000×10000 m since the post-report enlargement — see Changelog), vertex shader passes y=0 (`773`; `64-74`). Waves exist only as fragment-shader normal perturbation (8 octaves, LEAN variance, shore-train with Green's-law shoaling/breaking cap, caustics, Beer–Lambert — physically literate shading, but **display-only**).
- **🔴 Nothing samples it:** no JS wave-height function exists. Sampan bob (`keeper.ts:1799`), skiff (`estate.ts:2425`), swans (`worldLife.ts:1222`), pads, floating lanterns, bobber — five independent sine recipes, mutually uncorrelated; crests pass through hulls. Depth is fabricated (`clamp(shoreDist*4.8,0,3.2)`, `:576`).
- **🔴 Wind disagreement:** water `WIND_DIR=(0.357,0.934)` hardcoded (`111`); every other system uses shared slowly-turning `windDirection()` (`config.ts:206`). Waves and vegetation routinely disagree.
- Wakes rigidly attached to boats (`uBoats[4]` = pos+heading only) — no history, persistence, or displacement; Kelvin angle ~19.5° is right but transverse wavelength fixed, not `λ∝v²/g`; click ripples fixed 1.65 m/s regardless of depth (`358`). Caps: `MAX_KOI=10`, `MAX_BOATS=4`, `MAX_RIPPLES=8` — 11th koi silently loses its wake.
- Frequencies not dispersion-consistent (ω²≠gk); lake level fixed y=0 — rain adds ripples, never volume; no evaporation, flood pulse, mudflat, ice.

### 2.12 Boats & ropes (`keeper.ts:1215-1298`, `sampan.ts`, `estate.ts`)
- **Best physics in project:** anisotropic keel drag (`exp(-0.98dt)` fwd / `exp(-7.6dt)` lat), PD steering, thrust only on power stroke. **But:** no mass/inertia — thrust modifies velocity directly; yaw is damped servo, not torque; **no wind force** (comment at `1268` claims wind drift; code adds none — `stepBoatPhysics` doesn't even receive wind); no quadratic drag, no current.
- **Collisions:** one positional ellipse push vs islands only. ⚠️ Comment promises skiff collision — absent. No collision with docks, bridge abutments, rocks, moored skiff, swans, lanterns, pads (avoidance is one-way: animals flee boat, boat passes through them). Docking = teleport snap / 14 s timeout snap (`2058,2248`). Waypoint switch at `dist<2.2` cuts corners by construction.
- **Mooring:** fixed-sag Catmull-Rom tubes, sag constant regardless of span/tension/wind, rope exerts no force on boat, length unconstrained. Fishing line better (tension sag) but tension is timetable, not fish-driven.

### 2.13 Particles: rain / snow / petals / leaves / drift (`rain.ts`, `fauna.ts:544-600`, `drift.ts`)
- Rain: GPU toroidal `f(time)`, per-instance constant speed 15–32 m/s, **no gravity integration**; splash crowns uncoupled from actual drops (independent pool, re-jittered ±2 m/cycle); rain fades at y<1.1 over land instead of splashing roofs/ground; eave drips are gravity-shaped (`0.5·9.8·t²`) but normalized-periodic, land with no splash/ripple.
- Petals/leaves: dt-integrated positions but velocities never updated (no gravity, no drag toward wind); flutter is sine added to position; **fall through terrain/roofs/water to y≈0.04 then teleport-respawn** — no landing, floating, or litter accumulation. Snow wraps at y<0.02 regardless of terrain; snowfall never feeds snow-depth painting.
- Drift: pure `f(time)` shader; fall speed scales with wind *inside* `fract(t·speed)` → wind change retroactively teleports particles. Rain GPU form has same flaw (`seed+vel·uTime`, `rain.ts:187`).
- Fauna particle updates **freeze entirely** when season weight ≤0.01 (`fauna.ts:547`) — state resumes stale; drift keeps cycling invisibly. Inconsistent.

### 2.14 Wind, waterfall, terrain, architecture
- **Wind:** single global vector (±19°, ~126 s period) + scalar speed (`config.ts:554`). Spatial variation is phase-only in shaders (`dot(origin,windDir)`). No gust field, height profile, turbulence beyond 2 sines, or sheltering — leaf under pavilion eaves sways like exposed shore. Rain has its own gust formula (`rain.ts:503`); foreground framing leaves (`foreground.ts:141`) ignore wind, season, and darkness entirely (permanently dark-green 2D sprites).
- **Waterfall** (`estate.ts:888-964`): fixed pre-curved ribbon that **widens downward** (real falls thin as they accelerate), constant scroll speed (real: v=√(2gh)), constant flow in drought/winter, no ice response, plunge ring a foam decal (`water.ts:600`), mist rises at constant velocity via `fract` popping. **No stream exists** — waterfall has no source channel.
- **Terrain/architecture:** static, vertex-colour only (no soil texture anywhere; "moss" is paint). Pavilion roof gets **no snow** (estate roof does). ~80–90 individual rock meshes per island; architecture = hundreds of individual `box()` meshes, each allocating new geometry (`estate.ts:603-620`).

### 2.15 Audio (`src/audio.ts`, 331 lines) — strictly one-way 🔴
- Beds (wind/water/rain/cricket) are constants; gain never follows sim wind/rain/boat speed — `setAmbience` wind value gates only chime probability (`audio.ts:169-192`). Driven from React by *preset name*, not engine state: auto-weather constant 0.25 (`App.tsx:116`) while engine auto-schedule varies; re-sent only on UI change, never on the 90-min cycle (`config.ts:58-73`). Winter ×0.28 even during engine snowfall.
- **No spatial audio** — no `PannerNode`/`AudioListener` in project; estate boat 40 m away sounds identical to pavilion; crane call fires by probability (`:191`), can play when cranes are faded out, never pans with flock. Karplus-Strong pluck string is a genuine waveguide sim — triggered randomly, not by events.
- **Most visible splashes are silent:** koi breach, oar dips, bobber bites, egret strike, swan spook, eave drips, waterfall — ripples only, never audio. Bells swing visually on independent formulas, unsynced with `chime()`; hall click rings chime in dead calm.
- **Fauna sonification absent:** no cicada, no frog, no birdsong; cricket = one 4150 Hz oscillator, fixed pitch all night. Crane wingbeats/swan flap silent. Pausing the scene does **not** pause audio (independent clock).

---

## Part 3 — Cross-cutting simulation gaps

### 3.1 Time, determinism, integration
- **Three clocks, no world clock:** `time+=dt` epoch (`engine.ts:797`); `hourCur` exponentially damped toward UI goal (`800`); wall-clock local hour re-read every second (`App.tsx:364`) — auto-weather is a function of *when you open the page*, not world state. "Night" preset at real noon still gets midday shower schedule. Season is UI state blended over ~1 s; no autonomous year, no degree-days, no lifecycle aging anywhere. Pause freezes sim `time` but wall hour keeps moving underneath.
- **No fixed timestep, no timescale:** single variable-dt Euler, clamped ≤0.05 (`940`) → under lag, integrators slow-motion while `f(time)` systems jump; boat min-clamps dt to [0.008,0.05] (`keeper.ts:1223`) → runs ~16% fast at 144 Hz. Frame-rate-dependent bugs confirmed (§2.10 lily pads; sampan lantern spring explicit-Euler `sampan.ts:512`).
- **Determinism half-built:** layout seeded per-module (13 fixed seeds), but `Rng` state trapped in closure (no get/set → no snapshot/rewind); runtime spawns consume shared streams in frame-dependent order; `birds.ts`/`keeper.ts` use no Rng at all (sin timers); audio uses `Math.random` + wall timers. Runs are not replayable. Persistence = UI prefs only (localStorage `App.tsx:386`); reload resets world to t=0, keeper to chore #1.
- **Diel behavior is proxy soup:** fauna uses `1-daylight`, bugs use `daylight`, swans/egret use `lantern`, keeper-sleep uses `daylight<0.2` — thresholds fire at different perceived times. Koi have **zero** day/night behavior; plants have no hour input at all (flowers open at night, lotus never closes — no nyctinasty); birds ignore season; keeper night logic runs only at chore boundaries (mid-cruise keeper rows through dark). Winter: only precip type flips to snow — lake never freezes, koi/swans/pads behave as open water.

### 3.2 Senses & reactions — there is no senses model
No shared perception: vision cones absent (all checks omnidirectional; egret neck-clamp is the lone exception), hearing absent (clicks only affect the exact proxy clicked), smell fully absent (tea steam/incense/herbs are props nothing orients to), shadow sense absent (crane shadow doesn't dive koi; nothing perceives moving shadow). Camera proximity never triggers anything — orbit range 40–248 m means focus/zoom is free stealth; keeper is the *only* agent aware of camera, and only inside greet branches. No vigilance, habituation, or sensitization anywhere — every stimulus is eternally novel. Only reactions: water-click→koi scare, boat-proximity pushes, swan click-spook. Stone knock doesn't startle anything; egret ignores knock beside it; swan ignores nearby splash (only direct proxy-click spooks it).

### 3.3 Food web & ecological couplings — map of what's wired vs missing
**Wired (real loops):** sampan→koi scatter/swan avoidance/egret alert; keeper lantern rounds→world light boosts (strongest loop); keeper↔tea-drinker nod; canopy sources→petal spawns; wetness→materials only.
**Decoupled (HIGH):** 🔴 keeper fishing bite is a 16.5 s timetable (`keeper.ts:1004`) — bites tug with no fish near, koi swim through bobber; catch never resolves, basket empty forever. 🔴 Egret strikes fixed point, koi metres away don't dive. 🔴 Dragonflies hunt nothing (deterministic dart endpoints never target breaches/ripples). 🔴 Pollination: butterflies rest at random box centres, never on actual flowers (flower positions aren't even exported); no bees, pollen, fruit-set, seed. 🔴 Leaf litter: falls, teleports, never accumulates → no soil enrichment/nutrient loop. No koi feeding (click always scares — anti-feeding semantics); petals landing on koi paths never attract. Swan forage dip stirs nothing; swan↔koi share channel with zero mutual reaction. Crane shadow→prey absent. Lantern→moth→frog/bat chain absent (no moth/frog/bat agents).

### 3.4 User interaction as physics
Asymmetries everywhere: keyboard `B` boat-poke omits `scareAt` that pointer poke has (`engine.ts:700` vs `479`); mouse-brush ripples are silent and scare nothing, clicks do both; moving sampan has **no click proxy at all** (only moored skiff does); keeper proxy ungated by visibility (greet through walls); stone click = knock sound, no scare/dust/keeper glance; tree click flips **global season** (animals don't react to world season-flipping); long-press regrows entire garden coherently; grass/flowers don't bend to pointer; lanterns can't be lit/extinguished by click; pavilion bells don't swing from click; touch users get no brush (drag=orbit). Missing verbs: feed (pellet→attraction), stroke swan (gradient+habituation), shake tree (petal burst from existing spawners), throw stone (projectile ripple trail), water plants, knock bell (impulse+synced chime), call cranes.

### 3.5 Performance at scale
Reflection pass renders **entire scene twice per frame** at 0.38–0.8× res (`engine.ts:896`, `water.ts:893`) + shadow re-render on every sun-direction change (4-decimal compare → essentially every frame during hour transitions). ~338 individual `new THREE.Mesh` sites; each crane ≈25 meshes, each koi ≈5 with unique geometry; `frustumCulled=false` at ~36 sites. Break order at 10× agents: **draw calls explode first**, then wake caps truncate silently, then O(N²) the moment flocking/perception is added without spatial index, then buffer uploads, then forward-renderer point lights (~13 today, +1/lantern). No distance LOD or tick-rate staggering; agent counts baked into literals (`koiParams`, `craneSpecs`, `bfCount=16`) with no spawn/despawn API — adding an agent today = new module + engine wiring + hand-synced pick proxy + wake-cap check.

---

## Part 4 — Reality-systems checklist (what "real world" requires vs today)

| Reality system | Today | Missing to simulate |
|---|---|---|
| Hydrology | Rain ripples, waterfall decal | Water level (rain−evap−outflow), currents, inflow stream, soil drainage, ice field |
| Atmosphere | Global wind scalar+direction, `WeatherVec` {mist,drizzle,rain,gust} | Temperature/humidity/pressure/precip-rate, spatial gust field + sheltering, height profile |
| Soil/substrate | Vertex paint only | Moisture/nutrient/snow-depth fields, litter layer, decomposers/fungi |
| Phenology | Season palette blending | Degree-day clock per plant: bud→bloom→fruit→litter→seed→dormancy; nyctinasty (night closing) |
| Tier-0 ecology | Pads/lotus/reeds as decoration | Submerged plants, algae/duckweed, gravel zones, periphyton |
| Ethology | Rails + 3 distance pushes | Needs (energy/rest/hydration), perception (sight cone/hearing/smell/shadow), steering (seek/flee/wander/boids), habituation, lifecycle |
| Food web | Lantern loop only | Predator↔prey targeting (egret/kingfisher→fish, dragonfly→insects), pollinators→flowers→fruit→seed-eaters, detritus loop |
| Acoustics | One-way generative beds | Positioned sources, event-triggered calls synchronized to agents (wingbeat, strike, drip), fauna chorus (cicada/frog/birdsong) |
| Optics/light ecology | 4-anchor color atmosphere | PAR/shade field plants actually respond to; unified `daylight` proxy for all diel behavior |
| ⏰ Time | UI targets + wall clock | Autonomous WorldClock (day/season/year advance), timescale, fixed-step, seeded replay, snapshot persistence |

**Species/agents completely missing** (habitat-priority order): 🐸 frogs + tadpoles (#1 pond animal — egret's natural prey) · pond turtle · small fish community (medaka schools, fry in shallows) · water striders · snails · **bees** (only pollinator that visits flowers) · moths at lanterns · ducks (dabbling pair) · kingfisher · songbirds in shrubs · owl · bats · mobile grey heron · damselflies, beetles, mantis, newt · cat as resident. *Not* recommended: deer (12–15 m islands can't support them).

**Environment components missing:** lake ice + frozen waterfall + icicle thaw · water-level dynamics/mudflat · inflow stream, puddles, runoff · soil/litter/compost · submerged vegetation · ~~far shore/tree-line horizon~~ (intentionally removed — open-ocean horizon by owner decision, see Changelog) · dawn radiation-mist banks, dew · canopy strata, vines, deadwood/snags, cavities · wind-pollen clouds, seed dispersal · sound/mic reactivity · gardening verbs (plant/prune/rake/feed).

---

## Part 5 — ⚠️ Load-bearing comment-vs-code discrepancies (fix or delete the comments)

1. `keeper.ts:14-18` claims "2-point Foot IK" — implementation is FK + hip-drop nudge. **No foot is ever solved or planted.**
2. `keeper.ts:1268` claims open-water wind drift on boat — `stepBoatPhysics` receives no wind; term absent.
3. `keeper.ts:1279` comment promises skiff collision — loop contains islands only.
4. `worldLife.ts:34,1194` comments promise swan flight on spook — only wing-sphere rotation; no takeoff.
5. `birds.ts:54` claims distant birds share fade uniform — `distantMat` lacks `fade:true` (`366`); they pop.
6. `fauna.ts:519` "wander" is a sine offset; `drift.ts:126` delegates source-driven particles to fauna, which doesn't do canopy-sourced emission either.

---

## Part 6 — Target architecture: simulation core under the renderers

**Principle:** invert control. Today visuals own behavior; target: a deterministic fixed-step **sim core** owns all state, existing modules become **views**. Keep authored rails as *wander targets* initially (art direction must not regress).

```
src/sim/
  clock.ts        WorldClock {simSeconds, day, yearDay, timeScale} + fixed-step accumulator
  rng.ts          mulberry32 streams: get/set state, fork(name) per system/agent
  weather.ts      WeatherState machine stepped by clock (temp, humidity, precipRate, wind…)
  fields.ts       EnvFields grids @1–4 Hz: wind(x,z,t) w/ shelter mask · water{level,temp,current,ice}
                  soil{moisture,nutrient,snow,litter} · light{PAR} — sample(x,z,out)/step(dt)
  terrainField.ts ONE heightAt/walkHeightAt/canPlant/roads + structures registry (merges
                  islandHeight + estateHeight + surfaceHeightAt)
  spatial.ts      uniform-grid hash: queryRadius — perception + steering neighbours
  steering.ts     seek/arrive/flee/pursue/wander/separation/alignment/cohesion/obstacle
  agents.ts       Agent pool {pos,vel,heading,needs{energy,rest,health,social},action,memory,rng}
                  utility scorer per role + hysteresis (replaces round-robin chores)
  vegetation.ts   ONE PlantRec system {pos,def,age,health,phase} — absorbs flora/blooms/lilies×3;
                  phenology from degree-days; lotus/pads placed by water-depth samples
  events.ts       typed queue (Ripple/Splash/Scare/Call…) — replaces 3 ripple callbacks + direct calls
  snapshot.ts     serialize {seed,rng,clock,fields,agents,plants} → localStorage/IDB
src/view/         existing renderers consume sim records (waterHeightAt CPU twin feeds all floaters)
```

**Migration order:**
- **P0 foundation (zero visual change):** ① WorldClock + fixed-step accumulator (120 Hz sim substeps for boat/springs/particles) + `timeScale` in `GardenHandle`; remove boat min-dt clamp. ② Seeded RNG streams threaded from a master `seed` in `GardenOptions`. ③ System registry `step(ctx,dt)` replacing 9–10-arg positional fan-outs; event queue for all interactions; disturbance bus (`emitDisturbance(x,z,strength,channel)` → koi/swan/egret/bugs/keeper + spatial audio) — kills 5 interaction asymmetries at once. ④ De-duplicate: one `growthCurve`, one lake-plant system, one sway injector, TerrainField unification.
- **P1 living core:** ⑤ EnvFields v1 (64×64 grid: advected wind field w/ pavilion/house/canopy shelter masks; soil moisture disaggregating today's global `wetness`; water level/temp/ice integrals; CPU `sampleWaveHeight` mirroring `water.ts:197-217` constants → buoyancy for sampan/skiff/swans/pads/lanterns/bobber). ⑥ Stateful agents: koi/swans/cranes/flyers get steering + needs; scare becomes velocity; crane formation = follow-leader + boids via spatial hash; keeper chores → utility actions on roadmap graph from `VILLAGE_ROADS`. Pool wake buffers sized by population (kill `MAX_KOI=10` caps). ⑦ Perception ticks staggered per agent; prey-aware fishing/egret via existing `koiStates`; snapshot/restore.
- **P2 scale & life:** ⑧ Agent LOD tiers (near rig / mid instanced 5 Hz / far shader impostor from sim state — today's `f(time)` GPU tricks survive as far-LOD views), chunked instancing to restore culling, reflection at reduced rate, point-light pooling. ⑨ Autonomous calendar: UI becomes override/scrub; per-plant degree-day phenology + reproduction; animal needs economy from fields; ice/snowpack fields; optional Web Worker for field stepping.

**Risks:** stateful steering can regress the authored look if rails aren't kept as targets; damped animations must be re-based to fixed dt in P0; determinism breaks if any view keeps `Math.random`.

---

## Part 7 — Quick-win backlog (do these first, no architecture change)

| # | Fix | Where | Effort |
|---|---|---|---|
| 1 | Fix lily-pad frame-rate bug (pure `f(time)` from base pose) | `lilies.ts:305-319` | XS |
| 2 | Stop per-frame rope TubeGeometry rebuild (10 Hz or fat-line) | `keeper.ts:492-511` | S |
| 3 | Blink curve + damped smile, baseline 0.1→0.02 | `avatarRig.ts:325-335` | XS |
| 4 | **Rescale fauna to one truth:** koi body ≤0.5 m, swan ~1.3 m, crane span ~2.3 m, insects get bodies (4 wings dragonfly, antennae butterfly) | `fauna.ts:62-180`, `worldLife.ts:210-260,957-1016`, `birds.ts:434-525` | S–M |
| 5 | Unify water wind: pass `windDirection(time)` as uniform, delete `WIND_DIR` | `water.ts:111` ← `engine.ts:869` side | S |
| 6 | CPU `sampleWaveHeight` → buoyancy for all floaters (4-point hull sampling) | `water.ts:197-217` → `keeper.ts:1799`, `estate.ts:2425`, `worldLife.ts:1222` | M |
| 7 | Boat wind force (make comment true) + spring docking (kill teleports) + dock/skiff collision | `keeper.ts:1215-1298,2058,2248` | M |
| 8 | Measure GLB bones at load → IK lengths/seat offsets from real rig; drive thumbs/toes/clavicles | `keeper.ts:729,1316,1894`, `avatarRig.ts:62,264` | M |
| 9 | Ambience callback from engine (`atmo` after `evaluateAtmosphere`) + `PannerNode` listener from camera + sync crane call/bells to actual agents | `engine.ts:810`, `audio.ts:159-196` | M |
| 10 | Pass `koiStates` to keeper fishing + egret strike (prey-aware, 1-frame lag OK) | `fauna.ts:508` → `KeeperEnv`, `estate.ts:2338` | S |
| 11 | Diel plants: `daylight` into flora/blooms/lilies paint (lotus closes at night); `seasonW` into birds; unify night proxy on `daylight` | `flora.ts:30`, `birds.ts:20` | S |
| 12 | Feed gesture (pellet→koi attraction ~6 s) + landed litter tinting soil/feeding spring growth | `fauna.ts`, `engine.ts:813` growth channel | S–M |
| 13 | Waterfall: accelerating scroll + continuity thinning + `uFlow` from wetness/season, freeze in deep winter | `estate.ts:892-937`, `water.ts:600` | S |
| 14 | Particle landing states (terrain/water clamp, float, rest) + drag integration `v+=((wind−v)k+g)dt` | `fauna.ts:547-600`, `rain.ts:544-559` | S–M |
| 15 | Accessibility: `reducedMotion` through `KeeperEnv`; keyboard "say hello"; add first smoke tests (rig math, growth curve) | `keeper.ts:29`, `engine.ts:492` | S |

**Bottom line:** This garden already simulates *light and color* beautifully and *life* barely. The path to a real living world is: fix the measurable lies (scales, IK, wind, teleports) → add the missing fields (wind/water/soil/ice as queryable grids) → convert rails to stateful agents with perception and needs, keeping today's gorgeous shaders as the far-LOD view. Do P0 + quick-wins 1–5 and the world already feels honest; P1 is where it starts to feel *alive*.

---

# APPENDIX A — Reference Comparison: guizang-isle.op7418.chatgpt.site vs this project

> **For the implementing agent:** This appendix is your work order. The reference site (浮生一隅 by 歸藏, https://guizang-isle.op7418.chatgpt.site/) is the art-direction target this project re-implements. It is a 683 KB single-file build: Three.js + cosinekitty Astronomy ephemeris library + app code containing **22 hand-written GLSL shaders**. Analysis below is from inspecting that bundle's shader sources/uniform names and from headless screenshots of both sites at 1600×900 (reference: night, local clock; this project: `docs/` build, `?clean=1`, late dusk — sky *color* differs due to capture time, all structural defects are time-independent).

## A.1 Screenshot evidence (what to look for)

- **Reference:** single pavilion island fills frame diagonally; deep-blue night water with soft mist bands over the surface; pavilion reflected wavily in lake; blurred foreground leaves frame bottom corners (real DOF); cranes upper-right; warm fireflies near island; distant water dissolves into blur; photographic grain/vignette.
- **This project (pre-fix capture; seam/islets/mountains since removed — see Changelog):** wide two-island shot, islands small; **hard horizontal sky/water seam** across frame; distant islets (`worldLife.ts` distant-islets group) render as black stepped pyramids floating in pink haze + mirror-sharp reflections; blown-out white sun/moon glitter blob bottom-left; flat yellow-green wash from ~13 point lights, no contact occlusion; white specks uniform over sky *and* water; bottom third empty dark water.

## A.2 The 12 root-cause differences (agent: treat each row as a defect to close)

| # | Dimension | Reference implementation | This project | Agent action ref |
|---|---|---|---|---|
| 1 | **Post-processing final pass** | Custom composite shader: depth **DOF** (32 aperture taps `aperture[32]`, focus band — *"The garden fits inside the focal band. Distant waves need the depth of field pass only, and the in-focus geometry needs only occlusion"*), depth-based **occlusion/AO**, near-bank foreground **bokeh**, **bloom scatter** (`bright += s*s*s*s`, no threshold), sun-shaft term, **film grain** (hash of `gl_FragCoord`), vignette, contrast curve `(c-.42)*1.094+.42`, saturation mix, night-midtone lift `c += .246*night*c*(1-clamp(c))`, single-pixel glint suppression, lake-mist integration | Direct render to canvas; `ACESFilmicToneMapping` only (`engine.ts:120-123`); no DOF/AO/bloom/grain/vignette anywhere. Foreground leaves are 2D canvas sprites, season/weather-blind (`foreground.ts`) | Task T1 |
| 2 | **Unified lighting model** | One shared uniforms object spread into **every** material: `lightCycle` (vec4 dawn/day/dusk/night), `climate` (vec3), `sunDisc`, `moonDisc`, `lumens`, `weatherFilm` (wetness), `moonPhase`; global `illuminate(state)` recomputes all from date. One sun direction drives arch/water/plants/fish | Patchwork: `MeshStandardMaterial` defaults + 4-anchor atmosphere (`config.ts:477-571`) with `lightDir` **deliberately decorrelated from visible sun** (`config.ts:568-571`); water hardcodes `WIND_DIR` (`water.ts:111`); sway injectors copy-pasted ≥7×. ~13 point lights wash ground yellow-green | Tasks T2, T3 |
| 3 | **Real sun/moon ephemeris** | Astronomy lib: true topocentric azimuth/elevation from real `Date`; moon disc phase-accurate (terminator `smoothstep(-.072,.07,dot)`, maria noise, `moonPhase*2-1`), aureole glitter path colored lunar-blue vs solar-amber | Interpolated anchor directions; sky-shader moon disc; glitter = unshaped GGX blowing out to white blob (visible in capture) | Task T3 |
| 4 | **Shader-generated materials** | Architecture fragment shader: per-`finish` params (`sheen`, `polish` 32–57), triplanar grain at constant world size (*"Three projections keep the mineral grains the same size on the flat paving, curved column drums and vertical bench supports"*), kiln/moss/lime noise, furrow; **height-aware exposure from `roofline` heightfield texture**: `height = 11.9*(1-textureLod(roofline,...).r)`, snow/wet-film coverage by `height - p.y` per pixel | Canvas textures (`textures.ts`, cache `getTexturePack()`) + vertex colors; snow = instanced blobs (`terrain.ts:514-539`); wetness = one global scalar (`engine.ts:840-846`); pavilion roof gets no snow at all | Tasks T4, T8 |
| 5 | **Water reflection/glitter** | Water samples rendered reflection RT; comment: *"View the actual topocentric sky in the reflected ray"* (cumulus included); glitter = shaped path: rim + path sparkle `fragments*1.14` + disc aureole, energy-bounded; moon phase shapes reflection disc | Planar reflection exists (`water.ts:893-960`, half-res) but glitter unclamped (white blob), reflections of black islets mirror-sharp (islets since removed — see Changelog), water wind ignores shared `windDirection()` | Tasks T2, T3 |
| 6 | **Atmosphere/mist** | Mist integrated **in final pass**: ray-march shallow slab above water, depth buffer stops rays at real geometry (*"stops each ray at the actual leaf, stone or wave in front of it"*), DOF blurs distance | Global `FogExp2` (`engine.ts:128`) + 18 mist sprites (`rain.ts:454-488`). Hard horizon seam + sharp pink distance are the direct result | Task T1 (mist term in composite) |
| 7 | **Pointer interaction physics** | Raycast vs spatial-hash triangle grid (136-step DDA); grass **stems are spring-damper particles** (substep 0.009 s, `v -= (x·k² + 2·damp·v)·dt`) bent by brush velocity; fauna APIs: `disturb(p, amt)`, `attract(p)`, `startle(p)`, `scatter(p, dir, amt)`; brush speed thresholds trigger scatter | Brush over water = silent ripples, no scare (`engine.ts:529-550`); grass sway ignores pointer (shader-only); keyboard `B` poke omits `scareAt` (`engine.ts:700` vs `479`); moving sampan has no click proxy | Task T6 |
| 8 | **Creature shading** | Fish vertex shader integrates travelling spine angle (*"so hard turns don't stretch it"*, `traits.x==2 paddle`, tail wave `sin(beat-6*d+...)`); fragment: pigment pattern noise, scale sparkle, fin-ray strands with `fwidth` AA, underwater clarity fade. Capture presets include `closeUp:"koi"` | Koi = deformed sphere + flat triangle fins, no eyes/mouth/gills, 1.7–2.45 m (vs 0.74 m swans); insects = bodiless planes; egret has no wings | Tasks T7 + report §2.5–2.8 |
| 9 | **Precipitation lands on surfaces** | Rain vertex shader samples `roofline` height texture per droplet (`h=11.9*(1-z)`) → streaks/splashes at true terrain/roof height | Rain fades at y<1.1 over land (`rain.ts:213`); splash pool decoupled from drops; petals/leaves fall through terrain to y≈0.04 then teleport-respawn (`fauna.ts:547-600`) | Task T4 |
| 10 | **Resolution budgeting** | Pixel-budget solver `O1({width,height,dpr,quality,handheld,maxSize,pixelLimit})` → scene/mirror/bank/shadow RT sizes + post tap counts; `pixelLimit` 1e7 (high) / 5.2e5 (preview); context `antialias:!1`, custom fractional-DPR resolve (sqrt-average) in composite | Tiers by pixelRatio + shadow size (`engine.ts:270-295`); reflection re-renders whole scene 0.38–0.8× every frame; `frustumCulled=false` at ~36 sites | Task T9 (optional, after T1) |
| 11 | **Composition & scope discipline** | Default view = **one hero island**, negative-space water, foreground bokeh, diagonal structure; deliberate capture presets. No human character in hero scene | Scope expanded beyond reference: 2nd island + house + bridge + keeper (RPM GLB) + swans + egret. Default camera frames both islands wide/small → every simplification exposed at once | Task T5 |
| 12 | **Depth-cue hierarchy** | Focus-band DOF: subject island fully sharp, only foreground bank + distant water blur (`far=smoothstep(8.,41.,z-focus)`) | No DOF: equal sharpness everywhere; foreground sprites blur only via soft texture alpha | Task T1 |

## A.3 Implementation tasks (priority order — the visual-delta ranking)

**Hard constraints for ALL tasks:** keep `npm run typecheck` green; keep the `?clean=1` + `window.__STAGE__` capture bridge working (`README.md`); reuse existing systems instead of parallel copies (this codebase already suffers from 3× duplicated lily/lotus and 4× duplicated `growthCurve` — do not add a 4th); every new shader pass must degrade gracefully on `standard` quality; verify each task with a headless screenshot (recipe in A.4) before/after.

### T1 — Custom final composite pass (DO first; biggest delta)
- **Where:** `src/garden/engine.ts` render path (`render()` ~:917-934, reflection pass :893-899); new file `src/garden/composite.ts` (post RTs + fullscreen shader), mirroring reference structure.
- **Build:** render scene → RT (with depth texture; `antialias` on canvas can stay for the scene RT, or switch to samples:4 on the RT). Composite passes in one or two fullscreen shaders:
  1. **Bloom scatter pre-pass:** `bright += pow(color, 4)` over 32-tap aperture array (reuse reference tap offsets pattern — a golden-spiral disc), output scatter RT.
  2. **Final composite:** (a) depth-based occlusion: sample depth ring, `ao += smoothstep(.018,.155,delta)·(1-smoothstep(.27,1.31,delta))`, scale by focal band; (b) DOF: `far=smoothstep(8,41,z-focus)`, blur taps `uv+d.xy*.005*d.w*far`, mix by `far*.87`; (c) near-bank bokeh: foreground layer rendered to separate RT (or reuse `foreground.ts` group on its own layer) blurred by `bank` factor, composited with alpha; (d) mist: analytic slab integration using view depth + ray dir (start simple: exp fog by depth with height falloff, depth-stopped); (e) sun-shaft: reuse the reference form `exp(-7*pow(abs(uv.x-.5-(.135+uv.y)*east),2)-...)` driven by sun azimuth uniform; (f) grade: contrast `(c-.42)*1.094+.42`, saturation mix ~0.014→0.05, vignette `1.057-dot(uv-.5,uv-.5)*.941`, slight bottom darkening, night lift `c += .246*night*c*(1-clamp(c,0,1))`, film grain `c += .011*(hash(gl_FragCoord.xy)-.5)*(1-.54*night)`, glint suppression (clamp vs 4-neighbour min/max when alpha<.99).
- **Uniforms needed from engine:** `focus` (distance to current view target), `night`/`lightCycle` from `Atmo` (`config.ts:389-422` — `lantern`/`daylight` fields), sun direction (after T3).
- **Acceptance:** night screenshot shows: blurred foreground corners, soft distant water, mist bands over lake, lantern bloom halos, subtle grain; no hard horizon seam; image visibly closer to reference capture (A.1). `standard` quality still ≥30 fps on this machine (SwiftShader numbers not representative — check logic, not fps).

### T2 — Shared light/wind uniforms (do with T1)
- **Where:** `config.ts` (add `createSharedUniforms()` next to `createAtmo():424`), `water.ts:111` (delete `WIND_DIR`, add `uWindDir`), `engine.ts:869` (pass `windDirection(time)` uniform each frame).
- **Build:** one uniforms object `{ uLightCycle(vec4 dawn/day/dusk/night from Atmo), uClimate(rain/wetness/winter), uSunDir, uMoonDir, uWindDir, uWindSpeed, uPhase }` created once in engine, spread into water/sky shader materials and injected into `MeshStandardMaterial.onBeforeCompile` for terrain/pavilion/estate (same pattern as existing sway injectors in `flora.ts:428-451`). Delete the decorrelated-`lightDir` hack (`config.ts:568-571`): visible sun disc direction **is** the directional light direction.
- **Acceptance:** changing wind direction visibly rotates water waves *and* vegetation sway together; sun glitter azimuth matches sky sun disc azimuth.

### T3 — Ephemeris sun/moon + shaped glitter path
- **Where:** `config.ts evaluateAtmosphere():477` (add sun/moon direction computation — use `astronomy` npm package like reference, or a compact solar-position algorithm; moon phase from synodic age), `sky.ts` (moon disc terminator: `lit=smoothstep(-.072,.07,dot(surface,source))`, maria noise via existing `utils.ts` noise), `water.ts` glitter section (`:505-541,661-668`).
- **Build:** glitter = rim term + path term with sparkle fragments (noise-thresholded, `fwidth`-aware) + disc aureole; lunar vs solar color/energy scaled by `lumens`; clamp total specular energy so ACES never blows to white (target: no >0.95 white region larger than a few px in night capture).
- **Acceptance:** night capture shows a narrow, broken, colored glitter path under the moon position; moon shows correct phase for today's date; daytime sun path likewise.

### T4 — `roofline` height texture (height-aware snow/wet/rain)
- **Where:** new `src/garden/heightTexture.ts`, consumed by `rain.ts:83-139` (droplet landing heights), `terrain.ts:514-539` + `estate.ts:2244-2255` (snow settle by height), `pavilion.ts` roof material (add missing roof snow via height mask), wetness exposure in materials.
- **Build:** render or rasterize island1+island2 heightfield + pavilion/house roofs into a 512² float texture over the lake bounds (reuse `islandHeight` `terrain.ts:19`, `estateHeight` `estate.ts:141`, roof heights from pavilion/estate constants). Sample in rain vertex shader (`h = maxH*(1-z)` pattern) and in material injections: snow/wet coverage = `smoothstep` on `(texH - worldY)`.
- **Acceptance:** rain splashes appear on roofs/terrain at correct heights; snow appears on pavilion roof upturned eaves correctly; switching rain→clear melts wet film top-down.

### T5 — Hero composition default view
- **Where:** `engine.ts` camera defaults (`CLOSE`/`HOUSE_VIEW` :74-76, orbit init), `foreground.ts` (promote sprites to real near-bank geometry meshes on a dedicated layer so T1 bokeh can blur them).
- **Build:** default view frames Island 1 (pavilion + hero pine) diagonally filling ~60% width, estate island out of primary framing (discoverable by orbit/house view); foreground geometry placed between camera start position and island.
- **Acceptance:** opening screenshot matches reference composition: one island hero, negative-space water right/top, soft foreground corners.

### T6 — Pointer stem physics + disturb/attract fauna bus
- **Where:** new `src/garden/stems.ts` (spring-damper stem pool, substep ≤0.009 s — mirror reference integrator), `engine.ts:529-550` brush handler, `fauna.ts` (`scareAt` exists :415-421 — generalize), `worldLife.ts` (swan `spookSwans` :1299).
- **Build:** `emitDisturbance(x, z, strength, channel)` in engine routing to: stem bending (velocity-weighted, radius ~0.36 m tissue / brush falloff), koi `scareAt` *with velocity* (fix snap-back, report §2.5), swan spook scaled by strength+distance (not binary), egret alert, butterfly scatter (temporary centre offset), keeper head-turn (without full greet). Route **all** splash sources through it: brush, bobber bites (`keeper.ts:2023`), oar dips (`keeper.ts:1849`), egret strike, keyboard `B` poke (fix asymmetry `engine.ts:700`). Add spatial audio hookup later (T9) via same bus.
- **Acceptance:** dragging pointer fast through grass visibly bends stems that spring back; slow brush over water scares koi gently; click vs brush vs keyboard poke behave consistently.

### T7 — Fish shader upgrade (close-up survival)
- **Where:** `fauna.ts:62-202` (koi geometry/material) + `worldLife.ts` swan/egret materials (apply feather-ish shader or at minimum rim/translucency like `birds.ts:46-140` feather material — reuse it).
- **Build:** koi vertex shader integrating travelling spine angle (per-vertex `d` from head, `heading(d)` lissajous accumulation, beat phase from swim speed, bend ∝ turn rate); fragment: pigment pattern (layered sin/noise thresholds orange/white/deep), scale sparkle via `fwidth`, fin-ray alpha strands, underwater clarity fade by distance/depth. Add eyes (small dark spheres or shader dots), mouth line. Rescale per report §2.5 (koi ≤0.5 m total). Swan/egret: sculpted wings (layered geometry, not spheres), eyes; reuse crane feather material tiers.
- **Acceptance:** `?clean=1` close camera on koi (add a `view=koi` capture preset like reference `closeUp:"koi"`) shows patterned body, fins with rays, correct size vs swans in same frame.

### T8 — Procedural material detail injection
- **Where:** `terrain.ts`/`estate.ts` terrain materials, `pavilion.ts`/`estate.ts` architecture materials (all `MeshStandardMaterial` today) via `onBeforeCompile`.
- **Build:** triplanar world-space grain: three projections blended by normal² weights, noise frequency ~182/m for stone grain (reference scale), speckle/lime variation, per-finish sheen/polish uniforms (roughness modulation), constant detail size independent of UV/texture (fixes vertex-color flatness). Keep `textures.ts` canvas maps as base albedo; inject detail as normal/roughness perturbation.
- **Acceptance:** zooming to stone steps/pavers shows stable-size grain (no stretching), wet sheen after rain reads per-face by orientation.

### T9 — Audio spatialization + event sync (after T6 bus exists)
- **Where:** `src/audio.ts` (add `PannerNode` per one-shot + `AudioListener` updated from camera each frame in `engine.ts:361 updateCamera`), `engine.ts:810` (single throttled `onAmbience(atmo, seasonW)` callback replacing `App.tsx:347-358` derivations), `birds.ts:563` (pass flock leader pos to crane call), `pavilion.ts:511`/`estate.ts:2389` bell swing amplitude → `chime()` gain/trigger.
- **Acceptance:** crane call pans as flock crosses overhead and never fires at night-roost; splash sounds positioned at source and silent when far; wind bed gain tracks `atmo.wind`+gust (currently fixed gain + LFO, `audio.ts:58-75`).

### T10 — Quality-budget solver (optional, after T1)
- **Where:** `engine.ts:268-295`. Replace tier constants with a pixel-budget allocation (scene RT = min(dpr·size, budget), mirror/bank/shadow taps derived), mirroring reference `O1()` solver outputs `{width,height,sceneWidth,sceneHeight,mirror,bank,taps}`. Reduce reflection pass rate (every frame → every 2nd frame on standard) and restore `frustumCulled` on chunked instanced meshes.
- **Acceptance:** `standard` quality maintains ≥ current fps while T1 passes stay enabled.

## A.4 Verification recipe (use for every task)

```sh
npm run typecheck          # must pass
npm run build              # docs/ output
# serve + screenshot (Windows/Edge example used for this audit):
python -m http.server 8734 --directory docs   # in repo root, background
msedge --headless --user-data-dir=<temp-profile> --use-angle=swiftshader \
  --enable-unsafe-swiftshader --screenshot=<out.png> --window-size=1600,900 \
  --hide-scrollbars --virtual-time-budget=12000 "http://localhost:8734/?clean=1"
# compare <out.png> against reference capture: one hero island, mist over water,
# blurred foreground corners, no horizon seam, shaped glitter, lantern bloom.
```

Also verify the pre-existing quick-wins from Part 7 of the main report (lily-pad bug `lilies.ts:305-319`, rope rebuild `keeper.ts:492`, blink/smile `avatarRig.ts:325-335`, fauna rescale) — T7 assumes the rescale is done.

**Order summary:** T2+T5 (S, coherence+framing) → T1 (the transformation) → T3 (glitter/moon discipline) → T4 (height-aware surfaces) → T6 (touch physics) → T7/T8 (close-up survival) → T9/T10 (polish/scale). After T1–T5, a side-by-side screenshot against the reference should be close enough that remaining differences are content (species roster, §Part 4 missing list), not rendering.

---

# APPENDIX B — Player Interactions (implemented, with acceptance criteria)

> **For the implementing/maintaining agent:** Seven player interactions were approved by the owner and implemented on top of the living-world report. Each entry lists the gesture, wiring, files, current behavior and acceptance criteria. All are additive and reuse existing systems (fauna koi scares, water ripple ring buffer, grass sway shader, lantern update loops, bell/pivot animations). Sound uses the existing `GardenCallbacks` bridge into `src/audio.ts`.

## B.0 Shared touch points (edit here when extending)

| Layer | Where | What to know |
|---|---|---|
| Callbacks | `src/garden/engine.ts` `GardenCallbacks` | `onWater(strength)` → drip; `onStone()` → stone knock; `onHall()` → chime; `onTreeShake()` → pluck; `onTreeLong()` → pluck low (regrow); `onCrane()` → `craneCall()`. Wired in `src/App.tsx` callbacks block. |
| Pick proxies | `engine.ts` `makeProxy(...)` + `pickables[]` + `HOT_PICKS` | Invisible low-poly meshes on layer 1; `userData.pick` strings: `tree, boat, keeper, swan, house, hall, lanternPav, lanternEst, chime, herb`. Hover cursor uses `HOT_PICKS`. |
| Ripples | `water.addRipple(x, z, strength, time, delay)` | **8-slot ring buffer** (`MAX_RIPPLES`). A sequence must use ≤ 8 rings incl. delayed ones (skip-pebble uses exactly 8). |
| Koi | `fauna.scareAt(x,z,strength)` / `fauna.attractAt(x,z)` | Scares: 4-entry FIFO, 1.4 s life. Feed: single pellet, 7 s envelope, radius 9 m. |
| Brush | `engine.brush()` (mouse hover, every 0.16 s) | Always bends grass (`flora.setBrush` / `estate.setBrush`, shader uniform, decay `exp(-3t)`) at the **ground hit** under the cursor; adds gentle water rings on open water (`strength·0.6`). **Fauna is disturbed only on a deliberate fast swish** (`swish = clamp((speed−900)/1500, 0, 1)` > 0.02): `worldLife.disturbAt` + `fauna.scareAt`. All flee/scatter offsets are spring-damped integrated states (koi `fx/fz/fvx/fvz`, swans `swanFlee`, flyers `sx/sz/svx/svz`), never instant adds. |
| Hint text | `src/i18n.ts` `hint` | Describes current gestures (Drag/Scroll … Click: tree (shake), roof (bells), lanterns, swans, herbs, keeper, boat · Hold water to feed koi · Click the sky to call cranes · Keys P/O/B/E). |

## B.1 Feed the koi
- **Gesture:** pointer hold on open water ≥ 380 ms without dragging (touch & mouse; suppressed when the press is on a pickable like tree long-press/keeper/boat).
- **Wiring:** `engine.ts update()` hold detector → `fauna.attractAt(x,z)` + 2 ripple rings + `cbs.onWater(0.3)`. `fauna.ts`: `feed {x,z,t}`, `feedEnv = smoothstep(0,0.8,t)*(1-smoothstep(5,7,t))`; koi within 9 m get a pull `(1-d/9)` toward the pellet, rise `+0.13 m` with a nibble bob, clear old scares; resume patrol when envelope ends. The pull feeds the same spring-damped koi offset as scares (`fx/fz/fvx/fvz`, K=28 C=9.5), so fish glide to the pellet and drift back smoothly; dive depth, tail beat and heading follow the smoothed displacement (`scareSm`).
- **Acceptance:** hold on water → ripples, nearby koi converge, rise and nibble ~5–7 s, then return to their ellipses; quick click still only ripples + scares koi; holding on a tree still triggers regrow (hold detector bails when the press hits a pickable).

## B.2 Brush the world
- **Gesture:** move the mouse pointer across the scene (no button). Throttled 0.16 s. **Hovering never scares animals** — only a deliberate fast swish does.
- **Wiring:** `engine.brush()` resolves the true **ground hit** (`terrain.mesh`, `estate.terrain`) first and falls back to the water plane, so it works everywhere within 140 m (previously skipped near shores — where the life is): `flora.setBrush` / `estate.setBrush` → uniforms `uBrushPos`, `uBrushStr` in both grass shaders — `exp(-dist²·1.4)·str·0.35·y²` fold away from pointer, decaying `exp(-dt·3)`. Fauna disturbance is gated by `swish = clamp((speed − 900 px/s) / 1500, 0, 1)`: when `swish > 0.02`, `worldLife.disturbAt(x,z,swish·1.5)` (swans paddle away radius 6 m, butterflies/dragonflies scatter radius 5 m) and, on open water, `fauna.scareAt(x,z,swish·1.2)`. Hover water rings use `strength·0.6` (subtle). All flee/scatter offsets are spring-damped integrated states (swans K=16 C=6.4; flyers K=24 C=8; koi K=28 C=9.5) so animals glide and settle smoothly — no frame-to-frame jumps when an event re-triggers.
- **Acceptance:** moving the cursor toward swans/koi no longer makes them flee; fast swish through grass visibly parts blades that spring back; a quick flick near swans paddles them away smoothly (no jitter) and they drift back; a fast swish over water gently scatters koi; flyers glide away from a swish.

## B.3 Knock bells & lanterns
- **Gesture:** click the pavilion **roof/eaves** → all 4 eave bells swing (decaying impulse) + chime; click the pavilion roof **body** → unchanged camera focus toggle + chime. Click the **stone lantern** (pavilion) or the **estate garden / dock lanterns** → toggles that island's lanterns/windows/lights off/on (knock sound, chime when switching on). Click the estate **wind chime (furin)** → swings + chime.
- **Wiring:** `pavilion.ts` `ringBells()`, `toggleLanterns()` (update multiplies emissive/lights by `lanternsOn`, bells add `sin(7.4t+phase)·bellRing·0.46`, `bellRing *= exp(-1.15·dt)`); `estate.ts` `toggleLanterns()` (same `eff`), `ringChime()` (`chimeRing *= exp(-1.1·dt)` added to chimeGroup rotations), `gardenLanternWorld`, `chimeWorld`; `engine.ts` playtest proxies `lanternPav`, `lanternEst` ×2, `chime`; `handleClick` routes.
- **Acceptance:** roof click swings bells and never moves the camera; lantern clicks switch lighting on/off at any time of day (lights stay only dim when "off"); hover shows pointer cursor on all new objects.

## B.4 Shake trees, skip pebbles
- **Gesture:** tap the hero tree → canopy-petal burst (replaces the old season-cycle-on-tap; season stays in the settings panel). Click the ground near either island's **rim** (ellipse radius 0.72–1.02) → a pebble skips outward over the water.
- **Wiring:** `fauna.shakeAt(x,y,z,str)` → queue consumed in `fauna.update`: 20–36 burst particles (`BURST_MAX=64` pool, own Points cloud, `leafFallTexture`), season-aware color (petals in spring/summer, leaves in autumn, snow-white in winter), upward kick (`vy 0.35–1.35`), gravity 1.55, drag, flutter, die on landing. `engine.skipPebble(sx,sz,dx,dz)`: 4 hops (dist 1.6→×0.76, timing 0.17+0.05i), each hop = 2 ripple rings staggered 0.13 s, strengths 0.82→→ decreasing = exactly 8 ripple slots, plus `fauna.scareAt` at start & end + `onWater`. Long-press (>1.4 s) still = regrow.
- **Acceptance:** tapping the trunk/canopy bursts petals immediately and they flutter down ~2–4 s; clicking a mid-island stone only knocks; clicking near the shoreline sends a 4-bounce ripple trail outward with koi scattering along it.

## B.5 Call the cranes
- **Gesture:** click the open **sky** (any ray that doesn't hit a pickable or the water plane — top band of the frame above the horizon).
- **Wiring:** `engine.handleClick()` `else` branch: `birds.callToward(tx,tz)` (point 140 m along the click ray), `worldLife.callKeeperSky()` → `keeper.callSky()` (greet wave + upward head gaze `skyUp` peaking ~0.36 rad), `cbs.onCrane()` → `audio.craneCall()`. `birds.ts`: `callT/callPX/callPZ`; `callEnv` smooth 0→1 over 0.8 s, hold, fade 3.8→6 s; flock speed ×(1+0.4·callEnv); circuit offset toward call point (≤5 m) and **−1.7 m altitude** for a closer fly-by; distant birds follow the roost offset unchanged.
- **Acceptance:** sky click plays crane call, keeper looks up & waves, crane flock banks toward the clicked side and dips lower for ~6 s, then eases back; no effect when clicking water/islands/animals.

## B.6 Pet the swan
- **Gesture:** click a swan → gentle pet (neck turns toward the click point, small ripple, soft water sound). 3 clicks within 1.4 s → **spook** (both swans paddle + flap, ripples) instead. Habituation: each calm pet increments `swanCalm` (0–6) reducing neck-turn amplitude (`1/(1+calm·0.32)`); a spook reduces calm by 2.
- **Wiring:** `worldLife.petSwan(index,x,z)` returns `"pet" | "spook"`; `swanPet {idx,x,z,t}`; per-swan envelope `petEnv = smoothstep(0,0.35,t)*(1-smoothstep(2.3,3.2,t))*(1-spook)`; `petYaw` clamped ±0.9 rad added to `neckPivot.rotation.y` (head dips `+0.2·petAmp`), sleep-tuck & forage suppressed while petting; engine maps proxy A/B → index 0/1, spawns ripple + `onWater(0.2)` on pet.
- **Acceptance:** single click turns the touched swan's neck toward the cursor and dips its head; 3 rapid clicks spook the pair; repeated gentle pets yield smaller, calmer reactions; dozing swans wake and look.

## B.7 Water the herbs
- **Gesture:** click the raised herb beds on the estate island.
- **Wiring:** `engine.ts` `herbProxy` (sphere r=1.0 at `worldLife.herbWorld` = `keeper.herbWorld`) → `worldLife.waterHerbs()` → `keeper.waterHerbs()`: `herbWaterT = 2.8 s`, `herbPerk = 1`, `herbGrowth = min(1, +0.24)`; keeper tracks `herbPlants[]` (24 icosahedron plants); per-frame update tweaks scale `1.1/0.72/1.0 × herbS(1+0.42·growth) × wobble` and vertical perk; dedicated `herbDrops` pool (10 spheres, same material as the keeper's ladle droplets) rains from `herbWorld.y+0.95` with gravity-shaped fall, visible only while `herbWaterT` runs; sound `onWater(0.35)`.
- **Acceptance:** clicking the herb patch → droplets rain over both beds ~2.8 s, herbs wobble-perk and remain slightly larger after watering (persist until page reload); repeated clicks grow them steadily up to +42 % size; clicking elsewhere on the estate shoulder behaves as before.

## B.8 Verification & known limits
- **Verified by:** `npm run typecheck` (clean), `npx vite build --outDir <temp>` (clean), headless Edge CDP synthetic pointer test on live dev server — tree burst petals visible; hold-on-water feed rings visible; swan pet ring visible; water-click ripple visible; **0 exceptions / 0 console errors**.
- **Not yet verified visually** (handlers execute cleanly, visual check recommended): lantern toggle darkening (best tested at `?clock=dusk`), chime swing, bell swing amplitude, herb droplet/growth visibility at default zoom, crane fly-by bank (needs a ~6 s capture sequence after a sky click), pebble skip trace.
- **Known limits to improve later:** feed pellet is a single attraction point (no particle pellet mesh); petal/snow burst particles share one Points material size (no per-particle shrink); herb growth is per-session (no persistence/soil field yet); bell/chime/pebble use the existing callbacks rather than spatial audio (see Appendix A task T9).

