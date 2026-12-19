import { clamp, damp, DEG_TO_RAD, GRAVITY, wrapAngleRad } from './flight-atmosphere';

// Keyboard handling envelopes, in degrees and seconds. These are game assists.
const TUNING = {
  bank: 30,
  rate: 22,
  acceleration: 88,
  ramp: 0.52,
  gain: 3.2,
  lag: 0.068,
  pedal: 2.5,
  autopilot: 7,
};

interface LateralStep {
  dt: number;
  speedMps: number;
  rollAxis: number;
  rudderAxis: number;
  gustRad: number;
  autopilotBankRad: number | null;
}

/** Right bank and right pedal are positive. Three.js yaw increases to the left. */
export class LateralControl {
  trackYawRad = 0;
  bankRightRad = 0;
  rollRateRadS = 0;
  aileron = 0;
  rudder = 0;
  private pedal = 0;
  private noseRightRad = 0;
  private heldSeconds = 0;
  private lastAxis = 0;

  get yawRad() {
    return wrapAngleRad(this.trackYawRad - this.noseRightRad);
  }

  reset(trackYawRad: number, bankRightRad = 0) {
    this.trackYawRad = trackYawRad;
    this.bankRightRad = bankRightRad;
    this.rollRateRadS = this.aileron = this.rudder = 0;
    this.pedal = this.noseRightRad = 0;
    this.heldSeconds = this.lastAxis = 0;
  }

  /** Advance the attitude and return the mean track for this frame's displacement. */
  step(input: LateralStep) {
    const { dt, speedMps, rudderAxis, gustRad, autopilotBankRad } = input;
    if (dt <= 0) return this.trackYawRad;
    const tuning = TUNING;
    const manual = autopilotBankRad === null;
    const axis = manual ? input.rollAxis : 0;
    const rate = tuning.rate * DEG_TO_RAD;
    const acceleration = tuning.acceleration * DEG_TO_RAD;
    const limit = tuning.bank * DEG_TO_RAD;
    if (axis !== this.lastAxis) this.heldSeconds = 0;
    this.lastAxis = axis;

    const count = Math.ceil(dt * 120);
    const h = dt / count;
    let turn = 0;
    for (let i = 0; i < count; i++) {
      this.pedal = damp(this.pedal, rudderAxis, 8, h);
      this.noseRightRad = damp(this.noseRightRad, this.pedal * tuning.pedal * DEG_TO_RAD, 5, h);
      const bank = this.bankRightRad;
      let target = autopilotBankRad ?? this.noseRightRad * 1.8;
      let maxRate = manual ? rate * 0.78 : tuning.autopilot * DEG_TO_RAD;
      if (axis) {
        target = axis * limit;
        // Opposite input can arrest a roll immediately, even on a short press.
        const t = Math.min(1, (this.heldSeconds + 0.5 * h) / tuning.ramp);
        const authority = 0.38 + 0.62 * t * t * (3 - 2 * t);
        const recovery = clamp((-axis * bank) / (8 * DEG_TO_RAD), 0, 1);
        maxRate = rate * Math.max(authority, recovery);
        this.heldSeconds += h;
      }
      const error = clamp(target, -limit, limit) + gustRad - bank;
      const desiredRate = clamp(error * tuning.gain, -maxRate, maxRate);
      const p = this.rollRateRadS;
      const delta = clamp(
        damp(p, desiredRate, 1 / tuning.lag, h) - p,
        -acceleration * h,
        acceleration * h,
      );
      this.rollRateRadS += delta;
      this.bankRightRad += (p + this.rollRateRadS) * 0.5 * h;

      // Surface demand includes roll damping. Steady bank needs little aileron.
      const demand = (0.42 * delta) / (acceleration * h) + (0.58 * this.rollRateRadS) / rate;
      this.aileron = damp(this.aileron, clamp(demand, -1, 1), 16, h);
      this.rudder = 0.18 * this.aileron + 0.65 * this.pedal;
      turn += (GRAVITY * Math.tan((bank + this.bankRightRad) * 0.5) * h) / Math.max(45, speedMps);
    }
    this.trackYawRad = wrapAngleRad(this.trackYawRad - turn);
    return this.trackYawRad + turn * 0.5;
  }
}
