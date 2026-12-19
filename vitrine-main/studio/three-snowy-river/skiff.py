"""Lapstrake clinker cedar skiff and swinging bow lantern builder for `three-snowy-river`."""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Matrix
from mesh_helpers import add_beveled_box, add_tapered_tube, create_empty, create_mesh_object
from terrain import mat_three_to_bl, to_bl


def build_clinker_skiff(mats: dict[str, bpy.types.Material]) -> None:
    print(
        "[skiff] Sculpting lapstrake clinker cedar skiff, curved ribs, woven bamboo canopy, stove & brass lantern..."
    )
    skiff_root = create_empty("SkiffGroup")
    bm_hull = bmesh.new()
    bm_trim = bmesh.new()
    bm_awning = bmesh.new()
    bm_curtain = bmesh.new()
    bm_iron = bmesh.new()
    bm_brass = bmesh.new()
    bm_clay = bmesh.new()
    bm_celadon = bmesh.new()
    bm_crimson = bmesh.new()

    # 1. Lapstrake Clinker Cedar Hull
    len_s, wid_s = 36, 18
    uv_h = bm_hull.loops.layers.uv.verify()
    grid: list[list[bmesh.types.BMVert]] = []
    for ix in range(len_s + 1):
        u = ix / len_s
        t = u * 2.0 - 1.0
        x = t * 1.37
        half_beam = 0.47 * max(0.22, math.sin(u * math.pi) ** 0.54)
        keel_lift = 0.16 * t * t
        sheer = 0.19 * t * t + (0.11 * t * t * t if t > 0 else 0.055 * t * t)
        row: list[bmesh.types.BMVert] = []
        for iz in range(wid_s + 1):
            v = iz / wid_s
            s = v * 2.0 - 1.0
            abs_s = abs(s)
            z = s * half_beam * (0.48 + 0.52 * (abs_s**0.55))
            strake_step = ((abs_s * 5.0) % 1.0) * 0.012 if abs_s > 0.25 else 0.0
            y = -0.04 + keel_lift + (0.265 + sheer - keel_lift) * (abs_s**1.75) + strake_step
            row.append(bm_hull.verts.new(to_bl(x, y, z)))
        grid.append(row)
    for ix in range(len_s):
        for iz in range(wid_s):
            a, b, c, d = (
                grid[ix][iz],
                grid[ix + 1][iz],
                grid[ix + 1][iz + 1],
                grid[ix][iz + 1],
            )
            f = bm_hull.faces.new((a, d, c, b))
            uvs = (
                (ix / len_s * 2.4, iz / wid_s * 2.0),
                (ix / len_s * 2.4, (iz + 1) / wid_s * 2.0),
                ((ix + 1) / len_s * 2.4, (iz + 1) / wid_s * 2.0),
                ((ix + 1) / len_s * 2.4, iz / wid_s * 2.0),
            )
            for lp, uv_c in zip(f.loops, uvs, strict=True):
                lp[uv_h].uv = uv_c

    for s in range(-4, 5):
        add_beveled_box(bm_hull, (0.0, 0.058, s * 0.048), (1.66, 0.022, 0.040), bevel=0.003)
    add_beveled_box(bm_hull, (-0.76, 0.23, 0.0), (0.22, 0.038, 0.66), bevel=0.005)
    add_beveled_box(bm_hull, (0.76, 0.23, 0.0), (0.22, 0.038, 0.66), bevel=0.005)
    add_beveled_box(
        bm_hull, (1.08, 0.32, 0.0), (0.38, 0.034, 0.36), rot_three=(0.0, 0.0, 0.16), bevel=0.005
    )

    for side in (-1.0, 1.0):
        g_pts = []
        for i in range(21):
            u = i / 20.0
            t = u * 2.0 - 1.0
            x = t * 1.37
            hb = 0.47 * max(0.22, math.sin(u * math.pi) ** 0.54)
            sh = 0.19 * t * t + (0.11 * t * t * t if t > 0 else 0.055 * t * t)
            g_pts.append(to_bl(x, 0.235 + sh, side * hb * 1.01))
        add_tapered_tube(bm_trim, g_pts, 0.024, 0.022, sides=6)

    for r in range(13):
        u = 0.12 + (r / 12.0) * 0.76
        t = u * 2.0 - 1.0
        x = t * 1.37
        hb = 0.44 * max(0.24, math.sin(u * math.pi) ** 0.54)
        kl = 0.16 * t * t
        sh = 0.19 * t * t + (0.11 * t * t * t if t > 0 else 0.055 * t * t)
        rib_pts = [
            to_bl(x, 0.22 + sh, -hb * 0.94),
            to_bl(x, 0.045 + kl * 0.8, -hb * 0.46),
            to_bl(x, -0.015 + kl, 0.0),
            to_bl(x, 0.045 + kl * 0.8, hb * 0.46),
            to_bl(x, 0.22 + sh, hb * 0.94),
        ]
        add_tapered_tube(bm_trim, rib_pts, 0.012, 0.012, sides=5, cap_end=False)
    add_beveled_box(
        bm_trim, (1.34, 0.36, 0.0), (0.048, 0.25, 0.25), rot_three=(0.0, 0.0, -0.36), bevel=0.005
    )
    add_beveled_box(
        bm_trim, (-1.34, 0.30, 0.0), (0.048, 0.25, 0.25), rot_three=(0.0, 0.0, 0.34), bevel=0.005
    )

    # 2. Arched Woven Bamboo Canopy + Hoops + Rolled Indigo Curtains
    aw_off_x = -0.28
    uv_a = bm_awning.loops.layers.uv.verify()
    ag: list[list[bmesh.types.BMVert]] = []
    for ix in range(21):
        u = ix / 20.0
        x = aw_off_x - 0.51 + u * 0.98
        crown = math.sin(u * math.pi) * 0.018
        row = []
        for ia in range(25):
            v = ia / 24.0
            ang = (v - 0.5) * math.pi * 1.07
            z = math.sin(ang) * 0.43
            y = 0.225 + math.cos(ang) * (0.46 + crown)
            row.append(bm_awning.verts.new(to_bl(x, y, z)))
        ag.append(row)
    for ix in range(20):
        for ia in range(24):
            a, b, c, d = ag[ix][ia], ag[ix + 1][ia], ag[ix + 1][ia + 1], ag[ix][ia + 1]
            f = bm_awning.faces.new((a, b, c, d))
            uvs = (
                (ix / 20.0 * 1.8, ia / 24.0 * 2.0),
                ((ix + 1) / 20.0 * 1.8, ia / 24.0 * 2.0),
                ((ix + 1) / 20.0 * 1.8, (ia + 1) / 24.0 * 2.0),
                (ix / 20.0 * 1.8, (ia + 1) / 24.0 * 2.0),
            )
            for lp, uv_c in zip(f.loops, uvs, strict=True):
                lp[uv_a].uv = uv_c

    for xp in (-0.50, -0.31, -0.11, 0.09, 0.28, 0.46):
        hp = [
            to_bl(
                aw_off_x + xp,
                0.225 + math.cos((ia / 14.0 - 0.5) * math.pi * 1.07) * 0.474,
                math.sin((ia / 14.0 - 0.5) * math.pi * 1.07) * 0.44,
            )
            for ia in range(15)
        ]
        add_tapered_tube(bm_trim, hp, 0.015, 0.015, sides=6)
    for side in (-1.0, 1.0):
        add_tapered_tube(
            bm_curtain,
            [
                to_bl(aw_off_x - 0.49, 0.255, side * 0.448),
                to_bl(aw_off_x + 0.45, 0.255, side * 0.448),
            ],
            0.036,
            0.038,
            sides=9,
            knurl=0.08,
            seed=side + 2.0,
        )

    # 3. Interior Brazier, Celadon Teapot, Cups, Tray & Bow Crane
    add_beveled_box(
        bm_trim, (-0.04, 0.078, 0.12), (0.32, 0.018, 0.24), rot_three=(0.0, -0.18, 0.0), bevel=0.004
    )
    add_tapered_tube(
        bm_clay,
        [to_bl(-0.28, 0.07, 0.16), to_bl(-0.28, 0.13, 0.16), to_bl(-0.28, 0.20, 0.16)],
        0.068,
        0.080,
        sides=14,
    )
    add_tapered_tube(
        bm_celadon,
        [
            to_bl(-0.28, 0.195, 0.16),
            to_bl(-0.28, 0.24, 0.16),
            to_bl(-0.28, 0.30, 0.16),
            to_bl(-0.28, 0.33, 0.16),
        ],
        0.042,
        0.024,
        sides=14,
    )
    add_tapered_tube(
        bm_celadon, [to_bl(-0.24, 0.24, 0.16), to_bl(-0.20, 0.29, 0.16)], 0.012, 0.007, sides=6
    )
    for cx, cz in ((-0.08, 0.09), (0.02, 0.14)):
        add_tapered_tube(
            bm_celadon, [to_bl(cx, 0.088, cz), to_bl(cx, 0.122, cz)], 0.016, 0.022, sides=10
        )

    add_tapered_tube(
        bm_iron,
        [
            to_bl(0.96, 0.26, -0.26),
            to_bl(1.05, 0.78, -0.32),
            to_bl(1.22, 1.08, -0.36),
            to_bl(1.38, 1.04, -0.38),
        ],
        0.019,
        0.011,
        sides=7,
    )

    create_mesh_object(
        "Skiff_Hull",
        bm_hull,
        mats["cedar"],
        parent=skiff_root,
        bake_ao=True,
        ao_rays=12,
        ao_dist=0.5,
        auto_uv_scale=None,
    )
    create_mesh_object(
        "Skiff_Trim",
        bm_trim,
        mats["dark_trim"],
        parent=skiff_root,
        bake_ao=True,
        ao_rays=10,
        ao_dist=0.35,
        auto_uv_scale=1.5,
    )
    create_mesh_object(
        "Skiff_Awning",
        bm_awning,
        mats["awning"],
        parent=skiff_root,
        bake_ao=True,
        ao_rays=10,
        ao_dist=0.4,
        auto_uv_scale=None,
    )
    create_mesh_object(
        "Skiff_Curtains",
        bm_curtain,
        mats["indigo"],
        parent=skiff_root,
        bake_ao=True,
        ao_rays=8,
        ao_dist=0.3,
        auto_uv_scale=2.0,
    )
    create_mesh_object(
        "Skiff_IronCrane",
        bm_iron,
        mats["iron"],
        parent=skiff_root,
        bake_ao=False,
        auto_uv_scale=2.0,
    )
    create_mesh_object(
        "Skiff_Brazier",
        bm_clay,
        mats["clay"],
        parent=skiff_root,
        bake_ao=True,
        ao_rays=8,
        ao_dist=0.25,
        auto_uv_scale=3.0,
    )
    create_mesh_object(
        "Skiff_Celadon",
        bm_celadon,
        mats["celadon"],
        parent=skiff_root,
        bake_ao=False,
        auto_uv_scale=3.0,
    )

    # 4. Swinging Ornate Hexagonal Bow Lantern (`Skiff_LanternPivot`)
    lan_piv = create_empty(
        "Skiff_LanternPivot", mat_three_to_bl(1.38, 1.03, -0.38), parent=skiff_root
    )
    bm_lframe = bmesh.new()
    add_tapered_tube(
        bm_lframe, [to_bl(0.0, 0.0, 0.0), to_bl(0.0, -0.13, 0.0)], 0.004, 0.004, sides=5
    )
    add_tapered_tube(
        bm_lframe, [to_bl(0.0, -0.125, 0.0), to_bl(0.0, -0.16, 0.0)], 0.095, 0.128, sides=6
    )
    add_tapered_tube(
        bm_lframe, [to_bl(0.0, -0.37, 0.0), to_bl(0.0, -0.405, 0.0)], 0.122, 0.090, sides=6
    )
    for i in range(6):
        a = (i / 6.0) * math.pi * 2.0 + math.pi / 6.0
        add_tapered_tube(
            bm_lframe,
            [
                to_bl(math.cos(a) * 0.106, -0.15, math.sin(a) * 0.106),
                to_bl(math.cos(a) * 0.106, -0.38, math.sin(a) * 0.106),
            ],
            0.006,
            0.006,
            sides=5,
        )
        bmesh.ops.create_icosphere(
            bm_brass,
            subdivisions=1,
            radius=0.011,
            matrix=Matrix.Translation(to_bl(math.cos(a) * 0.122, -0.154, math.sin(a) * 0.122)),
        )
        bmesh.ops.create_icosphere(
            bm_brass,
            subdivisions=1,
            radius=0.010,
            matrix=Matrix.Translation(to_bl(math.cos(a) * 0.118, -0.376, math.sin(a) * 0.118)),
        )
    bmesh.ops.create_icosphere(
        bm_brass,
        subdivisions=2,
        radius=0.020,
        matrix=Matrix.Translation(to_bl(0.0, -0.112, 0.0)),
    )
    bmesh.ops.create_icosphere(
        bm_brass,
        subdivisions=1,
        radius=0.014,
        matrix=Matrix.Translation(to_bl(0.0, -0.416, 0.0)),
    )
    for s in range(5):
        sa = (s / 5.0) * math.pi * 2.0
        add_tapered_tube(
            bm_crimson,
            [
                to_bl(math.cos(sa) * 0.006, -0.432, math.sin(sa) * 0.006),
                to_bl(math.cos(sa) * 0.015, -0.53, math.sin(sa) * 0.015),
            ],
            0.0035,
            0.002,
            sides=4,
        )

    bm_lcore = bmesh.new()
    add_tapered_tube(
        bm_lcore,
        [to_bl(0.0, -0.155, 0.0), to_bl(0.0, -0.375, 0.0)],
        0.098,
        0.092,
        sides=6,
        uv_v_scale=1.0,
    )
    create_mesh_object(
        "Skiff_LanternCore",
        bm_lcore,
        mats["window_glow"],
        parent=lan_piv,
        bake_ao=False,
        auto_uv_scale=None,
    )
    create_mesh_object(
        "Skiff_LanternCage",
        bm_lframe,
        mats["dark_trim"],
        parent=lan_piv,
        bake_ao=False,
        auto_uv_scale=3.0,
    )
    create_mesh_object(
        "Skiff_LanternBrass",
        bm_brass,
        mats["brass"],
        parent=lan_piv,
        bake_ao=False,
        auto_uv_scale=3.0,
    )
    create_mesh_object(
        "Skiff_LanternTassel",
        bm_crimson,
        mats["crimson"],
        parent=lan_piv,
        bake_ao=False,
        auto_uv_scale=3.0,
    )
