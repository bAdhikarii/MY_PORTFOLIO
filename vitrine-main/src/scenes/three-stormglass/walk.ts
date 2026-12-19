import {
  CatmullRomCurve3,
  MathUtils,
  Vector3,
  type Vector2,
  type PerspectiveCamera,
} from 'three/webgpu';
import { EYE_LEVEL, GALLERY_LEVEL } from './config/constants';

const { clamp, damp } = MathUtils;
const clearance = 0.212;
const stations = [
  [2.37, 1.165, 0.692, 0.345, -0.42],
  [-2.165, 1.152, 0.62, 0.561, 0.58],
  [-2.602, -1.75, 0.368, 0.232, 0.78],
  [-2.763, 1.975, 0.251, 0.136, -0.95],
].map(([x, z, w, d, angle]) => ({
  x: x!,
  z: z!,
  w: w!,
  d: d!,
  cos: Math.cos(angle!),
  sin: Math.sin(angle!),
}));
const housings = [
  { x: 0, z: 0, r: 1.044 },
  { x: 2.367, z: 1.868, r: 0.209 },
  // The stool almost touches the skirting. Its back edge leaves no through passage.
  { x: 2.76, z: 2.316, r: 0.21 },
  ...[-11, -5, 3, 13].map((k) => ({
    x: 3.54 * Math.sin((k * Math.PI) / 14),
    z: 3.54 * Math.cos((k * Math.PI) / 14),
    r: 0.134,
  })),
];

// Use round corners in local coordinates so an oblique approach slides
// naturally past a desk leg. The vertical player capsule never pitches.
export function keepClear(eye: Vector3) {
  for (let i = 0; i < 5; i++) {
    for (const box of stations) {
      const { sin, cos, w, d } = box;
      const x = cos * (eye.x - box.x) - sin * (eye.z - box.z);
      const z = sin * (eye.x - box.x) + cos * (eye.z - box.z);
      const u = x - clamp(x, -w, w),
        v = z - clamp(z, -d, d);
      const r = Math.sqrt(u * u + v * v);
      if (r >= clearance) continue;
      let dx = 0,
        dz = 0;
      if (r > 1e-7) {
        const factor = clearance / r - 1;
        dx = u * factor;
        dz = v * factor;
      } else if (w - Math.abs(x) < d - Math.abs(z)) dx = (x < 0 ? -1 : 1) * (w + clearance) - x;
      else dz = (z < 0 ? -1 : 1) * (d + clearance) - z;
      eye.x += dx * cos + dz * sin;
      eye.z += dz * cos - dx * sin;
    }
    for (const body of housings) {
      const dx = eye.x - body.x,
        dz = eye.z - body.z;
      const r = Math.sqrt(dx * dx + dz * dz);
      if (r > body.r + clearance) continue;
      const k = (body.r + clearance) / (r || 1);
      eye.x = body.x + dx * k;
      eye.z = body.z + (r ? dz : 1) * k;
    }
    const scale = Math.min(1, 3.441 / Math.hypot(eye.x, eye.z));
    eye.x *= scale;
    eye.z *= scale;
  }
}

// Angle and radius of a closed walk between the drive, desk and stair rail.
// Arc-length sampling keeps the pace steady as the aisle narrows.
const course = new CatmullRomCurve3(
  (
    [
      [-180, 3.28],
      [-160, 3.08],
      [-141, 2.78],
      [-122, 2.43],
      [-105, 2.34],
      [-91, 1.84],
      [-78, 1.57],
      [-59, 1.485],
      [-44, 1.507],
      [-33, 1.893],
      [-25, 2.68],
      [-16, 3.23],
      [-6.644, 3.406],
      [10, 3.34],
      [26, 2.78],
      [37, 2.031],
      [47, 1.658],
      [63, 1.599],
      [77, 1.62],
      [87, 2.062],
      [100, 2.87],
      [119, 3.336],
      [146, 3.36],
      [164, 3.152],
    ] as const
  ).map(([angle, r]) => {
    const a = MathUtils.degToRad(angle);
    return new Vector3(r * Math.sin(a), 0, r * Math.cos(a));
  }),
  true,
);
const pace = 0.22 / course.getLength();
const stops = course.getSpacedPoints(240);

function nearestAisle(eye: Vector3) {
  const point = new Vector3(),
    sample = new Vector3();
  let best = Infinity,
    at = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const goal = stops[i]!;
    const distance = Math.hypot(goal.x - eye.x, goal.z - eye.z);
    if (distance >= best) continue;
    // Rejoin from the accessible side of a desk, including after a manual detour.
    let clear = true;
    for (let d = 0.08; d < distance; d += 0.08) {
      point.lerpVectors(eye, goal, d / distance);
      keepClear(sample.copy(point));
      if (point.distanceToSquared(sample) > 1e-8) {
        clear = false;
        break;
      }
    }
    if (clear) {
      best = distance;
      at = i;
    }
  }
  return at / (stops.length - 1);
}

