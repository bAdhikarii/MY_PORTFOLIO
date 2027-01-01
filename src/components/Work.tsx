import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, X } from "lucide-react";
import { drawFlower, flowerPalette, FLOWER_SIZE } from "../art/flowers";
import { bayer, calm, print, type Ink } from "../art/ink";
import { CATEGORIES, CONTACT, PROJECTS, type Category, type Project } from "../content";
import { useTheme } from "../theme";

const B8 = bayer(8);
const CELL = 7;

function Bloom({ ink, v = 0 }: { ink: Ink; v?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  useEffect(() => {
    const canvas = ref.current!;
    const paint = () => print(canvas, FLOWER_SIZE, flowerPalette(ink, theme), (c) => drawFlower(c, ink, theme, v));
    paint();
    const box = new ResizeObserver(paint);
    box.observe(canvas);
    return () => box.disconnect();
  }, [ink, theme, v]);
  return <canvas ref={ref} aria-hidden="true" />;
}

/** On hover the deeper tint rises through the card as a tide of dither. */
function useFlood(ink: Ink) {
  const ref = useRef<HTMLCanvasElement>(null);
  const s = useRef({ level: 0, goal: 0, frame: 0, last: 0 }).current;
  useEffect(() => () => { cancelAnimationFrame(s.frame); s.frame = 0; }, [s]);
  const paint = (now: number) => {
    s.frame = 0;
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    const inc = Math.min(0.05, (now - s.last) / 1000) / 0.5;
    s.last = now;
    s.level = calm() ? s.goal : s.goal > s.level ? Math.min(s.goal, s.level + inc) : Math.max(s.goal, s.level - inc);
    const w = Math.max(1, Math.ceil(canvas.clientWidth / CELL));
    const h = Math.max(1, Math.ceil(canvas.clientHeight / CELL));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    c.clearRect(0, 0, w, h);
    c.fillStyle = getComputedStyle(canvas).getPropertyValue(`--${ink}-d`);
    if (s.level >= 1) c.fillRect(0, 0, w, h);
    else if (s.level > 0)
      for (let y = 0; y < h; y++) {
        const far = ((h - 1 - y) / h) * 0.7;
        for (let x = 0; x < w; x++) if (far + B8[(y & 7) * 8 + (x & 7)] * 0.3 < s.level) c.fillRect(x, y, 1, 1);
      }
    if (s.level !== s.goal) s.frame = requestAnimationFrame(paint);
  };
  const to = (goal: number) => {
    s.goal = goal;
    if (!s.frame) { s.last = performance.now(); s.frame = requestAnimationFrame(paint); }
  };
  return { ref, to };
}

function Tags({ tags, max = 3 }: { tags: string[]; max?: number }) {
  return (
    <span className="tags">
      {tags.slice(0, max).map((t) => <span className="tag" key={t}>{t}</span>)}
      {tags.length > max && <span className="tag more">+{tags.length - max}</span>}
    </span>
  );
}

function Card({ project, lead, onOpen }: { project: Project; lead: boolean; onOpen: (p: Project) => void }) {
  const flood = useFlood(project.ink);
  return (
    <article
      className={`card${lead ? " lead" : ""}`}
      id={project.slug}
      data-key={project.slug}
      data-ink={project.ink}
      onPointerEnter={(e) => e.pointerType !== "touch" && flood.to(1)}
      onPointerLeave={() => flood.to(0)}
      onFocus={() => flood.to(1)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && flood.to(0)}
    >
      <canvas className="flood" ref={flood.ref} aria-hidden="true" />
      <div className="stem"><Bloom ink={project.ink} /></div>
      {lead && <><div className="stem two"><Bloom ink={project.ink} v={-1} /></div><div className="stem three"><Bloom ink={project.ink} v={1} /></div></>}
      <div className="card-words">
        <h3>{project.name}</h3>
        <p>{lead ? project.summary : project.category}</p>
        {lead ? <span className="card-meta">{project.role}{project.when ? ` · ${project.when}` : ""}</span> : <Tags tags={project.tags} />}
      </div>
      <button type="button" className="try" onClick={() => onOpen(project)} aria-label={`View ${project.name}`}>
        View <ArrowRight size={16} strokeWidth={1.8} />
      </button>
    </article>
  );
}

/** A closer look at one piece, in the same paper-and-ink language. */
function Sheet({ project, onClose }: { project: Project; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const panel = close.current?.closest(".sheet-panel");
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !panel) return;
      const stops = [...panel.querySelectorAll<HTMLElement>("button, a[href]")];
      if (!stops.length) return;
      const first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    const old = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    addEventListener("keydown", key);
    return () => {
      document.documentElement.style.overflow = old;
      removeEventListener("keydown", key);
    };
  }, [onClose]);
  const i = PROJECTS.indexOf(project) + 1;
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-panel" data-ink={project.ink}>
        <button ref={close} type="button" className="icon sheet-close" aria-label="Close" onClick={onClose}><X size={21} strokeWidth={1.8} /></button>
        <div className="sheet-copy">
          <span className="eyebrow">Selected work · {String(i).padStart(2, "0")} / {String(PROJECTS.length).padStart(2, "0")}</span>
          <h2 id="sheet-title">{project.name}{project.native && <em lang="ne"> · {project.native}</em>}</h2>
          <p className="sheet-sum">{project.summary}</p>
          <dl>
            <div><dt>Role</dt><dd>{project.role}</dd></div>
            <div><dt>Category</dt><dd>{project.category}</dd></div>
            <div><dt>Status</dt><dd>{project.when ?? project.note ?? "Live"}</dd></div>
            <div><dt>Made at</dt><dd>{project.where ?? "Personal project"}</dd></div>
          </dl>
          <Tags tags={project.tags} max={6} />
          <div className="sheet-actions">
            {project.url ? (
              <a className="action primary" href={project.url} target="_blank" rel="noopener noreferrer" onClick={onClose}>
                Visit {project.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "")} <ArrowUpRight size={17} strokeWidth={1.8} />
              </a>
            ) : (
              <a className="action primary" href={`mailto:${CONTACT.email}?subject=${encodeURIComponent(project.name)}`} onClick={onClose}>Ask me about this work <ArrowRight size={17} strokeWidth={1.8} /></a>
            )}
          </div>
        </div>
        <div className="sheet-art"><div className="stem"><Bloom ink={project.ink} /></div></div>
      </div>
    </div>
  );
}

