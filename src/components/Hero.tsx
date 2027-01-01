import { ArrowUpRight } from "lucide-react";
import { HERO } from "../content";

/**
 * One screen of type, on the page's own background.
 *
 * The range that used to be here — the terrain, the sun over the lake, the
 * bunting strung down each edge — now sits at the foot of the page, and the
 * camera flight plays out there as the last thing you scroll. What is left is
 * the name, and the Nepali word it flips to.
 */
export function Hero() {
  return (
    <section className="hero" id="top">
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
    </section>
  );
}
