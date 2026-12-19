import type {
  ActiveLayerHandle,
  NoiseColor,
  PannedOutput,
  PendingAmbientSpec,
  SoundEffectOptions,
  SoundEffectType,
} from './types';

export interface AmbientBedHost {
  readonly ctx: AudioContext;
  isDisposed: () => boolean;
  isMuted: () => boolean;
  getActiveGain: (id: string) => number;
  getNoiseBuffer: (color: NoiseColor) => AudioBuffer;
  createPannedOutput: (ctx: AudioContext, pan: number, reverbSend?: number) => PannedOutput;
  scheduleTimeout: (fn: () => void, ms: number) => number;
  playEffect: (type: SoundEffectType, options?: SoundEffectOptions) => void;
}

export function buildProceduralAmbientLayer(
  host: AmbientBedHost,
  spec: PendingAmbientSpec,
): ActiveLayerHandle {
  const { ctx } = host;
  const targetGain = Math.max(0, Math.min(2, spec.options.gain ?? 0.35));
  const pan = Math.max(-1, Math.min(1, spec.options.pan ?? 0));
  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(targetGain, ctx.currentTime);

  const out = host.createPannedOutput(ctx, pan, 0.22);
  gainNode.connect(out.input);

  const stops: (() => void)[] = [];
  let layerStopped = false;

  const attachChaoticNoise = (
    color: NoiseColor,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    subGain: number,
    modSpec?: readonly [number, number][],
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = host.getNoiseBuffer(color);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;

    const sub = ctx.createGain();
    sub.gain.value = subGain;

    src.connect(filter).connect(sub).connect(gainNode);
    src.start(0, Math.random() * 10.0);

    stops.push(() => {
      try {
        src.stop();
      } catch {
        // ignore already-stopped source
      }
      src.disconnect();
      filter.disconnect();
      sub.disconnect();
    });

    if (modSpec) {
      for (const [rate, depth] of modSpec) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = rate;
        lfoGain.gain.value = depth;
        lfo.connect(lfoGain).connect(filter.frequency);
        lfo.start();
        stops.push(() => {
          try {
            lfo.stop();
          } catch {
            // ignore already-stopped oscillator
          }
          lfo.disconnect();
          lfoGain.disconnect();
        });
      }
    }
  };

  const scheduleStochastic = (minMs: number, maxMs: number, cb: (activeGain: number) => void) => {
    const loop = () => {
      if (layerStopped || host.isDisposed()) return;
      const nextDelay = minMs + Math.random() * (maxMs - minMs);
      host.scheduleTimeout(() => {
        if (layerStopped || host.isDisposed()) return;
        if (!host.isMuted() && ctx.state === 'running') {
          const activeGain = host.getActiveGain(spec.id);
          if (activeGain > 0.015) {
            cb(activeGain);
          }
        }
        loop();
      }, nextDelay);
    };
    loop();
  };

  switch (spec.type) {
    case 'winterWind':
      attachChaoticNoise('brown', 'lowpass', 180, 0.55, 0.72, [
        [0.063, 38],
        [0.117, 22],
      ]);
      attachChaoticNoise('pink', 'bandpass', spec.options.filterHz ?? 340, 0.72, 0.34, [
        [0.089, 95],
        [0.143, 52],
      ]);
      attachChaoticNoise('pink', 'highpass', 2400, 0.5, 0.045, [[0.071, 380]]);
      break;

    case 'autumnWind':
      attachChaoticNoise('brown', 'lowpass', 210, 0.6, 0.52, [
        [0.073, 45],
        [0.131, 25],
      ]);
      attachChaoticNoise('pink', 'bandpass', spec.options.filterHz ?? 920, 0.85, 0.24, [
        [0.11, 260],
        [0.193, 140],
      ]);
      break;

    case 'rainHiss': {
      attachChaoticNoise('brown', 'lowpass', 420, 0.6, 0.48, [[0.083, 60]]);
      attachChaoticNoise('pink', 'bandpass', spec.options.filterHz ?? 1650, 0.42, 0.42, [
        [0.113, 210],
        [0.211, 110],
      ]);
      scheduleStochastic(35, 130, (activeGain) => {
        const now = ctx.currentTime;
        const drop = ctx.createBufferSource();
        drop.buffer = host.getNoiseBuffer('pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1350 + Math.random() * 3400;
        bp.Q.value = 2.6 + Math.random() * 2.2;
        const dEnv = ctx.createGain();
        dEnv.gain.setValueAtTime(0.0001, now);
        dEnv.gain.linearRampToValueAtTime(activeGain * (0.04 + Math.random() * 0.065), now + 0.002);
        dEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.01 + Math.random() * 0.014);
        const dOut = host.createPannedOutput(
          ctx,
          Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 1.3)),
          0.18,
        );
        drop.connect(bp).connect(dEnv).connect(dOut.input);
        drop.start(now, Math.random() * 8.0, 0.032);
        host.scheduleTimeout(() => dOut.disconnect(), 120);
      });
      break;
    }

    case 'riverLap': {
      attachChaoticNoise('brown', 'lowpass', spec.options.filterHz ?? 210, 0.65, 0.56, [
        [0.097, 36],
        [0.173, 22],
      ]);
      scheduleStochastic(1600, 4200, (activeGain) => {
        const now = ctx.currentTime;
        const lap = ctx.createBufferSource();
        lap.buffer = host.getNoiseBuffer('pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(360 + Math.random() * 180, now);
        bp.frequency.exponentialRampToValueAtTime(720 + Math.random() * 220, now + 0.28);
        bp.frequency.exponentialRampToValueAtTime(280, now + 0.72);
        bp.Q.value = 1.1;
        const lEnv = ctx.createGain();
        lEnv.gain.setValueAtTime(0.0001, now);
        lEnv.gain.linearRampToValueAtTime(activeGain * (0.08 + Math.random() * 0.06), now + 0.24);
        lEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        const lOut = host.createPannedOutput(
          ctx,
          Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 0.85)),
          0.26,
        );
        lap.connect(bp).connect(lEnv).connect(lOut.input);
        lap.start(now, Math.random() * 8.0, 0.95);
        host.scheduleTimeout(() => lOut.disconnect(), 1100);
      });
      break;
    }

    case 'oceanLap':
      attachChaoticNoise('brown', 'lowpass', spec.options.filterHz ?? 220, 0.7, 0.65, [
        [0.095, 78],
        [0.149, 40],
      ]);
      attachChaoticNoise('pink', 'lowpass', 540, 0.55, 0.26, [[0.095, 190]]);
      break;

    case 'fireCrackle': {
      attachChaoticNoise('brown', 'lowpass', spec.options.filterHz ?? 155, 0.65, 0.58, [
        [0.41, 28],
        [0.83, 18],
      ]);
      scheduleStochastic(110, 620, (activeGain) => {
        host.playEffect('fireCrack', {
          gain: activeGain * (0.32 + Math.random() * 0.45),
          pitch: 0.78 + Math.random() * 0.52,
          pan: Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 0.35)),
        });
      });
      break;
    }

    case 'urbanHum': {
      attachChaoticNoise('brown', 'lowpass', spec.options.filterHz ?? 145, 0.55, 0.62, [
        [0.053, 24],
      ]);
      attachChaoticNoise('pink', 'bandpass', 240, 0.6, 0.14, [[0.079, 45]]);
      const hum = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const hGain = ctx.createGain();
      hum.type = 'sine';
      hum.frequency.value = 50;
      lp.type = 'lowpass';
      lp.frequency.value = 95;
      hGain.gain.value = 0.045;
      hum.connect(lp).connect(hGain).connect(gainNode);
      hum.start();
      stops.push(() => {
        try {
          hum.stop();
        } catch {
          // ignore
        }
        hum.disconnect();
        lp.disconnect();
        hGain.disconnect();
      });
      break;
    }
  }

  return {
    id: spec.id,
    gainNode,
    targetGain,
    stop: () => {
      layerStopped = true;
      for (const fn of stops) fn();
      gainNode.disconnect();
      out.disconnect();
    },
  };
}
