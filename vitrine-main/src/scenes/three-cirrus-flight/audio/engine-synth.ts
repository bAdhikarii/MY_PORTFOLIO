import type { CameraMode, FlightTelemetry } from '../types';

export const SPEED_OF_SOUND_MPS = 343;
export const MASTER_VOLUME = 0.66;
export const PARAM_UPDATE_INTERVAL_SEC = 0.045;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function createSeamlessNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
  color: 'white' | 'pink' | 'brown',
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.55), Math.floor(length * 0.15));
  const rawLength = length + fadeSamples;
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const raw = new Float32Array(rawLength);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let lastBrown = 0;

    for (let i = 0; i < rawLength; i += 1) {
      const white = Math.random() * 2 - 1;
      if (color === 'white') {
        raw[i] = white * 0.5;
      } else if (color === 'pink') {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.075;
        b6 = white * 0.115926;
      } else {
        lastBrown = (lastBrown + 0.02 * white) / 1.02;
        raw[i] = lastBrown * 2.5;
      }
    }

    const out = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      if (i < fadeSamples) {
        const t = i / fadeSamples;
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        out[i] = (raw[i] ?? 0) * fadeIn + (raw[length + i] ?? 0) * fadeOut;
      } else {
        out[i] = raw[i] ?? 0;
      }
    }
  }

  return buffer;
}

function createSoftClipCurve(drive = 2.2): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive);
  }
  return curve;
}

export interface AudioGraph {
  readonly ctx: AudioContext;
  readonly masterGain: GainNode;
  readonly compressor: DynamicsCompressorNode;
  readonly isolationFilter: BiquadFilterNode;
  readonly cabinResonance: BiquadFilterNode;
  readonly crankOsc: OscillatorNode;
  readonly firingOsc: OscillatorNode;
  readonly harmonicOsc: OscillatorNode;
  readonly propLfo: OscillatorNode;
  readonly propPulseGain: GainNode;
  readonly engineToneFilter: BiquadFilterNode;
  readonly engineGain: GainNode;
  readonly turboFilter: BiquadFilterNode;
  readonly turboGain: GainNode;
  readonly highAltTurboOsc: OscillatorNode;
  readonly highAltTurboGain: GainNode;
  readonly windFilter: BiquadFilterNode;
  readonly windGain: GainNode;
  readonly cloudFilter: BiquadFilterNode;
  readonly cloudGain: GainNode;
  readonly rainFilter: BiquadFilterNode;
  readonly rainGain: GainNode;
  readonly stallOsc1: OscillatorNode;
  readonly stallOsc2: OscillatorNode;
  readonly stallGain: GainNode;
  readonly avionicsFanOsc: OscillatorNode;
  readonly avionicsFanGain: GainNode;
  readonly brownBuffer: AudioBuffer;
  readonly pinkBuffer: AudioBuffer;
  readonly softClipCurve: Float32Array<ArrayBuffer>;
  readonly sources: AudioScheduledSourceNode[];
}

