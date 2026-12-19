"""Spruce forest and weeping bamboo grove builders for `three-snowy-river`."""

from __future__ import annotations

import contextlib
import math

import bmesh
import bpy
from mathutils import Vector
from mesh_helpers import (
    add_curved_frond_card,
    add_sculpted_boulder,
    add_tapered_tube,
    create_empty,
    create_mesh_object,
)
from terrain import hash3, mat_three_to_bl, sample_terrain_height, to_bl


def _trunk_offset_at(
    y_val: float,
    height: float,
    seed: float,
    style: str,
    lean_x: float,
    lean_z: float,
) -> tuple[float, float]:
    tf = max(0.0, min(1.0, y_val / max(0.1, height)))
    sway_s = math.sin(tf * math.pi * 1.45 + seed * 0.6) * (0.14 if style == "gnarled" else 0.08)
    ox_t = lean_x * (tf**1.35) + sway_s * math.cos(seed)
    oz_t = lean_z * (tf**1.35) + sway_s * math.sin(seed)
    return ox_t, oz_t


def add_frond_spray(
    bm_wood: bmesh.types.BMesh,
    bm_needles: bmesh.types.BMesh,
    bm_snow: bmesh.types.BMesh,
    origin_three: Vector,
    yaw: float,
    pitch: float,
    length: float,
    width: float,
    seed: float,
    add_snow: bool = True,
) -> None:
    """Build a curved wooden spruce limb, crossing needle-twig cards, and contoured snow drift."""
    cos_y, sin_y = math.cos(yaw), math.sin(yaw)
    dir_x, dir_z = sin_y, cos_y
    side_x, side_z = cos_y, -sin_y
    uv_s = bm_snow.loops.layers.uv.verify()

    b_pts: list[Vector] = []
    for k in range(4):
        t = k / 3.0
        dist = t * length * 0.85
        dy = -math.sin(pitch) * dist - 0.15 * length * t * t + math.sin(t * math.pi) * 0.04 * length
        b_pts.append(
            to_bl(origin_three.x + dir_x * dist, origin_three.y + dy, origin_three.z + dir_z * dist)
        )
    add_tapered_tube(bm_wood, b_pts, max(0.013, length * 0.030), 0.005, sides=4, cap_end=False)

    cards = [
        (0.04, 0.00, 1.12, 1.56, 0.01, 0.08),
        (0.10, 0.04, 1.02, 1.42, -0.02, -0.62),
        (0.36, 0.00, 0.80, 1.24, 0.012, 0.34),
    ]
    for ci, (start_f, yaw_off, len_m, wid_m, y_off, roll_a) in enumerate(cards):
        h_j = hash3(seed + ci * 3.7, yaw, length)
        ox = origin_three.x + dir_x * (start_f * length * 0.76)
        oz = origin_three.z + dir_z * (start_f * length * 0.76)
        oy = (
            origin_three.y
            - math.sin(pitch) * (start_f * length * 0.76)
            - 0.13 * length * start_f * start_f
            + y_off
        )
        add_curved_frond_card(
            bm_needles,
            (ox, oy, oz),
            yaw + yaw_off + (h_j - 0.5) * 0.14,
            -pitch * 0.55 + 0.16,
            length * len_m,
            width * wid_m,
            droop=0.22 + (1.0 - start_f) * 0.10,
            roll=roll_a + (h_j - 0.5) * 0.18,
            segs=2,
        )

    if add_snow and hash3(seed, length * 4.1, yaw) > 0.08:
        len_s, acr_s = 4, 4
        grid: list[list[bmesh.types.BMVert]] = []
        snow_len = length * 0.86
        snow_wid = width * 0.88
        for il in range(len_s + 1):
            t = il / len_s
            d = (0.02 + t * 0.94) * snow_len
            base_y = origin_three.y + 0.008 - math.sin(pitch) * d * 0.72 - 0.17 * snow_len * t * t
            half_w = snow_wid * (math.sin(t * math.pi) ** 0.56) * (1.06 - 0.22 * t)
            dome_h = (0.068 + snow_wid * 0.34) * (math.sin(t * math.pi) ** 0.52)
            row: list[bmesh.types.BMVert] = []
            for ia in range(acr_s + 1):
                u_f = ia / acr_s
                ang_a = (u_f - 0.5) * math.pi * 1.12
                s_f = math.sin(ang_a)
                arch = math.cos(ang_a)
                puff = (
                    math.sin(t * 7.2 + s_f * 2.4 + seed) * 0.015
                    + math.cos(t * 4.1 + seed * 1.7) * 0.010
                )
                px = origin_three.x + dir_x * d + side_x * (s_f * half_w)
                pz = origin_three.z + dir_z * d + side_z * (s_f * half_w)
                py = base_y + arch * dome_h + puff
                row.append(bm_snow.verts.new(to_bl(px, py, pz)))
            grid.append(row)
        for il in range(len_s):
            for ia in range(acr_s):
                with contextlib.suppress(ValueError):
                    f = bm_snow.faces.new(
                        (grid[il][ia], grid[il][ia + 1], grid[il + 1][ia + 1], grid[il + 1][ia])
                    )
                    f.loops[0][uv_s].uv = (ia / acr_s, il / len_s)
                    f.loops[1][uv_s].uv = ((ia + 1) / acr_s, il / len_s)
                    f.loops[2][uv_s].uv = ((ia + 1) / acr_s, (il + 1) / len_s)
                    f.loops[3][uv_s].uv = (ia / acr_s, (il + 1) / len_s)


