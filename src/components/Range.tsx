import { useEffect, useRef } from "react";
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
 * raise() paints the word into a 2D canvas and reads back a height field. It is
 * built once and kept, because it is expensive (a font render plus two distance
 * transforms over the whole grid) and nothing writes to `data` afterwards — the
 * terrain only uploads it as a texture.
 */
let field: Land | null = null;
const getLand = () => (field ??= raise(HERO.native));

/**
 * The WebGL range: a lake, ridges that slide past each other as the camera lifts,
 * and the word spelled by the skyline once you are high enough to read it.
 *
 * The camera is driven by the band's whole passage up the viewport, from its first
 * pixel above the fold to the last pixel the document can scroll to — not by pinned
 * scroll travel, so the stage works at any height. That is what lets the range be a
 * band at the foot of the page instead of a screen of its own, and it is why the
 * flight is spent where the band is actually visible rather than underground.
 */
export function Range({ className, label }: { className: string; label: string }) {
  const stage = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = { stage: stage.current!, view: view.current!, sky: sky.current! };
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const cam = { u: 0, goal: 0, up: 0, t: 0, last: 0, frame: 0, seen: false, arrived: false, fresh: true, coarse: 0, slow: 0, cost: 0 };
    let land: Land | null = null;
    let art: ReturnType<typeof createTerrain> = null;
    let gone = false;
    let shot = { vw: 0, vh: 0, cell: 2, W: 0, H: 0, low: 1, high: 1, shore: 0, mid: 0, travel: 1, quiet: [0, 0, 0, 0] as [number, number, number, number] };

    // Everything is placed from what is on screen. The range is a canvas, not a
    // CSS box: .land is absolutely positioned and sized below in inline px, which
    // beats any stylesheet width — so any inset has to be read here and paid for,
    // rather than set from the stylesheet.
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
      // The flight's window is the band's whole stay on screen: from its first pixel
      // above the fold to the last pixel the document can scroll to. The band's own
      // height was nearly the same number, which is why the flight used to finish
      // before the page did - the camera sat overhead, frozen, for the last 50px of
      // scroll. `foot` is that stretch: however far the band's lower edge sits from
      // the bottom of the document, which is its own bottom margin and nothing else,
      // the band being the last thing in the page.
      const band = el.view.getBoundingClientRect();
      const foot = Math.max(0, document.documentElement.scrollHeight - (scrollY + band.bottom));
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
        travel: band.height + foot,
        // shore is where the view axis sits at eye level, i.e. how much sky the
        // opening frame gets before the camera starts climbing.
        shore: H * 0.22,
        // uCentre is the row, counted from the bottom, that the ground projects
        // around: put the word at that row and it reads centred. The hero's stage
        // sat under a fixed 68px header, so its centre was (vh - 68) / 2. Nothing
        // lies over the band, so its word belongs dead centre.
        mid: H - vh / 2 / cell,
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

    // 0 as the band's top edge crosses into the viewport, 1 at the last scrollable
    // pixel. Measured rather than assumed from the band's height: a band shorter
    // than the screen still has all the page's remaining scroll in front of it.
    // Nothing can freeze it, because there is no minimum stage height to clear.
    const reach = () => {
      if (still.matches) return 0;
      return clamp((innerHeight - el.view.getBoundingClientRect().top) / shot.travel);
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
      // takes ~0.28s to catch up and lands 0.83s after a flick to the page bottom,
      // which turns a jump into a swoop and keeps every frame between the two on
      // screen, where the parallax actually is. Scrolling by hand at a brisk 700px/s
      // the camera trails by ~0.4 of the flight, so the ridges keep sliding for a
      // moment after you let go.
      cam.u = calmNow || !moving ? cam.goal : cam.u + (cam.goal - cam.u) * (1 - Math.exp(-dt * 3.6));
      // Three weighted legs, not one ramp, because the picture is not equally worth
      // looking at everywhere along it. Below ~27 degrees the sun has left the top of
      // the frame (the band is wide, so its vertical reach is short); above ~50 the
      // camera is looking down and it reads as a map. So the flight spends a fifth of
      // its scroll climbing out of the water, three quarters of it in the 27-50 degree
      // window where the ridges slide under the sun - 360px of a 464px flight, against
      // 67px when this was a single curve - and the last tenth rising to the overhead
      // reveal. The sun itself stays in frame for 339px of scroll rather than 168px,
      // and arrives when the band is 30% above the fold instead of 59%. All of it
      // measured at a 900px-tall screen with a 46lvh band.
      const e = 0.3 * step(0, 0.12, cam.u) + 0.28 * step(0.12, 0.85, cam.u) + 0.42 * step(0.85, 1, cam.u);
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
        // the sun rides just under the top of the sky band; nothing is drawn over
        // the stage any more, so this no longer has a headline to dodge
        sun: [Math.min(0.2, (shot.vw / shot.vh) * 0.13), Math.min(0.125, Math.max(0.05, 1 - horizon - sunR * 2.4)) - (1 - rise) * 0.2],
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
      // measured first: reach() reads shot.travel, which only exists once measure()
      // has had a layout to work with
      measure();
      cam.u = cam.goal = reach();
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
    addEventListener("scroll", onScroll, { passive: true });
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
  }, []);

  return (
    <section className={className} ref={stage}>
      <div className="range-view" ref={view}>
        <canvas className="land" ref={sky} role="img" aria-label={label} />
      </div>
    </section>
  );
}
