# Perceptual QA, Lens Optics & Camera Motion

Identify the first visible discrepancy, then use a change in angle, lighting or timing to
separate competing causes. The following lens and motion examples assume conventional
rectilinear viewing unless stated otherwise.

## Contents

1. First-glance perceptual failure patterns
2. Lens optics & subject-driven framing
3. Depth of field
4. Camera movement, judder limits & counter-rotation
5. Opening seconds & shutter motion blur

---

## 1. First-glance perceptual failure patterns

View the work beside an appropriate reference. For photographic realism, a similar real surface at
a comparable scale and angle is more informative than a polished rendering of a different finish.
A screenshot can establish a discrepancy. A second condition helps identify its cause.

| What gives it away?                          | Discriminating check                                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A toy-like scale or ungrounded camera        | Match perspective at two depths. Compare a known dimension and the horizon. Remove blur and check real support contacts                                                         |
| A volume looks weightless                    | Compare its silhouette, transmission through thick and thin sections, backlit edge and effect on nearby surfaces. A thin medium can legitimately remain translucent             |
| Everything looks molded from one material    | Inspect a common reflection across boundaries. Vary the light separately from the eye. Compare peak shape, tail, anisotropy and finish against the real material                |
| A lit object appears pasted in               | Look past it. Identify the shadow, spill, bounce, transmission or reflection that should connect it to the surroundings. Account for blockers and sources outside the main view |
| A response starts early or vanishes on a cut | Check actual contact time, reverse the action and compare with a path that never made contact. Inspect a persistent mark in the receiver's coordinates                          |
| Anatomy fails in silhouette or motion        | Use a sculpted, rigged asset, reframe around an achievable subject or agree on stylization. Primitive stand-ins cannot support a photoreal close-up                             |
| A secondary effect distracts from the work   | Isolate the effect. If it still looks false after repair, remove it and review the clean result                                                                                 |

A useful second pass changes the view, illumination or timing while leaving the tuned material
alone. Compare at delivery size as well as close up. A grade or lens treatment can improve the
whole but also hide a failed contact. If a clip matters, replay it at speed before stepping frames.
For matched live experiments see [controlled comparisons](controlled-comparisons.md).

**Reachable views** — Prioritize defects visible in default framing, reachable orbits and
operator sightlines. Check secondary paths before deprioritizing a defect found by a debug
camera. Its shadow, reflection or transmitted image may appear in the delivered view.

---

## 2. Lens Optics & Subject-Driven Framing

Three.js `PerspectiveCamera` uses vertical FOV. For rectilinear projection use the
**active** image area after cropping. Let `H` be its height,
`f` the focal length in the same units and `aspect` its width divided by height (square pixels).

- `vFOV = 2 · atan(H / (2f))` and `f = H / (2 · tan(vFOV / 2))`
- `hFOV = 2 · atan(tan(vFOV / 2) · aspect)`

For example, a 50 mm lens using 36 × 24 mm gives 27.0° vertically. Keeping the 36 mm width and
cropping to 16:9 leaves 20.25 mm vertically and gives 22.9°. Three.js at 16:9 and the default
35 mm film gauge gives 22.3° via `setFocalLength(50)`. Inspect `getFilmHeight()` and
`getEffectiveFOV()` for the current gauge and zoom. Check projection and distortion separately for
shifted, tiled or non-rectilinear images. A focal length alone does not specify the frame.

The examples below hold **24 mm vertical coverage** and derive horizontal coverage at 16:9.
Use these as framing experiments. Perspective changes with viewpoint.

| Focal (mm) | Class             | vFOV  | hFOV @16:9 | Example framing                                                            |
| ---------- | ----------------- | ----- | ---------- | -------------------------------------------------------------------------- |
| 18         | Ultra-wide        | 67.4° | 99.7°      | Large field with visible corner stretch                                    |
| 24         | Wide              | 53.1° | 83.3°      | Vast open landscapes, sweeping horizons, tight interiors                   |
| 35         | Wide-normal       | 37.8° | 62.7°      | Walkthroughs, operator views and environmental context                     |
| 50         | Normal            | 27.0° | 46.2°      | Individual objects, vehicles or the details around a person                |
| 57         | Short-tele        | 23.8° | 41.0°      | Clean silhouette compression for contained objects, products, and dioramas |
| 85         | Telephoto         | 16.1° | 28.2°      | Isolated portrait or detail from farther back                              |
| 100        | Telephoto / macro | 13.7° | 24.1°      | Macro detail inserts (`90–105 mm` eq., `13°–15°` vFOV)                     |
| 135        | Long telephoto    | 10.2° | 18.0°      | Layered planes from a distant viewpoint                                    |

### Match the viewpoint

Compare a foreground edge against a distant landmark. If one lines up and the other misses, move
the optical center before editing proportions. In an embodied view use the actual observing position.
In a product view let the intended depth relationship and reflected environment suggest the distance.
Check occlusion, parallax and HUD clearance in the reachable extremes, including `1440×700`.

To preserve projected height for a single front-facing plane, change distance with field of view
as `d₂ = d₁ · tan(v₁ / 2) / tan(v₂ / 2)`. Other depths will project differently. Fit the near and
far clipping planes to the needed range. Inspect coplanar surfaces before blaming precision.

