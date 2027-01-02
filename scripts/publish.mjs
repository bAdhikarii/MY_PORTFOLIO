import { existsSync } from "node:fs";
import { copyFile, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "dist");
const devOutput = path.join(distDir, "dev.html");
const distIndex = path.join(distDir, "index.html");
const rootIndex = path.join(root, "index.html");

const builtPage = [devOutput, distIndex].find((candidate) => existsSync(candidate));
if (!builtPage) {
  throw new Error("Vite did not produce an HTML entry in dist/.");
}

if (builtPage !== distIndex) {
  await copyFile(builtPage, distIndex);
}
await copyFile(builtPage, rootIndex);

if (builtPage === devOutput) {
  await unlink(devOutput);
}

console.log("Published the self-contained page to index.html and dist/index.html.");
