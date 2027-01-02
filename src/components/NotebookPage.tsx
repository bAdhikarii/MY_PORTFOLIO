import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  LuArrowLeft,
  LuBookOpen,
  LuCheck,
  LuCode,
  LuExternalLink,
  LuGithub,
  LuLightbulb,
  LuListChecks,
  LuMail,
  LuMapPin,
  LuPlay,
  LuUser,
} from "react-icons/lu";
import { DEVELOPER, NOTEBOOK_BOOKS as BOOKS } from "../data/notebook";
import Sky from "./Sky";
import { ConsicaMark } from "./icons";
import avatar from "../assets/bikram.jpg";

/**
 * Notebook page — a bookshelf of Bikram's projects (spine → cover interaction ported
 * from badhikari.com.np) plus a project-notes panel for the selected book:
 * About the project · Features · How to use · Idea behind it · About the developer.
 */

/** Decorative cover art — 12 rotated squares, varied per book index. */
function CoverArt({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 120 72" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
      {Array.from({ length: 12 }, (_, o) => (
        <rect
          key={o}
          x={5 + 5 * o}
          y={11}
          width="50"
          height="50"
          rx={index % 3 === 1 ? 25 : 2}
          transform={`rotate(${(o - 5) * (index + 1) * 2} ${30 + 5 * o} 36)`}
        />
      ))}
    </svg>
  );
}

/** Keep the selected book visible when the row scrolls horizontally. */
function scrollToBook(el: HTMLElement) {
  const row = el.parentElement;
  if (!row) return;
  const left = el.offsetLeft - row.scrollLeft;
  const right = left + el.offsetWidth;
  if (left < 0 || right > row.clientWidth) {
    row.scrollBy({ left: left - (row.clientWidth - el.offsetWidth) / 2, behavior: "auto" });
  }
}

/** Mono uppercase section label with a small line icon. */
function Label({ icon: Icon, children }: { icon: typeof LuBookOpen; children: ReactNode }) {
  return (
    <h3 className="flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-wider text-dim">
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </h3>
  );
}

const DEVELOPER_ICON = {
  github: LuGithub,
  email: LuMail,
  consica: ConsicaMark,
} as const;

interface Props {
  dark: boolean;
  calm: boolean;
}

