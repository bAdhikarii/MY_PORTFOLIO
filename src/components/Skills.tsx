import type { IconType } from "react-icons";
import {
  SiArduino,
  SiCss,
  SiFlutter,
  SiFramer,
  SiHtml5,
  SiJavascript,
  SiKotlin,
  SiMaterialdesign,
  SiNextdotjs,
  SiNodedotjs,
  SiPython,
  SiPytorch,
  SiReact,
  SiThreedotjs,
  SiTypescript,
} from "react-icons/si";
import { SKILL_GROUPS } from "../data/content";

const ICONS: Record<string, IconType> = {
  TypeScript: SiTypescript,
  JavaScript: SiJavascript,
  Python: SiPython,
  Kotlin: SiKotlin,
  HTML5: SiHtml5,
  CSS3: SiCss,
  React: SiReact,
  "Next.js": SiNextdotjs,
  "Node.js": SiNodedotjs,
  "Three.js": SiThreedotjs,
  Flutter: SiFlutter,
  "Material 3": SiMaterialdesign,
  "Framer Motion": SiFramer,
  PyTorch: SiPytorch,
  Arduino: SiArduino,
};

export default function Skills() {
  return (
    <div className="space-y-6">
      {SKILL_GROUPS.map((group) => (
        <div key={group.label}>
          <h3 className="mb-2.5 font-mono text-xs uppercase tracking-wider text-dim">{group.label}</h3>
          <div className="flex flex-wrap items-center gap-2">
            {group.items.map((item, i) => {
              const Icon = ICONS[item];
              return (
                <span
                  key={item}
                  style={{ ["--d" as string]: `${(0.02 * i).toFixed(2)}s` }}
                  data-sound="tick"
                  className="rise group relative flex min-w-fit cursor-pointer select-none items-center justify-center gap-2 overflow-hidden rounded-lg border border-line bg-transparent px-2 py-1 text-dim transition-[color,background-color,border-color,transform] duration-300 ease-out hover:z-10 hover:scale-[1.04] hover:border-ink/65 hover:bg-panel hover:text-ink/65"
                >
                  {Icon && (
                    <span className="text-sm text-dim transition-colors group-hover:text-ink">
                      <Icon aria-hidden="true" />
                    </span>
                  )}
                  <span className="whitespace-nowrap text-sm font-medium text-dim transition-colors group-hover:text-ink">
                    {item}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