export function walkCamera(camera: PerspectiveCamera) {
  const held = new Set<string>();
  let stride = 0,
    strafe = 0;
  const view = new Vector3(),
    velocity = new Vector3();
  const feet = new Vector3();
  const correction = new Vector3();
  const vertical = new Vector3(0, 1, 0);
  const destination = new Vector3();
  let phase: number | undefined;
  let settling = 0;
  let riseFrom = 0,
    eyeTarget = 0,
    riseTime = 0;
  let yaw = 0,
    pitch = 0;
  let active = false;
  let gallery = false;
  const constrain = () => {
    if (!gallery) return keepClear(feet);
    const r = Math.hypot(feet.x, feet.z);
    const scale = clamp(r, 4.23, 4.46) / Math.max(0.001, r);
    feet.x *= scale;
    feet.z *= scale;
  };
  const release = () => {
    phase = undefined;
    held.clear();
    stride = strafe = 0;
    velocity.set(0, 0, 0);
  };
  const start = (outside = false) => {
    if (active) return;
    gallery = outside;
    camera.getWorldDirection(view);
    yaw = Math.atan2(view.x, -view.z);
    pitch = Math.asin(clamp(view.y, -1, 1));
    feet.copy(camera.position);
    eyeTarget = riseFrom = feet.y;
    riseTime = 0;
    constrain();
    correction.subVectors(camera.position, feet);
    settling = 1;
    active = true;
  };
  const axis = (a: string, b: string) => Number(held.has(a)) - Number(held.has(b));
  return {
    start,
    release,
    active: () => active,
    stop() {
      active = false;
      release();
    },
    keyDown(code: string) {
      // Shift also fine-tunes inspector sliders. Only movement can enter the aisle.
      if (/^Key[WASD]$/.test(code)) start();
      held.add(code);
    },
    keyUp(code: string) {
      held.delete(code);
    },
    steer(dx: number, dy: number) {
      const radius = Math.hypot(dx, dy);
      const gain = clamp((radius - 6) / 52, 0, 1) / Math.max(1, radius);
      stride = -dy * gain;
      strafe = dx * gain;
    },
    look(dx: number, dy: number) {
      yaw += dx;
      pitch = clamp(pitch - dy, -1.43, 1.43);
    },
    move(dt: number, focus: Vector2, orbit = false) {
      if (!orbit) phase = undefined;
      else if (gallery) {
        const turn = 0.072 * dt;
        feet.applyAxisAngle(vertical, turn);
        yaw -= turn;
      } else {
        phase ??= nearestAisle(feet);
        const angle = Math.atan2(feet.x, feet.z);
        course.getPointAt(phase, destination).setY(feet.y);
        const d = feet.distanceTo(destination);
        if (d < 0.14) phase = (phase + dt * pace) % 1;
        feet.lerp(destination, Math.min(1 - Math.exp(-4 * dt), (dt * 0.72) / Math.max(0.001, d)));
        constrain();
        yaw +=
          MathUtils.euclideanModulo(angle - Math.atan2(feet.x, feet.z) + Math.PI, 2 * Math.PI) -
          Math.PI;
      }
      const f = axis('KeyW', 'KeyS') + stride,
        r = axis('KeyD', 'KeyA') + strafe;
      const low = held.has('ShiftLeft') || held.has('ShiftRight');
      const speed = (low ? 0.85 : 1.55) / Math.max(1, Math.hypot(f, r));
      const s = Math.sin(yaw),
        c = Math.cos(yaw);
      velocity.x = damp(velocity.x, (s * f + c * r) * speed, 14, dt);
      velocity.z = damp(velocity.z, (s * r - c * f) * speed, 14, dt);
      feet.addScaledVector(velocity, dt);
      const targetHeight = (gallery ? GALLERY_LEVEL : 0) + (low ? 0.924 : EYE_LEVEL);
      if (targetHeight !== eyeTarget) {
        riseFrom = feet.y;
        eyeTarget = targetHeight;
        riseTime = 0;
      }
      // A move from a low inspection shot starts with zero vertical velocity.
      if (riseFrom !== eyeTarget) {
        riseTime += dt;
        const duration = clamp(Math.abs(eyeTarget - riseFrom) * 0.73, 0.32, 1);
        feet.y = MathUtils.lerp(riseFrom, eyeTarget, MathUtils.smootherstep(riseTime, 0, duration));
        if (riseTime >= duration) riseFrom = eyeTarget;
      }
      if (dt > 0) constrain();
      // A close-up can start inside the walker's clearance zone. Ease the
      // correction without changing its bearing on the first frame.
      settling = Math.max(0, settling - dt / 0.38);
      camera.position
        .copy(feet)
        .addScaledVector(correction, MathUtils.smootherstep(settling, 0, 1));
      camera.rotation.set(pitch, -yaw, 0, 'YXZ');
      if (gallery) {
        const seaward = feet.z * c - feet.x * s < 0;
        focus.set(damp(focus.x, seaward ? 73 : 3.5, 6, dt), 1.42);
        return;
      }
      // Focus on the near face of the optic when crossing its axis.
      const along = feet.z * c - feet.x * s;
      const miss = feet.x * c + feet.z * s;
      const hit = along - Math.sqrt(Math.max(0, 0.884 - miss * miss));
      const dist = hit / Math.max(0.1, Math.cos(pitch));
      const y = feet.y + dist * Math.sin(pitch);
      const lit = hit > 0 && Math.abs(miss) < 0.94 && y > 0.21 && y < 3.36;
      focus.set(damp(focus.x, lit ? dist : 2.7, 9, dt), damp(focus.y, 2.35, 8, dt));
    },
  };
}
