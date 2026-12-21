import * as THREE from "three";
import { ESTATE, PAVILION, STAIR, VILLAGE_ROADS, stairLocal, windDirection } from "./config";
import { TAU, clamp, lerp, makeTexture, smoothstep, softCircleTexture } from "./utils";
import { islandHeight } from "./terrain";
import { estateHeight, estateWalkHeight } from "./estate";
import { getTexturePack } from "./textures";
import { createAvatarRig } from "./avatarRig";
import { createSampan } from "./sampan";
import { sampleBuoyancy, waveHeightAt, type BuoySample } from "./water";

/**
 * The Island Keeper / Ferryman (Upgraded v2):
 *  - Exact surface-grounded locomotion using estateWalkHeight() (real 12 stone
 *    stairs, pier plank top, porch/veranda deck) and exact Moon Bridge arch planks.
 *  - Per-foot terrain sampling (2-point Foot IK) so sandals physically plant on
 *    separate treads/slopes with zero flying, plus grounded soft contact shadow.
 *  - Smooth damped pose blending (no snapping resets), distance-coupled walk cycle
 *    (zero ice-skating), hip/chest counter-rotation, lateral tilt, heel-toe roll,
 *    and slope/stair-aware posture.
 *  - Analytical 2-bone Arm IK locking both hands onto the sculling oar handle,
 *    broom shaft, firewood bundle & fishing rod.
 *  - Sculpted LatheGeometry anatomy & layered garments (broad sloped shoulders,
 *    tapered chest/waist, oval jaw/head/ears/topknot, hat chin strap, flared samue
 *    sleeves, hakama wraps, contoured sandals, sculpted palms & fabric bump).
 *  - Weather-reactive straw mino rain cape, dusk/night handheld chochin lantern,
 *    herb-watering droplets, fishing bobber ripples, clickable greeting, and
 *    lived-in habitat props across Island 2.
 */

export interface KeeperEnv {
  time: number;
  dt: number;
  seasonW: number[];
  lantern: number;
  wind: number;
  rain: number;
  wetness: number;
  daylight: number;
  cameraPos: THREE.Vector3;
  /** Moored estate skiff state (worldX, worldZ, sinH, cosH) for hull collision. */
  skiffState?: THREE.Vector4;
  /** Swan wake states [sampan, swanA, swanB] (x, z, …) for hull collision. */
  swanStates?: THREE.Vector4[];
  /** Live koi states (x, z, sinH, cosH) so fishing bites follow real fish. */
  koiStates?: THREE.Vector4[];
  /** Drop bait at a water point: nearby koi converge (fauna.attractAt). */
  attractFish?: (x: number, z: number) => void;
  /** prefers-reduced-motion: calm the keeper (no breath bob, soft wave, seated chores). */
  reducedMotion?: boolean;
  onWaterRipple?: (x: number, z: number, strength: number) => void;
}

export interface KeeperApi {
  group: THREE.Group;
  keeperGroup: THREE.Group;
  sampan: THREE.Group;
  sampanWakeState: THREE.Vector4; // (x, z, sinHeading, cosHeading)
  getSampanSpeed: () => number;
  isKeeperAtTea: () => boolean;
  isKeeperOnIsland1: () => boolean;
  getKeeperPos: () => THREE.Vector3;
  getLanternBoost: () => { estate: number; pavilion: number; bridge: number };
  getDoorOpen: () => number;
  greet: () => void;
  /** Called when the player calls the cranes from the sky: wave + gaze up. */
  callSky: () => void;
  /** World position of the raised herb beds (for the click proxy). */
  herbWorld: THREE.Vector3;
  /** Player waters the herb beds: droplets fall and the herbs grow slightly. */
  waterHerbs: () => void;
  update: (env: KeeperEnv) => void;
}

type RoleState =
  | "cast_off"
  | "cruise_route"
  | "boat_drift_fish"
  | "dock_lineup"
  | "dock_glide"
  | "tie_up"
  | "walk_to_chore"
  | "perform_chore"
  | "return_to_pier"
  | "untie_and_board"
  | "i1_boat_approach"
  | "i1_boat_glide"
  | "i1_disembark"
  | "i1_walk_up"
  | "i1_monastery_visit"
  | "i1_walk_down"
  | "i1_board_back";

type BoatRouteName = "full_perimeter_loop" | "island1_loop" | "waterfall_visit" | "drift_fish" | "lantern_tour";

type ChoreKind =
  | "fish_pier"
  | "fish_dock2"
  | "enter_house"
  | "tend_herbs"
  | "firewood"
  | "sweep_pavilion"
  | "light_lanterns"
  | "tea_break"
  | "shelter_rain"
  | "tend_shrine_i1"
  | "stroll_island1_stair"
  | "waterfall_overlook";

interface Waypoint {
  x: number;
  z: number;
  speed?: number;
  face?: number;
  pause?: number;
  pauseKind?: "lantern" | "tsukubai" | "door";
}

// World-space geometry anchors synced directly to estate.ts & worldLife.ts
const DOCK_POS = { x: ESTATE.x - 6.3, y: 0.34, z: ESTATE.z + 8.3 };
const DOCK_ROT = Math.atan2(-2.2, 3.6);
const dockToWorld = (lx: number, ly: number, lz: number) => ({
  x: DOCK_POS.x + lx * Math.cos(DOCK_ROT) + lz * Math.sin(DOCK_ROT),
  y: DOCK_POS.y + ly,
  z: DOCK_POS.z - lx * Math.sin(DOCK_ROT) + lz * Math.cos(DOCK_ROT),
});

const HOUSE_YAW = -0.1;
const houseToWorld = (lx: number, ly: number, lz: number) => ({
  x: ESTATE.x + lx * Math.cos(HOUSE_YAW) + lz * Math.sin(HOUSE_YAW),
  y: ESTATE.houseY + ly,
  z: ESTATE.z + ESTATE.houseZ - lx * Math.sin(HOUSE_YAW) + lz * Math.cos(HOUSE_YAW),
});

const BRIDGE_A = new THREE.Vector2(10.55, -2.35);
const BRIDGE_B = new THREE.Vector2(17.45, -5.85);
const BRIDGE_END_Y = 0.62;
const BRIDGE_PEAK_Y = 2.45;
const BRIDGE_HALF_W = 0.88;
const bridgeArchY = (t: number) => BRIDGE_END_Y + (BRIDGE_PEAK_Y - BRIDGE_END_Y) * Math.sin(t * Math.PI) + 0.0425;

const EST_STAIR_TOP = { x: ESTATE.x - 0.6, z: ESTATE.z + 1.45 };
const EST_STAIR_BOT = { x: ESTATE.x - 6.15, z: ESTATE.z + 8.15 };

const PIER_END = dockToWorld(0, 0.055, 4.35);
const PIER_MID = dockToWorld(0, 0.055, 2.2);
const PIER_BASE = dockToWorld(0, 0.055, 0.1);
// Broadside/parallel berth right beside port edge of pier end (~0.35m gunwale-to-pier step!)
const PIER_CLEAT_L = dockToWorld(-0.68, 0.2, 4.7);
const BOAT_DOCK_WORLD = dockToWorld(-1.72, 0, 4.4);
const BOAT_DOCK_POS = { x: BOAT_DOCK_WORLD.x, z: BOAT_DOCK_WORLD.z };
const BOAT_DOCK_HEAD = DOCK_ROT + Math.PI; // parallel to pier facing gently toward Island 2 shoreline
const DOCK_APPROACH_WORLD = dockToWorld(-1.72, 0, 10.2);
const DOCK_APPROACH_PT = { x: DOCK_APPROACH_WORLD.x, z: DOCK_APPROACH_WORLD.z };

// Island 1 Boat Dock connecting directly to the bottom of Island 1's 9-step stone stair (6.3, 4.9)!
const I1_DOCK_BASE = { x: 6.3, z: 4.9 };
const I1_DOCK_ROT = Math.atan2(6.3 - 2.1, 4.9 - 0.82);
const I1_DOCK_LEN = 4.2;
const i1DockToWorld = (lx: number, ly: number, lz: number) => ({
  x: I1_DOCK_BASE.x + lx * Math.cos(I1_DOCK_ROT) + lz * Math.sin(I1_DOCK_ROT),
  y: 0.34 + ly,
  z: I1_DOCK_BASE.z - lx * Math.sin(I1_DOCK_ROT) + lz * Math.cos(I1_DOCK_ROT),
});
const I1_PIER_END = i1DockToWorld(0, 0.055, 3.6);
const I1_PIER_BASE = i1DockToWorld(0, 0.055, 0.15);
const I1_BOAT_BERTH = i1DockToWorld(-1.72, 0, 3.3);
const I1_BOAT_HEAD = I1_DOCK_ROT + Math.PI;
const I1_BOAT_APPROACH = i1DockToWorld(-1.72, 0, 9.2);

// Island 2 2nd Fishing & Activity Dock — BACK (north shore) exact shoreline world (31.7, -16.7)!
const DOCK2_BASE = { x: 31.7, z: -16.7 };
const DOCK2_ROT = Math.PI;
const DOCK2_LEN = 4.2;
const dock2ToWorld = (lx: number, ly: number, lz: number) => ({
  x: DOCK2_BASE.x + lx * Math.cos(DOCK2_ROT) + lz * Math.sin(DOCK2_ROT),
  y: 0.34 + ly,
  z: DOCK2_BASE.z - lx * Math.sin(DOCK2_ROT) + lz * Math.cos(DOCK2_ROT),
});
const DOCK2_STOOL_POS = dock2ToWorld(0.32, 0.055, DOCK2_LEN - 0.85);
const DOCK2_END = dock2ToWorld(0, 0.055, DOCK2_LEN - 0.55);

// ---- Boat hull collision shapes (planar) ----------------------------------
// Hull is approximated by a circle for obstacles; piers are oriented rects
// [centreX, centreZ, yaw, halfWidth, length], with local +z running from the
// shore end to the open-water end (same convention as the dock meshes).
const BOAT_RADIUS = 0.82;
const SKIFF_RADIUS = 1.35;
const SWAN_RADIUS = 0.85;
const PIER_RECTS: readonly [number, number, number, number, number][] = [
  [DOCK_POS.x, DOCK_POS.z, DOCK_ROT, 0.82, 5.25],
  [I1_DOCK_BASE.x, I1_DOCK_BASE.z, I1_DOCK_ROT, 0.82, 4.2],
  [DOCK2_BASE.x, DOCK2_BASE.z, DOCK2_ROT, 0.82, DOCK2_LEN],
];
const PIER_Z_MIN = -0.2;

const HERB_PATCH_LOCAL = { x: -5.6, z: 2.75 };
const HERB_PATCH_WORLD = { x: ESTATE.x + HERB_PATCH_LOCAL.x, z: ESTATE.z + HERB_PATCH_LOCAL.z };
const TSUKUBAI_WORLD = { x: ESTATE.x - 3.35, z: ESTATE.z + 1.65 };
const GARDEN_LANTERN_WORLD = { x: ESTATE.x - 2.35, z: ESTATE.z + 3.65 };
const FIREWOOD_WORLD = houseToWorld(2.92, 0.02, -1.78);
const DOOR_PORCH_WORLD = houseToWorld(0, 0.36, 2.55);
const VERANDA_APPROACH = houseToWorld(3.05, 0.36, 2.25);
const TEA_SEAT_WORLD = houseToWorld(3.85 + 0.46, 0.44, 0.18 - 0.06);

function fabricTextures(baseHex: string, weaveHex: string) {
  const color = makeTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = weaveHex;
      for (let i = 0; i < w; i += 4) ctx.fillRect(i, 0, 1, h);
      for (let j = 0; j < h; j += 4) ctx.fillRect(0, j, w, 1);
      // Soft cloth crease bands
      ctx.fillStyle = "rgba(0,0,0,0.06)";
      for (let y = 12; y < h; y += 28) ctx.fillRect(0, y, w, 6);
    },
    { repeat: [2, 2] }
  );
  const bump = makeTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#969696";
      for (let i = 0; i < w; i += 3) ctx.fillRect(i, 0, 1, h);
      ctx.fillStyle = "#707070";
      for (let j = 0; j < h; j += 3) ctx.fillRect(0, j, w, 1);
    },
    { repeat: [3, 3], srgb: false }
  );
  return { color, bump };
}

function netTexture() {
  return makeTexture(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(196, 178, 146, 0.92)";
    ctx.lineWidth = 2.4;
    const step = 12;
    for (let i = -h; i < w + h; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, h);
      ctx.lineTo(i + h, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(74, 58, 42, 0.95)";
    ctx.lineWidth = 5;
    ctx.strokeRect(2, 2, w - 4, h - 4);
  });
}

function shortestAngleDiff(from: number, to: number) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

function damp(curr: number, target: number, rate: number, dt: number) {
  return lerp(curr, target, 1 - Math.exp(-rate * dt));
}

function dampAngle(curr: number, target: number, rate: number, dt: number) {
  return curr + shortestAngleDiff(curr, target) * (1 - Math.exp(-rate * dt));
}

/** Single source of truth for exact grounded height across pier, 12 stone steps, veranda, bridge, islands & pavilion. */
function surfaceHeightAt(x: number, z: number): number {
  // 1. Check Moon Bridge arch plank deck
  const abx = BRIDGE_B.x - BRIDGE_A.x;
  const abz = BRIDGE_B.y - BRIDGE_A.y;
  const abLen2 = abx * abx + abz * abz;
  const bt = ((x - BRIDGE_A.x) * abx + (z - BRIDGE_A.y) * abz) / abLen2;
  if (bt >= -0.02 && bt <= 1.02) {
    const px = BRIDGE_A.x + abx * clamp(bt, 0, 1);
    const pz = BRIDGE_A.y + abz * clamp(bt, 0, 1);
    if (Math.hypot(x - px, z - pz) <= BRIDGE_HALF_W + 0.12) {
      return bridgeArchY(clamp(bt, 0, 1));
    }
  }
  // 2. Check Island 1 Boat Dock & Island 2 2nd Fishing Dock flat wooden planks!
  {
    const dx1 = x - I1_DOCK_BASE.x;
    const dz1 = z - I1_DOCK_BASE.z;
    const lx1 = dx1 * Math.cos(I1_DOCK_ROT) - dz1 * Math.sin(I1_DOCK_ROT);
    const lz1 = dx1 * Math.sin(I1_DOCK_ROT) + dz1 * Math.cos(I1_DOCK_ROT);
    if (Math.abs(lx1) <= 0.85 && lz1 >= -0.25 && lz1 <= I1_DOCK_LEN + 0.1) return 0.395;

    const dx2 = x - DOCK2_BASE.x;
    const dz2 = z - DOCK2_BASE.z;
    const lx2 = dx2 * Math.cos(DOCK2_ROT) - dz2 * Math.sin(DOCK2_ROT);
    const lz2 = dx2 * Math.sin(DOCK2_ROT) + dz2 * Math.cos(DOCK2_ROT);
    if (Math.abs(lx2) <= 0.85 && lz2 >= -0.25 && lz2 <= DOCK2_LEN + 0.1) return 0.395;
  }
  // 3. Check Pavilion octagonal floor
  if (Math.hypot(x - PAVILION.x, z - PAVILION.z) < 1.85) {
    return PAVILION.y + 0.035;
  }
  // 3. Check Island 2 exact walk height (discrete 12 stone steps, pier planks, veranda & terrain!)
  const dEst = Math.hypot((x - ESTATE.x) / ESTATE.rx, (z - ESTATE.z) / ESTATE.rz);
  if (dEst < 1.48) {
    return estateWalkHeight(x - ESTATE.x, z - ESTATE.z);
  }
  // 4. Island 1 discrete 9-step stone stair treads (no sinking!) + sculpted terrain
  const stI1 = stairLocal(x, z);
  if (stI1.t >= -0.02 && stI1.t <= 1.02 && stI1.d <= STAIR.width * 0.5 + 0.14) {
    const idx = Math.min(STAIR.steps - 1, Math.max(0, Math.floor(clamp(stI1.t, 0, 0.9999) * STAIR.steps)));
    const stepH = (STAIR.top - STAIR.bottom) / STAIR.steps;
    return STAIR.top - (idx + 1) * stepH + 0.04;
  }
  return Math.max(0.05, islandHeight(x, z));
}

