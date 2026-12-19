import {
  EYE_LEVEL,
  FOCUS,
  GALLERY_LEVEL,
  KEEPER_HEIGHT,
  SEA_LEVEL,
} from '@scenes/three-stormglass/config/constants';
import { SHOTS } from '@scenes/three-stormglass/config/shots';
import { flightEnvelope, flyCamera } from '@scenes/three-stormglass/drone';
import { grindGlass } from '@scenes/three-stormglass/grinding';
import { SKY_RATE } from '@scenes/three-stormglass/sky';
import { skyCache } from '@scenes/three-stormglass/sky-cache';
import { climate, lightDirection, MOON, SUN } from '@scenes/three-stormglass/weather-state';
import { keepClear, walkCamera } from '@scenes/three-stormglass/walk';
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Vector2, Vector3 } from 'three/webgpu';
import { afterAll, describe, expect, it } from 'vitest';

const glass = grindGlass();
const pos = glass.getAttribute('position');
const normals = glass.getAttribute('normal');
const sector = glass.getAttribute('sector');
const tip = glass.getAttribute('returnTip');
const prism = glass.getAttribute('prism');
const faces = glass.getIndex()!;
const n = 1.521;
afterAll(() => glass.dispose());

describe('Stormglass optical assembly', () => {
  it('puts the focus at the centre of six transmitting cylindrical panels', () => {
    const apertures = new Set<number>();
    let radiusError = 0,
      worst = 1;
    for (let i = 0; i < pos.count; i += 5) {
      if (sector.getZ(i) !== 0 || prism.getZ(i) !== 0) continue;
      const axis = new Vector3(sector.getX(i), 0, sector.getY(i)).normalize();
      apertures.add(Math.round((Math.atan2(axis.x, axis.z) * 3) / Math.PI));
      const p = new Vector3().fromBufferAttribute(pos, i);
      p.y -= FOCUS;
      p.addScaledVector(axis, -prism.getY(i));
      const normal = new Vector3().fromBufferAttribute(normals, i);
      const radial = new Vector3(p.x, 0, p.z);
      radiusError = Math.max(radiusError, Math.abs(radial.length() - 0.886));
      const source = p.normalize();
      const cosI = source.dot(radial.normalize());
      const internal = source
        .clone()
        .addScaledVector(radial, Math.sqrt(n * n - 1 + cosI * cosI) - cosI);
      const cosR = internal.dot(normal);
      const outgoing = internal.addScaledVector(normal, Math.sqrt(cosR * cosR + 1 - n * n) - cosR);
      worst = Math.min(worst, outgoing.dot(axis));
    }
    expect(apertures.size).toBe(6);
    expect(radiusError).toBeLessThan(0.000002);
    expect(worst).toBeGreaterThan(0.999995);
  });
  it('achieves total internal reflection and horizontal emergence in every crown prism', () => {
    const rows = new Set<number>();
    let minIncidence = Math.PI;
    let error = 0;
    for (let i = 0; i < pos.count; i++) {
      const band = sector.getZ(i);
      if (!band) continue;
      const phi = sector.getX(i);
      const mirror = sector.getY(i);
      const exit = tip.getZ(i);
      rows.add(band * tip.getY(i));
      minIncidence = Math.min(minIncidence, Math.PI / 2 - (phi - mirror));
      error = Math.max(error, Math.abs(exit + Math.asin(n * Math.sin(2 * mirror - phi - exit))));
    }
    expect(rows.size).toBe(25);
    expect(minIncidence).toBeGreaterThan(Math.asin(1 / n));
    expect(error).toBeLessThan(0.000001);
  });
  it('joins every angular segment of both crowns, including the closing seam', () => {
    const counts = new Map<number, number>();
    const bearings = new Map<number, Set<number>>();
    for (let i = 0; i < faces.count; i += 3) {
      const id = faces.getX(i);
      if (!sector.getZ(id)) continue;
      const row = sector.getZ(id) * tip.getY(id);
      counts.set(row, (counts.get(row) ?? 0) + 1);
      if (!bearings.has(row)) bearings.set(row, new Set());
      bearings
        .get(row)!
        .add(Math.round((168 * Math.atan2(pos.getX(id), pos.getZ(id))) / (Math.PI * 2)));
    }
    expect(counts.size).toBe(25);
    for (const [row, count] of counts) {
      expect(count).toBe(168 * 8 * 2);
      expect(bearings.get(row)?.size).toBe(168);
    }
  });
  it('has no zero-area facets at aperture edges', () => {
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    let invalid = 0;
    for (let k = 0; k < faces.count; k += 3) {
      a.fromBufferAttribute(pos, faces.getX(k));
      b.fromBufferAttribute(pos, faces.getX(k + 1));
      c.fromBufferAttribute(pos, faces.getX(k + 2));
      const area = b.sub(a).cross(c.sub(a)).lengthSq();
      if (!(area > 1e-24)) invalid++;
    }
    expect(invalid).toBe(0);
  });
});
describe('Stormglass sky and incident light', () => {
  it('couples the shelf to the wind and rain independently of the light source', () => {
    const clear = climate(0, 0.37, 1.2);
    const sunbreak = climate(0.86, 1, 1);
    const squall = climate(1.5, 1.34, 0.432);
    expect(clear.x).toBe(0);
    expect(clear.y).toBe(0);
    expect(sunbreak.x).toBeGreaterThan(0.5);
    expect(sunbreak.y).toBeLessThan(0.1);
    expect(squall.y).toBeGreaterThan(0.99);
    expect(squall.y).toBeGreaterThan(climate(1.5, 0.37, 1).y);
    expect(squall.z).toBe(0);
    expect(climate(1.5, 1.34, 0.075)).toEqual(squall.clone().setZ(1));
  });

  it('sweeps the shadow axis continuously from the sun to the moon', () => {
    const axis = (level: number) => lightDirection(climate(0.65, 0.87, level).z);
    expect(axis(1).distanceTo(SUN)).toBeLessThan(1e-7);
    expect(axis(0.075).distanceTo(MOON)).toBeLessThan(1e-7);
    const middle = axis(0.18);
    expect(middle.length()).toBeCloseTo(1, 8);
    expect(middle.angleTo(MOON)).toBeCloseTo(middle.angleTo(SUN), 8);
    expect(middle.angleTo(axis(0.181))).toBeLessThan(0.003);
  });

  it.each([0, 1 / 120, 1 / 60, 1.39 / 30, 3 / 24, 3 / 20, 3 / 10])(
    'only blends complete pages of the current weather at %f cloud seconds per step',
    (dt) => {
      const rows = 56;
      const pages = new Map<number, number>();
      let strip = 0;
      let active = -1;
      const render = skyCache(rows, (frame, lo, hi, at) => {
        if (!lo) {
          strip = 0;
          active = frame;
          pages.delete(frame % 3);
        }
        expect(frame).toBe(active);
        expect(lo).toBe(strip);
        strip = hi;
        if (hi === rows) pages.set(frame % 3, at);
      });
      let previous = 0;
      for (let i = 0; i < 30; i++) {
        const t = 0.137 + dt * i;
        const changed = i === 1 || i === 2 || i === 5;
        if (changed) pages.clear();
        const sample = render(t, changed) * SKY_RATE;
        const first = Math.floor(sample + 1e-8);
        const blend = Math.max(0, sample - first);
        const a = pages.get(first % 3)!;
        const b = blend > 1e-8 ? pages.get((first + 1) % 3)! : a;
        const actual = a + (b - a) * blend;
        expect(actual).toBeGreaterThanOrEqual(previous - 1e-7);
        expect(actual).toBeLessThanOrEqual(t + 1e-7);
        if (changed || i >= 14) expect(actual).toBeCloseTo(t, 7);
        previous = actual;
      }
    },
  );
});

