/**
 * Generative soundscape: a noise-based breeze and water bed, a rain layer
 * that follows the weather, and sparse pentatonic plucks (a Karplus–Strong
 * string synthesised on the fly) plus small events for water, stone & hall.
 * Nothing is loaded from the network.
 */

const SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];

/** Optional world position for a spatialized one-shot (x, y, z in metres). */
export type SoundPos = readonly [number, number, number] | undefined;

export class GardenAudio {
  ctx: AudioContext | null = null;
  enabled = false;
  muted = false;
  volume = 0.52;
  notes = 0.58;
  private master: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private cricketGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windLp: BiquadFilterNode | null = null;
  private waterGain: GainNode | null = null;
  private pendingRain = 0.25;
  private amb = { night: 0, wind: 0, warm: 0, rain: 0, snow: 0 };
  private timer: number | null = null;
  private buffers = new Map<string, AudioBuffer>();

  /** Camera listener pose — called by the engine every frame so one-shots pan
   *  and attenuate relative to the viewer. */
  setListener(px: number, py: number, pz: number, fx: number, fy: number, fz: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const t = ctx.currentTime;
    try {
      if (l.positionX) {
        l.positionX.setTargetAtTime(px, t, 0.04);
        l.positionY.setTargetAtTime(py, t, 0.04);
        l.positionZ.setTargetAtTime(pz, t, 0.04);
        l.forwardX.setTargetAtTime(fx, t, 0.04);
        l.forwardY.setTargetAtTime(fy, t, 0.04);
        l.forwardZ.setTargetAtTime(fz, t, 0.04);
        l.upX.setValueAtTime(0, t);
        l.upY.setValueAtTime(1, t);
        l.upZ.setValueAtTime(0, t);
      } else {
        l.setPosition(px, py, pz);
        l.setOrientation(fx, fy, fz, 0, 1, 0);
      }
    } catch {
      /* listener params unavailable on this browser */
    }
  }

  /** Connect `src` to the master bus, through an equal-power PannerNode when a
   *  world position is given (inverse-distance rolloff). */
  private emit(src: AudioNode, pos: SoundPos, refDist = 7) {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    if (!pos) {
      src.connect(master);
      return;
    }
    const p = ctx.createPanner();
    p.panningModel = "equalpower";
    p.distanceModel = "inverse";
    p.refDistance = refDist;
    p.maxDistance = 260;
    p.rolloffFactor = 1.05;
    try {
      if (p.positionX) {
        p.positionX.value = pos[0];
        p.positionY.value = pos[1];
        p.positionZ.value = pos[2];
      } else {
        p.setPosition(pos[0], pos[1], pos[2]);
      }
    } catch {
      /* ignore */
    }
    src.connect(p);
    p.connect(master);
  }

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
    this.windGain = windGain;
    this.windLp = windLp;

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
    this.waterGain = wg;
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

  /** Engine-driven ambience (called ~2–3×/s from the garden loop): night, wind,
   *  warm-season, liquid rain and snow. Drives the breeze bed, rain hiss and
   *  night crickets so the soundscape follows the simulation, not UI presets. */
  setAmbience(night: number, wind: number, warm: number, rain: number, snow = 0) {
    this.amb.night = Math.max(0, Math.min(1, night));
    this.amb.wind = Math.max(0, Math.min(1, wind));
    this.amb.warm = Math.max(0, Math.min(1, warm));
    this.amb.rain = Math.max(0, Math.min(1, rain));
    this.amb.snow = Math.max(0, Math.min(1, snow));
    const ctx = this.ctx;
    if (ctx) {
      const t = ctx.currentTime;
      // Breeze bed follows the live wind level (gain + low-pass opening).
      this.windGain?.gain.setTargetAtTime(0.04 + this.amb.wind * 0.2, t, 0.8);
      this.windLp?.frequency.setTargetAtTime(260 + this.amb.wind * 720, t, 0.8);
      // Lapping water grows a little with wind (choppier surface).
      this.waterGain?.gain.setTargetAtTime(0.024 + this.amb.wind * 0.03, t, 1.0);
      // Rain hiss from liquid rain (snow only adds a faint whisper).
      const hiss = Math.min(1, this.amb.rain + this.amb.snow * 0.12);
      this.rainGain?.gain.setTargetAtTime(0.018 + hiss * 0.24, t, 1.2);
    }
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
        // Crane calls and wind-blown bell chimes are now triggered by the
        // engine from the real flock / pavilion bells (spatialized), not here.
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

  private playBuffer(buf: AudioBuffer, gain: number, filterHz: number, delay = 0, pos: SoundPos = undefined) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = gain;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = filterHz;
    src.connect(f).connect(g);
    this.emit(g, pos, 5);
    src.start(ctx.currentTime + delay);
  }

  /** A single guqin-like pluck. `low` picks from the lower strings. */
  pluck(gain = 0.1, low = false, pos: SoundPos = undefined) {
    if (!this.ctx || !this.enabled) return;
    const idx = low ? Math.floor(Math.random() * 4) : 2 + Math.floor(Math.random() * 7);
    const f = SCALE[Math.min(SCALE.length - 1, idx)];
    this.playBuffer(this.stringBuffer(f, 3.4), Math.max(0.004, gain), 2100 + f * 1.4, 0, pos);
  }

  /** Bell / wind-chime / hall chime. `gainScale` lets wind-blown bell rings be
   *  softer than a direct click; `pos` spatializes it at the real bell. */
  chime(gainScale = 1, pos: SoundPos = undefined) {
    if (!this.ctx || !this.enabled) return;
    const g = (0.05 + this.notes * 0.03) * Math.max(0.05, gainScale);
    this.playBuffer(this.stringBuffer(1174.66, 1.8), g, 5200, 0, pos);
    this.playBuffer(this.stringBuffer(1760.0, 1.4), g * 0.6, 6200, 0.16, pos);
    this.playBuffer(this.stringBuffer(880.0, 2.2), g * 0.5, 3000, 0.05, pos);
  }

  /** A soft distant crane call: a low, gentle two-part falling tone. */
  craneCall(pos: SoundPos = undefined) {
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
    osc.connect(f).connect(g);
    this.emit(g, pos, 24);
    osc.start(t);
    osc.stop(t + 0.78);
  }

  drip(strength = 1, pos: SoundPos = undefined) {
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
    osc.connect(g);
    this.emit(g, pos, 6);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  stone(pos: SoundPos = undefined) {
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
    osc.connect(g);
    this.emit(g, pos, 5);
    osc.start(t);
    osc.stop(t + 0.3);
    this.playBuffer(this.stringBuffer(146.83, 1.6), 0.018, 900, 0.01, pos);
  }

  dispose() {
    if (this.timer) window.clearTimeout(this.timer);
    this.timer = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.enabled = false;
  }
}
