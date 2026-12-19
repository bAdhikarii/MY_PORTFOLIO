import type { DisposableBag } from '@engine/core/disposable';
import * as THREE from 'three/webgpu';
import type { LeopardDetailHandles } from '../types';
import type { TankDetailMaterials } from './detail-kit-hull';

/**
 * Stamps uniform `aAo` and `aWear` attributes onto procedural geometries that share
 * the TSL armor material so WebGPU never warns or falls back to 0.0.
 */
function withAoAttribute<T extends THREE.BufferGeometry>(
  geo: T,
  aoValue = 0.92,
  wearValue = 0.18,
): T {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (pos) {
    if (!geo.attributes.aAo) {
      const arr = new Float32Array(pos.count);
      arr.fill(aoValue);
      geo.setAttribute('aAo', new THREE.BufferAttribute(arr, 1));
    }
    if (!geo.attributes.aWear) {
      const wArr = new Float32Array(pos.count);
      wArr.fill(wearValue);
      geo.setAttribute('aWear', new THREE.BufferAttribute(wArr, 1));
    }
  }
  return geo;
}

function createTacticalNumberTexture(disposables: DisposableBag): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.clearRect(0, 0, 256, 256);

  ctx.fillStyle = 'rgba(220, 218, 206, 0.84)';
  ctx.font = '900 108px "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('214', 128, 128);

  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 48; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const r = 1.5 + (i % 5) * 1.6;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return disposables.track(tex);
}

