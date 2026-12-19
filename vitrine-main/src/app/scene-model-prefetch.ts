import { withBaseUrl } from './paths';

// A scene may load several named models or have no GLB at all.
const models = new Set(Object.keys(import.meta.glob('/public/assets/*/scene.glb')));
const prefetched = new Set<string>();

export function prefetchSceneModel(sceneId: string): void {
  const path = `/assets/${sceneId}/scene.glb`;
  if (typeof window === 'undefined' || !models.has(`/public${path}`)) return;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  const url = withBaseUrl(path);
  if (prefetched.has(url)) return;
  prefetched.add(url);
  void fetch(url, { mode: 'cors', credentials: 'omit', priority: 'low' })
    .then((response) => {
      if (!response.ok) prefetched.delete(url);
    })
    .catch(() => {
      prefetched.delete(url);
    });
}
