import type { ComponentType, LazyExoticComponent } from 'react';

export type SceneEngine = 'three' | 'pixi';

export type SceneIntegrationMode = 'imperative' | 'declarative';

export type SceneBackend = 'webgl2' | 'webgpu' | 'auto';

export type SceneStatus = 'stable' | 'experimental' | 'benchmark';

export type SceneTags =
  | readonly [string]
  | readonly [string, string]
  | readonly [string, string, string];

export interface SceneMeta {
  /** Unique URL slug, must match folder name under src/scenes/<id> */
  readonly id: string;
  /** Human-readable display title */
  readonly title: string;
  /** Override the portfolio brand in the document title and link previews. */
  readonly siteName?: string;
  /** Concise public-facing curatorial description shown on portfolio cards */
  readonly subtitle: string;
  /** Short quiet exhibition classification (sentence case) */
  readonly category?: string;
  /** Real-time captured WebM highlight preview shown on card hover */
  readonly previewVideo?: string;
  /** Crisp WebP still frame shown before hover playback */
  readonly previewPoster?: string;
  /** Optional scene-matched backdrop color shown behind the canvas during progressive load */
  readonly backdropColor?: string;
  /** Primary rendering engine */
  readonly engine: SceneEngine;
  /** How the engine integrates with React */
  readonly integration: SceneIntegrationMode;
  /** Preferred graphics backend */
  readonly backend: SceneBackend;
  /** Maturity / intent marker */
  readonly status: SceneStatus;
  /** Broad, general classification tags used for gallery filtering & display (1–3 tags) */
  readonly tags: SceneTags;
  /** Concise implementation prompt describing how to recreate the diorama */
  readonly prompt?: string;
  /** Creation date (YYYY-MM-DD) */
  readonly createdAt: string;
  /** Short interaction guidance shown briefly on canvas entry */
  readonly controlsHint?: string;
  readonly compactControlsHint?: string;
  /** Optional technical notes displayed in the info popover */
  readonly notes?: string;
  /** Whether the Studio Inspector starts expanded (default false for cinema-first presentation) */
  readonly inspectorDefaultOpen?: boolean;
}

export interface RegisteredScene {
  readonly meta: SceneMeta;
  readonly route: string;
  readonly Component: LazyExoticComponent<ComponentType>;
}
