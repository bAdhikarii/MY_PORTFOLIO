export const ALPS = {
  worldCenter: { x: 0, z: -12_000 },
  geoCenter: { lat: 46.58, lon: 7.98 },
  icao: 'LSZS',
  shortLabel: 'Alps',
} as const;

export const SPAWN = { x: 4200, z: 1800, yaw: 0.34, flaps: 0 } as const;

// Leave space for a fully submerged shelf before the atlas edge.
const half = 26_000;
export const WORLD_ATLAS_BOUNDS = {
  minX: ALPS.worldCenter.x - half,
  maxX: ALPS.worldCenter.x + half,
  minZ: ALPS.worldCenter.z - half,
  maxZ: ALPS.worldCenter.z + half,
  sizeMeters: half * 2,
  centerX: ALPS.worldCenter.x,
  centerZ: ALPS.worldCenter.z,
} as const;

export const ALPINE_ROUTE = [
  { name: 'JUNGFRAU', x: 0, z: -12000 },
  { name: 'EAST', x: 4900, z: -17100 },
  { name: 'RIDGELINE', x: 9900, z: -22600 },
  { name: 'LAKE', x: 500, z: -23300 },
  { name: 'WEST', x: -9400, z: -20900 },
  { name: 'VALLEY', x: -7000, z: -9000 },
  { name: 'RIDGE', x: 5900, z: -1500 },
] as const;
