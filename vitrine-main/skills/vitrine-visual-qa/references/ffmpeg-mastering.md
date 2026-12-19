# FFmpeg Mastering

Purpose: verified commands to turn stepped PNG frames into platform-safe 60 fps masters, hover
previews, and posters, plus the `ffprobe` values that prove each spec.

## Contents

1. H.264 showcase master from a PNG pipe
2. Color: why TV range and explicit BT.709 tags
3. Rate control, GOP and faststart
4. Audio muxing
5. 9:16 vertical deliverable (`1080×1920`)
6. VP9 hover preview and WebP poster
7. Why never GIF
8. Verification (`ffprobe` table, atom order, opt-in `framemd5`)

---

## 1. H.264 Showcase Master from a PNG Pipe

```bash
<frame-producer> | ffmpeg -y -f image2pipe -framerate 60 -i - \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709" \
  -an -c:v libx264 -profile:v high -level:v 4.2 -preset slow -crf 16 \
  -maxrate 16M -bufsize 32M -g 120 -pix_fmt yuv420p \
  -color_range tv -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -movflags +faststart master-1080p60.mp4
```

From numbered files instead of a pipe: `-framerate 60 -i frames/%05d.png` (same output args).
`-framerate` on the input produces CFR; never use `-r` on the output to "fix" a variable-rate
capture — it duplicates or drops frames.

| Flag                           | Why                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| `-profile:v high -level:v 4.2` | Universal hardware decode; `4.2` is the lowest level allowing `1080p60`                 |
| `-preset slow`                 | `≈ 8–12%` smaller than `medium` at equal quality; `veryslow` saves `≈ 3%` for `2×` time |
| `-crf 16`                      | Visually lossless for gradients/fog; platforms re-encode, so feed them headroom         |
| `-maxrate 16M -bufsize 32M`    | Caps bitrate spikes (particles, foliage) within social ingest limits                    |
| `-g 120` (`fps × 2`)           | 2 s GOP: fast seeking, matches platform segmenters                                      |
| `-pix_fmt yuv420p`             | `4:4:4`, `4:2:2`, or 10-bit fail on many mobile players and browsers                    |
| `+faststart`                   | Places `moov` before `mdat` so playback starts before full download                     |

CRF guide (1080p60 3D renders): `14` archival, **`16` showcase**, `18` web embed, `20–23` drafts.
Each `+6` CRF roughly halves bitrate. For fast drafts, capture JPEG quality 98 with
`-preset veryfast -crf 20`; never ship drafts.

---

## 2. Color: Why TV Range and Explicit BT.709 Tags

Browser screenshots are full-range sRGB RGB. Video players expect limited ("TV", `16–235` luma) YUV
with an explicit color matrix.

- **Matrix:** `scale=out_color_matrix=bt709` converts RGB → YUV with BT.709 coefficients. Without
  it, `swscale` defaults to BT.601 and reds/greens shift hue.
- **Range:** `out_range=tv` maps `0–255` to `16–235`. Full-range files read as TV range look
  **crushed**; TV-range files flagged as full look **washed out**. Pixels and metadata must agree.
- **Tags:** primaries, transfer, and matrix must all read `bt709`; untagged files are guessed
  inconsistently across Safari, Chrome, QuickTime, and mobile galleries.
- **FFmpeg 7+ pitfall:** frames leaving the filter graph carry per-frame color properties, and
  untouched properties stay `unknown` — overriding output flags `-color_primaries` / `-color_trc`.
  Always append `setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709` at the
  end of `-vf` (and keep the output flags for older builds).

---

## 3. Rate Control, GOP & Faststart

- One-pass CRF + VBV (`maxrate`/`bufsize`) is right for showcase masters; use two-pass ABR only
  when an exact file size is required (`-b:v 12M -pass 1 -f null /dev/null`, then `-pass 2`).
- Social re-encoders punish 1080p60 masters below `≈ 8 Mb/s` (visible blocking in fog, water,
  particles); above `≈ 20 Mb/s` some uploaders reject or re-encode aggressively.
- Keep `bufsize = 2 × maxrate`.
- Optional closed-GOP loop tuning: `-x264-params keyint=120:min-keyint=120:scenecut=0` starts every
  segment on an I-frame.

---

## 4. Audio Muxing

Render audio offline (`vitrine-soundscape`) and mux after video without re-encoding video:

```bash
ffmpeg -y -i master-1080p60.mp4 -i soundtrack.wav \
  -map 0:v:0 -map 1:a:0 -c:v copy \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -shortest -movflags +faststart master-1080p60-audio.mp4
```

- `-c:v copy` keeps the video stream bit-exact.
- `48 kHz` is the video standard (`44.1 kHz` sources get resampled by platforms).
- `-shortest` trims to the shorter stream so the tail is never frozen or black.
- Loudness target: `-af loudnorm=I=-14:TP=-1.5:LRA=11` for social/music masters; ambient beds sit
  cleanly at `−24` to `−18 LUFS` integrated (`<= -1.0 dBTP`).
