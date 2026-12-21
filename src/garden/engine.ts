import * as THREE from "three";
import {
  PAVILION,
  ISLAND,
  ESTATE,
  createAtmo,
  evaluateAtmosphere,
  targetWeather,
  windDirection,
  createSharedUniforms,
  updateSharedUniforms,
  injectSharedUniforms,
  type WeatherName,
  type QualityName,
  type WeatherVec,
  type Atmo,
} from "./config";
import { Rng, clamp, lerp, smoothstep, TAU } from "./utils";
import { createSky } from "./sky";
import { Water, setWaveField } from "./water";
import { createTerrain } from "./terrain";
import { createPavilion } from "./pavilion";
import { createEstate } from "./estate";
import { createFlora } from "./flora";
import { createBlooms } from "./blooms";
import { createFauna } from "./fauna";
import { createBirds } from "./birds";
import { createRain } from "./rain";
import { createLilies } from "./lilies";
import { createWorldLife } from "./worldLife";
import { createDrift } from "./drift";
import { SimEventQueue, type SimCtx, type SimSystem } from "./sim";
import { isSimSnapshot, type SimSnapshot } from "./snapshot";
import { envFields } from "./envFields";
import { createForeground3D } from "./foreground";
import { CompositePass } from "./composite";

export interface AmbienceInfo {
  /** 0 (day) … 1 (deep night), derived from atmo.daylight. */
  night: number;
  /** Normalized wind strength 0..1 (from atmo.wind). */
  wind: number;
  /** Liquid rain amount 0..1 (0 while it is snowing). */
  rain: number;
  /** Snowfall amount 0..1. */
  snow: number;
  /** Warm-season weight 0..1 (1 − winter weight). */
  warm: number;
}

export interface GardenCallbacks {
  onReady?: () => void;
  /** strength, plus the world x/z of the splash (spatial audio). */
  onWater?: (strength: number, x?: number, z?: number) => void;
  /** world x/z of the stone knock. */
  onStone?: (x?: number, z?: number) => void;
  /** world x/y/z of the bell/chime + optional gain scale (wind-blown rings are softer). */
  onHall?: (x?: number, y?: number, z?: number, gainScale?: number) => void;
  onTreeShake?: (x?: number, z?: number) => void;
  onTreeLong?: () => void;
  /** world x/y/z of the calling crane (the flock leader). */
  onCrane?: (x?: number, y?: number, z?: number) => void;
  /** Engine-driven ambience (~3×/s): follows the simulated day/weather/season. */
  onAmbience?: (a: AmbienceInfo) => void;
  /** Camera listener pose for spatial audio (called every frame). */
  onListener?: (px: number, py: number, pz: number, fx: number, fy: number, fz: number) => void;
}

export interface GardenOptions {
  quality: QualityName;
  hour: number;
  weather: WeatherName;
  season: number;
  /** Master seed for runtime RNG streams (rain ripples, fauna spawns). Omit =
   *  legacy fixed seeds (byte-identical behaviour to before). */
  seed?: number;
  initialView?: "garden" | "pavilion" | "house";
  coarse?: boolean;
  reducedMotion?: boolean;
  callbacks?: GardenCallbacks;
}

export interface GardenHandle {
  setAtmosphere: (hour: number, weather: WeatherName, season: number) => void;
  setQuality: (q: QualityName) => void;
  capture: () => string;
  resetView: () => void;
  regrow: () => void;
  /** Trigger the keeper's greeting (same as clicking him or pressing E). */
  greet: () => void;
  /** Capture the full sim state (clock, fields, agents) as serializable JSON-able data. */
  snapshot: () => SimSnapshot;
  /** Restore a captured snapshot. Returns false (no-op) for malformed input. */
  restore: (s: SimSnapshot) => boolean;
  /** Simulation speed multiplier (1 = real time; 0 freezes stepping). */
  setTimeScale: (scale: number) => void;
  setPaused: (paused: boolean) => void;
  stepFrame: () => void;
  getRenderer: () => THREE.WebGLRenderer;
  dispose: () => void;
}

interface CamState {
  yaw: number;
  tilt: number;
  zoom: number;
  focus: number;
  house: number;
}

// Tilt values sit just under half the vertical field of view (15 deg = 0.262 rad),
// so the top of the frame reaches a thin band of sky above the lake horizon.
// T5 hero composition: the opening/reset view frames Island 1 (pavilion +
// hero pine) diagonally at ~60% width with open-water negative space at the
// right/top; the estate island sits at/outside the right edge (orbit or the
// house view reveals it). focus 0.45 (< 0.5) keeps the pavilion-toggle
// semantics and avoids the focus auto-drift; zoom 0.9 stays under clampZoom's
// focus-drop threshold (0.92) — zooming out past it unfolds to the twin view.
const HOME: CamState = { yaw: 0.42, tilt: 0.222, zoom: 0.9, focus: 0.45, house: 0 };
const CLOSE: CamState = { yaw: 0.132, tilt: 0.205, zoom: 0.423, focus: 1, house: 0 };
const HOUSE_VIEW: CamState = { yaw: 0.07, tilt: 0.232, zoom: 0.92, focus: 0, house: 1 };

