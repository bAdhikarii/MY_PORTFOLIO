#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyFrameDirector,
  connectCDP,
  launchChrome,
  sleep,
} from './record-showcase/browser-recorder.mjs';
import { compilePlanTracks } from './record-showcase/profiles.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const outDir = resolve(rootDir, 'public/previews');
const tmpDir = mkdtempSync(resolve(tmpdir(), 'vitrine-preview-'));

const BASE_URL = process.env.PREVIEW_BASE_URL || 'http://localhost:5173';
const CDP_PORT = 9238;
const socialOnly = process.argv.includes('--social');
const VIEWPORT_W = socialOnly ? 1200 : 960;
const VIEWPORT_H = socialOnly ? 630 : 600;

const SCENE_SCRIPTS = [
  {
    id: 'three-stormglass',
    bitrate: '1280k',
    durationMs: 7200,
    posterDelayMs: 180,
    readyCheckJs: "window.__STAGE__.actions().includes('setBearing')",
    timeline: [
      {
        atMs: 0,
        js: `(async()=>{
        const s=window.__STAGE__;
        s.setManualLoop(true);
        s.reset();
        await s.stepFrame(0);
      })()`,
      },
      { atMs: 3600, js: `window.__STAGE__.call('setShot',10)` },
    ],
    frameJs: (t, dt) => `(async()=>{
      const s=window.__STAGE__;
      const part=${t}<.5?0:1;
      const k=${t}*2-part;
      const u=.5-.5*Math.cos(k*Math.PI);
      if(!part) {
        const side=Math.sin(k*Math.PI);
        s.call('setCamera',[-.394+.35*side,1.74,3.383-.63*u],[.763-.54*u+.083*side,1.624+.26*u,.082+.59*u],69.1-15*u);
      } else {
        s.call('setCamera',[-26.2+9.1*u,12.5-2.8*u,45.1-5.4*u],[49.2-5.8*u,-11.9-1.42*u,-28.3-4.2*u],46.5+1.65*u);
      }
      await s.stepFrame(${dt});
    })()`,
  },
  {
    id: 'three-snowy-river',
    durationMs: 7200,
    posterDelayMs: 600,
    timeline: [
      { atMs: 0, js: `window.__STAGE__?.call('setShot', 1)` },
      {
        atMs: 500,
        js: `window.__STAGE__?.call('launchHeron'); window.__STAGE__?.call('triggerTreeSnowfall', 2); window.__STAGE__?.call('triggerRipple')`,
      },
      { atMs: 2500, js: `window.__STAGE__?.call('setShot', 2)` },
      { atMs: 3800, js: `window.__STAGE__?.call('triggerRipple')` },
      { atMs: 5300, js: `window.__STAGE__?.call('setShot', 1)` },
    ],
  },
  {
    id: 'three-impossible-portals',
    durationMs: 9200,
    posterDelayMs: 500,
    timeline: [
      // Full seamless 360° doorway revolution (~2π rad at 0.32 rad/s × 2.13 timeScale over 9.2s):
      // Midnight Tokyo Crossing → razor-thin brass edge → Sunlit Kyoto Autumn Shrine → back to Tokyo!
      {
        atMs: 0,
        js: `window.__STAGE__?.call('setShot', 1); window.__STAGE__?.call('setDoorYaw', -0.82); window.__STAGE__?.setTimeScale(2.13)`,
      },
      { atMs: 9000, js: `window.__STAGE__?.setTimeScale(1.0)` },
    ],
  },
  {
    id: 'three-leopard-battlefield',
    durationMs: 7500,
    posterDelayMs: 500,
    timeline: [
      { atMs: 0, js: `window.__STAGE__?.call('setShot', 1)` },
      { atMs: 450, js: `window.__STAGE__?.call('triggerTracerBurst', 5)` },
      { atMs: 1400, js: `window.__STAGE__?.call('fireMainGun')` },
      { atMs: 2650, js: `window.__STAGE__?.call('setShot', 2)` },
      { atMs: 3350, js: `window.__STAGE__?.call('triggerApRicochet')` },
      { atMs: 4450, js: `window.__STAGE__?.call('setShot', 1)` },
      { atMs: 5150, js: `window.__STAGE__?.call('triggerArtilleryStrike')` },
    ],
  },
  {
    id: 'three-cirrus-flight',
    durationMs: 8400,
    posterDelayMs: 100,
    stepped: true,
    moves: [
      { at: 0, duration: 2.15, orbit: [115, -48], zoom: -74 },
      { at: 2.2, duration: 1.92, orbit: [60, -17] },
      { at: 4.2, duration: 2.03, orbit: [35, -19], zoom: -67 },
      { at: 6.3, duration: 2.06, orbit: [122, -83], zoom: -123 },
    ],
    readyCheckJs: `!!window.__STAGE__.call('getMetrics')?.tileStats`,
    timeline: [
      {
        atMs: 0,
        js: `(() => {
        const s=window.__STAGE__;
        s.setManualLoop(true);
        s.call('setShot',1);
        s.call('setWeather','clear-alpine');
        s.call('setTimeOfDay',26,142);
        s.call('setLayerVisible','clouds',false);
        const drag=(type,x,y)=>s.getCanvas().dispatchEvent(new PointerEvent(type,{clientX:x,clientY:y,pointerId:91,buttons:1,bubbles:true}));
        drag('pointerdown',420,160);
        drag('pointermove',302,254);
        drag('pointerup',302,254);
      })()`,
      },
      { atMs: 2200, js: "window.__STAGE__.call('setShot',2)" },
      { atMs: 4200, js: "window.__STAGE__.call('setShot',3)" },
      { atMs: 6300, js: "window.__STAGE__.call('setShot',4)" },
    ],
  },
];

