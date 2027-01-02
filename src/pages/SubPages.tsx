import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, Copy, Mail, MoveRight, Search, Send } from "lucide-react";
import { ME, SITE_TITLE } from "@/lib/site";
import { PROJECTS } from "@/data/projects";
import { NOTES, readingMinutes } from "@/data/notes";
import { Link, useDocumentTitle } from "@/lib/router";
import { ProjectGrid } from "@/components/ProjectCard";
import { Bookshelf } from "@/components/Bookshelf";
import { ConsicaLogo, DashedDivider, FacebookIcon, LinkedinIcon, SectionHeading, XIcon, buttonVariants } from "@/components/ui";
import { cn } from "@/utils/cn";

/* ------------------------------ page header ------------------------------- */

function PageHeader({ eyebrow, title, right }: { eyebrow: ReactNode; title: string; right?: ReactNode }) {
  return (
    <>
      <DashedDivider />
      <div className="screen-line-bottom relative w-full px-6 py-2">
        <p className="text-xl font-medium text-neutral-400 sm:text-2xl dark:text-neutral-500">{eyebrow}</p>
      </div>
      <h1 className="screen-line-bottom relative px-4 py-1.5 text-xl font-semibold tracking-tight text-balance sm:text-2xl">{title}</h1>
      <div className="screen-line-bottom relative flex items-center justify-between gap-3 p-2">
        <Link
          to="/"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex h-7 shrink-0 items-center gap-2 rounded-md px-1 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px]"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Home
        </Link>
        {right}
      </div>
      <DashedDivider />
    </>
  );
}

function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="border-input focus-within:border-ring focus-within:ring-ring/50 flex h-9 w-44 min-w-0 items-center gap-2 rounded-lg border px-2.5 transition-[border-color,box-shadow] focus-within:ring-[3px] sm:w-64">
      <Search className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-sm outline-none [&::-webkit-search-cancel-button]:hidden"
      />
    </label>
  );
}

/* -------------------------------- projects -------------------------------- */

export function ProjectsPage() {
  useDocumentTitle(`Projects | ${ME.name}`);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PROJECTS;
    return PROJECTS.filter((p) =>
      [p.title, p.subheading, p.description, ...p.technologies].some((s) => s.toLowerCase().includes(q)),
    );
  }, [query]);

  return (
    <main>
      <PageHeader
        eyebrow="Projects"
        title="Everything I've shipped"
        right={<SearchBox value={query} onChange={setQuery} placeholder="Search projects…" label="Search projects" />}
      />
      <p role="status" className="sr-only">
        {filtered.length} projects found
      </p>
      {filtered.length ? (
        <ProjectGrid projects={filtered} />
      ) : (
        <p className="text-muted-foreground px-6 py-10 text-center text-sm">No projects match “{query}”.</p>
      )}
      <div className="screen-line-top relative h-3" aria-hidden="true" />
    </main>
  );
}

/* -------------------------------- notebook -------------------------------- */

