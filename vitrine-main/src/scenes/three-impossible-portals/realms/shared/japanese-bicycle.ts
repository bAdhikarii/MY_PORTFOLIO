import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';

export function buildJapaneseBicycle(
  frameMat: THREE.Material,
  tireMat: THREE.Material,
  chromeMat: THREE.Material,
  darkMat: THREE.Material,
  track: TrackDisposable,
): THREE.Group {
  const g = new THREE.Group();
  const wheelGeo = track(new THREE.TorusGeometry(0.32, 0.026, 12, 28));
  const rimGeo = track(new THREE.TorusGeometry(0.285, 0.012, 10, 28));
  const hubGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 0.09, 12));
  hubGeo.rotateX(Math.PI / 2);
  const spokeGeo = track(new THREE.CylinderGeometry(0.003, 0.003, 0.56, 6));

  for (const wx of [-0.52, 0.52]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.34, 0);
    wg.add(new THREE.Mesh(wheelGeo, tireMat));
    wg.add(new THREE.Mesh(rimGeo, chromeMat));
    wg.add(new THREE.Mesh(hubGeo, chromeMat));
    for (let si = 0; si < 6; si++) {
      const sp = new THREE.Mesh(spokeGeo, chromeMat);
      sp.rotation.z = (si / 6) * Math.PI;
      wg.add(sp);
    }
    g.add(wg);
  }

  // Tubular steel step-through frame
  const addTube = (p1: THREE.Vector3, p2: THREE.Vector3, r: number, mat: THREE.Material) => {
    const dir = p2.clone().sub(p1);
    const len = dir.length();
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(r, r, len, 10)), mat);
    m.position.copy(p1).add(p2).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(m);
  };
  const bb = new THREE.Vector3(-0.06, 0.31, 0);
  const seatTop = new THREE.Vector3(-0.18, 0.78, 0);
  const headBot = new THREE.Vector3(0.36, 0.62, 0);
  const headTop = new THREE.Vector3(0.32, 0.94, 0);
  const rearHub = new THREE.Vector3(-0.52, 0.34, 0);
  const frontHub = new THREE.Vector3(0.52, 0.34, 0);

  addTube(bb, seatTop, 0.017, frameMat);
  addTube(bb, headBot, 0.017, frameMat);
  addTube(seatTop, rearHub, 0.013, frameMat);
  addTube(bb, rearHub, 0.013, frameMat);
  addTube(headBot, headTop, 0.018, frameMat);
  addTube(headBot, frontHub, 0.014, frameMat);

  // Curved handlebars & grips
  const barCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.24, 0.96, -0.24),
    new THREE.Vector3(0.32, 0.95, -0.1),
    new THREE.Vector3(0.32, 0.95, 0.1),
    new THREE.Vector3(0.24, 0.96, 0.24),
  ]);
  g.add(new THREE.Mesh(track(new THREE.TubeGeometry(barCurve, 18, 0.012, 8, false)), chromeMat));

  // Saddle & front wire shopping basket
  const saddle = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.055, 0.15)), darkMat);
  saddle.position.set(-0.2, 0.84, 0);
  g.add(saddle);

  const basket = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.22, 0.3)), chromeMat);
  basket.position.set(0.46, 0.78, 0);
  g.add(basket);
  const basketIn = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.2, 0.27)), darkMat);
  basketIn.position.set(0.46, 0.8, 0);
  g.add(basketIn);

  return g;
}
