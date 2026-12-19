import * as THREE from 'three/webgpu';

export function buildClinkerSkiffHullGeometry(): THREE.BufferGeometry {
  const lengthSegs = 52;
  const widthSegs = 28;
  const hullLen = 2.74;
  const maxHalfBeam = 0.47;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ix = 0; ix <= lengthSegs; ix++) {
    const u = ix / lengthSegs;
    const t = u * 2 - 1;
    const x = t * (hullLen * 0.5);
    const beamFactor = Math.max(0.22, Math.sin(u * Math.PI) ** 0.54);
    const halfBeam = maxHalfBeam * beamFactor;

    const sheerLift = 0.19 * t * t + (t > 0 ? 0.11 * t * t * t : 0.055 * t * t);
    const keelLift = 0.16 * t * t;

    for (let iz = 0; iz <= widthSegs; iz++) {
      const v = iz / widthSegs;
      const s = v * 2 - 1;
      const absS = Math.abs(s);

      const strakePhase = ((absS - 0.38) / 0.62) * 4.0;
      const strakeStep = absS > 0.38 ? (strakePhase - Math.floor(strakePhase)) * 0.018 : 0;

      const flare = absS < 0.38 ? absS * 0.72 : 0.2736 + (absS - 0.38) * 1.17;
      const z = Math.sign(s) * (flare * halfBeam + strakeStep);

      const sideY = absS < 0.38 ? 0 : ((absS - 0.38) / 0.62) ** 1.24 * 0.305;
      const y = -0.075 + keelLift * (1 - absS * 0.3) + sideY + sheerLift * (0.36 + 0.64 * absS);

      positions.push(x, y, z);
      uvs.push(u * 2.2, v);
    }
  }

  const stride = widthSegs + 1;
  for (let ix = 0; ix < lengthSegs; ix++) {
    for (let iz = 0; iz < widthSegs; iz++) {
      const a = ix * stride + iz;
      const b = (ix + 1) * stride + iz;
      const c = (ix + 1) * stride + (iz + 1);
      const d = ix * stride + (iz + 1);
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

export function buildDetailedAwningGeometry(): THREE.BufferGeometry {
  const lenSegs = 26;
  const archSegs = 34;
  const awningLen = 0.98;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ix = 0; ix <= lenSegs; ix++) {
    const u = ix / lenSegs;
    const x = -0.51 + u * awningLen;
    const crownSwell = Math.sin(u * Math.PI) * 0.018;
    for (let ia = 0; ia <= archSegs; ia++) {
      const v = ia / archSegs;
      const angle = (v - 0.5) * Math.PI * 1.07;
      const z = Math.sin(angle) * 0.43;
      const y = 0.225 + Math.cos(angle) * (0.46 + crownSwell);
      positions.push(x, y, z);
      uvs.push(u * 1.8, v * 2.0);
    }
  }

  const stride = archSegs + 1;
  for (let ix = 0; ix < lenSegs; ix++) {
    for (let ia = 0; ia < archSegs; ia++) {
      const a = ix * stride + ia;
      const b = (ix + 1) * stride + ia;
      const c = (ix + 1) * stride + (ia + 1);
      const d = ix * stride + (ia + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export function buildAwningSnowCapGeometry(): THREE.BufferGeometry {
  const lenSegs = 16;
  const archSegs = 12;
  const sPos: number[] = [];
  const sUvs: number[] = [];
  const sIdx: number[] = [];
  for (let ix = 0; ix <= lenSegs; ix++) {
    const u = ix / lenSegs;
    const x = -0.46 + u * 0.88;
    const edgeU = Math.sin(u * Math.PI);
    const crown = edgeU * 0.018;
    for (let ia = 0; ia <= archSegs; ia++) {
      const v = ia / archSegs;
      const archFrac = v * 2 - 1;
      const ang = archFrac * 0.62;
      const z = Math.sin(ang) * 0.44;
      const edgeV = Math.cos(archFrac * Math.PI * 0.5);
      const drift =
        (Math.sin(u * 9.5 + archFrac * 3.2) * 0.5 + 0.5) * 0.012 + Math.cos(u * 5.2 - 0.8) * 0.008;
      const thick = (0.018 + 0.032 * edgeU * edgeV + drift * edgeU) * Math.max(0.12, edgeV);
      const y = 0.225 + Math.cos(ang) * (0.492 + crown) + thick;
      sPos.push(x, y, z);
      sUvs.push(u, v);
    }
  }
  const stride = archSegs + 1;
  for (let ix = 0; ix < lenSegs; ix++) {
    for (let ia = 0; ia < archSegs; ia++) {
      const a = ix * stride + ia;
      const b = (ix + 1) * stride + ia;
      const c = (ix + 1) * stride + (ia + 1);
      const d = ix * stride + (ia + 1);
      sIdx.push(a, b, d, b, c, d);
    }
  }
  const awningSnowGeo = new THREE.BufferGeometry();
  awningSnowGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  awningSnowGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
  awningSnowGeo.setIndex(sIdx);
  awningSnowGeo.computeVertexNormals();
  return awningSnowGeo;
}
