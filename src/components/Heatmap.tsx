import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { LuCheck, LuChevronDown } from "react-icons/lu";
import { CONTRIBUTIONS as FALLBACK, TODAY as FALLBACK_TODAY, type ContributionDay } from "../data/contributions";
import { DEFAULT_HEAT_PALETTE, HEAT_PALETTES, toTriplet, type HeatPalette } from "../data/heatPalettes";

const API_URL = "https://github-contributions-api.jogruber.de/v4/bAdhikarii?y=all";
const HEAT_KEY = "heat-palette";
const KEY_STEP: Record<string, number> = { ArrowRight: 7, ArrowLeft: -7, ArrowDown: 1, ArrowUp: -1 };
const DAY_MS = 864e5;

const fmtDate = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

const fmtCount = (n: number) => `${n.toLocaleString("en-IN")} contribution${n === 1 ? "" : "s"}`;

const heatStyle = (level: number) => ({ backgroundColor: `rgb(var(--heat-${level}))` });

interface ApiDay {
  date: string;
  count: number;
  level: number;
}

/** Current UTC date as YYYY-MM-DD. */
const todayUtc = () => new Date().toISOString().slice(0, 10);

/** Fetch live GitHub contribution data; fall back to the bundled snapshot on any failure. */
async function loadDays(): Promise<{ all: ContributionDay[]; today: string; live: boolean }> {
  try {
    const res = await fetch(API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { contributions?: ApiDay[] };
    const all = (json.contributions ?? [])
      .map((d) => ({ date: d.date, count: d.count, level: d.level }))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!all.length) throw new Error("empty");
    // y=all pads the calendar to the server's "today", so use the real clock for the last-365-days window
    return { all, today: todayUtc(), live: true };
  } catch {
    return { all: FALLBACK, today: FALLBACK_TODAY, live: false };
  }
}

const readHeatId = (): string => {
  try {
    const v = localStorage.getItem(HEAT_KEY);
    return v && HEAT_PALETTES.some((p) => p.id === v) ? v : DEFAULT_HEAT_PALETTE;
  } catch {
    return DEFAULT_HEAT_PALETTE;
  }
};

const writeHeatId = (id: string) => {
  try {
    localStorage.setItem(HEAT_KEY, id);
  } catch {
    /* storage unavailable — ignore */
  }
};

interface Props {
  /** Current site theme: picks the dark or light ramp of each palette. */
  dark: boolean;
}

