"""Jiangnan cottage ceramic pantile roof and snow blanket builder for `three-snowy-river`."""

from __future__ import annotations

import math

import bmesh
import bpy
from mesh_helpers import add_beveled_box, add_tapered_tube, create_mesh_object
from terrain import fbm2d, smoothstep, to_bl


def build_cottage_roof(
    cottage_root: bpy.types.Object,
    mats: dict[str, bpy.types.Material],
    *,
    roof_len: float,
    slope_run: float,
    slope_rise: float,
    ridge_y: float,
) -> None:
    """Build individually laid curved Jiangnan ceramic roof tiles and snow blanket."""
    bm_tiles = bmesh.new()
    bm_roof_snow = bmesh.new()

    def roof_surface_y(ux: float, s: float) -> float:
        edge_t = abs(ux * 2.0 - 1.0)
        corner_lift = (edge_t**3) * 0.085
        curve_dip = math.sin(s * math.pi) * 0.068
        return ridge_y - s * slope_rise - curve_dip + corner_lift * s

    n_tile_cols = 20
    n_tile_rows = 8
    for z_sign in (1.0, -1.0):
        grid_deck: list[list[bmesh.types.BMVert]] = []
        for ix in range(17):
            ux = ix / 16.0
            x = (ux - 0.5) * roof_len
            row: list[bmesh.types.BMVert] = []
            for is_ in range(9):
                s = is_ / 8.0
                y = roof_surface_y(ux, s) - 0.015
                row.append(bm_tiles.verts.new(to_bl(x, y, z_sign * s * slope_run)))
            grid_deck.append(row)
        for ix in range(16):
            for is_ in range(8):
                a, b, c, d = (
                    grid_deck[ix][is_],
                    grid_deck[ix + 1][is_],
                    grid_deck[ix + 1][is_ + 1],
                    grid_deck[ix][is_ + 1],
                )
                bm_tiles.faces.new((a, d, c, b) if z_sign > 0 else (a, b, c, d))

        for col in range(n_tile_cols):
            ux = (col + 0.5) / n_tile_cols
            x = (ux - 0.5) * (roof_len - 0.06)
            tile_r = (roof_len / n_tile_cols) * 0.34
            pts_rib = []
            for r_step in range(n_tile_rows + 1):
                s = r_step / n_tile_rows
                lap = (r_step % 2) * 0.006
                y = roof_surface_y(ux, s) + 0.018 + lap
                pts_rib.append(to_bl(x, y, z_sign * (s * slope_run + 0.01)))
            add_tapered_tube(
                bm_tiles, pts_rib, tile_r, tile_r * 1.05, sides=5, cap_end=True, uv_v_scale=4.0
            )

        seg_x, seg_s = 22, 10
        snow_grid: list[list[bmesh.types.BMVert]] = []
        for ix in range(seg_x + 1):
            ux = ix / seg_x
            x = (ux - 0.5) * (roof_len - 0.04)
            row = []
            for is_ in range(seg_s + 1):
                s = is_ / seg_s
                z = z_sign * s * (slope_run - 0.05)
                eave_fade = smoothstep(0.96, 0.72, s)
                edge_fade = smoothstep(0.0, 0.09, ux) * smoothstep(1.0, 0.91, ux)
                valley_ripple = (
                    math.cos(ux * n_tile_cols * math.pi * 2.0) * 0.006 * (1.0 - eave_fade * 0.55)
                )
                drift = (fbm2d(x * 2.1 + 1.3, z * 2.1 - 0.7, 3) - 0.5) * 0.036
                thick = (0.076 + drift) * (0.24 + 0.76 * eave_fade) * (
                    0.50 + 0.50 * edge_fade
                ) + valley_ripple
                y = roof_surface_y(ux, s) + 0.088 * eave_fade + max(0.022, thick)
                row.append(bm_roof_snow.verts.new(to_bl(x, y, z)))
            snow_grid.append(row)
        for ix in range(seg_x):
            for is_ in range(seg_s):
                a, b, c, d = (
                    snow_grid[ix][is_],
                    snow_grid[ix + 1][is_],
                    snow_grid[ix + 1][is_ + 1],
                    snow_grid[ix][is_ + 1],
                )
                bm_roof_snow.faces.new((a, d, c, b) if z_sign > 0 else (a, b, c, d))

    add_beveled_box(
        bm_tiles, (0.0, ridge_y + 0.055, 0.0), (roof_len + 0.08, 0.11, 0.12), bevel=0.015
    )
    for sx in (-1.0, 1.0):
        add_beveled_box(
            bm_tiles,
            (sx * (roof_len * 0.5 + 0.03), ridge_y + 0.12, 0.0),
            (0.08, 0.15, 0.09),
            rot_three=(0.0, 0.0, -sx * 0.32),
            bevel=0.01,
        )
    add_tapered_tube(
        bm_roof_snow,
        [
            to_bl(-roof_len * 0.47, ridge_y + 0.125, 0.0),
            to_bl(0.0, ridge_y + 0.14, 0.0),
            to_bl(roof_len * 0.47, ridge_y + 0.125, 0.0),
        ],
        0.058,
        0.058,
        sides=7,
        knurl=0.12,
        seed=5.1,
    )

    create_mesh_object(
        "Cottage_RoofTiles",
        bm_tiles,
        mats["clay_tile"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=12,
        ao_dist=0.45,
        auto_uv_scale=1.6,
    )
    create_mesh_object(
        "Cottage_RoofSnow",
        bm_roof_snow,
        mats["snow"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=10,
        ao_dist=0.5,
        auto_uv_scale=0.8,
    )
