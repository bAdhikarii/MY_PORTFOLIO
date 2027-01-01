import { useEffect, useRef, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { calm, currentTheme, press, print } from "../art/ink";
import { drawKites } from "../art/kites";
import { drawScene, SCENE_SIZE, scenePalette, type SceneName } from "../art/scenes";
import { ABOUT, BRAND, CLOSING, CONTACT, JOURNEY, NAV, PROJECTS, SKILLS, SOCIALS } from "../content";
import { ThemePills, useTheme } from "../theme";
import { Brand } from "./Header";

/** Sections rise gently into view, once. */
function useReveal() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm()) { el?.setAttribute("data-in", ""); return; }
    const eye = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { el.setAttribute("data-in", ""); eye.disconnect(); }
    }, { threshold: 0.08 });
    eye.observe(el);
    return () => eye.disconnect();
  }, []);
  return ref;
}

function SectionBar({ eyebrow, title, id, aside }: { eyebrow: string; title: string; id: string; aside?: ReactNode }) {
  return (
    <div className="section-bar">
      <div className="bar-title"><span className="eyebrow">{eyebrow}</span><h2 id={id}>{title}</h2></div>
      {aside}
    </div>
  );
}

/** A larger, still plate: whichever desk scene the section needs. */
function Plate({ scene = "studio" as SceneName }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  useEffect(() => {
    const canvas = ref.current!;
    const paint = () => print(canvas, SCENE_SIZE, scenePalette(theme), (c) => drawScene(c, scene, theme, 1));
    paint();
    const box = new ResizeObserver(paint);
    box.observe(canvas);
    return () => box.disconnect();
  }, [theme, scene]);
  return <canvas ref={ref} aria-hidden="true" />;
}

export function About() {
  const ref = useReveal();
  return (
    <section className="wrap about" id="about" ref={ref} aria-labelledby="about-h">
      <SectionBar eyebrow={ABOUT.eyebrow} title="About me" id="about-h" aside={<span className="aside-note">{BRAND.role}</span>} />
      <div className="about-grid">
        <div className="about-plate" data-ink="blue"><Plate scene="radio" /><span className="plate-caption">सखिया · the offline Nepali voice, built for rooms without internet</span></div>
        <div className="about-copy">
          <h3>{ABOUT.title}</h3>
          {ABOUT.body.map((p) => <p key={p}>{p}</p>)}
          <div className="chip-row">{ABOUT.chips.map((c) => <span className="chip" key={c}>{c}</span>)}</div>
          <p className="status"><i aria-hidden="true" />{ABOUT.status}</p>
        </div>
      </div>
      <dl className="stats">
        {ABOUT.stats.map((s) => (
          <div key={s.label}><dt>{s.value}</dt><dd>{s.label}</dd></div>
        ))}
      </dl>
      <div className="hair" aria-hidden="true"><span>✳</span></div>
    </section>
  );
}

export function Stack() {
  const ref = useReveal();
  return (
    <section className="wrap stack" id="stack" ref={ref} aria-labelledby="stack-h">
      <SectionBar eyebrow="03 / Stack" title="What I build with" id="stack-h" aside={<span className="aside-note">Self-taught, and in production</span>} />
      <div className="skill-groups">
        {SKILLS.map((g, i) => (
          <div className="skill-group" key={g.title} data-ink={g.ink}>
            <h3><span className="skill-dot" aria-hidden="true" />{String(i + 1).padStart(2, "0")} · {g.title}</h3>
            <div className="skill-chips">{g.items.map((s) => <span className="chip" key={s}>{s}</span>)}</div>
          </div>
        ))}
      </div>
      <div className="hair" aria-hidden="true"><span>✳</span></div>
    </section>
  );
}

