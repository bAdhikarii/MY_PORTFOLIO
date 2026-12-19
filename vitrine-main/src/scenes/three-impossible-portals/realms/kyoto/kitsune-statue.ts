import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';

export function buildKitsuneGuardianStatue(
  stoneMat: THREE.Material,
  bibMat: THREE.Material,
  track: TrackDisposable,
): THREE.Group {
  const g = new THREE.Group();
  // Tiered beveled mossy granite plinth
  const base1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.22, 0.82)), stoneMat);
  base1.position.y = 0.11;
  g.add(base1);
  const base2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.42, 0.64)), stoneMat);
  base2.position.y = 0.43;
  g.add(base2);
  const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 0.08, 0.72)), stoneMat);
  cap.position.y = 0.68;
  g.add(cap);

  // Sculpted seated granite fox torso (smooth Lathe profile) + tucked haunches + forelegs
  const foxTorsoProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.165, 0.04),
    new THREE.Vector2(0.155, 0.14),
    new THREE.Vector2(0.132, 0.28),
    new THREE.Vector2(0.105, 0.4),
    new THREE.Vector2(0.072, 0.48),
    new THREE.Vector2(0.01, 0.5),
  ];
  const body = new THREE.Mesh(track(new THREE.LatheGeometry(foxTorsoProfile, 28)), stoneMat);
  body.position.set(0, 0.72, -0.02);
  body.rotation.x = 0.12;
  body.scale.set(0.92, 1.0, 1.12);
  g.add(body);

  const haunchGeo = track(new THREE.SphereGeometry(0.11, 20, 16));
  const legGeo = track(new THREE.CylinderGeometry(0.036, 0.028, 0.36, 14));
  const pawGeo = track(new THREE.SphereGeometry(0.038, 14, 12));
  for (const s of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, stoneMat);
    haunch.position.set(s * 0.095, 0.83, -0.06);
    haunch.scale.set(0.75, 1.05, 1.25);
    g.add(haunch);
    const leg = new THREE.Mesh(legGeo, stoneMat);
    leg.position.set(s * 0.058, 0.9, 0.1);
    leg.rotation.x = -0.08;
    g.add(leg);
    const paw = new THREE.Mesh(pawGeo, stoneMat);
    paw.position.set(s * 0.058, 0.74, 0.14);
    paw.scale.set(0.9, 0.6, 1.3);
    g.add(paw);
  }

  // Sculpted alert fox head, slender tapered muzzle, pointed tall ears
  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.112, 24, 18)), stoneMat);
  head.position.set(0, 1.24, 0.05);
  head.scale.set(0.9, 0.92, 1.15);
  g.add(head);
  const snout = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.064, 0.19, 18)), stoneMat);
  snout.rotation.x = Math.PI / 2 + 0.12;
  snout.position.set(0, 1.21, 0.175);
  g.add(snout);

  const earGeo = track(new THREE.ConeGeometry(0.044, 0.175, 16));
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, stoneMat);
    ear.position.set(s * 0.056, 1.385, 0.02);
    ear.rotation.set(0.08, s * 0.15, -s * 0.16);
    g.add(ear);
  }

  // Sweeping flame-tapered carved fox tail arching behind haunch
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.8, -0.14),
    new THREE.Vector3(0, 1.04, -0.29),
    new THREE.Vector3(0, 1.34, -0.23),
    new THREE.Vector3(0, 1.52, -0.13),
  ]);
  const tailGeo = track(new THREE.TubeGeometry(tailCurve, 28, 0.072, 16, false));
  const tPos = tailGeo.attributes.position as THREE.BufferAttribute;
  const tc = new THREE.Vector3();
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    tailCurve.getPointAt(t, tc);
    const rScale = Math.sin(t * Math.PI * 0.88 + 0.15) * (1.15 - t * 0.45);
    for (let j = 0; j <= 16; j++) {
      const idx = i * 17 + j;
      if (idx >= tPos.count) continue;
      tPos.setXYZ(
        idx,
        tc.x + (tPos.getX(idx) - tc.x) * rScale,
        tc.y + (tPos.getY(idx) - tc.y) * rScale,
        tc.z + (tPos.getZ(idx) - tc.z) * rScale,
      );
    }
  }
  tailGeo.computeVertexNormals();
  g.add(new THREE.Mesh(tailGeo, stoneMat));

  // Traditional sacred vermilion votive bib (`よだれかけ`) tied around neck!
  const bib = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.145, 0.25, 20, 1, true, -0.82, 1.64)),
    bibMat,
  );
  bib.rotation.x = Math.PI;
  bib.position.set(0, 1.06, 0.065);
  g.add(bib);

  return g;
}
