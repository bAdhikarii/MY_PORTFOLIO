import * as THREE from "three";
import { lerp, makeTexture } from "./utils";
import { getTexturePack } from "./textures";

/**
 * Craftsman-grade traditional wooden sampan / wasen working boat:
 *  - True double-walled lofted hull (outer lapstrake wood + inner curved planking
 *    + darker wet waterline strakes + solid gunwale cap rails + bow stempost with
 *    copper/brass sheathing + transom stern board).
 *  - 7 transverse structural hull ribs, spaced slatted bilge floorboards, raised
 *    fore & stern decks with chamfered trim.
 *  - Woven bamboo cabin canopy (color + bump weave texture) with 5 arched timber
 *    rib hoops, side ridge purlins, rolled sudare front/rear blinds, and warm
 *    interior cabin oil-lamp glow at dusk/night.
 *  - Authentic deck gear: live-fish creel basket with lid, wooden water cask,
 *    coiled hemp rope, spare bamboo poles lashed along gunwale, wooden bench,
 *    wrought-iron oar tholepin (ro-gui) with collinear sculling oar (ro), and
 *    curved davit bow lantern with metal caps & real PointLight.
 *  - Dynamic feathered 3D bow-wave foam wings that scale smoothly with boat speed!
 */

export interface SampanApi {
  group: THREE.Group;
  oarPivotL: THREE.Group;
  oarPivotR: THREE.Group;
  oarHandleLocalL: THREE.Vector3;
  oarHandleLocalR: THREE.Vector3;
  benchSeatWorldLocal: THREE.Vector3;
  lanternPivot: THREE.Group;
  lanternLight: THREE.PointLight;
  updateVisuals: (time: number, dt: number, speed: number, lit: number, wind: number, turnRate: number, pitchAccel: number) => void;
}

function bambooWeaveTextures() {
  const color = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = "#9c7f4d";
      ctx.fillRect(0, 0, w, h);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x / step) + (y / step)) % 2 === 0;
          ctx.fillStyle = alt ? "#b1935e" : "#84693c";
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
          ctx.fillStyle = "rgba(40,28,12,0.16)";
          ctx.fillRect(x, y, step, 1);
          ctx.fillRect(x, y, 1, step);
        }
      }
      // Slight weathering grain
      ctx.fillStyle = "rgba(50,36,18,0.08)";
      for (let i = 0; i < 180; i++) {
        ctx.fillRect((i * 73) % w, (i * 41) % h, 18, 2);
      }
    },
    { repeat: [2, 2] }
  );
  const bump = makeTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = "#707070";
      ctx.fillRect(0, 0, w, h);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x / step) + (y / step)) % 2 === 0;
          ctx.fillStyle = alt ? "#b8b8b8" : "#8d8d8d";
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
    },
    { repeat: [2, 2], srgb: false }
  );
  return { color, bump };
}

function bowFoamTexture() {
  return makeTexture(
    128,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      for (let y = 0; y < h; y++) {
        const v = y / h; // 0 = sharp bow tip, 1 = trailing edge
        const envV = Math.sin(Math.pow(v, 0.55) * Math.PI);
        for (let x = 0; x < w; x += 2) {
          const u = x / w; // 0 = hugging hull, 1 = outer feathered curl
          const edge = Math.exp(-Math.pow((u - 0.24) / (0.28 + v * 0.24), 2.0));
          const speckle = 0.55 + 0.45 * Math.sin(x * 0.42 + y * 0.18) * Math.cos(x * 0.17 - y * 0.31);
          const a = Math.max(0, Math.min(1, envV * edge * speckle));
          if (a > 0.04) {
            ctx.fillStyle = `rgba(244,249,252,${(a * 0.85).toFixed(3)})`;
            ctx.fillRect(x, y, 2, 1);
          }
        }
      }
    },
    { repeat: [1, 1] }
  );
}

