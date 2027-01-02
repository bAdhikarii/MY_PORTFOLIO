import { useEffect, useRef, useState } from "react";
import { FolderOpen, Menu, Music2, NotebookText, Pause, RotateCcw, Search, Send, Volume2, VolumeX } from "lucide-react";
import { ME, NAV_LINKS } from "@/lib/site";
import { Link, usePathname } from "@/lib/router";
import { useUiFeedback } from "@/components/providers";
import { CommandMenu, useCommandMenu } from "@/components/CommandMenu";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GithubIcon, Monogram, Tooltip } from "@/components/ui";
import { cn } from "@/utils/cn";

const TAB_ICONS = { Projects: FolderOpen, Notebook: NotebookText, Contact: Send } as const;

// The music is a separate file next to the built page, so it loads only when the user presses play.
const MUSIC_SRC = new URL("music.mp3", document.baseURI).href;

function GithubPill() {
  const label = "GitHub profile";
  return (
    <a href={ME.github} aria-label={label} title={label} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center">
      <span className="tool-face flex min-w-16 items-center justify-center gap-1.5 rounded-full px-2 font-mono text-[11px] tabular-nums">
        <GithubIcon className="size-4" aria-hidden />
        Git
      </span>
    </a>
  );
}

function MusicPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const label = failed ? "Retry background music" : playing ? "Pause background music" : "Play background music";
  const Icon = failed ? RotateCcw : playing ? Pause : Music2;

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (audio.error) audio.load();
    audio.volume = 0.35;
    try {
      await audio.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setFailed(true);
    }
  };

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        loop
        src={MUSIC_SRC}
        onPlaying={() => {
          setPlaying(true);
          setFailed(false);
        }}
        onPause={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setFailed(true);
        }}
      />
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={toggle}
        className="focus-visible:ring-ring/50 flex size-9 items-center justify-center gap-0.5 rounded-full outline-none hover:bg-black/5 focus-visible:ring-[3px] sm:size-9 dark:hover:bg-white/10"
      >
        <Icon size={15} aria-hidden />
        {playing && (
          <span className="flex h-3 items-center gap-0.5" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="motion-safe:animate-equalize h-2.5 w-0.5 rounded-full bg-current"
                style={{ animationDelay: `-${230 * i}ms` }}
              />
            ))}
          </span>
        )}
      </button>
      <span className="sr-only" role="status">
        {failed ? "Music unavailable. Tap to retry." : ""}
      </span>
    </>
  );
}

export function SoundToggle({ className }: { className?: string }) {
  const { soundEnabled, toggleSound } = useUiFeedback();
  const muted = !soundEnabled;
  return (
    <Tooltip label={muted ? "Unmute" : "Mute"}>
      <button
        type="button"
        role="switch"
        aria-checked={soundEnabled}
        aria-label={muted ? "Unmute interface sound" : "Mute interface sound"}
        onClick={toggleSound}
        className={cn(
          "focus-visible:ring-ring/50 text-foreground/75 flex size-7 cursor-pointer items-center justify-center rounded-full outline-none transition-colors hover:bg-black/5 focus-visible:ring-[3px] dark:hover:bg-white/10",
          className,
        )}
      >
        {muted ? <VolumeX className="size-[14px]" aria-hidden /> : <Volume2 className="size-[14px]" aria-hidden />}
      </button>
    </Tooltip>
  );
}

function MobileMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const itemClass =
    "focus:bg-accent focus:text-accent-foreground hover:bg-accent flex h-11 w-full cursor-pointer items-center rounded-sm px-2 text-sm outline-hidden select-none";

  return (
    <div ref={ref} className="mobile-menu fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-6 md:hidden">
      <button
        type="button"
        aria-label="Open menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="bg-foreground text-background focus-visible:ring-ring/50 inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap shadow-md outline-none transition-all focus-visible:ring-[3px]"
      >
        <span>Menu</span> <Menu className="size-3.5" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          className="bg-popover text-popover-foreground pop-in-up absolute bottom-[calc(100%+8px)] left-0 z-50 w-48 overflow-hidden rounded-md border p-1 shadow-md"
        >
          <Link to="/" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            Home
          </Link>
          <div className="flex items-center justify-between px-2 text-sm">
            Click sounds <SoundToggle className="size-10" />
          </div>
          {NAV_LINKS.map((link) => (
            <Link key={link.name} to={link.href} role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
              {link.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const navRef = useRef<HTMLDivElement>(null);
  const { open, setOpen } = useCommandMenu();

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      const solid = String(window.scrollY > 50 || pathname !== "/");
      if (nav.dataset.solid !== solid) nav.dataset.solid = solid;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [pathname]);

  return (
    <>
      <div
        ref={navRef}
        data-solid={pathname !== "/"}
        className="floating-nav pointer-events-none sticky top-3 z-50 mx-auto -mb-11 flex h-11 w-full max-w-[768px] items-center justify-between gap-1 px-4 sm:top-4 sm:px-6"
      >
        <Link
          to="/"
          aria-current={pathname === "/" ? "page" : undefined}
          className="focus-visible:ring-ring/50 mr-auto flex h-11 items-center rounded-sm outline-none focus-visible:ring-[3px] md:mr-0"
        >
          <Monogram />
          <span className="sr-only">{ME.name} home</span>
        </Link>

        <nav aria-label="Main" className="mr-auto ml-3 hidden items-center gap-1.5 md:flex">
          {NAV_LINKS.map((link) => {
            const Icon = TAB_ICONS[link.name];
            return (
              <Link
                key={link.href}
                to={link.href}
                className="navbar-tab"
                aria-current={pathname === link.href || pathname.startsWith(`${link.href}/`) ? "page" : undefined}
              >
                <span className="navbar-face">{link.name}</span>
                <span className="navbar-tile">
                  <Icon width={17} height={17} aria-hidden />
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Open command menu"
            onClick={() => setOpen(true)}
            className="text-muted-foreground hover:text-foreground hover:border-foreground/20 focus-visible:ring-ring/50 border-border bg-background tool-face inline-flex h-7 w-8 items-center justify-center gap-2 rounded-lg border p-0 text-xs transition-colors outline-none focus-visible:ring-[3px] [&_svg]:size-4"
          >
            <Search className="size-3.5" aria-hidden />
            <span className="sr-only">Search</span>
            <kbd className="sr-only">⌘K</kbd>
          </button>
          <GithubPill />
          <div className="tool-face flex items-center rounded-lg">
            <MusicPlayer />
            <SoundToggle className="hidden size-9 md:flex" />
            <ThemeToggle />
          </div>
          <MobileMenu />
        </div>
      </div>
      <CommandMenu open={open} onOpenChange={setOpen} />
    </>
  );
}