def build_spruce_forest_and_bamboo(mats: dict[str, bpy.types.Material]) -> None:
    print(
        "[flora] Sculpting 7 asymmetric gnarled snow-laden alpine winter pines (SpruceTree_0..6 + Upper pivots) & weeping bamboo..."
    )
    spruce_specs = [
        (-5.42, -2.72, 3.95, 1.18, 9, 1.3, 0.24, 0.16, "gnarled"),
        (-3.95, -3.62, 5.25, 1.24, 11, 4.7, -0.14, 0.12, "tall"),
        (-2.18, -3.28, 4.45, 1.28, 10, 8.2, 0.18, 0.20, "gnarled"),
        (-0.62, -3.35, 5.55, 1.34, 12, 12.6, -0.10, 0.14, "tall"),
        (1.05, -3.12, 4.15, 1.22, 9, 16.9, 0.22, 0.18, "gnarled"),
        (2.95, -2.88, 4.55, 1.14, 10, 21.4, -0.18, 0.15, "tall"),
        (4.72, -2.35, 3.25, 1.08, 8, 26.8, -0.26, 0.22, "gnarled"),
    ]

    for idx, (sx, sz, height, base_r, tiers, seed, lean_x, lean_z, style) in enumerate(
        spruce_specs
    ):
        ground_y = sample_terrain_height(sx, sz)
        split_y = height * 0.45
        root_empty = create_empty(f"SpruceTree_{idx}", mat_three_to_bl(sx, ground_y, sz))
        upper_empty = create_empty(
            f"SpruceTree_{idx}_Upper", mat_three_to_bl(0.0, split_y, 0.0), parent=root_empty
        )

        bm_low_wood, bm_low_needles, bm_low_snow = bmesh.new(), bmesh.new(), bmesh.new()
        bm_up_wood, bm_up_needles, bm_up_snow = bmesh.new(), bmesh.new(), bmesh.new()

        trunk_r = 0.105 + height * 0.017

        p1 = _trunk_offset_at(split_y * 0.28, height, seed, style, lean_x, lean_z)
        p2 = _trunk_offset_at(split_y * 0.65, height, seed, style, lean_x, lean_z)
        p3 = _trunk_offset_at(split_y + 0.06, height, seed, style, lean_x, lean_z)
        low_trunk_pts = [
            to_bl(0.0, -0.22, 0.0),
            to_bl(p1[0], split_y * 0.28, p1[1]),
            to_bl(p2[0], split_y * 0.65, p2[1]),
            to_bl(p3[0], split_y + 0.06, p3[1]),
        ]
        add_tapered_tube(
            bm_low_wood,
            low_trunk_pts,
            trunk_r * 1.42,
            trunk_r * 0.62,
            sides=8,
            knurl=0.14,
            seed=seed,
            uv_v_scale=3.2,
        )

        for rf in range(5):
            ra = (rf / 5.0) * math.tau + seed + hash3(seed, rf, 3.1) * 0.45
            rdx, rdz = math.cos(ra), math.sin(ra)
            reach = trunk_r * (2.4 + hash3(seed, rf, 7.2) * 1.4)
            add_tapered_tube(
                bm_low_wood,
                [
                    to_bl(rdx * trunk_r * 0.45, 0.30, rdz * trunk_r * 0.45),
                    to_bl(rdx * reach * 0.58, 0.08, rdz * reach * 0.58),
                    to_bl(rdx * reach, -0.16, rdz * reach),
                ],
                trunk_r * 0.44,
                trunk_r * 0.13,
                sides=5,
                knurl=0.12,
                seed=seed + rf,
                cap_end=False,
            )

        for ds in range(3):
            da = seed * 1.7 + ds * 2.15
            dy_s = height * (0.10 + ds * 0.06)
            ox_s, oz_s = _trunk_offset_at(dy_s, height, seed, style, lean_x, lean_z)
            dlen = base_r * (0.28 + hash3(seed, ds, 9.1) * 0.22)
            add_tapered_tube(
                bm_low_wood,
                [
                    to_bl(ox_s, dy_s, oz_s),
                    to_bl(
                        ox_s + math.sin(da) * dlen * 0.55,
                        dy_s - 0.06,
                        oz_s + math.cos(da) * dlen * 0.55,
                    ),
                    to_bl(
                        ox_s + math.sin(da) * dlen,
                        dy_s - 0.14,
                        oz_s + math.cos(da) * dlen,
                    ),
                ],
                0.022,
                0.006,
                sides=4,
                knurl=0.14,
                seed=seed + ds,
                cap_end=False,
            )

        up_trunk_pts = []
        for k in range(5):
            uf = k / 4.0
            wy = split_y + uf * (height * 0.96 - split_y)
            ox_u, oz_u = _trunk_offset_at(wy, height, seed, style, lean_x, lean_z)
            up_trunk_pts.append(to_bl(ox_u, wy - split_y, oz_u))
        add_tapered_tube(
            bm_up_wood,
            up_trunk_pts,
            trunk_r * 0.64,
            0.015,
            sides=7,
            knurl=0.11,
            seed=seed + 5.0,
            uv_v_scale=3.2,
        )

        total_tiers = tiers
        for tier in range(total_tiers):
            frac = tier / max(1, total_tiers - 1)
            start_f = 0.20 if style == "gnarled" else 0.16
            local_y = height * (start_f + frac * (0.94 - start_f))
            is_upper = local_y >= split_y
            rel_y = local_y - split_y if is_upper else local_y
            env = (1.0 - (frac**1.05) * 0.72) * (
                0.88 + 0.24 * math.sin(frac * math.pi * 1.1 + 0.25)
            )
            tier_r = base_r * env
            count = max(4, round((6.6 if style == "gnarled" else 7.2) - frac * 2.4))
            golden = tier * 2.39996 + seed * 1.37

            for b in range(count):
                h1 = hash3(seed + tier * 13, b * 17, 1.1)
                h2 = hash3(seed + tier * 29, b * 23, 5.7)
                h3 = hash3(seed + tier * 41, b * 31, 9.3)
                if frac < 0.62 and h3 < 0.14:
                    continue
                yaw = golden + (b / count) * math.tau + (h1 - 0.5) * 0.58
                wind_dot = math.cos(yaw) * 0.20 + math.sin(yaw) * (0.14 if lean_x >= 0 else -0.14)
                asym_scale = max(0.64, 0.82 + h2 * 0.48 + wind_dot)
                b_len = tier_r * asym_scale
                b_wid = tier_r * (0.34 + h1 * 0.15)
                pitch = 0.22 + (1.0 - frac) * 0.26 + (h1 - 0.5) * 0.14
                ox, oz = _trunk_offset_at(local_y, height, seed, style, lean_x, lean_z)
                origin = Vector((ox, rel_y + (h2 - 0.5) * 0.10, oz))

                target_w = bm_up_wood if is_upper else bm_low_wood
                target_n = bm_up_needles if is_upper else bm_low_needles
                target_s = bm_up_snow if is_upper else bm_low_snow
                add_frond_spray(
                    target_w,
                    target_n,
                    target_s,
                    origin,
                    yaw,
                    pitch,
                    b_len,
                    b_wid,
                    seed + tier * 3.1 + b * 1.7,
                    add_snow=(h2 > 0.05),
                )

                if frac < 0.68 and b_len > 0.74 and h3 > 0.42:
                    sub_side = 1.0 if h1 > 0.5 else -1.0
                    sub_yaw = yaw + sub_side * (0.46 + h2 * 0.22)
                    sub_d = b_len * 0.44
                    sub_origin = Vector(
                        (
                            ox + math.sin(yaw) * sub_d,
                            origin.y - math.sin(pitch) * sub_d - 0.05,
                            oz + math.cos(yaw) * sub_d,
                        )
                    )
                    add_frond_spray(
                        target_w,
                        target_n,
                        target_s,
                        sub_origin,
                        sub_yaw,
                        pitch * 0.88,
                        b_len * 0.58,
                        b_wid * 0.88,
                        seed + tier * 7.3 + b * 4.1,
                        add_snow=(h1 > 0.10),
                    )

        top_ox, top_oz = _trunk_offset_at(height * 0.95, height, seed, style, lean_x, lean_z)
        crown_rel_y = height * 0.93 - split_y
        for ti_a in range(6):
            ta = seed + ti_a * (math.tau / 6.0) + 0.25
            add_frond_spray(
                bm_up_wood,
                bm_up_needles,
                bm_up_snow,
                Vector((top_ox, crown_rel_y - 0.07 + (ti_a % 2) * 0.04, top_oz)),
                ta,
                0.16 + (ti_a % 2) * 0.08,
                0.42 + (ti_a % 2) * 0.10,
                0.20,
                seed + 99.0 + ti_a * 4.3,
                add_snow=True,
            )
        cap_rx = 0.135
        cap_ry = 0.072
        cap_rz = 0.125
        cap_center_y = crown_rel_y + 0.048
        add_sculpted_boulder(
            bm_up_snow,
            (top_ox, cap_center_y, top_oz),
            cap_rx,
            cap_ry,
            cap_rz,
            seed + 310.0,
            subdiv=2,
        )
        create_empty(
            f"SpruceTree_{idx}_CrownPerch",
            mat_three_to_bl(top_ox, cap_center_y + cap_ry * 0.88, top_oz),
            parent=upper_empty,
        )

        create_mesh_object(
            f"SpruceTree_{idx}_Bark",
            bm_low_wood,
            mats["bark"],
            parent=root_empty,
            bake_ao=False,
            auto_uv_scale=None,
        )
        create_mesh_object(
            f"SpruceTree_{idx}_Needles",
            bm_low_needles,
            mats["spruce"],
            parent=root_empty,
            bake_ao=False,
            auto_uv_scale=None,
        )
        create_mesh_object(
            f"SpruceTree_{idx}_Snow",
            bm_low_snow,
            mats["snow"],
            parent=root_empty,
            bake_ao=True,
            ao_rays=8,
            ao_dist=0.45,
            auto_uv_scale=None,
        )

        create_mesh_object(
            f"SpruceTree_{idx}_Upper_Bark",
            bm_up_wood,
            mats["bark"],
            parent=upper_empty,
            bake_ao=False,
            auto_uv_scale=None,
        )
        create_mesh_object(
            f"SpruceTree_{idx}_Upper_Needles",
            bm_up_needles,
            mats["spruce"],
            parent=upper_empty,
            bake_ao=False,
            auto_uv_scale=None,
        )
        create_mesh_object(
            f"SpruceTree_{idx}_Upper_Snow",
            bm_up_snow,
            mats["snow"],
            parent=upper_empty,
            bake_ao=True,
            ao_rays=8,
            ao_dist=0.45,
            auto_uv_scale=None,
        )

    # Weeping Bamboo Grove
    bm_culms = bmesh.new()
    bm_leaves = bmesh.new()
    uv_l = bm_leaves.loops.layers.uv.verify()
    bamboo_specs = [
        (3.65, -1.65, 2.55, 0.021, 0.34, 0.42, 1.4),
        (3.88, -1.82, 2.85, 0.023, 0.28, 0.36, 3.9),
        (4.08, -1.52, 2.25, 0.019, 0.42, 0.46, 6.2),
        (-4.55, 0.65, 2.60, 0.021, 0.42, 0.30, 9.5),
        (-4.72, 0.92, 2.30, 0.019, 0.48, 0.34, 12.1),
    ]
    for bx, bz, bh, brad, lx, lz, seed in bamboo_specs:
        gy = sample_terrain_height(bx, bz) - 0.06
        pts = [
            to_bl(bx + lx * (t**1.8), gy + bh * t, bz + lz * (t**1.8))
            for t in [i / 7.0 for i in range(8)]
        ]
        add_tapered_tube(bm_culms, pts, brad, brad * 0.42, sides=6, uv_v_scale=6.0)
        for k in range(4, 8):
            t = k / 7.0
            cx = bx + lx * (t**1.8)
            cy = gy + bh * t
            cz = bz + lz * (t**1.8)
            for l_i in range(6):
                la = seed + k * 2.1 + (l_i / 6.0) * math.pi * 2.0
                llen = 0.24 + hash3(seed, k, l_i) * 0.14
                ldx, ldz = math.cos(la), math.sin(la)
                lsx, lsz = -ldz, ldx
                v0 = bm_leaves.verts.new(to_bl(cx, cy, cz))
                v1 = bm_leaves.verts.new(
                    to_bl(
                        cx + ldx * llen * 0.45 - lsx * 0.024,
                        cy + 0.01 - 0.02,
                        cz + ldz * llen * 0.45 - lsz * 0.024,
                    )
                )
                v2 = bm_leaves.verts.new(to_bl(cx + ldx * llen, cy - 0.085, cz + ldz * llen))
                v3 = bm_leaves.verts.new(
                    to_bl(
                        cx + ldx * llen * 0.45 + lsx * 0.024,
                        cy + 0.01 - 0.02,
                        cz + ldz * llen * 0.45 + lsz * 0.024,
                    )
                )
                with contextlib.suppress(ValueError):
                    f = bm_leaves.faces.new((v0, v1, v2, v3))
                    f.loops[0][uv_l].uv = (0.5, 0.0)
                    f.loops[1][uv_l].uv = (0.0, 0.5)
                    f.loops[2][uv_l].uv = (0.5, 1.0)
                    f.loops[3][uv_l].uv = (1.0, 0.5)
    bamboo_root = create_empty("WeepingBambooGrove")
    create_mesh_object(
        "Bamboo_Culms",
        bm_culms,
        mats["bamboo"],
        parent=bamboo_root,
        bake_ao=False,
        auto_uv_scale=None,
    )
    create_mesh_object(
        "Bamboo_Leaves",
        bm_leaves,
        mats["bamboo_leaf"],
        parent=bamboo_root,
        bake_ao=False,
        auto_uv_scale=None,
    )
