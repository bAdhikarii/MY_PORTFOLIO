import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SiFacebook, SiGithub } from "react-icons/si";
import { LuBuilding2, LuMail, LuMenu } from "react-icons/lu";
import { SOCIALS, type SocialName } from "../data/content";
import { TwitterIcon, LinkedInIcon } from "./icons";
import avatar from "../assets/bikram.jpg";

const CHIP =
  "flex select-none items-center gap-1.5 rounded-[6px] bg-line/70 px-2 py-1 text-sm font-medium text-ink/90 transition-colors duration-200 hover:bg-line hover:text-ink";

const ICONS: Record<SocialName, (p: { className?: string }) => ReactNode> = {
  GitHub: (p) => <SiGithub {...p} />,
  LinkedIn: (p) => <LinkedInIcon {...p} />,
  X: (p) => <TwitterIcon {...p} />,
  Facebook: (p) => <SiFacebook {...p} />,
  Email: (p) => <LuMail {...p} />,
  "Consica Labs": (p) => <LuBuilding2 {...p} />,
};

const CARD_SOCIALS = new Set<SocialName>(["GitHub", "LinkedIn", "X", "Facebook", "Consica Labs"]);

/* ------------------------------------------------------------------
   Hover cards
------------------------------------------------------------------- */
interface GitHubData {
  name?: string;
  login?: string;
  bio?: string;
  location?: string;
  repos?: number;
  followers?: number;
}

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div>
      <span className="font-semibold text-ink">{value}</span>
      <span className="ml-1 text-dim">{label}</span>
    </div>
  );
}