export function createAudioGraph(ctx: AudioContext): AudioGraph | null {
  try {
    const now = ctx.currentTime;

    const softClipCurve = createSoftClipCurve(2.2);
    const pinkBuffer = createSeamlessNoiseBuffer(ctx, 10.0, 'pink');
    const brownBuffer = createSeamlessNoiseBuffer(ctx, 10.0, 'brown');
    const whiteBuffer = createSeamlessNoiseBuffer(ctx, 8.0, 'white');

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -13;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.22;

    const airShelf = ctx.createBiquadFilter();
    airShelf.type = 'highshelf';
    airShelf.frequency.value = 5800;
    airShelf.gain.value = -4.2;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0, now);

    compressor.connect(airShelf).connect(masterGain).connect(ctx.destination);

    const isolationFilter = ctx.createBiquadFilter();
    isolationFilter.type = 'lowpass';
    isolationFilter.frequency.setValueAtTime(3600, now);
    isolationFilter.Q.value = 0.72;

    const cabinResonance = ctx.createBiquadFilter();
    cabinResonance.type = 'peaking';
    cabinResonance.frequency.value = 108;
    cabinResonance.Q.value = 1.4;
    cabinResonance.gain.setValueAtTime(0, now);

    isolationFilter.connect(cabinResonance).connect(compressor);

    const sources: AudioScheduledSourceNode[] = [];

    const engineSummer = ctx.createGain();
    engineSummer.gain.value = 0.7;

    const crankOsc = ctx.createOscillator();
    crankOsc.type = 'triangle';
    crankOsc.frequency.setValueAtTime(41.6, now);
    const crankGain = ctx.createGain();
    crankGain.gain.value = 0.42;
    crankOsc.connect(crankGain).connect(engineSummer);

    const firingOsc = ctx.createOscillator();
    firingOsc.type = 'sawtooth';
    firingOsc.frequency.setValueAtTime(125, now);
    const firingGain = ctx.createGain();
    firingGain.gain.value = 0.38;
    firingOsc.connect(firingGain).connect(engineSummer);

    const harmonicOsc = ctx.createOscillator();
    harmonicOsc.type = 'sawtooth';
    harmonicOsc.frequency.setValueAtTime(251.5, now);
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.16;
    harmonicOsc.connect(harmonicGain).connect(engineSummer);

    const propPulseGain = ctx.createGain();
    propPulseGain.gain.setValueAtTime(0.84, now);
    const propLfo = ctx.createOscillator();
    propLfo.type = 'sine';
    propLfo.frequency.setValueAtTime(41.6, now);
    const propLfoDepth = ctx.createGain();
    propLfoDepth.gain.value = 0.16;
    propLfo.connect(propLfoDepth).connect(propPulseGain.gain);

    const engineShaper = ctx.createWaveShaper();
    engineShaper.curve = softClipCurve;

    const engineToneFilter = ctx.createBiquadFilter();
    engineToneFilter.type = 'lowpass';
    engineToneFilter.frequency.setValueAtTime(920, now);
    engineToneFilter.Q.value = 1.1;

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.24, now);

    engineSummer
      .connect(propPulseGain)
      .connect(engineShaper)
      .connect(engineToneFilter)
      .connect(engineGain)
      .connect(isolationFilter);

    const turboSrc = ctx.createBufferSource();
    turboSrc.buffer = pinkBuffer;
    turboSrc.loop = true;
    const turboFilter = ctx.createBiquadFilter();
    turboFilter.type = 'bandpass';
    turboFilter.frequency.setValueAtTime(2100, now);
    turboFilter.Q.value = 9.0;
    const turboGain = ctx.createGain();
    turboGain.gain.setValueAtTime(0.01, now);
    turboSrc.connect(turboFilter).connect(turboGain).connect(isolationFilter);

    const highAltTurboOsc = ctx.createOscillator();
    highAltTurboOsc.type = 'sine';
    highAltTurboOsc.frequency.setValueAtTime(2850, now);
    const highAltTurboGain = ctx.createGain();
    highAltTurboGain.gain.setValueAtTime(0.0001, now);
    highAltTurboOsc.connect(highAltTurboGain).connect(isolationFilter);

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = pinkBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(680, now);
    windFilter.Q.value = 0.78;
    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.12, now);
    windSrc.connect(windFilter).connect(windGain).connect(isolationFilter);

    const cloudSrc = ctx.createBufferSource();
    cloudSrc.buffer = brownBuffer;
    cloudSrc.loop = true;
    const cloudFilter = ctx.createBiquadFilter();
    cloudFilter.type = 'bandpass';
    cloudFilter.frequency.setValueAtTime(460, now);
    cloudFilter.Q.value = 0.65;
    const cloudGain = ctx.createGain();
    cloudGain.gain.setValueAtTime(0.0001, now);
    cloudSrc.connect(cloudFilter).connect(cloudGain).connect(isolationFilter);

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = whiteBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(1450, now);
    rainFilter.Q.value = 1.1;
    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, now);
    rainSrc.connect(rainFilter).connect(rainGain).connect(compressor);

    const stallOsc1 = ctx.createOscillator();
    stallOsc1.type = 'square';
    stallOsc1.frequency.setValueAtTime(2140, now);
    const stallOsc2 = ctx.createOscillator();
    stallOsc2.type = 'sine';
    stallOsc2.frequency.setValueAtTime(4280, now);
    const stallFilter = ctx.createBiquadFilter();
    stallFilter.type = 'bandpass';
    stallFilter.frequency.value = 2350;
    stallFilter.Q.value = 2.6;
    const stallGain = ctx.createGain();
    stallGain.gain.setValueAtTime(0.0001, now);
    stallOsc1.connect(stallFilter);
    stallOsc2.connect(stallFilter);
    stallFilter.connect(stallGain).connect(compressor);

    const avionicsFanOsc = ctx.createOscillator();
    avionicsFanOsc.type = 'sine';
    avionicsFanOsc.frequency.setValueAtTime(242, now);
    const avionicsFanGain = ctx.createGain();
    avionicsFanGain.gain.setValueAtTime(0.0001, now);
    avionicsFanOsc.connect(avionicsFanGain).connect(compressor);

    crankOsc.start(now);
    firingOsc.start(now);
    harmonicOsc.start(now);
    propLfo.start(now);
    turboSrc.start(now, 0.3);
    highAltTurboOsc.start(now);
    windSrc.start(now, 1.7);
    cloudSrc.start(now, 3.1);
    rainSrc.start(now, 0.9);
    stallOsc1.start(now);
    stallOsc2.start(now);
    avionicsFanOsc.start(now);

    sources.push(
      crankOsc,
      firingOsc,
      harmonicOsc,
      propLfo,
      turboSrc,
      highAltTurboOsc,
      windSrc,
      cloudSrc,
      rainSrc,
      stallOsc1,
      stallOsc2,
      avionicsFanOsc,
    );

    return {
      ctx,
      masterGain,
      compressor,
      isolationFilter,
      cabinResonance,
      crankOsc,
      firingOsc,
      harmonicOsc,
      propLfo,
      propPulseGain,
      engineToneFilter,
      engineGain,
      turboFilter,
      turboGain,
      highAltTurboOsc,
      highAltTurboGain,
      windFilter,
      windGain,
      cloudFilter,
      cloudGain,
      rainFilter,
      rainGain,
      stallOsc1,
      stallOsc2,
      stallGain,
      avionicsFanOsc,
      avionicsFanGain,
      brownBuffer,
      pinkBuffer,
      softClipCurve,
      sources,
    };
  } catch {
    return null;
  }
}

