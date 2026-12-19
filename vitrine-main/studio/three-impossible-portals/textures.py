"""Seamless 512x512 WebP PBR texture synthesis for `three-impossible-portals`."""

from __future__ import annotations

import math
import os

import numpy as np
from _shared.materials import save_rgb_webp_float


def tile_noise_np(size: int, freq_x: int, freq_y: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    grid = rng.random((freq_y, freq_x), dtype=np.float32)
    u = np.linspace(0, freq_x, size, endpoint=False, dtype=np.float32)
    v = np.linspace(0, freq_y, size, endpoint=False, dtype=np.float32)
    ix = np.floor(u).astype(np.int32)
    iy = np.floor(v).astype(np.int32)
    fx = u - ix
    fy = v - iy
    sx = fx * fx * (3.0 - 2.0 * fx)
    sy = fy * fy * (3.0 - 2.0 * fy)
    ix0 = ix % freq_x
    ix1 = (ix + 1) % freq_x
    iy0 = iy % freq_y
    iy1 = (iy + 1) % freq_y
    a = grid[np.ix_(iy0, ix0)]
    b = grid[np.ix_(iy0, ix1)]
    c = grid[np.ix_(iy1, ix0)]
    d = grid[np.ix_(iy1, ix1)]
    return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + c * (1 - sx) * sy + d * sx * sy


def tile_fbm_np(size: int, fx: int, fy: int, seed: int, octaves: int = 4) -> np.ndarray:
    out = np.zeros((size, size), dtype=np.float32)
    amp, norm = 0.5, 0.0
    for o in range(octaves):
        out += tile_noise_np(size, fx * (2**o), fy * (2**o), seed + o * 137) * amp
        norm += amp
        amp *= 0.5
    return out / norm


def height_to_normal(h: np.ndarray, strength: float) -> np.ndarray:
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack(
        (nx * inv_len * 0.5 + 0.5, ny * inv_len * 0.5 + 0.5, nz * inv_len * 0.5 + 0.5),
        axis=-1,
    )


def generate_webp_pbr_sets(tex_dir: str) -> None:
    """Synthesize 5 seamless 512x512 WebP PBR texture sets (color, normal, arm)."""
    size = 512
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size

    # 1. Weathered Japanese Station Concrete
    n1 = tile_fbm_np(size, 6, 6, 101, 4)
    n2 = tile_fbm_np(size, 24, 24, 202, 3)
    crack = np.abs(tile_fbm_np(size, 5, 5, 303, 4) - 0.5)
    crack_mask = np.clip((0.022 - crack) / 0.022, 0.0, 1.0) ** 1.5
    pitting = np.clip((0.26 - tile_noise_np(size, 64, 64, 404)) / 0.26, 0.0, 1.0)
    h = n1 * 0.45 + n2 * 0.35 - crack_mask * 0.55 - pitting * 0.22
    base = 0.44 + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.08 - crack_mask * 0.18 - pitting * 0.06
    col = np.stack((base * 0.96, base * 0.98, base * 1.03), axis=-1)
    ao = np.clip(0.86 + n1 * 0.14 - crack_mask * 0.42 - pitting * 0.14, 0.25, 1.0)
    rough = np.clip(0.68 + n2 * 0.24 - (1.0 - n1) * 0.16 + crack_mask * 0.2, 0.32, 0.96)
    arm = np.stack((ao, rough, np.full_like(ao, 0.03)), axis=-1)
    save_rgb_webp_float(col, os.path.join(tex_dir, "concrete", "color.webp"), 84)
    save_rgb_webp_float(
        height_to_normal(h, 2.8), os.path.join(tex_dir, "concrete", "normal.webp"), 88
    )
    save_rgb_webp_float(arm, os.path.join(tex_dir, "concrete", "arm.webp"), 84)

    # 2. Aged Japanese Sugi Cedar Canopy Timber
    grain = np.sin((xx * 34.0 + tile_fbm_np(size, 4, 16, 505, 4) * 3.8) * math.tau) * 0.5 + 0.5
    plank = np.abs(((xx * 6.0) % 1.0) - 0.5)
    seam = np.clip((plank - 0.475) / 0.025, 0.0, 1.0)
    var = tile_fbm_np(size, 6, 4, 606, 3)
    h = grain * 0.4 + var * 0.25 - seam * 0.65
    col = np.stack(
        (
            0.34 + grain * 0.13 + (var - 0.5) * 0.09 - seam * 0.20,
            0.21 + grain * 0.08 + (var - 0.5) * 0.06 - seam * 0.14,
            0.12 + grain * 0.05 + (var - 0.5) * 0.04 - seam * 0.09,
        ),
        axis=-1,
    )
    ao = np.clip(0.88 + grain * 0.12 - seam * 0.52, 0.25, 1.0)
    rough = np.clip(0.58 + (1.0 - grain) * 0.24 + seam * 0.2, 0.35, 0.95)
    arm = np.stack((ao, rough, np.full_like(ao, 0.02)), axis=-1)
    save_rgb_webp_float(col, os.path.join(tex_dir, "cedar", "color.webp"), 84)
    save_rgb_webp_float(height_to_normal(h, 3.2), os.path.join(tex_dir, "cedar", "normal.webp"), 88)
    save_rgb_webp_float(arm, os.path.join(tex_dir, "cedar", "arm.webp"), 84)

    # 3. Stratified Torn Railway Embankment Subsoil
    warp = tile_fbm_np(size, 4, 4, 707, 3) * 0.16
    strata = np.sin((yy * 9.5 + warp) * math.tau) * 0.5 + 0.5
    grit = tile_fbm_np(size, 28, 28, 808, 4)
    pebble = np.clip((tile_noise_np(size, 24, 24, 909) - 0.72) / 0.28, 0.0, 1.0)
    h = strata * 0.45 + grit * 0.45 + pebble * 0.35
    col = np.stack(
        (
            0.16 + strata * 0.18 + (grit - 0.5) * 0.10 + pebble * 0.14,
            0.12 + strata * 0.12 + (grit - 0.5) * 0.08 + pebble * 0.13,
            0.09 + strata * 0.07 + (grit - 0.5) * 0.06 + pebble * 0.12,
        ),
        axis=-1,
    )
    ao = np.clip(0.65 + grit * 0.30 + pebble * 0.12 - (1.0 - strata) * 0.18, 0.25, 1.0)
    rough = np.clip(0.84 + (1.0 - pebble) * 0.12, 0.72, 0.98)
    arm = np.stack((ao, rough, np.full_like(ao, 0.02)), axis=-1)
    save_rgb_webp_float(col, os.path.join(tex_dir, "soil", "color.webp"), 84)
    save_rgb_webp_float(height_to_normal(h, 4.4), os.path.join(tex_dir, "soil", "normal.webp"), 88)
    save_rgb_webp_float(arm, os.path.join(tex_dir, "soil", "arm.webp"), 84)

    # 4. Crushed Granite Railway Ballast Gravel
    b1 = tile_fbm_np(size, 24, 24, 1010, 4)
    b2 = tile_noise_np(size, 48, 48, 1111)
    rust = tile_fbm_np(size, 6, 6, 1212, 3)
    h = b1 * 0.6 + b2 * 0.4
    g = 0.20 + b1 * 0.22 + (b2 - 0.5) * 0.12
    col = np.stack(
        (g * (1.0 + rust * 0.22), g * (0.98 + rust * 0.06), g * (1.04 - rust * 0.12)), axis=-1
    )
    ao = np.clip(0.52 + h * 0.48, 0.25, 1.0)
    rough = np.clip(0.82 + (1.0 - b2) * 0.14, 0.68, 0.98)
    arm = np.stack((ao, rough, np.full_like(ao, 0.06)), axis=-1)
    save_rgb_webp_float(col, os.path.join(tex_dir, "ballast", "color.webp"), 82)
    save_rgb_webp_float(
        height_to_normal(h, 5.0), os.path.join(tex_dir, "ballast", "normal.webp"), 88
    )
    save_rgb_webp_float(arm, os.path.join(tex_dir, "ballast", "arm.webp"), 82)

    # 5. Warm Hand-Rubbed Meiji Architectural Bronze & Brushed Patina
    brush = tile_fbm_np(size, 6, 64, 1313, 3)
    patina = np.clip((tile_fbm_np(size, 8, 8, 1414, 4) - 0.58) / 0.42, 0.0, 1.0)
    h = brush * 0.45 + patina * 0.25
    col = np.stack(
        (
            0.54 + brush * 0.16 - patina * 0.14,
            0.41 + brush * 0.12 + patina * 0.06,
            0.27 + brush * 0.09 + patina * 0.07,
        ),
        axis=-1,
    )
    ao = np.clip(0.86 + brush * 0.14 - patina * 0.10, 0.50, 1.0)
    rough = np.clip(0.26 + (1.0 - brush) * 0.16 + patina * 0.28, 0.20, 0.68)
    metal = np.clip(0.84 - patina * 0.26, 0.48, 0.90)
    arm = np.stack((ao, rough, metal), axis=-1)
    save_rgb_webp_float(col, os.path.join(tex_dir, "bronze", "color.webp"), 84)
    save_rgb_webp_float(
        height_to_normal(h, 2.2), os.path.join(tex_dir, "bronze", "normal.webp"), 88
    )
    save_rgb_webp_float(arm, os.path.join(tex_dir, "bronze", "arm.webp"), 84)
