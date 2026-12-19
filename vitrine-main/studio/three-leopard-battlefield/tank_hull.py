"""Leopard 2A7V armored hull builder for `three-leopard-battlefield`."""

from __future__ import annotations

import bpy
from mesh_helpers import (
    create_tube_along_curve,
    join_objects_preserve_smooth,
    make_box,
    make_cylinder,
    make_extruded_profile_x,
)


def build_leopard_hull() -> dict[str, bpy.types.Object]:
    armor_parts: list[bpy.types.Object] = []
    dark_parts: list[bpy.types.Object] = []

    hull_profile = [
        (-2.58, 0.42),
        (-2.62, 0.68),
        (-2.54, 1.07),
        (-0.82, 1.07),
        (-0.70, 1.02),
        (1.54, 1.02),
        (2.60, 0.74),
        (2.64, 0.70),
        (2.58, 0.59),
        (2.08, 0.34),
        (-2.22, 0.34),
    ]
    armor_parts.append(
        make_extruded_profile_x("hl_core", hull_profile, -0.90, 0.90, bevel=0.018, bevel_seg=2)
    )

    sponson_profile = [
        (-2.58, 0.72),
        (-2.52, 1.05),
        (-0.82, 1.05),
        (-0.70, 1.00),
        (1.42, 1.00),
        (2.56, 0.78),
        (2.58, 0.68),
        (2.15, 0.66),
        (-2.55, 0.66),
    ]
    for side in (-1, 1):
        x0, x1 = (0.86, 1.25) if side > 0 else (-1.25, -0.86)
        armor_parts.append(
            make_extruded_profile_x(
                f"hl_sponson_{side}", sponson_profile, x0, x1, bevel=0.014, bevel_seg=2
            )
        )

    # Heavy Ballistic Side Skirts (Kettenblenden) + Hinge Clasps + Hex Bolt Fasteners
    for side in (-1, 1):
        front_panel_y = [(1.90, 2.48), (1.26, 1.84), (0.62, 1.20)]
        for idx, (ya, yb) in enumerate(front_panel_y):
            cy, ly = 0.5 * (ya + yb), yb - ya
            z_bot = 0.44 if idx == 0 else 0.39
            z_top = 0.90 if idx == 0 else 0.95
            h = z_top - z_bot
            dent_y = side * (6.2 + (2.4 if (side == -1 and idx == 1) else 0.0))
            dent_x = 1.6 if (side == -1 and idx == 1) else 0.0
            armor_parts.append(
                make_box(
                    f"hl_fskirt_{side}_{idx}",
                    (0.124, ly, h),
                    (side * 1.280, cy, z_bot + h * 0.5),
                    rot_deg=(dent_x, dent_y, 0.0),
                    bevel=0.015,
                )
            )
            armor_parts.append(
                make_box(
                    f"hl_fhinge_{side}_{idx}",
                    (0.06, 0.13, 0.055),
                    (side * 1.245, cy, z_top + 0.02),
                    bevel=0.006,
                )
            )
            for by_off in (-0.20, 0.0, 0.20):
                dark_parts.append(
                    make_cylinder(
                        f"hl_sbolt_{side}_{idx}_{by_off}",
                        0.016,
                        0.016,
                        0.032,
                        6,
                        (side * 1.342, cy + by_off, z_top - 0.085),
                        rot_deg=(0.0, 90.0, 0.0),
                        smooth=False,
                    )
                )
            dark_parts.append(
                make_box(
                    f"hl_frub_{side}_{idx}",
                    (0.052, ly * 0.94, 0.058),
                    (side * 1.275, cy, z_bot - 0.01),
                    rot_deg=(dent_x, dent_y, 0.0),
                    bevel=0.005,
                )
            )

        rear_panel_y = [(-0.08, 0.54), (-0.82, -0.16), (-1.58, -0.90), (-2.34, -1.66)]
        for idx, (ya, yb) in enumerate(rear_panel_y):
            cy, ly = 0.5 * (ya + yb), yb - ya
            is_dented = (side == 1 and idx == 2) or (side == -1 and idx == 1)
            r_cant = side * (3.2 + (4.5 if is_dented else 0.0))
            r_pitch = -2.2 if is_dented else 0.0
            armor_parts.append(
                make_box(
                    f"hl_rskirt_{side}_{idx}",
                    (0.066, ly, 0.49),
                    (side * 1.258, cy, 0.675),
                    rot_deg=(r_pitch, r_cant, 0.0),
                    bevel=0.010,
                )
            )
            dark_parts.append(
                make_box(
                    f"hl_rtrim_{side}_{idx}",
                    (0.070, ly * 0.94, 0.052),
                    (side * 1.262, cy, 0.43),
                    rot_deg=(r_pitch, r_cant, 0.0),
                    bevel=0.005,
                )
            )

        armor_parts.append(
            make_box(
                f"hl_mudflap_{side}",
                (0.42, 0.18, 0.14),
                (side * 1.04, 2.60, 0.72),
                rot_deg=(-22.0, 0.0, 0.0),
                bevel=0.01,
            )
        )
        dark_parts.append(
            make_box(
                f"hl_mudrub_{side}",
                (0.40, 0.04, 0.28),
                (side * 1.04, 2.65, 0.53),
                rot_deg=(8.0, 0.0, 0.0),
                bevel=0.006,
            )
        )
        dark_parts.append(
            make_box(
                f"hl_rmud_{side}",
                (0.42, 0.04, 0.26),
                (side * 1.04, -2.59, 0.56),
                rot_deg=(-14.0, 0.0, 0.0),
                bevel=0.006,
            )
        )

        armor_parts.append(
            make_box(f"hl_hguard_{side}", (0.19, 0.17, 0.14), (side * 1.06, 2.34, 0.89), bevel=0.01)
        )
        dark_parts.append(
            make_cylinder(
                f"hl_hlens_{side}",
                0.048,
                0.048,
                0.06,
                12,
                (side * 1.06, 2.41, 0.89),
                rot_deg=(90.0, 0.0, 0.0),
            )
        )
        dark_parts.append(
            create_tube_along_curve(
                f"hl_mir_{side}",
                [(side * 1.18, 2.15, 0.92), (side * 1.24, 2.18, 1.14), (side * 1.26, 2.16, 1.24)],
                [0.011, 0.010, 0.009],
                n_seg=6,
            )
        )

        dark_parts.append(
            make_box(
                f"hl_towf_{side}", (0.085, 0.22, 0.105), (side * 0.68, 2.65, 0.63), bevel=0.012
            )
        )
        dark_parts.append(
            make_box(
                f"hl_towr_{side}", (0.085, 0.18, 0.095), (side * 0.68, -2.64, 0.62), bevel=0.012
            )
        )
        armor_parts.append(
            make_box(f"hl_stow_{side}", (0.30, 1.15, 0.19), (side * 1.06, -1.55, 1.14), bevel=0.012)
        )
        for cl_y in (-1.92, -1.55, -1.18):
            dark_parts.append(
                make_box(
                    f"hl_clasp_{side}_{cl_y}",
                    (0.032, 0.06, 0.08),
                    (side * 1.22, cl_y, 1.14),
                    bevel=0.004,
                )
            )

        for rri, rry in enumerate((-1.45, -0.15, 1.15)):
            dark_parts.append(
                make_cylinder(
                    f"hl_ret_{side}_{rri}",
                    0.09,
                    0.09,
                    0.26,
                    16,
                    (side * 1.02, rry, 0.63),
                    rot_deg=(0.0, 90.0, 0.0),
                    smooth=True,
                )
            )
        for ox in (-0.085, 0.085):
            dark_parts.append(
                make_cylinder(
                    f"hl_idler_d_{side}_{ox}",
                    0.252,
                    0.252,
                    0.068,
                    24,
                    (side * 1.02 + ox, 2.34, 0.50),
                    rot_deg=(0.0, 90.0, 0.0),
                    bevel=0.010,
                    smooth=True,
                )
            )
        dark_parts.append(
            make_cylinder(
                f"hl_idler_hub_{side}",
                0.115,
                0.105,
                0.28,
                16,
                (side * 1.02, 2.34, 0.50),
                rot_deg=(0.0, 90.0, 0.0),
                bevel=0.008,
                smooth=True,
            )
        )

    armor_parts.append(
        make_box("hl_drv_hatch", (0.44, 0.38, 0.055), (0.42, 1.32, 1.032), bevel=0.012)
    )
    for pi, px in enumerate((0.26, 0.42, 0.58)):
        armor_parts.append(
            make_box(
                f"hl_drv_peri_{pi}",
                (0.095, 0.085, 0.058),
                (px, 1.56, 1.024),
                rot_deg=(-14.8, 0.0, 0.0),
                bevel=0.008,
            )
        )
        dark_parts.append(
            make_box(
                f"hl_drv_glass_{pi}",
                (0.072, 0.025, 0.032),
                (px, 1.598, 1.022),
                rot_deg=(-14.8, 0.0, 0.0),
                bevel=0.003,
            )
        )

    glacis_deg = -14.8
    armor_parts.append(
        make_box(
            "hl_glacis_addon",
            (1.68, 0.86, 0.092),
            (0.0, 2.126, 0.888),
            rot_deg=(glacis_deg, 0.0, 0.0),
            bevel=0.014,
        )
    )
    for rx in (-0.62, -0.20, 0.20, 0.62):
        armor_parts.append(
            make_box(
                f"hl_grib_{rx}",
                (0.034, 0.78, 0.020),
                (rx, 2.138, 0.934),
                rot_deg=(glacis_deg, 0.0, 0.0),
                bevel=0.004,
            )
        )
    for bx in (-0.72, -0.44, -0.14, 0.14, 0.44, 0.72):
        dark_parts.append(
            make_cylinder(
                f"hl_gbolt_{bx}",
                0.017,
                0.017,
                0.024,
                6,
                (bx, 2.486, 0.845),
                rot_deg=(glacis_deg, 0.0, 0.0),
            )
        )
    for si in range(4):
        sx = -0.45 + si * 0.30
        dark_parts.append(
            make_box(
                f"hl_spare_trk_{si}",
                (0.24, 0.15, 0.044),
                (sx, 2.335, 0.899),
                rot_deg=(glacis_deg, 0.0, 0.0),
                bevel=0.006,
            )
        )

    for side in (-1, 1):
        armor_parts.append(
            make_box(
                f"hl_rad_frm_{side}", (0.72, 1.18, 0.065), (side * 0.44, -1.68, 1.095), bevel=0.01
            )
        )
        for li in range(9):
            ly = -2.20 + li * 0.13
            dark_parts.append(
                make_box(
                    f"hl_louv_{side}_{li}",
                    (0.62, 0.052, 0.038),
                    (side * 0.44, ly, 1.118),
                    rot_deg=(28.0, 0.0, 0.0),
                    bevel=0.004,
                )
            )
    for ei in range(6):
        ez = 0.56 + ei * 0.075
        dark_parts.append(
            make_box(
                f"hl_exh_{ei}",
                (1.58, 0.045, 0.036),
                (0.0, -2.61, ez),
                rot_deg=(-22.0, 0.0, 0.0),
                bevel=0.004,
            )
        )
    tow_pts = [
        (-0.82, -2.56, 0.94),
        (-0.42, -2.63, 0.84),
        (0.0, -2.64, 0.80),
        (0.42, -2.63, 0.84),
        (0.82, -2.56, 0.94),
    ]
    dark_parts.append(create_tube_along_curve("hl_towcable", tow_pts, [0.022] * 5, n_seg=8))

    for side in (-1, 1):
        for wi in range(7):
            wy = -1.78 + wi * 0.595
            dark_parts.append(
                make_cylinder(
                    f"hl_axle_{side}_{wi}",
                    0.065,
                    0.065,
                    0.34,
                    10,
                    (side * 0.92, wy, 0.305),
                    rot_deg=(0.0, 90.0, 0.0),
                )
            )

    return {
        "LeopardHullArmor": join_objects_preserve_smooth(
            "LeopardHullArmor", armor_parts, smooth=None
        ),
        "LeopardHullDark": join_objects_preserve_smooth("LeopardHullDark", dark_parts, smooth=None),
    }
