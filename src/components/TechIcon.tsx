import type { CSSProperties } from "react";
import {
  siApachekafka,
  siCplusplus,
  siDocker,
  siExpress,
  siFastapi,
  siGit,
  siGithubactions,
  siGo,
  siHuggingface,
  siJavascript,
  siKotlin,
  siKubernetes,
  siLinux,
  siMediapipe,
  siMongodb,
  siNextdotjs,
  siNodedotjs,
  siNpm,
  siOnnx,
  siPostgresql,
  siPython,
  siPytorch,
  siReact,
  siRedis,
  siRust,
  siSqlite,
  siTailwindcss,
  siTypescript,
  siVulkan,
  siWebassembly,
  siWebgpu,
  siModelcontextprotocol,
} from "simple-icons";
import { Database, FileText, ScanText, TerminalSquare } from "lucide-react";
import { cn } from "@/utils/cn";

type SimpleIcon = { hex: string; path: string };

const ALIASES: Record<string, string> = {
  "c++": "cplusplus",
  typescript: "typescript",
  javascript: "javascript",
  react: "react",
  reactjs: "react",
  nextjs: "nextdotjs",
  tailwindcss: "tailwindcss",
  nodejs: "nodedotjs",
  expressjs: "express",
  mongodb: "mongodb",
  postgresql: "postgresql",
  pdflib: "generic-pdf",
  tesseractjs: "generic-ocr",
  ocr: "generic-ocr",
  sql: "generic-sql",
  webcmd: "generic-cli",
  mcp: "modelcontextprotocol",
};

const BRAND: Record<string, SimpleIcon> = {
  apachekafka: siApachekafka,
  kafka: siApachekafka,
  cplusplus: siCplusplus,
  docker: siDocker,
  express: siExpress,
  fastapi: siFastapi,
  git: siGit,
  githubactions: siGithubactions,
  go: siGo,
  huggingface: siHuggingface,
  javascript: siJavascript,
  kotlin: siKotlin,
  kubernetes: siKubernetes,
  linux: siLinux,
  mediapipe: siMediapipe,
  mongodb: siMongodb,
  nextdotjs: siNextdotjs,
  nodedotjs: siNodedotjs,
  npm: siNpm,
  onnx: siOnnx,
  postgresql: siPostgresql,
  python: siPython,
  pytorch: siPytorch,
  react: siReact,
  redis: siRedis,
  rust: siRust,
  sqlite: siSqlite,
  tailwindcss: siTailwindcss,
  typescript: siTypescript,
  vulkan: siVulkan,
  webassembly: siWebassembly,
  webgpu: siWebgpu,
  modelcontextprotocol: siModelcontextprotocol,
};

const GENERIC: Record<string, typeof Database> = {
  "generic-sql": Database,
  "generic-pdf": FileText,
  "generic-ocr": ScanText,
  "generic-cli": TerminalSquare,
};

export function techSlug(name: string) {
  const key = name.toLowerCase().replace(/[^a-z0-9+]/g, "");
  return ALIASES[key] ?? key;
}

/** Brand colors that are too dark to read on a dark background get swapped for a light neutral. */
function darkVariant(hex: string) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.22 ? "#E1E3E5" : `#${hex}`;
}

export function TechIcon({ name, className = "size-3.5" }: { name: string; className?: string }) {
  const slug = techSlug(name);
  const Generic = GENERIC[slug];
  if (Generic) {
    return <Generic aria-hidden className={cn("text-muted-foreground shrink-0", className)} />;
  }
  const icon = BRAND[slug];
  if (!icon) return null;
  const style = { "--brand": `#${icon.hex}`, "--brand-dark": darkVariant(icon.hex) } as CSSProperties;
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn("shrink-0 fill-[var(--brand)] dark:fill-[var(--brand-dark)]", className)}
      style={style}
    >
      <path d={icon.path} />
    </svg>
  );
}

export function techLabel(name: string) {
  return name === "WebAssembly" ? "Wasm" : name;
}
