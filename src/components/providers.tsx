import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import clickSound from "@/assets/click.mp3";

/* -------------------------------------------------------------------------- */
/*  Theme                                                                      */
/* -------------------------------------------------------------------------- */

type Theme = "light" | "dark" | "system";
type ResolvedTheme = "light" | "dark";

type ThemeContextValue = {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
};

const THEME_KEY = "app-theme";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemTheme(): ResolvedTheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readStoredTheme(): Theme {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    /* ignore */
  }
  return "system";
}

function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme());
  const [resolvedTheme, setResolved] = useState<ResolvedTheme>(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  );

  useEffect(() => {
    const resolved = theme === "system" ? systemTheme() : theme;
    applyTheme(resolved);
    setResolved(resolved);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const next = systemTheme();
      applyTheme(next);
      setResolved(next);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(() => ({ theme, resolvedTheme, setTheme }), [theme, resolvedTheme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

/* -------------------------------------------------------------------------- */
/*  UI feedback (tap sound + haptics)                                          */
/* -------------------------------------------------------------------------- */

type UiFeedbackValue = {
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  toggleSound: () => void;
  tap: (options?: { silent?: boolean }) => void;
};

const SOUND_KEY = "ui-sound";
const UiFeedbackContext = createContext<UiFeedbackValue | null>(null);

const TAP_SELECTOR =
  'button, [data-ui-feedback="tap"], [role="button"], [role="menuitem"], [role="option"], [role="switch"], [role="tab"], input[type="submit"]';

export function UiFeedbackProvider({ children }: { children: ReactNode }) {
  const [soundEnabled, setEnabledState] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reducedMotion = useRef(false);

  useEffect(() => {
    try {
      setEnabledState(localStorage.getItem(SOUND_KEY) !== "off");
    } catch {
      /* ignore */
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    reducedMotion.current = mq.matches;
    const onChange = () => {
      reducedMotion.current = mq.matches;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setEnabledState(enabled);
    try {
      localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
    } catch {
      /* ignore */
    }
  }, []);

  const tap = useCallback(
    (options?: { silent?: boolean }) => {
      if (soundEnabled && !options?.silent) {
        let audio = audioRef.current;
        if (!audio) {
          audio = new Audio(clickSound);
          audio.volume = 0.375;
          audioRef.current = audio;
        }
        audio.currentTime = 0;
        audio.play().catch(() => {});
      }
      if (!reducedMotion.current && typeof navigator !== "undefined") {
        navigator.vibrate?.(8);
      }
    },
    [soundEnabled],
  );

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest) return;
      const interactive = target.closest(TAP_SELECTOR);
      if (!interactive) return;
      if (interactive.hasAttribute("disabled") || interactive.getAttribute("aria-disabled") === "true") return;
      tap();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [tap]);

  const value = useMemo<UiFeedbackValue>(
    () => ({
      soundEnabled,
      setSoundEnabled,
      toggleSound: () => {
        const next = !soundEnabled;
        setSoundEnabled(next);
        if (next) {
          const audio = audioRef.current ?? new Audio(clickSound);
          audio.volume = 0.375;
          audioRef.current = audio;
          audio.play().catch(() => {});
        }
      },
      tap,
    }),
    [soundEnabled, setSoundEnabled, tap],
  );

  return <UiFeedbackContext.Provider value={value}>{children}</UiFeedbackContext.Provider>;
}

export function useUiFeedback(): UiFeedbackValue {
  return (
    useContext(UiFeedbackContext) ?? {
      soundEnabled: false,
      setSoundEnabled: () => {},
      toggleSound: () => {},
      tap: () => {},
    }
  );
}

/* -------------------------------------------------------------------------- */
/*  Reduced motion hook                                                        */
/* -------------------------------------------------------------------------- */

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}
