import { heightAt } from "./terrainField";
import type { EnvFieldsState } from "./snapshot";

/**
 * Environmental simulation fields (Part 6 / P1 EnvFields v1):
 * coarse grids over the lake & islands, stepped at ~2 Hz by the engine.
 *  - soil moisture per land cell (rain in, evaporation/snowmelt out)
 *  - water temperature per water cell (seasonal + diurnal equilibrium, lagged)
 *  - ice coverage per water cell (freezes from the shores, melts from warmth)
 *  - global lake level (rain in, evaporation out), read by the water surface
 *    and (via water.ts waveHeightAt) by every floater.
 * One shared instance (`envFields`) — engine steps it, systems sample it.
 */

const MIN_X = -34;
const MAX_X = 58;
const MIN_Z = -32;
const MAX_Z = 28;
const CELL = 2.5;
const NX = Math.ceil((MAX_X - MIN_X) / CELL);
const NZ = Math.ceil((MAX_Z - MIN_Z) / CELL);

export interface EnvStepInput {
  rain: number;
  snow: number;
  wind: number;
  winter: number;
  daylight: number;
  seasonW: number[];
}

export class EnvFields {
  /** Lake level in metres relative to the chart datum (0 = nominal). */
  level = 0;

  private moisture = new Float32Array(NX * NZ);
  private temp = new Float32Array(NX * NZ);
  private ice = new Float32Array(NX * NZ);
  private elev = new Float32Array(NX * NZ);
  private shoreF = new Float32Array(NX * NZ);
  private avgMoistureV = 0.35;
  private iceCoverageV = 0;

  // Grid is filled lazily on first use: sampling heightAt() at module load
  // would race terrain.ts initialization through the terrain ↔ envFields
  // import cycle (terrain imports envFields for pad ice damping).
  private inited = false;
  private ensure(): void {
    if (this.inited) return;
    this.inited = true;
    for (let j = 0; j < NZ; j++) {
      for (let i = 0; i < NX; i++) {
        const x = MIN_X + (i + 0.5) * CELL;
        const z = MIN_Z + (j + 0.5) * CELL;
        const idx = j * NX + i;
        const h = heightAt(x, z);
        this.elev[idx] = h;
        this.moisture[idx] = h > 0.25 ? 0.35 : 1;
        this.temp[idx] = 12;
        // Shore cells (just submerged) freeze first; deep centre last.
        this.shoreF[idx] = h <= 0.25 ? Math.min(1, Math.max(0.25, 1 + h * 0.28)) : 0;
      }
    }
    this.recomputeAverages();
  }

  step(dt: number, env: EnvStepInput): void {
    this.ensure();
    dt = Math.min(dt, 1);
    const { rain, snow, winter, daylight, seasonW } = env;
    // Equilibrium water temperature: seasonal base + diurnal bump, winter cold.
    const eqTemp = Math.max(
      -2,
      Math.min(27, -1 + daylight * 10 + seasonW[1] * 14 + seasonW[0] * 8 + seasonW[2] * 6 - winter * 16)
    );
    // Lake level: rain fills, evaporation (scaled by daylight) draws down,
    // with a slow relaxation back toward nominal so it never saturates.
    const inflow = rain * 0.02 + snow * 0.002;
    const evap = (0.002 + daylight * 0.006) * (1 - winter * 0.5);
    this.level = Math.max(-0.3, Math.min(0.45, this.level + (inflow - evap) * dt - this.level * 0.002 * dt));

    for (let idx = 0; idx < NX * NZ; idx++) {
      const h = this.elev[idx];
      // Temperature relaxes toward equilibrium (water slower than land).
      const isWater = h <= 0.25;
      const tRate = isWater ? 0.02 : 0.06;
      this.temp[idx] += (eqTemp - this.temp[idx]) * Math.min(1, dt * tRate * 3);
      if (!isWater) {
        // Soil moisture: rain wets, sun/wind dry, snowmelt seeps in late winter.
        let m = this.moisture[idx];
        m += rain * 0.35 * dt;
        m -= (0.012 + daylight * 0.03) * (0.4 + 0.6 * m) * dt;
        if (snow > 0 && winter < 0.75) m += snow * 0.05 * dt;
        this.moisture[idx] = m < 0 ? 0 : m > 1 ? 1 : m;
        this.ice[idx] = 0;
      } else {
        this.moisture[idx] = 1;
        // Ice: grows when cold (shore first), melts when warm.
        const t = this.temp[idx];
        let ice = this.ice[idx];
        if (t < 0.5) {
          ice += dt * 0.03 * this.shoreF[idx] * (0.5 + 0.5 * Math.min(1, Math.max(0, (0.5 - t) / 2)));
        } else if (t > 2) {
          ice -= dt * 0.04 * Math.min(1, Math.max(0.2, (t - 1) / 6));
        }
        this.ice[idx] = ice < 0 ? 0 : ice > 1 ? 1 : ice;
      }
    }
    this.recomputeAverages();
  }

  private recomputeAverages(): void {
    let mSum = 0;
    let mN = 0;
    let iSum = 0;
    let iN = 0;
    for (let idx = 0; idx < NX * NZ; idx++) {
      if (this.elev[idx] > 0.25) {
        mSum += this.moisture[idx];
        mN++;
      } else {
        iSum += this.ice[idx];
        iN++;
      }
    }
    this.avgMoistureV = mN > 0 ? mSum / mN : 0.35;
    this.iceCoverageV = iN > 0 ? iSum / iN : 0;
  }

  /** Mean soil moisture over land cells (0..1). */
  avgMoisture(): number {
    return this.avgMoistureV;
  }

  /** Mean ice coverage over water cells (0..1). */
  iceCoverage(): number {
    return this.iceCoverageV;
  }

  private sample(arr: Float32Array, x: number, z: number): number {
    const fx = Math.min(NX - 1.001, Math.max(0, (x - MIN_X) / CELL - 0.5));
    const fz = Math.min(NZ - 1.001, Math.max(0, (z - MIN_Z) / CELL - 0.5));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const a = arr[iz * NX + ix];
    const b = arr[iz * NX + ix + 1];
    const c = arr[(iz + 1) * NX + ix];
    const d = arr[(iz + 1) * NX + ix + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  /** Serializable field state for sim snapshot/restore (static elev/shore
   *  grids are rederived by ensure(), so they are not stored). */
  getState(): EnvFieldsState {
    this.ensure();
    return {
      level: this.level,
      moisture: Array.from(this.moisture),
      temp: Array.from(this.temp),
      ice: Array.from(this.ice),
    };
  }

  setState(s: EnvFieldsState): void {
    this.ensure();
    if (!s || s.moisture.length !== NX * NZ || s.temp.length !== NX * NZ || s.ice.length !== NX * NZ) return;
    this.level = s.level;
    this.moisture.set(s.moisture);
    this.temp.set(s.temp);
    this.ice.set(s.ice);
    this.recomputeAverages();
  }

  moistureAt(x: number, z: number): number {
    this.ensure();
    return this.sample(this.moisture, x, z);
  }
  tempAt(x: number, z: number): number {
    this.ensure();
    return this.sample(this.temp, x, z);
  }
  iceAt(x: number, z: number): number {
    this.ensure();
    return this.sample(this.ice, x, z);
  }
}

/** The one shared field instance (engine steps it; systems sample it). */
export const envFields = new EnvFields();
