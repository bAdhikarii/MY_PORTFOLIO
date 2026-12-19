import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';
import { addPoliceCarBodyAndGreenhouse } from './police-car-body';
import { addPoliceCarFasciaAndWheels } from './police-car-details';
import { createPoliceCarMaterials } from './police-car-materials';

export interface PoliceCarHandle {
  group: THREE.Group;
  update: (simTime: number) => void;
}

export function buildJapanesePoliceCar(track: TrackDisposable): PoliceCarHandle {
  const group = new THREE.Group();
  group.name = 'tokyo-police-car';

  const frontAxleZ = 1.34;
  const rearAxleZ = -1.32;
  const wheelY = 0.33;
  const wheelTrackX = 0.745;

  const mats = createPoliceCarMaterials(track);
  const { whitePaintMat, matteTrimMat, alloyMat } = mats;
  addPoliceCarBodyAndGreenhouse(group, mats, track, frontAxleZ, rearAxleZ, wheelY);
  addPoliceCarFasciaAndWheels(group, mats, track, frontAxleZ, rearAxleZ, wheelY, wheelTrackX);

  // =========================================================================
  // 9. Iconic Japanese Roof-Mounted Police Lightbar ("ブーメラン型赤色警光灯")
  //    + White Elevator Box ("昇降機") + Alternating Strobe LEDs & PointLights
  // =========================================================================
  const lightbarGroup = new THREE.Group();
  lightbarGroup.position.set(0, 1.45, -0.02);
  group.add(lightbarGroup);

  // White Toyota Crown patrol elevator pedestal housing ("昇降機") + black rubber roof gasket
  const gasket = new THREE.Mesh(track(new THREE.BoxGeometry(0.64, 0.022, 0.44)), matteTrimMat);
  gasket.position.y = 0.011;
  lightbarGroup.add(gasket);

  const elevatorBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.6, 0.085, 0.4)), whitePaintMat);
  elevatorBox.position.y = 0.062;
  elevatorBox.castShadow = true;
  lightbarGroup.add(elevatorBox);

  // Brushed aluminum center siren speaker housing
  const speakerPod = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.115, 0.24)), alloyMat);
  speakerPod.position.set(0, 0.155, 0.03);
  lightbarGroup.add(speakerPod);

  for (const sy of [0.125, 0.155, 0.185]) {
    const grilleSlot = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.18, 0.012, 0.252)),
      matteTrimMat,
    );
    grilleSlot.position.set(0, sy, 0.03);
    lightbarGroup.add(grilleSlot);
  }

  // Swept V-shaped ("Boomerang") Left & Right Ruby-Red Translucent Polycarbonate Lightbar Wings
  const leftDomeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#c80c20',
      emissive: '#ff0e26',
      emissiveIntensity: 1.4,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );
  const rightDomeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#c80c20',
      emissive: '#ff0e26',
      emissiveIntensity: 1.4,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    }),
  );
  const leftCoreMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff96a4',
      emissive: '#ff1a32',
      emissiveIntensity: 2.0,
      roughness: 0.1,
    }),
  );
  const rightCoreMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff96a4',
      emissive: '#ff1a32',
      emissiveIntensity: 2.0,
      roughness: 0.1,
    }),
  );

  // Rounded capsule-like red lightbar wing geometry (box + end-cap cylinders)
  const buildRedWing = (
    side: -1 | 1,
    domeMat: THREE.Material,
    coreMat: THREE.Material,
  ): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.34, 0.162, -0.015);
    // Iconic Japanese V-boomerang sweep: outer tips angle gently rearward!
    wing.rotation.y = side * 0.22;

    // Dark anodized aluminum lower mounting rail
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.026, 0.18)), matteTrimMat);
    rail.position.y = -0.056;
    wing.add(rail);

    // Main sculpted red polycarbonate lens bar
    const lensMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.44, 0.105, 0.18)), domeMat);
    wing.add(lensMain);

    // Rounded aerodynamic outer tip dome
    const outerTip = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.088, 0.09, 0.105, 16)),
      domeMat,
    );
    outerTip.position.set(side * 0.22, 0, 0);
    wing.add(outerTip);

    // Twin high-intensity inner LED/rotary flash reflector beacons protruding slightly for crisp bloom punch
    for (const bx of [-0.11, 0.11]) {
      const beacon = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.044, 0.048, 0.114, 14)),
        coreMat,
      );
      beacon.position.set(bx, 0.004, 0);
      wing.add(beacon);
    }

    return wing;
  };

  lightbarGroup.add(buildRedWing(-1, leftDomeMat, leftCoreMat));
  lightbarGroup.add(buildRedWing(1, rightDomeMat, rightCoreMat));

  // =========================================================================
  // 10. Dynamic Flashing Red Patrol PointLights + Forward-Aimed Headlight SpotLight
  // =========================================================================
  const leftRedLight = new THREE.PointLight('#ff1830', 8, 15.5, 1.65);
  leftRedLight.position.set(-0.44, 2.24, 0.08);
  group.add(leftRedLight);

  const rightRedLight = new THREE.PointLight('#ff1830', 8, 15.5, 1.65);
  rightRedLight.position.set(0.44, 2.24, 0.08);
  group.add(rightRedLight);

  // Forward-aimed SpotLight casts realistic warm headlight beams onto the wet asphalt & crosswalk
  // WITHOUT reflecting blinding white glare back onto the car's own front grille, crest & license plate!
  const frontHeadlightBeam = new THREE.SpotLight('#ffe8c4', 16.0, 14.0, 0.62, 0.72, 1.55);
  frontHeadlightBeam.position.set(0, 0.62, 2.34);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0.0, 8.8);
  group.add(headlightTarget);
  frontHeadlightBeam.target = headlightTarget;
  group.add(frontHeadlightBeam);

  const rearTaillightSpill = new THREE.PointLight('#ff1a32', 1.25, 4.6, 1.9);
  rearTaillightSpill.position.set(0, 0.68, -2.72);
  group.add(rearTaillightSpill);

  // Smooth Japanese police double-pulse rotary flash wave (returns 0..1)
  const patrolPulse = (phase: number): number => {
    const p = ((phase % 1) + 1) % 1;
    // Double rapid strobe peak within the active half-cycle + smooth rotary glow tail
    const peak1 = Math.exp(-(((p - 0.12) / 0.065) ** 2));
    const peak2 = Math.exp(-(((p - 0.3) / 0.075) ** 2)) * 0.92;
    const rotaryGlow = Math.exp(-(((p - 0.22) / 0.18) ** 2)) * 0.28;
    return Math.min(1.0, Math.max(peak1, peak2) + rotaryGlow);
  };

  return {
    group,
    update(simTime: number) {
      // Authentic ~1.35 Hz alternating left/right Japanese patrol flash cycle
      const cycle = simTime * 1.35;
      const leftVal = patrolPulse(cycle);
      const rightVal = patrolPulse(cycle + 0.5);

      // Drive emissive polycarbonate domes & inner strobe cores cleanly without clipping white trunk paint!
      leftDomeMat.emissiveIntensity = 0.75 + leftVal * 3.8;
      rightDomeMat.emissiveIntensity = 0.75 + rightVal * 3.8;
      leftCoreMat.emissiveIntensity = 0.95 + leftVal * 5.8;
      rightCoreMat.emissiveIntensity = 0.95 + rightVal * 5.8;

      // Cast balanced crimson reflections across wet Tokyo puddles & storefronts without overexposing the car!
      leftRedLight.intensity = 1.6 + leftVal * 12.5;
      rightRedLight.intensity = 1.6 + rightVal * 12.5;
    },
  };
}
