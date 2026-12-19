import { clamp, exp, float, uv } from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';
import {
  addStrut,
  createDoorLiveryTexture,
  createSculptedSedanBodyGeometry,
  createTaperedCabinGlassGeometry,
} from './police-car-geometry';
import type { PoliceCarMaterials } from './police-car-materials';

export function addPoliceCarBodyAndGreenhouse(
  group: THREE.Group,
  mats: PoliceCarMaterials,
  track: TrackDisposable,
  frontAxleZ: number,
  rearAxleZ: number,
  wheelY: number,
): void {
  const { pandaBodyMat, whitePaintMat, blackGlossMat, matteTrimMat, chromeMat, tintedGlassMat } =
    mats;

  // =========================================================================
  // 2. Soft Ground Contact Shadow Oval (anchors tires onto reflective puddles)
  // =========================================================================
  const contactShadowMat = track(
    new THREE.MeshBasicNodeMaterial({
      color: '#020306',
      transparent: true,
      depthWrite: false,
    }),
  );
  {
    const p = uv().sub(0.5).mul(2.0);
    const d2 = p.x.mul(p.x).mul(2.2).add(p.y.mul(p.y).mul(1.85));
    contactShadowMat.opacityNode = clamp(exp(d2.mul(-1.55)).mul(0.84), float(0), float(0.88));
  }
  const contactShadow = new THREE.Mesh(track(new THREE.PlaneGeometry(2.35, 5.1)), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.004, 0.0);
  contactShadow.renderOrder = 2;
  group.add(contactShadow);

  // =========================================================================
  // 3. Sculpted Contoured Sedan Body + Underbody + Recessed Wheel-Well Tubs
  // =========================================================================
  const bodyGeo = track(createSculptedSedanBodyGeometry(frontAxleZ, rearAxleZ, wheelY));
  const bodyMesh = new THREE.Mesh(bodyGeo, pandaBodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Underbody dark chassis pan (narrowed between wheel wells so wheels sit cleanly recessed)
  const chassisCenter = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.12, 0.22, 4.02)),
    matteTrimMat,
  );
  chassisCenter.position.set(0, 0.34, 0.0);
  group.add(chassisCenter);

  // Recessed dark wheel-well liner housings + flared gloss-black fender brows
  const wheelTubGeo = track(new THREE.CylinderGeometry(0.37, 0.37, 0.34, 24, 1, false, 0, Math.PI));
  wheelTubGeo.rotateZ(Math.PI / 2);
  const archBrowGeo = track(new THREE.TorusGeometry(0.382, 0.022, 10, 24, Math.PI * 0.94));
  archBrowGeo.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    for (const az of [frontAxleZ, rearAxleZ]) {
      // Dark semicircular wheel-well tub tucked cleanly behind each wheel
      const tub = new THREE.Mesh(wheelTubGeo, matteTrimMat);
      tub.position.set(side * 0.67, wheelY + 0.01, az);
      group.add(tub);

      // Subtle gloss-black sculpted fender arch brow rim
      const brow = new THREE.Mesh(archBrowGeo, blackGlossMat);
      brow.position.set(side * 0.855, wheelY + 0.005, az);
      brow.rotation.x = 0.03;
      group.add(brow);
    }

    // Subtle matte-black lower rocker side skirt lip between wheel arches
    const skirt = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.055, 1.82)), matteTrimMat);
    skirt.position.set(side * 0.84, 0.235, 0.01);
    group.add(skirt);

    // Chrome window beltline trim strip along door tops (flush with y=0.925 tumblehome x=0.820)
    const beltTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.022, 2.34)), chromeMat);
    beltTrim.position.set(side * 0.822, 0.925, -0.22);
    group.add(beltTrim);

    // Chrome door pull handles (front & rear doors)
    for (const hz of [0.16, -0.66]) {
      const handleBase = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.028, 0.032, 0.145)),
        chromeMat,
      );
      handleBase.position.set(side * 0.838, 0.825, hz);
      group.add(handleBase);
    }
  }

  // =========================================================================
  // 4. Sculpted Tapered Greenhouse (Tinted Glass + A/B/C Pillars + Roof Crown)
  // =========================================================================
  const cabinGlassGeo = track(createTaperedCabinGlassGeometry());
  const cabinGlass = new THREE.Mesh(cabinGlassGeo, tintedGlassMat);
  cabinGlass.castShadow = true;
  group.add(cabinGlass);

  // Sculpted pearl-white slightly domed roof cap cleanly capping the glasshouse
  const roofCapGeo = track(new THREE.BoxGeometry(1.22, 0.055, 1.32));
  const roofCap = new THREE.Mesh(roofCapGeo, whitePaintMat);
  roofCap.position.set(0, 1.425, -0.2);
  roofCap.castShadow = true;
  group.add(roofCap);

  // Rounded front & rear roof headers blending smoothly into windshields
  const headerGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 1.2, 12));
  headerGeo.rotateZ(Math.PI / 2);
  const frontHeader = new THREE.Mesh(headerGeo, whitePaintMat);
  frontHeader.position.set(0, 1.42, 0.45);
  group.add(frontHeader);
  const rearHeader = new THREE.Mesh(headerGeo, whitePaintMat);
  rearHeader.position.set(0, 1.42, -0.85);
  group.add(rearHeader);

  // Structural A-pillars (white), B-pillars (gloss black), sweeping C-pillars (white) & cantrails
  for (const side of [-1, 1]) {
    // Raked white A-pillar
    addStrut(
      group,
      new THREE.Vector3(side * 0.765, 0.915, 0.95),
      new THREE.Vector3(side * 0.605, 1.415, 0.44),
      0.068,
      0.072,
      whitePaintMat,
      track,
    );

    // Gloss-black vertical B-pillar between front & rear side windows
    addStrut(
      group,
      new THREE.Vector3(side * 0.785, 0.915, -0.11),
      new THREE.Vector3(side * 0.612, 1.42, -0.14),
      0.042,
      0.095,
      blackGlossMat,
      track,
    );

    // Sweeping white C-pillar (double-ribbed thick Toyota Crown quarter sail)
    addStrut(
      group,
      new THREE.Vector3(side * 0.765, 0.92, -1.36),
      new THREE.Vector3(side * 0.605, 1.41, -0.83),
      0.075,
      0.16,
      whitePaintMat,
      track,
    );
    addStrut(
      group,
      new THREE.Vector3(side * 0.77, 0.92, -1.16),
      new THREE.Vector3(side * 0.608, 1.415, -0.76),
      0.068,
      0.14,
      whitePaintMat,
      track,
    );

    // Roof cantrail side moldings connecting A-pillar top to C-pillar top
    addStrut(
      group,
      new THREE.Vector3(side * 0.608, 1.42, 0.45),
      new THREE.Vector3(side * 0.608, 1.42, -0.85),
      0.056,
      0.056,
      whitePaintMat,
      track,
    );

    // Aerodynamic wing side mirrors (black stem + white sculpted mirror housing + dark glass)
    const mirrorGroup = new THREE.Group();
    mirrorGroup.position.set(side * 0.82, 0.955, 0.64);
    const stem = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.036, 0.065)), blackGlossMat);
    stem.position.set(side * 0.05, 0.0, 0);
    mirrorGroup.add(stem);

    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.095, 0.095)), whitePaintMat);
    cap.position.set(side * 0.125, 0.032, -0.01);
    cap.rotation.y = side * -0.14;
    mirrorGroup.add(cap);

    const mirrorBase = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.145, 0.025, 0.09)),
      blackGlossMat,
    );
    mirrorBase.position.set(side * 0.125, -0.02, -0.01);
    mirrorBase.rotation.y = side * -0.14;
    mirrorGroup.add(mirrorBase);

    group.add(mirrorGroup);
  }

  // Windshield wipers resting neatly at cowl base
  for (const wx of [-0.26, 0.24]) {
    const wiper = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.016, 0.018)), matteTrimMat);
    wiper.position.set(wx, 0.945, 0.96);
    wiper.rotation.z = 0.06;
    group.add(wiper);
  }

  // Rear roof radio shark-fin antenna + patrol whip aerial
  const sharkFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.075, 0.18)), whitePaintMat);
  sharkFin.position.set(0, 1.475, -0.68);
  sharkFin.rotation.x = -0.26;
  group.add(sharkFin);

  const whipAerial = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.004, 0.006, 0.42, 6)),
    blackGlossMat,
  );
  whipAerial.position.set(0.52, 1.09, -1.78);
  whipAerial.rotation.x = -0.18;
  group.add(whipAerial);

  // =========================================================================
  // 5. Authentic Tokyo Police ("警視庁") Side Door Livery & Hood Gold Crest
  // =========================================================================
  const doorLiveryTex = track(createDoorLiveryTexture());
  const doorLiveryMat = track(
    new THREE.MeshStandardMaterial({
      map: doorLiveryTex,
      transparent: true,
      roughness: 0.22,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  // Build curved door livery decal geometry conformed to the EXACT sedan body tumblehome profile
  // so it sits 4mm proud of the door at every height (ZERO bottom clipping, ZERO top floating!)
  const liveryPlaneGeo = track(new THREE.PlaneGeometry(1.12, 0.34, 4, 12));
  {
    const lPos = liveryPlaneGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < lPos.count; i++) {
      const ly = lPos.getY(i);
      const worldY = 0.725 + ly;
      let xSurf = 0.86;
      if (worldY > 0.62) {
        const t = Math.min(1, (worldY - 0.62) / 0.36);
        xSurf *= 1.0 - t * t * 0.065;
      }
      // Local +Z of the plane maps to outward normal (+X or -X) after rotation.y = ±PI/2
      lPos.setZ(i, xSurf + 0.004);
    }
    lPos.needsUpdate = true;
    liveryPlaneGeo.computeVertexNormals();
  }
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(liveryPlaneGeo, doorLiveryMat);
    decal.position.set(0, 0.725, -0.05);
    decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    decal.renderOrder = 4;
    group.add(decal);
  }
}