export default function NotebookPage({ dark, calm }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const bookRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastHoverRef = useRef<number | null>(null);

  const book = selected === null ? null : BOOKS[selected];

  // Close on Escape or on a click outside the shelf
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) setSelected(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, []);

  // Reveal the cover immediately for keyboard / reduced-motion users (no hover needed)
  useEffect(() => {
    if (selected === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const el = bookRefs.current[selected];
      if (el) scrollToBook(el);
    }
  }, [selected]);

  // Roving-tabindex arrow navigation across the shelf
  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = index;
    switch (e.key) {
      case "ArrowRight":
        next = (index + 1) % BOOKS.length;
        break;
      case "ArrowLeft":
        next = (index + BOOKS.length - 1) % BOOKS.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = BOOKS.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    bookRefs.current[next]?.focus();
  };

  // On mouse devices, simply moving the pointer over a book opens it (hover to browse)
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, index: number) => {
      if (e.pointerType !== "mouse" || selected === index) return;
      lastHoverRef.current = index;
      setSelected(index);
    },
    [selected],
  );

  return (
    <section className="notebook-page pt-4" aria-labelledby="notebook-title">
      <Sky dark={dark} calm={calm} className="h-32 rounded-lg border-b border-line sm:h-40" />

      <div className="reveal pb-2 pt-5 [--d:.05s]">
        <a href="#/" data-sound="tick" data-cursor="back home" className="chip">
          <LuArrowLeft className="size-4" aria-hidden="true" />
          Back
        </a>

        <p className="mt-9 font-mono text-xs uppercase tracking-wider text-dim">Notebook</p>
        <h1 id="notebook-title" className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
          The bookshelf
        </h1>
        <p className="mt-3 max-w-xl leading-7 text-ink/85">
          Selected software, AI and hardware projects I&apos;ve built, lined up like books on a shelf. Hover or pick one to open its cover.
        </p>
      </div>

      <div className="border-t border-line pb-12 pt-6">
        <div ref={rootRef} role="group" aria-label="Bookshelf" className="bookshelf reveal [--d:.15s]">
          <div className="bookshelf-row">
            {BOOKS.map((b, i) => {
              const isPressed = selected === i;
              return (
                <button
                  key={b.slug}
                  ref={(el) => {
                    bookRefs.current[i] = el;
                  }}
                  type="button"
                  className="book"
                  style={
                    {
                      "--book-paper": b.color,
                      "--book-ink": b.ink,
                      "--height": b.height,
                      "--width": b.width,
                    } as CSSProperties
                  }
                  aria-label={`${b.title} by ${b.author}`}
                  aria-pressed={isPressed}
                  tabIndex={i === (selected ?? 0) ? 0 : -1}
                  data-sound="tick"
                  data-cursor={isPressed ? "close book" : "open book"}
                  onPointerMove={(e) => onPointerMove(e, i)}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(":focus-visible")) setSelected(i);
                  }}
                  onClick={(e) => {
                    // A click that immediately follows a hover-open closes the book again
                    const wasHover = e.detail > 0 && lastHoverRef.current === i;
                    lastHoverRef.current = null;
                    setSelected(isPressed && !wasHover ? null : i);
                  }}
                  onKeyDown={(e) => onKeyDown(e, i)}
                  onTransitionEnd={(e) => {
                    if (isPressed && e.propertyName === "width") scrollToBook(e.currentTarget);
                  }}
                >
                  <span aria-hidden="true" className="book-spine">
                    <span>{b.spine ?? b.title}</span>
                    <span className="book-number">{String(i + 1).padStart(2, "0")}</span>
                  </span>
                  <span aria-hidden="true" className="book-cover">
                    <span>{b.title}</span>
                    <CoverArt index={i} />
                    <span className="book-author">{b.author}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Caption / selected book link, matching the original's footer line */}
          <div className="flex min-h-12 items-center justify-center px-4 py-2.5 text-center text-sm">
            {book ? (
              book.href ? (
                <a
                  href={book.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-sound="tick"
                  data-cursor="open link"
                  className="inline-flex items-center gap-1.5 font-medium text-ink underline decoration-line underline-offset-4 transition-colors hover:decoration-current"
                >
                  {book.title}
                  <LuExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-dim">{book.title} · code not public yet</span>
              )
            ) : (
              <span className="text-dim">Bookshelf · Choose a book to see its cover</span>
            )}
          </div>
        </div>

        {/* Project notes for the selected book */}
        {book && (
          <article
            key={book.slug}
            aria-label={`${book.title} project notes`}
            className="note-in mt-5 overflow-hidden rounded-xl border border-line bg-panel"
          >
            {/* Header: numbered badge in the book's colour, title, status, link */}
            <header
              className="border-b border-line p-4 sm:p-5"
              style={{ boxShadow: `inset 0 3px 0 ${book.color}` }}
            >
              <div className="flex flex-wrap items-start gap-3">
                <span
                  aria-hidden="true"
                  className="grid size-11 shrink-0 place-items-center rounded-lg font-mono text-sm font-bold"
                  style={{ background: book.color, color: book.ink }}
                >
                  {String((selected ?? 0) + 1).padStart(2, "0")}
                </span>

                <div className="min-w-0 flex-1 basis-48">
                  <h2 className="text-lg font-semibold leading-snug tracking-tight">{book.title}</h2>
                  <p className="mt-0.5 text-sm text-dim">{book.tagline}</p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-xs ${
                        book.status === "live"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-line/70 text-dim"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${
                          book.status === "live" ? "bg-emerald-500" : "bg-dim"
                        }`}
                      />
                      {book.status === "live" ? "Live" : "Work in progress"}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-line/70 px-2 py-0.5 font-mono text-xs text-dim">
                      <LuUser className="size-3" aria-hidden="true" />
                      Built by {book.author}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-line/70 px-2 py-0.5 font-mono text-xs text-dim">
                      <LuCode className="size-3" aria-hidden="true" />
                      {book.stack.length} technologies
                    </span>
                  </div>
                </div>

                {book.href && (
                  <a
                    href={book.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-sound="tick"
                    data-cursor="open link"
                    className="chip border-hot bg-hot text-paper hover:border-hot hover:bg-hot/85 hover:text-paper"
                  >
                    <LuExternalLink className="size-4" aria-hidden="true" />
                    {book.status === "live" ? "Visit project" : "View source"}
                  </a>
                )}
              </div>
            </header>

            <div className="grid gap-x-8 gap-y-7 p-4 sm:grid-cols-2 sm:p-5">
              <section className="sm:col-span-2">
                <Label icon={LuBookOpen}>About the project</Label>
                <p className="mt-2.5 text-[15px] leading-7 text-ink/85">{book.about}</p>
              </section>

              <section>
                <Label icon={LuListChecks}>Features</Label>
                <ul className="mt-2.5 space-y-2">
                  {book.features.map((feature) => (
                    <li key={feature} className="flex gap-2 text-sm leading-relaxed text-dim">
                      <LuCheck className="mt-0.5 size-4 shrink-0 text-hot" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <Label icon={LuPlay}>How to use it</Label>
                <ol className="mt-2.5 space-y-2.5">
                  {book.usage.map((step, i) => (
                    <li key={step} className="flex gap-3 text-sm leading-relaxed text-dim">
                      <span
                        aria-hidden="true"
                        className="grid size-5 shrink-0 place-items-center rounded-full border border-line bg-paper font-mono text-xs text-ink"
                      >
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="sm:col-span-2">
                <Label icon={LuLightbulb}>Idea behind it</Label>
                <blockquote className="mt-2.5 border-l-2 border-hot pl-4">
                  <p className="text-[15px] leading-7 italic text-ink/85">{book.idea}</p>
                </blockquote>
              </section>
            </div>

            <footer className="border-t border-line p-4 sm:p-5">
              <Label icon={LuCode}>Built with</Label>
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {book.stack.map((tech) => (
                  <li
                    key={tech}
                    className="rounded-lg border border-line bg-paper px-2.5 py-1 font-mono text-xs text-dim"
                  >
                    {tech}
                  </li>
                ))}
              </ul>

              <div className="mt-7">
                <Label icon={LuUser}>About the developer</Label>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <img
                    src={avatar}
                    alt={`Portrait of ${DEVELOPER.name}`}
                    className="size-12 shrink-0 rounded-full border border-line object-cover"
                  />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="text-sm font-semibold tracking-tight">{DEVELOPER.name}</p>
                    <p className="mt-0.5 text-sm text-dim">{DEVELOPER.role}</p>
                    <p className="mt-1 flex items-center gap-1 font-mono text-xs text-dim">
                      <LuMapPin className="size-3" aria-hidden="true" />
                      {DEVELOPER.location}
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-dim">{DEVELOPER.bio}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {DEVELOPER.links.map((link) => {
                    const Icon = DEVELOPER_ICON[link.kind];
                    const isMail = link.kind === "email";
                    return (
                      <li key={link.href}>
                        <a
                          href={link.href}
                          {...(isMail ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                          data-sound="tick"
                          data-cursor={isMail ? "say hi" : `open ${link.label.toLowerCase()}`}
                          className="chip"
                        >
                          <Icon className="size-4" aria-hidden="true" />
                          {link.label}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </footer>
          </article>
        )}
      </div>
    </section>
  );
}
