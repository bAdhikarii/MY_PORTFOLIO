import type { NoiseColor } from './types';

/** Generates a seamlessly crossfaded stereo noise buffer with zero loop click. */
export function createSeamlessNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
  color: NoiseColor,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.6), Math.floor(length * 0.15));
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
        raw[i] = white * 0.55;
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
        lastBrown = (lastBrown + 0.018 * white) / 1.018;
        raw[i] = lastBrown * 2.6;
      }
    }

    // Equal-power overlap-add wrap prevents audible loop discontinuity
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

/** Generates a stereo open-air acoustic impulse response with air-absorption damping. */
export function createOutdoorReverbIR(ctx: AudioContext, durationSeconds = 1.65): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSeconds);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lp1 = 0;
    let lp2 = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / sampleRate;
      const frac = i / length;
      const preDelay = Math.min(1, t / 0.016);
      const decay = Math.exp(-t * 2.95) * (1 - frac);
      const n = (Math.random() * 2 - 1) * preDelay * decay;
      const alpha = 0.04 + 0.24 * Math.exp(-t * 2.6);
      lp1 += (n - lp1) * alpha;
      lp2 += (lp1 - lp2) * (alpha * 0.85);
      data[i] = lp2 * 1.4;
    }
  }

  return buffer;
}

/** Soft saturation curve for ballistic overpressure and impact transients. */
export function createSoftClipCurve(drive = 2.6): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive);
  }
  return curve;
}
