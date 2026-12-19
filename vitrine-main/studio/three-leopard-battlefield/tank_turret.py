"""Leopard 2A7V turret, MG3, PERI-R17 sight, and Rh-120 L/55A1 gun barrel builders."""

from __future__ import annotations

import math

import bmesh
import bpy
from _shared.bpy_utils import add_bevel, create_loft_mesh
from mesh_helpers import (
    create_tube_along_curve,
    join_objects_preserve_smooth,
    make_box,
    make_cylinder,
    make_mesh,
)


def build_leopard_turret() -> dict[str, bpy.types.Object]:
    armor_parts: list[bpy.types.Object] = []
    acc_parts: list[bpy.types.Object] = []

    acc_parts.append(make_cylinder("tr_ring", 0.78, 0.78, 0.08, 28, (0.0, 0.0, 0.02), smooth=True))

    bm_core = bmesh.new()
    bot_pts = [
        (-0.86, -1.68, 0.06),
        (0.86, -1.68, 0.06),
        (1.06, -0.36, 0.05),
        (1.03, 0.70, 0.06),
        (-1.03, 0.70, 0.06),
        (-1.06, -0.36, 0.05),
    ]
    top_pts = [
        (-0.78, -1.60, 0.65),
        (0.78, -1.60, 0.65),
        (0.92, -0.34, 0.68),
        (0.89, 0.70, 0.68),
        (-0.89, 0.70, 0.68),
        (-0.92, -0.34, 0.68),
    ]
    vb = [bm_core.verts.new(p) for p in bot_pts]
    vt = [bm_core.verts.new(p) for p in top_pts]
    bm_core.faces.new(vt)
    bm_core.faces.new(list(reversed(vb)))
    for i in range(6):
        j = (i + 1) % 6
        bm_core.faces.new((vb[i], vb[j], vt[j], vt[i]))
    core_ob = make_mesh("tr_core", bm_core, smooth=False)
    add_bevel(core_ob, 0.018, 2, 24.0)
    armor_parts.append(core_ob)

    # Arrowhead Sloped Composite Wedge Cheeks (Keilpanzerung)
    for side in (-1, 1):
        bm_w = bmesh.new()
        s = float(side)
        pts = [
            (s * 0.25, 0.62, 0.08),
            (s * 0.25, 0.62, 0.68),
            (s * 0.94, 0.54, 0.67),
            (s * 1.07, 0.54, 0.11),
            (s * 0.27, 1.74, 0.37),
            (s * 1.02, 1.10, 0.36),
            (s * 0.26, 1.24, 0.66),
            (s * 0.90, 0.88, 0.65),
            (s * 0.27, 1.26, 0.11),
            (s * 0.98, 0.88, 0.13),
        ]
        v = [bm_w.verts.new(p) for p in pts]
        faces_spec = [
            (v[0], v[1], v[2], v[3]),
            (v[1], v[6], v[7], v[2]),
            (v[6], v[4], v[5], v[7]),
            (v[4], v[8], v[9], v[5]),
            (v[8], v[0], v[3], v[9]),
            (v[0], v[8], v[4], v[6], v[1]),
            (v[3], v[2], v[7], v[5], v[9]),
        ]
        for fverts in faces_spec:
            bm_w.faces.new(fverts if side > 0 else tuple(reversed(fverts)))
        wedge_ob = make_mesh(f"tr_wedge_{side}", bm_w, smooth=False)
        add_bevel(wedge_ob, 0.016, 2, 20.0)
        armor_parts.append(wedge_ob)

        armor_parts.append(
            make_box(
                f"tr_whinge_{side}",
                (0.14, 0.20, 0.055),
                (s * 0.60, 0.72, 0.685),
                rot_deg=(0.0, 0.0, s * -22.0),
                bevel=0.008,
            )
        )
        for bi in range(4):
            bf = bi / 3.0
            bx = s * (0.34 + bf * 0.54)
            by = 1.12 - bf * 0.26
            acc_parts.append(
                make_cylinder(
                    f"tr_wbolt_{side}_{bi}", 0.015, 0.015, 0.030, 6, (bx, by, 0.665), smooth=False
                )
            )
        acc_parts.append(
            make_cylinder(
                f"tr_eye_{side}",
                0.032,
                0.032,
                0.04,
                14,
                (s * 0.90, 0.54, 0.68),
                rot_deg=(0.0, 90.0, 0.0),
                smooth=True,
            )
        )

        armor_parts.append(
            make_box(
                f"tr_smod_f_{side}",
                (0.135, 0.56, 0.53),
                (s * 1.045, 0.24, 0.37),
                rot_deg=(0.0, s * 10.0, s * 2.5),
                bevel=0.018,
            )
        )
        armor_parts.append(
            make_box(
                f"tr_smod_r_{side}",
                (0.135, 0.52, 0.53),
                (s * 1.035, -0.32, 0.37),
                rot_deg=(0.0, s * 10.0, s * 2.0),
                bevel=0.018,
            )
        )
        for hy in (0.48, 0.00, -0.54):
            acc_parts.append(
                make_cylinder(
                    f"tr_shinge_{side}_{hy}",
                    0.018,
                    0.018,
                    0.065,
                    10,
                    (s * 1.03, hy, 0.635),
                    smooth=True,
                )
            )
        acc_parts.append(
            create_tube_along_curve(
                f"tr_grab_{side}",
                [
                    (s * 0.91, -0.10, 0.69),
                    (s * 0.95, -0.10, 0.74),
                    (s * 0.95, -0.54, 0.74),
                    (s * 0.91, -0.54, 0.69),
                ],
                [0.012] * 4,
                n_seg=8,
            )
        )

    # EMES-15 Gunner Thermal Sight Doghouse
    armor_parts.append(
        make_box("tr_emes_hood", (0.34, 0.44, 0.19), (0.48, 0.88, 0.69), bevel=0.014)
    )
    acc_parts.append(make_box("tr_emes_lens", (0.24, 0.055, 0.12), (0.48, 1.09, 0.69), bevel=0.005))
    for sh_s in (-1, 1):
        armor_parts.append(
            make_box(
                f"tr_emes_sh_{sh_s}",
                (0.045, 0.14, 0.15),
                (0.48 + sh_s * 0.16, 1.13, 0.69),
                rot_deg=(0.0, 0.0, sh_s * 14.0),
                bevel=0.006,
            )
        )
    armor_parts.append(
        make_box(
            "tr_emes_brow",
            (0.38, 0.16, 0.04),
            (0.48, 1.11, 0.775),
            rot_deg=(-6.0, 0.0, 0.0),
            bevel=0.006,
        )
    )

    acc_parts.append(make_box("tr_mantlet_blk", (0.50, 0.44, 0.42), (0.0, 0.94, 0.39), bevel=0.016))
    acc_parts.append(
        make_cylinder(
            "tr_coax_port",
            0.028,
            0.028,
            0.18,
            14,
            (-0.17, 1.14, 0.38),
            rot_deg=(90.0, 0.0, 0.0),
            smooth=True,
        )
    )

    armor_parts.append(
        make_cylinder(
            "tr_cmd_ring", 0.28, 0.30, 0.09, 24, (0.42, -0.18, 0.71), bevel=0.01, smooth=True
        )
    )
    armor_parts.append(
        make_cylinder(
            "tr_cmd_lid", 0.24, 0.24, 0.045, 24, (0.42, -0.22, 0.765), bevel=0.008, smooth=True
        )
    )
    for vi in range(6):
        ang = (vi / 6.0) * math.tau + 0.3
        acc_parts.append(
            make_box(
                f"tr_cperi_{vi}",
                (0.07, 0.04, 0.045),
                (0.42 + math.cos(ang) * 0.265, -0.18 + math.sin(ang) * 0.265, 0.73),
                rot_deg=(0.0, 0.0, math.degrees(ang) + 90.0),
                bevel=0.004,
            )
        )
    armor_parts.append(
        make_cylinder(
            "tr_ldr_ring", 0.26, 0.28, 0.075, 24, (-0.42, -0.05, 0.71), bevel=0.01, smooth=True
        )
    )
    armor_parts.append(
        make_cylinder(
            "tr_ldr_lid", 0.23, 0.23, 0.042, 24, (-0.42, -0.05, 0.758), bevel=0.008, smooth=True
        )
    )

    acc_parts.append(
        make_cylinder("tr_met_mast", 0.018, 0.015, 0.34, 12, (-0.64, -1.28, 0.85), smooth=True)
    )
    acc_parts.append(
        make_cylinder(
            "tr_met_cap", 0.036, 0.028, 0.07, 14, (-0.64, -1.28, 1.03), bevel=0.005, smooth=True
        )
    )

    armor_parts.append(
        make_box("tr_blowout_l", (0.64, 0.74, 0.055), (-0.36, -1.10, 0.695), bevel=0.01)
    )
    armor_parts.append(
        make_box("tr_blowout_r", (0.64, 0.74, 0.055), (0.36, -1.10, 0.695), bevel=0.01)
    )
    armor_parts.append(make_box("tr_a7v_apu", (0.48, 0.46, 0.24), (0.58, -1.36, 0.77), bevel=0.012))
    acc_parts.append(make_box("tr_apu_vent", (0.36, 0.05, 0.14), (0.58, -1.60, 0.77), bevel=0.004))

    for side in (-1, 1):
        s = float(side)
        acc_parts.append(
            make_box(
                f"tr_smk_brk_{side}",
                (0.12, 0.58, 0.18),
                (s * 1.11, -0.58, 0.43),
                rot_deg=(0.0, s * 10.0, s * -6.0),
                bevel=0.008,
            )
        )
        for row in range(2):
            for col in range(4):
                ty = -0.78 + col * 0.13
                tz = 0.45 + row * 0.098
                tx = s * (1.16 + row * 0.03)
                yaw = s * (24.0 + col * 7.0)
                pitch = 38.0 + row * 9.0
                acc_parts.append(
                    make_cylinder(
                        f"tr_smk_{side}_{row}_{col}",
                        0.035,
                        0.039,
                        0.29,
                        16,
                        (tx, ty, tz),
                        rot_deg=(90.0 - pitch, 0.0, -yaw),
                        bevel=0.005,
                        smooth=True,
                    )
                )

    for rz in (0.28, 0.45, 0.62):
        rail_pts = [
            (-0.92, -1.25, rz),
            (-0.96, -1.88, rz),
            (-0.78, -1.98, rz),
            (0.78, -1.98, rz),
            (0.96, -1.88, rz),
            (0.92, -1.25, rz),
        ]
        acc_parts.append(
            create_tube_along_curve(f"tr_rack_rail_{rz}", rail_pts, [0.016] * 6, n_seg=8)
        )
    for rx, ry in [(-0.96, -1.86), (-0.42, -1.98), (0.0, -1.98), (0.42, -1.98), (0.96, -1.86)]:
        acc_parts.append(
            create_tube_along_curve(
                f"tr_rack_post_{rx}_{ry}", [(rx, ry, 0.24), (rx, ry, 0.64)], [0.015, 0.015], n_seg=8
            )
        )
    armor_parts.append(
        make_box("tr_crate_l", (0.48, 0.24, 0.26), (-0.42, -1.82, 0.44), bevel=0.012)
    )
    armor_parts.append(make_box("tr_crate_c", (0.44, 0.22, 0.22), (0.14, -1.83, 0.42), bevel=0.012))
    acc_parts.append(make_box("tr_jerry_r", (0.22, 0.16, 0.30), (0.62, -1.82, 0.46), bevel=0.012))
    armor_parts.append(
        make_cylinder(
            "tr_tarp_roll",
            0.088,
            0.088,
            0.72,
            18,
            (-0.16, -1.86, 0.66),
            rot_deg=(0.0, 90.0, 0.0),
            smooth=True,
        )
    )

    for side in (-1, 1):
        acc_parts.append(
            make_cylinder(
                f"tr_ant_base_{side}",
                0.034,
                0.024,
                0.14,
                14,
                (side * 0.76, -1.52, 0.74),
                smooth=True,
            )
        )

    return {
        "LeopardTurretArmor": join_objects_preserve_smooth(
            "LeopardTurretArmor", armor_parts, smooth=None
        ),
        "LeopardTurretAcc": join_objects_preserve_smooth(
            "LeopardTurretAcc", acc_parts, smooth=None
        ),
    }