- Fade edges to prevent clicks: `-af "afade=t=in:d=0.3,afade=t=out:st=14.6:d=0.4"`.

---

## 5. 9:16 Vertical Deliverable (`1080×1920`)

**Reframe natively in the 3D camera — never blind center-crop a 16:9 master:** cropping 16:9 to
9:16 discards 68% of the horizontal frame and slices off silhouettes.

1. Set the headless viewport to `1080 × 1920` (aspect `0.5625`).
2. Recompute horizontal FOV: `hFOV = 2 · atan(tan(vFOV / 2) · 0.5625)` — e.g. at `vFOV = 27°`
   (`50 mm`), `hFOV` drops from `46.2°` (`16:9`) to `15.4°` (`9:16`), so pull back or widen `vFOV`
   deliberately to keep `8–12%` horizontal margins.
3. Respect mobile safe zones: keep focal subjects clear of the top 14%, bottom 20%, and rightmost
   15% UI chrome.
4. Pipe the `1080 × 1920` PNG stream into the exact same H.264 High@4.2 BT.709 TV-range command from
   §1, and audit with:

```bash
# Replace skills/vitrine-visual-qa/ with <skill-dir>/ when installed externally
python3 skills/vitrine-visual-qa/scripts/contact_sheet.py master-1080x1920-60p.mp4 \
  --expect-fps 60 --expect-size 1080x1920 --cols 4 --rows 2 --width 270
```

---

## 6. VP9 Hover Preview & WebP Poster

Hover previews autoplay muted in galleries and must load instantly:

```bash
ffmpeg -y -i master-1080p60.mp4 -an \
  -vf "fps=30,scale=960:600:force_original_aspect_ratio=increase:flags=lanczos,crop=960:600" \
  -c:v libvpx-vp9 -crf 34 -b:v 1400k -maxrate 1900k -bufsize 2800k \
  -deadline good -cpu-used 2 -row-mt 1 -pix_fmt yuv420p preview.webm
```

- `960 × 600` (`16:10`) fills card thumbnails cleanly without letterboxing; `lanczos` preserves fine
  edges; target `2–6 s`, `<= 1.5 MB`.

Poster from frame 0 of Shot 1 (same crop):

```bash
ffmpeg -y -ss 0 -i master-1080p60.mp4 -frames:v 1 \
  -vf "scale=960:600:force_original_aspect_ratio=increase:flags=lanczos,crop=960:600" poster.png
cwebp -q 90 poster.png -o poster.webp
```

Many FFmpeg builds lack `libwebp`; `cwebp` or Chrome's
`Page.captureScreenshot({ format: 'webp', quality: 90 })` are reliable alternatives.

---

## 7. Why Never GIF

GIF is 256-color, 1-bit alpha with weak inter-frame compression: a 5 s `960 × 600` clip is 10–30×
larger than VP9 and bands every sky, fog, and water gradient. Use VP9/WebM (or H.264 MP4) with
`muted autoplay loop playsinline`.

---

## 8. Verification (`ffprobe`, Atom Order, Opt-In `framemd5`)

Run `python3 skills/vitrine-visual-qa/scripts/contact_sheet.py master-1080p60.mp4 -o /tmp/sheet.png`
(or `<skill-dir>/scripts/contact_sheet.py`, with `--audit-only` for spec check without tiling).
Manual `ffprobe` inspection:

```bash
ffprobe -v error -select_streams v:0 -show_entries \
  stream=codec_name,profile,level,pix_fmt,width,height,r_frame_rate,avg_frame_rate,nb_frames,color_range,color_space,color_primaries,color_transfer \
  -of default=nw=1 master-1080p60.mp4
```

| Field                                    | Expected (showcase master)                |
| ---------------------------------------- | ----------------------------------------- |
| `codec_name` / `profile` / `level`       | `h264` / `High` / `42`                    |
| `pix_fmt`                                | `yuv420p`                                 |
| `width × height`                         | `1920 × 1080` (or `1080 × 1920` for 9:16) |
| `r_frame_rate` & `avg_frame_rate`        | `60/1` (equal ⇒ CFR)                      |
| `nb_frames`                              | `duration × 60` (± 1)                     |
| `color_range`                            | `tv`                                      |
| `color_space` / `primaries` / `transfer` | `bt709` / `bt709` / `bt709`               |
| audio `codec_name` / `sample_rate`       | `aac` / `48000`                           |

Faststart: top-level MP4 atoms must order `ftyp`, `moov`, ..., `mdat` (verified automatically by
`contact_sheet.py`).

### Opt-in determinism debug (`framemd5`)

Do **not** double-render every export by default. Run `framemd5` only when you suspect
non-determinism (drifting cues, inconsistent takes, unseeded RNG, or a wall-clock leak):

```bash
ffmpeg -v error -i take-a.mp4 -map 0:v -f framemd5 a.md5
ffmpeg -v error -i take-b.mp4 -map 0:v -f framemd5 b.md5
diff a.md5 b.md5 && echo DETERMINISTIC || diff a.md5 b.md5 | head -4
```

The first differing frame pinpoints the exact frame where non-deterministic state entered.
