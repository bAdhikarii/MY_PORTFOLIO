import halftone from "@/assets/halftone.png";
import type { Project } from "@/data/projects";
import { GithubIcon, SMALL_TAG_CLASS } from "@/components/ui";
import { TechIcon, techLabel } from "@/components/TechIcon";
import { cn } from "@/utils/cn";

function ProjectMedia({ project }: { project: Project }) {
  const mediaClass = "max-h-[84%] w-auto max-w-[84%] rounded-[4px] shadow-lg";
  return (
    <div className="relative flex h-44 items-center justify-center bg-white transition-transform duration-500 ease-out group-hover/media:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/media:scale-100 sm:h-48">
      <img src={halftone} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" decoding="async" />
      {project.image ? (
        <img
          src={project.image.src}
          alt=""
          width={project.image.width}
          height={project.image.height}
          loading="lazy"
          decoding="async"
          className={cn("relative h-auto", mediaClass)}
        />
      ) : (
        <div className="bg-background text-foreground relative flex h-[80%] w-[82%] flex-col items-center justify-center gap-1 rounded-[4px] shadow-lg">
          <span className="font-pixel text-3xl">{project.title}</span>
          <span className="text-muted-foreground text-xs">{project.subheading}</span>
        </div>
      )}
    </div>
  );
}

export function ProjectCard({ project }: { project: Project }) {
  const { website, github } = project.links;
  const primary = website ?? github;
  const mediaClass =
    "group/media border-border focus-visible:ring-ring/50 block overflow-hidden rounded-md border outline-none focus-visible:ring-[3px]";
  return (
    <div className="group/card relative flex flex-1 flex-col gap-2">
      {primary ? (
        <a
          href={primary}
          aria-label={`Open ${project.title}`}
          data-cursor="view project"
          target="_blank"
          rel="noopener noreferrer"
          className={mediaClass}
        >
          <ProjectMedia project={project} />
        </a>
      ) : (
        <div className={mediaClass}>
          <ProjectMedia project={project} />
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 truncate text-[15px] leading-snug font-semibold">
          {primary ? (
            <a
              href={primary}
              data-cursor="open project"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary focus-visible:ring-ring/50 rounded-sm outline-none transition-colors focus-visible:ring-[3px]"
            >
              {project.title}
            </a>
          ) : (
            project.title
          )}
        </h3>
        <div className="flex shrink-0 items-center gap-1.5">
          {website && (
            <a href={website} data-ui-feedback="tap" target="_blank" rel="noopener noreferrer" className={SMALL_TAG_CLASS}>
              Live
            </a>
          )}
          {github && (
            <a href={github} data-ui-feedback="tap" target="_blank" rel="noopener noreferrer" className={SMALL_TAG_CLASS}>
              <GithubIcon className="size-3 shrink-0" aria-hidden />
              Code
            </a>
          )}
        </div>
      </div>
      <p className="text-muted-foreground truncate text-[13px] leading-snug">{project.description}</p>
      <ul className="flex flex-wrap gap-1">
        {project.technologies.slice(0, 4).map((tech) => (
          <li key={tech} className="flex">
            <span className={cn(SMALL_TAG_CLASS, "text-[11px]")}>
              <TechIcon name={tech} className="size-3 shrink-0" />
              {techLabel(tech)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Two-column grid with a centre rule and horizontal rules between rows, as on the original. */
export function ProjectGrid({ projects }: { projects: Project[] }) {
  return (
    <div className="relative">
      <div aria-hidden="true" className="bg-border pointer-events-none absolute top-0 bottom-0 left-1/2 z-0 hidden w-px sm:block" />
      <div className="relative grid grid-cols-1 sm:grid-cols-2">
        {projects.map((project, i) => (
          <div key={project.slug} className="contents">
            {i > 0 && i % 2 === 0 && (
              <div aria-hidden="true" className="screen-line-top screen-line-bottom col-span-2 hidden h-3 sm:block" />
            )}
            {i > 0 && <div aria-hidden="true" className="screen-line-top screen-line-bottom block h-3 sm:hidden" />}
            <div className="relative flex flex-col p-4">
              <ProjectCard project={project} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
