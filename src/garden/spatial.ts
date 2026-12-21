/**
 * Uniform-grid spatial hash (Part 6 P1 perception): the shared neighbour
 * index every steering agent perceives through, replacing per-agent O(N²)
 * scans. Systems rebuild it once per step from current agent positions,
 * then query by radius. Counts are small today (10 koi, 4 cranes, 16
 * flyers); the hash keeps separation/alignment/perception flat as
 * populations grow toward the report's 10× stress case.
 *
 * Ids are caller-owned agent indices — the hash stores positions only,
 * never objects, so callers read live state back through their own arrays.
 */
export class SpatialHash {
  private readonly cell: number;
  private readonly buckets = new Map<string, number[]>();
  private xs: number[] = [];
  private ys: number[] = [];
  private zs: number[] = [];
  private ids: number[] = [];
  private yCellMin = Infinity;
  private yCellMax = -Infinity;

  constructor(cellSize = 3) {
    this.cell = Math.max(0.25, cellSize);
  }

  clear(): void {
    this.buckets.clear();
    this.xs.length = 0;
    this.ys.length = 0;
    this.zs.length = 0;
    this.ids.length = 0;
    this.yCellMin = Infinity;
    this.yCellMax = -Infinity;
  }

  insert(id: number, x: number, y: number, z: number): void {
    const idx = this.ids.length;
    this.ids.push(id);
    this.xs.push(x);
    this.ys.push(y);
    this.zs.push(z);
    const cy = Math.floor(y / this.cell);
    if (cy < this.yCellMin) this.yCellMin = cy;
    if (cy > this.yCellMax) this.yCellMax = cy;
    const key = this.key(x, y, z);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(idx);
  }

  /** Ids within 3D Euclidean radius r of (x,y,z), written into `out`. */
  queryRadius(x: number, y: number, z: number, r: number, out: number[] = []): number[] {
    out.length = 0;
    const r2 = r * r;
    this.forCells(x, y, z, r, (idx) => {
      const dx = this.xs[idx] - x;
      const dy = this.ys[idx] - y;
      const dz = this.zs[idx] - z;
      if (dx * dx + dy * dy + dz * dz <= r2) out.push(this.ids[idx]);
    });
    return out;
  }

  /** Ids within XZ-plane radius r (height ignored) — surface agents. */
  queryXZRadius(x: number, z: number, r: number, out: number[] = []): number[] {
    out.length = 0;
    const r2 = r * r;
    this.forCellsXZ(x, z, r, (idx) => {
      const dx = this.xs[idx] - x;
      const dz = this.zs[idx] - z;
      if (dx * dx + dz * dz <= r2) out.push(this.ids[idx]);
    });
    return out;
  }

  /** Nearest id within maxR (XZ plane), or -1. */
  nearestXZ(x: number, z: number, maxR: number): number {
    let best = -1;
    let best2 = maxR * maxR;
    this.forCellsXZ(x, z, maxR, (idx) => {
      const dx = this.xs[idx] - x;
      const dz = this.zs[idx] - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < best2) {
        best2 = d2;
        best = this.ids[idx];
      }
    });
    return best;
  }

  get size(): number {
    return this.ids.length;
  }

  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)},${Math.floor(z / this.cell)}`;
  }

  /** Iterate every occupied entry whose XZ cell overlaps the query disc
   *  (all Y cells — height is ignored by XZ queries). */
  private forCellsXZ(x: number, z: number, r: number, fn: (idx: number) => void): void {
    if (this.ids.length === 0) return;
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c);
    const z1 = Math.floor((z + r) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = this.yCellMin; iy <= this.yCellMax; iy++) {
        for (let iz = z0; iz <= z1; iz++) {
          const bucket = this.buckets.get(`${ix},${iy},${iz}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) fn(bucket[i]);
        }
      }
    }
  }

  private forCells(x: number, y: number, z: number, r: number, fn: (idx: number) => void): void {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c);
    const y1 = Math.floor((y + r) / c);
    const z0 = Math.floor((z - r) / c);
    const z1 = Math.floor((z + r) / c);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        for (let iz = z0; iz <= z1; iz++) {
          const bucket = this.buckets.get(`${ix},${iy},${iz}`);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) fn(bucket[i]);
        }
      }
    }
  }
}

/**
 * Staggered perception gate: each agent re-perceives every `period` sim
 * steps, offset by its index, so neighbour scans spread across frames
 * instead of spiking in one step. `step` is a monotonically increasing
 * per-system step counter owned by the caller.
 */
export function shouldPerceive(step: number, agentIndex: number, period = 4): boolean {
  if (period <= 1) return true;
  return (step + agentIndex) % period === 0;
}
