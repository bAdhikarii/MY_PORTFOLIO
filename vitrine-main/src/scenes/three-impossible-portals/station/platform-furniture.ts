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

export function addStationPlatformFurniture(
  stationScene: THREE.Scene,
  baseMats: StationPlatformBaseMaterials,
  steelMats: StationTrackAndSteelMaterials,
  track: TrackDisposable,
): void {
  const { timetableTex } = baseMats;
  const { darkSteelMat, galvPipeMat, footingBasaltMat } = steelMats;

  // 8. Clean Sculpted Weathered Brushed-Stainless Japanese Station Recycling Bin (`ゴミ箱`)
  //    Anisotropic brush grain + vertical rain streaks + dusty lower skirt so it reads as aged sheet-metal, never smooth chrome plastic!
  const trashMat = track(
    new THREE.MeshStandardNodeMaterial({
      envMapIntensity: 0.95,
    }),
  );
  {
    const wp = positionWorld;
    const brushGrain = mx_fractal_noise_float(
      vec3(wp.x.mul(18.0), wp.y.mul(52.0), wp.z.mul(18.0)),
      3,
      2.1,
      0.5,
    )
      .mul(0.5)
      .add(0.5);
    const rainStreak = mx_fractal_noise_float(
      vec3(wp.x.mul(22.0), wp.y.mul(2.8), wp.z.mul(22.0)),
      3,
      2.0,
      0.52,
    )
      .mul(0.5)
      .add(0.5);
    const scuff = mx_fractal_noise_float(wp.mul(9.5), 3, 2.0, 0.55).mul(0.5).add(0.5);
    const baseGrime = smoothstep(float(0.03), float(0.3), wp.y).oneMinus();
    const grimeMask = clamp(
      baseGrime.mul(0.65).add(smoothstep(float(0.64), float(0.88), scuff).mul(0.28)),
      float(0),
      float(1),
    );
    const steelCol = mix(vec3(0.36, 0.4, 0.45), vec3(0.56, 0.6, 0.66), brushGrain).mul(
      mix(float(0.86), float(1.06), rainStreak),
    );
    const grimeCol = vec3(0.18, 0.19, 0.21);
    trashMat.colorNode = mix(steelCol, grimeCol, grimeMask.mul(0.55));
    trashMat.roughnessNode = clamp(
      mix(float(0.38), float(0.64), scuff)
        .add(grimeMask.mul(0.22))
        .sub(smoothstep(float(0.6), float(0.9), rainStreak).mul(0.08)),
      float(0.34),
      float(0.86),
    );
    trashMat.metalnessNode = mix(float(0.78), float(0.36), grimeMask);
    trashMat.normalNode = proceduralBumpNormal(brushGrain.mul(0.65).add(scuff.mul(0.35)), 0.0038);
  }
  const trashGroup = new THREE.Group();
  trashGroup.position.set(2.58, 0.0, -3.68);
  trashGroup.rotation.y = -0.08;

  const trashRubberBase = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.245, 0.26, 0.055, 32)),
    darkSteelMat,
  );
  trashRubberBase.position.y = 0.0275;
  trashGroup.add(trashRubberBase);

  const trashBody = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.235, 0.228, 0.72, 36)),
    trashMat,
  );
  trashBody.position.y = 0.415;
  trashBody.castShadow = true;
  trashBody.receiveShadow = true;
  trashGroup.add(trashBody);

  // Subtle rolled stainless reinforcement bands + clean beveled lid rim + recessed dark interior drop opening
  for (const ry of [0.22, 0.56, 0.77]) {
    const band = new THREE.Mesh(track(new THREE.TorusGeometry(0.237, 0.008, 10, 36)), trashMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = ry;
    trashGroup.add(band);
  }
  const trashRim = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.242, 0.242, 0.06, 36, 1, true)),
    trashMat,
  );
  trashRim.position.y = 0.79;
  trashGroup.add(trashRim);

  const trashInterior = new THREE.Mesh(track(new THREE.CircleGeometry(0.22, 32)), footingBasaltMat);
  trashInterior.rotation.x = -Math.PI / 2;
  trashInterior.position.y = 0.775;
  trashGroup.add(trashInterior);

  // Clean domed stainless swing-hood top with dark recessed front deposit mouth
  const trashDome = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.238, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.46)),
    trashMat,
  );
  trashDome.position.y = 0.79;
  trashDome.castShadow = true;
  trashGroup.add(trashDome);

  const trashSlot = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.22, 0.11, 0.04)),
    footingBasaltMat,
  );
  trashSlot.position.set(0, 0.87, 0.205);
  trashSlot.rotation.x = -0.35;
  trashGroup.add(trashSlot);

  stationScene.add(trashGroup);

  // 9. Recessed Z-Fighting-Free Backlit `時刻表 TIMETABLE` Display Stand with Weather Hood & Bolts!
  const ttGroup = new THREE.Group();
  ttGroup.position.set(-1.55, 0.0, -3.58);
  ttGroup.rotation.y = 0.2;
  const ttLegGeo = track(new THREE.CylinderGeometry(0.026, 0.028, 1.88, 14));
  const ttFootGeo = track(new THREE.CylinderGeometry(0.068, 0.072, 0.025, 14));
  for (const lx of [-0.42, 0.42]) {
    const leg = new THREE.Mesh(ttLegGeo, darkSteelMat);
    leg.position.set(lx, 0.94, 0);
    leg.castShadow = true;
    ttGroup.add(leg);
    const foot = new THREE.Mesh(ttFootGeo, darkSteelMat);
    foot.position.set(lx, 0.012, 0);
    ttGroup.add(foot);
  }
  const ttCase = new THREE.Mesh(track(new THREE.BoxGeometry(0.96, 1.18, 0.11)), darkSteelMat);
  ttCase.position.set(0, 1.56, 0);
  ttCase.castShadow = true;
  ttGroup.add(ttCase);
  const ttHood = new THREE.Mesh(track(new THREE.BoxGeometry(1.02, 0.05, 0.24)), darkSteelMat);
  ttHood.position.set(0, 2.16, 0.05);
  ttHood.rotation.x = 0.12;
  ttGroup.add(ttHood);
  const ttPanel = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.84, 1.06)),
    track(
      new THREE.MeshStandardMaterial({
        color: '#b2b8c0',
        map: timetableTex,
        emissiveMap: timetableTex,
        emissive: '#e6dec8',
        emissiveIntensity: 0.4,
        roughness: 0.54,
      }),
    ),
  );
  ttPanel.position.set(0, 1.56, 0.062);
  ttGroup.add(ttPanel);
  stationScene.add(ttGroup);

  // 10. Detailed 3×3 Japanese Coin Lockers (`コインロッカー`) with Weathered Painted Sheet-Metal, Chamfered Frame Trim, Coin Slots & Vent Grille!
  const lockerGroup = new THREE.Group();
  lockerGroup.position.set(4.82, 0.0, -3.86);
  const lockerBodyMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.32,
    }),
  );
  {
    const wp = positionWorld;
    const nL = mx_fractal_noise_float(wp.mul(8.0), 3, 2.1, 0.5).mul(0.5).add(0.5);
    const lowDamp = smoothstep(float(0.02), float(0.35), wp.y).oneMinus();
    lockerBodyMat.colorNode = mix(vec3(0.18, 0.22, 0.27), vec3(0.26, 0.31, 0.37), nL).mul(
      float(1.0).sub(lowDamp.mul(0.28)),
    );
    lockerBodyMat.roughnessNode = clamp(
      mix(float(0.54), float(0.78), nL).add(lowDamp.mul(0.12)),
      float(0.48),
      float(0.88),
    );
    lockerBodyMat.normalNode = proceduralBumpNormal(nL, 0.0026);
  }
  const lockerDoorMat = track(
    new THREE.MeshStandardNodeMaterial({
      metalness: 0.38,
    }),
  );
  {
    const wp = positionWorld;
    const nD = mx_fractal_noise_float(wp.mul(10.5), 3, 2.0, 0.5).mul(0.5).add(0.5);
    lockerDoorMat.colorNode = mix(vec3(0.28, 0.33, 0.4), vec3(0.38, 0.44, 0.52), nD);
    lockerDoorMat.roughnessNode = clamp(
      mix(float(0.46), float(0.68), nD),
      float(0.42),
      float(0.76),
    );
    lockerDoorMat.normalNode = proceduralBumpNormal(nD, 0.0022);
  }
  const lockerBase = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 0.07, 0.56)), darkSteelMat);
  lockerBase.position.y = 0.035;
  lockerGroup.add(lockerBase);
  const lockerFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 1.66, 0.52)), lockerBodyMat);
  lockerFrame.position.y = 0.88;
  lockerFrame.castShadow = true;
  lockerFrame.receiveShadow = true;
  lockerGroup.add(lockerFrame);
  // Chamfered outer side corner trims & sloped rain hood on lockers so silhouette reads architectural in macro M9
  const lockerTrimGeo = track(new THREE.BoxGeometry(0.032, 1.72, 0.032));
  for (const sx of [-0.59, 0.59]) {
    for (const sz of [-0.26, 0.26]) {
      const tr = new THREE.Mesh(lockerTrimGeo, darkSteelMat);
      tr.position.set(sx, 0.9, sz);
      tr.rotation.y = Math.PI / 4;
      lockerGroup.add(tr);
    }
  }
  const lockerHeader = new THREE.Mesh(track(new THREE.BoxGeometry(1.22, 0.14, 0.56)), darkSteelMat);
  lockerHeader.position.y = 1.76;
  lockerGroup.add(lockerHeader);
  const doorCellGeo = track(new THREE.BoxGeometry(0.33, 0.48, 0.032));
  const handleGeo = track(new THREE.BoxGeometry(0.022, 0.088, 0.032));
  const lockCylGeo = track(new THREE.CylinderGeometry(0.013, 0.013, 0.026, 12));
  lockCylGeo.rotateX(Math.PI / 2);
  const coinBoxGeo = track(new THREE.BoxGeometry(0.06, 0.11, 0.024));
  const ventSlotGeo = track(new THREE.BoxGeometry(0.18, 0.012, 0.018));
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = -0.37 + col * 0.37;
      const cy = 0.35 + row * 0.52;
      const cell = new THREE.Mesh(doorCellGeo, lockerDoorMat);
      cell.position.set(cx, cy, 0.265);
      lockerGroup.add(cell);
      const h = new THREE.Mesh(handleGeo, darkSteelMat);
      h.position.set(cx + 0.115, cy - 0.04, 0.286);
      lockerGroup.add(h);
      const cBox = new THREE.Mesh(coinBoxGeo, darkSteelMat);
      cBox.position.set(cx + 0.11, cy + 0.09, 0.282);
      lockerGroup.add(cBox);
      const lock = new THREE.Mesh(lockCylGeo, galvPipeMat);
      lock.position.set(cx + 0.11, cy + 0.06, 0.295);
      lockerGroup.add(lock);
      for (const vy of [-0.17, -0.14]) {
        const vs = new THREE.Mesh(ventSlotGeo, darkSteelMat);
        vs.position.set(cx - 0.03, cy + vy, 0.278);
        lockerGroup.add(vs);
      }
    }
  }
  stationScene.add(lockerGroup);

  // 11. Detailed Brushed-Steel Japanese IC-Card Reader Stanchion (`Suica / PASMO IC`) positioned naturally
  //     at the sheltered platform canopy entrance (100% unobstructed from Shot 1 at every doorway rotation angle!)
  const icGroup = new THREE.Group();
  icGroup.position.set(-1.42, 0.0, -2.18);
  icGroup.rotation.y = 0.32;
  const icBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.045, 0.32)), darkSteelMat);
  icBase.position.y = 0.022;
  icGroup.add(icBase);
  const icBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.92, 0.2)), darkSteelMat);
  icBody.position.y = 0.48;
  icBody.castShadow = true;
  icGroup.add(icBody);
  const icSideTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.88, 0.06)), galvPipeMat);
  icSideTrim.position.set(0, 0.48, 0.02);
  icGroup.add(icSideTrim);
  const icHead = new THREE.Mesh(track(new THREE.BoxGeometry(0.23, 0.12, 0.24)), galvPipeMat);
  icHead.position.set(0, 0.95, 0.02);
  icHead.rotation.x = 0.34;
  icGroup.add(icHead);
  const icBezel = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.072, 0.008, 10, 24)),
    darkSteelMat,
  );
  icBezel.position.set(0, 1.01, 0.035);
  icBezel.rotation.x = -Math.PI / 2 + 0.34;
  icGroup.add(icBezel);
  const icPad = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.068, 24)),
    track(
      new THREE.MeshStandardMaterial({
        color: '#88f2ff',
        emissive: '#22d4ff',
        emissiveIntensity: 2.2,
      }),
    ),
  );
  icPad.position.set(0, 1.012, 0.036);
  icPad.rotation.x = -Math.PI / 2 + 0.34;
  icGroup.add(icPad);
  stationScene.add(icGroup);
}
