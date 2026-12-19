import { useSyncExternalStore } from 'react';

/**
 * Reactive CSS media-query hook backed by `useSyncExternalStore` (zero hydration/effect flicker).
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onStoreChange);
      return () => mql.removeEventListener('change', onStoreChange);
    },
    () =>
      typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false,
    () => false,
  );
}

/** True when viewport width is `< 768px` (phones & narrow portrait browser windows). */
export function useIsCompactViewport(): boolean {
  return useMediaQuery('(max-width: 767px)');
}
