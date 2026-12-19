export const EARTH_CIRCUMFERENCE_M = 40_075_016.685_578_49;
export const DEG2RAD = Math.PI / 180;
export const TILE_PX = 256;

export const TERRARIUM_DEM_URL = (z: number, x: number, y: number): string =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

export const ESRI_IMAGERY_URL = (z: number, x: number, y: number): string =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export const EOX_FALLBACK_IMAGERY_URL = (z: number, x: number, y: number): string =>
  `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2021_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`;

export const BASE_DEM_SIZE = 1024;
export const BASE_COLOR_SIZE = 2048;
export const DETAIL_DEM_SIZE = 1536;
export const DETAIL_COLOR_SIZE = 4096;
export const DETAIL_WINDOW_METERS = 22_000;
export const DETAIL_FORWARD_BIAS_M = 5_600;
export const DETAIL_RECENTER_THRESHOLD_M = 3_600;
export const DETAIL_SNAP_METERS = 500;
export const DETAIL_DEM_ROWS_PER_STEP = 256;

export const MAX_CONCURRENT_REQUESTS = 24;
export const TILE_CACHE_MAX_ENTRIES = 480;
export const BASE_FETCH_TIMEOUT_MS = 6_000;
export const DETAIL_FETCH_TIMEOUT_MS = 6_500;
export const READY_RACE_TIMEOUT_MS = 2_400;

export const CLIPMAP_NUM_RINGS = 8;
export const CLIPMAP_HALF_CELLS = 72;
export const CLIPMAP_HOLE_HALF = 36;
export const CLIPMAP_BASE_CELL = 18.5;
export const CLIPMAP_FORWARD_BIAS_M = 5_000;

export const OCEAN_RADIUS = 325_000;
export const OPEN_OCEAN_BED_Y = -46;
export const BASE_ZOOM = 10;
export const POLISH_ZOOM = 11;
export const MID_ZOOM = 12;
export const DETAIL_ZOOM = 13;
export const BASE_ELEVATION_LEVELS = [BASE_ZOOM] as const;
export const DETAIL_ELEVATION_LEVELS = [DETAIL_ZOOM, MID_ZOOM, BASE_ZOOM] as const;
