import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    // GitHub Pages is configured to publish the static site from `docs/`
    // on the main branch (static-hosting friendly, no server required).
    outDir: "docs",
    rollupOptions: {
      output: {
        // Stable names so the dual-mode root index.html can reference the
        // built entry/CSS directly without needing a hash-sync step.
        entryFileNames: "assets/app.js",
        assetFileNames: "assets/[name][extname]",
        manualChunks: {
          three: ["three"],
          vendor: ["react", "react-dom"],
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
