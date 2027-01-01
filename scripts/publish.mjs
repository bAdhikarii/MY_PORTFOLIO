// Keep the root index.html in sync with the production build.
// GitHub Pages (legacy build from main root) serves this file directly,
// so it must be self-contained and never reference /src/*.tsx.
import { copyFileSync } from "node:fs";

copyFileSync("dist/dev.html", "index.html");
console.log("Published dist/dev.html -> index.html");
