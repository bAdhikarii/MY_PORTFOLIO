"""Ruined corner brick building and cracked-sidewalk weeds for `three-leopard-battlefield`."""

from __future__ import annotations

import contextlib
import math

import bmesh
import bpy
import numpy as np
from mesh_helpers import (
    create_tube_along_curve,
    join_objects_preserve_smooth,
    make_box,
    make_extruded_profile_z,
    make_mesh,
)


def build_ruined_corner_building() -> dict[str, bpy.types.Object]:
    masonry_parts: list[bpy.types.Object] = []
    rebar_parts: list[bpy.types.Object] = []
    wall_t = 0.44

    def add_wall(
        name: str,
        sx: float,
        sy: float,
        sz: float,
        cx: float,
        cy: float,
        cz: float,
        rx: float = 0.0,
        ry: float = 0.0,
        rz: float = 0.0,
    ) -> None:
        masonry_parts.append(
            make_box(
                name, (sx, sy, sz), (cx, cy, cz), rot_deg=(rx, ry, rz), bevel=0.018, bevel_seg=2
            )
        )

    add_wall("rb_corner_low", 0.82, 0.82, 2.25, 0.38, 0.38, 1.125)
    add_wall("rb_corner_hi", 0.76, 0.76, 1.72, 0.36, 0.36, 3.06)
    for qi in range(7):
        add_wall(f"rb_quoin_{qi}", 0.87, 0.87, 0.24, 0.38, 0.38, 0.32 + qi * 0.52)

    # Wing A (+X)
    add_wall("rb_wa_base", 3.65, wall_t, 0.78, 2.55, 0.22, 0.39)
    add_wall("rb_wa_p1", 0.56, wall_t, 2.95, 2.35, 0.22, 2.15)
    add_wall("rb_wa_end1", 0.62, wall_t, 1.15, 3.92, 0.22, 1.25)
    add_wall("rb_wa_end2", 0.38, wall_t, 0.55, 3.74, 0.22, 2.02)
    add_wall("rb_wa_lint1", 1.75, wall_t + 0.10, 0.32, 1.58, 0.22, 2.18)
    add_wall("rb_wa_lint2", 0.68, wall_t + 0.08, 0.28, 2.92, 0.22, 2.16)
    add_wall("rb_wa_sill1", 1.18, wall_t + 0.14, 0.11, 1.56, 0.22, 0.81)
    add_wall("rb_wa_sill2", 1.04, wall_t + 0.14, 0.11, 3.10, 0.22, 0.81)
    add_wall("rb_wa_up1", 0.46, wall_t, 1.48, 0.96, 0.22, 3.06)
    add_wall("rb_wa_up2", 0.48, wall_t, 1.12, 2.28, 0.22, 2.86)
    add_wall("rb_wa_up_sill", 1.12, wall_t + 0.08, 0.12, 1.56, 0.22, 2.38)
    for ti, (tx, tz, tw, th) in enumerate(
        [
            (1.22, 3.74, 0.42, 0.28),
            (1.46, 3.58, 0.28, 0.20),
            (2.16, 3.46, 0.34, 0.26),
            (2.46, 3.22, 0.26, 0.22),
            (3.62, 2.34, 0.28, 0.18),
            (4.12, 1.88, 0.24, 0.22),
            (2.74, 2.38, 0.24, 0.18),
            (3.18, 2.24, 0.22, 0.14),
            (0.88, 3.92, 0.22, 0.18),
            (1.12, 3.88, 0.18, 0.14),
            (1.64, 3.42, 0.20, 0.16),
            (2.02, 3.60, 0.24, 0.18),
            (2.58, 3.04, 0.20, 0.16),
            (3.44, 2.48, 0.22, 0.16),
            (3.84, 2.20, 0.20, 0.14),
            (4.24, 1.62, 0.22, 0.18),
        ]
    ):
        add_wall(
            f"rb_wa_t_{ti}",
            tw,
            wall_t * 0.94,
            th,
            tx,
            0.22,
            tz,
            rx=(ti % 3 - 1) * 3.0,
            ry=(ti % 2 - 0.5) * 4.0,
        )

    # Wing B (+Y)
    add_wall("rb_wb_base", wall_t, 3.38, 0.78, 0.22, 2.42, 0.39)
    add_wall("rb_wb_p1", wall_t, 0.58, 2.88, 0.22, 2.28, 2.10)
    add_wall("rb_wb_end1", wall_t, 0.62, 1.38, 0.22, 3.82, 1.32)
    add_wall("rb_wb_end2", wall_t, 0.36, 0.58, 0.22, 3.64, 2.16)
    add_wall("rb_wb_lint1", wall_t + 0.10, 1.78, 0.32, 0.22, 1.58, 2.18)
    add_wall("rb_wb_sill1", wall_t + 0.14, 1.10, 0.11, 0.22, 1.52, 0.81)
    add_wall("rb_wb_up1", wall_t, 0.52, 1.44, 0.22, 0.96, 3.04)
    add_wall("rb_wb_up2", wall_t, 0.46, 0.92, 0.22, 2.22, 2.76)
    add_wall("rb_wb_up_sill", wall_t + 0.08, 1.08, 0.12, 0.22, 1.52, 2.38)
    add_wall("rb_cornice_a", 1.48, wall_t + 0.22, 0.18, 0.78, 0.24, 3.88)
    add_wall("rb_cornice_b", wall_t + 0.22, 1.38, 0.18, 0.24, 0.74, 3.88)
    for ti, (ty, tz, tw, th) in enumerate(
        [
            (1.24, 3.68, 0.38, 0.26),
            (2.18, 3.26, 0.34, 0.24),
            (3.58, 2.48, 0.26, 0.20),
            (1.76, 3.44, 0.24, 0.18),
            (0.92, 3.88, 0.22, 0.16),
            (1.48, 3.56, 0.20, 0.14),
            (2.44, 3.02, 0.22, 0.18),
            (3.32, 2.58, 0.20, 0.14),
            (3.96, 1.98, 0.24, 0.18),
            (4.12, 1.48, 0.22, 0.16),
        ]
    ):
        add_wall(
            f"rb_wb_t_{ti}",
            wall_t * 0.94,
            tw,
            th,
            0.22,
            ty,
            tz,
            rx=(ti % 3 - 1) * 3.0,
            ry=(ti % 2 - 0.5) * 4.0,
        )

    slab_poly = [(0.40, 0.40), (2.42, 0.40), (2.12, 1.15), (1.52, 1.48), (1.18, 2.08), (0.40, 2.26)]
    masonry_parts.append(make_extruded_profile_z("rb_slab_hi", slab_poly, 2.04, 2.24, bevel=0.018))
    add_wall("rb_slab_tilt", 1.85, 1.52, 0.18, 1.48, 1.42, 0.66, rx=-26.0, ry=19.0, rz=-12.0)
    for wi_x in (1.56, 3.08):
        add_wall(f"rb_wa_arch_l_{wi_x}", 0.12, wall_t + 0.08, 1.32, wi_x - 0.56, 0.22, 1.48)
        add_wall(f"rb_wa_arch_r_{wi_x}", 0.12, wall_t + 0.08, 1.32, wi_x + 0.56, 0.22, 1.48)
    add_wall("rb_wb_arch_l", wall_t + 0.08, 0.12, 1.32, 0.22, 0.98, 1.48)
    add_wall("rb_wb_arch_r", wall_t + 0.08, 0.12, 1.32, 0.22, 2.06, 1.48)
    add_wall("rb_int_part", 0.22, 1.55, 1.88, 1.38, 1.12, 0.94)
    for ri in range(52):
        ang = ri * 2.39996
        layer = ri % 4
        rad = 0.45 + (ri % 8) * 0.34 + layer * 0.14
        bx = 0.48 + abs(math.cos(ang)) * rad * 1.18
        by = 0.48 + abs(math.sin(ang)) * rad * 1.18
        dist_c = math.hypot(bx - 0.55, by - 0.55)
        bz = max(0.05, 0.42 - dist_c * 0.13) + (ri % 3) * 0.055
        add_wall(
            f"rb_chunk_{ri}",
            0.16 + (ri % 5) * 0.075,
            0.12 + (ri % 4) * 0.055,
            0.085 + (ri % 3) * 0.045,
            bx,
            by,
            bz,
            rx=(ri * 19) % 54 - 27,
            ry=(ri * 29) % 54 - 27,
            rz=(ri * 41) % 180,
        )

    rebar_specs = [
        [(2.10, 0.82, 2.14), (2.48, 0.96, 2.06), (2.78, 1.18, 1.82)],
        [(2.04, 0.88, 2.12), (2.38, 1.05, 1.98), (2.64, 1.24, 1.66)],
        [(1.92, 1.24, 2.14), (2.28, 1.48, 2.04), (2.52, 1.72, 1.76)],
        [(1.82, 1.34, 2.11), (2.14, 1.62, 1.94), (2.32, 1.92, 1.60)],
        [(1.52, 1.46, 2.14), (1.76, 1.84, 1.98), (1.92, 2.14, 1.68)],
        [(1.28, 1.86, 2.14), (1.54, 2.18, 2.08), (1.68, 2.52, 1.84)],
        [(0.86, 2.18, 2.14), (1.06, 2.58, 2.02), (1.18, 2.86, 1.74)],
        [(0.74, 2.22, 2.12), (0.88, 2.62, 1.92), (0.94, 2.94, 1.56)],
        [(1.42, 0.22, 3.84), (1.68, 0.24, 4.18), (1.92, 0.32, 4.32)],
        [(1.52, 0.24, 3.80), (1.76, 0.30, 4.08), (2.02, 0.40, 4.12)],
        [(2.26, 0.22, 3.50), (2.54, 0.28, 3.74), (2.82, 0.36, 3.68)],
        [(0.22, 1.38, 3.78), (0.28, 1.68, 4.12), (0.36, 1.96, 4.24)],
        [(0.22, 2.28, 3.24), (0.32, 2.64, 3.48), (0.42, 2.92, 3.38)],
        [(3.88, 0.22, 1.84), (4.18, 0.26, 2.12), (4.38, 0.34, 2.04)],
    ]
    for ri, pts in enumerate(rebar_specs):
        rebar_parts.append(
            create_tube_along_curve(f"rb_rebar_{ri}", pts, [0.015, 0.014, 0.012], n_seg=6)
        )

    downspout_pts = [
        (0.84, 0.84, 3.78),
        (0.84, 0.84, 2.65),
        (0.86, 0.86, 1.85),
        (1.06, 0.94, 1.32),
        (1.28, 1.12, 0.96),
    ]
    rebar_parts.append(
        create_tube_along_curve(
            "rb_downspout", downspout_pts, [0.042, 0.042, 0.040, 0.038, 0.035], n_seg=8
        )
    )

    rebar_parts.append(
        make_box(
            "rb_girder_w",
            (0.03, 1.95, 0.16),
            (1.42, 1.25, 2.08),
            rot_deg=(-12.0, 5.0, -24.0),
            bevel=0.005,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_girder_t",
            (0.14, 1.95, 0.028),
            (1.42, 1.25, 2.16),
            rot_deg=(-12.0, 5.0, -24.0),
            bevel=0.004,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_girder_b",
            (0.14, 1.95, 0.028),
            (1.42, 1.25, 2.00),
            rot_deg=(-12.0, 5.0, -24.0),
            bevel=0.004,
        )
    )
    for ji, (jx, jy, jlen, jrx, jry, jrz) in enumerate(
        [
            (1.05, 1.55, 1.35, -18.0, 8.0, -14.0),
            (1.85, 0.95, 1.22, -14.0, 12.0, -32.0),
            (0.75, 1.92, 1.15, -22.0, -6.0, 12.0),
        ]
    ):
        rebar_parts.append(
            make_box(
                f"rb_joist_{ji}",
                (0.07, jlen, 0.11),
                (jx, jy, 2.02 - ji * 0.06),
                rot_deg=(jrx, jry, jrz),
                bevel=0.005,
            )
        )
    rebar_parts.append(
        make_box(
            "rb_mul_a1",
            (0.04, 0.04, 1.18),
            (1.56, 0.22, 1.45),
            rot_deg=(0.0, 4.0, 0.0),
            bevel=0.004,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_mul_a2",
            (0.86, 0.04, 0.04),
            (1.46, 0.22, 1.48),
            rot_deg=(0.0, -9.0, 0.0),
            bevel=0.004,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_mul_a3",
            (0.045, 0.055, 1.12),
            (2.06, 0.22, 1.42),
            rot_deg=(0.0, -3.0, 0.0),
            bevel=0.004,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_mul_b1",
            (0.04, 0.04, 1.12),
            (0.22, 1.52, 1.42),
            rot_deg=(-6.0, 0.0, 0.0),
            bevel=0.004,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_mul_b2",
            (0.04, 0.78, 0.04),
            (0.22, 1.48, 1.42),
            rot_deg=(11.0, 0.0, 0.0),
            bevel=0.004,
        )
    )
    rebar_parts.append(
        make_box(
            "rb_mul_b3",
            (0.055, 0.045, 1.08),
            (0.22, 1.04, 1.38),
            rot_deg=(5.0, 0.0, 0.0),
            bevel=0.004,
        )
    )

    return {
        "RuinedBuildingWall": join_objects_preserve_smooth(
            "RuinedBuildingWall", masonry_parts, smooth=False
        ),
        "RuinedBuildingRebar": join_objects_preserve_smooth(
            "RuinedBuildingRebar", rebar_parts, smooth=None
        ),
    }


