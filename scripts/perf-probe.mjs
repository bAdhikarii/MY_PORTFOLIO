#!/usr/bin/env node
/**
 * Perf probe for the isle garden (optimize.md §7 protocol, Round 5 F4).
 *
 * Serves the repo root with python-http.server, opens index.html?perf=1
 * in headless Edge (the app exposes window.__isle = {renderer, scene,
 * camera, mirrorCamera} only when ?perf=1 is present — see the hook in
 * hm() inside src/isle/app.txt), reloads the page to time startup, then
 * samples rAF frame deltas and accumulates renderer.info across ALL
 * passes (shadow/reflection/main/post) via info.autoReset = false.
 *
 * Usage:  node scripts/perf-probe.mjs [--seconds=8] [--mobile]
 *         --mobile emulates a coarse-pointer phone (390×844 @2x, touch):
 *         verifies the handheld path (standard tier default, 60 fps cap,
 *         adaptive DPR) loads and reports the canvas buffer size.
 * Env:    EDGE_PATH (browser binary), PERF_PORT (http.server port, 8734)
 * No dependencies beyond node itself. Headless software-GL fps is
 * indicative only — triangle/call counts are exact; run on a real
 * GPU/device for absolute frame times.
 */
import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.PERF_PORT || "8734";
const SECONDS = Number((process.argv.find((a) => a.startsWith("--seconds=")) || "").split("=")[1]) || 8;
const MOBILE = process.argv.includes("--mobile");
const PAGE = `http://127.0.0.1:${PORT}/?perf=1`;
const EDGE =
  process.env.EDGE_PATH ||
  (process.platform === "win32"
    ? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
    : process.platform === "darwin"
      ? "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
      : "microsoft-edge");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(EDGE) && !EDGE.includes("microsoft-edge")) {
  console.error(`browser not found at ${EDGE} — set EDGE_PATH`);
  process.exit(1);
}

const server = spawn("python", ["-m", "http.server", PORT, "--directory", ROOT], { stdio: "ignore" });
const CDP_PORT = 9350;
const PROFILE = path.join(ROOT, ".perf-profile");
const edge = spawn(
  EDGE,
  [
    "--headless=new",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${PROFILE}`,
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--window-size=1280,720",
    "--hide-scrollbars",
    "--no-first-run",
    "about:blank",
  ],
  { stdio: "ignore" }
);

let ws;
let nextId = 1;
const pending = new Map();
const pageExceptions = [];
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => {
          ws.onopen = res;
          ws.onerror = rej;
        });
        ws.onmessage = (ev) => {
          const msg = JSON.parse(ev.data);
          if (msg.id && pending.has(msg.id)) {
            const p = pending.get(msg.id);
            pending.delete(msg.id);
            msg.error ? p.rej(new Error(JSON.stringify(msg.error))) : p.res(msg.result);
          } else if (msg.method === "Runtime.exceptionThrown") {
            pageExceptions.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || "exception");
          }
        };
        return;
      }
    } catch {}
    await sleep(500);
  }
  throw new Error("CDP connect failed");
}
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = nextId++;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJS(expression, timeoutMs = 60000) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout: timeoutMs });
  if (r.exceptionDetails) throw new Error("eval failed: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result?.value;
}

try {
  await sleep(1500);
  await connect();
  await send("Runtime.enable");
  await send("Page.enable");
  if (MOBILE) {
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  }
  await send("Page.navigate", { url: PAGE });
  const t0 = Date.now();
  let readyMs = -1;
  for (let i = 0; i < 480; i++) {
    try {
      if (await evalJS("!!window.__isle")) {
        readyMs = Date.now() - t0;
        break;
      }
    } catch {}
    await sleep(250);
  }
  if (readyMs < 0) throw new Error("window.__isle never appeared — did ?perf=1 reach the app?");
  const mem = await evalJS(
    `JSON.stringify({ geometries: window.__isle.renderer.info.memory.geometries, textures: window.__isle.renderer.info.memory.textures, programs: window.__isle.renderer.info.programs.length, canvas: [window.__isle.renderer.domElement.width, window.__isle.renderer.domElement.height], coarse: matchMedia("(pointer:coarse) and (hover:none)").matches, jsHeapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null })`
  );
  const memory = JSON.parse(mem);
  // Accumulate renderer.info across every pass (autoReset off), sample frames.
  const samples = await evalJS(
    `(async () => {
      const R = window.__isle.renderer;
      R.info.autoReset = false;
      R.info.reset();
      const deltas = [];
      let longtasks = 0;
      let po = null;
      try {
        po = new PerformanceObserver((l) => { longtasks += l.getEntries().length; });
        po.observe({ type: "longtask", buffered: true });
      } catch { po = null; }
      const tEnd = performance.now() + ${SECONDS * 1000};
      let last = performance.now();
      await new Promise((resolve) => {
        const tick = (t) => {
          deltas.push(t - last);
          last = t;
          if (t < tEnd && deltas.length < 600) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      if (po) po.disconnect();
      const acc = { ...R.info.render };
      R.info.autoReset = true;
      R.info.reset();
      deltas.sort((a, b) => a - b);
      const n = deltas.length;
      const sum = deltas.reduce((a, b) => a + b, 0);
      const per = (v) => (n > 0 ? Math.round(v / n) : 0);
      return {
        frames: n,
        avgFps: +(1000 / (sum / Math.max(1, n))).toFixed(1),
        p95FrameMs: n ? +deltas[Math.floor(n * 0.95)].toFixed(1) : 0,
        maxFrameMs: n ? +deltas[n - 1].toFixed(1) : 0,
        longtasks,
        perFrame: {
          triangles: per(acc.triangles),
          calls: per(acc.calls),
          points: per(acc.points),
          lines: per(acc.lines),
        },
        accumulated: acc,
      };
    })()`,
    (SECONDS + 30) * 1000
  );
  console.log(
    JSON.stringify(
      {
        url: PAGE,
        startupReadyMs: readyMs,
        memory,
        frameSample: samples,
        pageExceptions: pageExceptions.length ? pageExceptions.slice(0, 3) : "none",
        note: "headless SwiftShader software GL — fps indicative only; triangles/calls exact (accumulated over all passes, per-frame average)",
      },
      null,
      1
    )
  );
} catch (e) {
  console.error("PERF PROBE FAILED:", e.message);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { edge.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(400);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
}
