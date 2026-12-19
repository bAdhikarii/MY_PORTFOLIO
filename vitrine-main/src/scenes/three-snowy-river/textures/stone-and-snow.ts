import type { DisposableBag } from '@engine/core/disposable';
import {
  buildPBRFromPixelKernel,
  type ProceduralPBRMaps,
  tileableFbm,
  tileableValueNoise,
} from './kernel';

export function createCarvedGranitePBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(1024, 4.2, disposables, 2, 2, (u, v) => {
    const broad = tileableFbm(u, v, 6, 6, 4);
    const crystal = tileableValueNoise(u, v, 80, 80);
    const mica = tileableValueNoise(u + 0.17, v + 0.31, 160, 160);
    const pit = tileableFbm(u, v, 28, 28, 4);
    const crevice = 1 - Math.abs(tileableFbm(u, v, 12, 12, 3) * 2 - 1);
    const moss = Math.max(
      0,
      Math.min(
        1,
        (tileableFbm(u + 0.4, v + 0.2, 10, 10, 4) - 0.54) * 4.8 * (0.45 + 0.55 * crevice),
      ),
    );

    const stone = 60 + broad * 48 + (crystal - 0.5) * 32 + (mica > 0.86 ? 26 : 0) - (1 - pit) * 18;
    const r = stone * (1 - moss * 0.58) + 28 * moss * 0.58;
    const g = (stone + 3) * (1 - moss * 0.36) + 56 * moss * 0.58;
    const b = (stone + 6) * (1 - moss * 0.62) + 26 * moss * 0.58;
    const h = broad * 0.38 + pit * 0.36 + crystal * 0.18 + (1 - crevice ** 2.2) * 0.08;
    const rough = 0.72 + (1 - h) * 0.22 + moss * 0.12 - (mica > 0.88 ? 0.22 : 0);
    return [r, g, b, h, Math.max(0.15, Math.min(1, rough))];
  });
}

export function createShorelineRockPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(1024, 5.4, disposables, 3, 3, (u, v) => {
    const warpX = tileableFbm(u, v, 6, 6, 3) * 0.08;
    const warpY = tileableFbm(u + 0.4, v + 0.2, 6, 6, 3) * 0.08;
    const wu = (u + warpX + 1) % 1;
    const wv = (v + warpY + 1) % 1;

    const vertCrack = 1 - Math.abs(tileableFbm(wu, wv, 16, 6, 4) * 2 - 1);
    const horizStrata = 1 - Math.abs(tileableFbm(wu, wv, 6, 22, 4) * 2 - 1);
    const broadRelief = tileableFbm(wu, wv, 8, 8, 4);
    const microGrit = tileableFbm(u, v, 48, 48, 3);
    const fineSparkle = tileableValueNoise(u, v, 144, 144);
    const mossCrevice = Math.max(
      0,
      Math.min(1, (tileableFbm(u + 0.2, v + 0.5, 10, 10, 3) - 0.56) * 4.2),
    );

    const crackCrevice = Math.min(vertCrack ** 2.4, horizStrata ** 2.1);
    const h = crackCrevice * 0.42 + broadRelief * 0.32 + microGrit * 0.2 + fineSparkle * 0.06;

    const base = 22 + h * 58;
    const cool = 4 + microGrit * 8;
    const r = base * (1 - mossCrevice * 0.45) + 22 * mossCrevice * 0.45;
    const g = (base + cool * 0.55) * (1 - mossCrevice * 0.25) + 46 * mossCrevice * 0.45;
    const b = (base + cool) * (1 - mossCrevice * 0.5) + 22 * mossCrevice * 0.45;
    const rough = 0.52 + (1 - h) * 0.38 + mossCrevice * 0.14;
    return [r, g, b, h, Math.min(1, rough)];
  });
}

export function createSnowMicroPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(256, 2.6, disposables, 6, 6, (u, v) => {
    const windRipple = tileableFbm(u, v, 4, 10, 4);
    const drift = tileableFbm(u, v, 10, 10, 4);
    const grain = tileableFbm(u, v, 48, 48, 3);
    const crystal = tileableValueNoise(u, v, 192, 192);
    const sparkle = crystal > 0.925 ? 1 : 0;

    const lum = 214 + windRipple * 18 + drift * 14 + grain * 10 + sparkle * 18;
    const h = windRipple * 0.42 + drift * 0.32 + grain * 0.18 + crystal * 0.08;
    const rough = sparkle > 0 ? 0.11 : 0.74 + (1 - grain) * 0.2;
    return [lum * 0.96, lum * 0.99, Math.min(255, lum * 1.03), h, rough];
  });
}

export function createSoilStrataPBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(1024, 5.4, disposables, 1, 1, (u, v) => {
    const warp = (tileableFbm(u, v, 4, 4, 3) - 0.5) * 0.12;
    const strataWave = Math.sin((v + warp) * Math.PI * 10) * 0.5 + 0.5;
    const fineBand = Math.sin((v + warp * 1.4) * Math.PI * 28) * 0.5 + 0.5;
    const crumb = tileableFbm(u, v, 32, 32, 4);
    const grit = tileableValueNoise(u, v, 96, 96);
    const pebbleCell = tileableValueNoise(u * 1.3 + 0.17, v * 0.9 + 0.31, 18, 14);
    const pebbleMask = pebbleCell > 0.78 ? Math.min(1, (pebbleCell - 0.78) * 4.8) : 0;

    const shade =
      0.74 + strataWave * 0.22 + fineBand * 0.1 + (crumb - 0.5) * 0.28 + (grit - 0.5) * 0.12;
    const r = 108 * shade * (1 - pebbleMask * 0.18) + pebbleMask * 124;
    const g = 82 * shade * (1 - pebbleMask * 0.12) + pebbleMask * 116;
    const b = 62 * shade * (1 - pebbleMask * 0.05) + pebbleMask * 108;

    const h = Math.min(
      1,
      Math.max(0, 0.38 + crumb * 0.28 + strataWave * 0.12 + grit * 0.1 + pebbleMask * 0.28),
    );
    const rough = Math.min(0.98, Math.max(0.55, 0.92 - pebbleMask * 0.28 + (1 - crumb) * 0.08));
    return [r, g, b, h, rough];
  });
}

export function createClayTilePBR(disposables: DisposableBag): ProceduralPBRMaps {
  return buildPBRFromPixelKernel(512, 4.2, disposables, 4, 3, (u, v) => {
    const colPhase = (u * 12) % 1;
    const arch = Math.sin(colPhase * Math.PI);
    const trough = colPhase < 0.08 || colPhase > 0.92 ? 0.0 : 1.0;

    const rowPhase = (v * 8) % 1;
    const lapStep = rowPhase < 0.09 ? rowPhase / 0.09 : 1.0;
    const weather = tileableFbm(u, v, 12, 12, 3);
    const micro = tileableValueNoise(u, v, 64, 64);

    const lum =
      (0.34 + arch * 0.26 + weather * 0.16 + micro * 0.06) *
      (0.48 + 0.52 * lapStep) *
      (0.62 + 0.38 * trough);
    const r = lum * 88;
    const g = lum * 96;
    const b = lum * 112;
    const h = arch * 0.55 * trough + lapStep * 0.3 + weather * 0.15;
    const rough = 0.78 + (1 - arch) * 0.14 + (1 - weather) * 0.06;
    return [r, g, b, h, rough];
  });
}
