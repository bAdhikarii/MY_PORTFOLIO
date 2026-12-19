# Contributing to Vitrine

[Code of conduct](CODE_OF_CONDUCT.md)

## Report a bug or propose a work

Search [existing issues](https://github.com/felixpy/vitrine/issues) first, then open a [bug report or feature request](https://github.com/felixpy/vitrine/issues/new/choose). English and Simplified Chinese are both welcome.

For rendering or visual bugs, include the scene name or URL, steps to reproduce, expected and actual behavior, browser + GPU + OS details, and a screenshot or short clip.

## Add or modify a 3D work

1. Use Node.js 22+ and `pnpm` (`pnpm install && pnpm dev`). Scaffold new scenes with `pnpm new:scene <slug> --engine=three`.
2. Run `node scripts/capture-previews.mjs <slug>` for the hover poster and video, then add `--social` for the 1200 × 630 scene card. Copy the poster to `docs/previews/<slug>.webp`. Set `PREVIEW_BASE_URL` to use a different local server.
3. Follow [AGENTS.md](AGENTS.md) and Conventional Commits (enforced by Husky + `commitlint` + CI).

## Verify before opening a pull request

```sh
pnpm format:check && pnpm lint && pnpm lint:py && pnpm typecheck && pnpm test && pnpm verify && pnpm build
```

For visual changes, verify live WebGPU rendering in Chrome across Day and Night gallery themes and attach before-and-after screenshots or recordings in the pull request.
