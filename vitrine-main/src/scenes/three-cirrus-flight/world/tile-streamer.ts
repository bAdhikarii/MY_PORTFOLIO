import { createFallbackColorTile, createFallbackDemTile, type GeoTransform } from './geo-math';
import {
  EOX_FALLBACK_IMAGERY_URL,
  ESRI_IMAGERY_URL,
  MAX_CONCURRENT_REQUESTS,
  TERRARIUM_DEM_URL,
  TILE_CACHE_MAX_ENTRIES,
  TILE_PX,
} from './world-constants';

export type ColorTileImage = ImageBitmap | HTMLCanvasElement;

class LruMap<K, V> {
  private readonly map = new Map<K, V>();
  private readonly maxSize: number;
  private readonly onEvict?: (val: V) => void;

  constructor(maxSize: number, onEvict?: (val: V) => void) {
    this.maxSize = maxSize;
    this.onEvict = onEvict;
  }

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val !== undefined) {
      this.map.delete(key);
      this.map.set(key, val);
    }
    return val;
  }

  peek(key: K): V | undefined {
    return this.map.get(key);
  }

  set(key: K, val: V): void {
    const prev = this.map.get(key);
    if (prev !== undefined) {
      this.map.delete(key);
      if (prev !== val) {
        this.onEvict?.(prev);
      }
    }
    this.map.set(key, val);
    while (this.map.size > this.maxSize) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldestVal = this.map.get(oldestKey);
      this.map.delete(oldestKey);
      if (oldestVal !== undefined) {
        this.onEvict?.(oldestVal);
      }
    }
  }

  clear(): void {
    if (this.onEvict) {
      for (const val of this.map.values()) {
        this.onEvict(val);
      }
    }
    this.map.clear();
  }
}

function closeColorTileImage(img: ColorTileImage): void {
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
    img.close();
  }
}

export class RealEarthTileLoader {
  private readonly abortController = new AbortController();
  private readonly demCache = new LruMap<string, Float32Array>(TILE_CACHE_MAX_ENTRIES);
  private readonly colorCache = new LruMap<string, ColorTileImage>(
    TILE_CACHE_MAX_ENTRIES,
    closeColorTileImage,
  );
  private readonly inFlightDem = new Map<string, Promise<Float32Array | null>>();
  private readonly inFlightColor = new Map<string, Promise<ColorTileImage | null>>();

  private readonly queue: Array<{ run: () => void; cancel: () => void }> = [];
  private activeRequests = 0;
  private disposed = false;

  private readonly demScratchCanvas: HTMLCanvasElement;
  private readonly demScratchCtx: CanvasRenderingContext2D | null;

  private hotDemZ0 = -1;
  private hotDemX0 = -1;
  private hotDemY0 = -1;
  private hotDemTile0: Float32Array | undefined;
  private hotDemZ1 = -1;
  private hotDemX1 = -1;
  private hotDemY1 = -1;
  private hotDemTile1: Float32Array | undefined;

  public realTilesLoaded = 0;
  public failedTiles = 0;

  constructor() {
    this.demScratchCanvas = document.createElement('canvas');
    this.demScratchCanvas.width = TILE_PX;
    this.demScratchCanvas.height = TILE_PX;
    this.demScratchCtx = this.demScratchCanvas.getContext('2d', { willReadFrequently: true });
  }

  private invalidateHotDemRegs(): void {
    this.hotDemZ0 = -1;
    this.hotDemTile0 = undefined;
    this.hotDemZ1 = -1;
    this.hotDemTile1 = undefined;
  }

  getDemCached(z: number, x: number, y: number): Float32Array | undefined {
    return this.demCache.get(`${z}/${x}/${y}`);
  }

  peekDemCached(z: number, x: number, y: number): Float32Array | undefined {
    if (z === this.hotDemZ0 && x === this.hotDemX0 && y === this.hotDemY0) {
      return this.hotDemTile0;
    }
    if (z === this.hotDemZ1 && x === this.hotDemX1 && y === this.hotDemY1) {
      return this.hotDemTile1;
    }
    const tile = this.demCache.peek(`${z}/${x}/${y}`);
    if (tile !== undefined) {
      this.hotDemZ1 = this.hotDemZ0;
      this.hotDemX1 = this.hotDemX0;
      this.hotDemY1 = this.hotDemY0;
      this.hotDemTile1 = this.hotDemTile0;
      this.hotDemZ0 = z;
      this.hotDemX0 = x;
      this.hotDemY0 = y;
      this.hotDemTile0 = tile;
    }
    return tile;
  }

  getColorCached(z: number, x: number, y: number): ColorTileImage | undefined {
    return this.colorCache.get(`${z}/${x}/${y}`);
  }

  peekColorCached(z: number, x: number, y: number): ColorTileImage | undefined {
    return this.colorCache.peek(`${z}/${x}/${y}`);
  }

  /** Flushes queued-not-yet-started requests to prioritize the new detail window on reset. */
  clearPendingQueue(): void {
    while (this.queue.length > 0) {
      const item = this.queue.shift();
      item?.cancel();
    }
  }

