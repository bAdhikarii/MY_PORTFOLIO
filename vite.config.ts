import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  server: { allowedHosts: [".e2b.app"] },
  // No framework plugins: root index.html is a fully self-contained static
  // page (assembled by scripts/build-isle.py); Vite only single-file inlines
  // it for the dist deploy artifact (G17 — React shell removed 2026-12-22).
  // assets/ (the garden visitor, streamed in after the first frame) is not
  // inlined: copy it next to dist/index.html so the same relative URL works.
  plugins: [
    viteSingleFile(),
    {
      name: "copy-isle-assets",
      closeBundle() {
        const from = path.resolve(__dirname, "assets");
        if (fs.existsSync(from)) fs.cpSync(from, path.resolve(__dirname, "dist/assets"), { recursive: true });
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
