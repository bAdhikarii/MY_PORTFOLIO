import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Menu, Moon, Search, Sun, X } from "lucide-react";
import { BRAND, CONTACT, GITHUB, NAV, SEARCH } from "../content";
import { ThemePills, useTheme } from "../theme";

/** The mark on its own, so it can sit inside a button the way a face would. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg className="mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d="M16 1a15 15 0 1 0 0 30h15V16A15 15 0 0 0 16 1Zm0 6.5 2.1 6.4 6.4 2.1-6.4 2.1-2.1 6.4-2.1-6.4L7.500 16l6.400-2.100Z" />
    </svg>
  );
}

/**
 * GitHub's own count, as a number you can hover. It is a snapshot baked into a
 * static build — see GITHUB in content.ts for the day it was read — so the label
 * names the year it covers rather than pretending to be live.
 */
export function GhStat({ className }: { className?: string }) {
  const n = GITHUB.contributions.toLocaleString("en-US");
  return (
    <a
      className={`gh ${className ?? ""}`.trim()}
      href={CONTACT.github}
      target="_blank"
      rel="noopener noreferrer"
      title={`${n} contributions on GitHub in ${GITHUB.year} — ${GITHUB.commits} commits, ${GITHUB.pullRequests} pull requests. Counted from the public graph on ${GITHUB.asOf}.`}
      aria-label={`GitHub: ${n} contributions in ${GITHUB.year}`}
    >
      <Mark size={16} />
      <b>{n}</b>
      <span>contributions · {GITHUB.year}</span>
    </a>
  );
}

/** `words={false}` renders the mark alone, for places the name is already written. */
export function Brand({ words = true }: { words?: boolean }) {
  return (
    <a href="#top" className="brand" aria-label={words ? `${BRAND.full} — ${BRAND.role}, back to top` : `${BRAND.full}, back to top`}>
      <Mark size={28} />
      {words && <span className="brand-name">{BRAND.name}</span>}
      {words && <span className="brand-suffix">{BRAND.surname}</span>}
    </a>
  );
}

export function Header() {
  const { theme, setTheme } = useTheme();
  const bar = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("");
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? SEARCH.filter((s) => `${s.label} ${s.kind}`.toLowerCase().includes(q)) : SEARCH;
  }, [query]);

  // Mark the section currently on screen.
  useEffect(() => {
    const eye = new IntersectionObserver(
      (entries) => {
        const best = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (best) setActive(`#${best.target.id}`);
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0, 0.25, 0.5] },
    );
    NAV.forEach((n) => { const el = document.querySelector(n.href); if (el) eye.observe(el); });
    return () => eye.disconnect();
  }, []);

  // The header gets out of the way going down and returns going up.
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const moved = scrollY - last;
      last = scrollY;
      const el = bar.current;
      if (!el) return;
      if (scrollY < 80 || moved < -3) el.removeAttribute("data-away");
      else if (moved > 3 && !el.contains(document.activeElement)) el.setAttribute("data-away", "");
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!searching) return;
    input.current?.focus();
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".search")) setSearching(false);
    };
    addEventListener("pointerdown", away);
    return () => removeEventListener("pointerdown", away);
  }, [searching]);

  useEffect(() => {
    if (!menu) return;
    document.documentElement.style.overflow = "hidden";
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenu(false);
      menuButton.current?.focus();
    };
    const wide = matchMedia("(min-width: 901px)");
    const onWide = () => wide.matches && setMenu(false);
    addEventListener("keydown", close);
    wide.addEventListener("change", onWide);
    return () => {
      document.documentElement.style.overflow = "";
      removeEventListener("keydown", close);
      wide.removeEventListener("change", onWide);
    };
  }, [menu]);

  const closeSearch = () => {
    setSearching(false);
    setQuery("");
  };

  return (
    <header className="nav" ref={bar} data-menu={menu || undefined}>
      <nav className="wrap nav-row" aria-label="Main">
        <Brand />
        <div className="nav-links">
          {NAV.map((n) => <a key={n.href} href={n.href} aria-current={active === n.href ? "page" : undefined}>{n.label}</a>)}
        </div>
        <div className="nav-tools">
          <GhStat className="gh-top" />
          <div
            className="search"
            data-open={searching || undefined}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                closeSearch();
                toggle.current?.focus();
              }
            }}
            onBlur={(e) => {
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setSearching(false);
            }}
          >
            <form
              className="search-box"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (hits[0]) {
                  location.hash = hits[0].href;
                  closeSearch();
                }
              }}
            >
              <input ref={input} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search the site" tabIndex={searching ? 0 : -1} autoComplete="off" />
              <button ref={toggle} type="button" className="icon" aria-label={searching ? "Close search" : "Search"} aria-expanded={searching} onClick={() => (searching ? closeSearch() : setSearching(true))}>
                {searching ? <X size={21} strokeWidth={1.8} /> : <Search size={21} strokeWidth={1.8} />}
              </button>
            </form>
            {searching && (
              <div className="results">
                {hits.map((h) => (
                  <a key={h.href} href={h.href} onClick={closeSearch}>
                    <span>{h.label}</span>
                    <small>{h.kind}</small>
                  </a>
                ))}
                {!hits.length && <p>Nothing matches that yet.</p>}
              </div>
            )}
          </div>
          <button type="button" className="icon theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} onClick={(e) => setTheme(theme === "dark" ? "light" : "dark", e.currentTarget)}>
            <Sun className="sun" size={21} strokeWidth={1.8} />
            <Moon className="moon" size={21} strokeWidth={1.8} />
          </button>
          <button ref={menuButton} type="button" className="icon menu-button" aria-label={menu ? "Close navigation" : "Open navigation"} aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu(!menu)}>
            {menu ? <X size={22} strokeWidth={1.8} /> : <Menu size={22} strokeWidth={1.8} />}
          </button>
        </div>
      </nav>
      {menu && (
        <div className="menu" id="mobile-menu">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setMenu(false)}>
              {n.label}
              <ArrowRight size={22} strokeWidth={1.5} />
            </a>
          ))}
          <div className="menu-foot"><span>Appearance</span><ThemePills /></div>
        </div>
      )}
    </header>
  );
}