export function playThunderBurst(
  g: AudioGraph,
  proximity: number,
  scheduleTimeout: (fn: () => void, ms: number) => void,
): void {
  const ctx = g.ctx;
  const now = ctx.currentTime;

  const panner = ctx.createStereoPanner();
  panner.pan.value = (Math.random() * 2 - 1) * 0.65;
  panner.connect(g.compressor);

  const crack = ctx.createBufferSource();
  crack.buffer = g.pinkBuffer;
  const crackShaper = ctx.createWaveShaper();
  crackShaper.curve = g.softClipCurve;
  const crackBp = ctx.createBiquadFilter();
  crackBp.type = 'bandpass';
  crackBp.frequency.setValueAtTime(520 + proximity * 980, now);
  crackBp.frequency.exponentialRampToValueAtTime(95, now + 0.35);
  crackBp.Q.value = 0.85;
  const crackEnv = ctx.createGain();
  crackEnv.gain.setValueAtTime(0.0001, now);
  crackEnv.gain.linearRampToValueAtTime(0.38 * proximity, now + 0.015);
  crackEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
  crack.connect(crackShaper).connect(crackBp).connect(crackEnv).connect(panner);
  crack.start(now, Math.random() * 6.0, 0.48);

  const rumble = ctx.createBufferSource();
  rumble.buffer = g.brownBuffer;
  const rumbleLp = ctx.createBiquadFilter();
  rumbleLp.type = 'lowpass';
  rumbleLp.frequency.setValueAtTime(210 + proximity * 140, now + 0.05);
  rumbleLp.frequency.exponentialRampToValueAtTime(48, now + 3.2);
  rumbleLp.Q.value = 1.1;
  const rumbleEnv = ctx.createGain();
  rumbleEnv.gain.setValueAtTime(0.0001, now + 0.03);
  rumbleEnv.gain.linearRampToValueAtTime(0.58 * proximity, now + 0.16);
  rumbleEnv.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);
  rumble.connect(rumbleLp).connect(rumbleEnv).connect(panner);
  rumble.start(now + 0.03, Math.random() * 6.0, 3.5);

  scheduleTimeout(() => {
    panner.disconnect();
  }, 3700);
}

