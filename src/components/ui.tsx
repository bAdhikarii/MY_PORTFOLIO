import type { ReactNode, SVGProps } from "react";
import nebiansLogo from "@/assets/nebians-logo.svg";
import nikitAvatar from "@/assets/nikit-hamal.webp";
import { ME } from "@/lib/site";
import { cn } from "@/utils/cn";

/* ----------------------------- class recipes ------------------------------ */

export const TAG_CLASS =
  "focus-visible:ring-ring/50 bg-background border-border text-foreground inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap outline-none transition-colors select-none hover:border-neutral-400 focus-visible:ring-[3px] dark:hover:border-neutral-600";

export const SMALL_TAG_CLASS = cn(TAG_CLASS, "gap-1 px-1 py-0.5");

const BUTTON_BASE =
  "inline-flex items-center justify-center whitespace-nowrap text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]";

const BUTTON_VARIANTS = {
  default: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
  outline:
    "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:border-input dark:hover:bg-input/50",
  ghost: "hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50",
  secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
} as const;

const BUTTON_SIZES = {
  default: "h-9 px-4 py-2 has-[>svg]:px-3 rounded-md gap-2",
  sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
  icon: "size-9 rounded-md",
} as const;

export function buttonVariants({
  variant = "default",
  size = "default",
  className,
}: {
  variant?: keyof typeof BUTTON_VARIANTS;
  size?: keyof typeof BUTTON_SIZES;
  className?: string;
} = {}) {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className);
}

/* ------------------------------ structure --------------------------------- */

export function DashedDivider({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("border-border h-6 w-full shrink-0 border-y border-dashed bg-muted/20", className)}
    />
  );
}

export function SectionHeading({
  id,
  children,
  className,
  right,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
  right?: ReactNode;
}) {
  return (
    <div className={cn("screen-line-bottom relative flex w-full items-center justify-between gap-4 px-6 py-2", className)}>
      <h2 id={id} className="scroll-mt-20 text-xl font-semibold tracking-tight">
        {children}
      </h2>
      {right}
    </div>
  );
}

/* ------------------------------- tooltip ---------------------------------- */

export function Tooltip({
  label,
  children,
  side = "bottom",
  className,
}: {
  label: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom";
  className?: string;
}) {
  return (
    <span className={cn("group/tip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "bg-primary text-primary-foreground pointer-events-none absolute left-1/2 z-50 w-max max-w-56 -translate-x-1/2 rounded-md px-3 py-1.5 text-xs text-balance opacity-0 shadow-sm transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100",
          side === "bottom" ? "top-[calc(100%+6px)]" : "bottom-[calc(100%+6px)]",
        )}
      >
        {label}
        <span
          className={cn(
            "bg-primary absolute left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px]",
            side === "bottom" ? "-top-1" : "-bottom-1",
          )}
        />
      </span>
    </span>
  );
}

/* ------------------------------ brand icons -------------------------------- */

export function GithubIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 496 512" fill="currentColor" aria-hidden {...props}>
      <path d="M165.9 397.4c0 2-2.3 3.6-5.2 3.6-3.3.3-5.6-1.3-5.6-3.6 0-2 2.3-3.6 5.2-3.6 3-.3 5.6 1.3 5.6 3.6zm-31.1-4.5c-.7 2 1.3 4.3 4.3 4.9 2.6 1 5.6 0 6.2-2s-1.3-4.3-4.3-5.2c-2.6-.7-5.5.3-6.2 2.3zm44.2-1.7c-2.9.7-4.9 2.6-4.6 4.9.3 2 2.9 3.3 5.9 2.6 2.9-.7 4.9-2.6 4.6-4.6-.3-1.9-3-3.2-5.9-2.9zM244.8 8C106.1 8 0 113.3 0 252c0 110.9 69.8 205.8 169.5 239.2 12.8 2.3 17.3-5.6 17.3-12.1 0-6.2-.3-40.4-.3-61.4 0 0-70 15-84.7-29.8 0 0-11.4-29.1-27.8-36.6 0 0-22.9-15.7 1.6-15.4 0 0 24.9 2 38.6 25.8 21.9 38.6 58.6 27.5 72.9 20.9 2.3-16 8.8-27.1 16-33.7-55.9-6.2-112.3-14.3-112.3-110.5 0-27.5 7.6-41.3 23.6-58.9-2.6-6.5-11.1-33.3 2.6-67.9 20.9-6.5 69 27 69 27 20-5.6 41.5-8.5 62.8-8.5s42.8 2.9 62.8 8.5c0 0 48.1-33.6 69-27 13.7 34.7 5.2 61.4 2.6 67.9 16 17.7 25.8 31.5 25.8 58.9 0 96.5-58.9 104.2-114.8 110.5 9.2 7.9 17 22.9 17 46.4 0 33.7-.3 75.4-.3 83.6 0 6.5 4.6 14.4 17.3 12.1C428.2 457.8 496 362.9 496 252 496 113.3 383.5 8 244.8 8zM97.2 352.9c-1.3 1-1 3.3.7 5.2 1.6 1.6 3.9 2.3 5.2 1 1.3-1 1-3.3-.7-5.2-1.6-1.6-3.9-2.3-5.2-1zm-10.8-8.1c-.7 1.3.3 2.9 2.3 3.9 1.6 1 3.6.7 4.3-.7.7-1.3-.3-2.9-2.3-3.9-2-.6-3.6-.3-4.3.7zm32.4 35.6c-1.6 1.3-1 4.3 1.3 6.2 2.3 2.3 5.2 2.6 6.5 1 1.3-1.3.7-4.3-1.3-6.2-2.2-2.3-5.2-2.6-6.5-1zm-11.4-14.7c-1.6 1-1.6 3.6 0 5.9 1.6 2.3 4.3 3.3 5.6 2.3 1.6-1.3 1.6-3.9 0-6.2-1.4-2.3-4-3.3-5.6-2z" />
    </svg>
  );
}

