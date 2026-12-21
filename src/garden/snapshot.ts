/**
 * Sim snapshot types (Part 6 P1 snapshot/restore): a plain serializable
 * record of every stateful sim system — clock, EnvFields grids, and the
 * steering agents (koi, swans, cranes, flyers) with their needs/timers —
 * so a run can be captured, persisted (localStorage/IDB JSON), and
 * restored deterministically. Vegetation/props are pure functions of
 * (time, season, growth) and the keeper's chore FSM is deliberately out
 * of v1 scope (see report changelog). Types live here, dependency-free,
 * so each system implements get/restore without import cycles.
 */

export interface EnvFieldsState {
  level: number;
  moisture: number[];
  temp: number[];
  ice: number[];
}

export interface KoiAgentState {
  x: number; z: number; vx: number; vz: number;
  th: number; head: number; panic: number; hunger: number; energy: number;
}

export interface FaunaSnapshot {
  rngState: number;
  kois: KoiAgentState[];
  scares: { x: number; z: number; t: number; s: number }[];
  feed: { x: number; z: number; t: number };
  leapIdx: number;
  leapProgress: number;
  leapTimer: number;
  splashedThisLeap: boolean;
  litterFrac: number;
}

export interface CraneAgentState {
  px: number; py: number; pz: number; vx: number; vy: number; vz: number;
  head: number; phase: number; blend: number; flapping: boolean;
  glideTimer: number; flapCount: number; flapTarget: number;
  bankCur: number; pitchCur: number;
}

export interface BirdsSnapshot {
  flockS: number;
  callT: number;
  callPX: number;
  callPZ: number;
  cranes: CraneAgentState[];
}

export interface SwanAgentState {
  x: number; z: number; vx: number; vz: number;
  th: number; head: number; panic: number; energy: number;
}

export interface FlyerAgentState {
  px: number; py: number; pz: number; vx: number; vy: number; vz: number;
  head: number; tx: number; ty: number; tz: number;
  mode: string; stateTimer: number; restBlend: number; targetIsRest: boolean;
}

export interface WorldLifeSnapshot {
  rngState: number;
  swans: SwanAgentState[];
  flyers: FlyerAgentState[];
  disturb: { x: number; z: number; t: number; s: number };
  spookT: number;
  lifeT: number;
  teaVis: number;
  swanCalm: number;
  pet: { idx: number; x: number; z: number; t: number };
}

export interface SimSnapshot {
  version: 1;
  time: number;
  hourCur: number;
  hourGoal: number;
  weatherName: string;
  seasonTarget: number[];
  seasonW: number[];
  weatherCur: { mist: number; drizzle: number; rain: number; gust: number };
  wetness: number;
  growth: number;
  litterLevel: number;
  fieldsAcc: number;
  envFields: EnvFieldsState;
  fauna: FaunaSnapshot;
  birds: BirdsSnapshot;
  worldLife: WorldLifeSnapshot;
}

/** Light structural validation before restoring untrusted JSON. */
export function isSimSnapshot(v: unknown): v is SimSnapshot {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Partial<SimSnapshot>;
  return (
    s.version === 1 &&
    typeof s.time === "number" &&
    Array.isArray(s.seasonW) && s.seasonW.length === 4 &&
    typeof s.weatherCur === "object" && s.weatherCur !== null &&
    typeof s.envFields === "object" && s.envFields !== null &&
    Array.isArray(s.envFields.moisture) &&
    typeof s.fauna === "object" && s.fauna !== null && Array.isArray(s.fauna.kois) &&
    typeof s.birds === "object" && s.birds !== null && Array.isArray(s.birds.cranes) &&
    typeof s.worldLife === "object" && s.worldLife !== null && Array.isArray(s.worldLife.swans)
  );
}
