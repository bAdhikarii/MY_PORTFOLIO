import {
  clampCPU,
  ALPINE_GEO,
  smoothstepCPU,
  tileToWorldBounds,
  worldToTileFrac,
  type AlpineMask,
  type AtlasRect,
  type GeoTransform,
} from './geo-math';
import type { RealEarthTileLoader } from './tile-streamer';
import { BASE_ZOOM, POLISH_ZOOM, MID_ZOOM, DETAIL_ZOOM, OPEN_OCEAN_BED_Y } from './world-constants';

export interface ReusableMaskCanvases {
  readonly mask256Canvas: HTMLCanvasElement;
  readonly mask256Ctx: CanvasRenderingContext2D | null;
  readonly mask256Img: ImageData | null;
}

export function createReusableMaskCanvases(): ReusableMaskCanvases {
  const mask256Canvas = document.createElement('canvas');
  mask256Canvas.width = 256;
  mask256Canvas.height = 256;
  const mask256Ctx = mask256Canvas.getContext('2d');
  const mask256Img = mask256Ctx ? mask256Ctx.createImageData(256, 256) : null;

  return {
    mask256Canvas,
    mask256Ctx,
    mask256Img,
  };
}

function drawRegionTilesToCanvas(
  ctx: CanvasRenderingContext2D,
  canvasSize: number,
  rect: AtlasRect,
  geo: GeoTransform,
  loader: RealEarthTileLoader,
  zoomsAscending: readonly number[],
): void {
  const spanX = rect.maxX - rect.minX;
  const spanZ = rect.maxZ - rect.minZ;
  const pxPerMeterX = canvasSize / spanX;
  const pxPerMeterZ = canvasSize / spanZ;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  for (const z of zoomsAscending) {
    const tl = worldToTileFrac(geo, rect.minX, rect.minZ, z);
    const br = worldToTileFrac(geo, rect.maxX, rect.maxZ, z);
    const minTx = Math.floor(Math.min(tl.tx, br.tx));
    const maxTx = Math.floor(Math.max(tl.tx, br.tx));
    const minTy = Math.floor(Math.min(tl.ty, br.ty));
    const maxTy = Math.floor(Math.max(tl.ty, br.ty));

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const img = loader.peekColorCached(z, tx, ty);
        if (!img) continue;
        const tb = tileToWorldBounds(geo, z, tx, ty);
        const dx = (tb.minX - rect.minX) * pxPerMeterX;
        const dy = (tb.minZ - rect.minZ) * pxPerMeterZ;
        const dw = (tb.maxX - tb.minX) * pxPerMeterX;
        const dh = (tb.maxZ - tb.minZ) * pxPerMeterZ;
        ctx.drawImage(img, dx - 0.35, dy - 0.35, dw + 0.7, dh + 0.7);
      }
    }
  }
}

export function compositeColorAtlas(
  targetCanvas: HTMLCanvasElement,
  scratchCanvas: HTMLCanvasElement,
  masks: ReusableMaskCanvases,
  rect: AtlasRect,
  loader: RealEarthTileLoader,
  maskLut: AlpineMask,
  demHeights: Float32Array,
  demSize: number,
  includeHiResZooms: boolean,
): void {
  const size = targetCanvas.width;
  const ctx = targetCanvas.getContext('2d');
  const sCtx = scratchCanvas.getContext('2d');
  if (!ctx || !sCtx) return;

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1.0;
  ctx.fillStyle = '#09233c';
  ctx.fillRect(0, 0, size, size);

  const spanX = rect.maxX - rect.minX;
  const spanZ = rect.maxZ - rect.minZ;

  const shCtx = masks.mask256Ctx;
  const shImg = masks.mask256Img;
  if (shCtx && shImg) {
    const shoalRes = 256;
    const sd = shImg.data;
    for (let py = 0; py < shoalRes; py++) {
      const demY = Math.min(Math.floor(((py + 0.5) / shoalRes) * demSize), demSize - 1);
      for (let px = 0; px < shoalRes; px++) {
        const demX = Math.min(Math.floor(((px + 0.5) / shoalRes) * demSize), demSize - 1);
        const h = demHeights[demY * demSize + demX] ?? OPEN_OCEAN_BED_Y;
        const shoal = smoothstepCPU(-18.0, -0.5, h) * (1.0 - smoothstepCPU(-0.5, 6.0, h));
        const idx = (py * shoalRes + px) * 4;
        sd[idx] = 24;
        sd[idx + 1] = 104;
        sd[idx + 2] = 122;
        sd[idx + 3] = clampCPU(Math.round(shoal * 195), 0, 255);
      }
    }
    shCtx.putImageData(shImg, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(masks.mask256Canvas, 0, 0, size, size);
  }

  sCtx.globalCompositeOperation = 'source-over';
  sCtx.clearRect(0, 0, size, size);
  const zooms = includeHiResZooms
    ? [BASE_ZOOM, POLISH_ZOOM, MID_ZOOM, DETAIL_ZOOM]
    : [BASE_ZOOM, POLISH_ZOOM, MID_ZOOM];
  drawRegionTilesToCanvas(sCtx, size, rect, ALPINE_GEO, loader, zooms);
  const mCtx = masks.mask256Ctx;
  const mImg = masks.mask256Img;
  if (mCtx && mImg) {
    const maskRes = 256;
    const md = mImg.data;
    for (let py = 0; py < maskRes; py++) {
      const v = (py + 0.5) / maskRes;
      const wz = rect.minZ + v * spanZ;
      const demY = Math.min(Math.floor(v * demSize), demSize - 1);
      for (let px = 0; px < maskRes; px++) {
        const u = (px + 0.5) / maskRes;
        const wx = rect.minX + u * spanX;
        const masksAt = maskLut.sample(wx, wz);
        let w = smoothstepCPU(0.02, 0.19, masksAt);
        const demX = Math.min(Math.floor(u * demSize), demSize - 1);
        const h = demHeights[demY * demSize + demX] ?? OPEN_OCEAN_BED_Y;
        w *= smoothstepCPU(-6.5, 0.2, h);
        const idx = (py * maskRes + px) * 4;
        md[idx] = 255;
        md[idx + 1] = 255;
        md[idx + 2] = 255;
        md[idx + 3] = clampCPU(Math.round(w * 255), 0, 255);
      }
    }
    mCtx.putImageData(mImg, 0, 0);

    sCtx.globalCompositeOperation = 'destination-in';
    sCtx.imageSmoothingEnabled = true;
    sCtx.drawImage(masks.mask256Canvas, 0, 0, size, size);
    sCtx.globalCompositeOperation = 'source-over';
  }

  ctx.drawImage(scratchCanvas, 0, 0, size, size, 0, 0, size, size);
}
