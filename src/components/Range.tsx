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
 * `drive` decides what the camera does.
 * - `still` holds the horizon shot: the water stirs, nothing flies over.
 * - `pass` flies the camera as the stage travels up the screen. It works at any
 *   height, because the progress comes from the stage's own place in the viewport
 *   rather than from pinned scroll travel. That is what lets the range be a band.
 *
 * Two instances mean two WebGL contexts. They never animate at the same time:
 * each one stops when its own view leaves the screen.
 */
export function Range({
  className,
  drive = "still",
  id,
  label,
  children,
}: {
  className: string;
  drive?: "still" | "pass";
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
      // The word is bounded two ways below, and the tighter one wins: 80% of the
      // stage's width, or `free` pixels of its height. raise() fits the lettering
      // into a box 10 x 5.2 world units, so those two bounds together set how much
      // of the picture the name fills. A full screen could spend about two thirds of
      // its height on that budget and still have the field around the word fill the
      // frame; a wide, short band is nowhere near that ratio, so `free` takes a
      // straight proportion of its own height and keeps the name inside the picture
      // instead of cropping it. 0.72 is chosen against the band's edge fade, which
      // only starts closing in at 12% and 88%: the word spans 14% to 86%.
      const free = vh * 0.72;
      const size = Math.min((vw * (vw < 700 ? 0.94 : 0.8)) / land.w, free / land.d);
      shot = {
        vw, vh, cell, W, H,
        low: Math.max(W * 1.14, H * 1.2) / land.w,
        high: size / cell,
        // shore is where the view axis sits at eye level. The 480px test is for
        // short *viewports*, which a band always is, so a band ignores it and holds
        // the range clear of its own bottom edge instead of crowding it.
        shore: H * (drive === "pass" ? 0.22 : vh < 480 ? 0.12 : 0.2),
        // uCentre is the row, counted from the bottom, that the ground projects
        // around: put the word at that row and it reads centred. The hero's stage
        // sat under a fixed 68px header, so its centre was (vh - 68) / 2. Nothing
        // lies over the band, so its word belongs dead centre.
        mid: H - vh / 2 / cell,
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

    // No pinned travel to divide by, so the camera reads the band's place on
    // screen instead: 0 as its top edge crosses into the viewport, 1 once it is
    // fully in. Nothing can freeze it, because there is no minimum height to clear.
    const reach = () => {
      if (drive !== "pass" || still.matches) return 0;
      const box = el.view.getBoundingClientRect();
      return clamp((innerHeight - box.top) / box.height);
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
      // A loose chase on purpose. The band is the last thing in the document, so a
      // flick to the bottom used to arrive with the flight already over: the camera
      // now takes ~0.22s to catch up, which turns a jump into a swoop and keeps
      // every frame between the two on screen, where the parallax actually is.
      cam.u = calmNow || !moving ? cam.goal : cam.u + (cam.goal - cam.u) * (1 - Math.exp(-dt * 4.5));
      // The flight is weighted towards the low end, because that is the part that
      // reads as mountains: the ridges sliding past each other under a tilted sky.
      // Near the top the camera is looking straight down and the picture becomes a
      // map, however good the name looks in it. So the progress curve is raised to a
      // power - 59% of the scroll now sits below 30 degrees of elevation, against 36%
      // when the tilt was a plain smoothstep - and the window runs to 1 rather than
      // 0.88, so the overhead reveal arrives with the bottom of the page instead of
      // ~50px before it, leaving the whole band in use.
      const e = Math.pow(step(0.1, 1, cam.u), 2);
      const rise = 1 - Math.pow(1 - cam.up, 3);
      const sunR = clamp((shot.vw / shot.vh) * 0.05, 0.036, 0.078);
      const horizon = 0.2 + (shot.low * 0.54) / shot.H;
      art.draw({
        // one curve now drives tilt, zoom and pan together, so the frame cannot
        // drift out of step with the elevation the shader is rendering
        tilt: e,
        time: calmNow ? 1.3 : cam.t,
        rise: mix(0.72, 1, rise) * mix(0.7, 1, e),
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
    if (drive === "pass") addEventListener("scroll", onScroll, { passive: true });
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
  }, [drive]);

  return (
    <section className={className} ref={stage} id={id}>
      <div className="range-view" ref={view}>
        <canvas className="land" ref={sky} role="img" aria-label={label} />
        {children}
      </div>
    </section>
  );
}
