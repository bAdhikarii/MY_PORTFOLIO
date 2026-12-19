import {
  MathUtils,
  Mesh,
  Vector3,
  type Object3D,
  type PerspectiveCamera,
  type Vector2,
} from 'three/webgpu';
import { SEA_LEVEL } from './config/constants';

const { clamp, damp } = MathUtils;
const RADIUS = 116;
const LIMIT = 128;
const SIZE = 2 * LIMIT + 1;
const MAX_HEIGHT = SEA_LEVEL + 84;
const MIN_HEIGHT = SEA_LEVEL + 10;

// Navigation uses the decoded rock meshes. The smaller wave grid truncates
// cliffs at +20 m and cannot safely represent the roof or lightning rod.
export function flightEnvelope(reefs: Object3D) {
  const terrain = new Float32Array(SIZE * SIZE).fill(MIN_HEIGHT);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  reefs.updateWorldMatrix(true, true);
  reefs.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const g = mesh.geometry;
    const index = g.getIndex(),
      position = g.getAttribute('position');
    const read = (p: Vector3, i: number) =>
      p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
    const count = index?.count ?? position.count;
    for (let i = 0; i < count; i += 3) {
      read(a, i);
      read(b, i + 1);
      read(c, i + 2);
      const y = Math.max(a.y, b.y, c.y) + 3.2;
      if (y <= MIN_HEIGHT) continue;
      const loX = Math.max(-LIMIT, Math.floor(Math.min(a.x, b.x, c.x)));
      const hiX = Math.min(LIMIT, Math.ceil(Math.max(a.x, b.x, c.x)));
      const loZ = Math.max(-LIMIT, Math.floor(Math.min(a.z, b.z, c.z)));
      const hiZ = Math.min(LIMIT, Math.ceil(Math.max(a.z, b.z, c.z)));
      for (let z = loZ; z <= hiZ; z++) {
        for (let x = loX; x <= hiX; x++) {
          const k = (z + LIMIT) * SIZE + x + LIMIT;
          terrain[k] = Math.max(terrain[k]!, y);
        }
      }
    }
  });
  // Spread clearance ahead of the drone. A steep rock face becomes a
  // continuous climb and does not push the camera up in a single step.
  for (const step of [1, -1]) {
    for (let j = 0; j < SIZE; j++) {
      const z = step > 0 ? j : SIZE - 1 - j;
      for (let i = 0; i < SIZE; i++) {
        const x = step > 0 ? i : SIZE - 1 - i;
        const k = z * SIZE + x;
        let h = terrain[k]!;
        if (i > 0) h = Math.max(h, terrain[k - step]! - 0.53);
        if (j > 0) h = Math.max(h, terrain[k - step * SIZE]! - 0.53);
        terrain[k] = h;
      }
    }
  }
  return (eye: Vector3) => {
    const distance = Math.hypot(eye.x, eye.z);
    if (distance > RADIUS) {
      eye.x *= RADIUS / distance;
      eye.z *= RADIUS / distance;
    }
    const x = Math.floor(eye.x),
      z = Math.floor(eye.z);
    const k = (z + LIMIT) * SIZE + x + LIMIT;
    const front = MathUtils.lerp(terrain[k]!, terrain[k + 1]!, eye.x - x);
    const back = MathUtils.lerp(terrain[k + SIZE]!, terrain[k + SIZE + 1]!, eye.x - x);
    const floor = MathUtils.lerp(front, back, eye.z - z);
    eye.y = clamp(eye.y, floor, MAX_HEIGHT);
    return floor;
  };
}

export function flyCamera(camera: PerspectiveCamera, reefs: Object3D) {
  const constrain = flightEnvelope(reefs);
  const held = new Set<string>();
  const velocity = new Vector3();
  const axis = new Vector3(0, 1, 0);
  const view = new Vector3();
  const stick = new Vector3();
  let yaw = 0,
    pitch = 0,
    lift = 0,
    flying = false;
  const input = (a: string, b: string) => Number(held.has(a)) - Number(held.has(b));
  function release() {
    held.clear();
    velocity.set(0, 0, 0);
    stick.set(0, 0, 0);
    lift = 0;
  }
  function look(dx: number, dy: number) {
    yaw += dx;
    pitch = clamp(pitch - dy, -Math.PI / 2 + 0.002, 1.27);
  }
  return {
    active: () => flying,
    start() {
      release();
      flying = true;
      camera.getWorldDirection(view);
      yaw = Math.atan2(view.x, -view.z);
      pitch = Math.asin(clamp(view.y, -1, 1));
      constrain(camera.position);
    },
    stop() {
      flying = false;
      release();
    },
    release,
    keyDown(code: string) {
      held.add(code);
    },
    keyUp(code: string) {
      held.delete(code);
    },
    look,
    steer(x: number, y: number) {
      const r = Math.hypot(x, y);
      const k = clamp((r - 5) / 53, 0, 1) / Math.max(1, r);
      stick.set(x * k, 0, -y * k);
    },
    elevate(metres: number) {
      lift = clamp(lift + metres, -55, 55);
    },
    move(dt: number, focus: Vector2, orbit: boolean) {
      const p = camera.position;
      const turn = orbit ? dt * 0.048 : 0;
      if (turn) {
        p.applyAxisAngle(axis, turn);
        yaw -= turn;
      }
      look(input('ArrowRight', 'ArrowLeft') * dt * 0.76, input('ArrowDown', 'ArrowUp') * dt * 0.65);
      const f = input('KeyW', 'KeyS') + stick.z;
      const r = input('KeyD', 'KeyA') + stick.x;
      const fast = held.has('ShiftLeft') || held.has('ShiftRight');
      const speed = (fast ? 21 : 8.8) / Math.max(1, Math.hypot(f, r));
      const s = Math.sin(yaw),
        c = Math.cos(yaw);
      velocity.x = damp(velocity.x, (f * s + r * c) * speed, 5.4, dt);
      velocity.z = damp(velocity.z, (r * s - f * c) * speed, 5.4, dt);
      velocity.y = damp(velocity.y, input('KeyE', 'KeyQ') * (fast ? 12 : 5.8), 6.2, dt);
      const change = damp(lift, 0, 9, dt);
      p.addScaledVector(velocity, dt);
      p.y += lift - change;
      lift = change;
      const floor = constrain(p);
      if ((p.y === floor && velocity.y < 0) || (p.y === MAX_HEIGHT && velocity.y > 0))
        velocity.y = 0;
      camera.rotation.set(pitch, -yaw, 0, 'YXZ');
      focus.set(clamp((p.y - SEA_LEVEL) / Math.max(0.05, -Math.sin(pitch)), 12, 125), 1.25);
    },
  };
}