function runFfmpeg(args) {
  const result = spawnSync('ffmpeg', ['-y', ...args], { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`ffmpeg failed:\n${result.stderr}`);
  }
}

async function captureScene(cdp, spec) {
  const sceneTmp = resolve(tmpDir, spec.id);
  mkdirSync(sceneTmp, { recursive: true });

  const url = `${BASE_URL}/scenes/${spec.id}?clean=1`;
  console.log(`\n[capture] Navigating to ${url}`);
  await cdp.send('Page.navigate', { url });

  // Wait for window.__STAGE__, a live canvas, and optional scene-specific asset/tile readiness
  for (let i = 0; i < 160; i++) {
    const ready = await cdp.eval(`
      Boolean(
        window.__STAGE__ &&
        window.__STAGE__.sceneId === ${JSON.stringify(spec.id)} &&
        window.__STAGE__.getCanvas() &&
        window.__STAGE__.getCanvas().width > 0 &&
        (${spec.readyCheckJs ?? 'true'})
      )
    `);
    if (ready) break;
    if (i === 159) throw new Error(`Stage did not load for ${spec.id}`);
    await sleep(250);
  }

  // Let WebGPU pipelines, PMREM, and compute shaders settle cleanly
  await sleep(3000);

  // Trigger initial timeline event (atMs === 0) before poster capture
  for (const ev of spec.timeline) {
    if (ev.atMs === 0) {
      await cdp.eval(ev.js);
    }
  }
  if (spec.stepped) {
    await settleMap(cdp);
    await cdp.eval(
      `(async()=>{for(let frame=0;frame<72;frame++)await window.__STAGE__.stepFrame(1/30)})()`,
    );
    await settleMap(cdp);
  }
  await sleep(spec.posterDelayMs);
  const format = socialOnly ? 'jpeg' : 'webp';
  const quality = socialOnly ? 94 : 90;
  const poster = Buffer.from(
    (await cdp.send('Page.captureScreenshot', { format, quality })).data,
    'base64',
  );
  const path = resolve(outDir, spec.id + (socialOnly ? '-social.jpg' : '.webp'));
  writeFileSync(path, poster);
  console.log(`[capture] Saved ${path} (${Math.round(poster.length / 1024)} KB)`);
  if (socialOnly) return;
  const source =
    spec.stepped || spec.frameJs
      ? await captureSteppedSequence(cdp, spec, sceneTmp)
      : await captureLiveSequence(cdp, spec, sceneTmp);
  const finalWebmPath = resolve(outDir, `${spec.id}.webm`);
  runFfmpeg([
    ...source,
    '-an',
    '-vf',
    `fps=30,scale=${VIEWPORT_W}:${VIEWPORT_H}:flags=lanczos`,
    '-c:v',
    'libvpx-vp9',
    '-crf',
    '34',
    '-b:v',
    spec.bitrate ?? '1400k',
    '-maxrate',
    '1900k',
    '-bufsize',
    '2800k',
    '-deadline',
    'good',
    '-cpu-used',
    '2',
    '-row-mt',
    '1',
    '-pix_fmt',
    'yuv420p',
    finalWebmPath,
  ]);
  const finalKb = Math.round(statSync(finalWebmPath).size / 1024);
  console.log(`[capture] Saved optimized ${finalWebmPath} (${finalKb} KB)`);

  // Extract 3 inspection frames (start, mid, late) to tmpDir for visual QA
  for (const [idx, sec] of ['0.4', '3.6', '6.6'].entries()) {
    const inspectPath = resolve(tmpDir, `${spec.id}-check-${idx + 1}.png`);
    runFfmpeg(['-ss', sec, '-i', finalWebmPath, '-frames:v', '1', inspectPath]);
  }
}

async function settleMap(cdp) {
  let stable = 0;
  for (let i = 0; i < 300; i++) {
    const ready = await cdp.eval(`(async () => {
      const s=window.__STAGE__;
      await s.stepFrame(0);
      const t=s.call('getMetrics').tileStats;
      return t.baseTilesTotal > 0 && t.baseTilesLoaded === t.baseTilesTotal &&
        t.detailTilesLoaded > 0 && !t.detailTilesPending && !t.failedTiles;
    })()`);
    stable = ready ? stable + 1 : 0;
    if (stable >= 6) return;
    await sleep(140);
  }
  throw new Error('Timed out waiting for Alpine terrain');
}

