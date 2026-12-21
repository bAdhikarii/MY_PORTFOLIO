import type * as THREE from "three";

/**
 * Simulation core types (Part 6 P0): one shared step context for every living
 * system, and a typed event queue that replaces direct cross-system calls
 * (`onRipple` / `onKoiSplash` / `onWaterRipple` callbacks and ad-hoc
 * `fauna.scareAt` / `estate.pokeBoat` invocations from input handlers).
 * Producers push events; the engine drains them once per sim step, after all
 * systems have stepped, so ordering is deterministic and frame-rate free.
 */

export type SimEvent =
  | { kind: "ripple"; x: number; z: number; strength: number; delay?: number }
  | { kind: "koiSplash"; x: number; z: number }
  | { kind: "scare"; x: number; z: number; strength: number }
  | { kind: "attract"; x: number; z: number }
  | { kind: "pokeBoat" }
  | { kind: "greet" };

/** Bounded FIFO event queue (drops oldest beyond capacity to avoid floods). */
export class SimEventQueue {
  private q: SimEvent[] = [];
  private static CAP = 96;

  push(e: SimEvent): void {
    this.q.push(e);
    if (this.q.length > SimEventQueue.CAP) this.q.splice(0, this.q.length - SimEventQueue.CAP);
  }

  /** Returns all queued events in order and empties the queue. */
  drain(): SimEvent[] {
    if (this.q.length === 0) return this.q;
    const out = this.q;
    this.q = [];
    return out;
  }

  get length(): number {
    return this.q.length;
  }

  clear(): void {
    this.q.length = 0;
  }
}

/** The one environment snapshot every system steps from (built by the engine). */
export interface SimCtx {
  time: number;
  dt: number;
  seasonW: number[];
  winter: number;
  wind: number;
  rain: number;
  snow: number;
  mist: number;
  gust: number;
  lantern: number;
  daylight: number;
  night: number;
  /** Effective wetness (0..1, snow-discounted). */
  wetness: number;
  /** Effective growth incl. spring litter bonus (may exceed 1 slightly). */
  growth: number;
  /** Composted leaf-litter level 0..1. */
  litter: number;
  camera: THREE.PerspectiveCamera;
  lanternBoost: { estate: number; pavilion: number; bridge: number };
  events: SimEventQueue;
}

/** A registered simulation system: one `step(ctx)` per sim tick, in registry order. */
export interface SimSystem {
  readonly id: string;
  step: (ctx: SimCtx) => void;
}