export function NotebookPage() {
  useDocumentTitle(`Notebook | ${ME.name}`);
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NOTES;
    return NOTES.filter((n) => [n.title, n.summary, n.project, n.tags].some((s) => s.toLowerCase().includes(q)));
  }, [query]);

  return (
    <main>
      <PageHeader
        eyebrow="Notebook"
        title="Notes from building my projects"
        right={<SearchBox value={query} onChange={setQuery} placeholder="Search notes…" label="Search notes" />}
      />
      <p role="status" className="sr-only">
        {filtered.length} notes found
      </p>
      <ul className="divide-border divide-y">
        {filtered.map((note) => (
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
                  <span>{note.tags}</span>
                  <span aria-hidden="true">·</span>
                  <span>{readingMinutes(note)} min read</span>
                </div>
                <h2 className="text-base leading-snug font-semibold tracking-tight text-pretty">{note.title}</h2>
                <p className="text-muted-foreground mt-1 max-w-prose text-sm text-pretty">{note.summary}</p>
              </div>
              <MoveRight className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
        {filtered.length === 0 && <li className="text-muted-foreground px-6 py-10 text-center text-sm">No notes match “{query}”.</li>}
      </ul>
      <DashedDivider />
      <Bookshelf />
    </main>
  );
}

/* ------------------------------- note article ------------------------------ */

export function NotePage({ slug }: { slug: string }) {
  const index = NOTES.findIndex((n) => n.slug === slug);
  const note = NOTES[index];
  useDocumentTitle(note ? `${note.title} | ${ME.name}` : SITE_TITLE);

  if (!note) {
    return (
      <main>
        <PageHeader eyebrow="Notebook" title="That note doesn’t exist" />
        <div className="px-6 py-10 text-center">
          <Link to="/notebook" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft aria-hidden />
            All notes
          </Link>
        </div>
      </main>
    );
  }

  const next = NOTES[(index + 1) % NOTES.length];

  return (
    <main>
      <DashedDivider />
      <div className="screen-line-bottom relative w-full px-6 py-2">
        <p className="text-xl font-medium text-neutral-400 sm:text-2xl dark:text-neutral-500">Notebook / {note.project}</p>
      </div>
      <article>
        <header className="screen-line-bottom space-y-3 px-4 py-5 sm:px-8 sm:py-7">
          <div className="text-muted-foreground font-mono text-xs">
            {note.tags} · {readingMinutes(note)} min read
          </div>
          <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl">{note.title}</h1>
          <p className="text-muted-foreground text-pretty sm:text-lg">{note.summary}</p>
        </header>
        <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
          {note.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-xl font-semibold tracking-tight">{section.heading}</h2>
              {section.paragraphs.map((p) => (
                <p key={p.slice(0, 40)} className="leading-7 text-pretty">
                  {p}
                </p>
              ))}
            </section>
          ))}
          {note.repo && (
            <a href={note.repo} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
              {note.project} on GitHub
              <ArrowUpRight aria-hidden />
            </a>
          )}
        </div>
      </article>
      <div className="screen-line-top screen-line-bottom relative flex w-full flex-wrap items-center justify-between gap-2 px-4 py-2">
        <Link to="/notebook" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <ArrowLeft aria-hidden />
          All notes
        </Link>
        <Link to={`/notebook/${next.slug}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Next · {next.project}
          <ChevronRight aria-hidden />
        </Link>
      </div>
    </main>
  );
}

/* --------------------------------- contact -------------------------------- */

const MIN_MESSAGE = 10;

export function ContactPage() {
  useDocumentTitle(`Contact | ${ME.name}`);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [referral, setReferral] = useState("");
  const [copied, setCopied] = useState(false);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && message.trim().length >= MIN_MESSAGE;

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(ME.email);
    } catch {
      const el = document.createElement("textarea");
      el.value = ME.email;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || referral) return;
    const subject = encodeURIComponent(`Hello from ${email}`);
    const body = encodeURIComponent(`${message.trim()}\n\n— ${email}`);
    window.location.href = `mailto:${ME.email}?subject=${subject}&body=${body}`;
  };

  const routeClass =
    "group focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left outline-none transition-all focus-visible:ring-[3px]";
  const inputClass =
    "placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 flex w-full min-w-0 rounded-md border bg-transparent px-3 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] md:text-sm";

  return (
    <main>
      <PageHeader
        eyebrow="Contact"
        title="Let's talk about what you're building"
        right={
          <span className="border-border bg-muted/30 text-muted-foreground rounded-full border px-3 py-1 text-xs font-medium sm:text-sm">
            Nepal · NPT
          </span>
        }
      />
      <SectionHeading>Fastest routes</SectionHeading>
      <div className="grid grid-cols-1 gap-2 px-4 py-5 sm:grid-cols-2 sm:px-6">
        <a href={`mailto:${ME.email}`} target="_blank" rel="noopener noreferrer" className={cn(routeClass, "bg-foreground text-background hover:opacity-90")}>
          <span className="bg-background/15 flex size-8 shrink-0 items-center justify-center rounded-md">
            <Mail className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Send an email</span>
            <span className="text-background/70 block truncate text-xs">{ME.email}</span>
          </span>
          <ArrowUpRight className="size-4 shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </a>
        <a
          href={ME.website}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(routeClass, "border-border bg-background border hover:border-neutral-400 dark:hover:border-neutral-600")}
        >
          <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
            <ConsicaLogo className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Visit Consica Labs</span>
            <span className="text-muted-foreground block truncate text-xs">consicalabs.com</span>
          </span>
          <ArrowUpRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </a>
        <a
          href={ME.linkedin}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(routeClass, "border-border bg-background border hover:border-neutral-400 dark:hover:border-neutral-600")}
        >
          <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
            <LinkedinIcon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Connect on LinkedIn</span>
            <span className="text-muted-foreground block truncate text-xs">Bikram Adhikari</span>
          </span>
          <ArrowUpRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </a>
        <a
          href={ME.x}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(routeClass, "border-border bg-background border hover:border-neutral-400 dark:hover:border-neutral-600")}
        >
          <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
            <XIcon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Follow on X</span>
            <span className="text-muted-foreground block truncate text-xs">@bikram_consica</span>
          </span>
          <ArrowUpRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </a>
        <a
          href={ME.facebook}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(routeClass, "border-border bg-background border hover:border-neutral-400 dark:hover:border-neutral-600")}
        >
          <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md">
            <FacebookIcon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">Follow on Facebook</span>
            <span className="text-muted-foreground block truncate text-xs">badhikari.consica</span>
          </span>
          <ArrowUpRight className="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
        </a>
      </div>

      <DashedDivider />
      <SectionHeading>Send a message</SectionHeading>
      <div className="px-4 py-5 sm:px-6">
        <p className="text-muted-foreground mb-5 max-w-prose text-sm leading-relaxed">
          Write your message here, then review and send it in your email app.
        </p>
        <form className="space-y-5" noValidate onSubmit={onSubmit}>
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="contact-referral">Referral code</label>
            <input id="contact-referral" type="text" tabIndex={-1} autoComplete="off" name="referral_code" value={referral} onChange={(e) => setReferral(e.target.value)} />
          </div>
          <div className="space-y-2">
            <label htmlFor="contact-email" className="flex items-center gap-2 text-sm leading-none font-medium select-none">
              Your email
            </label>
            <input
              id="contact-email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="you@example.com"
              maxLength={254}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={cn(inputClass, "h-9 py-1")}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="contact-message" className="flex items-center gap-2 text-sm leading-none font-medium select-none">
              Your message
            </label>
            <textarea
              id="contact-message"
              name="message"
              rows={6}
              placeholder="What are you building, and where do you want help?"
              maxLength={2000}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={cn(inputClass, "min-h-32 resize-none py-2")}
            />
            <p className="text-muted-foreground text-xs">At least {MIN_MESSAGE} characters so I know what you need.</p>
          </div>
          <div className="space-y-2 pt-1">
            <button
              type="submit"
              disabled={!valid}
              className="bg-foreground text-background focus-visible:ring-ring/50 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md text-sm font-semibold whitespace-nowrap shadow-xs transition-opacity outline-none hover:opacity-90 focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4"
            >
              <Send aria-hidden />
              Open email app
            </button>
            <button
              type="button"
              onClick={copyEmail}
              className="border-border bg-background hover:bg-accent focus-visible:ring-ring/50 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border text-sm font-medium shadow-xs transition-colors outline-none focus-visible:ring-[3px] [&_svg]:size-4"
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Email copied" : "Copy email address"}
            </button>
            <p role="status" className="sr-only">
              {copied ? "Email address copied" : ""}
            </p>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
              <p className="text-muted-foreground ml-auto">
                To <span className="text-foreground font-medium">{ME.email}</span>
              </p>
            </div>
          </div>
        </form>
      </div>
    </main>
  );
}
