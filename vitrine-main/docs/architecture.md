# Architecture

Most of Vitrine's architecture lives directly in typed code and config (`src/app/scene-registry.ts`, `src/components/SceneShell.tsx`, `src/engine/three/ThreeWebGPUViewport.tsx`, `vite.config.ts`, `wrangler.jsonc`, `worker/index.ts`, and `scripts/verify-repo.mjs`). This file documents only the cross-layer design intent and external deployment topology that cannot be derived from local code alone.

## Layer boundaries (enforced by `pnpm verify`)

- `src/app/` — shell routing, subpath URL helpers (`withBaseUrl`), registries, media hooks, and `ThemeContext`.
- `src/components/` & `src/pages/` — gallery chrome, `SceneShell` + `src/components/shell/` (`?clean=1`, `window.__STAGE__`, top bar, overlays), and `src/components/inspector/` (Studio Inspector).
- `src/engine/` — reusable, scene-agnostic Three.js WebGPU/TSL (`atmosphere/`, `volumetric-water/`, `asset-loader.ts`, `procedural-bump.ts`) and Web Audio (`core/soundscape/`) toolkit; cannot depend on `src/scenes/` or `src/pages/`.
- `src/scenes/<slug>/` — self-contained, code-split 3D works discovered automatically via `import.meta.glob`; cannot cross-import other scenes, and non-`ui/` / non-`index.tsx` modules cannot depend on `./ui/*`.

## Alpine flight demo

The gallery route `three-cirrus-flight` hosts one SR22T G7. Its original chase camera, cruise parameters, five views, weather controls, radios and cockpit use the shared shell. The full simulator lives in a separate Tailfin repository. Neither project imports the other.

`config/regions.catalog.ts` separates the Jungfrau map reference from the aircraft spawn. The seven-waypoint circuit starts over the Jungfrau. Bank and rudder inputs disengage the autopilot. The ocean follows the viewer, and manual flight has no distance limit or automatic course correction. Reset returns to the original pose.

`simulation/lateral-control.ts` limits roll rate and acceleration as a key is held. Releasing the key commands a smooth return to level flight. The lift component in a bank changes the ground track according to true airspeed. Pedal input produces a small bank and a temporary nose offset relative to the track. The camera and instruments use the resulting attitude. Short taps survive a redraw, while pause, reset and focus loss discard pending input.

`world/geo-math.ts` defines a single radial shoreline around the Swiss terrain. The mountain core keeps its elevation within 15.2 km. Beyond it, a smooth shelf descends to the seabed before the atlas boundary. The same mask drives the fallback height sampler, elevation stitching, imagery and instrument map. The scheduler clips its tile plan to the Alpine footprint even when the aircraft leaves it. The coastline is fictional.

Run `blender --background --factory-startup --python studio/three-cirrus-flight/build.py` to regenerate the aircraft. Run `node scripts/capture-previews.mjs three-cirrus-flight` with the local preview running, then repeat with `--social`. The recorder waits for base and detail tiles before taking fixed-step frames. `tests/cirrus-physics.test.ts` checks the coastline, circuit and a manual flight of more than 410 km followed by an opt-in return.

## Scene link previews

The Vite plugin in `scripts/scene-cards.ts` emits `scenes/<slug>.html` with the scene title, description, canonical URL and individual Open Graph and X image. A scene can supply a `siteName` for its browser title and sharing cards. Skyborne Atlas links to the Felix Yang portfolio in a separate tab to preserve the running flight. The public scene URL resolves to that document before JavaScript starts. The Worker preserves the public mount path and query string when redirecting a trailing slash or `.html` to the canonical scene URL. Social images live at `previews/<slug>-social.jpg`.

## Cross-repo deployment topology (`felixpy.com/vitrine`)

The Worker entry point exports only the request handler. Shared cache values and path helpers live in `worker/asset-policy.ts` so that the Workers runtime can load the entry module.

The production app is deployed as Cloudflare Workers Static Assets (`wrangler.jsonc` + `worker/index.ts`) on Custom Domain `vitrine.felixpy.com` with `VITE_BASE_PATH=/vitrine/`.

The root portfolio site (`felixpy.com`) lives in a separate Vercel repository whose `vercel.json` proxies `/vitrine` and `/vitrine/:path*` to `https://vitrine.felixpy.com/vitrine/...` while keeping root DNS on Vercel. `worker/index.ts` canonicalizes `/vitrine` (and preview root `/`) to `/vitrine/`, strips the `/vitrine` prefix before serving `env.ASSETS`, and applies differentiated edge cache + CORS headers: `public, max-age=31536000, immutable` for top-level Vite content-hashed build assets (including Vite-bundled Three.js Draco WASM/wrapper assets, with no `public/draco/` directory) and `public, max-age=300, stale-while-revalidate=86400` for unhashed `/assets/<slug>/...` scene bundles/textures and `/previews/...` (skipping `text/html` SPA fallbacks).
