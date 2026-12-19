import type { DisposableBag } from '@engine/core/disposable';
import {
  buildPBRFromPixelKernel,
  hash2,
  type ProceduralPBRMaps,
  tileableFbm,
  tileableValueNoise,
} from './kernel';

export function createCedarPlankPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(1024, 4.0, disposables, 2, 2, (u, v) => {
    const planks = 7;
    const plankF = v * planks;
    const plankIdx = Math.floor(plankF);
    const plankLocalV = plankF - plankIdx;

    const edgeDist = Math.min(plankLocalV, 1 - plankLocalV);
    const seamMask = Math.min(1, edgeDist / 0.044);
    const bevel = Math.min(1, edgeDist / 0.09);

    const offsetU = (u + plankIdx * 0.31) % 1;
    const buttU = (offsetU * 2) % 1;
    const buttDist = Math.min(buttU, 1 - buttU);
    const buttSeam = Math.min(1, buttDist / 0.008);

    const knotU = 0.25 + hash2(plankIdx, 4.1) * 0.5;
    const knotV = 0.35 + hash2(plankIdx, 9.7) * 0.3;
    const kDist = Math.hypot((offsetU - knotU) * 3.8, (plankLocalV - knotV) * 1.15);
    const knotRing = Math.exp(-kDist * 4.5) * 0.45;

    const macroWarp = tileableFbm(offsetU, v, 4, 16, 4);
    const fineGrain = tileableFbm(offsetU, v, 8, 112, 4);
    const microPore = tileableValueNoise(offsetU, v, 36, 224);
    const ring =
      Math.sin((plankLocalV * 7.2 + macroWarp * 5.6 + knotRing * 4.0) * Math.PI * 2) * 0.5 + 0.5;

    const plankTint = 0.76 + hash2(plankIdx, 13.7) * 0.38;
    const fiber =
      (fineGrain * 0.6 + ring * 0.3 + microPore * 0.1) * plankTint * (1 - knotRing * 0.48);
    const seamFactor = seamMask * buttSeam;

    const r = (40 + fiber * 54) * (0.14 + 0.86 * seamFactor);
    const g = (29 + fiber * 38) * (0.14 + 0.86 * seamFactor);
    const b = (21 + fiber * 26) * (0.14 + 0.86 * seamFactor);

    const h =
      seamFactor * (0.2 + bevel * 0.3 + fineGrain * 0.38 + microPore * 0.12) - knotRing * 0.12;
    const rough = 0.4 + (1 - seamFactor) * 0.48 + (1 - fiber) * 0.26;
    return [r, g, b, Math.max(0, h), rough];
  });
}

export function createPierTimberPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(1024, 4.4, disposables, 1, 1, (u, v) => {
    const warp = tileableFbm(u, v, 4, 16, 4);
    const grain = tileableFbm(u, v, 8, 96, 4);
    const micro = tileableValueNoise(u, v, 32, 192);
    const cracks = 1 - Math.abs(tileableFbm(u, v, 4, 48, 4) * 2 - 1);
    const split = cracks ** 3.6;

    const kDist = Math.hypot((u - 0.62) * 5.2, (v - 0.38) * 1.4);
    const knot = Math.exp(-kDist * 4.2) * 0.42;

    const ring = Math.sin((u * 14 + warp * 6.5 + knot * 5.0) * Math.PI * 2) * 0.5 + 0.5;
    const fiber = (grain * 0.58 + ring * 0.3 + micro * 0.12) * (1 - knot * 0.52);
    const dampShadow = 0.42 + 0.58 * (1 - split * 0.72);

    const r = (56 + fiber * 54) * dampShadow;
    const g = (45 + fiber * 42) * dampShadow;
    const b = (34 + fiber * 31) * dampShadow;
    const h = (0.3 + fiber * 0.7) * (1 - split * 0.62) - knot * 0.14;
    const rough = 0.58 + split * 0.32 + (1 - fiber) * 0.18;
    return [r, g, b, Math.max(0, h), rough];
  });
}