export function Work() {
  const [want, setWant] = useState<Category | "">("");
  const [open, setOpen] = useState<Project | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const hits = PROJECTS.filter((p) => !want || p.category === want);
  const n = hits.length;

  const choose = (next: Category | "") => {
    before.current = new Map([...grid.current!.children].map((c) => [(c as HTMLElement).dataset.key!, c.getBoundingClientRect()]));
    setWant(next);
  };

  // Cards slide to their new places; the first match takes the lead.
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old || calm()) return;
    const ease = { duration: 560, easing: "cubic-bezier(.2,.8,.2,1)" };
    for (const c of grid.current!.children) {
      const a = old.get((c as HTMLElement).dataset.key!);
      const b = c.getBoundingClientRect();
      if (!a) c.animate([{ opacity: 0, transform: "translateY(40px)" }, { opacity: 1, transform: "none" }], ease);
      else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1)
        c.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], ease);
    }
  }, [want]);

  const filtered = Boolean(want);
  const tile = { className: "all", "data-key": "all", "data-wide": n === 1 ? 1 : 4 - (n < 3 ? 2 : (n + 3) % 4), "data-slim": (n - 1) % 2 ? 1 : 2 };
  return (
    <section className="wrap work" id="work" aria-labelledby="work-h">
      <div className="section-bar">
        <div className="bar-title"><span className="eyebrow">01 / Selected work</span><h2 id="work-h">Things I’ve built</h2></div>
        <div className="picks">
          <div className="pick" role="group" aria-label="Filter by category">
            <span aria-hidden="true">Show</span>
            <div>
              {(["", ...CATEGORIES] as const).map((c) => (
                <button key={c} type="button" aria-pressed={want === c} onClick={() => choose(c)}>{c || "All"}</button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="grid-cards" ref={grid} data-n={n}>
        {hits.map((p, i) => <Card key={p.slug} project={p} lead={i === 0} onOpen={setOpen} />)}
        {filtered
          ? <button type="button" {...tile} onClick={() => choose("")}><span>All projects</span><ArrowRight className="arr" size={22} strokeWidth={1.8} /></button>
          : <a href="#contact" {...tile}><span>Let's work together</span><ArrowRight className="arr" size={22} strokeWidth={1.8} /></a>}
      </div>
      {open && <Sheet project={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
