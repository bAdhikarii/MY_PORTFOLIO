"""Jiangnan cottage builder (stone plinth, cedar walls, lattice windows, firewood)."""

from __future__ import annotations

import contextlib
import math

import bmesh
import bpy
from cottage_roof import build_cottage_roof
from mesh_helpers import (
    add_beveled_box,
    add_sculpted_boulder,
    add_tapered_tube,
    create_empty,
    create_mesh_object,
)
from terrain import hash3, mat_three_to_bl, sample_terrain_height, to_bl


def build_cottage(mats: dict[str, bpy.types.Material]) -> None:
    print(
        "[arch] Sculpting Jiangnan snowy cottage (individual clay tiles, stone plinth, lattice), stone lantern & timber jetty..."
    )
    cot_x, cot_z = -3.92, -1.94
    cot_y = sample_terrain_height(cot_x, cot_z) - 0.02
    cottage_root = create_empty("CottageGroup", mat_three_to_bl(cot_x, cot_y, cot_z, ry=0.44))

    body_w, body_d = 2.08, 1.48
    plinth_h, wall_h = 0.28, 1.12
    eave_y = plinth_h + wall_h
    ridge_y = eave_y + 0.64

    # 3a. Stone Foundation Plinth, Chimney & Stepped Risers
    bm_stone = bmesh.new()
    add_beveled_box(
        bm_stone,
        (0.0, (plinth_h - 0.26) * 0.5, 0.0),
        (body_w + 0.06, plinth_h + 0.26, body_d + 0.06),
    )
    for course in range(2):
        cy = 0.02 + course * 0.145
        for z_sign in (-1.0, 1.0):
            n_blk = 7
            for b in range(n_blk):
                shift = 0.09 if course % 2 == 1 else 0.0
                bx = (
                    -body_w * 0.48
                    + ((b + 0.5) / n_blk) * body_w * 0.96
                    + (shift if b < n_blk - 1 else -shift * 0.5)
                )
                bw = (body_w / n_blk) * (0.86 + hash3(b, course, z_sign) * 0.1)
                bh = 0.125 + hash3(b + 3, course, 1.0) * 0.015
                add_beveled_box(
                    bm_stone,
                    (bx, cy, z_sign * (body_d * 0.5 + 0.055)),
                    (bw, bh, 0.09),
                    bevel=0.012,
                )
        for x_sign in (-1.0, 1.0):
            n_blk = 5
            for b in range(n_blk):
                bz = -body_d * 0.45 + ((b + 0.5) / n_blk) * body_d * 0.90
                bd = (body_d / n_blk) * 0.88
                add_beveled_box(
                    bm_stone,
                    (x_sign * (body_w * 0.5 + 0.055), cy, bz),
                    (0.09, 0.125, bd),
                    bevel=0.012,
                )

    chim_x, chim_z = -0.66, -0.28
    add_beveled_box(bm_stone, (chim_x, ridge_y - 0.06, chim_z), (0.32, 0.90, 0.32), bevel=0.018)
    add_beveled_box(bm_stone, (chim_x, ridge_y + 0.38, chim_z), (0.40, 0.08, 0.40), bevel=0.016)
    for fx, fz, fsx, fsz in (
        (0.0, -0.13, 0.32, 0.06),
        (0.0, 0.13, 0.32, 0.06),
        (-0.13, 0.0, 0.06, 0.22),
        (0.13, 0.0, 0.06, 0.22),
    ):
        add_beveled_box(
            bm_stone, (chim_x + fx, ridge_y + 0.445, chim_z + fz), (fsx, 0.055, fsz), bevel=0.008
        )
    for q in range(5):
        qy = ridge_y - 0.34 + q * 0.165
        add_beveled_box(
            bm_stone,
            (chim_x, qy, chim_z),
            (0.345 + (q % 2) * 0.02, 0.13, 0.345 + ((q + 1) % 2) * 0.02),
            bevel=0.012,
        )

    door_x = -0.34
    step_specs = [
        (0.055, body_d * 0.5 + 0.16, 0.96, 0.34, 0.94, 0.35),
        (-0.120, body_d * 0.5 + 0.44, 1.00, 0.30, 0.98, 0.31),
        (-0.295, body_d * 0.5 + 0.72, 1.04, 0.30, 1.02, 0.31),
        (-0.470, body_d * 0.5 + 1.00, 1.08, 0.30, 1.06, 0.31),
    ]
    for top_y, sc_z, sw, sd, _, _ in step_specs:
        base_bot = -0.78
        sh = top_y - base_bot
        add_beveled_box(bm_stone, (door_x, base_bot + sh * 0.5, sc_z), (sw, sh, sd), bevel=0.012)
    create_mesh_object(
        "Cottage_StonePlinth",
        bm_stone,
        mats["granite"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=14,
        ao_dist=0.55,
        auto_uv_scale=1.3,
    )

    # 3b. Cedar Walls, Timber Beams, Rafters, Door & Lattice Shoji Windows
    bm_wood = bmesh.new()
    bm_trim = bmesh.new()
    bm_panes = bmesh.new()

    add_beveled_box(
        bm_wood, (0.0, plinth_h + wall_h * 0.5, 0.0), (body_w, wall_h, body_d), bevel=0.008
    )
    gv_f = [
        bm_wood.verts.new(to_bl(-body_w * 0.495, eave_y - 0.01, -body_d * 0.5)),
        bm_wood.verts.new(to_bl(-body_w * 0.495, eave_y - 0.01, body_d * 0.5)),
        bm_wood.verts.new(to_bl(-body_w * 0.495, ridge_y, 0.0)),
    ]
    gv_r = [
        bm_wood.verts.new(to_bl(body_w * 0.495, eave_y - 0.01, -body_d * 0.5)),
        bm_wood.verts.new(to_bl(body_w * 0.495, eave_y - 0.01, body_d * 0.5)),
        bm_wood.verts.new(to_bl(body_w * 0.495, ridge_y, 0.0)),
    ]
    bm_wood.faces.new((gv_f[0], gv_f[1], gv_f[2]))
    bm_wood.faces.new((gv_r[2], gv_r[1], gv_r[0]))
    for a, b in ((0, 2), (2, 1), (1, 0)):
        bm_wood.faces.new((gv_f[a], gv_r[a], gv_r[b], gv_f[b]))

    for px in (-body_w * 0.5, 0.02, body_w * 0.5):
        for pz in (-body_d * 0.5, body_d * 0.5):
            add_beveled_box(
                bm_trim,
                (px, plinth_h + wall_h * 0.5, pz),
                (0.088, wall_h + 0.08, 0.088),
                bevel=0.008,
            )
            add_beveled_box(
                bm_trim,
                (px, eave_y - 0.08, pz + (0.14 if pz > 0 else -0.14)),
                (0.06, 0.08, 0.24),
                bevel=0.006,
            )
    for pz in (-body_d * 0.5, body_d * 0.5):
        for by in (plinth_h + 0.03, eave_y - 0.03):
            add_beveled_box(bm_trim, (0.0, by, pz), (body_w + 0.16, 0.075, 0.08), bevel=0.006)
    for px in (-body_w * 0.5, body_w * 0.5):
        add_beveled_box(
            bm_trim, (px, eave_y - 0.03, 0.0), (0.08, 0.075, body_d + 0.16), bevel=0.006
        )

    roof_len = body_w + 0.58
    slope_run = body_d * 0.5 + 0.44
    slope_rise = ridge_y - eave_y + 0.06
    roof_pitch = math.atan2(slope_rise, slope_run)
    for i in range(11):
        rx = -roof_len * 0.46 + (i / 10.0) * roof_len * 0.92
        for z_sign in (1.0, -1.0):
            add_beveled_box(
                bm_trim,
                (rx, eave_y + slope_rise * 0.44, z_sign * slope_run * 0.5),
                (0.042, 0.054, slope_run + 0.12),
                rot_three=(z_sign * roof_pitch, 0.0, 0.0),
                bevel=0.004,
            )

    door_w, door_h = 0.62, 0.96
    add_beveled_box(
        bm_trim,
        (door_x, plinth_h + door_h * 0.5, body_d * 0.5 + 0.018),
        (door_w + 0.10, door_h + 0.06, 0.065),
        bevel=0.006,
    )
    for side in (-1.0, 1.0):
        add_beveled_box(
            bm_wood,
            (door_x + side * door_w * 0.245, plinth_h + door_h * 0.5, body_d * 0.5 + 0.034),
            (door_w * 0.47, door_h - 0.02, 0.035),
            bevel=0.004,
        )
    tread_h = 0.056
    for top_y, sc_z, _, _, tw, td in step_specs:
        add_beveled_box(
            bm_wood,
            (door_x, top_y + tread_h * 0.5 - 0.004, sc_z + 0.005),
            (tw, tread_h, td),
            bevel=0.007,
        )

    def add_lattice_window(wx: float, wy: float, wz: float, w: float, h: float, yaw: float) -> None:
        m = mat_three_to_bl(wx, wy, wz, ry=yaw)
        uv_p = bm_panes.loops.layers.uv.verify()
        hw, hh = (w - 0.03) * 0.5, (h - 0.03) * 0.5
        pverts = [
            bm_panes.verts.new(m @ to_bl(-hw, -hh, 0.008)),
            bm_panes.verts.new(m @ to_bl(hw, -hh, 0.008)),
            bm_panes.verts.new(m @ to_bl(hw, hh, 0.008)),
            bm_panes.verts.new(m @ to_bl(-hw, hh, 0.008)),
        ]
        f = bm_panes.faces.new(pverts)
        for lp, uvc in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1)), strict=True):
            lp[uv_p].uv = uvc

        bars = [
            (0.0, hh, 0.018, w + 0.04, 0.034, 0.042),
            (0.0, -hh, 0.018, w + 0.04, 0.034, 0.042),
            (-hw, 0.0, 0.018, 0.034, h, 0.042),
            (hw, 0.0, 0.018, 0.034, h, 0.042),
            (0.0, -hh - 0.025, 0.032, w + 0.10, 0.038, 0.085),
        ]
        cols = 4 if w > 0.62 else 3
        for c in range(1, cols):
            bars.append((-w * 0.5 + (c / cols) * w, 0.0, 0.018, 0.015, h - 0.02, 0.024))
        for r in range(1, 3):
            bars.append((0.0, -h * 0.5 + (r / 3.0) * h, 0.018, w - 0.02, 0.015, 0.024))
        for bx, by, bz, bsx, bsy, bsz in bars:
            tmp = bmesh.new()
            bmesh.ops.create_cube(tmp, size=1.0)
            for v in tmp.verts:
                v.co = m @ to_bl(bx + v.co.x * bsx, by + v.co.z * bsy, bz - v.co.y * bsz)
            vmap = [bm_trim.verts.new(v.co) for v in tmp.verts]
            tmp.verts.index_update()
            for face in tmp.faces:
                with contextlib.suppress(ValueError):
                    bm_trim.faces.new([vmap[v.index] for v in face.verts])
            tmp.free()

    add_lattice_window(0.52, plinth_h + 0.62, body_d * 0.5 + 0.012, 0.66, 0.56, 0.0)
    add_lattice_window(body_w * 0.5 + 0.012, plinth_h + 0.62, 0.04, 0.72, 0.54, math.pi * 0.5)
    add_lattice_window(
        door_x, plinth_h + door_h - 0.11, body_d * 0.5 + 0.045, door_w - 0.08, 0.14, 0.0
    )

    eave_lan_piv = create_empty(
        "Cottage_EaveLanternPivot",
        mat_three_to_bl(door_x + 0.42, eave_y - 0.06, body_d * 0.5 + 0.28),
        parent=cottage_root,
    )
    bm_el_trim = bmesh.new()
    bm_el_core = bmesh.new()
    add_tapered_tube(
        bm_el_trim, [to_bl(0.0, 0.0, 0.0), to_bl(0.0, -0.12, 0.0)], 0.004, 0.004, sides=5
    )
    add_tapered_tube(
        bm_el_trim, [to_bl(0.0, -0.115, 0.0), to_bl(0.0, -0.14, 0.0)], 0.056, 0.074, sides=6
    )
    add_tapered_tube(
        bm_el_trim, [to_bl(0.0, -0.275, 0.0), to_bl(0.0, -0.30, 0.0)], 0.066, 0.048, sides=6
    )
    add_tapered_tube(
        bm_el_core, [to_bl(0.0, -0.135, 0.0), to_bl(0.0, -0.28, 0.0)], 0.058, 0.054, sides=6
    )
    create_mesh_object(
        "Cottage_EaveLanternCage",
        bm_el_trim,
        mats["dark_trim"],
        parent=eave_lan_piv,
        bake_ao=False,
        auto_uv_scale=3.0,
    )
    create_mesh_object(
        "Cottage_EaveLanternCore",
        bm_el_core,
        mats["window_glow"],
        parent=eave_lan_piv,
        bake_ao=False,
        auto_uv_scale=None,
    )

    create_mesh_object(
        "Cottage_TimberWalls",
        bm_wood,
        mats["cedar"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=12,
        ao_dist=0.5,
        auto_uv_scale=0.85,
    )
    create_mesh_object(
        "Cottage_TimberTrim",
        bm_trim,
        mats["dark_trim"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=10,
        ao_dist=0.4,
        auto_uv_scale=1.2,
    )
    create_mesh_object(
        "Cottage_WindowPanes",
        bm_panes,
        mats["window_glow"],
        parent=cottage_root,
        bake_ao=False,
        auto_uv_scale=None,
        smooth=False,
    )

    # 3c. Roof Tiles & Snow Blanket
    build_cottage_roof(
        cottage_root,
        mats,
        roof_len=roof_len,
        slope_run=slope_run,
        slope_rise=slope_rise,
        ridge_y=ridge_y,
    )

    # 3d. Stacked Firewood, Stump & Hatchet
    bm_firewood = bmesh.new()
    for sz_r in (-0.42, 0.16):
        add_beveled_box(
            bm_firewood, (body_w * 0.5 + 0.22, -0.14, sz_r), (0.44, 0.38, 0.065), bevel=0.005
        )
    for row in range(3):
        cols = 5 - (row % 2)
        for col in range(cols):
            h1 = hash3(row * 7, col * 11, 2.3)
            lx = body_w * 0.5 + 0.22 + (h1 - 0.5) * 0.04
            ly = 0.08 + row * 0.095
            lz = -0.42 + (col + (row % 2) * 0.45) * 0.145 + (h1 - 0.5) * 0.02
            add_tapered_tube(
                bm_firewood,
                [to_bl(lx - 0.23, ly, lz), to_bl(lx + 0.23, ly, lz)],
                0.052,
                0.048,
                sides=6,
                knurl=0.12,
                seed=h1 * 10.0,
            )
    stump_x, stump_z = body_w * 0.5 + 0.36, body_d * 0.5 + 0.12
    add_tapered_tube(
        bm_firewood,
        [to_bl(stump_x, -0.44, stump_z), to_bl(stump_x, -0.04, stump_z)],
        0.18,
        0.145,
        sides=10,
        knurl=0.09,
        seed=4.2,
    )
    add_tapered_tube(
        bm_firewood,
        [to_bl(stump_x - 0.02, -0.03, stump_z), to_bl(stump_x + 0.16, 0.30, stump_z + 0.06)],
        0.017,
        0.014,
        sides=6,
    )
    create_mesh_object(
        "Cottage_Firewood",
        bm_firewood,
        mats["split_wood"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=10,
        ao_dist=0.35,
        auto_uv_scale=2.0,
    )

    bm_prop_snow = bmesh.new()
    add_sculpted_boulder(
        bm_prop_snow,
        (stump_x + 0.04, -0.028, stump_z - 0.02),
        0.115,
        0.036,
        0.105,
        seed=71.2,
        subdiv=2,
    )
    add_sculpted_boulder(
        bm_prop_snow, (body_w * 0.5 + 0.25, 0.325, -0.14), 0.18, 0.042, 0.28, seed=74.8, subdiv=2
    )
    create_mesh_object(
        "Cottage_PropSnow",
        bm_prop_snow,
        mats["snow"],
        parent=cottage_root,
        bake_ao=True,
        ao_rays=8,
        ao_dist=0.3,
        auto_uv_scale=1.5,
    )

    bm_axe = bmesh.new()
    add_beveled_box(
        bm_axe,
        (stump_x - 0.02, 0.00, stump_z),
        (0.14, 0.085, 0.024),
        rot_three=(0.15, 0.45, -0.50),
        bevel=0.004,
    )
    create_mesh_object(
        "Cottage_Hatchet",
        bm_axe,
        mats["iron"],
        parent=cottage_root,
        bake_ao=False,
        auto_uv_scale=2.0,
    )