function Badge({ label, className = "bg-ink text-paper" }: { label: string; className?: string }) {
  return <span className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold ${className}`}>{label}</span>;
}

function Card({ name, gh }: { name: SocialName; gh: GitHubData | null }) {
  switch (name) {
    case "GitHub":
      return (
        <div className="w-[320px] rounded-xl border border-line bg-paper p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <img src={avatar} alt="" className="size-14 shrink-0 rounded-full object-cover" />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold">{gh?.name ?? "Bikram Adhikari"}</h3>
              <p className="text-sm text-dim">{gh?.login ?? "bAdhikarii"}</p>
            </div>
            <Badge label="Follow" />
          </div>
          <p className="mt-3 text-sm leading-relaxed">
            {gh?.bio ?? "Software developer & AI educator. Co-founder of Consica Labs."}
          </p>
          {gh?.location && <div className="mt-3 text-xs text-dim">📍 {gh.location}</div>}
          {gh && (
            <div className="mt-4 flex gap-6 text-sm">
              <Stat value={gh.repos ?? 0} label="Repositories" />
              <Stat value={gh.followers ?? 0} label="Followers" />
            </div>
          )}
        </div>
      );
    case "LinkedIn":
      return (
        <div className="w-[340px] overflow-hidden rounded-lg border border-line bg-paper shadow-2xl">
          <div className="relative">
            <div className="h-[72px] bg-gradient-to-r from-[#8ab4cd] to-[#a8c5d8]" />
            <div className="absolute -bottom-10 left-4">
              <img src={avatar} alt="" className="size-[72px] rounded-full border-2 border-paper object-cover" />
            </div>
          </div>
          <div className="px-4 pb-4 pt-12">
            <div className="mb-3">
              <h2 className="text-[18px] font-semibold leading-tight">Bikram Adhikari</h2>
              <p className="mt-1 text-sm leading-tight text-dim">
                Software Developer & AI Educator | Co-Founder & CEO at Consica Labs
              </p>
            </div>
            <div className="text-sm leading-relaxed text-dim">
              <div className="mb-1">Shivasatakshi, Jhapa, Nepal</div>
              <div className="font-semibold text-[#0073b1] dark:text-[#71b7fb]">Consica Labs</div>
            </div>
            <div className="mt-4">
              <Badge label="Connect" className="bg-[#0a66c2] text-white" />
            </div>
          </div>
        </div>
      );
    case "X":
      return (
        <div className="w-[340px] overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl">
          <div className="h-20 bg-gradient-to-r from-blue-400 to-purple-500" />
          <div className="-mt-8 px-4 pb-4">
            <div className="flex items-end justify-between">
              <img src={avatar} alt="" className="size-16 rounded-full border-4 border-paper object-cover" />
              <Badge label="Follow" />
            </div>
            <div className="mt-3">
              <h3 className="flex items-center gap-1 text-base font-bold">
                Bikram <TwitterIcon className="size-[18px] text-[#1d9bf0]" />
              </h3>
              <p className="text-sm text-dim">@bikram_consica</p>
            </div>
            <p className="mt-3 text-sm leading-relaxed">
              Software developer, builder & AI educator. Co-founder &amp; CEO at Consica Labs.
            </p>
          </div>
        </div>
      );
    case "Facebook":
      return (
        <div className="w-[320px] rounded-xl border border-line bg-paper p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <img src={avatar} alt="" className="size-14 shrink-0 rounded-full object-cover" />
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold">Bikram Adhikari</h3>
              <p className="text-sm text-dim">badhikari.consica</p>
            </div>
            <Badge label="Follow" className="bg-[#1877f2] text-white" />
          </div>
          <p className="mt-3 text-sm leading-relaxed">Co-founder & CEO at Consica Labs · Shivasatakshi, Jhapa</p>
        </div>
      );
    case "Consica Labs":
      return (
        <div className="w-[320px] rounded-xl border border-line bg-paper p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="grid size-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
              <LuBuilding2 className="size-6" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold">Consica Labs</h3>
              <p className="text-sm text-dim">consicalabs.com</p>
            </div>
            <Badge label="Visit" />
          </div>
          <p className="mt-3 text-sm leading-relaxed">
            EdTech, AI and robotics for schools across Nepal — NEBians, Sakhiya, Consica AI, Zeus and Study OS.
          </p>
        </div>
      );
    default:
      return null;
  }
}

/* ------------------------------------------------------------------
   Main component
------------------------------------------------------------------- */
export default function SocialLinks() {
  const [hover, setHover] = useState<{ name: SocialName; x: number; y: number } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [gh, setGh] = useState<GitHubData | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const visible = SOCIALS.slice(0, 5);
  const overflow = SOCIALS.slice(5);

  // Try to enrich the GitHub card with live profile data (falls back silently)
  useEffect(() => {
    const ac = new AbortController();
    fetch("https://api.github.com/users/bAdhikarii", { signal: ac.signal, headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setGh({
          name: data.name ?? undefined,
          login: data.login,
          bio: data.bio ?? undefined,
          location: data.location ?? undefined,
          repos: data.public_repos,
          followers: data.followers,
        });
      })
      .catch(() => {});
    return () => ac.abort();
  }, []);

  const openCard = (name: SocialName, rect: DOMRect) => {
    if (!CARD_SOCIALS.has(name)) return setHover(null);
    setHover({ name, x: rect.left, y: rect.bottom + 8 });
  };

  const cardPos = (() => {
    if (!hover) return { left: 0, top: 0 };
    const w = cardRef.current?.offsetWidth ?? 320;
    const h = cardRef.current?.offsetHeight ?? 200;
    const left = Math.min(hover.x, window.innerWidth - w - 12);
    const top = hover.y + h > window.innerHeight - 12 ? hover.y - h - 40 : hover.y;
    return { left: Math.max(12, left), top };
  })();

  return (
    <>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {visible.map((s) => {
          const Icon = ICONS[s.name];
          const isMail = s.name === "Email";
          return (
            <li key={s.name}>
              <a
                href={s.href}
                {...(isMail ? {} : { target: "_blank", rel: "noopener noreferrer" })}
                data-sound="tick"
                className={CHIP}
                onPointerEnter={(e) => openCard(s.name, e.currentTarget.getBoundingClientRect())}
                onPointerLeave={() => setHover(null)}
                onFocus={(e) => openCard(s.name, e.currentTarget.getBoundingClientRect())}
                onBlur={() => setHover(null)}
              >
                <Icon className="size-4" />
                {s.name}
              </a>
            </li>
          );
        })}
        {overflow.length > 0 && (
          <li className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              data-sound="tick"
              onClick={() => setMoreOpen((o) => !o)}
              onBlur={(e) => {
                if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) setMoreOpen(false);
              }}
              className={CHIP}
            >
              <LuMenu className="size-4" />
              More
            </button>
            {moreOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full z-20 mt-1 min-w-40 rounded-xl border border-line bg-paper p-1 text-ink shadow-xl"
              >
                {overflow.map((s) => {
                  const Icon = ICONS[s.name];
                  return (
                    <a
                      key={s.name}
                      role="menuitem"
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-panel focus:bg-panel"
                    >
                      <Icon className="size-4" />
                      {s.name}
                    </a>
                  );
                })}
              </div>
            )}
          </li>
        )}
      </ul>

      {hover &&
        createPortal(
          <div
            ref={cardRef}
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 z-[1100] select-none font-sans text-ink will-change-transform"
            style={{ transform: `translate3d(${cardPos.left}px, ${cardPos.top}px, 0)` }}
          >
            <div className="pop-in">
              <Card name={hover.name} gh={gh} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
