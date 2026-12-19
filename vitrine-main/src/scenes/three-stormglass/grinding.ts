import * as THREE from 'three/webgpu';
import { FOCUS } from './config/constants';

const RADIUS = 0.886;
const APERTURE = 0.443;
const HALF_HEIGHT = 0.498;
const IOR = 1.521;
const RINGS = [
  0, 0.098, 0.158, 0.208, 0.252, 0.291, 0.327, 0.36, 0.391, 0.42, 0.448, 0.475, 0.501, 0.526, 0.55,
  0.574, 0.597, 0.619, 0.641, 0.663, 0.686,
];

// Profile samples carry the position across a cut, thickness and polish of its edge.
class Grinder {
  private p: number[] = [];
  private n: number[] = [];
  private cut: number[] = [];
  private panel: number[] = [];
  private corner: number[] = [];
  private tipR = 0;
  private tipY = 0;
  private rake = 0;
  private triangles: number[] = [];
  private axisX = 0;
  private axisZ = 1;
  private band = 0;
  private vertex(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    u: number,
    depth: number,
    edge: number,
  ) {
    const i = this.p.length / 3;
    const { axisX: x, axisZ: z } = this;
    this.p.push(z * pos.x + x * pos.z, pos.y + FOCUS, z * pos.z - x * pos.x);
    this.n.push(z * normal.x + x * normal.z, normal.y, z * normal.z - x * normal.x);
    this.cut.push(u, depth, edge);
    this.panel.push(x, z, this.band);
    this.corner.push(this.tipR, this.tipY, this.rake);
    return i;
  }
  private distinct(a: number, b: number) {
    const x = this.p[3 * a]! - this.p[3 * b]!;
    const y = this.p[3 * a + 1]! - this.p[3 * b + 1]!;
    const z = this.p[3 * a + 2]! - this.p[3 * b + 2]!;
    return x * x + y * y + z * z > 1e-13;
  }
  private quad(a: number, b: number, c: number, d: number) {
    // Where a circular cut meets the sash one edge collapses to a point.
    if (this.distinct(a, b)) this.triangles.push(a, b, c);
    if (this.distinct(c, d)) this.triangles.push(a, c, d);
  }
  private face(a: number, inner: number, outer: number, u: number, lip: number, edge: number) {
    const x = Math.cos(a),
      y = Math.sin(a);
    const limit = Math.min(APERTURE / Math.abs(x), HALF_HEIGHT / Math.abs(y));
    const radius = inner + Math.max(0, Math.min(limit, outer) - inner) * u;
    const tangent = new THREE.Vector3(x, y, 0);
    const back = new THREE.Vector3(
      radius * x,
      radius * y,
      Math.sqrt(RADIUS ** 2 - (radius * x) ** 2),
    );
    const backNormal = new THREE.Vector3(back.x, 0, back.z).normalize();
    // Snell at the cylindrical rear surface, then solve for the face normal
    // that sends a ray from the focus down the panel axis.
    const incoming = back.clone().normalize();
    const cosI = incoming.dot(backNormal);
    const internal = incoming
      .clone()
      .addScaledVector(backNormal, Math.sqrt(IOR ** 2 - 1 + cosI * cosI) - cosI);
    const normal = internal.clone();
    normal.z -= 1;
    normal.normalize();
    const slope = Math.max(0, normal.dot(tangent) / normal.z - (radius * x * x) / back.z);
    const mean = (inner + outer) * 0.5;
    const remaining = Math.min(outer - inner, outer - radius);
    const thick =
      0.014 +
      remaining *
        (inner === 0
          ? (outer + radius) * 0.569
          : Math.min(1.88, (slope * mean) / Math.max(inner, radius)));
    const pos = back.clone();
    pos.z += thick - lip;
    normal.lerp(tangent, edge).normalize();
    return this.vertex(pos, normal, u, thick, edge);
  }
  bullseye(panel: number, polished: boolean) {
    this.band = 0;
    this.axisX = Math.sin(panel);
    this.axisZ = Math.cos(panel);
    const n = polished ? 128 : 36;
    const polar = Array.from({ length: n }, (_, i) => (i * Math.PI * 2) / n);
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const angle = Math.atan2(y * HALF_HEIGHT, x * APERTURE);
        polar.push(angle < 0 ? angle + Math.PI * 2 : angle);
      }

