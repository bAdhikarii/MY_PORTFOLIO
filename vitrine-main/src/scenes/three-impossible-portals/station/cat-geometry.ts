import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  mx_fractal_noise_float,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';

export function createWatertightLoft(
  rings: readonly {
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    ry: number;
    rz: number;
    tiltX?: number;
    flatBottom?: number;
  }[],
  radialSegs = 40,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ringCount = rings.length;

  for (let i = 0; i < ringCount; i++) {
    const r = rings[i];
    if (!r) continue;
    const v = i / (ringCount - 1);
    const tilt = r.tiltX ?? 0;
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);
    const flatB = r.flatBottom ?? 0;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      const lx = c * r.rx;
      let ly = s * r.ry;
      const lz = s * r.rz;

      if (flatB > 0 && ly < 0) {
        ly *= 1 - flatB * 0.55;
      }

      const py = ly * cosT - lz * sinT;
      const pz = ly * sinT + lz * cosT;

      positions.push(r.cx + lx, r.cy + py, r.cz + pz);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  // Side walls: dP/di = +Y, dP/dtheta = +Z at theta=0 -> (b-a)x(d-a) = +X (OUTWARD)
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const d = i * stride + (j + 1);
      const e = (i + 1) * stride + (j + 1);
      indices.push(a, b, d, d, b, e);
    }
  }

  // Watertight bottom (-Y outward) & top (+Y outward) pole caps!
  // At j=0 -> (+rx, 0, 0), j=1 -> (+rx, 0, +dz):
  // (v[j] - c) x (v[j+1] - c) = (+rx, 0, 0) x (+rx, 0, +dz) = (0, -rx*dz, 0) = -Y (bottom outward!)
  // (v[j+1] - c) x (v[j] - c) = (0, +rx*dz, 0) = +Y (top outward!)
  const first = rings[0];
  const last = rings[ringCount - 1];
  if (first && last) {
    const botCenter = positions.length / 3;
    positions.push(first.cx, first.cy, first.cz);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(botCenter, j, j + 1);
    }

    const topCenter = positions.length / 3;
    positions.push(last.cx, last.cy, last.cz);
    uvs.push(0.5, 1);
    const topRingStart = (ringCount - 1) * stride;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(topCenter, topRingStart + j + 1, topRingStart + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Watertight, solid, anatomically curved feline ear shell (ZERO holes from ANY camera angle!).
 * Features a softly rounded triangular profile, furry convex outer pinna, smoothly indented
 * anterior concha bowl (+Z face), and verified outward normals on ALL walls and pole caps.
 */
export function createSolidCatEarGeometry(isLeft: boolean): THREE.BufferGeometry {
  const heightSegs = 16;
  const radialSegs = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sideSign = isLeft ? 1 : -1;

  for (let i = 0; i <= heightSegs; i++) {
    const t = i / heightSegs; // 0 = base embedded in skull, 1 = rounded feline ear tip
    const taper = (1 - t) ** 0.72;
    const widthX = 0.034 * taper + 0.0036;
    const depthZ = 0.022 * taper + 0.0026;
    const y = t * 0.072;
    const cx = sideSign * (t * 0.01 + t * t * 0.005);
    const cz = Math.sin(t * Math.PI) * 0.0055 - t * 0.004;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2; // +Z (sin > 0) = anterior front concha, -Z (sin < 0) = furry back
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      // Gentle anatomical concave bowl on front face (+Z) while preserving thick solid ear walls!
      const frontPinch =
        s > 0.1 ? 1 - 0.46 * s * Math.sin(t * Math.PI) * (1 - Math.abs(c) * 0.62) : 1.0;
      const px = cx + c * widthX;
      const pz = cz + s * depthZ * frontPinch;
      const py = y - (1 - taper) * 0.0018 * Math.abs(c);

      positions.push(px, py, pz);
      uvs.push(u, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < heightSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const d = i * stride + (j + 1);
      const e = (i + 1) * stride + (j + 1);
      indices.push(a, b, d, d, b, e);
    }
  }

  // Watertight tip (+Y outward) & base (-Y outward) pole caps!
  const tipCenter = positions.length / 3;
  positions.push(sideSign * 0.015, 0.074, -0.004);
  uvs.push(0.5, 1);
  const topStart = heightSegs * stride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(tipCenter, topStart + j + 1, topStart + j);
  }

  const baseCenter = positions.length / 3;
  positions.push(0, 0, 0);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegs; j++) {
    indices.push(baseCenter, j, j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export type FurZone = 'torso' | 'limb' | 'head' | 'ear' | 'tail';

/**
 * Creates an object-space 3D TSL velvety ginger-tabby fur material tuned cleanly to each
 * anatomical part so white chest bib, forehead tabby "M" markings, blush-pink inner ear
 * concha, and ringed tail never bleed across unrelated local origins!
 */
export function createCatFurMaterial(
  zone: FurZone,
  track: TrackDisposable,
): THREE.MeshStandardNodeMaterial {
  const mat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.0,
    }),
  );

  const lp = positionLocal;
  const wp = positionWorld;
  const nw = normalize(normalWorld);
  const viewDir = normalize(cameraPosition.sub(wp));

  // Fine directional fur micro-grain (with TRUE screen-space derivative bump mapping!)
  const furMicro = mx_fractal_noise_float(
    vec3(lp.x.mul(58.0), lp.y.mul(26.0), lp.z.mul(58.0)),
    3,
    2.15,
    0.55,
  )
    .mul(0.5)
    .add(0.5);

  const warp = mx_fractal_noise_float(lp.mul(10.5), 3, 2.0, 0.5).mul(0.28);

  const gingerBase = vec3(0.36, 0.14, 0.036);
  const gingerWarm = vec3(0.46, 0.2, 0.055);
  const gingerDeep = vec3(0.095, 0.032, 0.008);
  const creamWhite = vec3(0.56, 0.5, 0.42);
  const earBlush = vec3(0.42, 0.19, 0.18);

  let coat = mix(gingerBase, gingerWarm, furMicro.mul(0.45));
  let whiteAccent: THREE.Node<'float'> = float(0.0);

  if (zone === 'torso') {
    const stripePhase = lp.z
      .mul(26.0)
      .add(lp.y.mul(16.0))
      .add(abs(lp.x).mul(12.0))
      .add(warp.mul(12.0));
    const stripeMask = smoothstep(float(0.52), float(0.84), sin(stripePhase).mul(0.5).add(0.5));
    const spineMask = smoothstep(float(0.01), float(0.06), abs(lp.x))
      .oneMinus()
      .mul(smoothstep(float(-0.05), float(0.04), lp.z).oneMinus());
    // Soft creamy-white chest bib ONLY on front chest (+Z, mid-upper torso)
    const chestBib = smoothstep(float(0.045), float(0.095), lp.z)
      .mul(smoothstep(float(0.02), float(0.075), abs(lp.x)).oneMinus())
      .mul(smoothstep(float(0.04), float(0.11), lp.y))
      .mul(smoothstep(float(0.23), float(0.32), lp.y).oneMinus());
    whiteAccent = chestBib;
    coat = mix(
      coat,
      gingerDeep,
      clamp(stripeMask.mul(0.76).add(spineMask.mul(0.45)), float(0), float(1)),
    );
    coat = mix(coat, creamWhite, chestBib.mul(0.92));
  } else if (zone === 'limb') {
    const stripePhase = lp.y.mul(36.0).add(lp.z.mul(14.0)).add(warp.mul(10.0));
    const stripeMask = smoothstep(float(0.52), float(0.84), sin(stripePhase).mul(0.5).add(0.5));
    coat = mix(coat, gingerDeep, stripeMask.mul(0.72));
  } else if (zone === 'head') {
    // Classic feline tabby forehead "M" crown stripes + radiating cheek bars!
    const crownBand = smoothstep(float(0.015), float(0.055), lp.y).mul(
      smoothstep(float(-0.02), float(0.065), lp.z),
    );
    const mWave = sin(abs(lp.x).mul(115.0).sub(lp.y.mul(45.0)).add(warp.mul(6.0)))
      .mul(0.5)
      .add(0.5);
    const cheekBars = smoothstep(float(0.03), float(0.075), abs(lp.x))
      .mul(smoothstep(float(-0.02), float(0.04), lp.y).oneMinus())
      .mul(
        smoothstep(
          float(0.54),
          float(0.84),
          sin(lp.y.mul(95.0).add(lp.z.mul(22.0)).add(warp.mul(5.0)))
            .mul(0.5)
            .add(0.5),
        ),
      );
    const tabbyFace = clamp(
      crownBand
        .mul(smoothstep(float(0.42), float(0.78), mWave))
        .mul(0.92)
        .add(cheekBars.mul(0.76)),
      float(0),
      float(1),
    );
    // Subtle pale cream bridge around nose & lower jaw (blending smoothly into sculpted muzzle pads)
    const lowerChinBlend = smoothstep(float(-0.048), float(-0.012), lp.y)
      .oneMinus()
      .mul(smoothstep(float(0.03), float(0.072), lp.z))
      .mul(smoothstep(float(0.018), float(0.05), abs(lp.x)).oneMinus());
    whiteAccent = lowerChinBlend;
    coat = mix(coat, gingerDeep, tabbyFace);
    coat = mix(coat, creamWhite, lowerChinBlend.mul(0.68));
  } else if (zone === 'ear') {
    // Outer ear darker ginger tip + soft blush-pink recessed anterior concha (+Z front face!)
    const tipDark = smoothstep(float(0.042), float(0.072), lp.y).mul(0.55);
    const conchaMask = smoothstep(float(0.002), float(0.011), lp.z)
      .mul(smoothstep(float(0.008), float(0.024), lp.y))
      .mul(smoothstep(float(0.042), float(0.064), lp.y).oneMinus())
      .mul(smoothstep(float(0.008), float(0.026), abs(lp.x)).oneMinus());
    coat = mix(coat, gingerDeep, tipDark);
    coat = mix(coat, earBlush, conchaMask.mul(0.88));
  } else {
    // Ringed ginger tabby tail!
    const ringWave = sin(lp.z.mul(54.0).add(lp.x.mul(38.0)).add(warp.mul(6.0)))
      .mul(0.5)
      .add(0.5);
    const ringMask = smoothstep(float(0.5), float(0.84), ringWave);
    coat = mix(coat, gingerDeep, ringMask.mul(0.82));
  }

  coat = coat.mul(mix(float(0.86), float(1.12), furMicro));

  // Soft backlit fur rim catching warm overhead station lamps without blowing out into bloom!
  const ndotv = clamp(abs(dot(nw, viewDir)), float(0.02), float(1.0));
  const furRim = pow(float(1.0).sub(ndotv), float(3.2)).mul(0.11);
  const rimTint = mix(vec3(0.58, 0.34, 0.14), vec3(0.64, 0.58, 0.5), whiteAccent);

  mat.colorNode = coat.add(rimTint.mul(furRim));
  mat.roughnessNode = mix(float(0.93), float(0.81), furMicro);
  mat.normalNode = proceduralBumpNormal(furMicro, 0.0028);
  return mat;
}