export const NIKIT_URL = "https://nikit.is-a.dev/";

const BRAND_INLINE_CLASS = "inline-flex items-center gap-1 align-baseline font-medium text-neutral-950 dark:text-neutral-100";

/** Consica Labs name with its logo, inline in text. Adds a link when href is given. */
export function ConsicaName({ href, className }: { href?: string; className?: string }) {
  const content = (
    <>
      <ConsicaLogo className="size-[1.05em] shrink-0 self-center" aria-hidden />
      <span>Consica Labs</span>
    </>
  );
  const cls = cn(BRAND_INLINE_CLASS, className);
  if (!href) return <span className={cls}>{content}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn(cls, "underline underline-offset-2")}>
      {content}
    </a>
  );
}

export const NEBIANS_URL = "https://nebians.consica.com.np/";

/** NEBians name with its logo, inline in text. */
export function NebiansName({ className }: { className?: string }) {
  return (
    <a
      href={NEBIANS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(BRAND_INLINE_CLASS, "gap-1 underline underline-offset-2", className)}
    >
      <img
        src={nebiansLogo}
        alt=""
        width={16}
        height={16}
        loading="lazy"
        decoding="async"
        className="size-[1.15em] shrink-0 self-center rounded-[0.25em] object-cover"
      />
      <span>NEBians</span>
    </a>
  );
}

/** Nikit Hamal's name as a link, with his profile photo before it. */
export function NikitLink({ className }: { className?: string }) {
  return (
    <a
      href={NIKIT_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(BRAND_INLINE_CLASS, "underline underline-offset-2", className)}
    >
      <img
        src={nikitAvatar}
        alt=""
        width={16}
        height={16}
        loading="lazy"
        decoding="async"
        className="size-[1.15em] shrink-0 self-center rounded-full object-cover"
      />
      <span>Nikit Hamal</span>
    </a>
  );
}

const BRAND_RE = /(Consica Labs|Nikit Hamal)/g;

/** Add logo and links to brand and person names inside a plain text string. */
export function withBrands(text: string): ReactNode {
  return text.split(BRAND_RE).map((part, i) => {
    if (part === "Consica Labs") return <ConsicaName key={i} href={ME.website} />;
    if (part === "Nikit Hamal") return <NikitLink key={i} />;
    return part;
  });
}

/** Consica Labs company mark. Uses currentColor so it follows the theme. */
export function ConsicaLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 150" fill="currentColor" aria-hidden {...props}>
      <path d="m83.4 148.9c-5.8 0.4-9.3 0.1-9.4 0.1-39.8-1.1-71.2-33-71.2-73.5 0-39.7 33-74.6 74.2-74.3 2 0 3.9 0.1 5.9 0.3l0.5 0.1v31.8c-2.1-0.3-4.3-0.5-6.8-0.5-21.6 0-42.4 16.9-42.4 42.6 0 21.2 16.7 42.2 42.2 42.2h71v31.3h-64v-0.1z" />
      <path d="m90 1.6v59.9c0 19.6 15.2 43.1 43.7 43.1h13.6v-29.4h-13.2c-8.2 0-14-6-14-13.3v-60.3h-30.1z" />
      <path d="m83.4 54.5c-1.8-0.6-3.7-1.1-6.8-1.1-10.7 0-21.3 8.6-21.3 21.8 0 9.2 7.1 21 21.3 21 8.1 0 12.6-3.5 15.9-6.6-4.8-6.7-9.1-15.5-9.1-27.2v-7.9z" />
    </svg>
  );
}

export function FacebookIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047v-2.66c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.235 2.686.235v2.971H15.83c-1.491 0-1.956.93-1.956 1.886v2.265h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
    </svg>
  );
}

export function XIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function LinkedinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z" />
    </svg>
  );
}

/** Monogram used in the floating nav. */
export function Monogram({ className }: { className?: string }) {
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" className={cn("rounded-xl bg-background shadow-sm", className)} aria-hidden="true">
      <text x="22" y="31" textAnchor="middle" fontSize="26" fontWeight="700" className="fill-blue-700! dark:fill-sky-400!">
        B
      </text>
    </svg>
  );
}
