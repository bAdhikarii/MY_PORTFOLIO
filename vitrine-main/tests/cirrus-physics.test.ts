import {
  CRUISE_ALTITUDE_METERS,
  CRUISE_DEFAULT_TAS_KT,
  CRUISE_ISA_OAT_C,
  CRUISE_MAX_TAS_KT,
  CRUISE_MIN_TAS_KT,
  METERS_TO_FEET,
} from '@scenes/three-cirrus-flight/config/constants';
import { ALPINE_ROUTE, ALPS, SPAWN } from '@scenes/three-cirrus-flight/config/regions.catalog';
import {
  clamp,
  computeThrottleForTas,
  createInitialTelemetry,
  damp,
  DEG_TO_RAD,
  getWeatherTurbulenceScale,
  headingDegFromYaw,
  sampleIsaAtmosphere,
  sampleTurbulence,
  selectNearestTourWaypoint,
  STD_BARO_INHG,
  wrapAngleRad,
} from '@scenes/three-cirrus-flight/simulation/flight-atmosphere';
import type { WeatherPreset } from '@scenes/three-cirrus-flight/types';
import {
  clampCPU,
  createGeoTransform,
  alpineMask,
  fallbackGeoElevation,
  fbm3CPU,
  fractCPU,
  hash21CPU,
  localOffsetToTileFrac,
  mixCPU,
  ALPINE_GEO,
  ridged3CPU,
  smoothstepCPU,
  tileToWorldBounds,
  vnoise2CPU,
  worldToTileFrac,
} from '@scenes/three-cirrus-flight/world/geo-math';
import { EARTH_CIRCUMFERENCE_M } from '@scenes/three-cirrus-flight/world/world-constants';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { createFlightDynamics } from '@scenes/three-cirrus-flight/simulation/flight-dynamics';
import { intersectsAlps } from '@scenes/three-cirrus-flight/world/tile-scheduler';

