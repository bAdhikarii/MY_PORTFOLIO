import { copyTextToClipboard } from '@app/clipboard';
import { SKILLS, SKILLS_INSTALL_COMMAND, SKILLS_INSTALL_PROMPT } from '@app/skills-registry';
import { SiteFooter, SiteHeader } from '@components/SiteChrome';
import { Button } from '@ui-sdk/react/button';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { ArrowUpRight, Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

type InstallMode = 'npx' | 'prompt';

export function SkillsPage() {
  const [installMode, setInstallMode] = useState<InstallMode>('npx');
  const [copiedMode, setCopiedMode] = useState<InstallMode | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (!copiedMode) return;
    const timer = window.setTimeout(() => setCopiedMode(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedMode]);

  const activeSnippet = installMode === 'npx' ? SKILLS_INSTALL_COMMAND : SKILLS_INSTALL_PROMPT;
  const isCopied = copiedMode === installMode;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(activeSnippet);
    if (ok) setCopiedMode(installMode);
  };

  return (
    <div className="relative min-h-dvh bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Subtle architectural top light wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px]"
        style={{ background: 'var(--ambient-top)' }}
      />

      <SiteHeader />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 pt-8 pb-[max(4rem,env(safe-area-inset-bottom))] sm:px-8 sm:pt-14 sm:pb-20 lg:px-10 lg:pt-16">
        {/* Editorial opening + elevated npx / Prompt install dock */}
        <section className="vitrine-reveal grid grid-cols-1 gap-6 pb-8 sm:pb-10 lg:grid-cols-12 lg:items-end lg:gap-8">
          <div className="lg:col-span-7">
            <h1 className="text-balance text-[clamp(2.15rem,3.5vw,3.15rem)] leading-[1.06] font-medium tracking-[-0.04em] text-[var(--ink-primary)]">
              Agent skills for real-time 3D.
            </h1>
            <p className="mt-3 max-w-[48ch] text-[14.5px] leading-[1.6] text-[var(--ink-secondary)]">
              Five open-source skills for directing, building, auditing, and capturing interactive
              3D worlds.
            </p>
          </div>

          <div className="w-full lg:col-span-5 lg:max-w-[440px] lg:justify-self-end">
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5">
              <div className="flex items-center justify-between gap-2 px-1 pt-0.5 pb-1.5">
                <SegmentedControl<InstallMode>
                  aria-label="Install method"
                  value={installMode}
                  onValueChange={(next) => {
                    if (next) setInstallMode(next);
                  }}
                  className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5"
                >
                  <SegmentedControlIndicator className="rounded-full bg-[var(--ink-primary)]" />
                  <SegmentedControlItem
                    value="npx"
                    className="relative z-10 cursor-pointer rounded-full px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] data-checked:text-[var(--bg-canvas)]"
                  >
                    npx
                  </SegmentedControlItem>
                  <SegmentedControlItem
                    value="prompt"
                    className="relative z-10 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] data-checked:text-[var(--bg-canvas)]"
                  >
                    Prompt
                  </SegmentedControlItem>
                </SegmentedControl>

                <Button
                  onClick={() => void handleCopy()}
                  aria-label={isCopied ? 'Copied' : `Copy ${installMode} install snippet`}
                  className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-pill)] hover:text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-brand)]"
                >
                  {isCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--accent-ok)]" />
                      <span className="text-[var(--accent-ok)]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </Button>
              </div>

              <Button
                onClick={() => void handleCopy()}
                aria-label={`Copy ${activeSnippet}`}
                className="flex w-full cursor-pointer items-start gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-left transition-colors hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-brand)]"
              >
                {installMode === 'npx' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="shrink-0 font-mono text-[12px] leading-[1.5] text-[var(--ink-muted)] select-none"
                    >
                      $
                    </span>
                    <code className="min-w-0 font-mono text-[12px] leading-[1.5] break-all text-[var(--ink-primary)]">
                      {SKILLS_INSTALL_COMMAND}
                    </code>
                  </>
                ) : (
                  <span className="text-[12.5px] leading-[1.5] text-[var(--ink-primary)]">
                    {SKILLS_INSTALL_PROMPT}
                  </span>
                )}
              </Button>
            </div>
          </div>
        </section>

        {/* Full-width hairline single-column directory */}
        <main aria-label="Agent skills directory">
          <ol className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {SKILLS.map((skill, index) => (
              <li key={skill.slug}>
                <a
                  href={skill.githubUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="group/row -mx-3 flex flex-col gap-1.5 rounded-xl px-3 py-4 transition-colors hover:bg-[var(--bg-surface)]/80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-brand)] sm:-mx-4 sm:px-4 md:flex-row md:items-baseline md:gap-6 md:py-5"
                >
                  {/* Index + slug + mobile role & arrow */}
                  <div className="flex items-baseline justify-between gap-3 md:w-[270px] md:shrink-0 md:justify-start md:gap-5 lg:w-[300px]">
                    <div className="flex min-w-0 items-baseline gap-3.5 sm:gap-4">
                      <span className="w-5 shrink-0 font-mono text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="truncate font-mono text-[13.5px] font-medium tracking-[-0.015em] text-[var(--ink-primary)]">
                        {skill.slug}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 md:hidden">
                      <span className="hidden text-[11.5px] text-[var(--ink-muted)] min-[360px]:inline">
                        {skill.role}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5 text-[var(--ink-muted)] transition-transform duration-200 group-hover/row:translate-x-0.5 group-hover/row:-translate-y-0.5 group-hover/row:text-[var(--ink-primary)]"
                      />
                    </div>
                  </div>

                  {/* Role column (desktop) */}
                  <span className="hidden w-[124px] shrink-0 text-[12.5px] text-[var(--ink-muted)] md:inline lg:w-[144px]">
                    {skill.role}
                  </span>

                  {/* Concise single-line description */}
                  <p className="min-w-0 flex-1 pl-[34px] text-[13.5px] leading-[1.6] text-[var(--ink-secondary)] sm:pl-9 md:pl-0">
                    {skill.summary}
                  </p>

                  {/* External GitHub indicator (desktop) */}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="hidden h-4 w-4 shrink-0 self-center text-[var(--ink-muted)] transition-transform duration-200 group-hover/row:translate-x-0.5 group-hover/row:-translate-y-0.5 group-hover/row:text-[var(--ink-primary)] md:block"
                  />
                </a>
              </li>
            ))}
          </ol>
        </main>

        <SiteFooter />
      </div>
    </div>
  );
}
