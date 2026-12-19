import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';
import { createJapaneseLicensePlateTexture, createPoliceCrestTexture } from './police-car-geometry';
import type { PoliceCarMaterials } from './police-car-materials';

export function addPoliceCarFasciaAndWheels(
  group: THREE.Group,
  mats: PoliceCarMaterials,
  track: TrackDisposable,
  frontAxleZ: number,
  rearAxleZ: number,
  wheelY: number,
  wheelTrackX: number,
): void {
  const {
    blackGlossMat,
    matteTrimMat,
    chromeMat,
    alloyMat,
    tireRubberMat,
    brakeDiscMat,
    headlightMat,
    drlAccentMat,
    amberTurnMat,
    taillightMat,
    reverseLampMat,
  } = mats;

  // =========================================================================
  // 6. Front Fascia: Chrome Grille, Gold Japanese Police Emblem, LED Headlights,
  //    Lower Air-Dam, Fog Lights & Japanese License Plate ("品川 800 さ 11-00")
  // =========================================================================
  // Recessed gloss-black front grille housing
  const grilleRecess = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.76, 0.22, 0.06)),
    blackGlossMat,
  );
  grilleRecess.position.set(0, 0.61, 2.205);
  group.add(grilleRecess);

  // Chrome surround frame + horizontal Crown-style slats
  const grilleTopBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.022, 0.068)), chromeMat);
  grilleTopBar.position.set(0, 0.72, 2.21);
  group.add(grilleTopBar);
  const grilleBotBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.74, 0.02, 0.068)), chromeMat);
  grilleBotBar.position.set(0, 0.505, 2.21);
  group.add(grilleBotBar);
  for (const gy of [0.56, 0.615, 0.668]) {
    const slat = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.012, 0.065)), chromeMat);
    slat.position.set(0, gy, 2.215);
    group.add(slat);
  }

  // Iconic Gold Japanese Police Sunburst Crest ("旭日章") centered on the front grille!
  const crestTex = track(createPoliceCrestTexture());
  const crestMat = track(
    new THREE.MeshStandardMaterial({
      map: crestTex,
      transparent: true,
      roughness: 0.22,
      metalness: 0.82,
      emissive: '#6e4c0e',
      emissiveIntensity: 0.35,
    }),
  );
  const crestBacking = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.088, 0.092, 0.022, 20)),
    chromeMat,
  );
  crestBacking.rotation.x = Math.PI / 2;
  crestBacking.position.set(0, 0.625, 2.24);
  group.add(crestBacking);
  const crestFace = new THREE.Mesh(track(new THREE.CircleGeometry(0.095, 20)), crestMat);
  crestFace.position.set(0, 0.625, 2.254);
  crestFace.renderOrder = 4;
  group.add(crestFace);

  // Lower front air-dam intake + chrome chin accent + recessed fog lamp pods
  const airDam = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.13, 0.06)), matteTrimMat);
  airDam.position.set(0, 0.34, 2.21);
  group.add(airDam);

  // Dual-projector swept LED headlights + DRL strips + amber corner turn signals + fog lamps
  const plateTex = track(createJapaneseLicensePlateTexture());
  const plateMat = track(
    new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.36,
      metalness: 0.18,
    }),
  );
  const frontPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.165, 0.018)), plateMat);
  frontPlate.position.set(0, 0.435, 2.248);
  group.add(frontPlate);

  for (const side of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * 0.57, 0.645, 2.185);
    hlGroup.rotation.y = side * 0.17;

    // Dark recessed headlight housing
    const hlHousing = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.34, 0.125, 0.08)),
      blackGlossMat,
    );
    hlGroup.add(hlHousing);

    // Twin crisp warm-white LED projector lenses
    for (const px of [-0.065, 0.055]) {
      const proj = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.042, 0.046, 0.025, 16)),
        headlightMat,
      );
      proj.rotation.x = Math.PI / 2;
      proj.position.set(px, 0.005, 0.038);
      hlGroup.add(proj);
    }

    // Crisp lower L-shaped LED daytime running light accent
    const drl = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.018, 0.02)), drlAccentMat);
    drl.position.set(0, -0.048, 0.042);
    hlGroup.add(drl);

    // Outer amber corner turn indicator
    const turn = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.075, 0.024)), amberTurnMat);
    turn.position.set(side * 0.145, 0.01, 0.032);
    hlGroup.add(turn);

    group.add(hlGroup);

    // Lower bumper fog light bezel & warm lamp
    const fogPod = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.036, 0.04, 0.022, 14)),
      headlightMat,
    );
    fogPod.rotation.x = Math.PI / 2;
    fogPod.position.set(side * 0.62, 0.365, 2.205);
    group.add(fogPod);
  }

  // =========================================================================
  // 7. Rear Fascia: Ruby-Red LED Taillights, Chrome Garnish, Plate & Dual Exhausts
  // =========================================================================
  const rearChromeBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.024, 0.035)), chromeMat);
  rearChromeBar.position.set(0, 0.725, -2.238);
  group.add(rearChromeBar);

  const rearPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.33, 0.165, 0.018)), plateMat);
  rearPlate.position.set(0, 0.61, -2.248);
  rearPlate.rotation.y = Math.PI;
  group.add(rearPlate);

  // Lower rear diffuser + twin chrome exhaust tailpipes
  const rearDiffuser = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.24, 0.095, 0.05)),
    matteTrimMat,
  );
  rearDiffuser.position.set(0, 0.28, -2.2);
  group.add(rearDiffuser);

  const exhaustGeo = track(new THREE.CylinderGeometry(0.038, 0.04, 0.14, 16));
  exhaustGeo.rotateX(Math.PI / 2);
  const exhaustBoreGeo = track(new THREE.CylinderGeometry(0.029, 0.029, 0.03, 14));
  exhaustBoreGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1]) {
    // Wrap-around Japanese sedan ruby-red LED taillight cluster
    const tlGroup = new THREE.Group();
    tlGroup.position.set(side * 0.56, 0.73, -2.205);
    tlGroup.rotation.y = side * -0.14;

    const tlMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.125, 0.065)), taillightMat);
    tlGroup.add(tlMain);

    const revLamp = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.038, 0.072)),
      reverseLampMat,
    );
    revLamp.position.set(-side * 0.085, -0.02, -0.004);
    tlGroup.add(revLamp);

    group.add(tlGroup);

    // Lower bumper red reflector strip
    const refl = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.026, 0.024)), taillightMat);
    refl.position.set(side * 0.58, 0.39, -2.22);
    group.add(refl);

    // Chrome exhaust tailpipe with dark inner bore
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.position.set(side * 0.46, 0.26, -2.21);
    group.add(pipe);
    const bore = new THREE.Mesh(exhaustBoreGeo, matteTrimMat);
    bore.position.set(side * 0.46, 0.26, -2.275);
    group.add(bore);
  }

  // =========================================================================
  // 8. 4 Detailed Spoked Alloy Wheels + Rounded Tires + Brake Rotors & Calipers
  // =========================================================================
  const tireTreadGeo = track(new THREE.CylinderGeometry(0.328, 0.328, 0.165, 32));
  tireTreadGeo.rotateZ(Math.PI / 2);
  const tireShoulderGeo = track(new THREE.TorusGeometry(0.275, 0.055, 14, 32));
  tireShoulderGeo.rotateY(Math.PI / 2);
  const rimBarrelGeo = track(new THREE.CylinderGeometry(0.215, 0.215, 0.195, 28));
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimLipGeo = track(new THREE.TorusGeometry(0.215, 0.016, 12, 28));
  rimLipGeo.rotateY(Math.PI / 2);
  const hubCapGeo = track(new THREE.CylinderGeometry(0.056, 0.062, 0.04, 16));
  hubCapGeo.rotateZ(Math.PI / 2);
  const spokeGeo = track(new THREE.BoxGeometry(0.022, 0.175, 0.022));
  const lugGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.024, 8));
  lugGeo.rotateZ(Math.PI / 2);
  const rotorGeo = track(new THREE.CylinderGeometry(0.165, 0.165, 0.022, 24));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.055, 0.115, 0.075));

  for (const side of [-1, 1]) {
    for (const az of [frontAxleZ, rearAxleZ]) {
      const wg = new THREE.Group();
      wg.position.set(side * wheelTrackX, wheelY, az);

      // Rounded rubber tire (tread barrel + dual curved torus sidewalls)
      const tread = new THREE.Mesh(tireTreadGeo, tireRubberMat);
      tread.castShadow = true;
      wg.add(tread);
      for (const sx of [-0.052, 0.052]) {
        const sh = new THREE.Mesh(tireShoulderGeo, tireRubberMat);
        sh.position.x = sx;
        wg.add(sh);
      }

      // Recessed alloy rim barrel + bright outer lip
      const barrel = new THREE.Mesh(rimBarrelGeo, matteTrimMat);
      wg.add(barrel);
      const lip = new THREE.Mesh(rimLipGeo, alloyMat);
      lip.position.x = side * 0.095;
      wg.add(lip);

      // Ventilated steel brake disc rotor + brake caliper inside rim
      const rotor = new THREE.Mesh(rotorGeo, brakeDiscMat);
      rotor.position.x = side * 0.025;
      wg.add(rotor);
      const caliper = new THREE.Mesh(caliperGeo, matteTrimMat);
      caliper.position.set(side * 0.032, 0.02, az > 0 ? -0.11 : 0.11);
      wg.add(caliper);

      // Center alloy hub cap
      const hub = new THREE.Mesh(hubCapGeo, alloyMat);
      hub.position.x = side * 0.09;
      wg.add(hub);

      // 5 twin-spokes (10 sculpted metallic spokes in V-pairs) + 5 chrome lug nuts
      for (let i = 0; i < 5; i++) {
        const baseAngle = (i / 5) * Math.PI * 2;
        for (const spread of [-0.14, 0.14]) {
          const ang = baseAngle + spread;
          const sp = new THREE.Mesh(spokeGeo, alloyMat);
          sp.position.set(side * 0.088, Math.cos(ang) * 0.125, Math.sin(ang) * 0.125);
          sp.rotation.x = -ang;
          wg.add(sp);
        }
        const lug = new THREE.Mesh(lugGeo, chromeMat);
        lug.position.set(side * 0.104, Math.cos(baseAngle) * 0.036, Math.sin(baseAngle) * 0.036);
        wg.add(lug);
      }

      group.add(wg);
    }
  }
}
