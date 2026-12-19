import { SCENES } from '@app/scene-registry';
import { DioramaCard } from '@components/DioramaCard';
import { SiteFooter, SiteHeader } from '@components/SiteChrome';
import { type GraphicsCapabilities, probeGraphicsCapabilities } from '@engine/core/capabilities';
import { Button } from '@ui-sdk/react/button';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  Select,
  SelectClear,
  SelectContent,
  SelectEmpty,
  SelectInput,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectList,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { Check, ChevronDown, X as CloseIcon, Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export function GalleryPage() {
  const [caps, setCaps] = useState<GraphicsCapabilities | null>(null);
  const [query, setQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    void probeGraphicsCapabilities().then((result) => {
      if (active) setCaps(result);
    });
    return () => {
      active = false;
    };
  }, []);

  // Press `/` anywhere to jump cleanly into search; `Escape` clears and blurs
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      if (event.key === '/' && !isEditing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // All general tags sorted by frequency descending, then alphabetically
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of SCENES) {
      for (const tag of entry.meta.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([label, count]) => ({ label, count }));
  }, []);

  const toggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  }, []);

  const filteredScenes = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return SCENES.filter((entry) => {
      if (selectedTags.length > 0 && !selectedTags.some((tag) => entry.meta.tags.includes(tag))) {
        return false;
      }
      if (tokens.length === 0) return true;
      const haystack = [
        entry.meta.title,
        entry.meta.category ?? '',
        entry.meta.subtitle,
        entry.meta.tags.join(' '),
        entry.meta.prompt ?? '',
        entry.meta.notes ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [selectedTags, query]);

  const isFiltered = selectedTags.length > 0 || query.trim().length > 0;

  const resetFilters = () => {
    setQuery('');
    setSelectedTags([]);
  };

  return (
    <div className="relative min-h-dvh bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Subtle architectural top light wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px]"
        style={{ background: 'var(--ambient-top)' }}
      />

      <SiteHeader onBrandClick={resetFilters} />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 pt-8 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-14 sm:pb-20 lg:px-10 lg:pt-16">
        {/* Compact, authoritative editorial opening — keeps the living cards immediately in view */}
        <section className="vitrine-reveal grid grid-cols-1 gap-5 pb-8 sm:pb-10 lg:grid-cols-12 lg:items-end lg:gap-8">
          <div className="lg:col-span-7">
            <h1 className="text-balance text-[clamp(2.15rem,3.5vw,3.15rem)] leading-[1.06] font-medium tracking-[-0.04em] text-[var(--ink-primary)]">
              Real-time worlds, rendered live.
            </h1>
          </div>

          <div className="lg:col-span-5 lg:justify-self-end lg:pb-0.5">
            <p className="max-w-[42ch] text-[14.5px] leading-[1.65] text-[var(--ink-secondary)]">
              A curated archive of interactive WebGPU scenes, shader studies, and 3D experiments.
              Hover any piece to watch it move, or open to explore live.
            </p>
          </div>
        </section>

        {/* Signature minimalist filter & search rail — powered by @ui-sdk/react Select (multi-select + search) & InputGroup */}
        <section
          aria-label="Filter and search works"
          className="mb-7 flex flex-col gap-3 border-y border-[var(--border-hairline)] py-3.5 sm:mb-8 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Select<string, true>
              multiple
              value={selectedTags}
              onValueChange={(next) => setSelectedTags(next)}
            >
              <div className="inline-flex items-center">
                <SelectTrigger
                  aria-label="Filter by tags"
                  className={`group/sel inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-[12.5px] font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-brand)] ${
                    selectedTags.length > 0
                      ? 'border-[var(--border-strong)] bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <SlidersHorizontal
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 shrink-0 ${
                      selectedTags.length > 0
                        ? 'text-[var(--bg-canvas)]/75'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  />
                  <span
                    className={
                      selectedTags.length > 0
                        ? 'text-[var(--bg-canvas)]/70'
                        : 'text-[var(--ink-muted)]'
                    }
                  >
                    Tags
                  </span>
                  <span
                    aria-hidden="true"
                    className={`h-3 w-px ${
                      selectedTags.length > 0
                        ? 'bg-[var(--bg-canvas)]/20'
                        : 'bg-[var(--border-hairline)]'
                    }`}
                  />
                  <SelectValue
                    placeholder="All works"
                    maxLabels={2}
                    getMoreLabel={(count) => `+${count}`}
                    className="max-w-[180px] truncate"
                  />
                  <ChevronDown
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 opacity-65 transition-transform duration-200 group-data-open/sel:rotate-180"
                  />
                </SelectTrigger>
              </div>

              <SelectContent
                side="bottom"
                align="start"
                sideOffset={8}
                className="z-50 w-64 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 p-1.5 shadow-[var(--card-shadow-hover)] backdrop-blur-2xl"
              >
                {/* Live searchable tag input inside the selector */}
                <div className="relative flex items-center px-1.5 pt-1 pb-1.5">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-4 h-3.5 w-3.5 text-[var(--ink-muted)]"
                  />
                  <SelectInput
                    aria-label="Filter tag options"
                    placeholder="Filter tags…"
                    className="h-8 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pr-3 pl-8 text-[12px] text-[var(--ink-primary)] outline-none transition-colors placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)]"
                  />
                </div>

                <SelectList className="max-h-60 space-y-0.5 overflow-y-auto px-0.5 py-0.5 outline-none">
                  {allTags.map((tag) => (
                    <SelectItem
                      key={tag.label}
                      value={tag.label}
                      label={tag.label}
                      className="group/opt flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[12.5px] font-medium text-[var(--ink-secondary)] outline-none transition-colors data-highlighted:bg-[var(--bg-pill)] data-highlighted:text-[var(--ink-primary)] data-selected:text-[var(--ink-primary)]"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-[var(--border-strong)] transition-colors group-data-selected/opt:border-[var(--ink-primary)] group-data-selected/opt:bg-[var(--ink-primary)] group-data-selected/opt:text-[var(--bg-canvas)]">
                          <SelectItemIndicator>
                            <Check className="h-2.5 w-2.5 stroke-[2.75]" />
                          </SelectItemIndicator>
                        </span>
                        <SelectItemText className="truncate [&_mark]:rounded [&_mark]:bg-[var(--selection-bg)] [&_mark]:px-0.5 [&_mark]:text-[var(--ink-primary)]" />
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                        {String(tag.count).padStart(2, '0')}
                      </span>
                    </SelectItem>
                  ))}
                  <SelectEmpty className="px-3 py-4 text-center text-[12px] text-[var(--ink-muted)]">
                    No matching tags
                  </SelectEmpty>
                </SelectList>

                <SelectSeparator className="my-1 h-px bg-[var(--border-hairline)]" />

                <div className="flex items-center justify-between px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
                  <span className="font-mono tabular-nums">
                    {selectedTags.length > 0
                      ? `${selectedTags.length} selected`
                      : `${allTags.length} tags`}
                  </span>
                  <SelectClear className="cursor-pointer font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]">
                    Clear
                  </SelectClear>
                </div>
              </SelectContent>
            </Select>

            {/* Selected tag chips shown cleanly beside the selector when active */}
            {selectedTags.map((tag) => (
              <Button
                key={tag}
                onClick={() => toggleTag(tag)}
                aria-label={`Remove ${tag} filter`}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-pill)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] transition-colors hover:border-[var(--border-strong)]"
              >
                <span>{tag}</span>
                <CloseIcon className="h-3 w-3 text-[var(--ink-muted)]" />
              </Button>
            ))}

            {selectedTags.length > 0 ? (
              <Button
                onClick={() => setSelectedTags([])}
                className="cursor-pointer px-1.5 text-[12px] font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-primary)]"
              >
                Reset
              </Button>
            ) : (
              <span className="hidden pl-1 font-mono text-[11.5px] text-[var(--ink-muted)] tabular-nums sm:inline">
                {String(SCENES.length).padStart(2, '0')} works
              </span>
            )}
          </div>

          {/* Minimalist @ui-sdk/react InputGroup search box with `/` shortcut */}
          <div className="flex items-center gap-3">
            {isFiltered && (
              <span className="hidden font-mono text-[11.5px] text-[var(--ink-muted)] tabular-nums sm:inline">
                {filteredScenes.length} / {SCENES.length}
              </span>
            )}

            <InputGroup className="relative flex h-9 w-full items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 transition-colors focus-within:border-[var(--border-strong)] sm:w-[272px]">
              <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
              <Input
                ref={searchInputRef}
                type="search"
                aria-label="Search works"
                value={query}
                onValueChange={setQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="Search works, tags, shaders…"
                className="h-full w-full bg-transparent pr-6 pl-2 text-[12.5px] text-[var(--ink-primary)] outline-none placeholder:text-[var(--ink-muted)] [&::-webkit-search-cancel-button]:hidden"
              />
              {query.length > 0 ? (
                <InputClear
                  aria-label="Clear search"
                  className="absolute right-2.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-pill)] hover:text-[var(--ink-primary)]"
                >
                  <CloseIcon className="h-3 w-3" />
                </InputClear>
              ) : (
                !searchFocused && (
                  <kbd className="pointer-events-none absolute right-2.5 inline-flex h-5 min-w-5 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--bg-pill)] px-1 font-mono text-[10px] text-[var(--ink-muted)]">
                    /
                  </kbd>
                )
              )}
            </InputGroup>
          </div>
        </section>

        {/* Primary Portfolio Grid with hover-triggered WebM highlight previews */}
        <main aria-label="Interactive 3D collection">
          {filteredScenes.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 lg:gap-7">
              {filteredScenes.map((entry, index) => (
                <DioramaCard
                  key={entry.meta.id}
                  entry={entry}
                  index={index}
                  selectedTags={selectedTags}
                  onToggleTag={toggleTag}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-16 text-center">
              <p className="text-[15px] font-medium tracking-[-0.015em] text-[var(--ink-primary)]">
                No works match {query.trim() ? `“${query.trim()}”` : 'this filter'}.
              </p>
              <p className="mt-1.5 text-[13px] text-[var(--ink-secondary)]">
                Try searching by title, shader, or theme — such as panda, portal, or ricochet.
              </p>
              <Button
                onClick={resetFilters}
                className="mt-5 inline-flex cursor-pointer items-center rounded-full bg-[var(--ink-primary)] px-4 py-2 text-[12.5px] font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-88"
              >
                Reset filters
              </Button>
            </div>
          )}
        </main>

        <SiteFooter webglFallback={Boolean(caps && !caps.webgpu)} />
      </div>
    </div>
  );
}
