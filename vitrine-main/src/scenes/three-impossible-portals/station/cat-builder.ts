import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';
import {
  createCatFurMaterial,
  createSolidCatEarGeometry,
  createWatertightLoft,
} from './cat-geometry';

export interface DetailedCatHandle {
  group: THREE.Group;
  headGroup: THREE.Group;
  tailPivot: THREE.Group;
  update: (simTime: number) => void;
}

export function buildDetailedStationCat(track: TrackDisposable): DetailedCatHandle {
  const group = new THREE.Group();
  group.name = 'DetailedStationCat';

  const torsoFurMat = createCatFurMaterial('torso', track);
  const limbFurMat = createCatFurMaterial('limb', track);
  const headFurMat = createCatFurMaterial('head', track);
  const earFurMat = createCatFurMaterial('ear', track);
  const tailFurMat = createCatFurMaterial('tail', track);

  const creamFurMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b8a993',
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const noseMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#883c3c',
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.75,
      clearcoatRoughness: 0.18,
    }),
  );

  // Expressive glossy amber-emerald feline eye materials (high contrast, crisp dark eyeliner & slit pupils!)
  const eyeSocketMat = track(new THREE.MeshStandardMaterial({ color: '#0a0706', roughness: 0.55 }));
  const eyeIrisMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#859624',
      emissive: '#1e2604',
      emissiveIntensity: 0.14,
      roughness: 0.05,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const pupilMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#030304',
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );
  const eyeHighlightMat = track(new THREE.MeshBasicMaterial({ color: '#eef4ff' }));

  const whiskerMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ece5d8',
      roughness: 0.48,
      transparent: true,
      opacity: 0.54,
    }),
  );
  const collarMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b81f24',
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  const brassBellMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#dfb24a',
      roughness: 0.22,
      metalness: 0.92,
      clearcoat: 0.6,
    }),
  );

  // 1. Sculpted Seated Feline Torso (smooth plump haunches rising to proud chest & neck!)
  const torsoGeo = track(
    createWatertightLoft(
      [
        { cx: 0, cy: 0.004, cz: -0.02, rx: 0.088, ry: 0.01, rz: 0.11, flatBottom: 1 },
        { cx: 0, cy: 0.038, cz: -0.022, rx: 0.108, ry: 0.032, rz: 0.132, flatBottom: 0.6 },
        { cx: 0, cy: 0.095, cz: -0.028, rx: 0.114, ry: 0.042, rz: 0.134 },
        { cx: 0, cy: 0.162, cz: -0.018, rx: 0.102, ry: 0.04, rz: 0.114 },
        { cx: 0, cy: 0.228, cz: 0.004, rx: 0.086, ry: 0.036, rz: 0.095 },
        { cx: 0, cy: 0.282, cz: 0.024, rx: 0.072, ry: 0.03, rz: 0.078 },
        { cx: 0, cy: 0.328, cz: 0.038, rx: 0.056, ry: 0.022, rz: 0.058 },
        { cx: 0, cy: 0.354, cz: 0.044, rx: 0.046, ry: 0.016, rz: 0.048 },
      ],
      40,
    ),
  );
  const torso = new THREE.Mesh(torsoGeo, torsoFurMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  // 2. Sculpted Tucked Hind Haunches (left & right rounded thighs)
  const haunchGeo = track(new THREE.SphereGeometry(0.084, 30, 24));
  for (const side of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, limbFurMat);
    haunch.position.set(side * 0.068, 0.076, -0.055);
    haunch.scale.set(0.76, 1.05, 1.24);
    haunch.rotation.set(0.18, side * 0.22, 0);
    haunch.castShadow = true;
    haunch.receiveShadow = true;
    group.add(haunch);
  }

  // 3. Sculpted Front Legs & Separated Rounded White-Mitten Paws with Individual Toes!
  const legCurveGeo = (side: number) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.054, 0.245, 0.058),
      new THREE.Vector3(side * 0.048, 0.155, 0.082),
      new THREE.Vector3(side * 0.042, 0.065, 0.092),
      new THREE.Vector3(side * 0.04, 0.022, 0.104),
    ]);
    return track(new THREE.TubeGeometry(curve, 24, 0.029, 20, false));
  };

  const shoulderGeo = track(new THREE.SphereGeometry(0.036, 20, 16));
  const pawBaseGeo = track(new THREE.SphereGeometry(0.032, 24, 18));
  const toeGeo = track(new THREE.SphereGeometry(0.013, 14, 12));

  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(shoulderGeo, limbFurMat);
    shoulder.position.set(side * 0.054, 0.242, 0.056);
    shoulder.scale.set(0.9, 1.15, 1.05);
    group.add(shoulder);

    const leg = new THREE.Mesh(legCurveGeo(side), limbFurMat);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);

    const paw = new THREE.Mesh(pawBaseGeo, creamFurMat);
    paw.position.set(side * 0.041, 0.019, 0.114);
    paw.scale.set(0.95, 0.62, 1.28);
    paw.castShadow = true;
    paw.receiveShadow = true;
    group.add(paw);

    for (let ti = 0; ti < 4; ti++) {
      const tf = (ti - 1.5) * 0.013;
      const toe = new THREE.Mesh(toeGeo, creamFurMat);
      toe.position.set(side * 0.041 + tf, 0.013, 0.144 - Math.abs(tf) * 0.25);
      toe.scale.set(0.85, 0.78, 1.25);
      group.add(toe);
    }
  }

  // 4. Traditional Japanese Red Chirimen Collar & Gleaming Brass Suzu Bell!
  const collarTorus = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.057, 0.011, 16, 36)),
    collarMat,
  );
  collarTorus.position.set(0, 0.318, 0.044);
  collarTorus.rotation.x = Math.PI / 2 + 0.22;
  collarTorus.castShadow = true;
  group.add(collarTorus);

  const bellRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.008, 0.0022, 10, 18)),
    brassBellMat,
  );
  bellRing.position.set(0, 0.302, 0.104);
  group.add(bellRing);

  const bellSphere = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 22, 18)), brassBellMat);
  bellSphere.position.set(0, 0.285, 0.108);
  bellSphere.castShadow = true;
  group.add(bellSphere);

  const bellBand = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.0162, 0.0018, 8, 22)),
    brassBellMat,
  );
  bellBand.position.copy(bellSphere.position);
  bellBand.rotation.x = Math.PI / 2;
  group.add(bellBand);

  // 5. Sculpted Expressive Feline Head Assembly
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.376, 0.054);
  group.add(headGroup);

  const skullGeo = track(new THREE.SphereGeometry(0.082, 40, 32));
  const skullPos = skullGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < skullPos.count; i++) {
    let x = skullPos.getX(i);
    let y = skullPos.getY(i);
    let z = skullPos.getZ(i);
    // Plush cheeks below midline, gentle brow ridge, softly tapered feline nose bridge
    const cheekSwell = Math.exp(-((y + 0.012) ** 2) * 320) * (1 + Math.max(0, z) * 3.2) * 0.13;
    const bridgeForward =
      Math.exp(-(x * x) * 900) * Math.exp(-((y + 0.006) ** 2) * 600) * Math.max(0, z) * 0.18;
    x *= 1.08 + cheekSwell;
    y *= 0.91;
    z = z * 1.02 + bridgeForward;
    if (y > 0.045) y = 0.045 + (y - 0.045) * 0.72;
    skullPos.setXYZ(i, x, y, z);
  }
  skullGeo.computeVertexNormals();
  const skull = new THREE.Mesh(skullGeo, headFurMat);
  skull.castShadow = true;
  skull.receiveShadow = true;
  headGroup.add(skull);

  // Plush paired whisker-pad muzzle puffs & soft chin (`:3` feline muzzle)
  const muzzlePadGeo = track(new THREE.SphereGeometry(0.025, 22, 16));
  for (const side of [-1, 1]) {
    const pad = new THREE.Mesh(muzzlePadGeo, creamFurMat);
    pad.position.set(side * 0.0175, -0.021, 0.075);
    pad.scale.set(1.06, 0.84, 0.92);
    headGroup.add(pad);
  }
  const chin = new THREE.Mesh(track(new THREE.SphereGeometry(0.019, 18, 14)), creamFurMat);
  chin.position.set(0, -0.04, 0.069);
  chin.scale.set(1.12, 0.72, 0.88);
  headGroup.add(chin);

  // Sculpted triangular dark-rose feline nose leather + delicate dark philtrum & `:3` mouth curve
  const noseGeo = track(new THREE.SphereGeometry(0.0115, 18, 14));
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.007, 0.098);
  nose.scale.set(1.24, 0.78, 0.76);
  headGroup.add(nose);

  const philtrumCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.014, 0.098),
    new THREE.Vector3(0, -0.026, 0.096),
  ]);
  headGroup.add(
    new THREE.Mesh(track(new THREE.TubeGeometry(philtrumCurve, 6, 0.0018, 6, false)), eyeSocketMat),
  );
  for (const side of [-1, 1]) {
    const mouthCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.026, 0.096),
      new THREE.Vector3(side * 0.011, -0.032, 0.093),
      new THREE.Vector3(side * 0.022, -0.028, 0.088),
    ]);
    headGroup.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(mouthCurve, 8, 0.0016, 6, false)), eyeSocketMat),
    );
  }

  // 100% Watertight Solid Triangular Feline Ears (seamlessly shaded blush-pink inner concha + ear tufts!)
  const tuftGeo = track(new THREE.ConeGeometry(0.0045, 0.022, 8));
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.046, 0.047, 0.004);
    earPivot.rotation.set(0.14, side * 0.24, -side * 0.24);

    const earShell = new THREE.Mesh(track(createSolidCatEarGeometry(side > 0)), earFurMat);
    earShell.castShadow = true;
    earShell.receiveShadow = true;
    earPivot.add(earShell);

    // 3 delicate cream inner-ear fluff tufts tucked cleanly at the lower anterior margin
    for (let ti = 0; ti < 3; ti++) {
      const tuft = new THREE.Mesh(tuftGeo, creamFurMat);
      tuft.position.set(side * (-0.014 + ti * 0.005), 0.016 + ti * 0.008, 0.013);
      tuft.rotation.set(0.45, 0, -side * (0.65 - ti * 0.14));
      earPivot.add(tuft);
    }

    headGroup.add(earPivot);
  }

  // Expressive Almond-Shaped Amber-Emerald Feline Eyes seated cleanly into front skull sockets!
  const eyelidGeo = track(new THREE.TorusGeometry(0.0156, 0.0025, 14, 32));
  const eyeBallGeo = track(new THREE.SphereGeometry(0.0152, 28, 22));
  const pupilGeo = track(new THREE.SphereGeometry(0.0106, 18, 14));
  const catchlightGeo = track(new THREE.SphereGeometry(0.0025, 12, 10));

  for (const side of [-1, 1]) {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * 0.031, 0.011, 0.072);
    // Subtle natural feline almond slant (outer corner gently lifted!)
    eyeGrp.rotation.set(-0.04, side * 0.32, side * 0.14);
    eyeGrp.scale.set(1.12, 0.88, 0.92);

    const rim = new THREE.Mesh(eyelidGeo, eyeSocketMat);
    rim.position.z = 0.004;
    eyeGrp.add(rim);

    const iris = new THREE.Mesh(eyeBallGeo, eyeIrisMat);
    iris.scale.set(1.0, 1.0, 0.74);
    eyeGrp.add(iris);

    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(0, 0, 0.0086);
    pupil.scale.set(0.42, 1.12, 0.5);
    eyeGrp.add(pupil);

    const glint = new THREE.Mesh(catchlightGeo, eyeHighlightMat);
    glint.position.set(side * -0.0042, 0.0052, 0.0138);
    eyeGrp.add(glint);

    headGroup.add(eyeGrp);
  }

  // 12 Delicate Curved Translucent Whiskers (6 per cheek, fine tapered feline silhouette!)
  for (const side of [-1, 1]) {
    for (let wi = 0; wi < 3; wi++) {
      const yOff = -0.016 - wi * 0.006;
      const spread = (wi - 1) * 0.016;
      const wCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.023, yOff, 0.081),
        new THREE.Vector3(side * 0.058, yOff + 0.002 + spread * 0.28, 0.084),
        new THREE.Vector3(side * 0.094, yOff - 0.009 + spread * 0.65, 0.072),
      ]);
      const wGeo = track(new THREE.TubeGeometry(wCurve, 16, 0.00068, 8, false));
      headGroup.add(new THREE.Mesh(wGeo, whiskerMat));
    }
  }

  // 6. Curled Fluffy Animated Ringed Tail Wrapping Around Right Haunch & Front Paws!
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0.018, 0.038, -0.125);
  group.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.095, -0.01, -0.042),
    new THREE.Vector3(0.142, -0.014, 0.045),
    new THREE.Vector3(0.122, -0.012, 0.148),
    new THREE.Vector3(0.064, -0.004, 0.188),
    new THREE.Vector3(0.016, 0.014, 0.194),
  ]);
  const tailGeo = track(new THREE.TubeGeometry(tailCurve, 44, 0.024, 18, false));
  const tailPos = tailGeo.attributes.position as THREE.BufferAttribute;
  const tCenter = new THREE.Vector3();
  const tailPoints = 45;
  const tailRad = 19;
  for (let i = 0; i < tailPoints; i++) {
    const t = i / (tailPoints - 1);
    tailCurve.getPointAt(t, tCenter);
    const scaleR = 1.0 - t * 0.24 + Math.sin(t * Math.PI) * 0.12;
    for (let j = 0; j < tailRad; j++) {
      const idx = i * tailRad + j;
      if (idx >= tailPos.count) continue;
      const vx = tailPos.getX(idx) - tCenter.x;
      const vy = tailPos.getY(idx) - tCenter.y;
      const vz = tailPos.getZ(idx) - tCenter.z;
      tailPos.setXYZ(
        idx,
        tCenter.x + vx * scaleR,
        tCenter.y + vy * scaleR,
        tCenter.z + vz * scaleR,
      );
    }
  }
  tailGeo.computeVertexNormals();
  const tailMesh = new THREE.Mesh(tailGeo, tailFurMat);
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  tailPivot.add(tailMesh);

  const tailTipCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.019, 16, 14)), creamFurMat);
  tailTipCap.position.set(0.016, 0.014, 0.194);
  tailTipCap.castShadow = true;
  tailPivot.add(tailTipCap);

  return {
    group,
    headGroup,
    tailPivot,
    update(simTime: number) {
      const breathe = 1.0 + Math.sin(simTime * 2.15) * 0.016;
      torso.scale.set(1.0 + Math.sin(simTime * 2.15) * 0.008, breathe, 1.0);
      headGroup.rotation.y = Math.sin(simTime * 0.48) * 0.26 + Math.sin(simTime * 0.19) * 0.12;
      headGroup.rotation.z = Math.sin(simTime * 0.62 + 0.8) * 0.065;
      headGroup.rotation.x = Math.sin(simTime * 0.35) * 0.05;
      tailPivot.rotation.y = Math.sin(simTime * 1.15) * 0.085;
      tailPivot.rotation.x = Math.cos(simTime * 0.9) * 0.03;
    },
  };
}
