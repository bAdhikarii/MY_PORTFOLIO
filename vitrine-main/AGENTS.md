# Repository guide

Mechanical invariants (formatting, lint, TypeScript types, scene metadata, previews, module boundaries, `@ui-sdk/react` controls, naming, WebGPU/TSL static checks, and bilingual README/skills sync) are enforced by:

```sh
pnpm format:check && pnpm lint && pnpm lint:py && pnpm typecheck && pnpm test && pnpm verify && pnpm build
```

Only the irreducible engineering and artistic judgments below live here:

- **Opt-in toolkit, never a template:** Use `@engine/three/*` (`volumetric-water`, `atmosphere`, `procedural-bump`, `createCappedHdrRenderTarget`, `asset-loader`) and `@engine/core/soundscape` only when the concept calls for them. Never force studio radial backdrops, water, or diorama budgets onto full-bleed worlds; size local assets to the scene scope (`<= 3.5 MB` compact diorama/prop, `<= 10 MB` close-up hero vehicle/cockpit/product, `<= 15 MB` multi-room interior, or VRAM/cold-start-bounded open-data streaming).
- **Flagship craft & capability-boundary honesty:** Hold every 3D work to true metric proportions, expressive silhouettes, exact physical contact, and layered PBR weathering sculpted by motivated practical lights. Never fake photoreal organic anatomy (mammals, humans, faces, soft draped cloth) with primitive procedural tubes—import/retarget a sculpted rig, reframe around an achievable anchor, or confirm an explicit stylized direction upfront.
- **Framing & HUD breathing room:** Frame each scene's default camera (`Shot 1`) with comfortable margin clear of HUD overlays across desktop viewports (including wide/short `1440×700`), preserving clear sightlines to hero subjects and supporting details.
- **Live 0.5-second perceptual critique & ruthless subtraction:** Verify every visual, shader, material, camera, or layout change in live Chrome WebGPU across default HUD framing, alternate/operator views, and macro close-ups. Compare frames directly against real or stylistic references and delete any fake-looking secondary gimmick 100% rather than leaving it weak.
- **Copy & previews:** Keep UI copy and non-zh-CN docs crisp and in English (one clear implementation prompt per work). Re-capture hover previews (`node scripts/capture-previews.mjs <slug>`) whenever a work's visuals change meaningfully, and keep temporary review screenshots outside tracked directories.
- **Keep rules & comments lean:** Add new deterministic invariants to `.oxlintrc.json`, types, `scripts/verify-repo.mjs`, or `check_webgpu.mjs` instead of prose; never hardcode single-scene special cases into `AGENTS.md` or `skills/`; omit comments that narrate _what_ code does and comment only non-obvious _why_ or public API contracts.