export function attachTurretAndGunDetails(
  targets: {
    turretPivot: THREE.Group;
    periPivot: THREE.Group;
    gunElevPivot: THREE.Group;
    gunRecoilGroup: THREE.Group;
  },
  armorMat: THREE.Material,
  mats: TankDetailMaterials,
  disposables: DisposableBag,
): LeopardDetailHandles {
  const { turretPivot, periPivot, gunElevPivot, gunRecoilGroup } = targets;
  const {
    gunmetalMat,
    brushedSteelMat,
    rubberMat,
    tarpOliveMat,
    burlapPackMat,
    jerrycanMat,
    brassMat,
    periscopeGlassMat,
    boreVoidMat,
  } = mats;

  const numTex = createTacticalNumberTexture(disposables);
  const numDecalMat = disposables.track(
    new THREE.MeshStandardMaterial({
      map: numTex,
      transparent: true,
      roughness: 0.74,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  );

  const turretDecalGeo = disposables.track(new THREE.PlaneGeometry(0.34, 0.34));
  for (const side of [-1, 1]) {
    const num = new THREE.Mesh(turretDecalGeo, numDecalMat);
    num.position.set(side * 1.138, 0.42, 0.22);
    num.rotation.order = 'YXZ';
    num.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    num.rotation.x = 0.174; // Matches 10 deg inward-sloped cheek angle.
    num.renderOrder = 4;
    turretPivot.add(num);
  }

  const dummy = new THREE.Object3D();
  const cupLensGeo = disposables.track(new THREE.PlaneGeometry(0.056, 0.026));
  const cupPeriscopeCoords: readonly [number, number, number][] = [
    [-0.67, -0.1, -Math.PI / 2],
    [-0.48, 0.08, 0],
    [-0.22, 0.0, Math.PI / 2],
    [-0.17, -0.26, Math.PI / 2],
    [-0.36, -0.44, Math.PI],
    [-0.62, -0.36, -Math.PI / 2],
  ];
  const cupLenses = new THREE.InstancedMesh(
    cupLensGeo,
    periscopeGlassMat,
    cupPeriscopeCoords.length,
  );
  cupPeriscopeCoords.forEach(([px, pz, pyaw], idx) => {
    dummy.position.set(px + Math.sin(pyaw) * 0.032, 0.742, pz + Math.cos(pyaw) * 0.032);
    dummy.rotation.set(0, pyaw, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    cupLenses.setMatrixAt(idx, dummy.matrix);
  });
  cupLenses.instanceMatrix.needsUpdate = true;
  turretPivot.add(cupLenses);

  const periCollar = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.118, 0.132, 0.042, 22)),
    gunmetalMat,
  );
  periCollar.position.y = 0.021;
  periPivot.add(periCollar);
  const periVisor = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.17, 0.02, 0.11)),
    gunmetalMat,
  );
  periVisor.position.set(0, 0.31, 0.14);
  periPivot.add(periVisor);

  const mgFlashHider = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.024, 0.018, 0.085, 12)),
    brushedSteelMat,
  );
  mgFlashHider.rotation.x = Math.PI / 2;
  mgFlashHider.position.set(0.51, 0.965, 0.855);
  turretPivot.add(mgFlashHider);
  const cartGeo = disposables.track(new THREE.CylinderGeometry(0.005, 0.005, 0.055, 6));
  cartGeo.rotateZ(Math.PI / 2);
  const cartInst = new THREE.InstancedMesh(cartGeo, brassMat, 6);
  for (let bi = 0; bi < 6; bi++) {
    dummy.position.set(0.595, 0.955 - bi * 0.011, 0.24 + (bi % 2) * 0.008);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    cartInst.setMatrixAt(bi, dummy.matrix);
  }
  cartInst.instanceMatrix.needsUpdate = true;
  turretPivot.add(cartInst);

  const bustleGrp = new THREE.Group();
  bustleGrp.position.set(0.08, 0.46, -1.78);
  const tarpRoll = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.115, 0.11, 1.24, 18)),
    tarpOliveMat,
  );
  tarpRoll.rotation.z = Math.PI / 2;
  tarpRoll.position.set(0.04, 0.24, -0.02);
  tarpRoll.castShadow = true;
  bustleGrp.add(tarpRoll);
  const strapGeo = disposables.track(new THREE.TorusGeometry(0.118, 0.011, 8, 22));
  strapGeo.rotateY(Math.PI / 2);
  const strapCoords = [-0.42, 0.04, 0.5] as const;
  const strapInst = new THREE.InstancedMesh(strapGeo, rubberMat, strapCoords.length);
  strapCoords.forEach((sx, idx) => {
    dummy.position.set(sx, 0.24, -0.02);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    strapInst.setMatrixAt(idx, dummy.matrix);
  });
  strapInst.instanceMatrix.needsUpdate = true;
  bustleGrp.add(strapInst);
  const jerry2 = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.16, 0.32, 0.24)),
    jerrycanMat,
  );
  jerry2.position.set(-0.34, 0.0, -0.02);
  jerry2.castShadow = true;
  bustleGrp.add(jerry2);
  const camoPack = new THREE.Mesh(
    disposables.track(new THREE.DodecahedronGeometry(0.2, 1)),
    burlapPackMat,
  );
  camoPack.scale.set(1.55, 0.8, 0.88);
  camoPack.position.set(0.26, 0.01, -0.02);
  camoPack.castShadow = true;
  bustleGrp.add(camoPack);
  turretPivot.add(bustleGrp);

  const antennas: LeopardDetailHandles['antennas'] = [];
  const antSpringGeo = disposables.track(new THREE.CylinderGeometry(0.024, 0.03, 0.12, 12));
  const antRodGeo = disposables.track(new THREE.CylinderGeometry(0.004, 0.01, 1.85, 10));
  antRodGeo.translate(0, 0.925, 0);
  const antTipGeo = disposables.track(new THREE.SphereGeometry(0.01, 10, 8));

  for (const [ax, az, stiff] of [
    [-0.76, -1.52, 26.0],
    [0.76, -1.52, 21.5],
  ] as const) {
    const base = new THREE.Mesh(antSpringGeo, gunmetalMat);
    base.position.set(ax, 0.78, az);
    turretPivot.add(base);

    const antPivot = new THREE.Group();
    antPivot.position.set(ax, 0.83, az);
    const rod = new THREE.Mesh(antRodGeo, rubberMat);
    antPivot.add(rod);
    const tip = new THREE.Mesh(antTipGeo, brushedSteelMat);
    tip.position.y = 1.85;
    antPivot.add(tip);
    turretPivot.add(antPivot);

    antennas.push({
      group: antPivot,
      angleX: 0,
      velX: 0,
      angleZ: 0,
      velZ: 0,
      stiffness: stiff,
    });
  }

  const mantletGrp = new THREE.Group();
  mantletGrp.name = 'Leopard_ArmoredGunMantlet';

  const mantletCore = new THREE.Mesh(
    disposables.track(withAoAttribute(new THREE.BoxGeometry(0.51, 0.37, 0.32), 0.96)),
    armorMat,
  );
  mantletCore.position.set(0, 0.01, 0.11);
  mantletCore.castShadow = true;
  mantletCore.receiveShadow = true;
  mantletGrp.add(mantletCore);

  const mantletBrow = new THREE.Mesh(
    disposables.track(withAoAttribute(new THREE.BoxGeometry(0.5, 0.075, 0.24), 0.98)),
    armorMat,
  );
  mantletBrow.position.set(0, 0.205, 0.08);
  mantletBrow.rotation.x = 0.42;
  mantletGrp.add(mantletBrow);

  const mantletChin = new THREE.Mesh(
    disposables.track(withAoAttribute(new THREE.BoxGeometry(0.49, 0.065, 0.22), 0.88)),
    armorMat,
  );
  mantletChin.position.set(0, -0.18, 0.08);
  mantletChin.rotation.x = -0.36;
  mantletGrp.add(mantletChin);

  const cradleRing = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.155, 0.172, 0.095, 28)),
    gunmetalMat,
  );
  cradleRing.rotation.x = Math.PI / 2;
  cradleRing.position.set(0, 0, 0.285);
  cradleRing.castShadow = true;
  mantletGrp.add(cradleRing);

  const sealBellow = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.146, 0.016, 10, 28)),
    rubberMat,
  );
  sealBellow.position.set(0, 0, 0.33);
  mantletGrp.add(sealBellow);

  const mantletBoltGeo = disposables.track(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 6));
  mantletBoltGeo.rotateX(Math.PI / 2);
  const mantletBolts = new THREE.InstancedMesh(mantletBoltGeo, brushedSteelMat, 12);
  let mbIdx = 0;
  for (let bi = 0; bi < 8; bi++) {
    const a = (bi / 8) * Math.PI * 2 + Math.PI / 8;
    dummy.position.set(Math.cos(a) * 0.135, Math.sin(a) * 0.135, 0.335);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    mantletBolts.setMatrixAt(mbIdx++, dummy.matrix);
  }
  for (const bx of [-0.21, 0.21]) {
    for (const by of [-0.13, 0.14]) {
      dummy.position.set(bx, by, 0.275);
      dummy.updateMatrix();
      mantletBolts.setMatrixAt(mbIdx++, dummy.matrix);
    }
  }
  mantletBolts.instanceMatrix.needsUpdate = true;
  mantletGrp.add(mantletBolts);

  const coaxHousing = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.036, 0.042, 0.075, 16)),
    gunmetalMat,
  );
  coaxHousing.rotation.x = Math.PI / 2;
  coaxHousing.position.set(0.195, 0.018, 0.285);
  mantletGrp.add(coaxHousing);

  const coaxBarrel = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.013, 0.016, 0.16, 12)),
    brushedSteelMat,
  );
  coaxBarrel.rotation.x = Math.PI / 2;
  coaxBarrel.position.set(0.195, 0.018, 0.36);
  mantletGrp.add(coaxBarrel);

  const coaxBore = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.009, 10)),
    boreVoidMat,
  );
  coaxBore.position.set(0.195, 0.018, 0.442);
  mantletGrp.add(coaxBore);

  const feroHood = new THREE.Mesh(
    disposables.track(new THREE.BoxGeometry(0.074, 0.074, 0.068)),
    gunmetalMat,
  );
  feroHood.position.set(-0.195, 0.032, 0.282);
  mantletGrp.add(feroHood);

  const feroLens = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.022, 14)),
    periscopeGlassMat,
  );
  feroLens.position.set(-0.195, 0.032, 0.318);
  mantletGrp.add(feroLens);

  gunElevPivot.add(mantletGrp);

  const boreRim = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.065, 0.009, 12, 32)),
    gunmetalMat,
  );
  boreRim.position.set(0, 0, 3.744);
  gunRecoilGroup.add(boreRim);
  const boreHole = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.053, 24)),
    boreVoidMat,
  );
  boreHole.position.set(0, 0, 3.58);
  gunRecoilGroup.add(boreHole);

  const mrsMirror = new THREE.Mesh(
    disposables.track(new THREE.CircleGeometry(0.013, 12)),
    brushedSteelMat,
  );
  mrsMirror.position.set(0, 0.156, 3.648);
  mrsMirror.rotation.y = Math.PI;
  gunRecoilGroup.add(mrsMirror);

  return {
    antennas,
    exciteAntennas(impulseX: number, impulseZ: number) {
      for (const [idx, a] of antennas.entries()) {
        const s = idx === 0 ? 1.0 : 1.18;
        a.velX += impulseX * s;
        a.velZ += impulseZ * (idx === 0 ? 1.0 : -0.85);
      }
    },
    updateAntennas(dt: number, elapsed: number) {
      for (const [idx, a] of antennas.entries()) {
        const breezeX = Math.sin(elapsed * 2.1 + idx * 1.4) * 0.028;
        const breezeZ = Math.cos(elapsed * 1.7 + idx * 2.1) * 0.022;
        const damp = 3.2;
        a.velX += (-a.stiffness * (a.angleX - breezeX) - damp * a.velX) * dt;
        a.velZ += (-a.stiffness * (a.angleZ - breezeZ) - damp * a.velZ) * dt;
        a.angleX = Math.max(-0.55, Math.min(0.55, a.angleX + a.velX * dt));
        a.angleZ = Math.max(-0.55, Math.min(0.55, a.angleZ + a.velZ * dt));
        a.group.rotation.set(a.angleX, 0, a.angleZ);
      }
    },
  };
}
