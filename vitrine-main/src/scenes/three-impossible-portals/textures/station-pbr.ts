import { buildPBR, clamp, type ThreePBRMaps, tileFbm, tileNoise } from './canvas-utils';

export function createPlatformConcretePBR(): ThreePBRMaps {
  return buildPBR(512, 2.5, 3.2, 3.2, (u, v) => {
    const gx = (u * 2) % 1;
    const gy = (v * 2) % 1;
    const isJoint = gx < 0.007 || gx > 0.993 || gy < 0.007 || gy > 0.993;

    const concrete = tileFbm(u, v, 7, 7, 5);
    const grime = tileFbm(u + 0.41, v + 0.17, 12, 12, 4);
    const wetNoise = tileFbm(u + 0.29, v + 0.61, 3, 3, 4);
    const grit = tileNoise(u, v, 128, 128);
    const crack = Math.abs(tileFbm(u * 1.4, v * 1.4, 8, 8, 4) - 0.5) < 0.009 && grime > 0.48;

    const pt = clamp((wetNoise - 0.52) * 5.6, 0, 1);
    const wet = pt * pt * (3 - 2 * pt);
    const dirt = grime < 0.36 ? 0.78 : 1.0;
    const shade =
      (68 + concrete * 34 + grit * 10) *
      dirt *
      (1 - wet * 0.4) *
      (isJoint ? 0.34 : crack ? 0.5 : 1.0);

    return {
      r: shade * 0.97,
      g: shade * 0.99,
      b: shade * 1.02,
      h: isJoint ? 0.08 : crack ? 0.2 : (0.5 + concrete * 0.32 + grit * 0.14) * (1 - wet * 0.8),
      rough: clamp(isJoint ? 0.94 : 0.84 - wet * 0.72 + (1 - concrete) * 0.1, 0.06, 0.95),
    };
  });
}

export function createRailwayBallastPBR(): ThreePBRMaps {
  return buildPBR(512, 3.8, 2.2, 6.2, (u, v) => {
    const sA = tileNoise(u, v, 72, 72);
    const sB = tileNoise(u + 0.37, v + 0.19, 144, 144);
    const patch = tileFbm(u, v, 8, 8, 4);
    const chip = Math.abs(sA - 0.5) * 2;
    const h = clamp(chip * 0.6 + sB * 0.32 + patch * 0.14, 0, 1);
    const damp = clamp((patch - 0.44) * 2.5, 0, 1);
    const tone = (34 + chip * 38 + sB * 20) * (1 - damp * 0.28);
    return {
      r: tone * 0.96,
      g: tone * 0.98,
      b: tone * 1.03,
      h,
      rough: clamp(0.86 - damp * 0.42, 0.32, 0.96),
    };
  });
}

export function createTactileYellowPBR(): ThreePBRMaps {
  return buildPBR(256, 3.2, 1, 22, (u, v) => {
    const border = u < 0.025 || u > 0.975 || v < 0.025 || v > 0.975;
    const dx = ((u * 5) % 1) - 0.5;
    const dy = ((v * 5) % 1) - 0.5;
    const d = Math.hypot(dx, dy);
    const stud = d < 0.3 ? Math.cos((d / 0.3) * Math.PI * 0.5) : 0;
    const wear = tileFbm(u, v, 6, 6, 4);
    const shade = (0.76 + wear * 0.22) * (border ? 0.45 : 1.0);
    return {
      r: 232 * shade,
      g: 184 * shade,
      b: 34 * shade,
      h: border ? 0.08 : 0.32 + stud * 0.65,
      rough: clamp(0.55 - stud * 0.22 + (1 - wear) * 0.22, 0.22, 0.88),
    };
  });
}

export function createCreosoteSleeperPBR(): ThreePBRMaps {
  return buildPBR(256, 2.8, 1, 1, (u, v) => {
    const grain = tileFbm(u, v, 3, 44, 4);
    const knot = tileFbm(u, v, 10, 10, 3);
    const split = Math.abs(tileFbm(u, v, 2, 18, 3) - 0.5) < 0.025 ? 0.4 : 1;
    const k = (0.55 + grain * 0.45) * split;
    return {
      r: 56 * k,
      g: 42 * k,
      b: 32 * k,
      h: grain * 0.72 + knot * 0.28,
      rough: clamp(0.84 - grain * 0.22, 0.5, 0.95),
    };
  });
}