export function createSampan(): SampanApi {
  const group = new THREE.Group();
  group.name = "keeper-sampan";
  const tex = getTexturePack();
  const weave = bambooWeaveTextures();

  // Rich nautical timber, brass/copper, iron, bamboo & lantern materials
  const hullOuterMat = new THREE.MeshStandardMaterial({
    color: "#7b4b31",
    map: tex.boatWood,
    bumpMap: tex.timberBump,
    bumpScale: 0.024,
    roughness: 0.52,
    side: THREE.DoubleSide,
  });
  const hullWetMat = new THREE.MeshStandardMaterial({
    color: "#3d261b",
    map: tex.boatWood,
    bumpMap: tex.timberBump,
    bumpScale: 0.02,
    roughness: 0.22,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: "#8a5a3a",
    map: tex.timberLight,
    bumpMap: tex.timberBump,
    bumpScale: 0.018,
    roughness: 0.72,
  });
  const woodDarkMat = new THREE.MeshStandardMaterial({
    color: "#43281b",
    map: tex.timber,
    bumpMap: tex.timberBump,
    bumpScale: 0.02,
    roughness: 0.62,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: "#9f6c47",
    roughness: 0.34,
    metalness: 0.82,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: "#262b30",
    roughness: 0.38,
    metalness: 0.76,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: "#b49662",
    map: weave.color,
    bumpMap: weave.bump,
    bumpScale: 0.025,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const bambooMat = new THREE.MeshStandardMaterial({ color: "#a88f59", roughness: 0.7 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: "#b6986d", roughness: 0.94 });
  const tarpMat = new THREE.MeshStandardMaterial({ color: "#3d5164", roughness: 0.92 });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: "#ffe6ba",
    emissive: new THREE.Color("#ff9b3d"),
    emissiveIntensity: 0.25,
    roughness: 0.45,
  });
  const cabinGlowMat = new THREE.MeshStandardMaterial({
    color: "#ffcf8c",
    emissive: new THREE.Color("#ff9836"),
    emissiveIntensity: 0.15,
    roughness: 0.6,
  });

  // Parametric hull profile helper (outer surface + slight inner inset thickness)
  const hullLenRear = -1.92;
  const hullLenFront = 2.08;
  const halfBeamAt = (u: number) => {
    // Graceful traditional wasen taper: sleek pointed bow (u=1), fuller stern transom (u=0)
    return Math.sin(Math.pow(u, 0.78) * Math.PI * 0.9 + 0.22) * 0.67 + 0.01;
  };
  const sheerAt = (u: number) => {
    // High swept bow prow, gentle dip midships, lifted stern
    const midDip = Math.pow(u - 0.44, 2.0);
    return 0.28 + midDip * (u > 0.44 ? 1.15 : 0.65);
  };
  const keelAt = (u: number) => {
    // Gently rocker-curved keel so bow & stern slice cleanly over ripples
    return -0.14 + Math.pow(Math.abs(u - 0.48) * 2.0, 2.4) * 0.16;
  };

  function buildLoftedHull(inset: number, uMin = 0, uMax = 1, mat: THREE.Material) {
    const sN = 22;
    const P = 9;
    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= sN; i++) {
      const u = lerp(uMin, uMax, i / sN);
      const z = lerp(hullLenRear, hullLenFront, u);
      const hb = Math.max(0.02, halfBeamAt(u) - inset);
      const sh = sheerAt(u);
      const kl = keelAt(u) + inset * 0.6;
      for (let j = 0; j <= P * 2; j++) {
        const s = (j - P) / P; // -1..+1
        const curve = Math.pow(Math.abs(s), 2.05);
        verts.push(s * hb, lerp(kl, sh, curve), z);
        uvs.push(u * 2.4, (s + 1) * 0.65);
      }
    }
    const stride = P * 2 + 1;
    for (let i = 0; i < sN; i++) {
      for (let j = 0; j < stride - 1; j++) {
        const a = i * stride + j;
        idx.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  // Outer hull + inner wall thickness + wet dark waterline strake!
  group.add(buildLoftedHull(0, 0, 1, hullOuterMat));
  group.add(buildLoftedHull(0.042, 0.01, 0.99, woodDeckMat));
  const wetBand = buildLoftedHull(-0.008, 0.02, 0.98, hullWetMat);
  wetBand.scale.set(1.015, 0.42, 1.005);
  wetBand.position.y = -0.09;
  group.add(wetBand);

  // Port & Starboard curved gunwale cap rails (funabata) joining outer & inner walls!
  for (const side of [-1, 1]) {
    const railPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      railPts.push(new THREE.Vector3(side * (halfBeamAt(u) - 0.018), sheerAt(u) + 0.016, lerp(hullLenRear, hullLenFront, u)));
    }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 28, 0.036, 6, false), woodDarkMat);
    rail.castShadow = true;
    group.add(rail);
  }

  // Solid Stern Transom Board (todate)
  const sternShape = new THREE.Shape();
  const sHB = halfBeamAt(0) - 0.01;
  sternShape.moveTo(-sHB, sheerAt(0));
  for (let i = -8; i <= 8; i++) {
    const s = i / 8;
    sternShape.lineTo(s * sHB, lerp(keelAt(0), sheerAt(0), Math.pow(Math.abs(s), 2.05)));
  }
  sternShape.closePath();
  const transom = new THREE.Mesh(new THREE.ExtrudeGeometry(sternShape, { depth: 0.055, bevelEnabled: false }), woodDarkMat);
  transom.position.set(0, 0, hullLenRear - 0.02);
  transom.castShadow = true;
  group.add(transom);

  // Swept Solid Bow Stempost (miyoshi) with copper/brass bow sheathing!
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.02, 1.88),
    new THREE.Vector3(0, 0.36, 2.06),
    new THREE.Vector3(0, 0.72, 2.26),
    new THREE.Vector3(0, 0.88, 2.34),
  ]);
  const stem = new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 12, 0.05, 6, false), woodDarkMat);
  stem.scale.set(0.68, 1.0, 1.15);
  stem.castShadow = true;
  group.add(stem);
  const copperTip = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.24, 0.1), copperMat);
  copperTip.position.set(0, 0.8, 2.29);
  copperTip.rotation.x = 0.56;
  group.add(copperTip);

  // 7 Structural Transverse Ribs (funabari) inside the hull
  for (let r = 0; r < 7; r++) {
    const u = lerp(0.14, 0.84, r / 6);
    const z = lerp(hullLenRear, hullLenFront, u);
    const hb = halfBeamAt(u) - 0.048;
    const pts: THREE.Vector3[] = [];
    for (let j = -6; j <= 6; j++) {
      const s = j / 6;
      pts.push(new THREE.Vector3(s * hb, lerp(keelAt(u) + 0.045, sheerAt(u) - 0.02, Math.pow(Math.abs(s), 2.05)), z));
    }
    const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.022, 5, false), woodDarkMat);
    group.add(rib);
  }

  // Real spaced slatted bilge floorboards (shikii) — dark bilge shows cleanly between planks!
  for (let p = -3; p <= 3; p++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.028, 2.2), woodDeckMat);
    plank.position.set(p * 0.14, 0.015, 0.08);
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Raised Stern Deck (tomo), Rowing Bench Thwart & Footrest Cleat for comfortable SEATED rowing!
  const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.048, 1.05), woodDeckMat);
  sternDeck.position.set(0, 0.14, -1.04);
  sternDeck.receiveShadow = true;
  group.add(sternDeck);
  const sternTrim = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.055, 0.06), woodDarkMat);
  sternTrim.position.set(0, 0.142, -0.52);
  group.add(sternTrim);

  // Carved rowing bench across stern-midships (seat top y = 0.34, facing bow +Z)
  const benchSeatWorldLocal = new THREE.Vector3(0, 0.34, -1.06);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.34), woodDeckMat);
  bench.position.set(0, 0.315, -1.06);
  bench.castShadow = true;
  bench.receiveShadow = true;
  group.add(bench);
  for (const s of [-0.36, 0.36]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.28), woodDarkMat);
    leg.position.set(s, 0.225, -1.06);
    group.add(leg);
  }
  const footCleat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.055, 0.08), woodDarkMat);
  footCleat.position.set(0, 0.17, -0.62);
  group.add(footCleat);

  const foreDeck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.045, 0.65), woodDeckMat);
  foreDeck.position.set(0, 0.22, 1.38);
  foreDeck.receiveShadow = true;
  group.add(foreDeck);

  // Woven Bamboo Cabin Canopy (tomaya) — arched cleanly over midships (+Y crown!)
  const cRad = 0.64;
  const cLen = 1.48;
  const canopyGeo = new THREE.CylinderGeometry(cRad, cRad, cLen, 18, 1, true, -Math.PI * 0.45, Math.PI * 0.9);
  canopyGeo.rotateX(-Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.26, 0.12);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  group.add(canopy);

  // 5 Arched Laminated Canopy Rib Hoops + central ridge purlin + rolled bamboo blinds!
  for (let i = 0; i < 5; i++) {
    const rz = lerp(-0.58, 0.82, i / 4);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(cRad + 0.008, 0.022, 6, 20, Math.PI * 0.9), woodDarkMat);
    hoop.position.set(0, 0.26, rz);
    hoop.rotation.z = Math.PI * 0.05;
    group.add(hoop);
  }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, cLen + 0.14, 6), woodDarkMat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.set(0, 0.26 + cRad + 0.005, 0.12);
  group.add(ridge);
  for (const bz of [-0.6, 0.84]) {
    const blind = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.92, 8), bambooMat);
    blind.rotation.z = Math.PI / 2;
    blind.position.set(0, 0.72, bz);
    group.add(blind);
  }
  // Subtle warm interior oil lamp tucked inside cabin roof
  const cabinLamp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), cabinGlowMat);
  cabinLamp.position.set(0, 0.74, 0.12);
  group.add(cabinLamp);
  const cabinLight = new THREE.PointLight("#ffab55", 0, 4.5, 2);
  cabinLight.position.set(0, 0.68, 0.12);
  group.add(cabinLight);

  // Authentic Fishing Boat Deck Gear
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.25, 11), bambooMat);
  basket.position.set(-0.22, 0.15, 0.96);
  basket.castShadow = true;
  const basketLid = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.032, 11), woodDarkMat);
  basketLid.position.set(-0.22, 0.285, 0.96);
  group.add(basket, basketLid);

  const cask = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.24, 10), woodDeckMat);
  cask.position.set(0.28, 0.14, 0.85);
  const caskBand = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.01, 5, 12), ironMat);
  caskBand.rotation.x = Math.PI / 2;
  caskBand.position.set(0.28, 0.19, 0.85);
  group.add(cask, caskBand);

  const ropeCoil = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.022, 6, 14), ropeMat);
  ropeCoil.rotation.x = Math.PI / 2;
  ropeCoil.position.set(0.0, 0.26, 1.48);
  group.add(ropeCoil);

  const tarp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.28), tarpMat);
  tarp.position.set(-0.18, 0.08, 0.35);
  tarp.rotation.y = 0.18;
  group.add(tarp);

  // Two spare bamboo punting poles lashed along port gunwale
  for (let i = 0; i < 2; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 3.05, 6), bambooMat);
    pole.rotation.x = Math.PI / 2;
    pole.position.set(-0.58 + i * 0.035, 0.35 + i * 0.018, 0.1);
    group.add(pole);
  }

  // Symmetric Twin Side Oars & Wrought-Iron Rowlocks (zero crossed arms when seated!)
  const makeSideOar = (side: -1 | 1) => {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.18, 7), ironMat);
    pin.position.set(side * 0.56, 0.36, -0.82);
    group.add(pin);

    const pivot = new THREE.Group();
    pivot.position.set(side * 0.56, 0.45, -0.82);
    // Inboard handle points cleanly in front of seated Keeper's hand; blade reaches outboard into lake!
    const handleLocal = new THREE.Vector3(-side * 0.34, 0.22, -0.06);
    const tipLocal = new THREE.Vector3(side * 1.18, -0.44, -0.42);
    const dir = tipLocal.clone().sub(handleLocal);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, dir.length(), 7), woodDeckMat);
    shaft.position.copy(handleLocal).add(tipLocal).multiplyScalar(0.5);
    shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    shaft.castShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 7), woodDarkMat);
    collar.quaternion.copy(shaft.quaternion);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.56, 0.022), woodDeckMat);
    blade.position.copy(handleLocal).lerp(tipLocal, 0.88);
    blade.quaternion.copy(shaft.quaternion);
    blade.castShadow = true;
    pivot.add(shaft, collar, blade);
    group.add(pivot);
    return { pivot, handleLocal };
  };
  const oarLeft = makeSideOar(1);   // port side (+X in boat local frame facing +Z)
  const oarRight = makeSideOar(-1); // starboard side (-X in boat local frame facing +Z)

  // Curved Iron Bow Lantern Davit + detailed ribbed Chochin Lantern + PointLight
  const davitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.42, 1.82),
    new THREE.Vector3(0, 0.94, 2.0),
    new THREE.Vector3(0, 1.06, 2.26),
    new THREE.Vector3(0, 0.96, 2.38),
  ]);
  const davit = new THREE.Mesh(new THREE.TubeGeometry(davitCurve, 12, 0.016, 6, false), ironMat);
  davit.castShadow = true;
  group.add(davit);

  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(0, 0.96, 2.38);
  const bail = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), ironMat);
  bail.position.y = -0.06;
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.092, 0.032, 10), ironMat);
  capTop.position.y = -0.12;
  const lampBody = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.18, 10), lanternGlowMat);
  lampBody.position.y = -0.22;
  const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.032, 10), ironMat);
  capBot.position.y = -0.32;
  const lanternLight = new THREE.PointLight("#ffbd6d", 0, 10.5, 2);
  lanternLight.position.y = -0.22;
  lanternPivot.add(bail, capTop, lampBody, capBot, lanternLight);
  group.add(lanternPivot);

  // Dynamic 3D Translucent Bow-Wave Foam Wings (scale with real boat speed!)
  const foamTex = bowFoamTexture();
  const bowFoamMat = new THREE.MeshBasicMaterial({
    map: foamTex,
    color: "#f2f8fc",
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bowFoamWings: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const fg = new THREE.PlaneGeometry(0.95, 2.35, 4, 10);
    fg.rotateX(-Math.PI / 2);
    const pos = fg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const fx = pos.getX(i); // -0.475..+0.475
      const fz = pos.getZ(i); // -1.175..+1.175 (front is +Z)
      const trail = (1.175 - fz) / 2.35; // 0 at bow, 1 trailing aft
      const flare = side * (0.14 + trail * 0.68);
      pos.setX(i, flare + fx * side * (0.35 + trail * 0.55));
      pos.setY(i, 0.015 + Math.exp(-Math.pow(fx, 2) * 8) * (1 - trail) * 0.04);
    }
    fg.computeVertexNormals();
    const wing = new THREE.Mesh(fg, bowFoamMat);
    wing.position.set(0, 0.01, 1.05);
    wing.renderOrder = 2;
    group.add(wing);
    bowFoamWings.push(wing);
  }

  let lPitchVel = 0;
  let lRollVel = 0;
  let lPitch = 0;
  let lRoll = 0;

  function updateVisuals(
    time: number,
    dt: number,
    speed: number,
    lit: number,
    wind: number,
    turnRate: number,
    pitchAccel: number
  ) {
    // Flickering lantern & warm interior cabin glow
    lanternGlowMat.emissiveIntensity = 0.25 + lit * 2.6;
    cabinGlowMat.emissiveIntensity = 0.14 + lit * 1.9;
    lanternLight.intensity = lit * 5.2;
    cabinLight.intensity = lit * 1.8;

    // Physical spring-pendulum lantern swing driven by wind, turn centrifugal force & pitch accel!
    const targetRoll = turnRate * 0.42 + Math.sin(time * 1.3) * 0.065 * wind;
    const targetPitch = pitchAccel * 0.5 + Math.sin(time * 1.05) * 0.03 * wind;
    lRollVel += (targetRoll - lRoll) * 14.0 * dt - lRollVel * 3.8 * dt;
    lPitchVel += (targetPitch - lPitch) * 14.0 * dt - lPitchVel * 3.8 * dt;
    lRoll += lRollVel * dt;
    lPitch += lPitchVel * dt;
    lanternPivot.rotation.set(Math.max(-0.45, Math.min(0.45, lPitch)), 0, Math.max(-0.45, Math.min(0.45, lRoll)));

    // Dynamic bow-wave foam curls fade up smoothly with actual forward boat speed!
    const foamFactor = Math.max(0, Math.min(1, (speed - 0.12) / 0.85));
    bowFoamMat.opacity = foamFactor * (0.68 + Math.sin(time * 5.8) * 0.08);
    const pulse = 1 + Math.sin(time * 4.5) * 0.05;
    for (const w of bowFoamWings) {
      w.visible = foamFactor > 0.02;
      w.scale.set(0.7 + foamFactor * 0.45 * pulse, 1, 0.72 + foamFactor * 0.35);
    }
  }

  return {
    group,
    oarPivotL: oarLeft.pivot,
    oarPivotR: oarRight.pivot,
    oarHandleLocalL: oarLeft.handleLocal,
    oarHandleLocalR: oarRight.handleLocal,
    benchSeatWorldLocal,
    lanternPivot,
    lanternLight,
    updateVisuals,
  };
}
