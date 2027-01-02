import { useCallback, useEffect, useRef, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme, useUiFeedback } from "@/components/providers";
import { Tooltip } from "@/components/ui";
import { cn } from "@/utils/cn";

type DocumentWithVT = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void>; ready: Promise<void> };
};

export function ThemeToggle({ className, withTooltip = true }: { className?: string; withTooltip?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const { tap } = useUiFeedback();
  const [mounted, setMounted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const animation = useRef<Animation | null>(null);

  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === "dark";

  const toggle = useCallback(() => {
    const button = buttonRef.current;
    const root = document.documentElement;
    if (!button || busy.current || root.dataset.themeVt === "active") return;
    const next = isDark ? "light" : "dark";
    const apply = () => setTheme(next);

    const doc = document as DocumentWithVT;
    if (typeof doc.startViewTransition !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply();
      return;
    }

    const { top, left, width, height } = button.getBoundingClientRect();
    const cx = left + width / 2;
    const cy = top + height / 2;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const radius = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy));
    const at = `${(cx / vw) * 100}% ${(cy / vh) * 100}%`;
    const clipFrom = `circle(0% at ${at})`;
    const clipTo = `circle(${(radius / (Math.hypot(vw, vh) / Math.SQRT2)) * 100}% at ${at})`;
    const duration = 400;

    root.dataset.themeVt = "active";
    root.style.setProperty("--theme-vt-duration", `${duration}ms`);
    root.style.setProperty("--theme-vt-clip-from", clipFrom);
    busy.current = true;

    const cleanup = () => {
      busy.current = false;
      delete root.dataset.themeVt;
      root.style.removeProperty("--theme-vt-duration");
      root.style.removeProperty("--theme-vt-clip-from");
      animation.current?.cancel();
      animation.current = null;
    };

    const transition = doc.startViewTransition(() => {
      // Apply synchronously so the snapshot captures the new theme.
      root.classList.toggle("dark", next === "dark");
      root.classList.toggle("light", next === "light");
      root.style.colorScheme = next;
      apply();
    });
    transition.finished.finally(cleanup).catch(() => {});
    transition.ready
      .then(() => {
        animation.current = root.animate(
          { clipPath: [clipFrom, clipTo] },
          { duration, easing: "ease-in-out", fill: "forwards", pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {});
  }, [isDark, setTheme]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key.toLowerCase() === "d") {
        tap();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap, toggle]);

  const button = (
    <button
      ref={buttonRef}
      type="button"
      onClick={toggle}
      aria-label={mounted ? (isDark ? "Switch to light theme" : "Switch to dark theme") : "Toggle theme"}
      className={cn(
        "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50 focus-visible:ring-ring/50 inline-flex size-9 items-center justify-center rounded-full outline-none transition-all active:scale-95 focus-visible:ring-[3px] [&_svg]:size-4",
        className,
      )}
    >
      {isDark ? <Sun /> : <Moon />}
      <span className="sr-only">Toggle theme</span>
    </button>
  );

  if (!withTooltip) return button;
  return <Tooltip label="Toggle theme (D)">{button}</Tooltip>;
}