describe('Lantern room circulation', () => {
  it('starts the 1.85 m keeper at eye level without a corrective step or a change of bearing', () => {
    const home = SHOTS[0]!;
    expect(KEEPER_HEIGHT).toBe(1.85);
    expect(EYE_LEVEL).toBeCloseTo(1.74, 6);
    for (const view of [home, home.portrait!]) {
      const camera = new PerspectiveCamera(view.fov);
      camera.position.fromArray(view.eye);
      camera.lookAt(...view.aim);
      const direction = camera.getWorldDirection(new Vector3());
      const pose = camera.position.clone();
      const walk = walkCamera(camera);
      expect(pose.y).toBe(EYE_LEVEL);
      const focus = new Vector2(2.7, 2.35);
      walk.start();
      for (let i = 0; i < 35; i++) walk.move(1 / 60, focus);
      expect(camera.position.distanceTo(pose)).toBeLessThan(1e-8);
      walk.keyDown('KeyW');
      walk.move(1 / 60, focus);
      expect(camera.position.y).toBeCloseTo(EYE_LEVEL, 8);
      expect(camera.position.distanceTo(pose)).toBeGreaterThan(0);
      expect(camera.position.distanceTo(pose)).toBeLessThan(0.006);
      expect(camera.getWorldDirection(new Vector3()).dot(direction)).toBeCloseTo(1, 8);
    }
  });
  it('keeps a continuous aisle through all fourteen bays and clears solid equipment', () => {
    const v = new Vector3();
    let min = Infinity,
      max = 0;
    for (let i = 0; i < 360; i++) {
      const a = (i * Math.PI) / 180;
      v.set(1.393 * Math.sin(a), EYE_LEVEL, 1.393 * Math.cos(a));
      const at = v.clone();
      keepClear(v);
      expect(v.distanceTo(at)).toBeLessThan(0.00001);
      for (let r = 0.01; r < 4; r += 0.165) {
        v.set(r * Math.sin(a), EYE_LEVEL, r * Math.cos(a));
        keepClear(v);
        const radius = Math.hypot(v.x, v.z);
        min = Math.min(min, radius);
        max = Math.max(max, radius);
      }
    }
    expect(min).toBeGreaterThanOrEqual(1.255);
    expect(max).toBeLessThan(3.442);
  });
  it('leaves the shot intact when adjusting an inspector slider with Shift', () => {
    const camera = new PerspectiveCamera();
    camera.position.set(0, EYE_LEVEL, 3.5);
    const walk = walkCamera(camera);
    walk.keyDown('ShiftRight');
    expect(walk.active()).toBe(false);
    walk.keyDown('KeyD');
    expect(walk.active()).toBe(true);
    const focus = new Vector2();
    for (let i = 0; i < 45; i++) walk.move(1 / 60, focus);
    expect(camera.position.y).toBeCloseTo(0.924);
    walk.keyUp('ShiftRight');
    for (let i = 0; i < 45; i++) walk.move(1 / 60, focus);
    expect(camera.position.y).toBeCloseTo(EYE_LEVEL);
  });
  it('lets a thumb steer relative to the view and clears movement on release and cut', () => {
    const camera = new PerspectiveCamera();
    const focus = new Vector2();
    const walk = walkCamera(camera);
    camera.position.set(0, EYE_LEVEL, 2.83);
    walk.start();
    const advance = () => {
      for (let i = 0; i < 30; i++) walk.move(1 / 60, focus);
    };
    walk.steer(3, -4);
    advance();
    expect(camera.position.z).toBe(2.83);
    walk.steer(0, -32);
    advance();
    const half = 2.83 - camera.position.z;
    expect(half).toBeGreaterThan(0.3);
    walk.release();
    walk.look(Math.PI / 2, 0);
    walk.steer(0, -140);
    advance();
    expect(camera.position.x).toBeCloseTo(2 * half);
    expect(camera.position.z).toBeCloseTo(2.83 - half);
    const at = camera.position.clone();
    walk.stop();
    walk.start();
    advance();
    expect(camera.position.distanceTo(at)).toBeLessThan(0.0001);
  });
  it('stops at the rotating glass, crouches and clears all held keys when changing views', () => {
    const camera = new PerspectiveCamera();
    const focus = new Vector2();
    camera.position.set(0, EYE_LEVEL, 3.5);
    const walk = walkCamera(camera);
    walk.keyDown('KeyW');
    walk.keyDown('ShiftLeft');
    for (let i = 0; i < 210; i++) walk.move(1 / 60, focus);
    expect(camera.position.z).toBeCloseTo(1.256);
    expect(camera.position.y).toBeCloseTo(0.924);
    walk.stop();
    camera.position.z = 2.5;
    walk.start();
    for (let i = 0; i < 120; i++) walk.move(1 / 60, focus);
    expect(camera.position.z).toBeCloseTo(2.5);
    expect(camera.position.y).toBeCloseTo(EYE_LEVEL);
  });
});

