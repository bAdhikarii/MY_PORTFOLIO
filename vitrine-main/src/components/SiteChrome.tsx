import { GITHUB_MARK_PATH } from '@app/github-mark';
import { HOME_URL } from '@app/paths';
import { type ThemeMode, useTheme } from '@app/ThemeContext';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Separator } from '@ui-sdk/react/separator';
import { Moon, Sun } from 'lucide-react';
import { Link, NavLink } from 'react-router';

export { HOME_URL };
export const GITHUB_URL = 'https://github.com/felixpy/vitrine';
export const X_URL = 'https://x.com/gofelixpy';

function VitrineMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[var(--ink-primary)]"
    >
      <rect
        x="1.75"
        y="1.75"
        width="14.5"
        height="14.5"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5.25 11.75L9 9.5L12.75 11.75M9 5.5V9.5"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GitHubIcon({ className = 'h-[15px] w-[15px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={GITHUB_MARK_PATH} />
    </svg>
  );
}

function XIcon({ className = 'h-[13.5px] w-[13.5px]' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

interface SiteHeaderProps {
  onBrandClick?: () => void;
}

export function SiteHeader({ onBrandClick }: SiteHeaderProps) {
  const { theme, setTheme } = useTheme();

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-header)] pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-2 px-4 sm:h-16 sm:gap-4 sm:px-8 lg:px-10">
        <div className="flex min-w-0 items-center gap-3 sm:gap-5">
          <Link
            to="/"
            onClick={onBrandClick}
            className="flex shrink-0 items-center gap-2 text-left transition-opacity hover:opacity-80 sm:gap-2.5"
          >
            <VitrineMark />
            <span className="text-[15px] font-semibold tracking-[-0.025em] text-[var(--ink-primary)]">
              Vitrine
            </span>
          </Link>

          <Separator orientation="vertical" className="h-4 w-px bg-[var(--border-hairline)]" />

          <nav aria-label="Primary navigation" className="flex items-center gap-3.5 sm:gap-5">
            <NavLink
              to="/"
              end
              onClick={onBrandClick}
              className={({ isActive }) =>
                `text-[13px] tracking-[-0.01em] transition-colors ${
                  isActive
                    ? 'font-medium text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`
              }
            >
              Works
            </NavLink>
            <NavLink
              to="/skills"
              className={({ isActive }) =>
                `text-[13px] tracking-[-0.01em] transition-colors ${
                  isActive
                    ? 'font-medium text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`
              }
            >
              Skills
            </NavLink>
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <nav aria-label="Social links" className="hidden items-center gap-0.5 sm:flex sm:gap-1">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer noopener"
              aria-label="GitHub — felixpy/vitrine"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-pill)] hover:text-[var(--ink-primary)]"
            >
              <GitHubIcon />
            </a>
            <a
              href={X_URL}
              target="_blank"
              rel="noreferrer noopener"
              aria-label="X — @gofelixpy"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-pill)] hover:text-[var(--ink-primary)]"
            >
              <XIcon />
            </a>
          </nav>

          <Separator
            orientation="vertical"
            className="hidden h-4 w-px bg-[var(--border-hairline)] sm:block"
          />

          <SegmentedControl<ThemeMode>
            aria-label="Color theme"
            value={theme}
            onValueChange={(next) => {
              if (next) setTheme(next);
            }}
            className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
          >
            <SegmentedControlIndicator className="rounded-full bg-[var(--ink-primary)]" />
            <SegmentedControlItem
              value="light"
              aria-label="Day theme"
              className="relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] data-checked:text-[var(--bg-canvas)] sm:px-3"
            >
              <Sun className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Day</span>
            </SegmentedControlItem>
            <SegmentedControlItem
              value="dark"
              aria-label="Night theme"
              className="relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)] data-checked:text-[var(--bg-canvas)] sm:px-3"
            >
              <Moon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Night</span>
            </SegmentedControlItem>
          </SegmentedControl>
        </div>
      </div>
    </header>
  );
}

interface SiteFooterProps {
  webglFallback?: boolean;
}

export function SiteFooter({ webglFallback = false }: SiteFooterProps) {
  return (
    <footer className="mt-16 flex items-center justify-between gap-4 border-t border-[var(--border-hairline)] pt-6 text-[12.5px] text-[var(--ink-muted)] sm:mt-20">
      <div className="flex items-center gap-2 truncate">
        <span>
          <span className="font-medium text-[var(--ink-secondary)]">Vitrine</span> by{' '}
          <a
            href={HOME_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="font-medium text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
          >
            felixpy
          </a>
        </span>
        {webglFallback && (
          <span className="hidden text-[11px] text-[var(--accent-warn)] sm:inline">
            · WebGL2 mode
          </span>
        )}
      </div>

      <nav aria-label="Footer links" className="flex shrink-0 items-center gap-2.5">
        <a
          href={GITHUB_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
        >
          GitHub
        </a>
        <span aria-hidden="true" className="opacity-35">
          ·
        </span>
        <a
          href={X_URL}
          target="_blank"
          rel="noreferrer noopener"
          className="text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
        >
          @gofelixpy
        </a>
      </nav>
    </footer>
  );
}
