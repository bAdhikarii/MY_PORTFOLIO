import { useCallback, useEffect, useRef, useState } from "react";
import { LuAudioLines, LuBookOpen, LuSparkles } from "react-icons/lu";
import { EXPERIENCE, type ExpWord } from "../data/content";

/**
 * Experience timeline in the style of adarshh.tech:
 *  - a continuous S-curve rail on the left with circular bullets for every year and title
 *  - branches start collapsed (never auto-expanding on initial page load)
 *  - when the user scrolls down to Experience, a glowing path traces slowly like a route
 *    on a map from the first bullet all the way to the very end of the path line:
 *      · each circular bullet pulses and lights up as the path touches it
 *      · each title's hidden description expands smoothly as the path reaches it
 *  - when the user scrolls back up toward the top, the animation reverses smoothly along
 *    the path, dimming bullets and hiding the expanded text as the line retracts
 */

const YEAR_X = 22; // svg coords (the rail svg sits at left:-12px)
const POST_X = 38;
const TAIL_X = 22;
const NODE_R = 3.2;

const FORWARD_MS = 2800; // deliberate, smooth map-route draw pace
const REVERSE_MS = 1800; // smooth reverse retraction when scrolling back up

const GLYPHS = {
  sparkle: LuSparkles,
  wave: LuAudioLines,
  book: LuBookOpen,
} as const;

interface Point {
  x: number;
  y: number;
}

