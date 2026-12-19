import * as THREE from 'three/webgpu';
import { createTokyoNeonSignTexture } from '../../textures';
import {
  addBox,
  addCyl,
  type FacadeStyle,
  type ShopStyle,
  type TokyoArchitectureKit,
} from './architecture-kit';
import { addACCondenserUnit, addBalcony, addExteriorFireEscape } from './building-details';

export interface ArticulatedBuildingSpec {
  width: number;
  depth: number;
  floors: number; // total floors including ground floor (3..9)
  floorHeight?: number;
  style: FacadeStyle;
  windowVariant: 'office' | 'izakaya' | 'bar' | 'residential';
  shopStyle: ShopStyle;
  awningIndex: number;
  hasNoren?: boolean;
  hasBalconies?: boolean;
  hasFireEscape?: boolean;
  hasExhaustDuct?: boolean;
  hasWaterTank?: boolean;
  hasRoofBillboard?: boolean;
  roofBillboardText?: string[];
  roofBillboardBorder?: string;
  fasciaText?: string[];
  fasciaBg?: string;
  fasciaBorder?: string;
  /** Keep center upper facade flush for the hero Shibuya LED billboard & fascia sign */
  reserveBillboardBand?: boolean;
  /** Add recessed side-street windows on the +X or -X end wall for T-junction corner buildings */
  cornerReturnSide?: -1 | 1;
  /** Simplify mechanical micro-clutter on far cross-avenue buildings for crisp perf */
  detailLevel?: 'hero' | 'mid';
  seed: number;
}

/**
 * Builds a richly articulated, multi-story Japanese urban building (`雑居ビル` / commercial block)
 * centered at X=0, Z=0 with its primary streetfront facade at Z = +depth / 2 facing +Z.
 */
