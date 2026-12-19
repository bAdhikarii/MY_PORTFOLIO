import { SKY_RATE } from './sky';

type Dispatch = (
  frame: number,
  start: number,
  end: number,
  seconds: number,
  draft: boolean,
) => void;

// Only one set of 3D light volumes is resident. Finish all strips of a
// page before another page reuses that light, and only blend complete pages.
export function skyCache(rows: number, draw: Dispatch) {
  const ready = [-1, -1, -1];
  let building = -1;
  let completed = 0;
  let visible = 0;
  let next = -1;
  let prior = 0;
  const has = (frame: number) => ready[frame % 3] === frame;
  function fill(frame: number, end: number) {
    if (has(frame) || end === 0) return;
    if (building !== frame) {
      building = frame;
      completed = 0;
      ready[frame % 3] = -1;
    }
    if (end <= completed) return;
    draw(frame, completed, end, frame / SKY_RATE, false);
    completed = end;
    if (end === rows) ready[frame % 3] = frame;
  }
  return (seconds: number, changed: boolean) => {
    const stamp = Math.max(0, seconds) * SKY_RATE;
    const tick = Math.floor(stamp);
    const delta = stamp - prior;
    prior = stamp;
    if (changed) {
      ready.fill(-1);
      building = -1;
      next = tick + 1;
      visible = tick + 2;
      draw(visible, 0, rows, seconds, true);
      return visible / SKY_RATE;
    }
    // The draft lives in the spare slot. Finish the future page first so
    // the clock can cross a tick during refinement without rewinding.
    if (next >= 0 && tick <= next && delta >= 0 && delta < 0.5) {
      const target = !has(next) ? next : tick === next ? tick + 1 : tick;
      const start = building === target ? completed : 0;
      const batch = Math.ceil(rows * Math.max(1 / 3, 2 * delta));
      fill(target, Math.min(rows, start + batch));
      if (tick === next && has(tick)) visible = tick;
      if (!has(tick) || !has(tick + 1)) return visible / SKY_RATE;
    }
    next = -1;
    const catchUp = !has(tick);
    fill(tick, rows);
    fill(tick + 1, rows);
    if (!catchUp) fill(tick + 2, Math.floor((stamp - tick) * rows));
    return seconds;
  };
}
