import { withBaseUrl } from '@app/paths';
import { SCENES } from '@app/scene-registry';
import type { SceneMeta } from '@app/scene-types';
import { Button } from '@ui-sdk/react/button';
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerHandle,
  DrawerTitle,
  DrawerTrigger,
} from '@ui-sdk/react/drawer';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from '@ui-sdk/react/scroll-area';
import { Separator } from '@ui-sdk/react/separator';
import { ArrowLeft, Check, ChevronDown, Search, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';

interface SceneSwitcherProps {
  currentMeta: SceneMeta;
  accentColor: string;
  isCompact: boolean;
  onSelectScene: (sceneId: string) => void;
  onGoHome: () => void;
}

/**
 * Scalable work switcher built with @ui-sdk/react primitives:
 * - Desktop (>=768px): searchable Popover with bounded ScrollArea, thumbnails, keyboard nav, and Cmd/Ctrl+K.
 * - Mobile (<768px): bottom Drawer sheet with pinned search input and thumb-friendly scrollable rows.
 * Handles 3 to 50+ works cleanly with zero viewport overflow.
 */
export function SceneSwitcher({
  currentMeta,
  accentColor,
  isCompact,
  onSelectScene,
  onGoHome,
}: SceneSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SCENES;
    return SCENES.filter(({ meta }) => {
      const haystack = [meta.title, meta.subtitle, meta.category ?? '', meta.engine, ...meta.tags]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [query]);

  const safeHighlight =
    filtered.length === 0 ? -1 : Math.min(Math.max(highlightedIdx, 0), filtered.length - 1);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setQuery('');
      setHighlightedIdx(0);
    }
  };

  // Focus search input smoothly on desktop open (avoid unwanted mobile virtual keyboard pop on tap)
  useEffect(() => {
    if (!open || isCompact) return;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open, isCompact]);

  // Global Cmd/Ctrl + K quick switcher shortcut
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const pickScene = (sceneId: string) => {
    handleOpenChange(false);
    if (sceneId !== currentMeta.id) {
      onSelectScene(sceneId);
    }
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length > 0) setHighlightedIdx((prev) => (prev + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length > 0) {
        setHighlightedIdx((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
    } else if (event.key === 'Enter' && safeHighlight >= 0) {
      event.preventDefault();
      const target = filtered[safeHighlight];
      if (target) pickScene(target.meta.id);
    }
  };

  const triggerInner = (
    <>
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full @max-[150px]:hidden"
        style={{ backgroundColor: accentColor }}
      />
      <span className="truncate">{currentMeta.title}</span>
      <ChevronDown
        className={`h-3.5 w-3.5 shrink-0 text-[#a4aec0] transition-transform duration-150 ${
          open ? 'rotate-180' : ''
        }`}
      />
    </>
  );

  const switcherBody = (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Pinned search bar */}
      <div className="shrink-0 px-3 pt-2 pb-2 md:px-2 md:pt-1.5 md:pb-1.5">
        <InputGroup className="relative flex h-9 w-full items-center rounded-xl border border-white/[0.1] bg-white/[0.04] px-2.5 transition-colors focus-within:border-white/[0.24] md:h-8">
          <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#7d8799]" />
          <Input
            ref={inputRef}
            type="search"
            aria-label="Search works"
            value={query}
            onValueChange={(next) => {
              setQuery(next);
              setHighlightedIdx(0);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search works, tags…"
            className="h-full w-full bg-transparent pr-6 pl-2 text-[12.5px] text-[#f1f4fa] outline-none placeholder:text-[#788295] md:text-[12px] [&::-webkit-search-cancel-button]:hidden"
          />
          {query.length > 0 && (
            <InputClear
              aria-label="Clear work search"
              className="absolute right-2 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#8c96a8] transition-colors hover:bg-white/[0.1] hover:text-white"
            >
              <X className="h-3 w-3" />
            </InputClear>
          )}
        </InputGroup>
      </div>

      {/* Bounded scrollable list of works */}
      <ScrollArea className="relative min-h-0 flex-1">
        <ScrollAreaViewport
          className={
            isCompact
              ? 'h-full max-h-[calc(76dvh-10.5rem)] w-full'
              : 'max-h-[min(56dvh,360px)] w-full'
          }
        >
          <ScrollAreaContent className="space-y-0.5 px-2.5 py-1 md:px-1.5">
            {filtered.length > 0 ? (
              filtered.map((item, idx) => {
                const active = item.meta.id === currentMeta.id;
                const highlighted = !isCompact && idx === safeHighlight;
                const itemColor = item.meta.engine === 'three' ? '#5ca4ff' : '#f28c63';
                const poster = item.meta.previewPoster
                  ? withBaseUrl(item.meta.previewPoster)
                  : undefined;

                return (
                  <Button
                    key={item.meta.id}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onClick={() => pickScene(item.meta.id)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2 py-2 text-left transition-colors outline-none ${
                      active
                        ? 'bg-white/[0.1] text-white'
                        : highlighted
                          ? 'bg-white/[0.07] text-white'
                          : 'text-[#cfd6e3] hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      {poster ? (
                        <img
                          src={poster}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-7 w-11 shrink-0 rounded-md border border-white/[0.08] bg-black object-cover"
                        />
                      ) : (
                        <span className="flex h-7 w-11 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03]">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: itemColor }}
                          />
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: itemColor }}
                          />
                          <span className="truncate text-[12.5px] font-medium md:text-[12px]">
                            {item.meta.title}
                          </span>
                        </span>
                        {item.meta.category && (
                          <span className="mt-0.5 block truncate text-[10.5px] text-[#7f899c]">
                            {item.meta.category}
                          </span>
                        )}
                      </span>
                    </span>

                    <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-[#758094]">
                      <span>{item.meta.engine === 'three' ? 'Three' : 'Pixi'}</span>
                      {active && <Check className="h-3.5 w-3.5 text-white" />}
                    </span>
                  </Button>
                );
              })
            ) : (
              <div className="px-3 py-8 text-center text-[12px] text-[#7f899c]">
                No matching works
              </div>
            )}
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar
          orientation="vertical"
          className="flex w-1.5 touch-none select-none p-[1px]"
        >
          <ScrollAreaThumb className="relative flex-1 rounded-full bg-white/[0.16] transition-colors hover:bg-white/[0.28]" />
        </ScrollAreaScrollbar>
      </ScrollArea>

      {/* Pinned footer */}
      <Separator className="h-px shrink-0 bg-white/[0.08]" />
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 md:px-2 md:py-1.5">
        <Button
          onClick={() => {
            handleOpenChange(false);
            onGoHome();
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11.5px] font-medium text-[#9aa4b6] transition-colors hover:bg-white/[0.07] hover:text-white md:py-1 md:text-[11px]"
        >
          <ArrowLeft className="h-3 w-3" />
          <span>All works</span>
        </Button>

        <span className="pr-1 font-mono text-[10.5px] text-[#6d7687] tabular-nums">
          {query.trim() ? `${filtered.length} / ${SCENES.length}` : `${SCENES.length} works`}
        </span>
      </div>
    </div>
  );

  if (isCompact) {
    const isLongList = SCENES.length > 6;
    return (
      <Drawer
        open={open}
        onOpenChange={handleOpenChange}
        side="bottom"
        snapPoints={isLongList ? ['76%'] : ['content']}
        defaultSnapPoint={isLongList ? '76%' : 'content'}
      >
        <DrawerTrigger className="flex min-w-0 cursor-pointer items-center gap-2 rounded-full px-2 py-1.5 text-[12.5px] font-semibold tracking-[-0.015em] text-[#f4f7fc] transition-colors hover:bg-white/[0.1] focus-visible:outline-1 focus-visible:outline-white/30 data-open:bg-white/[0.12] @max-[150px]:gap-1 @max-[150px]:px-0">
          {triggerInner}
        </DrawerTrigger>

        <DrawerBackdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] transition-opacity duration-200" />
        <DrawerContent
          aria-label="Switch work"
          className={`z-50 flex w-full flex-col overflow-hidden rounded-t-3xl border-x border-t border-white/[0.14] bg-[#0b0e14]/90 pb-[env(safe-area-inset-bottom)] text-[#eef1f6] shadow-[0_-16px_48px_rgba(0,0,0,0.6)] backdrop-blur-2xl backdrop-saturate-150 outline-none ${
            isLongList ? 'h-[76dvh]' : 'max-h-[76dvh]'
          }`}
        >
          <DrawerHandle
            aria-label="Drag to dismiss works switcher"
            className="flex w-full shrink-0 cursor-grab items-center justify-center pt-2.5 pb-1 active:cursor-grabbing"
          >
            <span className="h-1 w-10 rounded-full bg-white/[0.24]" />
          </DrawerHandle>

          <div className="flex h-9 shrink-0 items-center justify-between px-4">
            <DrawerTitle className="text-[13px] font-semibold tracking-[-0.01em] text-[#eef1f6]">
              Works
            </DrawerTitle>
            <DrawerClose
              aria-label="Close works switcher"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#a4aec0] transition-colors hover:bg-white/[0.1] hover:text-white"
            >
              <X className="h-4 w-4" />
            </DrawerClose>
          </div>

          {switcherBody}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger className="flex min-w-0 cursor-pointer items-center gap-2 rounded-full px-2.5 py-1.5 text-[12.5px] font-semibold tracking-[-0.015em] text-[#f4f7fc] transition-colors hover:bg-white/[0.1] focus-visible:outline-1 focus-visible:outline-white/30 data-open:bg-white/[0.12]">
        {triggerInner}
      </PopoverTrigger>

      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={8}
        aria-label="Switch work"
        className="z-50 flex w-[320px] flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b0e14]/86 shadow-[0_20px_50px_rgba(0,0,0,0.55)] backdrop-blur-2xl backdrop-saturate-150 outline-none"
      >
        {switcherBody}
      </PopoverContent>
    </Popover>
  );
}
