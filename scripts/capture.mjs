#!/usr/bin/env node
/**
 * Headless capture for Isle of Reverie — the repo's codified screenshot recipe.
 *
 *   node scripts/capture.mjs [--url URL] [--out shot.png] [--w 1280] [--h 720]
 *                            [--dpr 1] [--panel]
 *
 * Waits for the app's `body[data-ready="yes"]` signal (reporting the on-screen
 * failure notice if it never arrives), then screenshots through CDP — regular
 * page.screenshot() times out on this WebGL scene under swiftshader.
 *
 * Requires dev-only deps (kept out of package.json to keep installs lean):
 *   npm i -D playwright-core @sparticuz/chromium
 */
import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : dflt;
};
const flag = (name) => argv.includes(`--${name}`);

const url = opt("url", "http://localhost:5173/?view=garden&clock=noon&weather=clear&season=spring");
const out = opt("out", "capture.png");
const width = Number(opt("w", "1280"));
const height = Number(opt("h", "720"));
const dpr = Number(opt("dpr", "1"));
const wantPanel = flag("panel");

let playwright;
let sparticuz;
try {
  playwright = await import("playwright-core");
  sparticuz = (await import("@sparticuz/chromium")).default;
} catch {
  console.error("Missing capture dependencies. Install with:\n  npm i -D playwright-core @sparticuz/chromium");
  process.exit(1);
}

// Chromium needs its bundled runtime libs; restore them if /tmp was wiped.
const libDir = "/tmp/al2023/lib";
if (!existsSync(libDir)) {
  const tarBr = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@sparticuz", "chromium", "bin", "al2023.tar.br");
  if (existsSync(tarBr)) {
    try {
      execFileSync("bash", [
        "-c",
        `set -e
         d=$(mktemp -d)
         node -e 'const z=require("zlib"),fs=require("fs");fs.writeFileSync(process.argv[1],z.brotliDecompressSync(fs.readFileSync(process.argv[2])))' "$d/a.tar" "${tarBr}"
         tar -xf "$d/a.tar" -C "$d"
         mkdir -p /tmp/al2023
         rm -rf /tmp/al2023/lib
         mv "$d/lib" /tmp/al2023/lib
         rm -rf "$d"`,
      ]);
      console.log("restored chromium runtime libs -> /tmp/al2023/lib");
    } catch (err) {
      console.warn("could not restore chromium libs:", err.message);
    }
  }
}
process.env.LD_LIBRARY_PATH = [libDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");

const executablePath = await sparticuz.executablePath();
const browser = await playwright.chromium.launch({
  executablePath,
  headless: true,
  args: [
    ...sparticuz.args,
    "--no-sandbox",
    "--enable-unsafe-swiftshader",
    "--use-gl=angle",
    "--use-angle=swiftshader",
  ],
});

const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: dpr,
  reducedMotion: "reduce",
});
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (err) => pageErrors.push(err.message.split("\n")[0]));
page.on("console", (msg) => {
  if (msg.type() === "error") pageErrors.push(msg.text().slice(0, 200));
});

const startedAt = Date.now();
await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
try {
  await page.waitForFunction(() => document.body.dataset.ready === "yes", null, { timeout: 90_000 });
} catch {
  const state = await page.evaluate(() => ({
    notice: document.getElementById("notice")?.textContent ?? null,
    ready: document.body.dataset.ready ?? null,
  })).catch(() => ({ notice: null, ready: null }));
  console.error(`scene never became ready (${((Date.now() - startedAt) / 1000).toFixed(1)}s)`);
  if (state.notice) console.error("on-screen notice:", state.notice);
  if (pageErrors.length) console.error("errors:\n  " + pageErrors.join("\n  "));
  await browser.close();
  process.exit(1);
}

if (wantPanel) {
  await page.click("[data-trigger]");
  await page.waitForTimeout(500);
}

const cdp = await context.newCDPSession(page);
const { data } = await cdp.send("Page.captureScreenshot", {
  format: out.endsWith(".jpg") || out.endsWith(".jpeg") ? "jpeg" : "png",
  ...(out.endsWith(".jpg") || out.endsWith(".jpeg") ? { quality: 88 } : {}),
});
mkdirSync(dirname(out) === "." ? "." : dirname(out), { recursive: true });
writeFileSync(out, Buffer.from(data, "base64"));
console.log(`saved ${out} (${width}x${height}@${dpr}) in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
if (pageErrors.length) console.log("console errors:\n  " + pageErrors.join("\n  "));
await browser.close();
