export const BASE_PREFIX = '/vitrine';
const HASHED_BUILD_ASSET_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/;

export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const REVALIDATED_ASSET_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=86400';

export function stripBasePrefix(pathname: string): string | null {
  if (pathname === `${BASE_PREFIX}/`) {
    return '/';
  }
  if (pathname.startsWith(`${BASE_PREFIX}/`)) {
    return pathname.slice(BASE_PREFIX.length);
  }
  return null;
}

export function isHashedBuildAssetPath(strippedPath: string): boolean {
  return HASHED_BUILD_ASSET_RE.test(strippedPath);
}

export function isCrossOriginAssetPath(strippedPath: string): boolean {
  return strippedPath.startsWith('/assets/') || strippedPath.startsWith('/previews/');
}

export function resolveAssetCacheControl(strippedPath: string): string | null {
  if (isHashedBuildAssetPath(strippedPath)) {
    return IMMUTABLE_CACHE_CONTROL;
  }
  if (isCrossOriginAssetPath(strippedPath)) {
    return REVALIDATED_ASSET_CACHE_CONTROL;
  }
  return null;
}
