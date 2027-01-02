/**
 * Tiny synthesized UI sound engine.
 * The original site generates its "tick" sounds with the Web Audio API
 * (short decaying sine blips). We recreate the same idea here.
 */

type Voice = { duration: number; decay: number; partials: [number, number][]; volume: number };

const VOICES: Record<"tick" | "tickOff" | "click" | "glitch" | "key", Voice> = {
  tick: { duration: 0.025, decay: 0.001, partials: [[2200, 0.8], [5600, 0.3]], volume: 0.2 },
  tickOff: { duration: 0.03, decay: 0.0011, partials: [[1300, 1]], volume: 0.2 },
  click: { duration: 0.045, decay: 0.0021, partials: [[1050, 0.75], [2000, 0.3]], volume: 0.2 },
  glitch: { duration: 0.12, decay: 0.03, partials: [[180, 0.9], [1200, 0.25], [410, 0.4]], volume: 0.15 },
  key: { duration: 0.028, decay: 0.0015, partials: [[1750, 0.85], [3600, 0.35], [520, 0.25]], volume: 0.16 },
};

let ctx: AudioContext | null = null;
let enabled = true;
const cache = new Map<string, AudioBuffer>();

const AC: typeof AudioContext | undefined =
  typeof window !== "undefined"
    ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    : undefined;

function getCtx(): AudioContext | null {
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

function buildBuffer(ac: AudioContext, voice: Voice): AudioBuffer {
  const len = Math.round(ac.sampleRate * voice.duration);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const t = i / ac.sampleRate;
    let v = 0;
    for (const [freq, amp] of voice.partials) v += amp * Math.sin(2 * Math.PI * freq * t);
    v *= Math.exp(-t / voice.decay);
    data[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  if (peak > 0) for (let i = 0; i < len; i++) data[i] *= 0.98 / peak;
  return buf;
}

export const sound = {
  /** Create / resume the AudioContext on the first user gesture (browser autoplay rules). */
  unlock() {
    const ac = getCtx();
    if (ac && ac.state === "suspended") void ac.resume();
  },
  setEnabled(value: boolean) {
    enabled = value;
  },
  isEnabled() {
    return enabled;
  },
  play(name: keyof typeof VOICES) {
    if (!enabled) return;
    const ac = getCtx();
    if (!ac) return;
    if (ac.state === "suspended") void ac.resume();
    let buf = cache.get(name);
    if (!buf) {
      buf = buildBuffer(ac, VOICES[name]);
      cache.set(name, buf);
    }
    const src = ac.createBufferSource();
    const gain = ac.createGain();
    gain.gain.value = VOICES[name].volume;
    src.buffer = buf;
    src.connect(gain).connect(ac.destination);
    src.start();
  },
  tick() {
    this.play("tick");
  },
  tickOff() {
    this.play("tickOff");
  },
  glitch() {
    this.play("glitch");
  },
  key() {
    this.play("key");
  },
  /** Soft rising harmonic chime for switching to light mode (dawn). */
  dawn() {
    if (!enabled) return;
    const ac = getCtx();
    if (!ac) return;
    if (ac.state === "suspended") void ac.resume();
    const now = ac.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
    notes.forEach((freq, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.045);
      gain.gain.setValueAtTime(0.0001, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.06, now + i * 0.045 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.28);
      osc.connect(gain).connect(ac.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.3);
    });
  },
  /** Soft descending celestial pluck for switching to dark mode (dusk). */
  dusk() {
    if (!enabled) return;
    const ac = getCtx();
    if (!ac) return;
    if (ac.state === "suspended") void ac.resume();
    const now = ac.currentTime;
    const notes = [587.33, 440, 329.63]; // D5 -> A4 -> E4
    notes.forEach((freq, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.05);
      gain.gain.setValueAtTime(0.0001, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.05 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.05 + 0.32);
      osc.connect(gain).connect(ac.destination);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.34);
    });
  },
};
