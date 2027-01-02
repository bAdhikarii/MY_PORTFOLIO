import { useEffect, useRef } from "react";

/**
 * Custom mouse pointer, recreated from badhikari.com.np:
 *  - hides the native cursor (html.custom-cursor)
 *  - draws an arrow that follows the pointer with spring physics
 *  - shows a pill label with a contextual phrase ("open link", "say hi", "click", ...)
 *    or a rotating idle greeting ("hi", "namaste", "bikram", ...)
 *  - the pill tilts with horizontal pointer velocity and shrinks slightly while pressed
 * Disabled automatically on touch / coarse-pointer devices.
 */

const GREETINGS = ["hi", "namaste", "bikram", "let's build", "hello world", "Jhapa → world"];
const GREETING_MS = 2200;

/** Arrow + label offset/size constants, taken from the original implementation. */
const SIZE = 31;
const LABEL_TILT = 25;
const PRESS_SCALE = 0.92;

function labelFor(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const explicit = target.closest("[data-cursor]");
  if (explicit) return (explicit as HTMLElement).dataset.cursor || null;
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

/** Under-damped spring step (semi-implicit Euler). */
function step(pos: { x: number; y: number; vx: number; vy: number }, tx: number, ty: number, stiffness: number, damping: number, mass: number, dt: number) {
  const ax = (-stiffness * (pos.x - tx) - damping * pos.vx) / mass;
  const ay = (-stiffness * (pos.y - ty) - damping * pos.vy) / mass;
  pos.vx += ax * dt;
  pos.vy += ay * dt;
  pos.x += pos.vx * dt;
  pos.y += pos.vy * dt;
}

export default function Cursor() {
  const rootRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // Only for fine pointers (mouse / trackpad); touch devices keep native behaviour
    if (!window.matchMedia || window.matchMedia("(pointer: coarse)").matches) return;

    const root = rootRef.current;
    const arrow = arrowRef.current;
    const label = labelRef.current;
    const text = textRef.current;
    if (!root || !arrow || !label || !text) return;

    document.documentElement.classList.add("custom-cursor");

    let visible = false;
    let pressed = false;
    let contextual: string | null = null;
    let greetingIndex = 0;
    let raf = 0;
    let last = performance.now();

    const p = { x: -9999, y: -9999, vx: 0, vy: 0 }; // arrow spring
    const l = { x: -9999, y: -9999, vx: 0, vy: 0 }; // label spring
    let scale = 1;
    let scaleVel = 0;
    let rotate = 0;
    let rotateVel = 0;

    const prev = { x: 0, y: 0, t: 0 };

    const setLabelText = () => {
      // data-cursor="none" hides the pill, for elements that show their own popup
      const hidden = contextual === "none";
      label.style.opacity = hidden ? "0" : "1";
      if (!hidden) text.textContent = contextual ?? GREETINGS[greetingIndex];
    };
    setLabelText();

    const greetingTimer = window.setInterval(() => {
      if (contextual !== null) return;
      greetingIndex = (greetingIndex + 1) % GREETINGS.length;
      setLabelText();
    }, GREETING_MS);

    const onMove = (e: MouseEvent) => {
      const now = performance.now();
      let vx = 0;
      let vy = 0;
      if (prev.t) {
        const dt = Math.max(1, now - prev.t);
        vx = ((e.clientX - prev.x) / dt) * 1000;
        vy = ((e.clientY - prev.y) / dt) * 1000;
      }
      prev.x = e.clientX;
      prev.y = e.clientY;
      prev.t = now;

      // Label tilt follows the sign + speed of the horizontal movement
      const speed = Math.min(1, Math.hypot(vx, vy) / 1500);
      const dir = vx === 0 ? 0 : vx > 0 ? 1 : -1;
      rotateTarget = dir * speed * LABEL_TILT;

      p.x = p.x < -1000 ? e.clientX : p.x;
      p.y = p.y < -1000 ? e.clientY : p.y;
      l.x = l.x < -1000 ? e.clientX : l.x;
      l.y = l.y < -1000 ? e.clientY : l.y;
      pointer.tx = e.clientX;
      pointer.ty = e.clientY;

      // Re-checked on every move so attribute changes (e.g. "more" -> "less" after a click) show immediately
      const next = labelFor(e.target);
      if (next !== contextual) {
        contextual = next;
        setLabelText();
      }
      if (!visible) {
        visible = true;
        root.style.opacity = "1";
      }
    };
    const pointer = { tx: -9999, ty: -9999 };
    let rotateTarget = 0;

    const onDown = () => {
      pressed = true;
    };
    const onUp = () => {
      pressed = false;
    };
    const onEnter = () => {
      visible = true;
      root.style.opacity = "1";
    };
    const onLeave = () => {
      visible = false;
      root.style.opacity = "0";
      prev.t = 0;
      rotateTarget = 0;
      contextual = null;
      setLabelText();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;

      // Frame-rate independent spring sub-stepping for stability
      const steps = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        step(p, pointer.tx, pointer.ty, 380 / 0.6, 32 / 0.6, 1, h);
        step(l, pointer.tx, pointer.ty, 220 / 0.7, 26 / 0.7, 1, h);
        const targetScale = pressed ? PRESS_SCALE : 1;
        const sa = -500 * (scale - targetScale) - 28 * scaleVel;
        scaleVel += sa * h;
        scale += scaleVel * h;
        const ra = -200 * (rotate - rotateTarget) - 24 * rotateVel;
        rotateVel += ra * h;
        rotate += rotateVel * h;
      }

      arrow.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) scale(${scale})`;
      label.style.transform = `translate3d(${l.x + SIZE * 0.9}px, ${l.y + SIZE * 0.2 + 6}px, 0) rotate(${rotate}deg) scale(${scale})`;

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    document.addEventListener("mouseenter", onEnter);
    document.addEventListener("mouseleave", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(greetingTimer);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
      document.removeEventListener("mouseenter", onEnter);
      document.removeEventListener("mouseleave", onLeave);
      document.documentElement.classList.remove("custom-cursor");
      if (visible) root.style.opacity = "0";
    };
  }, []);

  return (
    <div ref={rootRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[10000] opacity-0 transition-opacity duration-150">
      {/* Label pill */}
      <div
        ref={labelRef}
        className="absolute left-0 top-0 select-none whitespace-nowrap rounded-full bg-ink px-[11px] py-[6px] text-[13px] font-semibold leading-[1.1] tracking-[0.01em] text-paper shadow-[0_4px_12px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.08)] will-change-transform"
        style={{ transformOrigin: "0% 50%", transition: "opacity 140ms ease" }}
      >
        <span ref={textRef}>hi</span>
      </div>

      {/* Arrow */}
      <div ref={arrowRef} className="absolute left-0 top-0 will-change-transform" style={{ transformOrigin: "0% 0%", width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg" className="block overflow-visible">
          <path d="M5 3 L23 14 L14 16 L11 24 Z" fill="rgb(var(--ink))" stroke="rgba(0,0,0,0.18)" strokeWidth="0.6" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
