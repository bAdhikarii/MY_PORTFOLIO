import { RouterProvider, useRoute } from "@/lib/router";
import { ThemeProvider, UiFeedbackProvider } from "@/components/providers";
import { Navbar } from "@/components/Navbar";
import { FooterScene } from "@/components/FooterScene";
import { UserCursor } from "@/components/UserCursor";
import { HomePage } from "@/pages/Home";
import { ContactPage, NotebookPage, NotePage, ProjectsPage } from "@/pages/SubPages";

function Page() {
  const { path } = useRoute();
  if (path === "/") return <HomePage />;
  if (path === "/projects") return <ProjectsPage />;
  if (path === "/notebook") return <NotebookPage />;
  if (path.startsWith("/notebook/")) return <NotePage slug={path.slice("/notebook/".length)} />;
  if (path === "/contact") return <ContactPage />;
  return <NotePage slug="__missing__" />;
}

function Shell() {
  const { path } = useRoute();
  return (
    <div id="top" className="min-h-dvh">
      <a
        href="#main"
        className="focus:bg-background focus:ring-ring/50 sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:border focus:px-3 focus:py-2 focus:text-sm focus:ring-[3px]"
      >
        Skip to content
      </a>
      <Navbar />
      <div className="margin-dots" aria-hidden="true" />
      <div className="mx-auto w-full max-w-[768px]">
        <div className="relative">
          <div aria-hidden="true" className="border-border pointer-events-none absolute top-0 bottom-0 z-20 hidden border-r md:left-0 md:block dark:opacity-60" />
          <div aria-hidden="true" className="border-border pointer-events-none absolute top-0 bottom-0 z-20 hidden border-l md:right-0 md:block dark:opacity-60" />
          <div id="main" className="bg-background relative z-10 [&>:first-child:not(.portfolio-home)]:pt-20">
            <div key={path} className="contents">
              <Page />
            </div>
            <FooterScene />
          </div>
        </div>
      </div>

      {/* bottom-of-viewport dither fade */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[41]"
        style={{
          height: 40,
          backgroundImage: "repeating-conic-gradient(var(--muted) 0% 25%, transparent 0% 50%)",
          backgroundSize: "8px 8px",
          WebkitMaskImage:
            "linear-gradient(to top, black 0% 20%, rgba(0,0,0,0.8) 20% 40%, rgba(0,0,0,0.6) 40% 60%, rgba(0,0,0,0.4) 60% 80%, rgba(0,0,0,0.2) 80% 100%)",
          maskImage:
            "linear-gradient(to top, black 0% 20%, rgba(0,0,0,0.8) 20% 40%, rgba(0,0,0,0.6) 40% 60%, rgba(0,0,0,0.4) 60% 80%, rgba(0,0,0,0.2) 80% 100%)",
        }}
      />
      <div
        aria-hidden="true"
        className="from-background pointer-events-none fixed inset-x-0 bottom-0 z-40 h-14 bg-linear-to-t to-transparent backdrop-blur-[5px] select-none [mask-image:linear-gradient(to_top,black_10%,transparent)] dark:[mask-image:linear-gradient(to_top,black_20%,transparent)]"
      />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <UiFeedbackProvider>
        <RouterProvider>
          <UserCursor />
          <Shell />
        </RouterProvider>
      </UiFeedbackProvider>
    </ThemeProvider>
  );
}
