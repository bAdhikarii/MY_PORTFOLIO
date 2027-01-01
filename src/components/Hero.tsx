import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import { calm, currentTheme, INKS, print } from "../art/ink";
import { createTerrain, raise, type Land } from "../art/terrain";
import { HERO } from "../content";
import { useTheme } from "../theme";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Bunting down each edge: printed triangles and a small emblem, stirring in the wind. */
function Pennant({ side }: { side: "left" | "right" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  useEffect(() => {
    const canvas = ref.current!;
    const { red, blue } = INKS[theme];
    const palette = [...red.slice(1, 5), ...blue.slice(1, 5)];
    const paint = (t: number) =>
      print(canvas, [132, 480], palette, (c) => {
        const flags: [number, number, number, readonly string[], number][] = [
          [0, 116, 58, red, 0.5], [114, 224, 96, blue, 0], [226, 336, 96, red, 1], [334, 448, 58, red, 0.5],
        ];
        flags.forEach(([a, b, reach, ramp, tip], i) => {
          const r = reach + 3 * Math.sin(t * 1.3 + i);
          const g = c.createLinearGradient(0, tip === 1 ? a : b, r * 0.8, tip === 1 ? b : a);
          g.addColorStop(0, ramp[1]);
          g.addColorStop(0.5, ramp[3]);
          g.addColorStop(1, `${ramp[4]}48`);
          c.fillStyle = g;
          c.beginPath();
          c.moveTo(0, a);
          c.quadraticCurveTo(r * 0.5, mix(a, b, tip * 0.7) + 5 * Math.sin(t * 1.7 + i), r, mix(a, b, tip));
          c.quadraticCurveTo(r * 0.5, mix(a, b, 0.3 + tip * 0.7) + 5 * Math.sin(t * 1.7 + i + 1), 0, b);
          c.fill();
        });
        const x = 84, y = 225;
        const g = c.createLinearGradient(x - 40, y - 40, x + 40, y + 40);
        g.addColorStop(0, red[1]);
        g.addColorStop(1, red[3]);
        c.fillStyle = g;
        c.beginPath();
        if (side === "left") {
          // A rosette with a cut-out heart.
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.06 * Math.sin(t);
            c.moveTo(x, y);
            c.ellipse(x + 25 * Math.cos(a), y + 25 * Math.sin(a), 19, 9, a, 0, 7);
          }
          c.fill();
          c.globalCompositeOperation = "destination-out";
          c.beginPath();
          c.arc(x, y, 9, 0, 7);
          c.fill();
          c.globalCompositeOperation = "source-over";
        } else {
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2 + 0.05 * Math.sin(t);
            const r = i % 2 ? 17 : 44;
            c.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
          }
          c.closePath();
          c.fill();
        }
      });
    paint(1);
    const box = new ResizeObserver(() => paint(1));
    box.observe(canvas);
    const timer = calm() ? 0 : window.setInterval(() => {
      if (!document.hidden && scrollY < innerHeight * 2) paint(performance.now() / 1000);
    }, 110);
    return () => { box.disconnect(); clearInterval(timer); };
  }, [theme, side]);
  return <canvas ref={ref} className={`pennant ${side}`} aria-hidden="true" />;
}

