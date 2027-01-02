import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { IconType } from "react-icons";
import { LuArrowUpRight, LuAtom, LuBot, LuCheck, LuSigma, LuX } from "react-icons/lu";
import { JOURNEY, JOURNEY_DONE, JOURNEY_TOTAL, type LaneId, type StopId, type StopStatus } from "../data/journey";
import avatar from "../assets/bikram.jpg";

/**
 * "From classroom to Consica Labs": a subway-style timeline.
 *   · the lines draw themselves slowly, left to right, the first time the map is in view
 *   · hovering (or focusing) a station shows a small popup
 *   · clicking a station expands a section under the map with the full story
 *   · scrolling back up folds that section away, leaving the complete map
 */

type P = [number, number, boolean?];

/** Polyline → SVG path with rounded bends. A point flagged `true` stays sharp (used at junctions). */
function roundedPath(pts: P[], t = 46) {
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy, sharp] = pts[i];
    const [nx, ny] = pts[i + 1];
    if (sharp) {
      d += ` L ${cx} ${cy}`;
      continue;
    }
    const l1 = Math.hypot(cx - px, cy - py);
    const l2 = Math.hypot(nx - cx, ny - cy);
    const r1 = Math.min(t, l1 / 2);
    const r2 = Math.min(t, l2 / 2);
    const ax = cx + ((px - cx) / l1) * r1;
    const ay = cy + ((py - cy) / l1) * r1;
    const bx = cx + ((nx - cx) / l2) * r2;
    const by = cy + ((ny - cy) / l2) * r2;
    d += ` L ${ax.toFixed(1)} ${ay.toFixed(1)} Q ${cx} ${cy} ${bx.toFixed(1)} ${by.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}

/* ------------------------------------------------------------------
   Geometry (viewBox units)
------------------------------------------------------------------- */
const VIEW = { x: -95, y: 172, w: 1770, h: 690 };
const ROW = { teal: 286, orange: 441, blue: 597, slate: 753 };
const X0 = -17; // first column (the developer lane starts one column early)
const X_END = 1583; // "Live"

/* ------------------------------------------------------------------
   Timing: one steady front moves across the map, so every line and every
   station is scheduled from its x position. Lower SPEED = slower animation.
------------------------------------------------------------------- */
const SPEED = 280; // viewBox units per second (the whole map takes about 6 s)
const START = 0.25; // seconds before the first line starts
const at = (x: number) => START + (x - X0) / SPEED;
const sec = (n: number) => `${n.toFixed(2)}s`;

interface Line {
  lane: LaneId;
  d: string;
  from: number;
  to: number;
  faded?: boolean;
  /** Overrides for lines that do not travel left to right */
  delay?: number;
  duration?: number;
}

const LINES: Line[] = [
  // Faded links to what comes next
  { lane: "educator", d: `M 1288 ${ROW.orange} H ${X_END}`, from: 1288, to: X_END, faded: true },
  { lane: "developer", d: `M 1316 376 L 1383 ${ROW.orange}`, from: 1316, to: 1383, faded: true },
  { lane: "maker", d: `M 1383 ${ROW.blue} V ${ROW.orange}`, from: 1383, to: 1383, faded: true, delay: at(1383), duration: 0.5 },
  // Maker: branches off at Expo
  {
    lane: "maker",
    d: roundedPath([
      [783, ROW.blue],
      [939, ROW.slate],
      [1227, ROW.slate],
      [1383, ROW.blue],
    ]),
    from: 783,
    to: 1383,
  },
  // Co-Founder: leaves the junction, runs low, rejoins at Sakhiya
  {
    lane: "cofounder",
    d: roundedPath([
      [583, ROW.orange],
      [739, ROW.blue],
      [1027, ROW.blue],
      [1183, ROW.orange],
    ]),
    from: 583,
    to: 1183,
  },
  // Educator: the main line
  { lane: "educator", d: `M 183 ${ROW.orange} H 1288`, from: 183, to: 1288 },
  // Developer: dives into the Co-founded junction, then rises again
  {
    lane: "developer",
    d: roundedPath([
      [X0, ROW.teal],
      [428, ROW.teal],
      [583, ROW.orange, true],
      [738, ROW.teal],
      [1226, ROW.teal],
      [1316, 376],
    ]),
    from: X0,
    to: 1316,
  },
];

type Kind = "ring" | "junction" | "icon" | "avatar" | "end";
type LabelPos = "above" | "below" | "belowLeft" | "right" | "rightBelow" | "none";

interface Slot {
  id: StopId;
  x: number;
  y: number;
  kind: Kind;
  label: LabelPos;
  icon?: IconType;
}

/** Listed left to right inside each lane, which is also the keyboard tab order. */
const LAYOUT: Slot[] = [
  // Developer
  { id: "html", x: -17, y: ROW.teal, kind: "ring", label: "above" },
  { id: "javascript", x: 183, y: ROW.teal, kind: "ring", label: "above" },
  { id: "webDev", x: 383, y: ROW.teal, kind: "ring", label: "above" },
  { id: "appDev", x: 783, y: ROW.teal, kind: "ring", label: "above" },
  { id: "consicaAi", x: 983, y: ROW.teal, kind: "ring", label: "above" },
  { id: "studyOs", x: 1183, y: ROW.teal, kind: "ring", label: "above" },
  { id: "scienceEngine", x: 1316, y: 376, kind: "icon", label: "none", icon: LuAtom },
  // Educator
  { id: "classroom", x: 183, y: ROW.orange, kind: "ring", label: "above" },
  { id: "years", x: 383, y: ROW.orange, kind: "ring", label: "above" },
  { id: "cofounded", x: 583, y: ROW.orange, kind: "junction", label: "belowLeft" },
  { id: "angelica", x: 783, y: ROW.orange, kind: "ring", label: "above" },
  { id: "oasis", x: 983, y: ROW.orange, kind: "ring", label: "above" },
  { id: "sakhiya", x: 1183, y: ROW.orange, kind: "junction", label: "above" },
  { id: "mathStudio", x: 1288, y: ROW.orange, kind: "icon", label: "none", icon: LuSigma },
  // Co-Founder
  { id: "expo", x: 783, y: ROW.blue, kind: "junction", label: "above" },
  { id: "nebians", x: 983, y: ROW.blue, kind: "ring", label: "above" },
  // Maker
  { id: "esp32", x: 983, y: ROW.slate, kind: "ring", label: "below" },
  { id: "arduino", x: 1183, y: ROW.slate, kind: "ring", label: "below" },
  { id: "robotics", x: 1383, y: ROW.blue, kind: "icon", label: "right", icon: LuBot },
  // What comes next
  { id: "launch", x: 1383, y: ROW.orange, kind: "avatar", label: "rightBelow" },
  { id: "live", x: X_END, y: ROW.orange, kind: "end", label: "above" },
];

const LABEL_GAP = 62;

/** Visible radius of each kind of station, used to place the popup and the selection halo. */
const RADIUS: Record<Kind, number> = { ring: 17, junction: 22, icon: 34, avatar: 41, end: 17 };

const LANE_CLASS: Record<LaneId, string> = {
  educator: "jn-orange",
  cofounder: "jn-blue",
  maker: "jn-slate",
  developer: "jn-teal",
};

const STATUS_TEXT: Record<StopStatus, string> = { done: "Done", active: "In progress", pending: "Up next" };

const laneName = (id: LaneId) => JOURNEY.lanes.find((l) => l.id === id)?.name ?? "";

/* ------------------------------------------------------------------
   Pieces
------------------------------------------------------------------- */
function Spinner() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="jn-spinner size-4"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1="12" y1="2.5" x2="12" y2={i % 2 ? "6" : "7.5"} transform={`rotate(${i * 45} 12 12)`} opacity={0.2 + i * 0.11} />
      ))}
    </svg>
  );
}

interface StationProps {
  slot: Slot;
  clipId: string;
  panelId: string;
  selected: boolean;
  onShow: (slot: Slot) => void;
  onHide: () => void;
  onToggle: (id: StopId) => void;
}

function Station({ slot, clipId, panelId, selected, onShow, onHide, onToggle }: StationProps) {
  const info = JOURNEY.stops[slot.id];
  const { x, y, kind } = slot;
  const pending = info.status === "pending";

  let label: { x: number; y: number; anchor: "middle" | "start" | "end" } | null = null;
  if (slot.label === "above") label = { x, y: y - LABEL_GAP, anchor: "middle" };
  else if (slot.label === "below") label = { x, y: y + LABEL_GAP, anchor: "middle" };
  // Tucked under-left so the label never touches the lane that leaves the station diagonally
  else if (slot.label === "belowLeft") label = { x: x + 24, y: y + LABEL_GAP, anchor: "end" };
  else if (slot.label === "right") label = { x: x + 52, y, anchor: "start" };
  else if (slot.label === "rightBelow") label = { x: x + 47, y: y + 48, anchor: "start" };

  return (
    <g
      className={`jn-stop ${LANE_CLASS[info.lane]} ${pending ? "jn-pending" : ""}`}
      style={{ "--d": sec(at(x)) } as CSSProperties}
      role="button"
      tabIndex={0}
      aria-expanded={selected}
      aria-controls={panelId}
      aria-label={[info.title, info.period, STATUS_TEXT[info.status]].filter(Boolean).join(", ")}
      data-station={slot.id}
      data-sound="tick"
      // The popup replaces the pointer's own label while a station is hovered
      data-cursor={selected ? "close" : "none"}
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch" && !selected) onShow(slot);
      }}
      onPointerLeave={onHide}
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible") && !selected) onShow(slot);
      }}
      onBlur={onHide}
      onClick={() => onToggle(slot.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle(slot.id);
        }
      }}
    >
      {/* Larger invisible target, so small rings are easy to hit */}
      {kind !== "icon" && <circle className="jn-hit" cx={x} cy={y} r={Math.max(40, RADIUS[kind])} />}

      {/* Selection / focus halo */}
      {kind === "icon" ? (
        <rect className="jn-halo" x={x - 43} y={y - 43} width={86} height={86} rx={26} />
      ) : (
        <circle className="jn-halo" cx={x} cy={y} r={RADIUS[kind] + 13} />
      )}

      {(kind === "ring" || kind === "end") && (
        <circle className={`jn-mark jn-ring ${kind === "end" ? "jn-end" : ""}`} cx={x} cy={y} r={14} />
      )}

      {kind === "junction" && <circle className="jn-mark jn-junction" cx={x} cy={y} r={19} />}

      {kind === "icon" && slot.icon && (
        <g className="jn-mark">
          <rect className="jn-tile" x={x - 31} y={y - 31} width={62} height={62} rx={16} />
          <slot.icon x={x - 19} y={y - 19} size={38} strokeWidth={1.8} className="jn-glyph" aria-hidden="true" />
        </g>
      )}

      {kind === "avatar" && (
        <g className="jn-mark">
          <circle className="jn-avatar-bg" cx={x} cy={y} r={40} />
          <clipPath id={clipId}>
            <circle cx={x} cy={y} r={36} />
          </clipPath>
          <image
            href={avatar}
            x={x - 36}
            y={y - 36}
            width={72}
            height={72}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${clipId})`}
          />
        </g>
      )}

      {label && (
        <text
          className={`jn-label ${pending ? "jn-label-faded" : ""}`}
          x={label.x}
          y={label.y}
          textAnchor={label.anchor}
          dominantBaseline="central"
        >
          {info.label}
        </text>
      )}
    </g>
  );
}

