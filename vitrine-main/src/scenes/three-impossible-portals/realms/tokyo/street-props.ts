import * as THREE from 'three/webgpu';
import type { HeroGeometryMap, TrackDisposable } from '../../types';
import { buildJapaneseBicycle } from '../shared/japanese-bicycle';
import type { TokyoArchitectureKit } from './architecture-kit';

export function addTokyoStreetProps(
  streetGroup: THREE.Group,
  heroGeos: HeroGeometryMap,
  archKit: TokyoArchitectureKit,
  guardWhiteMat: THREE.MeshStandardMaterial,
  track: TrackDisposable,
): void {
  const darkSteelMat = archKit.darkSteelMat;
  const galvSteelMat = archKit.galvSteelMat;

  const lampIronMat = track(
    new THREE.MeshStandardMaterial({
      color: '#222832',
      roughness: 0.36,
      metalness: 0.84,
      vertexColors: true,
    }),
  );
  const crateBlueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2262a2',
      roughness: 0.52,
      metalness: 0.05,
      vertexColors: true,
    }),
  );
  const crateAmberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b86c20',
      roughness: 0.54,
      metalness: 0.05,
      vertexColors: true,
    }),
  );
  const bottleGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#2a6b36',
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 1.0,
    }),
  );

  // 2. Poly Haven Street Lamps + Utility Power Poles (`電柱`) with Transformers & Dense Catenary Overhead Cables!
  const lampBulbGeo = track(new THREE.SphereGeometry(0.16, 18, 14));
  const lampBulbMat = track(
    new THREE.MeshStandardMaterial({
      color: '#fff6e4',
      emissive: '#ffdca8',
      emissiveIntensity: 3.0,
      roughness: 0.15,
    }),
  );

  for (const [lx, lz, rotY] of [
    [-4.15, -5.6, Math.PI * 0.5],
    [4.15, -6.4, -Math.PI * 0.5],
    [-4.15, -14.2, Math.PI * 0.5],
    [4.15, -14.8, -Math.PI * 0.5],
    [-4.8, -26.35, 0],
    [4.8, -26.35, 0],
    [-14.5, -26.35, 0],
    [14.5, -26.35, 0],
    [-26.0, -26.35, 0],
    [26.0, -26.35, 0],
    [-38.0, -26.35, 0],
    [38.0, -26.35, 0],
    [-11.5, -17.0, Math.PI],
    [11.5, -17.0, Math.PI],
    [-23.5, -17.0, Math.PI],
    [23.5, -17.0, Math.PI],
  ] as const) {
    const lamp = new THREE.Mesh(heroGeos.tokyo_street_lamp, lampIronMat);
    lamp.position.set(lx, 0.16, lz);
    lamp.rotation.y = rotY;
    lamp.scale.setScalar(0.95);
    lamp.castShadow = true;
    streetGroup.add(lamp);

    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.position.set(lx, 4.46, lz);
    streetGroup.add(bulb);
  }

  // Concrete Japanese Utility Poles + Cylindrical Transformers + Dense Multi-Strand Overhead Power Lines
  const utilPoleGeo = track(new THREE.CylinderGeometry(0.095, 0.145, 10.2, 16));
  const crossArmGeo = track(new THREE.BoxGeometry(1.55, 0.085, 0.085));
  const transformerGeo = track(new THREE.CylinderGeometry(0.21, 0.21, 0.76, 16));
  const insulatorGeo = track(new THREE.CylinderGeometry(0.03, 0.045, 0.12, 10));
  const utilPoleMat = track(
    new THREE.MeshStandardMaterial({ color: '#464d56', roughness: 0.78, metalness: 0.1 }),
  );
  const poleCoords: readonly [number, number, number][] = [
    [-4.28, -5.92, 0],
    [4.28, -11.55, 0],
    [-4.28, -14.1, 0],
    [-15.5, -16.9, Math.PI / 2],
    [15.5, -16.9, Math.PI / 2],
    [-29.5, -16.9, Math.PI / 2],
    [29.5, -16.9, Math.PI / 2],
    [-18.8, -26.5, Math.PI / 2],
    [18.8, -26.5, Math.PI / 2],
  ];
  for (const [px, pz, rotY] of poleCoords) {
    const pg = new THREE.Group();
    pg.position.set(px, 0.17, pz);
    pg.rotation.y = rotY;
    const shaft = new THREE.Mesh(utilPoleGeo, utilPoleMat);
    shaft.position.y = 5.1;
    pg.add(shaft);
    for (const ay of [6.4, 7.6, 8.6]) {
      const arm = new THREE.Mesh(crossArmGeo, darkSteelMat);
      arm.position.set(0, ay, 0);
      pg.add(arm);
      for (const ix of [-0.62, -0.22, 0.22, 0.62]) {
        const ins = new THREE.Mesh(insulatorGeo, guardWhiteMat);
        ins.position.set(ix, ay + 0.08, 0);
        pg.add(ins);
      }
    }
    const xfmr = new THREE.Mesh(transformerGeo, galvSteelMat);
    xfmr.position.set(px < 0 ? 0.28 : -0.28, 5.55, 0);
    pg.add(xfmr);
    streetGroup.add(pg);
  }

  // Multi-strand sagging catenary overhead utility wire bundles spanning approach street & cross-avenue!
  const wireMat = track(new THREE.MeshStandardMaterial({ color: '#0e1219', roughness: 0.6 }));
  const addSagWire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, radius = 0.012) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    streetGroup.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(curve, 18, radius, 6, false)), wireMat),
    );
  };
  for (const wy of [6.55, 7.25, 7.85, 8.55]) {
    addSagWire(new THREE.Vector3(-4.4, wy, -5.92), new THREE.Vector3(4.4, wy - 0.1, -11.55), 0.42);
    addSagWire(new THREE.Vector3(4.4, wy - 0.1, -11.55), new THREE.Vector3(-4.4, wy, -14.1), 0.44);
    addSagWire(new THREE.Vector3(-4.4, wy, -5.92), new THREE.Vector3(-4.4, wy, -14.1), 0.48, 0.014);
    addSagWire(
      new THREE.Vector3(-5.1, wy - 0.35, -5.8),
      new THREE.Vector3(5.1, wy - 0.35, -6.2),
      0.34,
    );
    addSagWire(
      new THREE.Vector3(-5.1, wy - 0.25, -12.6),
      new THREE.Vector3(5.1, wy - 0.25, -13.2),
      0.38,
    );
    // Cross-avenue overhead catenary cables running left & right down the T-junction canyon
    addSagWire(new THREE.Vector3(-4.4, wy, -14.1), new THREE.Vector3(-15.5, wy, -16.9), 0.52);
    addSagWire(new THREE.Vector3(-15.5, wy, -16.9), new THREE.Vector3(-29.5, wy, -16.9), 0.62);
    addSagWire(new THREE.Vector3(4.4, wy, -11.55), new THREE.Vector3(15.5, wy, -16.9), 0.56);
    addSagWire(new THREE.Vector3(15.5, wy, -16.9), new THREE.Vector3(29.5, wy, -16.9), 0.62);
    addSagWire(new THREE.Vector3(-15.5, wy, -16.9), new THREE.Vector3(-18.8, wy, -26.5), 0.48);
    addSagWire(new THREE.Vector3(15.5, wy, -16.9), new THREE.Vector3(18.8, wy, -26.5), 0.48);
  }

  // Stacked Poly Haven bottle crates with 3D glass beer bottles tucked inside!
  const bottleGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 0.22, 10));
  const crateSpecs: readonly [number, number, number, number, boolean][] = [
    [-4.7, 0.17, -3.55, 0.18, true],
    [-4.72, 0.47, -3.53, -0.08, false],
    [-4.35, 0.17, -3.82, 0.42, true],
    [4.68, 0.17, -5.55, -0.24, false],
    [4.7, 0.47, -5.52, 0.12, true],
  ];
  for (const [cx, cy, cz, ry, isBlue] of crateSpecs) {
    const crate = new THREE.Mesh(heroGeos.alley_crate, isBlue ? crateBlueMat : crateAmberMat);
    crate.position.set(cx, cy, cz);
    crate.rotation.y = ry;
    crate.castShadow = true;
    crate.receiveShadow = true;
    streetGroup.add(crate);
    if (cy > 0.35) {
      for (const bx of [-0.08, 0.0, 0.08]) {
        for (const bz of [-0.06, 0.06]) {
          const btl = new THREE.Mesh(bottleGeo, bottleGlassMat);
          btl.position.set(cx + bx, cy + 0.16, cz + bz);
          streetGroup.add(btl);
        }
      }
    }
  }

  // Parked Japanese City Bicycles (`ママチャリ`) + Reflective Orange Traffic Cones
  const bikeFrameMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#22526e',
      roughness: 0.28,
      metalness: 0.65,
      clearcoat: 0.85,
    }),
  );
  const bikeTireMat = track(new THREE.MeshStandardMaterial({ color: '#181a1e', roughness: 0.88 }));
  const bike1 = buildJapaneseBicycle(bikeFrameMat, bikeTireMat, galvSteelMat, darkSteelMat, track);
  bike1.position.set(4.52, 0.17, -4.35);
  bike1.rotation.set(0.08, -1.32, 0);
  streetGroup.add(bike1);

  const bike2 = buildJapaneseBicycle(bikeFrameMat, bikeTireMat, galvSteelMat, darkSteelMat, track);
  bike2.position.set(-4.58, 0.17, -12.6);
  bike2.rotation.set(-0.07, 1.48, 0);
  streetGroup.add(bike2);

  const coneGeo = track(new THREE.ConeGeometry(0.14, 0.56, 16));
  const coneBaseGeo = track(new THREE.BoxGeometry(0.32, 0.035, 0.32));
  const coneBandGeo = track(new THREE.CylinderGeometry(0.075, 0.095, 0.1, 16));
  const coneMat = track(
    new THREE.MeshStandardMaterial({ color: '#e8481c', roughness: 0.42, metalness: 0.05 }),
  );
  const reflBandMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f2f6fa',
      emissive: '#cce4ff',
      emissiveIntensity: 0.35,
      roughness: 0.25,
    }),
  );
  for (const [kx, kz] of [
    [-3.55, -2.65],
    [3.52, -7.85],
  ] as const) {
    const cg = new THREE.Group();
    cg.position.set(kx, 0.0, kz);
    const cb = new THREE.Mesh(coneBaseGeo, darkSteelMat);
    cb.position.y = 0.018;
    cg.add(cb);
    const cc = new THREE.Mesh(coneGeo, coneMat);
    cc.position.y = 0.29;
    cg.add(cc);
    const band = new THREE.Mesh(coneBandGeo, reflBandMat);
    band.position.y = 0.34;
    cg.add(band);
    streetGroup.add(cg);
  }
}
