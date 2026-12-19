# Vitrine capture and delivery profile

These examples describe the bundled tools. Resolve paths relative to the installed skill
when outside the repository. The host project and requested medium determine the acceptance
criteria. A different capture system can supply equivalent evidence. Keep the distinction
between a camera diagnostic, a runtime measurement and a finished deliverable.

## Technical diagnostics

Replace `skills/vitrine-visual-qa/` with `<skill-dir>/` when installed externally:

```bash
# 1. Targeted lossless PNGs + console/GPU check + WebGPU p95 + 3x remount leak probe
node skills/vitrine-visual-qa/scripts/capture_stage.mjs \
  --url http://localhost:5173/scenes/<slug> --out /tmp/qa --shots hud,wide-hud,1,2,3 --perf --remount

# 2. Pixel hygiene (add --allow-black-backdrop for deep space / intentional dark-void studios)
python3 skills/vitrine-visual-qa/scripts/image_audit.py /tmp/qa/shot_1.png

# 3. Optional temporal flicker scan when shimmer, shadow acne, or z-fighting is suspected
node skills/vitrine-visual-qa/scripts/capture_stage.mjs \
  --url http://localhost:5173/scenes/<slug> --out /tmp/qa --shots 1 --temporal 60 --hide-particles
python3 skills/vitrine-visual-qa/scripts/image_audit.py /tmp/qa/shot_1.png \
  --temporal-dir /tmp/qa/temporal --ignore-isolated-pixels --heatmap /tmp/qa/flicker.png
```

Use the following profile to interpret the example audits. A clipped light, a black background or
a fast motion may be intentional. Inspect where a warning occurred and use the target's actual
delivery and hardware requirements.

| Backstop                    | Example target                                                                              | Notes                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Console / GPU errors**    | `0` errors; `isWebGPU: true` on WebGPU targets                                              | Silent WebGL fallback is a blocker                                           |
| **Frame pacing (`--perf`)** | `p95 <= 16.7 ms` (60 fps target)                                                            | Compare rAF callback spacing, animation timestamps and available GPU timings |
| **Pixel & banding**         | `<= 0.5%` clip, darkest corner `>= 3` (unless allowed), smooth-gradient banding `<= 0.35`   | `image_audit.py` flags `INSUFFICIENT_SAMPLE` if no smooth lines exist        |
| **Temporal stability**      | Oscillating flicker `<= 0.25%` outside excluded ROIs                                        | Hide snow/rain/sparks via `setParticlesVisible(false)`                       |
| **Disposal (`--remount`)**  | `geometries` & `textures` return to baseline across `3×` mount/unmount                      | Zero upward trend in GPU memory or JS heap                                   |
| **Audio (when shipped)**    | True peak `<= -1.0 dBTP`, zero clicks (`ffmpeg -i mix.wav -af ebur128=peak=true -f null -`) | Ambient `-24` to `-18 LUFS`; music/social `-14 LUFS`                         |

**No-browser fallback:** if live rendering is unavailable, state clearly that live visuals are
**unverified**, run static checks (`lint`, `typecheck`, `build`, asset audits, `image_audit.py` on
provided frames), and identify the missing evidence.

## Deterministic capture and example deliverables

For frame-exact work use `window.__STAGE__`. Match output pixels, wait for the actual stage and
its assets, enter manual mode, await reset and apply the initial camera and controls. Count any
positive-time warm-up in the timeline. Use `stepFrame(0)` for a redraw when appropriate. Check
which histories still accumulate. Drive animation, audio cues and active simulation from stepped
time with reproducible inputs. Inspect the first **delivered** frame for loading artifacts.

Common delivery profiles follow. Match the requested medium, framing and pacing.

| Deliverable        | Spec                                                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Showcase 16:9**  | `1920×1080`, **60 fps CFR**, H.264 **High@4.2**, `yuv420p`, **TV range BT.709** (`setparams` + tags), CRF `16`, `16M/32M`, GOP `2 s`, `+faststart` |
| **Vertical 9:16**  | `1080×1920`, **60 fps CFR**, same H.264/BT.709 profile — **reframe natively in 3D**, never blind center-crop                                       |
| **With audio**     | Mux offline WAV: `-c:v copy -c:a aac -b:a 256k -ar 48000 -ac 2 -shortest`                                                                          |
| **Hover / poster** | VP9 WebM (`960×600`, `30 fps`, `lanczos`, CRF `34`, silent, `<= 1.5 MB`) + WebP poster (`q 90`) — never GIF                                        |

```bash
python3 skills/vitrine-visual-qa/scripts/contact_sheet.py master.mp4 -o /tmp/sheet.png --expect-fps 60 --expect-size 1920x1080
```

Run `ffmpeg -f framemd5` on two takes only as an opt-in debug check when non-determinism is observed.
