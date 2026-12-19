import * as THREE from 'three/webgpu';
import { createTokyoNeonSignTexture } from '../../textures';
import { addBox, addCyl, type TokyoArchitectureKit } from './architecture-kit';

export interface ProjectingNeonSignSpec {
  chars: string[];
  bg: string;
  fg: string;
  border: string;
  vertical: boolean;
  pos: [number, number, number];
  size: [number, number];
  emissiveGain: number;
  /** Direction vector from sign center toward the wall it bolts onto: -1/+1 along X, or 'backZ' for -Z wall */
  anchorDir: -1 | 1 | 'backZ' | 'frontZ';
  rotY?: number;
}

/** Projecting illuminated Japanese signboard (`袖看板`) mounted on a 3D twin-strut steel truss frame */
export function buildTokyoProjectingSign(
  kit: TokyoArchitectureKit,
  spec: ProjectingNeonSignSpec,
  phaseIndex: number,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
  if (spec.rotY) g.rotation.y = spec.rotY;

  const tex = kit.track(
    createTokyoNeonSignTexture(spec.chars, spec.bg, spec.fg, spec.border, spec.vertical),
  );
  const mat = kit.track(
    new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: '#ffffff',
      emissiveIntensity: spec.emissiveGain,
      roughness: 0.24,
    }),
  );

  const [sw, sh] = spec.size;
  const depth = 0.18;
  const boxGeo = kit.track(new THREE.BoxGeometry(sw, sh, depth));
  const mesh = new THREE.Mesh(boxGeo, [
    kit.darkSteelMat,
    kit.darkSteelMat,
    kit.darkSteelMat,
    kit.darkSteelMat,
    mat,
    mat,
  ]);
  g.add(mesh);

  // Outer steel framing trim rails along top & bottom of sign box
  addBox(g, kit, kit.galvSteelMat, sw + 0.06, 0.055, depth + 0.04, 0, sh * 0.5 + 0.025, 0);
  addBox(g, kit, kit.galvSteelMat, sw + 0.06, 0.055, depth + 0.04, 0, -sh * 0.5 - 0.025, 0);

  // 3D Twin-Strut Steel Truss Mounting Bracket anchoring sign to facade wall!
  if (spec.anchorDir === -1 || spec.anchorDir === 1) {
    const dir = spec.anchorDir;
    const armLen = 0.95;
    const armX = dir * (sw * 0.5 + armLen * 0.5 - 0.04);
    for (const ay of [-sh * 0.36, sh * 0.36]) {
      addBox(g, kit, kit.darkSteelMat, armLen, 0.065, 0.065, armX, ay, 0);
    }
    // Diagonal steel brace + vertical wall anchor flange plate
    addBox(g, kit, kit.darkSteelMat, armLen * 1.08, 0.045, 0.045, armX, 0, 0, 0, 0, dir * 0.52);
    addBox(g, kit, kit.galvSteelMat, 0.06, sh * 0.84, 0.24, dir * (sw * 0.5 + armLen - 0.05), 0, 0);
  } else {
    const zSign = spec.anchorDir === 'backZ' ? -1 : 1;
    for (const sx of [-sw * 0.35, sw * 0.35]) {
      addBox(g, kit, kit.darkSteelMat, 0.07, 0.07, 0.42, sx, sh * 0.32, zSign * 0.22);
      addBox(g, kit, kit.darkSteelMat, 0.07, 0.07, 0.42, sx, -sh * 0.32, zSign * 0.22);
    }
  }

  kit.neonMats.push({ mat, base: spec.emissiveGain, phase: phaseIndex * 1.37 });
  return g;
}

export interface SkylineTowerSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  crownHex: string;
  style: 'glass' | 'darkConcrete' | 'stepped' | 'cylinder';
  rotY?: number;
}