---

## 3. Depth of Field

- Identify the actual focus plane from the sharp detail. Its distance along the optical axis may
  differ from distance to the orbit pivot or center of a bounding sphere. Compare near and far
  defocus separately. The perceived blur depends on aperture, magnification, focus distance,
  active sensor area and delivery size.
- For a thin lens focused at distance `s > f`, the blur diameter of an infinitely distant point
  at the sensor is `f² / (N · (s − f))` at f-number `N`. This assumes a simple aperture.
  A real close-focus lens can breathe or have different pupil geometry.
- Compare with and without blur. Inspect the intended image as well as any seam a sharp draw
  exposes. Use the stepped clock for a repeatable rack focus.

---

## 4. Camera Movement, Judder Limits & Counter-Rotation

Match the camera verb to the subject instead of orbiting everything:

- **Locked-off (static):** tripod stillness that lets subject motion, weather, or light lead.
- **Slow orbit:** smooth arc around a focal pivot, bounded by judder math below.
- **Push-in (dolly-in):** slow travel along the sightline to build intimacy or enter detail.
- **Crane / jib reveal:** vertical rise or drop past foreground occlusion to reveal scale.
- **Lateral truck (parallax):** sideways translation perpendicular to the lens axis to separate
  foreground, midground, and background depth planes.
- **Subtle handheld drift:** low-frequency seeded-noise drift (`<= 0.2°–0.5°` RMS at `0.2–0.6 Hz`)
  for documentary presence; never unmotivated camera shake.

### Estimate motion in the delivered frame

Project a few identifiable points at adjacent presentation times and inspect their actual pixel
travel. Include the peak of an eased move and a high-contrast background edge. If a feature crosses
many pixels relative to its width during a frame interval, check for strobing on the target display.

For a pure horizontal pan near the center of a rectilinear view, let `W` be pixel width, `θ` the
horizontal FOV and `ω` angular speed in radians per second. Then
`px/frame ≈ W · |ω| / (2 · tan(θ/2) · fps)`. At horizontal offset angle `α`, multiply by
`1/cos²(α)`. Translation and moving objects need their actual projected trajectories. At 1920 px,
60 fps, a 46° horizontal FOV and 4°/s the center moves about 2.6 px per frame. Around 2–3 px is
a useful inspection point on sharp unblurred edges. Contrast, shutter, frame spacing, viewing
distance and the intended motion can change the result.

A `smoothstep` move over angle `Θ` in duration `T` reaches `1.5 · Θ / T`. For smootherstep the
factor is 1.875. A smooth interpolation curve can still have an unexpectedly fast middle.

### Counter-rotation for rotating subjects

For a subject rotating about the camera orbit's axis, `ω_rel = ω_subject − ω_camera` is a useful
way to choose how long a detail stays legible. Even if those rates cancel, the background and
reflections may move quickly.

---

## 5. Opening seconds & shutter motion blur

The opening can establish the subject in a single deliberate hold or reveal a relationship in
motion. Watch the first delivered frames at speed. Check that startup artifacts are gone, the
eye has time to find the subject and the next view preserves the intended sense of movement.
For a seamless loop, inspect the wrap as closely as a cut.

### Joint shutter and aperture integration

A shutter angle `θ` gives an exposure interval `Δ = θ / (360° · fps)` for a conventional
rotary shutter. A 180° shutter at 60 fps exposes for 1/120 s. Center, opening and closing
time stamps differ. Align samples and audio to a known convention. Use simulation states
inside the shutter interval. Advance the model once through elapsed time, even when many
optical samples read the same state.

For a near object crossing a sharply focused background, a screen blur cannot recover
every newly visible ray. A higher fidelity reference can sample both time and pupil.

1. Stratify times across the exposure. For a uniform circular pupil of radius `R` sample
   radius `R√u` and azimuth `2πv` with independent uniform `u,v`. Scramble or decorrelate
   pupil position from shutter time to avoid turning motion into a spiral.
2. For each pixel find the point on the focus plane reached by its central ray. Trace from
   the pupil sample toward that point, or translate a parallel camera and shift the
   projection to keep the focus plane registered. Re-evaluate visibility, motion and
   view-dependent light at that sample.
3. Average scene-linear radiance with the intended shutter and pupil weights. If separating
   layers, accumulate premultiplied color and coverage together. A held background is valid
   only while it remains effectively unchanged across those samples. Otherwise evaluate and
   composite correlated foreground and background per sample before averaging.

Compare a sharp stationary pinhole image, shutter-only motion, aperture-only defocus and
the joint result where the front edge uncovers a fine detail. The focus plane should stay
registered. Double the sampling to distinguish streaks from sampling structure. Review the
final viewing size before paying this cost in real time.

Check a separately rendered foreground against a joint whole-scene reference. Look for
background details that should appear through gaps during the exposure, especially when
the focus plane or the foreground moves.

## Source notes

_Physically Based Rendering_, fourth edition, describes thin-lens sampling in “Projective
Camera Models”. The foreground example draws on AnyWater, revision `1cee9b08e344`,
`film/encounter/flyby.js` lines 52–73. Its stratified shutter and pupil samples cover
a foreground pass.
