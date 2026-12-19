import { readFileSync } from 'node:fs';

export const SCENE_PRESETS = {
  'three-stormglass': {
    initialShot: 1,
    duration: 36,
    cues: [
      { at: 0, call: 'setPreset', args: ['sun'] },
      { at: 0, call: 'setBearing', args: [-0.221] },
      { at: 0.05, duration: 4.38, zoom: -97 },
      { at: 4.5, shot: 3 },
      { at: 4.56, duration: 3.6, orbit: [-44, 14] },
      { at: 8.25, shot: 2 },
      { at: 8.33, duration: 3.54, orbit: [52, -22] },
      { at: 12, shot: 4 },
      { at: 12.02, duration: 3.83, zoom: -115 },
      { at: 16, shot: 6 },
      { at: 16.1, duration: 2.31, orbit: [33, -8] },
      { at: 18.5, shot: 11 },
      { at: 18.55, duration: 3.8, orbit: [35, 19] },
      { at: 22.5, shot: 10 },
      { at: 22.6, duration: 4.7, orbit: [-21, 10] },
      { at: 27.5, shot: 5, call: 'setPreset', args: ['squall'] },
      { at: 27.56, duration: 3.6, orbit: [56, 0] },
      { at: 31.25, shot: 1, call: 'setPreset', args: ['watch'] },
      { at: 31.25, call: 'setBearing', args: [-0.342] },
      { at: 31.28, duration: 4.57, zoom: -92 },
    ],
  },
  'three-snowy-river': {
    initialShot: 1,
    duration: 15,
    cues: [
      { at: 0.17, call: 'launchHeron' },
      { at: 0.17, call: 'pulseLantern' },
      { at: 2.2, call: 'triggerRipple', args: [undefined, undefined, 1.55] },
      { at: 4.5, shot: 2 },
      { at: 5.83, call: 'triggerRipple', args: [undefined, undefined, 1.6] },
      { at: 6.33, duration: 3.5, orbit: [165, -12] },
      { at: 8.25, call: 'triggerRipple', args: [undefined, undefined, 1.5] },
      { at: 10.6, shot: 1 },
      { at: 12.33, call: 'triggerRipple', args: [undefined, undefined, 1.55] },
    ],
  },
  'three-impossible-portals': {
    initialShot: 1,
    duration: 15,
    cues: [
      { at: 0, call: 'setDoorYaw', args: [-0.82] },
      { at: 0, timeScale: 1.31 },
      { at: 5.0, duration: 5.0, orbit: [140, -10] },
      { at: 10.5, shot: 1 },
      { at: 14.8, timeScale: 1.0 },
    ],
  },
  'three-leopard-battlefield': {
    initialShot: 1,
    duration: 15,
    cues: [
      { at: 0.5, call: 'triggerTracerBurst', args: [5] },
      { at: 2.1, call: 'fireMainGun' },
      { at: 4.4, shot: 2 },
      { at: 5.6, call: 'triggerApRicochet' },
      { at: 6.2, duration: 3.6, orbit: [150, -10] },
      { at: 10.2, shot: 1 },
      { at: 11.4, call: 'triggerArtilleryStrike' },
    ],
  },
  'three-cirrus-flight': {
    initialShot: 1,
    duration: 15,
    cues: [
      { at: 0.0, call: 'setWeather', args: ['golden-cumulus'] },
      { at: 2.8, shot: 2 },
      { at: 5.4, shot: 4 },
      { at: 7.4, shot: 1 },
      { at: 7.4, call: 'setWeather', args: ['thunderstorm'] },
      { at: 10.0, shot: 2 },
      { at: 10.0, call: 'setWeather', args: ['imc-storm'] },
      { at: 12.4, shot: 1 },
      { at: 12.4, call: 'setWeather', args: ['clear-alpine'] },
      { at: 12.4, call: 'setCloudCoverage', args: [0.04] },
      { at: 12.4, call: 'setTimeOfDay', args: [20, 120] },
    ],
  },
};

export function buildPlan(opts) {
  if (opts.planPath) {
    const parsed = JSON.parse(readFileSync(opts.planPath, 'utf8'));
    return {
      initialShot: Number(parsed.initialShot ?? 1),
      duration: Number(opts.duration ?? parsed.duration ?? 15),
      cues: Array.isArray(parsed.cues) ? parsed.cues : [],
    };
  }

  const hasCustomCamera = Boolean(opts.shots?.length || opts.orbit || opts.zoom !== null);
  if (hasCustomCamera) {
    const duration = Number(opts.duration ?? 15);
    const shots = opts.shots?.length ? opts.shots : [1];
    const cues = [];

    if (shots.length > 1) {
      const segment = duration / shots.length;
      for (let i = 1; i < shots.length; i++) {
        cues.push({ at: Number((segment * i).toFixed(3)), shot: shots[i] });
      }
    }

    const [winStart, winEnd] = opts.orbitWindow ?? [
      Number((duration * 0.34).toFixed(3)),
      Number((duration * 0.66).toFixed(3)),
    ];
    const winDur = Math.max(0.5, winEnd - winStart);

    if (opts.orbit) {
      cues.push({ at: winStart, duration: winDur, orbit: opts.orbit });
    }
    if (opts.zoom !== null && Number.isFinite(opts.zoom)) {
      cues.push({ at: winStart, duration: winDur, zoom: opts.zoom });
    }

    return { initialShot: shots[0] ?? 1, duration, cues };
  }

  const preset = SCENE_PRESETS[opts.slug];
  if (preset) {
    return {
      initialShot: preset.initialShot,
      duration: Number(opts.duration ?? preset.duration),
      cues: preset.cues,
    };
  }

  const duration = Number(opts.duration ?? 15);
  return {
    initialShot: 1,
    duration,
    cues: [
      { at: duration * 0.25, duration: duration * 0.45, orbit: [180, -10] },
      { at: duration * 0.76, shot: 1 },
    ],
  };
}

export function compilePlanTracks(plan, fps) {
  const totalFrames = Math.max(1, Math.round(plan.duration * fps));
  const instantByFrame = new Map();
  const orbitTracks = [];
  const zoomTracks = [];

  for (const cue of plan.cues) {
    const startFrame = Math.max(0, Math.round((cue.at ?? 0) * fps));
    if (startFrame >= totalFrames) continue;
    if (cue.orbit) {
      const spanFrames = Math.max(2, Math.round((cue.duration ?? 2.5) * fps));
      orbitTracks.push({
        startFrame,
        endFrame: Math.min(totalFrames - 1, startFrame + spanFrames),
        dx: Number(cue.orbit[0]),
        dy: Number(cue.orbit[1]),
        easing: cue.easing === 'linear' ? 'linear' : 'smoothstep',
      });
    }
    if (typeof cue.zoom === 'number' && Number.isFinite(cue.zoom)) {
      const spanFrames = Math.max(2, Math.round((cue.duration ?? 1.5) * fps));
      zoomTracks.push({
        startFrame,
        endFrame: Math.min(totalFrames - 1, startFrame + spanFrames),
        deltaY: cue.zoom,
      });
    }
    if (
      cue.spanMeters !== undefined ||
      cue.shot !== undefined ||
      cue.call !== undefined ||
      cue.timeScale !== undefined ||
      cue.js !== undefined
    ) {
      const list = instantByFrame.get(startFrame) ?? [];
      list.push(cue);
      instantByFrame.set(startFrame, list);
    }
  }

  return { totalFrames, instantByFrame, orbitTracks, zoomTracks };
}
