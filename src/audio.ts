/**
 * Generative soundscape: a noise-based breeze and water bed, a rain layer
 * that follows the weather, and sparse pentatonic plucks (a Karplus–Strong
 * string synthesised on the fly) plus small events for water, stone & hall.
 * Nothing is loaded from the network.
 */

const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];

export class GardenAudio {
  ctx: AudioContext | null = null;
  enabled = false;
  muted = false;
  volume = 0.52;
  notes = 0.58;
  private master: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private pendingRain = 0.25;
  private amb = { night: 0, wind: 0, warm: 0, rain: 0 };
  private timer: number | null = null;
  private buffers = new Map<string, AudioBuffer>();

  private applyMaster() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const g = this.muted ? 0 : Math.max(0, this.volume) * 0.9;
    this.master.gain.setTargetAtTime(g, ctx.currentTime, 0.06);
  }

  private noiseBuffer(seconds: number, brown = true) {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        data[i] = last * 3.2;
      } else data[i] = w;
    }
    return buf;
  }

  private init() {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) throw new Error("Web Audio unavailable");
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    // wind / breeze bed
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuffer(4.2, true);
    wind.loop = true;
    const windLp = ctx.createBiquadFilter();
    windLp.type = "lowpass";
    windLp.frequency.value = 430;
    windLp.Q.value = 0.6;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.16;
    wind.connect(windLp).connect(windGain).connect(master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.07;
    lfo.connect(lfoGain).connect(windGain.gain);
    lfo.start();
    wind.start();

    // lapping water
    const water = ctx.createBufferSource();
    water.buffer = this.noiseBuffer(3.4, false);
    water.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = "bandpass";
    wf.frequency.value = 760;
    wf.Q.value = 0.9;
    const wg = ctx.createGain();
    wg.gain.value = 0.035;
    water.connect(wf).connect(wg).connect(master);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.19;
    const lfo2g = ctx.createGain();
    lfo2g.gain.value = 0.022;
    lfo2.connect(lfo2g).connect(wg.gain);
    lfo2.start();
    water.start();

    // rain hiss, normally silent
    const rain = ctx.createBufferSource();
    rain.buffer = this.noiseBuffer(3.0, false);
    rain.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = "highpass";
    rf.frequency.value = 1700;
    const rg = ctx.createGain();
    rg.gain.value = 0.0;
    rain.connect(rf).connect(rg).connect(master);
    rain.start();
    this.rainGain = rg;

    // Summer night crickets: a high tremolo tone, silent until night falls.
    const crTone = ctx.createOscillator();
    crTone.type = "sine";
    crTone.frequency.value = 4150;
    const crTrem = ctx.createOscillator();
    crTrem.frequency.value = 27;
    const crTremGain = ctx.createGain();
    crTremGain.gain.value = 0.5;
    const crMod = ctx.createGain();
    crMod.gain.value = 0.5;
    crTrem.connect(crTremGain).connect(crMod.gain);
    const crOut = ctx.createGain();
    crOut.gain.value = 0;
    crTone.connect(crMod).connect(crOut).connect(master);
    crTone.start();
    crTrem.start();
    this.cricketGain = crOut;

    this.rainGain.gain.value = 0.018 + this.pendingRain * 0.24;
    this.applyMaster();
  }

  async start() {
    if (!this.ctx) this.init();
    const ctx = this.ctx!;
    // Do not block the UI on the resume promise (it can stall in headless or
    // until the OS audio device wakes up); arm the graph right away instead.
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    this.enabled = true;
    this.applyMaster();
    this.schedule();
  }

  async resume() {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyMaster();
  }

  setMix(volume: number, notes: number) {
    this.volume = volume;
    this.notes = notes;
    this.applyMaster();
  }

  /** 0 (clear) … 1 (downpour) */
  setWeather(rain: number) {
    this.pendingRain = rain;
    this.amb.rain = rain;
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(0.018 + rain * 0.24, this.ctx.currentTime, 1.4);
    }
    this.applyCrickets();
  }

  /** Night crickets (evening, warm season, dry air), wind level and rain for ambience events. */
  setAmbience(night: number, wind: number, warm: number, rain: number) {
    this.amb.night = Math.max(0, Math.min(1, night));
    this.amb.wind = Math.max(0, Math.min(1, wind));
    this.amb.warm = Math.max(0, Math.min(1, warm));
    this.amb.rain = Math.max(0, Math.min(1, rain));
    this.applyCrickets();
  }

  private applyCrickets() {
    if (!this.cricketGain || !this.ctx) return;
    const target = this.amb.night * this.amb.warm * Math.max(0, 1 - this.amb.rain * 1.3) * 0.016;
    this.cricketGain.gain.setTargetAtTime(target, this.ctx.currentTime, 1.2);
  }

  private schedule() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      if (this.enabled && this.ctx && !this.muted) {
        if (Math.random() < 0.35 + this.notes * 0.5) this.pluck(0.045 + this.notes * 0.075, Math.random() < 0.35);
        if (Math.random() < 0.14 + this.notes * 0.16) this.pluck(0.03 + this.notes * 0.05, false);
        // Daytime cranes call now and then on calm days; windy weather rings the chime.
        if (this.amb.night < 0.25 && this.amb.rain < 0.4 && Math.random() < 0.22) this.craneCall();
        if (this.amb.wind > 0.55 && Math.random() < 0.4) this.chime();
      }
      this.schedule();
    }, 2100 + Math.random() * 4200);
  }

  private stringBuffer(freq: number, dur: number) {
    const ctx = this.ctx!;
    const key = `${freq.toFixed(2)}:${dur.toFixed(2)}`;
    const hit = this.buffers.get(key);
    if (hit) return hit;
    const sr = ctx.sampleRate;
    const n = Math.max(4, Math.round(sr / freq));
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);
    const line = new Float32Array(n);
    for (let i = 0; i < n; i++) line[i] = Math.random() * 2 - 1;
    // soften the excitation
    for (let pass = 0; pass < 2; pass++) {
      let prev = line[n - 1];
      for (let i = 0; i < n; i++) {
        const cur = line[i];
        line[i] = (cur + prev) * 0.5;
        prev = cur;
      }
    }
    let idx = 0;
    const damp = 0.9962;
    const decay = 0.9 + (freq < 300 ? 0.35 : 0);
    for (let t = 0; t < len; t++) {
      const v = line[idx];
      const next = line[(idx + 1) % n];
      line[idx] = (v + next) * 0.5 * damp;
      idx = (idx + 1) % n;
      out[t] = v * Math.exp(-(t / sr) * decay) * 0.9;
    }
    // short fade in/out to avoid clicks
    const fadeIn = Math.min(len, Math.floor(sr * 0.004));
    for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn;
    const fadeOut = Math.min(len, Math.floor(sr * 0.08));
    for (let i = 0; i < fadeOut; i++) out[len - 1 - i] *= i / fadeOut;
    this.buffers.set(key, buf);
    return buf;
  }

  private playBuffer(buf: AudioBuffer, gain: number, filterHz: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = filterHz;
    src.connect(f).connect(g).connect(this.master);
    src.start(ctx.currentTime + delay);
  }

  /** A single guqin-like pluck. `low` picks from the lower strings. */
  pluck(gain = 0.1, low = false) {
    if (!this.ctx || !this.enabled) return;
    const idx = low ? Math.floor(Math.random() * 4) : 2 + Math.floor(Math.random() * 7);
    const f = SCALE[Math.min(SCALE.length - 1, idx)];
    this.playBuffer(this.stringBuffer(f, 3.4), Math.max(0.004, gain), 2100 + f * 1.4);
  }

  chime() {
    if (!this.ctx || !this.enabled) return;
    const g = 0.05 + this.notes * 0.03;
    this.playBuffer(this.stringBuffer(1174.66, 1.8), g, 5200);
    this.playBuffer(this.stringBuffer(1760.0, 1.4), g * 0.6, 6200, 0.16);
    this.playBuffer(this.stringBuffer(880.0, 2.2), g * 0.5, 3000, 0.05);
  }

  /** A soft distant crane call: a low, gentle two-part falling tone. */
  craneCall() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(740 + Math.random() * 90, t);
    osc.frequency.exponentialRampToValueAtTime(510, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.03, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 1500;
    osc.connect(f).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.78);
  }

  drip(strength = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1250 + Math.random() * 280, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035 * (0.5 + strength * 0.5), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  stone() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.16);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.3);
    this.playBuffer(this.stringBuffer(146.83, 1.6), 0.018, 900, 0.01);
  }

  dispose() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.enabled = false;
  }
}
