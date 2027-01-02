import { useEffect, useRef, useState } from "react";
import {
  LuCheck,
  LuKeyboard,
  LuMail,
  LuFileText,
  LuMusic,
  LuVolume2,
  LuVolumeX,
  LuMapPin,
} from "react-icons/lu";
import { ABOUT, EMAIL, INTERESTS, PROFILE, WEBSITE } from "../data/content";
import { sound } from "../lib/sound";
import Sky from "./Sky";
import SocialLinks from "./SocialLinks";
import Heatmap from "./Heatmap";
import ThemeToggle from "./ThemeToggle";
import { ConsicaMark, HireArrow, HireScribble } from "./icons";
import avatar from "../assets/bikram.jpg";
import nikitAvatar from "../assets/nikit.jpg";
import nebiansLogo from "../assets/nebians.svg";

// The background track is served as a plain static file instead of being
// imported, so the bundler does not base64-inline ~1.6 MB of audio into the
// single-file HTML. It is only needed when someone taps play.
const MUSIC_SRC = `${import.meta.env.BASE_URL}music.mp3`;

export const PALETTE_INFO: { id: Palette; label: string; dot: string }[] = [
  { id: "blue", label: "Blue", dot: "bg-[rgb(26,102,176)] dark:bg-[rgb(110,180,240)]" },
  { id: "white", label: "White", dot: "bg-[rgb(24,24,27)] dark:bg-[rgb(228,228,231)]" },
  { id: "violet", label: "Violet", dot: "bg-[rgb(124,58,237)] dark:bg-[rgb(167,139,250)]" },
  { id: "rose", label: "Rose", dot: "bg-[rgb(225,29,72)] dark:bg-[rgb(251,113,133)]" },
  { id: "emerald", label: "Emerald", dot: "bg-[rgb(31,136,61)] dark:bg-[rgb(107,196,109)]" },
];

export const PALETTES = ["blue", "white", "violet", "rose", "emerald"] as const;
export type Palette = (typeof PALETTES)[number];
export const PALETTE_DOT: Record<Palette, string> = {
  blue: "bg-[rgb(26,102,176)] dark:bg-[rgb(110,180,240)]",
  white: "bg-[rgb(24,24,27)] dark:bg-[rgb(228,228,231)]",
  violet: "bg-[rgb(124,58,237)] dark:bg-[rgb(167,139,250)]",
  rose: "bg-[rgb(225,29,72)] dark:bg-[rgb(251,113,133)]",
  emerald: "bg-[rgb(31,136,61)] dark:bg-[rgb(107,196,109)]",
};

interface Props {
  dark: boolean;
  calm: boolean;
  palette: Palette;
  soundOn: boolean;
  onToggleTheme: (button?: HTMLButtonElement | null) => void;
  onSelectPalette: (p: Palette) => void;
  onToggleSound: () => void;
}

function RotatingRole() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % PROFILE.roles.length), 2800);
    return () => clearInterval(id);
  }, []);
  return (
    <p className="mt-1 h-5 overflow-hidden text-sm text-dim">
      <span className="sr-only">{PROFILE.roles.join(", ")}</span>
      <span key={i} aria-hidden="true" className="role-in inline-block">
        {PROFILE.roles[i]}
      </span>
    </p>
  );
}