describe('Cirrus SR22T ISA atmosphere & flight math', () => {
  it('computes standard ISA sea-level and cruise-altitude density ratio and OAT', () => {
    const sea = sampleIsaAtmosphere(0);
    expect(sea.sigma).toBeCloseTo(1.0, 6);
    expect(sea.oatC).toBeCloseTo(15.0, 6);

    const fiveKm = sampleIsaAtmosphere(5000);
    const expectedOat5k = 15 - (5000 * METERS_TO_FEET * 1.98) / 1000;
    expect(fiveKm.oatC).toBeCloseTo(expectedOat5k, 6);
    expect(fiveKm.sigma).toBeGreaterThan(0.5);
    expect(fiveKm.sigma).toBeLessThan(0.7);

    const cruise = sampleIsaAtmosphere(CRUISE_ALTITUDE_METERS);
    expect(cruise.oatC).toBe(CRUISE_ISA_OAT_C);
    expect(cruise.sigma).toBeGreaterThan(0.2);
    expect(cruise.sigma).toBeLessThan(0.32);
  });

  it('is continuous across the 11 km tropopause, monotonic in density, and clamped at [0, 20000] m', () => {
    const below = sampleIsaAtmosphere(10_999.9);
    const at = sampleIsaAtmosphere(11_000);
    const above = sampleIsaAtmosphere(11_000.1);

    expect(below.sigma).toBeCloseTo(at.sigma, 4);
    expect(above.sigma).toBeCloseTo(at.sigma, 4);
    expect(above.oatC).toBe(CRUISE_ISA_OAT_C);

    let prevSigma = Number.POSITIVE_INFINITY;
    for (let alt = 0; alt <= 20_000; alt += 1000) {
      const { sigma } = sampleIsaAtmosphere(alt);
      expect(sigma).toBeLessThan(prevSigma);
      expect(sigma).toBeGreaterThan(0);
      prevSigma = sigma;
    }

    expect(sampleIsaAtmosphere(-500)).toEqual(sampleIsaAtmosphere(0));
    expect(sampleIsaAtmosphere(30_000)).toEqual(sampleIsaAtmosphere(20_000));
  });

  it('wraps angles into [-PI, PI] while preserving trig equivalence', () => {
    const samples = [-10 * Math.PI, -3.5 * Math.PI, -Math.PI, 0, Math.PI, 3.7 * Math.PI, 42.123];
    for (const angle of samples) {
      const wrapped = wrapAngleRad(angle);
      expect(wrapped).toBeGreaterThanOrEqual(-Math.PI);
      expect(wrapped).toBeLessThanOrEqual(Math.PI);
      expect(Math.sin(wrapped)).toBeCloseTo(Math.sin(angle), 10);
      expect(Math.cos(wrapped)).toBeCloseTo(Math.cos(angle), 10);
    }
  });

  it('converts Three.js yaw to compass heading in [0, 360)', () => {
    expect(headingDegFromYaw(0)).toBeCloseTo(0, 6);
    expect(headingDegFromYaw(-90 * DEG_TO_RAD)).toBeCloseTo(90, 6);
    expect(headingDegFromYaw(Math.PI)).toBeCloseTo(180, 6);
    expect(headingDegFromYaw(90 * DEG_TO_RAD)).toBeCloseTo(270, 6);
    expect(headingDegFromYaw(-360 * DEG_TO_RAD)).toBeCloseTo(0, 6);
  });

  it('preserves frame-rate independence in exponential damping', () => {
    expect(damp(10, 50, 4, 0)).toBe(10);

    const oneStep = damp(0, 100, 3.2, 0.2);
    const twoSteps = damp(damp(0, 100, 3.2, 0.1), 100, 3.2, 0.1);
    expect(twoSteps).toBeCloseTo(oneStep, 10);

    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
  });

  it('computes monotonic bounded throttle and weather turbulence scales', () => {
    const low = computeThrottleForTas(CRUISE_MIN_TAS_KT - 50);
    const min = computeThrottleForTas(CRUISE_MIN_TAS_KT);
    const mid = computeThrottleForTas(CRUISE_DEFAULT_TAS_KT);
    const max = computeThrottleForTas(CRUISE_MAX_TAS_KT);
    const high = computeThrottleForTas(CRUISE_MAX_TAS_KT + 100);

    expect(low).toBeGreaterThanOrEqual(0.24);
    expect(min).toBeLessThan(mid);
    expect(mid).toBeLessThan(max);
    expect(high).toBeLessThanOrEqual(1.0);

    const weatherOrder: readonly WeatherPreset[] = [
      'clear-alpine',
      'golden-cumulus',
      'overcast-rain',
      'thunderstorm',
      'imc-storm',
    ];
    for (let i = 1; i < weatherOrder.length; i += 1) {
      expect(getWeatherTurbulenceScale(weatherOrder[i]!)).toBeGreaterThan(
        getWeatherTurbulenceScale(weatherOrder[i - 1]!),
      );
    }

    for (let t = 0; t < 20; t += 0.37) {
      const sample = sampleTurbulence(t, 1.25);
      expect(sample).toBeGreaterThanOrEqual(-1.0);
      expect(sample).toBeLessThanOrEqual(1.0);
      expect(sampleTurbulence(t, 1.25)).toBe(sample);
    }
  });

  it('ranks circuit waypoints and preserves the original cruise at spawn', () => {
    // Standing right on waypoint 0 (< 1800 m) excludes it so autopilot picks a different leg.
    const wp0 = ALPINE_ROUTE[0]!;
    const nextIdx = selectNearestTourWaypoint(wp0.x, wp0.z, 0);
    expect(nextIdx).not.toBe(0);
    expect(nextIdx).toBeGreaterThanOrEqual(0);
    expect(nextIdx).toBeLessThan(ALPINE_ROUTE.length);

    const telemetry = createInitialTelemetry(0.78);
    const { sigma, oatC } = sampleIsaAtmosphere(CRUISE_ALTITUDE_METERS);
    expect(telemetry.iasKt).toBeCloseTo(CRUISE_DEFAULT_TAS_KT * Math.sqrt(sigma), 8);
    expect(telemetry.tasKt).toBe(CRUISE_DEFAULT_TAS_KT);
    expect(telemetry.oatC).toBe(oatC);
    expect(telemetry.baroInHg).toBe(STD_BARO_INHG);
    expect(telemetry.posX).toBe(SPAWN.x);
    expect(telemetry.posZ).toBe(SPAWN.z);
  });
});

