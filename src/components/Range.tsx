import { useEffect, useRef, type ReactNode } from "react";
import { currentTheme } from "../art/ink";
import { createTerrain, raise, type Land } from "../art/terrain";
import { HERO } from "../content";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * raise() paints the word into a 2D canvas and reads back a height field. Both
 * ranges need the same one, and nothing writes to `data` afterwards — the terrain
 * only uploads it as a texture — so it is raised once and shared.
 */
let field: Land | null = null;
const getLand = () => (field ??= raise(HERO.native));

/**
 * The WebGL range: a lake, ridges that slide past each other as the camera lifts,
 * and the word spelled by the skyline once you are high enough to read it.
 *
 * `pinned` decides whether the camera flies. A pinned stage is taller than the
 * screen, so its view sticks while the band scrolls past and the scroll position
 * drives the descent; an unpinned one is a single screen and the camera stays at
 * the horizon, where the water still stirs but nothing flies over.
 *
 * Two instances mean two WebGL contexts. They never animate at the same time:
 * each one stops when its own view leaves the screen.
 */
export function Range({
  className,
  pinned = false,
  id,
  label,
  children,
}: {
  className: string;
  pinned?: boolean;
  id?: string;
  label: string;
  children?: ReactNode;
}) {
  const stage = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = { stage: stage.current!, view: view.current!, sky: sky.current! };
    // Any copy is markup the caller owns. It is only read here, to keep the sun
    // clear of it; a band with nothing over it has no such constraint.
    const copy = el.view.querySelector<HTMLElement>(".hero-copy");
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const cam = { u: 0, goal: 0, up: 0, t: 0, last: 0, frame: 0, seen: false, arrived: false, fresh: true, coarse: 0, slow: 0, cost: 0 };
    let land: Land | null = null;
    let art: ReturnType<typeof createTerrain> = null;
    let gone = false;
    let shot = { vw: 0, vh: 0, cell: 2, W: 0, H: 0, low: 1, high: 1, shore: 0, mid: 0, top: 0, quiet: [0, 0, 0, 0] as [number, number, number, number] };

    // Everything is placed from what is on screen. The range is a canvas, not a
    // CSS box: .land is absolutely positioned and sized below in inline px, which
    // beats any stylesheet width. So the page gutter has to be read here and paid
    // for, or the mountains keep running to the bezel however the sections around
    // them are margined.
    const measure = () => {
      if (!land) return;
      const pad = getComputedStyle(el.view);
      const padX = parseFloat(pad.paddingInlineStart) || 0;
      const vw = el.view.clientWidth - padX - (parseFloat(pad.paddingInlineEnd) || 0);
      const vh = el.view.clientHeight;
      if (!vw || !vh) return;
      const fine = Math.max(2, Math.round(Math.sqrt((vw * vh) / 3.6e5)));
      const cell = Math.min(fine + cam.coarse, Math.max(fine, vw < 700 ? 3 : 4)); // any larger and the lettering breaks up
      const W = Math.ceil(vw / cell), H = Math.ceil(vh / cell);
      const gap = clamp(vh * 0.032, 8, 38);
      const bar = 68;
      // The range's scale and its landing height were both tuned against this
      // figure, back when two parallax lines sat over the water. Nothing is there
      // now, but the numbers are inherited rather than re-derived: the closing
      // band frames the skyline exactly as the hero used to.
      const line = clamp(Math.min(vw * 0.029, vh * 0.054), 20, 54) * 1.1;
      const free = vh - bar - gap - 2 * (line + gap);
      const size = Math.min((vw * (vw < 700 ? 0.94 : 0.8)) / land.w, free / land.d);
      shot = {
        vw, vh, cell, W, H,
        low: Math.max(W * 1.14, H * 1.2) / land.w,
        high: size / cell,
        shore: H * (vh < 480 ? 0.12 : 0.2),
        mid: H - (vh + bar) / 2 / cell,
        top: copy ? (copy.offsetTop + copy.offsetHeight) / vh : 0,
        // The shader only silences water inside this band, so a zero band
        // suppresses nothing. Nothing has to stay calm: no text sits on the lake.
        quiet: [0, 0, 0, 0],
      };
      el.sky.style.left = `${padX}px`;
      if (el.sky.width !== W || el.sky.height !== H) {
        el.sky.width = W;
        el.sky.height = H;
        el.sky.style.width = `${W * cell}px`;
        el.sky.style.height = `${H * cell}px`;
      }
      cam.fresh = true;
      wake();
    };

    // Unpinned, there is no flight: the camera holds the horizon shot forever.
    const reach = () => {
      if (!pinned) return 0;
      const long = el.stage.offsetHeight - el.view.offsetHeight;
      return long > 40 && !still.matches ? clamp((scrollY - el.stage.offsetTop) / long) : 0;
    };

    const tick = (now: number) => {
      cam.frame = 0;
      if (!art || !shot.W || !cam.seen || document.hidden) return;
      const calmNow = still.matches;
      const moving = Math.abs(cam.goal - cam.u) > 0.0004 || cam.up < 1;
      // Never queue a frame behind one the GPU has not finished: that is what makes a page stall.
      const ms = art.settled();
      if (ms < 0) { wake(); return; }
      if (ms) {
        cam.cost = ms;
        // A slow machine gets larger dots rather than a slow picture.
        cam.slow = ms > 45 ? cam.slow + 1 : 0;
        if (cam.slow > 5 && cam.coarse < 3) { cam.coarse++; cam.slow = 0; measure(); }
      }
      // At rest the water needs far fewer frames than the camera does, and fewer still if they are dear.
      if (!cam.fresh && now - cam.last < (moving ? cam.cost * 0.5 : Math.max(82, cam.cost * 4))) { wake(); return; }
      const dt = cam.last ? Math.min(0.1, (now - cam.last) / 1000) : 0.016;
      cam.last = now;
      cam.fresh = false;
      cam.t += dt;
      cam.up = calmNow ? 1 : Math.min(1, cam.up + dt / 1.7);
      cam.u = calmNow || !moving ? cam.goal : cam.u + (cam.goal - cam.u) * (1 - Math.exp(-dt * 10));
      const k = step(0.04, 0.88, cam.u);
      const e = k * k * (3 - 2 * k);
      const rise = 1 - Math.pow(1 - cam.up, 3);
      const sunR = clamp((shot.vw / shot.vh) * 0.05, 0.036, 0.078);
      const horizon = 0.2 + (shot.low * 0.54) / shot.H;
      art.draw({
        tilt: k,
        time: calmNow ? 1.3 : cam.t,
        rise: mix(0.72, 1, rise) * mix(0.7, 1, k),
        scale: shot.low * Math.pow(shot.high / shot.low, e),
        centre: mix(shot.shore, shot.mid, e) - (1 - rise) * shot.H * 0.08,
        sun: [Math.min(0.2, (shot.vw / shot.vh) * 0.13), Math.min(0.125, Math.max(0.05, 1 - shot.top - horizon - sunR * 2.4)) - (1 - rise) * 0.2],
        sunR,
        quiet: shot.quiet,
      });
      el.sky.dataset.ready = "";
      if (!calmNow) wake();
    };
    const wake = () => { if (!cam.frame) cam.frame = requestAnimationFrame(tick); };
    const onScroll = () => { cam.goal = reach(); wake(); };
    const onCalm = () => { cam.fresh = true; onScroll(); measure(); };

    // The word is painted into the height field with the display font, so the
    // terrain cannot be raised until Poppins is in hand.
    const fontsReady = document.fonts?.load
      ? Promise.all([
          document.fonts.load(`500 200px Poppins`, HERO.native),
          document.fonts.load(`300 60px Poppins`, HERO.before),
        ]).catch(() => {})
      : Promise.resolve();
    fontsReady.then(() => {
      if (gone) return;
      land = getLand();
      art = createTerrain(el.sky, land);
      art?.theme(currentTheme());
      cam.u = cam.goal = reach();
      measure();
    });

    const box = new ResizeObserver(() => { measure(); onScroll(); });
    box.observe(el.view);
    const eye = new IntersectionObserver(([x]) => {
      cam.seen = x.isIntersecting;
      if (cam.seen) {
        cam.last = 0;
        // Lift off the water as the band arrives, not off page load: a stage at
        // the foot of the page would otherwise spend its entrance off screen.
        if (!cam.arrived) { cam.arrived = true; cam.up = 0; cam.fresh = true; }
        wake();
      }
    });
    eye.observe(el.view);
    const paint = new MutationObserver(() => { art?.theme(currentTheme()); cam.fresh = true; wake(); });
    paint.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    if (pinned) addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", wake);
    still.addEventListener("change", onCalm);
    return () => {
      gone = true;
      cancelAnimationFrame(cam.frame);
      box.disconnect(); eye.disconnect(); paint.disconnect();
      removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", wake);
      still.removeEventListener("change", onCalm);
      art?.dispose();
    };
  }, [pinned]);

  return (
    <section className={className} ref={stage} id={id}>
      <div className="range-view" ref={view}>
        <canvas className="land" ref={sky} role="img" aria-label={label} />
        {children}
      </div>
    </section>
  );
}
