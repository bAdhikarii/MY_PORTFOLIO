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
  plugins: [viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