describe('Stormglass camera handoff', () => {
  it('holds the exact standing pose during uneven frames after a shot change', () => {
    const camera = new PerspectiveCamera();
    const start = new Vector3().fromArray(SHOTS[0]!.eye);
    camera.position.copy(start);
    const walk = walkCamera(camera);
    walk.start();
    const focus = new Vector2();
    for (const dt of [0, 1 / 60, 0.011, 1 / 24, 1 / 30, 0.026, 0.017, 0.085, 0.004, 0.1]) {
      walk.move(dt, focus);
      expect(camera.position).toEqual(start);
    }
  });

  it('keeps eye level and yaw through a full orbit, past the desk and back into manual control', () => {
    const camera = new PerspectiveCamera(),
      focus = new Vector2();
    const home = SHOTS[0]!;
    camera.position.fromArray(home.eye);
    camera.lookAt(...home.aim);
    const walk = walkCamera(camera);
    walk.start();
    let turn = 0,
      fastest = 0,
      slowest = Infinity;
    const previous = new Vector3();
    const eye = camera.position;
    for (let i = 0; i < 5400; i++) {
      previous.copy(eye);
      walk.move(1 / 60, focus, true);
      const d = previous.distanceTo(eye);
      if (i > 60) slowest = Math.min(slowest, d);
      fastest = Math.max(fastest, d);
      turn += Math.atan2(
        previous.z * eye.x - previous.x * eye.z,
        previous.z * eye.z + previous.x * eye.x,
      );
    }
    expect(turn).toBeGreaterThan(2 * Math.PI);
    expect(fastest).toBeLessThan(0.005);
    expect(slowest).toBeGreaterThan(0.002);
    expect(eye.y).toBe(EYE_LEVEL);
    previous.copy(eye);
    const dir = camera.getWorldDirection(new Vector3());
    walk.keyDown('KeyW');
    walk.move(0, focus);
    expect(eye.distanceTo(previous)).toBeLessThan(1e-7);
    walk.move(1 / 60, focus);
    expect(eye.distanceTo(previous)).toBeLessThan(0.006);
    expect(camera.getWorldDirection(new Vector3()).dot(dir)).toBeCloseTo(1, 8);
  });

  it('eases into a standing pose from each detail camera without a vertical kick', () => {
    const camera = new PerspectiveCamera(),
      focus = new Vector2();
    const walk = walkCamera(camera);
    for (const shot of SHOTS.slice(1, 9)) {
      walk.stop();
      camera.position.fromArray(shot.eye);
      camera.lookAt(...shot.aim);
      const before = camera.position.clone();
      walk.start();
      walk.move(0, focus);
      expect(camera.position.distanceTo(before)).toBeLessThan(1e-7);
      walk.move(1 / 60, focus);
      expect(camera.position.distanceTo(before)).toBeLessThan(0.001);
      for (let i = 0; i < 60; i++) walk.move(1 / 60, focus);
      expect(camera.position.y).toBeCloseTo(EYE_LEVEL, 6);
    }
  });

  it('walks the lower gallery between the glazing and the handrail', () => {
    const camera = new PerspectiveCamera(),
      focus = new Vector2();
    const gallery = SHOTS.find((shot) => shot.motion === 'gallery')!;
    camera.position.fromArray(gallery.eye);
    camera.lookAt(...gallery.aim);
    const walk = walkCamera(camera);
    walk.start(true);
    const move = (key: string) => {
      walk.keyDown(key);
      for (let i = 0; i < 60; i++) walk.move(1 / 60, focus);
      walk.release();
      expect(camera.position.y - GALLERY_LEVEL).toBeCloseTo(EYE_LEVEL, 6);
      return Math.hypot(camera.position.x, camera.position.z);
    };
    expect(move('KeyW')).toBeCloseTo(4.46);
    expect(move('KeyS')).toBeCloseTo(4.23);
    const initial = camera.position.clone();
    expect(move('KeyD')).toBeLessThanOrEqual(4.461);
    expect(camera.position.distanceTo(initial)).toBeGreaterThan(1);
  });
});

