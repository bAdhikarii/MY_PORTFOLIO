import { describe, expect, it } from 'vitest';
import {
  DEG_TO_RAD as degree,
  GRAVITY,
  KT_TO_MPS,
} from '@scenes/three-cirrus-flight/simulation/flight-atmosphere';
import { LateralControl } from '@scenes/three-cirrus-flight/simulation/lateral-control';

type Frame = Parameters<LateralControl['step']>[0];

function fly(control: LateralControl, seconds: number, input: Partial<Frame> = {}, fps = 60) {
  const frame: Frame = {
    dt: 1 / fps,
    speedMps: 213 * KT_TO_MPS,
    rollAxis: 0,
    rudderAxis: 0,
    gustRad: 0,
    autopilotBankRad: null,

    ...input,
  };
  let peak = 0;
  let min = Infinity;
  let rate = 0;
  let acceleration = 0;
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const previous = control.rollRateRadS;
    control.step(frame);
    peak = Math.max(peak, Math.abs(control.bankRightRad / degree));
    min = Math.min(min, control.bankRightRad / degree);
    rate = Math.max(rate, Math.abs(control.rollRateRadS / degree));
    acceleration = Math.max(
      acceleration,
      (Math.abs(control.rollRateRadS - previous) * fps) / degree,
    );
  }
  return { peak, min, rate, acceleration };
}

describe('keyboard turns', () => {
  it('distinguishes a tap from a sustained command and rolls out without a bounce', () => {
    const c = new LateralControl();
    fly(c, 0.2, { rollAxis: 1 });
    expect(c.bankRightRad / degree).toBeGreaterThan(1);
    const release = fly(c, 3);
    expect(release.peak).toBeLessThan(2.1);
    expect(release.min).toBeGreaterThan(-0.01);
    expect(c.bankRightRad).toBeCloseTo(0, 5);
    fly(c, 5, { rollAxis: 1 });
    expect(c.bankRightRad / degree).toBeCloseTo(30, 2);
    expect(c.aileron).toBeCloseTo(0, 4);
    expect(c.rudder).toBeCloseTo(0, 4);
    const reverse = fly(c, 5, { rollAxis: -1 });
    expect(reverse.rate).toBeLessThanOrEqual(22.01);
    expect(reverse.acceleration).toBeLessThanOrEqual(88.01);
    expect(reverse.peak).toBeLessThan(30.01);
    expect(c.bankRightRad / degree).toBeCloseTo(-30, 2);
  });

  it('computes coordinated turns from true speed and rolls through north continuously', () => {
    const turn = (speedMps: number) => {
      const c = new LateralControl();
      c.reset(-Math.PI + 0.001, 20 * degree);
      fly(c, 1, { speedMps, autopilotBankRad: 20 * degree });
      const delta = Math.PI + 0.001 - c.trackYawRad;
      expect(delta).toBeCloseTo((GRAVITY * Math.tan(20 * degree)) / speedMps, 9);
      return delta;
    };
    expect(turn(100)).toBeCloseTo(2 * turn(200), 8);
  });

  it('limits pedal yaw relative to the flight path and damps it after release', () => {
    const c = new LateralControl();
    fly(c, 2, { rudderAxis: 1 });
    expect(c.yawRad).toBeLessThan(c.trackYawRad);
    expect(c.trackYawRad).toBeLessThan(0);
    expect((c.trackYawRad - c.yawRad) / degree).toBeCloseTo(2.5, 2);
    fly(c, 5);
    expect(c.yawRad).toBeCloseTo(c.trackYawRad, 6);
    expect(Math.abs(c.trackYawRad / degree)).toBeLessThan(1);
  });

  it('matches the same timed inputs across refresh rates, including a reversal', () => {
    const replay = (fps: number) => {
      const c = new LateralControl();
      const commands = [
        [1, 0.2],
        [0, 0.8],
        [-1, 1.8],
        [1, 2.6],
        [0, 1],
      ] as const;
      return commands.flatMap(([rollAxis, seconds]) => {
        fly(c, seconds, { rollAxis }, fps);
        return [c.bankRightRad / degree, c.trackYawRad / degree];
      });
    };
    const reference = replay(120);
    for (const fps of [15, 30, 45, 60, 90, 240]) {
      replay(fps).forEach((angle, i) => expect(Math.abs(angle - reference[i]!)).toBeLessThan(0.03));
    }
  });

  it('retains inertia on a zero-time redraw and clears it on reset', () => {
    const c = new LateralControl();
    fly(c, 0.4, { rollAxis: 1, rudderAxis: 1 });
    const before = { ...c };
    fly(c, 0.5, { dt: 0, rollAxis: -1 });
    expect({ ...c }).toEqual(before);
    c.reset(0.5);
    fly(c, 1);
    expect(c.trackYawRad).toBe(0.5);
    expect(c.yawRad).toBe(0.5);
    expect(c.rollRateRadS).toBe(0);
    expect(c.bankRightRad).toBe(0);
    expect(c.aileron).toBe(0);
  });
});