interface Tip {
  id: StopId;
  /** Popup centre and arrow position, relative to the map wrapper */
  x: number;
  arrow: number;
  y: number;
  below: boolean;
}

const TIP_W = 248;
const TIP_ROOM = 170; // space the popup needs above a station before it flips below

/* ------------------------------------------------------------------
   Main component
------------------------------------------------------------------- */
export default function JourneyMap() {
  const rootRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const foldRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");
  const clipId = `${uid}-photo`;
  const panelId = `${uid}-detail`;

  const [tip, setTip] = useState<Tip | null>(null);
  const [openId, setOpenId] = useState<StopId | null>(null);
  // Keeps the last story rendered while the section folds away
  const [shownId, setShownId] = useState<StopId | null>(null);

  // Armed → In: hide everything, then draw the map the first time it scrolls into view.
  // With reduced motion the map simply stays fully visible.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.state = "armed";
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const map = mapRef.current;
    if (!root || !map || root.dataset.state !== "armed") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          root.dataset.state = "in";
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(map);
    return () => io.disconnect();
  }, []);

  const showTip = useCallback((slot: Slot) => {
    const map = mapRef.current?.getBoundingClientRect();
    const svg = svgRef.current?.getBoundingClientRect();
    if (!map || !svg) return;
    const k = svg.width / VIEW.w;
    const cx = svg.left + (slot.x - VIEW.x) * k;
    const cy = svg.top + (slot.y - VIEW.y) * k;
    const gap = RADIUS[slot.kind] * k + 12;
    const below = cy - gap < TIP_ROOM;
    const half = Math.min(TIP_W, map.width) / 2;
    const x = Math.min(Math.max(cx - map.left, half), map.width - half);
    setTip({ id: slot.id, x, arrow: cx - map.left - x, y: cy - map.top + (below ? gap : -gap), below });
  }, []);

  const hideTip = useCallback(() => setTip(null), []);

  const toggle = useCallback((id: StopId) => {
    setTip(null);
    setShownId(id);
    setOpenId((current) => (current === id ? null : id));
  }, []);

  const close = useCallback(() => setOpenId(null), []);

  // After opening, bring the story into view without pushing the map off the screen
  useEffect(() => {
    if (!openId) return;
    const frame = requestAnimationFrame(() => {
      const fold = foldRef.current;
      const content = contentRef.current;
      const map = mapRef.current;
      if (!fold || !content || !map) return;
      const bottom = fold.getBoundingClientRect().top + content.offsetHeight;
      const overflow = bottom + 24 - window.innerHeight;
      const room = map.getBoundingClientRect().top - 16;
      const by = Math.min(overflow, room);
      if (by <= 0) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: by, behavior: reduce ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [openId]);

  // Scrolling back up (once the map is in view again) returns to the plain, complete timeline
  useEffect(() => {
    if (!openId) return;
    let last = window.scrollY;
    let up = 0;
    const onScroll = () => {
      const y = window.scrollY;
      up = y < last ? up + (last - y) : 0;
      last = y;
      const top = mapRef.current?.getBoundingClientRect().top ?? -1;
      if (up > 60 && top > 0) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("keydown", onKey);
    };
  }, [openId, close]);

  const tipInfo = tip ? JOURNEY.stops[tip.id] : null;
  const shown = shownId ? JOURNEY.stops[shownId] : null;

  return (
    <div ref={rootRef} className="journey">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-6 pt-10">
        <h2 className="text-xl font-semibold tracking-tight">{JOURNEY.title}</h2>
        <p className="flex items-center gap-2 text-sm text-dim">
          <Spinner />
          {JOURNEY_DONE} of {JOURNEY_TOTAL} milestones
        </p>
      </div>

      <div ref={mapRef} className="relative">
        {/* Scrolls sideways on narrow screens instead of shrinking the text */}
        <div className="custom-scroll -mx-4 px-4 md:mx-0 md:px-0" onScroll={hideTip}>
          <svg
            ref={svgRef}
            viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
            className="block h-auto w-full min-w-[640px]"
            role="group"
            aria-label="Timeline. Select a station to read more about it."
          >
            {LINES.map((line, i) => (
              <path
                key={i}
                className={`jn-line ${LANE_CLASS[line.lane]} ${line.faded ? "jn-faded" : ""}`}
                d={line.d}
                pathLength={1}
                style={
                  {
                    "--d": sec(line.delay ?? at(line.from)),
                    "--t": sec(line.duration ?? (line.to - line.from) / SPEED),
                  } as CSSProperties
                }
              />
            ))}

            {LAYOUT.map((slot) => (
              <Station
                key={slot.id}
                slot={slot}
                clipId={clipId}
                panelId={panelId}
                selected={openId === slot.id}
                onShow={showTip}
                onHide={hideTip}
                onToggle={toggle}
              />
            ))}

            {/* Soft pulse on work in progress. Drawn last so the labels below stay crisp. */}
            {LAYOUT.filter((s) => s.kind === "icon").map((s) => (
              <rect
                key={s.id}
                className={`jn-pulse ${LANE_CLASS[JOURNEY.stops[s.id].lane]}`}
                x={s.x - 32}
                y={s.y - 32}
                width={64}
                height={64}
                rx={17}
                style={{ "--d": sec(at(s.x) + 0.7) } as CSSProperties}
              />
            ))}
          </svg>
        </div>

        {/* Hover popup */}
        {tip && tipInfo && (
          <div
            className="pointer-events-none absolute z-20"
            style={{
              left: tip.x,
              top: tip.y,
              width: TIP_W,
              maxWidth: "100%",
              transform: `translate(-50%, ${tip.below ? "0" : "-100%"})`,
            }}
          >
            <div
              key={tip.id}
              role="tooltip"
              className={`jn-tip ${LANE_CLASS[tipInfo.lane]} ${tip.below ? "jn-tip-below" : ""}`}
              style={{ "--arrow": `${tip.arrow}px` } as CSSProperties}
            >
              <p className="flex items-center justify-between gap-3 text-xs text-dim">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="jn-dot" />
                  {laneName(tipInfo.lane)}
                </span>
                <span>{tipInfo.period ?? STATUS_TEXT[tipInfo.status]}</span>
              </p>
              <p className="mt-1.5 text-sm font-semibold leading-snug text-ink">{tipInfo.title}</p>
              <p className="mt-1 text-[13px] leading-snug text-dim">{tipInfo.summary}</p>
              <p className="mt-2 text-xs font-medium text-ink">Click to read more</p>
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {JOURNEY.lanes.map((lane) => (
          <li key={lane.id} className={`flex items-center gap-2 ${LANE_CLASS[lane.id]}`}>
            <span aria-hidden="true" className="jn-dash" />
            {lane.name}
          </li>
        ))}
      </ul>

      {/* Expanded story for the selected station */}
      <div ref={foldRef} id={panelId} className="fold" data-closed={openId ? undefined : ""} aria-live="polite">
        <div>
          <div ref={contentRef}>
            {shown && (
              <article key={shownId} className={`note-in pt-7 ${LANE_CLASS[shown.lane]}`}>
                <div className="flex items-start justify-between gap-4 border-t border-line pt-6">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-dim">
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="jn-dash" />
                        {laneName(shown.lane)}
                      </span>
                      {shown.period && <span>{shown.period}</span>}
                      {shown.status === "active" && <span>{STATUS_TEXT.active}</span>}
                    </p>
                    <h3 className="mt-2 text-lg font-semibold leading-snug tracking-tight">{shown.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={close}
                    aria-label="Close details"
                    data-sound="tick"
                    data-cursor="close"
                    className="-mr-1.5 -mt-1 grid size-8 shrink-0 place-items-center rounded-md text-dim transition-colors hover:bg-panel hover:text-ink"
                  >
                    <LuX className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-3 max-w-[62ch] space-y-3 leading-7 text-ink/85">
                  {shown.body.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                </div>

                {shown.points && (
                  <ul className="mt-4 max-w-[62ch] space-y-2">
                    {shown.points.map((point) => (
                      <li key={point} className="flex gap-2.5 text-[15px] leading-relaxed text-ink/85">
                        <LuCheck className="jn-check mt-1 size-4 shrink-0" aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                )}

                {shown.links && (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {shown.links.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-sound="tick"
                        className="chip"
                      >
                        {link.label}
                        <LuArrowUpRight className="size-4" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}
              </article>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