def build_leopard_mg3() -> bpy.types.Object:
    """Loader's roof-mounted MG3 machine gun pivoted at MG3Pivot (0, 0, 0)."""
    parts = [
        make_cylinder("mg_pintle", 0.022, 0.028, 0.24, 14, (0.0, 0.0, 0.10), smooth=True),
        make_box(
            "mg_recv", (0.068, 0.36, 0.088), (0.0, 0.04, 0.22), rot_deg=(4.0, 0.0, 0.0), bevel=0.007
        ),
        make_cylinder(
            "mg_bbl",
            0.022,
            0.016,
            0.50,
            16,
            (0.0, 0.41, 0.245),
            rot_deg=(94.0, 0.0, 0.0),
            smooth=True,
        ),
        make_box(
            "mg_stock",
            (0.055, 0.18, 0.095),
            (0.0, -0.20, 0.19),
            rot_deg=(-8.0, 0.0, 0.0),
            bevel=0.007,
        ),
        make_box("mg_ammo", (0.11, 0.16, 0.14), (-0.10, 0.04, 0.20), bevel=0.008),
    ]
    return join_objects_preserve_smooth("LeopardMG3", parts, smooth=None)


def build_leopard_peri_sight() -> bpy.types.Object:
    parts = [
        make_cylinder(
            "pr_ped", 0.098, 0.112, 0.15, 22, (0.0, 0.0, 0.075), bevel=0.009, smooth=True
        ),
        make_cylinder(
            "pr_ring", 0.116, 0.116, 0.028, 22, (0.0, 0.0, 0.145), bevel=0.004, smooth=True
        ),
        make_box("pr_head", (0.21, 0.23, 0.19), (0.0, 0.02, 0.24), bevel=0.022),
        make_box(
            "pr_visor",
            (0.23, 0.12, 0.042),
            (0.0, 0.135, 0.32),
            rot_deg=(12.0, 0.0, 0.0),
            bevel=0.006,
        ),
        make_box("pr_lens", (0.135, 0.05, 0.092), (0.0, 0.13, 0.24), bevel=0.005),
    ]
    return join_objects_preserve_smooth("LeopardPeriSight", parts, smooth=None)


