import { buildProceduralAmbientLayer } from './ambient-beds';
import { createAudioContext, startAudioContext } from './audio-context';
import { triggerFoleyEffect } from './foley-synths';
import {
  createOutdoorReverbIR,
  createSeamlessNoiseBuffer,
  createSoftClipCurve,
} from './noise-buffers';
import type {
  ActiveLayerHandle,
  AmbientLayerOptions,
  AmbientLayerType,
  AudioLoopOptions,
  NoiseColor,
  PannedOutput,
  PendingAmbientSpec,
  PendingAudioLoopSpec,
  PendingLayerSpec,
  SoundEffectOptions,
  SoundEffectType,
  SoundscapeSnapshot,
} from './types';

/**
 * Acoustic Web Audio soundscape engine & optional audio-file mixer.
 */
export class SoundscapeController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private softClipCurve: Float32Array<ArrayBuffer> | null = null;
  private noiseCache: Partial<Record<NoiseColor, AudioBuffer>> = {};

  private readonly pendingLayers = new Map<string, PendingLayerSpec>();
  private readonly activeLayers = new Map<string, ActiveLayerHandle>();
  private readonly listeners = new Set<() => void>();
  private readonly pendingTimeouts = new Set<number>();

  private _muted = false;
  private _ready = false;
  private _volume = 0.72;
  private disposed = false;
  private snapshot: SoundscapeSnapshot = {
    muted: this._muted,
    ready: this._ready,
    volume: this._volume,
  };

  get muted(): boolean {
    return this._muted;
  }

  get ready(): boolean {
    return this._ready && this.ctx?.state === 'running';
  }

  get volume(): number {
    return this._volume;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): SoundscapeSnapshot => this.snapshot;

  /** Registers a continuous procedural ambient layer (starts automatically on unlock). */
  addAmbientLayer(id: string, type: AmbientLayerType, options: AmbientLayerOptions = {}): void {
    if (this.disposed) return;
    this.removeLayer(id);
    const spec: PendingAmbientSpec = { kind: 'procedural', id, type, options };
    this.pendingLayers.set(id, spec);
    if (this.ctx && this.masterGain) {
      this.startProceduralLayer(spec);
    }
  }

  /** Registers an optional looping audio file mixed into the same master bus. */
  async addAudioLoop(id: string, url: string, options: AudioLoopOptions = {}): Promise<void> {
    if (this.disposed) return;
    this.removeLayer(id);
    const spec: PendingAudioLoopSpec = { kind: 'file', id, url, options };
    this.pendingLayers.set(id, spec);
    if (this.ctx && this.masterGain) {
      await this.startFileLayer(spec);
    }
  }

  /** Smoothly adjusts a layer's gain in real time (ideal for portal-angle crossfades). */
  setLayerGain(id: string, gain: number, rampSeconds = 0.22): void {
    const clamped = Math.max(0, Math.min(2, gain));
    const pending = this.pendingLayers.get(id);
    if (pending) {
      pending.options.gain = clamped;
    }

    const active = this.activeLayers.get(id);
    if (active && active.gainNode && this.ctx) {
      const now = this.ctx.currentTime;
      const delta = Math.abs(active.targetGain - clamped);
      const elapsed = now - (active.lastGainUpdateAt ?? -1);
      // Cap automation rate (~20Hz) so 60–240Hz render loops never flood the audio thread
      if (delta < 0.004 && (clamped > 0.001 || active.targetGain === 0)) return;
      if (elapsed < 0.045 && delta < 0.08 && clamped > 0.001) return;

      active.targetGain = clamped;
      active.lastGainUpdateAt = now;
      active.gainNode.gain.cancelScheduledValues(now);
      active.gainNode.gain.setTargetAtTime(clamped, now, Math.max(0.02, rampSeconds / 3));
    }
  }

  removeLayer(id: string): void {
    this.pendingLayers.delete(id);
    const existing = this.activeLayers.get(id);
    if (existing) {
      existing.stop();
      this.activeLayers.delete(id);
    }
  }

  setVolume(volume: number, rampSeconds = 0.2): void {
    const clamped = Math.max(0, Math.min(1, volume));
    if (this._volume === clamped) return;
    this._volume = clamped;
    if (this.ctx && this.masterGain && !this._muted) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(clamped, now, Math.max(0.02, rampSeconds / 3));
    }
    this.emit();
  }

  setMuted(muted: boolean): void {
    if (this.disposed || this._muted === muted) return;
    this._muted = muted;
    if (!muted) {
      void this.unlock();
    } else if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.08);
    }
    this.emit();
  }

  toggleMute(): boolean {
    this.setMuted(!this._muted);
    return this._muted;
  }

  /** Start on scene entry or resume when a browser requires a user gesture. */
  async unlock(): Promise<boolean> {
    if (this.disposed || this._muted) return false;
    try {
      this.ctx ??= createAudioContext();
      if (!this.ctx || !(await startAudioContext(this.ctx)) || this.disposed || this._muted) {
        return false;
      }
      if (!this.masterGain) {
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 3.2;
        this.compressor.attack.value = 0.008;
        this.compressor.release.value = 0.22;

        const airShelf = this.ctx.createBiquadFilter();
        airShelf.type = 'highshelf';
        airShelf.frequency.value = 6200;
        airShelf.gain.value = -4.5;

        this.compressor.connect(airShelf).connect(this.masterGain).connect(this.ctx.destination);

        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = createOutdoorReverbIR(this.ctx, 1.65);
        this.reverbReturn = this.ctx.createGain();
        this.reverbReturn.gain.value = 0.42;
        this.reverbNode.connect(this.reverbReturn).connect(this.compressor);

        this.softClipCurve = createSoftClipCurve(2.6);
      }

      this.masterGain.gain.setTargetAtTime(this._volume, this.ctx.currentTime, 0.16);

      if (!this._ready) {
        this._ready = true;
        for (const spec of this.pendingLayers.values()) {
          if (this.activeLayers.has(spec.id)) continue;
          if (spec.kind === 'procedural') {
            this.startProceduralLayer(spec);
          } else {
            void this.startFileLayer(spec);
          }
        }
        this.emit();
      }

      return true;
    } catch {
      return false;
    }
  }

  /** Triggers an acoustic foley sound effect (no-ops cleanly while muted). */
  playEffect(type: SoundEffectType, options: SoundEffectOptions = {}): void {
    if (this.disposed || this._muted || !this.ctx || !this.compressor) return;
    if (this.ctx.state !== 'running') return;

    triggerFoleyEffect(
      {
        ctx: this.ctx,
        softClipCurve: this.softClipCurve,
        getNoiseBuffer: (color) => this.getNoiseBuffer(color),
        createPannedOutput: (ctx, pan, reverbSend) => this.createPannedOutput(ctx, pan, reverbSend),
        scheduleTimeout: (fn, ms) => this.scheduleTimeout(fn, ms),
      },
      type,
      options,
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of this.pendingTimeouts) {
      window.clearTimeout(id);
    }
    this.pendingTimeouts.clear();
    for (const active of this.activeLayers.values()) {
      active.stop();
    }
    this.activeLayers.clear();
    this.pendingLayers.clear();
    this.listeners.clear();
    this.noiseCache = {};
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.reverbNode = null;
      this.reverbReturn = null;
    }
  }

  private scheduleTimeout(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.pendingTimeouts.add(id);
    return id;
  }

  private getNoiseBuffer(color: NoiseColor): AudioBuffer {
    const cached = this.noiseCache[color];
    if (cached) return cached;
    if (!this.ctx) {
      throw new Error('[SoundscapeController] AudioContext not initialized.');
    }
    const created = createSeamlessNoiseBuffer(this.ctx, 12.0, color);
    this.noiseCache[color] = created;
    return created;
  }

  private createPannedOutput(ctx: AudioContext, pan: number, reverbSend = 0.24): PannedOutput {
    if (!this.compressor) {
      const dummy = ctx.createGain();
      return { input: dummy, disconnect: () => dummy.disconnect() };
    }

    const dryTarget: AudioNode =
      typeof ctx.createStereoPanner === 'function'
        ? (() => {
            const p = ctx.createStereoPanner();
            p.pan.value = pan;
            p.connect(this.compressor!);
            return p;
          })()
        : (() => {
            const g = ctx.createGain();
            g.connect(this.compressor!);
            return g;
          })();

    let wetSend: GainNode | null = null;
    if (this.reverbNode && reverbSend > 0.01) {
      wetSend = ctx.createGain();
      wetSend.gain.value = reverbSend;
      dryTarget.connect(wetSend).connect(this.reverbNode);
    }

    return {
      input: dryTarget,
      disconnect: () => {
        try {
          dryTarget.disconnect();
        } catch {
          // ignore
        }
        if (wetSend) {
          try {
            wetSend.disconnect();
          } catch {
            // ignore
          }
        }
      },
    };
  }

  private startProceduralLayer(spec: PendingAmbientSpec): void {
    const ctx = this.ctx;
    if (!ctx || !this.compressor) return;

    const handle = buildProceduralAmbientLayer(
      {
        ctx,
        isDisposed: () => this.disposed,
        isMuted: () => this._muted,
        getActiveGain: (id) => this.activeLayers.get(id)?.targetGain ?? 0,
        getNoiseBuffer: (color) => this.getNoiseBuffer(color),
        createPannedOutput: (c, pan, reverbSend) => this.createPannedOutput(c, pan, reverbSend),
        scheduleTimeout: (fn, ms) => this.scheduleTimeout(fn, ms),
        playEffect: (type, options) => this.playEffect(type, options),
      },
      spec,
    );

    this.activeLayers.set(spec.id, handle);
  }

  private async startFileLayer(spec: PendingAudioLoopSpec): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.compressor) return;
    try {
      const response = await fetch(spec.url);
      if (!response.ok || this.disposed || !this.ctx) return;
      const data = await response.arrayBuffer();
      const buffer = await ctx.decodeAudioData(data);
      if (this.disposed || !this.pendingLayers.has(spec.id)) return;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = spec.options.loop ?? true;

      const targetGain = Math.max(0, Math.min(2, spec.options.gain ?? 0.5));
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(targetGain, ctx.currentTime);

      const out = this.createPannedOutput(ctx, spec.options.pan ?? 0, 0.15);
      src.connect(gainNode).connect(out.input);
      src.start();

      this.activeLayers.set(spec.id, {
        id: spec.id,
        gainNode,
        targetGain,
        stop: () => {
          try {
            src.stop();
          } catch {
            // ignore
          }
          src.disconnect();
          gainNode.disconnect();
          out.disconnect();
        },
      });
    } catch {
      // Optional audio files fail silently when missing or offline
    }
  }

  private emit(): void {
    this.snapshot = {
      muted: this._muted,
      ready: this._ready,
      volume: this._volume,
    };
    for (const listener of this.listeners) {
      listener();
    }
  }
}