export default function Hero({
  dark,
  calm,
  palette,
  soundOn,
  onToggleTheme,
  onSelectPalette,
  onToggleSound,
}: Props) {
  // Name typewriter — runs ONLY when the small keyboard button is clicked
  const FULL_NAME = PROFILE.name;
  const [typedName, setTypedName] = useState(FULL_NAME);
  const [isTyping, setIsTyping] = useState(false);
  const [showCaret, setShowCaret] = useState(false);
  const typingRef = useRef(false);
  const typeTimer = useRef<number | undefined>(undefined);
  const caretTimer = useRef<number | undefined>(undefined);

  // Background music (same track + volume as badhikari.com.np)
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [musicFailed, setMusicFailed] = useState(false);
  const toggleMusic = async () => {
    const a = audioRef.current;
    if (!a) return;
    if (!a.paused) {
      a.pause();
      setPlaying(false);
      return;
    }
    if (a.error) a.load();
    a.volume = 0.35;
    try {
      await a.play();
      setPlaying(true);
      setMusicFailed(false);
    } catch {
      setMusicFailed(true);
    }
  };

  // About expander (the introduction shows the short bio; "More" reveals the full story)
  const [aboutOpen, setAboutOpen] = useState(false);

  // Palette picker popup
  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteRef = useRef<HTMLDivElement>(null);
  const paletteCloseTimer = useRef<number | undefined>(undefined);
  /** True once the menu was opened by a click (so the next click can close it). */
  const openedByClick = useRef(false);
  useEffect(() => () => window.clearTimeout(paletteCloseTimer.current), []);
  useEffect(() => {
    if (!paletteOpen) return;
    const onDown = (e: PointerEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(e.target as Node)) {
        openedByClick.current = false;
        setPaletteOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [paletteOpen]);

  useEffect(
    () => () => {
      window.clearTimeout(typeTimer.current);
      window.clearTimeout(caretTimer.current);
    },
    [],
  );

  const typeName = () => {
    if (typingRef.current) return;
    window.clearTimeout(typeTimer.current);
    window.clearTimeout(caretTimer.current);

    typingRef.current = true;
    sound.tickOff();
    setIsTyping(true);
    setShowCaret(true);
    setTypedName("");

    let index = 0;
    const step = () => {
      index += 1;
      const next = FULL_NAME.slice(0, index);
      setTypedName(next);
      sound.key();
      if (index < FULL_NAME.length) {
        // Gentle natural cadence; a touch slower around the space
        const ch = FULL_NAME[index - 1];
        const delay = (ch === " " ? 150 : 62) + Math.random() * 32;
        typeTimer.current = window.setTimeout(step, delay);
      } else {
        typingRef.current = false;
        setIsTyping(false);
        caretTimer.current = window.setTimeout(() => setShowCaret(false), 1100);
      }
    };

    typeTimer.current = window.setTimeout(step, 240);
  };

  const imgBase = "pointer-events-none absolute inset-0 size-full select-none object-cover";

  return (
    <section className="pt-4">
      <Sky dark={dark} calm={calm} className="h-36 rounded-lg border-b border-line sm:h-48" />

      <div className="relative pb-3 pt-5">
        <div className="reveal [--d:.15s]">
          <div className="flex items-center gap-4">
            <div className="shrink-0 rounded-2xl border border-line p-1">
              <span className="relative block size-24 overflow-hidden rounded-xl">
                <img
                  src={avatar}
                  alt="Portrait of Bikram Adhikari"
                  draggable={false}
                  className={imgBase}
                />
              </span>
            </div>

            <div className="min-w-0">
              <button
                type="button"
                onClick={typeName}
                disabled={isTyping}
                aria-label="Type Bikram Adhikari"
                aria-busy={isTyping}
                title="Type Bikram Adhikari"
                data-cursor="type name"
                className={`-ml-1 rounded p-1 transition-colors duration-200 ${
                  isTyping ? "text-hot" : "text-dim hover:text-ink"
                }`}
              >
                <LuKeyboard className="size-3.5" aria-hidden="true" />
              </button>
              <h1 className="font-pixel text-3xl sm:text-4xl" aria-label={FULL_NAME}>
                <span className="inline-block" aria-hidden="true">
                  {typedName}
                  {showCaret && <span className="type-caret" />}
                </span>
              </h1>
              <RotatingRole />
              <p className="mt-1 flex items-center gap-1 font-mono text-[11px] text-dim">
                <LuMapPin className="size-3" aria-hidden="true" />
                {PROFILE.location}
              </p>
            </div>
          </div>
        </div>

        {/* Hire-me annotation (desktop only) */}
        <div className="reveal absolute -left-28 -top-12 hidden text-dim [--d:.45s] lg:block">
          <a
            href={`mailto:${EMAIL}`}
            data-sound="tick-off"
            aria-label="Let's talk, send an email"
            className="group block w-fit -rotate-12 rounded p-1 transition duration-300 hover:scale-110 hover:text-ink"
          >
            <HireScribble className="w-[68px] motion-safe:group-hover:animate-shake" />
          </a>
          <HireArrow className="ml-9 w-[50px]" />
        </div>

        {/* Top-right controls */}
        <div className="reveal absolute right-0 top-3 flex items-center gap-1 [--d:.15s]">
          {/* Background music */}
          <button
            type="button"
            onClick={toggleMusic}
            aria-label={musicFailed ? "Retry background music" : playing ? "Pause background music" : "Play background music"}
            aria-pressed={playing}
            title={musicFailed ? "Music unavailable — tap to retry" : playing ? "Pause background music" : "Play background music"}
            className={`grid size-8 place-items-center rounded-md transition-colors hover:bg-panel ${
              playing ? "text-hot" : "text-dim hover:text-ink"
            }`}
          >
            {playing ? (
              <span className="flex h-2.5 items-end gap-[2px]" aria-hidden="true">
                {[0, 1, 2].map((b) => (
                  <span
                    key={b}
                    className="eq-bar w-[3px] rounded-full bg-current"
                    style={{ animationDelay: `${-230 * b}ms` }}
                  />
                ))}
              </span>
            ) : (
              <LuMusic className="size-4" />
            )}
          </button>
          <audio ref={audioRef} src={MUSIC_SRC} loop preload="none" onEnded={() => setPlaying(false)} />

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundOn ? "Mute UI sounds" : "Enable UI sounds"}
            aria-pressed={soundOn}
            data-sound="tick"
            className="grid size-8 place-items-center rounded-md text-dim transition-colors hover:bg-panel hover:text-ink"
          >
            {soundOn ? <LuVolume2 className="size-4" /> : <LuVolumeX className="size-4" />}
          </button>

          {/* Accent palette picker (hover or click to open; stays open while the pointer is over it) */}
          <div
            ref={paletteRef}
            className="relative"
            onPointerEnter={(e) => {
              if (e.pointerType === "touch") return;
              window.clearTimeout(paletteCloseTimer.current);
              setPaletteOpen(true);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType === "touch") return;
              // Small delay so the pointer can travel from the button into the menu
              window.clearTimeout(paletteCloseTimer.current);
              paletteCloseTimer.current = window.setTimeout(() => {
                openedByClick.current = false;
                setPaletteOpen(false);
              }, 180);
            }}
          >
            <button
              type="button"
              onClick={(e) => {
                // With a mouse, hover has already opened the menu before the click lands,
                // so a click must not close it again. Touch and keyboard users toggle.
                if (e.detail === 0 || openedByClick.current) setPaletteOpen((o) => !o);
                else {
                  openedByClick.current = true;
                  setPaletteOpen(true);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setPaletteOpen(false);
              }}
              aria-label={`Accent color: ${palette}. Open color picker.`}
              aria-expanded={paletteOpen}
              aria-haspopup="listbox"
              data-sound="tick"
              className={`grid size-8 place-items-center rounded-md transition-colors hover:bg-panel ${paletteOpen ? "bg-panel" : ""}`}
            >
              <span className={`size-3.5 rounded-full ring-1 ring-line ${PALETTE_DOT[palette]}`} />
            </button>
            {paletteOpen && (
              <div
                role="listbox"
                aria-label="Accent colors"
                onKeyDown={(e) => {
                  if (e.key === "Escape") setPaletteOpen(false);
                }}
                // No margin: the menu touches the button so there is no dead zone for the hover
                className="absolute right-0 top-full z-30 w-36 rounded-xl border border-line bg-paper p-1 shadow-xl"
              >
                {PALETTE_INFO.map((p) => {
                  const active = palette === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-sound="tick"
                      onClick={() => {
                        onSelectPalette(p.id);
                        openedByClick.current = false;
                        setPaletteOpen(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors hover:bg-panel focus:bg-panel ${
                        active ? "text-ink" : "text-dim"
                      }`}
                    >
                      <span className={`size-3.5 shrink-0 rounded-full ring-1 ring-line ${p.dot}`} />
                      {p.label}
                      {active && <LuCheck className="ml-auto size-3.5 text-hot" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <ThemeToggle dark={dark} onToggle={onToggleTheme} />
        </div>

        <p className="reveal mt-5 leading-7 text-ink/85 [--d:.25s]">
          {PROFILE.bio}{" "}
          {/* Three dots: hovering shows a "more" cursor label, clicking expands the full story below */}
          <button
            type="button"
            onClick={() => setAboutOpen((o) => !o)}
            aria-expanded={aboutOpen}
            aria-controls="about-more"
            aria-label={aboutOpen ? "Show less about me" : "Show more about me"}
            data-sound="tick"
            data-cursor={aboutOpen ? "less" : "more"}
            className="-my-1 inline-flex items-center gap-[4px] rounded-md px-1 py-1 align-middle text-dim transition-colors hover:text-hot"
          >
            {[0, 1, 2].map((i) => (
              <span key={i} aria-hidden="true" className="ellipsis-dot" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </button>
        </p>

        <div className="reveal mt-2 [--d:.3s]">
          <div id="about-more" className="fold" data-closed={aboutOpen ? undefined : ""}>
            <div>
              <div className="about-rich space-y-4 pt-3 text-base leading-7 text-ink/85">
                <p>
                  I co-founded{" "}
                  <a
                    className="inline-link"
                    href={WEBSITE}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="open consica labs"
                    data-sound="tick"
                  >
                    <ConsicaMark className="size-[1.05em] shrink-0 self-center" />
                    <span>Consica Labs</span>
                  </a>{" "}
                  in 2025 with{" "}
                  <a
                    className="inline-link"
                    href="https://nikit.is-a.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="open nikit"
                    data-sound="tick"
                  >
                    <img className="inline-avatar" src={nikitAvatar} alt="" width={16} height={16} />
                    <span>Nikit Hamal</span>
                  </a>{" "}
                  and Utshav Kafle. We bring coding, AI and robotics to schools across Nepal.
                </p>

                <p>
                  We build{" "}
                  <a
                    className="inline-link"
                    href="https://nebians.consica.com.np/"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="open nebians"
                    data-sound="tick"
                  >
                    <img className="inline-logo" src={nebiansLogo} alt="" width={16} height={16} />
                    <span>NEBians</span>
                  </a>
                  , a free study library for Nepali students, and{" "}
                  <a
                    className="inline-link"
                    href="https://ai.consicalabs.com/models/sakhiya"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="open sakhiya"
                    data-sound="tick"
                  >
                    <span>Sakhiya</span>
                  </a>
                  , an offline Nepali voice model. Our team also builds more AI tools at{" "}
                  <a
                    className="inline-link"
                    href="https://ai.consicalabs.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-cursor="open consica ai"
                    data-sound="tick"
                  >
                    <span>Consica Labs AI</span>
                  </a>
                  .
                </p>

                <p>{ABOUT[3]}</p>
                <p>{ABOUT[4]}</p>

                <div className="flex flex-wrap gap-2 pt-1">
                  {INTERESTS.map((interest) => (
                    <span
                      key={interest}
                      className="rounded-full border border-line bg-panel px-3 py-1 font-mono text-[11px] text-dim"
                    >
                      {interest}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="reveal mt-3 font-mono text-[11px] leading-snug text-dim [--d:.3s]">{PROFILE.status}</p>

        <div className="reveal mt-6 flex flex-wrap gap-2 [--d:.35s]">
          <a
            href={`mailto:${EMAIL}`}
            data-sound="tick-off"
            className="chip border-hot bg-hot text-paper hover:border-hot hover:bg-hot/85 hover:text-paper"
          >
            <LuMail className="size-4" />
            Send an email
          </a>
          <a href="#/contact" data-sound="tick" data-cursor="write a message" className="chip">
            <LuFileText className="size-4" />
            Contact form
          </a>
        </div>

        <p className="reveal mt-7 text-sm text-dim [--d:.45s]">
          Here are my <strong className="font-semibold text-ink">socials</strong>
        </p>
        <div className="reveal [--d:.45s]">
          <SocialLinks />
        </div>
      </div>

      <div className="reveal pb-10 [--d:.55s]">
        <Heatmap dark={dark} />
      </div>
    </section>
  );
}