export default function Heatmap({ dark }: Props) {
  const [all, setAll] = useState<ContributionDay[] | null>(null);
  const [today, setToday] = useState(FALLBACK_TODAY);
  const [live, setLive] = useState<boolean | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const [heatId, setHeatId] = useState<string>(readHeatId);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadDays().then((r) => {
      if (cancelled) return;
      setAll(r.all);
      setToday(r.today);
      setLive(r.live);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const years = useMemo(() => {
    if (!all) return [];
    return [...new Set(all.map((d) => d.date.slice(0, 4)))].sort();
  }, [all]);

  // Visible range: either the last 365 days, or a single calendar year
  const days: ContributionDay[] = useMemo(() => {
    if (!all) return [];
    if (year) return all.filter((d) => d.date.startsWith(`${year}-`));
    const start = new Date(`${today}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 364);
    const startIso = start.toISOString().slice(0, 10);
    return all.filter((d) => d.date >= startIso && d.date <= today);
  }, [all, year, today]);

  const firstWeekday = days.length ? new Date(`${days[0].date}T00:00:00Z`).getUTCDay() : 0;
  const weeks = Math.ceil((days.length + firstWeekday) / 7);
  const total = days.reduce((sum, d) => sum + d.count, 0);

  // Month labels: one per week whose first day falls in the first week of a month
  const monthLabels = useMemo(() => {
    if (!days.length) return [];
    const origin = new Date(`${days[0].date}T00:00:00Z`).getTime() - DAY_MS * firstWeekday;
    const allWeeks = Array.from({ length: weeks }, (_, week) => ({
      week,
      date: new Date(origin + 7 * week * DAY_MS).toISOString().slice(0, 10),
    })).filter((w) => w.week === 0 || Number(w.date.slice(8)) <= 7);
    return allWeeks.filter((w, i) => {
      const next = allWeeks[i + 1]?.week ?? weeks + 2;
      return w.week < next - 1;
    });
  }, [days, firstWeekday, weeks]);

  // Reset focus + scroll to the latest week whenever the range changes
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
    setFocusIdx(Math.max(0, days.length - 1));
    setTip(null);
  }, [days]);

  // Palette colors: the ramp for the current theme of the selected palette
  const heat: HeatPalette = HEAT_PALETTES.find((p) => p.id === heatId) ?? HEAT_PALETTES[0];
  const rampOf = (p: HeatPalette) => (dark ? p.dark : p.light);
  const ramp = rampOf(heat);
  // Scoped to this heatmap only, so the site's accent colour is never affected
  const heatVars = {
    "--heat-1": toTriplet(ramp[0]),
    "--heat-2": toTriplet(ramp[1]),
    "--heat-3": toTriplet(ramp[2]),
    "--heat-4": toTriplet(ramp[3]),
  } as CSSProperties;

  const chooseHeat = (id: string) => {
    setHeatId(id);
    writeHeatId(id);
  };

  if (!all) {
    return (
      <div className="relative">
        <div className="mb-2 flex justify-end gap-1">
          <span className="rounded-md border border-line bg-panel px-2 py-0.5 text-xs font-medium text-dim">Loading…</span>
        </div>
        <div className="custom-scroll -mx-4 px-4 py-1 md:-mx-1 md:px-1">
          <div className="min-w-[620px]">
            <div className="grid grid-flow-col grid-rows-7 gap-0.5 opacity-30" style={{ gridAutoColumns: "minmax(0, 1fr)" }}>
              {Array.from({ length: 53 * 7 }).map((_, i) => (
                <span key={i} className="aspect-square rounded-[2px]" style={heatStyle(0)} />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const showTip = (i: number, el: HTMLElement) => {
    const wrap = wrapRef.current?.getBoundingClientRect();
    if (!wrap || days[i].date > today) {
      setTip(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setTip({
      i,
      x: Math.min(Math.max(r.left - wrap.left + r.width / 2, 64), wrap.width - 64),
      y: r.top - wrap.top,
    });
  };

  const onGridKey = (e: ReactKeyboardEvent) => {
    const step = KEY_STEP[e.key];
    if (!step) return;
    e.preventDefault();
    const next = focusIdx + step;
    if (next < 0 || next >= days.length) return;
    setFocusIdx(next);
    cellRefs.current[next]?.focus();
  };

  return (
    <div ref={wrapRef} className="relative" style={heatVars}>
      <div className="mb-2 flex items-center justify-end gap-1">
        {live !== null && (
          <span
            className={`mr-auto rounded-md border px-2 py-0.5 text-[10px] font-medium ${
              live
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "border-line bg-panel text-dim"
            }`}
            title={live ? "Live data from GitHub (github.com/bAdhikarii)" : "Showing bundled snapshot (live fetch failed)"}
          >
            {live ? "● live" : "snapshot"}
          </span>
        )}
        {years.map((y) => {
          const active = year === y;
          return (
            <button
              key={y}
              type="button"
              aria-pressed={active}
              onClick={() => setYear(active ? null : y)}
              className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                active ? "border-ink bg-ink text-paper" : "border-line bg-panel text-dim hover:text-ink"
              }`}
            >
              {y}
            </button>
          );
        })}
      </div>

      <div ref={scrollRef} className="custom-scroll -mx-4 px-4 py-1 md:-mx-1 md:px-1">
        <div className="min-w-[620px]">
          <div
            aria-hidden="true"
            className="mb-1.5 grid h-4 text-xs text-dim"
            style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
          >
            {monthLabels.map((m) => (
              <span key={m.date} className="row-start-1 whitespace-nowrap" style={{ gridColumnStart: m.week + 1 }}>
                {fmtDate(m.date, { month: "short" })}
              </span>
            ))}
          </div>

          <div
            role="group"
            aria-label="GitHub contributions per day for bAdhikarii. Use the arrow keys to move between days."
            className="grid grid-flow-col grid-rows-7 gap-0.5"
            style={{ gridAutoColumns: "minmax(0, 1fr)" }}
            onKeyDown={onGridKey}
            onPointerLeave={() => setTip(null)}
          >
            {days.map((d, i) => {
              const future = d.date > today;
              // Colours ripple outward column by column when the palette changes
              const column = Math.floor((i + firstWeekday) / 7);
              return (
                <button
                  key={d.date}
                  ref={(el) => {
                    cellRefs.current[i] = el;
                  }}
                  type="button"
                  tabIndex={i === focusIdx ? 0 : -1}
                  aria-label={`${fmtDate(d.date, { month: "long", day: "numeric", year: "numeric" })}: ${fmtCount(d.count)}`}
                  onPointerEnter={(e) => showTip(i, e.currentTarget)}
                  onFocus={(e) => {
                    setFocusIdx(i);
                    showTip(i, e.currentTarget);
                  }}
                  onBlur={() => setTip(null)}
                  className={`aspect-square rounded-[2px] outline-offset-1 focus-visible:outline-2 ${
                    future ? "opacity-40" : "hover:opacity-80"
                  }`}
                  style={{
                    gridRowStart: i === 0 ? firstWeekday + 1 : undefined,
                    ...heatStyle(d.level),
                    transition: `background-color 0.55s cubic-bezier(0.2, 0.7, 0.2, 1) ${column * 16}ms, opacity 0.3s ease`,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {tip && days[tip.i] && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full"
          style={{ left: tip.x, top: tip.y - 8 }}
        >
          <div className="origin-bottom whitespace-nowrap rounded-lg border border-line bg-paper px-2.5 py-1.5 text-center shadow-lg">
            <p className="text-sm font-medium">{fmtCount(days[tip.i].count)}</p>
            <p className="text-xs text-dim">{fmtDate(days[tip.i].date, { month: "short", day: "numeric", year: "numeric" })}</p>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-dim">
        <p>
          {total.toLocaleString("en-IN")} contributions in {year ?? "the last year"} ·{" "}
          <a
            href="https://github.com/bAdhikarii"
            target="_blank"
            rel="noopener noreferrer"
            data-sound="tick"
            className="underline decoration-line underline-offset-2 transition-colors hover:text-hot"
          >
            github.com/bAdhikarii
          </a>
        </p>

        <div className="flex items-center gap-2">
          <div aria-hidden="true" className="flex items-center gap-0.5">
            <span className="mr-1">Less</span>
            {[0, 1, 2, 3, 4].map((l) => (
              <span key={l} className="size-2.5 rounded-[2px]" style={heatStyle(l)} />
            ))}
            <span className="ml-1">More</span>
          </div>

          {/* Palette pill: shows the active colours and opens the palette grid */}
          <button
            type="button"
            onClick={() => setPaletteOpen((o) => !o)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setPaletteOpen(false);
            }}
            aria-expanded={paletteOpen}
            aria-controls="heat-palette-panel"
            aria-label={`Contribution colours: ${heat.name}. ${paletteOpen ? "Hide" : "Show"} palettes`}
            title={`Palette: ${heat.name}`}
            data-sound="tick"
            data-cursor="colours"
            className={`group inline-flex h-7 items-center gap-1.5 rounded-full border px-2 transition-all duration-300 hover:-translate-y-px hover:shadow-sm ${
              paletteOpen ? "border-ink/50 bg-panel" : "border-line bg-paper hover:border-ink/30"
            }`}
          >
            <span className="flex gap-[3px]" aria-hidden="true">
              {ramp.map((c, i) => (
                <span
                  key={i}
                  className="size-[7px] rounded-[2px] transition-transform duration-300 group-hover:scale-110"
                  style={{ background: c }}
                />
              ))}
            </span>
            <LuChevronDown
              className={`size-3.5 text-dim transition-transform duration-300 ${paletteOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Expandable palette grid */}
      <div id="heat-palette-panel" className="fold" data-closed={paletteOpen ? undefined : ""}>
        <div>
          <div className="mt-5 border-t border-line pt-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-mono text-xs uppercase tracking-wider text-dim">Palette</h3>
              <span className="font-mono text-xs text-dim">{heat.name}</span>
            </div>
            <div
              role="group"
              aria-label="Contribution colour palettes"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4"
            >
              {HEAT_PALETTES.map((p) => {
                const active = p.id === heatId;
                const swatch = rampOf(p);
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => chooseHeat(p.id)}
                    data-sound="tick"
                    data-cursor={p.name.toLowerCase()}
                    className={`group rounded-xl border p-3 text-left transition-all duration-300 hover:-translate-y-0.5 ${
                      active ? "border-ink/50 bg-panel ring-1 ring-ink/15" : "border-line bg-paper hover:border-ink/30"
                    }`}
                  >
                    <span className="flex gap-1">
                      {swatch.map((c, i) => (
                        <span
                          key={i}
                          className="h-3.5 flex-1 rounded-[3px] transition-transform duration-300 group-hover:scale-y-110"
                          style={{ background: c }}
                        />
                      ))}
                    </span>
                    <span className="mt-2.5 flex items-center justify-between text-sm">
                      <span className={active ? "text-ink" : "text-dim group-hover:text-ink"}>{p.name}</span>
                      {active && <LuCheck className="size-3.5 text-hot" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
