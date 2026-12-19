import { describe, expect, it, vi } from 'vitest';
import worker from '../worker/index';
import {
  IMMUTABLE_CACHE_CONTROL,
  REVALIDATED_ASSET_CACHE_CONTROL,
  isCrossOriginAssetPath,
  isHashedBuildAssetPath,
  resolveAssetCacheControl,
  stripBasePrefix,
} from '../worker/asset-policy';

type WorkerEnv = Parameters<typeof worker.fetch>[1];

function createMockEnv(
  handler: (request: Request) => Response | Promise<Response> = () =>
    new Response('ok', { status: 200 }),
): {
  env: WorkerEnv;
  fetchMock: ReturnType<typeof vi.fn<(request: Request) => Response | Promise<Response>>>;
} {
  const fetchMock = vi.fn(handler);
  const env = {
    ASSETS: {
      fetch: fetchMock,
    },
  } as unknown as WorkerEnv;
  return { env, fetchMock };
}

describe('Cloudflare Worker asset classification helpers', () => {
  it('strips "/vitrine" base prefix strictly', () => {
    expect(stripBasePrefix('/vitrine/')).toBe('/');
    expect(stripBasePrefix('/vitrine/assets/vendor-three-DlP53TQb.js')).toBe(
      '/assets/vendor-three-DlP53TQb.js',
    );
    expect(stripBasePrefix('/vitrine')).toBeNull();
    expect(stripBasePrefix('/vitrine-preview/index.html')).toBeNull();
    expect(stripBasePrefix('/other')).toBeNull();
  });

  it('classifies top-level Vite hashed assets vs unhashed scene assets and previews', () => {
    expect(isHashedBuildAssetPath('/assets/vendor-three-DlP53TQb.js')).toBe(true);
    expect(isHashedBuildAssetPath('/assets/draco_decoder-Z1_iN-Ht.wasm')).toBe(true);
    expect(isHashedBuildAssetPath('/assets/three-cirrus-flight/scene.glb')).toBe(false);
    expect(isHashedBuildAssetPath('/previews/three-cirrus-flight.webp')).toBe(false);
    expect(isHashedBuildAssetPath('/draco/draco_decoder.wasm')).toBe(false);

    expect(isCrossOriginAssetPath('/assets/vendor-three-DlP53TQb.js')).toBe(true);
    expect(isCrossOriginAssetPath('/assets/three-cirrus-flight/scene.glb')).toBe(true);
    expect(isCrossOriginAssetPath('/previews/three-cirrus-flight.webp')).toBe(true);
    expect(isCrossOriginAssetPath('/draco/draco_decoder.wasm')).toBe(false);
    expect(isCrossOriginAssetPath('/scenes/three-cirrus-flight')).toBe(false);
  });

  it('resolves immutable cache control for hashed assets and SWR for unhashed assets/previews', () => {
    expect(resolveAssetCacheControl('/assets/vendor-three-DlP53TQb.js')).toBe(
      IMMUTABLE_CACHE_CONTROL,
    );
    expect(resolveAssetCacheControl('/assets/three-cirrus-flight/scene.glb')).toBe(
      REVALIDATED_ASSET_CACHE_CONTROL,
    );
    expect(resolveAssetCacheControl('/previews/three-cirrus-flight.webp')).toBe(
      REVALIDATED_ASSET_CACHE_CONTROL,
    );
    expect(resolveAssetCacheControl('/draco/draco_decoder.wasm')).toBeNull();
    expect(resolveAssetCacheControl('/')).toBeNull();
  });
});

