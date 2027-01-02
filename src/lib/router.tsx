import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
} from "react";

/**
 * Tiny hash router.
 *  - Routes live under `#/…` (e.g. `#/projects`, `#/notebook/pry-browser-redaction`).
 *  - Plain hashes (`#about`, `#top`) are in-page anchors on the home route.
 */

export type Route = { path: string; anchor: string | null };

function parseHash(hash: string): Route {
  if (hash.startsWith("#/")) {
    const path = hash.slice(1).split("?")[0].replace(/\/+$/, "") || "/";
    return { path, anchor: null };
  }
  const anchor = hash.startsWith("#") ? hash.slice(1) : "";
  return { path: "/", anchor: anchor || null };
}

const RouteContext = createContext<Route>({ path: "/", anchor: null });

export function hrefFor(to: string) {
  if (to.startsWith("#")) return to;
  if (to.startsWith("/#")) return to.slice(1);
  if (to === "/") return "#/";
  return `#${to}`;
}

export function navigate(to: string) {
  const target = hrefFor(to);
  if (window.location.hash === target) {
    // re-dispatch so listeners can re-scroll
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  window.location.hash = target;
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHash = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Scroll management: routes scroll to top; anchors scroll to their element once rendered.
  useLayoutEffect(() => {
    if (route.anchor) {
      const id = route.anchor;
      const raf = requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ block: "start" });
        else if (id === "top") window.scrollTo({ top: 0 });
      });
      return () => cancelAnimationFrame(raf);
    }
    if (route.path !== "/") window.scrollTo({ top: 0, behavior: "auto" });
    else if (!window.location.hash || window.location.hash === "#/") window.scrollTo({ top: 0, behavior: "auto" });
  }, [route]);

  return <RouteContext.Provider value={route}>{children}</RouteContext.Provider>;
}

export function useRoute() {
  return useContext(RouteContext);
}

export function usePathname() {
  return useContext(RouteContext).path;
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { to: string };

export function Link({ to, onClick, children, ...rest }: LinkProps) {
  const href = hrefFor(to);
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (window.location.hash === href) {
      // Same hash: browsers won't fire hashchange, so force a scroll.
      event.preventDefault();
      navigate(to);
    }
  };
  return (
    <a href={href} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
