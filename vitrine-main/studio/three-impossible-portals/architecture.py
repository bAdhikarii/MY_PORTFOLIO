"""Canopy rain gutters and ornate Meiji/Art-Deco bronze doorway builders."""

from __future__ import annotations

import math

import bmesh
import bpy
from _shared.bpy_utils import create_loft_mesh, join_objects, make_mesh_obj
from mesh_helpers import create_tube, make_beveled_box, t2b


def build_canopy_gutter_downspouts() -> bpy.types.Object:
    """Half-round zinc rain gutters along front/rear roof eaves and curved rear downspouts."""
    parts = []
    for ty, tz in ((3.605, -1.56), (3.325, -4.66)):
        n_arc = 10
        r_g = 0.055
        rings = []
        for gx in (-2.68, 1.45, 5.58):
            ring = []
            for s in range(n_arc):
                ang = math.pi + (s / (n_arc - 1)) * math.pi
                by = -tz + math.cos(ang) * r_g
                bz = ty + math.sin(ang) * r_g
                ring.append((gx, by, bz))
            for s in range(n_arc - 1, -1, -1):
                ang = math.pi + (s / (n_arc - 1)) * math.pi
                by = -tz + math.cos(ang) * (r_g - 0.01)
                bz = ty + math.sin(ang) * (r_g - 0.01)
                ring.append((gx, by, bz))
            rings.append(ring)
        parts.append(create_loft_mesh(f"gutter_{tz:.2f}", rings, True, True))

    for idx, cx in enumerate((-2.18, 5.05)):
        pts = [
            t2b(cx, 3.30, -4.65),
            t2b(cx, 3.12, -4.62),
            t2b(cx, 2.94, -4.34),
            t2b(cx, 0.22, -4.34),
            t2b(cx, 0.07, -4.46),
            t2b(cx, 0.05, -4.58),
        ]
        parts.append(create_tube(f"downspout_{idx}", pts, [0.032] * len(pts), n_seg=12))
        for sy in (0.95, 1.95, 2.75):
            parts.append(
                make_beveled_box(
                    f"strap_{idx}_{sy}", (0.09, 0.09, 0.035), t2b(cx, sy, -4.34), 0.005, 1
                )
            )

    return join_objects("CanopyGutterDownspout", parts, smooth=True)


def build_ornate_bronze_doorway() -> dict[str, bpy.types.Object]:
    """Monumental 3.16m x 4.36m x 0.16m Meiji/Art-Deco architectural bronze-and-brass doorway."""
    bronze_parts = []
    brass_parts = []

    pw = 2.66
    ph = 3.92
    th = 0.05
    jw = 0.24
    fd = 0.16
    lh = 0.34
    outer_w = pw + jw * 2.0

    for side in (-1, 1):
        jx = side * (pw * 0.5 + jw * 0.5)
        bronze_parts.append(
            make_beveled_box(
                f"dj_main_{side}", (jw, fd, ph + lh), t2b(jx, th + (ph + lh) * 0.5, 0.0), 0.014, 2
            )
        )
        for fz in (-1, 1):
            bronze_parts.append(
                make_beveled_box(
                    f"dj_rib_{side}_{fz}",
                    (jw * 0.56, 0.024, ph + lh - 0.16),
                    t2b(jx + side * 0.025, th + (ph + lh) * 0.5, fz * (fd * 0.5 + 0.006)),
                    0.006,
                    2,
                )
            )
        bronze_parts.append(
            make_beveled_box(
                f"dj_plinth_{side}", (jw + 0.08, fd + 0.08, 0.22), t2b(jx, th + 0.11, 0.0), 0.012, 2
            )
        )
        bronze_parts.append(
            make_beveled_box(
                f"dj_cap_{side}",
                (jw + 0.10, fd + 0.09, 0.14),
                t2b(jx, th + ph - 0.04, 0.0),
                0.012,
                2,
            )
        )

        brass_parts.append(
            make_beveled_box(
                f"db_rev_{side}",
                (0.046, fd + 0.032, ph),
                t2b(side * (pw * 0.5 + 0.022), th + ph * 0.5, 0.0),
                0.006,
                2,
            )
        )
        for cy in (1.15, 2.35, 3.55):
            brass_parts.append(
                make_beveled_box(
                    f"db_col_{side}_{cy}",
                    (jw + 0.05, fd + 0.045, 0.062),
                    t2b(jx, cy, 0.0),
                    0.008,
                    2,
                )
            )
            for fz in (-1, 1):
                for rx in (-0.06, 0.06):
                    bm_riv = bmesh.new()
                    bmesh.ops.create_icosphere(bm_riv, subdivisions=1, radius=0.013)
                    bmesh.ops.translate(
                        bm_riv,
                        verts=bm_riv.verts,
                        vec=t2b(jx + rx, cy, fz * (fd * 0.5 + 0.024)),
                    )
                    brass_parts.append(make_mesh_obj(f"riv_{side}_{cy}_{fz}_{rx}", bm_riv))

    bronze_parts.append(
        make_beveled_box(
            "dl_main",
            (outer_w + 0.18, fd + 0.065, lh),
            t2b(0.0, th + ph + lh * 0.5, 0.0),
            0.016,
            2,
        )
    )
    bronze_parts.append(
        make_beveled_box(
            "dl_frieze",
            (outer_w + 0.06, fd + 0.10, 0.12),
            t2b(0.0, th + ph + lh * 0.52, 0.0),
            0.010,
            2,
        )
    )

    brass_parts.append(
        make_beveled_box(
            "db_cornice_lo",
            (outer_w + 0.28, fd + 0.14, 0.055),
            t2b(0.0, th + ph + lh + 0.024, 0.0),
            0.010,
            2,
        )
    )
    brass_parts.append(
        make_beveled_box(
            "db_cornice_hi",
            (outer_w + 0.42, fd + 0.21, 0.065),
            t2b(0.0, th + ph + lh + 0.072, 0.0),
            0.012,
            2,
        )
    )
    brass_parts.append(
        make_beveled_box(
            "db_top_rev", (pw + 0.04, fd + 0.032, 0.045), t2b(0.0, th + ph + 0.018, 0.0), 0.006, 2
        )
    )
    brass_parts.append(
        make_beveled_box(
            "db_sill", (outer_w + 0.22, fd + 0.22, th), t2b(0.0, th * 0.5, 0.0), 0.010, 2
        )
    )
    for sx in (-1.42, -0.85, -0.28, 0.28, 0.85, 1.42):
        for fz in (-1, 1):
            bm_b = bmesh.new()
            bmesh.ops.create_icosphere(bm_b, subdivisions=1, radius=0.014)
            bmesh.ops.translate(bm_b, verts=bm_b.verts, vec=t2b(sx, th + 0.004, fz * 0.135))
            brass_parts.append(make_mesh_obj(f"sill_bolt_{sx}_{fz}", bm_b))

    return {
        "OrnateDoorwayFrame": join_objects("OrnateDoorwayFrame", bronze_parts, smooth=True),
        "OrnateDoorwayBrass": join_objects("OrnateDoorwayBrass", brass_parts, smooth=True),
    }
