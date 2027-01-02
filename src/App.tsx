import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LuArrowUp, LuMail, LuMessageSquare, LuBuilding2, LuBookOpen } from "react-icons/lu";
import Hero, { PALETTES, type Palette } from "./components/Hero";
import Experience from "./components/Experience";
import ContactPage from "./components/ContactPage";
import NotebookPage from "./components/NotebookPage";
import Cursor from "./components/Cursor";
import Projects from "./components/Projects";
import Skills from "./components/Skills";
import { ACHIEVEMENTS, EMAIL, PROFILE, QUOTE, WEBSITE } from "./data/content";
import { sound } from "./lib/sound";

const THEME_KEY = "theme";
const PALETTE_KEY = "palette";
const SOUND_KEY = "ui-sound";

const readStorage = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const writeStorage = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode) — ignore */
  }
};

/** Tiny hash router: "#/contact" and "#/notebook" are sub-pages, anything else is home. */
type Route = "home" | "contact" | "notebook";
const readRoute = (): Route => {
  const h = window.location.hash.toLowerCase();
  if (h.includes("contact")) return "contact";
  if (h.includes("notebook")) return "notebook";
  return "home";
};

export default function App() {
  const [dark, setDark] = useState(() => readStorage(THEME_KEY, "dark") !== "light");
  const [palette, setPalette] = useState<Palette>(() => {
    const saved = readStorage(PALETTE_KEY, "blue") as Palette;
    return PALETTES.includes(saved) ? saved : "blue";
  });
  const [soundOn, setSoundOn] = useState(() => readStorage(SOUND_KEY, "on") !== "off");
  const [showTop, setShowTop] = useState(false);
  const [calm, setCalm] = useState(false);
  const [route, setRoute] = useState<Route>(readRoute);

  // Hash navigation: keep the current page in sync with the URL and start at the top
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Reduced-motion preference (disables the animated sky)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setCalm(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Theme + accent palette live on <html>, same as the original site
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", dark);
    root.classList.toggle("light", !dark);
    root.style.colorScheme = dark ? "dark" : "light";
    writeStorage(THEME_KEY, dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    const root = document.documentElement;
    if (palette === "blue") root.removeAttribute("data-palette");
    else root.dataset.palette = palette;
    writeStorage(PALETTE_KEY, palette);
  }, [palette]);

  useEffect(() => {
    sound.setEnabled(soundOn);
    writeStorage(SOUND_KEY, soundOn ? "on" : "off");
  }, [soundOn]);

  // Scroll-reveal: sections fade/blur in once they enter the viewport
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("reveal-on");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in");
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    document.querySelectorAll("[data-reveal]").forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      root.classList.remove("reveal-on");
    };
  }, []);

  // Scroll-to-top button appears after scrolling ~13% of the page
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 0.13 * document.documentElement.scrollHeight);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Hover tick sounds on anything with [data-sound] (same logic as the original)
  useEffect(() => {
    let prev: Element | null = null;
    const unlock = () => sound.unlock();
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const target = (e.target as Element | null)?.closest?.("[data-sound]") ?? null;
      if (target === prev) return;
      if (prev?.getAttribute("data-sound") === "tick-off") sound.tickOff();
      if (target) sound.tick();
      prev = target;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerdown", unlock, { capture: true });
    window.addEventListener("keydown", unlock, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
    };
  }, []);

  // Prevent overlapping transitions if clicked rapidly
  const darkRef = useRef(dark);
  darkRef.current = dark;

  const toggleTheme = useCallback((button?: HTMLButtonElement | null) => {
    const nextDark = !darkRef.current;
    if (nextDark) sound.dusk();
    else sound.dawn();

    const applyDom = () => {
      const root = document.documentElement;
      root.classList.toggle("dark", nextDark);
      root.classList.toggle("light", !nextDark);
      root.style.colorScheme = nextDark ? "dark" : "light";
      writeStorage(THEME_KEY, nextDark ? "dark" : "light");
      flushSync(() => setDark(nextDark));
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      applyDom();
      return;
    }

    // Center point for the circular eclipse wave + expanding luminous ring
    const rect = button?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 48;
    const y = rect ? rect.top + rect.height / 2 : 48;
    const maxRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    // Spawn a subtle luminous horizon ring synced cleanly with the wipe edge
    const spawnRing = () => {
      const ring = document.createElement("span");
      ring.className = "theme-ripple-ring";
      ring.dataset.to = nextDark ? "dark" : "light";
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      ring.style.width = `${maxRadius * 2}px`;
      ring.style.height = `${maxRadius * 2}px`;
      document.body.appendChild(ring);
      window.setTimeout(() => ring.remove(), 780);
    };

    // Progressive enhancement: View Transitions API circular eclipse sweep
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };
    if (typeof doc.startViewTransition === "function") {
      try {
        const root = document.documentElement;
        root.dataset.themeWave = nextDark ? "dark" : "light";
        const transition = doc.startViewTransition(() => {
          root.dataset.themeSnap = "1";
          applyDom();
          // Ensure layout & computed colors flush cleanly before snapshot capture
          void root.offsetHeight;
        });
        transition.ready
          .then(() => {
            delete root.dataset.themeSnap;
            root.animate(
              {
                clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
              },
              {
                duration: 700,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                pseudoElement: "::view-transition-new(root)",
              },
            );
          })
          .catch(() => {});
        transition.finished
          .finally(() => {
            delete root.dataset.themeSnap;
            delete root.dataset.themeWave;
          });
        return;
      } catch {
        delete document.documentElement.dataset.themeSnap;
        delete document.documentElement.dataset.themeWave;
        // fall through to normal switch
      }
    }

    spawnRing();
    applyDom();
  }, []);
  const selectPalette = useCallback((p: Palette) => setPalette(p), []);
  const toggleSound = useCallback(() => setSoundOn((s) => !s), []);

  return (
    <div className="site min-h-screen bg-paper font-sans text-ink">
      <div className="container mx-auto flex min-h-screen max-w-3xl flex-col px-4 py-5 md:px-16">
        <div className={`-my-5 md:-mx-6 ${route === "home" ? "" : "hidden"}`}>
          <Hero
            dark={dark}
            calm={calm}
            palette={palette}
            soundOn={soundOn}
            onToggleTheme={toggleTheme}
            onSelectPalette={selectPalette}
            onToggleSound={toggleSound}
          />

          <section data-reveal="true" className="scroll-mt-14 border-t border-line pb-10 pt-10">
            <Experience />
          </section>

          <section id="projects" data-reveal="true" className="scroll-mt-14 border-t border-line pb-10">
            <Projects />
          </section>

          <section data-reveal="true" className="scroll-mt-14 border-t border-line pb-10">
            <h2 className="pb-6 pt-10 text-xl font-semibold tracking-tight">Skills &amp; Technologies</h2>
            <Skills />
          </section>

          <section data-reveal="true" className="scroll-mt-14 border-t border-line pb-10">
            <h2 className="pb-6 pt-10 text-xl font-semibold tracking-tight">Achievements</h2>
            <div className="space-y-6">
              {ACHIEVEMENTS.map((a) => (
                <div key={a.title}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h3 className="font-medium tracking-tight">{a.title}</h3>
                    <span className="font-mono text-xs text-dim">{a.period}</span>
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-dim">{a.description}</p>
                </div>
              ))}
            </div>
          </section>

          <section data-reveal="true" className="scroll-mt-14 border-t border-line pb-12 pt-10">
            <h2 className="text-xl font-semibold tracking-tight">Let&apos;s build something together</h2>
            <p className="mt-2 text-dim">
              Open to software engineering, AI &amp; product collaborations, freelance work, and workshops. Based in Nepal — available worldwide.
            </p>
            <blockquote className="mt-6 border-l-2 border-hot pl-4">
              <p className="text-sm italic text-ink/80">“{QUOTE.text}”</p>
              <cite className="mt-1 block font-mono text-[11px] not-italic text-dim">— {QUOTE.attribution}</cite>
            </blockquote>
            <div className="mt-6 flex flex-wrap gap-2">
              <a href={`mailto:${EMAIL}`} data-sound="tick-off" className="chip border-hot bg-hot text-paper hover:border-hot hover:bg-hot/85 hover:text-paper">
                <LuMail className="size-4" />
                Send an email
              </a>
              <a href="#/contact" data-sound="tick" data-cursor="write a message" className="chip">
                <LuMessageSquare className="size-4" />
                Contact form
              </a>
              <a href={WEBSITE} target="_blank" rel="noopener noreferrer" data-sound="tick" className="chip">
                <LuBuilding2 className="size-4" />
                Consica Labs
              </a>
              <a href="#/notebook" data-sound="tick" data-cursor="open bookshelf" className="chip">
                <LuBookOpen className="size-4" aria-hidden="true" />
                Notebook
              </a>
            </div>
          </section>
        </div>

        {route === "contact" && (
          <div className="-my-5 md:-mx-6">
            <ContactPage dark={dark} calm={calm} />
          </div>
        )}
        {route === "notebook" && (
          <div className="-my-5 md:-mx-6">
            <NotebookPage dark={dark} calm={calm} />
          </div>
        )}
      </div>

      <footer>
        <div className="mx-auto max-w-3xl md:px-10">
          <div className="flex flex-col gap-3 px-4 py-6 text-sm text-dim sm:flex-row sm:items-center sm:justify-between md:px-6">
            <p className="shrink-0">
              © <time dateTime="2027">2027</time> {PROFILE.name}
            </p>
            <p className="font-mono text-[11px]">{PROFILE.location}</p>
          </div>
        </div>
      </footer>

      <Cursor />

      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="Scroll to top"
        className={`group fixed bottom-2 right-2 rounded-full bg-transparent p-1 transition-all duration-500 ease-in-out hover:bg-[#4B4B4B]/30 md:bottom-4 md:right-4 md:p-3 ${
          showTop ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-5 opacity-0"
        }`}
      >
        <LuArrowUp className="size-5 text-[#4B4B4B] transition-all duration-500 ease-in-out group-hover:text-black group-hover:dark:text-white" />
      </button>
    </div>
  );
}
