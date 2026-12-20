# Isle of Reverie

**An interactive Three.js garden — two floating islands, live weather, drifting time.**

![Isle of Reverie preview](public/og-image.jpg)

Explore a pavilion island and a lakeside house island in a living diorama: the
clock moves the sun, weather rolls in as rain and mist, four seasons recolor the
foliage, and every setting takes effect instantly in the scene. Capture the view
you like as a desktop wallpaper, right from the browser.

## Features

- **Time of day** — local clock, dawn, noon, dusk and night with matching light,
  plus a thin band of sky and horizon above the lake, and a far ring of
  snow-capped mountain ridges (real meshes, so they also show in the water)
- **Weather** — clear, mist, drizzle, rain and dry wind (with wet-surface response)
- **Four seasons** — spring blossoms with drifting petals, summer greens, autumn warmth with falling leaves, winter snow
- **Quality tiers** — standard / high / ultra (shadow resolution & pixel budget)
- **Procedural scene** — terrain, pavilion, lotus colonies, lilies, pines,
  scholar rock, koi, cranes, clouds, ridge backdrop are all generated in code. The only external
  asset is the keeper avatar (`public/models/keeper.glb`, about 0.9 MB); the
  scene falls back to a procedural keeper if it fails to load.
- **Soundscape** — generative ambient audio with volume and note-density mixes
- **Wallpaper export** — one click renders a 1920×1080 PNG of the current view
- **Responsive** — compact touch controls on phones, `?clean=1` for chrome-free views

## Run

```sh
npm install
npm run dev       # http://localhost:5173
```

```sh
npm run typecheck # tsc --noEmit
npm run build     # typecheck + production build -> docs/
npm run preview   # serve the production build
```

`npm run build` writes to `docs/`, which is committed so any static host can
serve the site directly. The root `index.html` is dual-mode: under Vite it runs
the dev server; on a plain static host it falls back to the prebuilt bundle in
`docs/assets/` (this is how the GitHub Pages deployment works).

## Capture (headless screenshots)

```sh
npm i -D playwright-core @sparticuz/chromium   # once
npm run capture -- --out shot.png --w 1280 --h 720
npm run capture -- --url "http://localhost:5173/?clean=1&view=pavilion" --out pav.png
```

The script waits for the app's `data-ready` signal, then screenshots via CDP
and reports the on-screen failure notice if the scene never starts.

## Automation bridge

The page exposes `window.__STAGE__` for headless QA and tooling:

```js
__STAGE__.setPaused(true)        // freeze the render loop
__STAGE__.stepFrame()            // render one frame while paused
__STAGE__.setHudVisible(false)   // same as ?clean=1
__STAGE__.setControlsOpen(true)
__STAGE__.call("chooseWeather", "rain")
__STAGE__.capture()              // data-URL of a 1920×1080 render
```

## Project layout

```
index.html            dual-mode entry (Vite dev / static fallback + OG tags)
src/App.tsx           React shell: settings panel, audio, stage bridge
src/garden/           the scene — engine, terrain, pavilion, estate, flora,
                      lotus, lilies, birds, rain, sky … (pure three.js)
src/audio.ts          generative soundscape
docs/                 committed build output (deploy target)
scripts/capture.mjs   headless screenshot tool
```

## References

- Art direction references **浮生一隅 (Isle of Reverie)** by 歸藏 ([@op7418](https://x.com/op7418/status/2131590027503436112)) — the scene is an original
  procedural homage, not a copy of its code or assets.
- `vitrine-main/` is kept as an engineering reference: the open-source
  **[Vitrine](https://github.com/felixpy/vitrine)** WebGPU gallery by
  Felix Yang (MIT) — source of the `?clean=1`, `__STAGE__`, capture-script and
  build-hygiene patterns adopted here.
