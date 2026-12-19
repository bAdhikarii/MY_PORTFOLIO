export const HOME_URL = 'https://felixpy.com';

const DIRECT_CDN_ASSET_PREFIXES = ['/assets/', '/previews/'] as const;
const DEFAULT_DIRECT_CDN_ORIGIN = 'https://vitrine.felixpy.com';

function resolveDirectAssetOrigin(): string {
  const configured = (import.meta.env.VITE_ASSET_ORIGIN as string | undefined)?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  if (import.meta.env.PROD && typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    // When served behind the `felixpy.com/vitrine` Vercel rewrite proxy, fetch static
    // binary 3D assets directly from the Cloudflare Workers edge domain to eliminate the
    // double-hop proxy miss (`x-vercel-cache: MISS`).
    if (host === 'felixpy.com' || host === 'www.felixpy.com') {
      return DEFAULT_DIRECT_CDN_ORIGIN;
    }
  }
  return '';
}

function isDirectCdnPath(path: string): boolean {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return DIRECT_CDN_ASSET_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

/**
 * Resolves a public-root asset path (such as `/assets/...` or `/previews/...`)
 * against Vite's configured `import.meta.env.BASE_URL`, allowing the app to run seamlessly
 * at both `/` (local dev) and subpath deployments like `https://felixpy.com/vitrine/`.
 *
 * In production behind the `felixpy.com` proxy, static binary assets automatically route
 * directly to the Cloudflare edge origin (`vitrine.felixpy.com`) with CORS enabled.
 */
export function withBaseUrl(path: string): string {
  if (!path || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path)) {
    return path;
  }
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const relative =
    normalizedBase !== '/' &&
    (path === normalizedBase.slice(0, -1) || path.startsWith(normalizedBase))
      ? path
      : `${normalizedBase}${path.replace(/^\/+/, '')}`;

  if (isDirectCdnPath(path)) {
    const origin = resolveDirectAssetOrigin();
    if (origin) {
      return `${origin}${relative}`;
    }
  }

  return relative;
}
