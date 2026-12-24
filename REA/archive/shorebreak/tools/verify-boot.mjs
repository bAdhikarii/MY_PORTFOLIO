// Boots the built document inside jsdom (no WebGL available) to prove the
// wiring: script order, the React entry trigger, the chunk bridge, and the
// shipped loading/error choreography. The run must stop exactly where the
// original app stops without a GPU — not in the bridge.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// jsdom is an optional probe dependency: `npm i -D jsdom` (or reuse a global
// copy). Without it this check is skipped; the other two verifiers still run.
let JSDOM, VirtualConsole;
for (const spec of ['jsdom', '/tmp/node_modules/jsdom/lib/api.js']) {
  try { ({ JSDOM, VirtualConsole } = await import(spec)); break; } catch { /* try next */ }
}
if (!JSDOM) { console.log('jsdom unavailable — skipping the boot probe'); process.exit(0); }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');

const consoleErrors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => consoleErrors.push('jsdomError: ' + (e.message || '').slice(0, 160)));
vc.on('error', (...a) => consoleErrors.push('console.error: ' + a.map(String).join(' ').slice(0, 160)));

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'https://shorebreak.local/',
  virtualConsole: vc,
  // Stub before parse so the shipped boot sees a GPU-less browser, which is the
  // path that proves the loading screen + error handler are wired correctly.
  beforeParse(win) {
    win.HTMLCanvasElement.prototype.getContext = () => null;
    win.matchMedia ??= (q) => ({ matches: false, media: q, addEventListener() {}, addListener() {}, removeEventListener() {} });
    win.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  },
});
const { window } = dom;

// jsdom has no canvas backend: report "no 2d, no webgl" exactly like a
// hardware-acceleration-free browser would.
window.HTMLCanvasElement.prototype.getContext = () => null;
window.matchMedia ??= (q) => ({ matches: false, media: q, addEventListener() {}, addListener() {} });
window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
window.AudioContext ??= class { constructor(){ throw new Error('no audio'); } };
window.performance ??= { now: () => Date.now() };

// jsdom does not execute <script type="module">, so feed the bundled module to
// the window directly — this is the same text a browser would run.
const modules = [...html.matchAll(/<script\b[^>]*type="module"[^>]*>(.*?)<\/script>/gs)].map((m) => m[1]);
let moduleError = null;
for (const original of modules) {
  let src = original;
  // `import.meta` only survives inside the shipped modulepreload helper, whose
  // sole call site the bridge replaces. Neutralise it for the probe.
  src = src.replace(/import\.meta/g, '({url:location.href,resolve:(s)=>new URL(s,location.href).href})')
  try { window.eval(src); } catch (e) { moduleError = String(e && e.message || e).slice(0, 160); break; }
}
await new Promise((r) => setTimeout(r, 3000));


// Re-trigger through the documented React entry point (idempotent guard aside).
const bridge = {
  shoreBoot: typeof window.__shoreBoot,
  sbEngine: typeof window.__sbEngine,
  sbPreload: typeof window.__sbPreload,
  sbLilGui: typeof window.__sbLilGui,
  booted: !!window.__shoreBooted,
  ready: !!window.__ready,
  assets: window.__SHORE_ASSETS__ ? Object.keys(window.__SHORE_ASSETS__).length : 0,
};

console.log(JSON.stringify({
  moduleCount: modules.length,
  moduleError,
  bridge,
  loadingHookInstalled: typeof window.__loading === 'function',
  loadErrorHookInstalled: typeof window.__loadError === 'function',
  bodyClasses: window.document.body.className,
  noticeHidden: window.document.getElementById('notice')?.hidden,
  retryShown: window.document.getElementById('load-retry')?.hidden === false,
  loadStatus: window.document.getElementById('load-status')?.textContent,
  consoleErrors: consoleErrors.slice(0, 6),
}, null, 1));
window.close();
