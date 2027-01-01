// Publish the self-contained production build to the two places a static host
// may look for it:
//
//  1. ./index.html — repo root. GitHub Pages (legacy build from main root) and
//     any host that serves the repository as-is need the BUILT page here, since
//     browsers cannot execute /src/main.tsx.
//  2. ./dist/index.html — hosts whose publish directory is `dist`
//     (Render, Netlify, Vercel, Surge...). Vite names the output after its
//     entry (dev.html), so rename it to the conventional index.html.
//
// Both files are identical and fully self-contained (JS, CSS and fonts inlined),
// so they work at any path or domain.
import { copyFileSync, existsSync } from "node:fs";

const built = "dist/dev.html";
if (!existsSync(built)) {
  console.error(`Missing ${built} — did vite build run?`);
  process.exit(1);
}

copyFileSync(built, "index.html");
copyFileSync(built, "dist/index.html");
console.log(`Published ${built} -> index.html and dist/index.html`);
