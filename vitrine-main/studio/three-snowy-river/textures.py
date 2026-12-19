"""Procedural WebP PBR texture & botanical alpha-atlas synthesis for `three-snowy-river`."""

from __future__ import annotations

import math
import os

import numpy as np
from _shared.botanicals import generate_lacy_fern_atlas, generate_pine_bough_atlas
from _shared.materials import (
    height_to_normal_sobel,
    save_rgb_webp_float,
    tile_fbm_2d,
    tile_noise_2d,
)


def generate_botanical_alpha_atlases(out_tex_dir: str) -> None:
    """Generate 512px RGBA alpha-cutout pine bough and lacy woodland fern sprites."""
    print("[textures] Generating lush photographic RGBA pine bough & lacy fern atlases...")
    generate_pine_bough_atlas(out_tex_dir, 512)
    generate_lacy_fern_atlas(out_tex_dir, 512)


def generate_webp_pbr_textures(out_tex_dir: str) -> None:
    """Generate 5 tileable 1024px WebP PBR texture sets (granite, cedar, clay-tile, soil, riverbed)."""
    print("[textures] Generating 5 crisp 1024px WebP PBR texture sets...")
    size = 1024
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)

    # 1. Fractured Snow-Granite Boulders & Carved Stone Lantern
    n_macro = tile_fbm_2d(u, v, 6, 6, 4, 1.7)
    n_fine = tile_fbm_2d(u, v, 24, 24, 3, 7.3)
    n_speck = tile_noise_2d(u, v, 96, 96, 19.1)
    crack = np.clip(1.0 - np.abs(tile_fbm_2d(u, v, 8, 8, 3, 31.4) * 2.0 - 1.0) * 6.5, 0.0, 1.0)
    moss = np.clip((tile_fbm_2d(u, v, 10, 10, 3, 55.2) - 0.58) * 3.8, 0.0, 1.0) * crack
    lum = (0.32 + n_macro * 0.24 + n_fine * 0.12 + (n_speck - 0.5) * 0.1) * (1.0 - crack * 0.34)
    col = np.stack([lum * 0.96, lum * 0.99, lum * 1.05], axis=-1)
    col[:, :, 0] = col[:, :, 0] * (1.0 - moss * 0.55) + moss * 0.08
    col[:, :, 1] = col[:, :, 1] * (1.0 - moss * 0.3) + moss * 0.18
    col[:, :, 2] = col[:, :, 2] * (1.0 - moss * 0.55) + moss * 0.09
    h = np.clip(0.5 + (n_macro - 0.5) * 0.45 + (n_fine - 0.5) * 0.28 - crack * 0.35, 0.0, 1.0)
    arm = np.stack(
        [
            np.clip(1.0 - crack * 0.55, 0.25, 1.0),
            np.clip(0.84 - n_speck * 0.14 + crack * 0.1, 0.45, 0.98),
            np.full_like(u, 0.04),
        ],
        axis=-1,
    )
    save_rgb_webp_float(col, os.path.join(out_tex_dir, "granite", "color.webp"), 84)
    save_rgb_webp_float(
        height_to_normal_sobel(h, 4.6), os.path.join(out_tex_dir, "granite", "normal.webp"), 86
    )
    save_rgb_webp_float(arm, os.path.join(out_tex_dir, "granite", "arm.webp"), 82)

    # 2. Aged Dark Jiangnan Cedar Cottage & Clinker Skiff Planks
    plank_idx = np.floor(v * 8.0)
    plank_v = np.mod(v * 8.0, 1.0)
    seam = np.clip(1.0 - np.minimum(plank_v, 1.0 - plank_v) / 0.045, 0.0, 1.0)
    plank_var = np.sin(plank_idx * 17.3 + 2.1) * 0.5 + 0.5
    grain = tile_fbm_2d(u, v + plank_var * 0.25, 6, 48, 4, 11.2)
    rings = np.sin((v * 26.0 + grain * 5.2) * math.pi) * 0.5 + 0.5
    weather = tile_fbm_2d(u, v, 8, 8, 3, 27.5)
    base = (
        (0.58 + plank_var * 0.24 + rings * 0.16 + grain * 0.18)
        * (1.0 - seam * 0.72)
        * (0.84 + weather * 0.26)
    )
    col = np.stack([base * 0.44, base * 0.29, base * 0.18], axis=-1)
    h = np.clip(0.55 + rings * 0.14 + grain * 0.18 - seam * 0.55, 0.0, 1.0)
    arm = np.stack(
        [
            np.clip(1.0 - seam * 0.75, 0.18, 1.0),
            np.clip(0.76 - rings * 0.12 + seam * 0.18, 0.35, 0.96),
            np.full_like(u, 0.03),
        ],
        axis=-1,
    )
    save_rgb_webp_float(col, os.path.join(out_tex_dir, "cedar", "color.webp"), 84)
    save_rgb_webp_float(
        height_to_normal_sobel(h, 4.2), os.path.join(out_tex_dir, "cedar", "normal.webp"), 86
    )
    save_rgb_webp_float(arm, os.path.join(out_tex_dir, "cedar", "arm.webp"), 82)

    # 3. Jiangnan Dark Clay Roof Tiles
    col_p = np.mod(u * 12.0, 1.0)
    arch = np.sin(col_p * math.pi)
    trough = np.where((col_p < 0.07) | (col_p > 0.93), 0.15, 1.0)
    row_p = np.mod(v * 8.0, 1.0)
    lap = np.minimum(1.0, row_p / 0.09)
    w_tile = tile_fbm_2d(u, v, 10, 10, 3, 41.8)
    lum = (0.28 + arch * 0.22 + w_tile * 0.15) * (0.45 + 0.55 * lap) * (0.58 + 0.42 * trough)
    col = np.stack([lum * 0.42, lum * 0.47, lum * 0.55], axis=-1)
    h = np.clip(arch * 0.56 * trough + lap * 0.28 + w_tile * 0.12, 0.0, 1.0)
    arm = np.stack(
        [
            np.clip(0.45 + trough * 0.35 + lap * 0.2, 0.2, 1.0),
            np.clip(0.84 - arch * 0.12, 0.55, 0.96),
            np.full_like(u, 0.04),
        ],
        axis=-1,
    )
    save_rgb_webp_float(col, os.path.join(out_tex_dir, "clay-tile", "color.webp"), 84)
    save_rgb_webp_float(
        height_to_normal_sobel(h, 4.8), os.path.join(out_tex_dir, "clay-tile", "normal.webp"), 86
    )
    save_rgb_webp_float(arm, os.path.join(out_tex_dir, "clay-tile", "arm.webp"), 82)

    # 4. Riverbank Organic Soil / Humus / Clay-Loam Strata
    warp = (tile_fbm_2d(u, v, 4, 4, 3, 63.1) - 0.5) * 0.14
    strata = np.sin((v + warp) * math.pi * 10.0) * 0.5 + 0.5
    crumb = tile_fbm_2d(u, v, 28, 28, 4, 71.4)
    grit = tile_noise_2d(u, v, 88, 88, 83.2)
    pebble = np.clip((tile_noise_2d(u, v, 18, 14, 91.5) - 0.76) * 4.5, 0.0, 1.0)
    shade = 0.68 + strata * 0.24 + (crumb - 0.5) * 0.32 + (grit - 0.5) * 0.12
    col = np.stack(
        [
            shade * 0.42 * (1.0 - pebble * 0.2) + pebble * 0.46,
            shade * 0.31 * (1.0 - pebble * 0.12) + pebble * 0.43,
            shade * 0.23 * (1.0 - pebble * 0.04) + pebble * 0.40,
        ],
        axis=-1,
    )
    h = np.clip(0.42 + crumb * 0.28 + strata * 0.12 + pebble * 0.26, 0.0, 1.0)
    arm = np.stack(
        [
            np.clip(0.55 + crumb * 0.4, 0.25, 1.0),
            np.clip(0.94 - pebble * 0.32, 0.5, 0.98),
            np.full_like(u, 0.02),
        ],
        axis=-1,
    )
    save_rgb_webp_float(col, os.path.join(out_tex_dir, "soil", "color.webp"), 82)
    save_rgb_webp_float(
        height_to_normal_sobel(h, 5.2), os.path.join(out_tex_dir, "soil", "normal.webp"), 84
    )
    save_rgb_webp_float(arm, os.path.join(out_tex_dir, "soil", "arm.webp"), 80)

    # 5. Mossy Submerged Riverbed Stones & Dark Silt
    n_silt = tile_fbm_2d(u, v, 8, 8, 4, 102.3)
    n_peb = tile_fbm_2d(u, v, 22, 22, 3, 114.9)
    n_moss = np.clip((tile_fbm_2d(u, v, 12, 12, 3, 127.6) - 0.46) * 2.8, 0.0, 1.0)
    base = 0.22 + n_silt * 0.2 + n_peb * 0.16
    col = np.stack(
        [
            base * 0.72 * (1.0 - n_moss * 0.45) + n_moss * 0.08,
            base * 0.94 * (1.0 - n_moss * 0.12) + n_moss * 0.22,
            base * 0.96 * (1.0 - n_moss * 0.48) + n_moss * 0.10,
        ],
        axis=-1,
    )
    h = np.clip(0.4 + n_silt * 0.3 + n_peb * 0.3, 0.0, 1.0)
    arm = np.stack(
        [
            np.clip(0.5 + n_peb * 0.45, 0.2, 1.0),
            np.clip(0.42 + n_moss * 0.36, 0.16, 0.88),
            np.full_like(u, 0.04),
        ],
        axis=-1,
    )
    save_rgb_webp_float(col, os.path.join(out_tex_dir, "riverbed", "color.webp"), 82)
    save_rgb_webp_float(
        height_to_normal_sobel(h, 4.4), os.path.join(out_tex_dir, "riverbed", "normal.webp"), 84
    )
    save_rgb_webp_float(arm, os.path.join(out_tex_dir, "riverbed", "arm.webp"), 80)
