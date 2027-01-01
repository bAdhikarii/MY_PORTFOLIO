import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import { calm, INKS, print } from "../art/ink";
import { HERO } from "../content";
import { useTheme } from "../theme";
import { Range } from "./Range";

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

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
  return (
    <Range className="hero" id="top" label="A mountain range on a lake, seen across the water.">
      <Pennant side="left" />
      <Pennant side="right" />
      <div className="hero-copy">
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
      <span className="scroll-cue" aria-hidden="true">Scroll to explore<i /></span>
    </Range>
  );
}
