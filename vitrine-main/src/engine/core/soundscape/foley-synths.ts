import type { NoiseColor, PannedOutput, SoundEffectOptions, SoundEffectType } from './types';

export interface FoleySynthHost {
  readonly ctx: AudioContext;
  readonly softClipCurve: Float32Array<ArrayBuffer> | null;
  getNoiseBuffer: (color: NoiseColor) => AudioBuffer;
  createPannedOutput: (ctx: AudioContext, pan: number, reverbSend?: number) => PannedOutput;
  scheduleTimeout: (fn: () => void, ms: number) => number;
}

export function triggerFoleyEffect(
  host: FoleySynthHost,
  type: SoundEffectType,
  options: SoundEffectOptions = {},
): void {
  const { ctx } = host;
  const now = ctx.currentTime;
  const gainAmount = Math.max(0.01, Math.min(1.5, options.gain ?? 0.6));
  const pitch = Math.max(0.25, Math.min(3.0, options.pitch ?? 1.0));
  const pan = Math.max(-1, Math.min(1, options.pan ?? 0));

  // Micro-detune prevents identical-sounding consecutive triggers
  const p = pitch * (0.92 + Math.random() * 0.16);
  const out = host.createPannedOutput(
    ctx,
    pan,
    type === 'cannonBoom' || type === 'artilleryThud' ? 0.68 : 0.34,
  );

  switch (type) {
    case 'waterPlop': {
      const splash = ctx.createBufferSource();
      splash.buffer = host.getNoiseBuffer('pink');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 * p, now);
      bp.frequency.exponentialRampToValueAtTime(620 * p, now + 0.065);
      bp.Q.value = 1.8;
      const sEnv = ctx.createGain();
      sEnv.gain.setValueAtTime(0.0001, now);
      sEnv.gain.linearRampToValueAtTime(0.14 * gainAmount, now + 0.006);
      sEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      splash.connect(bp).connect(sEnv).connect(out.input);
      splash.start(now, Math.random() * 8.0, 0.1);

      const body = ctx.createBufferSource();
      body.buffer = host.getNoiseBuffer('brown');
      const bodyBp = ctx.createBiquadFilter();
      bodyBp.type = 'bandpass';
      bodyBp.frequency.value = 260 * p;
      bodyBp.Q.value = 2.4;
      const bEnv = ctx.createGain();
      bEnv.gain.setValueAtTime(0.0001, now);
      bEnv.gain.linearRampToValueAtTime(0.11 * gainAmount, now + 0.01);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      body.connect(bodyBp).connect(bEnv).connect(out.input);
      body.start(now, Math.random() * 8.0, 0.09);

      const cavity = ctx.createOscillator();
      const cEnv = ctx.createGain();
      cavity.type = 'sine';
      cavity.frequency.setValueAtTime(620 * p, now + 0.008);
      cavity.frequency.exponentialRampToValueAtTime(980 * p, now + 0.032);
      cEnv.gain.setValueAtTime(0.0001, now + 0.008);
      cEnv.gain.linearRampToValueAtTime(0.038 * gainAmount, now + 0.014);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);
      cavity.connect(cEnv).connect(out.input);
      cavity.start(now + 0.008);
      cavity.stop(now + 0.048);
      break;
    }

    case 'heronSwoosh': {
      const beatOffsets = [0, 0.25, 0.54, 0.87];
      beatOffsets.forEach((offset, idx) => {
        const t0 = now + offset;
        const decayScale = Math.pow(0.74, idx);

        const thump = ctx.createBufferSource();
        thump.buffer = host.getNoiseBuffer('brown');
        const lp = ctx.createBiquadFilter();
        lp.type = 'bandpass';
        lp.frequency.setValueAtTime(140 * p, t0);
        lp.frequency.exponentialRampToValueAtTime(240 * p, t0 + 0.07);
        lp.frequency.exponentialRampToValueAtTime(105 * p, t0 + 0.22);
        lp.Q.value = 1.1;
        const tEnv = ctx.createGain();
        tEnv.gain.setValueAtTime(0.0001, t0);
        tEnv.gain.linearRampToValueAtTime(0.28 * decayScale * gainAmount, t0 + 0.055);
        tEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.23);
        thump.connect(lp).connect(tEnv).connect(out.input);
        thump.start(t0, Math.random() * 8.0, 0.26);

        const rush = ctx.createBufferSource();
        rush.buffer = host.getNoiseBuffer('pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(620 * p, t0);
        bp.frequency.exponentialRampToValueAtTime(1250 * p, t0 + 0.065);
        bp.frequency.exponentialRampToValueAtTime(480 * p, t0 + 0.2);
        bp.Q.value = 1.3;
        const rEnv = ctx.createGain();
        rEnv.gain.setValueAtTime(0.0001, t0);
        rEnv.gain.linearRampToValueAtTime(0.14 * decayScale * gainAmount, t0 + 0.06);
        rEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        rush.connect(bp).connect(rEnv).connect(out.input);
        rush.start(t0, Math.random() * 8.0, 0.25);
      });
      break;
    }

    case 'woodenCreak': {
      const body1 = ctx.createBiquadFilter();
      body1.type = 'bandpass';
      body1.frequency.value = 215 * p;
      body1.Q.value = 4.5;

      const body2 = ctx.createBiquadFilter();
      body2.type = 'bandpass';
      body2.frequency.value = 540 * p;
      body2.Q.value = 3.8;

      const sum = ctx.createGain();
      sum.gain.value = 0.55 * gainAmount;
      sum.connect(body1).connect(out.input);
      sum.connect(body2).connect(out.input);

      let cursor = 0;
      const pulses = 14 + Math.floor(Math.random() * 7);
      for (let i = 0; i < pulses; i += 1) {
        const frac = i / Math.max(1, pulses - 1);
        const spacing = 0.011 + frac * frac * 0.026 + Math.random() * 0.005;
        cursor += spacing;
        const tPulse = now + cursor;
        const envWeight = Math.sin(frac * Math.PI);

        const grain = ctx.createBufferSource();
        grain.buffer = host.getNoiseBuffer('pink');
        const gEnv = ctx.createGain();
        gEnv.gain.setValueAtTime(0.0001, tPulse);
        gEnv.gain.linearRampToValueAtTime(0.28 * (0.25 + envWeight), tPulse + 0.002);
        gEnv.gain.exponentialRampToValueAtTime(0.0001, tPulse + 0.012);
        grain.connect(gEnv).connect(sum);
        grain.start(tPulse, Math.random() * 8.0, 0.016);
      }

      host.scheduleTimeout(() => {
        sum.disconnect();
        body1.disconnect();
        body2.disconnect();
      }, 1200);
      break;
    }

    case 'metallicRicochet': {
      const crack = ctx.createBufferSource();
      crack.buffer = host.getNoiseBuffer('white');
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 2800 * p;
      hp.Q.value = 1.2;
      const cEnv = ctx.createGain();
      cEnv.gain.setValueAtTime(0.0001, now);
      cEnv.gain.linearRampToValueAtTime(0.42 * gainAmount, now + 0.002);
      cEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      crack.connect(hp).connect(cEnv).connect(out.input);
      crack.start(now, Math.random() * 8.0, 0.045);

      const plate = ctx.createBufferSource();
      plate.buffer = host.getNoiseBuffer('brown');
      const pBp = ctx.createBiquadFilter();
      pBp.type = 'bandpass';
      pBp.frequency.value = 360 * p;
      pBp.Q.value = 3.2;
      const pEnv = ctx.createGain();
      pEnv.gain.setValueAtTime(0.0001, now);
      pEnv.gain.linearRampToValueAtTime(0.28 * gainAmount, now + 0.004);
      pEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      plate.connect(pBp).connect(pEnv).connect(out.input);
      plate.start(now, Math.random() * 8.0, 0.12);

      const whine = ctx.createBufferSource();
      whine.buffer = host.getNoiseBuffer('pink');
      const wBp = ctx.createBiquadFilter();
      wBp.type = 'bandpass';
      const startHz = (2400 + Math.random() * 1100) * p;
      wBp.frequency.setValueAtTime(startHz, now + 0.006);
      wBp.frequency.exponentialRampToValueAtTime(startHz * 0.34, now + 0.28);
      wBp.Q.value = 18;
      const wEnv = ctx.createGain();
      wEnv.gain.setValueAtTime(0.0001, now + 0.006);
      wEnv.gain.linearRampToValueAtTime(0.32 * gainAmount, now + 0.022);
      wEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
      whine.connect(wBp).connect(wEnv).connect(out.input);
      whine.start(now + 0.006, Math.random() * 8.0, 0.34);
      break;
    }

    case 'cannonBoom': {
      const snap = ctx.createBufferSource();
      snap.buffer = host.getNoiseBuffer('white');
      const snapShaper = ctx.createWaveShaper();
      if (host.softClipCurve) snapShaper.curve = host.softClipCurve;
      const snapBp = ctx.createBiquadFilter();
      snapBp.type = 'bandpass';
      snapBp.frequency.setValueAtTime(1950 * p, now);
      snapBp.frequency.exponentialRampToValueAtTime(420, now + 0.065);
      snapBp.Q.value = 0.7;
      const snapEnv = ctx.createGain();
      snapEnv.gain.setValueAtTime(0.0001, now);
      snapEnv.gain.linearRampToValueAtTime(0.72 * gainAmount, now + 0.003);
      snapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
      snap.connect(snapShaper).connect(snapBp).connect(snapEnv).connect(out.input);
      snap.start(now, Math.random() * 6.0, 0.12);

      const blast = ctx.createBufferSource();
      blast.buffer = host.getNoiseBuffer('brown');
      const blastShaper = ctx.createWaveShaper();
      if (host.softClipCurve) blastShaper.curve = host.softClipCurve;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, now);
      lp.frequency.exponentialRampToValueAtTime(68, now + 0.95);
      lp.Q.value = 1.2;
      const bEnv = ctx.createGain();
      bEnv.gain.setValueAtTime(0.0001, now);
      bEnv.gain.linearRampToValueAtTime(0.88 * gainAmount, now + 0.012);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      blast.connect(blastShaper).connect(lp).connect(bEnv).connect(out.input);
      blast.start(now, Math.random() * 6.0, 1.25);

      const echo = ctx.createBufferSource();
      echo.buffer = host.getNoiseBuffer('brown');
      const eLp = ctx.createBiquadFilter();
      eLp.type = 'lowpass';
      eLp.frequency.setValueAtTime(280, now + 0.14);
      eLp.frequency.exponentialRampToValueAtTime(55, now + 1.6);
      const eEnv = ctx.createGain();
      eEnv.gain.setValueAtTime(0.0001, now + 0.14);
      eEnv.gain.linearRampToValueAtTime(0.34 * gainAmount, now + 0.24);
      eEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.7);
      echo.connect(eLp).connect(eEnv).connect(out.input);
      echo.start(now + 0.14, Math.random() * 6.0, 1.65);
      break;
    }

    case 'artilleryThud': {
      const rumble = ctx.createBufferSource();
      rumble.buffer = host.getNoiseBuffer('brown');
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(260 * p, now);
      lp.frequency.exponentialRampToValueAtTime(58, now + 1.45);
      lp.Q.value = 1.1;
      const rEnv = ctx.createGain();
      rEnv.gain.setValueAtTime(0.0001, now);
      rEnv.gain.linearRampToValueAtTime(0.68 * gainAmount, now + 0.045);
      rEnv.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);
      rumble.connect(lp).connect(rEnv).connect(out.input);
      rumble.start(now, Math.random() * 6.0, 1.75);

      const grit = ctx.createBufferSource();
      grit.buffer = host.getNoiseBuffer('pink');
      const gBp = ctx.createBiquadFilter();
      gBp.type = 'bandpass';
      gBp.frequency.value = 950;
      gBp.Q.value = 0.9;
      const gEnv = ctx.createGain();
      gEnv.gain.setValueAtTime(0.0001, now + 0.08);
      gEnv.gain.linearRampToValueAtTime(0.11 * gainAmount, now + 0.16);
      gEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
      grit.connect(gBp).connect(gEnv).connect(out.input);
      grit.start(now + 0.08, Math.random() * 6.0, 0.85);
      break;
    }

    case 'shrineChime': {
      const tap = ctx.createBufferSource();
      tap.buffer = host.getNoiseBuffer('white');
      const tapBp = ctx.createBiquadFilter();
      tapBp.type = 'bandpass';
      tapBp.frequency.value = 4600 * p;
      tapBp.Q.value = 4.0;
      const tapEnv = ctx.createGain();
      tapEnv.gain.setValueAtTime(0.0001, now);
      tapEnv.gain.linearRampToValueAtTime(0.06 * gainAmount, now + 0.0015);
      tapEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      tap.connect(tapBp).connect(tapEnv).connect(out.input);
      tap.start(now, Math.random() * 8.0, 0.02);

      const base = (1760 + Math.random() * 240) * pitch;
      const modes = [
        { ratio: 1.0, amp: 0.065, decay: 1.9 },
        { ratio: 1.004, amp: 0.042, decay: 1.65 },
        { ratio: 2.31, amp: 0.028, decay: 1.05 },
        { ratio: 3.88, amp: 0.014, decay: 0.55 },
      ];
      for (const mode of modes) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * mode.ratio, now);
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(mode.amp * gainAmount, now + 0.005);
        env.gain.exponentialRampToValueAtTime(0.0001, now + mode.decay);
        osc.connect(env).connect(out.input);
        osc.start(now);
        osc.stop(now + mode.decay + 0.04);
      }
      break;
    }

    case 'fireCrack': {
      const triggerPop = (delay: number, level: number, freqMul: number) => {
        const t0 = now + delay;
        const src = ctx.createBufferSource();
        src.buffer = host.getNoiseBuffer('white');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = (2600 + Math.random() * 2400) * p * freqMul;
        bp.Q.value = 1.9;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(level * gainAmount, t0 + 0.0012);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.016 + Math.random() * 0.012);
        src.connect(bp).connect(env).connect(out.input);
        src.start(t0, Math.random() * 8.0, 0.038);
      };

      triggerPop(0, 0.16, 1.0);
      if (Math.random() < 0.45) {
        triggerPop(0.014 + Math.random() * 0.022, 0.09, 1.25);
      }
      break;
    }
  }

  host.scheduleTimeout(() => {
    out.disconnect();
  }, 2600);
}
