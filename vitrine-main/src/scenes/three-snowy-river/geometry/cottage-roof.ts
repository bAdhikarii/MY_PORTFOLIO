import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import { fbm2D, hash3 } from './slab-math';

export interface RiversideCottageParts {
  group: THREE.Group;
  chimneyTopLocal: THREE.Vector3;
  porchLight: THREE.PointLight;
  windowLight: THREE.PointLight;
  eaveLanternPivot: THREE.Group;
}

export function buildChineseLatticeWindow(
  width: number,
  height: number,
  frameMat: THREE.Material,
  windowGlowMat: THREE.Material,
  disposables: DisposableBag,
): THREE.Group {
  const win = new THREE.Group();
  const pane = new THREE.Mesh(
    disposables.track(new THREE.PlaneGeometry(width - 0.04, height - 0.04)),
    windowGlowMat,
  );
  pane.position.z = 0.004;
  win.add(pane);

  const frameT = 0.032;
  const frameD = 0.038;
  const topBotGeo = disposables.track(new THREE.BoxGeometry(width + 0.03, frameT, frameD));
  const leftRightGeo = disposables.track(new THREE.BoxGeometry(frameT, height, frameD));
  for (const sy of [-1, 1]) {
    const bar = new THREE.Mesh(topBotGeo, frameMat);
    bar.position.set(0, sy * (height * 0.5), 0.012);
    win.add(bar);
  }
  for (const sx of [-1, 1]) {
    const bar = new THREE.Mesh(leftRightGeo, frameMat);
    bar.position.set(sx * (width * 0.5), 0, 0.012);
    win.add(bar);
  }

  const mT = 0.014;
  const mD = 0.022;
  const cols = width > 0.62 ? 4 : 3;
  const rows = 3;
  const vGeo = disposables.track(new THREE.BoxGeometry(mT, height - 0.02, mD));
  for (let c = 1; c < cols; c++) {
    const x = -width * 0.5 + (c / cols) * width;
    const vBar = new THREE.Mesh(vGeo, frameMat);
    vBar.position.set(x, 0, 0.014);
    win.add(vBar);
  }
  const hGeo = disposables.track(new THREE.BoxGeometry(width - 0.02, mT, mD));
  for (let r = 1; r < rows; r++) {
    const y = -height * 0.5 + (r / rows) * height;
    const hBar = new THREE.Mesh(hGeo, frameMat);
    hBar.position.set(0, y, 0.014);
    win.add(hBar);
  }

  const sill = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(width + 0.08, 0.036, 0.075)),
    frameMat,
  );
  sill.position.set(0, -height * 0.5 - 0.02, 0.024);
  sill.castShadow = true;
  win.add(sill);

  return win;
}

