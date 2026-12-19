"""Carved hexagonal stone lantern and weathered 16-plank timber jetty builders."""

from __future__ import annotations

import contextlib
import math

import bmesh
import bpy
from mesh_helpers import (
    add_beveled_box,
    add_sculpted_boulder,
    add_tapered_tube,
    create_empty,
    create_mesh_object,
)
from terrain import WATER_Y, hash3, mat_three_to_bl, sample_terrain_height, to_bl


def _add_lathe_hex(
    bm: bmesh.types.BMesh,
    profile: list[tuple[float, float]],
    segs: int = 6,
    y_off: float = 0.0,
) -> None:
    rings = []
    for r, y in profile:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.pi * 2.0
            ring.append(bm.verts.new(to_bl(math.cos(a) * r, y + y_off, math.sin(a) * r)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            ns = (s + 1) % segs
            with contextlib.suppress(ValueError):
                bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    with contextlib.suppress(ValueError):
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])


def build_lantern_and_jetty(mats: dict[str, bpy.types.Material]) -> None:
    # 3e. Carved Hexagonal Granite Stone Lantern (StoneLanternGroup)
    lan_x, lan_z = -1.18, 0.72
    lan_y = max(WATER_Y + 0.04, sample_terrain_height(lan_x, lan_z)) - 0.03
    lan_root = create_empty("StoneLanternGroup", mat_three_to_bl(lan_x, lan_y, lan_z, ry=0.42))
    bm_lan = bmesh.new()
    bm_lan_snow = bmesh.new()

    _add_lathe_hex(
        bm_lan,
        [
            (0.34, 0.0),
            (0.29, 0.10),
            (0.25, 0.11),
            (0.21, 0.18),
            (0.13, 0.20),
            (0.092, 0.46),
            (0.115, 0.49),
            (0.090, 0.52),
            (0.10, 0.72),
            (0.15, 0.78),
            (0.24, 0.87),
            (0.22, 0.90),
        ],
        segs=6,
    )
    for i in range(6):
        a = (i / 6.0) * math.pi * 2.0
        add_tapered_tube(
            bm_lan,
            [
                to_bl(math.cos(a) * 0.155, 0.89, math.sin(a) * 0.155),
                to_bl(math.cos(a) * 0.155, 1.15, math.sin(a) * 0.155),
            ],
            0.022,
            0.019,
            sides=6,
        )
    _add_lathe_hex(
        bm_lan,
        [
            (0.18, 1.14),
            (0.42, 1.14),
            (0.41, 1.19),
            (0.25, 1.29),
            (0.12, 1.37),
            (0.055, 1.42),
            (0.048, 1.47),
            (0.016, 1.53),
            (0.002, 1.56),
        ],
        segs=6,
    )
    _add_lathe_hex(
        bm_lan_snow,
        [(0.38, 1.195), (0.365, 1.225), (0.245, 1.315), (0.12, 1.395), (0.035, 1.435)],
        segs=6,
    )
    create_mesh_object(
        "StoneLantern_Body",
        bm_lan,
        mats["stone_lantern"],
        parent=lan_root,
        bake_ao=True,
        ao_rays=14,
        ao_dist=0.45,
        auto_uv_scale=2.0,
    )
    create_mesh_object(
        "StoneLantern_Snow",
        bm_lan_snow,
        mats["snow"],
        parent=lan_root,
        bake_ao=True,
        ao_rays=8,
        ao_dist=0.35,
        auto_uv_scale=1.5,
    )

    # 3f. Weathered 16-Plank Timber Jetty (JettyGroup)
    jetty_root = create_empty("JettyGroup", mat_three_to_bl(-1.85, 0.0, 0.22, ry=-0.28))
    bm_jplank = bmesh.new()
    bm_jpiling = bmesh.new()
    bm_jiron = bmesh.new()
    bm_jrope = bmesh.new()
    deck_y = 0.34

    for i in range(16):
        h1 = hash3(i * 3.1, 2.7, 5.1)
        h2 = hash3(i * 6.7, 1.3, 8.9)
        px = 0.08 + i * 0.172
        pw = 0.148 + (h1 - 0.5) * 0.012
        pl = 1.42 + (h2 - 0.5) * 0.06
        py = deck_y + (h1 - 0.5) * 0.008
        add_beveled_box(
            bm_jplank,
            (px, py, (h2 - 0.5) * 0.02),
            (pw, 0.044, pl),
            rot_three=((h1 - 0.5) * 0.015, 0.0, (h2 - 0.5) * 0.018),
            bevel=0.007,
        )
        for z_bolt in (-0.54, -0.44, 0.44, 0.54):
            add_beveled_box(bm_jiron, (px, py + 0.025, z_bolt), (0.016, 0.010, 0.016))

    for z_str in (-0.50, 0.0, 0.50):
        add_beveled_box(bm_jplank, (1.38, deck_y - 0.08, z_str), (2.78, 0.10, 0.095), bevel=0.008)

    for x_p in (0.28, 1.02, 1.80, 2.54):
        for z_p in (-0.54, 0.54):
            top_h = deck_y + 0.32 if (x_p > 2.4 and z_p > 0) else deck_y + 0.08
            add_tapered_tube(
                bm_jpiling,
                [to_bl(x_p, -2.42, z_p), to_bl(x_p, top_h, z_p)],
                0.074,
                0.064,
                sides=10,
                knurl=0.06,
                seed=x_p * 3.1 + z_p,
            )

    for turn in range(4):
        ry_t = deck_y + 0.14 + turn * 0.026
        pts_t = [
            to_bl(2.54 + math.cos(a) * 0.076, ry_t, 0.54 + math.sin(a) * 0.076)
            for a in [k / 14.0 * math.pi * 2.0 for k in range(15)]
        ]
        add_tapered_tube(bm_jrope, pts_t, 0.013, 0.013, sides=6, cap_end=False)
    coil_pts = []
    for k in range(42):
        ang = (k / 41.0) * math.pi * 7.5
        rad = 0.05 + (k / 41.0) * 0.16
        coil_pts.append(
            to_bl(1.96 + math.cos(ang) * rad, deck_y + 0.036, -0.22 + math.sin(ang) * rad)
        )
    add_tapered_tube(bm_jrope, coil_pts, 0.014, 0.014, sides=6, cap_end=True)

    add_tapered_tube(
        bm_jplank,
        [to_bl(0.88, deck_y + 0.022, -0.30), to_bl(0.88, deck_y + 0.28, -0.30)],
        0.10,
        0.125,
        sides=12,
    )
    add_beveled_box(
        bm_jplank,
        (0.58, deck_y + 0.15, -0.36),
        (0.34, 0.26, 0.28),
        rot_three=(0.0, 0.18, 0.0),
        bevel=0.01,
    )

    bm_jsnow = bmesh.new()
    add_sculpted_boulder(
        bm_jsnow, (0.58, deck_y + 0.285, -0.36), 0.165, 0.036, 0.135, seed=81.4, subdiv=2
    )
    add_sculpted_boulder(
        bm_jsnow, (0.88, deck_y + 0.282, -0.30), 0.118, 0.034, 0.118, seed=85.7, subdiv=2
    )
    for x_p in (0.28, 1.02, 1.80, 2.54):
        for z_p in (-0.54, 0.54):
            top_h = deck_y + 0.32 if (x_p > 2.4 and z_p > 0) else deck_y + 0.08
            add_sculpted_boulder(
                bm_jsnow,
                (x_p, top_h + 0.018, z_p),
                0.064,
                0.026,
                0.064,
                seed=90.0 + x_p * 7.0 + z_p * 3.0,
                subdiv=2,
            )
    for sx_j, sz_j, rx_j, ry_j, rz_j, sd_j in (
        (0.24, 0.56, 0.26, 0.028, 0.14, 101.2),
        (0.32, -0.56, 0.28, 0.030, 0.15, 104.5),
        (1.28, -0.58, 0.34, 0.024, 0.12, 108.9),
        (1.52, 0.59, 0.28, 0.022, 0.11, 112.3),
        (2.34, -0.56, 0.25, 0.025, 0.13, 116.7),
        (2.62, 0.18, 0.16, 0.022, 0.24, 121.4),
    ):
        add_sculpted_boulder(
            bm_jsnow, (sx_j, deck_y + 0.028, sz_j), rx_j, ry_j, rz_j, seed=sd_j, subdiv=2
        )

    create_mesh_object(
        "Jetty_Planks",
        bm_jplank,
        mats["cedar"],
        parent=jetty_root,
        bake_ao=True,
        ao_rays=12,
        ao_dist=0.5,
        auto_uv_scale=1.0,
    )
    create_mesh_object(
        "Jetty_Pilings",
        bm_jpiling,
        mats["piling"],
        parent=jetty_root,
        bake_ao=True,
        ao_rays=10,
        ao_dist=0.45,
        auto_uv_scale=1.2,
    )
    create_mesh_object(
        "Jetty_Bolts",
        bm_jiron,
        mats["iron"],
        parent=jetty_root,
        bake_ao=False,
        auto_uv_scale=2.0,
    )
    create_mesh_object(
        "Jetty_Ropes",
        bm_jrope,
        mats["rope"],
        parent=jetty_root,
        bake_ao=True,
        ao_rays=8,
        ao_dist=0.25,
        auto_uv_scale=4.0,
    )
    create_mesh_object(
        "Jetty_Snow",
        bm_jsnow,
        mats["snow"],
        parent=jetty_root,
        bake_ao=True,
        ao_rays=8,
        ao_dist=0.35,
        auto_uv_scale=1.4,
    )