def build_urban_cracked_weeds() -> bpy.types.Object:
    """Upright wild dry-grass & weed tufts erupting from cracked sidewalks and rubble crevices."""
    rng = np.random.default_rng(202609)
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.verify()
    spots = [
        (-5.7, 0.16, -1.95),
        (-4.9, 0.16, -1.92),
        (-3.8, 0.16, -1.94),
        (-2.55, 0.16, -1.98),
        (-2.42, 0.16, -2.75),
        (-2.44, 0.16, -3.95),
        (-2.42, 0.16, -5.25),
        (-4.4, 0.16, -4.85),
        (-5.45, 0.16, -4.2),
        (-3.05, 0.16, -4.65),
        (-3.9, 0.16, -2.95),
        (-5.2, 0.16, -2.85),
        (4.65, 0.16, -5.1),
        (5.45, 0.16, -4.2),
        (4.85, 0.16, -2.65),
        (5.75, 0.16, -2.25),
        (5.85, 0.16, -3.45),
        (5.1, 0.16, -5.6),
        (-4.2, 0.0, 2.3),
        (-3.9, 0.0, 4.1),
        (4.25, 0.0, -0.85),
        (3.85, 0.0, 0.52),
    ]
    for ci, (tx, ty, tz) in enumerate(spots):
        bx, by, bz = -tx, tz, ty
        for bi in range(3):
            yaw = (bi / 3.0) * math.pi + float(rng.uniform(-0.35, 0.35)) + ci * 0.4
            h_tuft = float(rng.uniform(0.16, 0.28))
            w_tuft = h_tuft * float(rng.uniform(0.75, 1.05))
            lean = float(rng.uniform(-0.04, 0.04))
            dx, dy = math.cos(yaw), math.sin(yaw)
            nx, ny = -dy, dx
            hw = w_tuft * 0.5
            v0 = bm.verts.new((bx - dx * hw, by - dy * hw, bz - 0.01))
            v1 = bm.verts.new((bx + dx * hw, by + dy * hw, bz - 0.01))
            v2 = bm.verts.new((bx + dx * hw + nx * lean, by + dy * hw + ny * lean, bz + h_tuft))
            v3 = bm.verts.new((bx - dx * hw + nx * lean, by - dy * hw + ny * lean, bz + h_tuft))
            with contextlib.suppress(ValueError):
                f = bm.faces.new((v0, v1, v2, v3))
                f.loops[0][uv_l].uv = (0.0, 0.0)
                f.loops[1][uv_l].uv = (1.0, 0.0)
                f.loops[2][uv_l].uv = (1.0, 1.0)
                f.loops[3][uv_l].uv = (0.0, 1.0)
    return make_mesh("UrbanCrackedGrass", bm, smooth=True)
