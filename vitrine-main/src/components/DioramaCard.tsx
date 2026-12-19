import { copyTextToClipboard } from '@app/clipboard';
import { withBaseUrl } from '@app/paths';
import { prefetchSceneModel } from '@app/scene-model-prefetch';
import { preloadSceneChunk } from '@app/scene-registry';
import type { RegisteredScene } from '@app/scene-types';
import { Button } from '@ui-sdk/react/button';
import { ArrowUpRight, Check, Copy, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

interface DioramaCardProps {
  readonly entry: RegisteredScene;
  readonly index: number;
  readonly selectedTags?: readonly string[];
  readonly onToggleTag?: (tag: string) => void;
}

function warmSceneResources(sceneId: string, engine: RegisteredScene['meta']['engine']): void {
  preloadSceneChunk(sceneId);
  if (engine === 'three') {
    prefetchSceneModel(sceneId);
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!conn?.saveData) {
      void import('@engine/three/asset-loader')
        .then(({ preloadDracoDecoder }) => preloadDracoDecoder())
        .catch(() => {});
    }
  }
}

export function DioramaCard({ entry, index, selectedTags, onToggleTag }: DioramaCardProps) {
  const { meta, route } = entry;
  const posterUrl = meta.previewPoster ? withBaseUrl(meta.previewPoster) : undefined;
  const videoUrl = meta.previewVideo ? withBaseUrl(meta.previewVideo) : undefined;
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const prefetchTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const isTouchInViewRef = useRef(false);
  const activeRef = useRef(false);

  const [active, setActive] = useState(false);
  const [videoMounted, setVideoMounted] = useState(false);
  const [videoVisible, setVideoVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  const stopProgressLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startProgressLoop = useCallback(() => {
    stopProgressLoop();
    const tick = () => {
      if (!activeRef.current) {
        rafRef.current = null;
        return;
      }
      const video = videoRef.current;
      const bar = progressBarRef.current;
      if (video && bar && Number.isFinite(video.duration) && video.duration > 0) {
        const ratio = Math.min(1, Math.max(0, video.currentTime / video.duration));
        bar.style.transform = `scaleX(${ratio})`;
      }
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [stopProgressLoop]);

  const syncPlayback = useCallback(() => {
    const nextActive = isHoveredRef.current || isFocusedRef.current || isTouchInViewRef.current;
    if (nextActive === activeRef.current) return;
    activeRef.current = nextActive;
    setActive(nextActive);

    if (nextActive) {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      if (!meta.previewVideo) return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

      // Mount <video> strictly on demand so 50+ gallery cards issue 0 idle video requests on load
      setVideoMounted(true);

      const video = videoRef.current;
      if (!video) return;

      if (!video.paused) {
        setVideoVisible(true);
        startProgressLoop();
        return;
      }

      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        void playPromise.catch(() => {
          // Ignore browser autoplay policy interruptions
        });
      }
    } else {
      setVideoVisible(false);
      stopProgressLoop();

      const video = videoRef.current;
      if (video) {
        video.pause();
      }

      resetTimerRef.current = window.setTimeout(() => {
        if (!activeRef.current) {
          setVideoMounted(false);
          if (progressBarRef.current) {
            progressBarRef.current.style.transform = 'scaleX(0)';
          }
        }
        resetTimerRef.current = null;
      }, 320);
    }
  }, [meta.previewVideo, startProgressLoop, stopProgressLoop]);

  const schedulePrefetch = useCallback(() => {
    if (prefetchTimerRef.current !== null) return;
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null;
      warmSceneResources(meta.id, meta.engine);
    }, 140);
  }, [meta.engine, meta.id]);

  const cancelPrefetch = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  const handleMouseEnter = useCallback(() => {
    isHoveredRef.current = true;
    syncPlayback();
    schedulePrefetch();
  }, [schedulePrefetch, syncPlayback]);

  const handleMouseLeave = useCallback(() => {
    isHoveredRef.current = false;
    syncPlayback();
    cancelPrefetch();
  }, [cancelPrefetch, syncPlayback]);

  const handleFocus = useCallback(() => {
    isFocusedRef.current = true;
    syncPlayback();
    schedulePrefetch();
  }, [schedulePrefetch, syncPlayback]);

  const handleBlur = useCallback(() => {
    isFocusedRef.current = false;
    syncPlayback();
    cancelPrefetch();
  }, [cancelPrefetch, syncPlayback]);

  const handleCopyPrompt = useCallback(async () => {
    if (!meta.prompt) return;
    const ok = await copyTextToClipboard(meta.prompt);
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  }, [meta.prompt]);

  // On touch-only devices without hover, gently auto-preview the card centered in the viewport
  useEffect(() => {
    if (!meta.previewVideo) return;
    if (typeof window === 'undefined' || !window.matchMedia?.('(hover: none)').matches) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entryHit = entries[0];
        if (!entryHit) return;
        isTouchInViewRef.current = entryHit.isIntersecting;
        syncPlayback();
      },
      { rootMargin: '-25% 0px -25% 0px', threshold: 0.2 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      isTouchInViewRef.current = false;
    };
  }, [meta.previewVideo, syncPlayback]);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      stopProgressLoop();
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current);
      }
    };
  }, [stopProgressLoop]);

  return (
    <article
      ref={cardRef}
      style={{ animationDelay: `${index < 6 ? 80 + index * 55 : 0}ms` }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="vitrine-reveal vitrine-card group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
    >
      <Link
        to={route}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-brand)]"
      >
        {/* Dark vitrine cinema aperture — preserves pure #000000 diorama void in both Day and Night */}
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-black">
          {posterUrl ? (
            <img
              src={posterUrl}
              alt={meta.title}
              loading={index === 0 ? 'eager' : 'lazy'}
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.028]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[#050608] text-xs text-white/35">
              Interactive WebGPU scene
            </div>
          )}

          {videoUrl && videoMounted && (
            <video
              ref={videoRef}
              src={videoUrl}
              poster={posterUrl}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              tabIndex={-1}
              onPlaying={() => {
                if (!activeRef.current) {
                  videoRef.current?.pause();
                  return;
                }
                setVideoVisible(true);
                startProgressLoop();
              }}
              onPause={() => {
                stopProgressLoop();
              }}
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.028] ${
                videoVisible && active ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}

          {/* Subtle dark glass inner rim for architectural precision on light surfaces */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/[0.07]"
          />

          {/* Quiet hover-to-play affordance — dissolves cleanly once live motion begins */}
          {meta.previewVideo && (
            <div
              aria-hidden="true"
              className={`vitrine-hover-hint pointer-events-none absolute right-3.5 bottom-3.5 flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white/85 backdrop-blur-md transition-all duration-300 ${
                videoVisible && active ? 'scale-90 opacity-0' : 'scale-100 opacity-90'
              }`}
            >
              <Play className="ml-0.5 h-3 w-3 fill-current" />
            </div>
          )}

          {/* Razor-thin cinema loop progress rail along the bottom edge of the aperture */}
          {meta.previewVideo && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-white/15 transition-opacity duration-300 ${
                videoVisible && active ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div
                ref={progressBarRef}
                className="h-full w-full origin-left bg-[var(--aperture-accent)]"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
          )}
        </div>

        {/* Exhibition plaque — restrained 1-line title + clamped 2-line subtitle so 3D aperture dominates */}
        <div className="flex flex-1 flex-col px-5 pt-4 pb-3">
          <h2 className="truncate text-[17.5px] leading-[1.25] font-semibold tracking-[-0.022em] text-[var(--ink-primary)] sm:text-[18px]">
            {meta.title}
          </h2>

          <p className="mt-1.5 line-clamp-2 text-[13px] leading-[1.55] text-[var(--ink-secondary)]">
            {meta.subtitle}
          </p>
        </div>
      </Link>

      {/* Quiet multi-tag strip above the divider so every card footer stays strictly uniform height */}
      <div className="flex flex-wrap items-center gap-1.5 px-5 pt-0.5 pb-3.5">
        {meta.tags.map((tag) => {
          const isSelected = selectedTags?.includes(tag) ?? false;
          if (onToggleTag) {
            return (
              <Button
                key={tag}
                onClick={() => onToggleTag(tag)}
                className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  isSelected
                    ? 'bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
                    : 'bg-[var(--bg-pill)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {tag}
              </Button>
            );
          }
          return (
            <span
              key={tag}
              className="rounded-md bg-[var(--bg-pill)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]"
            >
              {tag}
            </span>
          );
        })}
      </div>

      {/* Strictly uniform single-row footer aligned pixel-for-pixel across every card */}
      <div className="mx-5 flex h-[48px] shrink-0 items-center justify-between gap-3 border-t border-[var(--border-hairline)]">
        {meta.prompt ? (
          <Button
            onClick={() => void handleCopyPrompt()}
            aria-label={`Copy implementation prompt for ${meta.title}`}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              copied
                ? 'border-[var(--accent-ok)]/35 bg-[var(--accent-ok)]/10 text-[var(--accent-ok)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy prompt'}</span>
          </Button>
        ) : (
          <span />
        )}

        <Link
          to={route}
          className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-[var(--ink-primary)] transition-opacity hover:opacity-80"
        >
          <span>Explore</span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--ink-primary)]" />
        </Link>
      </div>
    </article>
  );
}
