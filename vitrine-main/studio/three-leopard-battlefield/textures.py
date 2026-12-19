"""Procedural WebP PBR texture synthesis for `three-leopard-battlefield`."""

from __future__ import annotations

import os

import numpy as np
from _shared.materials import pack_arm_u8, save_webp_u8, tileable_fbm


def _save_webp(rgb_u8: np.ndarray, out_path: str, quality: int = 82) -> None:
    save_webp_u8(
        rgb_u8,
        out_path,
        quality=quality,
        flip_v=False,
        method=5,
        sharp_yuv=False,
        allow_rgba=False,
    )


def height_to_normal_u8(h: np.ndarray, strength: float = 3.2) -> np.ndarray:
    dx = (np.roll(h, 1, axis=1) - np.roll(h, -1, axis=1)) * strength
    dy = (np.roll(h, 1, axis=0) - np.roll(h, -1, axis=0)) * strength
    dz = np.ones_like(h)
    inv_len = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz)
    nx = np.clip((dx * inv_len) * 0.5 + 0.5, 0.0, 1.0)
    ny = np.clip((dy * inv_len) * 0.5 + 0.5, 0.0, 1.0)
    nz = np.clip((dz * inv_len) * 0.5 + 0.5, 0.0, 1.0)
    return np.stack([nx * 255, ny * 255, nz * 255], axis=-1).astype(np.uint8)


