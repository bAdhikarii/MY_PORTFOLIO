import * as THREE from 'three/webgpu';

export interface PandaDisposableBag {
  track: <T extends { dispose: () => void }>(item: T) => T;
}

/**
 * Watertight organic surface lofted along vertical elliptical cross-sections
 * with verified outward winding.
 */
export function createOrganicLoft(
  rings: readonly {
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    rz: number;
    bellyBulge?: number;
  }[],
  radialSegs = 40,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const nRings = rings.length;

  for (let i = 0; i < nRings; i++) {
    const r = rings[i];
    if (!r) continue;
    const v = i / (nRings - 1);
    const bulge = r.bellyBulge ?? 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      const frontBoost = c > 0 ? c * bulge : 0;
      const px = r.cx + c * (r.rx + frontBoost);
      const py = r.cy;
      const pz = r.cz + s * r.rz;

      positions.push(px, py, pz);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  // At theta=0 -> (+rx, y, 0), theta+d -> (+rx, y, +dz): (b-a) x (d-a) = (+Y) x (+Z) = +X (outward).
  for (let i = 0; i < nRings - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const d = i * stride + (j + 1);
      const e = (i + 1) * stride + (j + 1);
      indices.push(a, b, d, d, b, e);
    }
  }

  const first = rings[0];
  const last = rings[nRings - 1];
  if (first && last) {
    const botIdx = positions.length / 3;
    positions.push(first.cx, first.cy - 0.006, first.cz);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(botIdx, j, j + 1);
    }

    const topIdx = positions.length / 3;
    positions.push(last.cx, last.cy + 0.005, last.cz);
    uvs.push(0.5, 1);
    const topStart = (nRings - 1) * stride;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(topIdx, topStart + j + 1, topStart + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Watertight curved furry limb with smooth variable radius and rounded end caps. */
export function createFurryLimbGeometry(
  pts: readonly THREE.Vector3[],
  radii: readonly number[],
  segs = 22,
  radSegs = 20,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...pts]);
  const frames = curve.computeFrenetFrames(segs, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pt = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, pt);
    const N = frames.normals[i] ?? new THREE.Vector3(0, 1, 0);
    const B = frames.binormals[i] ?? new THREE.Vector3(0, 0, 1);

    const fIdx = t * (radii.length - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(radii.length - 1, i0 + 1);
    const r0 = radii[i0] ?? 0.04;
    const r1 = radii[i1] ?? r0;
    const rad = r0 + (r1 - r0) * (fIdx - i0);

    for (let j = 0; j <= radSegs; j++) {
      const u = j / radSegs;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const fluff = 1.0 + Math.sin(theta * 3 + t * 5.0) * 0.025;
      const rr = rad * fluff;
      positions.push(
        pt.x + (N.x * c + B.x * s) * rr,
        pt.y + (N.y * c + B.y * s) * rr,
        pt.z + (N.z * c + B.z * s) * rr,
      );
      uvs.push(u, t);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const d = i * stride + (j + 1);
      const e = (i + 1) * stride + (j + 1);
      indices.push(a, d, b, b, d, e);
    }
  }

  const startPt = curve.getPointAt(0);
  const startTan = curve.getTangentAt(0);
  const startCenter = positions.length / 3;
  positions.push(
    startPt.x - startTan.x * (radii[0] ?? 0.03) * 0.4,
    startPt.y - startTan.y * (radii[0] ?? 0.03) * 0.4,
    startPt.z - startTan.z * (radii[0] ?? 0.03) * 0.4,
  );
  uvs.push(0.5, 0);
  for (let j = 0; j < radSegs; j++) {
    indices.push(startCenter, j, j + 1);
  }

  const endPt = curve.getPointAt(1);
  const endTan = curve.getTangentAt(1);
  const endR = radii[radii.length - 1] ?? 0.03;
  const endCenter = positions.length / 3;
  positions.push(
    endPt.x + endTan.x * endR * 0.45,
    endPt.y + endTan.y * endR * 0.45,
    endPt.z + endTan.z * endR * 0.45,
  );
  uvs.push(0.5, 1);
  const endStart = segs * stride;
  for (let j = 0; j < radSegs; j++) {
    indices.push(endCenter, endStart + j + 1, endStart + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Open-front shingled straw rain cloak tier leaving the panda's chest and paws visible. */
export function createOpenFrontStrawCapeTier(
  topR: number,
  botR: number,
  height: number,
  seed: number,
  openFrontHalfAngle = 0.72,
): THREE.BufferGeometry {
  // CylinderGeometry theta = 0 is +Z; +X (panda front) is theta = +PI/2.
  const thetaStart = Math.PI * 0.5 + openFrontHalfAngle;
  const thetaLength = Math.PI * 2 - openFrontHalfAngle * 2;
  const geom = new THREE.CylinderGeometry(
    topR,
    botR,
    height,
    56,
    14,
    true,
    thetaStart,
    thetaLength,
  );
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const downT = 0.5 - y / height;
    const fringe = Math.sin(angle * 23 + seed) * 0.013 + Math.cos(angle * 37 - seed) * 0.008;
    const flare = 1.0 + downT * 0.14 + fringe * downT * 2.8;
    pos.setXYZ(i, x * flare, y - (downT > 0.82 ? Math.abs(fringe) * 1.25 : 0), z * flare);
  }
  geom.computeVertexNormals();
  return geom;
}

export function createSculptedPandaHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.088, 48, 36);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / 0.088;
    const ny = y / 0.088;
    const nz = z / 0.088;

    const cheekMask = Math.exp(-(((ny + 0.22) / 0.52) ** 2)) * Math.abs(nz);
    z *= 1.08 + cheekMask * 0.14;

    y *= 0.96;
    if (ny > 0.25) {
      z *= 1.0 - (ny - 0.25) * 0.12;
      x *= 1.0 - (ny - 0.25) * 0.08;
    }

    if (nx > 0.3) {
      const muzzleBell = Math.exp(-(((ny + 0.2) / 0.36) ** 2)) * Math.exp(-((nz / 0.44) ** 2));
      x += muzzleBell * 0.022;
      y -= muzzleBell * 0.004;
    }

    if (nx > 0.45 && ny > 0.12 && ny < 0.55) {
      x += Math.exp(-(((ny - 0.3) / 0.2) ** 2)) * 0.005;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