export function updateAudioGraphParams(
  g: AudioGraph,
  telemetry: FlightTelemetry,
  cameraMode: CameraMode,
  rainIntensity: number,
  stallPhase: number,
): void {
  const now = g.ctx.currentTime;
  const isCockpit = cameraMode === 'cockpit';
  const isImcStorm = telemetry.weather === 'imc-storm';
  const isHeavyStorm = isImcStorm || telemetry.weather === 'thunderstorm';

  const targetCutoff = isCockpit ? 680 : 3600;
  g.isolationFilter.frequency.setTargetAtTime(targetCutoff, now, 0.07);
  g.cabinResonance.gain.setTargetAtTime(isCockpit ? (isImcStorm ? 5.6 : 4.8) : 0.0, now, 0.08);
  g.avionicsFanGain.gain.setTargetAtTime(
    isCockpit ? (isImcStorm ? 0.011 : 0.006) : 0.0001,
    now,
    0.12,
  );

  const shaftHz = clamp(telemetry.rpm / 60, 14, 46);
  const fireHz = shaftHz * 3;
  g.crankOsc.frequency.setTargetAtTime(shaftHz, now, 0.05);
  g.firingOsc.frequency.setTargetAtTime(fireHz, now, 0.05);
  g.harmonicOsc.frequency.setTargetAtTime(fireHz * 2.008, now, 0.05);
  g.propLfo.frequency.setTargetAtTime(shaftHz, now, 0.05);

  const thr = clamp(telemetry.throttle, 0.1, 1.0);
  g.engineToneFilter.frequency.setTargetAtTime(480 + thr * 980, now, 0.06);
  const engineVol = (0.14 + thr * 0.16) * (isCockpit ? 0.85 : 1.05);
  g.engineGain.gain.setTargetAtTime(engineVol, now, 0.06);

  const highAltNorm = clamp((telemetry.altFt - 14000) / 11000, 0, 1);
  g.turboFilter.frequency.setTargetAtTime(1850 + thr * 720 + highAltNorm * 580, now, 0.08);
  g.turboGain.gain.setTargetAtTime(
    (0.005 + thr * thr * 0.018 + highAltNorm * 0.016) * (isCockpit ? 0.82 : 1.0),
    now,
    0.08,
  );
  g.highAltTurboOsc.frequency.setTargetAtTime(2550 + thr * 620 + highAltNorm * 680, now, 0.09);
  const turbineWhistleVol =
    highAltNorm > 0.01
      ? (0.002 + highAltNorm * (0.0055 + thr * 0.005)) * (isCockpit ? 0.72 : 1.0)
      : 0.0001;
  g.highAltTurboGain.gain.setTargetAtTime(turbineWhistleVol, now, 0.1);

  const speedNorm = clamp((telemetry.iasKt - 45) / 145, 0, 1.2);
  const stormWindBoost = isImcStorm ? 1.55 : isHeavyStorm ? 1.18 : 1.0;
  g.windFilter.frequency.setTargetAtTime(
    (360 + speedNorm * 680) * (isImcStorm ? 1.18 : 1.0),
    now,
    0.07,
  );
  const windVol = (0.04 + speedNorm * speedNorm * 0.2) * stormWindBoost * (isCockpit ? 0.74 : 1.0);
  g.windGain.gain.setTargetAtTime(windVol, now, 0.07);

  const cloudNorm = clamp(Math.max(telemetry.inCloud, isImcStorm ? 0.92 : 0), 0, 1);
  g.cloudFilter.frequency.setTargetAtTime(
    380 + cloudNorm * 360 + (isImcStorm ? 140 : 0),
    now,
    0.09,
  );
  g.cloudGain.gain.setTargetAtTime(0.0001 + cloudNorm * (isImcStorm ? 0.28 : 0.19), now, 0.1);

  const rainNorm = clamp(Math.max(rainIntensity, isImcStorm ? 0.94 : 0), 0, 1);
  g.rainFilter.frequency.setTargetAtTime(
    isCockpit ? (isImcStorm ? 2260 : 1980) : isImcStorm ? 1360 : 1180,
    now,
    0.08,
  );
  g.rainFilter.Q.setTargetAtTime(isCockpit ? 1.55 : 0.85, now, 0.08);
  g.rainGain.gain.setTargetAtTime(
    0.0001 + rainNorm * (isCockpit ? (isImcStorm ? 0.3 : 0.22) : isImcStorm ? 0.2 : 0.14),
    now,
    0.09,
  );

  const stallBeep = telemetry.stall && Math.sin(stallPhase * Math.PI * 2) > 0 ? 0.14 : 0.0001;
  g.stallGain.gain.setTargetAtTime(stallBeep, now, 0.015);
}

export function disposeAudioGraph(g: AudioGraph): void {
  for (const src of g.sources) {
    try {
      src.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    try {
      src.disconnect();
    } catch {
      // Ignore already-disconnected nodes
    }
  }
  try {
    g.masterGain.disconnect();
    g.compressor.disconnect();
    g.isolationFilter.disconnect();
    g.cabinResonance.disconnect();
  } catch {
    // Ignore disconnect errors
  }
}
