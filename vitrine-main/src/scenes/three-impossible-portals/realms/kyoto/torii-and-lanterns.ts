import * as THREE from 'three/webgpu';
import type { HeroGeometryMap, TrackDisposable } from '../../types';
import { kyotoGroundY, type KyotoMaterials, trailY } from './materials';

export interface KyotoLanternLight {
  light: THREE.PointLight;
  phase: number;
}

export function addKyotoToriiAndLanterns(
  scene: THREE.Scene,
  heroGeos: HeroGeometryMap,
  mats: KyotoMaterials,
  track: TrackDisposable,
): KyotoLanternLight[] {
  const { toriiVermilionMat, toriiDarkMat, plaqueMat, lanternStoneMat, fireboxMat } = mats;

  // 2. 6 Grand Curved Myōjin Torii Gates (`z = -5.6` to `-15.6`, opening cleanly onto the sunlit summit shrine courtyard!)
  const plaqueGeo = track(new THREE.PlaneGeometry(0.54, 0.78));
  const plaqueBackGeo = track(new THREE.BoxGeometry(0.58, 0.82, 0.07));
  const plaqueBackMat = track(
    new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.45, metalness: 0.3 }),
  );

  for (let i = 0; i < 6; i++) {
    const tz = -5.6 - i * 2.0;
    const ty = trailY(tz);
    const gate = new THREE.Group();
    gate.position.set(0, ty, tz);
    gate.scale.setScalar(0.88);

    const verm = new THREE.Mesh(heroGeos.torii_vermilion, toriiVermilionMat);
    verm.castShadow = true;
    verm.receiveShadow = true;
    gate.add(verm);

    const dark = new THREE.Mesh(heroGeos.torii_dark, toriiDarkMat);
    dark.castShadow = true;
    dark.receiveShadow = true;
    gate.add(dark);

    const pBack = new THREE.Mesh(plaqueBackGeo, plaqueBackMat);
    pBack.position.set(0, 3.62, 0.14);
    gate.add(pBack);

    const pFace = new THREE.Mesh(plaqueGeo, plaqueMat);
    pFace.position.set(0, 3.62, 0.18);
    gate.add(pFace);

    scene.add(gate);
  }

  // 3. 6 Carved Kasuga Stone Lanterns with Flickering Warm Fireboxes
  const fireboxGeo = track(new THREE.BoxGeometry(0.24, 0.26, 0.24));
  const lanternLights: { light: THREE.PointLight; phase: number }[] = [];

  for (let i = 0; i < 3; i++) {
    const lz = -3.6 - i * 6.5;
    const ly = trailY(lz);
    for (const side of [-1, 1]) {
      const lx = side * 2.52;
      const lg = new THREE.Group();
      lg.position.set(lx, ly + 0.04, lz);
      lg.scale.setScalar(0.95);

      const stone = new THREE.Mesh(heroGeos.kyoto_lantern_stone, lanternStoneMat);
      stone.castShadow = true;
      stone.receiveShadow = true;
      lg.add(stone);

      const core = new THREE.Mesh(fireboxGeo, fireboxMat);
      core.position.set(0, 1.24, 0);
      lg.add(core);

      if (i < 2) {
        const pt = new THREE.PointLight('#ffb958', 8.5, 6.5, 1.6);
        pt.position.set(0, 1.26, 0);
        lg.add(pt);
        lanternLights.push({ light: pt, phase: i * 1.9 + side });
      }
      scene.add(lg);
    }
  }

  // Extra weathered stone lanterns & miniature vermilion hillside sub-torii nestled deeper in the woods
  // (rewards extreme oblique left/right orbits with authentic Fushimi Inari mountain trail depth!)
  for (const [lx, lz] of [
    [-7.2, -5.4],
    [7.4, -6.2],
    [-9.6, -12.8],
    [9.4, -13.6],
    [-11.8, -21.2],
    [11.6, -21.8],
  ] as const) {
    const lg = new THREE.Group();
    lg.position.set(lx, kyotoGroundY(lx, lz) - 0.08, lz);
    lg.scale.setScalar(0.92);
    lg.add(new THREE.Mesh(heroGeos.kyoto_lantern_stone, lanternStoneMat));
    const core = new THREE.Mesh(fireboxGeo, fireboxMat);
    core.position.set(0, 1.24, 0);
    lg.add(core);
    scene.add(lg);
  }
  for (const [tx, tz, rotY, sc] of [
    [-8.6, -7.8, 0.55, 0.62],
    [8.8, -8.6, -0.52, 0.62],
    [-13.2, -16.5, 0.42, 0.58],
    [13.4, -17.2, -0.46, 0.58],
  ] as const) {
    const subGate = new THREE.Group();
    subGate.position.set(tx, kyotoGroundY(tx, tz) - 0.14, tz);
    subGate.rotation.y = rotY;
    subGate.scale.setScalar(sc);
    subGate.add(new THREE.Mesh(heroGeos.torii_vermilion, toriiVermilionMat));
    subGate.add(new THREE.Mesh(heroGeos.torii_dark, toriiDarkMat));
    scene.add(subGate);
  }

  return lanternLights;
}
