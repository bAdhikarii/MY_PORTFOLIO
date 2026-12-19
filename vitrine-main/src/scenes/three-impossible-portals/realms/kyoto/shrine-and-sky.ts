import * as THREE from 'three/webgpu';
import type { TrackDisposable } from '../../types';
import { type KyotoMaterials, trailY } from './materials';

export function addKyotoShrineAndSky(
  scene: THREE.Scene,
  mats: KyotoMaterials,
  track: TrackDisposable,
): void {
  const { cedarTimberMat, stoneMat, strawRopeMat, paperWhiteMat, bibCrimsonMat, skyTex } = mats;

  // 5. Detailed Sacred Kyoto Wooden Shrine Pavilion (`本殿`) with Shimenawa Rope, Shide & Suzu Bell!
  //    Framed cleanly at the sunlit summit courtyard (`z = -21.8`, scaled `0.70`) so the entire
  //    curved-eave `irimoya` roof, ridge finials, shimenawa & Kitsune statues read crisply through the Torii corridor!
  const shrineY = trailY(-21.8);
  const shrine = new THREE.Group();
  shrine.position.set(0, shrineY, -21.8);
  shrine.scale.setScalar(0.7);

  const roofTileMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22252b',
      roughness: 0.62,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  const plasterMat = track(new THREE.MeshStandardMaterial({ color: '#c4b69e', roughness: 0.88 }));
  const shojiMat = track(
    new THREE.MeshStandardMaterial({
      color: '#f5dfb4',
      emissive: '#e09438',
      emissiveIntensity: 0.68,
      roughness: 0.45,
    }),
  );
  const goldOrnMat = track(
    new THREE.MeshStandardMaterial({ color: '#c89838', roughness: 0.34, metalness: 0.84 }),
  );
  const shrineVermMat = track(
    new THREE.MeshStandardMaterial({ color: '#a82c18', roughness: 0.72, metalness: 0.04 }),
  );

  const baseMesh = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.76, 4.5)), stoneMat);
  baseMesh.position.y = 0.38;
  shrine.add(baseMesh);

  const hallBody = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 3.1, 3.0)), plasterMat);
  hallBody.position.set(0, 2.25, -0.2);
  shrine.add(hallBody);

  const shoji = new THREE.Mesh(track(new THREE.PlaneGeometry(3.2, 2.15)), shojiMat);
  shoji.position.set(0, 1.98, 1.32);
  shrine.add(shoji);
  // Crisp dark cedar kumiko lattice bars across shoji doorway
  for (const sx of [-1.2, -0.4, 0.4, 1.2]) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 2.18, 0.04)), cedarTimberMat);
    bar.position.set(sx, 1.98, 1.34);
    shrine.add(bar);
  }
  for (const sy of [1.3, 1.98, 2.66]) {
    const bar = new THREE.Mesh(track(new THREE.BoxGeometry(3.24, 0.05, 0.04)), cedarTimberMat);
    bar.position.set(0, sy, 1.34);
    shrine.add(bar);
  }

  const colGeo = track(new THREE.CylinderGeometry(0.115, 0.125, 3.05, 18));
  for (const cx of [-2.4, -1.2, 1.2, 2.4]) {
    const col = new THREE.Mesh(colGeo, shrineVermMat);
    col.position.set(cx, 2.22, 1.55);
    shrine.add(col);
  }
  // Vermilion veranda railing (`高欄` kōran) with brass giboshi finials + wooden entrance stairs (`木階`) + saisen-bako offering box!
  const lintelBeam = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.2, 0.24)), shrineVermMat);
  lintelBeam.position.set(0, 3.45, 1.55);
  shrine.add(lintelBeam);

  // Wooden veranda deck + kōran railings flanking the front entrance
  const verandaDeck = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 0.14, 1.25)), cedarTimberMat);
  verandaDeck.position.set(0, 0.82, 1.62);
  shrine.add(verandaDeck);
  for (const side of [-1, 1]) {
    const railTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.08, 0.1)), shrineVermMat);
    railTop.position.set(side * 2.25, 1.48, 2.18);
    shrine.add(railTop);
    const railMid = new THREE.Mesh(track(new THREE.BoxGeometry(2.05, 0.06, 0.08)), shrineVermMat);
    railMid.position.set(side * 2.25, 1.18, 2.18);
    shrine.add(railMid);
    for (const px of [1.28, 2.25, 3.22]) {
      const rPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.72, 0.11)), shrineVermMat);
      rPost.position.set(side * px, 1.18, 2.18);
      shrine.add(rPost);
      const giboshi = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.032, 0.065, 0.14, 10)),
        goldOrnMat,
      );
      giboshi.position.set(side * px, 1.59, 2.18);
      shrine.add(giboshi);
    }
  }
  // 4 carved timber entrance steps (`木階` kizahashi) + slatted wooden saisen-bako offering box!
  for (let st = 0; st < 4; st++) {
    const stair = new THREE.Mesh(track(new THREE.BoxGeometry(2.3, 0.16, 0.34)), cedarTimberMat);
    stair.position.set(0, 0.14 + st * 0.19, 2.95 - st * 0.28);
    shrine.add(stair);
  }
  const saisenBox = new THREE.Mesh(track(new THREE.BoxGeometry(1.55, 0.62, 0.68)), cedarTimberMat);
  saisenBox.position.set(0, 1.18, 1.98);
  shrine.add(saisenBox);
  for (let sl = -2; sl <= 2; sl++) {
    const slat = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.035, 0.055)), shrineVermMat);
    slat.position.set(0, 1.5, 1.98 + sl * 0.11);
    shrine.add(slat);
  }
  // Multi-tiered tokyō wooden roof-eave bracket sets (`斗栱`) atop each vermilion column!
  for (const cx of [-2.4, -1.2, 1.2, 2.4]) {
    const brk1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.14, 0.44)), cedarTimberMat);
    brk1.position.set(cx, 3.6, 1.58);
    shrine.add(brk1);
    const brk2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.12, 0.62)), shrineVermMat);
    brk2.position.set(cx, 3.72, 1.66);
    shrine.add(brk2);
  }

  // Sacred Braided Straw Shimenawa Rope (`しめ縄`) + White Paper Shide (`紙垂`) + Brass Suzu Bell!
  const shimeCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-1.35, 3.22, 1.65),
    new THREE.Vector3(0, 2.94, 1.7),
    new THREE.Vector3(1.35, 3.22, 1.65),
  );
  shrine.add(
    new THREE.Mesh(track(new THREE.TubeGeometry(shimeCurve, 24, 0.11, 12, false)), strawRopeMat),
  );
  const shideGeo = track(new THREE.PlaneGeometry(0.14, 0.34));
  for (const sx of [-0.88, -0.32, 0.32, 0.88]) {
    const shide = new THREE.Mesh(shideGeo, paperWhiteMat);
    shide.position.set(sx, 2.86, 1.72);
    shide.rotation.z = sx * 0.18;
    shrine.add(shide);
  }
  const suzuBell = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 20, 16)), goldOrnMat);
  suzuBell.position.set(0, 2.74, 1.62);
  shrine.add(suzuBell);
  const bellRope = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 12)),
    bibCrimsonMat,
  );
  bellRope.position.set(0, 1.82, 1.62);
  shrine.add(bellRope);

  // Sculpted Curved-Eave Japanese Irimoya (`入母屋`) Kawara Tiled Shrine Roof + Tile Ribs + Gold Ridge Finials!
  const buildCurvedRoofSlope = (
    width: number,
    depth: number,
    height: number,
    yBase: number,
    zDir: 1 | -1,
  ) => {
    const nx = 24;
    const nz = 12;
    const geo = track(new THREE.PlaneGeometry(width, depth, nx, nz));
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i); // +depth/2 = ridge, -depth/2 = eave
      const tSlope = (ly + depth * 0.5) / depth; // 0 = outer eave, 1 = upper ridge
      const xFrac = Math.abs(lx) / (width * 0.5);
      // Graceful traditional Japanese concave roof swoop + upturned corner eaves (`反り`)!
      const swoopY = height * tSlope ** 1.48;
      const cornerLift = xFrac ** 2.4 * (1 - tSlope) * 0.42;
      const zCoord = zDir * ((1 - tSlope) * depth * 0.96);
      const ribWave = Math.sin(lx * 14.0) * 0.024;
      pos.setXYZ(i, lx, yBase + swoopY + cornerLift + ribWave, zCoord);
    }
    if (zDir < 0) {
      // Flip winding for rear slope so normals face outward/upward
      const idx = geo.index;
      if (idx) {
        for (let k = 0; k < idx.count; k += 3) {
          const b = idx.getX(k + 1);
          const c = idx.getX(k + 2);
          idx.setX(k + 1, c);
          idx.setX(k + 2, b);
        }
        idx.needsUpdate = true;
      }
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roofTileMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  shrine.add(buildCurvedRoofSlope(8.2, 3.1, 2.05, 3.55, 1));
  shrine.add(buildCurvedRoofSlope(8.2, 3.1, 2.05, 3.55, -1));

  // Decorative wooden gable tympanum & projecting eave rafters (`垂木`)
  const gableGeo = track(new THREE.BoxGeometry(6.2, 1.55, 2.4));
  const gable = new THREE.Mesh(gableGeo, cedarTimberMat);
  gable.position.set(0, 4.45, 0);
  shrine.add(gable);

  const eaveRafterGeo = track(new THREE.BoxGeometry(0.08, 0.08, 0.85));
  for (let rx = -3.4; rx <= 3.41; rx += 0.48) {
    const raf = new THREE.Mesh(eaveRafterGeo, cedarTimberMat);
    raf.position.set(rx, 3.54, 2.55);
    raf.rotation.x = 0.34;
    shrine.add(raf);
  }

  // Ornate gold ridge beam (`大棟`) + upturned corner onigawara finials (`鬼瓦`)
  const ridge = new THREE.Mesh(track(new THREE.BoxGeometry(8.35, 0.28, 0.34)), goldOrnMat);
  ridge.position.set(0, 5.72, 0.0);
  shrine.add(ridge);
  for (const gx of [-4.15, 4.15]) {
    const finial = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.18, 0.24, 0.46, 12)),
      goldOrnMat,
    );
    finial.position.set(gx, 5.9, 0);
    finial.rotation.z = gx > 0 ? -0.22 : 0.22;
    shrine.add(finial);
  }

  const shrineGlow = new THREE.PointLight('#f5a64a', 8.5, 11, 1.6);
  shrineGlow.position.set(0, 2.2, 2.2);
  shrine.add(shrineGlow);
  scene.add(shrine);

  // 6. Seamless Wide Forward-Hemisphere Misty Kyoto Mountain & Golden Autumn Sky Dome!
  //    Wraps 195° cleanly in z <= 0 so it NEVER crosses behind portalCam in z > 0 while eliminating ALL horizon cutoffs!
  const kyotoSkyGeo = track(
    new THREE.CylinderGeometry(82, 82, 74, 48, 1, true, Math.PI * 0.46, Math.PI * 1.08),
  );
  const kyotoSkyMat = track(
    new THREE.MeshBasicMaterial({ map: skyTex, fog: false, side: THREE.BackSide }),
  );
  const kyotoSky = new THREE.Mesh(kyotoSkyGeo, kyotoSkyMat);
  kyotoSky.position.set(0, 22.0, -2.0);
  scene.add(kyotoSky);

  const kyotoSkyCap = new THREE.Mesh(
    track(new THREE.CircleGeometry(84, 32)),
    track(new THREE.MeshBasicMaterial({ color: '#4f7ba8', fog: false, side: THREE.DoubleSide })),
  );
  kyotoSkyCap.rotation.x = Math.PI / 2;
  kyotoSkyCap.position.set(0, 58.8, -4.0);
  scene.add(kyotoSkyCap);
}