/** Articulated tall Tokyo skyline skyscraper with stepped setback, corner fins, illuminated floor strips & spire */
export function buildTokyoSkylineTower(
  kit: TokyoArchitectureKit,
  spec: SkylineTowerSpec,
  tIdx: number,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(spec.x, 0, spec.z);
  if (spec.rotY) g.rotation.y = spec.rotY;

  const isGlass = spec.style === 'glass' || spec.style === 'stepped' || spec.style === 'cylinder';
  const mainMat = isGlass ? kit.curtainMat : kit.facadeMats.ceramicCharcoal;

  if (spec.style === 'cylinder') {
    const cylGeo = kit.track(new THREE.CylinderGeometry(spec.w * 0.48, spec.w * 0.52, spec.h, 24));
    const mesh = new THREE.Mesh(cylGeo, mainMat);
    mesh.position.y = spec.h * 0.5;
    g.add(mesh);
    // Horizontal structural spandrel rings around cylindrical tower
    for (let ry = 4.0; ry < spec.h - 1.5; ry += 4.2) {
      const ringGeo = kit.track(
        new THREE.CylinderGeometry(spec.w * 0.515, spec.w * 0.515, 0.22, 24),
      );
      const ring = new THREE.Mesh(ringGeo, kit.darkSteelMat);
      ring.position.y = ry;
      g.add(ring);
    }
    const crownMat = kit.track(new THREE.MeshBasicMaterial({ color: spec.crownHex }));
    const crownGeo = kit.track(new THREE.CylinderGeometry(spec.w * 0.5, spec.w * 0.5, 0.2, 24));
    const crown = new THREE.Mesh(crownGeo, crownMat);
    crown.position.y = spec.h - 0.45;
    g.add(crown);
  } else {
    // Lower main tower shaft
    const lowerH = spec.style === 'stepped' ? spec.h * 0.72 : spec.h;
    addBox(g, kit, mainMat, spec.w, lowerH, spec.d, 0, lowerH * 0.5, 0);

    // Architectural corner vertical structural ribs/fins (`コーナー柱`)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(
          g,
          kit,
          kit.darkSteelMat,
          0.32,
          lowerH,
          0.32,
          sx * (spec.w * 0.5 - 0.04),
          lowerH * 0.5,
          sz * (spec.d * 0.5 - 0.04),
        );
      }
    }

    // Stepped upper setback tower crown (`セットバック`)
    if (spec.style === 'stepped') {
      const upperH = spec.h * 0.28;
      addBox(g, kit, mainMat, spec.w * 0.74, upperH, spec.d * 0.74, 0, lowerH + upperH * 0.5, 0);
      addBox(g, kit, kit.darkSteelMat, spec.w * 0.78, 0.26, spec.d * 0.78, 0, lowerH + 0.13, 0);
    }

    // Illuminated sky-lobby / office strip accents on dark concrete towers
    if (spec.style === 'darkConcrete') {
      const stripMat = kit.track(
        new THREE.MeshBasicMaterial({
          color: tIdx % 2 === 0 ? '#5ea4d4' : '#d6a468',
        }),
      );
      for (let fy = 3.2; fy < lowerH - 1.8; fy += 2.6) {
        if ((Math.round(fy) + tIdx) % 3 === 0) continue;
        addBox(g, kit, stripMat, spec.w * 0.84, 0.14, spec.d + 0.08, 0, fy, 0);
      }
    }

    // Glowing architectural neon crown band near roof parapet
    const crownW = spec.style === 'stepped' ? spec.w * 0.76 : spec.w + 0.1;
    const crownD = spec.style === 'stepped' ? spec.d * 0.76 : spec.d + 0.1;
    const crownMat = kit.track(new THREE.MeshBasicMaterial({ color: spec.crownHex }));
    addBox(g, kit, crownMat, crownW, 0.22, crownD, 0, spec.h - 0.42, 0);
  }

  // Rooftop mechanical penthouse + rooftop steel billboard frame + tall spire + red aviation beacon
  addBox(
    g,
    kit,
    kit.darkSteelMat,
    spec.w * 0.44,
    1.4,
    spec.d * 0.44,
    -spec.w * 0.12,
    spec.h + 0.7,
    0,
  );
  if (spec.h >= 20) {
    const spireH = 4.2 + (tIdx % 3) * 1.4;
    addCyl(g, kit, kit.darkSteelMat, 0.055, spireH, spec.w * 0.16, spec.h + spireH * 0.5, 0);
    const beacon = new THREE.Mesh(kit.beaconSphere, kit.beaconMat);
    beacon.position.set(spec.w * 0.16, spec.h + spireH + 0.12, 0);
    g.add(beacon);
  }

  return g;
}
