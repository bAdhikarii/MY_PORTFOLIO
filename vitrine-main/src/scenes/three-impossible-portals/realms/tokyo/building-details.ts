import * as THREE from 'three/webgpu';
import { addBox, addCyl, type TokyoArchitectureKit } from './architecture-kit';

/** Mounted Japanese exterior AC condenser unit (`室外機`) on steel L-brackets with fan housing & refrigerant pipe */
export function addACCondenserUnit(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  x: number,
  y: number,
  frontZ: number,
): void {
  // Twin galvanized L-brackets anchored into facade wall
  for (const bx of [-0.26, 0.26]) {
    addBox(parent, kit, kit.galvSteelMat, 0.04, 0.04, 0.42, x + bx, y - 0.27, frontZ + 0.19);
    addBox(parent, kit, kit.galvSteelMat, 0.04, 0.34, 0.04, x + bx, y - 0.42, frontZ + 0.02);
    addBox(
      parent,
      kit,
      kit.galvSteelMat,
      0.032,
      0.032,
      0.42,
      x + bx,
      y - 0.39,
      frontZ + 0.18,
      0.62,
    );
  }
  // Main louvered AC housing box
  addBox(parent, kit, kit.acBodyMat, 0.74, 0.52, 0.34, x, y, frontZ + 0.21);
  // Recessed dark circular fan shroud + protective hub
  addCyl(parent, kit, kit.darkSteelMat, 0.19, 0.03, x - 0.11, y, frontZ + 0.38, Math.PI / 2);
  addCyl(parent, kit, kit.galvSteelMat, 0.05, 0.042, x - 0.11, y, frontZ + 0.39, Math.PI / 2);
  // Horizontal fan grille bars
  for (const gy of [-0.1, 0, 0.1]) {
    addBox(parent, kit, kit.galvSteelMat, 0.34, 0.015, 0.018, x - 0.11, y + gy, frontZ + 0.398);
  }
  // Side service valve panel + white insulated refrigerant conduit entering wall
  addBox(parent, kit, kit.shutterMat, 0.16, 0.36, 0.02, x + 0.23, y - 0.02, frontZ + 0.382);
  addCyl(parent, kit, kit.acConduitMat, 0.032, 0.48, x + 0.41, y + 0.06, frontZ + 0.12);
  addCyl(
    parent,
    kit,
    kit.acConduitMat,
    0.032,
    0.16,
    x + 0.38,
    y + 0.29,
    frontZ + 0.06,
    Math.PI / 2,
  );
}

/** 3D projecting steel & frosted-glass Japanese urban balcony (`バルコニー`) */
export function addBalcony(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  x: number,
  y: number,
  frontZ: number,
  width: number,
  useFrostedGlass: boolean,
): void {
  const depth = 0.74;
  // Concrete/steel cantilevered balcony deck slab + underside drip trim
  addBox(parent, kit, kit.granitePlinthMat, width, 0.13, depth, x, y, frontZ + depth * 0.5);
  addBox(parent, kit, kit.darkSteelMat, width + 0.04, 0.045, 0.06, x, y + 0.07, frontZ + depth);

  const railH = 0.96;
  // Top handrail & lower bar
  addBox(parent, kit, kit.galvSteelMat, width, 0.045, 0.05, x, y + railH, frontZ + depth - 0.03);
  addBox(parent, kit, kit.darkSteelMat, width, 0.035, 0.04, x, y + 0.18, frontZ + depth - 0.03);

  // Side return railings
  for (const s of [-1, 1]) {
    const sx = x + s * (width * 0.5 - 0.025);
    addBox(parent, kit, kit.galvSteelMat, 0.04, 0.045, depth, sx, y + railH, frontZ + depth * 0.5);
    addBox(
      parent,
      kit,
      kit.darkSteelMat,
      0.045,
      railH,
      0.045,
      sx,
      y + railH * 0.5,
      frontZ + depth - 0.03,
    );
  }

  if (useFrostedGlass) {
    // Modern frosted-acrylic/glass Tokyo apartment balcony balustrade with vertical dividers
    addBox(
      parent,
      kit,
      kit.frostedGlassMat,
      width - 0.12,
      railH - 0.22,
      0.024,
      x,
      y + 0.18 + (railH - 0.22) * 0.5,
      frontZ + depth - 0.045,
    );
    const divs = Math.max(2, Math.round(width / 1.15));
    for (let i = 1; i < divs; i++) {
      const px = x - width * 0.5 + (i / divs) * width;
      addBox(
        parent,
        kit,
        kit.darkSteelMat,
        0.038,
        railH - 0.06,
        0.04,
        px,
        y + railH * 0.5,
        frontZ + depth - 0.03,
      );
    }
  } else {
    // Classic Shinjuku vertical steel picket balusters
    const pickets = Math.max(5, Math.round(width / 0.28));
    for (let i = 1; i < pickets; i++) {
      const px = x - width * 0.5 + (i / pickets) * width;
      addBox(
        parent,
        kit,
        kit.darkSteelMat,
        0.022,
        railH - 0.16,
        0.022,
        px,
        y + 0.16 + (railH - 0.16) * 0.5,
        frontZ + depth - 0.03,
      );
    }
  }
}

/** Exterior steel emergency fire escape staircase (`非常階段`) climbing the building flank */
export function addExteriorFireEscape(
  parent: THREE.Object3D,
  kit: TokyoArchitectureKit,
  x: number,
  frontZ: number,
  baseY: number,
  floorH: number,
  numFloors: number,
): void {
  const landW = 1.15;
  const landD = 0.72;
  // Twin vertical structural corner posts
  for (const px of [-landW * 0.48, landW * 0.48]) {
    addBox(
      parent,
      kit,
      kit.darkSteelMat,
      0.055,
      numFloors * floorH,
      0.055,
      x + px,
      baseY + numFloors * floorH * 0.5,
      frontZ + landD,
    );
  }
  for (let f = 0; f < numFloors; f++) {
    const fy = baseY + f * floorH;
    // Steel landing grate & safety rail
    addBox(parent, kit, kit.darkSteelMat, landW, 0.07, landD, x, fy, frontZ + landD * 0.5);
    addBox(parent, kit, kit.galvSteelMat, landW, 0.038, 0.038, x, fy + 0.92, frontZ + landD);
    addBox(parent, kit, kit.darkSteelMat, landW, 0.03, 0.03, x, fy + 0.48, frontZ + landD);

    // Diagonal steel stair flight connecting floor f to f+1
    if (f < numFloors - 1) {
      const dir = f % 2 === 0 ? 1 : -1;
      const diagLen = Math.hypot(landW * 0.86, floorH);
      const tilt = Math.atan2(landW * 0.86, floorH) * dir;
      for (const sz of [0.22, 0.58]) {
        addBox(
          parent,
          kit,
          kit.darkSteelMat,
          0.08,
          diagLen,
          0.035,
          x,
          fy + floorH * 0.5,
          frontZ + sz,
          0,
          0,
          tilt,
        );
      }
      // Diagonal stair handrail
      addBox(
        parent,
        kit,
        kit.galvSteelMat,
        0.032,
        diagLen,
        0.032,
        x,
        fy + floorH * 0.5 + 0.75,
        frontZ + 0.62,
        0,
        0,
        tilt,
      );
    }
  }
}
