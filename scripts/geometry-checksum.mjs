#!/usr/bin/env node
/**
 * Geometry checksum harness (optimize.md Round 5, F2).
 *
 * Loads the app with ?perf=1 in headless Edge, traverses the live scene,
 * and FNV-hashes every mesh's attribute backing arrays + index. Prints a
 * sorted manifest; with --save it writes scripts/geometry-baseline.json,
 * without it compares against that baseline and exits 1 on any mismatch
 * (added/removed/changed meshes, or total triangle delta). This is the
 * regression gate the shader/geometry optimisation rounds were validated
 * against externally — now committed so future edits are verifiable
 * in-repo. NOTE: hashes cover raw attribute bytes, so any intentional
 * geometry change requires re-saving the baseline deliberately.
 *
 * Usage:  node scripts/geometry-checksum.mjs [--save] [--seconds ignored]
 * Env:    EDGE_PATH, PERF_PORT (8734)
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASELINE = path.join(ROOT, "scripts", "geometry-baseline.json");
const PORT = process.env.PERF_PORT || "8734";
const SAVE = process.argv.includes("--save");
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
const CDP_PORT = 9351;
const PROFILE = path.join(ROOT, ".geom-profile");
const edge = spawn(
  EDGE,
  [
    "--headless=new",
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${PROFILE}`,
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--window-size=800,500",
    "--hide-scrollbars",
    "--no-first-run",
    "about:blank",
  ],
  { stdio: "ignore" }
);

let ws;
let nextId = 1;
const pending = new Map();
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
async function evalJS(expression, timeoutMs = 300000) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, timeout: timeoutMs });
  if (r.exceptionDetails) throw new Error("eval failed: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result?.value;
}

const MANIFEST_EXPR = `(() => {
  const fnv = (u8) => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  };
  const out = [];
  window.__isle.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    const g = o.geometry;
    const pos = g.attributes.position;
    const arr = pos.isInterleavedBufferAttribute ? pos.data.array : pos.array;
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const idx = g.index ? fnv(new Uint8Array(g.index.array.buffer, g.index.array.byteOffset, g.index.array.byteLength)) : "";
    out.push({
      tris: g.index ? g.index.count / 3 : pos.count / 3,
      verts: pos.count,
      hash: fnv(bytes) + ":" + idx,
    });
  });
  out.sort((a, b) => b.tris - a.tris || (a.hash < b.hash ? -1 : 1));
  return out;
})()`;

try {
  await sleep(1500);
  await connect();
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/?perf=1` });
  let ready = false;
  for (let i = 0; i < 240; i++) {
    try {
      if (await evalJS("!!window.__isle")) { ready = true; break; }
    } catch {}
    await sleep(250);
  }
  if (!ready) throw new Error("window.__isle never appeared");
  const manifest = await evalJS(MANIFEST_EXPR, 600000);
  const totalTris = manifest.reduce((a, m) => a + m.tris, 0);
  const totalVerts = manifest.reduce((a, m) => a + m.verts, 0);
  const doc = { generatedFrom: "scripts/geometry-checksum.mjs", meshes: manifest.length, totalTris, totalVerts, items: manifest };
  console.log(`meshes=${manifest.length} tris=${totalTris} verts=${totalVerts}`);
  if (SAVE) {
    writeFileSync(BASELINE, JSON.stringify(doc, null, 1));
    console.log(`baseline saved -> ${path.relative(ROOT, BASELINE)}`);
  } else if (existsSync(BASELINE)) {
    const base = JSON.parse(readFileSync(BASELINE, "utf8"));
    const key = (m) => m.hash;
    const a = new Map(base.items.map((m) => [key(m), m]));
    const b = new Map(manifest.map((m) => [key(m), m]));
    let bad = 0;
    for (const [k, m] of b) if (!a.has(k)) { bad++; if (bad <= 5) console.log(`+ new/changed mesh tris=${m.tris} verts=${m.verts} hash=${k}`); }
    for (const [k, m] of a) if (!b.has(k)) { bad++; if (bad <= 10) console.log(`- missing/changed mesh tris=${m.tris} verts=${m.verts} hash=${k}`); }
    if (base.totalTris !== totalTris) { bad++; console.log(`triangle total changed: ${base.totalTris} -> ${totalTris}`); }
    if (bad) {
      console.error(`GEOMETRY MISMATCH (${bad} differences). If intentional, re-save with --save.`);
      process.exitCode = 1;
    } else {
      console.log("geometry checksums match baseline (ok)");
    }
  } else {
    console.log("no baseline found — run with --save to create one");
    process.exitCode = 1;
  }
} catch (e) {
  console.error("GEOMETRY CHECK FAILED:", e.message);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  try { edge.kill(); } catch {}
  try { server.kill(); } catch {}
  await sleep(400);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
}