export function createEmbankmentStrataPBR(): ThreePBRMaps {
  return buildPBR(512, 3.8, 3.2, 1.0, (u, v) => {
    const wave1 = (tileFbm(u, 0.25, 4, 2, 3) - 0.5) * 0.08;
    const wave2 = (tileFbm(u, 0.65, 5, 2, 3) - 0.5) * 0.11;
    const bandA = 0.24 + wave1;
    const bandB = 0.66 + wave2;
    const grit = tileFbm(u, v, 36, 36, 3);
    const cobble = tileNoise(u, v, 18, 12);
    const strata = tileFbm(u, v, 4, 28, 3);
    const crack = Math.abs(tileFbm(u, v, 10, 14, 3) - 0.5);

    if (v < bandA) {
      const k = grit * 0.7 + cobble * 0.3;
      return { r: 62 + k * 28, g: 64 + k * 28, b: 70 + k * 30, h: 0.45 + k * 0.45, rough: 0.92 };
    }
    if (v < bandB) {
      if (cobble > 0.78 && grit > 0.46) {
        return { r: 84 + grit * 26, g: 76 + grit * 24, b: 68 + grit * 22, h: 0.85, rough: 0.76 };
      }
      const s = strata * 0.6 + grit * 0.4;
      return { r: 72 + s * 32, g: 56 + s * 26, b: 42 + s * 20, h: 0.28 + s * 0.42, rough: 0.94 };
    }
    const fis = crack < 0.055 ? 0.52 : 1.0;
    const k = grit * 0.5 + strata * 0.5;
    return {
      r: (42 + k * 24) * fis,
      g: (46 + k * 26) * fis,
      b: (54 + k * 28) * fis,
      h: (0.35 + k * 0.45) * fis,
      rough: 0.88,
    };
  });
}

export function createWarmCedarPBR(): ThreePBRMaps {
  return buildPBR(512, 2.2, 2, 1, (u, v) => {
    const grain = tileFbm(u, v, 3, 56, 4);
    const rings = Math.sin((u * 14 + tileFbm(u, v, 4, 8, 3) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
    const k = 0.64 + grain * 0.24 + rings * 0.14;
    return {
      r: 158 * k,
      g: 102 * k,
      b: 58 * k,
      h: grain * 0.7 + rings * 0.3,
      rough: clamp(0.68 - rings * 0.14, 0.44, 0.86),
    };
  });
}

export function createCorrugatedZincPBR(): ThreePBRMaps {
  return buildPBR(512, 2.8, 4.5, 1.5, (u, v) => {
    const rib = Math.sin(u * Math.PI * 24) * 0.5 + 0.5;
    const weather = tileFbm(u, v, 5, 8, 4);
    const fine = tileFbm(u + 0.3, v + 0.2, 12, 12, 3);
    const rustMask = clamp((weather - 0.68) * 3.2, 0, 1);
    const base = 34 + rib * 20 + weather * 8 + fine * 5;
    return {
      r: base + rustMask * 16,
      g: base + 2 + rustMask * 5,
      b: base + 8 - rustMask * 4,
      h: rib * 0.88 + weather * 0.12,
      // Even rain-slicked dark galvanized sheen without blotchy bright specular camo patches!
      rough: clamp(0.42 - fine * 0.08 + rustMask * 0.16, 0.28, 0.68),
    };
  });
}

export function createTabbyFurPBR(): ThreePBRMaps {
  return buildPBR(512, 2.0, 2, 2, (u, v) => {
    const hair = tileFbm(u, v, 14, 72, 3);
    const wave = Math.sin((u * 9 + tileFbm(u, v, 4, 4, 2) * 1.4) * Math.PI * 2);
    const stripe = wave > 0.25 ? (wave - 0.25) / 0.75 : 0;
    const warm = 0.72 + hair * 0.28;
    return {
      r: clamp((216 - stripe * 68) * warm, 88, 240),
      g: clamp((134 - stripe * 58) * warm, 50, 170),
      b: clamp((68 - stripe * 36) * warm, 24, 102),
      h: hair * 0.75 + (1 - stripe) * 0.25,
      rough: clamp(0.84 + (1 - hair) * 0.12, 0.76, 0.96),
    };
  });
}

export function createTrainBodySidePBR(): ThreePBRMaps {
  return buildPBR(512, 2.2, 1, 1, (u, v) => {
    const brush = tileFbm(u, v, 64, 6, 3);
    const corr = Math.sin(v * Math.PI * 36) * 0.5 + 0.5;
    const isLowerRib = v > 0.62 && v < 0.88;
    const isUpperStripe = v > 0.12 && v < 0.2;
    const isMainStripe = v > 0.56 && v < 0.66;
    if (isUpperStripe || isMainStripe) {
      const k = 0.88 + brush * 0.12;
      return { r: 22 * k, g: 152 * k, b: 84 * k, h: 0.65, rough: 0.24 };
    }
    const base = 192 + brush * 24 + (isLowerRib ? (corr - 0.5) * 18 : 0);
    return {
      r: base,
      g: base + 4,
      b: base + 10,
      h: isLowerRib ? 0.35 + corr * 0.5 : 0.52 + brush * 0.15,
      rough: clamp(0.22 + (1 - brush) * 0.14, 0.16, 0.42),
    };
  });
}
