# Shorebreak — reconstruction notes

Target: `https://shorebreak-living-coast.netlify.app/`
Method: shipped-artifact reverse engineering (REA workflow — capture the built
artifact, inventory modules and evidence, reconstruct from the artifact, then
verify the reconstruction against that evidence).

## 1. Artifact inventory (evidence)

| Shipped file | Bytes | Role |
| --- | --- | --- |
| `/` (document) | 14,319 | Static shell: `#stage`, loading screen, header, control dock, help/settings panels, film dialog, HUD, touch stick |
| `assets/index-C6TEDoBw.js` | 2,207 | Vite entry: modulepreload polyfill, `window.__loading` / `__loadError`, retry wiring, deferred engine import |
| `assets/preload-helper-uBIymjUX.js` | 1,233 | Vite dependency preload helper |
| `assets/main-CIxRMmyv.js` | 1,649,119 | The application: bundled Three.js r186, ocean + surf shaders, terrain, palms, surf audio, camera rig, video export |
| `assets/lil-gui.esm-riACrVWc.js` | 30,635 | Debug GUI, imported only when the URL carries `?gui` |
| `assets/index-l_OryDzq.css` | 15,786 | Entire interface stylesheet; no external fonts or images |
| `favicon.svg` | 297 | Inline SVG mark |

Runtime payloads the engine requests — recovered by tracing every `fetch` and
`loadAsync` call site in `main-CIxRMmyv.js`:

- `/assets/palms-r6/manifest.json` — 12 palm parts (2 seeds × 3 tiers × trunk/leaves)
- `/assets/palms-r6/palm-*.bin.gz` — quantised geometry; the loader negotiates
  `.bin` vs `.bin.gz` based on `DecompressionStream` availability
- `/assets/palms-r6/bark-{diff,normal,rough}.webp`
- `/assets/coast-r8/{rock,sand}-{diff,normal-rough}.webp` and `{rock,sand}-height.jpg`
- `/assets/coast-r8/{swash,churn}.mp3` — two surf layers, decoded via Web Audio
- `/assets/stone-r6/stone-{diff,normal,rough}.webp`

Nothing else leaves the page: the only URLs inside the bundle are the XHTML
namespace and a JCGT citation comment next to the GGX importance sampler.

Engine facts established from the code, not guessed:

- `THREE.WebGLRenderer` with `preserveDrawingBuffer: true` (PNG frames and the
  6-second video export read back from the canvas) and `autoClear = false`.
- Hard requirements: WebGL2 plus `EXT_color_buffer_float`; missing either one
  routes to `window.__loadError`.
- Uniform block `JE` drives the surface: `uInjMass`, `uInjSpeed`, `uChop`,
  `uWind`, `uDeepColor`, `uWaterAtten`, `uMilkColor`, `uGlowTint`, event rings
  `uEvtA…uEvtG`, plus opaque/back depth for underwater compositing.
- Scene state persists under `shorebreak-quality`, `shorebreak-resolution`,
  `shorebreak-beach`.
- Query surface: `?t=&speed=&paused=&loop=&dpr=&w=&h=&noshake=&capture=&gui=&season=`.
- Terrain credits in the help panel cite Copernicus WorldDEM-30; horizon
  profiles are pre-baked from that data.

## 2. Reconstruction

Because the deliverable is a single served `dist/index.html`, external chunk
files and `/assets/...` requests have nowhere to go. Rather than rewrite the
engine, the reconstruction keeps it untouched and changes only what cannot
survive inlining:

1. **Document shell** — head metadata, title, all body markup and the whole
   stylesheet reproduced verbatim (`tools/assemble.py`).
2. **Chunk bridge** — exactly four module-boundary lines are edited, each
   asserted so a silent miss fails the build:
   - `export{n as t};` → publishes `__sbPreload`
   - `export{h as GUI,h as default};` → publishes `__sbLilGui`
   - engine `import{t as e}from"./preload-helper…"` → local `e` from `__sbPreload`
   - both dynamic `import("./…")` sites → resolved against the published objects
   Two structural constraints were found by testing, not assumed:
   - the engine chunk uses **top-level `await`**, so it installs as an `async`
     arrow rather than a plain function;
   - it reads `window.__loading` / `__loadError`, so the entry chunk must run
     first and start the engine afterwards — the shipped order, where the entry
     `import()`ed it.
3. **Asset layer** (`tools/shim.js`) — all 27 asset URLs resolve from inline
   data URLs (23 unique blobs; identical palm trunks are stored once). The
   patched `fetch` also serves the uncompressed `.bin` by inflating the stored
   `.gz` at request time, so the shipped feature test for `DecompressionStream`
   keeps working in both branches. Image loads are remapped at the
   `HTMLImageElement.src` accessor, which is what the bundled `ImageLoader`
   assigns to. Unknown and third-party URLs pass through untouched.
4. **React entry** (`src/App.tsx`) — the single guarded trigger for
   `window.__shoreBoot()`, idempotent under StrictMode's double effect.

Regenerate and check:

```bash
python3 tools/assemble.py     # vendor/shore -> index.html
npm run build
node tools/verify-assets.mjs  # asset layer, byte lengths, remapping
python3 tools/verify.py       # 44 shell / engine / control-surface checks
node tools/verify-boot.mjs    # boots the built doc in jsdom (optional dep)
```

## 3. Verification results

- `verify-assets.mjs` — 27 registry entries, 23 unique blobs, **39/39** requested
  URLs answered with byte-exact lengths (including the 12 inflate-to-`.bin`
  paths); remap confirmed for absolute, relative, `setAttribute` and
  query-suffixed sources; unregistered and cross-origin URLs left alone.
- `verify.py` — **44/44**: body markup identical to the shipped page, head
  metadata identical apart from the two references deliberately inlined,
  stylesheet embedded verbatim, all control elements and engine strings present,
  no dangling chunk imports.
- `verify-boot.mjs` — the built document runs its real chain: bundle evaluates,
  React mounts, `__shoreBoot` fires, the entry installs its loading/error hooks,
  the engine executes past its top-level awaits (`document.body.className`
  becomes `explore`), and with no GPU available it lands precisely on the
  shipped failure path — “The coastline could not open. Try reloading with
  hardware acceleration enabled.” plus the retry control.
- Headless Chromium could not be used here: the sandbox lacks the system
  libraries it needs (`libnss3`) and is not root, so a pixel-level comparison
  against the live site is the one check left open.