  private schedule<T>(task: () => Promise<T>): Promise<T | null> {
    return new Promise<T | null>((resolve) => {
      const run = () => {
        if (this.disposed) {
          resolve(null);
          return;
        }
        this.activeRequests++;
        task()
          .then(
            (val) => resolve(val),
            () => resolve(null),
          )
          .finally(() => {
            this.activeRequests--;
            const next = this.queue.shift();
            if (next) next.run();
          });
      };
      const cancel = () => {
        resolve(null);
      };
      if (this.activeRequests < MAX_CONCURRENT_REQUESTS) {
        run();
      } else {
        this.queue.push({ run, cancel });
      }
    });
  }

  private async fetchBitmapWithTimeout(url: string, timeoutMs: number): Promise<ImageBitmap> {
    const reqAbort = new AbortController();
    const onParentAbort = () => reqAbort.abort();
    this.abortController.signal.addEventListener('abort', onParentAbort, { once: true });
    const timer = window.setTimeout(() => reqAbort.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        signal: reqAbort.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} for ${url}`);
      }
      const blob = await response.blob();
      if (this.disposed || reqAbort.signal.aborted) {
        throw new Error('Aborted');
      }
      return await createImageBitmap(blob, {
        imageOrientation: 'from-image',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
    } finally {
      window.clearTimeout(timer);
      this.abortController.signal.removeEventListener('abort', onParentAbort);
    }
  }

  loadDemTile(
    geo: GeoTransform,
    z: number,
    x: number,
    y: number,
    timeoutMs: number,
  ): Promise<Float32Array | null> {
    const key = `${z}/${x}/${y}`;
    const cached = this.demCache.get(key);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlightDem.get(key);
    if (existing) return existing;

    const promise = this.schedule(async () => {
      try {
        const bitmap = await this.fetchBitmapWithTimeout(TERRARIUM_DEM_URL(z, x, y), timeoutMs);
        try {
          if (this.disposed) {
            return null;
          }
          const ctx = this.demScratchCtx;
          if (!ctx) {
            throw new Error('Missing 2D scratch context');
          }
          ctx.clearRect(0, 0, TILE_PX, TILE_PX);
          ctx.drawImage(bitmap, 0, 0, TILE_PX, TILE_PX);
          const rgba = ctx.getImageData(0, 0, TILE_PX, TILE_PX).data;
          const heights = new Float32Array(TILE_PX * TILE_PX);
          for (let i = 0, p = 0; i < heights.length; i++, p += 4) {
            const r = rgba[p] ?? 128;
            const g = rgba[p + 1] ?? 0;
            const b = rgba[p + 2] ?? 0;
            heights[i] = r * 256.0 + g + b * (1.0 / 256.0) - 32_768.0;
          }
          this.realTilesLoaded++;
          this.demCache.set(key, heights);
          this.invalidateHotDemRegs();
          return heights;
        } finally {
          bitmap.close();
        }
      } catch {
        if (!this.disposed) {
          this.failedTiles++;
        }
        const fallback = createFallbackDemTile(geo, z, x, y);
        this.demCache.set(key, fallback);
        this.invalidateHotDemRegs();
        return fallback;
      }
    }).finally(() => {
      this.inFlightDem.delete(key);
    });

    this.inFlightDem.set(key, promise);
    return promise;
  }

  loadColorTile(
    geo: GeoTransform,
    z: number,
    x: number,
    y: number,
    timeoutMs: number,
  ): Promise<ColorTileImage | null> {
    const key = `${z}/${x}/${y}`;
    const cached = this.colorCache.get(key);
    if (cached) return Promise.resolve(cached);

    const existing = this.inFlightColor.get(key);
    if (existing) return existing;

    const promise = this.schedule(async () => {
      try {
        const bitmap = await this.fetchBitmapWithTimeout(ESRI_IMAGERY_URL(z, x, y), timeoutMs);
        if (this.disposed) {
          bitmap.close();
          return null;
        }
        this.realTilesLoaded++;
        this.colorCache.set(key, bitmap);
        return bitmap;
      } catch {
        if (!this.disposed) {
          try {
            const fallbackBitmap = await this.fetchBitmapWithTimeout(
              EOX_FALLBACK_IMAGERY_URL(z, x, y),
              timeoutMs,
            );
            if (this.disposed) {
              fallbackBitmap.close();
              return null;
            }
            this.realTilesLoaded++;
            this.colorCache.set(key, fallbackBitmap);
            return fallbackBitmap;
          } catch {
            // Fall through to procedural offline fallback
          }
        }
        if (!this.disposed) {
          this.failedTiles++;
        }
        const fallback = createFallbackColorTile(geo, z, x, y);
        this.colorCache.set(key, fallback);
        return fallback;
      }
    }).finally(() => {
      this.inFlightColor.delete(key);
    });

    this.inFlightColor.set(key, promise);
    return promise;
  }

  dispose(): void {
    this.disposed = true;
    this.abortController.abort();
    this.clearPendingQueue();
    this.inFlightDem.clear();
    this.inFlightColor.clear();
    this.demCache.clear();
    this.colorCache.clear();
    this.invalidateHotDemRegs();
    this.demScratchCanvas.width = 1;
    this.demScratchCanvas.height = 1;
  }
}