describe('Cloudflare Worker routing & asset headers', () => {
  it('redirects "/" and "/vitrine" with 308 to "/vitrine/" preserving query string', async () => {
    const { env, fetchMock } = createMockEnv();

    const rootRes = await worker.fetch(new Request('https://vitrine.felixpy.com/?theme=dark'), env);
    expect(rootRes.status).toBe(308);
    expect(rootRes.headers.get('Location')).toBe('https://vitrine.felixpy.com/vitrine/?theme=dark');

    const bareRes = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine?shot=2'),
      env,
    );
    expect(bareRes.status).toBe(308);
    expect(bareRes.headers.get('Location')).toBe('https://vitrine.felixpy.com/vitrine/?shot=2');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 404 for paths outside the "/vitrine/" prefix without invoking ASSETS', async () => {
    const { env, fetchMock } = createMockEnv();

    const otherRes = await worker.fetch(new Request('https://vitrine.felixpy.com/other'), env);
    expect(otherRes.status).toBe(404);

    const siblingRes = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine-preview/index.html'),
      env,
    );
    expect(siblingRes.status).toBe(404);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['/', '.html'])(
    'keeps the portfolio prefix and query on scene redirects from %s',
    async (suffix) => {
      const { env, fetchMock } = createMockEnv();
      for (const method of ['GET', 'HEAD']) {
        const response = await worker.fetch(
          new Request(
            'https://vitrine.felixpy.com/vitrine/scenes/example' + suffix + '?shot=3&clean=1',
            { method },
          ),
          env,
        );
        expect(response.status).toBe(308);
        expect(response.headers.get('Location')).toBe('/vitrine/scenes/example?shot=3&clean=1');
      }
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('handles CORS preflight OPTIONS requests for static assets with 204', async () => {
    const { env, fetchMock } = createMockEnv();

    const res = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/assets/three-cirrus-flight/scene.glb', {
        method: 'OPTIONS',
      }),
      env,
    );

    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, HEAD, OPTIONS');
    expect(res.headers.get('Access-Control-Max-Age')).toBe('86400');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('serves top-level Vite hashed assets with IMMUTABLE_CACHE_CONTROL and CORS', async () => {
    const { env, fetchMock } = createMockEnv(
      () =>
        new Response('export const three = 1;', {
          status: 200,
          headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
        }),
    );

    const res = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/assets/vendor-three-DlP53TQb.js'),
      env,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(fetchMock.mock.calls[0]![0].url).pathname).toBe(
      '/assets/vendor-three-DlP53TQb.js',
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(IMMUTABLE_CACHE_CONTROL);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(res.headers.get('Timing-Allow-Origin')).toBe('*');
  });

  it('serves unhashed scene assets and previews with REVALIDATED_ASSET_CACHE_CONTROL and CORS', async () => {
    const { env, fetchMock } = createMockEnv((req) => {
      const { pathname } = new URL(req.url);
      if (pathname.endsWith('.glb')) {
        return new Response('binary-glb', {
          status: 200,
          headers: { 'Content-Type': 'model/gltf-binary' },
        });
      }
      return new Response('webp-bytes', {
        status: 200,
        headers: { 'Content-Type': 'image/webp' },
      });
    });

    const glbRes = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/assets/three-cirrus-flight/scene.glb'),
      env,
    );
    expect(glbRes.status).toBe(200);
    expect(await glbRes.text()).toBe('binary-glb');
    expect(glbRes.headers.get('Cache-Control')).toBe(REVALIDATED_ASSET_CACHE_CONTROL);
    expect(glbRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(glbRes.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(glbRes.headers.get('Timing-Allow-Origin')).toBe('*');

    const previewRes = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/previews/three-cirrus-flight.webp'),
      env,
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get('Cache-Control')).toBe(REVALIDATED_ASSET_CACHE_CONTROL);
    expect(previewRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(previewRes.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(previewRes.headers.get('Timing-Allow-Origin')).toBe('*');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(fetchMock.mock.calls[0]![0].url).pathname).toBe(
      '/assets/three-cirrus-flight/scene.glb',
    );
    expect(new URL(fetchMock.mock.calls[1]![0].url).pathname).toBe(
      '/previews/three-cirrus-flight.webp',
    );
  });

  it('does not cache or attach CORS to text/html SPA fallbacks under /vitrine/assets/...', async () => {
    const { env } = createMockEnv(
      () =>
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    );

    const fallbackHashed = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/assets/missing-DlP53TQb.js'),
      env,
    );
    expect(fallbackHashed.status).toBe(200);
    expect(fallbackHashed.headers.get('Cache-Control')).toBeNull();
    expect(fallbackHashed.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const fallbackScene = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/assets/three-cirrus-flight/missing.glb'),
      env,
    );
    expect(fallbackScene.status).toBe(200);
    expect(fallbackScene.headers.get('Cache-Control')).toBeNull();
    expect(fallbackScene.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('applies no special asset cache/CORS override to /vitrine/draco/...', async () => {
    const { env, fetchMock } = createMockEnv(
      () =>
        new Response('wasm-bytes', {
          status: 200,
          headers: { 'Content-Type': 'application/wasm' },
        }),
    );

    const res = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/draco/draco_decoder.wasm'),
      env,
    );
    expect(res.status).toBe(200);
    expect(new URL(fetchMock.mock.calls[0]![0].url).pathname).toBe('/draco/draco_decoder.wasm');
    expect(res.headers.get('Cache-Control')).toBeNull();
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBeNull();
  });

  it('passes through HTML root and 404 asset misses without adding asset CORS headers', async () => {
    const { env, fetchMock } = createMockEnv((req) => {
      const { pathname } = new URL(req.url);
      if (pathname === '/') {
        return new Response('<html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response('Missing', { status: 404 });
    });

    const htmlRes = await worker.fetch(new Request('https://vitrine.felixpy.com/vitrine/'), env);
    expect(htmlRes.status).toBe(200);
    expect(new URL(fetchMock.mock.calls[0]![0].url).pathname).toBe('/');
    expect(htmlRes.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const missRes = await worker.fetch(
      new Request('https://vitrine.felixpy.com/vitrine/assets/missing.glb'),
      env,
    );
    expect(missRes.status).toBe(404);
    expect(missRes.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(missRes.headers.get('Cache-Control')).toBeNull();
  });
});
