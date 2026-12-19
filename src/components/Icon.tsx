import { ICON_PATHS } from "../i18n";

export function Icon({ name, className }: { name: string; className?: string }) {
  const d = ICON_PATHS[name] ?? ICON_PATHS.clear;
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}
