import { prefetchSceneModel } from '@app/scene-model-prefetch';
import { SCENES } from '@app/scene-registry';
import { existsSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('only prefetches shipped default models, once per URL, through the configured CDN', () => {
  vi.stubEnv('BASE_URL', '/vitrine/');
  vi.stubEnv('VITE_ASSET_ORIGIN', 'https://assets.example.org');
  vi.stubGlobal('window', {});
  const connection = { saveData: true };
  vi.stubGlobal('navigator', { connection });
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response());
  vi.stubGlobal('fetch', request);
  const ids = SCENES.map(({ meta }) => meta.id);
  ids.forEach(prefetchSceneModel);
  expect(request).not.toHaveBeenCalled();
  connection.saveData = false;
  ids.forEach(prefetchSceneModel);
  ids.forEach(prefetchSceneModel);
  const expected = ids
    .filter((id) => existsSync(`public/assets/${id}/scene.glb`))
    .map((id) => `https://assets.example.org/vitrine/assets/${id}/scene.glb`);
  expect(request.mock.calls.map(([url]) => url)).toEqual(expected);
});
