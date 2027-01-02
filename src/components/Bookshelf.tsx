import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { ArrowUpRight } from "lucide-react";
import { BOOKS } from "@/data/books";

function CoverArt({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 120 72" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <rect
          key={i}
          x={5 + 5 * i}
          y={11}
          width="50"
          height="50"
          rx={index % 3 === 1 ? 25 : 2}
          transform={`rotate(${(i - 5) * (index + 1) * 2} ${30 + 5 * i} 36)`}
        />
      ))}
    </svg>
  );
}

function scrollBookIntoView(book: HTMLElement) {
  const row = book.parentElement;
  if (!row) return;
  const left = book.offsetLeft - row.scrollLeft;
  const right = left + book.offsetWidth;
  if (left < 0 || right > row.clientWidth) {
    row.scrollBy({ left: left - (row.clientWidth - book.offsetWidth) / 2, behavior: "auto" });
  }
}

export function Bookshelf() {
  const [open, setOpen] = useState<number | null>(0);
  const shelfRef = useRef<HTMLDivElement>(null);
  const bookRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const interacted = useRef(false);
  const hoverTarget = useRef<number | null>(null);
  const current = open === null ? null : BOOKS[open];

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (interacted.current && event.key === "Escape") setOpen(null);
    };
    const onPointer = (event: PointerEvent) => {
      if (interacted.current && event.target instanceof Node && !shelfRef.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  useEffect(() => {
    if (open === null || !window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = bookRefs.current[open];
    if (el) scrollBookIntoView(el);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    switch (event.key) {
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
    event.preventDefault();
    bookRefs.current[next]?.focus();
  };

  return (
    <div
      ref={shelfRef}
      role="group"
      aria-label="Bookshelf"
      className="bookshelf"
      onFocus={() => (interacted.current = true)}
      onPointerDown={() => (interacted.current = true)}
      onPointerMove={() => (interacted.current = true)}
    >
      <div className="bookshelf-row">
        {BOOKS.map((book, index) => {
          const pressed = open === index;
          return (
            <button
              key={book.title}
              ref={(el) => {
                bookRefs.current[index] = el;
              }}
              type="button"
              className="book"
              style={{ "--paper": book.color, "--ink": book.ink, "--height": book.height, "--width": book.width } as CSSProperties}
              aria-label={`${book.title} by ${book.author}`}
              aria-pressed={pressed}
              tabIndex={index === (open ?? 0) ? 0 : -1}
              onPointerMove={(event) => {
                if (event.pointerType !== "mouse" || pressed || event.buttons) return;
                hoverTarget.current = index;
                setOpen(index);
              }}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) setOpen(index);
              }}
              onClick={(event) => {
                const viaHover = event.detail > 0 && hoverTarget.current === index;
                hoverTarget.current = null;
                setOpen(pressed && !viaHover ? null : index);
              }}
              onKeyDown={(event) => onKeyDown(event, index)}
              onTransitionEnd={(event) => {
                if (pressed && event.propertyName === "width") scrollBookIntoView(event.currentTarget);
              }}
            >
              <span aria-hidden className="book-spine">
                <span>{book.spine ?? book.title}</span>
                <span className="book-number">{String(index + 1).padStart(2, "0")}</span>
              </span>
              <span aria-hidden className="book-cover">
                <span>{book.title}</span>
                <CoverArt index={index} />
                <span className="book-author">{book.author}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex min-h-12 items-center justify-center px-4 py-2 text-center text-sm">
        {current ? (
          current.href ? (
            <a
              href={current.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
            >
              {current.title}
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
            </a>
          ) : (
            <span className="text-muted-foreground inline-flex items-center gap-1.5">
              {current.title} · code not public yet
            </span>
          )
        ) : (
          <span className="text-muted-foreground">Bookshelf · Choose a book to see its cover</span>
        )}
      </div>
    </div>
  );
}
