import { readFileSync } from 'node:fs';
import { oceanGrid } from '@scenes/three-stormglass/ocean-grid';
import { BANDS, N, waveSeeds } from '@scenes/three-stormglass/spectrum';
import { surfSteps } from '@scenes/three-stormglass/surf';
import { swellProbe } from '@scenes/three-stormglass/swell-probe';
import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';

describe('Stormglass sea state', () => {
  it.each(BANDS.map((band, index) => ({ ...band, index })))(
    'pairs the $length m spectrum and carries the prescribed energy downwind',
    ({ index, rms, direction }) => {
      const seed = waveSeeds(index);
      const grid = Math.sqrt(seed.length / 4);
      let mismatch = 0,
        power = 0,
        reverse = 0,
        forbidden = 0;
      for (let j = 0; j < grid; j++) {
        for (let i = 0; i < grid; i++) {
          const k = 4 * (j * grid + i);
          const partner = 4 * (((grid - j) % grid) * grid + ((grid - i) % grid));
          mismatch +=
            Math.abs(seed[k]! - seed[partner + 2]!) + Math.abs(seed[k + 1]! + seed[partner + 3]!);
          const energy = 2 * (seed[k]! ** 2 + seed[k + 1]! ** 2);
          power += energy;
          if (k === 0 || i === grid / 2 || j === grid / 2) forbidden += energy;
          const x = i > grid / 2 ? i - grid : i;
          const z = j > grid / 2 ? j - grid : j;
          if (x * Math.cos(direction) + z * Math.sin(direction) < 0) reverse += energy;
        }
      }
      expect(Math.log2(grid) % 1).toBe(0);
      expect(mismatch).toBe(0);
      expect(Math.sqrt(power)).toBeCloseTo(rms, 5);
      expect(forbidden).toBe(0);
      expect(reverse / power).toBeLessThan(0.08);
    },
  );

  it('follows crossing modes of equal frequency without aliasing their directions', () => {
    const seeds = new Float32Array(2 * N * N * 4);
    const modes = [
      [0, 3, -4, 0.51, 0.28],
      [0, -4, 3, -0.12, 0.32],
      [1, 5, 0, 0.16, -0.06],
    ] as const;
    for (const [band, x, z, re, im] of modes) {
      const slot = 4 * (band * N * N + ((z + N) % N) * N + ((x + N) % N));
      seeds[slot] = re;
      seeds[slot + 1] = im;
    }
    const [x, z] = [-41.735, 37.2];
    const sample = swellProbe(seeds, x, z);
    for (const t of [0, 17.23, 576.125, 0]) {
      const expected = new Vector3();
      for (const [index, u, v, re, im] of modes) {
        const band = BANDS[index]!;
        const unit = (2 * Math.PI) / band.length;
        const k = Math.hypot(u, v) * unit;
        const phase = unit * (u * x + v * z) - t * Math.sqrt(9.81 * k);
        const gain = 2 * band.gain * Math.exp(-0.5 * (0.96 * k) ** 2);
        const vertical = gain * (re * Math.cos(phase) - im * Math.sin(phase));
        const lateral =
          (-gain * band.chop * (re * Math.sin(phase) + im * Math.cos(phase)) * unit) / k;
        expected.add(new Vector3(1.08 * u * lateral, 1.34 * vertical, 1.08 * v * lateral));
      }
      expect(sample(t, 1.34, new Vector3()).distanceTo(expected)).toBeLessThan(1e-6);
    }
  });

  it('tiles the ocean once from the viewer to the horizon without joining different pitches', () => {
    const grid = oceanGrid();
    const v = grid.getAttribute('position');
    const faces = grid.getIndex()!;
    let area = 0,
      extent = 0,
      invalid = 0;
    const sizes = new Set<number>();
    for (let i = 0; i < faces.count; i += 3) {
      const a = faces.getX(i),
        b = faces.getX(i + 1),
        c = faces.getX(i + 2);
      const pitch = v.getY(a);
      const x = v.getX(a),
        z = v.getZ(a);
      const signed = (v.getZ(b) - z) * (v.getX(c) - x) - (v.getX(b) - x) * (v.getZ(c) - z);
      if (signed !== 1 || v.getY(b) !== pitch || v.getY(c) !== pitch) invalid++;
      area += signed * 0.5 * pitch * pitch;
      extent = Math.max(extent, Math.abs(x * pitch), Math.abs(z * pitch));
      sizes.add(pitch);
    }
    grid.dispose();
    expect(invalid).toBe(0);
    expect(extent).toBeGreaterThan(1690);
    expect(area).toBeCloseTo(4 * extent ** 2, 3);
    const pitches = [...sizes].toSorted((a, b) => a - b);
    for (let i = 1; i < pitches.length; i++) expect(pitches[i]).toBe(2 * pitches[i - 1]!);
  });

  it('preserves moisture when rebuilding the surf and clears it on reset or rewind', () => {
    const advance = (tick: number, target: number, change: number) => {
      const { first, reset, replayThrough } = surfSteps(tick, target, change);
      const aging = Math.max(0, target - Math.max(first - 1, replayThrough));
      return { reset, aging, clearWet: reset && first > replayThrough };
    };
    expect(advance(151, 151, -0.91)).toEqual({ reset: true, aging: 0, clearWet: false });
    expect(advance(151, 153, 0.8)).toEqual({ reset: true, aging: 2, clearWet: false });
    expect(advance(153, 154, 0)).toEqual({ reset: false, aging: 1, clearWet: false });
    expect(advance(154, 164, 0)).toEqual({ reset: true, aging: 10, clearWet: false });
    expect(advance(164, 100, 0).clearWet).toBe(true);
    expect(advance(-1, 100, 0).clearWet).toBe(true);
  });

  it('connects neighbouring waterline samples without bridging gaps or pointing inland', () => {
    const runs: [number, number, number, number][][] = JSON.parse(
      readFileSync('public/assets/three-stormglass/shoals.json', 'utf8'),
    );
    expect(runs.length).toBeGreaterThan(0);
    for (const run of runs) {
      expect(run.length).toBeGreaterThan(4);
      for (const [i, [x, z, nx, nz]] of run.entries()) {
        expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(144);
        expect(Math.hypot(nx, nz)).toBeCloseTo(1, 2);
        expect(0.83 * nx + 0.56 * nz).toBeLessThan(0.081);
        const prev = run[i - 1];
        if (prev) expect(Math.hypot(x - prev[0], z - prev[1])).toBeLessThan(0.592);
      }
    }
  });
});
