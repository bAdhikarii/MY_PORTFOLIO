import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEV_ENTRY = path.resolve(__dirname, "dev.html");

// https://vite.dev/config/
export default defineConfig({
  // dev.html is the Vite/TSX source entry. The root index.html is the built,
  // self-contained production page served directly by GitHub Pages (legacy
  // build from main root) and any static host without a build step.
  plugins: [
    react(),
    tailwindcss(),
    viteSingleFile(),
    {
      name: "dev-entry-at-root",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === "/" || req.url?.startsWith("/?")) req.url = "/dev.html" + (req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "");
          next();
        });
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: DEV_ENTRY,
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 5173,
    allowedHosts: true,
  },
});