def build_leopard_gun_barrel() -> bpy.types.Object:
    """32-segment Rheinmetall 120mm Rh-120 L/55A1 smoothbore barrel with bore evacuator and MRS."""
    parts: list[bpy.types.Object] = [
        make_box("gn_mantlet", (0.34, 0.44, 0.28), (0.0, 0.12, 0.0), bevel=0.018),
        make_cylinder(
            "gn_collar",
            0.128,
            0.108,
            0.30,
            32,
            (0.0, 0.44, 0.0),
            rot_deg=(90.0, 0.0, 0.0),
            smooth=True,
        ),
    ]

    barrel_profile = [
        (0.55, 0.106),
        (0.84, 0.100),
        (1.18, 0.093),
        (1.27, 0.089),
        (1.33, 0.126),
        (1.37, 0.137),
        (1.86, 0.137),
        (1.91, 0.124),
        (1.97, 0.084),
        (2.48, 0.079),
        (3.04, 0.073),
        (3.52, 0.068),
        (3.60, 0.075),
        (3.73, 0.076),
        (3.745, 0.070),
        (3.745, 0.056),
        (3.26, 0.054),
    ]
    n_seg = 32
    rings = []
    for y_pos, rad in barrel_profile:
        z_off = 0.013 if 1.32 <= y_pos <= 1.92 else 0.0
        rings.append(
            [
                (
                    math.cos((s / n_seg) * math.tau) * rad,
                    y_pos,
                    z_off + math.sin((s / n_seg) * math.tau) * rad,
                )
                for s in range(n_seg)
            ]
        )
    parts.append(create_loft_mesh("gn_tube", rings, cap_start=True, cap_end=True, smooth=True))

    for cy, cr in [(0.86, 0.104), (1.16, 0.096), (2.28, 0.084), (2.78, 0.079), (3.26, 0.075)]:
        parts.append(
            make_cylinder(
                f"gn_clamp_{cy}",
                cr,
                cr,
                0.048,
                28,
                (0.0, cy, 0.0),
                rot_deg=(90.0, 0.0, 0.0),
                bevel=0.005,
                smooth=True,
            )
        )

    parts.append(make_box("gn_mrs_post", (0.028, 0.045, 0.095), (0.0, 3.68, 0.105), bevel=0.005))
    parts.append(
        make_cylinder(
            "gn_mrs_head",
            0.023,
            0.023,
            0.062,
            18,
            (0.0, 3.68, 0.155),
            rot_deg=(90.0, 0.0, 0.0),
            smooth=True,
        )
    )
    return join_objects_preserve_smooth("LeopardGunBarrel", parts, smooth=None)
