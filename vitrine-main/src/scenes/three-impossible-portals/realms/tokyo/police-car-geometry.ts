import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

export function createDoorLiveryTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.clearRect(0, 0, 512, 160);

  // Authentic Tokyo Metropolitan Police Department ("警視庁") bold Gothic lettering
  ctx.fillStyle = '#0d1016';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font =
    '900 78px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", "PingFang SC", sans-serif';
  ctx.fillText('警 視 庁', 256, 62);

  // Subtle dark pinstripe rule + crisp "POLICE" English sub-marking
  ctx.fillStyle = '#141922';
  ctx.fillRect(108, 108, 296, 3);
  ctx.font = '700 28px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('P O L I C E', 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createJapaneseLicensePlateTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 128);
  // Crisp off-white aluminum plate with dark green Tokyo patrol registration
  ctx.fillStyle = '#e7ecf0';
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = '#9aa4b0';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);

  // Mounting bolts
  ctx.fillStyle = '#5a6470';
  ctx.beginPath();
  ctx.arc(46, 22, 5, 0, Math.PI * 2);
  ctx.arc(210, 22, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f4c2e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
  ctx.fillText('品川 800', 128, 34);

  ctx.font = '800 50px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('11-00', 142, 86);

  ctx.font = '700 26px "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
  ctx.fillText('さ', 44, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createPoliceCrestTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  const cx = 64;
  const cy = 64;

  // Classic Japanese Police "Asahisho" (旭日章) gold sunburst crest
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = i % 2 === 0 ? '#f6d468' : '#cfa034';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(6, -54);
    ctx.lineTo(0, -60);
    ctx.lineTo(-6, -54);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Inner embossed medallion ring
  const grad = ctx.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, 24);
  grad.addColorStop(0, '#fff2b0');
  grad.addColorStop(0.55, '#dfb03c');
  grad.addColorStop(1, '#8a6214');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#5a3c08';
  ctx.lineWidth = 3;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the smoothly contoured lower + mid sedan body shell with genuine circular
 * front & rear wheel-arch cutouts, plan-view nose/tail taper, upper tumblehome curve,
 * and subtle convex hood/trunk crown.
 */
export function createSculptedSedanBodyGeometry(
  frontAxleZ: number,
  rearAxleZ: number,
  wheelCenterY: number,
): THREE.BufferGeometry {
  const bevelSize = 0.04;
  const bevelThickness = 0.055;
  const innerDepth = 1.61; // Final max width = 1.61 + 2 * 0.055 = 1.72m
  const archR = 0.375 + bevelSize; // Final visible arch clearance radius = 0.375m around 0.33m tire
  const sillY = 0.255;

  // Intersection of circular wheel arch with sillY
  const dySill = sillY - wheelCenterY;
  const halfChord = Math.sqrt(Math.max(0.01, archR * archR - dySill * dySill));
  const archAngle = Math.acos(Math.min(1, halfChord / archR)); // positive angle below horizontal

  // 2D side silhouette in (sx = Z, sy = Y), counter-clockwise winding
  const s = new THREE.Shape();
  // Start behind front wheel arch at bottom sill
  s.moveTo(rearAxleZ + halfChord, sillY);
  // Center rocker sill to rear edge of front wheel arch
  s.lineTo(frontAxleZ - halfChord, sillY);
  // Front circular wheel-arch cutout (clockwise = concave notch into body)
  s.absarc(frontAxleZ, wheelCenterY, archR, Math.PI + archAngle, -archAngle, true);
  // Front lower overhang curving up into aerodynamic front bumper nose
  s.lineTo(2.08, 0.27);
  s.quadraticCurveTo(2.19, 0.3, 2.21, 0.44);
  s.lineTo(2.2, 0.64);
  // Gently rounded front hood brow sweeping cleanly back to windshield cowl
  s.quadraticCurveTo(2.16, 0.75, 1.98, 0.79);
  s.quadraticCurveTo(1.52, 0.86, 1.0, 0.915);
  // Horizontal window beltline across doors
  s.lineTo(-1.38, 0.925);
  // Sleek Japanese sedan rear trunk deck with subtle lip
  s.quadraticCurveTo(-1.92, 0.905, -2.14, 0.855);
  s.quadraticCurveTo(-2.22, 0.82, -2.21, 0.66);
  // Rear bumper sweeping cleanly down to lower overhang
  s.lineTo(-2.19, 0.36);
  s.quadraticCurveTo(-2.14, 0.275, -1.98, 0.265);
  s.lineTo(rearAxleZ - halfChord, sillY);
  // Rear circular wheel-arch cutout (clockwise = concave notch into body)
  s.absarc(rearAxleZ, wheelCenterY, archR, Math.PI + archAngle, -archAngle, true);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: innerDepth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 24,
  });

  // Center extrusion along Z, then rotateY(-PI/2) so:
  //   X = width (-0.86..+0.86), Y = height, Z = length (-2.25..+2.25, +Z = nose)
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);

  // Smooth automotive sheet-metal contouring (plan-view nose/tail taper + tumblehome + hood dome)
  const pos = geo.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      const z = pos.getZ(i);

      // 1. Plan-view front nose taper (strictly ahead of front wheel arch z > 1.72)
      let xScale = 1.0;
      if (z > 1.72) {
        const t = Math.min(1, (z - 1.72) / 0.54);
        xScale *= 1.0 - t * t * 0.115;
      }
      // 2. Plan-view rear tail taper (strictly behind rear wheel arch z < -1.70)
      if (z < -1.7) {
        const t = Math.min(1, (-1.7 - z) / 0.55);
        xScale *= 1.0 - t * t * 0.095;
      }
      // 3. Upper-body tumblehome curvature above waist (y > 0.62)
      if (y > 0.62) {
        const t = Math.min(1, (y - 0.62) / 0.36);
        xScale *= 1.0 - t * t * 0.065;
      }
      // 4. Lower rocker sill inward tuck (y < 0.34, away from wheel-arch edges)
      if (y < 0.34 && Math.abs(z - frontAxleZ) > 0.42 && Math.abs(z - rearAxleZ) > 0.42) {
        const t = Math.min(1, (0.34 - y) / 0.14);
        xScale *= 1.0 - t * 0.055;
      }
      x *= xScale;

      // 5. Subtle convex hood & trunk sheet-metal crown along centerline
      if (y > 0.72) {
        const nx = Math.min(1, Math.abs(x) / 0.82);
        const crown = (1.0 - nx * nx) * 0.026;
        const heightWeight = Math.min(1, (y - 0.72) / 0.14);
        y += crown * heightWeight;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the smoothly tapered cabin glasshouse (raked front windshield, arched roof crown,
 * raked rear glass, and side tumblehome) as a watertight convex hull via station lofting.
 */
export function createTaperedCabinGlassGeometry(): THREE.BufferGeometry {
  // Stations along Z from rear glass base (-1.42) to front windshield base (+0.96)
  // Each station defines cross-section (z, yBot, yTop, halfWBot, halfWTop)
  const stations: readonly {
    z: number;
    yBot: number;
    yTop: number;
    wBot: number;
    wTop: number;
  }[] = [
    { z: -1.42, yBot: 0.91, yTop: 0.94, wBot: 0.72, wTop: 0.68 },
    { z: -1.16, yBot: 0.91, yTop: 1.19, wBot: 0.755, wTop: 0.64 },
    { z: -0.84, yBot: 0.91, yTop: 1.39, wBot: 0.77, wTop: 0.605 },
    { z: -0.45, yBot: 0.91, yTop: 1.425, wBot: 0.775, wTop: 0.598 },
    { z: 0.05, yBot: 0.91, yTop: 1.43, wBot: 0.775, wTop: 0.598 },
    { z: 0.44, yBot: 0.91, yTop: 1.395, wBot: 0.768, wTop: 0.602 },
    { z: 0.72, yBot: 0.91, yTop: 1.17, wBot: 0.752, wTop: 0.645 },
    { z: 0.96, yBot: 0.905, yTop: 0.935, wBot: 0.72, wTop: 0.68 },
  ];

  // 8-point rounded cross-section per station (clockwise around +Z -> outward normals)
  const ringPts = 8;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const st of stations) {
    const midY = (st.yBot + st.yTop) * 0.5;
    const midW = (st.wBot + st.wTop) * 0.5 + 0.015;
    const roofCrown = st.yTop + (st.yTop - st.yBot > 0.25 ? 0.018 : 0.004);
    const ring: readonly [number, number][] = [
      [-st.wBot, st.yBot],
      [-midW, midY],
      [-st.wTop, st.yTop],
      [-st.wTop * 0.42, roofCrown],
      [st.wTop * 0.42, roofCrown],
      [st.wTop, st.yTop],
      [midW, midY],
      [st.wBot, st.yBot],
    ];
    for (const [rx, ry] of ring) {
      positions.push(rx, ry, st.z);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const rowA = i * ringPts;
    const rowB = (i + 1) * ringPts;
    for (let j = 0; j < ringPts; j++) {
      const jNext = (j + 1) % ringPts;
      const a = rowA + j;
      const b = rowA + jNext;
      const c = rowB + j;
      const d = rowB + jNext;
      // Verified outward normal: (b-a) runs around +X on top, (c-a) runs +Z -> (b-a)x(c-a) = -Y? Wait:
      // On top: a=(-w, yTop, z0), b=(+w, yTop, z0), c=(-w, yTop, z1 > z0)
      // (c-a) x (b-a) = (0,0,+dz) x (+dx,0,0) = (0, +dz*dx, 0) = +Y OUTWARD!
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to place a sleek oriented structural pillar/beam connecting exact 3D endpoints.
 */
export function addStrut(
  parent: THREE.Object3D,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  widthX: number,
  depthZ: number,
  mat: THREE.Material,
  track: TrackDisposable,
): THREE.Mesh {
  const dir = p2.clone().sub(p1);
  const len = dir.length();
  const geo = track(new THREE.BoxGeometry(widthX, len, depthZ));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