export function Hero() {
  const hero = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const one = useRef<HTMLSpanElement>(null);
  const two = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = { hero: hero.current!, view: view.current!, sky: canvas.current!, copy: copy.current! };
    const says = [one.current!, two.current!];
    const cue = el.view.querySelector<HTMLElement>(".scroll-cue");
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const cam = { u: 0, goal: 0, up: 0, t: 0, last: 0, frame: 0, seen: true, fresh: true, coarse: 0, slow: 0, cost: 0 };
    let land: Land | null = null;
    let art: ReturnType<typeof createTerrain> = null;
    let gone = false;
    let shot = { vw: 0, vh: 0, cell: 2, W: 0, H: 0, low: 1, high: 1, shore: 0, mid: 0, top: 0, quiet: [0, 0, 0, 0] as [number, number, number, number] };

    // Everything is placed from what is on screen: the range starts under the buttons,
    // and the word seen from above sits between its two lines.
    const measure = () => {
      if (!land) return;
      // The range is a canvas, not a CSS box: .land is absolutely positioned and
      // sized below in inline px, which beats any stylesheet width. So the page
      // gutter has to be read here and paid for, or the mountains keep running
      // to the bezel however the sections around them are margined.
      const pad = getComputedStyle(el.view);
      const padX = parseFloat(pad.paddingInlineStart) || 0;
      const vw = el.view.clientWidth - padX - (parseFloat(pad.paddingInlineEnd) || 0);
      const vh = el.view.clientHeight;
      if (!vw || !vh) return;
      const fine = Math.max(2, Math.round(Math.sqrt((vw * vh) / 3.6e5)));
      const cell = Math.min(fine + cam.coarse, Math.max(fine, vw < 700 ? 3 : 4)); // any larger and the lettering breaks up
      const W = Math.ceil(vw / cell), H = Math.ceil(vh / cell);
      const line = says[0].offsetHeight;
      const gap = clamp(vh * 0.032, 8, 38);
      const bar = 68;
      const free = vh - bar - gap - 2 * (line + gap);
      const size = Math.min((vw * (vw < 700 ? 0.94 : 0.8)) / land.w, free / land.d);
      const tall = size * land.d;
      const head = bar + (vh - bar - tall - 2 * (line + gap)) / 2;
      says[0].style.top = `${head}px`;
      says[1].style.top = `${head + line + 2 * gap + tall}px`;
      shot = {
        vw, vh, cell, W, H,
        low: Math.max(W * 1.14, H * 1.2) / land.w,
        high: size / cell,
        shore: H * (vh < 480 ? 0.12 : 0.2),
        mid: H - (head + line + gap + tall / 2) / cell,
        top: (el.copy.offsetTop + el.copy.offsetHeight) / vh,
        quiet: [H - (head + line / 2) / cell, H - (head + line * 1.5 + 2 * gap + tall) / cell, line / cell, says[0].offsetWidth / 1.7 / cell],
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

    const reach = () => {
      const long = el.hero.offsetHeight - el.view.offsetHeight;
      return long > 40 && !still.matches ? clamp((scrollY - el.hero.offsetTop) / long) : 0;
    };
    const words = () => {
      const u = cam.goal;
      const out = step(0.02, 0.2, u);
      const into = step(0.82, 0.96, u);
      el.copy.style.opacity = String(1 - out);
      el.copy.style.transform = `translateY(${-out * 60}px)`;
      el.copy.style.visibility = out > 0.98 ? "hidden" : "";
      if (cue) { cue.style.opacity = String(1 - out); cue.style.visibility = out > 0.7 ? "hidden" : ""; }
      says.forEach((s, i) => {
        s.style.opacity = String(into);
        s.style.transform = `translate(-50%, ${(1 - into) * (i ? 22 : -22)}px)`;
      });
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
    const onScroll = () => { cam.goal = reach(); words(); wake(); };
    const onCalm = () => { cam.fresh = true; onScroll(); measure(); };

    const fontsReady = document.fonts?.load
      ? Promise.all([
          document.fonts.load(`500 200px Poppins`, HERO.native),
          document.fonts.load(`300 60px Poppins`, HERO.before),
        ]).catch(() => {})
      : Promise.resolve();
    fontsReady.then(() => {
      if (gone) return;
      land = raise(HERO.native);
      art = createTerrain(el.sky, land);
      art?.theme(currentTheme());
      cam.u = cam.goal = reach();
      words();
      measure();
    });

    const box = new ResizeObserver(() => { measure(); onScroll(); });
    box.observe(el.view);
    const eye = new IntersectionObserver(([x]) => {
      cam.seen = x.isIntersecting;
      if (cam.seen) { cam.last = 0; wake(); }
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
    <section className="hero" ref={hero} id="top">
      <div className="hero-view" ref={view}>
        <canvas className="land" ref={canvas} role="img" aria-label={`A mountain range on a lake. Seen from above, its ridges spell ${HERO.native}.`} />
        <Pennant side="left" />
        <Pennant side="right" />
        <div className="hero-copy" ref={copy}>
          <span className="hero-eyebrow rise"><i aria-hidden="true" />{HERO.eyebrow}</span>
          <h1 aria-label={`${HERO.before} ${HERO.english} ${HERO.after}`}>
            <span className="rise">{HERO.before}</span>{" "}
            <span className="swap rise" aria-hidden="true">
              <span className="ink">{HERO.english}</span>
              <span className="ink native" lang="ne">{HERO.native}</span>
            </span>{" "}
            <span className="rise tail">{HERO.after}</span>
          </h1>
          <p className="rise">{HERO.line}</p>
          <div className="actions rise">
            <a className="action primary" href={HERO.primary.href}>{HERO.primary.label}</a>
            {HERO.secondary.external
              ? <a className="action" href={HERO.secondary.href} target="_blank" rel="noopener noreferrer">{HERO.secondary.label} <ArrowUpRight size={15} strokeWidth={1.8} /></a>
              : <a className="action" href={HERO.secondary.href}>{HERO.secondary.label}</a>}
            <a className="action" href={HERO.tertiary.href}>{HERO.tertiary.label}</a>
          </div>
        </div>
        <span className="say" ref={one} aria-hidden="true">{HERO.before}</span>
        <span className="say" ref={two} aria-hidden="true">{HERO.after}</span>
        <span className="scroll-cue" aria-hidden="true">Scroll to explore<i /></span>
      </div>
    </section>
  );
}
