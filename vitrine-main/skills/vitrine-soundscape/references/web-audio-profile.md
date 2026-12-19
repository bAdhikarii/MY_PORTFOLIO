# Example Web Audio mix and mastering profile

These settings describe one graph and one delivery target. Choose the time constants, levels,
platform behavior and output format for the actual source, listener and destination. Check
the encoded output. Discard presets that obscure the intended detail.

| Audible symptom                | Possible treatment                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| Sine/square beep for an impact | `2–8 ms` filtered noise transient + resonant body (bandpass Q `4–20` or modal modes) |
| Short 1 s noise loop           | `12 s` equal-power crossfaded noise buffer, random start offset per source           |
| Static wind filter             | Cutoff modulated by 2–3 LFOs at irrational ratios (`f₀`, `f₀·√2`, `f₀·φ`)            |
| `setInterval` rain / same step | Stochastic scheduling; per-hit detune `±3–8%`, gain `±2 dB`, filter `±10%`           |
| Dry output / hard clip         | Space-calibrated stereo convolution IR send; `WaveShaperNode` tanh (`drive ≈ 2.6`)   |

## Master Bus & W3C Compressor Makeup Compensation

```text
sources (synth / clips / streams) → layer gain → panner ─┬──────────────────→ glue compressor
                                                         └→ send → convolver → verb return ─┘
glue (−14 dB, knee 18, ratio 3.2, 8 ms / 220 ms) → high-shelf −4.5 dB @ 6.2 kHz
  → peakProtect (−1.5 dB, knee 0, ratio 20, 1 ms / 50 ms) → trim (−2.5 dB ≈ 0.75) → master → dest
```

Share the audible control path across layers. Size voice allocation against the actual
device and overlap. A compressor may add automatic makeup and still pass transient peaks.
Compare the level before and after each stage with a slow sweep and a short impulse.
Set trim from the measured response. An offline true-peak requirement needs an independent
meter after processing and after final encoding.

## Autoplay and parameter scheduling

Distinguish requested sound state from the platform's permission to play. Request unlock
within an eligible user gesture when required. Resume pending layers once and preserve
their latest settings. Recheck after interruption and handle disposal during unlock.

- **Example envelope** — Smooth changes from the current audible value. A positive floor
  supports exponential ramps. After fading, mute or disconnect to reach digital silence.
  Handle scheduled ramp interruptions using a continuous handoff.

```ts
const now = ctx.currentTime;
gain.gain.cancelScheduledValues(now);
gain.gain.setTargetAtTime(Math.max(0.0001, target), now, rampSeconds / 3); // ≈ 95% at 3τ
```

- Mute `0.0001` (`τ = 0.08 s`), unmute `volume` (`τ = 0.16 s`). New layers fade up from `0.0001`;
  removed layers ramp to `0.0001` before `stop()`. One-shots: `setValueAtTime(0.0001, t)` →
  `linearRampToValueAtTime(peak, t + attack)` → `exponentialRampToValueAtTime(0.0001, t + decay)`.
  For continuous controls, schedule changes only when the target moves enough to matter.
  A slower, smoothed control rate can remove main-thread churn. Check fast panning for
  stepping or lag. Schedule discrete attacks at their actual audio times.

## Loudness Hierarchy, Spatialization & Disposal

| Role                   | Level target                                    | Typical gain                       |
| ---------------------- | ----------------------------------------------- | ---------------------------------- |
| Ambient bed            | `−24 to −18 LUFS` steady (sum `<= 0.8` pre-bus) | `0.25–0.50` per layer              |
| Secondary texture      | `6–10 dB` under bed                             | `0.03–0.15`                        |
| Foley / diegetic clips | `6–12 dB` above bed, `<= −6 dBFS`               | `0.30–0.90 × energy`               |
| Hero event / Master    | Brief `−3 dBFS` soft-clipped; `< −1 dBFS` live  | glue + peakProtect + trim (`0.75`) |

- **Reverb return by space:** fresh snow `0.05–0.10` (driest), open field `0.08–0.15`, forest
  `0.18–0.28`, stone courtyard `0.30–0.42`, canyon/hall `0.40–0.65`.
- **Spatial & occlusion:** `StereoPannerNode` for granular beds; `PannerNode` (`HRTF`, `inverse`,
  `refDistance ≈ size`, `<= 8` active) for point sources; sync `AudioListener` with Firefox
  `setPosition`/`setOrientation` fallback. Air absorption: `fc(d) = clamp(20000·e^(−d/d_air), 350, 20000)`.
  Occluded raycast: drop cutoff (`450–900 Hz`), direct gain `−6 to −12 dB`, lift reverb send.
- **Example teardown for an owned context** — set `disposed = true` first → `clearTimeout` all tracked timers →
  pause/detach `HTMLAudioElement` streams (`pause`, `removeAttribute('src')`, `load`) → `stop()` &
  `disconnect()` every source/LFO/layer/master node → clear maps/caches & remove listeners →
  `await ctx.close()`. Verify `3×` remounts clean.

## Offline Deterministic Capture & References

Capture video muted, render audio offline via `OfflineAudioContext(2, Math.ceil(48000 * duration), 48000)`
using the same `buildMasterChain(ctx)`, seeded `mulberry32`, and context-agnostic `(ctx: BaseAudioContext, dest, t, rng)`
synths (mix static clips via `decodeAudioData`; omit live streams). For a `−1.0 dBTP` target use FFmpeg
`alimiter`/`loudnorm`, audit with `ffmpeg -i mix-master.wav -af ebur128=peak=true -f null -`, and
mux (`-c:v copy -c:a aac -b:a 256k -ar 48000 -shortest`).
