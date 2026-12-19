import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../types';
import type { StationAssets } from './assets';
import type { StationPlatformBaseMaterials } from './platform-materials';
import type { StationTrackAndSteelMaterials } from './track-and-steel-materials';

export interface StationShelterCanopyHandle {
  secPivot: THREE.Group;
  swayingLamps: { group: THREE.Group; phase: number }[];
}

export function addStationShelterCanopy(
  stationScene: THREE.Scene,
  assets: StationAssets,
  baseMats: StationPlatformBaseMaterials,
  steelMats: StationTrackAndSteelMaterials,
  track: TrackDisposable,
): StationShelterCanopyHandle {
  const { heroGeos, canopyGutterGeo } = assets;
  const { stationSignTex, clockFaceTex, exitSignTex, hazardTex } = baseMats;
  const { darkSteelMat, galvPipeMat, cedarMat, zincRoofMat } = steelMats;

  // =========================================================================
  // 4d. Open Steel-and-Cedar Platform Shelter Canopy (`未知駅`)
  // =========================================================================
  const canopyGroup = new THREE.Group();
  stationScene.add(canopyGroup);

  const hazardMat = track(
    new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.54,
      metalness: 0.16,
    }),
  );

  // H-Beam structural steel columns + yellow/black hazard base sleeves + anchor plates
  const colShaftGeo = track(new THREE.BoxGeometry(0.15, 3.45, 0.15));
  const colFlangeGeo = track(new THREE.BoxGeometry(0.19, 3.45, 0.032));
  const hazardSleeveGeo = track(new THREE.BoxGeometry(0.205, 0.88, 0.205));
  const colBaseGeo = track(new THREE.BoxGeometry(0.34, 0.04, 0.34));
  const braceGeo = track(new THREE.BoxGeometry(0.08, 0.08, 1.15));

  const colCoords: readonly [number, number][] = [
    [-2.18, -4.18],
    [1.58, -4.18],
    [5.05, -4.18],
    [-2.18, -2.05],
  ];

  for (const [cx, cz] of colCoords) {
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);
    const shaft = new THREE.Mesh(colShaftGeo, darkSteelMat);
    shaft.position.y = 1.725;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    cg.add(shaft);

    for (const fz of [-0.075, 0.075]) {
      const fl = new THREE.Mesh(colFlangeGeo, darkSteelMat);
      fl.position.set(0, 1.725, fz);
      cg.add(fl);
    }

    const sleeve = new THREE.Mesh(hazardSleeveGeo, hazardMat);
    sleeve.position.y = 0.46;
    cg.add(sleeve);

    const base = new THREE.Mesh(colBaseGeo, darkSteelMat);
    base.position.y = 0.02;
    cg.add(base);

    // Cantilever steel knee-brace on rear columns supporting the roof forward
    if (cz < -3.5) {
      const br = new THREE.Mesh(braceGeo, darkSteelMat);
      br.position.set(0, 2.98, 0.48);
      br.rotation.x = -0.58;
      cg.add(br);
    }

    canopyGroup.add(cg);
  }

  // Exposed galvanized electrical conduit pipes & ceiling cable tray
  const conduitVGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 3.3, 8));
  const conduitHGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 7.35, 8));
  const condV = new THREE.Mesh(conduitVGeo, galvPipeMat);
  condV.position.set(-2.06, 1.65, -4.08);
  canopyGroup.add(condV);

  const condH = new THREE.Mesh(conduitHGeo, galvPipeMat);
  condH.rotation.z = Math.PI / 2;
  condH.position.set(1.45, 3.26, -3.96);
  canopyGroup.add(condH);

  // Sloped Warm Cedar Soffit + Exposed Cedar Rafters + Dark Corrugated Zinc Roof
  const roofTilt = -0.095;
  const roofGroup = new THREE.Group();
  roofGroup.position.set(1.45, 3.48, -3.12);
  roofGroup.rotation.x = roofTilt;

  const cedarDeck = new THREE.Mesh(track(new THREE.BoxGeometry(8.15, 0.06, 2.92)), cedarMat);
  cedarDeck.position.y = -0.04;
  cedarDeck.castShadow = true;
  cedarDeck.receiveShadow = true;
  roofGroup.add(cedarDeck);

  const zincTop = new THREE.Mesh(track(new THREE.BoxGeometry(8.26, 0.065, 3.04)), zincRoofMat);
  zincTop.position.y = 0.025;
  zincTop.castShadow = true;
  zincTop.receiveShadow = true;
  roofGroup.add(zincTop);

  // Steel fascia trim & front rain gutter
  const fasciaF = new THREE.Mesh(track(new THREE.BoxGeometry(8.3, 0.14, 0.06)), darkSteelMat);
  fasciaF.position.set(0, -0.02, 1.52);
  roofGroup.add(fasciaF);
  const fasciaB = new THREE.Mesh(track(new THREE.BoxGeometry(8.3, 0.14, 0.06)), darkSteelMat);
  fasciaB.position.set(0, -0.02, -1.52);
  roofGroup.add(fasciaB);

  // Exposed warm cedar rafters across underside
  const rafterGeo = track(new THREE.BoxGeometry(0.085, 0.13, 2.86));
  for (let rx = -3.75; rx <= 3.76; rx += 0.94) {
    const raf = new THREE.Mesh(rafterGeo, cedarMat);
    raf.position.set(rx, -0.12, 0);
    roofGroup.add(raf);
  }
  canopyGroup.add(roofGroup);

  // Sculpted Blender half-round zinc roof rain gutters & gooseneck downspouts down rear H-beams!
  const gutterMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5f6873',
      roughness: 0.4,
      metalness: 0.78,
      vertexColors: true,
    }),
  );
  const canopyGutterMesh = new THREE.Mesh(canopyGutterGeo, gutterMat);
  canopyGutterMesh.castShadow = true;
  canopyGutterMesh.receiveShadow = true;
  canopyGroup.add(canopyGutterMesh);

  // Open tubular back safety fence along `Z = -4.55`
  const fencePostGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 1.06, 8));
  const fenceRailGeo = track(new THREE.CylinderGeometry(0.024, 0.024, 9.2, 8));
  for (let fx = -3.15; fx <= 5.95; fx += 1.3) {
    const fp = new THREE.Mesh(fencePostGeo, darkSteelMat);
    fp.position.set(fx, 0.53, -4.55);
    stationScene.add(fp);
  }
  for (const fy of [0.98, 0.54]) {
    const fr = new THREE.Mesh(fenceRailGeo, darkSteelMat);
    fr.rotation.z = Math.PI / 2;
    fr.position.set(1.4, fy, -4.55);
    stationScene.add(fr);
  }

  // Hanging Backlit Station Nameplate (`未知駅 / みちえき · ← 東京 · 京都 →`) — crisp & below bloom blowout!
  const signFrameMat = darkSteelMat;
  const stationSignMat = track(
    new THREE.MeshStandardMaterial({
      color: '#aeb6bf',
      map: stationSignTex,
      emissiveMap: stationSignTex,
      emissive: '#dce4ee',
      emissiveIntensity: 0.46,
      roughness: 0.55,
      metalness: 0.0,
    }),
  );
  const signGroup = new THREE.Group();
  signGroup.position.set(0.45, 2.74, -2.55);
  const signBox = new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.64, 0.1)), [
    signFrameMat,
    signFrameMat,
    signFrameMat,
    signFrameMat,
    stationSignMat,
    stationSignMat,
  ]);
  signGroup.add(signBox);
  const hangerGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 0.66, 8));
  for (const hx of [-0.95, 0.95]) {
    const rod = new THREE.Mesh(hangerGeo, darkSteelMat);
    rod.position.set(hx, 0.56, 0);
    signGroup.add(rod);
  }
  canopyGroup.add(signGroup);

  // Hanging Green `出口 · EXIT →` Backlit Sign
  const exitSignMat = track(
    new THREE.MeshStandardMaterial({
      color: '#b8d4c4',
      map: exitSignTex,
      emissiveMap: exitSignTex,
      emissive: '#d8ffe8',
      emissiveIntensity: 0.82,
      roughness: 0.42,
    }),
  );
  const exitGroup = new THREE.Group();
  exitGroup.position.set(3.88, 2.72, -2.52);
  const exitBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 0.34, 0.08)), [
    signFrameMat,
    signFrameMat,
    signFrameMat,
    signFrameMat,
    exitSignMat,
    exitSignMat,
  ]);
  exitGroup.add(exitBox);
  for (const hx of [-0.36, 0.36]) {
    const rod = new THREE.Mesh(hangerGeo, darkSteelMat);
    rod.position.set(hx, 0.45, 0);
    exitGroup.add(rod);
  }
  canopyGroup.add(exitGroup);

  // Station Platform Acoustic PA Speaker Horn mounted neatly on front-left column (weathered grey aluminum, ZERO glowing snowball!)
  const speakerGroup = new THREE.Group();
  speakerGroup.position.set(-2.06, 2.52, -2.05);
  speakerGroup.rotation.y = 0.35;
  const spkBracket = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.08, 0.08)), darkSteelMat);
  speakerGroup.add(spkBracket);
  const spkHornMat = track(
    new THREE.MeshStandardMaterial({ color: '#6b7582', roughness: 0.56, metalness: 0.38 }),
  );
  const spkHorn = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.13, 0.045, 0.24, 18)),
    spkHornMat,
  );
  spkHorn.rotation.z = -Math.PI / 2 - 0.22;
  spkHorn.position.set(0.12, -0.04, 0.06);
  speakerGroup.add(spkHorn);
  canopyGroup.add(speakerGroup);

  // Real Poly Haven `station_clock` (`wall_clock`) with Crisp Dial + Sweeping Crimson Second Hand!
  const clockGroup = new THREE.Group();
  clockGroup.position.set(0.45, 2.08, -4.05);
  const clockCasing = new THREE.Mesh(
    heroGeos.station_clock,
    track(
      new THREE.MeshStandardMaterial({
        color: '#252a32',
        roughness: 0.34,
        metalness: 0.72,
        vertexColors: true,
      }),
    ),
  );
  clockCasing.scale.setScalar(0.68);
  clockGroup.add(clockCasing);

  const clockFace = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.18, 24)),
    track(
      new THREE.MeshStandardMaterial({
        map: clockFaceTex,
        color: '#b8b09e',
        emissiveMap: clockFaceTex,
        emissive: '#d6c6a2',
        emissiveIntensity: 0.18,
        roughness: 0.72,
      }),
    ),
  );
  clockFace.position.z = 0.032;
  clockGroup.add(clockFace);

  const handMat = track(new THREE.MeshStandardMaterial({ color: '#141820', roughness: 0.4 }));
  const secHandMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d62828',
      emissive: '#641010',
      emissiveIntensity: 0.5,
    }),
  );
  const hourHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.014, 0.095, 0.008)), handMat);
  hourHand.position.set(0, 0.035, 0.038);
  hourHand.rotation.z = 0.25;
  clockGroup.add(hourHand);

  const minHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.01, 0.135, 0.008)), handMat);
  minHand.position.set(0, 0.055, 0.041);
  minHand.rotation.z = -0.35;
  clockGroup.add(minHand);

  const secPivot = new THREE.Group();
  secPivot.position.z = 0.044;
  const secHand = new THREE.Mesh(track(new THREE.BoxGeometry(0.006, 0.15, 0.006)), secHandMat);
  secHand.position.y = 0.058;
  secPivot.add(secHand);
  clockGroup.add(secPivot);

  // Twin steel ceiling suspension hanger rods + upper flange anchoring the station clock to the cedar canopy
  const clockRodGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 1.18, 12));
  for (const rx of [-0.075, 0.075]) {
    const rod = new THREE.Mesh(clockRodGeo, darkSteelMat);
    rod.position.set(rx, 0.72, -0.01);
    rod.castShadow = true;
    clockGroup.add(rod);
  }
  const clockMountPlate = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.24, 0.032, 0.11)),
    darkSteelMat,
  );
  clockMountPlate.position.set(0, 1.3, -0.01);
  clockGroup.add(clockMountPlate);

  canopyGroup.add(clockGroup);

  // 3× Real Poly Haven `canopy_lamp` (`hanging_industrial_lamp`) Gently Swaying Under Cedar Ceiling!
  const lampShadeMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2c333c',
      roughness: 0.36,
      metalness: 0.78,
      vertexColors: true,
    }),
  );
  const lampFilamentMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffdfaa',
      emissive: '#ffbc62',
      emissiveIntensity: 1.48,
      roughness: 0.3,
    }),
  );
  const bulbGeo = track(new THREE.SphereGeometry(0.068, 12, 10));
  const swayingLamps: { group: THREE.Group; phase: number }[] = [];

  for (const [idx, lx] of [-0.95, 1.55, 3.75].entries()) {
    const lg = new THREE.Group();
    lg.position.set(lx, 3.4, -3.12);

    const fixture = new THREE.Mesh(heroGeos.canopy_lamp, lampShadeMat);
    fixture.scale.setScalar(0.82);
    fixture.castShadow = true;
    lg.add(fixture);

    const bulb = new THREE.Mesh(bulbGeo, lampFilamentMat);
    bulb.position.y = -0.86;
    lg.add(bulb);

    const pt = new THREE.PointLight('#ffcf86', idx === 1 ? 12.5 : 14.0, 9.0, 1.58);
    pt.position.y = -0.92;
    lg.add(pt);

    canopyGroup.add(lg);
    swayingLamps.push({ group: lg, phase: idx * 1.65 });
  }

  return { secPivot, swayingLamps };
}