    for (let k = 1; k < RINGS.length; k++) {
      const inner = RINGS[k - 1]!;
      const outer = RINGS[k]!;
      const width = outer - inner;
      const bevel = Math.min(0.045, 0.00085 / width);
      const samples: [number, number, number][] = polished
        ? [
            [0, k === 1 ? 0 : 0.0012, k === 1 ? 0 : -0.57],
            [bevel, 0, 0],
            ...(k <= 2
              ? ([
                  [0.24, 0, 0],
                  [0.49, 0, 0],
                  [0.74, 0, 0],
                ] as [number, number, number][])
              : [[0.52, 0, 0] as [number, number, number]]),
            [1 - bevel, 0, 0],
            [1, 0.0009, 0.53],
            [1, 0.014, 0.999],
          ]
        : [
            [0, 0, 0],
            [0.5, 0, 0],
            [1, 0, 0.13],
          ];
      const angles = polar.slice();
      // Cut the outer rings exactly where they leave the rectangular frame.
      for (const radius of [inner, outer]) {
        for (const a of [Math.acos(APERTURE / radius), Math.asin(HALF_HEIGHT / radius)]) {
          if (Number.isFinite(a)) angles.push(a, Math.PI - a, Math.PI + a, 2 * Math.PI - a);
        }
      }
      angles.sort((a, b) => a - b);
      const rows = angles.map((a) => {
        const limit = Math.min(
          APERTURE / Math.abs(Math.cos(a)),
          HALF_HEIGHT / Math.abs(Math.sin(a)),
        );
        if (limit < inner - 1e-7) return null;
        const row = this.p.length / 3;
        for (const [u, d, edge] of samples) this.face(a, inner, outer, u, d, edge);
        if (k > 1 && polished) this.vertexAt(row, inner, a);
        return row;
      });
      const size = samples.length;
      for (let j = 0; j < rows.length; j++) {
        const row = rows[j];
        const after = rows[(j + 1) % rows.length];
        if (row == null || after == null) continue;
        for (let s = 0; s < size - 1; s++) {
          if (k === 1 && s === 0) this.triangles.push(row, row + 1, after + 1);
          else this.quad(row + s, row + s + 1, after + s + 1, after + s);
        }
        if (k > 1 && polished) this.quad(row, after, after + size, row + size);
      }
    }
  }
  private vertexAt(index: number, r: number, a: number) {
    r = Math.min(r, APERTURE / Math.abs(Math.cos(a)), HALF_HEIGHT / Math.abs(Math.sin(a)));
    const x = Math.cos(a) * r;
    const v = new THREE.Vector3(x, r * Math.sin(a), Math.sqrt(RADIUS ** 2 - x ** 2) + 0.012);
    const normal = new THREE.Vector3(-Math.cos(a), -Math.sin(a), 0.04).normalize();
    this.vertex(v, normal, 0, this.cut[index * 3 + 1]!, -1);
  }
  crown(top: boolean, polished: boolean) {
    this.band = top ? 1 : -1;
    this.axisX = 0;
    this.axisZ = 1;
    const count = top ? 16 : 9;
    const start = top ? 0.51 : -0.51;
    const span = top ? 0.79 : -0.51;
    const r = (t: number) =>
      0.929 - (top ? 0.59 * t * (0.26 + 0.74 * t) : 0.238 * t * (0.46 + 0.54 * t));
    const facets = polished ? 168 : 36;
    for (let j = 0; j < count; j++) {
      const t0 = j / count,
        t1 = (j + 1) / count;
      const r0 = r(t0),
        r1 = r(t1);
      const h0 = start + t0 * span,
        h1 = start + t1 * span;
      const alpha = Math.atan2(r0 - r1, Math.abs(h1 - h0));
      this.rake = alpha;
      const entry = Math.atan2(Math.abs(h0 + h1), r0 + r1);
      // The return face bisects the two internal directions. Exit refraction
      // then brings the reflected meridional ray back to the horizon.
      const outgoing = alpha - Math.asin(Math.sin(alpha) / IOR);
      const mirror = 0.5 * (entry + outgoing);
      const gap = 0.00072;
      const side = Math.abs(h1 - h0) - 2 * gap;
      const outer = r0 - gap * Math.tan(alpha);
      const inner = r1 + gap * Math.tan(alpha);
      const width =
        (side + (outer - inner) * Math.tan(mirror)) /
        (Math.cos(entry) + Math.sin(entry) * Math.tan(mirror));
      const sy = Math.abs(h0) + gap;
      this.tipR = outer - width * Math.sin(entry);
      this.tipY = sy + width * Math.cos(entry);
      const a = (u: number, offset: number, angle: number, edge: number) => [
        outer + (inner - outer) * u - offset,
        (sy + side * u) * this.band,
        angle,
        u,
        edge,
      ];
      const profile = [
        [this.tipR, this.tipY * this.band, entry - Math.PI, 0, -1],
        a(0, 0.001, entry - Math.PI, -0.72),
        a(0.013, 0.00024, alpha - 0.51, -0.27),
        a(0.025, 0, alpha - 0.009, 0),
        a(0.5, -0.00016, alpha, 0),
        a(0.975, 0, alpha + 0.009, 0),
        a(0.99, 0.00028, alpha + 0.52, 0.37),
        a(1, 0.00084, mirror + Math.PI / 2, 0.76),
        [this.tipR, this.tipY * this.band, mirror + Math.PI / 2, 1, 1],
      ];
      if (!polished)
        profile.splice(
          0,
          profile.length,
          profile[0]!,
          a(0, 0, alpha, 0),
          a(1, 0, alpha, 0.07),
          profile[8]!,
        );
      const size = profile.length;
      const begin = this.p.length / 3;
      for (let i = 0; i < facets; i++) {
        const az = (i * Math.PI * 2) / facets;
        const radial = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
        for (const [radius, height, tilt, u, edge] of profile) {
          const p = radial.clone().multiplyScalar(radius!);
          p.y = height!;
          const normal = radial.clone().multiplyScalar(Math.cos(tilt!));
          normal.y = this.band * Math.sin(tilt!);
          const index = this.vertex(p, normal, u!, width, edge!);
          this.panel[index * 3] = entry;
          this.panel[index * 3 + 1] = mirror;
        }
      }
      for (let i = 0; i < facets; i++) {
        const row = begin + i * size;
        const next = begin + ((i + 1) % facets) * size;
        for (let k = 0; k < size - 1; k++) {
          if (top) this.quad(row + k, next + k, next + k + 1, row + k + 1);
          else this.quad(row + k, row + k + 1, next + k + 1, next + k);
        }
      }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, data] of Object.entries({
      position: this.p,
      normal: this.n,
      prism: this.cut,
      sector: this.panel,
    })) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
    }
    g.setAttribute('returnTip', new THREE.Float32BufferAttribute(this.corner, 3));
    g.setIndex(this.triangles);
    return g;
  }
}

export function grindGlass(polished = true) {
  const grinder = new Grinder();
  for (let i = 0; i < 6; i++) grinder.bullseye((i * Math.PI) / 3, polished);
  grinder.crown(true, polished);
  grinder.crown(false, polished);
  return grinder.geometry();
}
