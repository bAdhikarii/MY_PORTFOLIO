import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { calm, currentTheme, type Theme } from "./art/ink";

const Ctx = createContext<{ theme: Theme; setTheme: (t: Theme, from?: Element | null) => void }>({
  theme: "light",
  setTheme: () => {},
});
export const useTheme = () => useContext(Ctx);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, set] = useState<Theme>(currentTheme);

  /** The new theme opens as a circle from the control that asked for it. */
  const setTheme = useCallback((next: Theme, from?: Element | null) => {
    if (next === currentTheme()) return;
    const apply = () => {
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("consica-theme", next);
      } catch {
        /* private mode */
      }
      flushSync(() => set(next));
    };
    if (!document.startViewTransition || calm()) return apply();
    const b = from?.getBoundingClientRect();
    const x = b ? b.left + b.width / 2 : innerWidth / 2;
    const y = b ? b.top + b.height / 2 : 0;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const change = document.startViewTransition(apply);
    change.ready
      .then(() =>
        document.documentElement.animate(
          { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 620, easing: "cubic-bezier(.77,0,.175,1)", pseudoElement: "::view-transition-new(root)" },
        ),
      )
      .catch(() => {});
  }, []);

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export function ThemePills() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="seg" role="group" aria-label="Theme">
      {(["light", "dark"] as const).map((t) => (
        <button key={t} type="button" aria-pressed={theme === t} onClick={(e) => setTheme(t, e.currentTarget)}>
          {t === "light" ? "Light" : "Dark"}
        </button>
      ))}
    </div>
  );
}
