import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ME, RAIL_SECTIONS } from "@/lib/site";
import { useReducedMotion } from "@/components/providers";
import { cn } from "@/utils/cn";

/* ------------------------------ Section rail ------------------------------ */

export function SectionRail() {
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 64rem)");
    const elements = RAIL_SECTIONS.map(([id]) => document.getElementById(id));
    let raf = 0;
    const measure = () => {
      raf = 0;
      let index = 0;
      elements.forEach((el, i) => {
        if (el && el.getBoundingClientRect().top <= 0.4 * window.innerHeight) index = i;
      });
      const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      setActive(atBottom ? RAIL_SECTIONS.length - 1 : index);
    };
    const schedule = () => {
      if (mq.matches && !raf) raf = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <nav
      aria-label="On this page"
      className="fixed top-1/2 left-0 z-30 hidden -translate-y-1/2 flex-col lg:flex [@media(max-height:420px)]:!hidden"
      onMouseLeave={() => setHovered(null)}
      onBlur={() => setHovered(null)}
    >
      {RAIL_SECTIONS.map(([id, label], i) => {
        const distance = Math.abs((hovered ?? active) - i);
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === i ? "location" : undefined}
            onMouseEnter={() => setHovered(i)}
            onFocus={() => setHovered(i)}
            className="group text-foreground/30 hover:text-foreground focus-visible:text-foreground aria-current:text-foreground relative flex h-3 w-14 items-center"
          >
            <span
              aria-hidden
              className="h-[1.5px] rounded-r-full bg-current transition-[width,color] duration-300 ease-out"
              style={{ width: [56, 44, 36][distance] ?? 28 }}
            />
            <span className="bg-foreground text-background pointer-events-none absolute left-full ml-2 rounded-md px-2 py-1 text-xs whitespace-nowrap opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              {label}
            </span>
          </a>
        );
      })}
    </nav>
  );
}

/* ------------------------------ Avatar switch ----------------------------- */

export function AvatarSwitch() {
  const [photo, setPhoto] = useState(false);
  return (
    <div className="flex w-fit flex-col items-center gap-2">
      <div className="border-border w-fit rounded-[8px] border p-[2.7px] dark:border-neutral-700">
        <div className="border-border relative box-border size-12 overflow-hidden rounded-[7px] border bg-neutral-200 p-0.5 select-none sm:size-17 dark:bg-neutral-800">
          <img
            src={ME.avatar}
            aria-hidden={photo}
            alt={`${ME.name} - ${ME.title}`}
            width={120}
            height={120}
            className={cn("box-border size-full scale-110 rounded-[5px] object-cover transition-opacity duration-300", photo && "opacity-0")}
          />
          <img
            src={ME.avatarPhoto}
            alt={`${ME.name} - portrait`}
            width={120}
            height={120}
            aria-hidden={!photo}
            className={cn(
              "absolute inset-1 box-border size-[calc(100%-0.5rem)] rounded-[5px] object-cover transition-opacity duration-300",
              photo ? "opacity-100" : "opacity-0",
            )}
          />
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={photo}
        aria-label="Switch profile image"
        onClick={() => setPhoto((v) => !v)}
        className={cn(
          "focus-visible:ring-ring/50 relative h-[18px] w-8 shrink-0 cursor-pointer rounded-full border transition-colors outline-none focus-visible:ring-[3px]",
          photo ? "border-transparent bg-neutral-800 dark:bg-neutral-200" : "border-border bg-neutral-200 dark:bg-neutral-800",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "absolute top-1/2 size-3 -translate-y-1/2 rounded-full bg-white shadow-sm transition-[left] duration-200 dark:bg-neutral-900",
            photo ? "left-[15px]" : "left-[2px]",
          )}
        />
      </button>
    </div>
  );
}

/* -------------------------------- Role cycle ------------------------------ */

function WordCycle({
  items,
  holdMs = 2200,
  className,
  boxClassName = "h-5",
  srText,
}: {
  items: string[];
  holdMs?: number;
  className?: string;
  boxClassName?: string;
  srText?: string;
}) {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (items.length < 2 || reduced) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % items.length), holdMs);
    return () => window.clearInterval(id);
  }, [items.length, holdMs, reduced]);

  const longest = useMemo(() => items.reduce((a, b) => (b.length > a.length ? b : a), ""), [items]);
  const current = items[index];

  return (
    <span className={className} aria-live="off">
      <span className="sr-only">{srText ?? items.join(" · ")}</span>
      <span aria-hidden className={cn("relative isolate inline-block overflow-hidden align-bottom [clip-path:inset(0)]", boxClassName)}>
        <span className="invisible block whitespace-nowrap">{longest}</span>
        <AnimatePresence initial={false}>
          <motion.span
            key={current}
            className="absolute inset-0 flex items-center whitespace-nowrap"
            initial={reduced ? { opacity: 0 } : { y: "100%" }}
            animate={reduced ? { opacity: 1 } : { y: "0%" }}
            exit={reduced ? { opacity: 0 } : { y: "-100%" }}
            transition={reduced ? { duration: 0.2 } : { type: "spring", stiffness: 220, damping: 30, mass: 0.9 }}
          >
            {current}
          </motion.span>
        </AnimatePresence>
      </span>
    </span>
  );
}

export function RoleCycle({ roles }: { roles: string[] }) {
  return <WordCycle items={roles} holdMs={2600} boxClassName="h-6 md:h-7" srText={roles.join(" · ")} />;
}

/* -------------------------------- Side note ------------------------------- */

export function SideNote({ side, children }: { side: "left" | "right"; children: React.ReactNode }) {
  return (
    <aside data-side={side} className="handwritten side-note">
      <span className="side-note-text">{children}</span>
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 72 52"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="side-note-arrow"
      >
        <path d="M12 4C8 22 24 41 59 38M50 30C53 34 57 37 61 38C57 40 53 42 49 46" />
      </svg>
    </aside>
  );
}
