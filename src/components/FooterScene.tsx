import { Fragment, lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowUp, ArrowUpRight, Mail } from "lucide-react";
import { FOOTER_QUOTE, ME } from "@/lib/site";
import { Link } from "@/lib/router";
import { GithubIcon } from "@/components/ui";

const FooterEarth = lazy(() => import("@/components/FooterEarth").then((m) => ({ default: m.FooterEarth })));

const WORDS = (() => {
  const seen = new Map<string, number>();
  return FOOTER_QUOTE.quote.split(" ").map((word, i) => {
    const n = (seen.get(word) ?? 0) + 1;
    seen.set(word, n);
    return { id: `${word}-${n}`, word, delayMs: 75 * i };
  });
})();

export function FooterScene() {
  const stackRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const parallaxRef = useRef<HTMLDivElement>(null);
  const [stackVisible, setStackVisible] = useState(false);
  const [stageVisible, setStageVisible] = useState(false);
  const [mountEarth, setMountEarth] = useState(false);

  useEffect(() => {
    const stack = stackRef.current;
    const stage = stageRef.current;
    const observers: IntersectionObserver[] = [];
    if (stack) {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setStackVisible(true);
            io.disconnect();
          }
        },
        { rootMargin: "0px 0px -120px 0px", threshold: 0.5 },
      );
      io.observe(stack);
      observers.push(io);
    }
    if (stage) {
      const preload = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setMountEarth(true);
            preload.disconnect();
          }
        },
        { rootMargin: "400px 0px" },
      );
      preload.observe(stage);
      observers.push(preload);
      const reveal = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setStageVisible(true);
            reveal.disconnect();
          }
        },
        { rootMargin: "0px 0px -80px 0px", threshold: 0.1 },
      );
      reveal.observe(stage);
      observers.push(reveal);
    }
    return () => observers.forEach((o) => o.disconnect());
  }, []);

  const resetParallax = () => {
    const el = parallaxRef.current;
    if (!el) return;
    el.style.setProperty("--earth-x", "0px");
    el.style.setProperty("--earth-y", "0px");
    el.style.setProperty("--earth-r", "0deg");
  };

  const onStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    const el = parallaxRef.current;
    if (!el) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - rect.left) / rect.width - 0.5;
    const dy = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty("--earth-x", `${(16 * dx).toFixed(2)}px`);
    el.style.setProperty("--earth-y", `${(8 * dy).toFixed(2)}px`);
    el.style.setProperty("--earth-r", `${(1.2 * dx).toFixed(2)}deg`);
  };

  return (
    <footer data-footer-reveal="" className="bg-background relative w-full overflow-hidden border-t">
      <div
        ref={stackRef}
        data-visible={stackVisible ? "true" : undefined}
        className="footer-stack relative z-10 mx-auto flex max-w-3xl flex-col items-center px-6 pt-14 sm:pt-20"
      >
        <figure className="max-w-sm text-center">
          <blockquote className="quote-type text-foreground text-2xl leading-snug italic text-balance">
            <p>
              {WORDS.map((w) => (
                <Fragment key={w.id}>
                  {w.delayMs > 0 && " "}
                  <span
                    data-reveal=""
                    className="footer-word inline-block"
                    style={{ "--word-delay": `${w.delayMs}ms` } as CSSProperties}
                  >
                    {w.word}
                  </span>
                </Fragment>
              ))}
            </p>
          </blockquote>
          <figcaption
            data-reveal=""
            className="footer-item text-muted-foreground mt-4 font-mono text-[10px] tracking-[0.12em]"
            style={{ "--item-delay": "0ms" } as CSSProperties}
          >
            {FOOTER_QUOTE.attribution}
          </figcaption>
        </figure>

        <div data-reveal="" className="footer-item mt-7 w-full max-w-[19rem]" style={{ "--item-delay": "160ms" } as CSSProperties}>
          <a href={`mailto:${ME.email}`} className="group hover:bg-muted flex items-center justify-center gap-3 rounded-lg px-3 py-2">
            <span className="relative">
              <img alt="" width={30} height={30} className="size-[30px] rounded-full object-cover" src={ME.avatar} />
              <span className="border-background absolute -right-0.5 bottom-0 size-2.5 rounded-full border-2 bg-blue-500" />
            </span>
            <span className="text-sm leading-tight">
              <strong className="block font-medium">Have a project in mind?</strong>
              <span className="text-muted-foreground text-xs">Send me an email</span>
            </span>
            <Mail size={16} aria-hidden className="text-muted-foreground" />
          </a>
        </div>

        <div
          data-reveal=""
          className="footer-item mt-5 flex flex-col items-center gap-1 sm:flex-row sm:gap-6"
          style={{ "--item-delay": "320ms" } as CSSProperties}
        >
          <p className="text-muted-foreground text-center font-mono text-[10px] leading-relaxed tracking-[0.035em]">
            Made in Nepal · © {new Date().getFullYear()} {ME.name}
          </p>
        </div>

        <div data-reveal="" className="footer-item mt-4 flex gap-2" style={{ "--item-delay": "480ms" } as CSSProperties}>
          <Link to="/notebook" className="bg-muted hover:bg-secondary flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium">
            📚 Explore notebook <ArrowUpRight size={13} aria-hidden />
          </Link>
          <a href={ME.github} target="_blank" rel="noopener noreferrer" className="bg-muted flex size-9 items-center justify-center rounded-full" aria-label="GitHub">
            <GithubIcon className="size-4" />
          </a>
        </div>
      </div>

      <div
        ref={stageRef}
        data-reveal=""
        data-visible={stageVisible ? "true" : undefined}
        onPointerMove={onStagePointerMove}
        onPointerLeave={resetParallax}
        onPointerCancel={resetParallax}
        className="footer-earth-stage relative mt-2 h-48 overflow-hidden select-none sm:h-52"
      >
        <div aria-hidden="true" className="relative left-1/2 h-full w-[calc(100%+24px)] min-w-180 -translate-x-1/2">
          <div ref={parallaxRef} className="footer-earth-parallax h-full origin-bottom">
            {mountEarth ? (
              <Suspense fallback={null}>
                <FooterEarth />
              </Suspense>
            ) : null}
          </div>
        </div>
        <div className="absolute inset-x-4 top-[58%] z-10 flex -translate-y-1/2 justify-center">
          <a
            href="#top"
            className="bg-background/75 hover:bg-background flex items-center gap-2 rounded-full border border-white/30 px-4 py-2.5 font-mono text-[11px] tracking-wider shadow-sm backdrop-blur-sm transition-colors"
          >
            Back to top <ArrowUp size={12} aria-hidden />
          </a>
        </div>
      </div>
    </footer>
  );
}
