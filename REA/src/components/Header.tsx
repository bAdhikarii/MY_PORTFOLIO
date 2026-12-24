import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Menu, Moon, Search, Sun, X } from "lucide-react";
import { BRAND, NAV, SEARCH } from "../content";
import { ThemePills, useTheme } from "../theme";

export function Brand() {
  return (
    <a href="#top" className="brand" aria-label="Bikram · Consica Labs Portfolio">
      <div className="brand-logo-group">
        <svg
          viewBox="0 0 1779.5 1820"
          width="24"
          height="24"
          aria-hidden="true"
          className="brand-symbol"
        >
          <path
            fill="currentColor"
            d="M996 4.07A910 910 0 1 0 910 1820H1779.5V1432H910A522 522 0 1 1 996 395.13ZM1001.87 661.44A265 265 0 1 0 1104.38 1090.12A614 614 0 0 1 1001.87 661.44ZM1077 4.07H1443V742.5A167.5 167.5 0 0 0 1610.5 910H1779.5V1276H1610.5A533.5 533.5 0 0 1 1077 742.5Z"
          />
        </svg>
        <span className="brand-consica-text">
          <svg
            className="wm-svg"
            viewBox="0 -38 666 138"
            height="18"
            width="88"
            aria-label="consica"
            role="img"
          >
            <g fillRule="evenodd">
              <path d="M97.7,35A50,50 0 1 0 97.7,65L73.64,65A28,28 0 1 1 73.64,35Z" />
              <path d="M109.7,50a50,50 0 1 0 100,0a50,50 0 1 0 -100,0ZM131.7,50a28,28 0 1 1 56,0a28,28 0 1 1 -56,0Z" />
              <path d="M221.7,100V46A46,46 0 0 1 313.7,46V100H291.7V46A24,24 0 0 0 243.7,46V100Z" />
              <path d="M409.7,0H356.2A30.5,30.5 0 0 0 356.2,61H379.2V39H356.2A8.5,8.5 0 0 1 356.2,22H409.7Z" />
              <path d="M325.7,100H379.2A30.5,30.5 0 0 0 379.2,39H356.2V61H379.2A8.5,8.5 0 0 1 379.2,78H325.7Z" />
              <path d="M421.7,0H443.7V100H421.7ZM420.7,-26a12,12 0 1 0 24,0a12,12 0 1 0 -24,0Z" />
              <path d="M553.39,35A50,50 0 1 0 553.39,65L529.34,65A28,28 0 1 1 529.34,35Z" />
              <path d="M565.39,50a50,50 0 1 0 100,0a50,50 0 1 0 -100,0ZM587.39,50a28,28 0 1 1 56,0a28,28 0 1 1 -56,0Z" />
              <path d="M643.39,0H665.39V100H643.39Z" />
            </g>
          </svg>
          <span className="brand-labs-tag">labs</span>
        </span>
      </div>
      <span className="brand-divider">/</span>
      <span className="brand-author-badge">
        <span className="brand-author-name">{BRAND.name}</span>
        <span className="brand-status-dot" title="Available for research & select advisory" />
      </span>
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
  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? SEARCH.filter((s) => `${s.label} ${s.kind}`.toLowerCase().includes(q)) : SEARCH;
  }, [query]);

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
          {NAV.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </div>
        <div className="nav-tools">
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
              <input
                ref={input}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search systems, papers, notes…"
                aria-label="Search the portfolio"
                tabIndex={searching ? 0 : -1}
                autoComplete="off"
              />
              <button
                ref={toggle}
                type="button"
                className="icon"
                aria-label={searching ? "Close search" : "Search"}
                aria-expanded={searching}
                onClick={() => (searching ? closeSearch() : setSearching(true))}
              >
                {searching ? <X size={20} strokeWidth={1.8} /> : <Search size={20} strokeWidth={1.8} />}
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
          <button
            type="button"
            className="icon theme-toggle"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            onClick={(e) => setTheme(theme === "dark" ? "light" : "dark", e.currentTarget)}
          >
            <Sun className="sun" size={20} strokeWidth={1.8} />
            <Moon className="moon" size={20} strokeWidth={1.8} />
          </button>
          <button
            ref={menuButton}
            type="button"
            className="icon menu-button"
            aria-label={menu ? "Close navigation" : "Open navigation"}
            aria-expanded={menu}
            aria-controls="mobile-menu"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X size={22} strokeWidth={1.8} /> : <Menu size={22} strokeWidth={1.8} />}
          </button>
        </div>
      </nav>
      {menu && (
        <div className="menu" id="mobile-menu">
          <div className="menu-header-bar">
            <span className="menu-brand-title">Bikram · Consica Labs</span>
          </div>
          {NAV.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setMenu(false)}>
              {n.label}
              <ArrowRight size={22} strokeWidth={1.5} />
            </a>
          ))}
          <div className="menu-foot">
            <span>Appearance</span>
            <ThemePills />
          </div>
        </div>
      )}
    </header>
  );
}
