import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { calm, currentTheme, press, print } from "../art/ink";
import { drawKites } from "../art/kites";
import { drawScene, SCENE_SIZE, scenePalette, type SceneName } from "../art/scenes";
import { BRAND, MODELS, NAV, PHILOSOPHY, RESEARCH } from "../content";
import { ThemePills, useTheme } from "../theme";
import { Brand } from "./Header";

function Scene({ name, live }: { name: SceneName; live: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  useEffect(() => {
    const canvas = ref.current!;
    let seen = false;
    const paint = () =>
      print(canvas, SCENE_SIZE, scenePalette(theme), (c) =>
        drawScene(c, name, theme, calm() ? 1 : performance.now() / 1000),
      );
    paint();
    const box = new ResizeObserver(paint);
    box.observe(canvas);
    const eye = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
    });
    eye.observe(canvas);
    // Only the open plate moves.
    const timer =
      live && !calm()
        ? window.setInterval(() => seen && !document.hidden && paint(), 90)
        : 0;
    return () => {
      box.disconnect();
      eye.disconnect();
      clearInterval(timer);
    };
  }, [name, live, theme]);
  return <canvas ref={ref} aria-hidden="true" />;
}

export function Research() {
  const [open, setOpen] = useState(0);
  return (
    <section className="wrap research" id="research" aria-labelledby="research-h">
      <div className="section-bar">
        <div>
          <span className="section-eyebrow">Publications &amp; Notes</span>
          <h2 id="research-h">Research &amp; Case Studies</h2>
        </div>
        <p className="research-intro">
          Architectural investigations into tiny acoustic encoders, phonetic intent, and local-first machine learning.
        </p>
      </div>

      <div className="rows">
        {RESEARCH.map((r, i) => (
          <div
            key={r.id}
            id={r.id}
            className={`row-wrapper ${open === i ? "is-expanded" : ""}`}
          >
            <button
              type="button"
              className={`row${open === i ? " open" : ""}`}
              data-ink={r.ink}
              aria-expanded={open === i}
              onPointerEnter={(e) => e.pointerType !== "touch" && setOpen(i)}
              onFocus={() => setOpen(i)}
              onClick={() => setOpen(i)}
            >
              <div className="row-content">
                <div className="row-meta">
                  <span className="row-badge">{r.date}</span>
                  <span className="row-readtime">{r.readTime}</span>
                </div>
                <span className="row-title">{r.title}</span>
                <span className="row-subtitle">{r.subtitle}</span>

                {open === i && (
                  <div className="row-details">
                    <p className="row-abstract">{r.abstract}</p>
                    <div className="row-finding">
                      <Sparkles size={14} className="finding-icon" />
                      <span>{r.keyFinding}</span>
                    </div>
                  </div>
                )}
              </div>
              <span className="row-pic">
                <Scene name={r.scene} live={open === i} />
              </span>
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Philosophy() {
  const STACK = [
    { cat: "Core Systems", items: ["PyTorch", "ONNX Runtime", "WebAssembly", "Rust", "C++20", "Python"] },
    { cat: "Sensory & Graphics", items: ["WebGL2 / GLSL", "Three.js", "Web Audio API", "Canvas 2D", "Ordered Halftone"] },
    { cat: "Domains & Architectures", items: ["Conformer CTC ASR", "VITS Acoustic TTS", "Document OCR", "Beam Search LM", "INT8 Quantization"] },
  ];

  return (
    <section className="wrap philosophy-section" id="philosophy" aria-labelledby="philo-heading">
      <div className="section-bar">
        <div>
          <span className="section-eyebrow">Engineering Philosophy</span>
          <h2 id="philo-heading">The Consica Principles</h2>
        </div>
        <p className="philosophy-intro">
          How Bikram approaches software craft: rigorous mathematical constraints, local privacy, and respectful typography.
        </p>
      </div>

      <div className="philosophy-grid">
        {PHILOSOPHY.map((item, idx) => (
          <div key={item.title} className="philosophy-card">
            <div className="philo-card-header">
              <span className="philo-number">0{idx + 1}</span>
              <span className="philo-tag">{item.tag}</span>
            </div>
            <h3 className="philo-title">{item.title}</h3>
            <p className="philo-desc">{item.desc}</p>
          </div>
        ))}
      </div>

      {/* Tech Stack Matrix */}
      <div className="stack-container">
        <div className="stack-header">
          <span className="section-eyebrow">Technical Competence</span>
          <h3 className="stack-title">Systems &amp; Architecture Stack</h3>
        </div>
        <div className="stack-grid">
          {STACK.map((group) => (
            <div key={group.cat} className="stack-col">
              <span className="stack-col-title">{group.cat}</span>
              <div className="stack-chips-wrap">
                {group.items.map((it) => (
                  <span key={it} className="tech-chip">
                    {it}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Closing() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    let frame = 0,
      last = 0,
      up = 0,
      t = 20,
      gust = 0,
      seen = false,
      y = scrollY;
    const wake = () => {
      if (!frame && seen) frame = requestAnimationFrame(fly);
    };
    const draw = () => {
      const cw = canvas.clientWidth,
        ch = canvas.clientHeight;
      if (!cw || !ch) return;
      const cell = Math.max(1, Math.round(Math.sqrt((cw * ch) / 9e5)));
      const w = Math.round(cw / cell),
        h = Math.round(ch / cell);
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
    const onScroll = () => {
      gust = Math.min(1, gust + Math.abs(scrollY - y) / 900);
      y = scrollY;
    };
    const eye = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      last = 0;
      wake();
    });
    eye.observe(canvas);
    const box = new ResizeObserver(draw);
    box.observe(canvas);
    const paint = new MutationObserver(draw);
    paint.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(frame);
      eye.disconnect();
      box.disconnect();
      paint.disconnect();
      removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  return (
    <section className="closing" id="contact" aria-labelledby="start-h">
      <div className="wrap">
        <span className="section-eyebrow">Collaboration &amp; Inquiries</span>
        <h2 id="start-h">Bring Consica Labs into your product</h2>
        <p className="closing-sub">
          Bikram is available for select architectural consulting, model distillation projects, and high-impact machine learning advisory.
        </p>
        <div className="actions">
          <a className="action primary" href={`mailto:${BRAND.email}`}>
            Email Bikram ({BRAND.email})
          </a>
          <a className="action" href="#models">
            Explore systems
          </a>
          <a
            className="action secondary"
            href={BRAND.github}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>GitHub Profile</span>
            <ArrowUpRight size={16} />
          </a>
        </div>
      </div>
      <canvas className="kites" ref={ref} aria-hidden="true" />
    </section>
  );
}

const petals = (n: number, d: string, fill: string, edge: string) =>
  Array.from({ length: n }, (_, i) => (
    <path
      key={i}
      d={d}
      fill={fill}
      stroke={edge}
      strokeWidth="1"
      transform={`rotate(${(i * 360) / n})`}
    />
  ));

/** The sign-off: a very large name on a watercolour wash. */
function Wordmark() {
  const text = "bikram consica labs";
  const place = {
    x: 500,
    y: 185,
    textAnchor: "middle" as const,
    textLength: 880,
    lengthAdjust: "spacingAndGlyphs" as const,
  };
  return (
    <svg className="wordmark" viewBox="0 0 1000 268" role="img" aria-label="Bikram · Consica Labs">
      <defs>
        <linearGradient id="wm-ink" gradientUnits="userSpaceOnUse" x1="75" x2="925" y1="0" y2="0">
          <stop offset="0" stopColor="var(--wm-1)" />
          <stop offset=".35" stopColor="var(--wm-1)" />
          <stop offset=".55" stopColor="var(--wm-2)" />
          <stop offset=".75" stopColor="var(--wm-3)" />
          <stop offset="1" stopColor="var(--wm-4)" />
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
      <text {...place} className="wm-text wm-shadow" x={506} y={191}>
        {text}
      </text>
      <text {...place} className="wm-text" fill="url(#wm-ink)">
        {text}
      </text>
      <g transform="translate(108 86) scale(.85)">
        {petals(8, "M0 0C-12-14-11-34 0-44C11-34 12-14 0 0Z", "#f28ba4", "#b93458")}
        {petals(8, "M0 0C-7-9-7-20 0-27C7-20 7-9 0 0Z", "#fbd3db", "#d9607f")}
        <circle r="6" fill="#e4993a" />
      </g>
      <g transform="translate(548 76) scale(.8)">
        {petals(5, "M0 0C-26-12-24-42-5-44L0-39L5-44C24-42 26-12 0 0Z", "#fffdf6", "#b9a988")}
        <circle r="8" fill="#f6c878" stroke="#c06a1a" />
      </g>
      <g transform="translate(908 80) scale(.75)">
        {petals(6, "M0 0C-24-12-20-40 0-42C20-40 24-12 0 0Z", "#8fa9ee", "#374898")}
        <circle r="8" fill="#f4b04b" stroke="#8b420d" />
      </g>
      {[
        [70, 56],
        [262, 30],
        [410, 44],
        [664, 34],
        [792, 48],
        [964, 136],
      ].map(([x, y], i) => (
        <path
          key={x}
          transform={`translate(${x} ${y}) scale(${i % 2 ? 0.7 : 1})`}
          d="M0-7 1.700-1.700 7 0 1.700 1.700 0 7-1.700 1.700-7 0-1.700-1.700Z"
          fill={["#e4993a", "#ea7b95", "#6878b8"][i % 3]}
        />
      ))}
    </svg>
  );
}

export function Footer() {
  return (
    <footer className="foot" id="about">
      <div className="wrap">
        <div className="foot-top">
          <div className="foot-about">
            <Brand />
            <p className="foot-bio">
              <strong>Bikram</strong> is an AI research engineer at <strong>Consica Labs</strong>, building sub-50MB neural models, speech systems, and sensory computational interfaces that run locally on consumer devices.
            </p>
            <div className="foot-badges">
              <span className="foot-location">📍 {BRAND.location}</span>
              <span className="foot-status">⚡ Available for select advisory</span>
            </div>
            <ThemePills />
          </div>
          <div className="foot-cols">
            <div>
              <span>Systems</span>
              {MODELS.map((m) => (
                <a key={m.slug} href={`#${m.slug}`}>
                  {m.name}
                </a>
              ))}
            </div>
            <div>
              <span>Research</span>
              {RESEARCH.map((r) => (
                <a key={r.id} href={`#${r.id}`}>
                  {r.title}
                </a>
              ))}
            </div>
            <div>
              <span>Navigation</span>
              {NAV.map((n) => (
                <a key={n.href} href={n.href}>
                  {n.label}
                </a>
              ))}
            </div>
          </div>
        </div>
        <div className="foot-line">
          <span>
            © 2026 {BRAND.name} · {BRAND.lab}
          </span>
          <div className="foot-legal-links">
            <a href="mailto:bikram@consicalabs.com">bikram@consicalabs.com</a>
            <span className="foot-sep">·</span>
            <a href="#top">Back to top</a>
          </div>
        </div>
      </div>
      <Wordmark />
    </footer>
  );
}
