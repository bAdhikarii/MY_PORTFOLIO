import { type ComponentType, lazy } from 'react';
import type { RegisteredScene, SceneEngine, SceneMeta } from './scene-types';

interface MetaModule {
  meta?: SceneMeta;
  default?: SceneMeta;
}

interface SceneComponentModule {
  default: ComponentType;
}

const metaModules = import.meta.glob<MetaModule>('../scenes/*/meta.ts', {
  eager: true,
});

const sceneLoaders = import.meta.glob<SceneComponentModule>('../scenes/*/index.tsx');

function extractFolderId(path: string): string {
  const match = /\.\.\/scenes\/([^/]+)\//.exec(path);
  return match?.[1] ?? '';
}

function buildRegistry(): readonly RegisteredScene[] {
  const seenIds = new Set<string>();
  const entries: RegisteredScene[] = [];

  for (const [metaPath, mod] of Object.entries(metaModules)) {
    const folderId = extractFolderId(metaPath);
    const meta = mod.meta ?? mod.default;
    if (!meta) {
      throw new Error(`[scene-registry] Missing exported "meta" object in ${metaPath}`);
    }

    if (meta.id !== folderId) {
      throw new Error(
        `[scene-registry] Scene id "${meta.id}" does not match folder name "${folderId}" (${metaPath})`,
      );
    }

    if (seenIds.has(meta.id)) {
      throw new Error(`[scene-registry] Duplicate scene id "${meta.id}"`);
    }
    seenIds.add(meta.id);

    const entryPath = `../scenes/${folderId}/index.tsx`;
    const loader = sceneLoaders[entryPath];
    if (!loader) {
      throw new Error(`[scene-registry] Missing scene entry file: ${entryPath}`);
    }

    entries.push({
      meta,
      route: `/scenes/${meta.id}`,
      Component: lazy(loader),
    });
  }

  // Deterministic ordering: newest createdAt first, then alphabetical by id.
  entries.sort((a, b) => {
    const dateCompare = b.meta.createdAt.localeCompare(a.meta.createdAt);
    if (dateCompare !== 0) return dateCompare;
    return a.meta.id.localeCompare(b.meta.id);
  });

  return entries;
}

export const SCENES: readonly RegisteredScene[] = buildRegistry();

const SCENE_MAP = new Map<string, RegisteredScene>(SCENES.map((entry) => [entry.meta.id, entry]));
const PRELOADED_SCENES = new Set<string>();

/**
 * Triggers a background dynamic import for a scene's JS chunk (+ engine vendor chunk)
 * so navigating from the gallery opens near-instantly. Safe & idempotent.
 */
export function preloadSceneChunk(id: string): void {
  if (!id || PRELOADED_SCENES.has(id)) return;
  const loader = sceneLoaders[`../scenes/${id}/index.tsx`];
  if (!loader) return;
  PRELOADED_SCENES.add(id);
  void loader().catch(() => {
    PRELOADED_SCENES.delete(id);
  });
}

export function getSceneById(id: string | undefined): RegisteredScene | undefined {
  if (!id) return undefined;
  return SCENE_MAP.get(id);
}

export function getEngineCount(engine: SceneEngine): number {
  let count = 0;
  for (const scene of SCENES) {
    if (scene.meta.engine === engine) count += 1;
  }
  return count;
}
