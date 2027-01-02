import { LuArrowRight, LuExternalLink } from "react-icons/lu";
import { SiGithub, SiYoutube } from "react-icons/si";
import { PROJECTS, SITE_URL, type Project } from "../data/content";

const LINK_ICON = {
  live: LuExternalLink,
  source: SiGithub,
  video: SiYoutube,
} as const;

function ProjectCard({ project }: { project: Project }) {
  return (
    <article data-sound="tick" className="group relative">
      <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-panel ring-1 ring-line">
        <img
          src={project.image}
          alt={`Screenshot of ${project.title}`}
          decoding="async"
          className="absolute inset-0 size-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transform-none"
        />
        <span
          className={`absolute left-3 top-3 rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide ${
            project.status === "live" ? "bg-emerald-500/90 text-white" : "bg-black/60 text-white"
          }`}
        >
          {project.status === "live" ? "Live" : "Building"}
        </span>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <h3 className="font-medium tracking-tight">
          <a
            href={`${SITE_URL}/projects`}
            target="_blank"
            rel="noopener noreferrer"
            className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-hot"
          >
            {project.title}
          </a>
        </h3>

        {project.links.length > 0 && (
          <div className="relative z-10 -my-1.5 -mr-1.5 ml-auto flex text-dim">
            {project.links.map((link) => {
              const Icon = LINK_ICON[link.kind];
              return (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={link.label}
                  data-sound="tick"
                  className="p-1.5 transition-colors hover:text-hot"
                >
                  <Icon className="size-4" aria-hidden="true" />
                </a>
              );
            })}
          </div>
        )}
      </div>

      <p className="mt-0.5 text-xs text-dim/80">{project.subheading}</p>
      <p className="mt-1 text-sm leading-relaxed text-dim">{project.description}</p>
      <p className="mt-2 font-mono text-xs text-dim/70">{project.stack}</p>
    </article>
  );
}

export default function Projects() {
  return (
    <>
      <div className="flex items-baseline justify-between">
        <h2 className="pb-6 pt-10 text-xl font-semibold tracking-tight">Projects</h2>
        <a
          data-sound="tick"
          href={`${SITE_URL}/projects`}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-1 text-sm text-dim transition-colors hover:text-hot"
        >
          View more
          <LuArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </a>
      </div>
      <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2">
        {PROJECTS.map((p) => (
          <ProjectCard key={p.slug} project={p} />
        ))}
      </div>
    </>
  );
}
