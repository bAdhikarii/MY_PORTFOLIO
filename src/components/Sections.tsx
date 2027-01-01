import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { calm, currentTheme, press, print } from "../art/ink";
import { drawKites } from "../art/kites";
import { drawScene, SCENE_SIZE, scenePalette, type SceneName } from "../art/scenes";
import { ABOUT, BRAND, CLOSING, CONTACT, HERO, JOURNEY, NOTEBOOK, NAV, NOTES, PROJECTS, SKILLS, SOCIALS } from "../content";
import { ThemePills, useTheme } from "../theme";
import { Range } from "./Range";
import { Brand, GhStat, Mark } from "./Header";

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
      <SectionBar eyebrow="04 / Stack" title="What I build with" id="stack-h" aside={<span className="aside-note">Self-taught, and in production</span>} />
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
/**
 * The notebook. His site hangs a short engineering note off each project; here
 * the notes are cut from the project cards already in content.ts, so a note
 * cannot claim anything the card does not. Each one opens in place, the way the
 * timeline rows do, and `write` in content.ts replaces the body with prose you
 * actually sat down and wrote.
 */
export function Notebook() {
  const ref = useReveal();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="wrap notebook" id="notebook" ref={ref} aria-labelledby="notebook-h">
      <SectionBar eyebrow={NOTEBOOK.eyebrow} title={NOTEBOOK.title} id="notebook-h" aside={<span className="aside-note">{NOTEBOOK.aside}</span>} />
      <div className="note-list">
        {NOTES.map((n, i) => {
          const shown = open === n.slug;
          return (
            <article className="note" key={n.slug} data-ink={n.ink} data-open={shown || undefined}>
              <div className="note-top">
                <span className="note-index">{String(i + 1).padStart(2, "0")}</span>
                <a className="note-project" href={`#${n.slug}`}>{n.project.split(" — ")[0]}</a>
                <span className="note-tags">{n.tags.join(" / ")}</span>
              </div>
              <h3 className="note-ask">
                <button type="button" aria-expanded={shown} aria-controls={`note-${n.slug}`} onClick={() => setOpen(shown ? null : n.slug)}>
                  {n.ask}
                  <i aria-hidden="true" />
                </button>
              </h3>
              <p className="note-dek">{n.dek}</p>
              <div className="note-body" id={`note-${n.slug}`} inert={!shown || undefined}>
                <div>
                  {(n.write.length ? n.write : n.body).map((para) => <p key={para}>{para}</p>)}
                  {n.url && (
                    <a className="note-link" href={n.url} target="_blank" rel="noopener noreferrer">
                      {n.project.split(" — ")[0]} is live <ArrowUpRight size={13} strokeWidth={1.8} />
                    </a>
                  )}
                </div>
              </div>
            </article>
          );
        })}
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
        <p className="closing-hook">{CLOSING.hook}</p>
        <p className="closing-sub">{CLOSING.sub}</p>
        <div className="actions">
          <a className="action primary" href={CLOSING.primary.href}><Mark size={18} />{CLOSING.primary.label}</a>
          <a className="action" href={CLOSING.secondary.href} target="_blank" rel="noopener noreferrer">{CLOSING.secondary.label} <ArrowUpRight size={15} strokeWidth={1.8} /></a>
        </div>
        <div className="hair" aria-hidden="true"><span>✳</span></div>
      </div>
      <canvas className="kites" ref={ref} aria-hidden="true" />
    </section>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-top">
          <div className="foot-about">
            <Brand words={false} />
            <ThemePills />
            <GhStat className="gh-foot" />
          </div>
          <div className="foot-cols">
            <div><span>Selected work</span>{PROJECTS.slice(0, 4).map((p) => <a key={p.slug} href={`#${p.slug}`}>{p.name.split(" — ")[0].split(" & ")[0]}</a>)}</div>
            <div><span>Elsewhere</span>{SOCIALS.map((l) => <a key={l.href} href={l.href} {...(l.href.startsWith("mailto:") ? {} : { target: "_blank", rel: "noopener noreferrer" })}>{l.label}</a>)}</div>
            <div><span>On this page</span>{NAV.map((n) => <a key={n.href} href={n.href}>{n.label}</a>)}</div>
          </div>
        </div>
        <div className="foot-line">
          <span>© 2026 · {CONTACT.location}</span>
          <span className="foot-links">
            <a href={`mailto:${CONTACT.email}`}>Email <ArrowRight size={13} /></a>
            <a href="#top">Back to top</a>
          </span>
        </div>
      </div>
      <Range
        drive="pass"
        className="ridge"
        label={`A mountain range on a lake. Seen from above, its ridges spell ${HERO.native}.`}
      />
    </footer>
  );
}
