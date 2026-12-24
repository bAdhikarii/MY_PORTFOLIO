import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { drawFlower, flowerPalette, FLOWER_SIZE } from "../art/flowers";
import { bayer, calm, print, type Ink } from "../art/ink";
import { MODELS, type Medium, type Model } from "../content";
import { useTheme } from "../theme";

const B8 = bayer(8);
const CELL = 7;

function Bloom({ ink, v = 0 }: { ink: Ink; v?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  useEffect(() => {
    const canvas = ref.current!;
    const paint = () =>
      print(canvas, FLOWER_SIZE, flowerPalette(ink, theme), (c) => drawFlower(c, ink, theme, v));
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
  useEffect(() => () => {
    cancelAnimationFrame(s.frame);
    s.frame = 0;
  }, [s]);

  const paint = (now: number) => {
    s.frame = 0;
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    const inc = Math.min(0.05, (now - s.last) / 1000) / 0.5;
    s.last = now;
    s.level = calm()
      ? s.goal
      : s.goal > s.level
        ? Math.min(s.goal, s.level + inc)
        : Math.max(s.goal, s.level - inc);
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
        for (let x = 0; x < w; x++)
          if (far + B8[(y & 7) * 8 + (x & 7)] * 0.3 < s.level) c.fillRect(x, y, 1, 1);
      }
    if (s.level !== s.goal) s.frame = requestAnimationFrame(paint);
  };

  const to = (goal: number) => {
    s.goal = goal;
    if (!s.frame) {
      s.last = performance.now();
      s.frame = requestAnimationFrame(paint);
    }
  };
  return { ref, to };
}

function Card({ model, lead }: { model: Model; lead: boolean }) {
  const flood = useFlood(model.ink);
  return (
    <article
      className={`card${lead ? " lead" : ""}`}
      id={model.slug}
      data-key={model.slug}
      data-ink={model.ink}
      onPointerEnter={(e) => e.pointerType !== "touch" && flood.to(1)}
      onPointerLeave={() => flood.to(0)}
      onFocus={() => flood.to(1)}
      onBlur={() => flood.to(0)}
    >
      <canvas className="flood" ref={flood.ref} aria-hidden="true" />
      <div className="stem">
        <Bloom ink={model.ink} />
      </div>
      {lead && (
        <>
          <div className="stem two">
            <Bloom ink={model.ink} v={-1} />
          </div>
          <div className="stem three">
            <Bloom ink={model.ink} v={1} />
          </div>
        </>
      )}
      <div className="card-words">
        <div className="card-meta-line">
          <span className="card-type-tag">
            {model.from} → {model.to}
          </span>
          <span className="card-tagline">{model.tagline}</span>
        </div>
        <h3>{model.name}</h3>
        <p className="card-summary">{lead ? model.summary : `${model.from} to ${model.to.toLowerCase()}`}</p>

        {lead && (
          <div className="card-metrics-row">
            {model.metrics.map((m) => (
              <div key={m.label} className="metric-chip">
                <span className="metric-chip-val">{m.val}</span>
                <span className="metric-chip-label">{m.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <a className="try" href="#playground" aria-label={`Test ${model.name} in interactive lab`}>
        <Sparkles size={14} className="try-sparkle" />
        <span>Try demo</span>
      </a>
    </article>
  );
}

type Want = { from: Medium | ""; to: Medium | "" };
const fits = (m: Model, w: Want) => (!w.from || m.from === w.from) && (!w.to || m.to === w.to);
const SIDES: { side: keyof Want; label: string; hint: string; options: (Medium | "")[] }[] = [
  { side: "from", label: "From", hint: "What goes in", options: ["", "Text", "Speech", "Image"] },
  { side: "to", label: "To", hint: "What comes out", options: ["", "Text", "Speech"] },
];

export function Models() {
  const [want, setWant] = useState<Want>({ from: "", to: "" });
  const grid = useRef<HTMLDivElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const hits = MODELS.filter((m) => fits(m, want));
  const n = hits.length;

  const choose = (next: Want) => {
    before.current = new Map(
      [...grid.current!.children].map((c) => [(c as HTMLElement).dataset.key!, c.getBoundingClientRect()]),
    );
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
        c.animate(
          [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }],
          ease,
        );
    }
  }, [want]);

  const filtered = Boolean(want.from || want.to);
  const tile = {
    className: "all",
    "data-key": "all",
    "data-wide": n === 1 ? 1 : 4 - (n < 3 ? 2 : (n + 3) % 4),
    "data-slim": (n - 1) % 2 ? 1 : 2,
  };

  return (
    <section className="wrap models" id="models" aria-labelledby="models-h">
      <div className="section-bar">
        <div>
          <span className="section-eyebrow">Portfolio Systems</span>
          <h2 id="models-h">Flagship Models &amp; Systems</h2>
        </div>
        <div className="picks">
          {SIDES.map(({ side, label, hint, options }) => (
            <div className="pick" key={side} role="group" aria-label={hint}>
              <span aria-hidden="true">{label}</span>
              <div>
                {options.map((o) => {
                  const next = { ...want, [side]: o } as Want;
                  return (
                    <button
                      key={o}
                      type="button"
                      aria-pressed={want[side] === o}
                      disabled={!MODELS.some((m) => fits(m, next))}
                      onClick={() => choose(next)}
                    >
                      {o || "Any"}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="grid-cards" ref={grid} data-n={n}>
        {hits.map((m, i) => (
          <Card key={m.slug} model={m} lead={i === 0} />
        ))}
        {filtered ? (
          <button type="button" {...tile} onClick={() => choose({ from: "", to: "" })}>
            <span>All systems</span>
            <ArrowRight className="arr" size={22} strokeWidth={1.8} />
          </button>
        ) : (
          <a href="#playground" {...tile}>
            <span>Test in Interactive Lab</span>
            <ArrowRight className="arr" size={22} strokeWidth={1.8} />
          </a>
        )}
      </div>
    </section>
  );
}