export function Journey() {
  const ref = useReveal();
  return (
    <section className="wrap journey" id="journey" ref={ref} aria-labelledby="journey-h">
      <SectionBar eyebrow={JOURNEY.eyebrow} title={JOURNEY.title} id="journey-h" aside={<span className="aside-note">{CONTACT.location}</span>} />
      <div className="journey-top">
        <div className="about-plate" data-ink="green"><Plate /><span className="plate-caption">Building & teaching, most days · ink press</span></div>
        <div className="about-copy">
          <h3>{JOURNEY.statement}</h3>
          <p>{JOURNEY.note}</p>
          <p className="status"><i aria-hidden="true" />Still in the classroom — Robotics, AI & HTML for Grades 6–10</p>
        </div>
      </div>
      <div className="timeline">
        {JOURNEY.events.map((e) => (
          <div className="t-row" key={e.span} data-ink={e.ink}>
            <span className="t-year">{e.span}</span>
            <div className="t-body">
              <h3>{e.title}</h3>
              <p>{e.body}</p>
              <small>{e.place}</small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Closing() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (!c) return;
    let frame = 0, last = 0, up = 0, t = 20, gust = 0, seen = false, y = scrollY;
    const wake = () => { if (!frame && seen) frame = requestAnimationFrame(fly); };
    const draw = () => {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (!cw || !ch) return;
      const cell = Math.max(1, Math.round(Math.sqrt((cw * ch) / 9e5)));
      const w = Math.round(cw / cell), h = Math.round(ch / cell);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      c.clearRect(0, 0, w, h);
      const theme = currentTheme();
      drawKites(c, w, h, cw, theme, t, up, gust);
      press(c, scenePalette(theme));
    };
    const fly = (now: number) => {
      frame = 0;
      if (!seen || document.hidden) return;
      if (now - last < 50) return wake();
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      const b = canvas.getBoundingClientRect();
      // They climb as you reach them, then hang in a light wind.
      const to = Math.max(0, Math.min(1, (innerHeight - b.top) / (b.height * 0.85)));
      up = calm() ? 1 : Math.max(up, up + (to - up) * (1 - Math.exp(-dt * 3)));
      t = calm() ? 21 : t + dt;
      draw();
      gust *= 0.95;
      if (!calm()) wake();
    };
    const onScroll = () => { gust = Math.min(1, gust + Math.abs(scrollY - y) / 900); y = scrollY; };
    const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = 0; wake(); });
    eye.observe(canvas);
    const box = new ResizeObserver(draw);
    box.observe(canvas);
    const paint = new MutationObserver(draw);
    paint.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(frame);
      eye.disconnect(); box.disconnect(); paint.disconnect();
      removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  return (
    <section className="closing" id="contact" aria-labelledby="contact-h">
      <div className="wrap">
        <span className="eyebrow">{CLOSING.eyebrow}</span>
        <h2 id="contact-h">{CLOSING.title}</h2>
        <p className="closing-sub">{CLOSING.sub}</p>
        <div className="actions">
          <a className="action primary" href={CLOSING.primary.href}>{CLOSING.primary.label}</a>
          <a className="action" href={CLOSING.secondary.href} target="_blank" rel="noopener noreferrer">{CLOSING.secondary.label} <ArrowUpRight size={15} strokeWidth={1.8} /></a>
        </div>
        <div className="hair" aria-hidden="true"><span>✳</span></div>
      </div>
      <canvas className="kites" ref={ref} aria-hidden="true" />
    </section>
  );
}

const petals = (n: number, d: string, fill: string, edge: string) =>
  Array.from({ length: n }, (_, i) => <path key={i} d={d} fill={fill} stroke={edge} strokeWidth="1" transform={`rotate(${(i * 360) / n})`} />);

/** The sign-off: a very large studio name on a watercolour wash. */
function Wordmark() {
  const text = BRAND.wordmark;
  const place = { x: 500, y: 190, textAnchor: "middle" as const, textLength: 850, lengthAdjust: "spacingAndGlyphs" as const };
  return (
    <svg className="wordmark" viewBox="0 0 1000 268" role="img" aria-label={BRAND.full}>
      <defs>
        <linearGradient id="wm-ink" gradientUnits="userSpaceOnUse" x1="75" x2="925" y1="0" y2="0">
          <stop offset="0" stopColor="var(--wm-1)" /><stop offset=".4" stopColor="var(--wm-1)" />
          <stop offset=".6" stopColor="var(--wm-2)" /><stop offset=".78" stopColor="var(--wm-3)" /><stop offset="1" stopColor="var(--wm-4)" />
        </linearGradient>
        <filter id="wm-wash" x="-20%" y="-30%" width="140%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency=".011 .024" numOctaves="4" seed="8" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="74" xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation="2.4" result="s" />
          <feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="3" seed="3" />
          <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.5 1.55" />
          <feComposite in="s" operator="in" />
        </filter>
      </defs>
      <g filter="url(#wm-wash)" className="wash">
        <ellipse cx="235" cy="150" rx="220" ry="66" fill="#f5b9c5" />
        <ellipse cx="510" cy="152" rx="190" ry="70" fill="#fbdcbc" />
        <ellipse cx="775" cy="146" rx="210" ry="68" fill="#c3d2f6" />
      </g>
      <text {...place} className="wm-text wm-shadow" x={506} y={196}>{text}</text>
      <text {...place} className="wm-text" fill="url(#wm-ink)">{text}</text>
      <g transform="translate(118 92) scale(.9)">{petals(8, "M0 0C-12-14-11-34 0-44C11-34 12-14 0 0Z", "#f28ba4", "#b93458")}{petals(8, "M0 0C-7-9-7-20 0-27C7-20 7-9 0 0Z", "#fbd3db", "#d9607f")}<circle r="6" fill="#e4993a" /></g>
      <g transform="translate(548 84) scale(.84)">{petals(5, "M0 0C-26-12-24-42-5-44L0-39L5-44C24-42 26-12 0 0Z", "#fffdf6", "#b9a988")}<circle r="8" fill="#f6c878" stroke="#c06a1a" /></g>
      <g transform="translate(908 88) scale(.76)">{petals(6, "M0 0C-24-12-20-40 0-42C20-40 24-12 0 0Z", "#8fa9ee", "#374898")}<circle r="8" fill="#f4b04b" stroke="#8b420d" /></g>
      {[[70, 60], [262, 34], [410, 48], [664, 38], [792, 52], [964, 140]].map(([x, y], i) => (
        <path key={x} transform={`translate(${x} ${y}) scale(${i % 2 ? 0.7 : 1})`} d="M0-7 1.700-1.700 7 0 1.700 1.700 0 7-1.700 1.700-7 0-1.700-1.700Z" fill={["#e4993a", "#ea7b95", "#6878b8"][i % 3]} />
      ))}
    </svg>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-top">
          <div className="foot-about">
            <Brand />
            <p>{BRAND.full} — {BRAND.role}. Twelve years in classrooms, now building EdTech, offline voice AI and hardware from {CONTACT.location}.</p>
            <ThemePills />
          </div>
          <div className="foot-cols">
            <div><span>Selected work</span>{PROJECTS.slice(0, 4).map((p) => <a key={p.slug} href={`#${p.slug}`}>{p.name.split(" — ")[0].split(" & ")[0]}</a>)}</div>
            <div><span>Elsewhere</span>{SOCIALS.map((l) => <a key={l.href} href={l.href} {...(l.href.startsWith("mailto:") ? {} : { target: "_blank", rel: "noopener noreferrer" })}>{l.label}</a>)}</div>
            <div><span>On this page</span>{NAV.map((n) => <a key={n.href} href={n.href}>{n.label}</a>)}</div>
          </div>
        </div>
        <div className="foot-line">
          <span>© 2026 {BRAND.full} · {CONTACT.location}</span>
          <span className="foot-links">
            <a href={`mailto:${CONTACT.email}`}>Email <ArrowRight size={13} /></a>
            <a href="#top">Back to top</a>
          </span>
        </div>
      </div>
      <Wordmark />
    </footer>
  );
}