export function addCottageSweptRoofAndIcicles(
  group: THREE.Group,
  dims: { bodyW: number; bodyD: number; eaveY: number; ridgeY: number },
  materials: {
    darkTrimMat: THREE.Material;
    clayTileMat: THREE.Material;
    snowMat: THREE.Material;
    icicleMat: THREE.Material;
  },
  disposables: DisposableBag,
): void {
  const { bodyW, bodyD, eaveY, ridgeY } = dims;
  const roofLen = bodyW + 0.58;
  const slopeRun = bodyD * 0.5 + 0.42;
  const slopeRise = ridgeY - eaveY + 0.06;

  const buildSweptRoofSlope = (
    zSign: 1 | -1,
    thickness: number,
    yLift: number,
    mat: THREE.Material,
    snowMode = false,
  ) => {
    const segX = 16;
    const segS = 10;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const spanX = snowMode ? roofLen - 0.04 : roofLen;

    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const x = (ux - 0.5) * spanX;
      const edgeT = Math.abs(ux * 2 - 1);
      const cornerLift = edgeT * edgeT * edgeT * 0.075;

      for (let is = 0; is <= segS; is++) {
        const s = is / segS;
        const z = zSign * s * slopeRun;
        const curveDip = Math.sin(s * Math.PI) * 0.065;
        const snowPuff = snowMode
          ? Math.sin(ux * Math.PI) ** 0.25 *
            Math.sin(s * Math.PI * 0.92 + 0.08) *
            (0.065 + (fbm2D(x * 2.1 + 1.3, z * 2.1 - 0.7, 3) - 0.5) * 0.035)
          : 0;
        const y = ridgeY + yLift - s * slopeRise - curveDip + cornerLift * s + snowPuff;
        positions.push(x, y + thickness, z);
        uvs.push(ux * 2.4, s * 1.4);
      }
    }

    const stride = segS + 1;
    for (let ix = 0; ix < segX; ix++) {
      for (let is = 0; is < segS; is++) {
        const a = ix * stride + is;
        const b = (ix + 1) * stride + is;
        const c = (ix + 1) * stride + (is + 1);
        const d = ix * stride + (is + 1);
        if (zSign > 0) {
          indices.push(a, d, b, b, d, c);
        } else {
          indices.push(a, b, d, b, c, d);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(disposables.track(g), mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  for (const zSign of [1, -1] as const) {
    group.add(buildSweptRoofSlope(zSign, 0.0, -0.025, materials.darkTrimMat, false));
    group.add(buildSweptRoofSlope(zSign, 0.028, 0.0, materials.clayTileMat, false));
    group.add(buildSweptRoofSlope(zSign, 0.062, 0.012, materials.snowMat, true));
  }

  const rafterGeo = disposables.track(new THREE.BoxGeometry(0.042, 0.052, slopeRun + 0.08));
  const roofPitch = Math.atan2(slopeRise, slopeRun);
  for (let i = 0; i < 9; i++) {
    const rx = -roofLen * 0.45 + (i / 8) * roofLen * 0.9;
    for (const zSign of [1, -1] as const) {
      const rafter = new THREE.Mesh(rafterGeo, materials.darkTrimMat);
      rafter.position.set(rx, eaveY + slopeRise * 0.44, zSign * slopeRun * 0.5);
      rafter.rotation.x = zSign * roofPitch;
      rafter.castShadow = true;
      group.add(rafter);
    }
  }

  const ridgeBeam = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(roofLen + 0.06, 0.1, 0.11)),
    materials.clayTileMat,
  );
  ridgeBeam.position.set(0, ridgeY + 0.045, 0);
  ridgeBeam.castShadow = true;
  group.add(ridgeBeam);

  const ridgeSnow = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.058, 0.068, roofLen - 0.06, 20)),
    materials.snowMat,
  );
  ridgeSnow.rotation.z = Math.PI / 2;
  ridgeSnow.scale.set(0.68, 1.0, 1.05);
  ridgeSnow.position.set(0, ridgeY + 0.108, 0);
  ridgeSnow.castShadow = true;
  group.add(ridgeSnow);

  for (const sx of [-1, 1]) {
    const ornament = new THREE.Mesh(
      disposables.track(new THREE.ConeGeometry(0.055, 0.14, 4)),
      materials.clayTileMat,
    );
    ornament.position.set(sx * (roofLen * 0.5 + 0.01), ridgeY + 0.11, 0);
    ornament.rotation.z = -sx * 0.32;
    group.add(ornament);
  }

  const icicleGeo = disposables.track(new THREE.ConeGeometry(0.0068, 1.0, 10));
  icicleGeo.rotateX(Math.PI);
  icicleGeo.translate(0, -0.5, 0);
  const icicleDummy = new THREE.Object3D();
  const icicleMats: THREE.Matrix4[] = [];
  const eaveFracs = [
    0.04, 0.08, 0.11, 0.22, 0.26, 0.38, 0.42, 0.46, 0.56, 0.61, 0.72, 0.75, 0.79, 0.88, 0.92, 0.96,
  ];
  for (const [i, frac] of eaveFracs.entries()) {
    const h1 = hash3(i * 4.3, 1.7, 9.1);
    const h2 = hash3(i * 7.1, 3.9, 5.2);
    const ex = (frac - 0.5) * (roofLen - 0.14) + (h1 - 0.5) * 0.018;
    const edgeT = Math.abs(frac * 2 - 1);
    const cornerLift = edgeT * edgeT * edgeT * 0.075;
    const eaveEdgeY = ridgeY - slopeRise + cornerLift + 0.008;
    const len = 0.048 + h2 * 0.095;
    icicleDummy.position.set(ex, eaveEdgeY, slopeRun - 0.02);
    icicleDummy.rotation.set(0, h1 * Math.PI * 2, 0);
    icicleDummy.scale.set(0.65 + h1 * 0.48, len, 0.65 + h1 * 0.48);
    icicleDummy.updateMatrix();
    icicleMats.push(icicleDummy.matrix.clone());
  }
  const eaveIcicles = new THREE.InstancedMesh(icicleGeo, materials.icicleMat, icicleMats.length);
  for (const [i, m] of icicleMats.entries()) eaveIcicles.setMatrixAt(i, m);
  eaveIcicles.instanceMatrix.needsUpdate = true;
  eaveIcicles.renderOrder = 5;
  group.add(eaveIcicles);
}