describe('Cirrus geographic & Web Mercator tile math', () => {
  it('computes Web Mercator origin and latitude-scaled meter-to-normalized factor', () => {
    const equator = createGeoTransform(0, 0, 0, 0);
    expect(equator.normX0).toBeCloseTo(0.5, 12);
    expect(equator.normY0).toBeCloseTo(0.5, 12);
    expect(equator.cosLat).toBeCloseTo(1.0, 12);
    expect(equator.normPerMeter).toBeCloseTo(1 / EARTH_CIRCUMFERENCE_M, 15);

    const highLat = createGeoTransform(0, 0, 60, 0);
    expect(highLat.cosLat).toBeCloseTo(0.5, 10);
    expect(highLat.normPerMeter).toBeCloseTo(equator.normPerMeter * 2, 14);
    expect(highLat.normY0).toBeLessThan(0.5);
  });

  it('round-trips worldToTileFrac and tileToWorldBounds across zoom levels', () => {
    const zooms = [10, 12, 13];
    const geo = ALPINE_GEO;
    for (const z of zooms) {
      const centerTile = worldToTileFrac(geo, geo.worldCenterX, geo.worldCenterZ, z);
      const tx = Math.floor(centerTile.tx);
      const ty = Math.floor(centerTile.ty);
      const bounds = tileToWorldBounds(geo, z, tx, ty);

      expect(bounds.maxX).toBeGreaterThan(bounds.minX);
      expect(bounds.maxZ).toBeGreaterThan(bounds.minZ);
      expect(geo.worldCenterX).toBeGreaterThanOrEqual(bounds.minX);
      expect(geo.worldCenterX).toBeLessThanOrEqual(bounds.maxX);
      expect(geo.worldCenterZ).toBeGreaterThanOrEqual(bounds.minZ);
      expect(geo.worldCenterZ).toBeLessThanOrEqual(bounds.maxZ);

      const tl = worldToTileFrac(geo, bounds.minX, bounds.minZ, z);
      const br = worldToTileFrac(geo, bounds.maxX, bounds.maxZ, z);
      expect(tl.tx).toBeCloseTo(tx, 8);
      expect(tl.ty).toBeCloseTo(ty, 8);
      expect(br.tx).toBeCloseTo(tx + 1, 8);
      expect(br.ty).toBeCloseTo(ty + 1, 8);
    }
  });

  it('doubles tile coordinates and halves world tile extent for each +1 zoom level', () => {
    const geo = ALPINE_GEO;
    const z10 = localOffsetToTileFrac(geo, 4200, -1800, 10);
    const z11 = localOffsetToTileFrac(geo, 4200, -1800, 11);
    expect(z11.tx).toBeCloseTo(z10.tx * 2, 10);
    expect(z11.ty).toBeCloseTo(z10.ty * 2, 10);

    const b10 = tileToWorldBounds(geo, 10, Math.floor(z10.tx), Math.floor(z10.ty));
    const b11 = tileToWorldBounds(geo, 11, Math.floor(z11.tx), Math.floor(z11.ty));
    expect(b10.maxX - b10.minX).toBeCloseTo((b11.maxX - b11.minX) * 2, 6);
    expect(b10.maxZ - b10.minZ).toBeCloseTo((b11.maxZ - b11.minZ) * 2, 6);
  });

  it('maintains bounded deterministic CPU noise and interpolation primitives', () => {
    expect(clampCPU(-2, 0, 1)).toBe(0);
    expect(clampCPU(5, 0, 1)).toBe(1);
    expect(fractCPU(3.25)).toBeCloseTo(0.25, 10);
    expect(fractCPU(-0.25)).toBeCloseTo(0.75, 10);
    expect(mixCPU(10, 20, 0.25)).toBeCloseTo(12.5, 10);
    expect(smoothstepCPU(2, 6, 1)).toBe(0);
    expect(smoothstepCPU(2, 6, 4)).toBeCloseTo(0.5, 10);
    expect(smoothstepCPU(2, 6, 8)).toBe(1);

    for (let i = -3; i <= 3; i += 1) {
      const h = hash21CPU(i * 19, i * -31);
      const vn = vnoise2CPU(i * 1.7, i * -2.3);
      const fb = fbm3CPU(i * 0.6, i * 1.1);
      const rg = ridged3CPU(i * 0.6, i * 1.1);

      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      expect(vn).toBeGreaterThanOrEqual(0);
      expect(vn).toBeLessThanOrEqual(1);
      expect(fb).toBeGreaterThanOrEqual(0);
      expect(fb).toBeLessThanOrEqual(1);
      expect(rg).toBeGreaterThanOrEqual(0);
      expect(rg).toBeLessThanOrEqual(1);
    }

    // hash21CPU wraps integer cell coordinates with period 512.
    expect(hash21CPU(17, 42)).toBeCloseTo(hash21CPU(17 + 512, 42 - 512), 12);
  });

  it('keeps one continuous shoreline and no distant land in every heading', () => {
    const { x, z } = ALPS.worldCenter;
    expect(ALPS.geoCenter).toEqual({ lat: 46.58, lon: 7.98 });
    expect({ x, z }).toEqual({ x: 0, z: -12_000 });
    expect(SPAWN).toMatchObject({ x: 4200, z: 1800, yaw: 0.34 });
    expect(alpineMask(SPAWN.x, SPAWN.z)).toBe(1);
    expect(fallbackGeoElevation(x, z)).toBeGreaterThan(560);
    for (let a = 0; a < 360; a++) {
      const dx = Math.sin(a * DEG_TO_RAD),
        dz = Math.cos(a * DEG_TO_RAD);
      let previous = 1;
      let hasSlope = false;
      for (let d = 15_000; d <= 25_000; d += 125) {
        const value = alpineMask(x + d * dx, z + d * dz);
        if (value > previous || value < 0) throw new Error(`Non-monotone coast at ${a}°, ${d} m`);
        hasSlope ||= value > 0 && value < 1;
        previous = value;
      }
      expect(hasSlope).toBe(true);
      expect(previous).toBe(0);
      expect(alpineMask(x + 500_000 * dx, z + 500_000 * dz)).toBe(0);
      expect(intersectsAlps(x + 56_000 * dx, z + 56_000 * dz, 12_000)).toBe(false);
    }
  });
});