function buildPath(pts: Point[]) {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const my = (a.y + b.y) / 2;
    d += ` C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
  }
  return d;
}

const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/** Binary-search the SVG path length whose y matches targetY (y is strictly monotonic). */
function lenAtY(path: SVGPathElement, targetY: number, totalLen: number): number {
  let lo = 0;
  let hi = totalLen;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    if (path.getPointAtLength(mid).y < targetY) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/** Measure live bullet coordinates, tail end, and normalized expanded milestones from the DOM. */
function readLiveGeometry(tree: HTMLElement): {
  pts: Point[];
  nodePts: Point[];
  milestones: number[];
} {
  const treeRect = tree.getBoundingClientRect();
  if (!treeRect.height) return { pts: [], nodePts: [], milestones: [] };

  const branches = Array.from(tree.querySelectorAll<HTMLElement>("li.exp-branch"));
  const nodePts: Point[] = [];
  const targetSegLens: number[] = [];

  branches.forEach((li, i) => {
    const year = li.querySelector<HTMLElement>('[data-node="year"]');
    const name = li.querySelector<HTMLElement>(".exp-name");
    const leaf = li.querySelector<HTMLElement>(".exp-leaf");
    const words = li.querySelector<HTMLElement>(".exp-words");
    if (!year || !name || !leaf) return;

    const yr = year.getBoundingClientRect();
    const nr = name.getBoundingClientRect();
    const yearY = yr.top - treeRect.top + yr.height / 2;
    const postY = nr.top - treeRect.top + nr.height / 2;
    nodePts.push({ x: YEAR_X, y: yearY });
    nodePts.push({ x: POST_X, y: postY });

    // Segment: year -> title
    targetSegLens.push(Math.hypot(POST_X - YEAR_X, Math.max(20, postY - yearY)));

    // Segment: title -> next year (or final tail) at full expanded height
    const fullWordsH = words ? words.scrollHeight : 0;
    const leafRect = leaf.getBoundingClientRect();
    const leafBottom = leafRect.bottom - treeRect.top;
    if (i < branches.length - 1) {
      const collapsedGap = Math.max(36, leafBottom - postY + 22);
      targetSegLens.push(Math.hypot(POST_X - YEAR_X, collapsedGap + fullWordsH));
    } else {
      const tailTargetDy = Math.max(24, leafBottom + fullWordsH - 4 - postY);
      targetSegLens.push(Math.hypot(POST_X - TAIL_X, tailTargetDy));
    }
  });

  if (!nodePts.length) return { pts: [], nodePts: [], milestones: [] };

  // Final end-of-path point sits at the bottom of the last branch (grows/shrinks with its fold)
  const lastLi = branches[branches.length - 1];
  const lastLiBottom = lastLi.getBoundingClientRect().bottom - treeRect.top;
  const lastPostY = nodePts[nodePts.length - 1].y;
  const tailY = Math.max(lastPostY + 22, lastLiBottom - 4);
  const pts = [...nodePts, { x: TAIL_X, y: tailY }];

  const totalTarget = targetSegLens.reduce((a, b) => a + b, 0) || 1;
  const milestones = [0];
  let acc = 0;
  for (const l of targetSegLens) {
    acc += l;
    milestones.push(acc / totalTarget);
  }
  milestones[milestones.length - 1] = 1;

  return { pts, nodePts, milestones };
}

function Word({ w }: { w: ExpWord }) {
  const Glyph = w.glyph ? GLYPHS[w.glyph] : null;
  const tight = Boolean(w.glyph) || w.text.trim().length <= 24;
  const inner = (
    <span className={`exp-mark${tight ? " exp-mark-tight" : ""}`}>
      {Glyph && (
        <span className="exp-glyph" aria-hidden="true">
          <Glyph />
        </span>
      )}
      {w.text}
    </span>
  );
  if (!w.href) return inner;
  return (
    <a
      className="exp-link"
      href={w.href}
      target="_blank"
      rel="noopener noreferrer"
      data-cursor={w.cursor}
      data-sound="tick"
    >
      {inner}
    </a>
  );
}

const ALL_CLOSED = () => EXPERIENCE.map(() => false);
const NODE_SLOTS = Array.from({ length: EXPERIENCE.length * 2 }, (_, i) => i);

export default function Experience() {
  const [openBranches, setOpenBranches] = useState<boolean[]>(ALL_CLOSED);
  const [pointed, setPointed] = useState<number | null>(null);

  const sectionRef = useRef<HTMLElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const basePathRef = useRef<SVGPathElement>(null);
  const accentGroupRef = useRef<SVGGElement>(null);
  const accentPathRef = useRef<SVGPathElement>(null);
  const accentGlowRef = useRef<SVGPathElement>(null);
  const travelerRef = useRef<SVGCircleElement>(null);
  const nodeRefs = useRef<(SVGGElement | null)[]>([]);

  // Mutable animation state (kept in refs so rAF + scroll handlers never see stale state)
  const modeRef = useRef<"journey" | "manual">("journey");
  const dirRef = useRef<"idle" | "forward" | "reverse">("idle");
  const progressRef = useRef(0);
  const openRef = useRef<boolean[]>(ALL_CLOSED());
  const litRef = useRef<boolean[]>(Array(EXPERIENCE.length * 2).fill(false));

  const syncRafRef = useRef(0);
  const animRafRef = useRef(0);

  const setNodeLit = useCallback((idx: number, lit: boolean) => {
    if (litRef.current[idx] === lit) return;
    litRef.current[idx] = lit;
    const g = nodeRefs.current[idx];
    if (g) g.classList.toggle("exp-rail-lit", lit);
  }, []);

  const commitOpen = useCallback((next: boolean[]) => {
    const changed = next.some((v, i) => v !== openRef.current[i]);
    if (!changed) return;
    openRef.current = next;
    setOpenBranches(next);
  }, []);

  /**
   * Synchronize grey base rail, bullet positions, glowing accent rail, and traveler dot
   * with the live DOM on a single frame so nothing ever drifts or lags during folds.
   */
  const renderFrame = useCallback((p: number, isAnimating: boolean) => {
    const tree = treeRef.current;
    const basePath = basePathRef.current;
    const accentGroup = accentGroupRef.current;
    const accentPath = accentPathRef.current;
    const accentGlow = accentGlowRef.current;
    const traveler = travelerRef.current;
    if (!tree || !basePath || !accentGroup || !accentPath || !accentGlow || !traveler) {
      return { milestones: [] as number[] };
    }

    const { pts, nodePts, milestones } = readLiveGeometry(tree);
    if (!pts.length) return { milestones };

    const fullD = buildPath(pts);
    basePath.setAttribute("d", fullD);

    // Position every circular bullet directly at its measured DOM anchor
    for (let i = 0; i < nodePts.length; i++) {
      const g = nodeRefs.current[i];
      if (g) g.setAttribute("transform", `translate(${nodePts[i].x}, ${nodePts[i].y})`);
    }

    // Manual mode (user toggled individual branches by clicking)
    if (modeRef.current === "manual") {
      const firstOpen = openRef.current.indexOf(true);
      const lastOpen = openRef.current.lastIndexOf(true);
      traveler.style.opacity = "0";
      if (firstOpen < 0) {
        accentGroup.style.opacity = "0";
        return { milestones };
      }
      const startPtIdx = firstOpen * 2;
      const endPtIdx = (lastOpen + 1) * 2;
      const segPts = pts.slice(startPtIdx, endPtIdx + 1);
      // If ending before the next unlit branch's year bullet, stop cleanly above it
      if (lastOpen < EXPERIENCE.length - 1 && segPts.length >= 3) {
        const last = segPts[segPts.length - 1];
        const prev = segPts[segPts.length - 2];
        segPts[segPts.length - 1] = { x: last.x, y: Math.max(prev.y + 18, last.y - 16) };
      }
      const segD = buildPath(segPts);
      accentPath.setAttribute("d", segD);
      accentGlow.setAttribute("d", segD);
      accentPath.style.strokeDasharray = "";
      accentPath.style.strokeDashoffset = "";
      accentGlow.style.strokeDasharray = "";
      accentGlow.style.strokeDashoffset = "";
      accentGroup.style.opacity = "1";
      return { milestones };
    }

    // Journey mode (scroll-driven full map-route draw & reverse)
    accentPath.setAttribute("d", fullD);
    accentGlow.setAttribute("d", fullD);

    if (p <= 0.001 && !isAnimating) {
      accentGroup.style.opacity = "0";
      traveler.style.opacity = "0";
      return { milestones };
    }

    if (p >= 0.999 && !isAnimating) {
      accentGroup.style.opacity = "1";
      accentPath.style.strokeDasharray = "";
      accentPath.style.strokeDashoffset = "";
      accentGlow.style.strokeDasharray = "";
      accentGlow.style.strokeDashoffset = "";
      traveler.style.opacity = "0";
      return { milestones };
    }

    const totalLen = accentPath.getTotalLength();
    if (!totalLen) return { milestones };

    // Map overall progress p smoothly across the live path segments
    const segCount = pts.length - 1;
    let s = 0;
    while (s < segCount - 1 && p > milestones[s + 1]) s++;
    const span = milestones[s + 1] - milestones[s] || 1;
    const u = Math.min(1, Math.max(0, (p - milestones[s]) / span));

    const lenStart = s === 0 ? 0 : lenAtY(accentPath, pts[s].y, totalLen);
    const lenEnd = s === segCount - 1 ? totalLen : lenAtY(accentPath, pts[s + 1].y, totalLen);
    const drawnLen = lenStart + (lenEnd - lenStart) * u;
    const off = Math.max(0, totalLen - drawnLen);

    accentGroup.style.opacity = "1";
    accentPath.style.strokeDasharray = `${totalLen}`;
    accentPath.style.strokeDashoffset = `${off}`;
    accentGlow.style.strokeDasharray = `${totalLen}`;
    accentGlow.style.strokeDashoffset = `${off}`;

    const pt = accentPath.getPointAtLength(drawnLen);
    traveler.setAttribute("cx", `${pt.x}`);
    traveler.setAttribute("cy", `${pt.y}`);
    traveler.style.opacity = p > 0.005 && p < 0.998 ? "1" : "0";

    return { milestones };
  }, []);

  /** Run the full path animation forward (0 -> 1) or in reverse (current -> 0). */
  const startJourney = useCallback(
    (direction: "forward" | "reverse") => {
      if (dirRef.current === direction && modeRef.current === "journey") return;
      if (direction === "forward" && modeRef.current === "journey" && progressRef.current >= 0.999) return;
      if (direction === "reverse" && progressRef.current <= 0.001 && !openRef.current.some(Boolean)) return;

      cancelAnimationFrame(animRafRef.current);

      // If coming out of a manual click state, pick a sensible starting progress for reverse
      if (modeRef.current === "manual") {
        progressRef.current = openRef.current.some(Boolean) ? 1 : 0;
      }
      modeRef.current = "journey";

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        const open = direction === "forward";
        dirRef.current = "idle";
        progressRef.current = open ? 1 : 0;
        commitOpen(EXPERIENCE.map(() => open));
        NODE_SLOTS.forEach((k) => setNodeLit(k, open));
        renderFrame(progressRef.current, false);
        return;
      }

      dirRef.current = direction;
      const startP = progressRef.current;
      const targetP = direction === "forward" ? 1 : 0;
      const fullDur = direction === "forward" ? FORWARD_MS : REVERSE_MS;
      const dur = Math.max(180, fullDur * Math.abs(targetP - startP));
      const t0 = performance.now();

      const tick = (now: number) => {
        const raw = Math.min(1, (now - t0) / dur);
        const eased = easeInOutSine(raw);
        const p = startP + (targetP - startP) * eased;
        progressRef.current = p;

        const { milestones } = renderFrame(p, raw < 1);

        if (milestones.length === EXPERIENCE.length * 2 + 1) {
          // Glow each circular bullet as the moving path touches it (and dim in reverse)
          for (let k = 0; k < EXPERIENCE.length * 2; k++) {
            const shouldLit =
              direction === "forward" ? p >= milestones[k] - 0.005 : p > milestones[k] + 0.005;
            setNodeLit(k, shouldLit);
          }

          // Expand each branch's text when the line touches its title; hide it as the line retracts
          const nextOpen = [...openRef.current];
          for (let i = 0; i < EXPERIENCE.length; i++) {
            const postMilestone = milestones[i * 2 + 1];
            const endMilestone = milestones[i * 2 + 2];
            if (direction === "forward" && p >= postMilestone - 0.005) {
              nextOpen[i] = true;
            } else if (direction === "reverse" && p < endMilestone - 0.03) {
              nextOpen[i] = false;
            }
          }
          commitOpen(nextOpen);
        }

        if (raw < 1) {
          animRafRef.current = requestAnimationFrame(tick);
        } else {
          dirRef.current = "idle";
          progressRef.current = targetP;
          const isOpen = targetP === 1;
          commitOpen(EXPERIENCE.map(() => isOpen));
          NODE_SLOTS.forEach((k) => setNodeLit(k, isOpen));
          renderFrame(targetP, false);
        }
      };

      animRafRef.current = requestAnimationFrame(tick);
    },
    [commitOpen, renderFrame, setNodeLit],
  );

  // Keep rail geometry locked to DOM on mount, resize, fonts, and fold transitions
  useEffect(() => {
    const tree = treeRef.current;
    if (!tree) return;
    const schedule = () => {
      cancelAnimationFrame(syncRafRef.current);
      syncRafRef.current = requestAnimationFrame(() => {
        renderFrame(progressRef.current, dirRef.current !== "idle");
      });
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(tree);
    schedule();
    window.addEventListener("resize", schedule);
    document.fonts?.ready.then(schedule).catch(() => {});
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(syncRafRef.current);
    };
  }, [renderFrame]);

  // Scroll trigger:
  //  - Never runs on initial page load (requires real scrolling past 140px).
  //  - Scrolling down into Experience starts the slow forward path animation & expands text.
  //  - Scrolling back up toward the top reverses the path animation & hides the expanded text.
  useEffect(() => {
    const onScroll = () => {
      const sec = sectionRef.current;
      if (!sec) return;
      const r = sec.getBoundingClientRect();
      if (!r.height) return; // hidden (e.g. while on Contact page)

      const vh = window.innerHeight || document.documentElement.clientHeight;
      const y = window.scrollY;

      const backNearTop = y <= 70 || r.top > vh * 0.85;
      const inViewDown = y > 140 && r.top < vh * 0.75 && r.bottom > 80;

      if (backNearTop) {
        if (progressRef.current > 0.001 || openRef.current.some(Boolean) || dirRef.current === "forward") {
          startJourney("reverse");
        }
      } else if (inViewDown && modeRef.current === "journey") {
        if (progressRef.current < 0.999 && dirRef.current !== "forward") {
          startJourney("forward");
        }
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [startJourney]);

  useEffect(() => () => cancelAnimationFrame(animRafRef.current), []);

  // Manual click on an individual title still toggles that branch cleanly
  const toggleBranch = (i: number) => {
    cancelAnimationFrame(animRafRef.current);
    dirRef.current = "idle";
    modeRef.current = "manual";

    const next = openRef.current.map((v, idx) => (idx === i ? !v : v));
    commitOpen(next);
    next.forEach((isOpen, idx) => {
      setNodeLit(idx * 2, isOpen);
      setNodeLit(idx * 2 + 1, isOpen);
    });
    progressRef.current = next.some(Boolean) ? 1 : 0;
    requestAnimationFrame(() => renderFrame(progressRef.current, false));
  };

  return (
    <section ref={sectionRef} className="exp" aria-labelledby="experience-title">
      <h2 id="experience-title" className="exp-title">
        Experience
      </h2>

      <div ref={treeRef} className="exp-tree">
        <svg className="exp-rail" aria-hidden="true">
          <defs>
            <filter id="exp-rail-glow" filterUnits="userSpaceOnUse" x="-24" y="-24" width="108" height="1200">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <path ref={basePathRef} className="exp-rail-line" />

          <g ref={accentGroupRef} style={{ opacity: 0 }}>
            {/* Soft wide outer glow underlay */}
            <path ref={accentGlowRef} className="exp-rail-accent-glow" filter="url(#exp-rail-glow)" />
            {/* Crisp glowing path line */}
            <path ref={accentPathRef} className="exp-rail-accent" filter="url(#exp-rail-glow)" />
          </g>

          {NODE_SLOTS.map((i) => (
            <g
              key={i}
              ref={(el) => {
                nodeRefs.current[i] = el;
              }}
            >
              <circle className="exp-rail-halo" cx={0} cy={0} r={9} />
              <circle className="exp-rail-pulse" cx={0} cy={0} r={NODE_R} />
              <circle className="exp-rail-node" cx={0} cy={0} r={NODE_R} />
            </g>
          ))}

          <circle ref={travelerRef} className="exp-rail-traveler" r="3.6" opacity="0" filter="url(#exp-rail-glow)" />
        </svg>

        <ol
          className="exp-branches"
          data-pointed={pointed !== null ? "true" : undefined}
          onPointerLeave={() => setPointed(null)}
        >
          {EXPERIENCE.map((job, i) => {
            const open = openBranches[i];
            const now = job.end === "Present";
            const yearLabel = now ? job.start : `${job.start} – ${job.end}`;
            return (
              <li
                key={job.company}
                className="exp-branch"
                data-open={open ? "true" : undefined}
                data-pointed={pointed === i ? "true" : undefined}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "touch") setPointed(i);
                }}
              >
                <h3 className="exp-heading">
                  <button
                    type="button"
                    className="exp-leaf"
                    aria-expanded={open}
                    aria-controls={`exp-fold-${i}`}
                    data-sound="tick"
                    data-cursor={open ? "collapse" : "expand"}
                    onClick={() => toggleBranch(i)}
                  >
                    <span className="exp-year" data-node="year">
                      {yearLabel}
                    </span>
                    <span className="exp-post" data-node="post">
                      <span className="exp-name">{job.name}</span>
                      {now && <span className="exp-badge">Now</span>}
                      <span className="exp-label">{job.label}</span>
                    </span>
                  </button>
                </h3>

                <div id={`exp-fold-${i}`} className="fold exp-fold" data-closed={open ? undefined : ""}>
                  <div>
                    <p className="exp-words">
                      {job.words.map((w, k) => (
                        <Word key={k} w={w} />
                      ))}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
