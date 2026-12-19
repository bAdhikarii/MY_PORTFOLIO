import {
  attribute,
  clamp,
  float,
  mix,
  mx_fractal_noise_float,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import { createTokyoBillboardTexture, createVendingMachineTexture } from '../../textures';
import type { HeroGeometryMap, TrackDisposable } from '../../types';
import type { TokyoArchitectureKit } from './architecture-kit';

export function addTokyoStreetFurniture(
  streetGroup: THREE.Group,
  heroGeos: HeroGeometryMap,
  archKit: TokyoArchitectureKit,
  track: TrackDisposable,
): void {
  const darkSteelMat = archKit.darkSteelMat;
  const galvSteelMat = archKit.galvSteelMat;
  const billboardTex = track(createTokyoBillboardTexture());
  const vendingTex = track(createVendingMachineTexture());

  // 4. Sculpted 3D Japanese Vending Machines (`自販機` — Blender recessed showcase + 3D drink cans + weathered side grime!)
  //    Flush-mounted against building pier seams so Shot 1's oblique view reads rich industrial steel, louvers & glowing cans!
  const vendFaceGeo = track(new THREE.PlaneGeometry(0.82, 0.78));
  const vendGlassGeo = track(new THREE.PlaneGeometry(0.84, 0.84));
  const vendCanGeo = track(new THREE.CylinderGeometry(0.026, 0.026, 0.11, 8));
  const vendBinGeo = track(new THREE.BoxGeometry(0.38, 0.82, 0.44));
  const vendBinHoleGeo = track(new THREE.CircleGeometry(0.058, 12));

  // Weathered painted galvanized vending cabinet (subtle urban rain grime & lower splash so sides never look like flat pink blocks!)
  const vendBodyMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.34,
      roughness: 0.44,
    }),
  );
  {
    const wp = positionWorld;
    const vAo = clamp(attribute('color', 'vec3').r, float(0.32), float(1.04));
    const grime = mx_fractal_noise_float(
      vec3(wp.x.mul(5.2), wp.y.mul(2.4), wp.z.mul(5.2)),
      3,
      2.1,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const splash = smoothstep(float(0.18), float(0.68), wp.y).oneMinus();
    const enamel = mix(vec3(0.22, 0.26, 0.32), vec3(0.34, 0.38, 0.45), grime);
    vendBodyMat.colorNode = mix(enamel, enamel.mul(0.42), splash.mul(0.72)).mul(vAo);
    vendBodyMat.roughnessNode = mix(float(0.38), float(0.78), splash.mul(0.7).add(grime.mul(0.25)));
  }
  const vendBinMat = track(
    new THREE.MeshStandardMaterial({ color: '#1b4776', roughness: 0.58, metalness: 0.16 }),
  );
  const vendGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#bfe4ff',
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.24,
    }),
  );
  const vendFaceMat = track(
    new THREE.MeshStandardMaterial({
      map: vendingTex,
      emissiveMap: vendingTex,
      emissive: '#fff4e6',
      emissiveIntensity: 1.25,
      roughness: 0.22,
    }),
  );
  const canColors = [
    track(new THREE.MeshStandardMaterial({ color: '#c82428', roughness: 0.26, metalness: 0.58 })),
    track(new THREE.MeshStandardMaterial({ color: '#2472b8', roughness: 0.26, metalness: 0.58 })),
    track(new THREE.MeshStandardMaterial({ color: '#2a8c4a', roughness: 0.26, metalness: 0.58 })),
    track(new THREE.MeshStandardMaterial({ color: '#e2a224', roughness: 0.26, metalness: 0.58 })),
  ];
  const vendBtnGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffecd0',
      emissive: '#38d8ff',
      emissiveIntensity: 1.85,
    }),
  );

  const vendingPlacements: readonly [number, number, number][] = [
    [-5.02, -5.95, Math.PI / 2],
    [-5.02, -11.55, Math.PI / 2],
    [5.02, -5.95, -Math.PI / 2],
    [5.02, -11.55, -Math.PI / 2],
    [-3.85, -27.25, 0],
    [-16.2, -27.25, 0],
    [10.2, -27.25, 0],
    [22.4, -27.25, 0],
  ];
  for (const [vIdx, [vx, vz, vRot]] of vendingPlacements.entries()) {
    const g = new THREE.Group();
    g.position.set(vx, 0.17, vz);
    g.rotation.y = vRot;
    const body = new THREE.Mesh(heroGeos.tokyo_vending, vendBodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Backlit drink-backdrop panel recessed cleanly inside the upper showcase cavity
    const backDisplay = new THREE.Mesh(vendFaceGeo, vendFaceMat);
    backDisplay.position.set(0, 1.38, 0.11);
    g.add(backDisplay);

    // 3 rows × 7 real 3D metallic drink cans standing on the sculpted interior shelves!
    if (vIdx < 5) {
      for (let row = 0; row < 3; row++) {
        const cy = 1.11 + row * 0.24;
        for (let col = 0; col < 7; col++) {
          const canMat = canColors[(row * 3 + col + vIdx) % canColors.length];
          if (!canMat) continue;
          const can = new THREE.Mesh(vendCanGeo, canMat);
          can.position.set(-0.3 + col * 0.1, cy, 0.22);
          g.add(can);
        }
      }
    }

    // Outer reflective showcase glass pane + illuminated selection strip + dark pickup flap
    const glass = new THREE.Mesh(vendGlassGeo, vendGlassMat);
    glass.position.set(0, 1.38, 0.315);
    g.add(glass);

    const btnBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.72, 0.032, 0.02)), vendBtnGlowMat);
    btnBar.position.set(0, 0.84, 0.345);
    g.add(btnBar);

    const coinPanel = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.22, 0.025)), darkSteelMat);
    coinPanel.position.set(0.24, 0.74, 0.345);
    g.add(coinPanel);

    const chuteFlap = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.18, 0.025)), darkSteelMat);
    chuteFlap.position.set(0, 0.4, 0.31);
    g.add(chuteFlap);

    // Side PET bottle/can recycling bin with dark circular drop openings & sloped rain top
    const bin = new THREE.Mesh(vendBinGeo, vendBinMat);
    bin.position.set(0.7, 0.41, -0.06);
    g.add(bin);
    const binTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.04, 0.46)), darkSteelMat);
    binTop.position.set(0.7, 0.83, -0.06);
    g.add(binTop);
    for (const hx of [-0.08, 0.08]) {
      const hole = new THREE.Mesh(vendBinHoleGeo, darkSteelMat);
      hole.position.set(0.7 + hx, 0.68, 0.165);
      g.add(hole);
    }
    streetGroup.add(g);
  }

  // 4b. Japanese Orange-Hooded Convex Street Traffic Mirror (`カーブミラー`) + Exterior Rain Downspouts!
  const mirrorPole = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.042, 0.048, 3.6, 12)),
    track(new THREE.MeshStandardMaterial({ color: '#d28b1a', roughness: 0.48, metalness: 0.36 })),
  );
  mirrorPole.position.set(-3.98, 1.96, -14.2);
  streetGroup.add(mirrorPole);
  const mirrorBack = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.34, 0.32, 0.08, 22)),
    track(new THREE.MeshStandardMaterial({ color: '#d85414', roughness: 0.42, metalness: 0.18 })),
  );
  mirrorBack.rotation.set(Math.PI / 2, 0.42, 0);
  mirrorBack.position.set(-3.92, 3.35, -14.12);
  streetGroup.add(mirrorBack);
  const mirrorGlass = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.31, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.25)),
    track(new THREE.MeshStandardMaterial({ color: '#9ab4cc', roughness: 0.06, metalness: 0.96 })),
  );
  mirrorGlass.rotation.set(Math.PI / 2, 0.42, 0);
  mirrorGlass.position.set(-3.9, 3.35, -13.84);
  streetGroup.add(mirrorGlass);

  // Exterior rainwater downspouts & utility conduit pipes hugging approach building corners
  const drainPipeGeo = track(new THREE.CylinderGeometry(0.042, 0.042, 12.0, 8));
  for (const [dx, dz] of [
    [-5.32, -5.85],
    [-5.32, -11.45],
    [5.32, -5.85],
    [5.32, -11.45],
  ] as const) {
    const dp = new THREE.Mesh(drainPipeGeo, galvSteelMat);
    dp.position.set(dx, 6.16, dz);
    streetGroup.add(dp);
  }

  // 5. Overhead Traffic Signal Gantry (`z = -17.75`) — Logically Positioned BEYOND the Zebra Crosswalk!
  //    STEADY CRISP GREEN SIGNAL + Pedestrian Crossing Signal Heads (`歩行者用信号`) on Both Posts!
  const gantryZ = -17.75;
  const gantryPoleGeo = track(new THREE.CylinderGeometry(0.11, 0.13, 6.2, 16));
  const gantryBeamGeo = track(new THREE.CylinderGeometry(0.085, 0.085, 9.2, 16));
  const signalBoxGeo = track(new THREE.BoxGeometry(1.18, 0.38, 0.28));
  const signalLensGeo = track(new THREE.CircleGeometry(0.105, 18));
  const visorGeo = track(new THREE.CylinderGeometry(0.118, 0.118, 0.18, 16, 1, true, 0, Math.PI));
  visorGeo.rotateZ(Math.PI / 2);
  visorGeo.rotateY(Math.PI / 2);
  const pedBoxGeo = track(new THREE.BoxGeometry(0.28, 0.68, 0.26));
  const pedLensGeo = track(new THREE.PlaneGeometry(0.18, 0.22));

  const greenLensMat = track(
    new THREE.MeshStandardMaterial({
      color: '#46ffb8',
      emissive: '#14e898',
      emissiveIntensity: 3.1,
    }),
  );
  const redPedLensMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ff4242',
      emissive: '#e81828',
      emissiveIntensity: 2.6,
    }),
  );
  const darkLensMat = track(new THREE.MeshStandardMaterial({ color: '#141820', roughness: 0.42 }));

  for (const sx of [-4.4, 4.4]) {
    const pole = new THREE.Mesh(gantryPoleGeo, darkSteelMat);
    pole.position.set(sx, 3.1, gantryZ);
    streetGroup.add(pole);

    // Japanese pedestrian crossing signal (`歩行者用信号`) mounted at 3.1m facing across crosswalk
    const pedBox = new THREE.Mesh(pedBoxGeo, darkSteelMat);
    pedBox.position.set(sx - Math.sign(sx) * 0.22, 3.15, gantryZ + 0.26);
    streetGroup.add(pedBox);
    const pedTop = new THREE.Mesh(pedLensGeo, redPedLensMat);
    pedTop.position.set(sx - Math.sign(sx) * 0.22, 3.3, gantryZ + 0.4);
    streetGroup.add(pedTop);
    const pedBot = new THREE.Mesh(pedLensGeo, darkLensMat);
    pedBot.position.set(sx - Math.sign(sx) * 0.22, 3.0, gantryZ + 0.4);
    streetGroup.add(pedBot);
  }
  const gantryBeam = new THREE.Mesh(gantryBeamGeo, darkSteelMat);
  gantryBeam.rotation.z = Math.PI / 2;
  gantryBeam.position.set(0, 5.75, gantryZ);
  streetGroup.add(gantryBeam);

  for (const bx of [-1.7, 1.7]) {
    const box = new THREE.Mesh(signalBoxGeo, darkSteelMat);
    box.position.set(bx, 5.55, gantryZ + 0.18);
    streetGroup.add(box);
    const lensMats = [greenLensMat, darkLensMat, darkLensMat];
    for (let li = 0; li < 3; li++) {
      const lm = lensMats[li];
      if (!lm) continue;
      const lx = bx - 0.34 + li * 0.34;
      const lens = new THREE.Mesh(signalLensGeo, lm);
      lens.position.set(lx, 5.55, gantryZ + 0.33);
      streetGroup.add(lens);
      const visor = new THREE.Mesh(visorGeo, darkSteelMat);
      visor.position.set(lx, 5.57, gantryZ + 0.42);
      streetGroup.add(visor);
    }
  }

  // Panoramic Framed Shibuya Crossing Digital LED Billboard mounted cleanly onto the T-Junction Center Tower (`z = -27.4`)!
  const billBackingGeo = track(new THREE.BoxGeometry(8.2, 3.85, 0.38));
  const billScreenGeo = track(new THREE.PlaneGeometry(7.8, 3.45));
  const billScreenMat = track(
    new THREE.MeshBasicMaterial({
      map: billboardTex,
      color: '#dce8f4',
    }),
  );
  const billBacking = new THREE.Mesh(billBackingGeo, darkSteelMat);
  billBacking.position.set(0, 6.75, -27.55);
  streetGroup.add(billBacking);
  const billScreen = new THREE.Mesh(billScreenGeo, billScreenMat);
  billScreen.position.set(0, 6.75, -27.34);
  streetGroup.add(billScreen);
}
