#!/usr/bin/env node
/**
 * Universal deterministic frame-by-frame showcase video recorder for Vitrine scenes.
 *
 * Drives ThreeWebGPUViewport via `window.__STAGE__.setManualLoop(true)` and
 * `window.__STAGE__.stepFrame(1 / fps)` so every frame advances by an exact
 * fixed timestep (zero frame drops, zero VFR judder), piping lossless PNG
 * frames straight into FFmpeg (H.264 High, yuv420p TV-range BT.709, +faststart).
 */
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  CDP_PORT,
  applyFrameDirector,
  connectCDP,
  launchChrome,
  renderWatermarkPng,
  sleep,
  waitForStageReady,
} from './record-showcase/browser-recorder.mjs';
import { parseArgs, printHelp } from './record-showcase/cli.mjs';
import { spawnFfmpegEncoder, writePipe } from './record-showcase/ffmpeg-encode.mjs';
import { buildPlan, compilePlanTracks } from './record-showcase/profiles.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.slug) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  const plan = buildPlan(opts);
  const fps = Math.max(15, Math.min(120, Math.round(opts.fps)));
  const { totalFrames, instantByFrame, orbitTracks, zoomTracks } = compilePlanTracks(plan, fps);
  const outMp4 = opts.outPath || resolve(rootDir, 'exports', `${opts.slug}-${opts.height}p.mp4`);
  mkdirSync(dirname(outMp4), { recursive: true });
  const tmpDir = mkdtempSync(resolve(tmpdir(), 'vitrine-showcase-'));
  // A map timeout or a failed encode must leave the previous export intact.
  const partial = outMp4 + '.' + process.pid + '.partial.mp4';

  const profileDir = resolve(tmpDir, 'chrome-profile');
  const chromeProc = launchChrome({
    profileDir,
    width: opts.width,
    height: opts.height,
  });

  let ffmpegProc = null;

  try {
    const cdp = await connectCDP(CDP_PORT);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const watermarkPath = opts.handle ? resolve(tmpDir, 'watermark.png') : null;
    if (watermarkPath) {
      await renderWatermarkPng(
        cdp,
        watermarkPath,
        opts.width,
        opts.height,
        opts.handle,
        opts.watermarkPos,
      );
      console.log(`[watermark] Rendered ${opts.handle} (${opts.watermarkPos})`);
    }

    const url = `${opts.baseUrl}/scenes/${opts.slug}?clean=1&shot=${plan.initialShot}`;
    console.log(
      `[record] ${opts.slug} -> ${opts.width}x${opts.height} @ ${fps}fps (${plan.duration}s = ${totalFrames} frames)`,
    );
    await cdp.send('Page.navigate', { url });
    await waitForStageReady(cdp, opts.slug, opts.width, opts.height);
    // Let WebGPU pipelines and PMREM settle before switching to manual stepping
    await sleep(1400);
    await cdp.eval(`window.__STAGE__.setManualLoop(true)`);
    for (let w = 0; w < 12; w++) {
      await cdp.eval(`window.__STAGE__.stepFrame(${1 / fps})`);
    }

    const captureFormat = opts.fast ? { format: 'jpeg', quality: 98 } : { format: 'png' };
    const { proc, done: ffmpegDone } = spawnFfmpegEncoder({
      fps,
      fast: opts.fast,
      watermarkPath,
      outMp4: partial,
      width: opts.width,
      height: opts.height,
    });
    ffmpegProc = proc;
    // The pipe can close while the next map is still being fetched.
    void ffmpegDone.catch(() => {});

    const centerX = opts.width * 0.5;
    const centerY = opts.height * 0.5;
    const tStart = Date.now();

    for (let f = 0; f < totalFrames; f++) {
      await applyFrameDirector(cdp, {
        frame: f,
        instantByFrame,
        orbitTracks,
        zoomTracks,
        centerX,
        centerY,
      });

      await cdp.eval(`window.__STAGE__.stepFrame(${1 / fps})`);
      const shot = await cdp.send('Page.captureScreenshot', {
        ...captureFormat,
        fromSurface: true,
      });
      const picture = Buffer.from(shot.data, 'base64');
      await writePipe(ffmpegProc.stdin, picture);

      if ((f + 1) % (fps * 3) === 0 || f + 1 === totalFrames) {
        const elapsedSec = ((Date.now() - tStart) / 1000).toFixed(1);
        console.log(`[render] ${f + 1}/${totalFrames} frames (${elapsedSec}s elapsed)`);
      }
    }

    ffmpegProc.stdin.end();
    await ffmpegDone;
    renameSync(partial, outMp4);

    const sizeMb = (statSync(outMp4).size / (1024 * 1024)).toFixed(2);
    console.log(`[done] Saved ${outMp4} (${sizeMb} MB, ${totalFrames} frames @ ${fps}fps)`);
  } finally {
    if (ffmpegProc?.pid && ffmpegProc.exitCode === null && ffmpegProc.signalCode === null) {
      const closed = new Promise((resolveExit) => ffmpegProc.once('close', resolveExit));
      ffmpegProc.kill('SIGKILL');
      await closed;
    }
    if (chromeProc.pid && chromeProc.exitCode === null && chromeProc.signalCode === null) {
      const closed = new Promise((resolveExit) => chromeProc.once('exit', resolveExit));
      chromeProc.kill('SIGKILL');
      await closed;
    }
    rmSync(partial, { force: true });
    rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