export function createSpruceNeedlePBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(1024, 4.4, disposables, 2, 3, (u, v) => {
    const distCenter = Math.abs(u - 0.5) * 2;
    const chevronA = v * 46.0 - distCenter * 15.0;
    const chevronB = v * 84.0 - distCenter * 24.0 + 0.37;
    const needleWave =
      (Math.sin(chevronA * Math.PI * 2) * 0.5 + 0.5) * 0.62 +
      (Math.sin(chevronB * Math.PI * 2) * 0.5 + 0.5) * 0.38;
    const fineNeedle = tileableFbm(u, v, 48, 96, 4);
    const frostTip = Math.max(
      0,
      (distCenter - 0.56) * 2.2 * (tileableValueNoise(u, v, 96, 128) > 0.62 ? 1 : 0),
    );
    const stemMask = distCenter < 0.055 ? 1 : 0;

    const h = stemMask > 0 ? 0.78 : needleWave * 0.68 + fineNeedle * 0.32;
    const r = stemMask > 0 ? 36 : 9 + h * 17 + frostTip * 54;
    const g = stemMask > 0 ? 27 : 23 + h * 37 + frostTip * 64;
    const b = stemMask > 0 ? 20 : 18 + h * 28 + frostTip * 72;
    const rough = Math.max(0.28, 0.78 + (1 - h) * 0.18 - frostTip * 0.32);
    return [r, g, b, h, rough];
  });
}

export function createWovenBambooPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(256, 2.8, disposables, 2, 2, (u, v) => {
    const scaleX = 20;
    const scaleY = 20;
    const gx = u * scaleX;
    const gy = v * scaleY;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;

    const phase = (((ix + iy) % 4) + 4) % 4;
    const horizontal = phase < 2;
    const along = horizontal ? fx : fy;
    const across = horizontal ? fy : fx;

    const arch = Math.sin(along * Math.PI);
    const slatEdge = Math.sin(across * Math.PI) ** 0.4;
    const h = 0.32 + 0.68 * arch * slatEdge;
    const fiber = tileableFbm(u, v, 32, 32, 3) * 0.16;
    const patina = tileableFbm(u + 0.2, v + 0.4, 5, 5, 3);

    const shade = (0.48 + h * 0.38 + (horizontal ? 0.03 : -0.02) + fiber) * (0.8 + patina * 0.3);
    const r = 44 * shade;
    const g = 35 * shade;
    const b = 27 * shade;
    const rough = 0.84 + (1 - h) * 0.14;
    return [r, g, b, h, rough];
  });
}

export function createStrawCloakPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(256, 4.5, disposables, 3, 2, (u, v) => {
    const tiers = 6;
    const tierF = v * tiers;
    const tierFrac = tierF - Math.floor(tierF);
    const overhangShadow = tierFrac < 0.16 ? 0.34 + (tierFrac / 0.16) * 0.66 : 1.0;

    const strand = tileableFbm(u, v, 68, 8, 4);
    const fineReed = tileableValueNoise(u, v, 136, 16);
    const fiber = strand * 0.64 + fineReed * 0.36;

    const r = (68 + fiber * 58) * overhangShadow;
    const g = (50 + fiber * 42) * overhangShadow;
    const b = (32 + fiber * 24) * overhangShadow;
    const h = fiber * overhangShadow;
    const rough = 0.86 + (1 - fiber) * 0.12;
    return [r, g, b, h, rough];
  });
}

export function createPineBarkPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(256, 5.2, disposables, 2, 4, (u, v) => {
    const plates = 1 - Math.abs(tileableFbm(u, v, 14, 6, 4) * 2 - 1);
    const grain = tileableFbm(u, v, 28, 18, 3);
    const micro = tileableValueNoise(u, v, 64, 64);
    const h = plates ** 1.45 * 0.62 + grain * 0.28 + micro * 0.1;

    const r = 38 + h * 46;
    const g = 29 + h * 34;
    const b = 22 + h * 24;
    const rough = 0.8 + (1 - h) * 0.16;
    return [r, g, b, h, rough];
  });
}

export function createBambooCulmPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(256, 2.2, disposables, 1, 6, (u, v) => {
    const vFrac = v % 1;
    const nodeDist = Math.min(vFrac, 1 - vFrac);
    const nodeRing = nodeDist < 0.045 ? 1 - nodeDist / 0.045 : 0;
    const fiber = tileableFbm(u, v, 48, 6, 3);
    const speckle = tileableValueNoise(u, v, 32, 32);

    const r = (48 + fiber * 28 - nodeRing * 16) * (0.9 + speckle * 0.15);
    const g = (76 + fiber * 38 - nodeRing * 22) * (0.9 + speckle * 0.15);
    const b = (42 + fiber * 22 - nodeRing * 12) * (0.9 + speckle * 0.15);
    const h = 0.45 + fiber * 0.25 + nodeRing * 0.3;
    const rough = 0.36 + nodeRing * 0.24 + (1 - fiber) * 0.14;
    return [r, g, b, h, rough];
  });
}
