import { GraduationCap, Mail, MoveRight, Send } from "lucide-react";
import { ACHIEVEMENTS, EXPERIENCE, FOCUS_AREAS, ME, NOW, SECTION_IDS, SITE_TITLE } from "@/lib/site";
import { FEATURED_PROJECTS } from "@/data/projects";
import { FEATURED_NOTES } from "@/data/notes";
import { SKILL_GROUPS } from "@/data/skills";
import { Link, useDocumentTitle } from "@/lib/router";
import { HeroFluidDither } from "@/components/HeroFluidDither";
import { AvatarSwitch, RoleCycle, SectionRail, SideNote } from "@/components/HeroBits";
import { ProjectGrid } from "@/components/ProjectCard";
import { Bookshelf } from "@/components/Bookshelf";
import { TechIcon } from "@/components/TechIcon";
import {
  ConsicaLogo,
  ConsicaName,
  DashedDivider,
  FacebookIcon,
  GithubIcon,
  LinkedinIcon,
  NebiansName,
  NikitLink,
  SectionHeading,
  TAG_CLASS,
  XIcon,
  buttonVariants,
  withBrands,
} from "@/components/ui";

const CTA_CLASS =
  "focus-visible:ring-ring/50 bg-foreground text-background inline-flex items-center justify-center gap-[5px] overflow-hidden rounded-md border border-transparent px-2 py-1 text-xs leading-4 font-medium whitespace-nowrap outline-none transition-opacity hover:opacity-90 focus-visible:ring-[3px]";

const CONNECT_LINKS = [
  { label: "Consica Labs", href: ME.website, icon: ConsicaLogo, external: true },
  { label: "Contact", href: "/contact", icon: Send, external: false },
  { label: "GitHub", href: ME.github, icon: GithubIcon, external: true },
  { label: "LinkedIn", href: ME.linkedin, icon: LinkedinIcon, external: true },
  { label: "X", href: ME.x, icon: XIcon, external: true },
  { label: "Facebook", href: ME.facebook, icon: FacebookIcon, external: true },
  { label: "Email", href: `mailto:${ME.email}`, icon: Mail, external: true },
];

function Highlight({ children }: { children: React.ReactNode }) {
  return <b className="font-medium text-neutral-950 underline underline-offset-2 dark:text-neutral-100">{children}</b>;
}