function localHour() {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

function oneHot(season: number) {
  const a = [0, 0, 0, 0];
  a[clamp(Math.round(season), 0, 3)] = 1;
  return a;
}

const _rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export function createGarden(canvas: HTMLCanvasElement, opts: GardenOptions): GardenHandle {
  const coarse = !!opts.coarse;
  const reducedMotion = !!opts.reducedMotion;
  const cbs = opts.callbacks ?? {};

  // Capture the browser's own failure reason (fired synchronously by getContext),
  // e.g. "CONTEXT_LOST_WEBGL" or a GPU-driver warning, and fold it into the error.
  let creationStatus = "";
  const onCreationError = (event: Event) => {
    creationStatus = (event as Event & { statusMessage?: string }).statusMessage ?? "";
  };
  canvas.addEventListener("webglcontextcreationerror", onCreationError);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !coarse,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
    });
  } catch (err) {
    const base = err instanceof Error ? err.message : String(err);
    throw new Error(creationStatus ? `${base} — browser: ${creationStatus}` : base);
  } finally {
    canvas.removeEventListener("webglcontextcreationerror", onCreationError);
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor("#c7dcec", 1);

  const scene = new THREE.Scene();
  const fog = new THREE.FogExp2("#c7dcec", 0.001);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.35, 3600);

  /* ------------------------------ lights ------------------------------ */
  const hemi = new THREE.HemisphereLight("#bcd8f4", "#56654b", 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#ffffff", 2.0);
  sun.castShadow = true;
  sun.shadow.camera.left = -36;
  sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 18;
  sun.shadow.camera.far = 220;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.035;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  scene.add(sun.target);

  /* ------------------------------ world ------------------------------- */
  // Simulation event queue: systems and input handlers push events (ripples,
  // koi splashes, scares, bait drops, boat pokes, greetings); the engine
  // drains them once at the end of each sim step (see sim.ts).
  const simEvents = new SimEventQueue();
  const detail = coarse ? 0.72 : 1;
  const terrain = createTerrain();
  scene.add(terrain.group);
  const pavilion = createPavilion();
  scene.add(pavilion.group);
  pavilion.group.traverse((o: any) => {
    if (o.isMesh) o.userData.pick = "hall";
  });
  const estate = createEstate(detail, {
    onRipple: (x, z, s) => simEvents.push({ kind: "ripple", x, z, strength: s }),
    onKoiScare: (x, z, s) => simEvents.push({ kind: "scare", x, z, strength: s }),
  });
  scene.add(estate.group);
  estate.house.traverse((o: any) => {
    if (o.isMesh) o.userData.pick = "house";
  });
  estate.boat.traverse((o: any) => {
    if (o.isMesh) o.userData.pick = "boat";
  });
  estate.dock.traverse((o: any) => {
    if (o.isMesh) o.userData.pick = "boat";
  });

  const flora = createFlora(detail);
  scene.add(flora.group);
  const blooms = createBlooms(detail);
  scene.add(blooms.group);
  // Master seed for runtime RNG streams. Without opts.seed every stream keeps
  // its legacy fixed seed (byte-identical behaviour); with one, each system
  // forks an independent deterministic stream from the master.
  const masterRng = new Rng(opts.seed ?? 20260318);
  const fauna = createFauna({
    sources: [...flora.sources, ...estate.sources],
    seed: opts.seed !== undefined ? masterRng.fork("fauna").getState() : undefined,
    onKoiSplash: (x, z) => simEvents.push({ kind: "koiSplash", x, z }),
  });
  scene.add(fauna.group);
  const birds = createBirds();
  scene.add(birds.group);
  const rain = createRain(opts.quality === "ultra" ? 1.4 : opts.quality === "standard" ? 0.78 : 1.05, {
    onRipple: (x, z, s) => spawnRipple(x, z, s),
  });
  scene.add(rain.group);
  const lilies = createLilies(detail);
  scene.add(lilies.group);
  const worldLife = createWorldLife(detail, {
    onWaterRipple: (x, z, s) => simEvents.push({ kind: "ripple", x, z, strength: s }),
    attractFish: (x, z) => simEvents.push({ kind: "attract", x, z }),
  });
  scene.add(worldLife.group);
  const drift = createDrift(detail);
  scene.add(drift.group);
  const eaveAll = [...pavilion.eaveCorners, ...estate.eaveCorners];

  // T2 shared uniforms: one engine-owned set spread into sky + water and
  // injected into terrain/pavilion/estate standard materials (below).
  const sharedUniforms = createSharedUniforms();
  const sky = createSky(sharedUniforms);
  scene.add(sky.mesh);

  const water = new Water(sky.uniforms, sharedUniforms);
  scene.add(water.mesh);

  // T1 custom composite: HDR scene RT + depth, bloom scatter, DOF/AO/mist/grade.
  const composite = new CompositePass(opts.quality);

  // T2: register shared climate/light uniforms on the three standard-material
  // groups (unique materials only; the helper chains existing sway injectors
  // and ignores non-standard materials). Runs before the first render.
  {
    const sharedMats = new Set<THREE.Material>();
    for (const g of [terrain.group, pavilion.group, estate.group]) {
      g.traverse((o: any) => {
        if (o.isMesh && o.material) {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((mm: any) => sharedMats.add(mm));
        }
      });
    }
    for (const mm of sharedMats) injectSharedUniforms(mm, sharedUniforms);
  }

  // invisible click target around the old tree's trunk
  const treeProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.05, 4.8, 8),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false })
  );
  treeProxy.position.set(-2.75, terrain.heightAt(-2.35, -1.25) + 2.25, -1.1);
  treeProxy.layers.set(1);
  treeProxy.userData.pick = "tree";
  treeProxy.frustumCulled = false;
  scene.add(treeProxy);

  // Invisible low-poly pick proxies replace raycasting the full detail meshes.
  const pickMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
  const makeProxy = (geo: THREE.BufferGeometry, kind: string, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, pickMat);
    m.position.set(x, y, z);
    m.layers.set(1);
    m.userData.pick = kind;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const hallProxy = makeProxy(new THREE.CylinderGeometry(3.2, 3.5, 5.4, 8), "hall", PAVILION.x, PAVILION.y + 2.1, PAVILION.z);
  const houseProxy = makeProxy(new THREE.BoxGeometry(9.5, 7.5, 8.5), "house", ESTATE.x, ESTATE.houseY + 3.2, ESTATE.z + ESTATE.houseZ);
  const boatProxy = makeProxy(new THREE.BoxGeometry(1.3, 0.8, 2.9), "boat", ESTATE.x, 0.35, ESTATE.z);
  const keeperProxy = makeProxy(new THREE.CylinderGeometry(0.75, 0.85, 1.9, 8), "keeper", 0, 1, 0);
  // Sized for the rescaled swans (~1.26 m body, head ~1.1 m above water).
  const swanProxyA = makeProxy(new THREE.SphereGeometry(1.15, 8, 6), "swan", 0, 0.55, 0);
  const swanProxyB = makeProxy(new THREE.SphereGeometry(1.15, 8, 6), "swan", 0, 0.55, 0);
  // Lanterns & wind chime (knock to ring / click to toggle light).
  const pavLanternProxy = makeProxy(
    new THREE.SphereGeometry(0.5, 8, 6),
    "lanternPav",
    -2.45,
    terrain.heightAt(-2.45, 1.95) + 0.99,
    1.95
  );
  const estGardenLanternProxy = makeProxy(
    new THREE.SphereGeometry(0.52, 8, 6),
    "lanternEst",
    estate.gardenLanternWorld.x,
    estate.gardenLanternWorld.y,
    estate.gardenLanternWorld.z
  );
  const estDockLanternProxy = makeProxy(
    new THREE.SphereGeometry(0.55, 8, 6),
    "lanternEst",
    estate.dockLanternWorld.x,
    estate.dockLanternWorld.y + 0.3,
    estate.dockLanternWorld.z
  );
  const chimeProxy = makeProxy(
    new THREE.SphereGeometry(0.42, 8, 6),
    "chime",
    estate.chimeWorld.x,
    estate.chimeWorld.y - 0.2,
    estate.chimeWorld.z
  );
  const herbProxy = makeProxy(
    new THREE.SphereGeometry(1.0, 8, 6),
    "herb",
    worldLife.herbWorld.x,
    worldLife.herbWorld.y + 0.15,
    worldLife.herbWorld.z
  );

  // T5: foreground framing is now real camera-parented geometry on layer 2
  // (camera must join the scene graph for its children to render).
  scene.add(camera);
  const foreground = createForeground3D(camera, coarse);

  /* --------------------------- atmosphere state ----------------------- */
  const atmo: Atmo = createAtmo();
  let hourGoal = opts.hour;
  let hourCur = opts.hour;
  let weatherName: WeatherName = opts.weather;
  let seasonTarget = oneHot(opts.season);
  const seasonW = oneHot(opts.season);
  let weatherCur: WeatherVec = targetWeather(opts.weather, localHour());
  let time = 0;
  // Fixed-step simulation clock: update() always steps at SIM_DT so physics,
  // damping and timers behave identically at 30/60/144 Hz (no slow-mo under
  // lag, no speed inflation from min-dt clamps).
  const SIM_DT = 1 / 30;
  let timeScaleFactor = 1;
  let simAcc = 0;
  let growth = 1;
  let regrowT = -1;
  let quality: QualityName = opts.quality;
  let viewW = 1;
  let viewH = 1;
  let pixelRatio = 1;
  let lastLightKey = "";
  let shadowDirty = true;
  // Audio-driving timers & scratch (ambience throttle, agent-synced cues).
  let ambAcc = 0;
  let nextCraneCall = 18;
  let nextBellChime = 8;
  const _camDir = new THREE.Vector3();
  let wetness = 0;
  let litterLevel = 0; // composted leaf-litter amount 0..1 (autumn → spring)
  let fieldsAcc = 0; // EnvFields step accumulator (~2 Hz)
  let rainAcc = 0;
  const rainRng = opts.seed !== undefined ? masterRng.fork("rain") : new Rng(9182);
  const foamColor = new THREE.Color();
  const foamBase = new THREE.Color("#ffffff");
  const focusTarget = new THREE.Vector3(0, 1.8, 0);

  /* ------------------------------ camera ------------------------------ */
  const initial: CamState =
    opts.initialView === "pavilion"
      ? { ...CLOSE }
      : opts.initialView === "house"
        ? { ...HOUSE_VIEW }
        : { ...HOME };
  const camGoal: CamState = { ...initial };
  const camCur: CamState = { ...initial };
  const camTargetV = new THREE.Vector3();

  const shadowMapSizeFor = (q: QualityName) => (q === "standard" ? 1024 : q === "high" ? 2048 : 4096);
  const pixelRatioFor = (w: number, h: number, q: QualityName) => {
    const dev = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const cap = q === "standard" ? 1.25 : q === "high" ? 2 : 2.5;
    const budget = (q === "standard" ? 2.1e6 : q === "high" ? 4.6e6 : 8.4e6) * (coarse ? 0.6 : 1);
    let pr = Math.min(dev, cap, Math.sqrt(budget / Math.max(1, w * h)));
    return Math.max(0.55, pr);
  };

  function resize() {
    const w = Math.max(2, canvas.clientWidth || window.innerWidth || 2);
    const h = Math.max(2, canvas.clientHeight || window.innerHeight || 2);
    viewW = w;
    viewH = h;
    pixelRatio = pixelRatioFor(w, h, quality);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Full-res planar reflection on High/Ultra (crisp island reflections).
    const rScale = quality === "standard" ? 0.75 : 1.0;
    water.setSize(Math.round(w * pixelRatio), Math.round(h * pixelRatio), rScale);
  }

  function ensureShadowQuality() {
    const size = shadowMapSizeFor(quality);
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (sun.shadow as any).map = null;
      }
    }
    shadowDirty = true;
  }
  ensureShadowQuality();

  /* ---------------------------- camera logic -------------------------- */
  function clampZoom() {
    const focused = camGoal.focus > 0.05 || camGoal.house > 0.05;
    const minZ = focused ? 0.286 : 0.38;
    camGoal.zoom = clamp(camGoal.zoom, minZ, 1.46);
    if (camGoal.focus > 0.05 && camGoal.zoom > 0.92) camGoal.focus = 0;
    if (camGoal.house > 0.05 && camGoal.zoom > 0.92) camGoal.house = 0;
  }
  function applyDrag(dx: number, dy: number) {
    camGoal.yaw -= (dx * 4.85) / Math.max(520, viewW);
    camGoal.tilt = clamp(camGoal.tilt + (dy * 1.62) / Math.max(1, viewH), 0.18, 1.25);
  }
  function setZoom(z: number) {
    camGoal.zoom = z;
    clampZoom();
  }
  function resetView() {
    // T5: reset returns to the hero HOME framing (nearest equivalent yaw).
    camGoal.focus = HOME.focus;
    camGoal.house = HOME.house;
    camGoal.tilt = HOME.tilt;
    camGoal.zoom = HOME.zoom;
    camGoal.yaw = Math.round(camCur.yaw / TAU) * TAU + HOME.yaw;
  }
  function toggleFocus(force?: boolean) {
    const want = force ?? camGoal.focus < 0.5;
    if (want) {
      camGoal.house = 0;
      camGoal.focus = 1;
      camGoal.tilt = CLOSE.tilt;
      camGoal.zoom = CLOSE.zoom;
      camGoal.yaw = Math.round(camCur.yaw / TAU) * TAU + CLOSE.yaw;
    } else {
      resetView();
    }
  }
  function toggleHouseFocus(force?: boolean) {
    const want = force ?? camGoal.house < 0.5;
    if (want) {
      camGoal.focus = 0;
      camGoal.house = 1;
      camGoal.tilt = HOUSE_VIEW.tilt;
      camGoal.zoom = HOUSE_VIEW.zoom;
      camGoal.yaw = Math.round(camCur.yaw / TAU) * TAU + HOUSE_VIEW.yaw;
    } else {
      resetView();
    }
  }
  function regrow() {
    if (regrowT >= 0) return;
    regrowT = 0;
    growth = 0;
  }

  function updateCamera(dt: number) {
    if (!reducedMotion && camGoal.focus > 0.5) {
      camGoal.yaw += dt * 0.035 * camGoal.focus;
    }
    clampZoom();
    const focusMoving =
      Math.abs(camGoal.focus - camCur.focus) > 0.002 || Math.abs(camGoal.house - camCur.house) > 0.002;
    const kf = 1 - Math.exp(-dt * (reducedMotion ? 4.2 : 2.3));
    camCur.focus += (camGoal.focus - camCur.focus) * kf;
    camCur.house += (camGoal.house - camCur.house) * kf;
    const k = 1 - Math.exp(-dt * (focusMoving ? 2.1 : 9.2));
    camCur.yaw += (camGoal.yaw - camCur.yaw) * k;
    camCur.tilt += (camGoal.tilt - camCur.tilt) * k;
    camCur.zoom += (camGoal.zoom - camCur.zoom) * k;

    const f = camCur.focus;
    const hf = camCur.house;
    const z = camCur.zoom;
    const aspect = viewW / Math.max(1, viewH);
    const c = Math.max(1, Math.min(2.82, lerp(1.18, 1.5, smoothstep(0.5, 1.3, aspect)) / aspect));
    const u = Math.max(1, 0.92 / aspect);
    const focusAny = Math.max(f, hf);
    const homeWeight = 1 - focusAny;
    const twinSpanDist = Math.max(66.5, Math.min(248.0, 117.5 / aspect));
    const singleFocusDist = 40.6 * lerp(c, u, Math.max(f, hf * 0.65));
    const dist = lerp(twinSpanDist, singleFocusDist, focusAny) * z;

    // Responsive twin-island framing: both grand islands sit comfortably
    // side-by-side with an open-water channel across desktop & mobile screens.
    const homeX = aspect < 0.9 ? 15.6 : 15.0;
    const homeZ = -3.8;
    const homeYaw = -0.035;
    let tx = lerp(homeX, PAVILION.x, f);
    tx = lerp(tx, ESTATE.x - 0.3, hf);
    let tz = lerp(homeZ, PAVILION.z, f);
    tz = lerp(tz, ESTATE.z + 1.4, hf);
    const tyHome = 2.28 + (1 - z) * 0.56;
    let ty = lerp(tyHome, PAVILION.y + 1.62, f);
    ty = lerp(ty, ESTATE.houseY + 1.35, hf);
    camTargetV.set(tx, ty, tz);

    // Keep the top edge of the frame a little above the horizon so a thin band
    // of sky (time of day, stars, sun or moon glow) shows at every yaw and zoom.
    // Water still fills the rest of the frame.
    const halfFov = THREE.MathUtils.degToRad(camera.fov) * 0.5;
    const minTilt = halfFov - 0.045;
    if (camCur.tilt < minTilt) camCur.tilt = minTilt;
    if (camGoal.tilt < minTilt) camGoal.tilt = minTilt;

    const yaw = camCur.yaw + homeYaw * homeWeight;
    const ct = Math.cos(camCur.tilt);
    camera.position.set(
      camTargetV.x + dist * Math.sin(yaw) * ct,
      camTargetV.y + dist * Math.sin(camCur.tilt),
      camTargetV.z + dist * Math.cos(yaw) * ct
    );
    camera.lookAt(camTargetV);
    camera.updateMatrixWorld();
  }

  /* ---------------------------- pointer input ------------------------- */
  const pointers = new Map<number, { x: number; y: number }>();
  let down: { id: number; x: number; y: number; t: number } | null = null;
  let dragged = false;
  let feedFired = false; // hold-on-water pellet drop already fired for this press
  let pinch: { dist: number; zoom: number } | null = null;
  let pointerNX = 0;
  let pointerNY = 0;
  let lastBrushT = -10;
  let lastBrushX = 0;
  let lastBrushY = 0;
  const raycaster = new THREE.Raycaster();
  raycaster.layers.enable(1);
  const ndc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  const pickables: THREE.Object3D[] = [
    hallProxy,
    houseProxy,
    boatProxy,
    keeperProxy,
    swanProxyA,
    swanProxyB,
    pavLanternProxy,
    estGardenLanternProxy,
    estDockLanternProxy,
    chimeProxy,
    herbProxy,
    terrain.mesh,
    treeProxy,
  ];
  treeProxy.layers.set(1);

  function rayFromScreen(clientX: number, clientY: number) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }

  function spawnRipple(x: number, z: number, strength: number, delay = 0) {
    simEvents.push({ kind: "ripple", x, z, strength, delay });
  }

  /** Drain the sim event queue once per step (after all systems have stepped). */
  function flushEvents() {
    for (const e of simEvents.drain()) {
      switch (e.kind) {
        case "ripple":
          water.addRipple(e.x, e.z, e.strength, time, e.delay ?? 0);
          break;
        case "koiSplash":
          water.addRipple(e.x, e.z, 0.72, time);
          break;
        case "scare":
          fauna.scareAt(e.x, e.z, e.strength);
          break;
        case "attract":
          fauna.attractAt(e.x, e.z);
          break;
        case "pokeBoat":
          estate.pokeBoat();
          break;
        case "greet":
          worldLife.greetKeeper();
          break;
      }
    }
  }

  // A skipped pebble: 4 diminishing bounces stepping outward from the shore.
  // Each hop is a primary ring + a fainter follow-up ring = 8 ripple slots
  // (exactly the water shader's ring buffer), staggered in time with delays.
  function skipPebble(sx: number, sz: number, dx: number, dz: number) {
    let t = 0;
    let dist = 1.6;
    let x = sx;
    let z = sz;
    for (let i = 0; i < 4; i++) {
      t += 0.17 + i * 0.05;
      x += dx * dist;
      z += dz * dist;
      const s = 0.82 - i * 0.13;
      spawnRipple(x, z, s, t);
      spawnRipple(x, z, s * 0.42, t + 0.13);
      dist *= 0.76;
    }
    simEvents.push({ kind: "scare", x: sx + dx * 2.0, z: sz + dz * 2.0, strength: 0.5 });
    simEvents.push({ kind: "scare", x, z, strength: 0.8 });
    cbs.onWater?.(0.55, x, z);
  }

  function handleClick(clientX: number, clientY: number, durationMs: number) {
    rayFromScreen(clientX, clientY);
    const wHit = raycaster.ray.intersectPlane(_rayPlane, hitPoint);
    const wDist = wHit ? hitPoint.distanceTo(camera.position) : Infinity;
    const hits = raycaster.intersectObjects(pickables, true);
    let nearest: { obj: THREE.Object3D; point: THREE.Vector3; distance: number } | null = null;
    for (const h of hits) {
      if (h.distance > wDist) break;
      if (!nearest) nearest = { obj: h.object, point: h.point.clone(), distance: h.distance };
      break;
    }
    if (nearest) {
      const kind = nearest.obj.userData.pick;
      if (kind === "tree") {
        if (durationMs > 1400) {
          regrow();
          cbs.onTreeLong?.();
        } else {
          // Tap = shake the canopy: a burst of petals / leaves / snow flutters down.
          fauna.shakeAt(treeProxy.position.x, treeProxy.position.y + 1.5, treeProxy.position.z, 1);
          worldLife.disturbAt(treeProxy.position.x, treeProxy.position.z, 0.5);
          cbs.onTreeShake?.(treeProxy.position.x, treeProxy.position.z);
        }
        return;
      }
      if (kind === "boat") {
        simEvents.push({ kind: "pokeBoat" });
        spawnRipple(estate.boatState.x, estate.boatState.y, 0.85);
        spawnRipple(estate.boatState.x, estate.boatState.y, 0.45, 0.28);
        simEvents.push({ kind: "scare", x: estate.boatState.x, z: estate.boatState.y, strength: 0.9 });
        cbs.onWater?.(0.75, estate.boatState.x, estate.boatState.y);
        return;
      }
      if (kind === "swan") {
        // Gentle click pets the swan (it turns its neck toward your hand and
        // habituates); three rapid clicks instead spook the pair.
        const which = nearest.obj === swanProxyB ? 1 : 0;
        const res = worldLife.petSwan(which, nearest.point.x, nearest.point.z);
        if (res === "pet") {
          const ws = worldLife.wakeStates[which + 1];
          spawnRipple(ws.x, ws.y, 0.22);
          cbs.onWater?.(0.2, ws.x, ws.y);
        }
        return;
      }
      if (kind === "herb") {
        worldLife.waterHerbs();
        cbs.onWater?.(0.35, worldLife.herbWorld.x, worldLife.herbWorld.z);
        return;
      }
      if (kind === "keeper") {
        simEvents.push({ kind: "greet" });
        const kp0 = worldLife.getKeeperPos();
        cbs.onHall?.(kp0.x, kp0.y + 1.4, kp0.z, 0.8);
        return;
      }
      if (kind === "lanternPav" || kind === "lanternEst") {
        // Click a lantern to switch the island's lights off / on.
        const on = kind === "lanternPav" ? pavilion.toggleLanterns() : estate.toggleLanterns();
        cbs.onStone?.(nearest.point.x, nearest.point.z);
        if (on) cbs.onHall?.(nearest.point.x, nearest.point.y, nearest.point.z, 0.7);
        return;
      }
      if (kind === "chime") {
        estate.ringChime();
        cbs.onHall?.(estate.chimeWorld.x, estate.chimeWorld.y, estate.chimeWorld.z);
        return;
      }
      if (kind === "house") {
        cbs.onHall?.(ESTATE.x, ESTATE.houseY + 2.4, ESTATE.z + ESTATE.houseZ);
        toggleHouseFocus();
        return;
      }
      if (kind === "hall") {
        // Clicking the roof / eaves rings the four eave bells; the body
        // below the roof line still toggles the camera focus.
        if (nearest.point.y > PAVILION.y + 2.2) {
          pavilion.ringBells();
          cbs.onHall?.(PAVILION.x, PAVILION.y + 2.8, PAVILION.z);
          return;
        }
        cbs.onHall?.(PAVILION.x, PAVILION.y + 2.8, PAVILION.z, 0.8);
        toggleFocus();
        return;
      }
      // stone / ground: a soft knock; near the rim the stone is skimmed out
      // over the water as a skipping pebble (ripple trail + koi scatter).
      const erMain = Math.hypot(nearest.point.x / ISLAND.rx, nearest.point.z / ISLAND.rz);
      const erEst = Math.hypot((nearest.point.x - ESTATE.x) / ESTATE.rx, (nearest.point.z - ESTATE.z) / ESTATE.rz);
      cbs.onStone?.(nearest.point.x, nearest.point.z);
      if (erMain < 1.02 && erMain > 0.72) {
        const L = Math.hypot(nearest.point.x, nearest.point.z) || 1;
        const k = 1.04 / Math.max(erMain, 0.01);
        skipPebble(nearest.point.x * k, nearest.point.z * k, nearest.point.x / L, nearest.point.z / L);
      } else if (erEst < 1.02 && erEst > 0.72) {
        const ox = nearest.point.x - ESTATE.x;
        const oz = nearest.point.z - ESTATE.z;
        const L = Math.hypot(ox, oz) || 1;
        const k = 1.04 / Math.max(erEst, 0.01);
        skipPebble(ESTATE.x + ox * k, ESTATE.z + oz * k, ox / L, oz / L);
      }
      return;
    }
    if (wHit) {
      const strength = 0.95;
      spawnRipple(hitPoint.x, hitPoint.z, strength);
      spawnRipple(hitPoint.x, hitPoint.z, 0.36, 0.28);
      simEvents.push({ kind: "scare", x: hitPoint.x, z: hitPoint.z, strength: 1 });
      cbs.onWater?.(strength, hitPoint.x, hitPoint.z);
      return;
    }
    // No surface under the cursor: the player clicked the open sky —
    // call the cranes. The keeper looks up and waves, the flock banks
    // toward that side of the garden for a closer fly-by, crane call plays.
    const ray = raycaster.ray;
    if (ray.direction.y > 0) {
      const tx = camera.position.x + ray.direction.x * 140;
      const tz = camera.position.z + ray.direction.z * 140;
      birds.callToward(tx, tz);
      worldLife.callKeeperSky();
      cbs.onCrane?.(birds.leaderPos.x, birds.leaderPos.y, birds.leaderPos.z);
    }
  }

  function brush(clientX: number, clientY: number) {
    if (time - lastBrushT < 0.16) return;
    lastBrushT = time;
    rayFromScreen(clientX, clientY);
    const speed = Math.hypot(clientX - lastBrushX, clientY - lastBrushY) / 0.16;
    lastBrushX = clientX;
    lastBrushY = clientY;
    // Where is the pointer on the world? A ground hit (island terrain) wins
    // over the water plane when the cursor is over an island, so grass bends
    // right under the cursor instead of at a plane point behind the island.
    const planeHit = raycaster.ray.intersectPlane(_rayPlane, hitPoint);
    const pDist = planeHit ? hitPoint.distanceTo(camera.position) : Infinity;
    let wx = hitPoint.x;
    let wz = hitPoint.z;
    let wDist = pDist;
    let onGround = false;
    const gHits = raycaster.intersectObjects([terrain.mesh, estate.terrain], false);
    if (gHits.length && gHits[0].distance < pDist) {
      wx = gHits[0].point.x;
      wz = gHits[0].point.z;
      wDist = gHits[0].distance;
      onGround = true;
    } else if (!planeHit) {
      return;
    }
    const strength = clamp(0.1 + speed * 0.006, 0.08, 0.5);
    // Only a deliberate fast swish (not ordinary cursor travel) stirs fauna —
    // simply moving the mouse no longer scares swans, koi or insects.
    const swish = clamp((speed - 900) / 1500, 0, 1);
    if (wDist <= 140) {
      flora.setBrush(wx, wz, strength * 1.7);
      estate.setBrush(wx, wz, strength * 1.7);
      if (swish > 0.02) worldLife.disturbAt(wx, wz, swish * 1.5);
    }
    // Gentle hover ripples on open water; koi only scatter on a fast swish.
    if (!onGround) {
      const er = Math.min(
        Math.hypot(wx / ISLAND.rx, wz / ISLAND.rz),
        Math.hypot((wx - ESTATE.x) / ESTATE.rx, (wz - ESTATE.z) / ESTATE.rz)
      );
      if (er >= 1.14 && wDist <= 120 && wz >= -5) {
        spawnRipple(wx, wz, strength * 0.6);
        if (swish > 0.02) simEvents.push({ kind: "scare", x: wx, z: wz, strength: swish * 1.2 });
      }
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (pointers.size === 1) {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      dragged = false;
      feedFired = false;
      pinch = null;
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinch = { dist: Math.max(1, d), zoom: camGoal.zoom };
      dragged = true;
      down = null;
    }
  }

  /* Hover cursor over clickable scene objects (tree, boat, keeper, hall, house). */
  const HOT_PICKS = new Set([
    "tree",
    "boat",
    "keeper",
    "house",
    "hall",
    "swan",
    "lanternPav",
    "lanternEst",
    "chime",
    "herb",
  ]);
  let hoverCheckT = -10;
  let lastHoverX = -1;
  let lastHoverY = -1;
  function updateHoverCursor(clientX: number, clientY: number) {
    if (down) return;
    if (time - hoverCheckT < 0.09 && clientX === lastHoverX && clientY === lastHoverY) return;
    hoverCheckT = time;
    lastHoverX = clientX;
    lastHoverY = clientY;
    rayFromScreen(clientX, clientY);
    const hits = raycaster.intersectObjects(pickables, true);
    let hot = false;
    for (const h of hits) {
      const kind = h.object.userData.pick;
      if (kind && HOT_PICKS.has(kind)) {
        hot = true;
        break;
      }
    }
    canvas.style.cursor = hot ? "pointer" : "";
  }
  function onPointerLeave() {
    if (!down) canvas.style.cursor = "";
  }

  function onPointerMove(e: PointerEvent) {
    pointerNX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2 - 1, -1, 1);
    pointerNY = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1, -1, 1);
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === "mouse") {
        updateHoverCursor(e.clientX, e.clientY);
        brush(e.clientX, e.clientY);
      }
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (pointers.size === 2 && pinch) {
      const pts = Array.from(pointers.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      setZoom(pinch.zoom * (pinch.dist / Math.max(1, d)));
      return;
    }
    if (down) {
      if (!dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 6) {
        dragged = true;
        canvas.classList.add("dragging");
      }
      if (dragged) {
        applyDrag(dx, dy);
      }
    }
  }

  function endPointer(e: PointerEvent) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const wasSingle = pointers.size === 1;
    const wasDown = down && down.id === e.pointerId ? down : null;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) {
      canvas.classList.remove("dragging");
      if (wasSingle && !dragged && wasDown && !feedFired) {
        handleClick(e.clientX, e.clientY, performance.now() - wasDown.t);
      }
      if (wasSingle) down = null;
    }
  }

  function onPointerCancel(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      down = null;
      dragged = false;
      feedFired = false;
      pinch = null;
      canvas.classList.remove("dragging");
    }
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const k = (e.deltaMode === 1 ? 18 : 1) * (e.ctrlKey ? 0.006 : 0.001);
    setZoom(camGoal.zoom * Math.exp(e.deltaY * k));
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tgt = e.target as HTMLElement | null;
    if (tgt && /^(INPUT|SELECT|TEXTAREA)$/.test(tgt.tagName)) return;
    switch (e.key) {
      case "ArrowLeft":
        applyDrag(-54, 0);
        break;
      case "ArrowRight":
        applyDrag(54, 0);
        break;
      case "ArrowUp":
        applyDrag(0, 34);
        break;
      case "ArrowDown":
        applyDrag(0, -34);
        break;
      case "=":
      case "+":
        setZoom(camGoal.zoom * 0.88);
        break;
      case "-":
        setZoom(camGoal.zoom * 1.14);
        break;
      // Keyboard access to the clickable scene objects.
      case "p":
      case "P":
        cbs.onHall?.(PAVILION.x, PAVILION.y + 2.8, PAVILION.z, 0.8);
        toggleFocus();
        break;
      case "o":
      case "O":
        cbs.onHall?.(ESTATE.x, ESTATE.houseY + 2.4, ESTATE.z + ESTATE.houseZ);
        toggleHouseFocus();
        break;
      case "b":
      case "B": {
        simEvents.push({ kind: "pokeBoat" });
        spawnRipple(estate.boatState.x, estate.boatState.y, 0.85);
        spawnRipple(estate.boatState.x, estate.boatState.y, 0.45, 0.28);
        simEvents.push({ kind: "scare", x: estate.boatState.x, z: estate.boatState.y, strength: 0.9 });
        cbs.onWater?.(0.75, estate.boatState.x, estate.boatState.y);
        break;
      }
      case "e":
      case "E": {
        simEvents.push({ kind: "greet" });
        const kpE = worldLife.getKeeperPos();
        cbs.onHall?.(kpE.x, kpE.y + 1.4, kpE.z, 0.8);
        break;
      }
      default:
        return;
    }
    e.preventDefault();
  }

  function onContextMenu(e: Event) {
    e.preventDefault();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("lostpointercapture", onPointerCancel as unknown as EventListener);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onContextMenu);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("resize", resize);

  /* ------------------------------ main loop --------------------------- */
  let raf = 0;
  let lastNow = performance.now() / 1000;
  let firstFrame = true;
  let disposed = false;
  let paused = false;

  function applyAtmosphere() {
    renderer.toneMappingExposure = atmo.exposure;
    fog.color.copy(atmo.fogColor);
    fog.density = atmo.fogDensity;
    renderer.setClearColor(atmo.fogColor, 1);

    hemi.color.copy(atmo.hemiSky);
    hemi.groundColor.copy(atmo.hemiGround);
    hemi.intensity = atmo.hemiIntensity;

    sun.color.copy(atmo.lightColor);
    sun.intensity = atmo.lightIntensity;
    focusTarget.set(ESTATE.x * 0.48, 1.8, ESTATE.z * 0.48);
    sun.target.position.copy(focusTarget);
    sun.position.copy(atmo.lightDir).multiplyScalar(96).add(focusTarget);
    sun.target.updateMatrixWorld();

    sky.update(atmo, time);

    foamColor.copy(atmo.fogColor).lerp(foamBase, 0.55);
    water.update({
      time,
      deep: atmo.waterDeep,
      shallow: atmo.waterShallow,
      fogColor: atmo.fogColor,
      fogDensity: atmo.fogDensity,
      reflectivity: atmo.reflectivity,
      sunDir: atmo.sunDir,
      sunColor: atmo.sunColor,
      sunPower: atmo.sunIntensity * lerp(0.35, 1.0, atmo.sunVis),
      moonDir: atmo.moonDir,
      moonColor: atmo.moonColor,
      moonPower: atmo.moonIntensity * lerp(0.35, 1.0, atmo.moonVis),
      lantern: atmo.lantern,
      wind: atmo.wind,
      windDir: windDirection(time),
      rain: atmo.rain,
      mist: atmo.mist,
      foamColor,
      koiStates: fauna.koiStates,
      boatStates: [estate.boatState, ...worldLife.wakeStates],
      sampanSpeed: worldLife.getSampanSpeed(),
      houseLanternPos: estate.houseLanternWorld,
      dockLanternPos: estate.dockLanternWorld,
      bridgeLanternPos: worldLife.bridgeLanternWorld,
      waterfallPos: estate.waterfallWorld,
      waterfallFlow: estate.waterfallFlow,
      ice: envFields.iceCoverage(),
    });

    const lightKey = `${atmo.lightDir.x.toFixed(4)},${atmo.lightDir.y.toFixed(4)},${atmo.lightDir.z.toFixed(4)}`;
    if (lightKey !== lastLightKey) {
      lastLightKey = lightKey;
      shadowDirty = true;
    }
  }

  // Shared step context (mutated per tick — zero allocation) + system registry.
  // Order is the authored pipeline order: hero/vegetation first, then the
  // estate & world-life, pick proxies, fauna, birds, rain, foreground framing.
  const ctx: SimCtx = {
    time: 0,
    dt: 0,
    seasonW,
    winter: 0,
    wind: 1,
    rain: 0,
    snow: 0,
    mist: 0,
    gust: 0,
    lantern: 0,
    daylight: 1,
    night: 0,
    wetness: 0,
    growth: 1,
    litter: 0,
    camera,
    lanternBoost: { estate: 0, pavilion: 0, bridge: 0 },
    events: simEvents,
  };
  const systems: SimSystem[] = [
    { id: "pavilion", step: (c) => pavilion.update(c.time, c.lantern, c.wind, c.lanternBoost.pavilion) },
    { id: "terrain", step: (c) => terrain.update(c.time, c.seasonW, c.winter, c.litter, envFields.avgMoisture(), c.growth, c.daylight) },
    { id: "flora", step: (c) => flora.update(c.time, c.seasonW, c.wind, c.growth, c.daylight) },
    { id: "blooms", step: (c) => blooms.update(c.time, c.seasonW, c.wind, c.growth, c.daylight) },
    { id: "lilies", step: (c) => lilies.update(c.time, c.seasonW, c.wind, c.growth, c.daylight) },
    { id: "drift", step: (c) => drift.update({ time: c.time, dt: c.dt, seasonW: c.seasonW, wind: c.wind, gust: c.gust }) },
    {
      id: "estate",
      step: (c) =>
        estate.update(c.time, c.seasonW, c.lantern, c.wind, c.wetness, c.growth, worldLife.wakeStates[0], c.lanternBoost.estate, worldLife.getDoorOpen(), worldLife.getTeaVis(), fauna.koiStates, c.daylight, c.litter, envFields.avgMoisture()),
    },
    {
      id: "worldLife",
      step: (c) =>
        worldLife.update(c.time, c.dt, c.seasonW, c.lantern, c.wind, c.rain, c.wetness, c.daylight, c.camera.position, estate.boatState, fauna.koiStates, reducedMotion),
    },
    {
      id: "proxies",
      step: () => {
        // Move the dynamic pick proxies with their owners.
        const kp = worldLife.getKeeperPos();
        keeperProxy.position.set(kp.x, kp.y + 0.95, kp.z);
        const bs = estate.boatState;
        boatProxy.position.set(bs.x, 0.35, bs.y);
        boatProxy.rotation.y = Math.atan2(bs.z, bs.w);
        swanProxyA.position.set(worldLife.wakeStates[1].x, 0.55, worldLife.wakeStates[1].y);
        swanProxyB.position.set(worldLife.wakeStates[2].x, 0.55, worldLife.wakeStates[2].y);
      },
    },
    {
      id: "fauna",
      step: (c) =>
        fauna.update({
          time: c.time,
          dt: c.dt,
          seasonW: c.seasonW,
          wind: c.wind,
          rain: c.rain,
          snow: c.snow,
          night: c.night,
          boatPos: worldLife.wakeStates[0],
        }),
    },
    {
      id: "birds",
      step: (c) =>
        birds.update({
          time: c.time,
          dt: c.dt,
          wind: c.wind,
          rain: c.rain,
          night: c.night,
          seasonW: c.seasonW,
          lightDir: atmo.lightDir,
          lightColor: atmo.lightColor,
          lightIntensity: atmo.lightIntensity,
          skyTop: atmo.skyTop,
          skyHorizon: atmo.skyHorizon,
          hemiGround: atmo.hemiGround,
          fogColor: atmo.fogColor,
          fogDensity: atmo.fogDensity,
        }),
    },
    {
      id: "rain",
      step: (c) => {
        rain.update({
          time: c.time,
          dt: c.dt,
          rain: c.rain,
          mist: c.mist,
          wind: c.wind,
          daylight: c.daylight,
          lantern: c.lantern,
          lightColor: atmo.lightColor,
          skyHorizon: atmo.skyHorizon,
          fogColor: atmo.fogColor,
          camera,
          focusTarget: camTargetV,
          eaveCorners: eaveAll,
        });
        // Occasional larger gust raindrops add dispersive waves on top of the
        // dense procedural GPU raindrop ripple matrix inside water.ts.
        if (c.rain > 0.08) {
          rainAcc += c.dt * (0.25 + c.rain * 1.2);
          while (rainAcc > 1) {
            rainAcc -= 1;
            const a = rainRng.range(0, TAU);
            const r = rainRng.range(13.5, 27);
            spawnRipple(Math.cos(a) * r * 1.2, Math.sin(a) * r * 0.8 + 1.5, rainRng.range(0.14, 0.28));
          }
        }
      },
    },
    { id: "foreground", step: (c) => foreground.update(c.time, pointerNX, pointerNY) },
  ];

  function update(dt: number) {
    time += dt;

    // Hold on open water (~0.38 s without dragging) drops a pellet: koi
    // converge and nibble. Suppressed when the press is actually on a
    // clickable object (tree long-press regrow, keeper, boat, …).
    if (down && !dragged && !feedFired && performance.now() - down.t > 380) {
      rayFromScreen(down.x, down.y);
      if (raycaster.ray.intersectPlane(_rayPlane, hitPoint)) {
        const pDist = hitPoint.distanceTo(camera.position);
        const er = Math.min(
          Math.hypot(hitPoint.x / ISLAND.rx, hitPoint.z / ISLAND.rz),
          Math.hypot((hitPoint.x - ESTATE.x) / ESTATE.rx, (hitPoint.z - ESTATE.z) / ESTATE.rz)
        );
        const hits = raycaster.intersectObjects(pickables, true);
        const blocked = hits.length > 0 && hits[0].distance < pDist;
        if (!blocked && er >= 1.14 && pDist < 160) {
          simEvents.push({ kind: "attract", x: hitPoint.x, z: hitPoint.z });
          spawnRipple(hitPoint.x, hitPoint.z, 0.3);
          spawnRipple(hitPoint.x, hitPoint.z, 0.14, 0.3);
          cbs.onWater?.(0.3, hitPoint.x, hitPoint.z);
          feedFired = true;
        }
      }
    }

    // smooth hour, season & weather
    const hourSpeed = Math.abs(hourGoal - hourCur) > 0.04 ? 1.05 : 5.0;
    hourCur += (hourGoal - hourCur) * (1 - Math.exp(-dt * hourSpeed));
    for (let s = 0; s < 4; s++) seasonW[s] += (seasonTarget[s] - seasonW[s]) * (1 - Math.exp(-dt * 0.85));
    const wt = targetWeather(weatherName, localHour());
    const wk = 1 - Math.exp(-dt * 0.8);
    weatherCur.mist += (wt.mist - weatherCur.mist) * wk;
    weatherCur.drizzle += (wt.drizzle - weatherCur.drizzle) * wk;
    weatherCur.rain += (wt.rain - weatherCur.rain) * wk;
    weatherCur.gust += (wt.gust - weatherCur.gust) * wk;

    evaluateAtmosphere(hourCur, weatherCur, seasonW[3], atmo, seasonW);
    // Feed the CPU wave twin (same wind/rain/windDir the water shader uses) so
    // every floater below rides the actual shader swell.
    {
      const wd = windDirection(time);
      setWaveField(time, atmo.wind, atmo.rain, wd.x, wd.z, envFields.level);
    }
    applyAtmosphere();

    if (regrowT >= 0) {
      regrowT += dt;
      // Rich compost from autumn litter makes spring regrow noticeably quicker.
      const dur = (reducedMotion ? 2.5 : 9.5) / (1 + litterLevel * 0.5);
      growth = smoothstep(0, 1, regrowT / dur);
      if (regrowT >= dur) {
        regrowT = -1;
        growth = 1;
      }
    }

    // Leaf-litter loop: landed petals/leaves (fauna) compost slowly into a
    // persistent soil tint, decay through spring, and feed spring growth.
    {
      const litterTarget = fauna.getLitterLevel();
      litterLevel += (litterTarget - litterLevel) * (1 - Math.exp(-dt * 0.25));
      if (seasonW[0] > 0.5) litterLevel *= Math.exp(-dt * 0.01);
    }
    const growthEff = clamp(growth + litterLevel * 0.22 * seasonW[0] + envFields.avgMoisture() * 0.08 * seasonW[0], 0, 1.12);

    updateCamera(dt);

    // (System steps run via the registry below, after the precip/wetness pre-step.)

    const winter = seasonW[3];
    const frozen = smoothstep(0.3, 0.9, winter);
    const precip = weatherCur.drizzle * 0.38 + weatherCur.rain;
    const snowAmt = precip * frozen;
    const rainAmt = precip * (1 - frozen);
    const night = clamp(1 - atmo.daylight, 0, 1);

    // EnvFields step (~2 Hz): soil moisture, water temperature/ice, lake level.
    fieldsAcc += dt;
    if (fieldsAcc >= 0.5) {
      envFields.step(fieldsAcc, { rain: rainAmt, snow: snowAmt, wind: atmo.wind, winter, daylight: atmo.daylight, seasonW });
      fieldsAcc = 0;
    }
    water.mesh.position.y = envFields.level;

    // Engine-driven ambience for the soundscape (~3×/s): follows the simulated
    // day/night, wind, rain and season instead of UI presets.
    ambAcc += dt;
    if (ambAcc >= 0.33) {
      ambAcc = 0;
      cbs.onAmbience?.({
        night,
        wind: clamp((atmo.wind - 0.7) / 1.9, 0, 1),
        rain: clamp(rainAmt, 0, 1),
        snow: clamp(snowAmt, 0, 1),
        warm: clamp(1 - winter, 0, 1),
      });
    }
    // Occasional crane call tied to the real flock: only while they're aloft in
    // daylight / clear weather, spatialized at the lead crane's position.
    if (time > nextCraneCall) {
      if (atmo.daylight > 0.3 && rainAmt < 0.3 && snowAmt < 0.35) {
        cbs.onCrane?.(birds.leaderPos.x, birds.leaderPos.y, birds.leaderPos.z);
      }
      nextCraneCall = time + 20 + 18 * (0.5 + 0.5 * Math.sin(time * 0.53 + 1.1));
    }
    // Wind-blown eave bells: soft spatial chimes from the pavilion when the
    // breeze is strong enough to swing them (gain rises with wind).
    if (time > nextBellChime) {
      if (atmo.wind > 1.45) {
        cbs.onHall?.(PAVILION.x, PAVILION.y + 2.8, PAVILION.z, clamp((atmo.wind - 1.45) * 0.5, 0.12, 0.5));
      }
      nextBellChime = time + 5 + 6 * (0.5 + 0.5 * Math.sin(time * 0.71));
    }
    // Camera listener pose for spatial audio (every frame).
    camera.getWorldDirection(_camDir);
    cbs.onListener?.(camera.position.x, camera.position.y, camera.position.z, _camDir.x, _camDir.y, _camDir.z);

    // Physical wetness accumulates fast when raining and dries slowly afterwards
    const wetTarget = rainAmt > 0.02 ? clamp(rainAmt * 1.15, 0, 1) : 0;
    const wetRate = wetTarget > wetness ? 0.45 : 0.08;
    wetness += (wetTarget - wetness) * (1 - Math.exp(-dt * wetRate));
    const effectiveWet = wetness * (1 - frozen);
    pavilion.setWetness(effectiveWet);
    terrain.setWetness(effectiveWet);
    // T2: refresh the shared uniform set (sun/moon/wind/light-cycle/climate)
    // once per tick, before systems step — derived state, not snapshotted.
    updateSharedUniforms(sharedUniforms, atmo, time, effectiveWet, winter);
    // Fill the shared step context and run the registry in authored order.
    ctx.time = time;
    ctx.dt = dt;
    ctx.winter = winter;
    ctx.wind = atmo.wind;
    ctx.rain = rainAmt;
    ctx.snow = snowAmt;
    ctx.mist = weatherCur.mist;
    ctx.gust = weatherCur.gust;
    ctx.lantern = atmo.lantern;
    ctx.daylight = atmo.daylight;
    ctx.night = night;
    ctx.wetness = effectiveWet;
    ctx.growth = growthEff;
    ctx.litter = litterLevel;
    ctx.lanternBoost = worldLife.getLanternBoost();
    for (const s of systems) s.step(ctx);
    // Apply everything systems asked for during this step, deterministically.
    flushEvents();
  }

  function render() {
    if (shadowDirty) {
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    // Hide sky dome (water evaluates procedural sky per reflected pixel), rain
    // ribbons/mist, and sub-pixel firefly motes during the reflection pass so
    // reflections remain silky smooth with zero magnified dot artifacts.
    sky.mesh.visible = false;
    rain.group.visible = false;
    fauna.motes.visible = false;
    foreground.group.visible = false;
    water.renderReflection(renderer, scene, camera);
    sky.mesh.visible = true;
    rain.group.visible = true;
    fauna.motes.visible = true;
    foreground.group.visible = true;
    // T1: final composite pass to the canvas (scene RT → bloom → grade).
    composite.render(renderer, scene, camera, {
      focusDist: camera.position.distanceTo(camTargetV),
      night: clamp(1 - atmo.daylight, 0, 1),
      time,
      mist: atmo.mist,
      sunDir: atmo.sunDir,
      sunColor: atmo.sunColor,
      sunVis: atmo.sunVis,
      fogColor: atmo.fogColor,
    });
  }

  function frame(nowMs: number) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const now = nowMs / 1000;
    const rawDt = clamp(now - lastNow, 0, 0.25);
    lastNow = now;
    // paused: freeze the scene (sim time only advances inside update), but
    // always let the very first frame through so onReady still fires
    if (paused && !firstFrame) return;
    // Fixed-step accumulator: step the sim at SIM_DT (× timescale), at most 6
    // steps per frame; excess backlog is dropped instead of spiralling.
    simAcc += rawDt * timeScaleFactor;
    let steps = 0;
    while (simAcc >= SIM_DT && steps < 6) {
      update(SIM_DT);
      simAcc -= SIM_DT;
      steps++;
    }
    if (steps >= 6) simAcc = 0;
    render();
    if (firstFrame) {
      firstFrame = false;
      cbs.onReady?.();
    }
  }

  /* ------------------------------- start ------------------------------ */
  resize();
  updateCamera(0.016);
  applyAtmosphere();
  renderer.shadowMap.needsUpdate = true;
  render();
  raf = requestAnimationFrame(frame);

  /* ------------------------------- API -------------------------------- */
  /* "Download as desktop wallpaper" — render, then read the buffer in the
     same task (no preserveDrawingBuffer needed). */
  function capture(): string {
    const w = 1920;
    const h = 1080;
    const rScale = quality === "standard" ? 0.75 : 1.0;
    // Render the wallpaper through the full pipeline (planar reflection pass +
    // main pass) at 1920x1080 so reflections match the live view.
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    water.setSize(w, h, rScale);
    render();
    const url = renderer.domElement.toDataURL("image/png");
    // resize() restores pixel ratio, canvas size, camera aspect and water size.
    resize();
    return url;
  }

  const handle: GardenHandle = {
    setAtmosphere(hour, weather, season) {
      hourGoal = hour;
      weatherName = weather;
      seasonTarget = oneHot(season);
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      ensureShadowQuality();
      composite.setQuality(q);
      resize();
      shadowDirty = true;
    },
    capture: () => capture(),
    setPaused(p) {
      paused = p;
      // resync the clock so resuming never jumps the animation timeline
      lastNow = performance.now() / 1000;
      simAcc = 0;
    },
    setTimeScale(s) {
      timeScaleFactor = clamp(s, 0, 8);
      simAcc = 0;
    },
    stepFrame() {
      if (!firstFrame) render();
    },
    getRenderer: () => renderer,
    resetView() {
      resetView();
    },
    regrow() {
      regrow();
    },
    greet() {
      simEvents.push({ kind: "greet" });
    },
    snapshot(): SimSnapshot {
      return {
        version: 1,
        time,
        hourCur,
        hourGoal,
        weatherName,
        seasonTarget: [...seasonTarget],
        seasonW: [...seasonW],
        weatherCur: { ...weatherCur },
        wetness,
        growth,
        litterLevel,
        fieldsAcc,
        envFields: envFields.getState(),
        fauna: fauna.snapshot(),
        birds: birds.snapshot(),
        worldLife: worldLife.snapshot(),
      };
    },
    restore(s: SimSnapshot): boolean {
      if (!isSimSnapshot(s)) return false;
      time = s.time;
      hourCur = s.hourCur;
      hourGoal = s.hourGoal;
      weatherName = s.weatherName as WeatherName;
      seasonTarget = [...s.seasonTarget];
      for (let i = 0; i < 4; i++) seasonW[i] = s.seasonW[i];
      weatherCur = { ...s.weatherCur };
      wetness = s.wetness;
      growth = s.growth;
      litterLevel = s.litterLevel;
      fieldsAcc = s.fieldsAcc;
      envFields.setState(s.envFields);
      fauna.restoreSnapshot(s.fauna);
      birds.restoreSnapshot(s.birds);
      worldLife.restoreSnapshot(s.worldLife);
      // Drop any queued events + accumulated step time so the restore is
      // clean (no stale backlog fires into the rewound state).
      simEvents.clear();
      simAcc = 0;
      lastNow = performance.now() / 1000;
      return true;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endPointer);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("lostpointercapture", onPointerCancel as unknown as EventListener);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", resize);
      water.dispose();
      sky.dispose();
      birds.dispose();
      foreground.dispose();
      composite.dispose();
      rain.dispose();
      scene.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose?.();
        const m = o.material;
        if (!m) return;
        const mats = Array.isArray(m) ? m : [m];
        for (const x of mats) {
          // Dispose every texture the material holds (maps, normal maps, uniforms, etc.).
          for (const key of Object.keys(x)) {
            const val = (x as any)[key];
            if (val && val.isTexture) val.dispose?.();
          }
          if (x.uniforms) {
            for (const u of Object.values(x.uniforms) as any[]) {
              const val = u?.value;
              if (val && val.isTexture) val.dispose?.();
            }
          }
          x.dispose?.();
        }
      });
      renderer.dispose();
    },
  };
  return handle;
}

export { CLOSE as CLOSE_VIEW, HOME as HOME_VIEW };
