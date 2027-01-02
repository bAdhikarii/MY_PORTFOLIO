import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";

const IDLE_LABELS = ["hi", "namaste", "bikram", "let's build", "hello world", "Jhapa → world"];
const IDLE_MS = 2200;

/** Pick a short label from what sits under the pointer. */
function labelFor(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const custom = target.closest<HTMLElement>("[data-cursor]");
  if (custom) return custom.dataset.cursor || null;
  if (target.closest("input, textarea, [contenteditable='true']")) return "type here";
  const link = target.closest("a");
  if (link) {
    const href = link.getAttribute("href") ?? "";
    if (href.startsWith("mailto:")) return "say hi";
    if (href.startsWith("http")) return "open link";
    return "open";
  }
  if (target.closest("button, [role='button']")) return "click";
  return null;
}

type Props = {
  name?: string;
  color?: string;
  textColor?: string;
  size?: number;
  labelTiltStrength?: number;
  showLabel?: boolean;
  pressScale?: number;
};

export function UserCursor({
  color = "var(--foreground)",
  textColor = "var(--background)",
  size = 31,
  labelTiltStrength = 25,
  showLabel = true,
  pressScale = 0.92,
}: Props) {
  const [coarsePointer, setCoarsePointer] = useState(false);
  const [active, setActive] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [idleIndex, setIdleIndex] = useState(0);
  const label = hoverLabel ?? IDLE_LABELS[idleIndex];

  useEffect(() => {
    if (coarsePointer) return;
    const id = window.setInterval(() => setIdleIndex((i) => (i + 1) % IDLE_LABELS.length), IDLE_MS);
    return () => window.clearInterval(id);
  }, [coarsePointer]);

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setCoarsePointer(!!mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  const arrowSpring = useMemo(() => ({ stiffness: 380, damping: 32, mass: 0.6 }), []);
  const labelSpring = useMemo(() => ({ stiffness: 220, damping: 26, mass: 0.7 }), []);

  const rawX = useMotionValue(-9999);
  const rawY = useMotionValue(-9999);
  const arrowX = useSpring(rawX, arrowSpring);
  const arrowY = useSpring(rawY, arrowSpring);
  const labelBaseX = useSpring(rawX, labelSpring);
  const labelBaseY = useSpring(rawY, labelSpring);
  const rawScale = useMotionValue(1);
  const scale = useSpring(rawScale, { stiffness: 500, damping: 28, mass: 0.5 });
  const rawTilt = useMotionValue(0);
  const tilt = useSpring(rawTilt, { stiffness: 200, damping: 24, mass: 0.6 });
  const last = useRef<{ x: number; y: number; t: number } | null>(null);

  useEffect(() => {
    rawScale.set(pressed ? pressScale : 1);
  }, [pressed, pressScale, rawScale]);

  useEffect(() => {
    if (coarsePointer) return;
    document.documentElement.classList.add("custom-cursor");
    const onMove = (event: MouseEvent) => {
      const { clientX, clientY } = event;
      const now = performance.now();
      let vx = 0;
      let vy = 0;
      const prev = last.current;
      if (prev) {
        const dt = Math.max(1, now - prev.t);
        vx = ((clientX - prev.x) / dt) * 1000;
        vy = ((clientY - prev.y) / dt) * 1000;
      }
      last.current = { x: clientX, y: clientY, t: now };
      rawX.set(clientX);
      rawY.set(clientY);
      const speed = Math.min(1, Math.hypot(vx, vy) / 1500);
      const dir = vx === 0 ? 0 : vx > 0 ? 1 : -1;
      rawTilt.set(dir * speed * labelTiltStrength);
      setHoverLabel(labelFor(event.target));
      setActive(true);
    };
    const onDown = () => setPressed(true);
    const onUp = () => setPressed(false);
    const onEnter = () => setActive(true);
    const onLeave = () => {
      setActive(false);
      last.current = null;
      rawTilt.set(0);
      setHoverLabel(null);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    document.addEventListener("mouseenter", onEnter);
    document.addEventListener("mouseleave", onLeave);
    return () => {
      document.documentElement.classList.remove("custom-cursor");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
      document.removeEventListener("mouseenter", onEnter);
      document.removeEventListener("mouseleave", onLeave);
      setPressed(false);
      setHoverLabel(null);
    };
  }, [coarsePointer, labelTiltStrength, rawX, rawY, rawTilt]);

  const labelOffset = useMemo(() => ({ x: 0.9 * size, y: 0.2 * size + 6 }), [size]);
  const labelX = useTransform(labelBaseX, (v) => v + labelOffset.x);
  const labelY = useTransform(labelBaseY, (v) => v + labelOffset.y);

  if (coarsePointer) return null;

  return (
    <div aria-hidden style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 10000 }}>
      {showLabel && (
        <motion.div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            x: labelX,
            y: labelY,
            rotate: tilt,
            scale,
            background: color,
            borderRadius: 999,
            padding: `${0.18 * size}px ${0.36 * size}px`,
            boxShadow: "0 4px 12px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.08)",
            opacity: active ? 1 : 0,
            transformOrigin: "0% 50%",
            transition: "opacity 140ms ease",
            willChange: "transform, opacity",
            userSelect: "none",
            pointerEvents: "none",
          }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={label}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.14 }}
              style={{
                color: textColor,
                fontSize: Math.max(7, 0.43 * size),
                lineHeight: 1.1,
                fontWeight: 600,
                whiteSpace: "nowrap",
                letterSpacing: 0.1,
              }}
            >
              {label}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      )}
      <motion.div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          x: arrowX,
          y: arrowY,
          scale,
          width: size,
          height: size,
          opacity: active ? 1 : 0,
          transformOrigin: "0% 0%",
          transition: "opacity 140ms ease",
          willChange: "transform, opacity",
          pointerEvents: "none",
        }}
      >
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ display: "block", overflow: "visible" }}>
          <path d="M5 3 L23 14 L14 16 L11 24 Z" fill={color} stroke="rgba(0,0,0,0.18)" strokeWidth={0.6} strokeLinejoin="round" />
        </svg>
      </motion.div>
    </div>
  );
}