export function buildTokyoArticulatedBuilding(
  kit: TokyoArchitectureKit,
  spec: ArticulatedBuildingSpec,
): THREE.Group {
  const g = new THREE.Group();
  const w = spec.width;
  const d = spec.depth;
  const groundH = 3.45;
  const floorH = spec.floorHeight ?? 2.8;
  const upperFloors = Math.max(2, spec.floors - 1);
  const totalH = groundH + upperFloors * floorH;
  const frontZ = d * 0.5;
  const facadeMat = kit.facadeMats[spec.style];
  const detail = spec.detailLevel ?? 'hero';

  // -------------------------------------------------------------------------
  // 1. Structural Massing Core (recessed behind ground storefront & upper piers!)
  // -------------------------------------------------------------------------
  const upperDepth = d - 0.24;
  // Upper building body recessed 0.24m behind the front pilaster plane for true architectural relief
  const upperBody = addBox(
    g,
    kit,
    facadeMat,
    w,
    upperFloors * floorH,
    upperDepth,
    0,
    groundH + upperFloors * floorH * 0.5,
    -0.12,
  );
  upperBody.receiveShadow = true;

  // Ground-floor structural core recessed 0.62m behind front pier plane to carve a real 3D shop alcove!
  const groundRecess = detail === 'hero' ? 0.62 : 0.42;
  addBox(
    g,
    kit,
    kit.granitePlinthMat,
    w - 0.08,
    groundH,
    d - groundRecess,
    0,
    groundH * 0.5,
    -groundRecess * 0.5,
  );

  // Left & Right 3D Structural Granite/Tile Ground-Floor Piers (`柱`) + Lower Plinth Kickplate
  const pierW = Math.min(0.68, w * 0.13);
  for (const s of [-1, 1]) {
    addBox(
      g,
      kit,
      facadeMat,
      pierW,
      groundH,
      groundRecess + 0.14,
      s * (w * 0.5 - pierW * 0.5),
      groundH * 0.5,
      frontZ - (groundRecess + 0.14) * 0.5 + 0.06,
    );
    // Dark polished granite plinth base collar
    addBox(
      g,
      kit,
      kit.granitePlinthMat,
      pierW + 0.06,
      0.55,
      groundRecess + 0.2,
      s * (w * 0.5 - pierW * 0.5),
      0.275,
      frontZ - (groundRecess + 0.14) * 0.5 + 0.06,
    );
  }
  // Upper ground-floor fascia header beam & roller-shutter housing box (`シャッターボックス`)
  addBox(g, kit, kit.granitePlinthMat, w + 0.06, 0.54, 0.46, 0, groundH - 0.27, frontZ - 0.16);
  addBox(g, kit, kit.shutterMat, w - pierW * 1.9, 0.28, 0.26, 0, 2.86, frontZ - 0.18);

  // -------------------------------------------------------------------------
  // 2. Deeply Recessed Ground-Floor Illuminated Shopfront + 3D Mullions + Awning + Noren!
  // -------------------------------------------------------------------------
  const shopW = w - pierW * 2 - 0.08;
  const shopH = 2.52;
  const shopZ = frontZ - groundRecess + 0.03;

  // Backlit shopfront interior room plane set deeply inside the alcove
  const shopFace = new THREE.Mesh(kit.unitPlane, kit.shopMats[spec.shopStyle]);
  shopFace.scale.set(shopW, shopH, 1);
  shopFace.position.set(0, 0.22 + shopH * 0.5, shopZ);
  g.add(shopFace);

  // Recessed ceiling light strip inside the shop alcove for real under-lintel illumination
  addBox(
    g,
    kit,
    spec.shopStyle === 'konbini' || spec.shopStyle === 'cafe'
      ? kit.coolUnderglowMat
      : kit.warmUnderglowMat,
    shopW * 0.88,
    0.05,
    0.16,
    0,
    2.71,
    frontZ - groundRecess * 0.48,
  );

  // 3D storefront glazing mullions, sliding door frame & dark metallic sill/threshold
  addBox(g, kit, kit.darkSteelMat, shopW + 0.04, 0.09, 0.2, 0, 0.22, shopZ + 0.08);
  addBox(g, kit, kit.darkSteelMat, shopW + 0.04, 0.08, 0.18, 0, 2.72, shopZ + 0.08);
  const doorBays = Math.max(3, Math.round(shopW / 1.18));
  for (let i = 0; i <= doorBays; i++) {
    const mx = -shopW * 0.5 + (i / doorBays) * shopW;
    addBox(g, kit, kit.mullionMat, 0.075, shopH, 0.14, mx, 0.22 + shopH * 0.5, shopZ + 0.08);
  }
  // Horizontal transom bar + stainless entrance door push handle
  addBox(g, kit, kit.mullionMat, shopW, 0.06, 0.12, 0, 2.18, shopZ + 0.08);
  addCyl(g, kit, kit.galvSteelMat, 0.018, 0.52, -shopW * 0.14, 1.18, shopZ + 0.18);

  // Illuminated horizontal shop fascia signboard (`ファサード看板`)
  if (spec.fasciaText && spec.fasciaText.length > 0) {
    const fasciaTex = kit.track(
      createTokyoNeonSignTexture(
        spec.fasciaText,
        spec.fasciaBg ?? '#1c0c12',
        '#fff5e6',
        spec.fasciaBorder ?? '#ff6a38',
        false,
      ),
    );
    const fasciaMat = kit.track(
      new THREE.MeshStandardMaterial({
        map: fasciaTex,
        emissiveMap: fasciaTex,
        emissive: '#ffffff',
        emissiveIntensity: 1.15,
        roughness: 0.26,
      }),
    );
    const fW = Math.min(shopW * 0.94, 4.2);
    addBox(g, kit, kit.darkSteelMat, fW + 0.12, 0.58, 0.18, 0, 3.16, frontZ + 0.12);
    const fPlane = new THREE.Mesh(kit.unitPlane, fasciaMat);
    fPlane.scale.set(fW, 0.5, 1);
    fPlane.position.set(0, 3.16, frontZ + 0.22);
    g.add(fPlane);
    kit.neonMats.push({ mat: fasciaMat, base: 1.15, phase: spec.seed * 1.17 });
  }

  // Protruding Sloped Shop Awning (`テント庇`) with diagonal steel support tie-rods & valance
  const awnW = shopW + 0.28;
  const awnDepth = detail === 'hero' ? 1.02 : 0.85;
  const awnMat = kit.awningMats[spec.awningIndex % kit.awningMats.length] ?? kit.awningMats[0];
  if (awnMat) {
    addBox(g, kit, awnMat, awnW, 0.09, awnDepth, 0, 2.82, frontZ + awnDepth * 0.44, 0.28);
    // Front valance lip & gutter bar
    addBox(g, kit, awnMat, awnW, 0.2, 0.04, 0, 2.58, frontZ + awnDepth * 0.9);
    addBox(g, kit, kit.darkSteelMat, awnW + 0.04, 0.045, 0.055, 0, 2.68, frontZ + awnDepth * 0.92);
    if (detail === 'hero') {
      // Angled steel tension rods anchoring awning eave back up to upper wall
      for (const tx of [-awnW * 0.42, awnW * 0.42]) {
        addCyl(g, kit, kit.darkSteelMat, 0.015, 0.88, tx, 2.98, frontZ + awnDepth * 0.44, -0.78);
      }
    }
  }

  // Traditional Swaying Split Japanese Noren Curtains (`暖簾`) hanging on horizontal pole!
  if (spec.hasNoren && detail === 'hero') {
    const nMat = kit.norenMats[spec.seed % kit.norenMats.length] ?? kit.norenMats[0];
    const nCount = Math.min(5, Math.max(3, Math.floor(shopW / 0.72)));
    const spanW = nCount * 0.62;
    addCyl(g, kit, kit.galvSteelMat, 0.016, spanW + 0.2, 0, 2.58, frontZ + 0.56, 0, 0, Math.PI / 2);
    if (nMat) {
      for (let ni = 0; ni < nCount; ni++) {
        const nx = -spanW * 0.5 + (ni + 0.5) * 0.62;
        const panel = addBox(g, kit, nMat, 0.54, 0.64, 0.024, nx, 2.24, frontZ + 0.56);
        kit.norenPanels.push({ mesh: panel, phase: spec.seed * 1.7 + ni * 0.68 });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Articulated Upper Floors: Deeply Recessed Windows, 3D Piers, Ledges, Balconies!
  // -------------------------------------------------------------------------
  const bays = Math.max(2, Math.round(w / 1.85));
  const bayW = (w - 0.44) / bays;
  const winMat = kit.windowMats[spec.windowVariant];

  // Full-height vertical structural pilasters/columns framing the window grid (creates deep 3D parallax!)
  for (let b = 0; b <= bays; b++) {
    const px = -w * 0.5 + 0.22 + b * bayW;
    const isEdge = b === 0 || b === bays;
    const colW = isEdge ? 0.36 : 0.22;
    const colD = isEdge ? 0.34 : 0.28;
    addBox(
      g,
      kit,
      facadeMat,
      colW,
      upperFloors * floorH + 0.1,
      colD,
      px,
      groundH + upperFloors * floorH * 0.5,
      frontZ - colD * 0.5 + 0.08,
    );
  }

  for (let f = 0; f < upperFloors; f++) {
    const fy = groundH + f * floorH;
    // Skip protruding elements right inside the reserved Shibuya LED billboard & 2F sign zone
    const inBillboardZone = Boolean(spec.reserveBillboardBand) && fy >= 3.4 && fy <= 8.8;

    // Projecting 3D horizontal floor spandrel slab & drip ledge (`庇`)
    addBox(g, kit, facadeMat, w + 0.08, 0.34, 0.36, 0, fy + 0.14, frontZ - 0.04);
    addBox(g, kit, kit.mullionMat, w + 0.12, 0.055, 0.4, 0, fy + 0.32, frontZ - 0.02);

    // Deeply recessed glowing interior window bays (`z = frontZ - 0.21`) — TRUE 1:1 single-story scale per bay!
    const winH = floorH - 0.56;
    const winY = fy + 0.38 + winH * 0.5;
    const winW = w - 0.56;

    for (let b = 0; b < bays; b++) {
      const bayCenterX = -w * 0.5 + 0.22 + (b + 0.5) * bayW;
      const cellIdx = (spec.seed * 7 + f * 5 + b * 3) % kit.windowBayPlanes.length;
      const bayGeo = kit.windowBayPlanes[cellIdx] ?? kit.unitPlane;
      const bayPane = new THREE.Mesh(bayGeo, winMat);
      bayPane.scale.set(bayW - 0.18, winH, 1);
      bayPane.position.set(bayCenterX, winY, frontZ - 0.21);
      g.add(bayPane);
    }

    // Subtle reflective outer glazing slightly proud of interior backdrop for layered depth
    if (detail === 'hero') {
      const glassPane = new THREE.Mesh(kit.unitPlane, kit.windowOuterGlassMat);
      glassPane.scale.set(winW, winH, 1);
      glassPane.position.set(0, winY, frontZ - 0.13);
      g.add(glassPane);
    }

    // Optional finished side-street corner return windows facing the T-junction cross-avenue!
    if (spec.cornerReturnSide) {
      const sideS = spec.cornerReturnSide;
      const sideX = sideS * (w * 0.5 + 0.015);
      addBox(g, kit, facadeMat, 0.24, 0.3, d * 0.88, sideS * (w * 0.5 - 0.04), fy + 0.14, -0.1);
      for (const bz of [-d * 0.22, d * 0.18]) {
        const cellIdx = (spec.seed * 11 + f * 7 + (bz > 0 ? 5 : 2)) % kit.windowBayPlanes.length;
        const sidePane = new THREE.Mesh(kit.windowBayPlanes[cellIdx] ?? kit.unitPlane, winMat);
        sidePane.scale.set(d * 0.32, winH * 0.92, 1);
        sidePane.position.set(sideX, winY, bz);
        sidePane.rotation.y = sideS * (Math.PI / 2);
        g.add(sidePane);
        addBox(g, kit, kit.mullionMat, 0.1, 0.05, d * 0.34, sideX, fy + 0.38, bz);
        addBox(g, kit, kit.mullionMat, 0.1, 0.05, d * 0.34, sideX, fy + floorH - 0.24, bz);
      }
    }

    // Crisp 3D recessed window frame mullions, horizontal transom & extruded aluminum sill
    if (!inBillboardZone) {
      addBox(g, kit, kit.mullionMat, winW, 0.06, 0.18, 0, fy + 0.38, frontZ - 0.13);
      addBox(g, kit, kit.mullionMat, winW, 0.05, 0.14, 0, fy + floorH - 0.22, frontZ - 0.14);
      addBox(g, kit, kit.mullionMat, winW, 0.04, 0.1, 0, winY + winH * 0.18, frontZ - 0.14);

      for (let b = 0; b < bays; b++) {
        const cx = -w * 0.5 + 0.22 + (b + 0.5) * bayW;
        addBox(g, kit, kit.mullionMat, 0.045, winH, 0.1, cx, winY, frontZ - 0.14);
      }

      // 3D Projecting Balconies on alternating / selected floors
      if (spec.hasBalconies && f < upperFloors - 1 && (f + spec.seed) % 2 === 0) {
        const balW = detail === 'hero' ? Math.min(w - 0.65, w * 0.78) : w - 0.9;
        addBalcony(g, kit, 0, fy + 0.04, frontZ + 0.05, balW, (spec.seed + f) % 3 === 0);
      }

      // Louvered AC Condenser Units (`室外機`) mounted on wall brackets
      if (detail === 'hero' && (f + spec.seed) % 2 === 1 && f < 4) {
        const sideSign = (f + spec.seed) % 4 < 2 ? -1 : 1;
        const acX = sideSign * (w * 0.5 - 0.72);
        addACCondenserUnit(g, kit, acX, fy + 0.72, frontZ + 0.04);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Exterior Pipes, Kitchen Exhaust Ducts, Fire Escapes & Electrical Meters
  // -------------------------------------------------------------------------
  if (detail === 'hero') {
    // Vertical galvanized rainwater downspout (`雨樋`) + wall clamp collars
    const pipeX = (spec.seed % 2 === 0 ? -1 : 1) * (w * 0.5 - 0.14);
    addCyl(g, kit, kit.galvSteelMat, 0.048, totalH - 0.4, pipeX, totalH * 0.5 + 0.2, frontZ + 0.12);
    for (let cy = 1.6; cy < totalH; cy += 2.6) {
      addBox(g, kit, kit.darkSteelMat, 0.14, 0.05, 0.16, pipeX, cy, frontZ + 0.08);
    }

    // Chunky stainless steel kitchen exhaust vent duct (`排気ダクト`) with bolted flanges!
    if (spec.hasExhaustDuct) {
      const ductX = -pipeX * 0.94;
      addCyl(
        g,
        kit,
        kit.stainlessDuctMat,
        0.16,
        totalH - 2.6,
        ductX,
        (totalH + 2.6) * 0.5,
        frontZ + 0.18,
      );
      for (let dy = 3.2; dy < totalH; dy += 2.4) {
        addCyl(g, kit, kit.darkSteelMat, 0.185, 0.05, ductX, dy, frontZ + 0.18);
      }
      // Rooftop gooseneck exhaust cap
      addBox(g, kit, kit.stainlessDuctMat, 0.42, 0.36, 0.48, ductX, totalH + 0.2, frontZ + 0.12);
    }

    // Exterior Steel Emergency Fire Escape (`非常階段`)
    if (spec.hasFireEscape && upperFloors >= 3) {
      const feSide = spec.seed % 2 === 0 ? 1 : -1;
      addExteriorFireEscape(
        g,
        kit,
        feSide * (w * 0.5 - 0.85),
        frontZ + 0.06,
        groundH + 0.1,
        floorH,
        Math.min(4, upperFloors - 1),
      );
    }

    // Lower-wall electrical meter box & riser conduit on ground pier
    const meterX = (spec.seed % 2 === 0 ? 1 : -1) * (w * 0.5 - pierW * 0.5);
    addBox(g, kit, kit.shutterMat, 0.34, 0.48, 0.14, meterX, 1.42, frontZ + 0.08);
    addCyl(g, kit, kit.galvSteelMat, 0.022, 1.3, meterX + 0.08, 0.72, frontZ + 0.08);
  }

  // -------------------------------------------------------------------------
  // 5. Articulated Rooftop Parapet, Penthouse, Water Tank, HVAC & Billboard Truss!
  // -------------------------------------------------------------------------
  const roofY = totalH;
  const paraH = 0.82;
  // Perimeter rooftop parapet walls + dark steel coping caps
  addBox(g, kit, facadeMat, w + 0.12, paraH, 0.28, 0, roofY + paraH * 0.5, frontZ - 0.06);
  addBox(g, kit, kit.darkSteelMat, w + 0.18, 0.09, 0.36, 0, roofY + paraH + 0.04, frontZ - 0.06);
  for (const s of [-1, 1]) {
    addBox(g, kit, facadeMat, 0.26, paraH, d, s * (w * 0.5 - 0.08), roofY + paraH * 0.5, 0);
  }

  // Stepped elevator machine-room penthouse (`塔屋`)
  const phW = Math.min(w * 0.46, 3.1);
  const phH = 2.1 + (spec.seed % 3) * 0.45;
  const phX = (spec.seed % 2 === 0 ? -1 : 1) * (w * 0.18);
  addBox(g, kit, facadeMat, phW, phH, Math.min(d * 0.58, 2.6), phX, roofY + phH * 0.5, -d * 0.12);
  addBox(
    g,
    kit,
    kit.darkSteelMat,
    phW + 0.12,
    0.12,
    Math.min(d * 0.58, 2.6) + 0.12,
    phX,
    roofY + phH + 0.05,
    -d * 0.12,
  );

  // Rooftop elevated water tank (`高架水槽`) on steel frame legs
  if (spec.hasWaterTank) {
    const wtX = -phX * 0.95;
    const wtZ = -d * 0.08;
    for (const lx of [-0.45, 0.45]) {
      for (const lz of [-0.45, 0.45]) {
        addBox(g, kit, kit.darkSteelMat, 0.08, 1.35, 0.08, wtX + lx, roofY + 0.68, wtZ + lz);
      }
    }
    addBox(g, kit, kit.acBodyMat, 1.28, 1.15, 1.28, wtX, roofY + 1.85, wtZ);
    addBox(g, kit, kit.galvSteelMat, 1.34, 0.1, 1.34, wtX, roofY + 2.46, wtZ);
  }

  // Rooftop HVAC chiller units
  addBox(g, kit, kit.galvSteelMat, 1.15, 0.78, 0.92, -phX * 0.35, roofY + 0.42, frontZ - 0.92);
  addCyl(g, kit, kit.darkSteelMat, 0.28, 0.06, -phX * 0.35, roofY + 0.84, frontZ - 0.92);

  // Rooftop Steel-Truss Illuminated Billboard (`屋上広告塔`)
  if (spec.hasRoofBillboard && spec.roofBillboardText && spec.roofBillboardText.length > 0) {
    const rbW = Math.min(w * 0.86, 5.2);
    const rbH = 1.65;
    const rbY = roofY + paraH + 1.18;
    const rbZ = frontZ - 0.38;

    // Steel truss legs & diagonal cross-bracing
    for (const lx of [-rbW * 0.42, 0, rbW * 0.42]) {
      addBox(
        g,
        kit,
        kit.darkSteelMat,
        0.1,
        rbH + 1.1,
        0.1,
        lx,
        roofY + paraH + (rbH + 0.7) * 0.5,
        rbZ - 0.12,
      );
      addBox(g, kit, kit.darkSteelMat, 0.07, 1.5, 0.07, lx, roofY + paraH + 0.55, rbZ - 0.62, 0.55);
    }
    addBox(g, kit, kit.darkSteelMat, rbW + 0.18, rbH + 0.18, 0.22, 0, rbY, rbZ);

    const rbTex = kit.track(
      createTokyoNeonSignTexture(
        spec.roofBillboardText,
        '#091224',
        '#f4fbff',
        spec.roofBillboardBorder ?? '#38e4ff',
        false,
      ),
    );
    const rbMat = kit.track(
      new THREE.MeshStandardMaterial({
        map: rbTex,
        emissiveMap: rbTex,
        emissive: '#ffffff',
        emissiveIntensity: 1.35,
        roughness: 0.25,
      }),
    );
    const rbScreen = new THREE.Mesh(kit.unitPlane, rbMat);
    rbScreen.scale.set(rbW, rbH, 1);
    rbScreen.position.set(0, rbY, rbZ + 0.12);
    g.add(rbScreen);
    kit.neonMats.push({ mat: rbMat, base: 1.35, phase: spec.seed * 2.13 });
  }

  // Tall antenna spire + red aviation warning beacon on higher blocks
  if (totalH >= 16.5) {
    addCyl(g, kit, kit.darkSteelMat, 0.04, 3.2, phX, roofY + phH + 1.6, -d * 0.12);
    const beacon = new THREE.Mesh(kit.beaconSphere, kit.beaconMat);
    beacon.position.set(phX, roofY + phH + 3.25, -d * 0.12);
    g.add(beacon);
  }

  return g;
}
