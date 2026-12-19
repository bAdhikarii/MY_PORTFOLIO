import { MathUtils, type Vector3 } from 'three/webgpu';
import { BANDS, N } from './spectrum';

// At a fixed material point all modes with the same |k| rotate together.
// Collect their complex amplitudes once to follow the swell without a GPU
// readback. The Gaussian footprint represents a stabilised floating platform.
export function swellProbe(spectra: Float32Array, x: number, z: number) {
  const harmonics: number[] = [];
  for (let b = 0; b < 2; b++) {
    const { length, gain, chop } = BANDS[b]!;
    const unit = (2 * Math.PI) / length;
    const shells = new Map<number, Float64Array>();
    for (let i = 0; i < N * N; i++) {
      const u = i % N,
        v = Math.floor(i / N);
      const a = u < N / 2 ? u : u - N,
        c = v < N / 2 ? v : v - N;
      const r2 = a * a + c * c;
      const k = unit * Math.sqrt(r2);
      if (r2 === 0 || k > 3.9) continue;
      const at = 4 * (b * N * N + i);
      const phase = unit * (a * x + c * z);
      const scale = 2 * gain * Math.exp(-0.5 * (k * 0.96) ** 2);
      const cs = scale * Math.cos(phase),
        sn = scale * Math.sin(phase);
      const re = spectra[at]! * cs - spectra[at + 1]! * sn;
      const im = spectra[at]! * sn + spectra[at + 1]! * cs;
      let row = shells.get(r2);
      if (!row) {
        row = new Float64Array(7);
        row[0] = Math.sqrt(9.81 * k);
        shells.set(r2, row);
      }
      const d = (chop * unit) / k;
      row[1] = row[1]! + re;
      row[2] = row[2]! + im;
      row[3] = row[3]! - d * a * im;
      row[4] = row[4]! + d * a * re;
      row[5] = row[5]! - d * c * im;
      row[6] = row[6]! + d * c * re;
    }
    for (const row of shells.values()) harmonics.push(...row);
  }
  return (t: number, wind: number, out: Vector3) => {
    let dx = 0,
      height = 0,
      dz = 0;
    for (let i = 0; i < harmonics.length; i += 7) {
      const phase = t * harmonics[i]!;
      const cs = Math.cos(phase),
        sn = Math.sin(phase);
      height += harmonics[i + 1]! * cs + harmonics[i + 2]! * sn;
      dx += harmonics[i + 3]! * cs + harmonics[i + 4]! * sn;
      dz += harmonics[i + 5]! * cs + harmonics[i + 6]! * sn;
    }
    const steep = Math.min(1.08, wind) * (0.67 + 0.33 * MathUtils.smoothstep(wind, 0.04, 0.97));
    return out.set(dx * steep, height * wind, dz * steep);
  };
}
