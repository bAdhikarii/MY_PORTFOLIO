import { useCallback, useEffect, useRef, useState } from "react";
import { createGarden, type GardenHandle } from "./garden/engine";
import {
  CLOCK_HOURS,
  CLOCK_ORDER,
  QUALITY_ORDER,
  WEATHER_ORDER,
  type ClockName,
  type QualityName,
  type WeatherName,
} from "./garden/config";
import { GardenAudio } from "./audio";
import { STRINGS, type Lang } from "./i18n";
import { Icon } from "./components/Icon";

const STORE_KEY = "fushan.isle.preferences.v1";
const WALLPAPER_URL = "https://www.guizang.ai/downloads/isle/Isle-Desktop-1.0.0.zip";
const WALLPAPER_FILE = "Isle-Desktop-1.0.0.zip";
const WINTER = 3;

interface InitState {
  lang: Lang;
  clock: ClockName;
  weather: WeatherName;
  quality: QualityName;
  season: number;
  volume: number;
  notes: number;
  muted: boolean;
  view: "garden" | "pavilion" | "house";
  coarse: boolean;
  reducedMotion: boolean;
}

const clamp01 = (v: unknown, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(1, Math.max(0, n));
};

function readInitial(): InitState {
  const q = new URLSearchParams(window.location.search);
  let stored: Record<string, unknown> = {};
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed as Record<string, unknown>;
  } catch {
    /* storage can be unavailable */
  }
  const mq = (s: string) => (typeof window.matchMedia === "function" ? window.matchMedia(s).matches : false);
  const coarse = mq("(pointer: coarse) and (hover: none)");
  const reducedMotion = mq("(prefers-reduced-motion: reduce)");
  const navLangs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
  const qLang = (q.get("lang") || "").toLowerCase().split(/[-_]/)[0];
  let lang: Lang = "en";
  if (qLang === "zh" || qLang === "en") lang = qLang;
  else if (navLangs.some((l) => /^zh\b/i.test(l))) lang = "zh";
  else if (navLangs.some((l) => /^en\b/i.test(l))) lang = "en";

  const pick = <T extends string>(value: unknown, valid: readonly T[]): T | null =>
    typeof value === "string" && (valid as readonly string[]).includes(value) ? (value as T) : null;

  const clock = pick<ClockName>(q.get("clock"), CLOCK_ORDER) ?? pick<ClockName>(stored.clock, CLOCK_ORDER) ?? "local";
  const weather = pick<WeatherName>(q.get("weather"), WEATHER_ORDER) ?? pick<WeatherName>(stored.weather, WEATHER_ORDER) ?? "auto";
  const quality =
    pick<QualityName>(q.get("quality"), QUALITY_ORDER) ??
    pick<QualityName>(stored.quality, QUALITY_ORDER) ??
    (coarse ? "standard" : "high");

  const seasonRaw = (q.get("season") || "").toLowerCase();
  let season = 0;
  if (/^[0-3]$/.test(seasonRaw)) season = Number(seasonRaw);
  else {
    const ix = ["spring", "summer", "autumn", "winter"].indexOf(seasonRaw);
    if (ix >= 0) season = ix;
  }

  return {
    lang,
    clock,
    weather,
    quality,
    season,
    volume: clamp01(stored.volume, 0.52),
    notes: clamp01(stored.notes, 0.58),
    muted: stored.muted === true,
    view: q.get("view") === "pavilion" ? "pavilion" : q.get("view") === "house" ? "house" : "garden",
    coarse,
    reducedMotion,
  };
}

const INIT = readInitial();

function hourFor(clock: ClockName, d = new Date()) {
  if (clock === "local") return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
  return CLOCK_HOURS[clock];
}

