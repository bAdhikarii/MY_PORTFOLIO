import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  FolderOpen,
  Home,
  Mail,
  Moon,
  NotebookText,
  Search,
  Send,
  SquareArrowOutUpRight,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ME } from "@/lib/site";
import { PROJECTS } from "@/data/projects";
import { NOTES } from "@/data/notes";
import { navigate } from "@/lib/router";
import { useTheme, useUiFeedback } from "@/components/providers";
import { ConsicaLogo, FacebookIcon, GithubIcon, LinkedinIcon, XIcon } from "@/components/ui";
import { cn } from "@/utils/cn";

type Item = {
  id: string;
  group: string;
  label: ReactNode;
  keywords: string;
  icon: ReactNode;
  trailing?: ReactNode;
  run: () => void;
};

const PAGES = [
  { name: "Home", href: "/", icon: Home },
  { name: "Projects", href: "/projects", icon: FolderOpen },
  { name: "Notebook", href: "/notebook", icon: NotebookText },
  { name: "Contact", href: "/contact", icon: Send },
];

const LINKS = [
  { name: "GitHub", href: ME.github, icon: GithubIcon },
  { name: "LinkedIn", href: ME.linkedin, icon: LinkedinIcon },
  { name: "X", href: ME.x, icon: XIcon },
  { name: "Facebook", href: ME.facebook, icon: FacebookIcon },
  { name: "Consica Labs", href: ME.website, icon: ConsicaLogo },
  { name: "Email", href: `mailto:${ME.email}`, icon: Mail },
];

export function useCommandMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return { open, setOpen };
}

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  const { soundEnabled, toggleSound } = useUiFeedback();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = (after?: () => void) => {
    onOpenChange(false);
    after?.();
  };

  const items = useMemo<Item[]>(() => {
    const pages: Item[] = PAGES.map((p) => ({
      id: `page-${p.href}`,
      group: "Pages",
      label: p.name,
      keywords: `page ${p.name}`,
      icon: <p.icon className="text-muted-foreground" />,
      run: () => close(() => navigate(p.href)),
    }));
    const projects: Item[] = PROJECTS.map((p) => ({
      id: `project-${p.slug}`,
      group: "Projects",
      label: p.title,
      keywords: `project ${p.title} ${p.technologies.join(" ")}`,
      icon: <SquareArrowOutUpRight className="text-muted-foreground" />,
      trailing: <span className="text-muted-foreground ml-auto text-xs">{p.subheading}</span>,
      run: () =>
        close(() => {
          const href = p.links.website ?? p.links.github;
          if (href) window.open(href, "_blank", "noopener,noreferrer");
          else navigate("/projects");
        }),
    }));
    const notes: Item[] = NOTES.map((n) => ({
      id: `note-${n.slug}`,
      group: "Notebook",
      label: n.title,
      keywords: `note notebook ${n.title} ${n.project} ${n.tags}`,
      icon: <NotebookText className="text-muted-foreground" />,
      trailing: <span className="text-muted-foreground ml-auto text-xs">{n.project}</span>,
      run: () => close(() => navigate(`/notebook/${n.slug}`)),
    }));
    const links: Item[] = LINKS.map((l) => ({
      id: `link-${l.name}`,
      group: "Links",
      label: l.name,
      keywords: `link ${l.name}`,
      icon: <l.icon className="text-muted-foreground size-4" />,
      run: () => close(() => window.open(l.href, "_blank", "noopener,noreferrer")),
    }));
    const settings: Item[] = [
      {
        id: "setting-theme",
        group: "Settings",
        label: `Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`,
        keywords: "setting theme appearance dark light",
        icon: resolvedTheme === "dark" ? <Sun className="text-muted-foreground" /> : <Moon className="text-muted-foreground" />,
        trailing: <span className="text-muted-foreground ml-auto text-xs tracking-widest">D</span>,
        run: () => close(() => setTheme(resolvedTheme === "dark" ? "light" : "dark")),
      },
      {
        id: "setting-sound",
        group: "Settings",
        label: soundEnabled ? "Turn off interface sound" : "Turn on interface sound",
        keywords: "setting sound audio feedback",
        icon: soundEnabled ? <Volume2 className="text-muted-foreground" /> : <VolumeX className="text-muted-foreground" />,
        run: () => {
          toggleSound();
          onOpenChange(false);
        },
      },
    ];
    return [...pages, ...projects, ...notes, ...links, ...settings];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedTheme, soundEnabled]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    const tokens = q.split(/\s+/);
    return items.filter((item) => tokens.every((t) => item.keywords.toLowerCase().includes(t)));
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 10);
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        window.clearTimeout(t);
        document.body.style.overflow = previousOverflow;
      };
    }
  }, [open]);

  useEffect(() => setActiveIndex(0), [query]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  if (!open) return null;

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      filtered[activeIndex]?.run();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  let lastGroup: string | null = null;

  return (
    <div className="fixed inset-0 z-[100]" role="presentation">
      <div className="animate-[fade-in_150ms_ease-out] fixed inset-0 bg-black/50" onClick={() => onOpenChange(false)} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command menu"
        onKeyDown={onKeyDown}
        className="bg-popover text-popover-foreground border-border/80 pop-in fixed top-[50%] left-[50%] z-[101] grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-0 overflow-hidden rounded-lg border p-0 shadow-2xl ring-1 ring-black/5 sm:max-w-lg dark:ring-white/10"
      >
        <p className="sr-only">Jump to a page, open a link, or change a setting.</p>
        <div className="flex h-12 items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 opacity-50" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page or link…"
            aria-label="Search commands"
            className="placeholder:text-muted-foreground flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded-xs opacity-70 transition-opacity outline-none hover:opacity-100 focus-visible:ring-[3px]"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>
        <div ref={listRef} className="max-h-[min(65vh,26rem)] scroll-py-1 overflow-x-hidden overflow-y-auto p-1">
          {filtered.length === 0 && <div className="py-6 text-center text-sm">Nothing matches that.</div>}
          {filtered.map((item, index) => {
            const showHeading = item.group !== lastGroup;
            const showSeparator = showHeading && lastGroup !== null;
            lastGroup = item.group;
            return (
              <Fragment key={item.id}>
                {showSeparator && <div className="bg-border -mx-1 my-1 h-px" />}
                {showHeading && (
                  <div className="text-muted-foreground px-2 py-1.5 text-xs font-medium">{item.group}</div>
                )}
                <div
                  role="option"
                  aria-selected={index === activeIndex}
                  data-index={index}
                  onMouseMove={() => setActiveIndex(index)}
                  onClick={() => item.run()}
                  className={cn(
                    "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
                    index === activeIndex && "bg-accent text-accent-foreground",
                  )}
                >
                  {item.icon}
                  {item.label}
                  {item.trailing}
                </div>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