describe('Alpine flight envelope', () => {
  afterEach(() => vi.unstubAllGlobals());
  function flight() {
    vi.stubGlobal('window', new EventTarget());
    const sim = createFlightDynamics({
      domElement: new EventTarget() as HTMLElement,
      sampleElevation: (x, z) => 1800 * alpineMask(x, z),
    });
    const camera = new PerspectiveCamera(60, 1.77, 0.1, 500_000);
    let elapsed = 0;
    function step(autopilot: boolean) {
      elapsed += 0.08;
      return sim.update({
        dt: 0.08,
        elapsed,
        camera,
        cameraMode: 'chase',
        weather: 'clear-alpine',
        inCloud: 0,
        autopilot,
        flaps: 0,
      });
    }
    return { sim, step };
  }

  it('continuously circuits the home range on autopilot', () => {
    const { sim, step } = flight();
    try {
      const targets: string[] = [];
      let farthest = 0;
      for (let k = 0; k < 22_500; k++) {
        const t = step(true);
        if (targets.at(-1) !== t.activeWaypoint) targets.push(t.activeWaypoint);
        farthest = Math.max(
          farthest,
          Math.hypot(t.posX - ALPS.worldCenter.x, t.posZ - ALPS.worldCenter.z),
        );
      }
      const loop = ALPINE_ROUTE.map((wp) => wp.name);
      expect(targets.slice(0, 2 * loop.length)).toEqual([...loop, ...loop]);
      expect(farthest).toBeLessThan(18_000);
    } finally {
      sim.dispose();
    }
  });

  it('resets from manual flight without retargeting a nearer waypoint', () => {
    const { sim, step } = flight();
    try {
      sim.aircraftPosition.set(220_000, 12_000, 180_000);
      expect(step(false).region).toBe('open-ocean');
      sim.reset();
      expect(sim.getTelemetry()).toMatchObject({
        activeWaypoint: 'JUNGFRAU',
        weather: 'golden-cumulus',
        posX: 4200,
        posY: 12000,
        posZ: 1800,
        region: 'swiss-alps',
        tasKt: 213,
      });
      expect(sim.getTelemetry().headingDeg).toBeCloseTo(headingDegFromYaw(0.34));
      expect(step(true).activeWaypoint).toBe('JUNGFRAU');
    } finally {
      sim.dispose();
    }
  });

  it('allows continuous departure past the old 185 km turn and return by choice', () => {
    const { sim, step } = flight();
    try {
      const t = step(false);
      const heading = t.headingDeg;
      let previousRadius = 0;
      let largestDrift = 0;
      for (let k = 0; k < 48_000; k++) {
        step(false);
        const radius = Math.hypot(t.posX - SPAWN.x, t.posZ - SPAWN.z);
        if (radius < previousRadius || (k > 0 && radius - previousRadius > 9))
          throw new Error('Position discontinuity');
        previousRadius = radius;
        largestDrift = Math.max(largestDrift, Math.abs(t.headingDeg - heading));
      }
      expect(previousRadius).toBeGreaterThan(410_000);
      expect(largestDrift).toBeLessThan(4);
      expect(t.region).toBe('open-ocean');
      for (let k = 0; k < 54_000 && t.region !== 'swiss-alps'; k++) step(true);
      expect(t.region).toBe('swiss-alps');
      sim.reset();
      expect(sim.aircraftPosition.toArray()).toEqual([4200, 12_000, 1800]);
      expect(step(true).activeWaypoint).toBe('JUNGFRAU');
    } finally {
      sim.dispose();
    }
  });
});
