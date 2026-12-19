import {
  BASE_PREFIX,
  isCrossOriginAssetPath,
  resolveAssetCacheControl,
  stripBasePrefix,
} from './asset-policy';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Canonicalize `/vitrine` (and preview root `/`) to `/vitrine/` so relative URLs and
    // Vite's `/vitrine/` asset base resolve cleanly without broken links.
    if (url.pathname === BASE_PREFIX || url.pathname === '/') {
      const redirectUrl = new URL(url.toString());
      redirectUrl.pathname = `${BASE_PREFIX}/`;
      return Response.redirect(redirectUrl.toString(), 308);
    }

    const strippedPath = stripBasePrefix(url.pathname);
    if (strippedPath === null) {
      return new Response('Not Found', { status: 404 });
    }

    // The asset binding canonicalizes HTML paths relative to its own root,
    // which would drop the public mount point when followed through the proxy.
    const scene = /^\/scenes\/([a-z0-9-]+)(?:\/|\.html)$/.exec(strippedPath);
    if (scene && (request.method === 'GET' || request.method === 'HEAD')) {
      return new Response(null, {
        status: 308,
        headers: { Location: BASE_PREFIX + '/scenes/' + scene[1] + url.search },
      });
    }

    if (request.method === 'OPTIONS' && isCrossOriginAssetPath(strippedPath)) {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Max-Age': '86400',
          'Cross-Origin-Resource-Policy': 'cross-origin',
        },
      });
    }

    const assetUrl = new URL(url.toString());
    assetUrl.pathname = strippedPath;

    const assetRequest = new Request(assetUrl.toString(), request);
    const response = await env.ASSETS.fetch(assetRequest);

    // Apply differentiated edge cache + CORS headers so `felixpy.com/vitrine` can fetch
    // static 3D assets directly from Cloudflare Edge without a Vercel proxy hop:
    // - Vite content-hashed build assets (`/assets/<name>-<hash>.<ext>`) are cached immutably.
    // - Unhashed scene assets (`/assets/<slug>/...`) and previews (`/previews/...`) use SWR.
    const cacheControl = resolveAssetCacheControl(strippedPath);
    if (
      response.ok &&
      cacheControl !== null &&
      !(response.headers.get('content-type') ?? '').includes('text/html')
    ) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', cacheControl);
      headers.set('Access-Control-Allow-Origin', '*');
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      headers.set('Timing-Allow-Origin', '*');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return response;
  },
} satisfies ExportedHandler<Env>;
