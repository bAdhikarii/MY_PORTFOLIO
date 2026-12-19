import { proceduralBumpNormal } from '@engine/three/procedural-bump';
import {
  clamp,
  float,
  mix,
  mx_fractal_noise_float,
  positionWorld,
  smoothstep,
  vec3,
} from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';
import type { StationPlatformBaseMaterials } from './platform-materials';
import type { StationTrackAndSteelMaterials } from './track-and-steel-materials';

export interface StationRailwayTrackHandle {
  signalGroup: THREE.Group;
  setSignalAspect: (signalIsGreen: boolean) => void;
}

export function addStationRailwayTrack(
  stationScene: THREE.Scene,
  baseMats: StationPlatformBaseMaterials,
  steelMats: StationTrackAndSteelMaterials,
  track: TrackDisposable,
): StationRailwayTrackHandle {
  const { concreteEdgeMat } = baseMats;
  const { ballastMat, sleeperMat, railHeadMat, railWebMat, darkSteelMat, galvPipeMat } = steelMats;

  // =========================================================================
  // 4c. Left Railway Track Bed (1067mm Cape Gauge) — Open Rainy Midnight Track
  //     (Steady calm green block signal aspect; foreground bare catenary pole removed)
  // =========================================================================
  const trackCenterX = -4.95;
  const railTopY = -0.294;
  const halfGauge = 0.54;

  // Ballast sits strictly on top of embankment (`Y: [-0.45, -0.42]`) & stops 2mm left of platformSlab (`X = -3.452`) — ZERO Z-fighting!
  const ballastBed = new THREE.Mesh(track(new THREE.BoxGeometry(2.998, 0.03, 9.44)), ballastMat);
  ballastBed.position.set(-4.951, -0.435, 0);
  ballastBed.receiveShadow = true;
  stationScene.add(ballastBed);

  // 180 Instanced 3D Crushed Granite Ballast Stones scattered across the trackbed for macro depth!
  const ballastStoneGeo = track(new THREE.DodecahedronGeometry(0.055, 1));
  const ballastStoneInst = new THREE.InstancedMesh(ballastStoneGeo, ballastMat, 180);
  const bDummy = new THREE.Object3D();
  for (let i = 0; i < 180; i++) {
    const h1 = Math.abs(Math.sin(i * 127.1 + 31.7) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 269.5 + 11.3) * 43758.5453) % 1;
    const h3 = Math.abs(Math.sin(i * 419.2 + 7.9) * 43758.5453) % 1;
    bDummy.position.set(trackCenterX + (h1 - 0.5) * 2.7, -0.415 + h3 * 0.02, (h2 - 0.5) * 9.1);
    bDummy.rotation.set(h1 * 6.2, h2 * 6.2, h3 * 6.2);
    bDummy.scale.set(0.75 + h1 * 0.7, 0.45 + h3 * 0.35, 0.75 + h2 * 0.65);
    bDummy.updateMatrix();
    ballastStoneInst.setMatrixAt(i, bDummy.matrix);
  }
  ballastStoneInst.instanceMatrix.needsUpdate = true;
  ballastStoneInst.receiveShadow = true;
  stationScene.add(ballastStoneInst);

  // 15 timber creosote sleepers with steel tie-plates & rail Pandrol clip bolts
  const sleeperGeo = track(new THREE.BoxGeometry(1.96, 0.11, 0.21));
  const clipGeo = track(new THREE.BoxGeometry(0.15, 0.025, 0.14));
  const boltGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 8));
  for (let i = 0; i < 15; i++) {
    const sz = -4.34 + i * 0.62;
    const sl = new THREE.Mesh(sleeperGeo, sleeperMat);
    sl.position.set(trackCenterX, -0.43, sz);
    sl.receiveShadow = true;
    stationScene.add(sl);

    for (const side of [-1, 1]) {
      const rx = trackCenterX + side * halfGauge;
      const clip = new THREE.Mesh(clipGeo, darkSteelMat);
      clip.position.set(rx, -0.368, sz);
      stationScene.add(clip);
      for (const bx of [-0.055, 0.055]) {
        const bolt = new THREE.Mesh(boltGeo, railWebMat);
        bolt.position.set(rx + bx, -0.352, sz);
        stationScene.add(bolt);
      }
    }
  }

  // Twin I-profile steel rails (base, rusted web, polished running crown at `Y = -0.294`)
  const railBaseGeo = track(new THREE.BoxGeometry(0.1, 0.02, 9.44));
  const railWebGeo = track(new THREE.BoxGeometry(0.032, 0.058, 9.44));
  const railHeadGeo = track(new THREE.BoxGeometry(0.064, 0.034, 9.44));
  for (const side of [-1, 1]) {
    const rx = trackCenterX + side * halfGauge;
    const rBase = new THREE.Mesh(railBaseGeo, railWebMat);
    rBase.position.set(rx, -0.36, 0);
    stationScene.add(rBase);

    const rWeb = new THREE.Mesh(railWebGeo, railWebMat);
    rWeb.position.set(rx, -0.33, 0);
    stationScene.add(rWeb);

    const rHead = new THREE.Mesh(railHeadGeo, railHeadMat);
    rHead.position.set(rx, railTopY - 0.017, 0);
    stationScene.add(rHead);
  }

  // Trackside JR Block Signal Mast (`(-6.05, -0.45, -3.55)`) — CALM STEADY EMERALD ASPECT (ZERO FLASHING!)
  const signalGroup = new THREE.Group();
  signalGroup.position.set(-6.05, -0.45, -3.55);
  const sigMast = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.065, 0.078, 3.88, 18)),
    darkSteelMat,
  );
  sigMast.position.y = 1.94;
  sigMast.castShadow = true;
  signalGroup.add(sigMast);

  const stripeRingGeo = track(new THREE.CylinderGeometry(0.081, 0.081, 0.24, 18));
  const whitePaintMat = track(
    new THREE.MeshStandardMaterial({ color: '#d8dee6', roughness: 0.45 }),
  );
  for (const sy of [0.6, 1.12, 1.64, 2.16]) {
    const ring = new THREE.Mesh(stripeRingGeo, whitePaintMat);
    ring.position.y = sy;
    signalGroup.add(ring);
  }

  // Maintenance ladder rungs along signal mast
  const rungGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8));
  rungGeo.rotateZ(Math.PI / 2);
  for (let ry = 0.5; ry <= 3.1; ry += 0.32) {
    const rung = new THREE.Mesh(rungGeo, galvPipeMat);
    rung.position.set(-0.08, ry, -0.05);
    signalGroup.add(rung);
  }

  const sigHead = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.78, 0.28)), darkSteelMat);
  sigHead.position.set(0.14, 3.55, 0.06);
  sigHead.castShadow = true;
  signalGroup.add(sigHead);

  // Dark semicircular sun visors over both signal lenses
  const sigVisorGeo = track(
    new THREE.CylinderGeometry(0.098, 0.098, 0.16, 16, 1, true, 0, Math.PI),
  );
  sigVisorGeo.rotateZ(Math.PI / 2);
  sigVisorGeo.rotateY(Math.PI / 2);
  for (const vy of [3.36, 3.72]) {
    const visor = new THREE.Mesh(sigVisorGeo, darkSteelMat);
    visor.position.set(0.14, vy + 0.01, 0.24);
    signalGroup.add(visor);
  }

  const sigUnlitGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#1b1418',
      roughness: 0.16,
      metalness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    }),
  );
  // Crisp alternating emerald-green (bottom) / crimson-red (top) railway signal aspects (switches every 2s)
  const sigGreenGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#34ec98',
      emissive: '#12d67c',
      emissiveIntensity: 1.72,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    }),
  );
  const sigRedGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#ff485c',
      emissive: '#e62238',
      emissiveIntensity: 1.78,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    }),
  );
  const sigLensDomeGeo = track(
    new THREE.SphereGeometry(0.086, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.42),
  );
  sigLensDomeGeo.rotateX(Math.PI / 2);
  const sigBezelGeo = track(new THREE.TorusGeometry(0.088, 0.011, 10, 22));

  const sigBottomLens = new THREE.Mesh(sigLensDomeGeo, sigGreenGlassMat);
  sigBottomLens.position.set(0.14, 3.36, 0.195);
  signalGroup.add(sigBottomLens);
  const sigBottomBezel = new THREE.Mesh(sigBezelGeo, darkSteelMat);
  sigBottomBezel.position.set(0.14, 3.36, 0.206);
  signalGroup.add(sigBottomBezel);

  const sigTopLens = new THREE.Mesh(sigLensDomeGeo, sigUnlitGlassMat);
  sigTopLens.position.set(0.14, 3.72, 0.195);
  signalGroup.add(sigTopLens);
  const sigTopBezel = new THREE.Mesh(sigBezelGeo, darkSteelMat);
  sigTopBezel.position.set(0.14, 3.72, 0.206);
  signalGroup.add(sigTopBezel);

  // Subtle tight local fill so the sun visor & wet rails catch whichever signal aspect is active
  const sigAspectLight = new THREE.PointLight('#1ce688', 2.4, 3.6, 1.8);
  sigAspectLight.position.set(0.14, 3.36, 0.36);
  signalGroup.add(sigAspectLight);
  const sigGreenColor = new THREE.Color('#1ce688');
  const sigRedColor = new THREE.Color('#ff3448');
  let lastSignalIsGreen = true;
  stationScene.add(signalGroup);

  // Trackside detailed grey railway relay cabinet (louver vents, rain hood, latch) & concrete kilometer marker
  const relayGroup = new THREE.Group();
  relayGroup.position.set(-6.05, -0.42, 2.42);
  const relayPaintMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.28,
    }),
  );
  {
    const wp = positionWorld;
    const rStreak = mx_fractal_noise_float(
      vec3(wp.x.mul(7.5), wp.y.mul(1.6), wp.z.mul(7.5)),
      3,
      2.1,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const rGrit = mx_fractal_noise_float(wp.mul(16.0), 2, 2.0, 0.5).mul(0.5).add(0.5);
    const baseDirt = smoothstep(float(-0.38), float(-0.08), wp.y).oneMinus().mul(0.34);
    relayPaintMat.colorNode = vec3(0.26, 0.29, 0.33)
      .mul(mix(float(0.8), float(1.12), rStreak))
      .mul(mix(float(0.9), float(1.08), rGrit))
      .mul(float(1.0).sub(baseDirt));
    relayPaintMat.roughnessNode = clamp(
      mix(float(0.64), float(0.86), rGrit).add(baseDirt.mul(0.12)),
      float(0.58),
      float(0.92),
    );
    relayPaintMat.normalNode = proceduralBumpNormal(rStreak.mul(0.45).add(rGrit.mul(0.55)), 0.005);
  }
  const relayPlinth = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.58, 0.14, 0.5)),
    concreteEdgeMat,
  );
  relayPlinth.position.y = 0.07;
  relayGroup.add(relayPlinth);
  const relayBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.52, 0.92, 0.44)), relayPaintMat);
  relayBox.position.y = 0.6;
  relayBox.castShadow = true;
  relayGroup.add(relayBox);
  const relayRoof = new THREE.Mesh(track(new THREE.BoxGeometry(0.58, 0.045, 0.5)), darkSteelMat);
  relayRoof.position.y = 1.07;
  relayRoof.rotation.z = -0.06;
  relayGroup.add(relayRoof);
  const relayDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.78, 0.36)), relayPaintMat);
  relayDoor.position.set(0.265, 0.6, 0);
  relayGroup.add(relayDoor);
  const relayLatch = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.09, 0.024)), galvPipeMat);
  relayLatch.position.set(0.28, 0.62, 0.12);
  relayGroup.add(relayLatch);
  for (let vi = 0; vi < 4; vi++) {
    const vent = new THREE.Mesh(track(new THREE.BoxGeometry(0.025, 0.018, 0.24)), darkSteelMat);
    vent.position.set(0.275, 0.28 + vi * 0.045, 0);
    relayGroup.add(vent);
  }
  stationScene.add(relayGroup);

  // Weathered matte concrete Japanese trackside kilometer post (`距離標`) with damp base grime & dark top cap
  const kmPostGroup = new THREE.Group();
  kmPostGroup.position.set(-3.72, -0.45, 1.95);
  const kmConcreteMat = track(
    new THREE.MeshStandardMaterial({
      color: '#6b7076',
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.22,
    }),
  );
  const kmGrimeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3c4045',
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.18,
    }),
  );
  const kmBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.52, 0.075)), kmConcreteMat);
  kmBody.position.y = 0.26;
  kmBody.castShadow = true;
  kmBody.receiveShadow = true;
  kmPostGroup.add(kmBody);
  const kmBaseGrime = new THREE.Mesh(track(new THREE.BoxGeometry(0.114, 0.14, 0.079)), kmGrimeMat);
  kmBaseGrime.position.y = 0.07;
  kmPostGroup.add(kmBaseGrime);
  const kmCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.116, 0.045, 0.08)), darkSteelMat);
  kmCap.position.y = 0.54;
  kmPostGroup.add(kmCap);
  const kmBand = new THREE.Mesh(track(new THREE.BoxGeometry(0.114, 0.045, 0.079)), darkSteelMat);
  kmBand.position.y = 0.38;
  kmPostGroup.add(kmBand);
  stationScene.add(kmPostGroup);

  const setSignalAspect = (signalIsGreen: boolean) => {
    if (signalIsGreen !== lastSignalIsGreen) {
      lastSignalIsGreen = signalIsGreen;
      sigBottomLens.material = signalIsGreen ? sigGreenGlassMat : sigUnlitGlassMat;
      sigTopLens.material = signalIsGreen ? sigUnlitGlassMat : sigRedGlassMat;
      sigAspectLight.color.copy(signalIsGreen ? sigGreenColor : sigRedColor);
      sigAspectLight.position.y = signalIsGreen ? 3.36 : 3.72;
    }
  };

  return { signalGroup, setSignalAspect };
}