function formatHour(hour: number) {
  const total = ((Math.floor(hour * 60) % 1440) + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}`;
}

function rainLevelFor(weather: WeatherName, season: number) {
  const base = weather === "clear" ? 0 : weather === "mist" ? 0.08 : weather === "drizzle" ? 0.4 : weather === "rain" ? 1 : 0.25;
  return season === WINTER ? base * 0.28 : base;
}

const rangeStyle = (v: number) => ({ "--value": `${v}%` }) as React.CSSProperties;

export default function App() {
  const { lang } = INIT;
  const t = STRINGS[lang];

  const [clock, setClock] = useState<ClockName>(INIT.clock);
  const [weather, setWeather] = useState<WeatherName>(INIT.weather);
  const [season, setSeason] = useState<number>(INIT.season);
  const [quality, setQuality] = useState<QualityName>(INIT.quality);
  const [volume, setVolume] = useState<number>(INIT.volume);
  const [notes, setNotes] = useState<number>(INIT.notes);
  const [muted, setMuted] = useState<boolean>(INIT.muted);
  const [hour, setHour] = useState<number>(() => hourFor(INIT.clock));
  const [panelOpen, setPanelOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [resting, setResting] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wallpaperValue, setWallpaperValue] = useState("");

  const [audio] = useState(() => new GardenAudio());

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fgRef = useRef<HTMLCanvasElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<GardenHandle | null>(null);
  const restTimer = useRef<number | null>(null);
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;
  const seasonRef = useRef(season);
  seasonRef.current = season;

  /* ------------------------------ audio ------------------------------ */
  const toggleSound = useCallback(() => {
    const on = soundOnRef.current;
    if (on) {
      setMuted(true);
      audio.setMuted(true);
      setSoundOn(false);
      return;
    }
    const v = volume === 0 ? 0.46 : volume;
    if (volume === 0) setVolume(v);
    setMuted(false);
    audio.setMuted(false);
    audio.setMix(v, notes);
    // arm optimistically so the icon responds immediately to the gesture
    setSoundOn(true);
    audio
      .start()
      .then(() => setSoundOn(!audio.muted && audio.volume > 0))
      .catch(() => {
        /* audio is best-effort: keep the intended (unmuted) state */
      });
  }, [audio, muted, notes, volume]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await document.documentElement.requestFullscreen();
    } catch {
      /* ignore */
    }
  }, []);

  /* ---------------------------- panel actions ------------------------- */
  const chooseClock = (c: ClockName) => {
    setClock(c);
    setHour(hourFor(c));
  };
  const chooseSeason = (i: number) => {
    setSeason(i);
    audio.pluck(0.34);
  };
  const chooseWeather = (w: WeatherName) => setWeather(w);
  const chooseQuality = (q: QualityName) => setQuality(q);
  const resetView = () => {
    handleRef.current?.resetView();
    audio.pluck(0.26);
    setPanelOpen(false);
  };
  const cycleClock = () => chooseClock(CLOCK_ORDER[(CLOCK_ORDER.indexOf(clock) + 1) % CLOCK_ORDER.length]);
  const cycleWeather = () => {
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(weather) + 1) % WEATHER_ORDER.length];
    setWeather(next);
  };

  const onWallpaperChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    setWallpaperValue("");
    if (value !== "macos") return;
    const a = document.createElement("a");
    a.href = WALLPAPER_URL;
    a.download = WALLPAPER_FILE;
    document.body.append(a);
    a.click();
    a.remove();
  };

  /* ---------------------------- garden lifecycle ---------------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let handle: GardenHandle | null = null;
    try {
      handle = createGarden(canvas, {
        fgCanvas: fgRef.current,
        quality: INIT.quality,
        hour: hourFor(INIT.clock),
        weather: INIT.weather,
        season: INIT.season,
        initialView: INIT.view,
        coarse: INIT.coarse,
        reducedMotion: INIT.reducedMotion,
        callbacks: {
          onReady: () => {
            setReady(true);
            document.body.dataset.ready = "yes";
          },
          onWater: (strength) => audio.drip(strength),
          onStone: () => audio.stone(),
          onHall: () => audio.chime(),
          onTreeShort: () => {
            const next = (seasonRef.current + 1) % 4;
            seasonRef.current = next;
            setSeason(next);
            audio.pluck(0.3);
          },
          onTreeLong: () => audio.pluck(0.3, true),
        },
      });
      handleRef.current = handle;
    } catch (err) {
      console.error(err);
      setFailed(true);
      return;
    }
    return () => {
      handle?.dispose();
      handleRef.current = null;
      delete document.body.dataset.ready;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handleRef.current?.setAtmosphere(hour, weather, season);
  }, [hour, weather, season]);
  useEffect(() => {
    handleRef.current?.setQuality(quality);
  }, [quality]);

  useEffect(() => {
    audio.setMix(volume, notes);
    audio.setMuted(muted);
    // The icon reflects the listener's intent (unmuted and audible), while the
    // synth graph itself is armed as a best-effort side effect.
    if (muted || volume <= 0) setSoundOn(false);
    else if (audio.enabled) setSoundOn(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume, notes, muted]);

  useEffect(() => {
    audio.setWeather(rainLevelFor(weather, season));
  }, [audio, weather, season]);

  useEffect(() => {
    return () => audio.dispose();
  }, [audio]);

  /* ------------------------------- clock ------------------------------ */
  useEffect(() => {
    const tick = () => setHour(hourFor(clock));
    tick();
    if (clock !== "local") return;
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [clock]);

  /* --------------------------- document + prefs ----------------------- */
  useEffect(() => {
    document.title = t.docTitle;
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang, t.docTitle]);

  const firstSave = useRef(true);
  useEffect(() => {
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ clock, weather, quality, volume, notes, muted }));
    } catch {
      /* ignore */
    }
  }, [clock, weather, quality, volume, notes, muted]);

  /* --------------------------- fullscreen state ----------------------- */
  useEffect(() => {
    setCanFullscreen(!!document.fullscreenEnabled);
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  /* ------------------------ first gesture starts audio ---------------- */
  useEffect(() => {
    const onGesture = (ev: Event) => {
      // The sound toggle manages its own state on click; don't pre-arm audio
      // for that gesture or the button would see a stale "on" and mute itself.
      const el = ev.target as HTMLElement | null;
      if (el && typeof el.closest === "function" && el.closest("[data-sound]")) return;
      if (mutedRef.current) return;
      if (!audio.enabled) {
        audio
          .start()
          .then(() => setSoundOn(!audio.muted && audio.volume > 0))
          .catch(() => {});
      } else if (audio.ctx && audio.ctx.state === "suspended") {
        void audio.resume();
      }
    };
    window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
    return () => window.removeEventListener("pointerdown", onGesture, { capture: true });
  }, [audio]);

  /* ----------------------------- idle / rest -------------------------- */
  const wake = useCallback(() => {
    setResting(false);
    if (restTimer.current !== null) window.clearTimeout(restTimer.current);
    restTimer.current = window.setTimeout(() => {
      restTimer.current = null;
      if (panelOpenRef.current) return;
      setResting(true);
    }, 3400);
  }, []);

  useEffect(() => {
    if (panelOpen) {
      if (restTimer.current !== null) window.clearTimeout(restTimer.current);
      setResting(false);
      return;
    }
    wake();
  }, [panelOpen, wake]);

  useEffect(() => {
    const events: (keyof WindowEventMap)[] = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"];
    events.forEach((name) => window.addEventListener(name, wake, { passive: true }));
    return () => {
      events.forEach((name) => window.removeEventListener(name, wake));
      if (restTimer.current !== null) window.clearTimeout(restTimer.current);
    };
  }, [wake]);

  /* --------------------------- outside pointerdown -------------------- */
  useEffect(() => {
    if (!panelOpen) return;
    const onDown = (e: PointerEvent) => {
      const tools = toolsRef.current;
      const target = e.target as HTMLElement | null;
      if (tools && target && tools.contains(target)) return;
      setPanelOpen(false);
      if (target && target.tagName === "CANVAS") {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [panelOpen]);

  /* ------------------------------ keyboard ---------------------------- */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    const key = e.key;
    // Escape always closes the garden settings, even while a slider has focus.
    if (key === "Escape") {
      if (panelOpen) {
        e.preventDefault();
        setPanelOpen(false);
        const trigger = toolsRef.current?.querySelector<HTMLButtonElement>("[data-trigger]");
        trigger?.focus({ preventScroll: true });
      }
      return;
    }
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown" || key === "+" || key === "=" || key === "-") {
      return; // handled by the garden engine
    }
    if (e.repeat) return;
    let handled = true;
    switch (key) {
      case "1":
      case "2":
      case "3":
      case "4":
        chooseSeason(Number(key) - 1);
        break;
      case "r":
      case "R":
        handleRef.current?.resetView();
        break;
      case "g":
      case "G":
        handleRef.current?.regrow();
        audio.pluck(0.28, true);
        break;
      case "m":
      case "M":
        toggleSound();
        break;
      case "w":
      case "W":
        cycleWeather();
        break;
      case "t":
      case "T":
        cycleClock();
        break;
      case "f":
      case "F":
        void toggleFullscreen();
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* -------------------------------- render ---------------------------- */
  const isWinter = season === WINTER;
  const weatherLabel = (w: WeatherName) => {
    if (isWinter && w === "drizzle") return t.winterWeather.drizzle;
    if (isWinter && w === "rain") return t.winterWeather.rain;
    return t.weather[w];
  };
  const weatherIcon = (w: WeatherName) => {
    if (isWinter && w === "drizzle") return "flurry";
    if (isWinter && w === "rain") return "snow";
    return w;
  };
  const soundIcon = soundOn ? "sound" : "quiet";
  const classes = `isle-app${resting && !panelOpen ? " rest" : ""}${ready ? " is-ready" : ""}`;

  return (
    <div ref={rootRef} className={classes} lang={lang === "zh" ? "zh-CN" : "en"}>
      <canvas ref={canvasRef} id="garden" aria-label={t.canvasLabel} tabIndex={0} />
      <canvas ref={fgRef} className="fg-layer" aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <div className="scene-actions">
        <a className="author" href="https://x.com/op7418" target="_blank" rel="noopener noreferrer" aria-label={t.authorAria}>
          歸藏
        </a>
        <label className="wallpaper">
          <Icon name="download" />
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: t.wallpaperHtml }} />
          <select
            id="wallpaper"
            autoComplete="off"
            aria-label={t.wallpaperLabel}
            value={wallpaperValue}
            onChange={onWallpaperChange}
          >
            <option value="" disabled hidden>
              {t.wallpaperLabel}
            </option>
            <option value="macos">macOS 13+</option>
            <option value="windows" disabled>
              {t.windowsSoon}
            </option>
          </select>
        </label>
      </div>

      <div className="tools" ref={toolsRef}>
        <div className="switches">
          <button
            type="button"
            data-sound="true"
            aria-label={t.soundOff}
            title={soundOn ? t.soundOn : t.soundOff}
            aria-pressed={soundOn}
            onClick={toggleSound}
          >
            <Icon name={soundIcon} />
          </button>
          <button
            type="button"
            data-trigger="true"
            aria-label={t.settings}
            title={t.settings}
            aria-controls="atmosphere"
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen((v) => !v)}
          >
            <Icon name="sky" />
          </button>
        </div>

        <section id="atmosphere" hidden={!panelOpen} aria-label={t.settings}>
          <div className="panel-head">
            <b>{t.timeTitle}</b>
            <time dateTime={formatHour(hour)}>{formatHour(hour)}</time>
            <button type="button" data-reset="true" aria-label={t.reset} title={t.reset} onClick={resetView}>
              <Icon name="reset" />
            </button>
            {canFullscreen && (
              <button
                type="button"
                data-full="true"
                aria-label={isFullscreen ? t.exitFullscreen : t.fullscreen}
                title={isFullscreen ? t.exitFullscreen : t.fullscreen}
                onClick={() => void toggleFullscreen()}
              >
                <Icon name={isFullscreen ? "exit" : "full"} />
              </button>
            )}
            <button
              type="button"
              data-close="true"
              aria-label={t.close}
              title={t.close}
              onClick={() => setPanelOpen(false)}
            >
              <Icon name="close" />
            </button>
          </div>

          <div className="times" role="group" aria-label={t.timeTitle}>
            {CLOCK_ORDER.map((c) => (
              <button
                key={c}
                type="button"
                data-clock={c}
                aria-pressed={clock === c}
                onClick={() => chooseClock(c)}
              >
                {t.times[c]}
              </button>
            ))}
          </div>

          <div className="seasons" role="group" aria-label={t.seasonTitle}>
            {t.seasons.map((label, i) => (
              <button key={i} type="button" data-season={i} aria-pressed={season === i} onClick={() => chooseSeason(i)}>
                {label}
              </button>
            ))}
          </div>

          <b>{t.weatherTitle}</b>
          <div className="weathers" role="group" aria-label={t.weatherTitle}>
            {WEATHER_ORDER.map((w) => (
              <button key={w} type="button" data-weather={w} aria-pressed={weather === w} onClick={() => chooseWeather(w)}>
                <Icon name={weatherIcon(w)} />
                {weatherLabel(w)}
              </button>
            ))}
          </div>

          <div className="quality" role="group" aria-label={t.qualityTitle}>
            <b>{t.qualityTitle}</b>
            {QUALITY_ORDER.map((q) => (
              <button key={q} type="button" data-quality={q} aria-pressed={quality === q} onClick={() => chooseQuality(q)}>
                {t.quality[q]}
              </button>
            ))}
          </div>

          <div className="mix">
            <label>
              <span>{t.volume}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label={t.volume}
                value={Math.round(volume * 100)}
                style={rangeStyle(Math.round(volume * 100))}
                onChange={(e) => setVolume(Number(e.target.value) / 100)}
              />
            </label>
            <label>
              <span>{t.notes}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                aria-label={t.notes}
                value={Math.round(notes * 100)}
                style={rangeStyle(Math.round(notes * 100))}
                onChange={(e) => setNotes(Number(e.target.value) / 100)}
              />
            </label>
          </div>
        </section>
      </div>

      {failed && (
        <div id="notice" role="status">
          {t.notice}
        </div>
      )}
    </div>
  );
}