export function HomePage() {
  useDocumentTitle(SITE_TITLE);

  return (
    <main className="portfolio-home">
      <SectionRail />

      {/* Hero banner */}
      <div className="wave-banner relative h-[136px] overflow-hidden sm:h-[164px]">
        <HeroFluidDither className="block size-full [image-rendering:pixelated]" />
      </div>

      {/* Header */}
      <header className="flex w-full items-start">
        <div className="py-2 pr-3 pl-6 sm:pr-4 sm:pl-6">
          <AvatarSwitch />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0 pt-2 pr-2">
          <h1 className="name-type text-foreground text-2xl font-normal md:text-[27px] dark:text-neutral-50">
            {ME.name}{" "}
            <span aria-hidden="true" className="inline-block text-base">
              ✌️
            </span>
          </h1>
          <p className="text-muted-foreground flex min-h-6 items-center text-sm font-medium md:text-base dark:text-neutral-400">
            <RoleCycle roles={ME.roles} />
          </p>
          <p className="text-muted-foreground mt-1 font-mono text-[11px] leading-snug">{NOW}</p>
          <div className="mt-2 mb-4 flex flex-wrap items-center gap-1 min-[370px]:gap-2 max-[369px]:[&>a]:px-1">
            <a href={ME.website} target="_blank" rel="noopener noreferrer" data-ui-feedback="tap" className={CTA_CLASS}>
              <ConsicaLogo className="size-3.5 shrink-0" aria-hidden />
              Consica Labs
            </a>
            <a href={`mailto:${ME.email}`} data-ui-feedback="tap" className={CTA_CLASS}>
              <Mail className="size-3.5 shrink-0" aria-hidden />
              Send an email
            </a>
          </div>
        </div>
      </header>

      <DashedDivider />

      {/* About */}
      <section aria-labelledby={SECTION_IDS.about}>
        <SectionHeading id={SECTION_IDS.about}>About</SectionHeading>
        <div className="px-6 py-5">
          <ul className="list-disc space-y-2.5 pl-4 text-sm leading-[1.55] font-normal text-neutral-800 dark:text-neutral-300">
            <li>
              I’m Bikram, a software developer and AI &amp; robotics educator from Shivasatakshi, Jhapa, Nepal. I build tools for
              students who have one phone and patchy internet.
            </li>
            <li>
              I co-founded <ConsicaName href={ME.website} /> in 2025 with <NikitLink /> and Utshav Kafle. We bring coding, AI
              and robotics to schools across Nepal.
            </li>
            <li>
              We build <NebiansName />, a free study library for Nepali students, and{" "}
              <a
                href="https://ai.consicalabs.com/models/sakhiya"
                target="_blank"
                rel="noopener noreferrer"
                data-cursor="open sakhiya"
              >
                <Highlight>Sakhiya</Highlight>
              </a>
              , an offline Nepali voice model. Our team also builds more AI tools at{" "}
              <a href="https://ai.consicalabs.com/" target="_blank" rel="noopener noreferrer">
                <Highlight>Consica Labs AI</Highlight>
              </a>
              .
            </li>
            <li>
              Before 2025, I taught full-time in the classroom for more than twelve years. I am a teacher first, and I still
              teach Robotics, AI, HTML and programming to students in Grades 6–10 in Jhapa, Nepal.
            </li>
            <li>
              I hosted the Robotic Expo at Angelica Academy and taught HTML at Oasis Academy. Every tool I build starts with a
              classroom problem.
            </li>
          </ul>
        </div>
      </section>

      <DashedDivider />

      {/* Connect */}
      <section aria-labelledby={SECTION_IDS.connect}>
        <SectionHeading id={SECTION_IDS.connect}>Connect</SectionHeading>
        <ul className="grid grid-cols-2 gap-2 px-6 py-5 min-[370px]:grid-cols-3 md:grid-cols-4">
          {CONNECT_LINKS.map((link) => {
            const className = "tool-face flex w-full items-center justify-center gap-1.5 rounded-lg px-1 text-xs font-medium";
            const Icon = link.icon;
            return (
              <li key={link.label} className="flex min-w-0">
                {link.external ? (
                  <a href={link.href} data-ui-feedback="tap" target="_blank" rel="noopener noreferrer" className={className}>
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{link.label}</span>
                  </a>
                ) : (
                  <Link to={link.href} data-ui-feedback="tap" className={className}>
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{link.label}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <DashedDivider />

      {/* Experience */}
      <section aria-labelledby={SECTION_IDS.experience}>
        <SectionHeading id={SECTION_IDS.experience} className="pb-2">
          Experience
        </SectionHeading>
        <ul className="space-y-5 px-4 py-5 sm:px-6">
          {EXPERIENCE.map((job) => (
            <li key={job.company} className="flex items-center gap-3">
              <span className="bg-muted text-foreground flex size-10 shrink-0 items-center justify-center rounded-[10px] font-mono text-sm font-semibold select-none">
                {job.company === "Consica Labs" ? (
                  <ConsicaLogo className="size-6" aria-hidden />
                ) : (
                  <GraduationCap className="size-5" aria-hidden />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <h3 className="text-foreground min-w-0 text-[15px] leading-snug font-semibold">
                    {job.url ? (
                      <a
                        href={job.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="link-underline focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-[3px]"
                      >
                        {job.company}
                      </a>
                    ) : (
                      job.company
                    )}
                  </h3>
                  <p className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {job.start} - {job.end}
                  </p>
                </div>
                <p className="text-muted-foreground text-[13px] leading-snug">
                  {job.role} <span aria-hidden="true">•</span> {job.location}
                </p>
                {job.details && <p className="text-muted-foreground mt-1 text-[13px] leading-snug">{job.details}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <DashedDivider />

      {/* Projects */}
      <section className="relative" aria-labelledby={SECTION_IDS.projects}>
        <SideNote side="left">
          Built in Consica Labs.
          <br />
          Made for classrooms.
        </SideNote>
        <SectionHeading id={SECTION_IDS.projects}>Projects</SectionHeading>
        <ProjectGrid projects={FEATURED_PROJECTS} />
        <div className="screen-line-top screen-line-bottom relative mt-1 flex w-full items-center justify-center gap-2 px-4 py-2">
          <Link to="/projects" className={buttonVariants({ size: "sm" })}>
            See all projects
            <MoveRight aria-hidden />
          </Link>
        </div>
      </section>

      <DashedDivider />

      {/* Notebook */}
      <section aria-labelledby={SECTION_IDS.notebook}>
        <SectionHeading id={SECTION_IDS.notebook}>Notebook</SectionHeading>
        <ul className="divide-border divide-y">
          {FEATURED_NOTES.map((note) => (
            <li key={note.slug}>
              <Link
                to={`/notebook/${note.slug}`}
                data-cursor="read note"
                className="group hover:bg-muted focus-visible:ring-ring flex items-center gap-3 px-4 py-3 transition-colors focus-visible:ring-2 focus-visible:ring-inset"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-muted-foreground mb-1 flex flex-wrap items-center gap-x-2 font-mono text-xs">
                    <span className="text-foreground">{note.project}</span>
                    <span aria-hidden="true">·</span>
                    <span>{note.shortTag}</span>
                  </div>
                  <h3 className="text-base leading-snug font-semibold tracking-tight text-pretty">{note.title}</h3>
                </div>
                <MoveRight className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <DashedDivider />
        <Bookshelf />
        <div className="screen-line-top screen-line-bottom relative flex w-full items-center justify-center gap-2 px-4 py-2">
          <Link to="/notebook" className={buttonVariants({ size: "sm" })}>
            Open notebook
            <MoveRight aria-hidden />
          </Link>
        </div>
      </section>

      <DashedDivider />

      {/* Skills */}
      <section aria-labelledby={SECTION_IDS.stack}>
        <SectionHeading id={SECTION_IDS.stack}>Skills</SectionHeading>
        <div className="space-y-4 px-4 py-5 sm:px-5">
          {SKILL_GROUPS.map((group) => (
            <div key={group.label}>
              <h3 className="text-muted-foreground mb-2 font-mono text-xs tracking-wide">{group.label}</h3>
              <ul className="flex flex-wrap gap-2">
                {group.items.map((skill) => (
                  <li key={skill} className="flex">
                    <span className={TAG_CLASS}>
                      <TechIcon name={skill} />
                      {skill}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <DashedDivider />

      {/* Achievements */}
      <section aria-labelledby={SECTION_IDS.achievements}>
        <SectionHeading id={SECTION_IDS.achievements}>Achievements</SectionHeading>
        <ul className="pt-px">
          {ACHIEVEMENTS.map((item) => (
            <li key={item.title} className="screen-line-bottom relative last:after:hidden">
              <div className="flex gap-3 p-3 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/40">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-neutral-700 dark:bg-neutral-300" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="min-w-0 text-base leading-snug font-medium text-balance">{withBrands(item.title)}</h3>
                    <span className="text-muted-foreground shrink-0 font-mono text-xs tabular-nums">{item.period}</span>
                  </div>
                  <p className="text-muted-foreground text-sm leading-relaxed">{withBrands(item.description)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Focus areas + contact */}
      <div>
        <DashedDivider />
        <section aria-label="Areas of focus" className="border-border screen-line-top screen-line-bottom relative border-x px-5 py-8">
          <div className="relative mx-auto w-full max-w-xs sm:max-w-md md:max-w-lg">
            <div className="relative aspect-square w-full">
              <div aria-hidden="true" className="border-foreground/10 absolute top-0 left-1/2 h-[55%] w-[55%] -translate-x-1/2 rounded-full border" />
              <div aria-hidden="true" className="border-foreground/10 absolute top-[22%] left-[2%] h-[55%] w-[55%] rounded-full border" />
              <div aria-hidden="true" className="border-foreground/10 absolute top-[22%] right-[2%] h-[55%] w-[55%] rounded-full border" />
              <div aria-hidden="true" className="border-foreground/10 absolute bottom-0 left-1/2 h-[55%] w-[55%] -translate-x-1/2 rounded-full border" />
              <span className="text-foreground/50 absolute top-[14%] left-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-[10px] whitespace-nowrap sm:text-xs md:text-sm">
                {FOCUS_AREAS[0]}
              </span>
              <span className="text-foreground/50 absolute top-1/2 left-[15%] -translate-x-1/2 -translate-y-1/2 text-[10px] sm:text-xs md:text-sm">
                {FOCUS_AREAS[1]}
              </span>
              <span className="text-foreground/50 absolute top-1/2 right-[15%] translate-x-1/2 -translate-y-1/2 text-[10px] sm:text-xs md:text-sm">
                {FOCUS_AREAS[2]}
              </span>
              <span className="text-foreground/50 absolute bottom-[14%] left-1/2 -translate-x-1/2 translate-y-1/2 text-center text-[10px] leading-tight whitespace-pre-wrap sm:text-xs md:text-sm">
                {FOCUS_AREAS[3]}
              </span>
              <div className="border-background absolute top-1/2 left-1/2 size-14 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border-2 shadow-md sm:size-16 sm:border-4 md:size-20">
                <img alt="" loading="lazy" className="absolute inset-0 size-full object-cover" src={ME.avatarPhoto} />
              </div>
            </div>
          </div>

          <div id={SECTION_IDS.contact} className="flex w-full scroll-mt-20 flex-col items-center px-5 pt-2 pb-0 sm:px-10">
            <p className="mb-5 text-center text-sm text-balance opacity-70 md:text-lg">Still reading? That means something clicked. Let’s talk.</p>
            <Link
              to="/contact"
              className="focus-visible:ring-ring/50 inset-shadow group inline-flex cursor-pointer items-center self-center rounded-md border border-black/10 bg-black/[0.03] px-2 py-1 text-sm text-black shadow-md outline-none focus-visible:ring-[3px] dark:border-white/15 dark:bg-white/15 dark:text-white dark:shadow-[0_0_5px_rgba(255,255,255,0.1)]"
            >
              <span className="relative z-20 flex items-center gap-2 transition-[gap] duration-300 group-hover:gap-8">
                <span className="size-5 shrink-0 overflow-hidden rounded-full">
                  <img alt="" width={20} height={20} className="size-full object-cover" src={ME.avatar} />
                </span>
                <span
                  aria-hidden="true"
                  className="absolute left-6 flex -translate-x-full items-center opacity-0 transition-[transform,opacity] duration-300 group-hover:translate-x-0 group-hover:opacity-100"
                >
                  <MoveRight className="size-3.5" />
                  <span className="mr-2 ml-1 flex size-5 items-center justify-center rounded-full bg-black/10 text-[8px] dark:bg-white/10">You</span>
                </span>
                <span className="relative ml-0 block text-sm font-bold whitespace-nowrap transition-[margin-left] duration-300 group-hover:ml-4">
                  Get in touch
                </span>
              </span>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
