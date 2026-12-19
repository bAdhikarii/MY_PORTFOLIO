import * as THREE from 'three/webgpu';

export function createSpruceBoughEvergreenGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sprigs: {
    z0: number;
    yaw: number;
    roll: number;
    len: number;
    width: number;
    droop: number;
    yOff: number;
    tuftFreq: number;
  }[] = [
    {
      z0: 0.04,
      yaw: -0.92,
      roll: -0.22,
      len: 0.36,
      width: 0.135,
      droop: 0.12,
      yOff: -0.015,
      tuftFreq: 5,
    },
    {
      z0: 0.04,
      yaw: 0.92,
      roll: 0.22,
      len: 0.36,
      width: 0.135,
      droop: 0.12,
      yOff: -0.015,
      tuftFreq: 5,
    },
    {
      z0: 0.14,
      yaw: -0.72,
      roll: -0.18,
      len: 0.48,
      width: 0.155,
      droop: 0.16,
      yOff: -0.025,
      tuftFreq: 6,
    },
    {
      z0: 0.14,
      yaw: 0.72,
      roll: 0.18,
      len: 0.48,
      width: 0.155,
      droop: 0.16,
      yOff: -0.025,
      tuftFreq: 6,
    },
    {
      z0: 0.28,
      yaw: -0.58,
      roll: -0.14,
      len: 0.52,
      width: 0.16,
      droop: 0.21,
      yOff: -0.04,
      tuftFreq: 7,
    },
    {
      z0: 0.28,
      yaw: 0.58,
      roll: 0.14,
      len: 0.52,
      width: 0.16,
      droop: 0.21,
      yOff: -0.04,
      tuftFreq: 7,
    },
    {
      z0: 0.36,
      yaw: -0.44,
      roll: 0.08,
      len: 0.46,
      width: 0.145,
      droop: 0.23,
      yOff: -0.08,
      tuftFreq: 6,
    },
    {
      z0: 0.36,
      yaw: 0.44,
      roll: -0.08,
      len: 0.46,
      width: 0.145,
      droop: 0.23,
      yOff: -0.08,
      tuftFreq: 6,
    },
    {
      z0: 0.52,
      yaw: -0.42,
      roll: -0.12,
      len: 0.44,
      width: 0.135,
      droop: 0.24,
      yOff: -0.1,
      tuftFreq: 6,
    },
    {
      z0: 0.52,
      yaw: 0.42,
      roll: 0.12,
      len: 0.44,
      width: 0.135,
      droop: 0.24,
      yOff: -0.1,
      tuftFreq: 6,
    },
    {
      z0: 0.68,
      yaw: -0.32,
      roll: -0.08,
      len: 0.34,
      width: 0.11,
      droop: 0.2,
      yOff: -0.16,
      tuftFreq: 5,
    },
    {
      z0: 0.68,
      yaw: 0.32,
      roll: 0.08,
      len: 0.34,
      width: 0.11,
      droop: 0.2,
      yOff: -0.16,
      tuftFreq: 5,
    },
    {
      z0: 0.22,
      yaw: -0.24,
      roll: -0.16,
      len: 0.54,
      width: 0.15,
      droop: 0.32,
      yOff: -0.075,
      tuftFreq: 6,
    },
    {
      z0: 0.22,
      yaw: 0.24,
      roll: 0.16,
      len: 0.54,
      width: 0.15,
      droop: 0.32,
      yOff: -0.075,
      tuftFreq: 6,
    },
    { z0: 0.0, yaw: 0.0, roll: 0.0, len: 1.06, width: 0.22, droop: 0.31, yOff: 0.0, tuftFreq: 9 },
  ];

  const lenSegs = 8;
  const crossPts = 5;

  for (const sp of sprigs) {
    const cosY = Math.cos(sp.yaw);
    const sinY = Math.sin(sp.yaw);
    const dirX = sinY;
    const dirZ = cosY;
    const sideX = cosY;
    const sideZ = -sinY;

    const baseIdx = positions.length / 3;
    for (let s = 0; s <= lenSegs; s++) {
      const t = s / lenSegs;
      const dist = t * sp.len;
      const cx = dirX * dist;
      const cz = sp.z0 + dirZ * dist;
      const cy =
        sp.yOff -
        sp.droop * (t * t * (1.08 - 0.14 * t)) +
        Math.sin(t * Math.PI) * 0.032 +
        Math.max(0, t - 0.72) * 0.065;
      const needleNotch = 1.0 + Math.sin(t * Math.PI * sp.tuftFreq) * 0.16 * (1 - t * 0.4);
      const w = sp.width * Math.sin(t * Math.PI * 0.9 + 0.12) * (1 - t * 0.52) * needleNotch;
      const crownLift = 0.048 * (1 - t * 0.62);

      for (let c = 0; c < crossPts; c++) {
        const u = c / (crossPts - 1);
        const f = u * 2 - 1;
        const archY = (1 - f * f) * crownLift - Math.abs(f) * 0.044;
        const rollY = f * sp.roll * w * 0.45;
        const sweepBack = -Math.abs(f) * w * 0.48;
        const px = cx + sideX * f * w + dirX * sweepBack;
        const py = cy + archY + rollY;
        const pz = cz + sideZ * f * w + dirZ * sweepBack;
        positions.push(px, py, pz);
        uvs.push(u, t);
      }
    }

    for (let s = 0; s < lenSegs; s++) {
      const r0 = baseIdx + s * crossPts;
      const r1 = r0 + crossPts;
      for (let c = 0; c < crossPts - 1; c++) {
        const a = r0 + c;
        const b = r1 + c;
        const d = r0 + c + 1;
        const e = r1 + c + 1;
        indices.push(a, b, d, d, b, e);
      }
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function createSpruceBoughSnowCapGeometry(): THREE.BufferGeometry {
  const lenSegs = 14;
  const ringSegs = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let il = 0; il <= lenSegs; il++) {
    const t = il / lenSegs;
    const z = 0.03 + t * 0.94;
    const spineY =
      0.022 -
      0.295 * (t * t * (1.06 - 0.12 * t)) +
      Math.sin(t * Math.PI) * 0.034 +
      Math.max(0, t - 0.74) * 0.052;
    const lobe =
      1.0 + Math.sin(t * Math.PI * 3.0) * 0.14 + Math.sin(t * Math.PI * 6.0 + 0.8) * 0.05;
    const endTaper = Math.sin(t * Math.PI) ** 0.58;
    const halfW = 0.275 * endTaper * (1 - t * 0.26) * lobe;
    const domeH = 0.108 * endTaper * (1 - t * 0.24) * (0.92 + 0.12 * Math.cos(t * Math.PI * 4.0));
    const underDrop = 0.026 * endTaper;

    for (let ir = 0; ir <= ringSegs; ir++) {
      const u = ir / ringSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const x = cosT * halfW;
      const puff =
        sinT > 0
          ? (Math.sin(t * 14.0 + cosT * 2.8) * 0.011 + Math.cos(t * 21.0 - cosT * 4.2) * 0.005) *
            sinT *
            endTaper
          : 0;
      const yOff = sinT >= 0 ? sinT ** 0.78 * domeH + puff : sinT * underDrop;
      const zOff = -Math.abs(cosT) * halfW * 0.22;

      positions.push(x, spineY + yOff, z + zOff);
      uvs.push(u, t);
    }
  }

  const stride = ringSegs + 1;
  for (let il = 0; il < lenSegs; il++) {
    for (let ir = 0; ir < ringSegs; ir++) {
      const a = il * stride + ir;
      const b = (il + 1) * stride + ir;
      const c = (il + 1) * stride + (ir + 1);
      const d = il * stride + (ir + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}