async function captureSteppedSequence(cdp, spec, sceneTmp) {
  const fps = 30;
  const motion =
    spec.moves && compilePlanTracks({ duration: spec.durationMs / 1000, cues: spec.moves }, fps);
  const count = motion?.totalFrames ?? Math.round((spec.durationMs * fps) / 1000);
  const cues = spec.timeline.slice(1);
  for (let frame = 0; frame < count; frame++) {
    while (cues.length && frame * 1000 >= cues[0].atMs * fps) {
      const cue = cues.shift();
      await cdp.eval(cue.js);
    }
    if (spec.frameJs) {
      await cdp.eval(spec.frameJs(frame / count, 1 / fps));
    } else {
      await applyFrameDirector(cdp, {
        ...motion,
        frame,
        centerX: VIEWPORT_W / 2,
        centerY: VIEWPORT_H / 2,
      });
      const ready = await cdp.eval(`(async () => {
      const s=window.__STAGE__;
      await s.stepFrame(${1 / fps});
      const t=s.call('getMetrics').tileStats;
      return !t.detailTilesPending && !t.failedTiles;
    })()`);
      if (!ready) await settleMap(cdp);
    }
    const data = Buffer.from(
      (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96 })).data,
      'base64',
    );
    const file = resolve(sceneTmp, `frame_${String(frame).padStart(4, '0')}.jpg`);
    writeFileSync(file, data);
  }
  console.log(`[capture] Verified ${count} fixed-step frames`);
  return [
    '-framerate',
    String(fps),
    '-i',
    resolve(sceneTmp, 'frame_%04d.jpg'),
    '-frames:v',
    String(count),
  ];
}

async function captureLiveSequence(cdp, spec, sceneTmp) {
  // Capture live composited WebGPU frames using Page.startScreencast
  const frames = [];
  let recording = true;
  const unsub = cdp.on('Page.screencastFrame', (params) => {
    void cdp.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
    if (!recording) return;
    const idx = frames.length;
    const filePath = resolve(sceneTmp, `frame_${String(idx).padStart(4, '0')}.jpg`);
    writeFileSync(filePath, Buffer.from(params.data, 'base64'));
    frames.push({
      filePath,
      ts:
        typeof params.metadata?.timestamp === 'number'
          ? params.metadata.timestamp
          : Date.now() / 1000,
    });
  });

  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 92,
    maxWidth: VIEWPORT_W,
    maxHeight: VIEWPORT_H,
    everyNthFrame: 1,
  });

  const startTime = Date.now();
  const scheduled = spec.timeline.filter((ev) => ev.atMs > 0);
  const fired = new Set();

  while (Date.now() - startTime < spec.durationMs) {
    const elapsed = Date.now() - startTime;
    for (let i = 0; i < scheduled.length; i++) {
      if (!fired.has(i) && elapsed >= scheduled[i].atMs) {
        fired.add(i);
        await cdp.eval(scheduled[i].js);
      }
    }
    await sleep(40);
  }

  recording = false;
  await cdp.send('Page.stopScreencast');
  unsub();

  console.log(`[capture] Screencast captured ${frames.length} frames in ${spec.durationMs}ms`);
  if (frames.length < 10) {
    throw new Error(`Too few frames captured for ${spec.id}: ${frames.length}`);
  }

  // Build exact-timing concat manifest for ffmpeg
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const cur = frames[i];
    const next = frames[i + 1];
    const rawDur = next ? next.ts - cur.ts : 1 / 30;
    const dur = Math.max(0.015, Math.min(0.25, rawDur));
    lines.push(`file '${cur.filePath}'`);
    lines.push(`duration ${dur.toFixed(4)}`);
  }
  lines.push(`file '${frames[frames.length - 1].filePath}'`);

  const manifestPath = resolve(sceneTmp, 'frames.txt');
  writeFileSync(manifestPath, `${lines.join('\n')}\n`, 'utf8');

  return ['-f', 'concat', '-safe', '0', '-i', manifestPath];
}

async function main() {
  mkdirSync(outDir, { recursive: true });

  const profileDir = resolve(tmpDir, 'chrome-profile');
  const chromeProc = launchChrome({
    profileDir,
    cdpPort: CDP_PORT,
    width: VIEWPORT_W,
    height: VIEWPORT_H,
  });

  try {
    const cdp = await connectCDP(CDP_PORT);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT_W,
      height: VIEWPORT_H,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const filterId = process.argv.slice(2).find((v) => v !== '--social');
    const targets = filterId ? SCENE_SCRIPTS.filter((s) => s.id === filterId) : SCENE_SCRIPTS;

    if (!targets.length) throw new Error(`Unknown scene: ${filterId}`);
    for (const spec of targets) {
      await captureScene(cdp, spec);
    }
    console.log('\n[capture] All previews generated cleanly!');
  } finally {
    if (chromeProc.pid && chromeProc.exitCode === null && chromeProc.signalCode === null) {
      const exit = new Promise((resolveExit) => chromeProc.once('exit', resolveExit));
      chromeProc.kill('SIGKILL');
      await exit;
    }
    rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