describe('Stormglass drone', () => {
  it('climbs continuously over a transformed roof and mast and limits sea-level flight', () => {
    const tower = new Group();
    tower.position.set(23, SEA_LEVEL, -31);
    const roof = new Mesh(new BoxGeometry(8, 20, 8));
    roof.position.y = 10;
    const mast = new Mesh(new BoxGeometry(0.1, 5, 0.1).toNonIndexed());
    mast.position.y = 22.5;
    tower.add(roof, mast);
    const constrain = flightEnvelope(tower);
    const p = new Vector3();
    let last = SEA_LEVEL + 10,
      peak = -Infinity,
      delta = 0;
    for (let i = -600; i <= 600; i++) {
      p.set(23 + i / 10, -80, -30.8);
      constrain(p);
      delta = Math.max(delta, Math.abs(last - p.y));
      peak = Math.max(peak, p.y);
      last = p.y;
    }
    expect(peak).toBeGreaterThan(SEA_LEVEL + 28);
    expect(delta).toBeLessThan(0.054);
    expect(last).toBeCloseTo(SEA_LEVEL + 10);
    constrain(p.set(-200, 120, 400));
    expect(p.y).toBeCloseTo(SEA_LEVEL + 84);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(116);
    for (const mesh of [roof, mast]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });

  it('holds altitude in a dive, blends in lift and drops all input on blur', () => {
    const camera = new PerspectiveCamera(),
      focus = new Vector2();
    const fly = flyCamera(camera, new Group());
    camera.position.set(0, 10, 45);
    fly.start();
    const step = () => {
      for (let i = 0; i < 60; i++) fly.move(1 / 60, focus, false);
    };
    fly.look(0, 2);
    fly.keyDown('KeyW');
    step();
    expect(camera.position.y).toBe(10);
    expect(camera.position.z).toBeLessThan(38);
    fly.keyDown('KeyE');
    fly.keyDown('ShiftLeft');
    step();
    expect(camera.position.y).toBeGreaterThan(19);
    fly.release();
    const point = camera.position.clone();
    fly.elevate(-7);
    fly.steer(65, 0);
    step();
    expect(camera.position.y).toBeCloseTo(point.y - 7);
    expect(camera.position.x).toBeGreaterThan(7);
    fly.release();
    point.copy(camera.position);
    step();
    expect(camera.position.distanceTo(point)).toBeLessThan(1e-6);
    fly.stop();
    expect(fly.active()).toBe(false);
  });
});