def generate_all_pbr_textures(out_tex_dir: str) -> None:
    print("[TEX] Generating crisp WebP PBR texture sets...")

    # 1. NATO 3-Tone CARC Weathered Armor (1024px)
    sz = 1024
    n_brown = tileable_fbm(sz, 101, octaves=4, base_freq=3)
    n_black = tileable_fbm(sz, 202, octaves=4, base_freq=4)
    n_micro = tileable_fbm(sz, 303, octaves=5, base_freq=16)
    n_streak = tileable_fbm(sz, 404, octaves=3, base_freq=8)
    idx = np.arange(sz)
    seam_x = (idx % 256) < 3
    seam_y = (idx % 256) < 3
    seam = np.logical_or(seam_x[None, :], seam_y[:, None]).astype(np.float32)

    bronze = np.array([62.0, 74.0, 52.0], dtype=np.float32)
    brown = np.array([76.0, 58.0, 42.0], dtype=np.float32)
    black = np.array([29.0, 32.0, 31.0], dtype=np.float32)
    m_brown = np.clip((n_brown - 0.50) * 6.5, 0.0, 1.0)[..., None]
    m_black = np.clip((n_black - 0.58) * 7.0, 0.0, 1.0)[..., None]
    col = bronze * (1.0 - m_brown) + brown * m_brown
    col = col * (1.0 - m_black) + black * m_black
    col = col * (0.86 + 0.24 * n_micro[..., None]) - seam[..., None] * 24.0
    chip_mask = ((n_micro > 0.78) & (n_streak > 0.62)).astype(np.float32)
    col = col * (1.0 - chip_mask[..., None] * 0.55) + np.array([138.0, 144.0, 150.0]) * (
        chip_mask[..., None] * 0.55
    )
    col_u8 = np.clip(col, 0, 255).astype(np.uint8)
    h_armor = np.clip(0.5 + (n_micro - 0.5) * 0.35 - seam * 0.42, 0.0, 1.0)
    ao_armor = np.clip(1.0 - seam * 0.45 - (1.0 - n_micro) * 0.14, 0.25, 1.0)
    rgh_armor = np.clip(0.68 + (n_streak - 0.5) * 0.18 - chip_mask * 0.36, 0.28, 0.92)
    mtl_armor = np.clip(0.18 + chip_mask * 0.68, 0.0, 0.92)
    d = os.path.join(out_tex_dir, "nato-armor")
    _save_webp(col_u8, os.path.join(d, "color.webp"), 82)
    _save_webp(height_to_normal_u8(h_armor, 2.8), os.path.join(d, "normal.webp"), 84)
    _save_webp(pack_arm_u8(ao_armor, rgh_armor, mtl_armor), os.path.join(d, "arm.webp"), 80)

    # 2. Torn Rain-Darkened European Asphalt (1024px)
    sz = 1024
    n_agg_coarse = tileable_fbm(sz, 501, octaves=4, base_freq=28)
    n_agg_fine = tileable_fbm(sz, 505, octaves=4, base_freq=96)
    n_fleck = tileable_fbm(sz, 506, octaves=2, base_freq=128)
    n_patch = tileable_fbm(sz, 502, octaves=4, base_freq=4)
    n_cr1 = tileable_fbm(sz, 503, octaves=5, base_freq=6)
    n_cr2 = tileable_fbm(sz, 504, octaves=5, base_freq=10)
    crack1 = np.clip(1.0 - np.abs(n_cr1 - 0.5) * 34.0, 0.0, 1.0)
    crack2 = np.clip(1.0 - np.abs(n_cr2 - 0.5) * 40.0, 0.0, 1.0) * 0.72
    cracks = np.maximum(crack1, crack2)
    tar_halo = np.clip(1.0 - np.abs(n_cr1 - 0.5) * 11.0, 0.0, 1.0) * 0.45
    quartz_fleck = np.clip((n_fleck - 0.66) * 4.5, 0.0, 1.0)
    base_asph = (
        28.0
        + n_agg_coarse * 24.0
        + (n_agg_fine - 0.5) * 26.0
        + quartz_fleck * 28.0
        + (n_patch - 0.5) * 16.0
        - tar_halo * 12.0
        - cracks * 28.0
    )
    col_asph = np.stack([base_asph * 0.97, base_asph * 1.00, base_asph * 1.06], axis=-1)
    h_asph = np.clip(
        0.54
        + (n_agg_coarse - 0.5) * 0.28
        + (n_agg_fine - 0.5) * 0.34
        + quartz_fleck * 0.14
        - cracks * 0.56,
        0.0,
        1.0,
    )
    ao_asph = np.clip(1.0 - cracks * 0.74 - (1.0 - n_agg_fine) * 0.20, 0.18, 1.0)
    rgh_asph = np.clip(
        0.78
        + (n_agg_fine - 0.5) * 0.20
        + cracks * 0.14
        - tar_halo * 0.22
        - (n_patch > 0.60) * 0.18,
        0.42,
        0.96,
    )
    mtl_asph = np.full((sz, sz), 0.03, dtype=np.float32)
    d = os.path.join(out_tex_dir, "asphalt")
    _save_webp(np.clip(col_asph, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 78)
    _save_webp(height_to_normal_u8(h_asph, 5.2), os.path.join(d, "normal.webp"), 74)
    _save_webp(pack_arm_u8(ao_asph, rgh_asph, mtl_asph), os.path.join(d, "arm.webp"), 78)

    # 3. European Running-Bond Red/Charred Brick Masonry (1024px)
    sz = 1024
    n_grit = tileable_fbm(sz, 601, octaves=5, base_freq=24)
    n_clay = tileable_fbm(sz, 603, octaves=4, base_freq=8)
    n_chip = tileable_fbm(sz, 604, octaves=4, base_freq=32)
    yy, xx = np.mgrid[0:sz, 0:sz]
    row_h = 32
    brick_w = 84
    row = yy // row_h
    local_y = yy % row_h
    shifted_x = (xx + (row % 2) * (brick_w // 2)) % sz
    col_id = shifted_x // brick_w
    local_x = shifted_x % brick_w

    jitter = (n_chip - 0.5) * 2.4
    mortar_y = (local_y.astype(np.float32) + jitter < 4.0) | (
        local_y.astype(np.float32) + jitter > row_h - 1.5
    )
    mortar_x = (local_x.astype(np.float32) + jitter < 4.0) | (
        local_x.astype(np.float32) + jitter > brick_w - 1.5
    )
    mortar = mortar_y | mortar_x
    edge_dist = np.minimum(
        np.minimum(local_y.astype(np.float32), (row_h - local_y).astype(np.float32)),
        np.minimum(local_x.astype(np.float32), (brick_w - local_x).astype(np.float32)),
    )
    brick_bevel = np.clip((edge_dist - 3.0) / 5.5, 0.0, 1.0)

    h_seed1 = ((row * 37 + col_id * 73 + (row * col_id * 11)) % 29) / 29.0
    h_seed2 = ((row * 53 + col_id * 19 + 7) % 23) / 23.0
    clinker = (h_seed2 > 0.80).astype(np.float32)
    ochre_b = (h_seed2 < 0.18).astype(np.float32)
    br_r = (
        92.0
        + h_seed1 * 56.0
        + ochre_b * 24.0
        - clinker * 42.0
        + (n_grit - 0.5) * 32.0
        + (n_clay - 0.5) * 20.0
    )
    br_g = (
        52.0
        + h_seed1 * 28.0
        + ochre_b * 22.0
        - clinker * 22.0
        + (n_grit - 0.5) * 22.0
        + (n_clay - 0.5) * 14.0
    )
    br_b = (
        40.0
        + h_seed1 * 20.0
        + ochre_b * 12.0
        - clinker * 16.0
        + (n_grit - 0.5) * 18.0
        + (n_clay - 0.5) * 10.0
    )
    brick_rgb = np.stack([br_r, br_g, br_b], axis=-1) * (0.80 + 0.22 * brick_bevel[..., None])

    mortar_base = 88.0 + (n_grit - 0.5) * 28.0 + (n_clay - 0.5) * 18.0
    mortar_rgb = np.stack([mortar_base * 1.02, mortar_base * 0.99, mortar_base * 0.92], axis=-1)
    col_mas = np.where(mortar[..., None], mortar_rgb, brick_rgb)

    h_mas = np.where(
        mortar,
        0.14 + (n_grit - 0.5) * 0.14,
        0.48 + brick_bevel * 0.34 + (n_grit - 0.5) * 0.22 + (h_seed1 - 0.5) * 0.10,
    )
    h_mas = np.clip(h_mas, 0.0, 1.0)
    ao_mas = np.clip(
        np.where(mortar, 0.42 + n_grit * 0.18, 0.68 + brick_bevel * 0.30 - (1.0 - n_grit) * 0.18),
        0.22,
        1.0,
    )
    rgh_mas = np.clip(
        np.where(mortar, 0.94, 0.80 + (n_grit - 0.5) * 0.18 - clinker * 0.14), 0.60, 0.98
    )
    mtl_mas = np.full((sz, sz), 0.02, dtype=np.float32)
    d = os.path.join(out_tex_dir, "masonry")
    _save_webp(np.clip(col_mas, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 80)
    _save_webp(height_to_normal_u8(h_mas, 5.8), os.path.join(d, "normal.webp"), 82)
    _save_webp(pack_arm_u8(ao_mas, rgh_mas, mtl_mas), os.path.join(d, "arm.webp"), 78)

    # 4. Weathered Chipped Architectural Concrete (512px)
    sz = 512
    n_c1 = tileable_fbm(sz, 701, octaves=5, base_freq=8)
    n_c2 = tileable_fbm(sz, 702, octaves=5, base_freq=32)
    n_ccr = tileable_fbm(sz, 703, octaves=4, base_freq=6)
    yy_c, xx_c = np.mgrid[0:sz, 0:sz]
    form_seam = ((yy_c % 128) < 2).astype(np.float32) * 0.65 + ((xx_c % 256) < 2).astype(
        np.float32
    ) * 0.45
    pits = np.clip((0.26 - n_c2) * 5.0, 0.0, 1.0)
    hairline = np.clip(1.0 - np.abs(n_ccr - 0.5) * 38.0, 0.0, 1.0)
    c_val = (
        104.0
        + (n_c1 - 0.5) * 44.0
        + (n_c2 - 0.5) * 32.0
        - pits * 36.0
        - hairline * 34.0
        - form_seam * 22.0
    )
    col_conc = np.stack([c_val * 1.01, c_val * 0.99, c_val * 0.95], axis=-1)
    h_conc = np.clip(
        0.58 + (n_c2 - 0.5) * 0.40 - pits * 0.44 - hairline * 0.42 - form_seam * 0.25, 0.0, 1.0
    )
    ao_conc = np.clip(
        1.0 - pits * 0.50 - hairline * 0.55 - form_seam * 0.30 - (1.0 - n_c1) * 0.24, 0.20, 1.0
    )
    rgh_conc = np.clip(0.80 + (n_c2 - 0.5) * 0.20 + pits * 0.14 - (n_c1 > 0.62) * 0.12, 0.58, 0.98)
    mtl_conc = np.full((sz, sz), 0.03, dtype=np.float32)
    d = os.path.join(out_tex_dir, "concrete")
    _save_webp(np.clip(col_conc, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 82)
    _save_webp(height_to_normal_u8(h_conc, 4.8), os.path.join(d, "normal.webp"), 84)
    _save_webp(pack_arm_u8(ao_conc, rgh_conc, mtl_conc), os.path.join(d, "arm.webp"), 80)

    # 5. Scorched & Rusted Gunmetal Steel (512px)
    sz = 512
    n_rust = tileable_fbm(sz, 801, octaves=4, base_freq=6)
    n_fine = tileable_fbm(sz, 802, octaves=5, base_freq=20)
    rust_m = np.clip((n_rust - 0.54) * 5.0, 0.0, 1.0)[..., None]
    steel_rgb = np.array([58.0, 64.0, 70.0]) * (0.85 + 0.30 * n_fine[..., None])
    rust_rgb = np.array([104.0, 56.0, 32.0]) * (0.80 + 0.36 * n_fine[..., None])
    col_st = steel_rgb * (1.0 - rust_m) + rust_rgb * rust_m
    h_st = np.clip(0.5 + (n_fine - 0.5) * 0.28 + rust_m[:, :, 0] * 0.24, 0.0, 1.0)
    ao_st = np.clip(1.0 - (1.0 - n_fine) * 0.24, 0.3, 1.0)
    rgh_st = np.clip(0.42 + rust_m[:, :, 0] * 0.44 + (n_fine - 0.5) * 0.12, 0.28, 0.94)
    mtl_st = np.clip(0.76 - rust_m[:, :, 0] * 0.56, 0.12, 0.88)
    d = os.path.join(out_tex_dir, "steel")
    _save_webp(np.clip(col_st, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 82)
    _save_webp(height_to_normal_u8(h_st, 2.8), os.path.join(d, "normal.webp"), 84)
    _save_webp(pack_arm_u8(ao_st, rgh_st, mtl_st), os.path.join(d, "arm.webp"), 80)

    # 6. Urban Sub-Surface Gravel, Soil & Crushed Brick Strata (512px)
    sz = 512
    n_peb = tileable_fbm(sz, 901, octaves=5, base_freq=24)
    n_lay = tileable_fbm(sz, 902, octaves=3, base_freq=5)
    brick_fleck = ((n_peb > 0.72) & (n_lay > 0.54)).astype(np.float32)[..., None]
    soil_rgb = np.array([62.0, 52.0, 44.0]) * (0.68 + 0.62 * n_peb[..., None])
    brick_fl_rgb = np.array([112.0, 62.0, 46.0])
    col_str = soil_rgb * (1.0 - brick_fleck * 0.75) + brick_fl_rgb * (brick_fleck * 0.75)
    h_str = np.clip(n_peb * 0.82 + n_lay * 0.18, 0.0, 1.0)
    ao_str = np.clip(0.35 + n_peb * 0.65, 0.2, 1.0)
    rgh_str = np.clip(0.86 + (1.0 - n_peb) * 0.12, 0.72, 0.98)
    mtl_str = np.full((sz, sz), 0.02, dtype=np.float32)
    d = os.path.join(out_tex_dir, "strata")
    _save_webp(np.clip(col_str, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 80)
    _save_webp(height_to_normal_u8(h_str, 4.4), os.path.join(d, "normal.webp"), 84)
    _save_webp(pack_arm_u8(ao_str, rgh_str, mtl_str), os.path.join(d, "arm.webp"), 80)

    # 7. Woven Burlap Cloth Sandbags (512px)
    sz = 512
    yy, xx = np.mgrid[0:sz, 0:sz].astype(np.float32)
    weave = (np.sin(xx * 0.85) * np.cos(yy * 0.85)) * 0.5 + 0.5
    n_bag = tileable_fbm(sz, 951, octaves=4, base_freq=8)
    col_bag = np.stack(
        [
            118.0 + weave * 20.0 + (n_bag - 0.5) * 28.0,
            106.0 + weave * 18.0 + (n_bag - 0.5) * 24.0,
            84.0 + weave * 14.0 + (n_bag - 0.5) * 20.0,
        ],
        axis=-1,
    )
    h_bag = np.clip(0.35 + weave * 0.45 + (n_bag - 0.5) * 0.22, 0.0, 1.0)
    ao_bag = np.clip(0.65 + weave * 0.35, 0.4, 1.0)
    rgh_bag = np.clip(0.90 + (n_bag - 0.5) * 0.08, 0.78, 0.98)
    mtl_bag = np.full((sz, sz), 0.01, dtype=np.float32)
    d = os.path.join(out_tex_dir, "burlap")
    _save_webp(np.clip(col_bag, 0, 255).astype(np.uint8), os.path.join(d, "color.webp"), 80)
    _save_webp(height_to_normal_u8(h_bag, 3.0), os.path.join(d, "normal.webp"), 82)
    _save_webp(pack_arm_u8(ao_bag, rgh_bag, mtl_bag), os.path.join(d, "arm.webp"), 78)