/** Smooth LatheGeometry limb/torso profile builder (eliminates raw cylinder seams). */
function latheProfile(radii: [number, number][], segs = 12): THREE.LatheGeometry {
  const pts = radii.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Simple analytical 2-bone Arm IK in torso-local space.
 * Computes shoulder (pitch/roll) + elbow flexion so the palm lands on targetLocal.
 */
function solveArmIK(
  shoulderOrigin: THREE.Vector3,
  targetLocal: THREE.Vector3,
  upperLen: number,
  lowerLen: number,
  side: -1 | 1,
  outShoulder: THREE.Euler,
  outElbow: THREE.Euler
) {
  const dx = targetLocal.x - shoulderOrigin.x;
  const dy = targetLocal.y - shoulderOrigin.y;
  const dz = targetLocal.z - shoulderOrigin.z;
  const rawDist = Math.hypot(dx, dy, dz);
  const maxReach = (upperLen + lowerLen) * 0.985;
  const d = clamp(rawDist, 0.14, maxReach);

  // Law of cosines for elbow & shoulder pitch offset
  const cosElbow = clamp((upperLen * upperLen + lowerLen * lowerLen - d * d) / (2 * upperLen * lowerLen), -1, 1);
  const elbowBend = Math.PI - Math.acos(cosElbow); // positive = bends forward/up in Three.js (-Z->+Y)
  const cosAlpha = clamp((upperLen * upperLen + d * d - lowerLen * lowerLen) / (2 * upperLen * d), -1, 1);
  const alpha = Math.acos(cosAlpha);

  // Direction pitch in YZ plane (resting arm hangs down -Y; +Z is forward)
  const horiz = Math.hypot(dx, dz);
  const aimPitch = Math.atan2(horiz, -dy); // 0 = straight down, PI/2 = straight forward
  const aimYaw = Math.atan2(dx, Math.max(0.001, dz));

  // Forearm bends forward/up (-X), so upper arm swings slightly lower (-(aimPitch - alpha))
  // to put the elbow naturally down and lock the palm directly on targetLocal!
  outShoulder.order = "YXZ";
  outShoulder.y = clamp(aimYaw * 0.65, -0.75, 0.75);
  outShoulder.x = -(aimPitch - alpha * 0.88);
  outShoulder.z = side * 0.14;
  outElbow.set(-elbowBend * 0.94, 0, 0);
}

export function createKeeper(): KeeperApi {
  const group = new THREE.Group();
  group.name = "island-keeper-system";
  const tex = getTexturePack();

  /* ------------------------------------------------------------------ */
  /*  1. Lived-in Habitat Props across Island 2 (his workspace & home!)  */
  /* ------------------------------------------------------------------ */
  const habitat = new THREE.Group();
  habitat.name = "keeper-habitat";
  const woodMat = new THREE.MeshStandardMaterial({ color: "#6c4832", map: tex.timber, roughness: 0.78 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: "#a88f59", roughness: 0.72 });
  const soilMat = new THREE.MeshStandardMaterial({ color: "#4d3829", roughness: 0.96 });
  const herbMat = new THREE.MeshStandardMaterial({ color: "#5e9244", roughness: 0.8 });
  const herbMat2 = new THREE.MeshStandardMaterial({ color: "#80ac4e", roughness: 0.78 });
  const clothBlue = new THREE.MeshStandardMaterial({ color: "#3d5e7a", roughness: 0.9, side: THREE.DoubleSide });
  const clothCream = new THREE.MeshStandardMaterial({ color: "#e8dfc8", roughness: 0.9, side: THREE.DoubleSide });

  // A) Drying Fishing-Net Bamboo Rack near the west boat cove
  const netRack = new THREE.Group();
  netRack.position.set(ESTATE.x - 10.6, estateHeight(-10.6, 4.9) - 0.05, ESTATE.z + 4.9);
  netRack.rotation.y = 0.62;
  for (const s of [-1, 1]) {
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.8, 6), bambooMat);
    p1.position.set(s * 0.95, 0.86, 0.14);
    p1.rotation.x = -0.14;
    p1.castShadow = true;
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 1.8, 6), bambooMat);
    p2.position.set(s * 0.95, 0.86, -0.14);
    p2.rotation.x = 0.14;
    p2.castShadow = true;
    netRack.add(p1, p2);
  }
  const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 2.25, 6), bambooMat);
  crossBar.rotation.z = Math.PI / 2;
  crossBar.position.y = 1.66;
  netRack.add(crossBar);

  const netGeo = new THREE.PlaneGeometry(1.75, 1.15, 12, 8);
  const netPos = netGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < netPos.count; i++) {
    const nx = netPos.getX(i);
    const ny = netPos.getY(i);
    const drop = (0.575 - ny) / 1.15;
    netPos.setZ(i, Math.sin((nx / 0.875) * Math.PI * 0.5) * 0.08 + Math.sin(drop * Math.PI) * 0.16);
  }
  netGeo.computeVertexNormals();
  const netMesh = new THREE.Mesh(
    netGeo,
    new THREE.MeshStandardMaterial({
      map: netTexture(),
      transparent: true,
      alphaTest: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.9,
    })
  );
  netMesh.position.y = 1.08;
  netRack.add(netMesh);
  habitat.add(netRack);

  // B) Raised Herb / Vegetable Garden Beds behind the tsukubai basin
  const herbPlants: THREE.Mesh[] = [];
  const herbBeds = new THREE.Group();
  herbBeds.position.set(HERB_PATCH_WORLD.x, estateHeight(HERB_PATCH_LOCAL.x, HERB_PATCH_LOCAL.z) - 0.04, HERB_PATCH_WORLD.z);
  herbBeds.rotation.y = -0.15;
  for (let b = 0; b < 2; b++) {
    const bz = (b - 0.5) * 1.15;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.22, 0.82), woodMat);
    frame.position.set(0, 0.11, bz);
    frame.castShadow = true;
    frame.receiveShadow = true;
    herbBeds.add(frame);
    const soil = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.06, 0.68), soilMat);
    soil.position.set(0, 0.21, bz);
    herbBeds.add(soil);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 6; c++) {
        const plant = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.11 + ((r + c) % 2) * 0.025, 0),
          (r + c + b) % 2 === 0 ? herbMat : herbMat2
        );
        plant.position.set(-0.62 + c * 0.25, 0.3, bz - 0.17 + r * 0.34);
        plant.scale.set(1.1, 0.72, 1.0);
        plant.castShadow = true;
        herbPlants.push(plant);
        herbBeds.add(plant);
      }
    }
  }
  habitat.add(herbBeds);

  // C) Small Clothes/Towel Drying Line in the sunlit backyard west of the villa
  const lineGroup = new THREE.Group();
  lineGroup.position.set(ESTATE.x - 5.2, estateHeight(-5.2, -2.8) - 0.02, ESTATE.z - 2.8);
  lineGroup.rotation.y = 0.34;
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 1.55, 6), bambooMat);
    pole.position.set(s * 0.95, 0.78, 0);
    lineGroup.add(pole);
  }
  const lineRope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.92, 5), bambooMat);
  lineRope.rotation.z = Math.PI / 2;
  lineRope.position.y = 1.46;
  lineGroup.add(lineRope);
  const towels: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const tg = new THREE.PlaneGeometry(0.36, 0.56 - (i === 1 ? 0.08 : 0));
    tg.translate(0, -0.26, 0);
    const tMesh = new THREE.Mesh(tg, i === 1 ? clothCream : clothBlue);
    tMesh.position.set(-0.55 + i * 0.55, 1.46, 0);
    lineGroup.add(tMesh);
    towels.push(tMesh);
  }
  habitat.add(lineGroup);

  // D) Resting wooden bucket near villa front porch & pier fish basket
  const pgPos = houseToWorld(-1.95, 0.36, 2.38);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.22, 9), woodMat);
  bucket.position.set(pgPos.x, pgPos.y + 0.11, pgPos.z);
  bucket.castShadow = true;
  habitat.add(bucket);

  const pierBasketPos = dockToWorld(-0.62, 0.195, 3.15);
  const pierBasket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.28, 9), bambooMat);
  pierBasket.position.set(pierBasketPos.x, pierBasketPos.y, pierBasketPos.z);
  pierBasket.castShadow = true;
  habitat.add(pierBasket);
  group.add(habitat);

  /* ------------------------------------------------------------------ */
  /*  2. Craftsman Working Sampan Boat (double-walled hull, ribs, weave) */
  /* ------------------------------------------------------------------ */
  const sampanCtrl = createSampan();
  const sampan = sampanCtrl.group;
  const oarPivotL = sampanCtrl.oarPivotL;
  const oarPivotR = sampanCtrl.oarPivotR;
  const oarHandleLocalL = sampanCtrl.oarHandleLocalL;
  const oarHandleLocalR = sampanCtrl.oarHandleLocalR;
  const benchSeatLocal = sampanCtrl.benchSeatWorldLocal;
  const lanternGlow = new THREE.MeshStandardMaterial({
    color: "#ffe4b2",
    emissive: new THREE.Color("#ff9d42"),
    emissiveIntensity: 0.25,
    roughness: 0.5,
  });
  group.add(sampan);

  // Dynamic docking mooring rope (only visible when tied to pier!)
  const dockRopeMat = new THREE.MeshStandardMaterial({ color: "#b6986d", roughness: 0.94 });
  const ROPE_SEG = 10;
  const ROPE_RAD = 5;
  const ROPE_R = 0.02;
  // Geometry + buffers are built ONCE and rewritten in place. The old code
  // allocated (and disposed) a fresh TubeGeometry on every call, which ran
  // every frame while the keeper was ashore — constant GC churn.
  const dockRopeGeo = new THREE.BufferGeometry();
  {
    const count = (ROPE_SEG + 1) * (ROPE_RAD + 1);
    dockRopeGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    dockRopeGeo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const uv = new Float32Array(count * 2);
    for (let i = 0; i <= ROPE_SEG; i++) {
      for (let j = 0; j <= ROPE_RAD; j++) {
        const k = i * (ROPE_RAD + 1) + j;
        uv[k * 2] = i / ROPE_SEG;
        uv[k * 2 + 1] = j / ROPE_RAD;
      }
    }
    dockRopeGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    // Same face winding as THREE.TubeGeometry so the rope keeps its shading.
    const idx: number[] = [];
    for (let j = 1; j <= ROPE_SEG; j++) {
      for (let i = 1; i <= ROPE_RAD; i++) {
        const a = (ROPE_RAD + 1) * (j - 1) + (i - 1);
        const b = (ROPE_RAD + 1) * j + (i - 1);
        const c = (ROPE_RAD + 1) * j + i;
        const d = (ROPE_RAD + 1) * (j - 1) + i;
        idx.push(a, b, d, b, c, d);
      }
    }
    dockRopeGeo.setIndex(idx);
  }
  let dockRopeMesh: THREE.Mesh | null = null;
  const dockCleatWorld = new THREE.Vector3(
    dockToWorld(-0.68, 0.2, 4.7).x,
    dockToWorld(-0.68, 0.2, 4.7).y,
    dockToWorld(-0.68, 0.2, 4.7).z
  );
  const _ropeProw = new THREE.Vector3();
  const _ropeMid = new THREE.Vector3();
  const _ropeP = new THREE.Vector3();
  const _ropeN = new THREE.Vector3();
  const _ropeCurve = new THREE.CatmullRomCurve3([dockCleatWorld.clone(), new THREE.Vector3(), new THREE.Vector3()]);
  const _ropeLastProw = new THREE.Vector3(1e9, 1e9, 1e9);
  function updateDockRope(visible: boolean) {
    if (!visible) {
      if (dockRopeMesh) dockRopeMesh.visible = false;
      return;
    }
    sampan.updateMatrix();
    _ropeProw.set(0, 0.72, 2.22).applyMatrix4(sampan.matrix);
    if (!dockRopeMesh) {
      dockRopeMesh = new THREE.Mesh(dockRopeGeo, dockRopeMat);
      dockRopeMesh.frustumCulled = false;
      group.add(dockRopeMesh);
      _ropeLastProw.set(1e9, 1e9, 1e9);
    }
    dockRopeMesh.visible = true;
    // While moored the sampan is stationary — only rewrite rope vertices when
    // its prow actually moved (or the rope has just been (re)built).
    if (_ropeLastProw.distanceToSquared(_ropeProw) < 1e-8) return;
    _ropeLastProw.copy(_ropeProw);
    _ropeMid.copy(dockCleatWorld).lerp(_ropeProw, 0.5);
    _ropeMid.y -= 0.18;
    _ropeCurve.points[0].copy(dockCleatWorld);
    _ropeCurve.points[1].copy(_ropeMid);
    _ropeCurve.points[2].copy(_ropeProw);
    _ropeCurve.updateArcLengths();
    const frames = _ropeCurve.computeFrenetFrames(ROPE_SEG, false);
    const pos = dockRopeGeo.attributes.position as THREE.BufferAttribute;
    const nrm = dockRopeGeo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= ROPE_SEG; i++) {
      _ropeCurve.getPointAt(i / ROPE_SEG, _ropeP);
      const N = frames.normals[i];
      const B = frames.binormals[i];
      for (let j = 0; j <= ROPE_RAD; j++) {
        const v = (j / ROPE_RAD) * Math.PI * 2;
        const sin = Math.sin(v);
        const cos = -Math.cos(v);
        _ropeN.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
        const k = i * (ROPE_RAD + 1) + j;
        nrm.setXYZ(k, _ropeN.x, _ropeN.y, _ropeN.z);
        pos.setXYZ(k, _ropeP.x + ROPE_R * _ropeN.x, _ropeP.y + ROPE_R * _ropeN.y, _ropeP.z + ROPE_R * _ropeN.z);
      }
    }
    pos.needsUpdate = true;
    nrm.needsUpdate = true;
  }

  /* ------------------------------------------------------------------ */
  /*  3. Sculpted Human Anatomy & Layered Garments (~1.68m tall)         */
  /* ------------------------------------------------------------------ */
  const keeperGroup = new THREE.Group();
  keeperGroup.name = "island-keeper";
  const indigo = fabricTextures("#2d455e", "#213347");
  const robeMat = new THREE.MeshStandardMaterial({
    map: indigo.color,
    bumpMap: indigo.bump,
    bumpScale: 0.012,
    roughness: 0.88,
  });
  const hakamaMat = new THREE.MeshStandardMaterial({
    color: "#26313e",
    bumpMap: indigo.bump,
    bumpScale: 0.01,
    roughness: 0.9,
  });
  const collarMat = new THREE.MeshStandardMaterial({ color: "#ece3cc", roughness: 0.9 });
  const obiMat = new THREE.MeshStandardMaterial({ color: "#8c4a32", roughness: 0.86 });
  const gaiterMat = new THREE.MeshStandardMaterial({ color: "#5e564a", roughness: 0.92 });
  const skinMat = new THREE.MeshStandardMaterial({ color: "#e3bd9b", roughness: 0.68 });
  const hairMat = new THREE.MeshStandardMaterial({ color: "#211a16", roughness: 0.82 });
  const hatMat = new THREE.MeshStandardMaterial({ color: "#d6ba7c", roughness: 0.86, side: THREE.DoubleSide });
  const cordMat = new THREE.MeshStandardMaterial({ color: "#3d332c", roughness: 0.9 });
  const strawCapeMat = new THREE.MeshStandardMaterial({ color: "#bda164", roughness: 0.94, side: THREE.DoubleSide });

  // Soft grounded contact shadow disc (anchors feet visually on every surface!)
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.92),
    new THREE.MeshBasicMaterial({
      map: softCircleTexture(),
      color: "#1a2026",
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  group.add(shadowDisc);

  const HIP_REST_Y = 0.848;
  const proceduralBody = new THREE.Group();
  proceduralBody.name = "keeper-procedural-fallback";
  const hips = new THREE.Group();
  hips.position.y = HIP_REST_Y;
  proceduralBody.add(hips);
  keeperGroup.add(proceduralBody);

  // Pelvis cap bridging hips to hakama trousers cleanly
  const pelvis = new THREE.Mesh(
    latheProfile(
      [
        [0.01, -0.09],
        [0.145, -0.06],
        [0.165, 0.0],
        [0.155, 0.07],
        [0.01, 0.09],
      ],
      14
    ),
    hakamaMat
  );
  pelvis.scale.set(1.12, 1.0, 0.78);
  hips.add(pelvis);

  // Sculpted articulated legs (thigh -> knee cap -> calf/shin -> ankle -> contoured sandal)
  const THIGH_LEN = 0.41;
  const SHIN_LEN = 0.38;
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.098, -0.02, 0);
    // Draped hakama thigh wrap with tapered flare
    const thigh = new THREE.Mesh(
      latheProfile(
        [
          [0.088, -THIGH_LEN],
          [0.106, -THIGH_LEN * 0.55],
          [0.112, -0.1],
          [0.096, 0.02],
        ],
        12
      ),
      hakamaMat
    );
    thigh.scale.set(1.0, 1.0, 0.96);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -THIGH_LEN, 0);
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), gaiterMat);
    knee.add(kneeCap);

    // Sculpted calf muscle curve wrapped in kyahan gaiter
    const shin = new THREE.Mesh(
      latheProfile(
        [
          [0.044, -SHIN_LEN],
          [0.052, -SHIN_LEN * 0.65],
          [0.072, -SHIN_LEN * 0.3],
          [0.068, -0.04],
          [0.058, 0.0],
        ],
        12
      ),
      gaiterMat
    );
    shin.castShadow = true;
    knee.add(shin);

    // Ankle pivot + contoured waraji straw sandal resting flush at y = -0.04
    const ankle = new THREE.Group();
    ankle.position.set(0, -SHIN_LEN, 0);
    const ankleJoint = new THREE.Mesh(new THREE.SphereGeometry(0.041, 8, 6), skinMat);
    const sandalSole = new THREE.Mesh(
      latheProfile(
        [
          [0.048, 0.0],
          [0.052, 0.015],
          [0.048, 0.03],
        ],
        10
      ),
      hatMat
    );
    sandalSole.scale.set(0.92, 1.0, 2.05);
    sandalSole.position.set(0, -0.038, 0.042);
    const footTop = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 6), skinMat);
    footTop.scale.set(0.9, 0.62, 1.6);
    footTop.position.set(0, -0.01, 0.042);
    ankle.add(ankleJoint, sandalSole, footTop);
    knee.add(ankle);
    hip.add(knee);
    hips.add(hip);
    return { hip, knee, ankle };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // Sculpted Torso (natural chest -> waist -> sloped broad shoulders/trapezius!)
  const torso = new THREE.Group();
  torso.position.y = 0.02;
  hips.add(torso);

  const jacket = new THREE.Mesh(
    latheProfile(
      [
        [0.145, -0.04],
        [0.142, 0.09],
        [0.156, 0.24],
        [0.178, 0.39],
        [0.168, 0.49],
        [0.105, 0.54],
        [0.068, 0.56],
      ],
      16
    ),
    robeMat
  );
  jacket.scale.set(1.18, 1.0, 0.72);
  jacket.castShadow = true;
  torso.add(jacket);

  // Layered cream linen V-neck collar wrapped cleanly across upper chest
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.024, 6, 14, Math.PI * 1.4), collarMat);
  collar.rotation.set(Math.PI * 0.42, 0, Math.PI * 0.8);
  collar.position.set(0, 0.49, 0.05);
  torso.add(collar);

  // Obi waist sash + back knot + two swaying ribbon tails
  const obi = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.148, 0.105, 16), obiMat);
  obi.scale.set(1.19, 1.0, 0.75);
  obi.position.y = 0.08;
  torso.add(obi);
  const obiKnot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.055), obiMat);
  obiKnot.position.set(0, 0.08, -0.125);
  torso.add(obiKnot);

  const sashTail = new THREE.Group();
  sashTail.position.set(0, 0.05, -0.138);
  for (const s of [-0.032, 0.032]) {
    const tailMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.34), obiMat);
    tailMesh.position.set(s, -0.16, 0);
    tailMesh.rotation.z = s * 2.2;
    tailMesh.material.side = THREE.DoubleSide;
    sashTail.add(tailMesh);
  }
  torso.add(sashTail);

  // Hanging calabash gourd + cloth tool pouch at hips
  const gourd = new THREE.Group();
  gourd.position.set(0.185, 0.03, -0.02);
  const gBot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 9, 7), bambooMat);
  const gTop = new THREE.Mesh(new THREE.SphereGeometry(0.034, 9, 7), bambooMat);
  gTop.position.y = 0.068;
  gourd.add(gBot, gTop);
  torso.add(gourd);
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.05), gaiterMat);
  pouch.position.set(-0.175, 0.01, 0.02);
  pouch.rotation.z = 0.15;
  torso.add(pouch);

  // Weather-reactive Straw Rain Cape (mino) layered over shoulders in rain/drizzle!
  const rainCape = new THREE.Group();
  const capeTop = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.36, 14, 1, true), strawCapeMat);
  capeTop.position.set(0, 0.43, 0);
  capeTop.scale.set(1.12, 1.0, 0.88);
  const capeSkirt = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.48, 16, 1, true), strawCapeMat);
  capeSkirt.position.set(0, 0.24, 0);
  capeSkirt.scale.set(1.08, 1.0, 0.86);
  rainCape.add(capeTop, capeSkirt);
  rainCape.visible = false;
  torso.add(rainCape);

  // Sculpted Articulated Arms (upper sleeve -> elbow cap -> tapered forearm -> sculpted palm + thumb)
  const UPPER_ARM_LEN = 0.295;
  const LOWER_ARM_LEN = 0.295;
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.228, 0.46, 0);
    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), robeMat);
    shoulder.add(deltoid);
    // Flared traditional samue rolled sleeve
    const upper = new THREE.Mesh(
      latheProfile(
        [
          [0.068, -UPPER_ARM_LEN],
          [0.078, -UPPER_ARM_LEN * 0.5],
          [0.068, -0.02],
          [0.058, 0.02],
        ],
        12
      ),
      robeMat
    );
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -UPPER_ARM_LEN, 0);
    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 7), skinMat);
    const fore = new THREE.Mesh(
      latheProfile(
        [
          [0.036, -LOWER_ARM_LEN + 0.04],
          [0.046, -LOWER_ARM_LEN * 0.42],
          [0.05, -0.02],
          [0.044, 0.01],
        ],
        10
      ),
      skinMat
    );
    fore.castShadow = true;

    const hand = new THREE.Group();
    hand.position.set(0, -LOWER_ARM_LEN + 0.03, 0);
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.039, 8, 7), skinMat);
    palm.scale.set(0.75, 1.15, 0.96);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.058, 0.026), skinMat);
    fingers.position.set(0, -0.042, 0.014);
    fingers.rotation.x = 0.25;
    hand.add(palm, fingers);
    elbow.add(elbowCap, fore, hand);
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Sculpted Head & Face (oval cranium, jaw/chin, ears, nose, hairline + topknot, sugegasa hat + chin cord!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.56, 0.01);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.095, 10), skinMat);
  neck.position.set(0, 0.035, -0.005);
  neck.rotation.x = 0.1;

  const skull = new THREE.Mesh(
    latheProfile(
      [
        [0.01, -0.01],
        [0.058, 0.01],
        [0.082, 0.055],
        [0.098, 0.115],
        [0.094, 0.175],
        [0.068, 0.21],
        [0.01, 0.222],
      ],
      16
    ),
    skinMat
  );
  skull.scale.set(0.95, 1.0, 1.06);
  skull.position.set(0, 0.06, 0.005);
  skull.castShadow = true;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.042, 5), skinMat);
  nose.rotation.x = Math.PI * 0.44;
  nose.position.set(0, 0.165, 0.112);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), skinMat);
    ear.scale.set(0.5, 1.25, 0.85);
    ear.position.set(s * 0.09, 0.165, -0.005);
    headPivot.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), hairMat);
    eye.position.set(s * 0.034, 0.178, 0.094);
    headPivot.add(eye);
  }

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.104, 14, 10, 0, TAU, 0, Math.PI * 0.6), hairMat);
  hairCap.scale.set(0.96, 1.0, 1.06);
  hairCap.position.set(0, 0.185, -0.012);
  const topknot = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), hairMat);
  topknot.position.set(0, 0.245, -0.072);

  // Woven sugegasa conical bamboo hat + dark brim rim + chin strap cord
  const hatPivot = new THREE.Group();
  hatPivot.position.set(0, 0.268, 0);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.365, 0.165, 22, 1, true), hatMat);
  hatCone.castShadow = true;
  const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.365, 0.012, 6, 24), cordMat);
  hatRim.rotation.x = Math.PI / 2;
  hatRim.position.y = -0.082;
  hatPivot.add(hatCone, hatRim);
  for (const s of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.19, 4), cordMat);
    strap.position.set(s * 0.068, 0.145, 0.04);
    strap.rotation.z = s * 0.42;
    strap.rotation.x = 0.15;
    headPivot.add(strap);
  }
  headPivot.add(neck, skull, nose, hairCap, topknot, hatPivot);
  torso.add(headPivot);

  /* ---- Swappable Handheld Work Props ---- */
  const heldLantern = new THREE.Group();
  const hlStick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 5), woodMat);
  hlStick.rotation.x = Math.PI / 2;
  hlStick.position.set(0, -0.02, 0.16);
  const hlLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.18, 8), lanternGlow);
  hlLamp.position.set(0, -0.14, 0.3);
  const hlLight = new THREE.PointLight("#ffb968", 0, 10.5, 2);
  hlLight.position.set(0, -0.14, 0.3);
  heldLantern.add(hlStick, hlLamp, hlLight);
  heldLantern.visible = false;
  armR.hand.add(heldLantern);

  const carriedWood = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.055, 0.54, 7), woodMat);
    log.rotation.z = Math.PI / 2;
    log.position.set(0, 0.04 + (i === 2 ? 0.065 : 0), i === 2 ? 0.0 : (i - 0.5) * 0.09);
    carriedWood.add(log);
  }
  carriedWood.position.set(0, 0.28, 0.3);
  carriedWood.visible = false;
  torso.add(carriedWood);

  const heldLadle = new THREE.Group();
  const ladShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.64, 5), bambooMat);
  ladShaft.rotation.x = Math.PI / 2;
  ladShaft.position.set(0, 0, 0.24);
  const ladCup = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.085, 7), bambooMat);
  ladCup.position.set(0, 0.02, 0.54);
  heldLadle.add(ladShaft, ladCup);
  heldLadle.visible = false;
  armR.hand.add(heldLadle);

  // Subtle falling water droplets emitted while watering the raised herb beds!
  const dropGeo = new THREE.SphereGeometry(0.018, 5, 4);
  const dropMat = new THREE.MeshBasicMaterial({ color: "#b6e0fa", transparent: true, opacity: 0.72 });
  const waterDrops: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const d = new THREE.Mesh(dropGeo, dropMat);
    d.visible = false;
    group.add(d);
    waterDrops.push(d);
  }

  // Player watering action: a second droplet pool that rains over the raised
  // herb beds when the player clicks them; the herbs perk up and grow a little.
  const herbDrops: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const d = new THREE.Mesh(dropGeo, dropMat);
    d.visible = false;
    group.add(d);
    herbDrops.push(d);
  }
  let herbGrowth = 0; // 0..1 accumulated growth from the player's waterings
  let herbWaterT = 0; // seconds of watering still to play
  let herbPerk = 0; // decaying perk/bounce impulse
  const herbWorld = new THREE.Vector3(
    HERB_PATCH_WORLD.x,
    estateHeight(HERB_PATCH_LOCAL.x, HERB_PATCH_LOCAL.z) + 0.32,
    HERB_PATCH_WORLD.z
  );
  function waterHerbs() {
    herbWaterT = 2.8;
    herbPerk = 1;
    herbGrowth = Math.min(1, herbGrowth + 0.24);
  }

  const heldBroom = new THREE.Group();
  const brPole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 1.38, 6), bambooMat);
  brPole.rotation.x = Math.PI * 0.2;
  brPole.position.set(0, -0.36, 0.26);
  const brHead = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.36, 9), hatMat);
  brHead.rotation.x = Math.PI * 0.2;
  brHead.position.set(0, -0.94, 0.6);
  heldBroom.add(brPole, brHead);
  heldBroom.visible = false;
  armR.hand.add(heldBroom);

  // Realistic multi-segment curved tapered bamboo fishing rod (cork grip + ferrule rings + flexible tip pivot!)
  const heldRod = new THREE.Group();
  const rodCorkMat = new THREE.MeshStandardMaterial({ color: "#b68e61", roughness: 0.92 });
  const rodBandMat = new THREE.MeshStandardMaterial({ color: "#4b4135", roughness: 0.55, metalness: 0.4 });
  const rodButt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.34, 8), rodCorkMat);
  rodButt.rotation.x = Math.PI * 0.35;
  rodButt.position.set(0, 0.04, 0.1);
  heldRod.add(rodButt);
  const rodLower = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.016, 1.15, 7), bambooMat);
  rodLower.rotation.x = Math.PI * 0.37;
  rodLower.position.set(0, 0.28, 0.68);
  heldRod.add(rodLower);
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.06, 8), rodBandMat);
  ferrule.rotation.x = Math.PI * 0.37;
  ferrule.position.set(0, 0.51, 1.19);
  heldRod.add(ferrule);
  // Flexible upper tip section that bends downward visibly when a fish nibbles or bites!
  const rodTipPivot = new THREE.Group();
  rodTipPivot.position.set(0, 0.52, 1.21);
  const rodMid = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.011, 0.78, 6), bambooMat);
  rodMid.rotation.x = Math.PI * 0.41;
  rodMid.position.set(0, 0.11, 0.36);
  rodTipPivot.add(rodMid);
  const rodEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0068, 0.62, 6), bambooMat);
  rodEnd.rotation.x = Math.PI * 0.47;
  rodEnd.position.set(0, 0.17, 1.0);
  rodTipPivot.add(rodEnd);
  const rodTipAnchor = new THREE.Object3D();
  rodTipAnchor.position.set(0, 0.14, 1.31);
  rodTipPivot.add(rodTipAnchor);
  heldRod.add(rodTipPivot);
  heldRod.visible = false;
  armR.hand.add(heldRod);

  // Realistic red-and-cream fishing bobber with thin quill antenna!
  const bobber = new THREE.Group();
  const bobBottom = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 10, 7),
    new THREE.MeshStandardMaterial({ color: "#f3ecdc", roughness: 0.45 })
  );
  const bobTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.053, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({ color: "#e04a38", roughness: 0.42 })
  );
  const bobQuill = new THREE.Mesh(
    new THREE.CylinderGeometry(0.005, 0.007, 0.14, 5),
    new THREE.MeshStandardMaterial({ color: "#f2cb62", roughness: 0.4 })
  );
  bobQuill.position.y = 0.08;
  bobber.add(bobBottom, bobTop, bobQuill);
  bobber.visible = false;
  group.add(bobber);

  // Multi-segment dynamic catenary fishing line (natural gravity droop + wind sway + bite tension!)
  const LINE_SEGS = 20;
  const linePts = Array.from({ length: LINE_SEGS + 1 }, () => new THREE.Vector3());
  const fishingLineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const fishingLine = new THREE.Line(
    fishingLineGeo,
    new THREE.LineBasicMaterial({ color: "#e8eef4", transparent: true, opacity: 0.85 })
  );
  fishingLine.frustumCulled = false;
  fishingLine.visible = false;
  group.add(fishingLine);

  const tmpTipW = new THREE.Vector3();
  const updateFishingLine = (bobX: number, bobY: number, bobZ: number, tension: number, wind: number, time: number) => {
    heldRod.updateWorldMatrix(true, true);
    rodTipAnchor.getWorldPosition(tmpTipW);
    const lp = fishingLineGeo.attributes.position as THREE.BufferAttribute;
    const span = Math.hypot(bobX - tmpTipW.x, bobZ - tmpTipW.z);
    // Gravity sag droops deeply when line is slack and pulls taut during a fish bite!
    const sag = lerp(0.56, 0.07, clamp(tension, 0, 1)) * clamp(span / 2.6, 0.5, 1.45);
    const swayAmt = lerp(0.11, 0.015, clamp(tension, 0, 1)) * (0.4 + wind * 0.45);
    // Perpendicular horizontal vector for gentle breeze bow
    const inv = span > 0.001 ? 1 / span : 0;
    const px = -(bobZ - tmpTipW.z) * inv;
    const pz = (bobX - tmpTipW.x) * inv;
    const swayWave = Math.sin(time * 1.35) * swayAmt;
    const waterFloor = 0.025;
    for (let i = 0; i <= LINE_SEGS; i++) {
      const u = i / LINE_SEGS;
      const arch = 4 * u * (1 - u); // smooth catenary-like parabola
      // Keep the slight natural bend heavier near the lower/middle belly
      const droop = sag * arch * (0.85 + 0.3 * u);
      const y = Math.max(waterFloor, lerp(tmpTipW.y, bobY + 0.04, u) - droop);
      const sway = swayWave * arch;
      lp.setXYZ(
        i,
        lerp(tmpTipW.x, bobX, u) + px * sway,
        y,
        lerp(tmpTipW.z, bobZ, u) + pz * sway
      );
    }
    lp.needsUpdate = true;
  };

  // Live koi from this frame's env (set in update): prey-aware fishing.
  let envKoiStates: THREE.Vector4[] | undefined;
  let envAttractFish: ((x: number, z: number) => void) | undefined;
  let envReduced = false;
  let nextBaitT = 0;
  /**
   * Scales a timetable bite by how close the nearest real koi actually is to
   * the bobber, and periodically drops bait so nearby koi come investigate.
   * Without koi data (standalone use) the timetable runs unscaled.
   */
  function applyPreyBite(bite: { dip: number; tension: number; rodBend: number }, bx: number, bz: number, time: number) {
    if (!envKoiStates || envKoiStates.length === 0) return;
    let nd = Infinity;
    for (const k of envKoiStates) {
      const d = Math.hypot(k.x - bx, k.y - bz);
      if (d < nd) nd = d;
    }
    const scale = clamp(1.15 - nd * 0.55, 0.06, 1);
    bite.dip *= scale;
    bite.tension *= scale;
    bite.rodBend *= scale;
    if (time > nextBaitT && nd < 12) {
      nextBaitT = time + 5;
      envAttractFish?.(bx, bz);
    }
  }

  /** Organic multi-phase bite cycle: calm drifting -> light nibbles -> strong fish pull! */
  const fishingBiteAt = (time: number, phaseOffset: number): { dip: number; tension: number; rodBend: number } => {
    const cycle = (time + phaseOffset) % 16.5;
    if (cycle > 6.5 && cycle < 8.1) {
      // Soft curious nibble
      const n = Math.sin(((cycle - 6.5) / 1.6) * Math.PI * 2);
      return { dip: Math.min(0, n * 0.06), tension: Math.max(0, -n * 0.5), rodBend: Math.max(0, -n * 0.08) };
    }
    if (cycle > 12.2 && cycle < 14.3) {
      // Solid bite tug!
      const p = (cycle - 12.2) / 2.1;
      const envB = Math.sin(p * Math.PI);
      const pulse = 0.55 + 0.45 * Math.sin(p * Math.PI * 4);
      const pull = envB * pulse;
      return { dip: -pull * 0.14, tension: pull * 0.96, rodBend: pull * 0.24 };
    }
    return { dip: 0, tension: 0, rodBend: 0 };
  };

  /** Real-world proportional durations so fishing, tea, house visits, sweeping & quick checks feel naturally paced! */
  const getChoreDuration = (c: ChoreKind): number => {
    switch (c) {
      case "fish_pier":
      case "fish_dock2":
        return 64.0; // patient real fishing (multiple nibble & bite cycles!)
      case "tea_break":
        return 38.0; // relaxed tea sitting on the veranda
      case "tend_shrine_i1":
        return 34.0; // bowing + quiet contemplation at the Monastery
      case "sweep_pavilion":
        return 28.0; // steady sweeping passes
      case "enter_house":
        return 24.0; // open door -> go inside -> rest -> open -> step out & shut
      case "tend_herbs":
        return 24.0; // watering & checking herb beds
      case "firewood":
        return 22.0; // gathering & stacking firewood
      case "waterfall_overlook":
        return 18.0; // pausing to watch the waterfall
      case "stroll_island1_stair":
        return 16.0; // brief scenic overlook pause
      case "light_lanterns":
        return 14.0; // quick lantern lighting stop
      default:
        return 20.0;
    }
  };

  const heldCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.03, 0.065, 8),
    new THREE.MeshStandardMaterial({ color: "#9c4d35", roughness: 0.55 })
  );
  heldCup.position.set(0, -0.02, 0.06);
  heldCup.visible = false;
  armR.hand.add(heldCup);

  // Tag every procedural mesh clickable
  keeperGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.userData.pick = "keeper";
  });

  // Load the compressed Ready Player Me / Mixamo-rigged 3D human avatar (67 bones + blink/smile morphs)
  const avatar = createAvatarRig("./models/keeper.glb", 1.69);
  keeperGroup.add(avatar.root);
  avatar.onReady(() => {
    // The rigged human avatar fades in over the procedural mannequin; the
    // mannequin is hidden in the update loop once the fade completes.
    // Re-parent traditional bamboo hat, rain cape, and all work props onto aligned bone sockets
    const headSocket = avatar.createBoneSocket("Head", new THREE.Vector3(0, 0.19, -0.005));
    if (headSocket) {
      hatPivot.position.set(0, 0, 0);
      headSocket.add(hatPivot);
    }
    const spineSocket = avatar.createBoneSocket("Spine2", new THREE.Vector3(0, -0.28, 0));
    if (spineSocket) {
      rainCape.position.set(0, 0, 0);
      spineSocket.add(rainCape);
    }
    const handSocketR = avatar.createBoneSocket("RightHand", new THREE.Vector3(0, -0.04, 0.04));
    if (handSocketR) {
      for (const prop of [heldLantern, heldLadle, heldBroom, heldRod, heldCup]) {
        handSocketR.add(prop);
      }
    }
    const woodSocket = avatar.createBoneSocket("Spine1", new THREE.Vector3(0, 0.08, 0.28));
    if (woodSocket) {
      carriedWood.position.set(0, 0, 0);
      woodSocket.add(carriedWood);
    }
  });
  group.add(keeperGroup);

  /* ------------------------------------------------------------------ */
  /*  4. Living Routine State Machine + Smooth IK Animation              */
  /* ------------------------------------------------------------------ */
  // START ON LAND right beside the Villa House (not endlessly rowing on load!) — ~70% land life / ~30% short scenic boat trips!
  let state: RoleState = "walk_to_chore";
  let stateT = 0;
  let chore: ChoreKind = "enter_house";
  let choreIdx = 0;
  let landChoresLeft = 2;
  // Balanced chores across BOTH islands — includes 2nd SE Fishing Dock, going INSIDE Villa House, Bridge & Boat visits to Monastery!
  const dayChores: ChoreKind[] = [
    "enter_house",
    "fish_dock2",
    "tend_shrine_i1",
    "fish_pier",
    "tend_herbs",
    "waterfall_overlook",
    "sweep_pavilion",
    "firewood",
    "stroll_island1_stair",
    "tea_break",
  ];
  const winterChores: ChoreKind[] = [
    "enter_house",
    "sweep_pavilion",
    "firewood",
    "tend_shrine_i1",
    "tea_break",
    "waterfall_overlook",
  ];
  let doorOpen = 0;
  let boatVisitToggle = 0;
  let estateLanternBoost = 0;
  let pavLanternBoost = 0;
  let bridgeLanternBoost = 0;

  // Real 2D marine physics routes — INCLUDING full perimeter loop AROUND BOTH islands!
  const BOAT_ROUTES: Record<BoatRouteName, Array<[number, number]>> = {
    full_perimeter_loop: [
      [18.0, 12.2],
      [32.0, 10.5],
      [47.5, 4.5],
      [51.2, -7.2],
      [45.0, -19.2],
      [30.5, -22.8],
      [14.8, -16.8],
      [-2.5, -14.8],
      [-16.8, -7.5],
      [-17.6, 4.5],
      [-8.5, 13.8],
      [6.5, 15.6],
    ],
    island1_loop: [
      [14.8, 12.5],
      [1.5, 14.5],
      [-15.8, 6.2],
      [-16.5, -6.5],
      [-2.0, -13.8],
      [10.8, -11.5],
      [14.2, -13.5],
      [16.8, 12.0],
    ],
    waterfall_visit: [
      [19.5, 11.8],
      [34.5, 9.8],
      [47.8, 3.8],
      [50.2, -6.2],
      [46.5, 5.2],
      [32.5, 10.8],
      [18.0, 12.2],
    ],
    drift_fish: [[14.5, 12.6], [8.8, 15.2]],
    lantern_tour: [[15.5, 13.0], [22.2, 15.5], [29.8, 13.0], [24.2, 16.8], [15.2, 14.8]],
  };
  let boatRoute: BoatRouteName = "island1_loop";
  let boatWpIdx = 0;
  let boatTripsDone = 0;
  let lastBoatRoute: BoatRouteName | null = null;

  const boat = {
    x: 15.2,
    z: 14.0,
    vx: -0.55,
    vz: 0.12,
    heading: Math.atan2(-0.55, 0.12),
    angVel: 0,
    oarPhase: 0.4,
    oarEffort: 0.9,
    steerBias: 0,
    fwdSpeed: 0.55,
    latSpeed: 0,
  };
  let sampanSpeed = 0.55;
  let prevBoatHeading = boat.heading;
  const _boatBuoy: BuoySample = { heave: 0, slopeFwd: 0, slopeRight: 0 };
  // Latest frame's environment for boat physics (wind + obstacle state).
  let envWind = 1;
  let envSkiff: THREE.Vector4 | undefined;
  let envSwans: THREE.Vector4[] | undefined;
  let prevBoatPitch = 0;
  let lastBowRippleT = -10;
  const sampanWakeState = new THREE.Vector4(boat.x, boat.z, Math.sin(boat.heading), Math.cos(boat.heading));
  let lastOarSplashT = -10;
  let lastBobberSplashT = -10;
  let lastBasinRippleT = -10;

  function pickNextBoatRoute(lantern: number, rain: number): BoatRouteName {
    if (rain > 0.45) return "drift_fish";
    const pool: BoatRouteName[] =
      lantern > 0.35
        ? ["lantern_tour", "island1_loop", "full_perimeter_loop", "drift_fish"]
        : ["full_perimeter_loop", "waterfall_visit", "island1_loop", "drift_fish", "lantern_tour"];
    const choices = pool.filter((r) => r !== lastBoatRoute);
    const chosen = choices[(boatTripsDone + Math.floor(envTimeNow * 0.37)) % choices.length];
    lastBoatRoute = chosen;
    boatTripsDone++;
    return chosen;
  }

  /**
   * Real 2D marine propulsion + anisotropic keel drag + stern-oar steering!
   * Boat ONLY moves forward when the sculling oar pushes water during its power phase,
   * carves smoothly along turns (high lateral drag prevents sideways sliding), and
   * coasts naturally to a gentle stop as oarEffort fades to 0.
   */
  function stepBoatPhysics(
    dt: number,
    targetX: number,
    targetZ: number,
    effort: number,
    desiredHeading?: number,
    reversePush = false
  ) {
    // Engine steps the sim at a fixed 1/30 s; no minimum clamp (previously the
    // 8 ms floor inflated boat speed ~16 % on 144 Hz displays). Cap only guards
    // against huge hitches in standalone use.
    const safeDt = Math.min(dt, 0.05);
    const dx = targetX - boat.x;
    const dz = targetZ - boat.z;
    const dist = Math.hypot(dx, dz);

    const toTargetH = dist > 0.15 ? Math.atan2(dx, dz) : boat.heading;
    const aimH = desiredHeading !== undefined ? desiredHeading : toTargetH;
    const err = shortestAngleDiff(boat.heading, aimH);

    // Smooth steering rudder/scull bias based on angle error
    boat.steerBias = damp(boat.steerBias, clamp(err * 1.15, -1, 1), 6.0, safeDt);
    boat.oarEffort = damp(boat.oarEffort, clamp(effort, 0, 1.1), 4.0, safeDt);

    // Forward/Right unit vectors from real heading
    const fx = Math.sin(boat.heading);
    const fz = Math.cos(boat.heading);
    const rx = Math.cos(boat.heading);
    const rz = -Math.sin(boat.heading);

    // Decompose current world velocity into hull-local forward & lateral components
    let vFwd = boat.vx * fx + boat.vz * fz;
    let vLat = boat.vx * rx + boat.vz * rz;

    // Propulsion strictly from the sculling oar power stroke (cos > 0)!
    let strokePulse = 0;
    if (boat.oarEffort > 0.08 && !reversePush) {
      boat.oarPhase += safeDt * (2.2 + boat.oarEffort * 2.1);
      strokePulse = Math.max(0, Math.cos(boat.oarPhase));
      const thrust = boat.oarEffort * (0.62 + strokePulse * 1.55);
      vFwd += thrust * safeDt;
    } else if (reversePush) {
      // Gentle backing push-off from pier bollard
      vFwd -= 0.72 * safeDt;
    }

    // Anisotropic water drag: low forward drag (glides smoothly!), high lateral keel drag (no sideways slide!)
    vFwd *= Math.exp(-0.98 * safeDt);
    vLat *= Math.exp(-7.6 * safeDt);

    // Gentle turning torque coupled to speed over the stern oar
    const steerAuthority = reversePush ? 0.55 : 0.4 + 0.6 * clamp(Math.abs(vFwd) / 0.8, 0, 1);
    const targetAngVel = clamp(err * 1.35 * steerAuthority, -0.78, 0.78);
    boat.angVel = damp(boat.angVel, targetAngVel, 4.2, safeDt);
    boat.heading += boat.angVel * safeDt;

    // Recombine hull-local velocity into world space + tiny gentle open-water wind drift
    const nfx = Math.sin(boat.heading);
    const nfz = Math.cos(boat.heading);
    const nrx = Math.cos(boat.heading);
    const nrz = -Math.sin(boat.heading);
    boat.vx = nfx * vFwd + nrx * vLat;
    boat.vz = nfz * vFwd + nrz * vLat;

    // Gentle open-water wind drift: a small steady push downwind (the keel
    // resists sideways slip, so the hull mostly drifts slowly along the wind
    // when the oars are resting — the "drift & fish" state visibly drifts).
    {
      const wd = windDirection(envTimeNow);
      const windAcc = 0.055 * envWind;
      boat.vx += wd.x * windAcc * safeDt;
      boat.vz += wd.z * windAcc * safeDt;
    }

    boat.x += boat.vx * safeDt;
    boat.z += boat.vz * safeDt;

    // Collision with both islands (elliptical keep-out + remove inward velocity).
    for (const [cx, cz, erx, erz, minR] of [
      [0, 0, 12.6, 8.7, 1.24],
      [ESTATE.x, ESTATE.z, ESTATE.rx, ESTATE.rz, 1.2],
    ]) {
      const rxN = (boat.x - cx) / erx;
      const rzN = (boat.z - cz) / erz;
      const r = Math.hypot(rxN, rzN);
      if (r < minR && r > 0.01) {
        const push = (minR - r) * 3.5 * safeDt;
        boat.x += (rxN / r) * push * erx;
        boat.z += (rzN / r) * push * erz;
        // Outward ellipse normal → kill the inward velocity component (rest ≈ 0.04).
        let nx = (boat.x - cx) / (erx * erx);
        let nz = (boat.z - cz) / (erz * erz);
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl;
        nz /= nl;
        const vn = boat.vx * nx + boat.vz * nz;
        if (vn < 0) {
          boat.vx -= nx * vn * 1.04;
          boat.vz -= nz * vn * 1.04;
        }
      }
    }

    // Collision with the three timber piers (oriented rectangles).
    for (let i = 0; i < PIER_RECTS.length; i++) {
      const pr = PIER_RECTS[i];
      collideBoatWithRect(pr[0], pr[1], pr[2], pr[3], pr[4]);
    }
    // Collision with the moored estate skiff and the swan pair (circles).
    if (envSkiff) collideBoatWithCircle(envSkiff.x, envSkiff.y, SKIFF_RADIUS);
    if (envSwans) {
      for (let i = 1; i <= 2; i++) {
        const sw = envSwans[i];
        if (sw) collideBoatWithCircle(sw.x, sw.y, SWAN_RADIUS);
      }
    }

    boat.fwdSpeed = Math.max(0, vFwd);
    boat.latSpeed = vLat;
    sampanSpeed = damp(sampanSpeed, Math.hypot(boat.vx, boat.vz), 5.0, safeDt);
    return { dist, err, strokePulse };
  }

  /** Oriented-rectangle pier collision: push the hull out along the shallowest
   *  axis and remove the inward velocity component (restitution ~0.05). */
  function collideBoatWithRect(cx: number, cz: number, yaw: number, halfW: number, len: number) {
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const dx = boat.x - cx;
    const dz = boat.z - cz;
    // World → dock local (inverse of the pier's rotation.y = yaw).
    const lx = cs * dx - sn * dz;
    const lz = sn * dx + cs * dz;
    const xMin = -halfW - BOAT_RADIUS;
    const xMax = halfW + BOAT_RADIUS;
    const zMin = PIER_Z_MIN - BOAT_RADIUS;
    const zMax = len + BOAT_RADIUS;
    if (lx <= xMin || lx >= xMax || lz <= zMin || lz >= zMax) return;
    const penL = lx - xMin;
    const penR = xMax - lx;
    const penA = lz - zMin;
    const penB = zMax - lz;
    const pen = Math.min(penL, penR, penA, penB);
    let nx = 0;
    let nz = 0;
    if (pen === penL) nx = -1;
    else if (pen === penR) nx = 1;
    else if (pen === penA) nz = -1;
    else nz = 1;
    // Local → world normal.
    const wnx = cs * nx + sn * nz;
    const wnz = -sn * nx + cs * nz;
    boat.x += wnx * pen;
    boat.z += wnz * pen;
    const vn = boat.vx * wnx + boat.vz * wnz;
    if (vn < 0) {
      boat.vx -= wnx * vn * 1.05;
      boat.vz -= wnz * vn * 1.05;
    }
  }

  /** Circle obstacle collision (moored skiff, swans): push out, kill inward velocity. */
  function collideBoatWithCircle(cx: number, cz: number, r: number) {
    const dx = boat.x - cx;
    const dz = boat.z - cz;
    const d = Math.hypot(dx, dz);
    const minD = r + BOAT_RADIUS;
    if (d >= minD || d < 1e-4) return;
    const nx = dx / d;
    const nz = dz / d;
    boat.x += nx * (minD - d);
    boat.z += nz * (minD - d);
    const vn = boat.vx * nx + boat.vz * nz;
    if (vn < 0) {
      boat.vx -= nx * vn * 1.05;
      boat.vz -= nz * vn * 1.05;
    }
  }

  /** Critically-damped spring that eases the hull onto the berth mark (position
   *  + heading) instead of teleport-snapping it when docking completes. */
  function springDockTo(tx: number, tz: number, th: number, dt: number) {
    const sdt = Math.max(0.008, Math.min(0.05, dt));
    const K = 9.0; // ω = 3 rad/s
    const C = 6.0; // ζ = 1 (critical)
    const ax = (tx - boat.x) * K - boat.vx * C;
    const az = (tz - boat.z) * K - boat.vz * C;
    boat.vx += ax * sdt;
    boat.vz += az * sdt;
    boat.x += boat.vx * sdt;
    boat.z += boat.vz * sdt;
    const herr = shortestAngleDiff(boat.heading, th);
    const KH = 12.0; // ω ≈ 3.46 rad/s
    const CH = 7.0; // ζ ≈ 1.01
    boat.angVel += (herr * KH - boat.angVel * CH) * sdt;
    boat.heading += boat.angVel * sdt;
    sampanSpeed = damp(sampanSpeed, Math.hypot(boat.vx, boat.vz), 5.0, sdt);
  }

  let path: Waypoint[] = [{ x: DOOR_PORCH_WORLD.x, z: DOOR_PORCH_WORLD.z + 0.12, speed: 1.28, face: Math.PI + HOUSE_YAW }];
  let pathIdx = 0;
  let pauseLeft = 0;

  const kPos = new THREE.Vector3(DOOR_PORCH_WORLD.x - 1.5, surfaceHeightAt(DOOR_PORCH_WORLD.x - 1.5, DOOR_PORCH_WORLD.z + 0.5), DOOR_PORCH_WORLD.z + 0.5);
  let kYaw = 0;
  let greetTimer = 0;
  let walkCycle = 0;
  let currentSlope = 0; // dy/ds for stair/slope posture
  let envTimeNow = 0;

  // Persistent pose targets so joints always blend smoothly (no snapping!)
  const tmpV1 = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const tmpEulS = new THREE.Euler();
  const tmpEulE = new THREE.Euler();
  const shoulderOriginL = new THREE.Vector3(-0.228, 0.46, 0);
  const shoulderOriginR = new THREE.Vector3(0.228, 0.46, 0);

  // GLB-measured rig proportions: once the real avatar reports its skeleton
  // metrics, IK reach (arm bone lengths), shoulder origins and the hip height
  // used for seat offsets are derived from the loaded rig instead of the
  // procedural fallback body's constants. Until then the constants apply.
  let rigArmUpper = UPPER_ARM_LEN;
  let rigArmLower = LOWER_ARM_LEN;
  let rigHipsRest = HIP_REST_Y;
  let rigMetricsSynced = false;
  function syncRigMetrics() {
    if (rigMetricsSynced) return;
    const m = avatar.getMetrics();
    if (!m) return;
    rigMetricsSynced = true;
    rigArmUpper = (m.upperArmL + m.upperArmR) * 0.5;
    rigArmLower = (m.lowerArmL + m.lowerArmR) * 0.5;
    // Shoulder joint in torso space (the procedural torso pivot sits 0.02 above Hips).
    const aboveHips = Math.max(0.22, m.shoulderRestY - m.hipsRestY);
    shoulderOriginL.set(-m.shoulderHalfW, 0.02 + aboveHips, 0);
    shoulderOriginR.set(m.shoulderHalfW, 0.02 + aboveHips, 0);
    rigHipsRest = m.hipsRestY;
  }

  let tHipsY = HIP_REST_Y;
  let tHipsRotZ = 0;
  let tHipsYaw = 0;
  let tTorsoX = 0;
  let tTorsoY = 0;
  let tHeadX = 0;
  let tHeadY = 0;
  let tHatX = 0;
  let tLegLHipX = 0;
  let tLegRHipX = 0;
  let tLegLHipZ = 0;
  let tLegRHipZ = 0;
  let tLegLKneeX = 0;
  let tLegRKneeX = 0;
  let tLegLAnkleX = 0;
  let tLegRAnkleX = 0;
  let tArmLShX = 0;
  let tArmLShY = 0;
  let tArmLShZ = -0.14;
  let tArmLElX = -0.2;
  let tArmRShX = 0;
  let tArmRShY = 0;
  let tArmRShZ = 0.14;
  let tArmRElX = -0.2;

  function applyDampedPose(dt: number, rate = 11.5) {
    hips.position.y = damp(hips.position.y, tHipsY, rate, dt);
    hips.rotation.z = damp(hips.rotation.z, tHipsRotZ, rate, dt);
    hips.rotation.y = damp(hips.rotation.y, tHipsYaw, rate, dt);
    torso.rotation.x = damp(torso.rotation.x, tTorsoX, rate, dt);
    torso.rotation.y = damp(torso.rotation.y, tTorsoY, rate, dt);
    headPivot.rotation.x = damp(headPivot.rotation.x, tHeadX, rate, dt);
    headPivot.rotation.y = damp(headPivot.rotation.y, tHeadY, rate, dt);
    hatPivot.rotation.x = damp(hatPivot.rotation.x, tHatX, rate, dt);
    legL.hip.rotation.x = damp(legL.hip.rotation.x, tLegLHipX, rate, dt);
    legR.hip.rotation.x = damp(legR.hip.rotation.x, tLegRHipX, rate, dt);
    legL.hip.rotation.z = damp(legL.hip.rotation.z, tLegLHipZ, rate, dt);
    legR.hip.rotation.z = damp(legR.hip.rotation.z, tLegRHipZ, rate, dt);
    legL.knee.rotation.x = damp(legL.knee.rotation.x, tLegLKneeX, rate, dt);
    legR.knee.rotation.x = damp(legR.knee.rotation.x, tLegRKneeX, rate, dt);
    legL.ankle.rotation.x = damp(legL.ankle.rotation.x, tLegLAnkleX, rate, dt);
    legR.ankle.rotation.x = damp(legR.ankle.rotation.x, tLegRAnkleX, rate, dt);
    armL.shoulder.rotation.x = damp(armL.shoulder.rotation.x, tArmLShX, rate, dt);
    armL.shoulder.rotation.y = damp(armL.shoulder.rotation.y, tArmLShY, rate, dt);
    armL.shoulder.rotation.z = damp(armL.shoulder.rotation.z, tArmLShZ, rate, dt);
    armL.elbow.rotation.x = damp(armL.elbow.rotation.x, tArmLElX, rate, dt);
    armR.shoulder.rotation.x = damp(armR.shoulder.rotation.x, tArmRShX, rate, dt);
    armR.shoulder.rotation.y = damp(armR.shoulder.rotation.y, tArmRShY, rate, dt);
    armR.shoulder.rotation.z = damp(armR.shoulder.rotation.z, tArmRShZ, rate, dt);
    armR.elbow.rotation.x = damp(armR.elbow.rotation.x, tArmRElX, rate, dt);

    // Sync the real 67-bone rigged GLB avatar from the exact damped pose state!
    if (avatar.isReady()) {
      const isRowing = state === "cast_off" || state === "cruise_route" || state === "dock_lineup" || state === "dock_glide";
      const holdingR = heldLantern.visible || heldLadle.visible || heldBroom.visible || heldRod.visible || heldCup.visible || isRowing;
      const holdingL = isRowing || chore === "sweep_pavilion" || carriedWood.visible;
      const smile = greetTimer > 0 ? 0.9 : chore === "tea_break" && state === "perform_chore" ? 0.48 : 0.02;
      avatar.applyPose(
        {
          // Seat/stand offsets are measured from the GLB's own rest hip height so
          // the rig's pelvis lands where the procedural hips were authored to sit.
          hipsOffsetY: hips.position.y - rigHipsRest,
          hipsYaw: hips.rotation.y,
          hipsRoll: hips.rotation.z,
          torsoX: torso.rotation.x,
          torsoY: torso.rotation.y,
          headX: headPivot.rotation.x,
          headY: headPivot.rotation.y,
          legLHipX: legL.hip.rotation.x,
          legRHipX: legR.hip.rotation.x,
          legLHipZ: legL.hip.rotation.z,
          legRHipZ: legR.hip.rotation.z,
          legLKneeX: legL.knee.rotation.x,
          legRKneeX: legR.knee.rotation.x,
          legLAnkleX: legL.ankle.rotation.x,
          legRAnkleX: legR.ankle.rotation.x,
          armLShX: armL.shoulder.rotation.x,
          armLShY: armL.shoulder.rotation.y,
          armLShZ: armL.shoulder.rotation.z,
          armLElX: armL.elbow.rotation.x,
          armRShX: armR.shoulder.rotation.x,
          armRShY: armR.shoulder.rotation.y,
          armRShZ: armR.shoulder.rotation.z,
          armRElX: armR.elbow.rotation.x,
          gripL: holdingL ? 0.85 : 0.12,
          gripR: holdingR ? 0.88 : 0.12,
          smile,
        },
        envTimeNow,
        dt
      );
      proceduralBody.visible = !avatar.isFadedIn();
    }
  }

  function clearTargets(breath = 0) {
    tHipsY = HIP_REST_Y;
    tHipsRotZ = 0;
    tHipsYaw = 0;
    tTorsoX = breath * 0.015;
    tTorsoY = 0;
    tHeadX = -breath * 0.01;
    tHeadY = 0;
    tHatX = 0;
    tLegLHipX = 0;
    tLegRHipX = 0;
    tLegLHipZ = -0.025;
    tLegRHipZ = 0.025;
    tLegLKneeX = 0.04;
    tLegRKneeX = 0.04;
    tLegLAnkleX = -0.04;
    tLegRAnkleX = -0.04;
    tArmLShX = -0.04;
    tArmLShY = 0;
    tArmLShZ = -0.14;
    tArmLElX = -0.18;
    tArmRShX = -0.04;
    tArmRShY = 0;
    tArmRShZ = 0.14;
    tArmRElX = -0.18;
  }

  function setActiveProp(name: "none" | "lantern" | "wood" | "ladle" | "broom" | "rod" | "cup") {
    heldLantern.visible = name === "lantern";
    carriedWood.visible = name === "wood";
    heldLadle.visible = name === "ladle";
    heldBroom.visible = name === "broom";
    heldRod.visible = name === "rod";
    heldCup.visible = name === "cup";
    const fishingActive = name === "rod" && (state === "perform_chore" || state === "boat_drift_fish");
    bobber.visible = fishingActive;
    fishingLine.visible = fishingActive;
    if (name !== "ladle" || state !== "perform_chore") {
      for (const d of waterDrops) d.visible = false;
    }
  }

  function buildBridgeWaypoints(toPavilion: boolean): Waypoint[] {
    const pts: Waypoint[] = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = toPavilion ? 1 - i / steps : i / steps;
      pts.push({ x: lerp(BRIDGE_A.x, BRIDGE_B.x, t), z: lerp(BRIDGE_A.y, BRIDGE_B.y, t), speed: 1.48 });
    }
    return pts;
  }

  function roadWaypoints(pts: [number, number][], speed = 1.4, reverse = false): Waypoint[] {
    const arr = reverse ? [...pts].reverse() : pts;
    return arr.map(([x, z]) => ({ x, z, speed }));
  }

  function buildChoreRoute(selected: ChoreKind): Waypoint[] {
    // NO hardcoded wp.y overrides anywhere — surfaceHeightAt() drives EVERY step!
    const upStairs: Waypoint[] = [
      { x: PIER_END.x, z: PIER_END.z, speed: 1.32 },
      { x: PIER_MID.x, z: PIER_MID.z, speed: 1.45 },
      { x: PIER_BASE.x, z: PIER_BASE.z, speed: 1.45 },
      { x: EST_STAIR_BOT.x, z: EST_STAIR_BOT.z, speed: 1.25 },
      { x: EST_STAIR_TOP.x, z: EST_STAIR_TOP.z, speed: 1.15 },
    ];
    const toBridgeI1 = [
      ...upStairs,
      ...roadWaypoints(VILLAGE_ROADS.i2BridgeToHouse, 1.42, true),
      ...buildBridgeWaypoints(true),
      ...roadWaypoints(VILLAGE_ROADS.i1BridgeToPavilion, 1.4),
    ];
    switch (selected) {
      case "fish_pier":
        return [{ x: PIER_END.x, z: PIER_END.z, speed: 1.12 }];
      case "fish_dock2":
        return [
          ...upStairs,
          ...roadWaypoints(VILLAGE_ROADS.i2HouseToWaterfall.slice(0, 4), 1.38),
          ...roadWaypoints(VILLAGE_ROADS.i2HouseToBackDock, 1.35),
          { x: DOCK2_END.x, z: DOCK2_END.z, speed: 1.25 },
          { x: DOCK2_STOOL_POS.x, z: DOCK2_STOOL_POS.z, speed: 1.05, face: DOCK2_ROT },
        ];
      case "enter_house":
        return [
          ...upStairs,
          { x: DOOR_PORCH_WORLD.x, z: DOOR_PORCH_WORLD.z + 0.12, speed: 1.28, face: Math.PI + HOUSE_YAW },
        ];
      case "tend_herbs":
        return [
          ...upStairs,
          { x: TSUKUBAI_WORLD.x, z: TSUKUBAI_WORLD.z + 0.68, speed: 1.4, pause: 2.3, face: 0.1, pauseKind: "tsukubai" },
          { x: HERB_PATCH_WORLD.x + 1.05, z: HERB_PATCH_WORLD.z, speed: 1.4, face: -Math.PI / 2 },
        ];
      case "firewood":
        return [
          ...upStairs,
          { x: DOOR_PORCH_WORLD.x + 2.55, z: DOOR_PORCH_WORLD.z - 0.55, speed: 1.42 },
          { x: FIREWOOD_WORLD.x + 0.58, z: FIREWOOD_WORLD.z + 0.48, speed: 1.35, face: -0.9 },
        ];
      case "light_lanterns":
        return [
          ...upStairs,
          { x: GARDEN_LANTERN_WORLD.x + 0.65, z: GARDEN_LANTERN_WORLD.z + 0.35, speed: 1.32, pause: 2.4, face: -1.1, pauseKind: "lantern" },
          ...roadWaypoints(VILLAGE_ROADS.i2BridgeToHouse, 1.42, true),
          ...buildBridgeWaypoints(true),
          ...roadWaypoints(VILLAGE_ROADS.i1BridgeToPavilion, 1.4),
          { x: PAVILION.x + 0.25, z: PAVILION.z + 0.95, speed: 1.32, face: 0.8 },
        ];
      case "sweep_pavilion":
        return [...toBridgeI1, { x: PAVILION.x - 0.15, z: PAVILION.z + 0.95, speed: 1.32, face: 0.6 }];
      case "tend_shrine_i1":
        return [
          ...upStairs,
          ...roadWaypoints(VILLAGE_ROADS.i2BridgeToHouse, 1.42, true),
          ...buildBridgeWaypoints(true),
          ...roadWaypoints(VILLAGE_ROADS.i1BridgeToPavilion.slice(0, 6), 1.4),
          { x: 4.95, z: 1.4, speed: 1.25, face: 0.0 },
        ];
      case "stroll_island1_stair":
        return [
          ...toBridgeI1,
          { x: 2.1, z: 0.82, speed: 1.25 },
          { x: I1_PIER_BASE.x, z: I1_PIER_BASE.z, speed: 1.15 },
          { x: I1_PIER_END.x, z: I1_PIER_END.z, speed: 1.15, face: I1_DOCK_ROT },
        ];
      case "waterfall_overlook":
        return [...upStairs, ...roadWaypoints(VILLAGE_ROADS.i2HouseToWaterfall, 1.35), { x: 41.25, z: -11.25, speed: 1.18, face: 1.25 }];
      case "tea_break":
      case "shelter_rain":
        return [
          ...upStairs,
          { x: DOOR_PORCH_WORLD.x + 1.25, z: DOOR_PORCH_WORLD.z + 0.25, speed: 1.38 },
          { x: VERANDA_APPROACH.x, z: VERANDA_APPROACH.z, speed: 1.3 },
          { x: TEA_SEAT_WORLD.x, z: TEA_SEAT_WORLD.z, speed: 1.2, face: -1.65 },
        ];
    }
  }

  function buildReturnRoute(fromChore: ChoreKind): Waypoint[] {
    const downStairs: Waypoint[] = [
      { x: EST_STAIR_TOP.x, z: EST_STAIR_TOP.z, speed: 1.25 },
      { x: EST_STAIR_BOT.x, z: EST_STAIR_BOT.z, speed: 1.15 },
      { x: PIER_BASE.x, z: PIER_BASE.z, speed: 1.45 },
      { x: PIER_MID.x, z: PIER_MID.z, speed: 1.45 },
      { x: PIER_END.x, z: PIER_END.z, speed: 1.32 },
    ];
    if (fromChore === "fish_pier") return [{ x: PIER_END.x, z: PIER_END.z, speed: 1.15 }];
    if (fromChore === "fish_dock2") {
      return [
        { x: DOCK2_END.x, z: DOCK2_END.z, speed: 1.2 },
        ...roadWaypoints(VILLAGE_ROADS.i2HouseToBackDock, 1.35, true),
        ...roadWaypoints(VILLAGE_ROADS.i2HouseToWaterfall.slice(0, 4), 1.38, true),
        ...downStairs,
      ];
    }
    if (fromChore === "enter_house") {
      return [...downStairs];
    }
    if (fromChore === "sweep_pavilion" || fromChore === "light_lanterns" || fromChore === "tend_shrine_i1") {
      return [
        ...roadWaypoints(VILLAGE_ROADS.i1BridgeToPavilion, 1.4, true),
        ...buildBridgeWaypoints(false),
        ...roadWaypoints(VILLAGE_ROADS.i2BridgeToHouse, 1.42),
        ...downStairs,
      ];
    }
    if (fromChore === "stroll_island1_stair") {
      return [
        { x: I1_PIER_BASE.x, z: I1_PIER_BASE.z, speed: 1.2 },
        { x: 2.1, z: 0.82, speed: 1.18 },
        ...roadWaypoints(VILLAGE_ROADS.i1BridgeToPavilion, 1.4, true),
        ...buildBridgeWaypoints(false),
        ...roadWaypoints(VILLAGE_ROADS.i2BridgeToHouse, 1.42),
        ...downStairs,
      ];
    }
    if (fromChore === "waterfall_overlook") {
      return [...roadWaypoints(VILLAGE_ROADS.i2HouseToWaterfall, 1.38, true), ...downStairs];
    }
    if (fromChore === "firewood") {
      return [
        { x: DOOR_PORCH_WORLD.x + 1.85, z: DOOR_PORCH_WORLD.z - 0.1, speed: 1.38 },
        { x: DOOR_PORCH_WORLD.x, z: DOOR_PORCH_WORLD.z + 0.35, speed: 1.3, pause: 1.4, pauseKind: "door" },
        ...downStairs,
      ];
    }
    if (fromChore === "tea_break" || fromChore === "shelter_rain") {
      return [
        { x: VERANDA_APPROACH.x, z: VERANDA_APPROACH.z, speed: 1.25 },
        { x: DOOR_PORCH_WORLD.x + 1.2, z: DOOR_PORCH_WORLD.z + 0.25, speed: 1.38 },
        ...downStairs,
      ];
    }
    return downStairs;
  }

  function pickNextChore(lantern: number, rain: number, winter = 0, daylight = 1): ChoreKind {
    // Night routine comes first: once the light fades, go inside and sleep until dawn,
    // even if it is raining.
    if (daylight < 0.2) return "enter_house";
    if (rain > 0.45) return "shelter_rain";
    // Reduced motion: stay seated on the veranda rather than patrolling.
    if (envReduced) return "tea_break";
    if (lantern > 0.35) return choreIdx++ % 2 === 0 ? "light_lanterns" : "tea_break";
    const list = winter > 0.45 ? winterChores : dayChores;
    const c = list[choreIdx % list.length];
    choreIdx++;
    return c;
  }

  function greet() {
    greetTimer = 2.6;
  }
  let skyGazeT = 0;
  function callSky() {
    greetTimer = 2.6;
    skyGazeT = 2.6;
  }

  /** Distance-coupled biomechanically accurate human walk cycle (zero foot-sliding, correct swing-phase knee bend & heel-toe roll!) */
  function poseWalk(distMoved: number, slope: number, carryLantern: boolean, carryWood: boolean, rainHuddle: number) {
    // Stride matches GLB leg length (~0.84m) so planted feet grip the path without sliding!
    const strideLen = lerp(0.74, 0.48, clamp(Math.abs(slope) * 2.2, 0, 1));
    walkCycle += (distMoved / strideLen) * Math.PI;
    const sinW = Math.sin(walkCycle);
    const cosW = Math.cos(walkCycle);
    const steep = clamp(slope * 2.4, -0.65, 0.85);

    // Character-space X rotation: NEGATIVE = leg swings FORWARD (+Z); POSITIVE = leg swings BACK (-Z)
    // Therefore Left leg swings FORWARD when cosW < 0 (d/dt[-sinW] < 0), and pushes BACK in stance when cosW > 0!
    const swingFwdL = Math.max(0, -cosW); // 1.0 mid-swing forward -> bends knee to clear ground!
    const swingFwdR = Math.max(0, cosW);  // opposite leg!
    const pushOffL = Math.pow(Math.max(0, sinW), 1.6);  // Left leg trailing back -> gentle toe-off!
    const pushOffR = Math.pow(Math.max(0, -sinW), 1.6); // Right leg trailing back!
    const heelStrikeL = Math.pow(Math.max(0, -sinW), 2.2); // Right before planting forward -> ankle toes up!
    const heelStrikeR = Math.pow(Math.max(0, sinW), 2.2);

    // Natural per-foot surface sampling so BOTH feet respect separate stair treads!
    const sinY = Math.sin(kYaw);
    const cosY = Math.cos(kYaw);
    const fwdStep = 0.24;
    const lFootX = kPos.x - cosY * 0.1 - sinY * sinW * fwdStep;
    const lFootZ = kPos.z + sinY * 0.1 - cosY * sinW * fwdStep;
    const rFootX = kPos.x + cosY * 0.1 + sinY * sinW * fwdStep;
    const rFootZ = kPos.z - sinY * 0.1 + cosY * sinW * fwdStep;
    const hL = surfaceHeightAt(lFootX, lFootZ);
    const hR = surfaceHeightAt(rFootX, rFootZ);
    const lowDiff = Math.min(hL, hR) - kPos.y;
    const hipDrop = clamp(lowDiff, -0.22, 0.1);

    // Hips highest at mid-stance (passing, cosW = ±1) and lowest at double-support contact (sinW = ±1)!
    tHipsY = HIP_REST_Y + hipDrop + Math.abs(cosW) * 0.038 - 0.018 - Math.abs(steep) * 0.035;
    tHipsYaw = -sinW * 0.11;      // pelvis rotates forward with advancing leg
    tHipsRotZ = sinW * 0.038;     // gentle weight drop over swinging side
    tTorsoX = 0.06 + Math.max(0, steep) * 0.22 - Math.max(0, -steep) * 0.08 + rainHuddle * 0.1;
    tTorsoY = sinW * 0.14;        // natural counter-rotation against pelvis
    tHeadX = steep > 0.15 ? 0.2 : -0.02 + rainHuddle * 0.12;
    tHeadY = -sinW * 0.04;

    const stairKneeBoost = Math.abs(steep) * 0.36;
    const legAmp = lerp(0.5, 0.42, Math.abs(steep) * 0.55);
    // Left forward = -sinW; Right forward = +sinW (arms swing cleanly opposite!)
    tLegLHipX = -sinW * legAmp - Math.max(0, steep) * 0.18;
    tLegRHipX = sinW * legAmp - Math.max(0, steep) * 0.18;
    // Knee flexes HIGH during forward SWING (NOT during stance!), slightly cushions at heel-strike & softens on push-off!
    tLegLKneeX = 0.04 + Math.pow(swingFwdL, 0.8) * (0.68 + stairKneeBoost) + pushOffL * 0.16 + heelStrikeL * 0.08 + clamp((hL - kPos.y) * 1.4, 0, 0.45);
    tLegRKneeX = 0.04 + Math.pow(swingFwdR, 0.8) * (0.68 + stairKneeBoost) + pushOffR * 0.16 + heelStrikeR * 0.08 + clamp((hR - kPos.y) * 1.4, 0, 0.45);
    // Realistic heel-toe ankle articulation (dorsiflex +0.16 on heel strike, plantarflex -0.26 on toe push-off)
    tLegLAnkleX = heelStrikeL * 0.16 - pushOffL * 0.26 - Math.pow(swingFwdL, 0.9) * 0.12;
    tLegRAnkleX = heelStrikeR * 0.16 - pushOffR * 0.26 - Math.pow(swingFwdR, 0.9) * 0.12;

    if (carryWood) {
      tArmLShX = -0.82;
      tArmLShY = 0.24;
      tArmLShZ = -0.1;
      tArmLElX = -1.08;
      tArmRShX = -0.82;
      tArmRShY = -0.24;
      tArmRShZ = 0.1;
      tArmRElX = -1.08;
    } else if (carryLantern) {
      tArmLShX = sinW * 0.34; // Left arm swings opposite Left leg!
      tArmLShY = 0;
      tArmLShZ = -0.14;
      tArmLElX = -0.2 - Math.max(0, sinW) * 0.24;
      tArmRShX = -0.78 + Math.sin(walkCycle) * 0.045;
      tArmRShY = 0;
      tArmRShZ = 0.14;
      tArmRElX = -0.62;
    } else {
      tArmLShX = sinW * 0.38;  // Left arm swings opposite Left leg!
      tArmLShY = 0;
      tArmLShZ = -0.14;
      tArmLElX = -0.18 - Math.max(0, sinW) * 0.3;
      tArmRShX = -sinW * 0.38; // Right arm swings opposite Right leg!
      tArmRShY = 0;
      tArmRShZ = 0.14;
      tArmRElX = -0.18 - Math.max(0, -sinW) * 0.3;
    }
  }

  function advanceAlongPath(dt: number, carryLantern: boolean, carryWood: boolean, rainHuddle: number, time: number): boolean {
    if (pathIdx >= path.length) return true;
    const wp = path[pathIdx];
    if (pauseLeft > 0) {
      pauseLeft -= dt;
      clearTargets(Math.sin(time * 1.6));
      if (wp.face !== undefined) kYaw = dampAngle(kYaw, wp.face, 4.5, dt);
      tTorsoX = wp.pauseKind === "tsukubai" ? 0.38 : 0.18;
      tHeadX = wp.pauseKind === "tsukubai" ? 0.22 : 0.08;
      tArmRShX = -0.92;
      tArmRElX = -0.58 + Math.sin(time * 2.5) * 0.1;
      if (wp.pauseKind === "tsukubai" && time - lastBasinRippleT > 1.8) {
        lastBasinRippleT = time;
      }
      return false;
    }

    const dx = wp.x - kPos.x;
    const dz = wp.z - kPos.z;
    const dist = Math.hypot(dx, dz);
    const baseSpd = wp.speed ?? 1.4;
    // Slow down naturally when climbing steep stone steps
    const spd = baseSpd * lerp(1.0, 0.72, clamp(Math.abs(currentSlope) * 2.0, 0, 1));
    const move = Math.min(dist, spd * dt);
    const prevY = surfaceHeightAt(kPos.x, kPos.z);

    if (dist <= spd * dt + 0.07) {
      kPos.x = wp.x;
      kPos.z = wp.z;
      if (wp.pause && wp.pause > 0) pauseLeft = wp.pause;
      else pathIdx++;
    } else {
      kPos.x += (dx / dist) * move;
      kPos.z += (dz / dist) * move;
      const targetYaw = Math.atan2(dx, dz);
      kYaw = dampAngle(kYaw, targetYaw, 8.2, dt);
    }

    // ALWAYS snap smoothly to exact surface height underneath him (ZERO flying!)
    const targetY = surfaceHeightAt(kPos.x, kPos.z);
    const instSlope = move > 0.002 ? (targetY - prevY) / move : 0;
    currentSlope = damp(currentSlope, clamp(instSlope, -0.55, 0.55), 8.5, dt);
    kPos.y = damp(kPos.y, targetY, 15.0, dt);

    poseWalk(move, currentSlope, carryLantern, carryWood, rainHuddle);
    return pathIdx >= path.length;
  }

  function update(env: KeeperEnv) {
    const { time, dt, lantern, wind, rain, cameraPos } = env;
    envTimeNow = time;
    envWind = wind;
    envSkiff = env.skiffState;
    envSwans = env.swanStates;
    envKoiStates = env.koiStates;
    envAttractFish = env.attractFish;
    envReduced = !!env.reducedMotion;
    syncRigMetrics();
    stateT += dt;
    const breath = Math.sin(time * 1.45) * (envReduced ? 0 : 1);
    const waveAmp = envReduced ? 0.07 : 0.22;
    const rainHuddle = clamp((rain - 0.1) * 1.2 + Math.max(0, wind - 1.1) * 0.4, 0, 1);

    // Gentle breeze on habitat props (fishing net & drying towels!)
    netMesh.rotation.x = Math.sin(time * 1.1) * 0.055 * wind;
    for (let i = 0; i < towels.length; i++) {
      towels[i].rotation.x = Math.abs(Math.sin(time * 1.4 + i * 0.9)) * 0.18 * wind + 0.04;
    }

    // Herb beds: watering droplets fall, herbs perk up and stay slightly grown.
    if (herbWaterT > 0) herbWaterT = Math.max(0, herbWaterT - dt);
    if (herbPerk > 0.001) herbPerk *= Math.exp(-dt * 1.5);
    else herbPerk = 0;
    const herbS = 1 + herbGrowth * 0.42;
    for (let i = 0; i < herbPlants.length; i++) {
      const wob = 1 + Math.sin(time * 7.0 + i * 0.8) * 0.07 * herbPerk;
      const s = herbS * wob;
      herbPlants[i].scale.set(1.1 * s, 0.72 * s * (1 + herbPerk * 0.3), 1.0 * s);
    }
    for (let i = 0; i < herbDrops.length; i++) {
      const d = herbDrops[i];
      if (herbWaterT <= 0.02) {
        d.visible = false;
        continue;
      }
      const p = (time * 1.7 + i / herbDrops.length) % 1;
      const fade = clamp(herbWaterT / 0.5, 0, 1);
      d.visible = p < fade;
      const ox = Math.sin(i * 2.1) * 0.72;
      const oz = Math.cos(i * 1.7) * 0.52 + ((i % 2) - 0.5) * 0.5;
      d.position.set(
        herbWorld.x + ox * 0.95,
        herbWorld.y + 0.95 - p * p * 1.12,
        herbWorld.z + oz
      );
    }

    // Always keep Keeper visible & door shut outside the enter_house sequence!
    if (!(state === "perform_chore" && chore === "enter_house")) {
      keeperGroup.visible = true;
      doorOpen = damp(doorOpen, 0, 6.0, dt);
    }

    // Soft decay of Keeper-kindled lantern glow boosts so his lighting rounds visibly illuminate the world!
    estateLanternBoost = Math.max(0, estateLanternBoost - dt * 0.012);
    pavLanternBoost = Math.max(0, pavLanternBoost - dt * 0.012);
    bridgeLanternBoost = Math.max(0, bridgeLanternBoost - dt * 0.012);
    if (kPos.distanceTo(new THREE.Vector3(GARDEN_LANTERN_WORLD.x, kPos.y, GARDEN_LANTERN_WORLD.z)) < 1.35 && chore === "light_lanterns") {
      estateLanternBoost = 1.0;
    }
    if (kPos.distanceTo(new THREE.Vector3(-2.45, kPos.y, 1.95)) < 1.25 && chore === "light_lanterns") {
      pavLanternBoost = Math.max(pavLanternBoost, 0.9);
    }
    if (kPos.x > 12.2 && kPos.x < 15.8 && chore === "light_lanterns") {
      bridgeLanternBoost = 1.0;
    }

    // Rain cape automatically worn during rain/drizzle!
    rainCape.visible = rain > 0.14;
    sashTail.rotation.x = 0.18 + Math.sin(time * 2.2) * 0.12 * wind;

    // Flickering lantern illumination
    const flicker = 0.94 + Math.sin(time * 6.0) * 0.035 + Math.sin(time * 12.9) * 0.025;
    const lit = clamp(lantern, 0, 1.3) * flicker;
    lanternGlow.emissiveIntensity = 0.22 + lit * 2.5;
    hlLight.intensity = heldLantern.visible ? lit * 5.2 + 0.8 : 0;

    // Buoyancy from the shared CPU wave field (same swell the water shader draws):
    // 4-point hull sampling → heave + pitch/roll from the real local surface slope.
    sampleBuoyancy(boat.x, boat.z, Math.sin(boat.heading), Math.cos(boat.heading), 1.9, 0.55, _boatBuoy);
    const boatBobY = 0.035 + clamp(_boatBuoy.heave, -0.09, 0.14) * 0.9;
    const waveRoll = clamp(Math.atan(_boatBuoy.slopeRight) * 0.8, -0.095, 0.095);
    const wavePitch = -clamp(Math.atan(_boatBuoy.slopeFwd) * 0.65, -0.055, 0.055);

    // Sync sampan transform from REAL physics state (not hardcoded ellipse or lerp!)
    const isAtBoat =
      state === "cast_off" || state === "cruise_route" || state === "boat_drift_fish" || state === "dock_lineup" || state === "dock_glide";
    const safeDt = Math.max(dt, 1e-4); // division guard only (engine fixed-steps at 1/30)
    const turnRate = clamp(shortestAngleDiff(prevBoatHeading, boat.heading) / safeDt, -1.2, 1.2);
    const pitchAccel = clamp((sampan.rotation.x - prevBoatPitch) / safeDt, -1.0, 1.0);
    prevBoatHeading = boat.heading;
    prevBoatPitch = sampan.rotation.x;

    // Update sampan bow foam wings, spring-pendulum lantern & cabin oil lamp
    sampanCtrl.updateVisuals(time, safeDt, sampanSpeed, lit, wind, turnRate, pitchAccel);

    // Track whether user clicked him to greet (applied context-aware so we NEVER freeze the boat or stand through tables!)
    const greeting = greetTimer > 0;
    if (greeting) greetTimer = Math.max(0, greetTimer - dt);
    if (skyGazeT > 0) skyGazeT = Math.max(0, skyGazeT - dt);
    // Upward head tilt (radians) while looking toward the cranes overhead.
    const skyUp = skyGazeT > 0 ? Math.sin(clamp((2.6 - greetTimer) / 2.0, 0, 1) * Math.PI) * 0.36 : 0;

    const boatRoll = waveRoll - turnRate * 0.14;
    const oarSurge = isAtBoat && boat.oarEffort > 0.15 ? Math.max(0, Math.cos(boat.oarPhase)) * boat.oarEffort : 0;
    const boatPitch = wavePitch - sampanSpeed * 0.028 - oarSurge * 0.018;

    // Shared helper: rest both twin oars gracefully angled aft along the gunwales when moored/fishing
    const restSideOars = () => {
      oarPivotL.rotation.y = damp(oarPivotL.rotation.y, 0.42, 6, dt);
      oarPivotL.rotation.x = damp(oarPivotL.rotation.x, -0.22, 6, dt);
      oarPivotR.rotation.y = damp(oarPivotR.rotation.y, -0.42, 6, dt);
      oarPivotR.rotation.x = damp(oarPivotR.rotation.x, -0.22, 6, dt);
    };

    // Helper: Keeper SEATED on the carved rowing bench pulling twin symmetric oars (ZERO crossed arms!)
    const syncKeeperRowing = (oarActive: boolean, strokePulse: number) => {
      sampan.position.set(boat.x, boatBobY, boat.z);
      sampan.rotation.set(boatPitch, boat.heading, boatRoll);
      sampanWakeState.set(boat.x, boat.z, Math.sin(boat.heading), Math.cos(boat.heading));

      const sweep = oarActive ? Math.sin(boat.oarPhase) * 0.42 * boat.oarEffort : 0;
      const dip = oarActive ? Math.cos(boat.oarPhase) * 0.16 * boat.oarEffort : -0.18;
      // Asymmetric subtle sweep when turning so oars visibly steer the boat!
      const steerL = clamp(boat.steerBias * 0.35, -0.25, 0.35);
      const steerR = clamp(-boat.steerBias * 0.35, -0.25, 0.35);
      oarPivotL.rotation.y = damp(oarPivotL.rotation.y, sweep * (1 + steerL), 10, dt);
      oarPivotL.rotation.x = damp(oarPivotL.rotation.x, dip, 10, dt);
      oarPivotR.rotation.y = damp(oarPivotR.rotation.y, -sweep * (1 + steerR), 10, dt);
      oarPivotR.rotation.x = damp(oarPivotR.rotation.x, dip, 10, dt);

      if (time > 0.5 && oarActive && strokePulse > 0.9 && time - lastOarSplashT > 1.25) {
        lastOarSplashT = time;
        const tipL = new THREE.Vector3(1.65, 0, -1.2).applyMatrix4(sampan.matrix);
        const tipR = new THREE.Vector3(-1.65, 0, -1.2).applyMatrix4(sampan.matrix);
        env.onWaterRipple?.(tipL.x, tipL.z, 0.34 * boat.oarEffort + 0.08);
        env.onWaterRipple?.(tipR.x, tipR.z, 0.34 * boat.oarEffort + 0.08);
      }
      if (time > 0.5 && sampanSpeed > 0.28 && time - lastBowRippleT > 1.15) {
        lastBowRippleT = time;
        const bowW = new THREE.Vector3(0, 0, 2.08).applyMatrix4(sampan.matrix);
        env.onWaterRipple?.(bowW.x, bowW.z, 0.26);
      }

      sampan.updateMatrix();
      // Place Keeper's feet base cleanly on stern deck so seated hips rest flush on bench top (y = 0.34)!
      kPos.copy(new THREE.Vector3(benchSeatLocal.x, 0.165, benchSeatLocal.z).applyMatrix4(sampan.matrix));
      kYaw = boat.heading;

      clearTargets(breath);
      // Natural SEATED posture on the wooden bench (hips lowered to bench top, knees bent, feet braced on cleat!)
      tHipsY = 0.28;
      tLegLHipX = -1.28;
      tLegRHipX = -1.28;
      tLegLHipZ = -0.14;
      tLegRHipZ = 0.14;
      tLegLKneeX = 1.22;
      tLegRKneeX = 1.22;
      tLegLAnkleX = 0.08;
      tLegRAnkleX = 0.08;

      const stroke = oarActive ? Math.sin(boat.oarPhase) * boat.oarEffort : 0;
      tTorsoX = 0.08 + stroke * 0.24 + rainHuddle * 0.08; // lean forward on catch, pull back on stroke!
      tTorsoY = -boat.steerBias * 0.1;
      tHeadY = boat.steerBias * 0.22 + Math.sin(time * 0.36) * 0.12;

      keeperGroup.position.copy(kPos);
      keeperGroup.rotation.y = kYaw;
      keeperGroup.updateMatrixWorld(true);
      oarPivotL.updateMatrixWorld(true);
      oarPivotR.updateMatrixWorld(true);
      const invTorso = torso.matrixWorld.clone().invert();

      // Symmetric 2-bone Arm IK: Port oar -> Port hand (+X), Starboard oar -> Starboard hand (-X)!
      const handleWorldL = tmpV1.copy(oarHandleLocalL).applyMatrix4(oarPivotL.matrixWorld);
      const handleInTorsoL = tmpV2.copy(handleWorldL).applyMatrix4(invTorso);
      solveArmIK(shoulderOriginR, handleInTorsoL, rigArmUpper, rigArmLower, 1, tmpEulS, tmpEulE);
      tArmRShX = tmpEulS.x;
      tArmRShY = tmpEulS.y;
      tArmRShZ = tmpEulS.z;
      tArmRElX = tmpEulE.x;

      const handleWorldR = tmpV1.copy(oarHandleLocalR).applyMatrix4(oarPivotR.matrixWorld);
      const handleInTorsoR = tmpV2.copy(handleWorldR).applyMatrix4(invTorso);
      solveArmIK(shoulderOriginL, handleInTorsoR, rigArmUpper, rigArmLower, -1, tmpEulS, tmpEulE);
      tArmLShX = tmpEulS.x;
      tArmLShY = tmpEulS.y;
      tArmLShZ = tmpEulS.z;
      tArmLElX = tmpEulE.x;

      // Context-aware greeting: stays SEATED & boat keeps gliding while waving one hand & smiling!
      if (greeting) {
        const lookYaw = shortestAngleDiff(kYaw, Math.atan2(cameraPos.x - kPos.x, cameraPos.z - kPos.z));
        tHeadY = clamp(lookYaw, -1.1, 1.1);
        tHeadX = -0.05 - skyUp;
        tArmRShX = -2.18;
        tArmRShZ = 0.34 + Math.sin(greetTimer * 7.2) * waveAmp;
        tArmRElX = -0.32;
      }

      applyDampedPose(dt, 13.0);
      shadowDisc.visible = false;
    };

    // Context-aware greeting when ashore & standing/walking (NOT seated in boat or tea table!)
    if (greeting && !isAtBoat && !(state === "perform_chore" && (chore === "tea_break" || chore === "shelter_rain"))) {
      clearTargets(breath);
      const lookYaw = Math.atan2(cameraPos.x - kPos.x, cameraPos.z - kPos.z);
      kYaw = dampAngle(kYaw, lookYaw, 8.5, dt);
      const bow = Math.sin(clamp((2.6 - greetTimer) / 1.1, 0, 1) * Math.PI);
      tTorsoX = bow * 0.22;
      tHeadX = bow * 0.18 - skyUp;
      tHatX = bow * 0.08;
      tArmRShX = -2.28;
      tArmRShZ = 0.34 + Math.sin(greetTimer * 7.2) * waveAmp;
      tArmRElX = -0.32;
      applyDampedPose(dt, 10.5);
      keeperGroup.position.copy(kPos);
      keeperGroup.rotation.y = kYaw;
      shadowDisc.position.set(kPos.x, surfaceHeightAt(kPos.x, kPos.z) + 0.015, kPos.z);
      return;
    }

    if (state === "cast_off") {
      setActiveProp("none");
      updateDockRope(false);
      // Back gracefully straight out away from the pier bollard into open water!
      const { strokePulse } = stepBoatPhysics(dt, DOCK_APPROACH_PT.x, DOCK_APPROACH_PT.z, 0, BOAT_DOCK_HEAD + 0.18, true);
      syncKeeperRowing(false, strokePulse);
      const clearDist = Math.hypot(boat.x - BOAT_DOCK_POS.x, boat.z - BOAT_DOCK_POS.z);
      if (stateT > 3.6 || clearDist > 4.2) {
        boatRoute = pickNextBoatRoute(lantern, rain);
        boatWpIdx = 0;
        state = "cruise_route";
        stateT = 0;
      }
      return;
    }

    if (state === "cruise_route") {
      setActiveProp(lit > 0.3 ? "lantern" : "none");
      updateDockRope(false);
      const wps = BOAT_ROUTES[boatRoute];
      const [tx, tz] = wps[Math.min(boatWpIdx, wps.length - 1)];
      const effort = rain > 0.45 ? 0.95 : 0.85;
      const { dist, strokePulse } = stepBoatPhysics(dt, tx, tz, effort);
      syncKeeperRowing(true, strokePulse);
      if (dist < 2.2) {
        boatWpIdx++;
        if (boatWpIdx >= wps.length) {
          if (boatRoute === "drift_fish" && rain < 0.45) {
            state = "boat_drift_fish";
            stateT = 0;
          } else if (boatVisitToggle++ % 2 === 0 && rain < 0.45) {
            // Alternate cruises dock directly at Island 1's NEW Boat Dock to visit the Monastery!
            state = "i1_boat_approach";
            stateT = 0;
          } else {
            state = "dock_lineup";
            stateT = 0;
          }
        }
      }
      return;
    }

    if (state === "boat_drift_fish") {
      // Rest both oars, drift gently on waves & wind, and FISH SEATED on the rowing bench!
      stepBoatPhysics(dt, boat.x + boat.vx, boat.z + boat.vz, 0);
      sampan.position.set(boat.x, boatBobY, boat.z);
      sampan.rotation.set(boatPitch, boat.heading, boatRoll);
      sampanWakeState.set(boat.x, boat.z, Math.sin(boat.heading), Math.cos(boat.heading));
      restSideOars();

      sampan.updateMatrix();
      kPos.copy(new THREE.Vector3(benchSeatLocal.x, 0.165, benchSeatLocal.z).applyMatrix4(sampan.matrix));
      kYaw = boat.heading + Math.PI;
      setActiveProp("rod");
      clearTargets(breath);
      tHipsY = 0.28;
      tLegLHipX = -1.28;
      tLegRHipX = -1.28;
      tLegLHipZ = -0.14;
      tLegRHipZ = 0.14;
      tLegLKneeX = 1.22;
      tLegRKneeX = 1.22;
      const tug = Math.sin(time * 2.9) > 0.9 ? -0.14 : 0;
      const rodFlex = tug < -0.1 ? -0.15 : 0;
      tTorsoX = 0.08 + rodFlex * 0.6;
      tArmRShX = greeting ? -2.18 : -0.82 + rodFlex;
      tArmRShZ = greeting ? 0.34 + Math.sin(greetTimer * 7.2) * waveAmp : 0.14;
      tArmRElX = greeting ? -0.32 : -0.45;
      tArmLShX = -0.7;
      tArmLShY = 0.25;
      tArmLElX = -0.48;
      if (greeting) {
        tHeadY = clamp(shortestAngleDiff(kYaw, Math.atan2(cameraPos.x - kPos.x, cameraPos.z - kPos.z)), -1.1, 1.1);
        tHeadX = -skyUp;
      }
      const bobW = new THREE.Vector3(0, 0, -4.8).applyMatrix4(sampan.matrix);
      const bite = fishingBiteAt(time, 3.2);
      applyPreyBite(bite, bobW.x, bobW.z, time);
      bobber.position.set(bobW.x, 0.02 + waveHeightAt(bobW.x, bobW.z) * 1.2 + bite.dip, bobW.z);
      bobber.rotation.set(Math.sin(time * 1.9) * 0.08 + bite.tension * 0.32, 0, Math.cos(time * 1.5) * 0.06);
      rodTipPivot.rotation.x = damp(rodTipPivot.rotation.x, 0.06 + bite.rodBend, 10.0, dt);
      if (time > 0.5 && bite.tension > 0.45 && time - lastBobberSplashT > 1.4) {
        lastBobberSplashT = time;
        env.onWaterRipple?.(bobW.x, bobW.z, 0.32);
      }
      updateFishingLine(bobW.x, bobber.position.y, bobW.z, bite.tension, wind, time);

      applyDampedPose(dt, 10.0);
      keeperGroup.position.copy(kPos);
      keeperGroup.rotation.y = kYaw;
      shadowDisc.visible = false;
      if (stateT > 42.0 || rain > 0.45) {
        state = "dock_lineup";
        stateT = 0;
      }
      return;
    }

    if (state === "i1_boat_approach") {
      setActiveProp(lit > 0.3 ? "lantern" : "none");
      updateDockRope(false);
      const { dist, strokePulse } = stepBoatPhysics(dt, I1_BOAT_APPROACH.x, I1_BOAT_APPROACH.z, 0.82);
      syncKeeperRowing(true, strokePulse);
      if (dist < 2.2) {
        state = "i1_boat_glide";
        stateT = 0;
      }
      return;
    }

    if (state === "i1_boat_glide") {
      setActiveProp("none");
      updateDockRope(false);
      const d = Math.hypot(I1_BOAT_BERTH.x - boat.x, I1_BOAT_BERTH.z - boat.z);
      // Row toward the berth while far away; within ~2.6 m (or if a slow
      // approach stalls) a critically-damped spring eases the hull the last
      // metres onto the mark — no teleport snap, no 14 s timeout jump.
      const settle = d < 2.6 || stateT > 8.0;
      let effort = 0;
      let strokePulse = 0;
      if (!settle) {
        effort = d > 3.0 ? 0.58 : 0.34;
        const desiredH = Math.atan2(I1_BOAT_BERTH.x - boat.x, I1_BOAT_BERTH.z - boat.z);
        strokePulse = stepBoatPhysics(dt, I1_BOAT_BERTH.x, I1_BOAT_BERTH.z, effort, desiredH).strokePulse;
      } else {
        boat.oarEffort = damp(boat.oarEffort, 0, 4.0, Math.max(0.008, dt));
        springDockTo(I1_BOAT_BERTH.x, I1_BOAT_BERTH.z, I1_BOAT_HEAD, dt);
      }
      syncKeeperRowing(effort > 0.1, strokePulse);
      const spd = Math.hypot(boat.vx, boat.vz);
      const herr = Math.abs(shortestAngleDiff(boat.heading, I1_BOAT_HEAD));
      if (settle && d < 0.14 && spd < 0.08 && herr < 0.08) {
        boat.x = I1_BOAT_BERTH.x;
        boat.z = I1_BOAT_BERTH.z;
        boat.vx = 0;
        boat.vz = 0;
        boat.angVel = 0;
        boat.heading = I1_BOAT_HEAD;
        boat.oarEffort = 0;
        sampanSpeed = 0;
        state = "i1_disembark";
        stateT = 0;
      }
      return;
    }

    if (state === "i1_disembark") {
      shadowDisc.visible = true;
      sampanSpeed = damp(sampanSpeed, 0, 5.0, dt);
      restSideOars();
      sampan.position.set(I1_BOAT_BERTH.x, boatBobY, I1_BOAT_BERTH.z);
      sampan.rotation.set(boatPitch * 0.6, I1_BOAT_HEAD, boatRoll * 0.6);
      sampanWakeState.set(I1_BOAT_BERTH.x, I1_BOAT_BERTH.z, Math.sin(I1_BOAT_HEAD), Math.cos(I1_BOAT_HEAD));
      sampan.updateMatrix();
      const benchW = new THREE.Vector3(benchSeatLocal.x, 0.165, benchSeatLocal.z).applyMatrix4(sampan.matrix);
      const t = clamp(stateT / 3.0, 0, 1);
      clearTargets(breath);
      if (t < 0.38) {
        const s = smoothstep(0, 0.38, t);
        kPos.copy(benchW);
        kYaw = dampAngle(kYaw, I1_DOCK_ROT + Math.PI * 0.5, 6.0, dt);
        tHipsY = lerp(0.28, HIP_REST_Y, s);
        tLegLHipX = lerp(-1.28, 0, s);
        tLegRHipX = lerp(-1.28, 0, s);
        tLegLKneeX = lerp(1.22, 0.04, s);
        tLegRKneeX = lerp(1.22, 0.04, s);
        shadowDisc.visible = false;
      } else {
        const s = smoothstep(0.38, 1.0, t);
        kPos.set(
          lerp(benchW.x, I1_PIER_END.x, s),
          lerp(benchW.y, surfaceHeightAt(I1_PIER_END.x, I1_PIER_END.z), s) + Math.sin(s * Math.PI) * 0.16,
          lerp(benchW.z, I1_PIER_END.z, s)
        );
        kYaw = dampAngle(kYaw, Math.atan2(I1_PIER_END.x - benchW.x, I1_PIER_END.z - benchW.z), 8.0, dt);
        tLegLHipX = -Math.sin(s * Math.PI) * 0.55;
        tLegLKneeX = Math.sin(s * Math.PI) * 0.75;
      }
      applyDampedPose(dt);
      keeperGroup.position.copy(kPos);
      keeperGroup.rotation.y = kYaw;
      shadowDisc.position.set(kPos.x, surfaceHeightAt(kPos.x, kPos.z) + 0.015, kPos.z);
      if (t >= 1) {
        path = [
          { x: I1_PIER_BASE.x, z: I1_PIER_BASE.z, speed: 1.28 },
          { x: 2.1, z: 0.82, speed: 1.15 },
          { x: PAVILION.x + 0.05, z: PAVILION.z + 0.75, speed: 1.15, face: 0.0 },
        ];
        pathIdx = 0;
        pauseLeft = 0;
        state = "i1_walk_up";
        stateT = 0;
      }
      return;
    }

    if (state === "i1_walk_up" || state === "i1_monastery_visit" || state === "i1_walk_down") {
      shadowDisc.visible = true;
      sampan.position.set(I1_BOAT_BERTH.x, boatBobY, I1_BOAT_BERTH.z);
      sampan.rotation.set(boatPitch * 0.6, I1_BOAT_HEAD, boatRoll * 0.6);
      sampanWakeState.set(I1_BOAT_BERTH.x, I1_BOAT_BERTH.z, Math.sin(I1_BOAT_HEAD), Math.cos(I1_BOAT_HEAD));
      restSideOars();
      if (state === "i1_walk_up") {
        setActiveProp(lit > 0.35 ? "lantern" : "none");
        if (advanceAlongPath(dt, lit > 0.35, false, rainHuddle, time)) {
          state = "i1_monastery_visit";
          stateT = 0;
        }
      } else if (state === "i1_monastery_visit") {
        setActiveProp(lit > 0.35 ? "lantern" : "broom");
        clearTargets(breath);
        if (stateT < 3.0) {
          // Respectful bow upon arriving at the Monastery from the boat dock!
          const bow = Math.sin((stateT / 3.0) * Math.PI);
          kYaw = dampAngle(kYaw, Math.PI, 5.5, dt);
          tTorsoX = bow * 0.38;
          tHeadX = bow * 0.22;
        } else {
          const sw = Math.sin(time * 2.2);
          tTorsoX = 0.16;
          tTorsoY = sw * 0.14;
          tArmRShX = -0.72;
          tArmRShY = sw * 0.28;
          tArmRElX = -0.48;
          tArmLShX = -0.62;
          tArmLElX = -0.5;
        }
        if (stateT > 32.0) {
          path = [
            { x: 2.1, z: 0.82, speed: 1.15 },
            { x: I1_PIER_BASE.x, z: I1_PIER_BASE.z, speed: 1.15 },
            { x: I1_PIER_END.x, z: I1_PIER_END.z, speed: 1.28 },
          ];
          pathIdx = 0;
          pauseLeft = 0;
          state = "i1_walk_down";
          stateT = 0;
        }
      } else {
        setActiveProp(lit > 0.35 ? "lantern" : "none");
        if (advanceAlongPath(dt, lit > 0.35, false, rainHuddle, time)) {
          state = "i1_board_back";
          stateT = 0;
        }
      }
      applyDampedPose(dt);
      keeperGroup.position.copy(kPos);
      keeperGroup.rotation.y = kYaw;
      shadowDisc.position.set(kPos.x, surfaceHeightAt(kPos.x, kPos.z) + 0.015, kPos.z);
      return;
    }

    if (state === "i1_board_back") {
      setActiveProp("none");
      restSideOars();
      sampan.position.set(I1_BOAT_BERTH.x, boatBobY, I1_BOAT_BERTH.z);
      sampan.rotation.set(boatPitch * 0.6, I1_BOAT_HEAD, boatRoll * 0.6);
      sampanWakeState.set(I1_BOAT_BERTH.x, I1_BOAT_BERTH.z, Math.sin(I1_BOAT_HEAD), Math.cos(I1_BOAT_HEAD));
      sampan.updateMatrix();
      const benchW = new THREE.Vector3(benchSeatLocal.x, 0.165, benchSeatLocal.z).applyMatrix4(sampan.matrix);
      const t = clamp(stateT / 3.0, 0, 1);
      clearTargets(breath);
      if (t < 0.62) {
        const s = smoothstep(0, 0.62, t);
        kPos.set(
          lerp(I1_PIER_END.x, benchW.x, s),
          lerp(surfaceHeightAt(I1_PIER_END.x, I1_PIER_END.z), benchW.y, s) + Math.sin(s * Math.PI) * 0.16,
          lerp(I1_PIER_END.z, benchW.z, s)
        );
        kYaw = dampAngle(kYaw, Math.atan2(benchW.x - I1_PIER_END.x, benchW.z - I1_PIER_END.z), 8.0, dt);
        tLegLHipX = -Math.sin(s * Math.PI) * 0.55;
        tLegLKneeX = Math.sin(s * Math.PI) * 0.75;
      } else {
        const s = smoothstep(0.62, 1.0, t);
        kPos.copy(benchW);
        kYaw = dampAngle(kYaw, I1_BOAT_HEAD, 6.0, dt);
        tHipsY = lerp(HIP_REST_Y, 0.28, s);
        tLegLHipX = lerp(0, -1.28, s);
        tLegRHipX = lerp(0, -1.28, s);
        tLegLKneeX = lerp(0.04, 1.22, s);
        tLegRKneeX = lerp(0.04, 1.22, s);
        shadowDisc.visible = false;
      }
      applyDampedPose(dt);
      keeperGroup.position.copy(kPos);
      keeperGroup.rotation.y = kYaw;
      if (t >= 1) {
        boat.x = I1_BOAT_BERTH.x;
        boat.z = I1_BOAT_BERTH.z;
        boat.vx = 0;
        boat.vz = 0;
        boat.angVel = 0;
        boat.heading = I1_BOAT_HEAD;
        state = "dock_lineup";
        stateT = 0;
      }
      return;
    }

    if (state === "dock_lineup") {
      setActiveProp(lit > 0.3 ? "lantern" : "none");
      updateDockRope(false);
      // Real steering & sculling out to the wide-open straight harbor lane!
      const { dist, strokePulse } = stepBoatPhysics(dt, DOCK_APPROACH_PT.x, DOCK_APPROACH_PT.z, 0.78);
      syncKeeperRowing(true, strokePulse);
      if (dist < 1.8) {
        state = "dock_glide";
        stateT = 0;
      }
      return;
    }

    if (state === "dock_glide") {
      setActiveProp("none");
      updateDockRope(false);
      const d = Math.hypot(BOAT_DOCK_POS.x - boat.x, BOAT_DOCK_POS.z - boat.z);
      // Row toward the berth while far away; within ~2.6 m (or if a slow
      // approach stalls) a critically-damped spring eases the hull the last
      // metres onto the mark — no teleport snap, no 14 s timeout jump.
      const settle = d < 2.6 || stateT > 8.0;
      let effort = 0;
      let strokePulse = 0;
      if (!settle) {
        effort = d > 3.2 ? 0.62 : 0.36;
        const desiredH = Math.atan2(BOAT_DOCK_POS.x - boat.x, BOAT_DOCK_POS.z - boat.z);
        strokePulse = stepBoatPhysics(dt, BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, effort, desiredH).strokePulse;
      } else {
        boat.oarEffort = damp(boat.oarEffort, 0, 4.0, Math.max(0.008, dt));
        springDockTo(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, BOAT_DOCK_HEAD, dt);
      }
      syncKeeperRowing(effort > 0.1, strokePulse);
      const spd = Math.hypot(boat.vx, boat.vz);
      const herr = Math.abs(shortestAngleDiff(boat.heading, BOAT_DOCK_HEAD));
      if (settle && d < 0.14 && spd < 0.08 && herr < 0.08) {
        boat.x = BOAT_DOCK_POS.x;
        boat.z = BOAT_DOCK_POS.z;
        boat.vx = 0;
        boat.vz = 0;
        boat.angVel = 0;
        boat.heading = BOAT_DOCK_HEAD;
        boat.oarEffort = 0;
        sampanSpeed = 0;
        state = "tie_up";
        stateT = 0;
        updateDockRope(true);
      }
      return;
    }

    shadowDisc.visible = true;
    sampanSpeed = damp(sampanSpeed, 0, 5.0, dt);
    restSideOars();
    if (state === "tie_up") {
      sampan.position.set(BOAT_DOCK_POS.x, boatBobY, BOAT_DOCK_POS.z);
      sampan.rotation.set(boatPitch * 0.6, BOAT_DOCK_HEAD, boatRoll * 0.6);
      sampanWakeState.set(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, Math.sin(BOAT_DOCK_HEAD), Math.cos(BOAT_DOCK_HEAD));
      sampan.updateMatrix();
      const benchW = new THREE.Vector3(benchSeatLocal.x, 0.165, benchSeatLocal.z).applyMatrix4(sampan.matrix);
      const t = clamp(stateT / 3.4, 0, 1);
      // Realistic 3-beat disembark: stand up from bench (0..0.32) -> step across onto pier (0.32..0.72) -> tie rope (0.72..1.0)!
      updateDockRope(t > 0.78);
      clearTargets(breath);
      if (t < 0.32) {
        const s = smoothstep(0, 0.32, t);
        kPos.copy(benchW);
        kYaw = dampAngle(kYaw, DOCK_ROT + Math.PI * 0.5, 6.0, dt);
        tHipsY = lerp(0.28, HIP_REST_Y, s);
        tLegLHipX = lerp(-1.28, 0, s);
        tLegRHipX = lerp(-1.28, 0, s);
        tLegLKneeX = lerp(1.22, 0.04, s);
        tLegRKneeX = lerp(1.22, 0.04, s);
        tTorsoX = 0.25 * Math.sin(s * Math.PI);
        shadowDisc.visible = false;
      } else if (t < 0.72) {
        const s = smoothstep(0.32, 0.72, t);
        const hop = Math.sin(s * Math.PI) * 0.16;
        kPos.set(
          lerp(benchW.x, PIER_END.x, s),
          lerp(benchW.y, surfaceHeightAt(PIER_END.x, PIER_END.z), s) + hop,
          lerp(benchW.z, PIER_END.z, s)
        );
        kYaw = dampAngle(kYaw, Math.atan2(PIER_END.x - benchW.x, PIER_END.z - benchW.z), 8.0, dt);
        tLegLHipX = -Math.sin(s * Math.PI) * 0.55;
        tLegLKneeX = Math.sin(s * Math.PI) * 0.75;
        tArmRShX = -0.5;
        shadowDisc.visible = s > 0.55;
      } else {
        const s = smoothstep(0.72, 1.0, t);
        kPos.set(PIER_END.x, surfaceHeightAt(PIER_END.x, PIER_END.z), PIER_END.z);
        kYaw = dampAngle(kYaw, Math.atan2(PIER_CLEAT_L.x - kPos.x, PIER_CLEAT_L.z - kPos.z), 7.0, dt);
        tTorsoX = 0.44 * Math.sin(s * Math.PI);
        tArmLShX = -1.05;
        tArmRShX = -1.1;
      }
      if (t >= 1) {
        chore = pickNextChore(lantern, rain, env.seasonW[3], env.daylight);
        path = buildChoreRoute(chore);
        pathIdx = 0;
        pauseLeft = 0;
        state = "walk_to_chore";
        stateT = 0;
      }
    } else if (state === "walk_to_chore") {
      sampan.position.set(BOAT_DOCK_POS.x, boatBobY, BOAT_DOCK_POS.z);
      sampan.rotation.set(boatPitch * 0.6, BOAT_DOCK_HEAD, boatRoll * 0.6);
      sampanWakeState.set(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, Math.sin(BOAT_DOCK_HEAD), Math.cos(BOAT_DOCK_HEAD));
      updateDockRope(true);
      const carryLantern = chore === "light_lanterns" || (lit > 0.35 && chore !== "tea_break");
      setActiveProp(
        carryLantern
          ? "lantern"
          : chore === "tend_herbs"
            ? "ladle"
            : chore === "sweep_pavilion"
              ? "broom"
              : chore === "fish_pier"
                ? "rod"
                : "none"
      );
      if (advanceAlongPath(dt, carryLantern, false, rainHuddle, time)) {
        state = "perform_chore";
        stateT = 0;
      }
    } else if (state === "perform_chore") {
      sampan.position.set(BOAT_DOCK_POS.x, boatBobY, BOAT_DOCK_POS.z);
      sampan.rotation.set(boatPitch * 0.6, BOAT_DOCK_HEAD, boatRoll * 0.6);
      sampanWakeState.set(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, Math.sin(BOAT_DOCK_HEAD), Math.cos(BOAT_DOCK_HEAD));
      updateDockRope(true);
      kPos.y = damp(kPos.y, surfaceHeightAt(kPos.x, kPos.z), 12.0, dt);
      clearTargets(breath);

      if (chore === "fish_pier") {
        setActiveProp("rod");
        const bobPt = dockToWorld(-1.9, 0, 8.2);
        kYaw = dampAngle(kYaw, Math.atan2(bobPt.x - kPos.x, bobPt.z - kPos.z), 6.0, dt);
        const bite = fishingBiteAt(time, 0.0);
        applyPreyBite(bite, bobPt.x, bobPt.z, time);
        const rodPull = bite.rodBend * 0.65;
        tTorsoX = 0.05 + rodPull * 0.45;
        tArmRShX = -0.82 - rodPull * 0.55;
        tArmRElX = -0.46;
        tArmLShX = -0.7 - rodPull * 0.4;
        tArmLShY = 0.28;
        tArmLElX = -0.5;
        tHeadX = 0.1;
        bobber.position.set(bobPt.x, 0.02 + waveHeightAt(bobPt.x, bobPt.z) * 1.2 + bite.dip, bobPt.z);
        bobber.rotation.set(Math.sin(time * 1.8) * 0.08 + bite.tension * 0.35, 0, Math.cos(time * 1.4) * 0.06);
        rodTipPivot.rotation.x = damp(rodTipPivot.rotation.x, 0.06 + bite.rodBend, 10.0, dt);
        if (time > 0.5 && bite.tension > 0.45 && time - lastBobberSplashT > 1.4) {
          lastBobberSplashT = time;
          env.onWaterRipple?.(bobPt.x, bobPt.z, 0.32);
        }
        updateFishingLine(bobPt.x, bobber.position.y, bobPt.z, bite.tension, wind, time);
      } else if (chore === "tend_herbs") {
        setActiveProp("ladle");
        kYaw = dampAngle(kYaw, -Math.PI / 2, 6.0, dt);
        tTorsoX = 0.38 + Math.sin(time * 1.5) * 0.08;
        tHeadX = 0.2;
        tArmRShX = -0.92;
        tArmRElX = -0.28 + Math.sin(time * 2.2) * 0.2;
        // Animate gentle falling water droplets onto the herb bed!
        heldLadle.updateWorldMatrix(true, false);
        const cupW = tmpV1.set(0, 0.02, 0.54).applyMatrix4(heldLadle.matrixWorld);
        for (let i = 0; i < waterDrops.length; i++) {
          const p = (time * 1.8 + i / waterDrops.length) % 1;
          waterDrops[i].visible = true;
          waterDrops[i].position.set(
            cupW.x - p * 0.14 + Math.sin(i * 3.1) * 0.03,
            cupW.y - p * p * 0.85,
            cupW.z + Math.cos(i * 2.7) * 0.03
          );
        }
      } else if (chore === "firewood") {
        setActiveProp("wood");
        kYaw = dampAngle(kYaw, -0.9, 6.0, dt);
        tHipsY = 0.68 + Math.sin(stateT * 1.2) * 0.04;
        tLegLHipX = -0.4;
        tLegRHipX = -0.4;
        tLegLKneeX = 0.72;
        tLegRKneeX = 0.72;
        tTorsoX = 0.34;
        tArmLShX = -0.82;
        tArmLShY = 0.24;
        tArmLElX = -1.08;
        tArmRShX = -0.82;
        tArmRShY = -0.24;
        tArmRElX = -1.08;
      } else if (chore === "sweep_pavilion") {
        setActiveProp("broom");
        kYaw = dampAngle(kYaw, 0.6 + Math.sin(time * 1.4) * 0.26, 6.0, dt);
        const sw = Math.sin(time * 2.4);
        tTorsoX = 0.2;
        tTorsoY = sw * 0.16;
        tArmRShX = -0.74;
        tArmRShY = sw * 0.3;
        tArmRElX = -0.5;
        tArmLShX = -0.66;
        tArmLShY = sw * 0.22;
        tArmLElX = -0.52;
      } else if (chore === "light_lanterns") {
        setActiveProp("lantern");
        pavLanternBoost = 1.0;
        kYaw = dampAngle(kYaw, 0.8 + Math.sin(time * 0.38) * 0.3, 5.0, dt);
        tArmRShX = -0.84;
        tArmRElX = -0.6;
        tHeadY = Math.sin(time * 0.45) * 0.3;
      } else if (chore === "tend_shrine_i1") {
        // Respectful bow & gentle incense placement at Island 1's mossy way-shrine!
        setActiveProp("none");
        kYaw = dampAngle(kYaw, 0.05, 6.0, dt);
        const bow = Math.sin(clamp((stateT - 1.5) / 3.0, 0, 1) * Math.PI);
        tTorsoX = bow * 0.42;
        tHeadX = bow * 0.25;
        tArmLShX = -0.52 - bow * 0.4;
        tArmLShY = 0.32;
        tArmLElX = -0.95;
        tArmRShX = -0.52 - bow * 0.4;
        tArmRShY = -0.32;
        tArmRElX = -0.95;
      } else if (chore === "fish_dock2") {
        // Fishing SEATED on the wooden stool at Island 2's NEW 2nd Fishing Dock!
        setActiveProp("rod");
        const bobPt = dock2ToWorld(0.45, 0, DOCK2_LEN + 2.8);
        kYaw = dampAngle(kYaw, Math.atan2(bobPt.x - kPos.x, bobPt.z - kPos.z), 6.0, dt);
        tHipsY = 0.38;
        tLegLHipX = -1.25;
        tLegRHipX = -1.25;
        tLegLKneeX = 1.28;
        tLegRKneeX = 1.28;
        const bite = fishingBiteAt(time, 5.7);
        applyPreyBite(bite, bobPt.x, bobPt.z, time);
        const rodPull = bite.rodBend * 0.65;
        tTorsoX = 0.06 + rodPull * 0.45;
        tArmRShX = -0.82 - rodPull * 0.55;
        tArmRElX = -0.46;
        tArmLShX = -0.7 - rodPull * 0.4;
        tArmLShY = 0.28;
        tArmLElX = -0.5;
        tHeadX = 0.1;
        bobber.position.set(bobPt.x, 0.02 + waveHeightAt(bobPt.x, bobPt.z) * 1.2 + bite.dip, bobPt.z);
        bobber.rotation.set(Math.sin(time * 1.8) * 0.08 + bite.tension * 0.35, 0, Math.cos(time * 1.4) * 0.06);
        rodTipPivot.rotation.x = damp(rodTipPivot.rotation.x, 0.06 + bite.rodBend, 10.0, dt);
        if (time > 0.5 && bite.tension > 0.45 && time - lastBobberSplashT > 1.4) {
          lastBobberSplashT = time;
          env.onWaterRipple?.(bobPt.x, bobPt.z, 0.32);
        }
        updateFishingLine(bobPt.x, bobber.position.y, bobPt.z, bite.tension, wind, time);
      } else if (chore === "enter_house") {
        // Real sequence: open hinged front door (0..2.4s) -> step inside & close door (2.4..5.0s) -> rest inside (5.0..18.5s) -> open door (18.5..20.6s) -> step out & close (20.6..24.0s)!
        setActiveProp("none");
        const doorSpot = DOOR_PORCH_WORLD;
        const insideSpot = houseToWorld(0, 0.36, 1.35);
        if (stateT < 2.4) {
          doorOpen = smoothstep(0.6, 2.2, stateT);
          kPos.set(doorSpot.x, surfaceHeightAt(doorSpot.x, doorSpot.z), doorSpot.z + 0.12);
          kYaw = dampAngle(kYaw, Math.PI + HOUSE_YAW, 6.0, dt);
          tArmRShX = -0.95 * smoothstep(0.0, 0.7, stateT);
          tArmRElX = -0.35;
          keeperGroup.visible = true;
        } else if (stateT < 5.0) {
          const s = smoothstep(2.4, 4.1, stateT);
          kPos.set(lerp(doorSpot.x, insideSpot.x, s), surfaceHeightAt(doorSpot.x, doorSpot.z), lerp(doorSpot.z + 0.12, insideSpot.z, s));
          doorOpen = 1 - smoothstep(3.8, 5.0, stateT);
          keeperGroup.visible = s < 0.78;
          shadowDisc.visible = s < 0.6;
        } else if (stateT < 18.5) {
          doorOpen = 0;
          keeperGroup.visible = false;
          shadowDisc.visible = false;
        } else if (stateT < 20.6) {
          doorOpen = smoothstep(18.5, 20.2, stateT);
          keeperGroup.visible = false;
          shadowDisc.visible = false;
        } else {
          const s = smoothstep(20.6, 22.3, stateT);
          kPos.set(lerp(insideSpot.x, doorSpot.x, s), surfaceHeightAt(doorSpot.x, doorSpot.z), lerp(insideSpot.z, doorSpot.z + 0.12, s));
          kYaw = dampAngle(kYaw, HOUSE_YAW, 7.0, dt);
          doorOpen = 1 - smoothstep(22.1, 24.0, stateT);
          keeperGroup.visible = s > 0.2;
          shadowDisc.visible = s > 0.45;
        }
      } else if (chore === "stroll_island1_stair") {
        // Admiring the cove from the rustic Island 1 stair landing!
        setActiveProp("none");
        kYaw = dampAngle(kYaw, 0.65 + Math.sin(time * 0.35) * 0.42, 5.0, dt);
        tHeadY = Math.sin(time * 0.5) * 0.34;
        tArmLShX = -0.1;
        tArmRShX = -0.1;
      } else if (chore === "waterfall_overlook") {
        // Watching the cascading waterfall along the back-island village trail!
        setActiveProp("none");
        kYaw = dampAngle(kYaw, 1.1 + Math.sin(time * 0.3) * 0.25, 5.0, dt);
        tHeadX = -0.16;
        tHeadY = Math.sin(time * 0.42) * 0.28;
        tArmLShX = -0.25;
        tArmLElX = -0.5;
        tArmRShX = -0.25;
        tArmRElX = -0.5;
      } else {
        // Low-cushion veranda tea sitting (agura/relaxed fold) + smooth context-aware greeting!
        setActiveProp("cup");
        kYaw = dampAngle(kYaw, -1.65, 5.5, dt);
        tHipsY = 0.24;
        tLegLHipX = -1.35;
        tLegRHipX = -1.35;
        tLegLHipZ = -0.32;
        tLegRHipZ = 0.32;
        tLegLKneeX = 1.9;
        tLegRKneeX = 1.9;
        if (greeting) {
          tHeadY = clamp(shortestAngleDiff(kYaw, Math.atan2(cameraPos.x - kPos.x, cameraPos.z - kPos.z)), -1.1, 1.1);
          tHeadX = -skyUp;
          tArmRShX = -2.05;
          tArmRShZ = 0.34 + Math.sin(greetTimer * 7.2) * waveAmp;
          tArmRElX = -0.35;
        } else {
          const sip = Math.max(0, Math.sin(time * 0.55));
          tArmRShX = -0.56 - sip * 0.72;
          tArmRElX = -0.5 - sip * 0.54;
          tHeadY = Math.sin(time * 0.32) * 0.24;
        }
      }

      // Deep night: stay inside the house (asleep) until daylight returns,
      // then play the normal door-open and exit sequence.
      const sleeping =
        chore === "enter_house" && stateT >= 18.5 && stateT < 20.6 && env.daylight < 0.22;
      if (sleeping) {
        doorOpen = 0;
        keeperGroup.visible = false;
        shadowDisc.visible = false;
        stateT = 18.5;
      }
      const holdDur =
        chore === "shelter_rain" && rain > 0.4 ? 999 : sleeping ? 999 : getChoreDuration(chore);
      if (stateT > holdDur) {
        if (landChoresLeft > 0 && rain < 0.45 && chore !== "fish_pier") {
          landChoresLeft--;
          chore = pickNextChore(lantern, rain, env.seasonW[3], env.daylight);
          const fullRoute = buildChoreRoute(chore);
          path = chore === "fish_pier" ? fullRoute : fullRoute.slice(Math.min(5, fullRoute.length - 1));
          pathIdx = 0;
          pauseLeft = 0;
          state = "walk_to_chore";
          stateT = 0;
        } else {
          path = buildReturnRoute(chore);
          pathIdx = 0;
          pauseLeft = 0;
          state = "return_to_pier";
          stateT = 0;
        }
      }
    } else if (state === "return_to_pier") {
      sampan.position.set(BOAT_DOCK_POS.x, boatBobY, BOAT_DOCK_POS.z);
      sampan.rotation.set(boatPitch * 0.6, BOAT_DOCK_HEAD, boatRoll * 0.6);
      sampanWakeState.set(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, Math.sin(BOAT_DOCK_HEAD), Math.cos(BOAT_DOCK_HEAD));
      updateDockRope(true);
      const carryWood = chore === "firewood" && pathIdx < 2;
      const carryLantern = lit > 0.35 && !carryWood;
      setActiveProp(carryWood ? "wood" : carryLantern ? "lantern" : "none");
      if (advanceAlongPath(dt, carryLantern, carryWood, rainHuddle, time)) {
        state = "untie_and_board";
        stateT = 0;
      }
    } else if (state === "untie_and_board") {
      setActiveProp("none");
      sampan.position.set(BOAT_DOCK_POS.x, boatBobY, BOAT_DOCK_POS.z);
      sampan.rotation.set(boatPitch * 0.6, BOAT_DOCK_HEAD, boatRoll * 0.6);
      sampanWakeState.set(BOAT_DOCK_POS.x, BOAT_DOCK_POS.z, Math.sin(BOAT_DOCK_HEAD), Math.cos(BOAT_DOCK_HEAD));
      sampan.updateMatrix();
      const benchW = new THREE.Vector3(benchSeatLocal.x, 0.165, benchSeatLocal.z).applyMatrix4(sampan.matrix);
      const t = clamp(stateT / 3.4, 0, 1);
      // Realistic 3-beat board: untie rope (0..0.28) -> step across gunwale (0.28..0.68) -> sit down on bench (0.68..1.0)!
      updateDockRope(t < 0.24);
      clearTargets(breath);
      if (t < 0.28) {
        const s = smoothstep(0, 0.28, t);
        kPos.set(PIER_END.x, surfaceHeightAt(PIER_END.x, PIER_END.z), PIER_END.z);
        kYaw = dampAngle(kYaw, Math.atan2(PIER_CLEAT_L.x - kPos.x, PIER_CLEAT_L.z - kPos.z), 7.0, dt);
        tTorsoX = 0.42 * Math.sin(s * Math.PI);
        tArmLShX = -1.0;
        tArmRShX = -1.05;
      } else if (t < 0.68) {
        const s = smoothstep(0.28, 0.68, t);
        const hop = Math.sin(s * Math.PI) * 0.16;
        kPos.set(
          lerp(PIER_END.x, benchW.x, s),
          lerp(surfaceHeightAt(PIER_END.x, PIER_END.z), benchW.y, s) + hop,
          lerp(PIER_END.z, benchW.z, s)
        );
        kYaw = dampAngle(kYaw, Math.atan2(benchW.x - PIER_END.x, benchW.z - PIER_END.z), 8.0, dt);
        tLegLHipX = -Math.sin(s * Math.PI) * 0.55;
        tLegLKneeX = Math.sin(s * Math.PI) * 0.75;
        shadowDisc.visible = s < 0.45;
      } else {
        const s = smoothstep(0.68, 1.0, t);
        kPos.copy(benchW);
        kYaw = dampAngle(kYaw, BOAT_DOCK_HEAD, 6.0, dt);
        tHipsY = lerp(HIP_REST_Y, 0.28, s);
        tLegLHipX = lerp(0, -1.28, s);
        tLegRHipX = lerp(0, -1.28, s);
        tLegLKneeX = lerp(0.04, 1.22, s);
        tLegRKneeX = lerp(0.04, 1.22, s);
        tTorsoX = 0.22 * Math.sin(s * Math.PI);
        shadowDisc.visible = false;
      }
      if (t >= 1) {
        if (landChoresLeft > 0 && rain < 0.45) {
          // Stay on land for multiple rich chores (house, back fishing dock, herbs, bridge, monastery!) before rowing again!
          landChoresLeft--;
          chore = pickNextChore(lantern, rain, env.seasonW[3], env.daylight);
          path = buildChoreRoute(chore);
          pathIdx = 0;
          pauseLeft = 0;
          state = "walk_to_chore";
          stateT = 0;
        } else {
          landChoresLeft = 3;
          boat.x = BOAT_DOCK_POS.x;
          boat.z = BOAT_DOCK_POS.z;
          boat.vx = 0;
          boat.vz = 0;
          boat.angVel = 0;
          boat.heading = BOAT_DOCK_HEAD;
          boat.steerBias = 0;
          boat.oarEffort = 0;
          state = "cast_off";
          stateT = 0;
        }
      }
    }

    applyDampedPose(dt);
    keeperGroup.position.copy(kPos);
    keeperGroup.rotation.y = kYaw;
    shadowDisc.position.set(kPos.x, surfaceHeightAt(kPos.x, kPos.z) + 0.015, kPos.z);
  }

  const isKeeperAtTea = () => state === "perform_chore" && (chore === "tea_break" || chore === "shelter_rain");
  const isKeeperOnIsland1 = () => kPos.x < 12.6 && Math.hypot(kPos.x / 12.6, kPos.z / 8.7) < 1.15;
  const getKeeperPos = () => kPos.clone();
  const getLanternBoost = () => ({ estate: estateLanternBoost, pavilion: pavLanternBoost, bridge: bridgeLanternBoost });
  const getDoorOpen = () => doorOpen;
  return {
    group,
    keeperGroup,
    sampan,
    sampanWakeState,
    getSampanSpeed: () => sampanSpeed,
    isKeeperAtTea,
    isKeeperOnIsland1,
    getKeeperPos,
    getLanternBoost,
    getDoorOpen,
    greet,
    callSky,
    herbWorld,
    waterHerbs,
    update,
  };
}
