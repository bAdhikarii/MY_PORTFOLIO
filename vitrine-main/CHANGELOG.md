# Changelog

All notable changes to **Vitrine** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html) and [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

## [0.1.0] - 2026-12-07

### Added

- **Vitrine** interactive WebGPU portfolio gallery with Day / Night themes, on-demand hover-to-play VP9 `.webm` previews, searchable multi-tag filtering, `/` instant search, one-click implementation prompt copy, and responsive mobile/desktop HUD with `@ui-sdk/react` primitives (including collapsible bottom drawer Studio Inspector and searchable scene switcher).
- **`/skills` open-source Agent Skills directory** featuring `npx` / Agent Prompt one-click copy and direct GitHub links to all 8 standalone 3D craft skills under `skills/` (`vitrine-director`, `vitrine-creative-direction`, `vitrine-lookdev`, `vitrine-blender`, `vitrine-threejs-webgpu`, `vitrine-soundscape`, `vitrine-visual-qa`, `vitrine-cinematography`).
- Three flagship Three.js r187 WebGPU + TSL interactive works backed by headless Blender 5.x Draco GLB + WebP PBR asset pipelines (`<= 3.0 MB` per scene) and procedural Web Audio soundscapes:
  - **Leopard 2A7V — Urban Combat** — Rebuilt high-detail Leopard 2A7V with arrowhead wedge turret, 120mm L/55A1 cannon recoil and blast plumes, articulated Diehl tracks, grazing tracer ricochets, autonomous PERI R17 scanning, raycasted laser dot, 2100K sodium streetlamp volume, and `TSL reflector()` crater puddles.
  - **Impossible Portal Station** — Rain-soaked midnight Japanese station cutaway (`未知駅`) with bolted civil-engineering foundation, wet puddle reflections, 2-second railway block signal, ginger station cat, and a slowly rotating dual-sided HDR portal bridging rainy Tokyo and sunlit autumn Kyoto.
  - **Solitary Angler on Snowy River** — Winter river cove cutaway with panda angler in a wooden skiff, warm Jiangnan cottage with fBM woodsmoke, snow-laden pines, night herons, swimming koi, 65k GPU compute snowfall, interruptible hydraulic fill/drain water simulation, and full screen-space refractive optical water with planar reflections and Voronoi caustics.
- Deterministic 60fps 1080p BT.709 showcase video capture (`scripts/record-showcase.mjs`), hover preview capture (`scripts/capture-previews.mjs`), and Cloudflare Workers Static Assets deployment setup (`wrangler.jsonc` + `worker/index.ts`).
- Open-source repository governance and DX tooling: `AGENTS.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `LICENSE`, GitHub CI workflow, `oxfmt`, `oxlint`, `husky`, `lint-staged`, and `commitlint`.
