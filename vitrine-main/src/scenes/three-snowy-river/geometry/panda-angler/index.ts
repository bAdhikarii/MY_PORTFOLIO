import * as THREE from 'three/webgpu';
import {
  createFurryLimbGeometry,
  createOpenFrontStrawCapeTier,
  createOrganicLoft,
  createSculptedPandaHeadGeometry,
  type PandaDisposableBag,
} from './loft-geometry';
import { createPandaAnglerMaterials } from './materials';

export type { PandaDisposableBag };

/**
 * Builds the seated giant panda angler wearing a woven bamboo conical hat and layered straw rain
 * cloak, grounded on the bow bench with paws aligned to the bamboo rod grip positions.
 */
export function buildGiantPandaAngler(
  materials: {
    strawCloak: THREE.Material;
    bambooHat: THREE.Material;
    darkTrimWood: THREE.Material;
    ropeHemp: THREE.Material;
  },
  rodLowerGripLocal: THREE.Vector3,
  rodUpperGripLocal: THREE.Vector3,
  benchTopOffsetY: number,
  disposables: PandaDisposableBag,
): THREE.Group {
  const panda = new THREE.Group();
  panda.name = 'giant-panda-angler';

  const { whiteFurMat, blackFurMat, eyeGlossMat, eyeGlintMat, noseMat, pawPadMat } =
    createPandaAnglerMaterials(disposables);

  // Torso bottom sits at y = -0.006 so it presses into the woven straw cushion on top of bowBench.
  const torsoGeo = disposables.track(
    createOrganicLoft(
      [
        { cx: -0.005, cy: -0.006, cz: 0, rx: 0.118, rz: 0.132, bellyBulge: 0.014 },
        { cx: 0.0, cy: 0.042, cz: 0, rx: 0.134, rz: 0.148, bellyBulge: 0.024 },
        { cx: 0.005, cy: 0.098, cz: 0, rx: 0.132, rz: 0.145, bellyBulge: 0.028 },
        { cx: 0.008, cy: 0.155, cz: 0, rx: 0.12, rz: 0.132, bellyBulge: 0.018 },
        { cx: 0.012, cy: 0.21, cz: 0, rx: 0.105, rz: 0.118, bellyBulge: 0.008 },
        { cx: 0.018, cy: 0.258, cz: 0, rx: 0.088, rz: 0.1, bellyBulge: 0.0 },
        { cx: 0.024, cy: 0.292, cz: 0, rx: 0.068, rz: 0.074, bellyBulge: 0.0 },
      ],
      40,
    ),
  );
  const torso = new THREE.Mesh(torsoGeo, whiteFurMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  panda.add(torso);

  const tail = new THREE.Mesh(
    disposables.track(new THREE.SphereGeometry(0.032, 18, 14)),
    whiteFurMat,
  );
  tail.scale.set(0.95, 0.85, 1.05);
  tail.position.set(-0.122, 0.048, 0);
  panda.add(tail);

  const shoulderBandGeo = disposables.track(
    createOrganicLoft(
      [
        { cx: 0.009, cy: 0.188, cz: 0, rx: 0.118, rz: 0.128, bellyBulge: 0.01 },
        { cx: 0.012, cy: 0.228, cz: 0, rx: 0.112, rz: 0.128, bellyBulge: 0.008 },
        { cx: 0.016, cy: 0.264, cz: 0, rx: 0.098, rz: 0.116, bellyBulge: 0.004 },
        { cx: 0.022, cy: 0.288, cz: 0, rx: 0.075, rz: 0.084, bellyBulge: 0.0 },
      ],
      36,
    ),
  );
  const shoulderBand = new THREE.Mesh(shoulderBandGeo, blackFurMat);
  shoulderBand.castShadow = true;
  shoulderBand.receiveShadow = true;
  panda.add(shoulderBand);

  for (const side of [-1, 1]) {
    const shCap = new THREE.Mesh(
      disposables.track(new THREE.SphereGeometry(0.056, 22, 18)),
      blackFurMat,
    );
    shCap.scale.set(1.02, 0.92, 0.95);
    shCap.position.set(0.018, 0.244, side * 0.106);
    shCap.castShadow = true;
    panda.add(shCap);
  }

  const pawSoleY = benchTopOffsetY;
  for (const side of [-1, 1]) {
    const legGeo = disposables.track(
      createFurryLimbGeometry(
        [
          new THREE.Vector3(0.015, 0.048, side * 0.084),
          new THREE.Vector3(0.078, 0.036, side * 0.108),
          new THREE.Vector3(0.132, 0.012, side * 0.118),
          new THREE.Vector3(0.156, pawSoleY + 0.034, side * 0.114),
        ],
        [0.058, 0.056, 0.048, 0.042],
        20,
        18,
      ),
    );
    const leg = new THREE.Mesh(legGeo, blackFurMat);
    leg.castShadow = true;
    leg.receiveShadow = true;
    panda.add(leg);

    const hindPaw = new THREE.Group();
    hindPaw.position.set(0.165, pawSoleY + 0.028, side * 0.116);
    hindPaw.rotation.y = side * -0.18;

    const footBody = new THREE.Mesh(
      disposables.track(new THREE.SphereGeometry(0.042, 22, 16)),
      blackFurMat,
    );
    footBody.scale.set(1.18, 0.68, 0.92);
    footBody.castShadow = true;
    hindPaw.add(footBody);

    const solePad = new THREE.Mesh(
      disposables.track(new THREE.SphereGeometry(0.024, 14, 10)),
      pawPadMat,
    );
    solePad.scale.set(0.55, 0.72, 0.92);
    solePad.position.set(0.032, -0.005, 0);
    hindPaw.add(solePad);

    const toeGeo = disposables.track(new THREE.SphereGeometry(0.0125, 12, 10));
    for (let ti = 0; ti < 4; ti++) {
      const tz = (ti - 1.5) * 0.017;
      const tx = 0.044 - Math.abs(ti - 1.5) * 0.004;
      const toe = new THREE.Mesh(toeGeo, blackFurMat);
      toe.scale.set(1.15, 0.85, 0.9);
      toe.position.set(tx, -0.008, tz);
      hindPaw.add(toe);
    }

    panda.add(hindPaw);
  }

  const leftArmGeo = disposables.track(
    createFurryLimbGeometry(
      [
        new THREE.Vector3(0.018, 0.244, -0.112),
        new THREE.Vector3(0.075, 0.205, -0.132),
        new THREE.Vector3(0.158, 0.212, -0.078),
        rodUpperGripLocal.clone().add(new THREE.Vector3(-0.016, -0.006, -0.016)),
      ],
      [0.05, 0.046, 0.041, 0.034],
      22,
      18,
    ),
  );
  const leftArm = new THREE.Mesh(leftArmGeo, blackFurMat);
  leftArm.castShadow = true;
  leftArm.receiveShadow = true;
  panda.add(leftArm);

  const rightArmGeo = disposables.track(
    createFurryLimbGeometry(
      [
        new THREE.Vector3(0.018, 0.242, 0.112),
        new THREE.Vector3(0.072, 0.195, 0.128),
        new THREE.Vector3(0.138, 0.188, 0.082),
        rodLowerGripLocal.clone().add(new THREE.Vector3(-0.014, -0.006, 0.016)),
      ],
      [0.05, 0.046, 0.04, 0.034],
      22,
      18,
    ),
  );
  const rightArm = new THREE.Mesh(rightArmGeo, blackFurMat);
  rightArm.castShadow = true;
  rightArm.receiveShadow = true;
  panda.add(rightArm);

  const buildPandaGrippingPaw = (gripPos: THREE.Vector3, sideSign: -1 | 1): THREE.Group => {
    const pg = new THREE.Group();
    pg.position.copy(gripPos);

    const palm = new THREE.Mesh(
      disposables.track(new THREE.SphereGeometry(0.031, 18, 14)),
      blackFurMat,
    );
    palm.scale.set(1.02, 0.92, 0.94);
    palm.position.set(-0.008, -0.004, sideSign * 0.012);
    palm.castShadow = true;
    pg.add(palm);

    const digitGeo = disposables.track(new THREE.CapsuleGeometry(0.009, 0.018, 8, 10));
    for (let di = 0; di < 4; di++) {
      const d = new THREE.Mesh(digitGeo, blackFurMat);
      const tOff = (di - 1.5) * 0.011;
      d.position.set(0.011 + tOff * 0.65, 0.006 + tOff * 0.72, -sideSign * 0.004);
      d.rotation.set(sideSign * 0.72, 0, 0.55);
      pg.add(d);
    }

    const thumb = new THREE.Mesh(
      disposables.track(new THREE.CapsuleGeometry(0.0095, 0.016, 8, 10)),
      blackFurMat,
    );
    thumb.position.set(0.005, -0.015, sideSign * 0.006);
    thumb.rotation.set(-sideSign * 0.55, 0, -0.4);
    pg.add(thumb);

    return pg;
  };
  panda.add(buildPandaGrippingPaw(rodUpperGripLocal, -1));
  panda.add(buildPandaGrippingPaw(rodLowerGripLocal, 1));

  const tier1 = new THREE.Mesh(
    disposables.track(createOpenFrontStrawCapeTier(0.114, 0.168, 0.13, 1.3, 0.78)),
    materials.strawCloak,
  );
  tier1.scale.set(0.98, 1.0, 1.14);
  tier1.position.set(-0.008, 0.228, 0);
  tier1.rotation.z = 0.06;
  tier1.castShadow = true;
  tier1.receiveShadow = true;

  const tier2 = new THREE.Mesh(
    disposables.track(createOpenFrontStrawCapeTier(0.132, 0.188, 0.145, 4.7, 0.84)),
    materials.strawCloak,
  );
  tier2.scale.set(1.0, 1.0, 1.14);
  tier2.position.set(-0.024, 0.122, 0);
  tier2.rotation.z = 0.1;
  tier2.castShadow = true;
  tier2.receiveShadow = true;
  panda.add(tier1, tier2);

  const cloakCordGeo = disposables.track(new THREE.TorusGeometry(0.096, 0.0085, 10, 32));
  cloakCordGeo.rotateX(Math.PI / 2);
  const cloakCord = new THREE.Mesh(cloakCordGeo, materials.ropeHemp);
  cloakCord.position.set(0.014, 0.278, 0);
  cloakCord.rotation.z = -0.14;
  panda.add(cloakCord);

  const headGroup = new THREE.Group();
  headGroup.name = 'panda-head';
  headGroup.position.set(0.036, 0.354, 0.0);
  headGroup.rotation.z = -0.06;
  panda.add(headGroup);

  const headMesh = new THREE.Mesh(
    disposables.track(createSculptedPandaHeadGeometry()),
    whiteFurMat,
  );
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  const muzzleGeo = disposables.track(new THREE.SphereGeometry(0.036, 24, 18));
  const muzzle = new THREE.Mesh(muzzleGeo, whiteFurMat);
  muzzle.scale.set(0.88, 0.72, 1.12);
  muzzle.position.set(0.078, -0.018, 0);
  headGroup.add(muzzle);

  for (const side of [-1, 1]) {
    const jowl = new THREE.Mesh(
      disposables.track(new THREE.SphereGeometry(0.025, 18, 14)),
      whiteFurMat,
    );
    jowl.scale.set(0.82, 0.78, 1.05);
    jowl.position.set(0.072, -0.026, side * 0.022);
    headGroup.add(jowl);
  }

  const patchGeo = disposables.track(new THREE.SphereGeometry(0.029, 24, 18));
  const eyeGeo = disposables.track(new THREE.SphereGeometry(0.0125, 20, 16));
  const glintGeo = disposables.track(new THREE.SphereGeometry(0.0023, 10, 8));

  for (const side of [-1, 1]) {
    const patch = new THREE.Mesh(patchGeo, blackFurMat);
    patch.scale.set(0.46, 1.18, 0.92);
    patch.position.set(0.074, 0.007, side * 0.04);
    patch.rotation.set(side * -0.34, side * -0.44, -0.14);
    headGroup.add(patch);

    const eye = new THREE.Mesh(eyeGeo, eyeGlossMat);
    eye.position.set(0.082, 0.012, side * 0.034);
    headGroup.add(eye);

    const glint = new THREE.Mesh(glintGeo, eyeGlintMat);
    glint.position.set(0.092, 0.016, side * 0.031);
    headGroup.add(glint);
  }

  const nose = new THREE.Mesh(disposables.track(new THREE.SphereGeometry(0.017, 20, 16)), noseMat);
  nose.scale.set(0.76, 0.62, 1.12);
  nose.position.set(0.105, -0.007, 0);
  headGroup.add(nose);

  const philtrum = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.0022, 0.0022, 0.014, 8)),
    noseMat,
  );
  philtrum.position.set(0.104, -0.02, 0);
  headGroup.add(philtrum);

  for (const side of [-1, 1]) {
    const smileCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.103, -0.026, 0),
      new THREE.Vector3(0.099, -0.03, side * 0.011),
      new THREE.Vector3(0.092, -0.026, side * 0.022),
    ]);
    const smile = new THREE.Mesh(
      disposables.track(new THREE.TubeGeometry(smileCurve, 10, 0.0021, 6, false)),
      noseMat,
    );
    headGroup.add(smile);
  }

  const earOuterGeo = disposables.track(new THREE.SphereGeometry(0.039, 24, 18));
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earOuterGeo, blackFurMat);
    ear.scale.set(0.64, 1.0, 1.06);
    ear.position.set(0.006, 0.064, side * 0.082);
    ear.rotation.set(side * -0.2, side * 0.16, -0.12);
    ear.castShadow = true;
    headGroup.add(ear);
  }

  const hatProfile = [
    new THREE.Vector2(0.005, 0.132),
    new THREE.Vector2(0.042, 0.114),
    new THREE.Vector2(0.118, 0.068),
    new THREE.Vector2(0.205, 0.022),
    new THREE.Vector2(0.254, -0.004),
    new THREE.Vector2(0.244, -0.014),
  ];
  const hatMesh = new THREE.Mesh(
    disposables.track(new THREE.LatheGeometry(hatProfile, 64)),
    materials.bambooHat,
  );
  // Tilted backward (+0.30 rad) so front brim clears the brow and round black ears.
  hatMesh.position.set(0.006, 0.444, 0.0);
  hatMesh.rotation.z = 0.3;
  hatMesh.castShadow = true;
  hatMesh.receiveShadow = true;
  panda.add(hatMesh);

  const hatRim = new THREE.Mesh(
    disposables.track(new THREE.TorusGeometry(0.25, 0.0065, 14, 64)),
    materials.darkTrimWood,
  );
  hatRim.rotation.x = Math.PI / 2;
  hatRim.position.set(0, -0.006, 0);
  hatMesh.add(hatRim);

  const innerCrown = new THREE.Mesh(
    disposables.track(new THREE.CylinderGeometry(0.062, 0.074, 0.032, 24, 1, true)),
    materials.darkTrimWood,
  );
  innerCrown.position.set(0, 0.018, 0);
  hatMesh.add(innerCrown);

  const chinCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.018, 0.422, -0.076),
    new THREE.Vector3(0.056, 0.345, -0.072),
    new THREE.Vector3(0.088, 0.285, 0.0),
    new THREE.Vector3(0.056, 0.345, 0.072),
    new THREE.Vector3(0.018, 0.422, 0.076),
  ]);
  const chinCord = new THREE.Mesh(
    disposables.track(new THREE.TubeGeometry(chinCordCurve, 26, 0.0032, 8, false)),
    materials.ropeHemp,
  );
  panda.add(chinCord);

  return panda;
}
